import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'project-update-center-'));
process.env.DATABASE_PATH = path.join(testDir, 'test.db');
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'test-password';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough';

let app;
let db;
let initializeDatabase;
before(async () => {
  ({ db, initializeDatabase } = await import('../server/db.js'));
  const module = await import('../server/app.js');
  app = module.createApp();
});
after(() => { db.close(); fs.rmSync(testDir, { recursive: true, force: true }); });

describe('项目更新中心 API', { concurrency: false }, () => {
  let token;
  let adminId;
  let projectId;
  let apiKey;
  let updateId;
  let memberToken;
  let memberId;
  let todoId;

  test('管理员可以登录', async () => {
    const response = await request(app).post('/api/auth/login').send({ email: 'admin@test.local', password: 'test-password' });
    assert.equal(response.status, 200);
    assert.equal(response.body.user.role, 'admin');
    token = response.body.token;
    adminId = response.body.user.id;
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    assert.equal(me.status, 200);
    assert.equal(me.body.user.id, adminId);
  });

  test('可以创建项目', async () => {
    const response = await request(app).post('/api/projects').set('Authorization', `Bearer ${token}`).send({ name: '测试项目', description: '接口测试', currentVersion: 'v1.0.0' });
    assert.equal(response.status, 201);
    assert.equal(response.body.project.name, '测试项目');
    projectId = response.body.project.id;
  });

  test('项目名称不允许忽略空格和大小写后重复', async () => {
    const first = await request(app).post('/api/projects').set('Authorization', `Bearer ${token}`).send({ name: 'Agent Project' });
    const duplicate = await request(app).post('/api/projects').set('Authorization', `Bearer ${token}`).send({ name: '  agent project  ' });
    const renamed = await request(app).patch(`/api/projects/${projectId}`).set('Authorization', `Bearer ${token}`).send({ name: 'AGENT PROJECT' });
    assert.equal(first.status, 201);
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.error, '项目名称已存在');
    assert.equal(renamed.status, 409);
    assert.equal(renamed.body.error, '项目名称已存在');
  });

  test('启动迁移会合并历史同名项目及其关联数据', () => {
    db.exec('DROP INDEX idx_projects_name_unique;');
    const first = db.prepare("INSERT INTO projects (name, description, current_version, created_by) VALUES ('历史项目', '保留说明', 'v1.0.0', ?)").run(adminId);
    const second = db.prepare("INSERT INTO projects (name, description, current_version, created_by) VALUES (' 历史项目 ', '', 'v1.2.0', ?)").run(adminId);
    db.prepare("INSERT INTO updates (project_id, type, title, created_by) VALUES (?, 'feature', '待合并更新', ?)").run(second.lastInsertRowid, adminId);
    db.prepare("INSERT INTO todos (project_id, title, created_by) VALUES (?, '待合并任务', ?)").run(second.lastInsertRowid, adminId);

    initializeDatabase();

    const projects = db.prepare("SELECT * FROM projects WHERE lower(trim(name)) = '历史项目'").all();
    assert.equal(projects.length, 1);
    assert.equal(projects[0].id, Number(first.lastInsertRowid));
    assert.equal(projects[0].current_version, 'v1.2.0');
    assert.equal(db.prepare('SELECT project_id FROM updates WHERE title = ?').get('待合并更新').project_id, projects[0].id);
    assert.equal(db.prepare('SELECT project_id FROM todos WHERE title = ?').get('待合并任务').project_id, projects[0].id);
    assert.throws(() => db.prepare("INSERT INTO projects (name, created_by) VALUES ('历史项目', ?)").run(adminId), /UNIQUE/);
  });

  test('可以创建 API Key', async () => {
    const response = await request(app).post('/api/api-keys').set('Authorization', `Bearer ${token}`).send({ name: '自动化测试' });
    assert.equal(response.status, 201);
    assert.match(response.body.key.value, /^yd_/);
    apiKey = response.body.key.value;
  });

  test('可以使用 API Key 提交并查询更新', async () => {
    const created = await request(app).post(`/api/projects/${projectId}/updates`).set('Authorization', `Bearer ${apiKey}`).send({ type: 'feature', title: '新增测试能力', content: '验证 API Key 调用', version: 'v1.1.0', affectedScope: '测试' });
    assert.equal(created.status, 201);
    assert.equal(created.body.update.createdVia, 'api');
    updateId = created.body.update.id;
    const list = await request(app).get(`/api/projects/${projectId}/updates?type=feature`).set('Authorization', `Bearer ${token}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.updates.length, 1);
    assert.equal(list.body.updates[0].title, '新增测试能力');
    const project = await request(app).get(`/api/projects/${projectId}`).set('Authorization', `Bearer ${token}`);
    assert.equal(project.body.project.currentVersion, 'v1.1.0');
  });

  test('补录旧版本不会降低项目当前版本', async () => {
    const response = await request(app).post(`/api/projects/${projectId}/updates`).set('Authorization', `Bearer ${token}`).send({ type: 'bugfix', title: '补录旧版本修复', version: 'v0.9.0' });
    assert.equal(response.status, 201);
    const project = await request(app).get(`/api/projects/${projectId}`).set('Authorization', `Bearer ${token}`);
    assert.equal(project.body.project.currentVersion, 'v1.1.0');
  });

  test('可以按完整类型和日期范围筛选更新记录', async () => {
    const created = await request(app).post(`/api/projects/${projectId}/updates`).set('Authorization', `Bearer ${token}`).send({ type: 'config', title: '调整测试环境配置' });
    assert.equal(created.status, 201);
    db.prepare("UPDATE updates SET created_at = '2026-08-01 12:00:00' WHERE id = ?").run(created.body.update.id);

    const matched = await request(app).get(`/api/projects/${projectId}/updates?type=config&createdFrom=2026-08-01T00%3A00%3A00.000Z&createdBefore=2026-08-02T00%3A00%3A00.000Z`).set('Authorization', `Bearer ${token}`);
    assert.equal(matched.status, 200);
    assert.equal(matched.body.updates.length, 1);
    assert.equal(matched.body.updates[0].type, 'config');

    const outside = await request(app).get(`/api/projects/${projectId}/updates?createdFrom=2026-08-02T00%3A00%3A00.000Z`).set('Authorization', `Bearer ${token}`);
    assert.equal(outside.status, 200);
    assert.equal(outside.body.updates.some((item) => item.id === created.body.update.id), false);

    const invalid = await request(app).get(`/api/projects/${projectId}/updates?createdFrom=2026-08-02T00%3A00%3A00.000Z&createdBefore=2026-08-01T00%3A00%3A00.000Z`).set('Authorization', `Bearer ${token}`);
    assert.equal(invalid.status, 400);
  });

  test('局部更新项目不会清空未提交的字段', async () => {
    const patched = await request(app).patch(`/api/projects/${projectId}`).set('Authorization', `Bearer ${token}`).send({ currentVersion: 'v1.2.0' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.project.description, '接口测试');
    assert.equal(patched.body.project.currentVersion, 'v1.2.0');
  });

  test('可以编辑更新且不会清空未提交的说明', async () => {
    const patched = await request(app).patch(`/api/updates/${updateId}`).set('Authorization', `Bearer ${token}`).send({ title: '修改后的更新标题' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.update.title, '修改后的更新标题');
    assert.equal(patched.body.update.content, '验证 API Key 调用');
  });

  test('可以删除更新记录', async () => {
    const removed = await request(app).delete(`/api/updates/${updateId}`).set('Authorization', `Bearer ${token}`);
    assert.equal(removed.status, 204);
    const list = await request(app).get(`/api/projects/${projectId}/updates?type=feature`).set('Authorization', `Bearer ${token}`);
    assert.equal(list.body.updates.length, 0);
  });

  test('管理员可以修改并删除项目', async () => {
    const created = await request(app).post('/api/projects').set('Authorization', `Bearer ${token}`).send({ name: '待维护项目', description: '原描述' });
    const patched = await request(app).patch(`/api/projects/${created.body.project.id}`).set('Authorization', `Bearer ${token}`).send({ name: '已修改项目', description: '新描述', status: 'archived' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.project.name, '已修改项目');
    assert.equal(patched.body.project.description, '新描述');
    assert.equal(patched.body.project.status, 'archived');
    const removed = await request(app).delete(`/api/projects/${created.body.project.id}`).set('Authorization', `Bearer ${token}`);
    assert.equal(removed.status, 204);
    const missing = await request(app).get(`/api/projects/${created.body.project.id}`).set('Authorization', `Bearer ${token}`);
    assert.equal(missing.status, 404);
  });

  test('管理员可以创建和停用用户', async () => {
    const created = await request(app).post('/api/users').set('Authorization', `Bearer ${token}`).send({ name: '成员', email: 'member@test.local', password: 'password123', role: 'member' });
    assert.equal(created.status, 201);
    const disabled = await request(app).patch(`/api/users/${created.body.user.id}`).set('Authorization', `Bearer ${token}`).send({ status: 'disabled' });
    assert.equal(disabled.status, 200);
    assert.equal(disabled.body.user.status, 'disabled');
  });

  test('管理员不能停用或降级自己', async () => {
    const disable = await request(app).patch(`/api/users/${adminId}`).set('Authorization', `Bearer ${token}`).send({ status: 'disabled' });
    const demote = await request(app).patch(`/api/users/${adminId}`).set('Authorization', `Bearer ${token}`).send({ role: 'member' });
    assert.equal(disable.status, 400);
    assert.equal(demote.status, 400);
  });

  test('团队成员列表只返回启用中的用户', async () => {
    const created = await request(app).post('/api/users').set('Authorization', `Bearer ${token}`).send({ name: '协作成员', email: 'collaborator@test.local', password: 'password123', role: 'member' });
    assert.equal(created.status, 201);
    memberId = created.body.user.id;
    const login = await request(app).post('/api/auth/login').send({ email: 'collaborator@test.local', password: 'password123' });
    memberToken = login.body.token;
    const list = await request(app).get('/api/team-members').set('Authorization', `Bearer ${memberToken}`);
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.members.map((member) => member.name), ['协作成员', '系统管理员']);
    assert.equal(list.body.members.some((member) => member.email === 'member@test.local'), false);
  });

  test('团队成员可以创建、查询和筛选项目待办', async () => {
    const created = await request(app).post(`/api/projects/${projectId}/todos`).set('Authorization', `Bearer ${token}`).send({
      title: '准备发布说明',
      description: '整理本次版本的用户可见变化',
      priority: 'high',
      dueDate: '2026-08-12',
      assigneeId: memberId,
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.todo.assignee.name, '协作成员');
    assert.equal(created.body.todo.status, 'todo');
    todoId = created.body.todo.id;

    const list = await request(app).get(`/api/projects/${projectId}/todos?priority=high&search=发布`).set('Authorization', `Bearer ${memberToken}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.todos.length, 1);
    assert.equal(list.body.todos[0].title, '准备发布说明');

    const projects = await request(app).get('/api/projects').set('Authorization', `Bearer ${token}`);
    const project = projects.body.projects.find((item) => item.id === projectId);
    assert.equal(project.openTodoCount, 1);
  });

  test('任意团队成员可以推进待办但不能删除他人创建的待办', async () => {
    const patched = await request(app).patch(`/api/todos/${todoId}`).set('Authorization', `Bearer ${memberToken}`).send({ status: 'in_progress', description: '已经开始整理发布内容' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.todo.status, 'in_progress');
    assert.equal(patched.body.todo.description, '已经开始整理发布内容');
    assert.equal(patched.body.todo.priority, 'high');

    const forbidden = await request(app).delete(`/api/todos/${todoId}`).set('Authorization', `Bearer ${memberToken}`);
    assert.equal(forbidden.status, 403);
  });

  test('待办接口校验日期和负责人', async () => {
    const badDate = await request(app).post(`/api/projects/${projectId}/todos`).set('Authorization', `Bearer ${token}`).send({ title: '错误日期', dueDate: '08/12/2026' });
    const disabledUser = db.prepare("SELECT id FROM users WHERE email = 'member@test.local'").get();
    const badAssignee = await request(app).post(`/api/projects/${projectId}/todos`).set('Authorization', `Bearer ${token}`).send({ title: '错误负责人', assigneeId: disabledUser.id });
    assert.equal(badDate.status, 400);
    assert.equal(badAssignee.status, 400);
  });

  test('创建人可以删除待办', async () => {
    const removed = await request(app).delete(`/api/todos/${todoId}`).set('Authorization', `Bearer ${token}`);
    assert.equal(removed.status, 204);
    const list = await request(app).get(`/api/projects/${projectId}/todos`).set('Authorization', `Bearer ${token}`);
    assert.equal(list.body.todos.length, 0);
  });

  test('无认证请求会被拒绝', async () => {
    const response = await request(app).get('/api/projects');
    assert.equal(response.status, 401);
  });
});
