# Changelog

All notable changes to **Hearth** are documented in this file.

## [v1.9.1] - 2026-12-12
- Fixed Spending donut chart slice misalignment (especially on thin segments near 12 o'clock like Entertainment) by rendering exact SVG arc wedge paths instead of dashed `<circle>` strokes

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
