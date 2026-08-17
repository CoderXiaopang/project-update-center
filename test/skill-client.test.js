import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import test from 'node:test';

const clientPath = path.resolve('skill/project-update-center/scripts/update-center.mjs');

function runClient(args, configPath) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [clientPath, ...args], {
      env: {
        ...process.env,
        PROJECT_UPDATE_CENTER_CONFIG: configPath,
        UPDATE_CENTER_BASE_URL: '',
        UPDATE_CENTER_API_KEY: '',
      },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

test('Skill 客户端可自动创建项目、提交更新并按 commit 去重', async (context) => {
  const projects = [];
  const updates = [];
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    response.setHeader('Content-Type', 'application/json');
    if (request.headers.authorization !== 'Bearer test_key') {
      response.writeHead(401).end(JSON.stringify({ error: '认证失败' }));
      return;
    }

    let rawBody = '';
    for await (const chunk of request) rawBody += chunk;
    const body = rawBody ? JSON.parse(rawBody) : null;

    if (request.method === 'GET' && url.pathname === '/api/projects') {
      response.end(JSON.stringify({ projects }));
      return;
    }
    if (request.method === 'POST' && url.pathname === '/api/projects') {
      const project = { id: projects.length + 1, name: body.name, description: body.description };
      projects.push(project);
      response.writeHead(201).end(JSON.stringify({ project }));
      return;
    }
    if (request.method === 'GET' && /^\/api\/projects\/\d+\/updates$/.test(url.pathname)) {
      const search = url.searchParams.get('search') || '';
      response.end(JSON.stringify({ updates: updates.filter((update) => update.content.includes(search)) }));
      return;
    }
    if (request.method === 'POST' && /^\/api\/projects\/\d+\/updates$/.test(url.pathname)) {
      const update = { id: updates.length + 1, projectId: 1, ...body };
      updates.push(update);
      response.writeHead(201).end(JSON.stringify({ update }));
      return;
    }
    response.writeHead(404).end(JSON.stringify({ error: '不存在' }));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'update-center-skill-'));
  context.after(() => fs.rmSync(temporaryDirectory, { recursive: true, force: true }));
  const configPath = path.join(temporaryDirectory, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ baseUrl: `http://127.0.0.1:${address.port}/api`, apiKey: 'test_key' }));

  const args = [
    'submit', '--project', '示例项目', '--type', 'improvement', '--title', '优化项目切换',
    '--content', '减少项目切换时的重复请求。验证：自动化测试通过。', '--scope', '项目工作台', '--commit', 'abc1234',
  ];
  const first = await runClient(args, configPath);
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(JSON.parse(first.stdout), {
    ok: true,
    duplicate: false,
    projectCreated: true,
    projectId: 1,
    updateId: 1,
    commit: 'abc1234',
  });
  assert.equal(projects.length, 1);
  assert.equal(updates.length, 1);
  assert.match(updates[0].content, /Git commit: abc1234/);

  const second = await runClient(args, configPath);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(JSON.parse(second.stdout).duplicate, true);
  assert.equal(projects.length, 1);
  assert.equal(updates.length, 1);
});

test('Skill 客户端 dry-run 不创建缺失项目', async (context) => {
  let createCount = 0;
  const server = http.createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.method === 'GET' && request.url === '/api/projects') {
      response.end(JSON.stringify({ projects: [] }));
      return;
    }
    createCount += 1;
    response.writeHead(500).end(JSON.stringify({ error: '不应调用' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'update-center-dry-run-'));
  context.after(() => fs.rmSync(temporaryDirectory, { recursive: true, force: true }));
  const configPath = path.join(temporaryDirectory, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ baseUrl: `http://127.0.0.1:${address.port}/api`, apiKey: 'test_key' }));

  const result = await runClient([
    'submit', '--project', '新项目', '--type', 'docs', '--title', '补充说明',
    '--content', '补充安装步骤。', '--commit', 'def5678', '--dry-run',
  ], configPath);
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.dryRun, true);
  assert.equal(output.projectName, '新项目');
  assert.equal(output.projectExists, false);
  assert.equal(output.duplicate, false);
  assert.equal(output.project, null);
  assert.equal(createCount, 0);
});

test('Skill 客户端遇到并发创建冲突会复用已创建项目', async (context) => {
  let projects = [];
  const updates = [];
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    response.setHeader('Content-Type', 'application/json');
    let rawBody = '';
    for await (const chunk of request) rawBody += chunk;
    const body = rawBody ? JSON.parse(rawBody) : null;

    if (request.method === 'GET' && url.pathname === '/api/projects') {
      response.end(JSON.stringify({ projects }));
      return;
    }
    if (request.method === 'POST' && url.pathname === '/api/projects') {
      projects = [{ id: 7, name: body.name, description: body.description }];
      response.writeHead(409).end(JSON.stringify({ error: '项目名称已存在' }));
      return;
    }
    if (request.method === 'GET' && url.pathname === '/api/projects/7/updates') {
      response.end(JSON.stringify({ updates: [] }));
      return;
    }
    if (request.method === 'POST' && url.pathname === '/api/projects/7/updates') {
      const update = { id: 9, projectId: 7, ...body };
      updates.push(update);
      response.writeHead(201).end(JSON.stringify({ update }));
      return;
    }
    response.writeHead(404).end(JSON.stringify({ error: '不存在' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'update-center-race-'));
  context.after(() => fs.rmSync(temporaryDirectory, { recursive: true, force: true }));
  const configPath = path.join(temporaryDirectory, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ baseUrl: `http://127.0.0.1:${address.port}/api`, apiKey: 'test_key' }));

  const result = await runClient([
    'submit', '--project', '竞态项目', '--type', 'bugfix', '--title', '处理并发创建',
    '--content', '复用另一个 Agent 已创建的项目。', '--commit', 'ace5678',
  ], configPath);
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.projectCreated, false);
  assert.equal(output.projectId, 7);
  assert.equal(updates.length, 1);
});

test('Skill 客户端对同一项目串行化创建和提交', async (context) => {
  let projectRequests = 0;
  let updateRequests = 0;
  const projects = [];
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    response.setHeader('Content-Type', 'application/json');
    if (request.method === 'GET' && url.pathname === '/api/projects') {
      await new Promise((resolve) => setTimeout(resolve, 80));
      response.end(JSON.stringify({ projects }));
      return;
    }
    let rawBody = '';
    for await (const chunk of request) rawBody += chunk;
    const body = rawBody ? JSON.parse(rawBody) : null;
    if (request.method === 'POST' && url.pathname === '/api/projects') {
      projectRequests += 1;
      const project = { id: 12, name: body.name, description: body.description };
      projects.push(project);
      response.writeHead(201).end(JSON.stringify({ project }));
      return;
    }
    if (request.method === 'GET' && url.pathname === '/api/projects/12/updates') {
      response.end(JSON.stringify({ updates: [] }));
      return;
    }
    if (request.method === 'POST' && url.pathname === '/api/projects/12/updates') {
      updateRequests += 1;
      response.writeHead(201).end(JSON.stringify({ update: { id: 13, projectId: 12, ...body } }));
      return;
    }
    response.writeHead(404).end(JSON.stringify({ error: '不存在' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'update-center-lock-'));
  context.after(() => fs.rmSync(temporaryDirectory, { recursive: true, force: true }));
  const configPath = path.join(temporaryDirectory, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({ baseUrl: `http://127.0.0.1:${address.port}/api`, apiKey: 'test_key' }));
  const args = ['submit', '--project', '串行项目', '--type', 'docs', '--title', '并发提交', '--content', '验证锁。', '--commit', 'lock1234'];
  const [first, second] = await Promise.all([runClient(args, configPath), runClient(args, configPath)]);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(projectRequests, 1);
  assert.equal(updateRequests, 2);
  assert.equal(projects.length, 1);
});

test('Skill 客户端帮助命令不依赖连接配置', () => {
  const result = spawnSync(process.execPath, [clientPath, '--help'], {
    encoding: 'utf8',
    env: { ...process.env, UPDATE_CENTER_BASE_URL: '', UPDATE_CENTER_API_KEY: '', PROJECT_UPDATE_CENTER_CONFIG: '' },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /项目更新中心 Skill 客户端/);
});
