import json
import os
import signal
import subprocess
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
PREVIEW_URL = "http://127.0.0.1:4175"

EXPECTED_TAB_ORDER = [
    "overview",
    "log",
    "spending",
    "savings",
    "recurring",
    "history",
]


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


def make_seed_state() -> dict:
    return {
        "today": "2026-12-20",
        "transactions": {
            "tx-income-dec": {
                "id": "tx-income-dec",
                "type": "income",
                "amount": 6800.0,
                "category": "Paycheck",
                "note": "December Salary",
                "date": "2026-12-01",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1700000000000,
            },
            "tx-expense-dec": {
                "id": "tx-expense-dec",
                "type": "expense",
                "amount": 320.0,
                "category": "Groceries",
                "note": "December Groceries",
                "date": "2026-12-10",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1700000001000,
            },
            "tx-expense-nov": {
                "id": "tx-expense-nov",
                "type": "expense",
                "amount": 180.0,
                "category": "Dining Out",
                "note": "November Dinner",
                "date": "2026-11-14",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": "sokolovadi93@gmail.com",
                "createdAt": 1699000001000,
            },
            "tx-sav-vac-1": {
                "id": "tx-sav-vac-1",
                "type": "savings",
                "amount": 400.0,
                "category": "Vacation",
                "note": "Japan Trip Fund",
                "date": "2026-12-18",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1700000002000,
            },
            "tx-sav-vac-2": {
                "id": "tx-sav-vac-2",
                "type": "savings",
                "amount": 200.0,
                "category": "Vacation",
                "note": "Extra Long Vacation Deposit Note For Narrow Mobile Viewport Overflow Testing",
                "date": "2026-12-11",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": "sokolovadi93@gmail.com",
                "createdAt": 1700000003000,
            },
            "tx-sav-house-1": {
                "id": "tx-sav-house-1",
                "type": "savings",
                "amount": 800.0,
                "category": "House",
                "note": "Down Payment Transfer",
                "date": "2026-12-08",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1700000004000,
            },
            "tx-sav-legacy-1": {
                "id": "tx-sav-legacy-1",
                "type": "savings",
                "amount": 100.0,
                "category": "Savings",
                "note": "Legacy Rainy Day",
                "date": "2026-12-05",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": "sokolovadi93@gmail.com",
                "createdAt": 1700000005000,
            },
            "recurring_rule-401k_2026-12-01": {
                "id": "recurring_rule-401k_2026-12-01",
                "type": "savings",
                "amount": 500.0,
                "category": "Pre-tax retirement",
                "note": "401(k) Contribution",
                "date": "2026-12-01",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1700000006000,
                "recurringRuleId": "rule-401k",
                "isRecurring": True,
            },
            "tx-sav-nov-1": {
                "id": "tx-sav-nov-1",
                "type": "savings",
                "amount": 350.0,
                "category": "Cars",
                "note": "November Car Fund",
                "date": "2026-11-15",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1699000002000,
            },
        },
        "recurringRules": {
            "rule-401k": {
                "id": "rule-401k",
                "type": "savings",
                "amount": 500.0,
                "category": "Pre-tax retirement",
                "note": "401(k) Contribution",
                "frequency": "monthly",
                "dayOfMonth": 1,
                "startDate": "2026-01-01",
                "endDate": None,
                "paused": False,
                "lastGeneratedDate": "2026-12-01",
                "createdByName": "Alex Wong",
                "createdByEmail": "awong605@gmail.com",
                "createdAt": 1699999000000,
                "updatedAt": 1699999000000,
            }
        },
        "categoryLimits": {"Groceries": 500},
    }


def click_nav_tab(page, is_mobile: bool, tab_id: str) -> None:
    if is_mobile:
        page.locator(f"nav[aria-label='Mobile navigation'] #nav-tab-{tab_id}").click()
    else:
        page.locator(f"nav[aria-label='Primary navigation'] #header-tab-{tab_id}").click()


def run_suite(browser, viewport: dict, label: str) -> None:
    state = make_seed_state()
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
        if action == "upsertTransaction":
            state["transactions"][payload["id"]] = payload
        elif action == "deleteTransaction":
            state["transactions"].pop(payload["id"], None)
        elif action == "upsertRule":
            state["recurringRules"][payload["id"]] = payload
        elif action == "patchRule":
            existing = state["recurringRules"].get(payload["id"])
            if existing:
                existing.update(payload["patch"])
        elif action == "deleteRule":
            state["recurringRules"].pop(payload["id"], None)
        elif action == "setLimits":
            state["categoryLimits"] = dict(payload or {})
        return {
            "transactions": list(state["transactions"].values()),
            "recurringRules": list(state["recurringRules"].values()),
            "categoryLimits": dict(state["categoryLimits"]),
        }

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
            inject = (
                "<script>"
                "window.__HEARTH_MOCK_MODE__=true;"
                f"window.__HEARTH_MOCK_TODAY__={json.dumps(state['today'])};"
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
    nav_selector = (
        "nav[aria-label='Mobile navigation'] button"
        if is_mobile
        else "nav[aria-label='Primary navigation'] button"
    )
    id_prefix = "nav-tab-" if is_mobile else "header-tab-"

    # 1. Verify nav tab order and switching
    actual_ids = page.locator(nav_selector).evaluate_all(
        "(els) => els.map((el) => el.id)"
    )
    expected_ids = [f"{id_prefix}{tab}" for tab in EXPECTED_TAB_ORDER]
    assert actual_ids == expected_ids, (
        f"[{label}] Unexpected nav tab order: {actual_ids} != {expected_ids}"
    )
    assert_no_horizontal_overflow(page, f"{label} overview initial")

    for tab_id in EXPECTED_TAB_ORDER:
        click_nav_tab(page, is_mobile, tab_id)
        expect(page.locator(f"#{id_prefix}{tab_id}")).to_have_attribute(
            "aria-current", "page"
        )
        assert_no_horizontal_overflow(page, f"{label} tab-{tab_id}")

    click_nav_tab(page, is_mobile, "overview")
    print(f"PASS [{label}]: Nav order & tab switching verified cleanly")

    # 2. Overview -> Spending & Savings tappable shortcuts preserving selected month (November 2026)
    page.locator("#month-prev-btn").click()
    expect(page.locator("#month-label")).to_contain_text("November 2026")

    # 2a. Expenses card -> Spending (month preserved)
    page.locator("#bucket-expenses").click()
    expect(page.locator(f"#{id_prefix}spending")).to_have_attribute("aria-current", "page")
    expect(page.locator("#month-label")).to_contain_text("November 2026")
    expect(page.locator("#spending-cat-dining-out")).to_contain_text("$180.00")

    # 2b. Expenses Monthly Buckets bar -> Spending (month preserved)
    click_nav_tab(page, is_mobile, "overview")
    expect(page.locator("#month-label")).to_contain_text("November 2026")
    page.locator("#overview-bar-expenses").click()
    expect(page.locator(f"#{id_prefix}spending")).to_have_attribute("aria-current", "page")
    expect(page.locator("#month-label")).to_contain_text("November 2026")

    # 2c. Savings card -> Savings (month preserved)
    click_nav_tab(page, is_mobile, "overview")
    expect(page.locator("#month-label")).to_contain_text("November 2026")
    page.locator("#bucket-savings").click()
    expect(page.locator(f"#{id_prefix}savings")).to_have_attribute("aria-current", "page")
    expect(page.locator("#month-label")).to_contain_text("November 2026")
    expect(page.locator("#savings-donut-center")).to_contain_text("$350.00")
    expect(page.locator("#savings-cat-cars")).to_contain_text("$350.00")

    # 2d. Savings Monthly Buckets bar -> Savings (month preserved)
    click_nav_tab(page, is_mobile, "overview")
    expect(page.locator("#month-label")).to_contain_text("November 2026")
    page.locator("#overview-bar-savings").click()
    expect(page.locator(f"#{id_prefix}savings")).to_have_attribute("aria-current", "page")
    expect(page.locator("#month-label")).to_contain_text("November 2026")
    expect(page.locator("#savings-donut-center")).to_contain_text("$350.00")
    print(f"PASS [{label}]: Overview Expenses & Savings cards/bars navigate with month preserved")

    # Switch back to December 2026 on Savings tab
    page.locator("#month-next-btn").click()
    expect(page.locator("#month-label")).to_contain_text("December 2026")
    assert_no_horizontal_overflow(page, f"{label} savings december")

    # 3. Verify Savings starts with Pre-tax retirement toggle OFF by default
    # Non-pre-tax total saved in Dec = 400 + 200 (Vacation) + 800 (House) + 100 (Savings) = $1,500.00
    pretax_toggle = page.locator("#savings-pretax-toggle")
    donut_center = page.locator("#savings-donut-center")
    expect(pretax_toggle).to_have_attribute("aria-checked", "false")
    expect(page.locator("#savings-cat-pre-tax-retirement")).to_have_count(0)
    expect(donut_center).to_contain_text("Total Saved")
    expect(donut_center).to_contain_text("$1,500.00")
    expect(page.locator('[data-testid="savings-donut-segment"]')).to_have_count(3)
    expect(page.locator('[data-testid="savings-legend-pill"]')).to_have_count(3)
    expect(page.locator("#savings-cat-house")).to_contain_text("53%")
    expect(page.locator("#savings-cat-vacation")).to_contain_text("40%")

    # Click Vacation legend pill while Pre-tax is OFF -> 600 / 1500 = 40.0%
    page.locator('[data-testid="savings-legend-pill"][data-category="Vacation"]').click()
    expect(donut_center).to_contain_text("Vacation")
    expect(donut_center).to_contain_text("$600.00")
    expect(donut_center).to_contain_text("40.0% of total")
    expect(page.locator("#savings-cat-vacation")).to_have_attribute("aria-expanded", "true")

    # Click Vacation legend pill again -> resets center readout to Total Saved
    page.locator('[data-testid="savings-legend-pill"][data-category="Vacation"]').click()
    expect(donut_center).to_contain_text("Total Saved")
    expect(donut_center).to_contain_text("$1,500.00")
    print(f"PASS [{label}]: Savings defaults to Pre-tax OFF with accurate donut, legend pills, and center readout")

    # 4. Toggle Include Pre-tax Retirement ON, back OFF, and ON again
    # Toggle ON -> total increases from $1,500.00 to $2,000.00; House goes from 53% to 40%
    pretax_toggle.click()
    expect(pretax_toggle).to_have_attribute("aria-checked", "true")
    expect(page.locator("#savings-cat-pre-tax-retirement")).to_be_visible()
    expect(
        page.locator('#savings-cat-pre-tax-retirement [data-testid="savings-pretax-badge"]')
    ).to_have_text("Pre-tax")
    expect(donut_center).to_contain_text("$2,000.00")
    expect(page.locator('[data-testid="savings-donut-segment"]')).to_have_count(4)
    expect(page.locator('[data-testid="savings-legend-pill"]')).to_have_count(4)
    expect(page.locator("#savings-cat-house")).to_contain_text("40%")
    expect(page.locator("#savings-cat-vacation")).to_contain_text("30%")

    # Toggle back OFF -> excludes Pre-tax retirement again
    pretax_toggle.click()
    expect(pretax_toggle).to_have_attribute("aria-checked", "false")
    expect(page.locator("#savings-cat-pre-tax-retirement")).to_have_count(0)
    expect(donut_center).to_contain_text("$1,500.00")
    expect(page.locator('[data-testid="savings-donut-segment"]')).to_have_count(3)

    # Toggle ON for subsequent recurring pre-tax entry checks
    pretax_toggle.click()
    expect(pretax_toggle).to_have_attribute("aria-checked", "true")
    expect(page.locator("#savings-cat-pre-tax-retirement")).to_be_visible()
    expect(donut_center).to_contain_text("$2,000.00")
    print(f"PASS [{label}]: Pre-tax retirement toggle updates donut, total, percentages, and breakdown")

    # 5. Expand Vacation category -> inspect entries, Cancel/Escape, and Edit amount/note/member
    page.locator("#savings-cat-vacation").click()
    vac_row_1 = page.locator('[data-testid="savings-tx-row"][data-tx-id="tx-sav-vac-1"]')
    vac_row_2 = page.locator('[data-testid="savings-tx-row"][data-tx-id="tx-sav-vac-2"]')
    vac_row_1.wait_for(timeout=5000)
    vac_row_2.wait_for(timeout=5000)
    expect(vac_row_1.locator('[data-testid="savings-member-pill"]')).to_contain_text("Alex")
    expect(vac_row_2.locator('[data-testid="savings-member-pill"]')).to_contain_text("Diana")
    expect(vac_row_1.locator('[data-testid="savings-recurring-entry-icon"]')).to_have_count(0)
    assert_no_horizontal_overflow(page, f"{label} savings vacation expanded")

    # Open & Cancel
    vac_row_1.click()
    dialog = page.locator('[role="dialog"][aria-labelledby="edit-modal-title"]')
    dialog.wait_for(timeout=5000)
    assert page.locator("#edit-amount-input").input_value() == "400"
    assert page.locator("#edit-note-input").input_value() == "Japan Trip Fund"
    dialog.get_by_role("button", name="Cancel").click()
    dialog.wait_for(state="detached", timeout=5000)
    expect(page.locator("#savings-cat-vacation")).to_have_attribute("aria-expanded", "true")

    # Open & Escape
    vac_row_1.click()
    dialog.wait_for(timeout=5000)
    page.keyboard.press("Escape")
    dialog.wait_for(state="detached", timeout=5000)
    expect(page.locator("#savings-cat-vacation")).to_have_attribute("aria-expanded", "true")

    # Edit amount, note, and member
    vac_row_1.click()
    dialog.wait_for(timeout=5000)
    page.locator("#edit-amount-input").fill("550.50")
    page.locator("#edit-note-input").fill("Kyoto Hotel Deposit")
    page.locator('[data-testid="edit-tx-member-option"][data-member-email="sokolovadi93@gmail.com"]').click()
    page.locator("#edit-tx-save-btn").click()
    dialog.wait_for(state="detached", timeout=5000)

    expect(vac_row_1).to_contain_text("Kyoto Hotel Deposit")
    expect(vac_row_1).to_contain_text("$550.50")
    expect(vac_row_1.locator('[data-testid="savings-member-pill"]')).to_contain_text("Diana")
    expect(page.locator("#savings-cat-vacation")).to_contain_text("$750.50")
    expect(donut_center).to_contain_text("$750.50")
    print(f"PASS [{label}]: Edit savings amount/note/member updates row, pill, total, and donut")

    # 6. Recategorize savings entry (Vacation -> House)
    vac_row_1.click()
    dialog.wait_for(timeout=5000)
    dialog.get_by_role("button", name="House", exact=True).click()
    page.locator("#edit-tx-save-btn").click()
    dialog.wait_for(state="detached", timeout=5000)

    expect(page.locator('[data-testid="savings-tx-row"][data-tx-id="tx-sav-vac-1"]')).to_have_count(0)
    expect(page.locator("#savings-cat-vacation")).to_contain_text("$200.00")
    expect(page.locator("#savings-cat-vacation")).to_contain_text("1 transaction")
    expect(page.locator("#savings-cat-house")).to_contain_text("$1,350.50")
    expect(page.locator("#savings-cat-house")).to_contain_text("2 transactions")

    # 7. Change date to November 2026 -> moves out of December and appears in November
    page.locator("#savings-cat-house").click()
    moved_row = page.locator('[data-testid="savings-tx-row"][data-tx-id="tx-sav-vac-1"]')
    moved_row.wait_for(timeout=5000)
    moved_row.click()
    dialog.wait_for(timeout=5000)
    page.locator("#edit-date-input").fill("2026-11-22")
    page.locator("#edit-tx-save-btn").click()
    dialog.wait_for(state="detached", timeout=5000)

    expect(page.locator('[data-testid="savings-tx-row"][data-tx-id="tx-sav-vac-1"]')).to_have_count(0)
    expect(page.locator("#savings-cat-house")).to_contain_text("$800.00")
    page.locator("#month-prev-btn").click()
    expect(page.locator("#savings-cat-house")).to_contain_text("$550.50")
    expect(page.locator('[data-testid="savings-tx-row"][data-tx-id="tx-sav-vac-1"]')).to_have_count(1)
    page.locator("#month-next-btn").click()
    expect(page.locator("#savings-cat-house")).to_contain_text("$800.00")

    # 8. Change type from savings -> expense removes it from Savings tab
    page.locator("#savings-cat-savings").click()
    legacy_row = page.locator('[data-testid="savings-tx-row"][data-tx-id="tx-sav-legacy-1"]')
    legacy_row.wait_for(timeout=5000)
    legacy_row.click()
    dialog.wait_for(timeout=5000)
    dialog.get_by_role("button", name="expense", exact=True).click()
    page.locator("#edit-tx-save-btn").click()
    dialog.wait_for(state="detached", timeout=5000)

    expect(page.locator('[data-testid="savings-tx-row"][data-tx-id="tx-sav-legacy-1"]')).to_have_count(0)
    expect(page.locator("#savings-cat-savings")).to_have_count(0)
    print(f"PASS [{label}]: Recategorize, date move, and type change behave cleanly")

    # 9. Recurring savings entry & Edit Rule shortcut
    page.locator("#savings-cat-pre-tax-retirement").click()
    rec_row = page.locator('[data-testid="savings-tx-row"][data-tx-id="recurring_rule-401k_2026-12-01"]')
    rec_row.wait_for(timeout=5000)
    expect(rec_row.locator('[data-testid="savings-recurring-entry-icon"]')).to_have_count(1)

    rec_row.click()
    dialog.wait_for(timeout=5000)
    expect(dialog.get_by_text("Recurring entry · edits apply only to this entry")).to_be_visible()
    page.locator("#edit-tx-edit-rule-btn").click()

    page.locator("#edit-recurring-save-btn").wait_for(timeout=5000)
    page.locator("#edit-recurring-save-btn").click()
    page.locator("#edit-recurring-save-btn").wait_for(state="detached", timeout=5000)
    print(f"PASS [{label}]: Recurring savings entry & Edit Rule modal verified")

    # 10. Convert one-off savings entry to recurring
    page.locator("#savings-cat-house").click()
    house_row = page.locator('[data-testid="savings-tx-row"][data-tx-id="tx-sav-house-1"]')
    house_row.wait_for(timeout=5000)
    expect(house_row.locator('[data-testid="savings-recurring-entry-icon"]')).to_have_count(0)

    house_row.click()
    dialog.wait_for(timeout=5000)
    page.locator("#edit-tx-recurring-toggle").click()
    expect(page.locator("#edit-tx-save-btn")).to_have_text("Save & Make Recurring")
    page.locator("#edit-tx-save-btn").click()
    dialog.wait_for(state="detached", timeout=5000)

    expect(house_row.locator('[data-testid="savings-recurring-entry-icon"]')).to_have_count(1)
    print(f"PASS [{label}]: Convert one-off savings entry to recurring verified")

    # 11. 125% UI Display Size overflow check on Savings (with long note) and Overview
    page.locator("#savings-cat-vacation").click()
    page.locator("#header-display-size-btn").click()
    page.locator("#ui-scale-btn-large").click()
    page.keyboard.press("Escape")
    page.wait_for_timeout(120)
    assert_no_horizontal_overflow(page, f"{label} 125% scale savings expanded long note")

    click_nav_tab(page, is_mobile, "overview")
    page.wait_for_timeout(100)
    assert_no_horizontal_overflow(page, f"{label} 125% scale overview")

    # Reset scale to default
    page.locator("#header-display-size-btn").click()
    page.locator("#ui-scale-btn-default").click()
    page.keyboard.press("Escape")
    print(f"PASS [{label}]: Zero horizontal overflow at 125% UI scale")

    assert not firebase_requests, f"[{label}] Unexpected Firebase requests: {firebase_requests}"
    assert not console_errors, f"[{label}] Console errors: {console_errors}"
    assert not page_errors, f"[{label}] Page errors: {page_errors}"

    ctx.close()


def main() -> None:
    env = {k: v for k, v in os.environ.items() if not k.startswith("VITE_FIREBASE_")}
    proc = subprocess.Popen(
        ["npx", "vite", "preview", "--port", "4175", "--strictPort", "--host", "127.0.0.1"],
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
            run_suite(browser, {"width": 375, "height": 812}, "mobile-375")
            run_suite(browser, {"width": 1280, "height": 800}, "desktop-1280")
            browser.close()
        print("ALL SAVINGS TAB & OVERVIEW SHORTCUT QA CHECKS PASSED")
    finally:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except ProcessLookupError:
            pass
        proc.wait(timeout=10)


if __name__ == "__main__":
    main()
