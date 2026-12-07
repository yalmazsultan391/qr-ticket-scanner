# Ticket Scanner

Web version of the Ticket Scanner app for the Sufi and Cultural Evening 2026.
Gate staff scan a ticket QR code, or type its code, and the app returns
**Valid**, **Already Used**, or **Invalid**, with the ticket number, name,
and roll number from the sheet.

Live app: https://qr-ticket-scanner.vercel.app

## One database

A single Google Sheet is the database for both the Android app and this
web app. Both read from it and write to it, so a ticket scanned on the
phone shows as Used on the web, and a ticket scanned on the web shows
as Used on the phone.

- Sheet: "CS Depart. Tickets Sufi Culture 8th Dec", tabs `Sheet1`
  (311 tickets) and `Final` (1405 tickets, CS-WG-IUB-0001 to 1100,
  CS-WG-IUB-2705 to 2713, and CS-WG-IUB-4100 to 4399)
- Columns: Ticket No, Name, Roll No, Qr Code, Status, Scanned at,
  Scanned By ID
- 1716 tickets in total, QR codes in the format `CSWG-XXXX-XXXX`. The QR code
  itself holds only the code, no name or roll number; only this scanner
  can turn a code into ticket details.

## How it works

- `GET /api/stats` returns total, used, and remaining ticket counts.
- `POST /api/scan` with `{ code, scanner }` returns Valid, Already Used,
  or Invalid.
- `GET /api/scan?code=CSWG-XXXX-XXXX` is a read-only lookup for the
  Admin Dashboard search. It never marks a ticket Used.
- `GET /api/accounts?action=list` returns the shared login accounts
  (username, role, created and createdBy only, never password hashes or passwords).
- `POST /api/accounts` handles shared login, and admin-only account
  creation, removal, and admin password change. Every write is
  confirmed against the shared list before success is reported, so a
  dropped connection can never leave an account that looks created on
  one phone and does not exist on another.
- `GET /api/config` returns the connection mode and sheet details.
  It never returns ticket codes or secrets.

Two modes, shown in the app banner and in the Admin Dashboard:

- `apps-script`: the `APPS_SCRIPT_URL` environment variable is set.
  The Vercel API forwards every scan to a Google Apps Script web app,
  which is the single writer. It marks the ticket Used with the
  Pakistan time and scanner ID in the sheet on the first valid scan,
  and returns Already Used with the original scan time on a repeat scan.
- `read-only`: no `APPS_SCRIPT_URL` is set. The API validates a code
  against the sheet CSV export and reports stats, but it does not write,
  because a CSV export cannot write. The scan is marked Used on that
  device only, and the UI says so plainly.

The Apps Script web app URL is set only as a Vercel environment variable.
It is never committed to this repository.

## Deploy

No build step, no dependencies. Static files come from `public/`,
serverless API functions from `api/`.

```bash
vercel --prod
```

Vercel project: `qr-ticket-scanner`.

## The app

The web app matches the Android app: the same theme, design, buttons,
headers, login, square 1:1 camera, red scan line, green Valid and red
Already Used verdicts, Scan Next button, 2-second result toast, beep
on Already Used, vibration, manual code entry with auto-hyphen,
Credits page, and dark and light themes.

- Camera: `getUserMedia` with BarcodeDetector first, bundled jsQR
  fallback from a CDN.
- Login: gate accounts (Gate 1 to Gate 4) and an Admin account.
  Default passwords are not published here; they are set by the
  administrator and can be changed from the Admin Dashboard.
  The admin can also create new gate or admin accounts from the Admin
  Dashboard only. A created account works on every phone, web, and app
  straight away, because accounts live in a shared `Accounts` tab in
  the sheet, not on one device. The admin can remove any account,
  including the default gate accounts, except the one they are signed
  in with. Only the admin's own password can be changed, and only from
  the Admin Dashboard.
- Refresh: a Refresh button on the Gate Scanner and in the Admin
  Dashboard re-fetches the sheet stats and the shared account list,
  with a "Last refreshed" time, so a stale list can never mislead.
- Fingerprint: WebAuthn passkey (fingerprint, face, or PIN), with the
  same enrol flow as the Android app. Sign in with a password first,
  choose whether to register a fingerprint, and next time the
  fingerprint option appears on its own.
- Records: scan log with CSV export, so scans can be reconciled
  with the sheet.
- Admin Dashboard: totals, search, password changes, and passkey
  management.

## Files

- `public/index.html` - the app
- `public/jsqr.min.js`, `public/cs-shield-nf0vdxam.png`,
  `public/iub-logo-2ex0sbmq.png`, `public/icon.png`
- `api/_sheet.js` - sheet CSV read and stats
- `api/scan.js`, `api/stats.js`, `api/config.js`, `api/accounts.js`
- `vercel.json`, `package.json`
- `patch_web.py` - how `public/index.html` was made from the Android
  app source
- `test_server.js`, `test_e2e.py` - local test server and browser test
- `BACKEND.md` - backend connection notes
