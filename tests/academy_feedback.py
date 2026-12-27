"""GAME-08. Live HTTP/IndexedDB, controlled song clock, no hardware timing claim."""
import json
import os

from playwright.sync_api import sync_playwright
from scene_http import serve_build


def check_academy(page, url):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto(url)
    boot = "window.PulseApp && document.documentElement.dataset.academyReady==='true' && !PulseApp.busy"
    page.wait_for_function(boot)
    page.evaluate("""() => {
        const a=PulseApp;
        a.settings.keys[2]='KeyB';
        a.settings.judgmentProfile='precision';
        a.settings.graphicsQuality=0;
        a.applySettings();
    }""")
    page.locator("#academyButton").click()
    assert page.locator("[data-lesson]").count() == page.locator("[data-drill]").count() == 6
    assert "× · B" in page.locator("#academyKeys").inner_text()
    page.locator(".academy-help summary").click()
    assert "±25 ms" in page.locator(".academy-help").inner_text()
    for width, height in [(390, 844), (800, 520), (1280, 900)]:
        page.set_viewport_size({"width": width, "height": height})
        assert page.locator("#modal").evaluate("m=>m.scrollWidth<=m.clientWidth+1 && m.offsetWidth<=innerWidth")
    page.locator("#academyCalibrate").click()
    page.wait_for_selector("#calSave")
    assert page.locator("#calSave").is_disabled()
    page.locator("#closeModal").click()
    assert page.evaluate("!PulseApp.calibration && PulseApp.settings.inputOffset===0")
    print("PASS remapped controls, profile, three viewport widths and calibration cancellation")

    def start(selector):
        page.locator(selector).click()
        page.wait_for_function("PulseApp.view==='game' && !PulseApp.busy")
        page.evaluate("PulseApp.audio.pause(); PulseApp.audio.pausedAt=1.8")

    def finish(auto=False):
        page.evaluate("""async auto => {
            const a=PulseApp;
            a.audio.pausedAt=a.practice.to;
            a.engine.update(a.practice.to, auto);
            await a.finish();
        }""", auto)
        page.wait_for_selector("#academyAdvice")

    def back():
        page.locator("#backAcademy").click()
        page.wait_for_selector("#academyMedals")

    page.locator("#academyButton").click()
    start('[data-drill="slides"]')
    assert page.evaluate("""PulseApp.mode==='practice' && PulseApp.practice.academy==='slides'
        && PulseApp.practice.rate===.75 && (PulseApp.practice.to-PulseApp.practice.from)/.75===8""")
    page.evaluate("PulseApp.audio.pausedAt=2")
    page.keyboard.down("s")
    page.wait_for_function("document.getElementById('lyrics').textContent.includes('Garde la direction')")
    page.evaluate("PulseApp.audio.pausedAt=2.25")
    page.wait_for_function("PulseApp.engine.processed===2")
    page.keyboard.up("s")
    finish()
    assert "Maillon manqué" in page.locator("#academyAdvice").inner_text()
    assert page.evaluate("!PulseApp.v5State.academy.slides")
    print("PASS held direction validates one link, early release produces chain advice")

    start("#academyRetry")
    finish(True)
    assert page.evaluate("async()=>!(await PulseApp.store.get('settings','v5-state'))?.academy?.slides")
    back()
    start('[data-drill="holds"]')
    page.evaluate("PulseApp.audio.pausedAt=2")
    page.keyboard.down("d")
    page.wait_for_function("document.getElementById('lyrics').textContent.includes('Tiens △')")
    page.keyboard.up("d")
    finish(True)
    assert "Bonus HOLD de 300" in page.locator("#academyAdvice").inner_text()
    print("PASS no drill medals, immediate HOLD prompt and actual held bonus in the summary")
    back()
    start('[data-drill="pulse"]')
    for t in range(2, 8):
        page.evaluate("t=>PulseApp.audio.pausedAt=t+.04", t)
        page.keyboard.press("b")
    finish()
    assert "retard de 40 ms" in page.locator("#academyAdvice").inner_text()
    assert page.evaluate("PulseApp.settings.inputOffset===0")
    start("#academyContinue")
    assert page.evaluate("PulseApp.practice.rate===1 && PulseApp.practice.to===30")
    finish(True)
    assert "02 · Les quatre symboles" in page.locator("#academyContinue").inner_text()
    assert page.evaluate("""PulseApp.v5State.academy.pulse.completed &&
        PulseApp.v5State.academy.pulse.attempts===1 &&
        !PulseApp.scores.some(s=>s.songId===PulseApp.song.id)""")
    print("PASS consistent lateness advice, full lesson promotion and separate medal")

    page.reload()
    page.wait_for_function(boot)
    page.locator("#academyButton").click()
    assert "1 / 6" in page.locator("#academyMedals").inner_text()
    page.locator(".academy-help summary").click()
    with page.expect_download() as download:
        page.locator("#academyExport").click()
    assert download.value.suggested_filename.endswith(".pulsebundle")
    data = download.value.path().read_bytes()
    size = int.from_bytes(data[8:12], "little")
    progress = json.loads(data[44:44+size])["library"]["v5State"]["academy"]
    assert list(progress) == ["pulse"] and progress["pulse"]["completed"]
    assert not errors, errors
    assert not page.evaluate("!!PulseApp.frameError")
    print("PASS IndexedDB reload and downloaded library only include the full-speed medal")


if __name__ == "__main__":
    with serve_build() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM_PATH", "/usr/bin/chromium"),
            headless=True, args=["--disable-webgl", "--autoplay-policy=no-user-gesture-required"])
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        check_academy(page, url)
        browser.close()
