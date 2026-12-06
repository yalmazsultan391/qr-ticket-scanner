#!/usr/bin/env python3
"""Patch the APK index.html into the shared online version.
One file serves both the web (Vercel) and the APK:
- online-first scan via /api/scan (same origin on web, Vercel URL in the APK)
- sheet stats via /api/stats, shown in Admin
- fingerprint: Android BiometricPrompt bridge first, WebAuthn passkey on web
- everything else (theme, layout, login, camera, toast, Credits) unchanged.
"""
import re, sys
SRC = "/home/hatch/workspace/ticket-scanner-full-apk/app/src/main/assets/index.html"
DST_WEB = "/home/hatch/workspace/ticket-scanner-web/public/index.html"
DST_APK = "/home/hatch/workspace/ticket-scanner-full-apk/app/src/main/assets/index.html"

s = open(SRC).read()
orig_len = len(s)

def rep(old, new, count=1):
    global s
    assert old in s, "NOT FOUND: " + old[:120]
    s = s.replace(old, new, count)

# ---------------------------------------------------------------- backend banner
rep(
  '<div class="tabs">',
  '<div id="backendBanner" class="muted" style="padding:4px 2px 0;font-size:12px">Checking sheet connection&hellip;</div>\n  <div class="tabs">'
)

# ---------------------------------------------------------------- offline notice -> live status
rep(
  '<div class="notice"><b>Offline notice:</b> This APK is the offline full app. Scans in it do NOT write to the Google Sheet live. Export the scan log CSV from Records and use it to update the sheet.</div>',
  '<div class="notice" id="backendStatus"><b>Sheet connection:</b> checking&hellip;</div>'
)

# ---------------------------------------------------------------- fingerprint text (web-aware)
rep(
  '<p class="muted">Fingerprint sign-in here is Android BiometricPrompt on this phone, not a web passkey. Enrolment is stored per account on this device.</p>',
  '<p class="muted">Fingerprint sign-in is Android BiometricPrompt in the app, and a WebAuthn passkey (fingerprint / face / PIN) on the web. Enrolment is stored per account on this device.</p>'
)

# ---------------------------------------------------------------- WebAuthn helpers + unified bio
old_bio = s[s.find("function deviceName(){"):s.find("/* Login screen fingerprint UI")]
assert old_bio.startswith("function deviceName(){"), "bio block start not found"
new_bio = '''function deviceName(){
  if(window.AndroidBiometric && AndroidBiometric.getDeviceName){ try{ return AndroidBiometric.getDeviceName(); }catch(e){} }
  return "This device";
}
function isBioEnrolled(user){ var b=loadBio(); return !!(b && b[user]); }
function webauthnAvailable(){
  return !!(window.isSecureContext && window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);
}
function b64url(buf){
  var b=new Uint8Array(buf); var str="";
  for(var i=0;i<b.length;i++) str+=String.fromCharCode(b[i]);
  return btoa(str).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");
}
function b64urlToBuf(str){
  str=str.replace(/-/g,"+").replace(/_/g,"/");
  while(str.length%4) str+="=";
  var bin=atob(str); var b=new Uint8Array(bin.length);
  for(var i=0;i<bin.length;i++) b[i]=bin.charCodeAt(i);
  return b.buffer;
}
async function webAuthnEnrol(user){
  var challenge=crypto.getRandomValues(new Uint8Array(32));
  var cred=await navigator.credentials.create({publicKey:{
    challenge:challenge, rp:{name:"Ticket Scanner", id:location.hostname},
    user:{id:new TextEncoder().encode(user), name:user, displayName:user},
    pubKeyCredParams:[{type:"public-key",alg:-7},{type:"public-key",alg:-257}],
    authenticatorSelection:{authenticatorAttachment:"platform", userVerification:"required"},
    timeout:60000, attestation:"none"}});
  return cred.id;
}
async function webAuthnLogin(user){
  var bio=loadBio(); var entry=bio[user];
  if(!entry || !entry.credId) throw new Error("No passkey registered for " + user + " on this device.");
  var challenge=crypto.getRandomValues(new Uint8Array(32));
  await navigator.credentials.get({publicKey:{
    challenge:challenge,
    allowCredentials:[{type:"public-key", id:b64urlToBuf(entry.credId)}],
    userVerification:"required", timeout:60000}});
  return true;
}
function bioAvailable(){
  if(window.AndroidBiometric){ try{ return String(AndroidBiometric.isAvailable()); }catch(e){ return "error"; } }
  if(webauthnAvailable()) return "available-webauthn";
  return "no_bridge";
}
function bioAvailMessage(avail){
  if(avail==="no_hardware") return "This device has no biometric hardware, so fingerprint login is not available. Use the password.";
  if(avail==="not_enrolled") return "No fingerprint is enrolled on this device. Enrol a fingerprint in the phone settings first, then try again.";
  if(avail==="not_secure") return "Set a screen lock on this device first, then try fingerprint login.";
  if(avail==="no_bridge") return "Fingerprint login is available only on a phone with biometric hardware, in the Android app or on this web app over HTTPS. Use the password to sign in here.";
  return "Fingerprint is not available on this device (" + avail + "). Use the password.";
}
async function startBioAuth(user, mode){
  hideError();
  var avail=bioAvailable();
  if(avail.indexOf("available")!==0){
    if(mode==="enrol"){ showBioEnrolError(bioAvailMessage(avail)); }
    else { showError(bioAvailMessage(avail)); }
    return false;
  }
  bioMode=mode;
  if(window.AndroidBiometric){
    try{ AndroidBiometric.authenticate(user); return true; }
    catch(e){
      bioMode=null;
      if(mode==="enrol"){ showBioEnrolError("Fingerprint could not start: " + e.message); }
      else { showError("Fingerprint could not start: " + e.message); }
      return false;
    }
  }
  /* Web: WebAuthn passkey (fingerprint / face / PIN) */
  try{
    if(mode==="enrol"){
      var credId=await webAuthnEnrol(user);
      var bio=loadBio(); bio[user]={device:deviceName(), date:pktNow(), credId:credId, webAuthn:true}; saveBio(bio);
    } else {
      await webAuthnLogin(user);
    }
    window.__bioSuccess(user);
    return true;
  }catch(e){
    bioMode=null;
    var msg=(e && e.name==="NotAllowedError") ? "Fingerprint was cancelled." : ("Fingerprint could not start: " + (e && e.message ? e.message : e));
    if(mode==="enrol"){ showBioEnrolError(msg); }
    else { showError(msg); }
    return false;
  }
}
'''
s = s.replace(old_bio, new_bio, 1)

# ---------------------------------------------------------------- online backend
# Insert backend helpers + backend-aware handleCode just before handleCode.
old_handle = "function handleCode(raw){"
assert old_handle in s
backend_js = '''/* ---- ONLINE BACKEND: one Google Sheet for app and web ----
   Web: same origin /api/scan and /api/stats (Vercel serverless).
   APK: https://qr-ticket-scanner.vercel.app/api (Vercel).
   The Vercel API forwards to the Apps Script web app when
   APPS_SCRIPT_URL is set (live write to the sheet). Until Yalmaz
   deploys Apps Script, it validates against the sheet CSV
   (read-only mode) and the scan is marked Used on this device only.
   A backend check runs once at load; if it fails, scans stay local,
   exactly as before, with no delay at the gate. */
var BACKEND_BASE = (window.AndroidBiometric ? "https://qr-ticket-scanner.vercel.app/api" : "/api");
var backendOnline = false, backendMode = "offline", backendStats = null;
async function backendFetch(path, body, timeoutMs){
  try{
    var ctrl=new AbortController(); var to=setTimeout(function(){ctrl.abort();}, timeoutMs||4000);
    var opts={method: body ? "POST" : "GET", signal: ctrl.signal};
    if(body){ opts.headers={"Content-Type":"application/json"}; opts.body=JSON.stringify(body); }
    var r=await fetch(BACKEND_BASE + path, opts); clearTimeout(to);
    if(!r.ok) return null; return await r.json();
  }catch(e){ return null; }
}
async function refreshBackendStatus(){
  var data=await backendFetch("/stats", null, 5000);
  var banner=document.getElementById("backendBanner");
  var statusEl=document.getElementById("backendStatus");
  if(data && data.ok){
    backendOnline=true; backendMode=data.mode||"read-only"; backendStats=data;
    var t="Online, sheet connected: " + data.total + " tickets, " + data.used + " used, " + data.remaining + " remaining";
    if(backendMode==="apps-script") t+=" (live write to Google Sheet)";
    else t+=" (read-only: Apps Script not deployed yet, scans are validated against the sheet and marked Used on this device only)";
    if(banner) banner.textContent=t;
    if(statusEl) statusEl.innerHTML="<b>Sheet connection:</b> " + t;
    var st=document.getElementById("statTotal"); if(st) st.textContent=String(data.total);
    var ss=document.getElementById("statScanned"); if(ss) ss.textContent=String(data.used);
    var sr=document.getElementById("statRemaining"); if(sr) sr.textContent=String(data.remaining);
  } else {
    backendOnline=false; backendMode="offline";
    if(banner) banner.textContent="Offline mode: sheet not reachable, scans are saved on this device only.";
    if(statusEl) statusEl.innerHTML="<b>Sheet connection:</b> offline, scans are saved on this device only.";
  }
}
function handleCodeOnlineResult(code, user, res, log){
  var t=CODE_MAP[code];
  var now=pktNow();
  if(!res || !res.ok){
    showVerdict("invalid","INVALID", code + " is not in the ticket list.");
    log.unshift({code:code, ticket:"", name:"", roll:"", result:"INVALID", time:now, by:user});
    saveLog(log); renderRecords(); return;
  }
  if(res.status==="Already Used"){
    var scanned=loadScanned();
    scanned[code]={time:res.scannedAt||now, by:res.scannedBy||user, ticket:res.ticketNo||(t?t.ticket:"")};
    saveScanned(scanned);
    showVerdict("used","ALREADY USED", code + " already entered at " + (res.scannedAt||"") + " by " + (res.scannedBy||"") + ".");
    playAlreadyUsedBeep();
    if(scanning) showCamVerdict("ALREADY SCANNED","used");
    log.unshift({code:code, ticket:res.ticketNo||"", name:res.name||"", roll:res.rollNo||"", result:"ALREADY USED", time:now, by:user});
    saveLog(log); renderRecords(); return;
  }
  /* Valid, written to the sheet by the backend (or validated read-only) */
  var scanned2=loadScanned();
  scanned2[code]={time:res.scannedAt||now, by:res.scannedBy||user, ticket:res.ticketNo||(t?t.ticket:"")};
  saveScanned(scanned2);
  log.unshift({code:code, ticket:res.ticketNo||"", name:res.name||"", roll:res.rollNo||"", result:"VALID", time:now, by:user});
  saveLog(log);
  showVerdict("valid","VALID", code + " entered at " + (res.scannedAt||now) + " by " + (res.scannedBy||user) + ".");
  if(scanning) showCamVerdict("VALID","valid");
  renderRecords(); renderAdmin();
}
async function handleCode(raw){
  var code=normalise(raw);
  var user=currentUser() || "unknown";
  var log=loadLog();
  if(backendOnline){
    var res=await backendFetch("/scan", {code:code, scanner:user}, 4000);
    if(res){ handleCodeOnlineResult(code, user, res, log); return; }
    backendOnline=false; /* fall through to local on a failed call */
  }
  handleCodeLocal(code, user, log);
}
function handleCodeLocal(code, user, log){
'''
s = s.replace(old_handle, backend_js, 1)
# The original handleCode body now belongs to handleCodeLocal. Its first
# lines re-declared code/user/log from `raw`, which does not exist there,
# so strip those three declarations (the parameters already carry them).
old_local_head = '''function handleCodeLocal(code, user, log){

  var code=normalise(raw);
  var user=currentUser() || "unknown";
  var scanned=loadScanned();
  var log=loadLog();'''
new_local_head = '''function handleCodeLocal(code, user, log){
  var scanned=loadScanned();'''
assert old_local_head in s, "handleCodeLocal head not found"
s = s.replace(old_local_head, new_local_head, 1)

# Local Used check FIRST in handleCode, so a second scan is ALREADY USED
# even in read-only mode (sheet unchanged) without a backend call.
rep(
  '''  var log=loadLog();
  if(backendOnline){''',
  '''  var log=loadLog();
  var already=loadScanned()[code];
  if(already){
    showVerdict("used","ALREADY USED", code + " already entered at " + already.time + " by " + already.by + ".");
    playAlreadyUsedBeep();
    if(scanning) showCamVerdict("ALREADY SCANNED","used");
    log.unshift({code:code, ticket:already.ticket||"", name:"", roll:"", result:"ALREADY USED", time:pktNow(), by:user});
    saveLog(log); renderRecords(); return;
  }
  if(backendOnline){'''
)

# Refresh backend status on load (after the existing init code at the end).
rep(
  "updateScanTravel();\nupdateKbdMode();",
  "updateScanTravel();\nupdateKbdMode(); refreshBackendStatus();"
)
# And when Admin opens, refresh stats too.
rep(
  'if(name==="Admin") renderAdmin();',
  'if(name==="Admin"){ renderAdmin(); refreshBackendStatus(); }'
)

open(DST_WEB, "w").write(s)
open(DST_APK, "w").write(s)
print("patched", orig_len, "->", len(s))
print("backend refs:", s.count("BACKEND_BASE"), "webauthn:", s.count("webAuthn"), "handleCodeLocal:", s.count("handleCodeLocal"))
