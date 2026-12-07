// /api/accounts -> shared login accounts, stored in the Google Sheet
// "Accounts" tab and served by the Apps Script web app (Version 6).
// The app/web never see password hashes: list returns username, role,
// created and createdBy only; login is verified server-side by
// Apps Script. Sheet-direct creation also works: type Username, Role
// and Password in the sheet and Version 5 fills Hash, Created and
// Created By itself on the next list/login call.
// No self-registration: create / remove / change-password all require
// the logged-in admin's username + password hash, verified by Apps Script.
// If Apps Script is not deployed yet (Version 3 or older), every call
// returns { shared: false } and the app falls back to the accounts saved
// on that device only, and says so in the Admin Dashboard.
//
// Reliability (fixed 2026-12-07): the Vercel function can be killed by
// its own 10s limit while Apps Script is still cold, which used to come
// back to the phone as a dropped connection. The phone then saved the
// new account on that device only, so it never worked on another phone.
// Every call below now has a short timeout and one retry, and a write
// whose response was lost is NEVER reported as failed until the shared
// list has been checked: create/remove confirm against accounts_list,
// and a password change is confirmed by logging in with the new hash.
// A write that cannot be confirmed returns ok:false with shared:true
// and a "not confirmed, tap again" message, so the app can ask for a
// retry instead of inventing a local-only account.
const { send } = require("./_sheet");

const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL || "";
const CALL_TIMEOUT_MS = 4000; // inside Vercel's 10s limit, leaves room for one retry

function validUsername(u) {
  return /^[a-z0-9][a-z0-9_.-]{2,31}$/i.test(u || "");
}
/* Sheet usernames may be display names with spaces (Anas Gull,
   Mania Qamar were typed straight into the sheet). Login must accept
   those; app creation still uses the strict validUsername above. */
function validLoginUsername(u) {
  return /^[a-z0-9][a-z0-9 _.-]{2,31}$/i.test(u || "");
}
function validHash(h) {
  return /^[0-9a-f]{64}$/i.test(h || "");
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/* One call to Apps Script. Returns { out } on a clean JSON answer, or
   { error: true } when the connection dropped, timed out, or the body
   was truncated. A transport error says NOTHING about whether the
   server already applied the write, so callers must confirm state. */
async function callAppsScript(body) {
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), CALL_TIMEOUT_MS);
    const res = await fetch(APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    clearTimeout(to);
    if (!res.ok) return { error: true };
    const out = await res.json();
    return { out };
  } catch (e) {
    return { error: true };
  }
}

/* Call, retrying once on a transport error. For reads (list/login) a
   retry is always safe. Writes use confirmState() instead of a blind
   retry, see below. */
async function callWithRetry(body) {
  const first = await callAppsScript(body);
  if (!first.error) return first;
  await sleep(600);
  return callAppsScript(body);
}

async function listAccounts() {
  const { out, error } = await callWithRetry({ action: "accounts_list" });
  if (error || !out || !out.ok) return null;
  /* Strip everything except the public fields, even if the backend
     ever sent more: never a hash or a password to the phone. */
  return (out.accounts || []).map((a) => ({
    username: String(a.username || ""),
    role: String(a.role || "gate"),
    created: String(a.created || ""),
    createdBy: String(a.createdBy || ""),
  }));
}

async function accountExists(username) {
  const list = await listAccounts();
  if (!list) return null; // could not confirm
  return list.some((a) => String(a.username).toLowerCase() === String(username).toLowerCase());
}

/* Apps Script Version 5 or older answers any unknown action with
   { ok: false, message: "Unknown action." }. That is NOT a real
   login failure, it means Version 6 is not deployed yet, so the
   shared store is unavailable. */
function unknownAction(out) {
  return out && out.message === "Unknown action.";
}
const NOT_DEPLOYED = { ok: false, shared: false, message: "Shared accounts are not connected yet (Apps Script Version 6 is not deployed)." };

module.exports = async (req, res) => {
  if (req.method === "OPTIONS") { send(res, 200, { ok: true }); return; }
  try {
    if (!APPS_SCRIPT_URL) {
      return send(res, 200, { ok: false, shared: false, message: "Shared accounts are not connected yet (Apps Script Version 6 is not deployed)." });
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
      const accounts = await listAccounts();
      if (!accounts) return send(res, 200, { ok: false, shared: false, message: "Shared accounts are not connected yet (Apps Script Version 6 is not deployed)." });
      return send(res, 200, { ok: true, shared: true, accounts });
    }

    if (action === "login" || action === "accounts_login") {
      const username = String(body.username || "").trim();
      const hash = String(body.hash || "").trim();
      const password = String(body.password || "");
      if (!validLoginUsername(username) || !validHash(hash)) {
        return send(res, 200, { ok: false, shared: true, message: "Wrong username or password." });
      }
      const { out, error } = await callWithRetry({ action: "accounts_login", username, hash, password });
      if (error || unknownAction(out)) return send(res, 200, NOT_DEPLOYED);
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
      const payload = {
        action: apiAction,
        adminUser, adminHash, username,
        role: String(body.role || "gate").toLowerCase() === "admin" ? "admin" : "gate",
        hash,
      };
      /* Version 6: on create / change-password the app also sends the
         plain password, so Apps Script can store it in the sheet
         Password column. Never sent on remove, never logged anywhere,
         and never returned in a list response. */
      if (apiAction === "accounts_create" || apiAction === "accounts_changepw") {
        payload.password = String(body.password || "");
      }

      // First attempt, clean answer from the server: trust it as-is.
      // "Already exists" here means the name was taken BEFORE this
      // attempt, so it stays a rejection. The list-confirmation below
      // runs only after a TRANSPORT error, where the write may already
      // have happened and the answer was lost.
      let { out, error } = await callAppsScript(payload);
      if (!error && !unknownAction(out)) {
        return send(res, 200, { ok: !!out.ok, shared: true, username: out.username || username, role: out.role || null, message: out.message || "" });
      }
      if (!error && unknownAction(out)) return send(res, 200, NOT_DEPLOYED);

      // Transport error: the write may already have happened. Confirm
      // state before deciding, instead of reporting a failure.
      if (apiAction === "accounts_create") {
        const exists = await accountExists(username);
        if (exists === true) return send(res, 200, { ok: true, shared: true, username, role: payload.role, message: "" });
        if (exists === false) {
          const retry = await callAppsScript(payload);
          if (!retry.error && retry.out && retry.out.ok) return send(res, 200, { ok: true, shared: true, username, role: payload.role, message: "" });
          if (!retry.error && retry.out && /already exists/i.test(retry.out.message || "")) {
            const again = await accountExists(username);
            if (again === true) return send(res, 200, { ok: true, shared: true, username, role: payload.role, message: "" });
          }
        }
      } else if (apiAction === "accounts_remove") {
        const exists = await accountExists(username);
        if (exists === false) return send(res, 200, { ok: true, shared: true, username, role: null, message: "" });
        if (exists === true) {
          const retry = await callAppsScript(payload);
          if (!retry.error && retry.out && retry.out.ok) return send(res, 200, { ok: true, shared: true, username, role: null, message: "" });
          if (!retry.error && retry.out && /not found/i.test(retry.out.message || "")) {
            const again = await accountExists(username);
            if (again === false) return send(res, 200, { ok: true, shared: true, username, role: null, message: "" });
          }
        }
      } else if (apiAction === "accounts_changepw") {
        // The new password itself proves the change: try logging in
        // with it. If that works, the change happened.
        const check = await callAppsScript({ action: "accounts_login", username, hash });
        if (!check.error && check.out && check.out.ok) return send(res, 200, { ok: true, shared: true, username, role: null, message: "" });
        const retry = await callAppsScript(payload);
        if (!retry.error && retry.out && retry.out.ok) return send(res, 200, { ok: true, shared: true, username, role: null, message: "" });
        const check2 = await callAppsScript({ action: "accounts_login", username, hash });
        if (!check2.error && check2.out && check2.out.ok) return send(res, 200, { ok: true, shared: true, username, role: null, message: "" });
      }
      // Still not confirmed: tell the app to ask for a retry, do NOT
      // claim success and do NOT claim failure.
      return send(res, 200, { ok: false, shared: true, needsConfirm: true, username, message: "Connection dropped before the server confirmed it. Tap again to retry." });
    }

    return send(res, 200, { ok: false, shared: false, message: "Unknown action." });
  } catch (e) {
    return send(res, 500, { ok: false, shared: false, message: "Backend error: " + e.message });
  }
};
