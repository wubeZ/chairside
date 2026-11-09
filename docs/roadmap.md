# Roadmap: v2 pilot launch

Status: planned 2026-11-09. v1 is complete; see [requirements.md](requirements.md).

The goal is to get 1 to 3 real salons using the app. Phases run in order, and each one ends
with a review and its own commit, as in v1.

## Decisions

- Email goes through Resend. Development and tests keep using the console and the test outbox.
- There is no GitHub repository for now. Instead of running tests on every push, one local
  command runs every check before each commit.
- The hosting choice waits until Phase 10. Phases 7 to 9 must not depend on any one host.
- Online booking clients enter their name, email and phone, with no account. The confirmation
  email has a private link for cancelling.
- Salons control whether online booking is on, which services and stylists appear, the
  minimum notice, how far ahead clients can book, and the cancellation cutoff.

## Phase 7: launch foundations

- Send email through Resend: password resets, admin invitations, and later booking emails.
  The API key and sender address come from environment variables.
- Require email verification at sign-up, using a link sent by email.
- Add `/health`, which reports whether the app can reach the database, for the host to check.
- Add a production Dockerfile, so the app runs the same way on any host.
- Add `npm run verify`, which runs type checks, lint and all tests in one command.

Needs from the owner: a Resend account, an API key, and a sending domain verified in Resend.

## Phase 8: faster calendar

- Drag an appointment to a new time or stylist on the day view. The same rules apply as in
  the form: no overlaps, warnings for hours and time off. Keyboard users keep the form.
- Add buffer time per service, such as 15 minutes of cleanup after colour. The stylist stays
  blocked during the buffer, and the database's double-booking rule includes it.
- Buffers apply to new and rescheduled appointments only. Existing appointments keep their
  times.

## Phase 9: online booking

- Each salon gets a public page at `/book/<salon>`. Clients choose a location, one or more
  services, a stylist or "anyone", and a free time.
- Free times come from working hours, time off, existing appointments and buffers. The
  database's double-booking rule still decides the final booking.
- Clients enter their name, email and phone. A matching email at that company links the
  booking to the existing client record. The public page never shows anything stored about a
  client.
- The client gets a confirmation email with a private cancellation link. The salon sees
  online bookings on the calendar, marked as booked online.
- Settings: booking on or off, bookable services and stylists, minimum notice, booking window
  and cancellation cutoff, per company.
- Rate limits on the public page stop bulk fake bookings.
- Show each location's map pin on the public page. OpenStreetMap's free tiles aren't meant for public traffic, so this needs a tile provider's plan or self-hosted tiles, and the map should load only when a visitor asks for it.

## Phase 10: pilot launch

- Choose a host and Postgres provider, then deploy using the Phase 7 Dockerfile.
- Set up a domain, HTTPS, daily database backups with a tested restore, and error alerts.
- Go through the "Before deploying" list in the README.
- Onboard the pilot salons, and collect feedback to decide what comes next.

## Later candidates

These came up during v1 and remain open: split payments and tips, part-day time off, week
start per company, editable formula notes, changing your own password or name, appointment
reminders, stylist logins, billing for salons, and a manual screen reader review.
