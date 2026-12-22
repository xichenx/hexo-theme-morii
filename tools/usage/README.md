# Morii 站点使用统计接收服务

接收服务按正式站点地址去重，支持默认构建上报和既有签名部署上报。接收服务和私有看板共用 `morii-usage` Worker 及 D1 数据库。

1. 将 `wrangler.example.json` 复制为本地 `wrangler.json`，填写现有的 D1 数据库名称和 ID。全新部署可以先创建一个 `morii-usage` 数据库。
2. 执行 `npx wrangler d1 execute morii-usage --remote --file=schema.sql` 初始化数据表，再运行 `npx wrangler d1 migrations apply morii-usage --remote`。已有数据库直接执行迁移。设置高熵随机密钥 `MORII_USAGE_SIGNING_KEY` 为 Worker Secret，再部署 Worker。
3. 如需兼容既有签名流水线，在维护环境以同一个密钥设置 `MORII_USAGE_SIGNING_KEY`，执行 `node issue-token.cjs <博客正式网址>`，将结果交给自愿参与的站长。令牌仅用于该站点的构建环境。签名密钥只由接收方保管。
4. 签名流水线将 Worker 的 `/v1/installations` HTTPS 地址放在生产流水线的 `MORII_USAGE_ENDPOINT`，令牌放在私密环境变量 `MORII_USAGE_TOKEN`。`hexo deploy` 完成后会自动上报，其他发布流程可在部署成功后运行 `npx hexo morii:report-usage`。

```json
{
  "name": "morii-usage",
  "main": "service.mjs",
  "compatibility_date": "2026-11-27",
  "rules": [
    { "type": "Text", "globs": ["**/*.css", "**/*.sql"], "fallthrough": true }
  ],
  "d1_databases": [{
    "binding": "DB",
    "database_name": "morii-usage",
    "database_id": "YOUR_D1_DATABASE_ID"
  }],
  "ratelimits": [{
    "name": "USAGE_RATE_LIMITER",
    "namespace_id": "1001",
    "simple": { "limit": 30, "period": 60 }
  }]
}
```

先应用 D1 迁移，再部署 Worker。给自动上报的 `USAGE_RATE_LIMITER` 选用该 Cloudflare 账户内独立的命名空间编号。`/v2/installations` 仅接收 POST，服务端按请求来源限速，请求 IP 不写入统计表。已有签名记录仍由签名上报更新，自动和签名上报共用站点主键。普通自动上报无需令牌，结果应视为自报站点估计值。

在 Cloudflare 控制台打开 **D1 SQL Database → morii-usage → Console**，执行 `stats.sql` 中的查询。也可在本目录运行 `npx wrangler d1 execute morii-usage --remote --command="$(cat stats.sql)"` 查看累计去重站点数、近 30 天活跃站点数、版本分布、按周和按月的新增站点数，以及按上报方式分组的站点数。周从星期一开始，周与月均按 UTC 划分，只列出有新增记录的时段。

站点按正式网址的主机和子目录做 SHA-256 去重。首次收到新站点时，接收端记录 `first_seen`。重复上报更新最后上报时间、版本和本次构建来源，保留首次上报时间。迁移前的站点继续计入累计站点数，首次上报时间保持未知，并单独显示为 `unknown_first_seen_sites`。

上报来源由客户端标记为 `ci` 或 `direct`，分别表示识别为 CI 的构建和其他部署或手动命令。看板按站点最新一次上报方式聚合，缺失时显示「来源未记录」。

接收服务写入站点标识、主题版本、首次和最后上报时间、签名标记和上报来源。限速仅在请求处理中使用 IP。历史迁移创建的地区字段仍保留在表结构中。站点标识在网址已知时可重新计算，应视作去标识化数据。Worker 不提供公开数据查询接口。若站长要求删除，维护者可计算对应站点标识后从 D1 中移除该行。

[Cloudflare D1 部署文档](https://developers.cloudflare.com/d1/get-started/)

## 私有统计看板

看板在同一个 Worker 的 `/` 提供 GitHub 登录，使用 `stats.sql` 查询现有 D1 数据。部署前确认数据库已应用接收服务的迁移。

1. 在 GitHub 注册一个专用于看板的 OAuth App。主页填写 `morii-usage` 的生产 HTTPS origin，授权回调填写该地址加上 `/auth/callback`。
2. 在同一份 `wrangler.json` 里填写 `DASHBOARD_ORIGIN`（末尾无斜杠）、`GITHUB_CLIENT_ID`、管理员的固定数字用户 ID 和用户名。对 `morii-usage` 设置 `DASHBOARD_EMAIL`（管理员在 GitHub 已验证的邮箱）、`GITHUB_CLIENT_SECRET` 和 `DASHBOARD_SESSION_KEY`（例如用 `openssl rand -base64 32` 生成）。使用 Cloudflare 的加密 Secret 绑定。
3. 执行 `npx wrangler deploy`。用指定账号登录检查各项汇总，再验证未登录和不同账号的访问。看板响应禁止缓存，预览 URL 默认关闭。
4. 从独立看板迁移时，保留原来的 D1 和 `MORII_USAGE_SIGNING_KEY`。新地址登录和查询成功，且签名上报返回 `204` 并写入原 D1 后，再移除旧看板 Worker。

登录仅请求 `user:email` 权限。Worker 在 GitHub 回调中核对固定用户 ID、用户名及已验证邮箱，登录凭据保存在有效期 1 小时的签名 Cookie 中。GitHub 访问令牌仅在回调期间用于获取身份。

[GitHub OAuth 应用授权流程](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)
