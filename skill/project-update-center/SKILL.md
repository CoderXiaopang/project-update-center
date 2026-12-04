---
name: project-update-center
description: Connect Codex to a self-hosted Project Update Center to create projects and submit deduplicated, type-aware update records. Use when the user asks to record, sync, publish, query, or backfill project changelogs, release notes, weekly updates, feature work, bug fixes, UI changes, performance improvements, or when repository instructions require logging a completed code or documentation task after Git commit.
---

# Project Update Center

Use the bundled client to submit concise, verified project updates without exposing API keys. Let the client identify the project from the Git root, create a missing project, and prevent duplicate records by commit hash.

## Complete an update

1. Confirm the task actually changed code or documentation and that relevant checks passed.
2. Read the repository `DEV_LOG.md` and current Git commit. Do not submit uncommitted or unverified work unless the user explicitly requests a draft/backfill.
3. Choose one primary update type and write at the matching audience and detail level. Read [references/writing-guide.md](references/writing-guide.md) before composing the record.
4. Locate the directory containing this `SKILL.md`, then run its client with absolute paths:

```bash
node <SKILL_DIR>/scripts/update-center.mjs submit \
  --type improvement \
  --title '缩短项目切换后的加载等待' \
  --content '原来切换项目会重复加载相同数据。现在复用有效缓存并只刷新变化部分，实测切换过程不再出现重复请求。验证：相关接口测试通过。' \
  --scope '项目工作台'
```

The client automatically derives the project name and commit from the current Git repository. Override only when needed with `--project` or `--commit`.

## Client behavior

- Read connection settings from `UPDATE_CENTER_BASE_URL` and `UPDATE_CENTER_API_KEY`; if absent, read `~/.config/project-update-center/config.json`.
- Never print, echo, persist in a repository, or include the API key in an error message.
- Match project names without leading/trailing spaces or English case differences. Create the project when none exists, reuse the winner after a concurrent-create conflict, and fail safely when multiple matches already exist.
- Search the project's updates for the commit before submission. Treat an existing commit as success with `duplicate: true` and do not create another record.
- Append the Git commit to `content` when it is not already present.
- Respect project permissions: the client can only list projects the API key's account can access, and `POST /projects/:id/updates` requires at least the `editor` project role. A `409 项目名称已存在，但当前账号没有该项目的访问权限` means the project exists but the account is not a member; ask the project owner to add the account instead of guessing.
- An account may be scoped to `projectScope: assigned`, in which case only projects it was explicitly added to are visible. Auto-creating a project still succeeds because the creator is added as that project's manager.
- An individual API key may additionally be limited to specific projects (`scope: assigned`). Then `GET /projects` and update submissions only work for those projects, even if the owning account can see more; the web UI at `/api-keys` shows and edits that range.
- Accept configured HTTP endpoints. Keep Bearer authentication for both HTTP and HTTPS.
- Report success only for a `201` response. Report the HTTP status and server error on failure without inventing a successful result.

## Commands

Check connectivity and authentication:

```bash
node <SKILL_DIR>/scripts/update-center.mjs health
node <SKILL_DIR>/scripts/update-center.mjs projects
```

Preview without creating or submitting data. Dry-run still sends authenticated read-only requests to resolve the project and check commit duplication:

```bash
node <SKILL_DIR>/scripts/update-center.mjs submit \
  --type docs --title '补充部署说明' --content '补充首次部署和升级步骤。' \
  --scope '部署文档' --dry-run
```

Submit structured input when shell quoting would be awkward:

```bash
node <SKILL_DIR>/scripts/update-center.mjs submit --input /path/to/update.json
```

Input JSON may contain `project`, `type`, `title`, `content`, `version`, `scope`, and `commit`. Never place credentials in this file.

## Guardrails

- Do not mechanically copy a full `DEV_LOG.md` entry or Git diff.
- Do not fabricate measurements, user impact, test results, or version numbers.
- Do not split one commit into repetitive records merely to cover multiple types; choose the most important user impact and mention secondary changes briefly.
- Do not submit secrets, credentials, private URLs, stack traces containing personal data, or sensitive customer information.
