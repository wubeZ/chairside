# Performance

How fast Chairside's pages are with a large salon's data, how to measure them again, and the
rules that keep new queries fast.
For local development, see the [README](../README.md).

## Results

Measured on 2026-12-12 against one large salon (5 locations, 40 stylists, 8,000 clients and two
years of history, 138,000 appointments), next to 30 small salons. Each time is the median of
five server responses for a production build on a laptop, after one warm-up request.

| Page                              | One location | All locations |
| --------------------------------- | -----------: | ------------: |
| Dashboard                         |        15 ms |         19 ms |
| Calendar, day                     |        20 ms |             - |
| Calendar, week                    |        36 ms |             - |
| Clients, first page               |        13 ms |         12 ms |
| Clients, search                   |        28 ms |         27 ms |
| Client with the most visits       |        15 ms |         14 ms |
| Appointment                       |        13 ms |         12 ms |
| Reports, default period (a month) |        28 ms |         51 ms |
| Reports, one year                 |       198 ms |        432 ms |
| Reports, two years                |       281 ms |        678 ms |
| Reminders                         |        13 ms |         21 ms |
| Staff member                      |        10 ms |         11 ms |
| Free times, from the calendar     |        13 ms |         13 ms |
| Public booking page               |         9 ms |          9 ms |
| Public free times, any stylist    |        20 ms |         21 ms |

The calendar shows one location at a time, so it has no all-locations time.

Reports over a year or more add up over 100,000 rows, so they take up to 0.7 seconds. Making
them faster would take precomputed summary tables, which isn't worth it at this size.

Before the changes in [#49](https://github.com/wubeZ/chairside/issues/49), a month's report
across all locations took 453 ms, the dashboard 164 ms and the busiest client 109 ms.

## Measuring again

The check uses its own database, `salon_perf`, so your development and test data stay as they
are. With local Postgres running (`npm run db:setup`):

```sh
docker compose exec db psql -U root -d local -c 'create database salon_perf'
export DATABASE_ADMIN_URL=postgres://root:mysecretpassword@localhost:5432/salon_perf
npx drizzle-kit migrate
node scripts/seed-large.mjs
```

`scripts/seed-large.mjs` takes about 25 seconds. It refuses to run against anything but a local
database. Then serve a production build from it, with email off so nothing is sent:

```sh
npm run build
DATABASE_URL=postgres://salon_app:salon_app_dev@localhost:5432/salon_perf \
  ORIGIN=http://localhost:4400 PORT=4400 RATE_LIMIT_DISABLED=true SMTP_URL= \
  node --env-file=.env build
```

In another terminal, time the pages:

```sh
node scripts/perf-pages.mjs        # as the owner, switched to one location
node scripts/perf-pages.mjs all    # the all-locations view
```

`scripts/perf-pages.mjs` signs in as `large-owner@example.com`, loads each page six times,
drops the first load, and prints the median and slowest of the rest.

To start again from scratch, drop the database with
`docker compose exec db psql -U root -d local -c 'drop database salon_perf'`.

## Finding slow queries

Postgres can log every query slower than a threshold. For the `salon_perf` database:

```sh
docker compose exec db psql -U root -d salon_perf \
  -c 'alter database salon_perf set log_min_duration_statement = 15'
```

Restart the server so its connections pick up the setting, run `scripts/perf-pages.mjs`, then
read the slow queries with `docker compose logs db`. To see why a query is slow, run it with
`explain analyze` as `salon_app`, after setting the company the way `withTenant` does, so
row-level security applies as it does in the app:

```sql
begin;
select set_config('app.company_id', '<company id>', true);
explain analyze select ...;
rollback;
```

## Keeping queries fast

- **Filter by local date with `onLocalDates` or `onLocalToday`** from
  `src/lib/server/local-dates.ts`. Comparing `localDate` alone converts every appointment's
  start time, so Postgres reads all of the company's appointments. The helpers first narrow to a
  UTC range around the dates, which the index on `(company_id, starts_at)` or
  `(location_id, starts_at)` serves, then check the exact local date.
- **Get what was paid with `leftJoinLateral(paid, sql`true`)`**, using `paid` from
  `src/lib/server/payments.ts`. It sums one appointment's payments through the payment index.
  Joining `payment` itself counts an appointment paid two ways twice.
- **For totals over long periods, join `payment` and count distinct appointments**, as the
  per-location and per-stylist report totals do. Over a year, one join is faster than looking up
  each appointment's payments.
- **Index the columns a page filters by**, starting with `company_id` for views across all
  locations, because row-level security adds `company_id = <current company>` to every query.
- **Measure before and after** a change to a query on appointments, payments or clients, with
  the scripts above.
