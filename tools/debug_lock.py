from playwright.sync_api import sync_playwright
import time

SHELL = "/opt/pointwise-env/browsers/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"
URL = "http://127.0.0.1:8901/index.html"

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=SHELL, headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = b.new_page(viewport={"width": 1280, "height": 900})
    pg.on("console", lambda m: print("CONSOLE", m.type, m.text))
    pg.on("pageerror", lambda e: print("PAGEERROR", e))
    pg.goto(URL, wait_until="networkidle")

    def state(tag):
        info = pg.evaluate("""() => ({
            wire: document.querySelector('#wire').value,
            socket: document.querySelector('#socket').value,
            lockDisabled: document.querySelector('#lock').disabled,
            counter: document.querySelector('#counter').textContent,
            serial: document.querySelector('#serial').textContent,
            tray: document.querySelector('#tray').value,
        })""")
        print(tag, info, flush=True)

    pg.select_option("#tray", "split"); pg.click("#mount")
    for _ in range(16): pg.click("#scan")
    pg.select_option("#wire", "0"); pg.select_option("#socket", "0"); pg.click("#lock")
    for j in range(4):
        pg.select_option("#wire", "1"); pg.select_option("#socket", str(j))
    state("after split loop (B/4)")
    pg.select_option("#tray", "standard"); pg.click("#mount")
    state("after remount standard")
    for i in range(16):
        pg.click("#scan")
    state("after 16 scans (still B/4 selections)")
    pg.select_option("#wire", "0")
    state("after select wire A (socket still 3)")
    pg.select_option("#socket", "0")
    state("after select socket value 0")
    # try dispatching change manually
    pg.evaluate("""() => {
        const w=document.querySelector('#wire'), s=document.querySelector('#socket');
        w.value='0'; s.value='0';
        w.dispatchEvent(new Event('change',{bubbles:true}));
        s.dispatchEvent(new Event('change',{bubbles:true}));
    }""")
    state("after manual change dispatch")
    print("lock count:", pg.locator("#lock").count())
    b.close()
