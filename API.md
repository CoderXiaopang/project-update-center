# 项目更新中心 API 文档

本文档面向需要通过脚本、CI/CD 或第三方服务管理项目和提交更新记录的开发者。当前 API 使用 JSON 通信，接口前缀为 `/api`。

## 快速开始

本地 Docker 默认地址：

```text
http://localhost:3000/api
```

建议先定义基础地址，后续示例可直接复用：

```bash
export API_BASE_URL='http://localhost:3000/api'
```

生产环境请改为实际域名，并使用 HTTPS，避免登录密码、JWT 或 API Key 通过明文网络传输。

### 检查服务状态

```bash
curl "$API_BASE_URL/health"
```

```json
{
  "status": "ok"
}
```

### 通用请求头

除登录和健康检查外，其余接口都需要 Bearer 认证：

```http
Authorization: Bearer <JWT_TOKEN 或 API_KEY>
Content-Type: application/json
```

- JWT：登录后获得，有效期 7 天，适合网页或短期调用。
- API Key：以 `yd_` 开头，不自动过期，适合 CI/CD 和自动化脚本。
- API Key 继承创建人的账号权限；账号停用后，该账号的 JWT 和 API Key 均不可用。
- API Key 还可以额外限定项目范围（`scope: assigned`），此时它只能访问创建人指定的项目，即使创建人本人能看到更多项目。
- API Key 完整值只在创建时返回一次，请立即保存到密钥管理工具，不要提交到 Git。

## 权限说明

权限分两层：账号角色决定能否使用管理类功能，项目角色决定能否访问某个项目及其内容。

| 账号角色 | 能力 |
| --- | --- |
| 未认证调用方 | 仅能访问健康检查和登录接口 |
| 普通成员 `member` | 创建项目；管理自己的 API Key；在有编辑权限的项目中提交更新、创建和推进待办 |
| 管理员 `admin` | 拥有普通成员能力；管理用户；在所有项目中始终视为项目管理员 |

| 项目角色 | 查看项目 | 提交更新 / 待办 | 修改或删除他人记录 | 修改项目资料 | 管理成员 | 删除项目 |
| --- | --- | --- | --- | --- | --- | --- |
| 无权限 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 |
| `viewer` 只读 | 支持 | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 |
| `editor` 可编辑 | 支持 | 支持 | 不支持 | 不支持 | 不支持 | 不支持 |
| `manager` 项目管理员 | 支持 | 支持 | 支持 | 支持 | 支持 | 支持 |

账号的 `projectScope` 控制可见的项目范围：

- `assigned`（新建成员默认）：只能看到自己出现在成员列表中的项目。
- `all`：可以看到所有团队可见项目。

项目的可见范围由 `visibility` 控制：

- `team`（默认）：项目范围为 `all` 的启用成员都能查看该项目；未单独加入成员列表的成员按 `editor` 处理。
- `restricted`：只有成员列表中的用户和系统管理员可以访问。

> 创建项目的人会自动成为该项目的 `manager`，并且不能被降级或移除。单独加入成员列表的用户按列表中的角色生效，因此可以在团队可见项目里把某个成员限制为只读。

## 接口一览

| 方法 | 路径 | 权限 | 用途 |
| --- | --- | --- | --- |
| `GET` | `/health` | 公开 | 健康检查 |
| `POST` | `/auth/login` | 公开 | 登录并获取 JWT |
| `GET` | `/auth/me` | 已认证 | 获取当前用户 |
| `GET` | `/users` | 管理员 | 获取用户列表 |
| `POST` | `/users` | 管理员 | 创建用户 |
| `PATCH` | `/users/:id` | 管理员 | 修改用户 |
| `GET` | `/team-members` | 已认证 | 获取可分配任务的启用成员 |
| `GET` | `/api-keys` | 已认证 | 获取自己的 API Key 列表 |
| `POST` | `/api-keys` | 已认证 | 创建 API Key，可限定到指定项目 |
| `PATCH` | `/api-keys/:id` | Key 所有人 | 修改 Key 的名称和项目范围 |
| `DELETE` | `/api-keys/:id` | Key 所有人 | 撤销 API Key |
| `GET` | `/projects` | 已认证 | 获取当前账号可见的项目列表 |
| `POST` | `/projects` | 已认证 | 创建项目，创建人成为项目管理员 |
| `GET` | `/projects/:id` | 项目查看权限 | 获取项目详情 |
| `PATCH` | `/projects/:id` | 项目管理员 | 修改项目资料和可见范围 |
| `DELETE` | `/projects/:id` | 项目管理员 | 删除项目及其更新 |
| `GET` | `/projects/:id/members` | 项目查看权限 | 获取项目成员列表 |
| `POST` | `/projects/:id/members` | 项目管理员 | 添加项目成员或调整已有成员角色 |
| `PATCH` | `/projects/:id/members/:userId` | 项目管理员 | 修改成员的项目角色 |
| `DELETE` | `/projects/:id/members/:userId` | 项目管理员 | 将成员移出项目 |
| `GET` | `/projects/:id/todos` | 项目查看权限 | 查询项目团队待办 |
| `POST` | `/projects/:id/todos` | 项目编辑权限 | 创建团队待办 |
| `PATCH` | `/todos/:id` | 项目编辑权限 | 修改或推进团队待办 |
| `DELETE` | `/todos/:id` | 创建人或项目管理员 | 删除团队待办 |
| `GET` | `/projects/:id/updates` | 项目查看权限 | 查询项目更新记录 |
| `POST` | `/projects/:id/updates` | 项目编辑权限 | 提交更新记录 |
| `PATCH` | `/updates/:id` | 作者或项目管理员 | 修改更新记录 |
| `DELETE` | `/updates/:id` | 作者或项目管理员 | 删除更新记录 |

## 数据格式

### 用户对象

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | number | 用户 ID |
| `email` | string | 登录邮箱 |
| `name` | string | 显示名称 |
| `role` | string | `admin` 或 `member` |
| `status` | string | `active` 或 `disabled` |
| `projectScope` | string | 项目范围：`all`（可以看到全部团队可见项目）或 `assigned`（只能看到被加入的项目） |
| `createdAt` | string | 创建时间（UTC） |

### 项目对象

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | number | 项目 ID |
| `name` | string | 项目名称 |
| `description` | string | 项目描述 |
| `status` | string | `active` 或 `archived` |
| `visibility` | string | `team`（团队可见）或 `restricted`（仅指定成员） |
| `currentVersion` | string | 当前版本号 |
| `createdBy` | number | 创建人 ID |
| `createdAt` | string | 创建时间（UTC） |
| `updatedAt` | string | 最后更新时间（UTC） |
| `updateCount` | number | 更新记录数；项目列表接口返回准确汇总值 |
| `openTodoCount` | number | 未完成待办数；项目列表接口返回准确汇总值 |
| `memberCount` | number | 项目成员数量；项目列表接口返回准确汇总值 |
| `myRole` | string \| null | 当前调用者在项目中的角色：`viewer`、`editor` 或 `manager` |

### 更新记录对象

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | number | 更新记录 ID |
| `projectId` | number | 所属项目 ID |
| `type` | string | 更新类型，见下方枚举 |
| `title` | string | 更新标题 |
| `content` | string | 详细说明 |
| `version` | string \| null | 对应版本号 |
| `affectedScope` | string \| null | 影响范围 |
| `createdVia` | string | `web`（JWT）或 `api`（API Key） |
| `createdAt` | string | 创建时间（UTC） |
| `author` | object | 作者的 `id`、`name` 和 `email` |

时间字段当前采用 SQLite UTC 文本格式，例如 `2026-08-10 09:30:00`。

### 更新类型枚举

| 值 | 中文含义 | 典型用途 |
| --- | --- | --- |
| `feature` | 功能新增 | 新增业务功能或能力 |
| `bugfix` | Bug 修复 | 修复缺陷或异常 |
| `improvement` | 功能优化 | 改进已有流程或体验 |
| `ui` | 界面调整 | UI、交互或样式修改 |
| `performance` | 性能优化 | 提速、降低资源占用 |
| `docs` | 文档更新 | 文档和说明变更 |
| `config` | 配置变更 | 环境、部署或参数调整 |
| `breaking` | 破坏性变更 | 存在不兼容影响的修改 |
| `other` | 其他 | 不属于以上类型的更新 |

### 团队待办对象

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` / `projectId` | number | 待办 ID / 所属项目 ID |
| `title` | string | 待办标题 |
| `description` | string | 任务说明 |
| `status` | string | `todo`、`in_progress` 或 `done` |
| `priority` | string | `low`、`medium`、`high` 或 `urgent` |
| `dueDate` | string \| null | 截止日期，格式为 `YYYY-MM-DD` |
| `assignee` | object \| null | 负责人 `id`、`name` 和 `email` |
| `creator` | object | 创建人 `id`、`name` 和 `email` |
| `createdAt` / `updatedAt` | string | 创建时间 / 最后修改时间（UTC） |

## 认证接口

### 登录

`POST /auth/login`

请求体：

| 字段 | 必填 | 规则 |
| --- | --- | --- |
| `email` | 是 | 有效邮箱地址 |
| `password` | 是 | 非空字符串 |

```bash
curl -X POST "$API_BASE_URL/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"<管理员密码>"}'
```

成功响应 `200`：

```json
{
  "token": "<JWT_TOKEN>",
  "user": {
    "id": 1,
    "email": "admin@example.com",
    "name": "系统管理员",
    "role": "admin",
    "status": "active",
    "createdAt": "2026-08-10 09:00:00"
  }
}
```

登录失败返回 `401`；账号被停用返回 `403`。

### 获取当前用户

`GET /auth/me`

```bash
curl "$API_BASE_URL/auth/me" \
  -H 'Authorization: Bearer <JWT_TOKEN>'
```

成功响应 `200`：`{"user": <用户对象>}`。

## 用户管理

以下接口仅管理员可调用。

### 获取用户列表

`GET /users`

```bash
curl "$API_BASE_URL/users" \
  -H 'Authorization: Bearer <JWT_TOKEN>'
```

成功响应 `200`：`{"users": [<用户对象>]}`。

### 创建用户

`POST /users`

| 字段 | 必填 | 规则 |
| --- | --- | --- |
| `email` | 是 | 有效且未被占用的邮箱 |
| `name` | 是 | 1～50 个字符 |
| `password` | 是 | 至少 8 个字符 |
| `role` | 否 | `admin` 或 `member`，默认 `member` |
| `projectScope` | 否 | `assigned`（默认，只能看到被加入的项目）或 `all`（可以看到全部团队可见项目） |

```bash
curl -X POST "$API_BASE_URL/users" \
  -H 'Authorization: Bearer <JWT_TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "email": "developer@example.com",
    "name": "开发成员",
    "password": "<至少8位密码>",
    "role": "member",
    "projectScope": "assigned"
  }'
```

成功响应 `201`：`{"user": <用户对象>}`。邮箱重复返回 `409`。

> 新成员的默认项目范围是 `assigned`，创建后只能看到被加入的项目。需要在对应项目的“成员权限”里添加该用户（或调用 `POST /projects/:id/members`）后，他才能看到该项目。

### 修改用户

`PATCH /users/:id`

请求体可按需提交 `name`、`role`、`status`、`password`、`projectScope`：

```bash
curl -X PATCH "$API_BASE_URL/users/2" \
  -H 'Authorization: Bearer <JWT_TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{"name":"新名称","status":"active"}'
```

- `role`：`admin` 或 `member`。
- `status`：`active` 或 `disabled`。
- `password`：至少 8 个字符。
- `projectScope`：`assigned` 或 `all`，修改后立即影响该账号可见的项目范围。
- 当前管理员不能停用自己，也不能降低自己的管理员权限。

成功响应 `200`：`{"user": <用户对象>}`。

### 获取可分配的团队成员

`GET /team-members`

所有已认证用户可调用，仅返回状态为 `active` 的用户，适合填充待办负责人下拉列表。成功响应 `200`：

```json
{
  "members": [
    { "id": 1, "name": "系统管理员", "email": "admin@example.com" }
  ]
}
```

## API Key 管理

### 获取自己的 API Key

`GET /api-keys`

```bash
curl "$API_BASE_URL/api-keys" \
  -H 'Authorization: Bearer <JWT_TOKEN>'
```

成功响应 `200`：

```json
{
  "keys": [
    {
      "id": 1,
      "name": "生产环境部署",
      "prefix": "yd_ab12cd34",
      "scope": "assigned",
      "projects": [{ "id": 3, "name": "星河商城", "visibility": "team" }],
      "lastUsedAt": null,
      "createdAt": "2026-08-10 09:10:00"
    }
  ]
}
```

列表不会返回完整 Key，只返回便于识别的前缀。`scope` 为 `all` 时 `projects` 为空数组，表示该 Key 可以访问创建人可见的全部项目；`scope` 为 `assigned` 时，`projects` 列出该 Key 允许访问的项目。

### 创建 API Key

`POST /api-keys`

| 字段 | 必填 | 规则 |
| --- | --- | --- |
| `name` | 是 | 1～50 个字符 |
| `scope` | 否 | `all`（默认，全部可见项目）或 `assigned`（仅 `projectIds` 中的项目） |
| `projectIds` | `assigned` 时必填 | 项目 ID 数组，最多 200 个；每个项目都必须对创建人可见 |

```bash
curl -X POST "$API_BASE_URL/api-keys" \
  -H 'Authorization: Bearer <JWT_TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{"name":"GitHub Actions","scope":"assigned","projectIds":[3]}'
```

成功响应 `201`：

```json
{
  "key": {
    "id": 2,
    "name": "GitHub Actions",
    "prefix": "yd_1a2b3c4d",
    "scope": "assigned",
    "projects": [{ "id": 3, "name": "星河商城", "visibility": "team" }],
    "value": "yd_<完整API_KEY，仅本次返回>"
  }
}
```

> 限定项目的 Key 只能查询和写入 `projectIds` 中的项目：其他项目在 `GET /projects` 中不可见，直接访问返回 `403`。`scope` 为 `assigned` 但没有传 `projectIds` 时返回 `400`。

### 修改 API Key 范围

`PATCH /api-keys/:id`

请求体可按需提交 `name`、`scope`、`projectIds`。把 `scope` 改为 `all` 会清空项目白名单；保持 `assigned` 但不传 `projectIds` 时沿用当前已选项目。

```bash
curl -X PATCH "$API_BASE_URL/api-keys/2" \
  -H 'Authorization: Bearer <JWT_TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{"projectIds":[3,5]}'
```

成功响应 `200`：`{"key": <Key 对象，含 scope 与 projects>}`。

### 撤销 API Key

`DELETE /api-keys/:id`

只能撤销当前用户自己的 Key。成功返回 `204`，响应体为空；Key 不存在或已撤销返回 `404`。

## 项目接口

### 获取项目列表

`GET /projects`

```bash
curl "$API_BASE_URL/projects" \
  -H 'Authorization: Bearer <TOKEN>'
```

成功响应 `200`：`{"projects": [<项目对象>]}`，按最后更新时间倒序排列。

只返回当前账号有权访问的项目：系统管理员可以看到全部项目，其他账号只能看到团队可见项目，以及自己出现在成员列表中的受限项目。每个项目的 `myRole` 表示当前账号在该项目中的实际角色。

### 创建项目

`POST /projects`

| 字段 | 必填 | 规则 |
| --- | --- | --- |
| `name` | 是 | 1～80 个字符 |
| `description` | 否 | 最多 500 个字符，默认空字符串 |
| `currentVersion` | 否 | 最多 30 个字符，默认 `v0.1.0` |
| `visibility` | 否 | `team`（团队可见，默认）或 `restricted`（仅指定成员） |

```bash
curl -X POST "$API_BASE_URL/projects" \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "星河商城",
    "description": "面向用户的综合电商平台",
    "currentVersion": "v1.0.0",
    "visibility": "team"
  }'
```

成功响应 `201`：`{"project": <项目对象>}`。

创建人会自动成为该项目的 `manager`，并且不能被降级或移除。项目名称忽略首尾空格和英文大小写后必须全局唯一；如果名称已被其他项目占用，返回 `409`：`{"error":"项目名称已存在"}`；如果该名称对应的项目当前账号无权访问，则返回 `409`：`{"error":"项目名称已存在，但当前账号没有该项目的访问权限"}`。

### 获取项目详情

`GET /projects/:id`

成功响应 `200`：`{"project": <项目对象>}`；项目不存在返回 `404`，项目存在但当前账号没有查看权限时返回 `403`。

> 当前单个项目的创建、详情和修改响应中，`updateCount` 固定为 `0`；需要准确数量时请使用项目列表接口。

### 修改项目

`PATCH /projects/:id`

请求体可按需提交 `name`、`description`、`currentVersion`、`status` 或 `visibility`。`status` 支持 `active` 和 `archived`，`visibility` 支持 `team` 和 `restricted`。仅项目管理员（含系统管理员）可以调用。

```bash
curl -X PATCH "$API_BASE_URL/projects/1" \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{"description":"新的项目说明","status":"active"}'
```

成功响应 `200`：`{"project": <项目对象>}`。

如果新名称与其他项目冲突，返回 `409`：`{"error":"项目名称已存在"}`。

### 删除项目

`DELETE /projects/:id`

仅项目管理员或系统管理员可调用。成功返回 `204`，响应体为空。

> 删除项目会级联删除其全部更新记录和团队待办，当前没有恢复接口。调用前请确认项目 ID。

## 项目成员接口

项目成员用于控制受限项目的访问，以及在团队可见项目中限制个别成员的权限。

### 获取项目成员

`GET /projects/:id/members`

需要项目查看权限。成功响应 `200`：

```json
{
  "visibility": "restricted",
  "myRole": "manager",
  "members": [
    {
      "id": 12,
      "projectId": 3,
      "userId": 5,
      "role": "manager",
      "createdAt": "2026-12-04 06:20:00",
      "user": { "id": 5, "name": "张三", "email": "zhangsan@example.com", "status": "active" }
    }
  ]
}
```

| 成员字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` / `projectId` / `userId` | number | 成员关系 ID / 项目 ID / 用户 ID |
| `role` | string | `viewer`、`editor` 或 `manager` |
| `createdAt` | string | 加入项目时间（UTC） |
| `user` | object | 成员的 `id`、`name`、`email` 和账号 `status` |

### 添加或调整项目成员

`POST /projects/:id/members`

需要项目管理员权限。

| 字段 | 必填 | 规则 |
| --- | --- | --- |
| `userId` | 是 | 目标用户 ID，必须处于启用状态 |
| `role` | 否 | `viewer`（默认）、`editor` 或 `manager` |

```bash
curl -X POST "$API_BASE_URL/projects/3/members" \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{"userId":5,"role":"viewer"}'
```

新成员返回 `201`：`{"member": <成员对象>}`；该用户已在成员列表中时按新角色更新并返回 `200`。

### 修改成员角色

`PATCH /projects/:id/members/:userId`

请求体必须包含 `role`。需要项目管理员权限。成功返回 `200`：`{"member": <成员对象>}`。

### 移除项目成员

`DELETE /projects/:id/members/:userId`

需要项目管理员权限。成功返回 `204`，响应体为空。

> 项目创建人不能被降级或移除，返回 `400`；目标用户不是项目成员时返回 `404`。把成员移出 `restricted` 项目后，该用户的 JWT 和 API Key 会立即失去此项目访问权限。

## 更新记录接口

### 查询项目更新记录

`GET /projects/:id/updates`

可选查询参数：

| 参数 | 说明 |
| --- | --- |
| `type` | 按更新类型精确筛选 |
| `search` | 模糊搜索标题、正文或版本号 |
| `createdFrom` | 起始时间（ISO 8601，含） |
| `createdBefore` | 结束时间（ISO 8601，不含） |

```bash
curl --get "$API_BASE_URL/projects/1/updates" \
  -H 'Authorization: Bearer <TOKEN>' \
  --data-urlencode 'type=bugfix' \
  --data-urlencode 'search=支付' \
  --data-urlencode 'createdFrom=2026-08-01T00:00:00.000Z' \
  --data-urlencode 'createdBefore=2026-09-01T00:00:00.000Z'
```

成功响应 `200`：`{"updates": [<更新记录对象>]}`。结果按创建时间倒序排列，最多返回 500 条，当前不支持分页；`createdFrom` 不得晚于 `createdBefore`。

### 提交更新记录

`POST /projects/:id/updates`

| 字段 | 必填 | 规则 |
| --- | --- | --- |
| `type` | 是 | 必须是更新类型枚举之一 |
| `title` | 是 | 1～120 个字符 |
| `content` | 否 | 最多 3000 个字符，默认空字符串 |
| `version` | 否 | 最多 30 个字符，可为 `null` |
| `affectedScope` | 否 | 最多 120 个字符，可为 `null` |

```bash
curl -X POST "$API_BASE_URL/projects/1/updates" \
  -H 'Authorization: Bearer <API_KEY>' \
  -H 'Content-Type: application/json' \
  -d '{
    "type": "feature",
    "title": "新增订单批量导出功能",
    "content": "支持按筛选条件导出 Excel 文件。",
    "version": "v2.4.0",
    "affectedScope": "订单中心"
  }'
```

成功响应 `201`：`{"update": <更新记录对象>}`。

提交的版本高于项目当前版本时，项目的 `currentVersion` 会自动更新；补录较旧版本不会使当前版本回退。版本比较提取前三段数字，例如 `v2.4.0`。

### 修改更新记录

`PATCH /updates/:id`

作者本人或管理员可调用。请求体可按需提交 `type`、`title`、`content`、`version`、`affectedScope`，未提交的字段保持不变。

```bash
curl -X PATCH "$API_BASE_URL/updates/10" \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{"title":"修正后的标题","affectedScope":null}'
```

成功响应 `200`：`{"update": <更新记录对象>}`。非作者的普通成员调用返回 `403`。

> 修改更新记录的 `version` 不会重新计算项目的 `currentVersion`。

### 删除更新记录

`DELETE /updates/:id`

作者本人或管理员可调用。成功返回 `204`，响应体为空；记录不存在返回 `404`。

## 团队待办接口

待办属于具体项目，所有已认证成员共享查看并可修改内容或推进状态。删除权限仅限创建人或管理员。

### 查询项目待办

`GET /projects/:id/todos`

支持 `status`、`priority` 精确筛选和 `search` 标题/说明模糊搜索，最多返回 500 条。示例：

```bash
curl --get "$API_BASE_URL/projects/1/todos" \
  -H 'Authorization: Bearer <TOKEN>' \
  --data-urlencode 'status=in_progress' \
  --data-urlencode 'priority=high'
```

成功响应 `200`：`{"todos": [<团队待办对象>]}`。

### 创建团队待办

`POST /projects/:id/todos`

`title` 必填，1～120 个字符；`description` 最多 1000 个字符。`status` 默认 `todo`，`priority` 默认 `medium`；`assigneeId` 必须是启用用户 ID，也可传 `null`；`dueDate` 使用 `YYYY-MM-DD` 或 `null`。

```bash
curl -X POST "$API_BASE_URL/projects/1/todos" \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "title":"整理发布检查清单",
    "description":"确认文档、测试与回滚步骤",
    "priority":"high",
    "dueDate":"2026-08-12",
    "assigneeId":2
  }'
```

成功响应 `201`：`{"todo": <团队待办对象>}`。

### 修改或推进待办

`PATCH /todos/:id`

所有已认证成员可按需提交 `title`、`description`、`status`、`priority`、`dueDate` 或 `assigneeId`，未提交字段保持不变。只推进状态时可提交：

```bash
curl -X PATCH "$API_BASE_URL/todos/10" \
  -H 'Authorization: Bearer <TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{"status":"done"}'
```

成功响应 `200`：`{"todo": <团队待办对象>}`。

### 删除团队待办

`DELETE /todos/:id`

创建人或管理员可调用。成功返回 `204`；其他普通成员返回 `403`。

## 错误响应

错误统一返回 JSON：

```json
{
  "error": "错误原因"
}
```

| 状态码 | 含义 | 常见原因 |
| --- | --- | --- |
| `200` | 请求成功 | 查询或修改完成 |
| `201` | 创建成功 | 用户、API Key、项目或更新已创建 |
| `204` | 操作成功，无响应体 | 撤销 Key 或删除资源 |
| `400` | 请求参数错误 | 字段缺失、长度或枚举不合法 |
| `401` | 认证失败 | 未提供凭证、JWT 过期、Key 无效 |
| `403` | 权限不足 | 未加入受限项目、项目角色为只读、非记录作者、账号已停用 |
| `404` | 资源不存在 | ID 错误、资源已删除或 Key 已撤销 |
| `409` | 资源冲突 | 创建用户时邮箱已存在，或项目名称重复 |
| `500` | 服务器内部错误 | 未处理的服务端异常 |

单个 JSON 请求体最大为 1 MB。接口当前没有速率限制，也没有批量提交或分页接口。

## 自动化调用示例

首次接入时按以下顺序操作：管理员登录并取得 JWT，创建项目并记录 `project.id`，再创建 API Key 并安全保存 `key.value`。生产脚本只需使用 API Key 提交更新：

```bash
curl -X POST "$API_BASE_URL/projects/<PROJECT_ID>/updates" \
  -H 'Authorization: Bearer <API_KEY>' \
  -H 'Content-Type: application/json' \
  -d '{
    "type":"bugfix",
    "title":"修复登录超时问题",
    "content":"调整会话刷新逻辑。",
    "version":"v1.0.1",
    "affectedScope":"用户认证"
  }'
```

接入 CI/CD 时，建议把 `API_BASE_URL`、`PROJECT_ID` 和 `API_KEY` 保存为流水线环境变量或 Secret，并为不同调用方分别创建 Key，便于单独撤销和审计。
