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
before(async () => {
  ({ db } = await import('../server/db.js'));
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

  test('无认证请求会被拒绝', async () => {
    const response = await request(app).get('/api/projects');
    assert.equal(response.status, 401);
  });
});
