#!/usr/bin/env python3
"""Drive the real Comb Works bench (index.html + src/*.mjs) through the full
task chain using the bundled headless Chromium via Playwright.

Every state change goes through the page's own buttons / file input, so the
produced downloads are the real exporters (paper.mjs) and the localStorage /
file reopen chain is exercised for real at a 390px phone width.

Selection note: this Playwright build matches a bare string against option
value OR label; the socket <select> has labels '1'..'4' and values '0'..'3',
so every choice here uses an explicit, unambiguous label (wire letter, mouth
number label, tray/comb display name).
"""
import json
import sys
import traceback
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

ROOT = Path("/workspace")
OUT = ROOT / "deliverables"
IMG = OUT / "images"
CKPT = OUT / "checkpoints"
for d in (OUT, IMG, CKPT):
    d.mkdir(parents=True, exist_ok=True)

URL = "http://127.0.0.1:8901/index.html"
SHELL = "/opt/pointwise-env/browsers/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"
MOUTHS = ["1", "2", "3", "4"]

log = {"checks": [], "artifacts": [], "console": [], "page_errors": []}
failures = []


def check(name, cond, detail=""):
    ok = bool(cond)
    log["checks"].append({"name": name, "ok": ok, "detail": str(detail)[:800]})
    print(f"[{'PASS' if ok else 'FAIL'}] {name} {'' if ok else detail}", flush=True)
    if not ok:
        failures.append(name)


def grab(page, trigger, dest, label):
    dest = Path(dest)
    with page.expect_download(timeout=20000) as di:
        trigger()
    dl = di.value
    dl.save_as(str(dest))
    rec = {"label": label, "path": str(dest), "suggested": dl.suggested_filename,
           "bytes": dest.stat().st_size}
    log["artifacts"].append(rec)
    print(f"[DOWNLOAD] {label} -> {dest.name} ({rec['bytes']} B, suggested {dl.suggested_filename})", flush=True)
    return rec


def text_of(page, sel):
    return page.locator(sel).inner_text(timeout=5000)


def rows(page, sel):
    return page.locator(f"{sel} tr").all_inner_texts()


def pick(page, selector, label):
    """Select by exact visible option label and return the resulting value."""
    page.select_option(selector, label=label)
    return page.eval_on_selector(selector, "e => e.value")


def lock_pair(page, wire, mouth):
    """Choose named wire + mouth label via the real selects, wait until the
    bench itself says the lock is legal (canFit against probed reads), click."""
    wv = pick(page, "#wire", wire)
    sv = pick(page, "#socket", mouth)
    expect(page.locator("#lock")).to_be_enabled(timeout=8000)
    page.click("#lock")
    print(f"[LOCK] {wire} -> mouth {mouth} (select values wire={wv}, socket={sv})", flush=True)


def reload_reopen(page, tag):
    page.reload(wait_until="load")
    page.wait_for_selector("#reopen", timeout=10000)
    page.click("#reopen")
    expect(page.locator("#message")).to_have_text("Bench reopened.", timeout=8000)
    print(f"[REOPEN] {tag}: localStorage reopen restored state", flush=True)


def main():
    BENCH_ID = None
    ALPHA_SEAL = BETA_SEAL = None
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=SHELL, headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
        )

        # ---------- Context A: ordinary desktop entry, tray work ----------
        a = browser.new_context(viewport={"width": 1280, "height": 900})
        pa = a.new_page()
        pa.on("console", lambda m: log["console"].append(f"{m.type}: {m.text}"))
        pa.on("pageerror", lambda e: log["page_errors"].append(repr(e)))
        pa.goto(URL, wait_until="networkidle")

        # Install Standard (the page already defaults to it; press Mount for real).
        pick(pa, "#tray", "Standard tray")
        pa.click("#mount")
        expect(pa.locator("#serial")).to_have_text("ST-463")
        check("A: Standard tray mounted shows ST-463", text_of(pa, "#serial") == "ST-463")
        grab(pa, lambda: pa.click("#photo"), IMG / "standard-count-tally.png", "Standard old count diagram")

        # Install Split and export its count diagram.
        pick(pa, "#tray", "Split tray")
        pa.click("#mount")
        expect(pa.locator("#serial")).to_have_text("SP-498")
        check("A: Split tray mounted shows SP-498", text_of(pa, "#serial") == "SP-498")
        grab(pa, lambda: pa.click("#photo"), IMG / "split-count-tally.png", "Split old count diagram")

        # Probe Split one socket at a time (16 real reads) and export raw reads.
        for _ in range(16):
            pa.click("#scan")
        check("A: Split reached 16/16 reads", "16 / 16" in text_of(pa, "#counter"), text_of(pa, "#counter"))
        log["split_matrix_dom"] = pa.evaluate(
            """() => [...document.querySelectorAll('#matrix tr')].map(tr =>
                [...tr.querySelectorAll('td')].map(td => td.textContent + '|' + td.className))"""
        )
        grab(pa, lambda: pa.click("#raw"), OUT / "03-split-socket-reads-16.csv", "Split raw 16 reads")

        # Split contention: A->mouth1 can lock; after that B has no legal socket.
        lock_pair(pa, "A", "1")
        split_b_disabled = []
        for mouth in MOUTHS:
            pick(pa, "#wire", "B")
            pick(pa, "#socket", mouth)
            split_b_disabled.append(pa.locator("#lock").is_disabled())
        check("A: Split B cannot lock any of 4 sockets after A takes mouth 1",
              split_b_disabled == [True, True, True, True], json.dumps(split_b_disabled))
        pa.screenshot(path=str(IMG / "split-contention.png"), full_page=True)

        # Re-mount Standard as the working tray and probe all 16 sockets truly.
        pick(pa, "#tray", "Standard tray")
        pa.click("#mount")
        expect(pa.locator("#serial")).to_have_text("ST-463")
        for _ in range(16):
            pa.click("#scan")
        check("A: Standard reached 16/16 reads", "16 / 16" in text_of(pa, "#counter"), text_of(pa, "#counter"))
        log["standard_matrix_dom"] = pa.evaluate(
            """() => [...document.querySelectorAll('#matrix tr')].map(tr =>
                [...tr.querySelectorAll('td')].map(td => td.textContent + '|' + td.className))"""
        )
        unread = [c for row in log["standard_matrix_dom"][1:] for c in row[1:] if c.startswith("Unread")]
        check("A: every Standard cell has a true read (no Unread)", unread == [], json.dumps(unread))
        grab(pa, lambda: pa.click("#raw"), OUT / "02-standard-socket-reads-16.csv", "Standard raw 16 reads")

        # Lock the two already-decided cores on the fully probed Standard tray.
        lock_pair(pa, "A", "1")
        lock_pair(pa, "B", "4")
        sealed_txt = text_of(pa, "#sealed")
        check("A: A1 B4 locked, 2/4 wired", "2 / 4 wired" in sealed_txt, sealed_txt)
        locked_cells = pa.evaluate(
            """() => [...document.querySelectorAll('#matrix td.locked')].map(td => td.textContent)"""
        )
        check("A: matrix shows exactly two Locked cells", locked_cells == ["Locked", "Locked"], json.dumps(locked_cells))
        check("A: prefix live metrics bias=4 pairs=0",
              text_of(pa, "#bias").startswith("4 / 9") and text_of(pa, "#pairs").startswith("0 / 3"),
              f"{text_of(pa, '#bias')} | {text_of(pa, '#pairs')}")

        # Save bench (localStorage) and prove the Reopen chain on the ordinary entry.
        pa.click("#save")
        expect(pa.locator("#message")).to_have_text("Bench saved.")
        pa.reload(wait_until="load")
        pa.click("#reopen")
        expect(pa.locator("#message")).to_have_text("Bench reopened.", timeout=8000)
        check("A: localStorage Reopen restores 16 reads", "16 / 16" in text_of(pa, "#counter"), text_of(pa, "#counter"))
        check("A: localStorage Reopen restores A1 B4", "2 / 4 wired" in text_of(pa, "#sealed"), text_of(pa, "#sealed"))
        saved_pack = pa.evaluate("() => localStorage.getItem('comb-works-v1')")
        log["local_storage_pack_len"] = len(saved_pack or "")
        grab(pa, lambda: pa.click("#export"), OUT / "01-handoff-prefix-A1-B4.json", "Handoff work order (A1 B4 locked)")
        handoff = json.loads((OUT / "01-handoff-prefix-A1-B4.json").read_text())
        BENCH_ID = handoff["id"]
        log["bench_id"] = BENCH_ID
        check("A: handoff pack = standard, 16 reads, fit A1 then B4",
              handoff["key"] == "standard" and
              [e for e in handoff["events"] if e[0] == "fit"] == [["fit", 0, 0], ["fit", 1, 3]] and
              sum(1 for e in handoff["events"] if e[0] == "read") == 16,
              f"id={BENCH_ID} events={len(handoff['events'])}")
        pa.screenshot(path=str(IMG / "desktop-handoff-locked.png"), full_page=True)
        a.close()

        # ---------- Context B: phone (390px) opens the handoff file ----------
        m = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=3,
            is_mobile=True, has_touch=True,
            user_agent=("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
                        "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"),
        )
        pm = m.new_page()
        pm.on("console", lambda msg: log["console"].append(f"phone {msg.type}: {msg.text}"))
        pm.on("pageerror", lambda e: log["page_errors"].append(f"phone {e!r}"))
        pm.goto(URL, wait_until="networkidle")
        pm.set_input_files("#open", str(OUT / "01-handoff-prefix-A1-B4.json"))
        expect(pm.locator("#message")).to_have_text("Bench reopened.", timeout=8000)
        check("Phone: opens handoff file at 390px", text_of(pm, "#message") == "Bench reopened.")
        check("Phone: restored original tray ST-463", text_of(pm, "#serial") == "ST-463", text_of(pm, "#serial"))
        check("Phone: restored 16 true reads", "16 / 16" in text_of(pm, "#counter"))
        check("Phone: restored locked prefix 2/4", "2 / 4 wired" in text_of(pm, "#sealed"), text_of(pm, "#sealed"))
        check("Phone: prefix metrics bias=4 pairs=0",
              text_of(pm, "#bias").startswith("4 / 9") and text_of(pm, "#pairs").startswith("0 / 3"),
              f"{text_of(pm, '#bias')} | {text_of(pm, '#pairs')}")
        pm.screenshot(path=str(IMG / "phone-handoff-locked.png"), full_page=True)

        # ===== Adopt plan ALPHA (fewest overlaps): C->2, D->3 =====
        lock_pair(pm, "C", "2")
        lock_pair(pm, "D", "3")
        check("Alpha: live net bias=9/9", text_of(pm, "#bias") == "9 / 9", text_of(pm, "#bias"))
        check("Alpha: live net pairs=2/3", text_of(pm, "#pairs") == "2 / 3", text_of(pm, "#pairs"))
        check("Alpha: all four wired before seal", "4 / 4 wired" in text_of(pm, "#sealed"), text_of(pm, "#sealed"))
        pm.locator("#diagram").screenshot(path=str(IMG / "diagram-alpha-A1B4C2D3.png"))
        ALPHA_SEAL = f"{BENCH_ID}-1.4.2.3"
        pm.click("#seal")
        expect(pm.locator("#sealed")).to_have_text(ALPHA_SEAL, timeout=8000)
        check("Alpha: sealed and stamped id", text_of(pm, "#sealed") == ALPHA_SEAL, text_of(pm, "#sealed"))
        pm.screenshot(path=str(IMG / "alpha-sealed.png"), full_page=True)
        grab(pm, lambda: pm.click("#route"), OUT / "06-sealed-route-A1B4C2D3.csv", "Alpha sealed route CSV")
        grab(pm, lambda: pm.click("#export"), OUT / "05-adopted-alpha-bench-sealed.json", "Adopted alpha bench JSON")

        # ===== Flat comb: marks [0,6] half-ticks -> physical 0,3; windows 0-3, 3-6 =====
        pick(pm, "#comb", "Flat comb")
        pm.click("#install")
        expect(pm.locator("#receiver")).to_contain_text("FC-3 · unread · 0/0 swept · pending")
        pm.click("#mark")
        pm.click("#mark")
        expect(pm.locator("#receiver")).to_contain_text("FC-3 · 0, 3 · 0/2 swept · ready")
        pm.click("#sweep")  # window [0,6] half = physical [0,3]: BC at x=2
        wr = rows(pm, "#windows")
        check("Flat: window 1 is 0 to 3 with BC@2 count 1",
              len(wr) == 1 and "0 to 3" in wr[0] and "BC" in wr[0] and "2" in wr[0] and wr[0].endswith("1"),
              json.dumps(wr))
        # Checkpoint: save after one swept window, reload, reopen, continue from position.
        pm.click("#save")
        expect(pm.locator("#message")).to_have_text("Bench saved.")
        grab(pm, lambda: pm.click("#export"), CKPT / "flat-after-window1.json", "Flat checkpoint after window 1")
        reload_reopen(pm, "flat/after-window1")
        wr = rows(pm, "#windows")
        check("Flat reopen: first window row survives", len(wr) == 1 and "0 to 3" in wr[0], json.dumps(wr))
        expect(pm.locator("#receiver")).to_contain_text("1/2 swept · ready")
        pm.locator("#windows").screenshot(path=str(IMG / "flat-checkpoint-reopen.png"))
        pm.click("#sweep")  # window [6,12] half = physical [3,6]: BD at x=4
        wr = rows(pm, "#windows")
        check("Flat: window 2 is 3 to 6 with BD@4 count 1",
              len(wr) == 2 and "3 to 6" in wr[1] and "BD" in wr[1] and "4" in wr[1] and wr[1].endswith("1"),
              json.dumps(wr))
        expect(pm.locator("#receiver")).to_contain_text("2/2 swept · accept")
        pm.screenshot(path=str(IMG / "comb-flat-accept.png"), full_page=True)
        expect(pm.locator("#issue")).to_be_enabled()
        pm.click("#issue")
        expect(pm.locator("#slip")).to_be_enabled()
        grab(pm, lambda: pm.click("#slip"), OUT / "07-comb-flat-accept-slip.csv", "Flat accept slip")
        grab(pm, lambda: pm.click("#export"), OUT / "08-bench-flat-accept.json", "Flat accept bench JSON")

        # ===== Shifted comb: marks [3,9] half -> physical 1.5,4.5; windows [0,1.5],[1.5,4.5],[4.5,6] =====
        pick(pm, "#comb", "Shifted comb")
        pm.click("#install")
        pm.click("#mark")
        pm.click("#mark")
        expect(pm.locator("#receiver")).to_contain_text("SC-3 · 1.5, 4.5 · 0/3 swept · ready")
        pm.click("#sweep")  # edge partial window [0,3] half -> physical [0,1.5]: empty
        wr = rows(pm, "#windows")
        check("Shift: edge window 0 to 1.5 is empty",
              len(wr) == 1 and "0 to 1.5" in wr[0] and wr[0].rstrip().endswith("0"), json.dumps(wr))
        pm.click("#save")
        expect(pm.locator("#message")).to_have_text("Bench saved.")
        grab(pm, lambda: pm.click("#export"), CKPT / "shift-after-window1.json", "Shift checkpoint after window 1")
        reload_reopen(pm, "shift/after-window1")
        wr = rows(pm, "#windows")
        check("Shift reopen: one swept window survives, cursor at window 2",
              len(wr) == 1 and "0 to 1.5" in wr[0], json.dumps(wr))
        expect(pm.locator("#receiver")).to_contain_text("1/3 swept · ready")
        pm.click("#sweep")  # first overload window [3,9] half -> physical [1.5,4.5]: BC@2 + BD@4 = 2 pairs
        wr = rows(pm, "#windows")
        check("Shift: first exceeding window 1.5 to 4.5 records BC,BD at 2,4 with count 2",
              len(wr) == 2 and "1.5 to 4.5" in wr[1] and "BC, BD" in wr[1] and "2, 4" in wr[1]
              and wr[1].rstrip().endswith("2"), json.dumps(wr))
        expect(pm.locator("#receiver")).to_contain_text("reject")
        check("Shift: sweep stops (next disabled) and issue enabled after first overload",
              pm.locator("#sweep").is_disabled() and pm.locator("#issue").is_enabled())
        pm.screenshot(path=str(IMG / "comb-shift-reject.png"), full_page=True)
        pm.click("#issue")
        grab(pm, lambda: pm.click("#slip"), OUT / "10-comb-shift-reject-slip.csv", "Shift reject slip")
        grab(pm, lambda: pm.click("#export"), OUT / "11-bench-shift-reject.json", "Shift reject bench JSON")
        shift_slip = (OUT / "10-comb-shift-reject-slip.csv").read_text()
        check("Shift slip carries parent seal, ticks 3|9, reject window 3,9 pairs BC|BD positions 2|4",
              f"{ALPHA_SEAL},SC-3,3|9,reject,3,9,2,BC|BD,2|4" in shift_slip, shift_slip.strip())

        # ===== Covered comb: first mark real [3], second mark covered -> null, must wait =====
        pick(pm, "#comb", "Covered comb")
        pm.click("#install")
        pm.click("#mark")  # real first tick = 3 half -> physical 1.5
        expect(pm.locator("#receiver")).to_contain_text("CC-3 · 1.5 · 0/0 swept · pending")
        pm.click("#save")
        expect(pm.locator("#message")).to_have_text("Bench saved.")
        grab(pm, lambda: pm.click("#export"), CKPT / "covered-after-mark1.json", "Covered checkpoint after mark 1")
        reload_reopen(pm, "covered/after-mark1")
        expect(pm.locator("#receiver")).to_contain_text("CC-3 · 1.5")
        check("Covered reopen: first real mark kept and Read next mark still available",
              pm.locator("#mark").is_enabled())
        pm.click("#mark")  # second mark is covered -> null
        expect(pm.locator("#receiver")).to_contain_text("CC-3 · 1.5, covered · 0/0 swept · pending")
        check("Covered: mark/sweep/issue all disabled while a mark cannot be located",
              pm.locator("#mark").is_disabled() and pm.locator("#sweep").is_disabled()
              and pm.locator("#issue").is_disabled())
        pm.screenshot(path=str(IMG / "comb-covered-wait.png"), full_page=True)
        pm.click("#save")
        expect(pm.locator("#message")).to_have_text("Bench saved.")
        grab(pm, lambda: pm.click("#export"), OUT / "13-comb-covered-missing-mark.json", "Covered pending bench (missing mark fact)")

        # ===== Plan BETA (preserve bias): same prefix reopened from the handoff file =====
        pm.set_input_files("#open", str(OUT / "01-handoff-prefix-A1-B4.json"))
        expect(pm.locator("#message")).to_have_text("Bench reopened.", timeout=8000)
        check("Phone: handoff reopened again for the second shift's true continuation",
              "2 / 4 wired" in text_of(pm, "#sealed"), text_of(pm, "#sealed"))
        lock_pair(pm, "C", "3")   # C -> mouth 3
        lock_pair(pm, "D", "2")   # D -> mouth 2
        check("Beta: live net bias=6/9", text_of(pm, "#bias") == "6 / 9", text_of(pm, "#bias"))
        check("Beta: live net pairs=3/3 (triple point)", text_of(pm, "#pairs") == "3 / 3", text_of(pm, "#pairs"))
        pm.locator("#diagram").screenshot(path=str(IMG / "diagram-beta-A1B4C3D2.png"))
        BETA_SEAL = f"{BENCH_ID}-1.4.3.2"
        pm.click("#seal")
        expect(pm.locator("#sealed")).to_have_text(BETA_SEAL, timeout=8000)
        check("Beta: sealed and stamped id", text_of(pm, "#sealed") == BETA_SEAL, text_of(pm, "#sealed"))
        pm.screenshot(path=str(IMG / "beta-sealed.png"), full_page=True)
        grab(pm, lambda: pm.click("#route"), OUT / "15-sealed-route-beta-A1B4C3D2.csv", "Beta sealed route CSV")
        grab(pm, lambda: pm.click("#export"), OUT / "14-beta-plan-bench-sealed.json", "Beta plan bench JSON")

        m.close()
        browser.close()

    log["bench_id"] = BENCH_ID
    log["alpha_seal"] = ALPHA_SEAL
    log["beta_seal"] = BETA_SEAL
    log["failures"] = failures
    (OUT / "chain-run-log.json").write_text(json.dumps(log, ensure_ascii=False, indent=2))
    print(f"\n{len(log['checks'])} checks, {len(failures)} failures: {failures}", flush=True)
    if log["page_errors"]:
        print("PAGE ERRORS:", log["page_errors"], flush=True)
    return 1 if failures or log["page_errors"] else 0


if __name__ == "__main__":
    try:
        rc = main()
    except Exception:
        traceback.print_exc()
        log["fatal"] = traceback.format_exc()
        (OUT / "chain-run-log.json").write_text(json.dumps(log, ensure_ascii=False, indent=2))
        rc = 2
    sys.exit(rc)
