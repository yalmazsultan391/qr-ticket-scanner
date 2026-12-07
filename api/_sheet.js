// Shared sheet access for the Ticket Scanner Vercel backend.
// ONE database: the Google Sheet "CS Depart. Tickets Sufi Culture 8th Dec"
// (ID 16rT14tHBo_vbjKccU4IGDY800C8VMapjTgV-LUNIWmY), TWO tabs:
//   - Sheet1 (gid 0): 300 tickets, 14 Used (as of 2026-12-07)
//   - Final (gid 1272352636): 1100 tickets, Ticket Nos CS-WG-IUB-0001
//     to CS-WG-IUB-1100, all Unused (as of 2026-12-07)
// Combined: 1400 tickets, 14 Used, 1386 remaining.
// Columns A-G in both tabs: Ticket No, Name, Roll No, Qr Code, Status,
// Scanned at, Scanned By ID. Same 7 columns in both tabs.
// The Final gid (1272352636) was read from the sheet's own tab list
// (bootstrap data: "Sheet1" -> gid 0, "Final" -> gid 1272352636) and
// verified live: its CSV export returns 1100 rows, first code
// CSWG-CF7V-N3ZH (CS-WG-IUB-0001), last CSWG-VJ9Z-KL54 (CS-WG-IUB-1100).
//
// Two modes:
//  - apps-script (APPS_SCRIPT_URL env set): the Apps Script web app is the
//    single writer. Every scan goes through it, it marks Used with PKT time
//    and scanner ID in the sheet, and returns Valid / Already Used / Invalid.
//  - read-only (no APPS_SCRIPT_URL): the sheet CSV exports are read to
//    validate a code and to report stats. Nothing is written, because a
//    public CSV export cannot write. The app/web then mark the ticket Used
//    on that device only, and show this mode clearly in the UI.
const SHEET_ID = "16rT14tHBo_vbjKccU4IGDY800C8VMapjTgV-LUNIWmY";
const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit?usp=sharing`;
const SHEET_TABS = [
  { name: "Sheet1", gid: 0 },
  { name: "Final", gid: 1272352636 },
];
const csvUrlFor = (gid) =>
  `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${gid}`;
const CSV_URL = csvUrlFor(0); // Sheet1, kept for backwards compatibility
const CSV_URL_FINAL = csvUrlFor(1272352636);
const CSV_URLS = SHEET_TABS.map((t) => csvUrlFor(t.gid));

let cache = { at: 0, rows: null };
const CACHE_MS = 30000;

function parseCsv(text) {
  const rows = [];
  let row = [], cur = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(cur); cur = ""; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = ""; rows.push(row); row = [];
    } else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

function parseTab(text, tab) {
  return parseCsv(text).slice(1) // drop header
    .filter(r => r[3] && r[3].trim()) // only rows with a QR code
    .map(r => ({
      ticketNo: (r[0] || "").trim(),
      name: (r[1] || "").trim(),
      rollNo: (r[2] || "").trim(),
      qrCode: (r[3] || "").trim().toUpperCase(),
      status: (r[4] || "").trim(),
      scannedAt: (r[5] || "").trim(),
      scannedBy: (r[6] || "").trim(),
      tab,
    }));
}

async function loadRows(force) {
  if (!force && cache.rows && Date.now() - cache.at < CACHE_MS) return cache.rows;
  // Fetch BOTH tabs in parallel; either tab failing fails the load so a
  // partial list is never treated as the full ticket list.
  const texts = await Promise.all(SHEET_TABS.map(async (t) => {
    const res = await fetch(csvUrlFor(t.gid), { redirect: "follow" });
    if (!res.ok) throw new Error(`Sheet CSV export failed for tab ${t.name}: HTTP ${res.status}`);
    return res.text();
  }));
  const rows = texts.flatMap((text, i) => parseTab(text, SHEET_TABS[i].name));
  cache = { at: Date.now(), rows };
  return rows;
}

async function findCode(code) {
  const rows = await loadRows();
  return rows.find(r => r.qrCode === code) || null;
}

async function stats() {
  const rows = await loadRows();
  const used = rows.filter(r => r.status.toLowerCase() === "used").length;
  const byTab = {};
  for (const t of SHEET_TABS) {
    const tabRows = rows.filter(r => r.tab === t.name);
    const tabUsed = tabRows.filter(r => r.status.toLowerCase() === "used").length;
    byTab[t.name] = { total: tabRows.length, used: tabUsed, remaining: tabRows.length - tabUsed };
  }
  return { total: rows.length, used, remaining: rows.length - used, byTab };
}

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function send(res, code, obj) {
  cors(res);
  res.status(code).json(obj);
}

module.exports = { SHEET_ID, SHEET_URL, SHEET_TABS, CSV_URL, CSV_URL_FINAL, CSV_URLS, csvUrlFor, loadRows, findCode, stats, cors, send };
