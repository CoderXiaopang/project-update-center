# Project Update Center

[中文](README.md) | [English](README.en.md)

A self-hosted project changelog platform for tracking features, bug fixes, improvements, UI changes, performance work, and releases across all of your projects. Manage records in the web dashboard or submit them through the REST API, CI/CD, or the bundled Codex Skill.

## Features

- Create, switch, archive, edit, and delete multiple projects
- Keep project names globally unique and automatically merge legacy duplicate projects with their updates and todos during upgrades
- Share a project-scoped team task list with assignees, priorities, due dates, and status workflow
- Assign project members as viewer, editor, or project manager, and scope each account to all projects or only the projects it was added to
- Filter and search updates by every update type, keyword, date range, and version
- Create, edit, and delete update records with author-aware permissions
- Manage users and account status as an administrator
- Authenticate with JWTs or revocable API keys
- Limit each API key to specific projects so scripts only reach what they need
- Ship a built-in `/docs` API reference page with the app
- Protect the current project version when backfilling older releases
- Persist data in SQLite and deploy with Docker Compose
- Use the bundled Codex Skill for Git project detection, project creation, type-aware writing, and commit deduplication
- Read both Chinese and English setup documentation

## One-command deployment and Skill installation

### Requirements

- Docker with Docker Compose v2
- Node.js 18 or later
- `curl`
- macOS or a common Linux distribution

### Quick start

```bash
git clone https://github.com/CoderXiaopang/project-update-center.git
cd project-update-center
./scripts/setup.sh
```

The script will:

1. Create a protected, Git-ignored `.env` file.
2. Generate a random JWT secret and, when needed, an administrator password.
3. Build and start the Docker service, then wait for its health check.
4. Create or reuse an API key for Codex.
5. Install the Skill at `${CODEX_HOME:-~/.codex}/skills/project-update-center`.
6. Save connection settings with mode `0600` at `~/.config/project-update-center/config.json`.
7. Call the projects endpoint to verify authentication end to end.

Open [http://localhost:3000](http://localhost:3000) after installation. Restart Codex or start a new task before using the Skill.

If `project-update-center-data` already exists but the original `.env` file is missing, provide the existing database administrator credentials through `ADMIN_EMAIL` and `ADMIN_PASSWORD`. The installer will not generate a new password that cannot authenticate against the existing database.

### Installation modes

| Command | Purpose |
| --- | --- |
| `./scripts/setup.sh` | Deploy the Docker service and install the Skill |
| `./scripts/setup.sh --deploy-only` | Deploy the service only |
| `./scripts/setup.sh --skill-only --base-url http://server:3000/api` | Connect to an existing service and install the Skill |
| `./scripts/setup.sh --port 8080` | Publish the service on another host port |
| `./scripts/setup.sh --dry-run` | Check prerequisites and print the plan without changing anything |
| `./scripts/setup.sh --non-interactive` | Use environment variables or secure generated defaults |

Provide an API key before installing the Skill against an existing server:

```bash
export UPDATE_CENTER_API_KEY='yd_your_api_key'
./scripts/setup.sh --skill-only \
  --base-url http://nas.example.com:3000/api
```

The script and Skill support both HTTP and HTTPS, and Bearer authentication remains required for both. HTTP sends credentials in clear text, so use it only on a trusted network, VPN, or SSH tunnel.

## Codex Skill

Invoke the installed Skill explicitly:

```text
Use $project-update-center to publish the improvement I just completed.
```

The Skill will:

1. Use the Git repository root name to find an exact project match.
2. Create a missing project, reuse a concurrently created project after a conflict, and stop safely if legacy duplicate project names exist.
3. Select `feature`, `bugfix`, `improvement`, `ui`, `performance`, `docs`, `config`, `breaking`, or `other`.
4. Adjust writing depth for the intended audience instead of copying a Git diff or `DEV_LOG.md`.
5. Search by the current commit before submission to prevent duplicate records.
6. Report success only after the API returns `201`.

You can also run the dependency-free Node.js client directly:

```bash
SKILL_DIR="${CODEX_HOME:-$HOME/.codex}/skills/project-update-center"

node "$SKILL_DIR/scripts/update-center.mjs" health
node "$SKILL_DIR/scripts/update-center.mjs" projects
node "$SKILL_DIR/scripts/update-center.mjs" submit \
  --type improvement \
  --title 'Reduce the delay after switching projects' \
  --content 'Reuse valid cached data and avoid duplicate requests. Verification: relevant automated tests passed.' \
  --scope 'Project workspace'
```

The client reads these environment variables first and falls back to the local configuration file:

```bash
export UPDATE_CENTER_BASE_URL='http://localhost:3000/api'
export UPDATE_CENTER_API_KEY='yd_your_api_key'
```

The complete Skill package lives in [`skill/project-update-center`](skill/project-update-center).

## Manual Docker deployment

```bash
cp .env.example .env
# Set a strong administrator password, JWT_SECRET, and the desired port
docker compose up -d --build
```

Check the deployment:

```bash
docker compose ps
curl http://localhost:3000/api/health
```

The default host port is `3000`; change `APP_PORT` in `.env` when needed. Data is stored in the `project-update-center-data` Docker volume and survives container rebuilds.

Back up the volume before upgrading. Deleting a project also deletes all of its update records and team tasks, and there is currently no restore endpoint.

## API

Protected endpoints use Bearer authentication:

```http
Authorization: Bearer <JWT_TOKEN or yd_API_KEY>
Content-Type: application/json
```

Submit an update:

```bash
curl -X POST http://localhost:3000/api/projects/1/updates \
  -H 'Authorization: Bearer yd_your_api_key' \
  -H 'Content-Type: application/json' \
  -d '{
    "type": "feature",
    "title": "Add bulk order exports",
    "content": "Users can export filtered orders in one action instead of preparing them manually.",
    "version": "v1.2.0",
    "affectedScope": "Orders"
  }'
```

See [API.md](API.md) for all endpoints, permissions, field limits, and error codes. The detailed API reference is currently written in Chinese.

## Local development

```bash
npm install
npm run dev
```

- Frontend development server: `http://localhost:5173`
- API server: `http://localhost:3000/api`

Validate changes:

```bash
npm test
npm run build
docker compose config
bash -n scripts/setup.sh
```

## Technology

- React 19 and Vite
- Express 5
- SQLite with better-sqlite3
- JWT and API key authentication
- Node.js built-in test runner
- Docker Compose

## Security

- Never commit `.env`, API keys, JWTs, or NAS credentials.
- The full API key is returned only once. Use a separate key for every automation client.
- Create a regular member account for automation instead of reusing an administrator key.
- Prefer HTTPS, a VPN, or an SSH tunnel for public deployments.
- `.dockerignore` prevents `.env` from entering the Docker build context.
