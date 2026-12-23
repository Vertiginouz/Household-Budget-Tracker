import json
import os
import signal
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
PREVIEW_URL = "http://127.0.0.1:4177"
MOCK_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbMockHearth123/exec"
MOCK_SHEET_URL = "https://docs.google.com/spreadsheets/d/mock-hearth-ledger/edit"
MOCK_SECRET = "super-secret-123"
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


def assert_box_within_viewport(locator, viewport_width: int, label: str) -> None:
    box = locator.bounding_box()
    assert box is not None, f"Missing bounding box for {label}"
    assert box["width"] > 0 and box["height"] > 0, f"Zero-sized {label}: {box}"
    assert box["x"] >= -0.5, f"{label} clipped on left edge: {box}"
    assert box["x"] + box["width"] <= viewport_width + 0.5, (
        f"{label} overflows right edge ({viewport_width}px): {box}"
    )


def click_nav_tab(page, is_mobile: bool, tab_id: str) -> None:
    if is_mobile:
        page.locator(f"nav[aria-label='Mobile navigation'] #nav-tab-{tab_id}").click()
    else:
        page.locator(f"nav[aria-label='Primary navigation'] #header-tab-{tab_id}").click()


def make_seed_state() -> dict:
    return {
        "today": "2026-12-23",
        "transactions": {
            "tx-inc-m1": {
                "id": "tx-inc-m1",
                "type": "income",
                "amount": 5000.0,
                "category": "Paycheck",
                "note": "Andrew Paycheck",
                "date": "2026-12-01",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000001000,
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
                "createdAt": 1700000002000,
            },
            "tx-local-only": {
                "id": "tx-local-only",
                "type": "expense",
                "amount": 99.0,
                "category": "Shopping",
                "note": "Local Only Bag",
                "date": "2026-12-10",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": M2_EMAIL,
                "createdAt": 1700000003000,
            },
            "tx-sav-vac": {
                "id": "tx-sav-vac",
                "type": "savings",
                "amount": 400.0,
                "category": "Vacation",
                "note": "Hawaii Fund",
                "date": "2026-12-08",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000004000,
            },
        },
        "recurringRules": {
            "rule-rent": {
                "id": "rule-rent",
                "type": "expense",
                "amount": 1800.0,
                "category": "Housing/Bills",
                "note": "Apartment Rent",
                "frequency": "monthly",
                "dayOfMonth": 1,
                "startDate": "2026-12-01",
                "endDate": None,
                "paused": False,
                "lastGeneratedDate": "2026-12-01",
                "createdByName": "Andrew Wong",
                "createdByEmail": M1_EMAIL,
                "createdAt": 1699999000000,
                "updatedAt": 1699999000000,
            }
        },
        "categoryLimits": {"Groceries": 600, "Dining Out": 250},
        "backupSettings": {
            "frequency": "weekly",
            "webhookUrl": None,
            "webhookSecret": None,
            "sheetUrl": None,
            "lastSyncAt": None,
            "lastSyncSource": None,
            "lastSyncStatus": None,
            "lastSyncError": None,
            "lastSyncCounts": None,
        },
    }


def make_sheet_restore_payload() -> dict:
    return {
        "schemaVersion": 1,
        "appVersion": "2.3",
        "syncedAt": "2026-12-22T08:00:00.000Z",
        "transactions": [
            {
                "id": "tx-inc-m1",
                "type": "income",
                "amount": 5000.0,
                "category": "Paycheck",
                "note": "Andrew Paycheck",
                "date": "2026-12-01",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000001000,
            },
            {
                "id": "tx-exp-m1",
                "type": "expense",
                "amount": 275.0,
                "category": "Groceries",
                "note": "Andrew Groceries Updated",
                "date": "2026-12-05",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000002000,
            },
            {
                "id": "tx-sav-vac",
                "type": "savings",
                "amount": 400.0,
                "category": "Vacation",
                "note": "Hawaii Fund",
                "date": "2026-12-08",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000004000,
            },
            {
                "id": "tx-new-sheet",
                "type": "expense",
                "amount": 150.0,
                "category": "Dining Out",
                "note": "Sheet Dinner",
                "date": "2026-12-12",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": M2_EMAIL,
                "createdAt": 1700000005000,
            },
            {
                "id": "tx-sav-sheet",
                "type": "savings",
                "amount": 250.0,
                "category": "House",
                "note": "Sheet House Deposit",
                "date": "2026-12-14",
                "loggedByName": "Andrew Wong",
                "loggedByEmail": M1_EMAIL,
                "createdAt": 1700000006000,
            },
        ],
        "recurringRules": [
            {
                "id": "rule-new-sheet",
                "type": "expense",
                "amount": 80.0,
                "category": "Housing/Bills",
                "note": "Fiber Internet",
                "frequency": "monthly",
                "dayOfMonth": 15,
                "startDate": "2026-12-15",
                "endDate": None,
                "paused": False,
                "lastGeneratedDate": "2026-12-15",
                "createdByName": "Andrew Wong",
                "createdByEmail": M1_EMAIL,
                "createdAt": 1700000007000,
                "updatedAt": 1700000007000,
            }
        ],
        "categoryLimits": {"Groceries": 700, "Travel": 500},
    }


def main() -> None:
    env = {
        k: v for k, v in os.environ.items() if not k.startswith("VITE_FIREBASE_")
    }
    proc = subprocess.Popen(
        [
            "npx",
            "vite",
            "preview",
            "--port",
            "4177",
            "--strictPort",
            "--host",
            "127.0.0.1",
        ],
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

            state = make_seed_state()
            firebase_requests: list[str] = []
            console_errors: list[str] = []
            page_errors: list[str] = []
            webhook_calls: list[dict] = []
            webhook_mode = {"sync_error": None, "restore_payload": make_sheet_restore_payload()}

            def bridge_call(action: str, payload=None):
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
                elif action == "setBackupSettings":
                    state["backupSettings"] = dict(payload or {})
                elif action == "applyBackupRestore":
                    ops = payload or {}
                    for tx_id in ops.get("transactionIdsToDelete", []):
                        state["transactions"].pop(tx_id, None)
                    for tx in ops.get("transactionsToUpsert", []):
                        state["transactions"][tx["id"]] = tx
                    for rule_id in ops.get("recurringRuleIdsToDelete", []):
                        state["recurringRules"].pop(rule_id, None)
                    for rule in ops.get("recurringRulesToUpsert", []):
                        state["recurringRules"][rule["id"]] = rule
                    if ops.get("shouldUpdateCategoryLimits"):
                        state["categoryLimits"] = dict(ops.get("nextCategoryLimits", {}))

                return {
                    "transactions": list(state["transactions"].values()),
                    "recurringRules": list(state["recurringRules"].values()),
                    "categoryLimits": dict(state["categoryLimits"]),
                    "backupSettings": dict(state["backupSettings"]),
                }

            ctx = browser.new_context(
                viewport={"width": 375, "height": 812},
                service_workers="block",
            )
            ctx.expose_function("__hearthBridgeCall", bridge_call)

            def route_handler(route):
                url = route.request.url
                if url == MOCK_WEBHOOK_URL:
                    headers = {k.lower(): v for k, v in route.request.headers.items()}
                    raw_body = route.request.post_data or "{}"
                    parsed_body = json.loads(raw_body)
                    webhook_calls.append(
                        {
                            "method": route.request.method,
                            "content_type": headers.get("content-type", ""),
                            "body": parsed_body,
                        }
                    )

                    if parsed_body.get("action") == "sync":
                        if webhook_mode["sync_error"]:
                            route.fulfill(
                                status=200,
                                content_type="application/json",
                                body=json.dumps({"ok": False, "error": webhook_mode["sync_error"]}),
                            )
                            return
                        p_obj = parsed_body.get("payload", {})
                        route.fulfill(
                            status=200,
                            content_type="application/json",
                            body=json.dumps(
                                {
                                    "ok": True,
                                    "sheetUrl": MOCK_SHEET_URL,
                                    "syncedAt": "2026-12-23T17:15:00.000Z",
                                    "counts": {
                                        "transactions": len(p_obj.get("transactions", [])),
                                        "recurringRules": len(p_obj.get("recurringRules", [])),
                                        "categoryLimits": len(p_obj.get("categoryLimits", {})),
                                    },
                                }
                            ),
                        )
                        return

                    if parsed_body.get("action") == "restore":
                        route.fulfill(
                            status=200,
                            content_type="application/json",
                            body=json.dumps(
                                {
                                    "ok": True,
                                    "sheetUrl": MOCK_SHEET_URL,
                                    "payload": webhook_mode["restore_payload"],
                                }
                            ),
                        )
                        return

                    route.fulfill(
                        status=200,
                        content_type="application/json",
                        body=json.dumps({"ok": False, "error": "Unknown action"}),
                    )
                    return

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
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            page.goto(PREVIEW_URL, wait_until="domcontentloaded")
            page.locator("#overview-leftover-hero").wait_for(timeout=8000)

            # 1. Header trigger fits cleanly on 375px mobile & opens modal with no JSON/CSV exports
            assert_box_within_viewport(page.locator("#header-backup-btn"), 375, "mobile-header-backup-btn")
            assert_no_horizontal_overflow(page, "mobile-initial-overview")
            page.locator("#header-backup-btn").click()
            page.locator("#backup-modal-title").wait_for(timeout=3000)

            dialog = page.locator('[aria-labelledby="backup-modal-title"]')
            modal_text = dialog.inner_text().lower()
            assert "download" not in modal_text, f"Unexpected download copy: {modal_text}"
            assert "export csv" not in modal_text and "export json" not in modal_text
            assert dialog.locator("a[download]").count() == 0
            expect(page.locator("#backup-connection-status")).to_contain_text("Not connected yet")
            expect(page.locator("#backup-sync-now-btn")).to_be_disabled()
            assert_no_horizontal_overflow(page, "mobile-backup-modal-unconnected")

            # 2. Validate bad URL rejected cleanly, then save valid connection settings
            page.locator("#backup-webhook-url-input").fill("https://evil.example.com/macros/s/bad/exec")
            page.locator("#backup-webhook-secret-input").fill(MOCK_SECRET)
            page.locator("#backup-save-connection-btn").click()
            expect(page.locator("#backup-connection-error")).to_contain_text("script.google.com")

            page.locator("#backup-webhook-url-input").fill(MOCK_WEBHOOK_URL)
            page.locator("#backup-save-connection-btn").click()
            expect(page.locator("#backup-connection-status")).to_contain_text("Connected")
            expect(page.locator("#backup-webhook-url-input")).to_have_count(0)
            expect(page.locator("#backup-sync-now-btn")).to_be_enabled()
            assert state["backupSettings"]["webhookUrl"] == MOCK_WEBHOOK_URL
            assert state["backupSettings"]["webhookSecret"] == MOCK_SECRET
            print("PASS: Connection validation, save, collapse, and no CSV/JSON export buttons verified")

            # 3. Schedule selector cycles Weekly -> Daily -> Bi-Weekly -> Monthly and persists across reload
            expect(page.locator("#backup-freq-weekly")).to_have_attribute("aria-checked", "true")
            for freq in ("daily", "biweekly", "monthly"):
                page.locator(f"#backup-freq-{freq}").click()
                expect(page.locator(f"#backup-freq-{freq}")).to_have_attribute("aria-checked", "true")
                assert state["backupSettings"]["frequency"] == freq

            page.reload(wait_until="domcontentloaded")
            page.locator("#overview-leftover-hero").wait_for(timeout=8000)
            page.locator("#header-backup-btn").click()
            page.locator("#backup-modal-title").wait_for(timeout=3000)
            expect(page.locator("#backup-connection-status")).to_contain_text("Connected")
            expect(page.locator("#backup-freq-monthly")).to_have_attribute("aria-checked", "true")
            print("PASS: Backup schedule selection persists across reload")

            # 4. Sync to Sheets sends text/plain POST, updates metadata & shows Open Google Sheet link
            page.locator("#backup-sync-now-btn").click()
            expect(page.locator("#backup-sync-success")).to_be_visible(timeout=5000)
            expect(page.locator("#backup-last-sync-meta")).to_contain_text("Synced")
            expect(page.locator("#backup-last-sync-meta")).to_contain_text("4 entries")
            expect(page.locator("#backup-last-sync-meta")).to_contain_text("1 recurring rule")
            sheet_link = page.locator("#backup-open-sheet-link")
            expect(sheet_link).to_have_attribute("href", MOCK_SHEET_URL)
            expect(sheet_link).to_have_attribute("target", "_blank")

            sync_call = webhook_calls[-1]
            assert sync_call["method"] == "POST"
            assert sync_call["content_type"].startswith("text/plain"), sync_call["content_type"]
            assert sync_call["body"]["action"] == "sync"
            assert sync_call["body"]["secret"] == MOCK_SECRET
            assert len(sync_call["body"]["payload"]["transactions"]) == 4
            assert len(sync_call["body"]["payload"]["recurringRules"]) == 1
            meta = sync_call["body"]["payload"].get("dashboardMeta")
            assert isinstance(meta, dict), f"Missing dashboardMeta: {meta}"
            assert "Groceries" in meta.get("expenseCategories", [])
            assert "Vacation" in meta.get("savingsCategories", [])
            member_emails = [m.get("email") for m in meta.get("members", [])]
            assert M1_EMAIL in member_emails
            assert M2_EMAIL in member_emails
            assert "family@hearth.local" in member_emails
            print("PASS: Manual Sync to Sheets uses text/plain POST and updates status + link")

            # 5. Unauthorized/error response displays graceful inline error and keeps app state intact
            webhook_mode["sync_error"] = "Unauthorized"
            page.locator("#backup-sync-now-btn").click()
            expect(page.locator("#backup-sync-error")).to_contain_text("Unauthorized")
            assert len(state["transactions"]) == 4
            assert state["backupSettings"]["lastSyncStatus"] == "error"
            webhook_mode["sync_error"] = None
            print("PASS: Webhook error handled gracefully without corrupting app state")

            # 6. Restore from Sheet — Merge mode
            page.locator("#backup-restore-fetch-btn").click()
            page.locator("#backup-restore-preview").wait_for(timeout=5000)
            restore_call = webhook_calls[-1]
            assert restore_call["method"] == "POST"
            assert restore_call["content_type"].startswith("text/plain")
            assert restore_call["body"]["action"] == "restore"
            assert restore_call["body"]["secret"] == MOCK_SECRET

            # Exact Merge diff counts
            tx_row = page.locator('[data-testid="restore-preview-transactions"]')
            expect(tx_row).to_contain_text("2 new")
            expect(tx_row).to_contain_text("1 updated")
            expect(tx_row).to_contain_text("2 unchanged")
            rules_row = page.locator('[data-testid="restore-preview-rules"]')
            expect(rules_row).to_contain_text("1 new")
            expect(rules_row).to_contain_text("0 updated")
            limits_row = page.locator('[data-testid="restore-preview-limits"]')
            expect(limits_row).to_contain_text("1 new")
            expect(limits_row).to_contain_text("1 updated")
            expect(page.locator("#backup-restore-replace-warning")).to_have_count(0)

            page.locator("#backup-restore-confirm-btn").click()
            expect(page.locator("#backup-restore-success")).to_contain_text("Merge restore complete")
            page.locator("#backup-modal-close-btn").click()
            page.locator("#backup-modal-title").wait_for(state="detached", timeout=3000)

            # Verify Merge results across Overview, Spending, Savings, Recurring, History
            # Income 5000, Expenses 275 + 99 + 150 = 524, Savings 400 + 250 = 650 -> Leftover 3826
            # Note: recurring rule-rent already exists and has lastGeneratedDate 2026-12-01; rule-new-sheet has 2026-12-15
            expect(page.locator("#overview-leftover-hero")).to_contain_text("+$3,826.00")

            click_nav_tab(page, True, "spending")
            expect(page.locator("#spending-cat-groceries")).to_contain_text("$275.00")
            expect(page.locator("#spending-cat-shopping")).to_contain_text("$99.00")
            expect(page.locator("#spending-cat-dining-out")).to_contain_text("$150.00")

            click_nav_tab(page, True, "savings")
            expect(page.locator("main")).to_contain_text("House")
            expect(page.locator("main")).to_contain_text("$250.00")

            click_nav_tab(page, True, "recurring")
            expect(page.locator("main")).to_contain_text("Apartment Rent")
            expect(page.locator("main")).to_contain_text("Fiber Internet")

            click_nav_tab(page, True, "history")
            expect(page.locator("main")).to_contain_text("Local Only Bag")
            expect(page.locator("main")).to_contain_text("Sheet Dinner")
            print("PASS: Merge restore updates Overview, Spending, Savings, Recurring, and History live")

            # 7. Restore from Sheet — Full Replace mode
            page.locator("#header-backup-btn").click()
            page.locator("#backup-restore-fetch-btn").click()
            page.locator("#backup-restore-preview").wait_for(timeout=5000)
            page.locator("#backup-restore-mode-replace").click()
            expect(page.locator("#backup-restore-replace-warning")).to_be_visible()
            expect(page.locator('[data-testid="restore-preview-transactions"]')).to_contain_text("1 removed")
            expect(page.locator('[data-testid="restore-preview-rules"]')).to_contain_text("1 removed")
            expect(page.locator('[data-testid="restore-preview-limits"]')).to_contain_text("1 removed")
            assert_no_horizontal_overflow(page, "mobile-backup-replace-preview")

            page.locator("#backup-restore-confirm-btn").click()
            expect(page.locator("#backup-restore-success")).to_contain_text("Full restore complete")
            page.keyboard.press("Escape")
            page.locator("#backup-modal-title").wait_for(state="detached", timeout=3000)

            click_nav_tab(page, True, "overview")
            # Income 5000, Expenses 275 + 150 = 425, Savings 400 + 250 = 650 -> Leftover 3925
            expect(page.locator("#overview-leftover-hero")).to_contain_text("+$3,925.00")

            click_nav_tab(page, True, "recurring")
            expect(page.locator("main")).to_contain_text("Fiber Internet")
            assert "Apartment Rent" not in page.locator("main").inner_text()

            click_nav_tab(page, True, "history")
            assert "Local Only Bag" not in page.locator("main").inner_text()
            expect(page.locator("main")).to_contain_text("Sheet Dinner")
            print("PASS: Full Replace restore removes local-only items cleanly across all tabs")

            # 8. Layout audit at 125% UI Display Size across Dark/Light mobile (375x812) & desktop (1280x800)
            page.locator("#header-display-size-btn").click()
            page.locator("#ui-scale-btn-large").click()
            page.keyboard.press("Escape")

            for theme_name, btn_id in [("dark", "#theme-btn-dark"), ("light", "#theme-btn-light")]:
                page.locator(btn_id).click()
                assert_box_within_viewport(
                    page.locator("#header-backup-btn"), 375, f"mobile-{theme_name}-125-backup-btn"
                )
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-125-header")
                page.locator("#header-backup-btn").click()
                page.locator("#backup-modal-title").wait_for(timeout=3000)
                page.locator("#backup-connection-toggle").click()
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-125-backup-modal-open")
                page.locator("#backup-modal-close-btn").click()
                page.locator("#backup-modal-title").wait_for(state="detached", timeout=3000)

            page.set_viewport_size({"width": 1280, "height": 800})
            for theme_name, btn_id in [("dark", "#theme-btn-dark"), ("light", "#theme-btn-light")]:
                page.locator(btn_id).click()
                assert_box_within_viewport(
                    page.locator("#header-backup-btn"), 1280, f"desktop-{theme_name}-125-backup-btn"
                )
                assert_box_within_viewport(
                    page.locator("#header-signout-btn"), 1280, f"desktop-{theme_name}-125-signout-btn"
                )
                assert_no_horizontal_overflow(page, f"desktop-{theme_name}-125-header")
                page.locator("#header-backup-btn").click()
                page.locator("#backup-modal-title").wait_for(timeout=3000)
                assert_no_horizontal_overflow(page, f"desktop-{theme_name}-125-backup-modal")
                page.keyboard.press("Escape")
                page.locator("#backup-modal-title").wait_for(state="detached", timeout=3000)

            assert len(firebase_requests) == 0, f"Unexpected Firebase requests: {firebase_requests}"
            assert len(console_errors) == 0, f"Console errors observed: {console_errors}"
            assert len(page_errors) == 0, f"Page errors observed: {page_errors}"
            print("PASS: All Sheets Backup E2E checks passed (mobile 375px & desktop 1280px @ 125%, dark/light, 0 errors, 0 Firebase requests)")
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
        print(f"SHEETS BACKUP QA FAILED: {exc}", file=sys.stderr)
        sys.exit(1)
