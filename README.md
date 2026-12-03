# IT Support Knowledge Base

A personal workspace for IT support technicians. Find a guide by symptom, open a case, record each check and its result, then close the case with an outcome and a resolution summary. Reports link back to the original case.

## Requirements

- Node.js 22.12 or newer and npm.

## Run locally

From the project root:

```powershell
npm install
npm start
```

Open [the dashboard](http://127.0.0.1:5173). The start command runs the frontend and API together. Press Ctrl+C to stop them. When developing the backend, you can also run `npm run dev:backend` and `npm run dev:frontend` in separate terminals for automatic source reloads.

The first run creates `backend/data/workspace.sqlite` with four published guides covering Wi-Fi connectivity, a slow PC, printer problems and Windows Update errors, plus seven reference commands. Client cases start empty. Subsequent runs reopen the same database. To back up the local workspace, stop the app and copy the database file. To select a different file, set `LOCAL_DATABASE_PATH` to an absolute path in `backend/.env`.

## Try a support case

1. Search the dashboard for **Wi-Fi** and open **Wi-Fi not connecting**.
2. Start a session from the guide. Enter the client's problem. If earlier resolved cases describe similar symptoms, review up to three recorded fixes or open a past case in a new tab. Enter an optional client or ticket reference and start the case.
3. Check whether another device can connect to the same Wi-Fi and reach the internet. Choose **Yes** for client PC checks or **No** for shared network checks. Check off the steps you perform and use **Add result** to record observations.
4. Choose **Finish case**, select **Resolved** or **Unresolved**, and record the fix or the next action. Completing the case preserves it as a read-only record.
5. Open **Reports** to review the outcome, the answer to the Wi-Fi question, and the path taken. Open the case to see its saved checklist and findings.

## Optional Firestore storage

Sites with an existing Firestore database can keep using it. Setting `FIREBASE_PROJECT_ID` selects Firestore. The two storage modes use separate datasets. Local starter guides are created only in a new SQLite workspace.

The Express API binds to `127.0.0.1` and accepts browser requests from the local frontend. It is designed for a single technician on this computer. Keep the API and frontend on loopback. Firebase credentials belong on the backend.

1. Create or select a Firebase project and a Cloud Firestore database.
2. Keep the restrictive rules in [firestore.rules](./firestore.rules) deployed. They deny all browser reads and writes; the local backend uses its private Admin SDK identity.
3. Configure credentials for the backend. For local development, store a service-account JSON file outside the repository and set `GOOGLE_APPLICATION_CREDENTIALS` to its absolute path. Prefer other secure Application Default Credentials mechanisms where available.
4. From the repository root, copy the examples:

   ```powershell
   Copy-Item backend\.env.example backend\.env
   Copy-Item frontend\.env.example frontend\.env
   ```

   Set `FIREBASE_PROJECT_ID` and, if needed, `GOOGLE_APPLICATION_CREDENTIALS` in `backend\.env`. Frontend configuration requires no Firebase values. Keep `.env` files and credentials private.

## Preserve and migrate existing data

Back up the Firestore database before migrating an existing installation. The local-operator migration changes only the current article `status` field:

- `pending_review` and `changes_requested` become `draft`.
- `draft`, `published` and `archived` keep their status.

Run the migration once with backend credentials configured:

```powershell
npm run migrate:local-operator --workspace backend
```

The migration intentionally preserves article content, categories, `article_history`, legacy status-history entries, old author/reviewer IDs, user documents and internal documents. Old Firebase Authentication accounts are not deleted. The application no longer reads user profiles, roles or the user-management control document. No article, category, troubleshooting or diagnostic data is removed.

Existing Firestore data is retained. The app creates or uses these collections as needed:

- Existing: `categories`, `articles`, `article_history`, `_internal/knowledge`.
- Operator tools: `commands`, `troubleshooting_sessions`, `diagnostic_records`, `app_settings`.

The local operator tool collections can be created on first write. Do not delete the `_internal/knowledge` counter or replace the Firestore database with an empty one when restoring existing article data.

## Workspace features

- **Knowledge Base:** create and edit articles, save drafts, publish or archive them, and review article history.
- **Categories:** create, edit, archive and remove categories, subject to existing article and child-category safeguards.
- **Command Library:** save, edit, copy and archive reusable commands. The app does not execute them.
- **Troubleshooting sessions:** start a numbered case from a guide, record the client's problem, check off steps, add findings and document the outcome. The case retains the steps used even if the guide is later edited.
- **Diagnostic History:** review results recorded during sessions.
- **Reports:** review completed outcomes, search previous problems and open the full case record.
- **Settings:** set the workspace name and check API and database status.

Article statuses are `draft`, `published` and `archived`. Editing an article saves it as a draft; publish it again when ready. Article snapshots continue to be recorded in `article_history`.

## Local checks

```powershell
npm test
npm run build
```

`npm test` runs both the frontend and backend suites. They cover guide searches, conflicting case edits, browser origin settings, API validation, concurrent writes, startup failures, and SQLite persistence across restarts. Firestore checks use test doubles. Use **System status** to check the database connection on the configured machine.
