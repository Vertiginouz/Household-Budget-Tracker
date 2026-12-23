# Changelog

All notable changes to **Hearth** are documented in this file.

## [v2.4] - 2026-12-23
- Added a temporary **Housing/Bills What-If Simulator** toggle on the **Overview** tab to preview a custom monthly `Housing/Bills` estimate (with `$0` support and a quick **Use actual** reset) without modifying Firestore, recurring rules, or Google Sheets backups
- Added live **Actual vs. Simulated** Leftover and Expenses diffs, updated formula text, automatic emerald/rose surplus-deficit color flipping, and synchronized updates across the 4-bucket comparison chart, Expenses legend, and Top Spending Categories card (while keeping **Household Split** on actual logged entries with an explanatory note)
- Composed the simulator cleanly with the **Include Savings in Leftover** toggle (keeping Pre-tax retirement excluded) and preserved the active simulation across months and tab switches during the session
- Added reload and sign-out safety defaults so the simulator toggle always starts **OFF** on fresh load while remembering only the last valid custom estimate locally in `localStorage`

## [v2.3] - 2026-12-23
- Added **Live Google Sheets Backup** powered by a single shared **Hearth Ledger** Google Sheet (with an interactive Dashboard tab, live formulas, month selector, and 3 native charts)
- Added a header Google Sheets Backup drawer with **Sync to Sheets**, configurable automatic sync schedule (**Daily**, **Weekly**, **Bi-Weekly**, **Monthly**), and direct **Open Google Sheet** link
- Added **one-click Restore from Sheet** with strict validation, diff preview counts, and **Merge (Recommended)** vs. **Full Replace** modes (paired with Google Sheets Version history for point-in-time recovery)
- Added Google Apps Script (`scripts/google-apps-script/Code.gs`), scheduled GitHub Actions backup runner (`scripts/run-backup.mjs`, `.github/workflows/backup.yml`), and setup guide (`docs/GOOGLE_SHEETS_BACKUP_SETUP.md`)

## [v2.2] - 2026-12-20
- Added **Family** as a third household attribution option (with distinct amber styling) across Quick Log, Edit Entry, Recurring rules, History, Spending, and Savings, defaulting to Family on the Log tab
- Updated Overview's Household Split card to 3-segment proportional bars showing both household members and Family across Income, Expenses, and Savings
- Added a member filter (`All`, member 1, member 2, `Family`) to the Spending tab that live-updates the donut chart, totals, categories, and expanded entries
- Changed the Savings tab's **Include Pre-tax Retirement** toggle to default to **OFF**

## [v2.1] - 2026-12-20
- Added a dedicated Savings tab with month sync, interactive donut chart, pre-tax retirement toggle, and expandable category breakdown with tap-to-edit entries
- Made the Expenses and Savings summary cards and Monthly Buckets bars on Overview tappable shortcuts to the Spending and Savings tabs while preserving the selected month

## [v2.0] - 2026-12-20
- Made individual expense entries inside expanded categories on the Spending tab clickable to open the Edit Entry modal directly

## [v1.9] - 2026-12-12
- Made Overview the homepage across initial launch, sign-in, brand navigation, and first-tab navigation order
- Added a toggle in Overview to include or exclude the Savings bucket from the Leftover calculation (included by default, with Pre-tax retirement always excluded)

## [v1.8.3] - 2026-12-12
- Automatically check for new app versions in the background (every 2 minutes while active), on tab switches (20-second cooldown), on window focus/resume, and when opening What's New so users are prompted to refresh without manually reloading

## [v1.8.2] - 2026-12-12
- Set the Overview tab as the default home page when opening or refreshing the app

## [v1.8.1] - 2026-12-12
- Fixed Spending donut chart gap by normalizing legacy expense categories (such as Health/Personal → Health) and keeping tiny category slices visible so the ring always sums to 100%

## [v1.8] - 2026-12-12
- Added per-account Display Size scaling (100%, 112.5%, and 125%) stored per device so each household member can independently adjust UI and font sizes

## [v1.7] - 2026-12-12
- Added household member switcher to reassign who logged an entry, attribute recurring rules to either member, or quick-log on a partner's behalf

## [v1.6] - 2026-12-10
- Added support for converting existing one-off entries into recurring schedules directly from Edit Entry, plus an Edit Rule shortcut on recurring entries

## [v1.5] - 2026-12-10
- Added Cars savings category

## [v1.4] - 2026-12-08
- Added recurring expenses, income, and savings with flexible schedules, duplicate-proof automatic logging, and a Recurring rules manager

## [v1.3] - 2026-12-08
- Added version numbers, detection of new app versions, and changelog notes

## [v1.2] - 2026-12-08
- Added new expense categories

## [v1.1] - 2026-12-06
- Added Savings categories, segmented bar graphs for expenses and savings, and excluded pre-tax retirement from calculations

## [v1.0] - 2026-12-05
- Initial release of Hearth: installable household budget PWA with Google Sign-In, real-time Cloud Firestore sync, Quick Log, Overview, Spending breakdown, History, and dark/light themes
