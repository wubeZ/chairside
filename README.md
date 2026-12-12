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

## What it does

- **Calendar.** Day and week views per location, in that location's time zone, with
  drag-to-reschedule. The database rejects any booking that would give a stylist two overlapping
  appointments, at any location.
- **Clients.** Profiles, search, CSV import, colour formula notes and visit history across
  locations. Owners can export a client's data or erase it on request.
- **Reminders.** Clients get a reminder email before each appointment, when the salon turns
  them on. Staff send the rest from a ready-written list by WhatsApp or text message.
- **Online booking.** Each salon gets a public page where clients pick a location, services,
  stylist and free time, with no account needed, then add the booking to their own calendar.
- **Payments and reports.** Record what was paid by card, cash or both, plus any tip, then see
  revenue, visits, no-shows and tips per stylist, per location or for the whole company, with
  CSV export.
- **Teams.** Owners invite admins, managers who run only the locations they're given, and
  stylists who sign in to see only their own appointments and add formula notes. Anyone can
  turn on two-factor authentication with an authenticator app. Every company's data is isolated from every other company's by
  PostgreSQL row-level security.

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

## Getting started

You need:

- Node 24 (`nvm use` picks up the version from `.nvmrc`; SvelteKit 3 needs at least 22.17)
- Docker, for the local database

Then:

```sh
make setup   # installs packages and the test browser, creates .env, starts and migrates Postgres
# Set BETTER_AUTH_SECRET in .env: openssl rand -base64 32
make dev
```

Without `make`, run the same steps by hand: `nvm use`, `npm install`, `cp .env.example .env`,
`npx playwright install chromium`, `npm run db:setup` and `npm run dev`.

The app runs at http://localhost:5173. In development, emails are printed in the dev server's
terminal, including the link that confirms a new account's email address. To send real email,
set `SMTP_URL` and `EMAIL_FROM`, as in [Sending email](docs/deploying.md#sending-email).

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

GitHub Actions runs `.github/workflows/ci.yml` on every push to `main` and every pull request.
It runs the same steps as `npm run verify`, against a Postgres that `npm run db:setup` starts
on the runner. On CI, a browser test that fails runs once more with a trace. If it passes the
second time, the run passes and the report marks the test flaky. The run's summary page has a
`playwright-results` download with the traces and screenshots of any test that failed.

### Checking performance

To time the main pages against a large salon (5 locations, 40 stylists, 8,000 clients and two
years of appointments, next to 30 small salons), fill a separate local database and serve a
production build from it:

```sh
docker compose exec db psql -U root -d local -c 'create database salon_perf'
export DATABASE_ADMIN_URL=postgres://root:mysecretpassword@localhost:5432/salon_perf
npx drizzle-kit migrate && node scripts/seed-large.mjs
npm run build
DATABASE_URL=postgres://salon_app:salon_app_dev@localhost:5432/salon_perf \
  ORIGIN=http://localhost:4400 PORT=4400 RATE_LIMIT_DISABLED=true SMTP_URL= \
  node --env-file=.env build
node scripts/perf-pages.mjs      # one location; add "all" for every location
```

On 2026-12-12, every page took under 60 ms except reports over a year or more, which took up
to 0.7 seconds across all locations.

To run Chairside on a server, see [docs/deploying.md](docs/deploying.md). It covers the Docker
image, the checklist before deploying, the public demo mode and the support commands.

## License

Chairside is licensed under the [GNU Affero General Public License v3.0](LICENSE). If you run a
modified version as a service, the AGPL requires you to offer its source code to your users.
