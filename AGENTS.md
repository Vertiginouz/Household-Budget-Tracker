# Hearth Project Rules

## Google Apps Script (`Code.gs`) Redeployment Reminder

Whenever any task or feature modifies `scripts/google-apps-script/Code.gs`:

1. **Always explicitly remind the user** in your final response that `scripts/google-apps-script/Code.gs` was updated and needs to be redeployed in Google Apps Script (unless `clasp` auto-deploy GitHub Actions secrets `CLASPRC_JSON`, `APPS_SCRIPT_ID`, and `APPS_SCRIPT_DEPLOYMENT_ID` are already configured).
2. **Include the exact in-place redeploy steps** so their Web App `/exec` URL stays the same:
   - Open [script.google.com](https://script.google.com) → open the **Hearth Ledger Backup** project → paste the updated `Code.gs` → Save.
   - Click **Deploy → Manage deployments → Edit (pencil icon) → Version: New version → Deploy**.
3. **Briefly explain the impact**: reassure the user that the Hearth app and existing Google Sheets backups continue working normally in the meantime, and state specifically which new backup or Dashboard capability will only take effect after redeploying.
4. **No redeploy needed for categories or members**: `Code.gs` is data-driven, so adding/renaming expense or savings categories or household members in Hearth does **not** require editing or redeploying `Code.gs`.
