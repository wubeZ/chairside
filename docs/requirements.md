# Chairside: requirements (v1)

Status: v1 built, all phases complete (2026-11-07). The product was called "Salon CRM" until it was named Chairside.

## 1. Product summary

A multi-tenant SaaS CRM that salon companies, from single salons to chains, sign up for
themselves. Its first job is to **replace paper and spreadsheets**: client records, bookings,
services, staff and basic revenue reporting in one place.

The tenant is the **company**, which has one or more **locations**. A single salon is simply
a company with one location, and the location controls stay out of its way.

## 2. Scope

### Users

| Role          | Access                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------ |
| Owner / admin | Full access across all locations in their own company                                                              |
| Managers      | The locations the owner chooses: calendar, bookings, payments, reports, reminders and staff there, and all clients |
| Stylists      | Optional login: their own appointments at their locations, and adding formula notes                                |
| Clients       | Records only, no login or portal                                                                                   |

### In scope

**Accounts and tenancy**

- Self-service signup: an owner registers and creates their company and first location
- Email and password login, logout and password reset
- Optional two-factor authentication with an authenticator app, which anyone can turn on from Account settings (added 2026-12-11)
- Owners can invite more admins by email and remove them
- Owners can give a stylist a login linked to their staff record, and remove it
- Owners can invite managers for chosen locations, change those locations, and remove them
- Company settings: name, currency, date/time format
- Location management: add, edit and deactivate locations, each with its own address, phone,
  time zone and opening hours
- A location switcher in the app, including an "all locations" view where it makes sense

**Clients and history**

- Clients belong to the company and are shared by all its locations
- Create, edit, search and archive client profiles with contact details and preferences
- Import existing client lists from a CSV file, with a preview and a report of rows that failed
- Hair and colour formula notes, kept per visit
- Visit history across all locations, showing past and upcoming appointments and amounts paid
- A client's profile shows the latest 10 appointments and 10 notes, with a button for the rest (added 2026-12-09)

**Services and staff**

- One company-wide service menu with name, category, price, duration and active/inactive status
- Staff profiles, time off (whole days or part of a day), and the services each person performs
- Staff can work at more than one location, with weekly working hours set per location

**Appointment calendar**

- One calendar per location, shown in that location's time zone
- Day and week views, with a column per stylist working at that location
- Create, edit, reschedule and cancel appointments
- Status flow: booked → completed, cancelled or no-show
- Double-booking is blocked for a stylist across all locations; bookings outside working hours
  or during time off are warned about
- When booking or changing an appointment, staff see the stylist's free times for the chosen services and day, and pick one to fill in the start time (added 2026-12-09). They follow the online booking rules, without its notice period or booking window.
- A move made by dragging on the day view can be undone from the "Appointment moved" message for 10 seconds (added 2026-12-09).
- The calendar has keyboard shortcuts: N for a new appointment, T for today, the arrow keys for the previous or next day or week, D and W for the day and week views, and ? for the list. The list has a setting to turn them off, kept per browser, as WCAG 2.1.4 requires for single-key shortcuts (added 2026-12-09).
- An appointment's page is titled with the client's name, with the services, location and time below it (added 2026-12-09).
- Reminder emails (added 2026-12-11). Owners and admins choose in company settings whether clients get one 2 hours, a day or two days before each booked appointment. They're off until chosen. Clients without an email address, or whose record has "Email appointment reminders" unticked, don't get them. The Reminders page marks the ones emailed, so staff only send the rest by WhatsApp or text message.

**Recording payments**

- Completing an appointment records the amount paid by each method used (cash, card, other),
  so a bill can be split, and an optional tip with the method it was paid by
- Tips are kept apart from revenue, and reports show them per stylist
- No payment provider is involved; this is a manual record

**Dashboard and reports**

- Today's appointments and revenue at a glance
- Revenue, booking counts, top services, revenue per stylist, and new vs returning clients
- Filter by date range and by location, with a company-wide total and a comparison by location

**Online booking**

- Each salon can take bookings at its own public page, `/book/<address>`. The owner turns it on in Online booking settings, chooses the address, the earliest booking, how far ahead clients can book and until when they can cancel online, and which services and stylists clients can choose.
- Clients choose a location, services, a stylist or anyone, and a free time, then enter their name, email and phone. Free times keep to opening hours, stylists' hours, time off, existing bookings and buffers; the database's double-booking rule decides the final booking.
- The booking page shows the chosen location's phone number and opening hours. On a phone, a bar at the bottom shows the number of services chosen, their total time and price (added 2026-12-09).
- A matching email at that salon links the booking to the existing client; otherwise a new client is created. The public page shows nothing stored about a client.
- Decision, 2026-11-11: the confirmation is a private page whose address is the only key to the booking. The client can cancel there until the cutoff. With an email provider set up, the client also gets a confirmation email with the same link (added 2026-12-10); without one, they're asked to bookmark the page.
- Online bookings are marked on the calendar and on the appointment page.
- Clients can add an online booking to their own calendar (added 2026-12-12). The confirmation email carries a calendar invitation, and the confirmation page has a Google Calendar link and a file for Apple Calendar or Outlook. When the salon moves or cancels the booking, the client gets an email whose invitation updates or removes the entry.

**Public home page**

- Visitors who aren't signed in see a home page at `/` that says what Chairside does, with a sample day from the calendar, and links to create a salon or sign in. Signed-in users go straight to their dashboard.
- Chairside is free while in early access. There are no pricing plans, testimonials or tracking scripts.

### Out of scope for v1

Later candidates, in no fixed order:

- Different service prices per location
- Multiple currencies within one company
- Client portal: client accounts and history online (online booking itself is in v1)
- Text message reminders, and marketing emails
- Real card payments and POS
- SaaS subscription billing (free during the pilot; Stripe later)
- Platform super-admin console
- Inventory and product sales
- Commission and payroll
- Native mobile apps
- An owner setting that requires two-factor authentication for the team, and passkeys

## 3. Non-functional requirements

**Tenant isolation (critical)**

- Every tenant-owned table carries `company_id`
- Postgres row-level security enforces isolation, with the app connecting as a non-owner role
- Automated tests prove one company cannot read or change another's data

**Global readiness**

- Currency and date/time format are set per company; time zone is set per location
- Timestamps are stored in UTC and shown in the location's IANA time zone, correctly across DST
- Reports count each sale on the local date of the location where it happened
- Money is stored as integer minor units with an ISO 4217 currency code, never as floats
- UI strings are kept in message files so translations can be added

**Privacy**

- An owner can export a client's data and permanently delete a client, to support GDPR-style requests
- Client notes may include sensitive details such as allergies, so they are excluded from logs

**Security**

- Passwords hashed with Argon2id; secure, HTTP-only session cookies
- Rate limiting on login and password reset
- Limits on online booking, so the public page can't be used to flood a salon's calendar
- Optional two-factor authentication: a 6-digit code from an authenticator app after the password, with 10 single-use backup codes
- All input validated on the server

**Devices and accessibility**

- Designed for desktop and tablet, with a touch-friendly calendar; usable but not optimised on phones
- WCAG 2.1 AA: keyboard navigation, form labels, visible focus and sufficient contrast

**Design**

- Clean, neutral SaaS look with one accent colour and a dense, fast calendar

## 4. Technical stack

| Area              | Choice                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| Framework         | SvelteKit 3, Svelte 5, TypeScript strict                                                                |
| Styling           | Tailwind CSS 4                                                                                          |
| Database          | PostgreSQL with Drizzle ORM                                                                             |
| Local development | Postgres in Docker                                                                                      |
| Deployment        | Node adapter; host to be decided later                                                                  |
| Email             | Any provider with SMTP, set with `SMTP_URL` (decided 2026-12-10); printed to the console in development |
| Testing           | Vitest (logic, tenant isolation) and Playwright (key flows)                                             |
| Quality           | ESLint, Prettier                                                                                        |

Authentication uses Better Auth, with Argon2id password hashing and its database-backed rate limiter.

## 5. Core data model

- `company`: name, currency, locale, first day of the week
- `location`: company, name, address, phone, time zone, opening hours, active status
- `user`, `session`, `membership`: login and link to a company, with a role: owner, admin, manager or stylist. A stylist's membership names their staff record
- `two_factor`: a person's authenticator app key and backup codes, both encrypted, once they turn on two-factor authentication
- `membership_location`, `invitation_location`: the locations a manager runs, or will run once they accept
- `client`: contact details, preferences, whether they get reminder emails, archived status (company-wide)
- `service`: name, category, price, duration, active status (company-wide)
- `staff`, `staff_time_off`, `staff_service`
- `staff_location_hours`: which locations a stylist works at, and their weekly hours at each
- `staff_time_off`: whole days off, as an inclusive date range with an optional note
- `appointment`: location, client, staff, start and end time, status, notes
- `appointment_service`: services on the appointment, with price and duration captured at booking
- `formula_note`: colour formula and visit notes, linked to client and appointment
- `payment`: appointment, method, amount, tip, currency, time recorded; one row per method used

Double-booking is enforced in the database with an exclusion constraint on staff and time
range, regardless of location, so it holds even when two people book at the same moment.

## 6. Delivery plan

Each phase ends with a review from you and its own git commit.

| Phase                   | Delivers                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 0. Foundation           | Project scaffold, Tailwind, Drizzle, Docker Postgres, lint and test tooling, README                                             |
| 1. Accounts and tenancy | Signup, login, password reset, admin invites, company settings, locations and switcher, row-level security with isolation tests |
| 2. Services and staff   | Service menu, staff profiles, per-location working hours, time off                                                              |
| 3. Clients              | Profiles, search, CSV import, formula notes, history view                                                                       |
| 4. Calendar             | Per-location day and week views, booking, rescheduling, conflict handling, status flow                                          |
| 5. Payments and reports | Recording payments, dashboard, reports by location and company-wide                                                             |
| 6. Hardening            | Client export and delete, accessibility pass, end-to-end coverage, seed demo data                                               |

## 7. Working guidelines

- TypeScript strict mode; lint and tests pass before each phase is handed over
- Tests focus on what is costly to get wrong: isolation, booking conflicts, time zones, money
- Keep to v1 scope; new ideas go on the out-of-scope list
- Update these docs when a decision changes

## 8. Decisions log

- Chains are supported from the start: one company has one or more locations.
- Owners can invite more admins. Every admin has full access across the company in v1.
- v1 includes CSV import of existing client lists.
- Only owners can invite or remove admins. Admins can otherwise manage all company settings and locations.
- Stylists can sign in (added 2026-12-08). A stylist's login is linked to their staff record and sees only that person's appointments, at the locations they work at. They can read the client's allergies, phone number and formula notes on their own appointments, and add formula notes. They can't book, move, cancel or complete appointments, and they don't see payments, reports, client lists or settings.
- Managers can sign in (added 2026-12-08). A manager runs the locations the owner chose, which they can change at any time. At those locations they book, change and complete appointments, record payments, see the dashboard, reports and reminders, and edit the staff who work there, including hours and time off. They see and edit all clients, because clients belong to the whole company, but they can't import or export them. They don't see services, settings, team or other locations, and they have no "all locations" view. They can't deactivate staff, because that takes someone off every location.
- The server enforces manager access in the same way as stylist access below. Another location's appointment or staff member returns 404.
- The server enforces stylist access. The route guard sends a stylist to the calendar from any page not on a short allowlist, owner and admin checks refuse stylists, and another stylist's appointment returns 404. Row-level security still enforces only the company boundary.
- Deactivating a staff member removes their login and signs them out. Reactivating them doesn't restore it: the owner invites them again.
- In v1 an account belongs to exactly one company. Someone invited with an email already tied to a company must use a different email.
- With an email provider set up, new accounts confirm their email address before they can sign in, including people joining from an invitation (added 2026-12-10). Without one, addresses aren't confirmed. Accounts made before the change count as confirmed. Signing up with an address that has an account shows the same page as a new account, and emails the owner of the address instead.
- Sign-in, sign-up and password reset pages require JavaScript, so Better Auth's rate limiter applies to them.
- Currency locks once a company has a service, because prices are stored in minor units of that currency.
- Services and staff are deactivated rather than deleted, so history stays intact.
- Every service needs a category. Categories are free text, with existing ones suggested.
- Time off is whole days, or part of one day with a start and end time (added 2026-12-07). Like the dates, the times are local to whichever location the stylist works at. Online booking keeps services out of part-day time off, but a buffer may run into it, as it may run past closing.
- Staff working hours are not checked against location opening hours or against each other. The double-booking rule in Phase 4 prevents actual clashes.
- The services and staff lists always show the whole company, regardless of the location switcher.
- Clients have a required first name and an optional last name, so single names work.
- CSV imports skip duplicates, matched on name plus email, name plus phone, or name alone when there are no contact details. Families sharing an email or phone stay separate. Adding a client by hand does not check for duplicates.
- CSV imports are limited to 2 MB and 20,000 rows.
- Formula notes can be added, edited and deleted.
- Search is case-insensitive, but accents must match: searching "Jose" won't find "José". Sorting does ignore accents.
- An appointment's length is the total of its services' durations, with no manual override.
- Rescheduling uses the appointment form, or dragging on the day view, which runs the same checks. An appointment's location can't change: cancel it and book at the other location.
- Cancelled appointments and no-shows free the stylist's time. They're listed below the day view rather than on the grid.
- Appointments can't be completed or marked a no-show before they start, but past dates can be booked, for entering history from paper.
- A cancelled appointment or no-show can be reopened. A paid appointment can't: its payment must be removed first, so reports always match the appointments.
- When clocks go forward, a time that doesn't exist is rejected. When clocks go back, a repeated time means its first occurrence.
- The week view has one row per stylist and one column per day. Each company chooses whether its week starts on Monday, Saturday or Sunday, in company settings. New companies get their locale's usual first day, and companies created before this setting existed keep Monday. Weekly report totals use the same week.
- Formula notes aren't linked to a specific appointment in v1. They carry their own date and stylist.
- A location or stylist with upcoming booked appointments can't be deactivated until those are moved or cancelled.
- An appointment's payment can be split between cash, card and other, with one row per method. The card amount starts from the booked price and can be changed, including to zero. Partial payments, where a balance is still owed, aren't supported. (Changed 2026-12-08: each appointment used to have one amount and one method.)
- A tip is recorded with the method it was paid by. It's stored apart from the service amount, so revenue, averages and a client's total spend leave it out, and the reports show tips per stylist and for the period.
- Completing an appointment requires recording its payment. A payment can be removed to correct it, with no audit trail of who did so yet.
- Revenue counts on the local date of the visit at its location, not the date the payment was recorded, so entering old paper records places them correctly.
- Reports follow the location switcher, except the comparison by location, which always shows every location. Top services are valued at booked prices, not amounts paid.
- A client counts as new in a period if they had no completed visit, at any location, before it began.
- "Permanently delete client" irreversibly erases the client's personal details, formula notes and appointment notes, but keeps their past appointments and payments anonymously as "Deleted client", so past revenue doesn't change. Deletion waits until upcoming appointments are cancelled.
- Only owners can export or delete a client, and only owners see the Activity page.
- An append-only audit log records payments recorded and removed, client exports and deletions, two-factor resets, and people turning off their own two-factor authentication or getting new backup codes, with who did it and when. The app's database role can't edit or delete it. It never stores client details.
- Client search ignores accents, using the Postgres `unaccent` extension.
- Accessibility target is WCAG 2.2 AA, checked automatically on every page with axe, plus keyboard and tablet-width tests. Automated checks can't catch everything, so a manual screen reader review is still worth doing before launch.
- A location can have an optional map pin, set on its edit page by searching the address or clicking the map. The map loads from OpenStreetMap only when the owner opens it, and the page links to Google Maps for directions. In dark mode the map tiles are darkened with a colour filter.
- Without an email provider, owners share invitation links by hand from the Team page, and password resets use the `npm run reset-link` support command.
- People can change their name and password, and sign out other devices, from Account settings. Changing their email waits for email verification.
- Reminder emails are sent by a job inside the app every 5 minutes (decided 2026-12-11), so a host needs no separate scheduler. Each reminder is claimed in the database before it's sent, so it goes out once even with several servers, and a failed send is tried again on the next run. An appointment booked inside the reminder window gets none, because the client has only just booked. Moving an appointment sends a new reminder for the new time. A reminder that's due after its appointment has started is skipped. Reminders contain the salon, services, stylist, time and place, and the location's phone number for changes, never notes or allergies. Online bookings' cancel links aren't in them, because only a hash of each link is stored. Without an email provider, and in the demo, nothing is sent.
- Calendar updates (decided 2026-12-12) go only to clients whose confirmation email carried an invitation, so bookings made by staff get none. The same 5-minute job sends them, once a change is a minute old, and a change that's undone in that time sends nothing. Updates for appointments that have already started, and for erased clients, aren't sent. Calendar entries hold the salon, services, stylist, time and place, never notes, allergies or the cancel link.
- Reminders, calendar updates and online booking confirmations have daily limits (decided 2026-12-12): 5 a day to one address from a salon, and 500 a day for a company, which the host can change with `EMAIL_DAILY_LIMIT`. They go to whatever address a client record holds, so without limits an account could flood one person or send in bulk, and get the sending domain blocked. Limits are the usual practice for apps that send email on their customers' behalf. An email over a limit isn't sent. Reminders stay unmarked so staff can send them by hand, and the job tries again later. The count keeps only a keyed hash of each address, for two days.
- The app calls the people who do the work "staff" in every page, button and checklist step (decided 2026-12-12), because some salons also have nail technicians or barbers. "Team" means the people who can sign in, and "Stylist" stays as the name of that sign-in role. Clients still see "stylist" on the booking page and in emails. This document uses "stylist" for the same people.
- Adding a staff member asks where they work and which services they do (decided 2026-12-12), so they can be booked straight away. A salon with one location has it ticked already. They start on each location's opening hours. Their page says when they can't be booked yet, and why.
- Once online booking is on, its settings page shows the link with a copy button and a QR code to print for the front desk (decided 2026-12-12). Before that, the owner can preview the booking page at its saved address. The preview can't take bookings, and nobody else can see it. "Share your booking page" is a setup checklist step for owners, the only people who can change online booking.
- On a day with nothing booked, the dashboard lists the next five bookings under "Coming up" (decided 2026-12-12), so a salon notices its first online booking. Bookings made online carry a "Booked online" badge there and in today's list. When the setup checklist is finished, the dashboard says so once, remembered by a cookie in that browser.
- Online booking has limits against spam (decided 2026-12-12), because anyone can book without an account. Each connection can book 5 times in 10 minutes, and IPv6 addresses count by their /64 network, since one connection usually holds billions of them. A salon takes at most 30 online bookings an hour, which the host can change with `ONLINE_BOOKING_HOURLY_LIMIT`. Past it, the page asks clients to try later or call, and bookings made by staff aren't limited. Booking confirmations count against the daily email limits. The form has a hidden field that only bots fill in, rather than a puzzle for clients.
- Two-factor authentication is optional, and uses authenticator apps only (decided 2026-12-11). Codes by email would depend on an email provider, and codes by text message cost money and are easier to intercept. Turning it on, getting new backup codes and turning it off all need the password, and happen in one dialog. Backup codes can be copied, downloaded or printed, and setup only finishes once the person ticks that they've saved them. Account settings shows how many are left. There is no "trust this device" option, because salons often share one tablet at the desk. After 10 wrong codes in a row, the account is locked for 15 minutes. An owner can reset it for a team member who lost their phone and their backup codes. That signs the person out everywhere, emails them if email is set up, and goes in the audit log. Nobody can reset the owner's, so owners keep their backup codes safe. The demo account can't turn it on.
- Turning off two-factor authentication and getting new backup codes go in the audit log and email the person (decided 2026-12-12), so someone using a stolen session and password can't weaken an account unnoticed. Better Auth saves the change, so the log entry is written straight after it rather than in the same transaction. Accounts made while no email provider is set up count as confirmed, as older ones already did, because an unconfirmed account's confirmation link signs it in without asking for the second factor.
- Chairside can be added to a tablet or phone home screen. It has no offline mode, because bookings must always be current.
