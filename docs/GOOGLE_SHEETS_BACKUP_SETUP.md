# Google Sheets Live Backup & One-Click Restore Setup

Hearth backs up your entire household ledger to a single shared Google Sheet (**Hearth Ledger**) complete with:

- An interactive **Dashboard** tab (live formulas + month dropdown + 3 native charts: **Monthly Buckets**, **Spending Breakdown**, and **Savings Breakdown**)
- Lossless raw backup tabs (**Transactions**, **Recurring Rules**, **Category Limits**) protected with warning-only locks
- A rolling **Sync Log** tab (latest 200 syncs)
- Built-in Google Sheets **Version history** for point-in-time recovery and **one-click Restore** right inside Hearth

No separate `.json` files are created in Google Drive, and no manual downloads are required.

---

## Step 1 — Deploy the Google Apps Script Web App

1. Open [script.google.com](https://script.google.com) while signed in to your Google account (`awong605@gmail.com`).
2. Click **New project** and rename it **Hearth Ledger Backup**.
3. Replace the contents of `Code.gs` with the full contents of [`scripts/google-apps-script/Code.gs`](../scripts/google-apps-script/Code.gs) from this repository.
4. Click the **Project Settings** (gear icon) on the left sidebar, scroll down to **Script Properties**, and click **Add script property**:
   - **Property**: `BACKUP_WEBHOOK_SECRET`
   - **Value**: Generate a strong random password (for example, 32+ random characters) and save a copy for Steps 2 and 4.
   - *(Optional)* `SHEET_NAME` — defaults to `Hearth Ledger`.
   - *(Optional)* `BACKUP_FOLDER_NAME` — defaults to `Hearth Backups`.
5. Click **Deploy → New deployment**:
   - Click the gear next to **Select type** and choose **Web app**.
   - **Description**: `Hearth Ledger v2.3`
   - **Execute as**: **Me**
   - **Who has access**: **Anyone** (requests are authenticated on every call via `BACKUP_WEBHOOK_SECRET` inside `Code.gs`).
6. Click **Deploy**, then **Authorize access** when prompted:
   - Choose your Google account.
   - If Google shows *"Google hasn't verified this app"*, click **Advanced → Go to Hearth Ledger Backup (unsafe) → Allow** (this is your own private script).
7. Copy the **Web app URL** ending in `/exec` (e.g., `https://script.google.com/macros/s/.../exec`).

> **Tip:** Whenever you update `Code.gs` later, use **Deploy → Manage deployments → Edit → New version → Deploy** so the `/exec` URL stays the same.

---

## Step 2 — Connect Hearth and Run Your First Sync

1. Open Hearth and tap the **Google Sheets** spreadsheet icon in the top header bar.
2. In **Sheet Connection**:
   - Paste your **Google Apps Script Web App URL** (`https://script.google.com/macros/s/.../exec`).
   - Paste the exact same **Shared Sync Secret** (`BACKUP_WEBHOOK_SECRET`).
   - Click **Save Connection**.
3. Click **Sync to Sheets**.
4. After a few seconds, Hearth will confirm the number of entries and recurring rules synced and display an **Open Google Sheet** link.
5. Open the sheet to view your new **Dashboard** tab (with the month selector in cell `B3`), raw backup tabs, and **Sync Log**.

---

## Step 3 — Share the Sheet with Diana

1. Open **Hearth Ledger** using the **Open Google Sheet** link in Hearth (or find it in Google Drive under **Hearth Backups**).
2. Click **Share** in the top-right corner of Google Sheets.
3. Add **`sokolovadi93@gmail.com`** as an **Editor** (or **Viewer** if you prefer read-only access — Editors can also change the month dropdown cleanly).
4. Click **Send**.

---

## Step 4 — Enable Automatic Scheduled Backups (GitHub Actions)

Hearth includes a daily GitHub Actions workflow (`.github/workflows/backup.yml`) that checks your chosen schedule inside Hearth (**Daily**, **Weekly**, **Bi-Weekly**, or **Monthly**) and syncs automatically when due.

### Create a Firebase Service Account Key
1. Open the [Firebase Console](https://console.firebase.google.com/) and select your Hearth project.
2. Go to **Project settings → Service accounts**.
3. Click **Generate new private key → Generate key** to download the JSON file. *(Keep this file private — never commit it to Git.)*

### Add GitHub Repository Secrets
1. On GitHub, open your repository and go to **Settings → Secrets and variables → Actions**.
2. Click **New repository secret** and add all three secrets:
   - `FIREBASE_SERVICE_ACCOUNT_JSON` — paste the entire contents of the downloaded service account JSON file.
   - `GOOGLE_APPS_SCRIPT_URL` — paste the same `/exec` Web App URL from Step 1.
   - `BACKUP_WEBHOOK_SECRET` — paste the same shared secret from Step 1.
3. *(Optional test)* Go to the **Actions** tab, select **Hearth Google Sheets Backup**, and click **Run workflow** (with **force** checked) to confirm the scheduled runner succeeds end-to-end.

---

## Step 5 — Point-in-Time Recovery & One-Click Restore

Every time Hearth syncs, Google Sheets automatically keeps a version snapshot inside **Hearth Ledger**.

1. To roll back to an earlier point in time, open **Hearth Ledger** in Google Sheets and go to **File → Version history → See version history**.
2. Pick the revision you want to recover and click **Restore this version**.
3. Return to Hearth, open **Google Sheets Backup**, and click **Restore from Sheet**.
4. Review the **Restore Preview** counts (`new`, `updated`, `unchanged`, and `removed` for Full Replace):
   - **Merge (Recommended)** — upserts entries and rules by ID from the Sheet without deleting newer entries created since that snapshot.
   - **Full Replace** — replaces all transactions, recurring rules, and category limits in Firebase to match the Sheet exactly.
5. Click **Confirm Restore**. Hearth updates across **Overview**, **Spending**, **Savings**, **Recurring**, and **History** immediately.

> **Security Note:** Never share your `BACKUP_WEBHOOK_SECRET` or Firebase service account JSON key publicly. Hearth's Firestore security rules (`settings/{settingId}`) continue to restrict backup settings to the two verified household Google accounts.

---

## Step 6 — Optional: Automatic `Code.gs` Redeployment via GitHub Actions (`clasp`)

`Code.gs` is **data-driven** — Hearth sends your active expense categories, savings categories, and household members on every sync, so adding categories or members updates the Google Sheet Dashboard automatically without touching `Code.gs`.

On the rare occasion that `scripts/google-apps-script/Code.gs` *does* change (for example, adding a new backed-up collection or redesigning the Dashboard), the included workflow (`.github/workflows/deploy-apps-script.yml`) can automatically push the updated script onto your **existing** Web App deployment so the `/exec` URL never changes.

### One-Time Setup (~3 min on your computer)

1. Turn **Google Apps Script API → ON** at [script.google.com/home/usersettings](https://script.google.com/home/usersettings).
2. In a local terminal, run:
   ```bash
   npx @google/clasp login
   ```
   Complete the Google sign-in once. This saves your OAuth credentials to `~/.clasprc.json`.
3. Copy two IDs from your **Hearth Ledger Backup** project on `script.google.com`:
   - **Script ID**: **Project Settings** (gear icon) → **IDs → Script ID**
   - **Deployment ID**: **Deploy → Manage deployments** → copy the **Deployment ID** of your existing Web App deployment (keep it the same so your `/exec` URL stays identical).
4. In GitHub, open **Settings → Secrets and variables → Actions** and add three secrets:
   - `CLASPRC_JSON` — the full contents of `~/.clasprc.json`
   - `APPS_SCRIPT_ID` — your Script ID
   - `APPS_SCRIPT_DEPLOYMENT_ID` — your existing Deployment ID

Once added:
- Any push to `main` touching `scripts/google-apps-script/**` automatically pushes and redeploys `Code.gs` in place.
- You can also run **Actions → Deploy Google Apps Script → Run workflow** anytime to push the latest `Code.gs` immediately.
- Until those secrets are added, pushes to `main` still succeed cleanly and skip the Apps Script deploy step automatically.

> **Note:** Google can occasionally expire personal-account `clasp` OAuth refresh tokens (if your OAuth app stays in Testing mode). If the `Deploy Google Apps Script` workflow ever reports an auth error, simply rerun `npx @google/clasp login` and update the `CLASPRC_JSON` secret.
