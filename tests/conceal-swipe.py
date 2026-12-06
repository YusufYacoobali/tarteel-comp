"""Inspect the clipped incoming page during a real Chromium touch gesture."""
import argparse

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("url")
parser.add_argument("--chromium", default="/usr/bin/chromium")
args = parser.parse_args()

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=args.chromium, args=["--no-sandbox", "--disable-dev-shm-usage"]
    )
    for theme, roomy, motion in [
        ("Ivory", False, "no-preference"),
        ("Dark", True, "no-preference"),
        ("White", False, "reduce"),
    ]:
        page = browser.new_page(
            viewport={"width": 393, "height": 852}, has_touch=True,
            is_mobile=True, reduced_motion=motion,
        )
        page.goto(args.url)
        page.get_by_test_id("word-1:1:1").wait_for()
        if theme != "Ivory":
            page.get_by_label("Settings", exact=True).click()
            page.get_by_text(theme, exact=True).click()
            if roomy:
                page.get_by_label("Roomier reading", exact=True).click()
            page.go_back()
        page.evaluate("document.fonts.ready")
        incoming = page.get_by_test_id("mushaf-page-2")
        sizes = incoming.evaluate("""el => Object.fromEntries(
            [...el.querySelectorAll('[data-testid^="word-"]')].map(w =>
            [w.dataset.testid, w.getBoundingClientRect().width]))""")
        page.get_by_role("button", name="Practise", exact=True).click()
        page.get_by_text("Pages", exact=True).click()
        page.get_by_role("textbox").fill("2")
        page.get_by_text("Begin manual practice").click()

        cdp = page.context.new_cdp_session(page)

        def touch(kind, points):
            cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})

        for cancelled in (True, False):
            touch("touchStart", [{"x": 110, "y": 420}])
            for x in (135, 165, 210, 250, 320):
                touch("touchMove", [{"x": x, "y": 420}])
                page.wait_for_timeout(40)
            evidence = incoming.evaluate("""el => {
              const bounds = el.getBoundingClientRect();
              const words = [...el.querySelectorAll('[aria-label="Hidden word"]')].map(w => {
                const rect = w.getBoundingClientRect(), style = getComputedStyle(w);
                return {id:w.dataset.testid, x:rect.x, width:rect.width, color:style.color,
                    hidden:w.getAttribute("aria-hidden"), select:style.userSelect, text:w.textContent};
              });
              return {x:bounds.x, width:bounds.width, words};
            }""")
            assert -evidence["width"] < evidence["x"] < -0.1, evidence
            visible = [w for w in evidence["words"] if w["x"] < 393 and w["x"] + w["width"] > 0]
            assert visible
            for w in visible:
                assert w["text"] and w["width"] > 0 and abs(w["width"] - sizes[w["id"]]) < 0.1, w
                assert w["hidden"] == "true" and w["color"] == "rgba(0, 0, 0, 0)" and w["select"] == "none", w
            touch("touchCancel" if cancelled else "touchEnd", [])
            target = 1 if cancelled else 2
            page.wait_for_function(
                "n => Math.abs(document.querySelector('[data-testid=mushaf-page-'+n+']')?.getBoundingClientRect().x)<1",
                arg=target,
            )
            print(f"{theme}, roomy={roomy}, motion={motion}, cancelled={cancelled}: "
                  f"{len(visible)} concealed words retained their printed width at x={evidence['x']:.0f}.", flush=True)
        page.close()
    browser.close()
