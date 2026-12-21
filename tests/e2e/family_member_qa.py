import json
import os
import signal
import subprocess
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
PREVIEW_URL = "http://127.0.0.1:4176"

FAMILY_EMAIL = "family@hearth.local"
M1_EMAIL = "awong605@gmail.com"
M2_EMAIL = "sokolovadi93@gmail.com"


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


def click_nav_tab(page, is_mobile: bool, tab_id: str) -> None:
    if is_mobile:
        page.locator(f"nav[aria-label='Mobile navigation'] #nav-tab-{tab_id}").click()
    else:
        page.locator(f"nav[aria-label='Primary navigation'] #header-tab-{tab_id}").click()


def make_seed_state() -> dict:
    return {
        "today": "2026-12-20",
        "transactions": {
            "tx-inc-m1": {
                "id": "tx-inc-m1",
                "type": "income",
                "amount": 3000.0,
                "category": "Paycheck",
                "note": "Andrew Paycheck",
                "date": "2026-12-01",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000001000,
            },
            "tx-inc-m2": {
                "id": "tx-inc-m2",
                "type": "income",
                "amount": 2000.0,
                "category": "Paycheck",
                "note": "Diana Paycheck",
                "date": "2026-12-01",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": M2_EMAIL,
                "createdAt": 1700000002000,
            },
            "tx-exp-m1": {
                "id": "tx-exp-m1",
                "type": "expense",
                "amount": 200.0,
                "category": "Groceries",
                "note": "Andrew Groceries",
                "date": "2026-12-05",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000003000,
            },
            "tx-exp-m2": {
                "id": "tx-exp-m2",
                "type": "expense",
                "amount": 300.0,
                "category": "Dining Out",
                "note": "Diana Dinner",
                "date": "2026-12-06",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": M2_EMAIL,
                "createdAt": 1700000004000,
            },
            "tx-sav-pretax": {
                "id": "tx-sav-pretax",
                "type": "savings",
                "amount": 600.0,
                "category": "Pre-tax retirement",
                "note": "401k Deferral",
                "date": "2026-12-01",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000005000,
            },
            "tx-sav-house": {
                "id": "tx-sav-house",
                "type": "savings",
                "amount": 400.0,
                "category": "House",
                "note": "House Down Payment",
                "date": "2026-12-04",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": M2_EMAIL,
                "createdAt": 1700000006000,
            },
        },
        "recurringRules": {
            "rule-rent": {
                "id": "rule-rent",
                "type": "expense",
                "amount": 1500.0,
                "category": "Housing/Bills",
                "note": "Apartment Rent",
                "frequency": "monthly",
                "dayOfMonth": 1,
                "startDate": "2026-11-01",
                "endDate": None,
                "paused": False,
                "lastGeneratedDate": "2026-12-01",
                "createdByName": "Andrew Wong",
                "createdByEmail": M1_EMAIL,
                "createdAt": 1699999000000,
                "updatedAt": 1699999000000,
            }
        },
        "categoryLimits": {"Groceries": 600},
    }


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

    # 1. LogTab defaults to Family, shows 3 options with friendly subtitle, and resets to Family after submit
    click_nav_tab(page, is_mobile, "log")
    page.locator("#log-amount-input").wait_for(timeout=5000)
    assert_no_horizontal_overflow(page, f"{label} log initial")

    expect(page.locator('[data-testid="log-member-option"]')).to_have_count(3)
    family_opt = page.locator("#log-member-family")
    expect(family_opt).to_have_attribute("aria-pressed", "true")
    expect(family_opt).to_have_attribute("data-member-tone", "family")
    expect(family_opt).to_contain_text("Family")
    expect(family_opt).to_contain_text("Shared")
    assert FAMILY_EMAIL not in family_opt.inner_text()

    # 1a. Log Expense as Family (default)
    page.locator("#log-type-expense").click()
    page.locator("#log-amount-input").fill("500")
    page.locator("#pill-groceries").click()
    page.locator("#log-note-input").fill("Costco Family Run")
    page.locator("#log-date-input").fill("2026-12-10")
    page.locator("#log-submit-btn").click()
    page.locator("#log-confirm-popup").wait_for(timeout=5000)
    costco_tx = next(t for t in state["transactions"].values() if t["note"] == "Costco Family Run")
    assert costco_tx["loggedByEmail"] == FAMILY_EMAIL
    assert costco_tx["loggedByName"] == "Family"
    expect(family_opt).to_have_attribute("aria-pressed", "true")

    # 1b. Log Income as Family (default)
    page.locator("#log-type-income").click()
    page.locator("#log-amount-input").fill("5000")
    page.locator("#log-note-input").fill("Joint Tax Refund")
    page.locator("#log-date-input").fill("2026-12-12")
    page.locator("#log-submit-btn").click()
    page.locator("#log-confirm-popup").wait_for(timeout=5000)
    refund_tx = next(t for t in state["transactions"].values() if t["note"] == "Joint Tax Refund")
    assert refund_tx["loggedByEmail"] == FAMILY_EMAIL
    assert refund_tx["loggedByName"] == "Family"

    # 1c. Log Savings as Family (select Andrew first, then switch back to Family, then log as Diana to test reset)
    page.locator("#log-type-savings").click()
    page.locator("#log-amount-input").fill("600")
    page.locator("#pill-vacation").click()
    page.locator("#log-note-input").fill("Family Hawaii Fund")
    page.locator("#log-date-input").fill("2026-12-14")
    page.locator("#log-submit-btn").click()
    page.locator("#log-confirm-popup").wait_for(timeout=5000)
    hawaii_tx = next(t for t in state["transactions"].values() if t["note"] == "Family Hawaii Fund")
    assert hawaii_tx["loggedByEmail"] == FAMILY_EMAIL

    # 1d. Log Expense as Diana and verify switcher resets to Family
    page.locator("#log-type-expense").click()
    page.locator("#log-amount-input").fill("50")
    page.locator("#pill-shopping").click()
    page.locator("#log-note-input").fill("Diana Book Order")
    page.locator("#log-date-input").fill("2026-12-15")
    page.locator("#log-member-sokolovadi93").click()
    expect(page.locator("#log-member-sokolovadi93")).to_have_attribute("aria-pressed", "true")
    page.locator("#log-submit-btn").click()
    page.locator("#log-confirm-popup").wait_for(timeout=5000)
    expect(family_opt).to_have_attribute("aria-pressed", "true")
    book_tx = next(t for t in state["transactions"].values() if t["note"] == "Diana Book Order")
    assert book_tx["loggedByEmail"] == M2_EMAIL

    # 1e. Log Recurring Rule as Family (default)
    page.locator("#log-type-expense").click()
    page.locator("#log-amount-input").fill("80")
    page.locator("#pill-housing-bills").click()
    page.locator("#log-note-input").fill("Family Fiber Internet")
    page.locator("#log-recurring-toggle").click()
    page.locator("#log-recurring-start").fill("2026-12-20")
    page.locator("#log-submit-btn").click()
    page.locator("#log-confirm-popup").wait_for(timeout=5000)
    expect(family_opt).to_have_attribute("aria-pressed", "true")
    fiber_rule = next(r for r in state["recurringRules"].values() if r["note"] == "Family Fiber Internet")
    assert fiber_rule["createdByEmail"] == FAMILY_EMAIL
    assert fiber_rule["createdByName"] == "Family"
    print(f"PASS [{label}]: LogTab defaults to Family, logs Expense/Income/Savings/Recurring, and resets to Family")

    # 2. OverviewTab Household Split: 3-segment bars, legend, totals & percentages
    # Income: Andrew $3,000 (30%), Diana $2,000 (20%), Family $5,000 (50%), Total $10,000
    # Expenses: Andrew $200, Diana $350, Family $580 (Costco 500 + Fiber 80) -> Total $1,130
    # Savings: Andrew $600 (37%/38%), Diana $400 (25%), Family $600 (38%/37%), Total $1,600
    click_nav_tab(page, is_mobile, "overview")
    page.locator("#overview-household-split").wait_for(timeout=5000)
    assert_no_horizontal_overflow(page, f"{label} overview household split")

    legend = page.locator('[data-testid="household-split-legend"]')
    expect(legend).to_contain_text("Andrew")
    expect(legend).to_contain_text("Diana")
    expect(legend).to_contain_text("Family")

    expect(page.locator("#split-income")).to_contain_text("$10,000.00")
    expect(page.locator('[data-testid="split-income-member1"]')).to_contain_text("$3,000.00")
    expect(page.locator('[data-testid="split-income-member1"]')).to_contain_text("(30%)")
    expect(page.locator('[data-testid="split-income-member2"]')).to_contain_text("$2,000.00")
    expect(page.locator('[data-testid="split-income-member2"]')).to_contain_text("(20%)")
    expect(page.locator('[data-testid="split-income-family"]')).to_contain_text("$5,000.00")
    expect(page.locator('[data-testid="split-income-family"]')).to_contain_text("(50%)")
    expect(page.locator('[data-testid="split-income-segment-member1"]')).to_be_visible()
    expect(page.locator('[data-testid="split-income-segment-member2"]')).to_be_visible()
    expect(page.locator('[data-testid="split-income-segment-family"]')).to_be_visible()

    expect(page.locator("#split-expenses")).to_contain_text("$1,130.00")
    expect(page.locator('[data-testid="split-expenses-family"]')).to_contain_text("$580.00")
    expect(page.locator('[data-testid="split-expenses-segment-family"]')).to_be_visible()

    expect(page.locator("#split-savings")).to_contain_text("$1,600.00")
    expect(page.locator('[data-testid="split-savings-family"]')).to_contain_text("$600.00")
    expect(page.locator('[data-testid="split-savings-segment-family"]')).to_be_visible()
    print(f"PASS [{label}]: Overview 3-segment Household Split verified")

    # 3. SpendingTab Member Filter (All, Andrew, Diana, Family) + live edit update
    click_nav_tab(page, is_mobile, "spending")
    page.locator("#spending-member-filter").wait_for(timeout=5000)
    assert_no_horizontal_overflow(page, f"{label} spending filter all")

    donut_center = page.locator("#spending-donut-center")
    expect(page.locator("#spending-member-filter-all")).to_have_attribute("aria-selected", "true")
    expect(donut_center).to_contain_text("$1,130.00")

    # Filter -> Andrew ($200.00 Groceries only)
    page.locator("#spending-member-filter-awong605").click()
    expect(page.locator("#spending-member-filter-awong605")).to_have_attribute("aria-selected", "true")
    expect(donut_center).to_contain_text("$200.00")
    expect(page.locator('[data-testid="spending-donut-segment"]')).to_have_count(1)
    expect(page.locator("#spending-cat-groceries")).to_contain_text("$200.00")
    expect(page.locator("#spending-cat-groceries")).to_contain_text("100%")

    # Filter -> Diana ($350.00: Dining Out $300 + Shopping $50)
    page.locator("#spending-member-filter-sokolovadi93").click()
    expect(donut_center).to_contain_text("$350.00")
    expect(page.locator('[data-testid="spending-donut-segment"]')).to_have_count(2)

    # Filter -> Family ($580.00: Groceries $500 + Housing/Bills $80)
    page.locator("#spending-member-filter-family").click()
    expect(donut_center).to_contain_text("$580.00")
    expect(page.locator('[data-testid="spending-donut-segment"]')).to_have_count(2)
    page.locator("#spending-cat-groceries").click()
    costco_row = page.locator(f'[data-testid="spending-tx-row"][data-tx-id="{costco_tx["id"]}"]')
    costco_row.wait_for(timeout=5000)
    expect(costco_row.locator('[data-testid="spending-member-pill"]')).to_have_attribute("data-member-tone", "family")
    expect(costco_row.locator('[data-testid="spending-member-pill"]')).to_contain_text("Family")

    # Edit Costco Family Run from Family -> Andrew while filtered to Family => disappears live from Family view!
    costco_row.click()
    dialog = page.locator('[role="dialog"][aria-labelledby="edit-modal-title"]')
    dialog.wait_for(timeout=5000)
    expect(page.locator("#edit-tx-member-family")).to_have_attribute("aria-pressed", "true")
    page.locator("#edit-tx-member-awong605").click()
    page.locator("#edit-tx-save-btn").click()
    dialog.wait_for(state="detached", timeout=5000)

    # Family total drops to $80.00 (Housing/Bills only), Groceries shows 0 transactions
    expect(donut_center).to_contain_text("$0.00")  # Groceries is still expanded
    page.locator("#spending-cat-groceries").click()  # collapse Groceries
    expect(donut_center).to_contain_text("$80.00")

    # Switch to Andrew -> now $700.00 ($200 + $500)
    page.locator("#spending-member-filter-awong605").click()
    expect(donut_center).to_contain_text("$700.00")

    # Switch back to All -> still $1,130.00 total
    page.locator("#spending-member-filter-all").click()
    expect(donut_center).to_contain_text("$1,130.00")
    print(f"PASS [{label}]: SpendingTab member filter & live edit reassignment verified")

    # 4. SavingsTab defaults to Pre-tax OFF, shows Family pill with amber tone, and toggles ON/OFF cleanly
    click_nav_tab(page, is_mobile, "savings")
    pretax_toggle = page.locator("#savings-pretax-toggle")
    savings_center = page.locator("#savings-donut-center")
    expect(pretax_toggle).to_have_attribute("aria-checked", "false")
    expect(page.locator("#savings-cat-pre-tax-retirement")).to_have_count(0)
    # Non-pre-tax savings: House $400 + Vacation $600 = $1,000.00
    expect(savings_center).to_contain_text("$1,000.00")

    page.locator("#savings-cat-vacation").click()
    hawaii_row = page.locator(f'[data-testid="savings-tx-row"][data-tx-id="{hawaii_tx["id"]}"]')
    hawaii_row.wait_for(timeout=5000)
    expect(hawaii_row.locator('[data-testid="savings-member-pill"]')).to_have_attribute("data-member-tone", "family")
    expect(hawaii_row.locator('[data-testid="savings-member-pill"]')).to_contain_text("Family")

    # Toggle Pre-tax ON -> $1,600.00
    page.locator("#savings-cat-vacation").click()  # collapse
    pretax_toggle.click()
    expect(pretax_toggle).to_have_attribute("aria-checked", "true")
    expect(page.locator("#savings-cat-pre-tax-retirement")).to_be_visible()
    expect(savings_center).to_contain_text("$1,600.00")

    # Toggle Pre-tax OFF -> $1,000.00
    pretax_toggle.click()
    expect(pretax_toggle).to_have_attribute("aria-checked", "false")
    expect(savings_center).to_contain_text("$1,000.00")
    print(f"PASS [{label}]: SavingsTab default OFF toggle & Family pill verified")

    # 5. RecurringTab & EditRecurringModal Family attribution
    click_nav_tab(page, is_mobile, "recurring")
    fiber_card = page.locator(f'[data-testid="recurring-rule-card"][data-rule-id="{fiber_rule["id"]}"]')
    fiber_card.wait_for(timeout=5000)
    fiber_pill = fiber_card.locator('[data-testid="rule-member-pill"]')
    expect(fiber_pill).to_have_attribute("data-member-tone", "family")
    expect(fiber_pill).to_contain_text("By Family")

    # Reassign Apartment Rent rule from Andrew -> Family
    rent_card = page.locator('[data-testid="recurring-rule-card"][data-rule-id="rule-rent"]')
    rent_card.locator('[data-testid="rule-edit-btn"]').click()
    page.locator("#edit-recurring-title").wait_for(timeout=5000)
    expect(page.locator('[data-testid="edit-recurring-member-option"]')).to_have_count(3)
    page.locator("#edit-recurring-member-family").click()
    expect(page.locator("#edit-recurring-member-family")).to_have_attribute("aria-pressed", "true")
    page.locator("#edit-recurring-save-btn").click()
    page.locator("#edit-recurring-title").wait_for(state="detached", timeout=5000)

    rent_pill = rent_card.locator('[data-testid="rule-member-pill"]')
    expect(rent_pill).to_have_attribute("data-member-tone", "family")
    expect(rent_pill).to_contain_text("By Family")
    print(f"PASS [{label}]: RecurringTab & EditRecurringModal Family attribution verified")

    # 6. HistoryTab search for "Family" and amber Family pill
    click_nav_tab(page, is_mobile, "history")
    page.locator("#history-search-input").fill("Family")
    expect(page.locator(f'[data-tx-id="{refund_tx["id"]}"]')).to_be_visible()
    expect(page.locator(f'[data-tx-id="{hawaii_tx["id"]}"]')).to_be_visible()
    expect(page.locator('[data-tx-id="tx-inc-m1"]')).to_have_count(0)
    refund_pill = page.locator(f'[data-tx-id="{refund_tx["id"]}"] [data-testid="history-member-pill"]')
    expect(refund_pill).to_have_attribute("data-member-tone", "family")
    expect(refund_pill).to_contain_text("Family")
    page.get_by_label("Clear search").click()
    print(f"PASS [{label}]: HistoryTab Family search & amber pill verified")

    # 7. 125% UI Display Size overflow check across all tabs
    page.locator("#header-display-size-btn").click()
    page.locator("#ui-scale-btn-large").click()
    page.keyboard.press("Escape")
    page.wait_for_timeout(120)

    for tab_id in ("overview", "log", "spending", "savings", "recurring", "history"):
        click_nav_tab(page, is_mobile, tab_id)
        page.wait_for_timeout(80)
        assert_no_horizontal_overflow(page, f"{label} 125% scale {tab_id}")

    # Reset UI scale
    page.locator("#header-display-size-btn").click()
    page.locator("#ui-scale-btn-default").click()
    page.keyboard.press("Escape")
    print(f"PASS [{label}]: Zero horizontal overflow at 125% UI Display Size across all tabs")

    assert not firebase_requests, f"[{label}] Unexpected Firebase requests: {firebase_requests}"
    assert not console_errors, f"[{label}] Console errors: {console_errors}"
    assert not page_errors, f"[{label}] Page errors: {page_errors}"

    ctx.close()


def main() -> None:
    env = {k: v for k, v in os.environ.items() if not k.startswith("VITE_FIREBASE_")}
    proc = subprocess.Popen(
        ["npx", "vite", "preview", "--port", "4176", "--strictPort", "--host", "127.0.0.1"],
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
        print("ALL FAMILY ATTRIBUTION, SPENDING FILTER & SAVINGS PRE-TAX DEFAULT QA CHECKS PASSED")
    finally:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except ProcessLookupError:
            pass
        proc.wait(timeout=10)


if __name__ == "__main__":
    main()
