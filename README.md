# 项目更新中心

一个面向团队和自动化脚本的项目更新记录管理平台。支持多项目时间线、更新分类、用户管理以及 API Key 调用。

## Docker 启动

```bash
cp .env.example .env
# 修改 .env 中的管理员密码和 JWT_SECRET
docker compose up -d --build
```

打开 [http://localhost:3000](http://localhost:3000)。如果没有创建 `.env`，开发环境默认账号为：

- 邮箱：`admin@example.com`
- 密码：`admin123456`

首次登录后建议立即修改 Docker 环境变量。管理员只会在数据库中不存在时自动创建，修改环境变量不会覆盖已有账号。

数据保存在 Docker 命名卷 `project-update-center-data` 中，重建容器不会丢失。

## 主要功能

- 创建、切换、编辑、归档和删除项目
- 按类型、关键词查看更新记录，并在后台直接修改或删除记录
- 通过网页或 API 提交更新
- 管理员创建、启用和停用成员
- 每位成员创建、撤销自己的 API Key
- 桌面端三栏工作台与移动端响应式布局

完整接口示例见 [API.md](./API.md)。

## 本地开发

```bash
npm install
npm run dev
```

前端开发服务器使用 `5173` 端口，API 使用 `3000` 端口。

## 测试

```bash
npm test
npm run build
docker compose config
```
