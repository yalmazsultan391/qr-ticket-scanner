# Backend connection

## Single database

Google Sheet "CS Depart. Tickets Sufi Culture 8th Dec"

- Sheet ID: `16rT14tHBo_vbjKccU4IGDY800C8VMapjTgV-LUNIWmY`
- Tabs: Sheet1 (300 tickets) and Final (1100 tickets,
  CS-WG-IUB-0001 to 1100), columns A-G: Ticket No, Name, Roll No,
  Qr Code, Status, Scanned at, Scanned By ID
- 1400 tickets in total, QR codes in the format `CSWG-XXXX-XXXX`,
  ticket numbers `CS-WG-IUB-0001` to `CS-WG-IUB-1100` on the Final tab.
- Live check, 7 December 2026: total 1400, used 14, remaining 1386.
- Accounts tab: Username, Role, Hash, Created. Only salted SHA-256
  hashes are stored, never plaintext passwords. The shared login
  accounts (gate1 to gate4, admin, plus any the admin creates) live
  here, so they work on every phone, web, and app.

The sheet CSV export is publicly readable, which is how the read-only
API validates codes. The sheet itself was not made more public and
its sharing was not changed.

## Apps Script backend (the live writer)

- Project: "Sufi Ticket Scanner Backend"
- Code: `Sufi-Scanner-Backend-Code.gs` (7 columns, Qr Code in column D,
  Status in column E)
- Functions: `doGet` / `doPost`, `action=check` (looks a code up, marks
  it Used with Pakistan time and scanner ID on the first valid scan,
  returns Already Used with the original time otherwise, Invalid if
  not found), `action=stats` (total, used, remaining, never returns
  the code list), `action=accounts_list` / `accounts_login` /
  `accounts_create` / `accounts_remove` / `accounts_changepw` (shared
  login accounts, hashes only, admin verification server-side).
- Deployed as a web app: Execute as Me, Who has access: Anyone.
- The web app URL is set only as the Vercel environment variable
  `APPS_SCRIPT_URL`. It is never committed to this repository.

Status, 7 December 2026: Apps Script Version 4 is live (both ticket
tabs plus the Accounts tab). The Vercel project `qr-ticket-scanner`
(production) reports mode `apps-script`, total 1400, used 14,
remaining 1386. A scan that the Apps Script reports as Invalid falls
through to sheet CSV validation in `api/scan.js`, so a faulty backend
can never reject a real ticket at the gate.

## Vercel web app

- Project folder: `ticket-scanner-web/`
- Live URL: https://qr-ticket-scanner.vercel.app
- Deploy: `vercel --prod`
- API: `/api/scan`, `/api/stats`, `/api/config` (see README.md)

## Android app

- The Android app and the web app share the same source page, so the
  theme, design, buttons, headers, login, camera, toast, and Credits
  page are identical.
- The app tries the online backend first:
  `BACKEND_BASE = https://qr-ticket-scanner.vercel.app/api`
  It checks `/api/stats` once at load; if the backend is unreachable
  it scans locally exactly as before, with no delay at the gate.
  A local Used check runs before any backend call, so a rescan on the
  same phone is always Already Used, even in read-only mode.
