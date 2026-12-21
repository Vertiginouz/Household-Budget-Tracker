import json
import os
import signal
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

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


def main() -> None:
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("VITE_FIREBASE_")
    }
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

            # 1. Verify production safety gate: without __HEARTH_MOCK_MODE__, AuthGate renders
            gate_ctx = browser.new_context(
                viewport={"width": 375, "height": 812},
                service_workers="block",
            )
            gate_page = gate_ctx.new_page()
            gate_page.route(
                "**/*",
                lambda route: route.continue_()
                if route.request.url.startswith(PREVIEW_URL)
                else route.abort(),
            )
            gate_page.goto(PREVIEW_URL, wait_until="domcontentloaded")
            gate_page.get_by_text("Firebase Setup Required").wait_for(timeout=8000)
            gate_ctx.close()
            print("PASS: Production safety gate active (AuthGate shown without mock flag)")

            # 2. Full E2E QA with strictly mocked in-memory store
            state = {
                "today": "2026-01-31",
                "transactions": {},
                "recurringRules": {},
                "categoryLimits": {"Housing/Bills": 2400, "Groceries": 600},
            }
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

            ctx = browser.new_context(
                viewport={"width": 375, "height": 812},
                service_workers="block",
            )
            ctx.expose_function("__hearthBridgeCall", bridge_call)

            def route_handler(route):
                url = route.request.url
                if any(
                    bad in url.lower()
                    for bad in (
                        "firebase",
                        "firestore",
                        "identitytoolkit",
                        "securetoken",
                    )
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
                    route.fulfill(
                        status=resp.status,
                        headers=resp.headers,
                        body=html,
                    )
                    return
                route.continue_()

            ctx.route("**/*", route_handler)

            page = ctx.new_page()
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            page.goto(PREVIEW_URL, wait_until="domcontentloaded")
            page.locator("#overview-leftover-hero").wait_for(timeout=8000)
            assert page.locator("#nav-tab-overview").get_attribute("aria-current") == "page"
            first_mobile_tab_id = page.locator("nav[aria-label='Mobile navigation'] button").first.get_attribute("id")
            assert first_mobile_tab_id == "nav-tab-overview", f"Expected Overview first in mobile nav, got {first_mobile_tab_id}"
            expected_version = f"v{json.loads((ROOT / 'public' / 'version.json').read_text())['version']}"
            assert page.locator("#header-version-badge").inner_text().strip() == expected_version
            page.locator("#nav-tab-log").click()
            page.locator("#log-amount-input").wait_for(timeout=8000)

            # Verify existing Savings tab in Log tab is not duplicated
            assert page.locator('[role="tablist"][aria-label="Transaction type"] [role="tab"]').count() == 3
            assert page.locator("#log-type-savings").count() == 1

            # Scenario A1: Recurring Expense (Monthly Day 31, Housing/Bills, $2200)
            page.locator("#log-type-expense").click()
            page.locator("#log-amount-input").fill("2200")
            page.locator("#pill-housing-bills").click()
            page.locator("#log-note-input").fill("Apartment Rent")
            page.locator("#log-recurring-toggle").click()
            page.locator("#log-freq-monthly").click()
            assert page.locator("#log-recurring-day").input_value() == "31"
            assert page.get_by_text("Shorter months automatically log on their last day").is_visible()

            # Test End Date < Start Date validation before clearing
            page.locator("#log-recurring-end").fill("2026-01-10")
            assert page.get_by_text("End date must be on or after the start date.").is_visible()
            assert page.locator("#log-submit-btn").is_disabled()
            page.get_by_label("Clear end date").click()
            assert page.locator("#log-submit-btn").is_enabled()

            page.locator("#log-submit-btn").click()
            page.locator("#log-confirm-popup").wait_for(timeout=5000)

            # Scenario A2: Recurring Income (Bi-Weekly, Paycheck, $3200)
            page.locator("#log-type-income").click()
            page.locator("#log-amount-input").fill("3200")
            page.locator("#pill-paycheck").click()
            page.locator("#log-note-input").fill("Salary")
            page.locator("#log-recurring-toggle").click()
            page.locator("#log-freq-biweekly").click()
            page.locator("#log-submit-btn").click()
            page.locator("#log-confirm-popup").wait_for(timeout=5000)

            # Scenario A3: Recurring Savings (Weekly, Vacation, $150)
            page.locator("#log-type-savings").click()
            page.locator("#log-amount-input").fill("150")
            page.locator("#pill-vacation").click()
            page.locator("#log-note-input").fill("Europe Trip")
            page.locator("#log-recurring-toggle").click()
            page.locator("#log-freq-weekly").click()
            page.locator("#log-submit-btn").click()
            page.locator("#log-confirm-popup").wait_for(timeout=5000)

            # Scenario A4: Recurring Savings (Monthly Day 15, Pre-tax retirement, $500, bounded end date)
            page.locator("#log-type-savings").click()
            page.locator("#log-amount-input").fill("500")
            page.locator("#pill-pre-tax-retirement").click()
            page.locator("#log-note-input").fill("401k Plan")
            page.locator("#log-recurring-toggle").click()
            page.locator("#log-freq-monthly").click()
            page.locator("#log-recurring-start").fill("2026-02-01")
            page.locator("#log-recurring-day").select_option("15")
            page.locator("#log-recurring-end").fill("2026-03-20")
            page.locator("#log-submit-btn").click()
            page.locator("#log-confirm-popup").wait_for(timeout=5000)

            assert len(state["recurringRules"]) == 4, f"Expected 4 rules, got {len(state['recurringRules'])}"
            assert len(state["transactions"]) == 3, f"Expected 3 initial due tx, got {len(state['transactions'])}"

            # Find rule IDs for deterministic ID assertions
            rent_rule = next(r for r in state["recurringRules"].values() if r["note"] == "Apartment Rent")
            salary_rule = next(r for r in state["recurringRules"].values() if r["note"] == "Salary")
            trip_rule = next(r for r in state["recurringRules"].values() if r["note"] == "Europe Trip")
            k401_rule = next(r for r in state["recurringRules"].values() if r["note"] == "401k Plan")

            assert f"recurring_{rent_rule['id']}_2026-01-31" in state["transactions"]
            assert f"recurring_{salary_rule['id']}_2026-01-31" in state["transactions"]
            assert f"recurring_{trip_rule['id']}_2026-01-31" in state["transactions"]
            print("PASS: Scenario A - Created Recurring Expense, Income, and Savings (with validation)")

            # Scenario B: Manage Recurring View
            page.locator("#nav-tab-recurring").click()
            page.locator("#recurring-group-income").wait_for(timeout=5000)
            assert page.locator('#recurring-group-income [data-testid="recurring-rule-card"]').count() == 1
            assert page.locator('#recurring-group-expense [data-testid="recurring-rule-card"]').count() == 1
            assert page.locator('#recurring-group-savings [data-testid="recurring-rule-card"]').count() == 2
            assert page.locator("#recurring-group-expense").get_by_text("Monthly · 31st").is_visible()
            assert page.locator("#recurring-group-expense").get_by_text("Next: Feb 28, 2026").is_visible()
            assert page.locator("#recurring-group-expense").get_by_text("By Family").is_visible()
            assert page.locator("#recurring-group-income").get_by_text("Bi-Weekly (Every 2 Weeks)").is_visible()
            print("PASS: Scenario B - Manage Recurring grouped view & metadata verified")

            # Scenario C: Date rollovers across short month Feb 2026 & reload duplicate check
            state["today"] = "2026-02-28"
            page.reload(wait_until="domcontentloaded")
            page.locator("#overview-leftover-hero").wait_for(timeout=8000)
            page.wait_for_function(
                """() => true""",
            )
            # Wait briefly for async mockStore sync effect
            deadline = time.time() + 5.0
            while len(state["transactions"]) < 11 and time.time() < deadline:
                page.wait_for_timeout(100)

            assert f"recurring_{rent_rule['id']}_2026-02-28" in state["transactions"], "Monthly 31st should clamp to Feb 28"
            assert f"recurring_{salary_rule['id']}_2026-02-14" in state["transactions"]
            assert f"recurring_{salary_rule['id']}_2026-02-28" in state["transactions"]
            for d in ("2026-02-07", "2026-02-14", "2026-02-21", "2026-02-28"):
                assert f"recurring_{trip_rule['id']}_{d}" in state["transactions"]
            assert f"recurring_{k401_rule['id']}_2026-02-15" in state["transactions"]
            tx_count_after_feb = len(state["transactions"])
            assert tx_count_after_feb == 11, f"Expected 11 txs through Feb 28, got {tx_count_after_feb}"

            # Reload again on same day -> zero duplicates
            page.reload(wait_until="domcontentloaded")
            page.locator("#overview-leftover-hero").wait_for(timeout=8000)
            page.wait_for_timeout(300)
            assert len(state["transactions"]) == tx_count_after_feb, "Reload generated duplicate entries!"
            print("PASS: Scenario C - Short month Feb 28 rollover & reload duplicate prevention verified")

            # Scenario D: Simultaneous two phones on March 31 (clamps back to 31st + 401k ends)
            state["today"] = "2026-03-31"
            phone2 = ctx.new_page()
            phone2.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                else None,
            )
            phone2.on("pageerror", lambda err: page_errors.append(str(err)))

            # Open/reload both simultaneously
            page.reload(wait_until="domcontentloaded")
            phone2.goto(PREVIEW_URL, wait_until="domcontentloaded")
            page.locator("#overview-leftover-hero").wait_for(timeout=8000)
            phone2.locator("#overview-leftover-hero").wait_for(timeout=8000)
            page.wait_for_timeout(500)

            # Expected Mar additions:
            # Rent: 2026-03-31 (1)
            # Salary biweekly: 2026-03-14, 2026-03-28 (2)
            # Trip weekly: 2026-03-07, 2026-03-14, 2026-03-21, 2026-03-28 (4)
            # 401k monthly day 15 (end 2026-03-20): 2026-03-15 (1)
            assert f"recurring_{rent_rule['id']}_2026-03-31" in state["transactions"], "Monthly 31st must return to Mar 31!"
            assert f"recurring_{k401_rule['id']}_2026-03-15" in state["transactions"]
            assert len(state["transactions"]) == tx_count_after_feb + 8, (
                f"Expected {tx_count_after_feb + 8} txs on Mar 31 across two phones, got {len(state['transactions'])}"
            )
            phone2.close()
            print("PASS: Scenario D - Simultaneous two phones duplicate-proof + Mar 31 recovery verified")

            # Scenario E: Pause/Resume, Edit, Delete without deleting History
            page.locator("#nav-tab-recurring").click()
            k401_card = page.locator(f'[data-rule-id="{k401_rule["id"]}"]')
            assert k401_card.get_by_text("Ended", exact=True).is_visible()

            trip_card = page.locator(f'[data-rule-id="{trip_rule["id"]}"]')
            trip_card.locator('[data-testid="rule-toggle-pause"]').click()
            page.wait_for_timeout(150)
            assert trip_card.get_by_text("Paused", exact=True).is_visible()

            # Advance to 2026-04-14 while Vacation rule is paused -> skips Apr 4 and Apr 11
            state["today"] = "2026-04-14"
            page.reload(wait_until="domcontentloaded")
            page.locator("#nav-tab-recurring").click()
            page.wait_for_timeout(400)
            assert f"recurring_{trip_rule['id']}_2026-04-04" not in state["transactions"]
            assert f"recurring_{trip_rule['id']}_2026-04-11" not in state["transactions"]

            # Resume Vacation rule on 2026-04-14 -> still does NOT backfill Apr 4 or Apr 11
            trip_card = page.locator(f'[data-rule-id="{trip_rule["id"]}"]')
            trip_card.locator('[data-testid="rule-toggle-pause"]').click()
            page.wait_for_timeout(300)
            assert f"recurring_{trip_rule['id']}_2026-04-04" not in state["transactions"]
            assert f"recurring_{trip_rule['id']}_2026-04-11" not in state["transactions"]
            assert trip_card.get_by_text("Next: Apr 18, 2026").is_visible()

            # Edit Rent rule amount 2200 -> 2350
            rent_card = page.locator(f'[data-rule-id="{rent_rule["id"]}"]')
            rent_card.locator('[data-testid="rule-edit-btn"]').click()
            page.locator("#edit-recurring-amount").fill("2350")
            page.locator("#edit-recurring-save-btn").click()
            page.wait_for_timeout(200)
            assert rent_card.get_by_text("$2,350.00").is_visible()
            # Past Mar 31 entry still 2200
            assert state["transactions"][f"recurring_{rent_rule['id']}_2026-03-31"]["amount"] == 2200

            # Advance to 2026-04-30 (short 30-day month) -> new Apr 30 Rent entry is 2350
            state["today"] = "2026-04-30"
            page.reload(wait_until="domcontentloaded")
            page.wait_for_timeout(400)
            apr_rent_id = f"recurring_{rent_rule['id']}_2026-04-30"
            assert apr_rent_id in state["transactions"]
            assert state["transactions"][apr_rent_id]["amount"] == 2350

            # Delete Vacation rule -> rule removed, past Vacation transactions remain in state & History
            trip_tx_count_before = sum(
                1
                for t in state["transactions"].values()
                if t.get("recurringRuleId") == trip_rule["id"]
            )
            assert trip_tx_count_before > 0
            page.locator("#nav-tab-recurring").click()
            trip_card = page.locator(f'[data-rule-id="{trip_rule["id"]}"]')
            trip_card.locator('[data-testid="rule-delete-btn"]').click()
            trip_card.locator('[data-testid="rule-confirm-delete"]').click()
            page.wait_for_timeout(200)
            assert trip_rule["id"] not in state["recurringRules"]
            trip_tx_count_after = sum(
                1
                for t in state["transactions"].values()
                if t.get("recurringRuleId") == trip_rule["id"]
            )
            assert trip_tx_count_after == trip_tx_count_before, "Deleting rule deleted past transactions!"
            print("PASS: Scenario E - Pause/Resume, Edit, and Delete (preserving History) verified")

            # Scenario F: Savings excluded from Spending totals & recurring icon in History
            # Log one manual expense on 2026-04-30
            page.locator("#nav-tab-log").click()
            page.locator("#log-amount-input").fill("45.50")
            page.locator("#pill-groceries").click()
            page.locator("#log-note-input").fill("Manual Groceries")
            page.locator("#log-submit-btn").click()
            page.locator("#log-confirm-popup").wait_for(timeout=5000)

            # Test Manage shortcut from LogTab and + New Recurring shortcut from RecurringTab
            page.locator("#log-manage-recurring-btn").click()
            page.locator("#recurring-add-btn").click()
            assert page.locator("#log-recurring-toggle").get_attribute("aria-checked") == "true"

            # Create a Yearly Recurring Expense ($120, Services, Domain Renewal)
            page.locator("#log-type-expense").click()
            page.locator("#log-amount-input").fill("120")
            page.locator("#pill-services").click()
            page.locator("#log-note-input").fill("Domain Renewal")
            page.locator("#log-freq-yearly").click()
            page.locator("#log-submit-btn").click()
            page.locator("#log-confirm-popup").wait_for(timeout=5000)
            domain_rule = next(r for r in state["recurringRules"].values() if r["note"] == "Domain Renewal")
            assert f"recurring_{domain_rule['id']}_2026-04-30" in state["transactions"]

            # Navigate to Overview and step back to February 2026 (2026-02)
            # Feb 2026 has: Income 6400 (2x 3200), Expense 2200, Normal Savings 600 (4x 150), Pre-tax 500 -> Leftover +3600 (ON) / +4200 (OFF)
            page.locator("#nav-tab-overview").click()
            page.locator("#month-prev-btn").click()  # Mar 2026
            page.locator("#month-prev-btn").click()  # Feb 2026
            assert page.get_by_text("February 2026").is_visible()
            assert page.locator("#bucket-income").get_by_text("$6,400.00").is_visible()
            assert page.locator("#bucket-expenses").get_by_text("$2,200.00").is_visible()
            assert page.locator("#bucket-savings").get_by_text("$600.00").is_visible()
            assert page.locator("#bucket-savings").get_by_text("+ $500.00 pre-tax").is_visible()

            # Default ON state: Savings included, Pre-tax retirement excluded
            toggle = page.locator("#overview-include-savings-toggle")
            assert toggle.get_attribute("aria-checked") == "true"
            assert page.locator("#overview-leftover-hero").inner_text().strip() == "+$3,600.00"
            assert page.locator("#bucket-leftover").get_by_text("+$3,600.00").is_visible()
            assert page.locator("#overview-leftover-rate").inner_text().strip() == "56% left"
            assert "excl. $500.00 pre-tax" in page.locator("#overview-leftover-formula").inner_text()
            assert page.locator("#savings-pretax-note").is_visible()

            # Toggle OFF: entire Savings bucket excluded, Pre-tax retirement stays excluded
            toggle.click()
            assert toggle.get_attribute("aria-checked") == "false"
            assert page.locator("#overview-leftover-hero").inner_text().strip() == "+$4,200.00"
            assert page.locator("#bucket-leftover").get_by_text("+$4,200.00").is_visible()
            assert page.locator("#overview-leftover-rate").inner_text().strip() == "66% left"
            assert page.locator("#overview-leftover-formula").inner_text().strip() == "Income − Expenses (Savings excluded)"
            assert page.locator("#bucket-savings").get_by_text("$600.00").is_visible()
            assert page.locator("#bucket-savings").get_by_text("+ $500.00 pre-tax").is_visible()
            assert page.locator("#bucket-savings-excluded-note").is_visible()
            assert page.locator("#savings-pretax-note").is_visible()

            # Switch to Spending tab (still Feb 2026, Total Spent $2,200.00) and back -> toggle stays OFF
            page.locator("#nav-tab-spending").click()
            assert page.get_by_text("$2,200.00").first.is_visible()
            page.locator("#spending-cat-housing-bills").click()
            assert page.get_by_text("Apartment Rent").first.is_visible()

            page.locator("#nav-tab-overview").click()
            assert toggle.get_attribute("aria-checked") == "false"
            assert page.locator("#overview-leftover-hero").inner_text().strip() == "+$4,200.00"

            # Toggle back ON -> returns to +$3,600.00 (Pre-tax $500 still excluded)
            toggle.click()
            assert toggle.get_attribute("aria-checked") == "true"
            assert page.locator("#overview-leftover-hero").inner_text().strip() == "+$3,600.00"

            # History tab: recurring entries have recurring-entry-icon, manual entry does not
            page.locator("#nav-tab-history").click()
            manual_row = page.locator('[data-testid="history-tx-row"]', has_text="Manual Groceries").first
            assert manual_row.locator('[data-testid="recurring-entry-icon"]').count() == 0
            rent_row = page.locator('[data-testid="history-tx-row"]', has_text="Apartment Rent").first
            assert rent_row.locator('[data-testid="recurring-entry-icon"]').count() == 1
            print("PASS: Scenario F - Savings exclusion from Spending, Yearly rule & History recurring icon verified")

            # Scenario G: Convert existing manual entry to recurring, no-backfill past entry, Edit Rule shortcut, deleted-rule edge case
            orig_manual_tx = next(
                t for t in state["transactions"].values() if t["note"] == "Manual Groceries"
            )
            orig_manual_id = orig_manual_tx["id"]
            orig_manual_created_at = orig_manual_tx["createdAt"]
            tx_count_before_convert = len(state["transactions"])
            rule_count_before_convert = len(state["recurringRules"])

            # G1: Convert Manual Groceries (dated 2026-04-30 = today) to weekly recurring with edited amount
            manual_row.get_by_label("Edit Manual Groceries").click()
            page.locator("#edit-modal-title").wait_for(timeout=3000)
            assert page.locator("#edit-tx-edit-rule-btn").count() == 0
            assert page.locator("#edit-tx-save-btn").inner_text() == "Save Changes"

            page.locator("#edit-amount-input").fill("52.25")
            page.locator("#edit-tx-recurring-toggle").click()
            assert page.locator("#edit-tx-recurring-toggle").get_attribute("aria-checked") == "true"
            assert page.locator("#edit-tx-save-btn").inner_text() == "Save & Make Recurring"

            # Verify Monthly defaults to entry day (30), clamping hint, and live preview
            assert page.locator("#edit-tx-recurring-day").input_value() == "30"
            assert page.get_by_text("Shorter months automatically log on their last day").is_visible()
            assert "May 30, 2026" in page.locator("#edit-tx-recurring-preview").inner_text()

            # Verify End Date < entry date validation and Clear button
            page.locator("#edit-tx-recurring-end").fill("2026-04-01")
            assert page.get_by_text("End date must be on or after the entry date.").is_visible()
            assert page.locator("#edit-tx-save-btn").is_disabled()
            page.get_by_label("Clear end date").click()
            assert page.locator("#edit-tx-save-btn").is_enabled()

            # Switch to Weekly -> live preview updates to May 7, 2026
            page.locator("#edit-tx-freq-weekly").click()
            assert "May 7, 2026" in page.locator("#edit-tx-recurring-preview").inner_text()

            page.locator("#edit-tx-save-btn").click()
            page.locator("#edit-modal-title").wait_for(state="detached", timeout=5000)
            deadline = time.time() + 5.0
            while len(state["recurringRules"]) < rule_count_before_convert + 1 and time.time() < deadline:
                page.wait_for_timeout(100)

            assert len(state["recurringRules"]) == rule_count_before_convert + 1
            assert len(state["transactions"]) == tx_count_before_convert, (
                "Converting existing entry created a duplicate transaction!"
            )

            new_groceries_rule = next(
                r for r in state["recurringRules"].values() if r["note"] == "Manual Groceries"
            )
            converted_tx = state["transactions"][orig_manual_id]
            assert converted_tx["createdAt"] == orig_manual_created_at
            assert converted_tx["amount"] == 52.25
            assert converted_tx["isRecurring"] is True
            assert converted_tx["recurringRuleId"] == new_groceries_rule["id"]
            assert new_groceries_rule["startDate"] == "2026-04-30"
            assert new_groceries_rule["lastGeneratedDate"] == "2026-04-30"
            assert new_groceries_rule["frequency"] == "weekly"
            assert new_groceries_rule["amount"] == 52.25

            # History row immediately displays recurring icon
            manual_row = page.locator('[data-testid="history-tx-row"]', has_text="Manual Groceries").first
            assert manual_row.locator('[data-testid="recurring-entry-icon"]').count() == 1

            # Recurring tab shows the new rule under Expenses with Next: May 7, 2026
            page.locator("#nav-tab-recurring").click()
            groceries_card = page.locator(
                f'#recurring-group-expense [data-rule-id="{new_groceries_rule["id"]}"]'
            )
            groceries_card.wait_for(timeout=5000)
            assert groceries_card.get_by_text("Manual Groceries").is_visible()
            assert groceries_card.get_by_text("$52.25").is_visible()
            assert groceries_card.get_by_text("Weekly").is_visible()
            assert groceries_card.get_by_text("Next: May 7, 2026").is_visible()

            # Advance today to 2026-05-07 -> next weekly occurrence logs cleanly without duplicating 2026-04-30
            state["today"] = "2026-05-07"
            page.reload(wait_until="domcontentloaded")
            page.locator("#overview-leftover-hero").wait_for(timeout=8000)
            expected_may7_id = f"recurring_{new_groceries_rule['id']}_2026-05-07"
            deadline = time.time() + 5.0
            while expected_may7_id not in state["transactions"] and time.time() < deadline:
                page.wait_for_timeout(100)

            assert expected_may7_id in state["transactions"]
            assert f"recurring_{new_groceries_rule['id']}_2026-04-30" not in state["transactions"]
            assert orig_manual_id in state["transactions"]
            linked_groceries_txs = [
                t for t in state["transactions"].values()
                if t.get("recurringRuleId") == new_groceries_rule["id"]
            ]
            assert len(linked_groceries_txs) == 2

            # G2: Past-dated manual entry conversion (2026-02-10 converted on 2026-05-07 -> no backfill)
            page.locator("#nav-tab-log").click()
            page.locator("#log-amount-input").wait_for(timeout=5000)
            page.locator("#log-type-expense").click()
            page.locator("#log-amount-input").fill("40")
            page.locator("#pill-health").click()
            page.locator("#log-note-input").fill("Gym Membership")
            page.locator("#log-date-input").fill("2026-02-10")
            page.locator("#log-submit-btn").click()
            page.locator("#log-confirm-popup").wait_for(timeout=5000)

            page.locator("#nav-tab-history").click()
            gym_row = page.locator('[data-testid="history-tx-row"]', has_text="Gym Membership").first
            gym_row.get_by_label("Edit Gym Membership").click()
            page.locator("#edit-modal-title").wait_for(timeout=3000)
            page.locator("#edit-tx-recurring-toggle").click()
            assert page.locator("#edit-tx-recurring-day").input_value() == "10"
            gym_preview = page.locator("#edit-tx-recurring-preview").inner_text()
            assert "May 10, 2026" in gym_preview
            assert "past dates won't be backfilled" in gym_preview
            page.locator("#edit-tx-save-btn").click()
            page.locator("#edit-modal-title").wait_for(state="detached", timeout=5000)
            deadline = time.time() + 5.0
            while not any(r["note"] == "Gym Membership" for r in state["recurringRules"].values()) and time.time() < deadline:
                page.wait_for_timeout(100)

            gym_rule = next(r for r in state["recurringRules"].values() if r["note"] == "Gym Membership")
            assert f"recurring_{gym_rule['id']}_2026-03-10" not in state["transactions"]
            assert f"recurring_{gym_rule['id']}_2026-04-10" not in state["transactions"]
            page.locator("#nav-tab-recurring").click()
            gym_card = page.locator(f'[data-rule-id="{gym_rule["id"]}"]')
            assert gym_card.get_by_text("Next: May 10, 2026").is_visible()

            # G3: Already-recurring entry Edit Rule shortcut
            page.locator("#nav-tab-history").click()
            rent_row = page.locator('[data-testid="history-tx-row"]', has_text="Apartment Rent").first
            rent_row.get_by_label("Edit Apartment Rent").click()
            page.locator("#edit-modal-title").wait_for(timeout=3000)
            assert page.get_by_text("Recurring entry · edits apply only to this entry").is_visible()
            assert page.locator("#edit-tx-recurring-toggle").count() == 0
            assert page.locator("#edit-tx-edit-rule-btn").is_visible()
            page.locator("#edit-tx-edit-rule-btn").click()
            page.locator("#edit-modal-title").wait_for(state="detached", timeout=3000)
            page.locator("#edit-recurring-title").wait_for(timeout=3000)
            assert page.locator("#edit-recurring-note").input_value() == "Apartment Rent"
            assert page.locator("#edit-recurring-amount").input_value() == "2350"
            page.get_by_label("Close modal").click()
            page.locator("#edit-recurring-title").wait_for(state="detached", timeout=3000)

            # G4: Deleted-rule (orphaned recurring) edge case + Escape dismissal
            trip_row = page.locator('[data-testid="history-tx-row"]', has_text="Europe Trip").first
            trip_row.get_by_label("Edit Europe Trip").click()
            page.locator("#edit-modal-title").wait_for(timeout=3000)
            assert page.get_by_text("Recurring entry · original rule deleted").is_visible()
            assert page.locator("#edit-tx-edit-rule-btn").count() == 0
            assert page.locator("#edit-tx-recurring-toggle").is_visible()
            page.keyboard.press("Escape")
            page.locator("#edit-modal-title").wait_for(state="detached", timeout=3000)
            print("PASS: Scenario G - Convert manual/past entries, Edit Rule shortcut & deleted-rule handling verified")

            # Scenario H: Member attribution & reassignment (LogTab, HistoryTab, OverviewTab, SpendingTab, EditRecurringModal)
            page.locator("#nav-tab-log").click()
            page.locator("#log-amount-input").wait_for(timeout=5000)
            assert page.locator('[data-testid="log-member-option"]').count() == 3
            assert page.locator("#log-member-family").get_attribute("aria-pressed") == "true"
            assert page.locator("#log-member-awong605").get_attribute("aria-pressed") == "false"
            assert page.locator("#log-member-sokolovadi93").get_attribute("aria-pressed") == "false"

            # Log an entry on partner's behalf via LogTab member switcher
            page.locator("#log-type-expense").click()
            page.locator("#log-amount-input").fill("30")
            page.locator("#pill-dining-out").click()
            page.locator("#log-note-input").fill("Partner Lunch")
            page.locator("#log-date-input").fill("2026-05-07")
            page.locator("#log-member-sokolovadi93").click()
            assert page.locator("#log-member-sokolovadi93").get_attribute("aria-pressed") == "true"
            assert page.locator("#log-member-family").get_attribute("aria-pressed") == "false"
            page.locator("#log-submit-btn").click()
            page.locator("#log-confirm-popup").wait_for(timeout=5000)

            partner_lunch_tx = next(
                t for t in state["transactions"].values() if t["note"] == "Partner Lunch"
            )
            assert partner_lunch_tx["loggedByEmail"] == "sokolovadi93@gmail.com"
            assert partner_lunch_tx["loggedByName"] == "sokolovadi93"
            # Switcher resets back to Family after quick-logging
            assert page.locator("#log-member-family").get_attribute("aria-pressed") == "true"

            # Log one one-off entry dated today with default Family attribution (used in Overview split & Scenario I)
            page.locator("#log-type-expense").click()
            page.locator("#log-amount-input").fill("6.50")
            page.locator("#pill-dining-out").click()
            page.locator("#log-note-input").fill("Coffee Shop")
            page.locator("#log-date-input").fill("2026-05-07")
            page.locator("#log-submit-btn").click()
            page.locator("#log-confirm-popup").wait_for(timeout=5000)

            # Reassign an existing recurring occurrence in HistoryTab via EditTransactionModal
            may7_tx_before = state["transactions"][expected_may7_id]
            may7_created_at = may7_tx_before["createdAt"]
            page.locator("#nav-tab-history").click()
            may7_row = page.locator(f'[data-tx-id="{expected_may7_id}"]')
            may7_pill = may7_row.locator('[data-testid="history-member-pill"]')
            assert may7_pill.get_attribute("data-member-tone") == "family"
            assert may7_pill.inner_text().strip() == "Family"

            may7_row.get_by_label("Edit Manual Groceries").click()
            page.locator("#edit-modal-title").wait_for(timeout=3000)
            assert page.locator('[data-testid="edit-tx-member-option"]').count() == 3
            assert page.locator("#edit-tx-member-family").get_attribute("aria-pressed") == "true"
            assert page.locator("#edit-tx-member-sokolovadi93").get_attribute("aria-pressed") == "false"
            page.locator("#edit-tx-member-sokolovadi93").click()
            assert page.locator("#edit-tx-member-sokolovadi93").get_attribute("aria-pressed") == "true"
            page.locator("#edit-tx-save-btn").click()
            page.locator("#edit-modal-title").wait_for(state="detached", timeout=5000)

            # History badge, tone & state update immediately while preserving id, createdAt, and recurring metadata
            assert may7_pill.inner_text().strip() == "sokolovadi93"
            assert may7_pill.get_attribute("data-member-tone") == "secondary"
            may7_tx_after = state["transactions"][expected_may7_id]
            assert may7_tx_after["loggedByEmail"] == "sokolovadi93@gmail.com"
            assert may7_tx_after["loggedByName"] == "sokolovadi93"
            assert may7_tx_after["createdAt"] == may7_created_at
            assert may7_tx_after["isRecurring"] is True
            assert may7_tx_after["recurringRuleId"] == new_groceries_rule["id"]

            # History search matches reassigned member name/email
            page.locator("#history-search-input").fill("sokolovadi93")
            assert page.locator(f'[data-tx-id="{expected_may7_id}"]').is_visible()
            assert page.locator('[data-testid="history-tx-row"]', has_text="Partner Lunch").is_visible()
            assert page.locator(f'[data-tx-id="{orig_manual_id}"]').count() == 0
            page.get_by_label("Clear search").click()

            # OverviewTab Household Split (May 2026: Family $6.50 = 7%, sokolovadi93 $82.25 = 93%, Total $88.75)
            page.locator("#nav-tab-overview").click()
            assert page.get_by_text("May 2026").is_visible()
            split_expenses = page.locator("#split-expenses")
            assert split_expenses.get_by_text("$88.75").is_visible()
            assert split_expenses.get_by_text("$6.50").is_visible()
            assert split_expenses.get_by_text("(7%)").is_visible()
            assert split_expenses.get_by_text("$82.25").is_visible()
            assert split_expenses.get_by_text("(93%)").is_visible()

            # SpendingTab shows reassigned attribution under category breakdown
            page.locator("#nav-tab-spending").click()
            page.locator("#spending-cat-groceries").click()
            assert page.get_by_text("Manual Groceries").first.is_visible()
            assert page.get_by_text("sokolovadi93").first.is_visible()

            # Reassign Gym Membership recurring rule in EditRecurringModal -> applies to next auto-logged occurrence only
            gym_orig_tx = next(
                t for t in state["transactions"].values() if t["note"] == "Gym Membership"
            )
            assert gym_orig_tx["loggedByEmail"] == "family@hearth.local"

            page.locator("#nav-tab-recurring").click()
            gym_card = page.locator(f'#recurring-group-expense [data-rule-id="{gym_rule["id"]}"]')
            gym_pill = gym_card.locator('[data-testid="rule-member-pill"]')
            assert gym_pill.get_attribute("data-member-tone") == "family"
            assert "By Family" in gym_pill.inner_text()

            gym_card.locator('[data-testid="rule-edit-btn"]').click()
            page.locator("#edit-recurring-title").wait_for(timeout=3000)
            assert page.locator('[data-testid="edit-recurring-member-option"]').count() == 3
            assert page.locator("#edit-recurring-member-family").get_attribute("aria-pressed") == "true"
            page.locator("#edit-recurring-member-sokolovadi93").click()
            assert page.locator("#edit-recurring-member-sokolovadi93").get_attribute("aria-pressed") == "true"
            page.locator("#edit-recurring-save-btn").click()
            page.locator("#edit-recurring-title").wait_for(state="detached", timeout=5000)

            assert state["recurringRules"][gym_rule["id"]]["createdByEmail"] == "sokolovadi93@gmail.com"
            assert state["recurringRules"][gym_rule["id"]]["createdByName"] == "sokolovadi93"
            assert gym_pill.get_attribute("data-member-tone") == "secondary"
            assert "By sokolovadi93" in gym_pill.inner_text()

            # Advance today to 2026-05-10 -> new auto-logged occurrence uses sokolovadi93, prior stays Family
            state["today"] = "2026-05-10"
            page.reload(wait_until="domcontentloaded")
            page.locator("#overview-leftover-hero").wait_for(timeout=8000)
            expected_gym_may10_id = f"recurring_{gym_rule['id']}_2026-05-10"
            deadline = time.time() + 5.0
            while expected_gym_may10_id not in state["transactions"] and time.time() < deadline:
                page.wait_for_timeout(100)

            assert expected_gym_may10_id in state["transactions"]
            assert state["transactions"][expected_gym_may10_id]["loggedByEmail"] == "sokolovadi93@gmail.com"
            assert state["transactions"][expected_gym_may10_id]["loggedByName"] == "sokolovadi93"
            assert state["transactions"][gym_orig_tx["id"]]["loggedByEmail"] == "family@hearth.local"
            assert state["transactions"][gym_orig_tx["id"]]["loggedByName"] == "Family"
            print("PASS: Scenario H - Member attribution switcher & reassignment verified across Log, History, Overview, Spending & Recurring")

            # Scenario I: Dark & Light mobile layout audit (375x812) + tablet (768x1024) + desktop (1280x800)
            for theme_name, btn_id, expect_dark in [
                ("dark", "#theme-btn-dark", True),
                ("light", "#theme-btn-light", False),
            ]:
                page.locator(btn_id).click()
                is_dark = page.evaluate("() => document.documentElement.classList.contains('dark')")
                assert is_dark == expect_dark, f"Expected dark={expect_dark} for {theme_name}"

                for tab_id in ("overview", "log", "spending", "recurring", "history"):
                    page.locator(f"#nav-tab-{tab_id}").click()
                    page.wait_for_timeout(120)
                    assert_no_horizontal_overflow(page, f"mobile-{theme_name}-{tab_id}")

                # Also check Make Recurring expanded on Log & EditRecurringModal on Recurring
                page.locator("#nav-tab-log").click()
                page.locator("#log-recurring-toggle").click()
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-log-recurring-open")
                page.locator("#log-recurring-toggle").click()

                page.locator("#nav-tab-recurring").click()
                page.locator('[data-testid="rule-edit-btn"]').first.click()
                page.locator("#edit-recurring-title").wait_for(timeout=3000)
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-edit-recurring-modal")
                page.get_by_label("Close modal").click()

                # Check EditTransactionModal (collapsed & Make Recurring expanded) on mobile
                page.locator("#nav-tab-history").click()
                coffee_row = page.locator('[data-testid="history-tx-row"]', has_text="Coffee Shop").first
                coffee_row.get_by_label("Edit Coffee Shop").click()
                page.locator("#edit-modal-title").wait_for(timeout=3000)
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-edit-tx-modal")
                page.locator("#edit-tx-recurring-toggle").click()
                page.locator("#edit-tx-recurring-options").wait_for(timeout=3000)
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-edit-tx-recurring-open")
                page.get_by_label("Close modal").click()
                page.locator("#edit-modal-title").wait_for(state="detached", timeout=3000)

            # Tablet & Desktop layout check
            for vp_name, vp in [("tablet", {"width": 768, "height": 1024}), ("desktop", {"width": 1280, "height": 800})]:
                page.set_viewport_size(vp)
                first_header_tab_id = page.locator("nav[aria-label='Primary navigation'] button").first.get_attribute("id")
                assert first_header_tab_id == "header-tab-overview", f"Expected Overview first in header nav, got {first_header_tab_id}"
                for tab_id in ("overview", "log", "spending", "recurring", "history"):
                    page.locator(f"#header-tab-{tab_id}").click()
                    page.wait_for_timeout(100)
                    assert_no_horizontal_overflow(page, f"{vp_name}-{tab_id}")
                page.locator("#header-brand-home-btn").click()
                page.locator("#overview-leftover-hero").wait_for(timeout=3000)
                assert page.locator("#header-tab-overview").get_attribute("aria-current") == "page"

            assert len(firebase_requests) == 0, f"Unexpected Firebase/Google requests: {firebase_requests}"
            assert len(console_errors) == 0, f"Console errors observed: {console_errors}"
            assert len(page_errors) == 0, f"Uncaught page errors observed: {page_errors}"
            print("PASS: Scenario I - Dark/Light mobile, tablet & desktop layouts clean, 0 console errors, 0 Firebase requests")

            browser.close()
    finally:
        try:
            os.killpg(proc.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"QA FAILED: {exc}", file=sys.stderr)
        sys.exit(1)
