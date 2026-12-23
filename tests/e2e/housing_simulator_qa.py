import json
import os
import signal
import subprocess
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
PREVIEW_URL = "http://127.0.0.1:4178"

FAMILY_EMAIL = "family@hearth.local"
M1_EMAIL = "awong605@gmail.com"
M2_EMAIL = "sokolovadi93@gmail.com"
STORAGE_KEY = "hearth-overview-housing-sim-amount"


def wait_for_server(url: str, timeout: float = 15.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.0) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(f"Preview server did not start at {url} within {timeout}s")


def assert_no_horizontal_overflow(page, label: str) -> None:
    metrics = page.evaluate(
        """() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
        })"""
    )
    assert metrics["scrollWidth"] <= metrics["innerWidth"], (
        f"Horizontal overflow on {label}: scrollWidth={metrics['scrollWidth']} > innerWidth={metrics['innerWidth']}"
    )


def assert_box_within_viewport(locator, viewport_width: int, label: str) -> None:
    box = locator.bounding_box()
    assert box is not None, f"Missing bounding box for {label}"
    assert box["x"] >= -1 and box["x"] + box["width"] <= viewport_width + 1, (
        f"Element {label} extends outside viewport width {viewport_width}: {box}"
    )


def assert_touch_target(locator, label: str, min_width: float = 44.0, min_height: float = 44.0) -> None:
    box = locator.bounding_box()
    assert box is not None, f"Missing bounding box for {label}"
    assert box["height"] >= min_height - 0.5, (
        f"Touch target height too small for {label}: {box['height']:.2f}px < {min_height}px"
    )
    assert box["width"] >= min_width - 0.5, (
        f"Touch target width too small for {label}: {box['width']:.2f}px < {min_width}px"
    )


def click_nav_tab(page, is_mobile: bool, tab_id: str) -> None:
    if is_mobile:
        page.locator(f"nav[aria-label='Mobile navigation'] #nav-tab-{tab_id}").click()
    else:
        page.locator(f"nav[aria-label='Primary navigation'] #header-tab-{tab_id}").click()


def make_seed_state() -> dict:
    return {
        "today": "2026-12-20",
        "transactions": {
            # December 2026:
            # Income $7,000 (Andrew $4,000, Diana $3,000)
            # Expenses $3,800 (Family Housing/Bills $2,000 + Andrew Housing/Bills $400 = $2,400, Groceries $900, Dining Out $500)
            # Savings $1,700 (Pre-tax $700, House $600, Vacation $400 -> non-pre-tax $1,000)
            # Actual Leftover: +$2,200.00 (31% left) with savings ON; +$3,200.00 (46% left) with savings OFF
            "dec-inc-m1": {
                "id": "dec-inc-m1",
                "type": "income",
                "amount": 4000.0,
                "category": "Paycheck",
                "note": "Andrew Dec Paycheck",
                "date": "2026-12-01",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000001000,
            },
            "dec-inc-m2": {
                "id": "dec-inc-m2",
                "type": "income",
                "amount": 3000.0,
                "category": "Paycheck",
                "note": "Diana Dec Paycheck",
                "date": "2026-12-01",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": M2_EMAIL,
                "createdAt": 1700000002000,
            },
            "dec-exp-house-fam": {
                "id": "dec-exp-house-fam",
                "type": "expense",
                "amount": 2000.0,
                "category": "Housing/Bills",
                "note": "December Rent",
                "date": "2026-12-02",
                "loggedByName": "Family",
                "loggedByEmail": FAMILY_EMAIL,
                "createdAt": 1700000003000,
            },
            "dec-exp-house-m1": {
                "id": "dec-exp-house-m1",
                "type": "expense",
                "amount": 400.0,
                "category": "Housing/Bills",
                "note": "Utilities & Internet",
                "date": "2026-12-03",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000004000,
            },
            "dec-exp-groc": {
                "id": "dec-exp-groc",
                "type": "expense",
                "amount": 900.0,
                "category": "Groceries",
                "note": "December Groceries",
                "date": "2026-12-05",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000005000,
            },
            "dec-exp-dining": {
                "id": "dec-exp-dining",
                "type": "expense",
                "amount": 500.0,
                "category": "Dining Out",
                "note": "Holiday Dinners",
                "date": "2026-12-08",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": M2_EMAIL,
                "createdAt": 1700000006000,
            },
            "dec-sav-pretax": {
                "id": "dec-sav-pretax",
                "type": "savings",
                "amount": 700.0,
                "category": "Pre-tax retirement",
                "note": "401k Deferral",
                "date": "2026-12-01",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000007000,
            },
            "dec-sav-house": {
                "id": "dec-sav-house",
                "type": "savings",
                "amount": 600.0,
                "category": "House",
                "note": "Down Payment",
                "date": "2026-12-04",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": M2_EMAIL,
                "createdAt": 1700000008000,
            },
            "dec-sav-vac": {
                "id": "dec-sav-vac",
                "type": "savings",
                "amount": 400.0,
                "category": "Vacation",
                "note": "Spring Trip",
                "date": "2026-12-06",
                "loggedByName": "Family",
                "loggedByEmail": FAMILY_EMAIL,
                "createdAt": 1700000009000,
            },
            # November 2026 ($0 actual Housing/Bills):
            # Income $5,000, Expenses $1,600 (Groceries $1,200, Dining Out $400), Savings $500
            # Actual Leftover: +$2,900.00 (58% left)
            "nov-inc-m1": {
                "id": "nov-inc-m1",
                "type": "income",
                "amount": 5000.0,
                "category": "Paycheck",
                "note": "Andrew Nov Paycheck",
                "date": "2026-11-01",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1699000001000,
            },
            "nov-exp-groc": {
                "id": "nov-exp-groc",
                "type": "expense",
                "amount": 1200.0,
                "category": "Groceries",
                "note": "November Groceries",
                "date": "2026-11-06",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": M2_EMAIL,
                "createdAt": 1699000002000,
            },
            "nov-exp-dining": {
                "id": "nov-exp-dining",
                "type": "expense",
                "amount": 400.0,
                "category": "Dining Out",
                "note": "November Dining",
                "date": "2026-11-12",
                "loggedByName": "Family",
                "loggedByEmail": FAMILY_EMAIL,
                "createdAt": 1699000003000,
            },
            "nov-sav-house": {
                "id": "nov-sav-house",
                "type": "savings",
                "amount": 500.0,
                "category": "House",
                "note": "Nov House Fund",
                "date": "2026-11-15",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": M2_EMAIL,
                "createdAt": 1699000004000,
            },
        },
        "recurringRules": {},
        "categoryLimits": {"Housing/Bills": 2400, "Groceries": 900},
    }


def run_suite(browser, viewport: dict, label: str) -> None:
    state = make_seed_state()
    initial_tx_snapshot = json.dumps(state["transactions"], sort_keys=True)
    firebase_requests: list[str] = []
    console_errors: list[str] = []
    page_errors: list[str] = []

    def bridge_call(action: str, payload=None):
        if action == "getState":
            return {
                "transactions": list(state["transactions"].values()),
                "recurringRules": list(state["recurringRules"].values()),
                "categoryLimits": dict(state["categoryLimits"]),
            }
        raise AssertionError(f"Unexpected mutating mockStore action during read-only simulation: {action} ({payload})")

    ctx = browser.new_context(viewport=viewport, service_workers="block")
    ctx.expose_function("__hearthBridgeCall", bridge_call)

    def route_handler(route):
        url = route.request.url
        if any(
            bad in url.lower()
            for bad in ("firebase", "firestore", "identitytoolkit", "securetoken")
        ):
            firebase_requests.append(url)
            route.abort()
            return
        if not url.startswith(PREVIEW_URL):
            route.fulfill(status=200, content_type="text/css", body="")
            return
        if url.rstrip("/") == PREVIEW_URL:
            resp = route.fetch()
            html = resp.text()
            mock_user = {
                "uid": "mock-uid-andrew",
                "displayName": "Andrew Wong",
                "email": M1_EMAIL,
                "photoURL": None,
            }
            inject = (
                "<script>"
                "window.__HEARTH_MOCK_MODE__=true;"
                f"window.__HEARTH_MOCK_TODAY__={json.dumps(state['today'])};"
                f"window.__HEARTH_MOCK_USER__={json.dumps(mock_user)};"
                "</script>"
            )
            html = html.replace("<head>", f"<head>{inject}", 1)
            route.fulfill(status=resp.status, headers=resp.headers, body=html)
            return
        route.continue_()

    ctx.route("**/*", route_handler)
    page = ctx.new_page()
    page.on(
        "console",
        lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
    )
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    page.goto(PREVIEW_URL, wait_until="domcontentloaded")
    page.locator("#overview-leftover-hero").wait_for(timeout=8000)

    is_mobile = viewport["width"] < 768
    sim_toggle = page.locator("#overview-housing-sim-toggle")
    sim_input = page.locator("#overview-housing-sim-input")
    sim_reset = page.locator("#overview-housing-sim-reset")
    sim_subtitle = page.locator("#overview-housing-sim-subtitle")
    hero = page.locator("#overview-leftover-hero")
    rate = page.locator("#overview-leftover-rate")
    diff = page.locator("#overview-leftover-sim-diff")
    formula = page.locator("#overview-leftover-formula")
    sim_badge = page.locator("#overview-sim-badge")
    bucket_expenses = page.locator("#bucket-expenses")
    bucket_expenses_note = page.locator("#bucket-expenses-sim-note")
    bucket_leftover = page.locator("#bucket-leftover")
    bucket_leftover_note = page.locator("#bucket-leftover-sim-note")
    split_expenses = page.locator("#split-expenses")
    split_actual_note = page.locator("#household-split-actual-note")
    savings_toggle = page.locator("#overview-include-savings-toggle")

    # 1. Default OFF state: actual totals shown, no diff/badge/note visible, touch target >= 44px
    expect(sim_toggle).to_have_attribute("aria-checked", "false")
    expect(sim_input).to_have_count(0)
    expect(diff).to_have_count(0)
    expect(sim_badge).to_have_count(0)
    expect(bucket_expenses_note).to_have_count(0)
    expect(bucket_leftover_note).to_have_count(0)
    expect(split_actual_note).to_have_count(0)
    expect(hero).to_have_text("+$2,200.00")
    expect(rate).to_have_text("31% left")
    expect(bucket_expenses).to_contain_text("$3,800.00")
    expect(formula).to_have_text("Income − Expenses − Savings (excl. $700.00 pre-tax)")
    expect(sim_subtitle).to_have_text("Actual $2,400.00 this month")
    assert_touch_target(sim_toggle, f"{label} housing sim toggle")
    assert_no_horizontal_overflow(page, f"{label} initial off")
    print(f"PASS [{label}]: Default OFF state and >=44px toggle target verified")

    # 2. Toggle ON pre-fills actual $2,400 baseline, shows Matches actual & Household Split actual note
    sim_toggle.click()
    expect(sim_toggle).to_have_attribute("aria-checked", "true")
    expect(sim_input).to_have_value("2400")
    expect(sim_badge).to_be_visible()
    expect(diff).to_have_text("Matches actual (+$2,200.00)")
    expect(bucket_leftover_note).to_have_text("Matches actual")
    expect(bucket_expenses_note).to_have_text("Housing/Bills $2,400.00 · actual $2,400.00")
    expect(split_actual_note).to_be_visible()
    assert_touch_target(sim_input, f"{label} housing sim input", min_width=44.0, min_height=44.0)
    assert_touch_target(sim_reset, f"{label} housing sim reset", min_width=44.0, min_height=44.0)
    expect(sim_subtitle).to_contain_text("Preview only (not saved)")
    print(f"PASS [{label}]: Toggle ON pre-fills actual baseline with >=44px controls")

    # 3. Raise estimate to 5000 -> flips leftover negative, updates bar/legend/top categories, keeps split actual
    baseline_bar_height = page.locator("#expenses-bar-segmented").evaluate("el => el.style.height")
    sim_input.fill("5000")
    expect(hero).to_have_text("-$400.00")
    assert "text-rose-500" in (hero.get_attribute("class") or "")
    expect(rate).to_have_text("6% over")
    expect(diff).to_have_text("-$2,600.00 vs. actual +$2,200.00")
    expect(formula).to_have_text(
        "Income − Expenses (sim. Housing/Bills) − Savings (excl. $700.00 pre-tax)"
    )
    expect(bucket_expenses).to_contain_text("$6,400.00")
    expect(bucket_expenses_note).to_have_text("Housing/Bills $5,000.00 · actual $2,400.00")
    expect(bucket_leftover).to_contain_text("-$400.00")
    expect(bucket_leftover_note).to_have_text("-$2,600.00 vs. actual")
    assert "text-rose-600" in (bucket_leftover.locator("p").first.get_attribute("class") or "")

    raised_bar_height = page.locator("#expenses-bar-segmented").evaluate("el => el.style.height")
    assert raised_bar_height != baseline_bar_height and raised_bar_height == "91%", (
        f"Expected expenses bar height 91% (from {baseline_bar_height}), got {raised_bar_height}"
    )
    bar_categories = page.locator("#expenses-bar-segmented > div").evaluate_all(
        "els => els.map(el => el.dataset.category)"
    )
    assert bar_categories == ["Housing/Bills", "Groceries", "Dining Out"], bar_categories
    legend = page.locator("#overview-expenses-legend")
    expect(legend.locator('[data-category="Housing/Bills"]')).to_contain_text("$5,000")
    expect(legend.locator('[data-category="Housing/Bills"]')).to_contain_text("(sim)")

    expect(split_expenses).to_contain_text("$3,800.00")

    top_card = page.locator("#overview-top-categories")
    if is_mobile:
        expect(top_card).to_be_hidden()
    else:
        expect(top_card).to_be_visible()
        top_rows = top_card.locator('[data-testid="top-category-row"]')
        assert top_rows.evaluate_all("els => els.map(el => el.dataset.category)") == [
            "Housing/Bills",
            "Groceries",
            "Dining Out",
        ]
        expect(top_rows.nth(0)).to_contain_text("$5,000.00")
        expect(top_rows.nth(0)).to_contain_text("(78%)")
        expect(top_rows.nth(0)).to_contain_text("· sim")
    print(f"PASS [{label}]: Higher estimate updates hero, diff, buckets, chart, legend, top categories, keeps split actual")

    # 4. Compose with Include Savings in Leftover toggle OFF/ON while simulation is active
    savings_toggle.click()
    expect(savings_toggle).to_have_attribute("aria-checked", "false")
    expect(hero).to_have_text("+$600.00")
    assert "text-emerald-500" in (hero.get_attribute("class") or "")
    expect(rate).to_have_text("9% left")
    expect(diff).to_have_text("-$2,600.00 vs. actual +$3,200.00")
    expect(formula).to_have_text("Income − Expenses (sim. Housing/Bills; Savings excluded)")

    savings_toggle.click()
    expect(savings_toggle).to_have_attribute("aria-checked", "true")
    expect(hero).to_have_text("-$400.00")
    expect(diff).to_have_text("-$2,600.00 vs. actual +$2,200.00")
    print(f"PASS [{label}]: Composes cleanly with Include Savings in Leftover toggle")

    # 5. Edge cases: $0 override, empty clear, invalid text, decimal input, Use actual reset
    sim_input.fill("0")
    expect(bucket_expenses).to_contain_text("$1,400.00")
    expect(hero).to_have_text("+$4,600.00")
    expect(diff).to_have_text("+$2,400.00 vs. actual +$2,200.00")
    bar_categories_zero = page.locator("#expenses-bar-segmented > div").evaluate_all(
        "els => els.map(el => el.dataset.category)"
    )
    assert bar_categories_zero == ["Groceries", "Dining Out"], bar_categories_zero
    expect(legend.locator('[data-category="Housing/Bills"]')).to_have_count(0)
    if not is_mobile:
        top_rows = top_card.locator('[data-testid="top-category-row"]')
        assert top_rows.evaluate_all("els => els.map(el => el.dataset.category)") == [
            "Groceries",
            "Dining Out",
        ]
        expect(top_rows.nth(0)).to_contain_text("$900.00")

    sim_input.fill("")
    expect(sim_badge).to_have_count(0)
    expect(bucket_expenses).to_contain_text("$3,800.00")
    expect(hero).to_have_text("+$2,200.00")
    expect(page.locator("#overview-housing-sim-hint")).to_contain_text("Showing actual Housing/Bills")

    sim_input.fill("abc")
    expect(sim_input).to_have_attribute("aria-invalid", "true")
    expect(bucket_expenses).to_contain_text("$3,800.00")
    expect(hero).to_have_text("+$2,200.00")
    expect(page.locator("#overview-housing-sim-hint")).to_contain_text("valid non-negative amount")

    sim_input.fill("3250.50")
    expect(sim_input).not_to_have_attribute("aria-invalid", "true")
    expect(bucket_expenses).to_contain_text("$4,650.50")
    expect(hero).to_have_text("+$1,349.50")
    expect(diff).to_have_text("-$850.50 vs. actual +$2,200.00")

    sim_reset.click()
    expect(sim_input).to_have_value("2400")
    expect(diff).to_have_text("Matches actual (+$2,200.00)")
    print(f"PASS [{label}]: $0, empty, invalid, decimal, and Use actual reset edge cases verified")

    # 6. Cross-month persistence (December -> November with $0 actual Housing/Bills -> December)
    sim_input.fill("4800")
    expect(hero).to_have_text("-$200.00")
    page.locator("#month-prev-btn").click()
    expect(page.locator("#month-label")).to_have_text("November 2026")
    expect(sim_toggle).to_have_attribute("aria-checked", "true")
    expect(sim_input).to_have_value("4800")
    expect(bucket_expenses).to_contain_text("$6,400.00")
    expect(bucket_expenses_note).to_have_text("Housing/Bills $4,800.00 · actual $0.00")
    expect(hero).to_have_text("-$1,900.00")
    expect(diff).to_have_text("-$4,800.00 vs. actual +$2,900.00")
    expect(split_expenses).to_contain_text("$1,600.00")
    nov_bar_cats = page.locator("#expenses-bar-segmented > div").evaluate_all(
        "els => els.map(el => el.dataset.category)"
    )
    assert nov_bar_cats == ["Housing/Bills", "Groceries", "Dining Out"], nov_bar_cats
    page.locator("#month-next-btn").click()
    expect(page.locator("#month-label")).to_have_text("December 2026")
    expect(sim_input).to_have_value("4800")
    print(f"PASS [{label}]: Cross-month persistence and $0-actual injection verified")

    # 7. Other tabs remain completely untouched; returning preserves active simulation
    click_nav_tab(page, is_mobile, "spending")
    expect(page.locator("#spending-donut-center")).to_contain_text("$3,800.00")
    click_nav_tab(page, is_mobile, "savings")
    expect(page.locator("#savings-donut-center")).to_contain_text("$1,000.00")
    click_nav_tab(page, is_mobile, "history")
    expect(page.locator("[data-tx-id]")).to_have_count(len(state["transactions"]))
    click_nav_tab(page, is_mobile, "overview")
    expect(sim_toggle).to_have_attribute("aria-checked", "true")
    expect(sim_input).to_have_value("4800")
    expect(hero).to_have_text("-$200.00")
    print(f"PASS [{label}]: Spending, Savings, and History tabs stay untouched")

    # 8. Both themes × all UI scales (default, comfortable, large) with simulator ON
    for theme_id in ("dark", "light"):
        page.locator(f"#theme-btn-{theme_id}").click()
        for scale_id in ("default", "comfortable", "large"):
            page.locator("#header-display-size-btn").click()
            page.locator(f"#ui-scale-btn-{scale_id}").click()
            page.keyboard.press("Escape")
            page.wait_for_timeout(100)
            ctx_label = f"{label}-{theme_id}-{scale_id}"
            assert_no_horizontal_overflow(page, ctx_label)
            assert_box_within_viewport(page.locator("#overview-housing-sim-row"), viewport["width"], f"{ctx_label} row")
            assert_box_within_viewport(sim_toggle, viewport["width"], f"{ctx_label} toggle")
            assert_box_within_viewport(sim_input, viewport["width"], f"{ctx_label} input")
            assert_box_within_viewport(sim_reset, viewport["width"], f"{ctx_label} reset")
            assert_touch_target(sim_toggle, f"{ctx_label} toggle")
            assert_touch_target(sim_input, f"{ctx_label} input")
            assert_touch_target(sim_reset, f"{ctx_label} reset")

    page.locator("#header-display-size-btn").click()
    page.locator("#ui-scale-btn-default").click()
    page.keyboard.press("Escape")
    page.locator("#theme-btn-dark").click()
    print(f"PASS [{label}]: Dark/light themes × all 3 UI scales overflow-free with simulator ON")

    # 9. Reload safety reset to OFF while remembering saved estimate from localStorage
    stored_val = page.evaluate(f"() => window.localStorage.getItem({json.dumps(STORAGE_KEY)})")
    assert stored_val == "4800", f"Expected localStorage value '4800', got {stored_val!r}"
    page.reload(wait_until="domcontentloaded")
    page.locator("#overview-leftover-hero").wait_for(timeout=8000)
    expect(sim_toggle).to_have_attribute("aria-checked", "false")
    expect(sim_input).to_have_count(0)
    expect(hero).to_have_text("+$2,200.00")
    expect(bucket_expenses).to_contain_text("$3,800.00")
    expect(sim_subtitle).to_have_text("Actual $2,400.00 · Saved $4,800.00")
    expect(diff).to_have_count(0)
    expect(split_actual_note).to_have_count(0)

    sim_toggle.click()
    expect(sim_toggle).to_have_attribute("aria-checked", "true")
    expect(sim_input).to_have_value("4800")
    expect(hero).to_have_text("-$200.00")
    expect(diff).to_have_text("-$2,400.00 vs. actual +$2,200.00")
    print(f"PASS [{label}]: Reload resets toggle OFF and restores saved estimate when toggled back ON")

    # 10. Verify zero Firebase calls, zero errors, and untouched mockStore
    assert json.dumps(state["transactions"], sort_keys=True) == initial_tx_snapshot
    assert not firebase_requests, f"[{label}] Unexpected Firebase requests: {firebase_requests}"
    assert not console_errors, f"[{label}] Console errors: {console_errors}"
    assert not page_errors, f"[{label}] Page errors: {page_errors}"

    ctx.close()


def main() -> None:
    env = {k: v for k, v in os.environ.items() if not k.startswith("VITE_FIREBASE_")}
    proc = subprocess.Popen(
        ["npx", "vite", "preview", "--port", "4178", "--strictPort", "--host", "127.0.0.1"],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        start_new_session=True,
    )

    try:
        wait_for_server(PREVIEW_URL)
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                executable_path="/usr/bin/google-chrome",
                args=["--no-sandbox", "--disable-dev-shm-usage"],
            )
            run_suite(browser, {"width": 1280, "height": 900}, "desktop-1280")
            run_suite(browser, {"width": 390, "height": 844}, "mobile-390")
            browser.close()
        print("ALL HOUSING/BILLS WHAT-IF SIMULATOR QA CHECKS PASSED")
    finally:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except ProcessLookupError:
            pass
        proc.wait(timeout=10)


if __name__ == "__main__":
    main()
