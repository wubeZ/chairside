# Chairside

Chairside is a multi-tenant CRM for salon companies, from single salons to chains. Requirements and the delivery plan are in
[docs/requirements.md](docs/requirements.md).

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
