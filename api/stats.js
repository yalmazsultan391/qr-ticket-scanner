// GET /api/stats -> { ok, total, used, remaining, byTab, mode }
// Total covers BOTH tabs: Sheet1 (300) + Final (1100) = 1400.
const { stats, send } = require("./_sheet");
module.exports = async (req, res) => {
  if (req.method === "OPTIONS") { send(res, 200, { ok: true }); return; }
  try {
    const s = await stats();
    send(res, 200, { ok: true, ...s, mode: process.env.APPS_SCRIPT_URL ? "apps-script" : "read-only" });
  } catch (e) {
    send(res, 500, { ok: false, total: 0, used: 0, remaining: 0, message: "Backend error: " + e.message });
  }
};
