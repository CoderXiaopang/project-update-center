import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';

const dbPath = process.env.DATABASE_PATH || path.resolve('data/project-update-center.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function compareVersions(left, right) {
  const parts = (value) => String(value || '').match(/\d+/g)?.slice(0, 3).map(Number) || [];
  const leftParts = parts(left);
  const rightParts = parts(right);
  for (let index = 0; index < 3; index += 1) {
    const difference = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

function mergeDuplicateProjects() {
  const duplicateNames = db.prepare(`
    SELECT lower(trim(name)) AS normalized_name
    FROM projects
    GROUP BY lower(trim(name))
    HAVING COUNT(*) > 1
  `).all();

  const merge = db.transaction((normalizedName) => {
    const projects = db.prepare(`
      SELECT * FROM projects
      WHERE lower(trim(name)) = ?
      ORDER BY created_at, id
    `).all(normalizedName);
    const [canonical, ...duplicates] = projects;
    if (!canonical) return;

    for (const duplicate of duplicates) {
      db.prepare('UPDATE updates SET project_id = ? WHERE project_id = ?').run(canonical.id, duplicate.id);
      db.prepare('UPDATE todos SET project_id = ? WHERE project_id = ?').run(canonical.id, duplicate.id);
      db.prepare('DELETE FROM projects WHERE id = ?').run(duplicate.id);
    }

    const description = projects.find((project) => project.description.trim())?.description || '';
    const currentVersion = projects.reduce(
      (latest, project) => compareVersions(project.current_version, latest) > 0 ? project.current_version : latest,
      canonical.current_version,
    );
    const status = projects.some((project) => project.status === 'active') ? 'active' : 'archived';
    const updatedAt = projects.reduce(
      (latest, project) => project.updated_at > latest ? project.updated_at : latest,
      canonical.updated_at,
    );
    db.prepare(`
      UPDATE projects
      SET name = trim(name), description = ?, current_version = ?, status = ?, updated_at = ?
      WHERE id = ?
    `).run(description, currentVersion, status, updatedAt, canonical.id);
  });

  for (const { normalized_name: normalizedName } of duplicateNames) merge(normalizedName);
}

function ensureProjectColumns() {
  const columns = db.prepare('PRAGMA table_info(projects)').all().map((column) => column.name);
  if (!columns.includes('visibility')) {
    db.exec("ALTER TABLE projects ADD COLUMN visibility TEXT NOT NULL DEFAULT 'team' CHECK(visibility IN ('team', 'restricted'));");
  }
}

function ensureUserColumns() {
  const columns = db.prepare('PRAGMA table_info(users)').all().map((column) => column.name);
  if (!columns.includes('project_scope')) {
    db.exec("ALTER TABLE users ADD COLUMN project_scope TEXT NOT NULL DEFAULT 'all' CHECK(project_scope IN ('all', 'assigned'));");
  }
}

function ensureApiKeyColumns() {
  const columns = db.prepare('PRAGMA table_info(api_keys)').all().map((column) => column.name);
  if (!columns.includes('scope')) {
    db.exec("ALTER TABLE api_keys ADD COLUMN scope TEXT NOT NULL DEFAULT 'all' CHECK(scope IN ('all', 'assigned'));");
  }
}

export function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('admin', 'member')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'disabled')),
      project_scope TEXT NOT NULL DEFAULT 'all' CHECK(project_scope IN ('all', 'assigned')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      scope TEXT NOT NULL DEFAULT 'all' CHECK(scope IN ('all', 'assigned')),
      last_used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      revoked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS api_key_projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      api_key_id INTEGER NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(api_key_id, project_id)
    );

    CREATE INDEX IF NOT EXISTS idx_api_key_projects_key ON api_key_projects(api_key_id);

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived')),
      current_version TEXT NOT NULL DEFAULT 'v0.1.0',
      visibility TEXT NOT NULL DEFAULT 'team' CHECK(visibility IN ('team', 'restricted')),
      created_by INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS project_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'viewer' CHECK(role IN ('viewer', 'editor', 'manager')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(project_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('feature', 'bugfix', 'improvement', 'ui', 'performance', 'docs', 'config', 'breaking', 'other')),
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      version TEXT,
      affected_scope TEXT,
      created_by INTEGER NOT NULL REFERENCES users(id),
      created_via TEXT NOT NULL DEFAULT 'web' CHECK(created_via IN ('web', 'api')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS todos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo' CHECK(status IN ('todo', 'in_progress', 'done')),
      priority TEXT NOT NULL DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high', 'urgent')),
      due_date TEXT,
      assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_by INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_updates_project_created ON updates(project_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_updates_type ON updates(type);
    CREATE INDEX IF NOT EXISTS idx_todos_project_status ON todos(project_id, status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_todos_assignee ON todos(assignee_id);
    CREATE INDEX IF NOT EXISTS idx_project_members_user ON project_members(user_id);
  `);

  ensureProjectColumns();
  ensureUserColumns();
  ensureApiKeyColumns();
  mergeDuplicateProjects();
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_name_unique ON projects(lower(trim(name)));');
  db.exec(`
    INSERT OR IGNORE INTO project_members (project_id, user_id, role)
    SELECT id, created_by, 'manager' FROM projects;
  `);

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@example.com').toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
  if (!existing) {
    const password = process.env.ADMIN_PASSWORD || 'admin123456';
    db.prepare(`INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, 'admin')`)
      .run(adminEmail, process.env.ADMIN_NAME || '系统管理员', bcrypt.hashSync(password, 12));
  }
}

export function resetDatabaseForTests() {
  db.exec('DELETE FROM todos; DELETE FROM updates; DELETE FROM project_members; DELETE FROM api_key_projects; DELETE FROM projects; DELETE FROM api_keys; DELETE FROM users;');
}
