# Peraia — AI Companion Platform

Peraia is a personal AI companion platform with a React/TypeScript web application, an Express API, Peraia-owned accounts and sessions, a lifetime conversation model, memory services, companion reasoning components, proactive features, and optional AI-provider integrations.

> **Repository snapshot:** `feature/single-peraia-account` at commit `c8ad477b38d96b42c68815b7802922faaecd2083` (25 December 2026).
>
> **Deployment/data note:** The production deployment associated with this source snapshot still uses the Supabase PostgreSQL bridge when `PERAIA_SQL_PROXY_URL` is configured. Supabase has **not** been removed or migrated away in this snapshot. The application can use local SQLite when the proxy URL is not configured, but that is a different runtime configuration. Do not delete the existing Supabase project, tables, or stored records until a complete backup, migration, row-count comparison, and restore test have succeeded.

---

## Contents

- [Project overview](#project-overview)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Prerequisites](#prerequisites)
- [Local development setup](#local-development-setup)
- [Environment configuration](#environment-configuration)
- [Run the applications](#run-the-applications)
- [Build and test](#build-and-test)
- [Database and data persistence](#database-and-data-persistence)
- [AI provider configuration](#ai-provider-configuration)
- [Production deployment](#production-deployment)
- [Git and GitHub workflow](#git-and-github-workflow)
- [Security checklist](#security-checklist)
- [Troubleshooting](#troubleshooting)

---

## Project overview

The current web-first implementation provides:

- Peraia email/password registration and sign-in.
- Server-managed authentication sessions using an HttpOnly cookie.
- User profile, settings, and preferences.
- A canonical lifetime conversation for each user.
- Persisted user and assistant messages.
- Memory retrieval and memory-management services.
- Companion Brain, relationship-state, emotion, intent, and response-policy modules.
- Proactive and notification-related services.
- Provider-routing adapters for optional server-managed AI providers.
- A React + TypeScript + Vite web client.
- An Express API that can run with local SQLite or the configured PostgreSQL proxy.

The repository also contains the earlier Expo/React Native application code and project notes. The web application is the current production-facing client.

## Architecture

```text
Browser
  |
  v
Peraia Web (React + TypeScript + Vite)
  |
  | HTTPS / API requests
  v
Peraia API (Node.js + Express)
  |
  +--> Peraia authentication and session validation
  +--> Profile, settings, and preferences
  +--> Lifetime conversation and message storage
  +--> Memory and Companion Brain services
  +--> Safety, response policy, and proactive services
  +--> Optional server-side AI provider adapters
  |
  +--> Database adapter
         |-- Local SQLite (development / suitable persistent host)
         `-- Private PostgreSQL bridge (production configuration)
```

### Database adapter behavior

`server/services/db.js` selects the PostgreSQL proxy only when `PERAIA_SQL_PROXY_URL` is present. In that mode, it sends SQL through the private bridge using `PERAIA_SQL_PROXY_KEY`. When the proxy URL is absent, the API opens SQLite using `SQLITE_PATH`, or defaults to `server/data/peraia.sqlite`.

The Vercel deployment configuration in this repository uses the private database proxy in production. A Vercel serverless filesystem is not a durable home for a SQLite database. Do not remove the proxy environment variables from the live Vercel project until the API has been moved to a durable database host and the data has been migrated and verified.

## Repository layout

```text
Peraia/
├── api/                       # Vercel API route entry points
├── assets/                    # App assets
├── scripts/                   # Project verification/helper scripts
├── server/
│   ├── config/                # Backend configuration
│   ├── database/              # SQLite schema and migrations
│   ├── routes/                # Express API routes
│   ├── services/              # Database, AI, and application services
│   ├── tests/                 # Backend tests and regression checks
│   ├── .env.example           # Backend environment template
│   └── package.json
├── src/                       # Expo / React Native source
├── web/
│   ├── src/                   # React + TypeScript web client
│   ├── .env.example           # Web environment template
│   └── package.json
├── .github/workflows/         # CI workflows
├── render.yaml                # Render blueprint template (not proof of a live service)
├── vercel.json                # Vercel build and API configuration
├── package.json               # Root / Expo scripts
└── README.md
```

---

## Prerequisites

Recommended development environment:

| Requirement | Version / purpose |
|---|---|
| Git | Current version, for source control |
| Node.js | 20 LTS recommended; backend declares Node.js 18+ |
| npm | Installed with Node.js |
| Python | Python 3 for the SQLite schema regression test |
| GitHub CLI (`gh`) | Optional; recommended for GitHub authentication and pull requests |
| Expo tooling | Needed only when running the mobile/Expo application |

Check installations:

```powershell
node --version
npm --version
git --version
python --version
gh --version
```

On Windows, install Git and Node.js from their official installers. GitHub CLI can be installed with:

```powershell
winget install --id GitHub.cli --exact
```

Restart PowerShell after installing new command-line tools.

## Local development setup

### 1. Open the project folder

```powershell
cd "C:\path\to\Peraia"
```

### 2. Install dependencies

Install the backend and web dependencies:

```powershell
npm ci --prefix server
npm install --prefix web
```

For the Expo / React Native application, also install the root dependencies:

```powershell
npm install
```

Use `npm ci` when a matching package-lock file is present and you want a reproducible clean install. Use `npm install` when you intentionally need to update or regenerate a lock file.

### 3. Create the backend environment file

Copy the example configuration:

```powershell
Copy-Item "server\.env.example" "server\.env" -Force
```

Generate a strong local authentication secret:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Open `server/.env` and replace the `AUTH_SECRET` placeholder with the generated value. Keep the actual `.env` file private; never commit it.

### 4. Configure the web API base URL

Copy the web template:

```powershell
Copy-Item "web\.env.example" "web\.env" -Force
```

For local development, make sure it contains:

```env
VITE_API_BASE_URL=http://localhost:8091
```

### 5. Start the API and web client

Open two PowerShell terminals in the project folder.

**Terminal 1 — API:**

```powershell
npm run server
```

The API listens on port `8091` by default.

**Terminal 2 — web client:**

```powershell
npm run web
```

Open the Vite URL shown in the terminal, normally `http://localhost:5173`.

### Optional: start the Expo application

After installing the root dependencies:

```powershell
npx expo start
```

For an Android emulator:

```powershell
npm run android
```

For iOS, a macOS environment is required:

```powershell
npm run ios
```

---

## Environment configuration

The backend reads the repository-root `.env` first and then `server/.env` (which can override root values). For local work, use `server/.env`.

### Core backend variables

| Variable | Purpose | Local default / guidance |
|---|---|---|
| `PORT` | API listening port | `8091` |
| `NODE_ENV` | Runtime mode | `development` locally; `production` on the host |
| `AUTH_SECRET` | Signs/verifies Peraia auth sessions | Use a unique random value of at least 32 characters in production |
| `WEB_ORIGINS` | Allowed web origins for CORS/security checks | `http://localhost:5173,http://127.0.0.1:5173` locally |
| `PERAIA_COOKIE_SAME_SITE` | Session cookie SameSite policy | `lax` |
| `PROACTIVE_BATCH_SIZE` | Proactive job batch limit | `200` locally; tune for the host |
| `SQLITE_PATH` | SQLite database file path | Defaults to `server/data/peraia.sqlite` |

### PostgreSQL bridge variables

| Variable | Purpose |
|---|---|
| `PERAIA_SQL_PROXY_URL` | Private SQL bridge endpoint. When set, this selects the PostgreSQL proxy instead of SQLite. |
| `PERAIA_SQL_PROXY_KEY` | Private bridge authentication key. Keep this server-side and secret. |

Do not expose either proxy variable to frontend code. Do not prefix private values with `VITE_`.

### Optional AI provider variables

| Variable | Purpose |
|---|---|
| `AI_PROVIDER_ORDER` | Comma-separated provider preference order |
| `GEMINI_API_KEY` | Server-side Google Gemini credential |
| `GEMINI_MODEL` | Gemini model identifier |
| `OLLAMA_BASE_URL` | URL of a reachable Ollama service |
| `OLLAMA_MODEL` | Ollama model name; sample value is `llama3.2:3b` |
| `OLLAMA_API_KEY` | Optional gateway/API key for a protected Ollama endpoint |
| `OLLAMA_TIMEOUT_MS` | Ollama request timeout in milliseconds; sample value is `55000` |

Other provider adapters may read provider-specific credentials. Configure only the providers you intend to use and consult their official documentation for current model names and API requirements.

**Important:** The checked-in example files intentionally do not contain working API credentials. Authentication and storage can run without an AI provider, but generated AI responses require a reachable and configured provider. Provider secrets must remain on the API server and must never be included in browser bundles, screenshots, commits, or support messages.

---

## Run the applications

### API health check

With the API running locally, open:

```text
http://localhost:8091/health
```

The production Vercel API health route is exposed through the deployed API routing configuration. Use the deployment's health endpoint when checking a hosted environment.

### Useful root scripts

| Command | What it does |
|---|---|
| `npm run web` | Starts the Vite web client |
| `npm run server` | Starts the Express API |
| `npm run build:web` | Typechecks and builds the web client |
| `npm run preview:web` | Previews the web production build |
| `npm run typecheck` | Runs the root TypeScript type check |
| `npm run verify:ui` | Verifies UI dependencies |
| `npm run verify:expo` | Verifies Expo entry configuration |
| `npm run install:clean` | Runs the repository clean-install helper |
| `npx expo start` | Starts the Expo development server |

---

## Build and test

Run the following from the repository root.

### Web typecheck and production build

```powershell
npm run build:web
```

### Backend regression suite

```powershell
npm ci --prefix server
npm --prefix server run check
```

The backend check script runs authentication-cookie, proactive-policy, Companion Brain, schema, semantic-memory, memory-engine, response-policy, emotion, intent, personality, provider-routing, provider-adapter, API-contract, SQLite schema, web-isolation, and single-account chat checks, plus JavaScript syntax checks.

### Additional project checks

```powershell
npm run typecheck
npm run verify:ui
npm run verify:expo
```

### Run focused backend tests

```powershell
npm --prefix server run check:contract
npm --prefix server run check:providers
npm --prefix server run test:memory
npm --prefix server run test:semantic
npm --prefix server run test:companion
npm --prefix server run test:web
npm --prefix server run test:single-account
```

`test:live-ai` requires a correctly configured live provider and may incur provider charges:

```powershell
npm --prefix server run test:live-ai
```

Run the web build and backend suite before opening a pull request. A passing local test suite does not replace a production smoke test or real-device test.

---

## Database and data persistence

### Local SQLite

When `PERAIA_SQL_PROXY_URL` is not set, the API uses SQLite. By default, the database is created at:

```text
server/data/peraia.sqlite
```

You can set `SQLITE_PATH` to another path. Back up the database file only after gracefully stopping the API, or use a SQLite-consistent backup method. The `server/data` directory is deliberately excluded from source-control sync because it may contain private account and conversation data.

### Production PostgreSQL proxy

When `PERAIA_SQL_PROXY_URL` is set, the API uses the private proxy and `PERAIA_SQL_PROXY_KEY`. The live production version associated with this snapshot uses the Supabase PostgreSQL bridge.

Before any database migration or provider removal:

1. Create a verified backup of the full production database.
2. Record table schemas, indexes, constraints, sequences, and row counts.
3. Migrate all users, password hashes, conversations, messages, memories, profiles, preferences, and dependent companion records.
4. Reconcile every table and relationship in the destination.
5. Test log-in, message history, memory retrieval, and account isolation against the destination.
6. Test restoring from the backup.
7. Only then schedule a controlled production cutover.

Never drop or delete the current database as part of a routine code deployment.

---

## AI provider configuration

Peraia supports server-side provider routing. A deployment needs at least one provider configured on the API host for model-generated answers.

### Gemini

1. Create an API key using the official Google AI Studio / Gemini developer console.
2. Store it in the backend host's secret environment configuration as `GEMINI_API_KEY`.
3. Set `GEMINI_MODEL` to a currently supported model name.
4. Redeploy the API and test a non-sensitive prompt.

### Ollama

1. Install Ollama on a machine or service that can be securely reached by the Peraia API.
2. Pull the intended model on that machine.
3. Configure `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, and, when applicable, `OLLAMA_API_KEY` on the API host.
4. Do not expose an unauthenticated Ollama listener directly to the public internet.

Peraia API keys must be configured on the backend only. Never put them in `web/.env`, `VITE_*` variables, or client-side TypeScript.

---

## Production deployment

### Vercel web + API configuration

The repository includes `vercel.json`. It configures:

- Web build command: `npm run build --prefix web`.
- Static output directory: `web/dist`.
- API function entry point: `api/[...route].js` with a 60-second maximum duration.

Recommended deployment process:

1. Import the intended GitHub repository into Vercel.
2. Set the Vercel project root to the repository root so `vercel.json` is applied.
3. Confirm the build/install commands match `vercel.json`.
4. Add the required environment variables for the selected database mode, authentication, allowed origins, and AI provider.
5. Keep secrets in Vercel's encrypted environment-variable store. Do not paste them into the repository or README.
6. Deploy to Preview first and run account, API, and chat checks.
7. Promote/deploy to Production only after Preview verification.
8. Re-check `/health`, registration, login, session persistence, chat persistence, and memory access.

For the current PostgreSQL-proxy production configuration, the required backend variables include `AUTH_SECRET`, `PERAIA_SQL_PROXY_URL`, `PERAIA_SQL_PROXY_KEY`, `NODE_ENV`, and `WEB_ORIGINS`. Add any AI provider credentials you intend to enable. The exact values belong in the hosting dashboard, not in source control.

### Render blueprint

A `render.yaml` blueprint is included as a deployment template for a Node API using SQLite at `/var/data/peraia.sqlite` with a persistent disk. The presence of this file does not mean a Render service is already created, deployed, paid for, or verified. Before using it, check current Render plan and persistent-disk requirements, create the service, set the environment variables, and verify that the disk is mounted and database writes survive redeploy/restart.

Do not run the Vercel serverless API with a local SQLite file and assume that file will persist across serverless invocations. Use a supported durable database or a backend host with a properly configured persistent disk.

### Current public demo URL

The previously verified production domain for the original deployment is:

- https://peraia-mvp.vercel.app

A new deployment under another GitHub organization or Vercel project will have its own deployment URL until a domain is configured. Do not assume a GitHub push automatically changes the existing Vercel project; confirm the Vercel project's Git integration and production branch.

---

## Git and GitHub workflow

### Standard branch workflow

```powershell
git status
git switch -c feature/your-change-name
git add -A
git diff --cached --check
git diff --cached --stat
git commit -m "feat: describe the change"
git push -u origin feature/your-change-name
```

Open a pull request from the pushed branch into the repository's default branch. Run CI, review the diff, then merge through GitHub.

### Pushing a downloaded ZIP into an existing repository

A GitHub ZIP archive normally does not contain the `.git` directory. Do not initialize a new unrelated history and force-push it over an existing repository. Instead:

1. Clone the destination repository into a separate clean folder.
2. Copy the extracted project files into that clone, excluding `.git`, dependency folders, local databases, and secret environment files.
3. Review all changed and staged files.
4. Commit and push a new branch.
5. Open a pull request into the default branch.

The root `.gitignore` ignores `.env*` files. The safe template files `server/.env.example` and `web/.env.example` may therefore need an explicit `git add -f` when adding them to a repository for the first time. Only force-add the example templates after confirming they contain placeholders and no real credentials. Never force-add `.env` or local secret files.

---

## Security checklist

Before every push or release:

- [ ] No `.env`, `.env.local`, server secret file, or production credential is staged.
- [ ] No SQLite database, database backup, log file, private key, certificate, or service-account credential is staged.
- [ ] `AUTH_SECRET` is unique and at least 32 characters in production.
- [ ] Database bridge keys and AI provider credentials are server-side secrets only.
- [ ] `WEB_ORIGINS` contains only trusted web origins.
- [ ] The production database has a recent backup and a tested restore procedure.
- [ ] The web build passes.
- [ ] The backend regression suite passes.
- [ ] Preview registration, login, account isolation, chat, and history checks pass.
- [ ] No destructive database migration is being run without a reviewed migration plan.

If a secret is accidentally committed, removing it in a later commit is not enough. Revoke/rotate the exposed credential and follow the hosting provider's incident guidance.

---

## Troubleshooting

### `Permission denied` or `Repository not found`

The GitHub account currently authenticated in Git may not have write access to the destination repository. Sign in with the correct GitHub account, verify that account has Write/Maintain/Admin permission on the repository, then retry. For organization repositories, the organization may also require SSO authorization.

### `Updates were rejected because the remote contains work`

Do not use `git push --force`. Fetch and pull the destination default branch, or use the clone-and-branch workflow above so the existing repository history is retained.

### Web client cannot reach the API

- Confirm the API is running on port `8091`.
- Confirm `web/.env` contains the correct `VITE_API_BASE_URL`.
- Confirm `WEB_ORIGINS` includes the exact local web origin.
- Restart the Vite dev server after changing environment files.

### Production returns a database/proxy initialization error

- Confirm `PERAIA_SQL_PROXY_URL` is correct and reachable from the API host.
- Confirm `PERAIA_SQL_PROXY_KEY` is configured as a secret and matches the bridge.
- Do not print or share the key while troubleshooting.
- Confirm the database service is healthy and that the bridge permits the expected requests.

### Chat does not return model-generated answers

- Confirm that at least one AI provider is configured on the backend.
- Check the provider's model identifier and API key in the host's secret settings.
- Inspect server logs without exposing prompts, personal data, or API keys.
- Confirm the provider is enabled in the provider order and reachable from the API host.

---

## Project status and important limitations

This README documents the source tree and configuration for the snapshot stated at the top of this file. It does not claim that every hosting service, AI provider, account-registration provider, or external integration is operational in every environment.

In particular:

- The production database for the previously deployed application is still Supabase PostgreSQL through a private SQL bridge.
- A migration away from Supabase is not included in this snapshot.
- The Render blueprint is a template, not proof of an active Render deployment.
- AI provider credentials are not included; configure a server-side provider to enable generated answers.
- External provider account-creation restrictions cannot be bypassed by changing Peraia client code.

Keep this section updated whenever the production architecture changes and verify actual deployment status before describing a feature as production-ready.
