import express from 'express';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { db, initializeDatabase } from './db.js';
import { authenticate, createApiKeyValue, hashApiKey, publicUser, requireAdmin, signToken } from './auth.js';
import {
  PROJECT_ROLES,
  PROJECT_VISIBILITIES,
  apiKeyProjects,
  ensureRowProjectAccess,
  findProjectMember,
  listProjectMembers,
  projectAccess,
  projectMemberRow,
  requestProjectRole,
  requireProject,
} from './permissions.js';

const visibilitySchema = z.enum(PROJECT_VISIBILITIES);
const projectSchema = z.object({
  name: z.string().trim().min(1, '项目名称不能为空').max(80),
  description: z.string().trim().max(500).default(''),
  currentVersion: z.string().trim().max(30).default('v0.1.0'),
  visibility: visibilitySchema.default('team'),
});
const projectPatchSchema = z.object({
  name: z.string().trim().min(1, '项目名称不能为空').max(80).optional(),
  description: z.string().trim().max(500).optional(),
  currentVersion: z.string().trim().max(30).optional(),
  status: z.enum(['active', 'archived']).optional(),
  visibility: visibilitySchema.optional(),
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
const updateQuerySchema = z.object({
  type: z.enum(['feature', 'bugfix', 'improvement', 'ui', 'performance', 'docs', 'config', 'breaking', 'other']).optional(),
  search: z.string().trim().max(120).optional(),
  createdFrom: z.string().datetime({ offset: true }).optional(),
  createdBefore: z.string().datetime({ offset: true }).optional(),
});
const apiKeySchema = z.object({
  name: z.string().trim().min(1).max(50),
  scope: z.enum(['all', 'assigned']).default('all'),
  projectIds: z.array(z.number().int().positive()).max(200).optional(),
});
const apiKeyPatchSchema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  scope: z.enum(['all', 'assigned']).optional(),
  projectIds: z.array(z.number().int().positive()).max(200).optional(),
});
const todoStatus = z.enum(['todo', 'in_progress', 'done']);
const todoPriority = z.enum(['low', 'medium', 'high', 'urgent']);
const todoDate = z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '截止日期格式应为 YYYY-MM-DD')]).optional().nullable();
const todoSchema = z.object({
  title: z.string().trim().min(1, '待办标题不能为空').max(120),
  description: z.string().trim().max(1000).default(''),
  status: todoStatus.default('todo'),
  priority: todoPriority.default('medium'),
  dueDate: todoDate,
  assigneeId: z.number().int().positive().optional().nullable(),
});
const todoPatchSchema = z.object({
  title: z.string().trim().min(1, '待办标题不能为空').max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  status: todoStatus.optional(),
  priority: todoPriority.optional(),
  dueDate: todoDate,
  assigneeId: z.number().int().positive().optional().nullable(),
});

function parse(schema, body, res) {
  const result = schema.safeParse(body);
  if (!result.success) {
    res.status(400).json({ error: result.error.issues[0]?.message || '请求参数错误' });
    return null;
  }
  return result.data;
}

function isProjectNameConflict(error) {
  return error?.code === 'SQLITE_CONSTRAINT_UNIQUE'
    && String(error.message).includes('idx_projects_name_unique');
}

function projectRow(row, myRole = null) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status,
    visibility: row.visibility || 'team',
    currentVersion: row.current_version,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    updateCount: row.update_count ?? 0,
    openTodoCount: row.open_todo_count ?? 0,
    memberCount: row.member_count ?? 0,
    myRole,
  };
}

function updateRow(row) {
  return { id: row.id, projectId: row.project_id, type: row.type, title: row.title, content: row.content, version: row.version, affectedScope: row.affected_scope, createdVia: row.created_via, createdAt: row.created_at, author: { id: row.created_by, name: row.author_name, email: row.author_email } };
}

function todoRow(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    dueDate: row.due_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    creator: { id: row.created_by, name: row.creator_name, email: row.creator_email },
    assignee: row.assignee_id ? { id: row.assignee_id, name: row.assignee_name, email: row.assignee_email } : null,
  };
}

const todoSelect = `
  SELECT todos.*, creator.name AS creator_name, creator.email AS creator_email,
    assignee.name AS assignee_name, assignee.email AS assignee_email
  FROM todos
  JOIN users AS creator ON creator.id = todos.created_by
  LEFT JOIN users AS assignee ON assignee.id = todos.assignee_id
`;

function validAssignee(id) {
  return id == null || Boolean(db.prepare("SELECT id FROM users WHERE id = ? AND status = 'active'").get(id));
}

function resolveKeyProjects(req, res, scope, projectIds) {
  if (scope !== 'assigned') return { projectIds: [] };
  const ids = [...new Set((projectIds || []).map(Number))];
  if (!ids.length) {
    res.status(400).json({ error: '限定项目的 API Key 至少需要选择一个项目' });
    return null;
  }
  for (const id of ids) {
    const { project, role } = projectAccess(req, id);
    if (!project) {
      res.status(400).json({ error: `项目 ${id} 不存在` });
      return null;
    }
    if (!role) {
      res.status(400).json({ error: `没有项目「${project.name}」的访问权限` });
      return null;
    }
  }
  return { projectIds: ids };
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
  app.get('/api/team-members', authenticate, (_req, res) => {
    const members = db.prepare("SELECT id, name, email FROM users WHERE status = 'active' ORDER BY name COLLATE NOCASE, id").all();
    res.json({ members });
  });
  app.post('/api/users', authenticate, requireAdmin, (req, res) => {
    const input = parse(z.object({ email: z.string().email(), name: z.string().trim().min(1).max(50), password: z.string().min(8, '密码至少 8 位'), role: z.enum(['admin', 'member']).default('member'), projectScope: z.enum(['all', 'assigned']).default('assigned') }), req.body, res);
    if (!input) return;
    try {
      const result = db.prepare('INSERT INTO users (email, name, password_hash, role, project_scope) VALUES (?, ?, ?, ?, ?)').run(input.email.toLowerCase(), input.name, bcrypt.hashSync(input.password, 12), input.role, input.projectScope);
      res.status(201).json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid)) });
    } catch (error) {
      if (String(error).includes('UNIQUE')) return res.status(409).json({ error: '该邮箱已存在' });
      throw error;
    }
  });
  app.patch('/api/users/:id', authenticate, requireAdmin, (req, res) => {
    const input = parse(z.object({ name: z.string().trim().min(1).max(50).optional(), role: z.enum(['admin', 'member']).optional(), status: z.enum(['active', 'disabled']).optional(), password: z.string().min(8).optional(), projectScope: z.enum(['all', 'assigned']).optional() }), req.body, res);
    if (!input) return;
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
    if (!user) return res.status(404).json({ error: '用户不存在' });
    if (user.id === req.user.id && input.status === 'disabled') return res.status(400).json({ error: '不能停用当前账号' });
    if (user.id === req.user.id && input.role && input.role !== 'admin') return res.status(400).json({ error: '不能降低当前管理员账号的权限' });
    db.prepare('UPDATE users SET name = ?, role = ?, status = ?, password_hash = ?, project_scope = ? WHERE id = ?').run(input.name ?? user.name, input.role ?? user.role, input.status ?? user.status, input.password ? bcrypt.hashSync(input.password, 12) : user.password_hash, input.projectScope ?? user.project_scope, user.id);
    res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)) });
  });

  app.get('/api/api-keys', authenticate, (req, res) => {
    const keys = db.prepare('SELECT id, name, prefix, scope, last_used_at, created_at FROM api_keys WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC').all(req.user.id)
      .map((key) => ({ id: key.id, name: key.name, prefix: key.prefix, scope: key.scope, projects: apiKeyProjects(key.id), lastUsedAt: key.last_used_at, createdAt: key.created_at }));
    res.json({ keys });
  });
  app.post('/api/api-keys', authenticate, (req, res) => {
    const input = parse(apiKeySchema, req.body, res);
    if (!input) return;
    const targets = resolveKeyProjects(req, res, input.scope, input.projectIds);
    if (!targets) return;
    const value = createApiKeyValue();
    const keyId = db.transaction(() => {
      const result = db.prepare('INSERT INTO api_keys (user_id, name, prefix, key_hash, scope) VALUES (?, ?, ?, ?, ?)').run(req.user.id, input.name, value.slice(0, 11), hashApiKey(value), input.scope);
      const inserted = Number(result.lastInsertRowid);
      for (const projectId of targets.projectIds) db.prepare('INSERT INTO api_key_projects (api_key_id, project_id) VALUES (?, ?)').run(inserted, projectId);
      return inserted;
    })();
    res.status(201).json({ key: { id: keyId, name: input.name, prefix: value.slice(0, 11), scope: input.scope, projects: apiKeyProjects(keyId), value } });
  });
  app.patch('/api/api-keys/:id', authenticate, (req, res) => {
    const input = parse(apiKeyPatchSchema, req.body, res);
    if (!input) return;
    const key = db.prepare('SELECT * FROM api_keys WHERE id = ? AND user_id = ? AND revoked_at IS NULL').get(req.params.id, req.user.id);
    if (!key) return res.status(404).json({ error: 'API Key 不存在' });
    const scope = input.scope || key.scope;
    const targets = resolveKeyProjects(req, res, scope, input.projectIds === undefined ? apiKeyProjects(key.id).map((item) => item.id) : input.projectIds);
    if (!targets) return;
    db.transaction(() => {
      db.prepare('UPDATE api_keys SET name = ?, scope = ? WHERE id = ?').run(input.name ?? key.name, scope, key.id);
      db.prepare('DELETE FROM api_key_projects WHERE api_key_id = ?').run(key.id);
      for (const projectId of targets.projectIds) db.prepare('INSERT INTO api_key_projects (api_key_id, project_id) VALUES (?, ?)').run(key.id, projectId);
    })();
    res.json({ key: { id: key.id, name: input.name ?? key.name, prefix: key.prefix, scope, projects: apiKeyProjects(key.id), lastUsedAt: key.last_used_at, createdAt: key.created_at } });
  });
  app.delete('/api/api-keys/:id', authenticate, (req, res) => {
    const result = db.prepare("UPDATE api_keys SET revoked_at = datetime('now') WHERE id = ? AND user_id = ? AND revoked_at IS NULL").run(req.params.id, req.user.id);
    if (!result.changes) return res.status(404).json({ error: 'API Key 不存在' });
    res.status(204).end();
  });

  app.get('/api/projects', authenticate, (req, res) => {
    const rows = db.prepare(`
      SELECT projects.*,
        (SELECT COUNT(*) FROM updates WHERE updates.project_id = projects.id) AS update_count,
        (SELECT COUNT(*) FROM todos WHERE todos.project_id = projects.id AND todos.status != 'done') AS open_todo_count,
        (SELECT COUNT(*) FROM project_members WHERE project_members.project_id = projects.id) AS member_count
      FROM projects ORDER BY projects.updated_at DESC
    `).all();
    const projects = rows
      .map((row) => ({ row, role: requestProjectRole(req, row) }))
      .filter((entry) => entry.role)
      .map((entry) => projectRow(entry.row, entry.role));
    res.json({ projects });
  });
  app.post('/api/projects', authenticate, (req, res) => {
    const input = parse(projectSchema, req.body, res);
    if (!input) return;
    try {
      const projectId = db.transaction(() => {
        const result = db.prepare('INSERT INTO projects (name, description, current_version, visibility, created_by) VALUES (?, ?, ?, ?, ?)').run(input.name, input.description, input.currentVersion, input.visibility, req.user.id);
        db.prepare("INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, 'manager')").run(result.lastInsertRowid, req.user.id);
        return Number(result.lastInsertRowid);
      })();
      const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
      res.status(201).json({ project: projectRow(row, 'manager') });
    } catch (error) {
      if (isProjectNameConflict(error)) {
        const existing = db.prepare('SELECT * FROM projects WHERE lower(trim(name)) = lower(trim(?))').get(input.name);
        if (existing && !requestProjectRole(req, existing)) {
          return res.status(409).json({ error: '项目名称已存在，但当前账号没有该项目的访问权限' });
        }
        return res.status(409).json({ error: '项目名称已存在' });
      }
      throw error;
    }
  });
  app.get('/api/projects/:id', authenticate, requireProject('view'), (req, res) => {
    res.json({ project: projectRow(req.project, req.projectRole) });
  });
  app.patch('/api/projects/:id', authenticate, requireProject('manager'), (req, res) => {
    const input = parse(projectPatchSchema, req.body, res);
    if (!input) return;
    const row = req.project;
    try {
      db.prepare("UPDATE projects SET name = ?, description = ?, current_version = ?, status = ?, visibility = ?, updated_at = datetime('now') WHERE id = ?").run(input.name ?? row.name, input.description ?? row.description, input.currentVersion ?? row.current_version, input.status ?? row.status, input.visibility ?? row.visibility, row.id);
    } catch (error) {
      if (isProjectNameConflict(error)) return res.status(409).json({ error: '项目名称已存在' });
      throw error;
    }
    const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(row.id);
    res.json({ project: projectRow(updated, req.projectRole) });
  });
  app.delete('/api/projects/:id', authenticate, requireProject('manager'), (req, res) => {
    db.prepare('DELETE FROM projects WHERE id = ?').run(req.project.id);
    res.status(204).end();
  });

  app.get('/api/projects/:id/members', authenticate, requireProject('view'), (req, res) => {
    res.json({ members: listProjectMembers(req.project.id), visibility: req.project.visibility, myRole: req.projectRole });
  });
  app.post('/api/projects/:id/members', authenticate, requireProject('manager'), (req, res) => {
    const input = parse(z.object({ userId: z.number().int().positive(), role: z.enum(PROJECT_ROLES).default('viewer') }), req.body, res);
    if (!input) return;
    const user = db.prepare('SELECT id, status FROM users WHERE id = ?').get(input.userId);
    if (!user) return res.status(404).json({ error: '用户不存在' });
    if (user.status !== 'active') return res.status(400).json({ error: '该用户已停用，不能加入项目' });
    if (input.userId === req.project.created_by && input.role !== 'manager') {
      return res.status(400).json({ error: '项目创建人必须保留项目管理员角色' });
    }
    const existing = findProjectMember(req.project.id, input.userId);
    if (existing) {
      db.prepare('UPDATE project_members SET role = ? WHERE id = ?').run(input.role, existing.id);
      return res.json({ member: projectMemberRow(findProjectMember(req.project.id, input.userId)) });
    }
    db.prepare('INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, ?)').run(req.project.id, input.userId, input.role);
    res.status(201).json({ member: projectMemberRow(findProjectMember(req.project.id, input.userId)) });
  });
  app.patch('/api/projects/:id/members/:userId', authenticate, requireProject('manager'), (req, res) => {
    const input = parse(z.object({ role: z.enum(PROJECT_ROLES) }), req.body, res);
    if (!input) return;
    const userId = Number(req.params.userId);
    const member = findProjectMember(req.project.id, userId);
    if (!member) return res.status(404).json({ error: '该用户不是项目成员' });
    if (userId === req.project.created_by && input.role !== 'manager') {
      return res.status(400).json({ error: '项目创建人必须保留项目管理员角色' });
    }
    db.prepare('UPDATE project_members SET role = ? WHERE id = ?').run(input.role, member.id);
    res.json({ member: projectMemberRow(findProjectMember(req.project.id, userId)) });
  });
  app.delete('/api/projects/:id/members/:userId', authenticate, requireProject('manager'), (req, res) => {
    const userId = Number(req.params.userId);
    if (userId === req.project.created_by) return res.status(400).json({ error: '不能移除项目创建人' });
    const result = db.prepare('DELETE FROM project_members WHERE project_id = ? AND user_id = ?').run(req.project.id, userId);
    if (!result.changes) return res.status(404).json({ error: '该用户不是项目成员' });
    res.status(204).end();
  });

  app.get('/api/projects/:id/todos', authenticate, requireProject('view'), (req, res) => {
    const query = parse(z.object({
      status: todoStatus.optional(),
      priority: todoPriority.optional(),
      search: z.string().trim().max(120).optional(),
    }), req.query, res);
    if (!query) return;
    const rows = db.prepare(`${todoSelect}
      WHERE todos.project_id = @projectId
        AND (@status IS NULL OR todos.status = @status)
        AND (@priority IS NULL OR todos.priority = @priority)
        AND (@search IS NULL OR todos.title LIKE @search OR todos.description LIKE @search)
      ORDER BY CASE todos.status WHEN 'in_progress' THEN 0 WHEN 'todo' THEN 1 ELSE 2 END,
        CASE todos.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
        CASE WHEN todos.due_date IS NULL THEN 1 ELSE 0 END, todos.due_date, todos.updated_at DESC, todos.id DESC
      LIMIT 500
    `).all({
      projectId: req.params.id,
      status: query.status || null,
      priority: query.priority || null,
      search: query.search ? `%${query.search}%` : null,
    });
    res.json({ todos: rows.map(todoRow) });
  });
  app.post('/api/projects/:id/todos', authenticate, requireProject('editor'), (req, res) => {
    const input = parse(todoSchema, req.body, res);
    if (!input) return;
    if (!validAssignee(input.assigneeId)) return res.status(400).json({ error: '负责人不存在或已停用' });
    const result = db.prepare(`
      INSERT INTO todos (project_id, title, description, status, priority, due_date, assignee_id, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(req.project.id, input.title, input.description, input.status, input.priority, input.dueDate || null, input.assigneeId || null, req.user.id);
    db.prepare("UPDATE projects SET updated_at = datetime('now') WHERE id = ?").run(req.project.id);
    const row = db.prepare(`${todoSelect} WHERE todos.id = ?`).get(result.lastInsertRowid);
    res.status(201).json({ todo: todoRow(row) });
  });
  app.patch('/api/todos/:id', authenticate, (req, res) => {
    const input = parse(todoPatchSchema, req.body, res);
    if (!input) return;
    const row = db.prepare('SELECT * FROM todos WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: '待办不存在' });
    if (!ensureRowProjectAccess(req, res, row.project_id, 'edit')) return;
    if (!validAssignee(input.assigneeId)) return res.status(400).json({ error: '负责人不存在或已停用' });
    db.prepare(`
      UPDATE todos SET title = ?, description = ?, status = ?, priority = ?, due_date = ?, assignee_id = ?, updated_at = datetime('now') WHERE id = ?
    `).run(
      input.title ?? row.title,
      input.description ?? row.description,
      input.status ?? row.status,
      input.priority ?? row.priority,
      input.dueDate === undefined ? row.due_date : input.dueDate || null,
      input.assigneeId === undefined ? row.assignee_id : input.assigneeId,
      row.id,
    );
    db.prepare("UPDATE projects SET updated_at = datetime('now') WHERE id = ?").run(row.project_id);
    res.json({ todo: todoRow(db.prepare(`${todoSelect} WHERE todos.id = ?`).get(row.id)) });
  });
  app.delete('/api/todos/:id', authenticate, (req, res) => {
    const row = db.prepare('SELECT * FROM todos WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: '待办不存在' });
    const access = ensureRowProjectAccess(req, res, row.project_id, 'edit');
    if (!access) return;
    if (access.role !== 'manager' && row.created_by !== req.user.id) return res.status(403).json({ error: '只能删除自己创建的待办' });
    db.prepare('DELETE FROM todos WHERE id = ?').run(row.id);
    db.prepare("UPDATE projects SET updated_at = datetime('now') WHERE id = ?").run(row.project_id);
    res.status(204).end();
  });

  app.get('/api/projects/:id/updates', authenticate, requireProject('view'), (req, res) => {
    const query = parse(updateQuerySchema, req.query, res);
    if (!query) return;
    if (query.createdFrom && query.createdBefore && new Date(query.createdFrom) >= new Date(query.createdBefore)) return res.status(400).json({ error: '开始日期必须早于结束日期' });
    const rows = db.prepare(`
      SELECT updates.*, users.name AS author_name, users.email AS author_email FROM updates
      JOIN users ON users.id = updates.created_by
      WHERE updates.project_id = @projectId
        AND (@type IS NULL OR updates.type = @type)
        AND (@search IS NULL OR updates.title LIKE @search OR updates.content LIKE @search OR updates.version LIKE @search)
        AND (@createdFrom IS NULL OR updates.created_at >= datetime(@createdFrom))
        AND (@createdBefore IS NULL OR updates.created_at < datetime(@createdBefore))
      ORDER BY updates.created_at DESC, updates.id DESC LIMIT 500
    `).all({
      projectId: req.params.id,
      type: query.type || null,
      search: query.search ? `%${query.search}%` : null,
      createdFrom: query.createdFrom || null,
      createdBefore: query.createdBefore || null,
    });
    res.json({ updates: rows.map(updateRow) });
  });
  app.post('/api/projects/:id/updates', authenticate, requireProject('editor'), (req, res) => {
    const input = parse(updateSchema, req.body, res);
    if (!input) return;
    const result = db.prepare(`INSERT INTO updates (project_id, type, title, content, version, affected_scope, created_by, created_via) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(req.project.id, input.type, input.title, input.content, input.version || null, input.affectedScope || null, req.user.id, req.authVia);
    const currentVersion = isNewerVersion(input.version, req.project.current_version) ? input.version : req.project.current_version;
    db.prepare("UPDATE projects SET current_version = ?, updated_at = datetime('now') WHERE id = ?").run(currentVersion, req.project.id);
    const row = db.prepare(`SELECT updates.*, users.name AS author_name, users.email AS author_email FROM updates JOIN users ON users.id = updates.created_by WHERE updates.id = ?`).get(result.lastInsertRowid);
    res.status(201).json({ update: updateRow(row) });
  });
  app.patch('/api/updates/:id', authenticate, (req, res) => {
    const input = parse(updatePatchSchema, req.body, res);
    if (!input) return;
    const row = db.prepare('SELECT * FROM updates WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: '更新记录不存在' });
    const access = ensureRowProjectAccess(req, res, row.project_id, 'edit');
    if (!access) return;
    if (access.role !== 'manager' && row.created_by !== req.user.id) return res.status(403).json({ error: '只能修改自己的记录' });
    db.prepare('UPDATE updates SET type = ?, title = ?, content = ?, version = ?, affected_scope = ? WHERE id = ?').run(input.type ?? row.type, input.title ?? row.title, input.content ?? row.content, input.version === undefined ? row.version : input.version, input.affectedScope === undefined ? row.affected_scope : input.affectedScope, row.id);
    const updated = db.prepare(`SELECT updates.*, users.name AS author_name, users.email AS author_email FROM updates JOIN users ON users.id = updates.created_by WHERE updates.id = ?`).get(row.id);
    res.json({ update: updateRow(updated) });
  });
  app.delete('/api/updates/:id', authenticate, (req, res) => {
    const row = db.prepare('SELECT * FROM updates WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: '更新记录不存在' });
    const access = ensureRowProjectAccess(req, res, row.project_id, 'edit');
    if (!access) return;
    if (access.role !== 'manager' && row.created_by !== req.user.id) return res.status(403).json({ error: '只能删除自己的记录' });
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
