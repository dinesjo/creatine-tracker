"""Run against the production preview with Python Playwright and Chromium or WebKit."""
import os
import shutil
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


def check(page, preview, disconnect):
    page.goto(preview)
    find = page.locator
    nav = find(".mobile-nav")
    log = find(".log-primary")
    sheet = find("dialog")
    close = page.get_by_label("Close dialog")
    expect(log).to_have_text("Log 5 g")
    page.evaluate("document.fonts.ready")

    def tab(name):
        nav.get_by_text(name, exact=True).tap()
        expect(nav.locator('[aria-current="page"]')).to_have_text(name)
        expect(nav.locator('[aria-current="page"]')).to_have_css("outline-style", "none")

    def check_sheet_width():
        # A fixed dialog can fit the viewport while its body pans sideways.
        # Also check the controls themselves so clipping alone cannot pass.
        issues = sheet.evaluate("""dialog => {
          const errors = []
          for (const el of [dialog, ...dialog.querySelectorAll(
              'form, .sheet-body, .discard-options, .modal-actions')]) {
            if (el.scrollWidth > el.clientWidth || el.scrollLeft !== 0)
              errors.push([el.className, el.scrollWidth, el.clientWidth, el.scrollLeft])
          }
          const body = dialog.querySelector('.sheet-body')
          if (!body?.clientWidth) return errors
          const box = body.getBoundingClientRect(), style = getComputedStyle(body)
          const left = box.left + parseFloat(style.paddingLeft)
          const right = box.right - parseFloat(style.paddingRight)
          for (const el of body.querySelectorAll('input, select, button, .amount-input')) {
            const r = el.getBoundingClientRect()
            if (r.left < left - 1 || r.right > right + 1 ||
                (el.id === 'dose-date' && r.right < right - 1))
              errors.push([el.id || el.className, r.left, r.right, left, right])
          }
          return errors
        }""")
        assert not issues, (page.viewport_size, issues)

    for width, height in [(375, 667), (440, 956), (956, 440), (874, 402), (402, 874)]:
        page.set_viewport_size(dict(width=width, height=height))
        expect(nav).to_be_visible()
        expect(log).to_be_in_viewport(ratio=1)
        assert log.bounding_box()["y"] + log.bounding_box()["height"] <= nav.bounding_box()["y"]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    log.tap()
    expect(log).to_have_count(0)
    expect(find(".logged-summary")).to_have_text("Logged 5 g today")
    expect(find(".intake-undo button")).to_have_text("Undo")
    expect(page.get_by_role("button", name="Edit today’s logged creatine")).to_be_visible()
    expect(page.get_by_text("Log additional intake", exact=True)).to_be_visible()
    page.get_by_text("Undo", exact=True).tap()
    expect(log).to_have_text("Log 5 g")
    expect(find(".toast-dismiss")).to_have_css("outline-style", "none")
    find(".toast-dismiss").tap()

    history_length = page.evaluate("history.length")
    tab("Guide")
    page.evaluate("scrollTo(0,200)")
    page.wait_for_selector("html[data-compact]", state="attached")
    tab("Journal")
    page.get_by_label("Previous month").tap()
    month = find("#calendar-title").get_attribute("aria-label")
    assert page.evaluate("history.length") == history_length
    find("#calendar-title button").tap()
    expect(sheet).to_be_visible()
    expect(close).to_have_css("outline-style", "none")
    check_sheet_width()
    page.go_back()
    expect(sheet).to_have_count(0)
    expect(nav.locator('[aria-current="page"]')).to_have_text("Journal")
    page.go_forward()
    page.wait_for_function("!history.state?.coreSheet")
    expect(find("#calendar-title")).to_have_attribute("aria-label", month)
    expect(sheet).to_have_count(0)
    tab("Guide")
    page.wait_for_function("Math.abs(scrollY - 200) <= 2")
    tab("Guide")
    page.wait_for_function("scrollY === 0")
    tab("Journal")
    expect(find("#calendar-title")).to_have_attribute("aria-label", month)

    def keyboard(height=None, offset=0):
        page.evaluate("""([height, top]) => {
          for (const [key,value] of [['height',height],['offsetTop',top]]) {
            if (height === null) delete visualViewport[key];
            else Object.defineProperty(visualViewport,key,{configurable:true,value});
          }
          visualViewport.dispatchEvent(new Event('resize'));
        }""", [height, offset])
        if height:
            expect(nav).to_be_hidden()
        else:
            expect(nav).to_be_visible()

    def reachable(control):
        # Check the real click target without Playwright scrolling it into view.
        page.wait_for_function("""el => {
          const r = el.getBoundingClientRect(), v = visualViewport
          return r.width > 0 && r.height > 0 && r.top >= v.offsetTop - 1 &&
            r.bottom <= v.offsetTop + v.height + 1 &&
            el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        }""",arg=control.element_handle(),timeout=3500)

    # Playwright supports low-level touch injection via Chromium only.
    chromium = page.context.browser.browser_type.name == "chromium"
    touch = page.context.new_cdp_session(page) if chromium else None

    def swipe(x, y, dy):
        def send(kind, points):
            touch.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})
        send("touchStart", [dict(x=x, y=y)])
        for i in range(1, 9):
            send("touchMove", [dict(x=x, y=y + dy*i/8)])
            page.wait_for_timeout(24)
        send("touchEnd", [])

    def pull(control, dy):
        box = control.bounding_box()
        swipe(box["x"] + box["width"]/2, box["y"] + 12, dy)

    page.set_viewport_size(dict(width=874, height=402))
    find("#calendar-title button").tap()
    year = find("#calendar-jump-year")
    year.tap()
    expect(year).to_have_css("outline-style", "none")
    keyboard(155, 55)
    year.fill("9999")
    sheet.get_by_text("Open month").tap()
    reachable(year)
    reachable(find("#calendar-jump-error"))
    check_sheet_width()
    page.get_by_label("Close dialog").tap()
    keyboard()
    expect(sheet).to_have_count(0)
    page.set_viewport_size(dict(width=402, height=874))

    tab("Settings")
    target = find("#target")
    target.tap()
    target.fill("4,5")
    keyboard(395, 44)
    bar = find(".settings-form .field-bar")
    reachable(target)
    reachable(bar.get_by_text("Save"))
    target.press("Enter")
    expect(find("#weight")).to_be_focused()
    expect(find(".input-unit:has(#weight)")).to_have_css("outline-style", "none")
    bar.get_by_label("Next field").tap()
    expect(find("#muscle")).to_be_focused()
    reachable(find("#muscle"))
    bar.get_by_label("Next field").tap()
    reachable(find("#timezone"))
    expect(find("#timezone")).to_have_css("outline-style", "none")
    bar.get_by_label("Previous field").tap()
    expect(find("#muscle")).to_be_focused()
    bar.get_by_text("Done").tap()
    keyboard()
    expect(target).to_have_value("4,5")
    tab("Today")
    expect(log).to_have_text("Log 5 g")
    tab("Settings")
    expect(target).to_have_value("4,5")
    target.tap()
    keyboard(395,44)
    target.fill("9")
    bar.get_by_text("Save").tap()
    expect(target).to_be_focused()
    expect(find(".input-unit:has(#target)")).to_have_css("outline-style", "none")
    reachable(find("#profile-form-error"))
    assert find("#profile-form-error").evaluate("""e => e.getBoundingClientRect().bottom
        <= document.querySelector('#target-help').getBoundingClientRect().top""")
    target.fill("4,5")
    bar.get_by_text("Save").tap()
    keyboard()
    expect(target).to_have_value("4.5")
    find(".toast-dismiss").tap()
    page.get_by_role("switch").tap()
    expect(find(".toggle-shape")).to_have_css("outline-style", "none")
    expect(find("#protein-goal")).to_be_visible()
    find(".toast-dismiss").tap()
    page.set_viewport_size(dict(width=874, height=402))
    goal = find("#protein-goal")
    goal.tap()
    keyboard(155, 60)
    goal.fill("600")
    find(".protein-settings .field-bar").get_by_text("Save").tap()
    reachable(goal)
    reachable(find("#protein-goal-error"))
    goal.fill("120")
    find(".protein-settings .field-bar").get_by_text("Done").tap()
    keyboard()
    page.set_viewport_size(dict(width=402, height=874))
    tab("Today")
    page.get_by_label("Log 20 g protein").tap()
    expect(find(".protein-reading strong")).to_have_text("20")
    page.get_by_text("Undo", exact=True).tap()
    expect(find(".protein-reading strong")).to_have_text("0")
    find(".toast-dismiss").tap()
    page.get_by_label("Log protein", exact=True).tap()
    amount = find("#dose-amount")
    expect(amount).not_to_be_focused()
    # WebKit can mark the automatically focused Close button :focus-visible
    # even after a tap. Keyboard navigation must still work on the same phone.
    expect(close).to_have_css("outline-style", "none")
    page.keyboard.press("Tab")
    expect(amount).to_be_focused()
    expect(find(".amount-input")).to_have_css("outline-style", "solid")
    amount.tap()
    page.keyboard.type("24")
    expect(amount).to_have_css("outline-style", "none")
    expect(find(".amount-input")).to_have_css("outline-style", "none")
    find(".pin-amount button").tap()
    expect(find(".dose-presets")).to_contain_text("24 g")
    page.go_back()
    expect(sheet.get_by_text("Discard changes?",exact=True)).to_be_visible()
    check_sheet_width()
    expect(sheet.get_by_text("Keep editing")).to_have_css("outline-style", "none")
    sheet.get_by_text("Keep editing").tap()
    expect(close).to_have_css("outline-style", "none")
    page.keyboard.press("Escape")
    sheet.get_by_text("Keep editing").tap()
    expect(amount).to_have_value("24")

    # Simulate the visual viewport shrinking on iOS, without zoom.
    amount.tap()
    keyboard(390, 120)
    reachable(find("#dose-date"))
    check_sheet_width()
    save = find(".modal-actions button[type=submit]")
    pinned = save.bounding_box()["y"]
    for value in ["3,", "3,5", "24"]:
        amount.fill(value)
        assert abs(save.bounding_box()["y"] - pinned) < 1
    keyboard(300, 14)
    reachable(find("#dose-date"))
    if chromium:
        # A scroll beginning in the middle must not dismiss the keyboard
        # or select the preset underneath the finger.
        amount.fill("23,5")
        body = find(".sheet-body")
        box = body.bounding_box()
        x, y = box["x"] + 70, box["y"] + 75
        background = page.evaluate("scrollY")
        swipe(x, y, -55)
        page.wait_for_function("document.querySelector('.sheet-body').scrollTop > 0")
        swipe(x, y, 65)
        page.wait_for_function("document.querySelector('.sheet-body').scrollTop === 0")
        assert page.evaluate("scrollY") == background
        expect(amount).to_be_focused()
        expect(amount).to_have_value("23,5")
        reachable(save)
        reachable(page.get_by_label("Close dialog"))
        amount.fill("24")
        pull(find(".sheet-header"), 70)
    else:
        sheet.get_by_text("Done").tap()
    expect(amount).not_to_be_focused()
    expect(amount).to_have_value("24")
    keyboard()
    page.set_viewport_size(dict(width=874, height=402))
    amount.focus()
    keyboard(155, 24)
    check_sheet_width()
    for control in [amount,save,page.get_by_label("Close dialog"),sheet.get_by_text("Done")]:
        reachable(control)
    amount.fill("551")
    save.tap()
    reachable(amount)
    reachable(find("#dose-form-error"))
    page.get_by_label("Close dialog").tap()
    reachable(sheet.get_by_text("Discard changes", exact=True))
    sheet.get_by_text("Keep editing").tap()
    expect(amount).to_have_value("551")
    amount.fill("24")
    sheet.get_by_text("Done").tap()
    keyboard()
    expect(amount).not_to_be_focused()
    save.tap()
    expect(find(".protein-reading strong")).to_have_text("24")
    find(".toast-dismiss").tap()
    # All primary controls fit without scrolling in normal landscape.
    find(".custom-dose").tap()
    body = find(".sheet-body")
    assert body.evaluate("e => e.scrollHeight <= e.clientHeight + 1")
    for control in [amount, find(".dose-presets button").first, find("#dose-date"), save]:
        reachable(control)
    anchor = amount.bounding_box()["y"]
    for value in ["1", "3,5", "4.5"]:
        amount.fill(value)
        assert abs(amount.bounding_box()["y"] - anchor) < 1
    page.get_by_label("Close dialog").tap()
    expect(sheet).to_have_count(0)
    if chromium:
        # Force real overflow on a particularly short screen.
        page.set_viewport_size(dict(width=667, height=300))
        page.evaluate("scrollTo(0, 60)")
        find(".custom-dose").tap()
        background = page.evaluate("scrollY")
        body = find(".sheet-body")
        box = body.bounding_box()
        x, y = box["x"] + 60, box["y"] + 28
        swipe(x, y + 100, -90)
        page.wait_for_function("document.querySelector('.sheet-body').scrollTop > 0")
        swipe(x, y, 120)
        page.wait_for_function("document.querySelector('.sheet-body').scrollTop === 0")
        expect(sheet).to_be_visible()
        assert page.evaluate("scrollY") == background
        swipe(x, y, 38)
        expect(sheet).to_be_visible()
        swipe(x, y, 115)
        expect(sheet).to_have_count(0)
        assert page.evaluate("scrollY") == background

    page.set_viewport_size(dict(width=874, height=402))
    page.wait_for_function("!!navigator.serviceWorker.controller")
    disconnect()
    response = page.reload()
    assert response and response.from_service_worker
    expect(find(".protein-reading strong")).to_have_text("24")
    expect(page.get_by_label("Log 24 g protein")).to_be_visible()
    find(".custom-dose").tap()
    grip = find(".sheet-grip").bounding_box()
    x, y = grip["x"] + grip["width"]/2, grip["y"] + 8
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x, y + 120, steps=6)
    page.mouse.up()
    expect(sheet).to_have_count(0)

    # The same 3 g preset adds to a saved amount or replaces it, without
    # changing the 4.5 g daily goal. Both flows also work offline.
    log.tap()
    summary = find(".logged-summary")
    expect(summary).to_have_text("Logged 4.5 g today")
    reachable(find(".intake-undo button"))
    for control in find(".protein-buttons button").all():
        reachable(control)
    page.set_viewport_size(dict(width=375, height=667))
    edit = page.get_by_role("button", name="Edit today’s logged creatine")
    reachable(edit)
    assert edit.bounding_box()["width"] >= 44 and edit.bounding_box()["height"] >= 44
    add = page.get_by_text("Log additional intake", exact=True)
    reachable(add)
    add.tap()
    expect(amount).to_have_value("")
    check_sheet_width()
    expect(amount).not_to_be_focused()
    expect(save).to_be_disabled()
    preset = sheet.get_by_role("button", name="3 g", exact=True)
    preset.tap()
    expect(save).to_have_text("Add 3 g · 7.5 g total")
    save.tap()
    expect(summary).to_have_text("Logged 7.5 g today")
    edit.tap()
    expect(amount).to_have_value("7.5")
    expect(amount).not_to_be_focused()
    expect(close).to_have_css("outline-style", "none")
    preset.tap()
    expect(save).to_have_text("Save 3 g total")
    save.tap()
    expect(log).to_have_text("Log 1.5 g")
    page.get_by_text("Undo", exact=True).tap()
    expect(summary).to_have_text("Logged 7.5 g today")
    tab("Journal")
    find('.journal button[aria-label^="Edit total"]').first.tap()
    expect(amount).to_have_value("7.5")
    # Stress native date padding even on engines that use border-box.
    native_date = page.add_style_tag(content="input[type=date] { box-sizing: content-box !important }")
    for width, height in [(390, 844), (402, 874), (430, 932), (440, 956), (956, 440), (874, 402)]:
        page.set_viewport_size(dict(width=width, height=height))
        check_sheet_width()
        reachable(find("#dose-date"))
        reachable(save)
        reachable(close)
    native_date.evaluate("el => el.remove()")
    close.tap()
    expect(sheet).to_have_count(0)
    page.set_viewport_size(dict(width=402, height=874))
    tab("Settings")
    expect(target).to_have_value("4.5")
    # Activating the switch with Space must keep focus through the save.
    switch = page.get_by_role("switch")
    switch.press("Space")
    expect(switch).not_to_be_checked()
    expect(switch).to_be_focused()
    expect(find(".toggle-shape")).to_have_css("outline-style", "solid")


def check_webkit(page):
    # WebKit's set_offline blocks navigation even when a service worker has
    # cached the response. Take down a private local origin instead.
    dist = Path(__file__).resolve().parents[1] / "dist"
    assert (dist / "sw.js").exists(), "Run npm run build first"
    handler = partial(SimpleHTTPRequestHandler, directory=dist)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()

        def disconnect():
            server.shutdown()
            server.server_close()

        check(page, f"http://127.0.0.1:{server.server_port}/", disconnect)


if __name__ == "__main__":
    with sync_playwright() as playwright:
        if os.getenv("CORE_BROWSER") == "webkit":
            browser = playwright.webkit.launch()
        else:
            browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
        try:
            page = browser.new_page(is_mobile=True, has_touch=True, reduced_motion="reduce")
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            if browser.browser_type.name == "webkit":
                check_webkit(page)
            else:
                preview = os.getenv("CORE_PREVIEW", "http://127.0.0.1:4173/")
                check(page, preview, lambda: page.context.set_offline(True))
            assert not errors, errors
            print(f"{browser.browser_type.name} mobile layout, navigation, logging, keyboard and offline checks passed.")
        finally:
            browser.close()
