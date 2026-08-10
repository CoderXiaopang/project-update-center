import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const setupScript = path.resolve('scripts/setup.sh');

test('一键安装脚本支持 Skill-only dry-run', () => {
  const result = spawnSync('bash', [
    setupScript,
    '--skill-only',
    '--base-url', 'http://127.0.0.1:3000/api',
    '--dry-run',
  ], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /模式：skill/);
  assert.match(result.stdout, /未执行任何修改/);
});

test('一键安装脚本拒绝无效端口', () => {
  const result = spawnSync('bash', [setupScript, '--port', '70000', '--dry-run'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /端口必须在 1～65535 之间/);
});
