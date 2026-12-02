# IT Support Knowledge Base

A personal, local-first workspace for support articles, categories, reusable commands, troubleshooting sessions, diagnostic history and simple reports. The browser talks to a local Express API; the API uses Firebase Admin SDK to access Cloud Firestore.

## Requirements

- Node.js 22.12 or newer and npm.
- A Firebase project with Cloud Firestore enabled.
- Backend-only Application Default Credentials with permission to read and write the Firestore collections used by this application.

Firebase Authentication is not used. Do not put service-account keys or other private credentials in frontend configuration, source control, or `VITE_` variables.

## Configure Firebase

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

## Run locally

Install dependencies and start the backend and frontend in separate terminals:

```powershell
npm install
npm run dev:backend
npm run dev:frontend
```

Open `http://localhost:5173`. The dashboard is the home page. The backend binds to `127.0.0.1` only and accepts browser requests only from the configured local frontend origin. Do not change the binding to a public interface or expose/forward the API port. This unauthenticated operator API is intended only for personal local use; if the app is ever deployed or shared, add suitable access protection before exposing it.

## Workspace features

- **Knowledge Base:** create and edit articles, save drafts, publish or archive them, and review article history.
- **Categories:** create, edit, archive and remove categories, subject to existing article and child-category safeguards.
- **Command Library:** save, edit, copy and archive reusable commands. The app does not execute them.
- **Troubleshooting Sessions:** select an article, record a client or incident reference, add notes and diagnostic results, mark resolution state, and complete sessions.
- **Diagnostic History:** review results recorded during sessions.
- **Reports:** see article, category, session and diagnostic totals.
- **Settings:** set the local workspace name and check API/Firestore status.

Article statuses are `draft`, `published` and `archived`. Editing an article saves it as a draft; publish it again when ready. Article snapshots continue to be recorded in `article_history`.

## Local checks

```powershell
npm test
npm run build
```

The automated tests use Firestore test doubles and cover the API and data-store behavior. They do not prove that the configured Firebase project is reachable or that deployed rules are correct. Verify the API and Firestore connection from **Settings → System status** on the configured machine.
