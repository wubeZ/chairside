# Roadmap: v2 pilot launch

Status: planned 2026-11-09. v1 is complete; see [requirements.md](requirements.md). Phase 7, the
small improvements, the work listed under "Done after the small improvements" and Phase 8 are
done, and so is Phase 9 without email or the public map. Phase 10, the pilot launch, is next.

The goal is to get 1 to 3 real salons using the app. Phases run in order, and each one ends
with a review and its own commit, as in v1.

## Decisions

- Email goes through any provider with SMTP, set with `SMTP_URL` (changed 2026-12-10 from Resend only, so each install can choose). Resend is still a good default. Without a provider, invitation and password reset links are shared by hand. Development and tests keep using the console and the test outbox.
- The code is on GitHub, and GitHub Actions runs every check on each push and pull request
  (added 2026-11-11). `npm run verify` runs the same checks locally before each commit.
- A public demo runs with `DEMO_MODE=true` (decided 2026-12-03), so people can try Chairside
  without signing up. Visitors share one login, so demo mode turns off everything that would let one
  visitor lock out the others or leave real personal details. The data resets every night.
- The code is licensed under AGPL-3.0 (decided 2026-12-03), so the repository can be public
  while the owner keeps the option to sell Chairside or license it commercially.
- The hosting choice waits until Phase 10. Phases 7 to 9 must not depend on any one host.
- Online booking clients enter their name, email and phone, with no account. The confirmation
  email has a private link for cancelling.
- Salons control whether online booking is on, which services and stylists appear, the
  minimum notice, how far ahead clients can book, and the cancellation cutoff.

## Phase 7: launch foundations, without paid services

Email needs a domain and a provider, which aren't available yet. This phase prepares
everything else, and adds a free way to run a small pilot without email.

- Account settings: change your name and password, see where you're signed in, and sign out
  every other device.
- Shareable invitation links: the Team page shows each new invitation's link with a copy
  button, so owners can send it by WhatsApp or text message.
- A support command, `npm run reset-link`, that prints a one-time password reset link for a
  person, to send them by hand.
- Security headers, including a content security policy that allows the OpenStreetMap map.
- Deployment: a Dockerfile that applies database migrations on start, `/health` for the host
  to check, and `npm run verify` to run every check in one command.
- Installable app: a web app manifest and icons, so a salon can add Chairside to a tablet's
  home screen.

Email through a provider, and email verification at sign-up, wait until there's a domain.

## Small improvements, after Phase 7

- Reminders: a list of tomorrow's appointments, each opening WhatsApp or text messaging with
  a ready-written message.
- CSV exports of clients and reports.
- A warning when adding a client who looks like an existing one.
- A printable day sheet for each location.
- Week start per company, such as Sunday in the US.
- Editable formula notes.

## Done after the small improvements

Added on 2026-11-10 and 2026-11-11, each in its own commit:

- A confirm dialog in the app's own style replaces the browser's, for every action that deletes,
  removes, archives, deactivates or cancels.
- The client page shows visits, total spent, last visit and next appointment, with tap-to-call
  and tap-to-email links.
- New salons get a setup checklist on the dashboard: services, stylists, clients and a first
  booking.
- Quick search, with Ctrl+K or Cmd+K, finds clients and pages.
- A "Clients due back" page lists clients who haven't visited in 4 to 26 weeks and have nothing
  booked, with WhatsApp and text invitations.
- Reports show each stylist's average per visit and share of revenue.
- A redesign: an ink-on-paper palette, the Schibsted Grotesk typeface, fewer boxes, a dashboard
  that shows the whole of today, and a calendar styled as an appointment book.
- A public home page at `/` for visitors who aren't signed in, with a theme toggle.
- Fixes found on the way: deadlocked bookings are retried instead of showing an error, an
  appointment's services are listed in name order, "still to come" counts only bookings that
  haven't ended, and counts use the singular for one, such as "1 client".

## Phase 8: faster calendar (done 2026-11-11)

- Drag an appointment to a new time or stylist on the day view. The same rules apply as in
  the form: no overlaps, warnings for hours and time off. Keyboard users keep the form.
- Add buffer time per service, such as 15 minutes of cleanup after colour. The stylist stays
  blocked during the buffer, and the database's double-booking rule includes it.
- Buffers apply to new and rescheduled appointments only. Existing appointments keep their
  times.

## Phase 9: online booking (done 2026-11-11, without email)

Built without an email service: the confirmation is a private page with the cancellation link,
which the client bookmarks. The confirmation email and the map on the public page wait for an
email provider and a map tile plan.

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
- Go through the "Before deploying" list in [deploying.md](deploying.md).
- Onboard the pilot salons, and collect feedback to decide what comes next.

## Later candidates

These came up during v1 and remain open: billing for salons and a manual screen reader
review. Part-day time off was added on 2026-12-07, split
payments, tips, stylist logins and managers limited to chosen locations on 2026-12-08, and
optional two-factor authentication and reminder emails on 2026-12-11, and adding online
bookings to clients' calendars on 2026-12-12.
Each one, and each Phase 10 task, is tracked as a
[GitHub issue](https://github.com/wubeZ/chairside/issues).
