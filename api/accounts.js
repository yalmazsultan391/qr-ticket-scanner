// /api/accounts -> shared login accounts, stored in the Google Sheet
// "Accounts" tab and served by the Apps Script web app (Version 4).
// The app/web never see password hashes: list returns username, role and
// created only; login is verified server-side by Apps Script.
// No self-registration: create / remove / change-password all require
// the logged-in admin's username + password hash, verified by Apps Script.
// If Apps Script is not deployed yet (Version 3 or older), every call
// returns { shared: false } and the app falls back to the accounts saved
// on that device only, and says so in the Admin Dashboard.
const { send } = require("./_sheet");

const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL || "";

function validUsername(u) {
  return /^[a-z0-9][a-z0-9_.-]{2,31}$/i.test(u || "");
}
function validHash(h) {
  return /^[0-9a-f]{64}$/i.test(h || "");
}

async function viaAppsScript(body) {
  const res = await fetch(APPS_SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return null;
  return res.json();
}

/* Apps Script Version 3 answers any unknown action with
   { ok: false, message: "Unknown action." }. That is NOT a real
   login failure, it means Version 4 is not deployed yet, so the
   shared store is unavailable. */
function unknownAction(out) {
  return out && out.message === "Unknown action.";
}
const NOT_DEPLOYED = { ok: false, shared: false, message: "Shared accounts are not connected yet (Apps Script Version 4 is not deployed)." };

module.exports = async (req, res) => {
  if (req.method === "OPTIONS") { send(res, 200, { ok: true }); return; }
  try {
    if (!APPS_SCRIPT_URL) {
      return send(res, 200, { ok: false, shared: false, message: "Shared accounts are not connected yet (Apps Script Version 4 is not deployed)." });
    }
    let body = {};
    let action = "";
    if (req.method === "GET") {
      action = String((req.query && req.query.action) || "list").toLowerCase();
    } else if (req.method === "POST") {
      body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
      action = String(body.action || "").toLowerCase();
    } else {
      return send(res, 405, { ok: false, shared: false, message: "Method not allowed." });
    }

    if (action === "list" || action === "accounts_list") {
      const out = await viaAppsScript({ action: "accounts_list" });
      if (!out || !out.ok) return send(res, 200, { ok: false, shared: false, message: "Shared accounts are not connected yet (Apps Script Version 4 is not deployed)." });
      return send(res, 200, { ok: true, shared: true, accounts: out.accounts || [] });
    }

    if (action === "login" || action === "accounts_login") {
      const username = String(body.username || "").trim();
      const hash = String(body.hash || "").trim();
      if (!validUsername(username) || !validHash(hash)) {
        return send(res, 200, { ok: false, shared: true, message: "Wrong username or password." });
      }
      const out = await viaAppsScript({ action: "accounts_login", username, hash });
      if (!out || unknownAction(out)) return send(res, 200, NOT_DEPLOYED);
      return send(res, 200, { ok: !!out.ok, shared: true, role: out.role || null, username: out.username || null, message: out.message || "" });
    }

    if (action === "create" || action === "accounts_create" ||
        action === "remove" || action === "accounts_remove" ||
        action === "changepw" || action === "accounts_changepw") {
      const adminUser = String(body.adminUser || "").trim();
      const adminHash = String(body.adminHash || "").trim();
      if (!validUsername(adminUser) || !validHash(adminHash)) {
        return send(res, 200, { ok: false, shared: true, message: "Only an admin can do this. Sign in as admin again." });
      }
      const username = String(body.username || "").trim();
      const hash = String(body.hash || "").trim();
      if ((action === "create" || action === "accounts_create") && (!validUsername(username) || !validHash(hash))) {
        return send(res, 200, { ok: false, shared: true, message: "Username must be 3-32 characters, letters, numbers, _ . - only." });
      }
      if ((action === "changepw" || action === "accounts_changepw") && (!validUsername(username) || !validHash(hash))) {
        return send(res, 200, { ok: false, shared: true, message: "Invalid password." });
      }
      if ((action === "changepw" || action === "accounts_changepw") && username.toLowerCase() !== adminUser.toLowerCase()) {
        return send(res, 200, { ok: false, shared: true, message: "Only your own admin password can be changed here." });
      }
      if ((action === "remove" || action === "accounts_remove") && !validUsername(username)) {
        return send(res, 200, { ok: false, shared: true, message: "Invalid username." });
      }
      const apiAction = action.startsWith("accounts_") ? action
        : action === "create" ? "accounts_create"
        : action === "remove" ? "accounts_remove" : "accounts_changepw";
      const out = await viaAppsScript({
        action: apiAction,
        adminUser, adminHash, username,
        role: String(body.role || "gate").toLowerCase() === "admin" ? "admin" : "gate",
        hash,
      });
      if (!out || unknownAction(out)) return send(res, 200, NOT_DEPLOYED);
      return send(res, 200, { ok: !!out.ok, shared: true, username: out.username || username, role: out.role || null, message: out.message || "" });
    }

    return send(res, 200, { ok: false, shared: false, message: "Unknown action." });
  } catch (e) {
    return send(res, 500, { ok: false, shared: false, message: "Backend error: " + e.message });
  }
};
