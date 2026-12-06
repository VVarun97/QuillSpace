# QuillSpace — Collaborative Document Workspace

A full-stack rich-text document workspace built with **React, TipTap, TypeScript, Express, and SQLite (`node:sqlite`)**. Users can create, rename, format, upload/import, and share documents with clear ownership and permission boundaries.

---

## Core Capabilities

1. **Document Creation & Rich-Text Editing**
   - Create blank documents, rename inline, edit with a structured TipTap (ProseMirror) editor, auto-save (700 ms debounce) or manually save (`Save` button / `Ctrl+S`), and reopen with formatting preserved across refreshes.
   - Supported formatting: **Normal text**, **Headings (`H1`, `H2`, `H3`)**, **Bold**, **Italic**, **Underline**, **Bulleted lists**, **Numbered lists**, **Blockquotes**, and **Undo/Redo**.

2. **File Upload & Draft Import**
   - **Supported file types:** `.txt`, `.md`, and `.docx` (maximum file size: **2 MB**).
   - **Two workflows:**
     - **Upload as New Document:** Converts `.txt`, `.md`, or `.docx` into a clean, sanitized editable document (title derived from filename unless overridden).
     - **Import into Current Draft:** Appends or replaces content inside an existing editable document.
   - Unsupported extensions (e.g., `.pdf`, `.png`), empty files, malformed `.docx` archives, and oversized files (> 2 MB) are rejected on both client and server with clear error messages.

3. **Sharing & Access Control**
   - Seeded accounts with a lightweight sign-in screen and instant sidebar account switcher:
     - **Alice Chen** (`alice@quillspace.dev` — Product Lead)
     - **Bob Patel** (`bob@quillspace.dev` — Staff Engineer)
     - **Carol Rivera** (`carol@quillspace.dev` — Design Director)
   - **Clear visual separation:** Sidebar groups documents into **My Documents** (owned) and **Shared With Me** (with owner avatar/name and `Can edit` / `View only` badges).
   - **Owner controls:** Only the document owner can grant, update (`Can edit` / `View only`), revoke shares, or delete a document. View-only collaborators see a clear banner and a read-only editor (`403` enforced server-side on `PATCH`/`DELETE`).
   - **Deep-link sharing:** Copying a document link (`/?doc=<id>`) opens the document for authorized users and displays an access-restricted state (`403`) for unauthorized accounts.

4. **Persistence**
   - Stored in SQLite (`data/quillspace.db` by default, configurable via `DATABASE_PATH`) using Node's built-in `node:sqlite` (`DatabaseSync`) with WAL mode and foreign-key constraints.
   - Document content is stored as sanitized HTML (`sanitize-html`) so structure and formatting survive refreshes and server restarts.

---

## Setup & Run Instructions

### Prerequisites
- **Node.js 24+** (uses built-in `node:sqlite`)
- **npm 10+**

### Local Development
```bash
npm install
npm run dev
```
- Frontend (Vite): `http://localhost:5173`
- Backend API (Express): `http://localhost:3001` (proxied automatically via `/api` in Vite)

### Production Build & Start
```bash
npm run build
NODE_ENV=production npm start
```
On Windows PowerShell:
```powershell
npm run build
$env:NODE_ENV='production'; npm start
```
Serves both the compiled React frontend (`dist/`) and `/api/*` endpoints from a single Express server on `http://localhost:3001` (or `process.env.PORT`).

### Typechecking & Automated Tests
```bash
npm run typecheck
npm test
```

---

## Deployment

This repository includes deployment configurations for single-service hosting:
- **Docker:** [`Dockerfile`](Dockerfile) builds and runs the unified production server on port `3001` with `DATABASE_PATH=/app/data/quillspace.db`.
  ```bash
  docker build -t quillspace-docs .
  docker run -p 3001:3001 quillspace-docs
  ```
- **Render:** [`render.yaml`](render.yaml) defines a ready-to-deploy Node web service (`npm ci && npm run build` -> `npm start`).
- **Railway:** Run `railway up` from the project root (`npm run build` + `npm start`).

*(Note: No cloud hosting credentials are configured in this workspace, so a public live URL is not pre-deployed from here; the production server is verified locally via `npm run build` and automated tests.)*

---

## Architecture Note: Priorities & Tradeoffs

- **Single-runtime `node:sqlite` over external DB or native `better-sqlite3`:**
  Using Node 24's native `node:sqlite` eliminates external database provisioning and C++ native addon build issues across Windows/Linux while still providing relational tables, foreign-key cascades, and transactional guarantees. Repository queries are isolated in `server/routes/` so swapping to Postgres later requires minimal surface change.
- **TipTap (ProseMirror) + Server-Side Sanitization:**
  Raw `contentEditable` / `document.execCommand` behaves inconsistently across browsers. TipTap provides deterministic HTML/schema editing (`H1`–`H3`, `strong`, `em`, `u`, `ul`, `ol`, `blockquote`), while `sanitize-html` on the server strips scripts and unsafe attributes from both editor saves and `.md`/`.docx` imports.
- **Testable `createApp({ db })` Factory:**
  Separating Express app creation (`server/app.ts`) from process startup (`server/index.ts`) lets Supertest integration tests run against real SQLite files on disk without port conflicts, verifying full request validation, file import parsing, persistence across DB reopen, and `401`/`403` access control.
- **Lightweight Seeded Auth (`x-user-id`):**
  Instead of building password hashing/OAuth flows out of scope for a compact demo, accounts are seeded in SQLite and passed via `x-user-id`. Server middleware still strictly authenticates every `/api/documents` request and enforces owner/editor/viewer rules on every route.

---

## AI-Native Workflow Note

- **AI tools used:** Antigravity agentic coding assistant (powered by Gemini 4 Hydrogen) alongside local CLI verification (`tsc`, `vite`, `vitest`).
- **Where AI materially sped up work:**
  - Scaffolding the unified TypeScript client + Express server + Vite proxy configuration cleanly in one pass.
  - Implementing the TipTap rich-text toolbar, modals (`ShareModal`, `UploadModal`), and CSS layout tokens quickly without boilerplate fatigue.
  - Generating thorough Supertest + Vitest integration tests covering disk reopen persistence, file upload validation, and owner/view/edit/revoke access control.
- **What AI-generated output was changed or rejected:**
  - **Upgraded `multer` to `^2.0.0`:** Initial `package.json` used `multer@1.4.5-lts.1`; after `npm install` warned about deprecated `1.x` security advisories, it was replaced with `multer@^2.0.0`.
  - **Used `node:sqlite` instead of `better-sqlite3`:** Avoided Windows/ARM64 native compilation risks by verifying `import('node:sqlite')` directly in the target Node 24.19 runtime.
  - **Prevented TipTap cursor-reset bug:** Rejected naive `useEffect` syncing of `doc.content_html` back into TipTap on every save, replacing it with an explicit `externalSyncKey` + `doc.id` guard so background auto-saves never jump the user's cursor.
- **How correctness, UX quality, and implementation reliability were verified:**
  - Ran `npm run typecheck` across both client (`tsconfig.json`) and server (`tsconfig.server.json`) with zero errors.
  - Ran `npm run build` to verify Vite bundling and server compilation.
  - Ran `npm test` (8 tests across `tests/fileImport.test.ts` and `tests/api.test.ts`) verifying `.txt`/`.md` conversion, XSS stripping, invalid file rejection, disk SQLite persistence across reopened instances, and `401`/`403` permission boundaries.
  - Attempted automated Chrome DevTools verification against the running production server; Chrome remote debugging (`DevToolsActivePort`) was not active on the host machine, so live visual browser QA remains pending for manual check or after enabling `chrome://inspect/#remote-debugging`.
