import { db } from './db.js';

export const PROJECT_ROLES = ['viewer', 'editor', 'manager'];
export const PROJECT_VISIBILITIES = ['team', 'restricted'];

const ROLE_LEVEL = { viewer: 1, editor: 2, manager: 3 };
const ACCESS_DENIED = '没有该项目的访问权限';
const READ_ONLY = '只读成员不能执行该操作';

export function projectMemberRow(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    userId: row.user_id,
    role: row.role,
    createdAt: row.created_at,
    user: { id: row.user_id, name: row.user_name, email: row.user_email, status: row.user_status },
  };
}

export function effectiveProjectRole(user, project) {
  if (!user || !project) return null;
  if (user.role === 'admin') return 'manager';
  const member = db.prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?').get(project.id, user.id);
  if (member) return member.role;
  if (user.project_scope === 'assigned') return null;
  return project.visibility === 'team' ? 'editor' : null;
}

export function hasProjectRole(user, project, minimum) {
  const role = effectiveProjectRole(user, project);
  return Boolean(role) && ROLE_LEVEL[role] >= ROLE_LEVEL[minimum];
}

export function apiKeyProjectAllowed(req, projectId) {
  if (!req?.apiKey) return true;
  if (req.apiKey.scope !== 'assigned') return true;
  return Boolean(db.prepare('SELECT 1 AS allowed FROM api_key_projects WHERE api_key_id = ? AND project_id = ?').get(req.apiKey.id, projectId));
}

export function apiKeyProjects(apiKeyId) {
  return db.prepare(`
    SELECT projects.id, projects.name, projects.visibility
    FROM api_key_projects
    JOIN projects ON projects.id = api_key_projects.project_id
    WHERE api_key_projects.api_key_id = ?
    ORDER BY projects.name COLLATE NOCASE
  `).all(apiKeyId);
}

export function requestProjectRole(req, project) {
  const role = effectiveProjectRole(req.user, project);
  if (!role) return null;
  if (!apiKeyProjectAllowed(req, project.id)) return null;
  return role;
}

export function projectAccess(req, projectId) {
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
  return { project: project || null, role: project ? requestProjectRole(req, project) : null };
}

export function projectMemberCount(projectId) {
  return db.prepare('SELECT COUNT(*) AS total FROM project_members WHERE project_id = ?').get(projectId).total;
}

export function findProjectMember(projectId, userId) {
  return db.prepare(`
    SELECT project_members.*, users.name AS user_name, users.email AS user_email, users.status AS user_status
    FROM project_members
    JOIN users ON users.id = project_members.user_id
    WHERE project_members.project_id = ? AND project_members.user_id = ?
  `).get(projectId, userId);
}

export function listProjectMembers(projectId) {
  return db.prepare(`
    SELECT project_members.*, users.name AS user_name, users.email AS user_email, users.status AS user_status
    FROM project_members
    JOIN users ON users.id = project_members.user_id
    WHERE project_members.project_id = ?
    ORDER BY CASE project_members.role WHEN 'manager' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END,
      users.name COLLATE NOCASE, project_members.id
  `).all(projectId).map(projectMemberRow);
}

export function requireProject(minimum) {
  return (req, res, next) => {
    const { project, role } = projectAccess(req, req.params.id);
    if (!project) return res.status(404).json({ error: '项目不存在' });
    if (!role) return res.status(403).json({ error: ACCESS_DENIED });
    if (ROLE_LEVEL[role] < ROLE_LEVEL[minimum]) return res.status(403).json({ error: READ_ONLY });
    req.project = project;
    req.projectRole = role;
    next();
  };
}

export function ensureRowProjectAccess(req, res, projectId, minimum) {
  const { project, role } = projectAccess(req, projectId);
  if (!project) {
    res.status(404).json({ error: '所属项目不存在' });
    return null;
  }
  if (!role) {
    res.status(403).json({ error: ACCESS_DENIED });
    return null;
  }
  if (ROLE_LEVEL[role] < ROLE_LEVEL[minimum]) {
    res.status(403).json({ error: READ_ONLY });
    return null;
  }
  return { project, role };
}
