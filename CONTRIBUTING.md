# Contributing to Chairside

This file lists the rules the code follows. Setup and commands are in the [README](README.md),
and scope and phases are in [docs/requirements.md](docs/requirements.md). New feature ideas go
on the out-of-scope list there, not straight into the code.

Chairside is licensed under AGPL-3.0, and its owner may also license it commercially. A pull
request from an outside contributor can only be merged after they sign a contributor license
agreement, so open an issue to discuss a change first.

## Workflow

- Use the Node version in `.nvmrc`. SvelteKit 3 needs a newer Node than many machines have by
  default.
- Each change is one commit in [Conventional Commits](https://www.conventionalcommits.org/)
  format, such as `feat(calendar): add a week view`.
- Before committing, run `npm run verify`. It type-checks, lints, runs every test and builds for
  production. CI runs the same steps on every push and pull request.
- When a decision changes, update `docs/requirements.md` or `docs/roadmap.md` in the same
  commit.

## Rules that protect data

These are the mistakes that are costly or impossible to undo, so the code and the tests guard
them. [docs/architecture.md](docs/architecture.md) explains the reasons behind them.

- **Tenant isolation.** Every table a company owns has a `company_id` column and uses
  `tenantPolicy` from `src/lib/server/db/schema.ts`. Code reads and writes those tables only
  inside `withTenant`. The app connects as `salon_app`, a role that is neither the table owner
  nor a superuser, so row-level security always applies to it. Migrations run as the owner,
  through `DATABASE_ADMIN_URL`. Every new table gets tests in
  `src/lib/server/db/tenant-isolation.spec.ts`.
- **Links between company tables.** Foreign key checks ignore row-level security, so a link
  between two company-owned tables uses a composite foreign key that includes `company_id`. The
  parent table needs a unique constraint on `(company_id, id)`, and a test must show that a link
  to another company's row fails. Drizzle can write such a foreign key before the constraint it
  depends on, so check the order in each generated migration.
- **Schema changes.** Use migrations only: `npm run db:generate`, then `npm run db:migrate`.
  Never use `drizzle-kit push`.
- **Double-booking.** A database exclusion constraint on staff and time range prevents it, across
  all locations. Don't replace it with a check in application code.
- **Money.** Store integer minor units with an ISO 4217 currency code. Never use floats.
- **Time.** Store UTC. Show and report times in the location's IANA time zone. Currency and date
  format are set per company, and time zone per location.
- **Rate limiting.** Better Auth only rate limits requests that go through its HTTP handler. Sign
  in, sign up and password reset therefore go through `authClient`, never `auth.api.*` from
  server code.
- **Routes.** `src/hooks.server.ts` denies access by default. Pages for signed-in users go in the
  `(app)` route group. Owner-only actions call `requireOwner`.
- **Validation.** Validate all input on the server.
- **Audit log.** Record sensitive actions with `recordEvent`, inside the same transaction as the
  change. An event never contains client details.
- **Privacy.** Never log client notes or personal details. Database errors include query
  parameters, so log them only through `describeError`, as `handleError` in
  `src/hooks.server.ts` does.
- **Deleted clients.** A client row with `deleted_at` set has had its personal data erased.
  Queries that list or find clients exclude those rows, as `src/lib/server/clients.ts` does.
- **Outside services.** Production builds send a strict content security policy, set in
  `vite.config.ts`. A new external script, image source or API has to be added there, or the
  browser blocks it. `e2e/security.e2e.ts` fails if the app uses anything the policy blocks.

## Code conventions

- Svelte 5 runes only. Server-only code goes in `src/lib/server`.
- All UI text goes in `messages/en.json` and is read through Paraglide. Components contain no
  hardcoded text.
- Format money and dates with `Intl`, using the company's and the location's settings.
- Icons come from `@lucide/svelte`. Decorative icons get `aria-hidden="true"`, and a button that
  shows only an icon needs a text label for screen readers.
- The app targets desktop and tablet, and calendar controls must work by touch.

## Design and accessibility

- The target is WCAG 2.2 AA in light and dark mode: labels on all inputs, full keyboard use,
  visible focus and enough contrast.
- Colours come from the roles in `src/routes/layout.css`, such as `bg-surface`, `text-fg-muted`,
  `border-border` and `text-danger`, never raw Tailwind palette classes. Each role has a light
  and a dark value, so a page that uses only roles works in dark mode. Check the contrast of
  any new colour pair before adding it.
- Use the shared pieces in `src/lib/components/ui`: `PageHeader` for page titles and actions,
  the `.card` class for sections, `Badge` and `StatusBadge` for states, `EmptyState` for empty
  lists and `Toast` for "saved" messages. Form errors stay inline, next to the form.

## Tests

- Vitest runs `*.spec.ts` files for logic and database tests, and `*.svelte.spec.ts` files for
  components, in Chromium.
- Playwright runs `*.e2e.ts` files for the main flows. Add each new page to
  `e2e/accessibility.e2e.ts`, which scans every page with axe for WCAG 2.2 AA.
- Spend testing effort where mistakes are expensive: tenant isolation, booking conflicts, time
  zones and money.
