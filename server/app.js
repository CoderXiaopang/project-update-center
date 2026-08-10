import express from 'express';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { db, initializeDatabase } from './db.js';
import { authenticate, createApiKeyValue, hashApiKey, publicUser, requireAdmin, signToken } from './auth.js';

const projectSchema = z.object({
  name: z.string().trim().min(1, '项目名称不能为空').max(80),
  description: z.string().trim().max(500).default(''),
  currentVersion: z.string().trim().max(30).default('v0.1.0'),
});
const projectPatchSchema = z.object({
  name: z.string().trim().min(1, '项目名称不能为空').max(80).optional(),
  description: z.string().trim().max(500).optional(),
  currentVersion: z.string().trim().max(30).optional(),
  status: z.enum(['active', 'archived']).optional(),
});
const updateSchema = z.object({
  type: z.enum(['feature', 'bugfix', 'improvement', 'ui', 'performance', 'docs', 'config', 'breaking', 'other']),
  title: z.string().trim().min(1, '更新标题不能为空').max(120),
  content: z.string().trim().max(3000).default(''),
  version: z.string().trim().max(30).optional().nullable(),
  affectedScope: z.string().trim().max(120).optional().nullable(),
});
const updatePatchSchema = z.object({
  type: z.enum(['feature', 'bugfix', 'improvement', 'ui', 'performance', 'docs', 'config', 'breaking', 'other']).optional(),
  title: z.string().trim().min(1, '更新标题不能为空').max(120).optional(),
  content: z.string().trim().max(3000).optional(),
  version: z.string().trim().max(30).optional().nullable(),
  affectedScope: z.string().trim().max(120).optional().nullable(),
});

function parse(schema, body, res) {
  const result = schema.safeParse(body);
  if (!result.success) {
    res.status(400).json({ error: result.error.issues[0]?.message || '请求参数错误' });
    return null;
  }
  return result.data;
}

function projectRow(row) {
  return { id: row.id, name: row.name, description: row.description, status: row.status, currentVersion: row.current_version, createdBy: row.created_by, createdAt: row.created_at, updatedAt: row.updated_at, updateCount: row.update_count ?? 0 };
}

function updateRow(row) {
  return { id: row.id, projectId: row.project_id, type: row.type, title: row.title, content: row.content, version: row.version, affectedScope: row.affected_scope, createdVia: row.created_via, createdAt: row.created_at, author: { id: row.created_by, name: row.author_name, email: row.author_email } };
}

function isNewerVersion(candidate, current) {
  const parts = (value) => String(value || '').match(/\d+/g)?.slice(0, 3).map(Number);
  const next = parts(candidate);
  const previous = parts(current);
  if (!next?.length || !previous?.length) return !current && Boolean(candidate);
  for (let index = 0; index < 3; index += 1) {
    const difference = (next[index] || 0) - (previous[index] || 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

export function createApp() {
  initializeDatabase();
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

  app.post('/api/auth/login', (req, res) => {
    const input = parse(z.object({ email: z.string().email('请输入有效邮箱'), password: z.string().min(1, '请输入密码') }), req.body, res);
    if (!input) return;
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(input.email.toLowerCase());
    if (!user || !bcrypt.compareSync(input.password, user.password_hash)) return res.status(401).json({ error: '邮箱或密码错误' });
    if (user.status !== 'active') return res.status(403).json({ error: '账号已停用' });
    res.json({ token: signToken(user), user: publicUser(user) });
  });
  app.get('/api/auth/me', authenticate, (req, res) => res.json({ user: publicUser(req.user) }));

  app.get('/api/users', authenticate, requireAdmin, (_req, res) => {
    const users = db.prepare('SELECT * FROM users ORDER BY created_at DESC').all().map(publicUser);
    res.json({ users });
  });
  app.post('/api/users', authenticate, requireAdmin, (req, res) => {
    const input = parse(z.object({ email: z.string().email(), name: z.string().trim().min(1).max(50), password: z.string().min(8, '密码至少 8 位'), role: z.enum(['admin', 'member']).default('member') }), req.body, res);
    if (!input) return;
    try {
      const result = db.prepare('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)').run(input.email.toLowerCase(), input.name, bcrypt.hashSync(input.password, 12), input.role);
      res.status(201).json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid)) });
    } catch (error) {
      if (String(error).includes('UNIQUE')) return res.status(409).json({ error: '该邮箱已存在' });
      throw error;
    }
  });
  app.patch('/api/users/:id', authenticate, requireAdmin, (req, res) => {
    const input = parse(z.object({ name: z.string().trim().min(1).max(50).optional(), role: z.enum(['admin', 'member']).optional(), status: z.enum(['active', 'disabled']).optional(), password: z.string().min(8).optional() }), req.body, res);
    if (!input) return;
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
    if (!user) return res.status(404).json({ error: '用户不存在' });
    if (user.id === req.user.id && input.status === 'disabled') return res.status(400).json({ error: '不能停用当前账号' });
    if (user.id === req.user.id && input.role && input.role !== 'admin') return res.status(400).json({ error: '不能降低当前管理员账号的权限' });
    db.prepare('UPDATE users SET name = ?, role = ?, status = ?, password_hash = ? WHERE id = ?').run(input.name ?? user.name, input.role ?? user.role, input.status ?? user.status, input.password ? bcrypt.hashSync(input.password, 12) : user.password_hash, user.id);
    res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)) });
  });

  app.get('/api/api-keys', authenticate, (req, res) => {
    const keys = db.prepare('SELECT id, name, prefix, last_used_at, created_at FROM api_keys WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC').all(req.user.id)
      .map((key) => ({ id: key.id, name: key.name, prefix: key.prefix, lastUsedAt: key.last_used_at, createdAt: key.created_at }));
    res.json({ keys });
  });
  app.post('/api/api-keys', authenticate, (req, res) => {
    const input = parse(z.object({ name: z.string().trim().min(1).max(50) }), req.body, res);
    if (!input) return;
    const value = createApiKeyValue();
    const result = db.prepare('INSERT INTO api_keys (user_id, name, prefix, key_hash) VALUES (?, ?, ?, ?)').run(req.user.id, input.name, value.slice(0, 11), hashApiKey(value));
    res.status(201).json({ key: { id: Number(result.lastInsertRowid), name: input.name, prefix: value.slice(0, 11), value } });
  });
  app.delete('/api/api-keys/:id', authenticate, (req, res) => {
    const result = db.prepare("UPDATE api_keys SET revoked_at = datetime('now') WHERE id = ? AND user_id = ? AND revoked_at IS NULL").run(req.params.id, req.user.id);
    if (!result.changes) return res.status(404).json({ error: 'API Key 不存在' });
    res.status(204).end();
  });

  app.get('/api/projects', authenticate, (_req, res) => {
    const rows = db.prepare(`SELECT projects.*, COUNT(updates.id) AS update_count FROM projects LEFT JOIN updates ON updates.project_id = projects.id GROUP BY projects.id ORDER BY projects.updated_at DESC`).all();
    res.json({ projects: rows.map(projectRow) });
  });
  app.post('/api/projects', authenticate, (req, res) => {
    const input = parse(projectSchema, req.body, res);
    if (!input) return;
    const result = db.prepare('INSERT INTO projects (name, description, current_version, created_by) VALUES (?, ?, ?, ?)').run(input.name, input.description, input.currentVersion, req.user.id);
    res.status(201).json({ project: projectRow(db.prepare('SELECT * FROM projects WHERE id = ?').get(result.lastInsertRowid)) });
  });
  app.get('/api/projects/:id', authenticate, (req, res) => {
    const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: '项目不存在' });
    res.json({ project: projectRow(row) });
  });
  app.patch('/api/projects/:id', authenticate, (req, res) => {
    const input = parse(projectPatchSchema, req.body, res);
    if (!input) return;
    const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: '项目不存在' });
    db.prepare("UPDATE projects SET name = ?, description = ?, current_version = ?, status = ?, updated_at = datetime('now') WHERE id = ?").run(input.name ?? row.name, input.description ?? row.description, input.currentVersion ?? row.current_version, input.status ?? row.status, row.id);
    res.json({ project: projectRow(db.prepare('SELECT * FROM projects WHERE id = ?').get(row.id)) });
  });
  app.delete('/api/projects/:id', authenticate, requireAdmin, (req, res) => {
    const result = db.prepare('DELETE FROM projects WHERE id = ?').run(req.params.id);
    if (!result.changes) return res.status(404).json({ error: '项目不存在' });
    res.status(204).end();
  });

  app.get('/api/projects/:id/updates', authenticate, (req, res) => {
    const project = db.prepare('SELECT id FROM projects WHERE id = ?').get(req.params.id);
    if (!project) return res.status(404).json({ error: '项目不存在' });
    const type = typeof req.query.type === 'string' ? req.query.type : null;
    const search = typeof req.query.search === 'string' ? `%${req.query.search}%` : null;
    const rows = db.prepare(`
      SELECT updates.*, users.name AS author_name, users.email AS author_email FROM updates
      JOIN users ON users.id = updates.created_by
      WHERE updates.project_id = @projectId
        AND (@type IS NULL OR updates.type = @type)
        AND (@search IS NULL OR updates.title LIKE @search OR updates.content LIKE @search OR updates.version LIKE @search)
      ORDER BY updates.created_at DESC, updates.id DESC LIMIT 500
    `).all({ projectId: req.params.id, type, search });
    res.json({ updates: rows.map(updateRow) });
  });
  app.post('/api/projects/:id/updates', authenticate, (req, res) => {
    const input = parse(updateSchema, req.body, res);
    if (!input) return;
    if (!db.prepare('SELECT id FROM projects WHERE id = ?').get(req.params.id)) return res.status(404).json({ error: '项目不存在' });
    const result = db.prepare(`INSERT INTO updates (project_id, type, title, content, version, affected_scope, created_by, created_via) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(req.params.id, input.type, input.title, input.content, input.version || null, input.affectedScope || null, req.user.id, req.authVia);
    const project = db.prepare('SELECT current_version FROM projects WHERE id = ?').get(req.params.id);
    const currentVersion = isNewerVersion(input.version, project.current_version) ? input.version : project.current_version;
    db.prepare("UPDATE projects SET current_version = ?, updated_at = datetime('now') WHERE id = ?").run(currentVersion, req.params.id);
    const row = db.prepare(`SELECT updates.*, users.name AS author_name, users.email AS author_email FROM updates JOIN users ON users.id = updates.created_by WHERE updates.id = ?`).get(result.lastInsertRowid);
    res.status(201).json({ update: updateRow(row) });
  });
  app.patch('/api/updates/:id', authenticate, (req, res) => {
    const input = parse(updatePatchSchema, req.body, res);
    if (!input) return;
    const row = db.prepare('SELECT * FROM updates WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: '更新记录不存在' });
    if (req.user.role !== 'admin' && row.created_by !== req.user.id) return res.status(403).json({ error: '只能修改自己的记录' });
    db.prepare('UPDATE updates SET type = ?, title = ?, content = ?, version = ?, affected_scope = ? WHERE id = ?').run(input.type ?? row.type, input.title ?? row.title, input.content ?? row.content, input.version === undefined ? row.version : input.version, input.affectedScope === undefined ? row.affected_scope : input.affectedScope, row.id);
    const updated = db.prepare(`SELECT updates.*, users.name AS author_name, users.email AS author_email FROM updates JOIN users ON users.id = updates.created_by WHERE updates.id = ?`).get(row.id);
    res.json({ update: updateRow(updated) });
  });
  app.delete('/api/updates/:id', authenticate, (req, res) => {
    const row = db.prepare('SELECT * FROM updates WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: '更新记录不存在' });
    if (req.user.role !== 'admin' && row.created_by !== req.user.id) return res.status(403).json({ error: '只能删除自己的记录' });
    db.prepare('DELETE FROM updates WHERE id = ?').run(row.id);
    res.status(204).end();
  });

  const dist = path.resolve('dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get('*splat', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use((error, _req, res, _next) => {
    console.error(error);
    res.status(500).json({ error: '服务器内部错误' });
  });
  return app;
}
