# 项目更新中心 API

基础地址：`http://localhost:3000/api`

网页登录返回的 JWT 和页面创建的 API Key 均放在请求头：

```http
Authorization: Bearer <TOKEN 或 yd_xxx>
Content-Type: application/json
```

API Key 只在创建时返回一次。推荐每个调用方单独创建一个 Key，泄露后可独立撤销。

## 认证与用户

### 登录

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"admin123456"}'
```

### 创建用户（仅管理员）

`POST /users`

```json
{
  "name": "张明",
  "email": "zhang@example.com",
  "password": "password123",
  "role": "member"
}
```

### 创建 API Key

`POST /api-keys`

```json
{ "name": "GitHub Actions" }
```

## 项目

### 获取全部项目

`GET /projects`

### 创建项目

`POST /projects`

```json
{
  "name": "星河商城",
  "description": "面向用户的综合电商平台",
  "currentVersion": "v1.0.0"
}
```

### 修改项目

`PATCH /projects/:id`

按需提交 `name`、`description`、`currentVersion` 或 `status`。`status` 支持 `active` 和 `archived`。

### 删除项目（仅管理员）

`DELETE /projects/:id`

删除项目时会同时删除该项目下的全部更新记录。

## 更新记录

更新类型支持：`feature`、`bugfix`、`improvement`、`ui`、`performance`、`docs`、`config`、`breaking`、`other`。

### 查询项目更新

`GET /projects/:projectId/updates?type=bugfix&search=支付`

### 提交更新

`POST /projects/:projectId/updates`

```bash
curl -X POST http://localhost:3000/api/projects/1/updates \
  -H 'Authorization: Bearer yd_请替换为你的APIKey' \
  -H 'Content-Type: application/json' \
  -d '{
    "type": "feature",
    "title": "新增订单批量导出功能",
    "content": "支持按筛选条件导出 Excel 文件。",
    "version": "v2.4.0",
    "affectedScope": "订单中心"
  }'
```

### 修改或删除更新

- `PATCH /updates/:id`：作者本人或管理员可修改。
- `DELETE /updates/:id`：作者本人或管理员可删除。

修改接口支持只提交需要变更的字段，不会清空未提交的标题、说明、版本或影响范围。

成功创建返回 `201`，参数错误返回 `400`，认证失败返回 `401`，权限不足返回 `403`，资源不存在返回 `404`。
