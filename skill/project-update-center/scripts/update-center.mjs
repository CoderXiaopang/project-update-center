#!/usr/bin/env node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const TYPES = new Set(['feature', 'bugfix', 'improvement', 'ui', 'performance', 'docs', 'config', 'breaking', 'other']);

class CliError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.exitCode = exitCode;
  }
}

class ApiError extends CliError {
  constructor(status, message) {
    super(`API 请求失败（${status}）：${message}`);
    this.status = status;
  }
}

function printUsage() {
  console.log(`项目更新中心 Skill 客户端

用法：
  update-center.mjs health
  update-center.mjs projects
  update-center.mjs submit [选项]

提交选项：
  --input <file|->      从 JSON 文件或标准输入读取字段
  --project <name>      项目名称；默认使用 Git 仓库根目录名称
  --type <type>         更新类型
  --title <title>       更新标题
  --content <content>   更新说明
  --scope <scope>       影响范围
  --version <version>   明确的版本号
  --commit <hash>       Git commit；默认读取当前 HEAD 短哈希
  --dry-run             只校验并预览，不创建项目或更新记录
  --help                显示帮助

配置优先读取 UPDATE_CENTER_BASE_URL 和 UPDATE_CENTER_API_KEY，
其次读取 ~/.config/project-update-center/config.json。`);
}

function parseArgs(argv) {
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') return { command: 'help', options: {} };
  const [command = 'help', ...rest] = argv;
  const options = {};
  for (let index = 0; index < rest.length; index += 1) {
    const item = rest[index];
    if (!item.startsWith('--')) throw new CliError(`无法识别的参数：${item}`);
    const key = item.slice(2);
    if (key === 'dry-run' || key === 'help') {
      options[key] = true;
      continue;
    }
    const value = rest[index + 1];
    if (value === undefined || value.startsWith('--')) throw new CliError(`参数 --${key} 缺少值`);
    options[key] = value;
    index += 1;
  }
  return { command, options };
}

function readJson(filePath) {
  try {
    const raw = filePath === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(path.resolve(filePath), 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    throw new CliError(`无法读取 JSON 输入：${error.message}`);
  }
}

function configPath() {
  if (process.env.PROJECT_UPDATE_CENTER_CONFIG) return path.resolve(process.env.PROJECT_UPDATE_CENTER_CONFIG);
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(configHome, 'project-update-center', 'config.json');
}

function loadConfig() {
  let saved = {};
  const filePath = configPath();
  if (fs.existsSync(filePath)) saved = readJson(filePath);
  const baseUrl = process.env.UPDATE_CENTER_BASE_URL || saved.baseUrl;
  const apiKey = process.env.UPDATE_CENTER_API_KEY || saved.apiKey;
  if (!baseUrl) throw new CliError('缺少 UPDATE_CENTER_BASE_URL，且本地配置文件没有 baseUrl');
  if (!/^https?:\/\//i.test(baseUrl)) throw new CliError('更新中心地址必须以 http:// 或 https:// 开头');
  if (!apiKey) throw new CliError('缺少 UPDATE_CENTER_API_KEY，且本地配置文件没有 apiKey');
  return { baseUrl: baseUrl.replace(/\/+$/, ''), apiKey };
}

function gitValue(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function defaultProjectName() {
  const root = gitValue(['rev-parse', '--show-toplevel']);
  if (!root) throw new CliError('当前目录不在 Git 仓库中，请使用 --project 指定项目名称');
  return path.basename(root);
}

function validateLength(name, value, maximum, required = false) {
  if (required && !String(value || '').trim()) throw new CliError(`${name} 不能为空`);
  if (value !== undefined && value !== null && String(value).trim().length > maximum) {
    throw new CliError(`${name} 不能超过 ${maximum} 个字符`);
  }
}

function normalizeSubmission(options) {
  const input = options.input ? readJson(options.input) : {};
  const value = (key, alias) => options[key] ?? input[key] ?? (alias ? input[alias] : undefined);
  const project = String(value('project') || defaultProjectName()).trim();
  const type = String(value('type') || '').trim();
  const title = String(value('title') || '').trim();
  let content = String(value('content') || '').trim();
  const scope = value('scope', 'affectedScope');
  const version = value('version');
  const commit = String(value('commit') || gitValue(['rev-parse', '--short', 'HEAD']) || '').trim();

  validateLength('项目名称', project, 80, true);
  if (!TYPES.has(type)) throw new CliError(`更新类型无效：${type || '未填写'}`);
  validateLength('更新标题', title, 120, true);
  validateLength('影响范围', scope, 120);
  validateLength('版本号', version, 30);
  if (commit && !content.includes(commit)) content = `${content}${content ? '\n\n' : ''}Git commit: ${commit}`;
  validateLength('更新说明', content, 3000);

  return {
    project,
    commit,
    payload: {
      type,
      title,
      content,
      ...(scope !== undefined ? { affectedScope: scope || null } : {}),
      ...(version !== undefined ? { version: version || null } : {}),
    },
  };
}

function projectLockPath(config, projectName) {
  const key = crypto.createHash('sha256').update(`${config.baseUrl}\n${projectName.toLowerCase()}`).digest('hex');
  const directory = path.join(os.tmpdir(), 'project-update-center-locks');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  return path.join(directory, `${key}.lock`);
}

async function acquireProjectLock(config, projectName) {
  const lockPath = projectLockPath(config, projectName);
  const startedAt = Date.now();
  while (true) {
    try {
      const descriptor = fs.openSync(lockPath, 'wx', 0o600);
      fs.writeFileSync(descriptor, JSON.stringify({ pid: process.pid, startedAt }), 'utf8');
      return () => {
        try { fs.closeSync(descriptor); } catch {}
        try { fs.unlinkSync(lockPath); } catch {}
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try {
        const age = Date.now() - fs.statSync(lockPath).mtimeMs;
        if (age > 10 * 60 * 1000) {
          fs.unlinkSync(lockPath);
          continue;
        }
      } catch {}
      if (Date.now() - startedAt > 30 * 1000) throw new CliError(`项目“${projectName}”正在被另一个更新任务处理，请稍后重试`);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

async function request(config, pathname, options = {}) {
  const response = await fetch(`${config.baseUrl}${pathname}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { message: text.slice(0, 300) };
    }
  }
  if (!response.ok) throw new ApiError(response.status, body?.error || body?.message || response.statusText);
  return { status: response.status, body };
}

async function resolveProject(config, name, create = true) {
  const normalizedName = name.trim().toLowerCase();
  const findMatches = async () => {
    const { body } = await request(config, '/projects');
    return (body?.projects || []).filter((project) => project.name.trim().toLowerCase() === normalizedName);
  };
  const matches = await findMatches();
  if (matches.length > 1) throw new CliError(`存在 ${matches.length} 个同名项目“${name}”，请先在后台处理重名`);
  if (matches.length === 1) return { project: matches[0], created: false };
  if (!create) return { project: null, created: false };
  try {
    const created = await request(config, '/projects', {
      method: 'POST',
      body: JSON.stringify({ name, description: '由 Project Update Center Skill 自动创建' }),
    });
    return { project: created.body.project, created: true };
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    const concurrentMatches = await findMatches();
    if (concurrentMatches.length === 1) return { project: concurrentMatches[0], created: false };
    throw error;
  }
}

async function findDuplicate(config, projectId, commit) {
  if (!commit) return null;
  const query = new URLSearchParams({ search: commit });
  const { body } = await request(config, `/projects/${projectId}/updates?${query}`);
  return (body?.updates || []).find((update) => String(update.content || '').includes(commit)) || null;
}

async function run() {
  const { command, options } = parseArgs(process.argv.slice(2));
  if (command === 'help' || options.help) {
    printUsage();
    return;
  }
  const config = loadConfig();

  if (command === 'health') {
    const response = await fetch(`${config.baseUrl}/health`);
    if (!response.ok) throw new ApiError(response.status, response.statusText);
    console.log(JSON.stringify({ ok: true, status: response.status }));
    return;
  }

  if (command === 'projects') {
    const { body } = await request(config, '/projects');
    console.log(JSON.stringify({ projects: body.projects }, null, 2));
    return;
  }

  if (command !== 'submit') throw new CliError(`未知命令：${command}`);
  const submission = normalizeSubmission(options);
  const releaseLock = await acquireProjectLock(config, submission.project);
  try {
    const resolved = await resolveProject(config, submission.project, !options['dry-run']);
    if (options['dry-run']) {
      const duplicate = resolved.project ? await findDuplicate(config, resolved.project.id, submission.commit) : null;
      console.log(JSON.stringify({
        dryRun: true,
        projectName: submission.project,
        projectExists: Boolean(resolved.project),
        project: resolved.project,
        duplicate: Boolean(duplicate),
        ...(duplicate ? { duplicateUpdateId: duplicate.id } : {}),
        payload: submission.payload,
      }, null, 2));
      return;
    }
    const duplicate = await findDuplicate(config, resolved.project.id, submission.commit);
    if (duplicate) {
      console.log(JSON.stringify({ ok: true, duplicate: true, projectId: resolved.project.id, updateId: duplicate.id, commit: submission.commit }));
      return;
    }
    const result = await request(config, `/projects/${resolved.project.id}/updates`, {
      method: 'POST',
      body: JSON.stringify(submission.payload),
    });
    if (result.status !== 201) throw new CliError(`提交返回了非预期状态码：${result.status}`);
    console.log(JSON.stringify({ ok: true, duplicate: false, projectCreated: resolved.created, projectId: resolved.project.id, updateId: result.body.update.id, commit: submission.commit }));
  } finally {
    releaseLock();
  }
}

run().catch((error) => {
  console.error(error.message || '未知错误');
  process.exitCode = error.exitCode || 1;
});
