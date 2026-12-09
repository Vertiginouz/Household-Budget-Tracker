# Hearth — Household Budget Tracker

A mobile-first two-person household income and expense tracker built with **React**, **TypeScript**, **Tailwind CSS**, and **Lucide Icons**.

## Features

- **Dark Mode Default + Theme Switcher**: Switch between **Dark**, **Light**, and **Auto (System)** modes via the header pill toggle, persisted in `localStorage`.
- **Log Tab**: Quick one-handed logging for Expenses and Income with large tabular currency inputs, icon-labeled category/source pills, optional notes, date picker, and **Me / Wife** attribution.
- **Overview Tab**: Monthly selector, Income vs. Spending hero summary with Net Remaining and side-by-side comparison bar chart, plus a **Household Split** breakdown for Me vs. Wife.
- **Spending Tab**: Interactive SVG donut chart, ranked category breakdown with customizable monthly target limits and progress bars, and expandable per-category transaction lists.
- **History Tab**: Searchable, filterable (`All` / `Income` / `Expenses`) chronological feed grouped by date, with inline Edit and Delete actions.

## Local Development

```bash
npm install
npm run dev
```

## Production Build (Vercel-Ready)

```bash
npm run build
```

## Versioning & Releases

Whenever releasing a new version:
1. Increment the version from the latest Git tag (`v1.3`, `v1.4`, etc.) in `public/version.json` (with `releasedAt` and `changelog`) and `package.json`.
2. Prepend the new release entry (`## [vX.Y] - YYYY-MM-DD`) to `CHANGELOG.md`.
3. Commit and push changes to `main`, then create and push a matching annotated Git tag (`git tag -a vX.Y -m "<changelog note>" && git push origin vX.Y`).

