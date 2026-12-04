# 项目更新中心

[中文](README.md) | [English](README.en.md)

一个可自托管的项目更新记录平台，帮助个人和团队统一管理功能新增、Bug 修复、功能优化、UI 调整、性能优化和发布变更。既可以在网页后台维护，也可以通过 REST API、CI/CD 或内置 Codex Skill 自动提交。

## 主要能力

- 多项目创建、切换、归档、编辑和删除
- 项目名称全局唯一，升级时自动合并历史同名项目及其更新和待办
- 每个项目独立的团队共享待办，支持负责人、优先级、截止日期和状态流转
- 按项目的成员权限：只读、可编辑、项目管理员；账号可设为“仅指定项目”或“全部项目”，实现只给某人看其中几个项目
- 按完整更新类型、关键词、日期范围和版本查看更新记录
- 更新记录创建、编辑、删除与作者权限控制
- 管理员用户管理和成员状态控制
- JWT 登录与可撤销 API Key
- 每条 API Key 可限定到指定项目，只允许脚本访问部分项目
- 内置 `/docs` 在线接口文档，随应用一起部署
- 自动保护项目当前版本，补录旧版本不会造成版本回退
- SQLite 数据持久化和 Docker Compose 部署
- 内置 Codex Skill：自动识别 Git 项目、创建项目、分类写作和 commit 去重
- 中文、英文安装与使用文档

## 一键部署并安装 Skill

### 环境要求

- Docker 及 Docker Compose v2
- Node.js 18 或更高版本
- `curl`
- macOS 或常见 Linux 发行版

### 快速开始

```bash
git clone https://github.com/CoderXiaopang/project-update-center.git
cd project-update-center
./scripts/setup.sh
```

脚本会依次完成：

1. 创建权限受限且不会进入 Git 的 `.env`。
2. 生成随机 JWT 密钥，并在需要时生成管理员密码。
3. 构建并启动 Docker 服务，等待健康检查通过。
4. 为 Codex 创建或复用 API Key。
5. 安装 Skill 到 `${CODEX_HOME:-~/.codex}/skills/project-update-center`。
6. 将连接信息安全保存到 `~/.config/project-update-center/config.json`。
7. 实际调用项目接口验证 Skill 可以正常认证。

安装完成后打开 [http://localhost:3000](http://localhost:3000)，重新启动 Codex 或开启一个新任务即可使用 Skill。

如果机器上已经存在 `project-update-center-data` 数据卷，但原 `.env` 已丢失，请先通过 `ADMIN_EMAIL` 和 `ADMIN_PASSWORD` 提供数据库中现有管理员的登录信息；脚本不会生成一个与旧数据库不匹配的新密码。

### 安装模式

| 命令 | 用途 |
| --- | --- |
| `./scripts/setup.sh` | 部署 Docker 服务并安装 Skill |
| `./scripts/setup.sh --deploy-only` | 仅部署服务 |
| `./scripts/setup.sh --skill-only --base-url http://server:3000/api` | 连接已有服务并安装 Skill |
| `./scripts/setup.sh --port 8080` | 使用其他宿主机端口 |
| `./scripts/setup.sh --dry-run` | 只检查环境和展示计划 |
| `./scripts/setup.sh --non-interactive` | 使用环境变量或安全默认值完成无人值守安装 |

连接已有服务时，请先提供对应 Key：

```bash
export UPDATE_CENTER_API_KEY='yd_你的APIKey'
./scripts/setup.sh --skill-only \
  --base-url http://nas.example.com:3000/api
```

脚本和 Skill 都支持 HTTP 与 HTTPS；Bearer 认证头在两种协议下都必须保留。HTTP 会明文传输凭据，建议仅在可信网络、VPN 或 SSH 隧道中使用。

## 使用 Codex Skill

安装后可显式调用：

```text
使用 $project-update-center 把刚完成的功能优化提交到更新中心。
```

Skill 会执行以下流程：

1. 使用 Git 仓库根目录名称查询同名项目。
2. 项目不存在时自动创建；并发创建冲突时自动复用已创建项目，历史数据出现多个同名项目时停止并提示处理。
3. 根据修改内容选择 `feature`、`bugfix`、`improvement`、`ui`、`performance`、`docs`、`config`、`breaking` 或 `other`。
4. 按不同读者控制内容粒度，不机械复制 Git Diff 或 `DEV_LOG.md`。
5. 使用当前 commit 搜索已有记录，避免重复提交。
6. 只有 API 返回 `201` 时才报告提交成功。

也可以直接使用 Skill 自带的无依赖 Node.js 客户端：

```bash
SKILL_DIR="${CODEX_HOME:-$HOME/.codex}/skills/project-update-center"

node "$SKILL_DIR/scripts/update-center.mjs" health
node "$SKILL_DIR/scripts/update-center.mjs" projects
node "$SKILL_DIR/scripts/update-center.mjs" submit \
  --type improvement \
  --title '缩短项目切换后的等待时间' \
  --content '减少重复请求并复用有效缓存，项目切换过程更加流畅。验证：相关自动化测试通过。' \
  --scope '项目工作台'
```

客户端优先读取以下环境变量，缺失时自动读取本地配置文件：

```bash
export UPDATE_CENTER_BASE_URL='http://localhost:3000/api'
export UPDATE_CENTER_API_KEY='yd_你的APIKey'
```

完整 Skill 文件位于 [`skill/project-update-center`](skill/project-update-center)。

## 手动 Docker 部署

```bash
cp .env.example .env
# 修改管理员密码、JWT_SECRET 和需要的端口
docker compose up -d --build
```

查看状态：

```bash
docker compose ps
curl http://localhost:3000/api/health
```

默认端口为 `3000`，可在 `.env` 中设置 `APP_PORT`。数据保存在 Docker 命名卷 `project-update-center-data` 中，重新构建容器不会删除数据。

升级前建议备份数据卷。删除项目会级联删除其全部更新记录和团队待办，当前没有恢复接口。

## API

所有受保护接口使用 Bearer 认证：

```http
Authorization: Bearer <JWT_TOKEN 或 yd_API_KEY>
Content-Type: application/json
```

提交更新示例：

```bash
curl -X POST http://localhost:3000/api/projects/1/updates \
  -H 'Authorization: Bearer yd_你的APIKey' \
  -H 'Content-Type: application/json' \
  -d '{
    "type": "feature",
    "title": "新增订单批量导出",
    "content": "用户可以按筛选条件批量导出订单，减少重复整理工作。",
    "version": "v1.2.0",
    "affectedScope": "订单中心"
  }'
```

完整端点、权限、字段限制和错误码见 [API.md](API.md)。

## 本地开发

```bash
npm install
npm run dev
```

- 前端开发服务器：`http://localhost:5173`
- API 服务：`http://localhost:3000/api`

验证修改：

```bash
npm test
npm run build
docker compose config
bash -n scripts/setup.sh
```

## 技术栈

- React 19 + Vite
- Express 5
- SQLite + better-sqlite3
- JWT + API Key 双认证
- Node.js 内置测试运行器
- Docker Compose

## 安全说明

- 不要把 `.env`、API Key、JWT 或 NAS 登录凭据提交到 Git。
- API Key 完整值只在创建时返回一次，建议不同自动化调用方使用不同 Key。
- 为自动化任务创建普通成员账号，不要复用管理员 Key。
- 公网部署建议配置 HTTPS、VPN 或 SSH 隧道。
- `.dockerignore` 会阻止 `.env` 进入 Docker 构建上下文。
