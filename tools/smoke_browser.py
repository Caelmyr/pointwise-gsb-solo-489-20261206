import sys
from playwright.sync_api import sync_playwright

SHELL = "/opt/pointwise-env/browsers/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=SHELL, headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = b.new_page(viewport={"width": 390, "height": 844})
    pg.goto("about:blank")
    pg.set_content("<h1 id=x>ok</h1>")
    print("title:", pg.title(), "h1:", pg.inner_text("#x"))
    b.close()
print("smoke ok")
