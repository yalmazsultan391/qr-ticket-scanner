// GET /api/config -> how the backend is connected (no secrets, no codes).
const { SHEET_ID, SHEET_URL, SHEET_TABS, send } = require("./_sheet");
module.exports = async (req, res) => {
  send(res, 200, {
    ok: true,
    sheetId: SHEET_ID,
    sheetUrl: SHEET_URL,
    tabs: SHEET_TABS,
    appsScriptConfigured: !!process.env.APPS_SCRIPT_URL,
    mode: process.env.APPS_SCRIPT_URL ? "apps-script" : "read-only",
    vercelUrl: "https://qr-ticket-scanner.vercel.app",
  });
};
