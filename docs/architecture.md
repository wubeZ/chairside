# Architecture

Chairside is one SvelteKit 3 app on Node, with one PostgreSQL 18 database that all salon
companies share. Each company is a tenant. This page covers how tenants are kept apart, how
sign-in works, the data model, and the main design decisions.

## Request flow

Every request passes through the hooks in `src/hooks.server.ts`, in this order:

1. Security headers go on every response. The content security policy comes from
   `vite.config.ts`.
2. Paraglide picks the language, and the saved theme is rendered on the server, so the page
   never flashes the wrong theme.
3. Requests to `/api/auth/*` go to Better Auth. For every other request, the session cookie is
   read, and the user's company membership is loaded.
4. The route guard denies by default. Only the home page, the sign-in pages, invitation links,
   online booking pages and `/health` are public. Everything else needs a signed-in user who
   belongs to a company.

Pages then load data through modules in `src/lib/server`, which open a database transaction
for the user's company with `withTenant`.

## Tenant isolation

Every company-owned table has a `company_id` column. Isolation does not depend on each query
remembering a `where company_id = ...` filter. PostgreSQL enforces it with row-level security.

**One connection role, one company per transaction.** The app connects as `salon_app`, a role
that is not a superuser, does not own any table, and cannot bypass row-level security.
`withTenant(companyId, fn)` in `src/lib/server/db/tenant.ts` starts a transaction and runs:

```sql
select set_config('app.company_id', $1, true)
```

The `true` makes the setting last only until the transaction ends, so it can't carry over to the
next request that uses the same pooled connection.

**One policy for every table.** Each company-owned table gets the same policy, from
`tenantPolicy` in `src/lib/server/db/schema.ts`:

```sql
using      (company_id = nullif(current_setting('app.company_id', true), '')::uuid)
with check (company_id = nullif(current_setting('app.company_id', true), '')::uuid)
```

`using` hides other companies' rows from reads, updates and deletes. `with check` rejects a
write that would create or move a row into another company. With no company set, the setting
is empty, so every query returns nothing.

**Links between tables.** Foreign key checks skip row-level security. A plain
`appointment.client_id` reference could therefore point at another company's client. References
between company-owned tables include `company_id` instead:

```sql
foreign key (company_id, client_id) references client (company_id, id)
```

The parent table has a unique constraint on `(company_id, id)`, so a link can only point at a
row in the same company.

**Narrow exceptions.**

- Before the company is known, `withUser` sets `app.user_id`. That only lets a person read their
  own membership row.
- The public booking page at `/book/<slug>` has no signed-in user. It calls one database
  function, `public_booking_company(slug)`, which runs as the table owner and returns only the
  ID of a company whose online booking is turned on. The page then uses `withTenant` like any
  other page.
- Migrations run as the table owner, through a separate `DATABASE_ADMIN_URL`. The app never
  uses that connection.

**Tests.** `src/lib/server/db/tenant-isolation.spec.ts` has 59 tests. They run against a real
Postgres as `salon_app` and check that:

- the app's role is not a superuser, cannot bypass row-level security, and owns no table
- every table with a `company_id` column has row-level security and a policy, so adding a
  table without one fails the test suite
- one company can't read, update, delete or link to another company's rows

## Authentication

Sign-in uses [Better Auth](https://www.better-auth.com/) with email and password, configured in
`src/lib/server/auth.ts`.

- Passwords are hashed with Argon2id and must be 10 to 128 characters long.
- Sessions are stored in the database and carried in an HTTP-only cookie.
- Better Auth only rate limits requests that pass through its HTTP handler. The sign-in, sign-up
  and password reset forms therefore post to `/api/auth/*` from the browser. Server code never
  calls those endpoints through `auth.api.*`. The limits are per client address: 10 sign-in
  attempts a minute, 5 sign-ups a minute and 3 reset requests every 5 minutes. The auth hook
  replaces any client-sent address header with the address SvelteKit resolved, so the limit
  can't be dodged by spoofing a header.
- Resetting a password ends every session that user has, on every device.
- Each user belongs to one company, as its `owner` or as an `admin`. Owner-only actions call
  `requireOwner` from `src/lib/server/guards.ts`. Owners invite admins with a link. The
  database stores only a hash of each invitation token.

## Data model

```mermaid
erDiagram
    company ||--o{ location : has
    company ||--o{ membership : has
    user ||--o| membership : holds
    company ||--o{ invitation : sends
    company ||--o{ service : offers
    company ||--o{ staff : employs
    staff }o--o{ service : "performs (staff_service)"
    staff ||--o{ staff_location_hours : "works at"
    location ||--o{ staff_location_hours : ""
    staff ||--o{ staff_time_off : takes
    company ||--o{ client : has
    client ||--o{ formula_note : has
    client ||--o{ appointment : books
    staff ||--o{ appointment : performs
    location ||--o{ appointment : hosts
    appointment ||--o{ appointment_service : includes
    service ||--o{ appointment_service : ""
    appointment ||--o| payment : "paid by"
    company ||--o{ audit_event : logs
```

| Table                  | Holds                                                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `company`              | The tenant: name, currency, locale, first day of the week and online booking settings                                            |
| `location`             | A salon, with its address, IANA time zone and opening hours                                                                      |
| `membership`           | Which company a user belongs to, as owner or admin                                                                               |
| `invitation`           | A pending invitation for an admin. Only a hash of the token is stored                                                            |
| `service`              | A menu item, with price in minor units, duration and cleanup buffer                                                              |
| `staff`                | A stylist. Stylists don't sign in, they're managed by owners and admins                                                          |
| `staff_location_hours` | A stylist's working hours at each location                                                                                       |
| `staff_time_off`       | A stylist's days off                                                                                                             |
| `client`               | A salon client, with contact details, preferences and allergies                                                                  |
| `formula_note`         | A colour formula from a past visit                                                                                               |
| `appointment`          | A booking for one client with one stylist at one location. `starts_at` and `ends_at` are UTC                                     |
| `appointment_service`  | The services in an appointment, with the price and duration copied at booking, so later menu changes don't rewrite past bookings |
| `payment`              | A manual record of what was paid for an appointment. No payment provider is involved                                             |
| `audit_event`          | An append-only log of sensitive actions, such as payments and client deletions. The app's role can add rows but not change them  |

`user`, `session`, `account` and `verification` are Better Auth's tables, in
`src/lib/server/db/auth.schema.ts`.

When a client asks to be deleted, their contact details, preferences, allergies, formula notes
and appointment notes are erased, and `deleted_at` is set. The client row and their appointments
stay, so past appointments and revenue reports still add up. Every query that lists or
finds clients excludes those rows.

## Key decisions

### Isolation in the database, not in application code

A filter in every query works until one query forgets it, and then one salon sees another
salon's clients. That bug is easy to write and hard to notice in review. With row-level
security, a missing filter returns nothing instead of another company's data. The cost is that
every query has to run inside `withTenant`, and that foreign keys between company tables need
the extra `company_id` column. The test suite checks the setup itself, so a new table without a
policy fails CI.

### Double-booking prevented by an exclusion constraint

Checking for an overlap in code and then inserting has a race condition. Two receptionists, or a
receptionist and a client booking online, can both pass the check before either insert lands.
PostgreSQL prevents it instead, with an exclusion constraint on `appointment` (migration
`drizzle/0014_service_buffers.sql`):

```sql
exclude using gist (staff_id with =, tstzrange(starts_at, blocked_until) with &&)
where (status in ('booked', 'completed'))
```

A stylist can't have two overlapping appointments, at any location. `blocked_until` is the end
time plus the cleanup buffer, and a trigger keeps it up to date. Cancelled and no-show
appointments don't block the time. The app turns the constraint's error code, `23P01`, into a
"this time is taken" message. It also retries a transaction that PostgreSQL cancels because two
bookings hit the constraint at the same moment.

### Money as integers, time as UTC plus a time zone

- **Money** is stored as integer minor units, such as cents, with an ISO 4217 currency code.
  `parseMoney` in `src/lib/money.ts` reads typed amounts with string operations, so a float
  never touches a price. Each currency's number of decimal places comes from `Intl`, so 0-decimal
  currencies like JPY and 3-decimal ones like KWD work too.
- **Time** is stored in UTC and shown in the location's IANA time zone. A chain can have salons
  in different time zones, so the zone belongs to the location, not the company. The helpers in
  `src/lib/server/time.ts` use Luxon for daylight saving changes:
  - When the clocks go forward, the skipped times can't be booked.
  - When the clocks go back, the repeated hour resolves to its first occurrence.
  - A day is not always 24 hours long.
