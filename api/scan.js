// POST /api/scan  { code, scanner }
// GET  /api/scan?action=stats
// Single source of truth: the Google Sheet, via Apps Script when deployed,
// otherwise read-only validation against the sheet CSV export.
const { findCode, stats, send } = require("./_sheet");

const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL || "";

async function viaAppsScript(code, scanner) {
  const res = await fetch(APPS_SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "check", code, scanner }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return { ...data, mode: "apps-script", written: data.status === "Valid" };
}

module.exports = async (req, res) => {
  if (req.method === "OPTIONS") { send(res, 200, { ok: true }); return; }
  try {
    if (req.method === "GET") {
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
        // Invalid for codes that ARE in the sheet (stats 301/0 vs sheet
        // 300/8, check returns Invalid for known codes). A faulty
        // Apps Script must never reject a real ticket at the gate, so
        // an Invalid from Apps Script falls through to the sheet CSV
        // check below instead of being returned as-is.
        if (out.status !== "Invalid") return send(res, 200, out);
      }
      // Apps Script unreachable or returned Invalid: fall through to
      // read-only validation against the sheet CSV.
    }

    const t = await findCode(code);
    if (!t) return send(res, 200, { ok: false, status: "Invalid", message: "This code is not in the sheet.", mode: "read-only", written: false });
    if (t.status.toLowerCase() === "used") {
      return send(res, 200, { ok: true, status: "Already Used", ticketNo: t.ticketNo, name: t.name, rollNo: t.rollNo, qrCode: t.qrCode, scannedAt: t.scannedAt, scannedBy: t.scannedBy, message: "This ticket was already scanned.", mode: APPS_SCRIPT_URL ? "apps-script" : "read-only", written: false });
    }
    return send(res, 200, { ok: true, status: "Valid", ticketNo: t.ticketNo, name: t.name, rollNo: t.rollNo, qrCode: t.qrCode, scannedAt: "", scannedBy: scanner, message: "Entry allowed.", mode: APPS_SCRIPT_URL ? "apps-script" : "read-only", written: false, note: "This scan was validated against the sheet but NOT written to it. It is marked Used on this device only." });
  } catch (e) {
    return send(res, 500, { ok: false, status: "Invalid", message: "Backend error: " + e.message });
  }
};
