# Chairside

[![CI](https://github.com/wubeZ/chairside/actions/workflows/ci.yml/badge.svg)](https://github.com/wubeZ/chairside/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)

Chairside is a multi-tenant CRM for salon companies, from single salons to chains. Salons use it
to run their appointment calendar, keep client records and colour formulas, take online bookings
and record payments, across one or many locations.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/calendar-drag-dark.gif">
  <img src="docs/screenshots/calendar-drag-light.gif" alt="An appointment dragged to 10:00 AM on the day calendar, then dragged onto the stylist's next appointment, which the app refuses: This stylist already has an appointment at that time.">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/calendar-dark.png">
  <img src="docs/screenshots/calendar-light.png" alt="The day calendar for one location, with a column per stylist and the current time marked">
</picture>

## What it does

- **Calendar.** Day and week views per location, in that location's time zone, with
  drag-to-reschedule. The database rejects any booking that would give a stylist two overlapping
  appointments, at any location.
- **Clients.** Profiles, search, CSV import, colour formula notes and visit history across
  locations. Owners can export a client's data or erase it on request.
- **Online booking.** Each salon gets a public page where clients pick a location, services,
  stylist and free time, with no account needed.
- **Payments and reports.** Record what was paid, then see revenue, visits and no-shows per
  location or for the whole company, with CSV export.
- **Teams.** Owners invite admins, and every company's data is isolated from every other
  company's by PostgreSQL row-level security.

<table>
  <tr>
    <td><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dashboard-dark.png">
  <img src="docs/screenshots/dashboard-light.png" alt="The dashboard, listing today's appointments across both locations">
</picture></td>
    <td><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/client-dark.png">
  <img src="docs/screenshots/client-light.png" alt="A client profile with visits, total spent, contact details and visit history">
</picture></td>
  </tr>
  <tr>
    <td><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/reports-dark.png">
  <img src="docs/screenshots/reports-light.png" alt="Reports for the last 30 days, with revenue and a revenue chart">
</picture></td>
    <td><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/booking-dark.png">
  <img src="docs/screenshots/booking-light.png" alt="The public online booking page, showing free times for a chosen service">
</picture></td>
  </tr>
</table>

The GIF and screenshots show the demo salon from `npm run db:seed`. Each has a light and a dark
version, and GitHub shows the one that matches your theme.

## How it's built

- **One database, isolated tenants.** Every company-owned table has row-level security. The app
  connects as a role that can't bypass it, and sets the company for each transaction, so a query
  that forgets a filter returns nothing instead of another salon's data. 59 tests check the
  isolation, including that every new table has a policy.
- **Double-booking stopped in the database.** A PostgreSQL exclusion constraint rejects
  overlapping appointments for a stylist, so two people booking the same slot at the same moment
  can't both succeed.
- **Money and time handled exactly.** Prices are integer minor units with a currency code, and
  times are stored in UTC and shown in each location's time zone, including across daylight
  saving changes.
- **Tested in a browser.** About 460 unit and database tests and about 130 Playwright tests run
  in CI on every push. The Playwright tests include axe scans of every page for WCAG 2.2 AA, in
  light and dark mode.

[docs/architecture.md](docs/architecture.md) explains the design and the decisions behind it.
[docs/requirements.md](docs/requirements.md) has the requirements and delivery plan, and
[CONTRIBUTING.md](CONTRIBUTING.md) lists the rules the code follows.

## Stack

SvelteKit 3, Svelte 5, TypeScript (strict), Tailwind CSS 4, PostgreSQL 18, Drizzle ORM,
Paraglide (UI text), Vitest and Playwright.

## Prerequisites

- Node 24 (`nvm use` picks up the version from `.nvmrc`; SvelteKit 3 needs at least 22.17)
- Docker, for the local database

## Getting started

```sh
make setup   # installs packages and the test browser, creates .env, starts and migrates Postgres
# Set BETTER_AUTH_SECRET in .env: openssl rand -base64 32
make dev
```

Without `make`, run the same steps by hand: `nvm use`, `npm install`, `cp .env.example .env`,
`npx playwright install chromium`, `npm run db:setup` and `npm run dev`.

The app runs at http://localhost:5173. No email provider is connected yet, so in development
password reset and invitation links are printed in the dev server's terminal.

`npm run db:setup` starts Postgres, creates the `salon_test` database, applies migrations to
both databases and gives the `salon_app` role its development password. It is safe to re-run,
and needed after pulling new migrations.

To explore with realistic data, run `npm run db:seed`, then sign in with `demo@example.com` and
`demo-salon-password`. It adds a demo company alongside anything already there, and refuses to
run against anything but a local database.

## Commands

Run `make` to list shortcuts for these, such as `make dev`, `make verify` and
`make reset-link EMAIL=person@example.com`. Each one switches to the Node version in `.nvmrc`
first when nvm is installed.

| Command                                      | Purpose                                                       |
| -------------------------------------------- | ------------------------------------------------------------- |
| `npm run dev`                                | Start the dev server                                          |
| `npm run build`                              | Build for production (Node adapter)                           |
| `npm run check`                              | Type-check the project                                        |
| `npm run lint` / `npm run format`            | Check / fix linting and formatting                            |
| `npm run test:unit`                          | Run unit and component tests in watch mode                    |
| `npm run verify`                             | Run every check, then a production build (before each commit) |
| `npm run test:e2e`                           | Run Playwright end-to-end tests                               |
| `npm test`                                   | Run all tests once                                            |
| `npm run db:start` / `npm run db:stop`       | Start / stop local Postgres                                   |
| `npm run db:generate` / `npm run db:migrate` | Create / apply schema migrations                              |
| `npm run db:seed`                            | Create or replace a demo company (local only)                 |
| `npm run db:studio`                          | Browse the database in Drizzle Studio                         |
| `npm run screenshots`                        | Retake the README screenshots and demo GIF (needs ffmpeg)     |

Tests use the separate `salon_test` database and need local Postgres running (`npm run db:setup`).

## Continuous integration

GitHub Actions runs `.github/workflows/ci.yml` on every push to `main` and every pull request.
It runs the same steps as `npm run verify`, against a Postgres that `npm run db:setup` starts
on the runner. If browser tests fail, the run's summary page has a `playwright-results`
download with traces and screenshots.

## Support commands

Until Chairside sends email, password resets need a hand from someone with server access:

```sh
npm run reset-link -- person@example.com
```

This prints a one-time link that works for an hour, like the one a reset email would contain.
Send it to the person yourself. It reads `DATABASE_ADMIN_URL` and `ORIGIN` from `.env`. Owners
share invitation links themselves from the Team page.

## Deploying with Docker

```sh
docker build -t chairside .
docker run -p 3000:3000 --env-file production.env chairside
```

On start, the container applies any new database migrations, then serves the app on port 3000.
It needs these environment variables:

| Variable             | Purpose                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`       | The `salon_app` role's connection, used by the app                                                           |
| `DATABASE_ADMIN_URL` | The database owner's connection, used only for migrations. Leave it out to run migrations as a separate step |
| `ORIGIN`             | The public address, such as `https://app.example.com`                                                        |
| `BETTER_AUTH_SECRET` | A unique secret: `openssl rand -base64 32`                                                                   |
| `BODY_SIZE_LIMIT`    | `3M`, so CSV imports aren't rejected                                                                         |

The host can watch `/health`, which returns 200 while the app can reach its database and 503
when it can't. The image also has a Docker health check that uses it.

## Before deploying

- Connect an email provider in `src/lib/server/email.ts`. Until then, sending email in production fails, so password reset and invitations will not work.
- Run migrations as the database owner, using `DATABASE_ADMIN_URL`. The migration role must be able to create the `btree_gist` and `unaccent` extensions, used for double-booking protection and accent-insensitive search. Database owners can on Postgres 13 or newer.
- Give the `salon_app` role a strong password (`ALTER ROLE salon_app LOGIN PASSWORD '...'`), and use it in `DATABASE_URL`. Never point `DATABASE_URL` at an owner or superuser, because row-level security does not apply to those.
- Set `ORIGIN` to the public URL and generate a unique `BETTER_AUTH_SECRET`. The app uses `ORIGIN` for auth and for links in emails.
- Set `BODY_SIZE_LIMIT=3M`. The server's default of 512K would reject CSV imports below the app's own 2 MB limit.
- The server assumes HTTPS and reads the host from the `Host` header, and these must match `ORIGIN`, or sign-in returns 404 and forms return 403. If your proxy changes them, set `HOST_HEADER` and `PROTOCOL_HEADER`. Plain HTTP also needs `PROTOCOL_HEADER`.
- Behind a reverse proxy, set `ADDRESS_HEADER` and `XFF_DEPTH`. Otherwise all visitors share one rate limit bucket, keyed on the proxy's address.
- Never set `RATE_LIMIT_DISABLED` or `EMAIL_DEV_OUTBOX` in production.
- The location map uses OpenStreetMap's free tiles and address search, straight from the browser. Their usage policies allow this light use, as long as the map shows its attribution, which it does. They give no guarantee of service. If traffic grows, switch the tile address in `LocationMap.svelte` to a paid provider or self-hosted tiles.

## Running a public demo

Set `DEMO_MODE=true` to run Chairside as a public demo, where every visitor signs in to one
shared account. In demo mode:

- The login page shows the demo login, with a button that fills it in.
- Sign-up, password reset and invitations are off, and those pages lead to the login page.
- The auth API only allows signing in, signing out and reading the session. Changing the
  password, name or email, or ending other sessions, returns 403.
- The account page doesn't list sessions, because they would show other visitors' devices.
- Every page in the app shows a banner saying the data resets every night, and the online
  booking page asks visitors not to enter real details.

To create or reset the demo data, run the seed script with the owner's connection. It refuses
any host but `localhost`, unless `DEMO_SEED_HOST` names the database's host exactly:

```sh
DATABASE_ADMIN_URL="postgres://owner:...@db.example.com/chairside" \
DEMO_SEED_HOST=db.example.com node scripts/seed-demo.mjs
```

The demo login is `demo@example.com` with the password `demo-salon-password`, and the demo
salon's booking page is `/book/glow-studio`. Running the seed again replaces the demo company
and signs everyone out. It touches no other company.

## License

Chairside is licensed under the [GNU Affero General Public License v3.0](LICENSE). If you run a
modified version as a service, the AGPL requires you to offer its source code to your users.
