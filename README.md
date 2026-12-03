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

## Run a production release

Run the following commands from the repository root. The install includes the development tools and platform-specific optional packages used by the build.

```shell
npm ci --include=dev --include=optional
npm run build
npm run start:prod
```

The production server serves the built frontend from `frontend/dist` and the API from `/api` on the same origin. Leave `VITE_API_BASE_URL` empty when building. The server binds to loopback by default. For a production run on this computer with the default port, open [the production dashboard](http://127.0.0.1:3001).

A host that uses `npm start` as its start command can set `NODE_ENV=production` in its runtime environment. On a POSIX shell, the equivalent command is `NODE_ENV=production npm start`. If build and runtime installs are separate, include the generated `frontend/dist` directory in the release alongside the server source, start script, lockfile and workspace manifests. Run `npm ci --omit=dev --include=optional` from the repository root in the runtime environment.

### Private hosting and storage

For real client cases, put the entire service, including `/api`, behind a private gateway that authenticates technicians. Restrict direct access to the service to that gateway. The gateway handles HTTPS and access control. `CORS_ORIGIN` controls which browser origin the app accepts.

| Setting | Production value |
| --- | --- |
| `HOST` | Keep the default `127.0.0.1` for local use. Use `0.0.0.0` when a private managed host needs to reach the service over its internal network. |
| `CORS_ORIGIN` | For private hosting, set the exact browser-facing HTTPS origin, such as `https://desk.example.org`. Include a nondefault port if applicable and omit any path or trailing slash. |
| `PORT` | Use the port supplied by the host. The local default is `3001`. |
| `LOCAL_DATABASE_PATH` | For SQLite, run one app instance and set an absolute database file path on a writable persistent volume, such as `/data/workspace.sqlite`. Reuse that volume across releases. |
| `FIREBASE_PROJECT_ID` | Set this to select Firestore. Provide Application Default Credentials to the backend and retain optional SDK dependencies in the runtime install. See **Optional Firestore storage** below. |

### Verify the running release

Open the dashboard through the configured origin. Check `GET /api/health` for HTTP 200 and `GET /api/health/database` for HTTP 200 with `status` set to `connected` and `storage` set to `sqlite` or `firestore`. A failed database probe returns HTTP 503. The **System status** page also runs these checks.

If the release fails, find the first error in the build or startup log and record the commit and exit code. For build errors, check the Node version and install command. For startup or readiness errors, check the built frontend directory, configured origin, listening port and access to the selected database. Redact credentials and client data before sharing logs.

## Try a support case

1. Search the dashboard for **Wi-Fi** and open **Wi-Fi not connecting**.
2. Start a session from the guide. Enter the client's problem. If earlier resolved cases describe similar symptoms, review up to three recorded fixes or open a past case in a new tab. Enter an optional client or ticket reference and start the case.
3. Check whether another device can connect to the same Wi-Fi and reach the internet. Choose **Yes** for client PC checks or **No** for shared network checks. Check off the steps you perform and use **Add result** to record observations.
4. Choose **Finish case**, select **Resolved** or **Unresolved**, and record the fix or the next action. Completing the case preserves it as a read-only record.
5. Open **Reports** to review the outcome, the answer to the Wi-Fi question, and the path taken. Open the case to see its saved checklist and findings.

## Optional Firestore storage

Sites with an existing Firestore database can keep using it. Setting `FIREBASE_PROJECT_ID` selects Firestore. The two storage modes use separate datasets. Local starter guides are created only in a new SQLite workspace.

The local development API binds to `127.0.0.1` and accepts browser requests from the local frontend. Firebase credentials belong on the backend.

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
