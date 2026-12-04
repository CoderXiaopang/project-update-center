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
  let viewerToken;
  let viewerId;
  let restrictedProjectId;
  let memberOwnedProjectId;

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
    assert.equal(created.body.user.projectScope, 'assigned');
    memberId = created.body.user.id;
    const login = await request(app).post('/api/auth/login').send({ email: 'collaborator@test.local', password: 'password123' });
    memberToken = login.body.token;
    const broadened = await request(app).patch(`/api/users/${memberId}`).set('Authorization', `Bearer ${token}`).send({ projectScope: 'all' });
    assert.equal(broadened.status, 200);
    assert.equal(broadened.body.user.projectScope, 'all');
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

  test('团队可见项目对成员开放读写，创建人自动成为项目管理员', async () => {
    const created = await request(app).post('/api/projects').set('Authorization', `Bearer ${memberToken}`).send({ name: '成员自建项目', description: '验证创建人权限' });
    assert.equal(created.status, 201);
    assert.equal(created.body.project.myRole, 'manager');
    assert.equal(created.body.project.visibility, 'team');
    memberOwnedProjectId = created.body.project.id;

    const members = await request(app).get(`/api/projects/${memberOwnedProjectId}/members`).set('Authorization', `Bearer ${memberToken}`);
    assert.equal(members.status, 200);
    assert.deepEqual(members.body.members.map((item) => [item.user.id, item.role]), [[memberId, 'manager']]);

    const entry = (await request(app).get('/api/projects').set('Authorization', `Bearer ${token}`)).body.projects.find((project) => project.id === memberOwnedProjectId);
    assert.equal(entry.myRole, 'manager');
    assert.equal(entry.memberCount, 1);

    const submitted = await request(app).post(`/api/projects/${memberOwnedProjectId}/updates`).set('Authorization', `Bearer ${memberToken}`).send({ type: 'feature', title: '成员提交更新' });
    assert.equal(submitted.status, 201);
  });

  test('仅指定项目范围的成员默认只能看到被加入的项目', async () => {
    const created = await request(app).post('/api/users').set('Authorization', `Bearer ${token}`).send({ name: '范围成员', email: 'scoped@test.local', password: 'password123', role: 'member' });
    assert.equal(created.status, 201);
    assert.equal(created.body.user.projectScope, 'assigned');
    const scopedId = created.body.user.id;
    const scopedToken = (await request(app).post('/api/auth/login').send({ email: 'scoped@test.local', password: 'password123' })).body.token;

    const empty = await request(app).get('/api/projects').set('Authorization', `Bearer ${scopedToken}`);
    assert.equal(empty.status, 200);
    assert.equal(empty.body.projects.length, 0);
    assert.equal((await request(app).get(`/api/projects/${projectId}`).set('Authorization', `Bearer ${scopedToken}`)).status, 403);

    const own = await request(app).post('/api/projects').set('Authorization', `Bearer ${scopedToken}`).send({ name: '范围成员自建项目' });
    assert.equal(own.status, 201);
    assert.equal(own.body.project.myRole, 'manager');
    const ownList = await request(app).get('/api/projects').set('Authorization', `Bearer ${scopedToken}`);
    assert.deepEqual(ownList.body.projects.map((project) => project.id), [own.body.project.id]);

    const added = await request(app).post(`/api/projects/${projectId}/members`).set('Authorization', `Bearer ${token}`).send({ userId: scopedId, role: 'viewer' });
    assert.equal(added.status, 201);
    const scopedList = await request(app).get('/api/projects').set('Authorization', `Bearer ${scopedToken}`);
    assert.deepEqual(scopedList.body.projects.map((project) => project.id).sort((a, b) => a - b), [projectId, own.body.project.id].sort((a, b) => a - b));
    assert.equal(scopedList.body.projects.find((project) => project.id === projectId).myRole, 'viewer');
    assert.equal((await request(app).post(`/api/projects/${projectId}/updates`).set('Authorization', `Bearer ${scopedToken}`).send({ type: 'docs', title: '只读写入' })).status, 403);

    await request(app).patch(`/api/projects/${projectId}/members/${scopedId}`).set('Authorization', `Bearer ${token}`).send({ role: 'editor' });
    assert.equal((await request(app).post(`/api/projects/${projectId}/updates`).set('Authorization', `Bearer ${scopedToken}`).send({ type: 'docs', title: '可编辑写入' })).status, 201);

    const broadened = await request(app).patch(`/api/users/${scopedId}`).set('Authorization', `Bearer ${token}`).send({ projectScope: 'all' });
    assert.equal(broadened.status, 200);
    assert.equal(broadened.body.user.projectScope, 'all');
    const allList = await request(app).get('/api/projects').set('Authorization', `Bearer ${scopedToken}`);
    assert.equal(allList.body.projects.some((project) => project.id === projectId), true);
    assert.equal(allList.body.projects.find((project) => project.id === projectId).myRole, 'editor');
  });

  test('受限项目对未加入的成员隐藏，并且只读成员不能写入', async () => {
    const created = await request(app).post('/api/projects').set('Authorization', `Bearer ${token}`).send({ name: '受限项目', description: '仅指定成员可见', visibility: 'restricted' });
    assert.equal(created.status, 201);
    restrictedProjectId = created.body.project.id;

    const viewer = await request(app).post('/api/users').set('Authorization', `Bearer ${token}`).send({ name: '只读成员', email: 'viewer@test.local', password: 'password123', role: 'member' });
    assert.equal(viewer.status, 201);
    viewerId = viewer.body.user.id;
    viewerToken = (await request(app).post('/api/auth/login').send({ email: 'viewer@test.local', password: 'password123' })).body.token;

    const hidden = await request(app).get('/api/projects').set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(hidden.body.projects.some((project) => project.id === restrictedProjectId), false);
    assert.equal((await request(app).get(`/api/projects/${restrictedProjectId}`).set('Authorization', `Bearer ${viewerToken}`)).status, 403);

    const duplicate = await request(app).post('/api/projects').set('Authorization', `Bearer ${viewerToken}`).send({ name: '受限项目' });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.error, '项目名称已存在，但当前账号没有该项目的访问权限');

    const added = await request(app).post(`/api/projects/${restrictedProjectId}/members`).set('Authorization', `Bearer ${token}`).send({ userId: viewerId, role: 'viewer' });
    assert.equal(added.status, 201);
    assert.equal(added.body.member.role, 'viewer');
    assert.equal(added.body.member.user.status, 'active');

    const visible = await request(app).get(`/api/projects/${restrictedProjectId}`).set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(visible.status, 200);
    assert.equal(visible.body.project.myRole, 'viewer');
    assert.equal(visible.body.project.visibility, 'restricted');

    const entry = (await request(app).get('/api/projects').set('Authorization', `Bearer ${viewerToken}`)).body.projects.find((project) => project.id === restrictedProjectId);
    assert.equal(entry.myRole, 'viewer');
    assert.equal(entry.memberCount, 2);

    assert.equal((await request(app).post(`/api/projects/${restrictedProjectId}/updates`).set('Authorization', `Bearer ${viewerToken}`).send({ type: 'docs', title: '只读成员尝试写入' })).status, 403);
    assert.equal((await request(app).post(`/api/projects/${restrictedProjectId}/todos`).set('Authorization', `Bearer ${viewerToken}`).send({ title: '只读成员尝试新建待办' })).status, 403);
    assert.equal((await request(app).patch(`/api/projects/${restrictedProjectId}`).set('Authorization', `Bearer ${viewerToken}`).send({ description: '只读成员尝试修改' })).status, 403);

    const list = await request(app).get(`/api/projects/${restrictedProjectId}/members`).set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.members.length, 2);
    assert.equal(list.body.visibility, 'restricted');
  });

  test('项目管理员可以修改项目、调整成员，但创建人始终保留管理角色', async () => {
    const promoted = await request(app).patch(`/api/projects/${restrictedProjectId}/members/${viewerId}`).set('Authorization', `Bearer ${token}`).send({ role: 'manager' });
    assert.equal(promoted.status, 200);
    assert.equal(promoted.body.member.role, 'manager');

    const patched = await request(app).patch(`/api/projects/${restrictedProjectId}`).set('Authorization', `Bearer ${viewerToken}`).send({ description: '由项目管理员修改', visibility: 'team' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.project.description, '由项目管理员修改');
    assert.equal(patched.body.project.visibility, 'team');
    const restored = await request(app).patch(`/api/projects/${restrictedProjectId}`).set('Authorization', `Bearer ${viewerToken}`).send({ visibility: 'restricted' });
    assert.equal(restored.status, 200);
    assert.equal(restored.body.project.visibility, 'restricted');

    assert.equal((await request(app).delete(`/api/projects/${restrictedProjectId}/members/${adminId}`).set('Authorization', `Bearer ${viewerToken}`)).status, 400);
    assert.equal((await request(app).patch(`/api/projects/${restrictedProjectId}/members/${adminId}`).set('Authorization', `Bearer ${viewerToken}`).send({ role: 'viewer' })).status, 400);

    const removed = await request(app).delete(`/api/projects/${restrictedProjectId}/members/${viewerId}`).set('Authorization', `Bearer ${token}`);
    assert.equal(removed.status, 204);
    assert.equal((await request(app).get(`/api/projects/${restrictedProjectId}/members`).set('Authorization', `Bearer ${token}`)).body.members.length, 1);
  });

  test('普通成员不能修改或删除他人的项目', async () => {
    assert.equal((await request(app).patch(`/api/projects/${projectId}`).set('Authorization', `Bearer ${memberToken}`).send({ description: '越权修改' })).status, 403);
    assert.equal((await request(app).delete(`/api/projects/${projectId}`).set('Authorization', `Bearer ${memberToken}`)).status, 403);
  });

  test('编辑角色只能修改自己提交的更新记录', async () => {
    const adminUpdate = await request(app).post(`/api/projects/${projectId}/updates`).set('Authorization', `Bearer ${token}`).send({ type: 'feature', title: '管理员记录' });
    assert.equal(adminUpdate.status, 201);
    const forbidden = await request(app).patch(`/api/updates/${adminUpdate.body.update.id}`).set('Authorization', `Bearer ${memberToken}`).send({ title: '成员越权修改' });
    assert.equal(forbidden.status, 403);

    const own = await request(app).post(`/api/projects/${projectId}/updates`).set('Authorization', `Bearer ${memberToken}`).send({ type: 'feature', title: '成员自己的记录' });
    assert.equal(own.status, 201);
    const allowed = await request(app).patch(`/api/updates/${own.body.update.id}`).set('Authorization', `Bearer ${memberToken}`).send({ title: '成员修改自己的记录' });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body.update.title, '成员修改自己的记录');
  });

  test('API Key 提交更新同样受项目权限限制', async () => {
    const added = await request(app).post(`/api/projects/${restrictedProjectId}/members`).set('Authorization', `Bearer ${token}`).send({ userId: viewerId, role: 'manager' });
    assert.equal(added.status, 201);
    const key = await request(app).post('/api/api-keys').set('Authorization', `Bearer ${viewerToken}`).send({ name: '受限项目 Key' });
    assert.equal(key.status, 201);
    assert.equal((await request(app).post(`/api/projects/${restrictedProjectId}/updates`).set('Authorization', `Bearer ${key.body.key.value}`).send({ type: 'docs', title: '项目管理员通过 API Key 提交' })).status, 201);

    const removed = await request(app).delete(`/api/projects/${restrictedProjectId}/members/${viewerId}`).set('Authorization', `Bearer ${token}`);
    assert.equal(removed.status, 204);
    assert.equal((await request(app).post(`/api/projects/${restrictedProjectId}/updates`).set('Authorization', `Bearer ${key.body.key.value}`).send({ type: 'docs', title: '被移出项目后提交' })).status, 403);
    const hidden = await request(app).get('/api/projects').set('Authorization', `Bearer ${key.body.key.value}`);
    assert.equal(hidden.body.projects.some((project) => project.id === restrictedProjectId), false);
  });

  test('项目管理员可以删除自己管理的项目', async () => {
    assert.equal((await request(app).delete(`/api/projects/${restrictedProjectId}`).set('Authorization', `Bearer ${token}`)).status, 204);
    assert.equal((await request(app).get(`/api/projects/${restrictedProjectId}`).set('Authorization', `Bearer ${token}`)).status, 404);
    assert.equal((await request(app).delete(`/api/projects/${memberOwnedProjectId}`).set('Authorization', `Bearer ${memberToken}`)).status, 204);
  });

  test('API Key 可以限定到指定项目', async () => {
    const first = await request(app).post('/api/projects').set('Authorization', `Bearer ${token}`).send({ name: 'Key 范围项目 A' });
    const second = await request(app).post('/api/projects').set('Authorization', `Bearer ${token}`).send({ name: 'Key 范围项目 B' });
    const firstId = first.body.project.id;
    const secondId = second.body.project.id;

    const invalid = await request(app).post('/api/api-keys').set('Authorization', `Bearer ${token}`).send({ name: '缺少项目', scope: 'assigned' });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error, '限定项目的 API Key 至少需要选择一个项目');

    const created = await request(app).post('/api/api-keys').set('Authorization', `Bearer ${token}`).send({ name: '限定 Key', scope: 'assigned', projectIds: [firstId] });
    assert.equal(created.status, 201);
    assert.equal(created.body.key.scope, 'assigned');
    assert.deepEqual(created.body.key.projects.map((project) => project.id), [firstId]);
    const keyValue = created.body.key.value;
    const keyId = created.body.key.id;

    const listed = await request(app).get('/api/projects').set('Authorization', `Bearer ${keyValue}`);
    assert.deepEqual(listed.body.projects.map((project) => project.id), [firstId]);
    assert.equal((await request(app).get(`/api/projects/${secondId}`).set('Authorization', `Bearer ${keyValue}`)).status, 403);
    assert.equal((await request(app).post(`/api/projects/${firstId}/updates`).set('Authorization', `Bearer ${keyValue}`).send({ type: 'docs', title: '限定范围内提交' })).status, 201);
    assert.equal((await request(app).post(`/api/projects/${secondId}/updates`).set('Authorization', `Bearer ${keyValue}`).send({ type: 'docs', title: '越界提交' })).status, 403);

    const updated = await request(app).patch(`/api/api-keys/${keyId}`).set('Authorization', `Bearer ${token}`).send({ projectIds: [secondId] });
    assert.equal(updated.status, 200);
    assert.deepEqual(updated.body.key.projects.map((project) => project.id), [secondId]);
    assert.equal((await request(app).post(`/api/projects/${firstId}/updates`).set('Authorization', `Bearer ${keyValue}`).send({ type: 'docs', title: '旧范围提交' })).status, 403);
    assert.equal((await request(app).post(`/api/projects/${secondId}/updates`).set('Authorization', `Bearer ${keyValue}`).send({ type: 'docs', title: '新范围提交' })).status, 201);

    const broadened = await request(app).patch(`/api/api-keys/${keyId}`).set('Authorization', `Bearer ${token}`).send({ scope: 'all' });
    assert.equal(broadened.status, 200);
    assert.equal(broadened.body.key.scope, 'all');
    assert.deepEqual(broadened.body.key.projects, []);
    assert.equal((await request(app).post(`/api/projects/${firstId}/updates`).set('Authorization', `Bearer ${keyValue}`).send({ type: 'docs', title: '恢复全范围提交' })).status, 201);
    assert.equal((await request(app).get(`/api/projects/${secondId}`).set('Authorization', `Bearer ${keyValue}`)).status, 200);

    await request(app).delete(`/api/projects/${firstId}`).set('Authorization', `Bearer ${token}`);
    await request(app).delete(`/api/projects/${secondId}`).set('Authorization', `Bearer ${token}`);
  });

  test('无认证请求会被拒绝', async () => {
    const response = await request(app).get('/api/projects');
    assert.equal(response.status, 401);
  });
});
