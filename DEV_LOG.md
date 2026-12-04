# 开发日志

## 2026-08-10 10:07:20 CST

- 当前时间：2026-08-10 10:07:20 CST
- 本次处理的问题：从零实现项目更新记录管理 Web 应用，增加用户管理、API Key 和 Docker 部署。
- 问题原因：目录仅有空 Git 仓库，尚无前后端、数据库、认证、接口与部署配置。
- 解决方式：使用 React + Vite 构建响应式工作台；Express + SQLite 提供 JWT/API Key 双认证 REST API；加入管理员用户管理、项目和更新记录 CRUD、分类筛选、搜索、版本保护与 Docker Compose 持久化。
- 修改的主要文件：`src/`、`server/`、`test/api.test.js`、`Dockerfile`、`docker-compose.yml`、`API.md`、`README.md`、`design-system/default/MASTER.md`。
- 测试结果：Node API 测试 9/9 通过；Vite 生产构建通过；Docker 容器健康；npm 生产依赖审计 0 漏洞；浏览器验证桌面 1440×1024、移动 375×812、登录/筛选/弹窗/用户/API Key 流程通过，控制台无错误或警告。
- 尚未解决的问题：暂无阻塞问题；当前为共享项目空间，暂未实现按项目成员分配访问权限。

## 2026-08-10 10:08:53 CST

- 当前时间：2026-08-10 10:08:53 CST
- 本次处理的问题：登录页密码输入与显示密码按钮共享标签，造成可访问名称冲突。
- 问题原因：将额外的交互按钮嵌套在密码字段的 `<label>` 内。
- 解决方式：改用显式 `htmlFor/id` 关联，分离输入框与显示密码按钮的无障碍语义。
- 修改的主要文件：`src/components/Login.jsx`、`src/styles.css`。
- 测试结果：接口测试 9/9、生产构建、Docker 重建、登录页语义定位与浏览器回归均通过。
- 尚未解决的问题：无。

## 2026-08-10 10:28:54 CST

- 当前时间：2026-08-10 10:28:54 CST
- 本次处理的问题：后台缺少项目和更新记录的直接编辑、删除入口，项目资料和功能说明难以维护。
- 问题原因：服务端虽已有部分修改、删除接口，但前端未提供管理入口；更新记录局部修改还可能因创建字段默认值覆盖原说明。
- 解决方式：增加项目设置弹窗，可编辑名称、描述、版本、状态并由管理员删除项目；时间线增加更新记录编辑、删除操作及权限控制；拆分更新记录 PATCH 校验规则，保证未提交字段保持原值；补充确认提示、成功反馈和响应式样式。
- 修改的主要文件：`src/App.jsx`、`src/components/Dashboard.jsx`、`src/components/ProjectSettingsModal.jsx`、`src/components/UpdateModal.jsx`、`src/styles.css`、`server/app.js`、`test/api.test.js`、`README.md`、`API.md`。
- 测试结果：API 自动化测试 12/12 通过；Vite 生产构建与 `git diff --check` 通过；Docker 容器健康；浏览器完成项目资料修改、归档、更新说明修改、删除数据清理及桌面/375px 移动端回归，控制台无错误或警告。
- 尚未解决的问题：暂无阻塞问题；项目空间仍为团队共享，尚未增加按项目分配成员的权限模型。

## 2026-08-10 10:41:56 CST

- 当前时间：2026-08-10 10:41:56 CST
- 本次处理的问题：原产品名“迭代簿”不符合预期，需要统一更名为“项目更新中心”。
- 问题原因：旧名称分散在页面品牌、浏览器标题、登录提示、接口文档、包名、Docker 服务和本地存储键中，直接改 Docker 卷与数据库名还会造成历史数据不可见。
- 解决方式：统一替换全部对外品牌文案和工程标识；增加旧登录令牌自动迁移；将 Docker 项目、服务、容器、数据卷及数据库文件改为新名称，并在迁移时保留旧数据卷作为回滚副本；针对移动端长品牌名调整字号和间距，保持单行显示。
- 修改的主要文件：`src/components/Sidebar.jsx`、`src/components/Login.jsx`、`src/components/ApiKeysView.jsx`、`src/App.jsx`、`src/api.js`、`src/styles.css`、`index.html`、`docker-compose.yml`、`Dockerfile`、`package.json`、`server/`、`README.md`、`API.md`。
- 测试结果：API 自动化测试 12/12 通过；Vite 生产构建与 Compose 配置检查通过；新容器 `project-update-center` 健康；原项目 ID 1、版本 v2.4.0 和 4 条更新记录验证完整；桌面及 375px 移动端品牌显示正常且浏览器控制台无错误。
- 尚未解决的问题：旧 Docker 数据卷 `iteration-book_iteration-book-data` 暂时保留用于回滚，确认新版本稳定后可另行清理；项目成员权限模型仍未实现。

## 2026-08-10 10:52:04 CST

- 当前时间：2026-08-10 10:52:04 CST
- 本次处理的问题：将项目同步到 NAS 并通过 NAS Docker 完成生产部署。
- 问题原因：NAS 的 rsync 与默认 SFTP 写入策略拒绝目标路径，且生产环境需要独立的管理员密码、JWT 密钥和持久化数据卷。
- 解决方式：将已提交源码打包并校验 SHA-256，通过兼容 SCP 协议上传到 `/home/quxiaopang/project-update-center`；清理 macOS 元数据；在 NAS 单独生成权限为 600 的 `.env`；使用 Docker Compose 构建并启动 `project-update-center` 容器和命名卷。
- 修改的主要文件：`DEV_LOG.md`；NAS 部署目录 `/home/quxiaopang/project-update-center`，生产密钥未写入 Git。
- 测试结果：NAS Docker 26.1.0 与 Compose 2.26.1 构建成功；容器状态 healthy；内部 `/api/health`、管理员登录、持久化卷和 `unless-stopped` 重启策略验证通过；外部 `http://nas2net.cn:3000/api/health` 返回 `{"status":"ok"}`。
- 尚未解决的问题：当前公网入口为 HTTP，尚未配置 HTTPS 反向代理与 TLS 证书；旧本地 Docker 回滚卷仍保留；项目成员权限模型仍未实现。

## 2026-08-10 11:02:56 CST

- 当前时间：2026-08-10 11:02:56 CST
- 本次处理的问题：原 API 文档内容过于简略，缺少完整端点、权限、字段约束、响应结构和错误处理说明。
- 问题原因：初版文档只覆盖了主要提交场景，未随用户、项目和更新记录管理能力同步补全。
- 解决方式：依据服务端实际路由重写 API 文档，补充 18 个端点的权限与调用方式、数据模型、更新类型、参数限制、响应示例、错误码、安全提示和自动化接入流程。
- 修改的主要文件：`API.md`、`DEV_LOG.md`。
- 测试结果：API 自动化测试 12/12 通过；`git diff --check` 通过；文档共 489 行，符合文档文件不超过 500 行的要求。
- 尚未解决的问题：单个项目响应的 `updateCount` 当前固定为 0，准确数量需使用项目列表接口；更新查询暂不支持分页；公网入口仍待配置 HTTPS。

## 2026-08-10 11:49:28 CST

- 当前时间：2026-08-10 11:49:28 CST
- 本次处理的问题：为项目更新中心增加可分发的 Codex Skill、中英文 README，以及同时部署 Docker 服务并安装 Skill 的一键脚本，并发布到 GitHub。
- 问题原因：原项目只能手动部署和调用 API，缺少标准 Skill 包、稳定的项目自动识别与 commit 去重客户端，也没有面向公开仓库的双语安装指引。
- 解决方式：创建 `project-update-center` Skill 和无依赖 Node.js 客户端，按更新类型控制写作粒度；增加 `setup.sh` 自动生成安全配置、部署服务、创建/复用 Key、安装并验证 Skill；增加已有数据卷保护、可配置端口、Docker 构建上下文隔离和中英文文档；创建 GitHub 公开仓库并配置远程地址。
- 修改的主要文件：`skill/project-update-center/`、`scripts/setup.sh`、`README.md`、`README.en.md`、`.dockerignore`、`.env.example`、`docker-compose.yml`、`test/skill-client.test.js`、`test/setup-script.test.js`、`test/api.test.js`。
- 测试结果：自动化测试 17/17 连续三轮及最终验收通过；Vite 生产构建、Compose 配置和 `git diff --check` 通过；官方 Skill 校验通过；一键 Docker 部署、Skill 安装、0600 配置权限、远程 API 认证及健康检查验证通过；密钥扫描未发现真实凭据。
- 尚未解决的问题：公网 NAS 入口仍为 HTTP；公开仓库暂未选择开源许可证；项目成员权限、更新分页和单项目 `updateCount` 汇总仍待后续完善。

## 2026-08-10 13:55:11 CST

- 当前时间：2026-08-10 13:55:11 CST
- 本次处理的问题：增加每个项目共用的团队 TodoList，支持团队成员在同一项目内查看、分配和推进任务。
- 问题原因：原系统只管理项目更新记录，没有项目级备忘与协作任务模型，也缺少负责人、优先级、截止日期和状态流转能力。
- 解决方式：新增项目待办数据表和 REST CRUD 接口，接入启用用户作为负责人；所有成员可创建和编辑待办，创建人或管理员可删除；项目工作台增加“团队待办”页签、状态统计、搜索筛选、快速流转和响应式新增/编辑界面；同步补充中英文 README、API 文档和设计规范。
- 修改的主要文件：`server/db.js`、`server/app.js`、`src/App.jsx`、`src/components/TodoList.jsx`、`src/components/TodoModal.jsx`、`src/components/Dashboard.jsx`、`src/styles.css`、`test/api.test.js`、`API.md`、`README.md`、`README.en.md`。
- 测试结果：自动化测试 22/22 通过；Vite 生产构建、Compose 配置、`git diff --check`、Node 语法检查和生产依赖审计通过；Docker 容器 healthy 且待办表迁移成功；浏览器完成空状态、新建、负责人分配、状态流转、搜索、优先级筛选、编辑、完成和删除回归，1440×1024 与 375×812 均无横向溢出，控制台无错误或警告。
- 尚未解决的问题：项目仍采用全部已认证用户共享的团队空间，尚未实现按项目单独配置成员和访问权限；公网 NAS 入口仍为 HTTP。

## 2026-08-12 09:10:30 CST

- 当前时间：2026-08-12 09:10:30 CST
- 本次处理的问题：更新记录筛选栏只显示前四类，配置变更、其他等类型难以查找，且日期筛选按钮没有实际功能。
- 问题原因：前端筛选按钮和更新记录弹窗使用了截断的类型数组；日期按钮只是占位控件，服务端查询也没有日期范围参数。
- 解决方式：展示全部九类更新类型并同步补全统计卡片和记录弹窗；新增今天、近 7 天、近 30 天、本月及自定义日期范围筛选；服务端增加 ISO 8601 日期边界校验和查询条件；按 UI UX Pro Max 规范完善筛选控件、移动端换行和自定义日期交互。
- 修改的主要文件：`server/app.js`、`src/App.jsx`、`src/components/Dashboard.jsx`、`src/components/UpdateModal.jsx`、`src/constants.js`、`src/styles.css`、`test/api.test.js`、`API.md`、`README.md`、`README.en.md`。
- 测试结果：自动化测试 23/23 通过；Vite 构建、`git diff --check` 和 Node 服务端语法检查通过；浏览器验证九类筛选、配置变更筛选、日期预设、自定义日期控件及 1440px/375px 响应式布局，控制台无错误；本机 Docker 因 Docker daemon 未运行无法完成本次重建，之前的容器健康状态不代表本次镜像已更新。
- 尚未解决的问题：Docker Desktop 当前未运行，需启动后重新执行 `docker compose up -d --build`；公网 NAS 入口仍为 HTTP。

## 2026-08-13 11:34:01 CST

- 当前时间：2026-08-13 11:34:01 CST
- 本次处理的问题：更新中心出现两个同名项目，导致 Agent 因无法唯一确定项目而停止提交；需要合并现有更新并阻止再次重名。
- 问题原因：`projects.name` 没有数据库唯一约束，创建和重命名接口未处理名称冲突，多个 Agent 并发查询后可以分别创建同名项目。
- 解决方式：通过生产 API 将项目 6 的 3 条更新校验后迁入项目 4 并删除重复项目，合并后保留 34 条更新；增加启动迁移以归并历史同名项目的更新和待办，再建立忽略首尾空格和英文大小写的唯一索引；创建和重命名冲突返回 409；Skill 遇到并发创建冲突时重新查询并复用胜出的项目。
- 修改的主要文件：`server/db.js`、`server/app.js`、`skill/project-update-center/`、`test/api.test.js`、`test/skill-client.test.js`、`API.md`、`README.md`、`README.en.md`。
- 测试结果：生产数据核对为同名项目 1 个、更新 34 条；自动化测试 26/26 通过；Vite 生产构建、Node 语法检查、Compose 配置、`git diff --check` 通过；生产依赖审计 0 漏洞。
- 尚未解决的问题：NAS 的可信 SSH 部署通道当前不可用，生产服务尚未部署本次唯一索引代码；公网入口仍为 HTTP。通过 API 迁入的 3 条更新因旧接口不支持保留创建时间，显示时间变为本次合并时间。

## 2026-08-14 16:30:00 CST

- 当前时间：2026-08-14 16:30:00 CST
- 本次处理的问题：线上再次出现两个同名 `SmartDesignAgent` 项目，导致本次更新无法自动记录。
- 问题原因：线上服务仍运行未加载唯一索引的旧版本；本地修复尚未部署到 NAS。
- 解决方式：在线核对项目 1（106 条）和项目 7（1 条）的更新后，将项目 7 的唯一更新完整迁入项目 1并删除项目 7，未发现重复内容；最终保留一个项目、107 条更新。
- 修改的主要文件：`DEV_LOG.md`。
- 测试结果：线上 API 核对同名项目数量为 1，项目 1 更新数量为 107；NAS 22、2222、922、50000 端口可连接但 SSH 握手后被远端关闭，无法部署唯一索引代码。
- 尚未解决的问题：线上服务端唯一索引仍待通过可用的 NAS 部署通道发布；本机 Skill 已具备并发冲突复用逻辑。

## 2026-08-17 15:30:00 CST

- 当前时间：2026-08-17 15:30:00 CST
- 本次处理的问题：线上再次出现同名项目“智能设计Agent-归档版-20260706”，Skill 因检测到两个匹配项目而无法登记更新。
- 问题原因：线上服务端唯一索引仍未部署；多个 Agent 在同一台机器并发执行项目查询和创建时，旧版服务允许竞态创建。
- 解决方式：删除线上无更新的重复项目 11，保留项目 4 的 67 条记录；Skill 新增按更新中心地址和项目名生成的本机临时锁，串行化查询、创建和提交流程，并继续保留 409 后重新查询复用项目的跨机器保护。
- 修改的主要文件：`skill/project-update-center/scripts/update-center.mjs`、`test/skill-client.test.js`、`DEV_LOG.md`。
- 测试结果：线上同名项目核对为 1 个；自动化测试 27/27 通过；Vite 构建、Node 语法检查和 `git diff --check` 通过；本机 Skill 已同步更新。
- 尚未解决的问题：NAS 服务端唯一索引仍需通过可用部署通道发布；本机锁只覆盖同一台机器，跨机器并发仍依赖服务端唯一约束或 409 竞态恢复。

## 2026-08-18 00:20:00 CST

- 当前时间：2026-08-18 00:20:00 CST
- 本次处理的问题：线上服务仍运行旧版本，项目名称唯一索引未生效，跨机器并发仍可能创建同名项目。
- 问题原因：之前部署受 SSH 账号认证和 SCP 写入路径限制影响，服务端修复一直没有加载到 Docker 容器。
- 解决方式：通过 NAS `quxiaopang@nas2net.cn:2222` 登录，备份源码和 Docker 数据卷后上传当前唯一约束版本；保留原 `.env` 与数据卷，重建并重启 `project-update-center` 容器。
- 修改的主要文件：线上 `/home/quxiaopang/project-update-center/server/db.js`、`server/app.js` 及构建产物；线上备份位于 `/home/quxiaopang/project-update-center-backups/20260817_160530`。
- 测试结果：线上容器 healthy；`/api/health` 返回 200；同名项目数量为 1；临时项目重复创建返回 409，测试项目已清理。
- 尚未解决的问题：公网入口仍为 HTTP，建议后续增加 HTTPS 或内网访问限制。

## 2026-12-04 10:42:12 +08

- 当前时间：2026-12-04 10:42:12 +08
- 本次处理的问题：系统缺少项目级权限设置，所有已认证成员都能查看和修改全部项目。
- 问题原因：账号只有 `admin`/`member` 两种全局角色，项目没有成员表和可见范围字段，接口只校验登录状态，没有按项目鉴权。
- 解决方式：新增 `project_members` 表和 `projects.visibility`（`team`/`restricted`）；定义只读/可编辑/项目管理员三级项目角色，创建人自动成为项目管理员且不可降级或移除；项目、更新、待办接口统一按项目角色鉴权，`GET /projects` 只返回可见项目；新增项目成员增删改接口；前端增加“成员权限”设置页签、可见范围选择和只读态界面；同步更新 API 文档、README 与 Skill 说明。
- 修改的主要文件：`server/db.js`、`server/permissions.js`、`server/app.js`、`src/App.jsx`、`src/components/ProjectSettingsModal.jsx`、`src/components/Dashboard.jsx`、`src/components/TodoList.jsx`、`src/components/Sidebar.jsx`、`src/components/ProjectModal.jsx`、`src/constants.js`、`src/styles.css`、`test/api.test.js`、`API.md`、`README.md`、`README.en.md`、`skill/project-update-center/SKILL.md`。
- 测试结果：自动化测试 34/34 通过（新增 7 项权限用例）；Vite 生产构建、Node 语法检查和 `git diff --check` 通过；隔离数据库端到端脚本 22 项检查全部通过；旧数据迁移默认可见范围为 `team`，保持原有成员读写行为。
- 尚未解决的问题：成员调整没有审计日志；跨项目权限仍需逐个项目配置；NAS 生产入口仍为 HTTP。

## 2026-12-04 11:35:00 +08

- 当前时间：2026-12-04 11:35:00 +08
- 本次处理的问题：新建的成员账号能看到全部项目，无法实现“只给某个人看其中一两个项目”。
- 问题原因：上一版把项目可见性做成了“团队可见＝所有成员都能看”，且新建成员默认就是该状态，账号侧没有任何限制范围的开关。
- 解决方式：给账号增加 `projectScope`（`assigned` 仅指定项目 / `all` 全部项目）；`assigned` 账号只有出现在项目成员列表中才能看到该项目，`all` 账号保持原有团队可见逻辑；新建成员默认 `assigned`，既有账号默认 `all` 保持兼容；用户管理页增加“项目范围”列和新建时的范围选择；项目设置中的“成员权限”页签继续用于把成员加入具体项目。
- 修改的主要文件：`server/db.js`、`server/auth.js`、`server/permissions.js`、`server/app.js`、`src/App.jsx`、`src/components/UsersView.jsx`、`src/constants.js`、`src/styles.css`、`test/api.test.js`、`API.md`、`README.md`、`README.en.md`、`skill/project-update-center/SKILL.md`。
- 测试结果：自动化测试 35/35 通过（新增“仅指定项目范围的成员默认只能看到被加入的项目”用例）；Vite 生产构建、Node 语法检查和 `git diff --check` 通过。
- 尚未解决的问题：账号范围仍只能逐个用户切换，没有批量设置入口；成员调整没有审计日志；NAS 生产入口仍为 HTTP。

## 2026-12-04 11:50:00 +08

- 当前时间：2026-12-04 11:50:00 +08
- 本次处理的问题：接口文档只能在 GitHub 上看，应用里没有在线文档；API Key 只能继承创建人权限，无法只开放部分项目。
- 问题原因：应用没有文档路由，只提供 Markdown 文件；`api_keys` 表没有项目范围字段，鉴权时只按用户身份判断。
- 解决方式：新增 `scripts/build-docs.mjs`，构建时把 `API.md` 渲染成 `dist/docs/index.html`，应用内 `/docs` 可直接访问，侧边栏和 API Key 页面加入口；`api_keys` 增加 `scope` 字段与 `api_key_projects` 白名单表，鉴权时先取用户项目角色、再按 Key 白名单过滤，创建和修改 Key 支持 `scope`/`projectIds`，前端可勾选允许访问的项目。
- 修改的主要文件：`server/db.js`、`server/auth.js`、`server/permissions.js`、`server/app.js`、`src/App.jsx`、`src/components/ApiKeysView.jsx`、`src/components/Sidebar.jsx`、`src/styles.css`、`scripts/build-docs.mjs`、`package.json`、`test/api.test.js`、`API.md`、`README.md`、`README.en.md`、`skill/project-update-center/SKILL.md`。
- 测试结果：自动化测试 36/36 通过（新增 API Key 项目范围用例）；`npm run build` 通过并生成接口文档页；本地起服务验证 `/docs` 301 跳转到 `/docs/` 后返回 200，内容含“项目成员接口”等章节；`git diff --check` 通过。
- 尚未解决的问题：接口文档是构建时快照，修改 `API.md` 后需要重新构建才更新；Key 白名单调整没有审计日志。
