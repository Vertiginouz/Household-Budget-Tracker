import json
import os
import signal
import subprocess
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
PREVIEW_URL = "http://127.0.0.1:4173"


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
            "tx-groceries-1": {
                "id": "tx-groceries-1",
                "type": "expense",
                "amount": 120.5,
                "category": "Groceries",
                "note": "Trader Joe's Weekly Run",
                "date": "2026-12-18",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1700000001000,
            },
            "tx-groceries-2": {
                "id": "tx-groceries-2",
                "type": "expense",
                "amount": 45.0,
                "category": "Groceries",
                "note": "Corner Market Produce & Extra Long Merchant Note For Mobile Overflow Testing",
                "date": "2026-12-15",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": "sokolovadi93@gmail.com",
                "createdAt": 1700000002000,
            },
            "tx-dining-1": {
                "id": "tx-dining-1",
                "type": "expense",
                "amount": 60.0,
                "category": "Dining Out",
                "note": "Ramen Spot",
                "date": "2026-12-12",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1700000003000,
            },
            "recurring_rule-rent_2026-12-01": {
                "id": "recurring_rule-rent_2026-12-01",
                "type": "expense",
                "amount": 2200.0,
                "category": "Housing/Bills",
                "note": "Apartment Rent",
                "date": "2026-12-01",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1700000004000,
                "recurringRuleId": "rule-rent",
                "isRecurring": True,
            },
        },
        "recurringRules": {
            "rule-rent": {
                "id": "rule-rent",
                "type": "expense",
                "amount": 2200.0,
                "category": "Housing/Bills",
                "note": "Apartment Rent",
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
        "categoryLimits": {"Groceries": 200, "Housing/Bills": 2400},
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

    # Navigate to Spending tab (use visible nav button for mobile vs desktop)
    is_mobile = viewport["width"] < 768
    if is_mobile:
        page.locator("nav[aria-label='Mobile navigation'] #nav-tab-spending").click()
    else:
        page.locator("nav[aria-label='Primary navigation'] #header-tab-spending").click()

    page.locator("#spending-cat-groceries").wait_for(timeout=8000)
    assert_no_horizontal_overflow(page, f"{label} spending initial")

    # 1. Open & Cancel / Escape — category remains expanded, nothing changed
    page.locator("#spending-cat-groceries").click()
    row_1 = page.locator('[data-testid="spending-tx-row"][data-tx-id="tx-groceries-1"]')
    row_1.wait_for(timeout=5000)
    assert_no_horizontal_overflow(page, f"{label} groceries expanded")

    row_1.click()
    dialog = page.locator('[role="dialog"][aria-labelledby="edit-modal-title"]')
    dialog.wait_for(timeout=5000)
    assert page.locator("#edit-amount-input").input_value() == "120.5"
    assert page.locator("#edit-note-input").input_value() == "Trader Joe's Weekly Run"
    assert page.locator("#edit-date-input").input_value() == "2026-12-18"
    assert_no_horizontal_overflow(page, f"{label} edit modal open")

    # Close via Cancel
    dialog.get_by_role("button", name="Cancel").click()
    dialog.wait_for(state="detached", timeout=5000)
    assert page.locator("#spending-cat-groceries").get_attribute("aria-expanded") == "true"
    assert "Trader Joe's Weekly Run" in row_1.inner_text()
    assert "$120.50" in row_1.inner_text()

    # Open again and close via Escape
    row_1.click()
    dialog.wait_for(timeout=5000)
    page.keyboard.press("Escape")
    dialog.wait_for(state="detached", timeout=5000)
    assert page.locator("#spending-cat-groceries").get_attribute("aria-expanded") == "true"
    print(f"PASS [{label}]: Open & Cancel / Escape keeps category expanded and data unchanged")

    # 2. Edit amount, note, and member
    row_1.click()
    dialog.wait_for(timeout=5000)
    page.locator("#edit-amount-input").fill("180.25")
    page.locator("#edit-note-input").fill("Whole Foods Big Shop")
    page.locator('[data-testid="edit-tx-member-option"][data-member-email="sokolovadi93@gmail.com"]').click()
    page.locator("#edit-tx-save-btn").click()
    dialog.wait_for(state="detached", timeout=5000)

    # Verify updated row, member pill, category total ($180.25 + $45.00 = $225.25 > $200 limit), donut center, and progress bar
    expect(row_1).to_contain_text("Whole Foods Big Shop")
    expect(row_1).to_contain_text("$180.25")
    expect(row_1.locator('[data-testid="spending-member-pill"]')).to_contain_text("Diana")
    expect(page.locator("#spending-cat-groceries")).to_contain_text("$225.25")
    expect(page.locator("section:first-child").first).to_contain_text("$225.25")
    # Over limit progress bar color should be rose (#F43F5E -> rgb(244, 63, 94)) after transition
    page.wait_for_function(
        """() => {
            const el = document.querySelector('#spending-cat-groceries div.h-full.rounded-full');
            return el && getComputedStyle(el).backgroundColor === 'rgb(244, 63, 94)';
        }""",
        timeout=5000,
    )
    print(f"PASS [{label}]: Edit amount/note/member updates row, pill, total, donut center, and progress bar")

    # 3. Recategorize expense from Groceries -> Dining Out
    row_1.click()
    dialog.wait_for(timeout=5000)
    dialog.get_by_role("button", name="Dining Out", exact=True).click()
    page.locator("#edit-tx-save-btn").click()
    dialog.wait_for(state="detached", timeout=5000)

    expect(page.locator('[data-testid="spending-tx-row"][data-tx-id="tx-groceries-1"]')).to_have_count(0)
    expect(page.locator("#spending-cat-groceries")).to_contain_text("$45.00")
    expect(page.locator("#spending-cat-groceries")).to_contain_text("1 transaction")
    expect(page.locator("#spending-cat-dining-out")).to_contain_text("$240.25")
    expect(page.locator("#spending-cat-dining-out")).to_contain_text("2 transactions")

    page.locator("#spending-cat-dining-out").click()
    moved_row = page.locator('[data-testid="spending-tx-row"][data-tx-id="tx-groceries-1"]')
    moved_row.wait_for(timeout=5000)
    expect(moved_row).to_contain_text("Whole Foods Big Shop")
    print(f"PASS [{label}]: Recategorize expense moves row and updates category totals/counts")

    # 4. Change date to previous month (November 2026)
    moved_row.click()
    dialog.wait_for(timeout=5000)
    page.locator("#edit-date-input").fill("2026-11-20")
    page.locator("#edit-tx-save-btn").click()
    dialog.wait_for(state="detached", timeout=5000)

    expect(page.locator('[data-testid="spending-tx-row"][data-tx-id="tx-groceries-1"]')).to_have_count(0)
    expect(page.locator("#spending-cat-dining-out")).to_contain_text("$60.00")
    expect(page.locator("#spending-cat-dining-out")).to_contain_text("1 transaction")

    # Switch to previous month via MonthSelector
    page.locator("#month-prev-btn").click()
    expect(page.locator("#spending-cat-dining-out")).to_contain_text("$180.25")
    expect(page.locator('[data-testid="spending-tx-row"][data-tx-id="tx-groceries-1"]')).to_have_count(1)
    # Switch back to current month
    page.locator("#month-next-btn").click()
    expect(page.locator("#spending-cat-dining-out")).to_contain_text("$60.00")
    print(f"PASS [{label}]: Changing date moves expense to previous month cleanly")

    # 5. Change type to Income
    dining_row = page.locator('[data-testid="spending-tx-row"][data-tx-id="tx-dining-1"]')
    dining_row.click()
    dialog.wait_for(timeout=5000)
    dialog.get_by_role("button", name="income", exact=True).click()
    page.locator("#edit-tx-save-btn").click()
    dialog.wait_for(state="detached", timeout=5000)

    expect(page.locator('[data-testid="spending-tx-row"][data-tx-id="tx-dining-1"]')).to_have_count(0)
    expect(page.locator("#spending-cat-dining-out")).to_contain_text("$0.00")
    expect(page.locator("#spending-cat-dining-out")).to_contain_text("0 transactions")
    print(f"PASS [{label}]: Changing expense type to income removes it from Spending tab")

    # 6. Recurring entry & Edit Rule shortcut
    page.locator("#spending-cat-housing-bills").click()
    rent_row = page.locator('[data-testid="spending-tx-row"][data-tx-id="recurring_rule-rent_2026-12-01"]')
    rent_row.wait_for(timeout=5000)
    expect(rent_row.locator('[data-testid="spending-recurring-entry-icon"]')).to_have_count(1)

    rent_row.click()
    dialog.wait_for(timeout=5000)
    expect(dialog.get_by_text("Recurring entry · edits apply only to this entry")).to_be_visible()
    page.locator("#edit-tx-edit-rule-btn").click()

    # EditRecurringModal should open
    rule_dialog = page.locator('[role="dialog"]')
    rule_dialog.wait_for(timeout=5000)
    page.locator("#edit-recurring-save-btn").wait_for(timeout=5000)
    page.locator("#edit-recurring-save-btn").click()
    page.locator("#edit-recurring-save-btn").wait_for(state="detached", timeout=5000)
    print(f"PASS [{label}]: Recurring entry shows badge + Edit Rule opens EditRecurringModal cleanly")

    # 7. Convert one-off entry to recurring from Spending tab
    page.locator("#spending-cat-groceries").click()
    groc_2_row = page.locator('[data-testid="spending-tx-row"][data-tx-id="tx-groceries-2"]')
    groc_2_row.wait_for(timeout=5000)
    expect(groc_2_row.locator('[data-testid="spending-recurring-entry-icon"]')).to_have_count(0)

    groc_2_row.click()
    dialog.wait_for(timeout=5000)
    page.locator("#edit-tx-recurring-toggle").click()
    expect(page.locator("#edit-tx-save-btn")).to_have_text("Save & Make Recurring")
    page.locator("#edit-tx-save-btn").click()
    dialog.wait_for(state="detached", timeout=5000)

    expect(groc_2_row.locator('[data-testid="spending-recurring-entry-icon"]')).to_have_count(1)
    print(f"PASS [{label}]: Converting one-off entry to recurring displays Repeat icon in Spending tab")

    # 8. Overflow check at 125% UI scale on mobile with expanded long merchant note
    if is_mobile:
        page.locator("#header-display-size-btn").click()
        page.locator("#ui-scale-btn-large").click()
        page.keyboard.press("Escape")
        page.wait_for_timeout(100)
        assert_no_horizontal_overflow(page, f"{label} 125% scale expanded long note")
        print(f"PASS [{label}]: No horizontal overflow at 125% UI scale with expanded long note")
        # Reset scale back to default for cleanliness
        page.locator("#header-display-size-btn").click()
        page.locator("#ui-scale-btn-default").click()
        page.keyboard.press("Escape")

    assert not firebase_requests, f"[{label}] Unexpected Firebase requests: {firebase_requests}"
    assert not console_errors, f"[{label}] Console errors: {console_errors}"
    assert not page_errors, f"[{label}] Page errors: {page_errors}"

    ctx.close()


def main() -> None:
    env = {k: v for k, v in os.environ.items() if not k.startswith("VITE_FIREBASE_")}
    proc = subprocess.Popen(
        ["npx", "vite", "preview", "--port", "4173", "--strictPort", "--host", "127.0.0.1"],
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
        print("ALL SPENDING EDIT QA CHECKS PASSED")
    finally:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except ProcessLookupError:
            pass
        proc.wait(timeout=10)


if __name__ == "__main__":
    main()
