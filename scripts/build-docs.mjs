#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const content = marked.parse(await fs.readFile(path.join(root, 'API.md'), 'utf8'), { gfm: true });
const outputDir = path.join(root, 'dist', 'docs');

const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>项目更新中心 · 接口文档</title>
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; background: #f8f9fc; color: #182033; font-family: Inter, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif; line-height: 1.7; }
      .topbar { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 16px; padding: 14px clamp(16px, 4vw, 40px); background: #fff; border-bottom: 1px solid #e3e6ee; }
      .topbar strong { font-size: 15px; }
      .topbar a { color: #4f46e5; text-decoration: none; font-size: 13px; font-weight: 600; }
      main { max-width: 900px; margin: 0 auto; padding: 28px clamp(16px, 4vw, 40px) 80px; background: #fff; }
      h1 { font-size: 26px; margin: 8px 0 16px; }
      h2 { font-size: 20px; margin: 36px 0 12px; padding-bottom: 8px; border-bottom: 1px solid #e3e6ee; }
      h3 { font-size: 16px; margin: 26px 0 10px; }
      p, li { font-size: 14px; }
      code { padding: 2px 5px; border-radius: 5px; background: #f1f2f6; font-size: 12.5px; }
      pre { overflow-x: auto; padding: 14px 16px; border-radius: 10px; background: #f6f7fb; border: 1px solid #e3e6ee; }
      pre code { background: transparent; padding: 0; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
      th, td { padding: 9px 12px; border: 1px solid #e3e6ee; text-align: left; vertical-align: top; }
      th { background: #fafbfc; font-size: 12px; color: #697084; }
      blockquote { margin: 14px 0; padding: 10px 14px; border-left: 3px solid #c7c5f8; background: #f7f7ff; color: #4b5365; }
      a { color: #4f46e5; }
      @media (max-width: 600px) { main { padding: 20px 14px 60px; } table { display: block; overflow-x: auto; } }
    </style>
  </head>
  <body>
    <header class="topbar"><strong>项目更新中心接口文档</strong><a href="/">返回应用</a><a href="/api/health">服务状态</a></header>
    <main>${content}</main>
  </body>
</html>
`;

await fs.mkdir(outputDir, { recursive: true });
await fs.writeFile(path.join(outputDir, 'index.html'), html, 'utf8');
console.log('接口文档已生成：dist/docs/index.html');
