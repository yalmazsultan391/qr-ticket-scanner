// POST /api/scan  { code, scanner }
// GET  /api/scan?action=stats
// Single source of truth: the Google Sheet, via Apps Script when deployed,
// otherwise read-only validation against the sheet CSV exports.
// Validation checks BOTH tabs: Sheet1 (300) and Final (1100), 1400 total.
const { findCode, loadRows, stats, send } = require("./_sheet");

const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL || "";

async function viaAppsScript(code, scanner) {
  // One retry on a dropped connection only. If the first attempt was
  // lost after the sheet was already marked, the retry truthfully
  // returns Already Used with the original time.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ctrl = new AbortController();
      const to = setTimeout(() => ctrl.abort(), 4000);
      const res = await fetch(APPS_SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check", code, scanner }),
        signal: ctrl.signal,
      });
      clearTimeout(to);
      if (!res.ok) return null;
      const data = await res.json();
      return { ...data, mode: "apps-script", written: data.status === "Valid" };
    } catch (e) {
      if (attempt === 1) return null;
      await new Promise((r) => setTimeout(r, 600));
    }
  }
  return null;
}

module.exports = async (req, res) => {
  if (req.method === "OPTIONS") { send(res, 200, { ok: true }); return; }
  try {
    if (req.method === "GET") {
      // Read-only lookup for Admin Dashboard search: never marks a
      // ticket Used. Forces a fresh sheet read so a scan on another
      // gate a few seconds ago is visible, not a 30s-old cached copy.
      if (req.query && req.query.code) {
        const code = String(req.query.code).trim().toUpperCase();
        const rows = await loadRows(true);
        const t = rows.find((r) => r.qrCode === code) || null;
        const mode = APPS_SCRIPT_URL ? "apps-script" : "read-only";
        if (!t) return send(res, 200, { ok: false, status: "Invalid", message: "This code is not in the sheet.", mode });
        return send(res, 200, {
          ok: true, status: t.status.toLowerCase() === "used" ? "Used" : "Unused",
          ticketNo: t.ticketNo, name: t.name, rollNo: t.rollNo, qrCode: t.qrCode,
          tab: t.tab, scannedAt: t.scannedAt, scannedBy: t.scannedBy, mode,
        });
      }
      const s = await stats();
      return send(res, 200, { ok: true, ...s, mode: APPS_SCRIPT_URL ? "apps-script" : "read-only" });
    }
    if (req.method !== "POST") return send(res, 405, { ok: false, status: "Invalid", message: "Method not allowed." });
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    const code = String(body.code || "").trim().toUpperCase();
    const scanner = String(body.scanner || "GATE-1").trim() || "GATE-1";
    if (!code) return send(res, 200, { ok: false, status: "Invalid", message: "No code given.", mode: APPS_SCRIPT_URL ? "apps-script" : "read-only" });

    if (APPS_SCRIPT_URL) {
      const out = await viaAppsScript(code, scanner);
      if (out) {
        // Safety: the deployed Apps Script has been seen returning
        // Invalid for codes that ARE in the sheet (it knew only the
        // 300 Sheet1 rows, not the 1100 Final rows, so Final codes
        // come back Invalid). A faulty Apps Script must never reject
        // a real ticket at the gate, so an Invalid from Apps Script
        // falls through to the sheet CSV check below (both tabs)
        // instead of being returned as-is.
        if (out.status !== "Invalid") return send(res, 200, out);
      }
      // Apps Script unreachable or returned Invalid: fall through to
      // read-only validation against the sheet CSV.
    }

    const t = await findCode(code);
    if (!t) return send(res, 200, { ok: false, status: "Invalid", message: "This code is not in the sheet.", mode: "read-only", written: false });
    if (t.status.toLowerCase() === "used") {
      return send(res, 200, { ok: true, status: "Already Used", ticketNo: t.ticketNo, name: t.name, rollNo: t.rollNo, qrCode: t.qrCode, tab: t.tab, scannedAt: t.scannedAt, scannedBy: t.scannedBy, message: "This ticket was already scanned.", mode: APPS_SCRIPT_URL ? "apps-script" : "read-only", written: false });
    }
    return send(res, 200, { ok: true, status: "Valid", ticketNo: t.ticketNo, name: t.name, rollNo: t.rollNo, qrCode: t.qrCode, tab: t.tab, scannedAt: "", scannedBy: scanner, message: "Entry allowed.", mode: APPS_SCRIPT_URL ? "apps-script" : "read-only", written: false, note: "This scan was validated against the sheet but NOT written to it. It is marked Used on this device only." });
  } catch (e) {
    return send(res, 500, { ok: false, status: "Invalid", message: "Backend error: " + e.message });
  }
};
