import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

SHELL = "/opt/pointwise-env/browsers/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"
URL = "http://127.0.0.1:8901/index.html"
OUT = Path("/workspace/deliverables")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=SHELL, headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pa = b.new_context(viewport={"width": 1280, "height": 900}).new_page()
    pa.on("pageerror", lambda e: print("PAGEERROR", e))
    pa.goto(URL, wait_until="networkidle")

    def st(tag):
        print(tag, pa.evaluate("""() => ({w:document.querySelector('#wire').value, s:document.querySelector('#socket').value,
            lock:document.querySelector('#lock').disabled, c:document.querySelector('#counter').textContent,
            serial:document.querySelector('#serial').textContent, tray:document.querySelector('#tray').value,
            msg:document.querySelector('#message').textContent})"""), flush=True)

    pa.select_option("#tray", "standard"); pa.click("#mount"); st("mount std")
    with pa.expect_download() as di: pa.click("#photo")
    di.value.save_as("/tmp/dbg-std.png")
    pa.select_option("#tray", "split"); pa.click("#mount"); st("mount split")
    with pa.expect_download() as di: pa.click("#photo")
    di.value.save_as("/tmp/dbg-split.png")
    for i in range(16): pa.click("#scan")
    st("split 16")
    with pa.expect_download() as di: pa.click("#raw")
    di.value.save_as("/tmp/dbg-split-reads.csv")
    pa.select_option("#wire", "0"); pa.select_option("#socket", "0")
    expect(pa.locator("#lock")).to_be_enabled()
    pa.click("#lock"); st("split A locked")
    for j in range(4):
        pa.select_option("#wire", "1")
        r = pa.select_option("#socket", str(j))
        print("  select socket", j, "returned", r, "-> value now", pa.eval_on_selector("#socket", "e=>e.value"),
              "lockDisabled", pa.locator("#lock").is_disabled(), flush=True)
    pa.screenshot(path="/tmp/dbg-split-cont.png", full_page=True)
    pa.select_option("#tray", "standard"); pa.click("#mount"); st("remount std")
    for i in range(16): pa.click("#scan")
    st("std 16")
    _ = pa.evaluate("""() => [...document.querySelectorAll('#matrix tr')].map(tr =>
        [...tr.querySelectorAll('td')].map(td => td.textContent + '|' + td.className))""")
    with pa.expect_download() as di: pa.click("#raw")
    di.value.save_as("/tmp/dbg-std-reads.csv")
    st("after std raw download")
    pa.select_option("#wire", "0"); st("after wire A")
    r = pa.select_option("#socket", "0")
    print("select socket 0 returned", r, flush=True)
    st("after socket 0")
    print("is_disabled:", pa.locator("#lock").is_disabled())
    try:
        expect(pa.locator("#lock")).to_be_enabled(timeout=3000)
        print("EXPECT ENABLED OK")
    except Exception as e:
        print("EXPECT FAILED:", str(e)[:300])
    b.close()
