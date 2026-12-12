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
PREVIEW_URL = "http://127.0.0.1:4174"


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


def get_scale_metrics(page) -> dict:
    return page.evaluate(
        """() => {
            const readPx = (selector) => {
                const el = document.querySelector(selector);
                if (!el) throw new Error('Missing selector: ' + selector);
                return parseFloat(getComputedStyle(el).fontSize);
            };
            return {
                datasetScale: document.documentElement.dataset.uiScale || '',
                rootPx: parseFloat(getComputedStyle(document.documentElement).fontSize),
                h1Px: readPx('header h1'),
                badgePx: readPx('#header-version-badge'),
                userNamePx: readPx('header p'),
                navLabelPx: readPx('#nav-tab-recurring span:last-child'),
            };
        }"""
    )


def build_seed_state() -> dict:
    return {
        "transactions": {
            "tx_income_1": {
                "id": "tx_income_1",
                "type": "income",
                "amount": 5200,
                "category": "Paycheck",
                "note": "Primary Salary",
                "date": "2026-12-01",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1765000001000,
                "recurringRuleId": "rule_inc_1",
                "isRecurring": True,
            },
            "tx_rent_1": {
                "id": "recurring_rule_exp_1_2026-12-01",
                "type": "expense",
                "amount": 2200,
                "category": "Housing/Bills",
                "note": "Apartment Rent",
                "date": "2026-12-01",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1765000002000,
                "recurringRuleId": "rule_exp_1",
                "isRecurring": True,
            },
            "tx_groceries_1": {
                "id": "tx_groceries_1",
                "type": "expense",
                "amount": 184.55,
                "category": "Groceries",
                "note": "Trader Joe's Weekly Haul",
                "date": "2026-12-05",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1765000003000,
            },
            "tx_shopping_1": {
                "id": "tx_shopping_1",
                "type": "expense",
                "amount": 142.0,
                "category": "Shopping",
                "note": "Winter Essentials",
                "date": "2026-12-08",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": "sokolovadi93@gmail.com",
                "createdAt": 1765000004000,
            },
            "tx_dining_1": {
                "id": "tx_dining_1",
                "type": "expense",
                "amount": 68.4,
                "category": "Dining Out",
                "note": "Neighborhood Ramen",
                "date": "2026-12-10",
                "loggedByName": "Diana Sokolova",
                "loggedByEmail": "sokolovadi93@gmail.com",
                "createdAt": 1765000005000,
            },
            "tx_savings_1": {
                "id": "tx_savings_1",
                "type": "savings",
                "amount": 450,
                "category": "Vacation",
                "note": "Spring Trip Fund",
                "date": "2026-12-09",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1765000006000,
            },
            "tx_savings_pretax": {
                "id": "tx_savings_pretax",
                "type": "savings",
                "amount": 600,
                "category": "Pre-tax retirement",
                "note": "401k Contribution",
                "date": "2026-12-02",
                "loggedByName": "Alex Wong",
                "loggedByEmail": "awong605@gmail.com",
                "createdAt": 1765000007000,
            },
        },
        "recurringRules": {
            "rule_inc_1": {
                "id": "rule_inc_1",
                "type": "income",
                "amount": 5200,
                "category": "Paycheck",
                "note": "Primary Salary",
                "frequency": "monthly",
                "dayOfMonth": 1,
                "startDate": "2026-12-01",
                "endDate": None,
                "paused": False,
                "lastGeneratedDate": "2026-12-01",
                "createdByName": "Alex Wong",
                "createdByEmail": "awong605@gmail.com",
                "createdAt": 1765000001000,
            },
            "rule_exp_1": {
                "id": "rule_exp_1",
                "type": "expense",
                "amount": 2200,
                "category": "Housing/Bills",
                "note": "Apartment Rent",
                "frequency": "monthly",
                "dayOfMonth": 1,
                "startDate": "2026-12-01",
                "endDate": None,
                "paused": False,
                "lastGeneratedDate": "2026-12-01",
                "createdByName": "Alex Wong",
                "createdByEmail": "awong605@gmail.com",
                "createdAt": 1765000002000,
            },
        },
        "categoryLimits": {"Housing/Bills": 2400, "Groceries": 600},
    }


def main() -> None:
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("VITE_FIREBASE_")
    }
    proc = subprocess.Popen(
        [
            "npx",
            "vite",
            "preview",
            "--port",
            "4174",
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

            state = build_seed_state()
            current_user = [
                {
                    "uid": "mock-uid-1",
                    "displayName": "Alex Wong",
                    "email": "awong605@gmail.com",
                    "photoURL": None,
                }
            ]
            firebase_requests: list[str] = []
            console_errors: list[str] = []
            page_errors: list[str] = []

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
                        'window.__HEARTH_MOCK_TODAY__="2026-12-12";'
                        f"window.__HEARTH_MOCK_USER__={json.dumps(current_user[0])};"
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

            # 1. Verify scale presets update data-ui-scale and computed font sizes for standard & rem-converted labels
            default_metrics = get_scale_metrics(page)
            assert default_metrics["datasetScale"] == "default", default_metrics
            assert abs(default_metrics["rootPx"] - 16.0) < 0.1, default_metrics

            page.locator("#header-display-size-btn").click()
            page.locator("#display-size-popover").wait_for(timeout=3000)
            assert page.locator("#ui-scale-btn-default").get_attribute("aria-checked") == "true"
            assert page.locator("#display-size-current-pct").inner_text().strip() == "100%"
            assert_box_within_viewport(
                page.locator("#display-size-popover"), 375, "mobile-default-popover"
            )

            # Switch to Comfortable (112.5% -> 18px)
            page.locator("#ui-scale-btn-comfortable").click()
            assert page.locator("#ui-scale-btn-comfortable").get_attribute("aria-checked") == "true"
            assert page.locator("#display-size-current-pct").inner_text().strip() == "112.5%"
            comfortable_metrics = get_scale_metrics(page)
            assert comfortable_metrics["datasetScale"] == "comfortable"
            assert abs(comfortable_metrics["rootPx"] - 18.0) < 0.1, comfortable_metrics
            for key in ("h1Px", "badgePx", "userNamePx", "navLabelPx"):
                assert comfortable_metrics[key] > default_metrics[key], (
                    f"Expected {key} to increase at comfortable scale: {default_metrics} -> {comfortable_metrics}"
                )

            # Switch to Large (125% -> 20px)
            page.locator("#ui-scale-btn-large").click()
            assert page.locator("#ui-scale-btn-large").get_attribute("aria-checked") == "true"
            assert page.locator("#display-size-current-pct").inner_text().strip() == "125%"
            large_metrics = get_scale_metrics(page)
            assert large_metrics["datasetScale"] == "large"
            assert abs(large_metrics["rootPx"] - 20.0) < 0.1, large_metrics
            for key in ("h1Px", "badgePx", "userNamePx", "navLabelPx"):
                assert large_metrics[key] > comfortable_metrics[key], (
                    f"Expected {key} to increase at large scale: {comfortable_metrics} -> {large_metrics}"
                )

            # Escape closes popover and returns focus to trigger; outside click also dismisses
            page.keyboard.press("Escape")
            page.locator("#display-size-popover").wait_for(state="detached", timeout=3000)
            assert page.evaluate("() => document.activeElement?.id") == "header-display-size-btn"

            page.locator("#header-display-size-btn").click()
            page.locator("#display-size-popover").wait_for(timeout=3000)
            page.mouse.click(30, 560)
            page.locator("#display-size-popover").wait_for(state="detached", timeout=3000)
            print("PASS: Scale presets update root rem, rem-converted labels & popover interactions")

            # 2. Reload persists selected scale for signed-in user
            page.reload(wait_until="domcontentloaded")
            page.locator("#overview-leftover-hero").wait_for(timeout=8000)
            reloaded_metrics = get_scale_metrics(page)
            assert reloaded_metrics["datasetScale"] == "large"
            assert abs(reloaded_metrics["rootPx"] - 20.0) < 0.1
            assert (
                page.evaluate("() => localStorage.getItem('hearth-ui-scale:awong605@gmail.com')")
                == "large"
            )
            print("PASS: Selected UI scale persists cleanly across page reload")

            # 3. Account switching isolates UI scale per account on the same device
            current_user[0] = {
                "uid": "mock-uid-2",
                "displayName": "Diana Sokolova",
                "email": "sokolovadi93@gmail.com",
                "photoURL": None,
            }
            page.reload(wait_until="domcontentloaded")
            page.locator("#overview-leftover-hero").wait_for(timeout=8000)
            assert page.locator("header").get_by_text("Diana", exact=True).is_visible()
            diana_initial = get_scale_metrics(page)
            assert diana_initial["datasetScale"] == "default", diana_initial
            assert abs(diana_initial["rootPx"] - 16.0) < 0.1
            assert (
                page.evaluate("() => localStorage.getItem('hearth-ui-scale:awong605@gmail.com')")
                == "large"
            )

            # Set Diana to Comfortable and verify persistence without affecting Alex
            page.locator("#header-display-size-btn").click()
            page.locator("#ui-scale-btn-comfortable").click()
            page.keyboard.press("Escape")
            page.reload(wait_until="domcontentloaded")
            page.locator("#overview-leftover-hero").wait_for(timeout=8000)
            diana_reloaded = get_scale_metrics(page)
            assert diana_reloaded["datasetScale"] == "comfortable"
            assert abs(diana_reloaded["rootPx"] - 18.0) < 0.1
            assert (
                page.evaluate("() => localStorage.getItem('hearth-ui-scale:awong605@gmail.com')")
                == "large"
            )

            # Switch back to Alex -> restores Large while Diana remains Comfortable
            current_user[0] = {
                "uid": "mock-uid-1",
                "displayName": "Alex Wong",
                "email": "awong605@gmail.com",
                "photoURL": None,
            }
            page.reload(wait_until="domcontentloaded")
            page.locator("#overview-leftover-hero").wait_for(timeout=8000)
            alex_restored = get_scale_metrics(page)
            assert alex_restored["datasetScale"] == "large"
            assert abs(alex_restored["rootPx"] - 20.0) < 0.1
            assert (
                page.evaluate("() => localStorage.getItem('hearth-ui-scale:sokolovadi93@gmail.com')")
                == "comfortable"
            )
            print("PASS: Per-account UI scale isolation verified across account switches")

            # 4. Layout audit at max scale (125%) across dark & light mobile (375x812), tablet (768x1024), desktop (1280x800)
            for theme_name, btn_id, expect_dark in [
                ("dark", "#theme-btn-dark", True),
                ("light", "#theme-btn-light", False),
            ]:
                page.locator(btn_id).click()
                is_dark = page.evaluate("() => document.documentElement.classList.contains('dark')")
                assert is_dark == expect_dark

                # Header controls & Display Size popover fit cleanly in 375px at 125%
                for ctrl_id in (
                    "#header-display-size-btn",
                    "#theme-btn-dark",
                    "#theme-btn-light",
                    "#header-signout-btn",
                ):
                    assert_box_within_viewport(page.locator(ctrl_id), 375, f"{theme_name}-{ctrl_id}")

                page.locator("#header-display-size-btn").click()
                page.locator("#display-size-popover").wait_for(timeout=3000)
                assert_box_within_viewport(
                    page.locator("#display-size-popover"),
                    375,
                    f"mobile-{theme_name}-display-popover",
                )
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-popover-open")
                page.keyboard.press("Escape")
                page.locator("#display-size-popover").wait_for(state="detached", timeout=3000)

                # BottomNav tabs are unclipped at 125%
                for tab_id in ("overview", "log", "spending", "recurring", "history"):
                    btn = page.locator(f"#nav-tab-{tab_id}")
                    assert_box_within_viewport(btn, 375, f"mobile-{theme_name}-bottom-{tab_id}")

                # Check all 5 tabs at 125%
                for tab_id in ("overview", "log", "spending", "recurring", "history"):
                    page.locator(f"#nav-tab-{tab_id}").click()
                    page.wait_for_timeout(120)
                    assert_no_horizontal_overflow(page, f"mobile-{theme_name}-{tab_id}-125")

                # Overview currency tabular-nums, Savings toggle & split check
                page.locator("#nav-tab-overview").click()
                assert page.evaluate(
                    "() => getComputedStyle(document.querySelector('#overview-leftover-hero')).fontVariantNumeric"
                ) == "tabular-nums"
                assert page.evaluate(
                    "() => getComputedStyle(document.querySelector('#bucket-income p')).fontVariantNumeric"
                ) == "tabular-nums"
                assert_box_within_viewport(
                    page.locator("#overview-include-savings-toggle"),
                    375,
                    f"mobile-{theme_name}-savings-toggle",
                )
                assert page.locator("#overview-leftover-hero").inner_text().strip() == "+$2,155.05"
                page.locator("#overview-include-savings-toggle").click()
                assert page.locator("#overview-include-savings-toggle").get_attribute("aria-checked") == "false"
                assert page.locator("#overview-leftover-hero").inner_text().strip() == "+$2,605.05"
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-overview-toggle-off")
                page.locator("#overview-include-savings-toggle").click()
                assert page.locator("#overview-include-savings-toggle").get_attribute("aria-checked") == "true"
                assert page.locator("#overview-leftover-hero").inner_text().strip() == "+$2,155.05"
                assert page.locator("#split-expenses").is_visible()
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-overview-detail")

                # Spending expanded category check
                page.locator("#nav-tab-spending").click()
                page.locator("#spending-cat-groceries").click()
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-spending-expanded")
                page.locator("#spending-cat-groceries").click()

                # LogTab with Make Recurring expanded
                page.locator("#nav-tab-log").click()
                page.locator("#log-recurring-toggle").click()
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-log-recurring-open")
                page.locator("#log-recurring-toggle").click()

                # EditRecurringModal scrollability & no overflow
                page.locator("#nav-tab-recurring").click()
                page.locator('[data-testid="rule-edit-btn"]').first.click()
                page.locator("#edit-recurring-title").wait_for(timeout=3000)
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-edit-recurring-125")
                assert page.evaluate(
                    "() => getComputedStyle(document.querySelector('[aria-labelledby=\"edit-recurring-title\"] > div')).overflowY"
                ) in ("auto", "scroll")
                page.get_by_label("Close modal").click()
                page.locator("#edit-recurring-title").wait_for(state="detached", timeout=3000)

                # EditTransactionModal (collapsed & Make Recurring open) scrollability & no overflow
                page.locator("#nav-tab-history").click()
                dining_row = page.locator('[data-testid="history-tx-row"]', has_text="Neighborhood Ramen").first
                dining_row.get_by_label("Edit Neighborhood Ramen").click()
                page.locator("#edit-modal-title").wait_for(timeout=3000)
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-edit-tx-125")
                assert page.evaluate(
                    "() => getComputedStyle(document.querySelector('[aria-labelledby=\"edit-modal-title\"] > div')).overflowY"
                ) in ("auto", "scroll")
                page.locator("#edit-tx-recurring-toggle").click()
                page.locator("#edit-tx-recurring-options").wait_for(timeout=3000)
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-edit-tx-recurring-125")
                page.get_by_label("Close modal").click()
                page.locator("#edit-modal-title").wait_for(state="detached", timeout=3000)

                # WhatsNewModal scrollability & no overflow
                page.locator("#header-version-badge").click()
                page.locator("#whats-new-title").wait_for(timeout=3000)
                page.locator("#whats-new-past-toggle").click()
                assert_no_horizontal_overflow(page, f"mobile-{theme_name}-whats-new-125")
                assert page.evaluate(
                    "() => getComputedStyle(document.querySelector('[aria-labelledby=\"whats-new-title\"] > div')).overflowY"
                ) in ("auto", "scroll")
                page.locator("#whats-new-close-btn").click()
                page.locator("#whats-new-title").wait_for(state="detached", timeout=3000)

            # Tablet & Desktop checks at max scale (125%)
            for vp_name, vp in [
                ("tablet", {"width": 768, "height": 1024}),
                ("desktop", {"width": 1280, "height": 800}),
            ]:
                page.set_viewport_size(vp)
                page.locator("#header-display-size-btn").click()
                page.locator("#display-size-popover").wait_for(timeout=3000)
                assert_box_within_viewport(
                    page.locator("#display-size-popover"),
                    vp["width"],
                    f"{vp_name}-display-popover-125",
                )
                page.keyboard.press("Escape")
                page.locator("#display-size-popover").wait_for(state="detached", timeout=3000)

                first_header_tab_id = page.locator("nav[aria-label='Primary navigation'] button").first.get_attribute("id")
                assert first_header_tab_id == "header-tab-overview", f"Expected Overview first in header nav, got {first_header_tab_id}"
                for tab_id in ("overview", "log", "spending", "recurring", "history"):
                    btn = page.locator(f"#header-tab-{tab_id}")
                    assert_box_within_viewport(btn, vp["width"], f"{vp_name}-header-{tab_id}-125")
                    btn.click()
                    page.wait_for_timeout(100)
                    assert_no_horizontal_overflow(page, f"{vp_name}-{tab_id}-125")

            assert len(firebase_requests) == 0, f"Unexpected Firebase requests: {firebase_requests}"
            assert len(console_errors) == 0, f"Console errors observed: {console_errors}"
            assert len(page_errors) == 0, f"Page errors observed: {page_errors}"
            print("PASS: Max-scale (125%) dark/light mobile, tablet & desktop layouts clean, 0 errors, 0 Firebase requests")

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
        print(f"UI SCALE QA FAILED: {exc}", file=sys.stderr)
        sys.exit(1)
