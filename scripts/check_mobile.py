"""Run against the production preview with Python Playwright and Chromium."""
import os
import shutil

from playwright.sync_api import expect, sync_playwright


def check(page):
    page.goto(os.getenv("CORE_PREVIEW", "http://127.0.0.1:4173/"))
    find = page.locator
    nav = find(".mobile-nav")
    log = find(".log-primary")
    sheet = find("dialog")
    expect(log).to_have_text("Log 5 g")
    page.evaluate("document.fonts.ready")

    def tab(name):
        nav.get_by_text(name, exact=True).tap()
        expect(nav.locator('[aria-current="page"]')).to_have_text(name)

    for width, height in [(375, 667), (440, 956), (956, 440), (874, 402), (402, 874)]:
        page.set_viewport_size(dict(width=width, height=height))
        expect(nav).to_be_visible()
        expect(log).to_be_in_viewport(ratio=1)
        assert log.bounding_box()["y"] + log.bounding_box()["height"] <= nav.bounding_box()["y"]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    log.tap()
    expect(log).to_have_text("Edit today’s total")
    page.get_by_text("Undo", exact=True).tap()
    expect(log).to_have_text("Log 5 g")
    find(".toast-dismiss").tap()

    tab("Guide")
    page.evaluate("scrollTo(0,200)")
    page.wait_for_selector("html[data-compact]", state="attached")
    tab("Journal")
    page.get_by_label("Previous month").tap()
    month = find("#calendar-title").get_attribute("aria-label")
    find("#calendar-title button").tap()
    expect(sheet).to_be_visible()
    page.go_back()
    expect(sheet).to_have_count(0)
    expect(nav.locator('[aria-current="page"]')).to_have_text("Guide")
    page.wait_for_function("scrollY === 200")
    page.go_forward()
    expect(find("#calendar-title")).to_have_attribute("aria-label", month)
    expect(sheet).to_have_count(0)
    tab("Today")
    tab("Journal")
    expect(find("#calendar-title")).to_have_attribute("aria-label", month)

    tab("Settings")
    page.get_by_role("switch").tap()
    expect(find("#protein-goal")).to_be_visible()
    find(".toast-dismiss").tap()
    tab("Today")
    page.get_by_label("Log 20 g protein").tap()
    expect(find(".protein-reading strong")).to_have_text("20")
    page.get_by_text("Undo", exact=True).tap()
    expect(find(".protein-reading strong")).to_have_text("0")
    find(".toast-dismiss").tap()
    page.get_by_label("Log protein", exact=True).tap()
    amount = find("#dose-amount")
    amount.fill("24")
    find(".pin-amount button").tap()
    expect(find(".dose-presets")).to_contain_text("24 g")
    page.once("dialog", lambda dialog: dialog.dismiss())
    page.keyboard.press("Escape")
    expect(amount).to_have_value("24")

    # Simulate the visual viewport shrinking on iOS, without zoom.
    page.set_viewport_size(dict(width=874, height=402))
    amount.focus()
    page.evaluate("""() => {
      Object.defineProperty(visualViewport, 'height', {configurable:true, value:155});
      visualViewport.dispatchEvent(new Event('resize'));
    }""")
    expect(nav).to_be_hidden()
    for control in [amount, find(".modal-actions button"), page.get_by_label("Close dialog")]:
        box = control.bounding_box()
        assert box and 0 <= box["y"] and box["y"] + box["height"] <= 156, box
    page.evaluate("""() => {
      delete visualViewport.height;
      visualViewport.dispatchEvent(new Event('resize'));
    }""")
    expect(nav).to_be_visible()
    find(".modal-actions button").tap()
    expect(find(".protein-reading strong")).to_have_text("24")
    page.wait_for_function("!!navigator.serviceWorker.controller")
    page.context.set_offline(True)
    page.reload()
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


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
        try:
            page = browser.new_page(is_mobile=True, has_touch=True, reduced_motion="reduce")
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            check(page)
            assert not errors, errors
            print("Mobile layout, navigation, logging, keyboard and offline checks passed.")
        finally:
            browser.close()
