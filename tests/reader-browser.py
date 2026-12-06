"""Exercise the production web export. Requires Playwright, Chromium, and an HTTP-served dist/."""

import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("url")
parser.add_argument("--chromium")
parser.add_argument("--width", type=int, default=393)
parser.add_argument("--height", type=int, default=852)
parser.add_argument("--animated", action="store_true")
parser.add_argument("--screenshots", type=Path)
parser.add_argument(
    "--all-pages",
    action="store_true",
    help="Check every printed ayah line and word box",
)
args = parser.parse_args()
if args.screenshots:
    args.screenshots.mkdir(parents=True, exist_ok=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=args.chromium, args=["--no-sandbox", "--disable-dev-shm-usage"]
    )
    page = browser.new_page(
        viewport={"width": args.width, "height": args.height},
        reduced_motion="no-preference" if args.animated else "reduce",
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(args.url)
    page.get_by_test_id("word-1:1:1").wait_for()
    page.evaluate("document.fonts.ready")

    def snap(name):
        if args.screenshots:
            page.screenshot(path=str(args.screenshots / (name + ".png")))

    def jump(number):
        page.get_by_role("button", name="Open Quran library").click()
        page.get_by_label("Page or ayah").fill(str(number))
        page.get_by_text("Go", exact=True).click()
        page.get_by_test_id(f"mushaf-page-{number}").wait_for()
        page.get_by_label(f"Page {number}, navigate").wait_for()

    def words(n):
        return page.get_by_test_id(f"mushaf-page-{n}").locator('[data-testid^="word-"]')

    def geometry(n):
        return words(n).evaluate_all("""els => els.map(e => {
            const b=e.getBoundingClientRect();return [e.dataset.testid,b.x,b.y,b.width,b.height];
        })""")

    def check(n):
        rows = page.get_by_test_id(f"mushaf-page-{n}").locator(
            '[data-testid^="mushaf-line-"]'
        )
        assert 0 < rows.count() <= 13
        assert page.locator('[data-testid^="mushaf-page-"]').count() <= 3
        for key, x, y, w, h in geometry(n):
            assert x >= -0.1 and x + w <= args.width + 1 and h > 0 and w > 0, (
                n,
                key,
                x,
                w,
            )
        assert words(n).evaluate_all(
            "els => els.every(e=>e.scrollWidth <= e.clientWidth+1)"
        ), f"clipping on page {n}"

    def settled(n):
        page.wait_for_function(
            """n => Math.abs(document.querySelector('[data-testid="mushaf-page-'+n+'"]')?.getBoundingClientRect().x) < .1""",
            arg=n,
        )

    if args.all_pages:
        chunks = Path(__file__).resolve().parents[1] / "src/data/generated"
        sources = sorted(
            chunks.glob("pages-*.json"), key=lambda f: int(f.stem.split("-")[1])
        )
        pages = [p for f in sources for p in json.loads(f.read_text())]
        assert len(pages) == 847
        total_words = 0
        total_lines = 0
        page.context.set_offline(True)
        for number, original in enumerate(pages, start=1):
            if number > 1:
                page.get_by_role("button", name="Next page").click()
                settled(number)
            rows = page.get_by_test_id(f"mushaf-page-{number}").locator(
                '[data-testid^="mushaf-line-"]'
            )
            rendered = rows.evaluate_all("""rows => rows.map(row => {
                let previous = Infinity;
                const words = [...row.querySelectorAll('[data-testid^="word-"]')];
                for (const word of words) {
                    const box = word.getBoundingClientRect();
                    if (box.width <= 0 || box.height <= 0 || box.left < -0.1 ||
                        box.right > window.innerWidth + 0.1 || box.right > previous + 0.1 ||
                        word.scrollWidth > word.clientWidth + 1) {
                        throw Error("Unexpected word bounds at " + word.dataset.testid);
                    }
                    previous = box.left;
                }
                return [row.dataset.testid, words.map(word => word.textContent)];
            })""")
            expected = [
                [f"mushaf-line-{line[1]}", line[4]]
                for line in original
                if line[0] == "ayah"
            ]
            assert (
                rendered == expected
            ), f"Rendered text or printed line mismatch on page {number}"
            total_lines += len(expected)
            total_words += sum(len(words) for _, words in expected)
        print(
            f"All {len(pages)} offline pages, {total_lines} ayah lines and {total_words} visible words/markers passed at {args.width} × {args.height}.",
            flush=True,
        )
        page.context.set_offline(False)
        jump(1)
        settled(1)

    snap("opening")
    page.context.set_offline(True)
    page.get_by_role("button", name="Next page").click()
    settled(2)
    page.get_by_role("button", name="Previous page").click()
    settled(1)
    page.context.set_offline(False)
    for number in (3, 100, 808, 847):
        jump(number)
        settled(number)
        check(number)
        snap(f"page-{number}")
    jump(808)
    settled(808)
    page.get_by_role("button", name="Bookmark", exact=True).click()
    baseline = geometry(808)
    for theme in ("Dark", "White", "Ivory"):
        page.get_by_role("button", name="Settings").click()
        page.get_by_text(theme, exact=True).click()
        page.go_back()
        page.get_by_label("Page 808, navigate").wait_for()
        assert geometry(808) == baseline, theme
        snap("theme-" + theme.lower())
    page.get_by_role("button", name="Settings").click()
    page.get_by_label("Roomier reading", exact=True).click()
    page.go_back()
    page.get_by_label("Page 808, navigate").wait_for()
    assert geometry(808)[-1][2] > baseline[-1][2]
    page.get_by_role("button", name="Settings").click()
    page.get_by_label("Roomier reading", exact=True).click()
    page.go_back()
    page.get_by_label("Page 808, navigate").wait_for()
    assert geometry(808) == baseline
    page.get_by_role("button", name="Practise", exact=True).click()
    page.get_by_text("Begin manual practice").click()
    first = words(808).first
    assert first.evaluate("e=>getComputedStyle(e).color") == "rgba(0, 0, 0, 0)"
    assert geometry(808) == baseline, "conceal moved text"
    snap("concealed")
    page.get_by_role("button", name="Word", exact=True).click()
    assert first.evaluate("e=>getComputedStyle(e).color") != "rgba(0, 0, 0, 0)"
    page.get_by_role("button", name="Peek", exact=True).click()
    assert geometry(808) == baseline, "peek moved text"
    page.get_by_role("button", name="Conceal", exact=True).click()
    page.get_by_role("button", name="Reset", exact=True).click()
    page.wait_for_function(
        """key=>getComputedStyle(document.querySelector('[data-testid="'+key+'"]')).color==='rgba(0, 0, 0, 0)'""",
        arg=first.get_attribute("data-testid"),
    )
    assert geometry(808) == baseline
    page.get_by_role("button", name="Ayah", exact=True).click()
    page.get_by_text("Finish", exact=True).click()
    page.get_by_text("1 hint", exact=False).wait_for()
    page.go_back()
    page.reload()
    page.get_by_label("Page 808, navigate").wait_for()
    page.get_by_role("button", name="Open Quran library").click()
    page.get_by_role("tab", name="Bookmarks").click()
    page.get_by_text("p. 808", exact=True).wait_for()
    assert not errors, errors
    print(
        "Opening, dense, boundary and final pages; all themes; conceal/reveal/peek; saved hints, page and bookmark verified."
    )
    browser.close()
