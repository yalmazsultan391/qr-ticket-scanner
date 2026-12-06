// Shared sheet access for the Ticket Scanner Vercel backend.
// ONE database: the Google Sheet "CS Depart. Tickets Sufi Culture 8th Dec"
// (ID 16rT14tHBo_vbjKccU4IGDY800C8VMapjTgV-LUNIWmY, tab Sheet1).
// Columns A-G: Ticket No, Name, Roll No, Qr Code, Status, Scanned at, Scanned By ID.
//
// Two modes:
//  - apps-script (APPS_SCRIPT_URL env set): the Apps Script web app is the
//    single writer. Every scan goes through it, it marks Used with PKT time
//    and scanner ID in the sheet, and returns Valid / Already Used / Invalid.
//  - read-only (no APPS_SCRIPT_URL): the sheet CSV export is read to
//    validate a code and to report stats. Nothing is written, because a
//    public CSV export cannot write. The app/web then mark the ticket Used
//    on that device only, and show this mode clearly in the UI.
const SHEET_ID = "16rT14tHBo_vbjKccU4IGDY800C8VMapjTgV-LUNIWmY";
const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit?usp=sharing`;
const CSV_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=0`;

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

async function loadRows() {
  if (cache.rows && Date.now() - cache.at < CACHE_MS) return cache.rows;
  const res = await fetch(CSV_URL, { redirect: "follow" });
  if (!res.ok) throw new Error("Sheet CSV export failed: HTTP " + res.status);
  const text = await res.text();
  const rows = parseCsv(text).slice(1) // drop header
    .filter(r => r[3] && r[3].trim()) // only rows with a QR code
    .map(r => ({
      ticketNo: (r[0] || "").trim(),
      name: (r[1] || "").trim(),
      rollNo: (r[2] || "").trim(),
      qrCode: (r[3] || "").trim().toUpperCase(),
      status: (r[4] || "").trim(),
      scannedAt: (r[5] || "").trim(),
      scannedBy: (r[6] || "").trim(),
    }));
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
  return { total: rows.length, used, remaining: rows.length - used };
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

module.exports = { SHEET_ID, SHEET_URL, CSV_URL, loadRows, findCode, stats, cors, send };
