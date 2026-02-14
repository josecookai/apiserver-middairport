# Gemini API Vercel 反向代理（中文）

用于解决在腾讯云日本服务器上直连 Gemini API 时出现的报错：

- `FAILED_PRECONDITION`
- `User location is not supported for the API use.`

核心思路：`clawdbot` 不再直连 Google Gemini，而是改为请求 Vercel 上的代理接口，由代理再转发到 `generativelanguage.googleapis.com`。

## 功能特性

- 透明转发 `/api/*` 到 Gemini 官方 API
- 仅允许 `GET` / `POST`
- 自动注入 Vercel 环境变量中的 `GEMINI_API_KEY`
- 清理 hop-by-hop 头（如 `host` / `content-length` / `connection`）
- 上游 30 秒超时控制（返回 `504`）
- 保留上游错误码与错误体，便于排查

## 项目结构

```txt
api/proxy.js     # Vercel Serverless Function 代理入口
vercel.json      # 路由规则：/api/* -> /api/proxy
docs/使用文档.md  # 中文使用文档（部署 + 验证 + 切换）
```

## 快速开始

1. 在 Vercel 创建项目并导入本仓库
2. 在 Vercel 项目环境变量中设置：
   - `GEMINI_API_KEY=<你的 AI Studio Key>`
3. 部署后得到域名，例如：
   - `https://your-vercel-domain.vercel.app`
4. 在 `clawdbot` 中设置：
   - `GEMINI_BASE_URL=https://your-vercel-domain.vercel.app/api`

完整步骤见：[`docs/使用文档.md`](docs/使用文档.md)

## 失败兜底

如果走 Vercel 代理后依旧出现同样的 `FAILED_PRECONDITION`，通常说明是账号/Key 级别限制，而不是服务器出口 IP 问题。

兜底方案：迁移到 Vertex AI Gemini（GCP 项目 + 受支持区域）。
