"""Hold the pager between two printed pages and inspect the incoming text on screen."""
import argparse
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser()
parser.add_argument("url")
args=parser.parse_args()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path="/usr/bin/chromium",args=["--no-sandbox","--disable-dev-shm-usage"])
    page=browser.new_page(viewport={"width":393,"height":852},has_touch=True,is_mobile=True,reduced_motion="no-preference")
    page.on("pageerror",lambda e:print("Page error",e,flush=True))
    page.goto(args.url)
    page.get_by_test_id("word-1:1:1").wait_for()
    page.get_by_role("button",name="Practise",exact=True).click()
    page.get_by_text("Pages",exact=True).click()
    page.get_by_role("textbox").fill("2")
    page.get_by_text("Begin manual practice").click()
    incoming=page.get_by_test_id("mushaf-page-2")
    cdp=page.context.new_cdp_session(page)
    def touch(kind,points):
        cdp.send("Input.dispatchTouchEvent",{"type":kind,"touchPoints":points})
    touch("touchStart",[{"x":110,"y":420}])
    for x in (135,165,210,250,320):
        touch("touchMove",[{"x":x,"y":420}])
        page.wait_for_timeout(40)
    evidence=incoming.evaluate("""el=>{
      const rect=el.getBoundingClientRect();
      return {x:rect.x,width:rect.width,words:[...el.querySelectorAll('[aria-label="Hidden word"]')].map(w=>{
        const r=w.getBoundingClientRect(),s=getComputedStyle(w);
        return {x:r.x,width:r.width,color:s.color,hidden:w.getAttribute('aria-hidden'),select:s.userSelect,text:w.textContent};
      })};
    }""")
    assert -evidence["width"] < evidence["x"] < -.1, evidence
    visible=[w for w in evidence["words"] if w["x"]<393 and w["x"]+w["width"]>0]
    assert visible and all(w["text"] and w["width"]>0 and w["hidden"]=="true" and w["color"]=="rgba(0, 0, 0, 0)" and w["select"]=="none" for w in visible),visible
    touch("touchEnd",[])
    page.wait_for_function("Math.abs(document.querySelector('[data-testid=mushaf-page-2]')?.getBoundingClientRect().x)<1")
    print(f"Observed {len(visible)} concealed, nonselectable words during the swipe, incoming page x={evidence['x']:.0f}.")
    browser.close()
