# Deploying Chairside

How to run Chairside on a server: the Docker image and its settings, the checklist before real
salons use it, sending email, the public demo mode, and the support commands for running it
without email.
For local development, see the [README](../README.md).

## Deploying with Docker

```sh
docker build -t chairside .
docker run -p 3000:3000 --env-file production.env chairside
```

On start, the container applies any new database migrations, then serves the app on port 3000.
It needs these environment variables:

| Variable                      | Purpose                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                | The `salon_app` role's connection, used by the app                                                           |
| `DATABASE_ADMIN_URL`          | The database owner's connection, used only for migrations. Leave it out to run migrations as a separate step |
| `ORIGIN`                      | The public address, such as `https://app.example.com`                                                        |
| `BETTER_AUTH_SECRET`          | A unique secret: `openssl rand -base64 32`                                                                   |
| `BODY_SIZE_LIMIT`             | `3M`, so CSV imports aren't rejected                                                                         |
| `SMTP_URL`                    | Optional: your email provider's SMTP server. See [Sending email](#sending-email)                             |
| `EMAIL_FROM`                  | The sender for every email, such as `Chairside <hello@example.com>`. Required with `SMTP_URL`                |
| `EMAIL_DAILY_LIMIT`           | Optional: automatic emails one company can send in 24 hours. Defaults to 500                                 |
| `ONLINE_BOOKING_HOURLY_LIMIT` | Optional: online bookings one company can receive in an hour. Defaults to 30                                 |

The host can watch `/health`, which returns 200 while the app can reach its database and 503
when it can't. The image also has a Docker health check that uses it.

## Before deploying

- Set up an email provider, as in [Sending email](#sending-email). Without one, Chairside still works, but password resets need the support command below and owners share invitation links by hand.
- Run migrations as the database owner, using `DATABASE_ADMIN_URL`. The migration role must be able to create the `btree_gist` and `unaccent` extensions, used for double-booking protection and accent-insensitive search. Database owners can on Postgres 13 or newer.
- Give the `salon_app` role a strong password (`ALTER ROLE salon_app LOGIN PASSWORD '...'`), and use it in `DATABASE_URL`. Never point `DATABASE_URL` at an owner or superuser, because row-level security does not apply to those.
- Set `ORIGIN` to the public URL and generate a unique `BETTER_AUTH_SECRET`. The app uses `ORIGIN` for auth and for links in emails.
- Set `BODY_SIZE_LIMIT=3M`. The server's default of 512K would reject CSV imports below the app's own 2 MB limit.
- The server assumes HTTPS and reads the host from the `Host` header, and these must match `ORIGIN`, or sign-in returns 404 and forms return 403. If your proxy changes them, set `HOST_HEADER` and `PROTOCOL_HEADER`. Plain HTTP also needs `PROTOCOL_HEADER`.
- Behind a reverse proxy, set `ADDRESS_HEADER` and `XFF_DEPTH`. Otherwise all visitors share one rate limit bucket, keyed on the proxy's address.
- Never set `RATE_LIMIT_DISABLED` or `EMAIL_DEV_OUTBOX` in production.
- The location map uses OpenStreetMap's free tiles and address search, straight from the browser. Their usage policies allow this light use, as long as the map shows its attribution, which it does. They give no guarantee of service. If traffic grows, switch the tile address in `LocationMap.svelte` to a paid provider or self-hosted tiles.

## Sending email

Chairside sends email through any provider that offers SMTP. Set two variables:

```sh
SMTP_URL="smtps://USER:PASSWORD@HOST:465"
EMAIL_FROM="Your Salon App <hello@your-domain.com>"
```

Use `smtps://` with port 465 when the provider offers it. With `smtp://`, usually on port 587,
Chairside refuses to send unless the server switches to TLS first. If the user name or password
contains `/`, `@`, `:` or `=`, percent-encode it, for example `/` as `%2F`.

| Provider   | `SMTP_URL`                                                            |
| ---------- | --------------------------------------------------------------------- |
| Resend     | `smtps://resend:API_KEY@smtp.resend.com:465`                          |
| Postmark   | `smtp://SERVER_TOKEN:SERVER_TOKEN@smtp.postmarkapp.com:587`           |
| Amazon SES | `smtps://SMTP_USER:SMTP_PASSWORD@email-smtp.REGION.amazonaws.com:465` |
| Brevo      | `smtp://LOGIN:SMTP_KEY@smtp-relay.brevo.com:587`                      |
| Mailgun    | `smtp://SMTP_LOGIN:SMTP_PASSWORD@smtp.mailgun.org:587`                |

Check the provider's own SMTP page for the current details. Before sending, verify the domain in
`EMAIL_FROM` with the provider and add the DNS records it gives you, or most mail will land in
spam.

With email set up, Chairside:

- emails invitations, password reset links and booking confirmations, with the link for seeing or
  cancelling the booking
- asks new accounts to confirm their email address before they can sign in. The link works for
  24 hours, and signing in before confirming sends a new one. Accounts made before email was set
  up count as confirmed
- tells the owner of an address when someone tries to sign up with it, rather than showing that
  the address has an account
- sends reminder emails before appointments, for salons that turn them on in company settings.
  The app checks for due reminders every 5 minutes by itself, so the host needs no cron job.
  Running more than one server is safe, because each reminder is claimed before it's sent
- emails clients an updated calendar invitation when the salon moves or cancels an online
  booking, from the same 5-minute check

Reminders, calendar updates and online booking confirmations have daily limits, so nobody can
use them to flood one person or send in bulk. One address gets at most 5 a day from a salon, and one company sends at
most `EMAIL_DAILY_LIMIT` (500 unless set). An email over a limit isn't sent: the next check
tries again, and a held-back reminder stays unmarked on the Reminders page so staff can send it
by hand. A booking still goes through when its confirmation is held back, because the
confirmation page shows the same link. The log shows `Daily email limit:` with the company's ID and how many were held back,
never addresses. Raise `EMAIL_DAILY_LIMIT` for a chain that books more than 500 appointments a
day.

If the provider rejects a message, the log shows `Email provider error:` with the error codes,
such as `EAUTH 535` for a wrong password. It never logs addresses or message text.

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

## Support commands

Without an email provider, password resets need a hand from someone with server access:

```sh
npm run reset-link -- person@example.com
```

This prints a one-time link that works for an hour, like the one a reset email would contain.
Send it to the person yourself. It reads `DATABASE_ADMIN_URL` and `ORIGIN` from `.env`. Owners
share invitation links themselves from the Team page.
