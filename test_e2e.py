import asyncio
import os, json
from playwright.async_api import async_playwright

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome", args=["--no-sandbox"])
        pg = await b.new_page(viewport={"width": 390, "height": 844})
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append("console." + m.type + ": " + m.text) if m.type == "error" else None)
        await pg.goto("http://localhost:8766/", wait_until="networkidle")
        # login gate1 with the gate password (not published here)
        await pg.fill("#loginPass", os.environ.get("GATE_PASSWORD", "gate-password"))
        await pg.click("#loginBtn")
        # first login on this device: fingerprint enrol prompt appears, answer No
        await pg.wait_for_selector("#bioEnrolModal:not(.hidden)", timeout=8000)
        await pg.click("#bioEnrolNo")
        await pg.wait_for_selector("#appView:not(.hidden)", timeout=8000)
        # backend banner should show sheet stats
        await pg.wait_for_function("() => document.getElementById('backendBanner').textContent.includes('Online')", timeout=15000)
        banner = await pg.text_content("#backendBanner")
        print("BANNER:", banner)
        # manual scan: fresh code from sheet (Unused)
        await pg.fill("#manualCode", "CSWG23LHCFBM")
        await pg.click("#checkBtn")
        await pg.wait_for_function("() => document.getElementById('loginError') === null || true", timeout=2000)
        await pg.wait_for_timeout(2500)
        toast = await pg.text_content("#verdict") if await pg.query_selector("#verdict") else "(no #verdict)"
        print("TOAST1:", (toast or "").strip()[:200])
        body = await pg.text_content("body")
        print("VALID visible:", "VALID" in body)
        # scan same code again -> ALREADY USED (local check, read-only mode)
        await pg.fill("#manualCode", "CSWG-23LH-CFBM")
        await pg.click("#checkBtn")
        await pg.wait_for_timeout(2500)
        body2 = await pg.text_content("body")
        print("ALREADY USED visible on rescan:", "ALREADY USED" in body2)
        # Admin stats from sheet: re-login as admin (Admin tab is admin-only)
        await pg.click("#logoutBtn")
        await pg.wait_for_selector("#loginView:not(.hidden)", timeout=8000)
        await pg.select_option("#loginUser", "admin")
        await pg.fill("#loginPass", os.environ.get("ADMIN_PASSWORD", "admin-password"))
        await pg.click("#loginBtn")
        await pg.wait_for_selector("#bioEnrolModal:not(.hidden)", timeout=8000)
        await pg.click("#bioEnrolNo")
        await pg.wait_for_selector("#appView:not(.hidden)", timeout=8000)
        await pg.click("#tabAdmin")
        await pg.wait_for_timeout(2000)
        print("ADMIN total:", await pg.text_content("#statTotal"), "scanned:", await pg.text_content("#statScanned"), "remaining:", await pg.text_content("#statRemaining"))
        print("BACKEND STATUS:", (await pg.text_content("#backendStatus") or "").strip()[:220])
        # already-used code from sheet
        await pg.click("#tabScanner")
        await pg.fill("#manualCode", "CSWG-2A4U-PTKB")
        await pg.click("#checkBtn")
        await pg.wait_for_timeout(2500)
        body3 = await pg.text_content("body")
        print("Sheet-Used code shows ALREADY USED:", "ALREADY USED" in body3)
        # bogus code
        await pg.fill("#manualCode", "CSWG-BOGUS-1234")
        await pg.click("#checkBtn")
        await pg.wait_for_timeout(2500)
        body4 = await pg.text_content("body")
        print("Bogus code shows INVALID:", "INVALID" in body4)
        await pg.screenshot(path="/tmp/web_e2e.png")
        print("PAGE ERRORS:", errors[:5])
        await b.close()

asyncio.run(main())
