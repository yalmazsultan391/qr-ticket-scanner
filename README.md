<p align="center">
  <img src="public/icon.png" alt="Ticket Scanner icon" width="120">
</p>

<h1 align="center">Ticket Scanner</h1>

<p align="center">
  Free QR ticket verification for student and community events, built for organisers with no budget for commercial ticketing platforms.
</p>

<p align="center">
  <a href="https://qr-ticket-scanner.vercel.app"><strong>Live app</strong></a>
  ·
  <a href="https://yalmazsultan391.github.io/qr-ticket-scanner/">GitHub Pages mirror</a>
  ·
  <a href="BACKEND.md">Backend notes</a>
</p>

## Why this exists

Most student societies still manage event entry with paper lists and manual checking. That is slow at the gate, easy to duplicate, and hard to reconcile after the event. Ticket Scanner replaces the paper list with a phone camera: gate staff scan a printed QR ticket and get an instant **Valid**, **Already Used**, or **Invalid** result, while one shared Google Sheet stays as the single source of truth for the web app, the Android app, and the admin dashboard.

## Proven in real use

Ticket Scanner was built for, and used live at, a university Computer Science Winter Gala on 8 and 9 December 2026.

- More than **1,700 tickets** managed in one shared sheet
- **119 printed tickets** verified at the gate on the first day
- Separate **boys and girls entrance** flows, with the entrance recorded for each scan
- Gate accounts for the entrance teams, plus an admin dashboard with totals and search
- Duplicate entry blocked in real time with an **Already Used** result showing the original scan

This is a small project with a young public repository. Its impact so far is practical rather than statistical: it solved a real operational problem for a large student event, and it is now being generalised so other societies can reuse it.

## Features

- Camera QR scanning with `BarcodeDetector` first and a bundled jsQR fallback
- Manual code entry with auto hyphen formatting
- Instant Valid, Already Used, and Invalid verdicts, with beep and vibration feedback
- Scan Next flow designed for a busy gate queue
- Admin dashboard with totals, remaining count, ticket search, and account management
- Shared gate and admin accounts that work across phones, web, and the Android app
- WebAuthn passkey sign in (fingerprint, face, or PIN) after the first password sign in
- Scan log with CSV export for post event reconciliation
- Dark and light themes, designed for low cost Android phones used at gates
- No build step and no runtime dependencies for the web app

## How it works

A single Google Sheet is the database. Each ticket row holds the ticket number, attendee details, QR code, status, scan time, and scanner identity. The QR code itself holds only an opaque code, never a name or roll number, so a photographed ticket does not expose attendee details.

The web app is static files in `public/`, with serverless API functions in `api/`:

- `GET /api/stats` returns total, used, and remaining counts
- `POST /api/scan` verifies a code and marks the ticket used on the first valid scan
- `GET /api/scan?code=...` is a read only lookup for admin search and never marks a ticket used
- `POST /api/accounts` handles shared login and admin only account management
- `GET /api/config` returns the connection mode and never returns ticket codes or secrets

Two connection modes are supported and shown plainly in the app:

- `apps-script`: a Google Apps Script web app is the single writer. It marks the ticket used with the scan time and scanner identity, and returns Already Used with the original scan time on a repeat scan.
- `read-only`: the API validates against a sheet export and reports stats without writing. The scan is marked used on that device only, and the interface says so.

The Apps Script URL is provided only through the `APPS_SCRIPT_URL` environment variable. It is never committed to this repository. See [BACKEND.md](BACKEND.md) for backend connection notes.

## Run it locally

No build step is required.

```bash
git clone https://github.com/yalmazsultan391/qr-ticket-scanner.git
cd qr-ticket-scanner
node test_server.js
```

Then open the local address printed by the test server. Camera scanning needs a secure context, so use `localhost` or deploy over HTTPS for real gate use.

## Deploy

The production app is deployed on Vercel, with a GitHub Pages mirror.

```bash
vercel --prod
```

Set `APPS_SCRIPT_URL` in the deployment environment to enable shared write back to the sheet. Without it, the app runs in read only mode as described above.

## Project structure

- `public/index.html`: the web app
- `public/icon.png`: app icon
- `api/`: serverless API functions for scanning, stats, config, and accounts
- `BACKEND.md`: backend connection notes
- `test_server.js`, `test_e2e.py`: local test server and browser test
- `patch_web.py`: how the web app was generated from the Android app source

## Roadmap

- Generalise the setup so a new society can configure its own event, sheet, and entrances without editing code
- Reliable offline scanning with safe sync when connectivity returns
- Automated tests for duplicate, invalid, and already used tickets
- A security review of authentication and ticket verification
- Setup documentation written for non technical event organisers
- Accessibility and performance improvements for low cost gate phones

## Contributing

Issues and pull requests are welcome, especially from student societies that have run real events with this tool. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first. Never commit real ticket codes, attendee data, passwords, or backend URLs.

## Maintainer

Maintained by [Yalmaz Khan](https://github.com/yalmazsultan391), a BS Computer Science student in Pakistan who built and operated this system during a live university event, including gate support for the organising team.

## License

Released under the [MIT License](LICENSE).
