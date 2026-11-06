# Salon CRM

A multi-tenant CRM for salon companies, from single salons to chains. "Salon CRM" is a
placeholder name. Requirements and the delivery plan are in
[docs/requirements.md](docs/requirements.md).

## Stack

SvelteKit 3, Svelte 5, TypeScript (strict), Tailwind CSS 4, PostgreSQL 18, Drizzle ORM,
Paraglide (UI text), Vitest and Playwright.

## Prerequisites

- Node 24 (`nvm use` picks up the version from `.nvmrc`; SvelteKit 3 needs at least 22.17)
- Docker, for the local database

## Getting started

```sh
nvm use
npm install
cp .env.example .env
npx playwright install chromium
npm run db:start
npm run dev
```

The app runs at http://localhost:5173.

## Commands

| Command                                      | Purpose                                    |
| -------------------------------------------- | ------------------------------------------ |
| `npm run dev`                                | Start the dev server                       |
| `npm run build`                              | Build for production (Node adapter)        |
| `npm run check`                              | Type-check the project                     |
| `npm run lint` / `npm run format`            | Check / fix linting and formatting         |
| `npm run test:unit`                          | Run unit and component tests in watch mode |
| `npm run test:e2e`                           | Run Playwright end-to-end tests            |
| `npm test`                                   | Run all tests once                         |
| `npm run db:start` / `npm run db:stop`       | Start / stop local Postgres                |
| `npm run db:generate` / `npm run db:migrate` | Create / apply schema migrations           |
| `npm run db:studio`                          | Browse the database in Drizzle Studio      |

Database tests need local Postgres running.
