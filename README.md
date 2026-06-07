# AI API Proxy — 智能 API 中转站

支持 OpenAI / Anthropic (Claude) / Google AI (Gemini) 的 API 代理服务，一行命令部署到 fly.dev，自带免费域名 `*.fly.dev`。

## ✨ 功能

- **多平台代理** — OpenAI、Anthropic、Google AI 三大平台统一入口
- **流式传输** — 完整支持 SSE 流式响应
- **透明转发** — 兼容原始 SDK（只需改 base_url）
- **前缀路由** — `/openai/*`、`/anthropic/*`、`/google/*` 显式路由
- **自动检测** — 直接使用标准路径（如 `/v1/chat/completions`）自动识别上游
- **安全认证** — Bearer Token 认证 + 速率限制
- **零停机部署** — Docker 容器化，fly.dev 全球边缘网络

## 🚀 快速部署

### 前提条件

- [fly.io](https://fly.io) 账号（免费）
- 安装 [flyctl](https://fly.io/docs/flyctl/install/)

### 部署步骤

```bash
# 1. 克隆仓库
git clone https://github.com/your/ai-api-proxy.git && cd ai-api-proxy

# 2. 创建 fly.io 应用
fly launch --no-deploy

# 3. 设置 API Key（至少设置一个）
fly secrets set OPENAI_API_KEY=sk-xxxxx
fly secrets set ANTHROPIC_API_KEY=sk-ant-xxxxx
fly secrets set GOOGLE_API_KEY=xxxxx

# 4. 设置代理认证 Token（强烈建议）
fly secrets set PROXY_AUTH_TOKEN=sk-proxy-your-secret-token

# 5. 部署
fly deploy

# 6. 验证
curl https://your-app.fly.dev/health
```

### 首次初始化（如果尚未创建 fly.toml）

```bash
fly launch --region hkg --name your-app-name
fly secrets set PROXY_AUTH_TOKEN=sk-proxy-xxx OPENAI_API_KEY=sk-xxx
fly deploy
```

## 📖 使用方式

### 配置客户端

将各 AI SDK 的 base_url 指向你的代理地址即可：

**OpenAI Python SDK:**
```python
from openai import OpenAI
client = OpenAI(
    base_url="https://your-app.fly.dev/openai/v1",  # 或直接 /v1
    api_key="sk-proxy-your-secret-token",  # 代理的认证 Token
)
```

**Anthropic Python SDK:**
```python
from anthropic import Anthropic
client = Anthropic(
    base_url="https://your-app.fly.dev/anthropic",
    api_key="sk-proxy-your-secret-token",
)
```

**Google AI SDK:**
```python
import google.generativeai as genai
genai.configure(
    api_key="sk-proxy-your-secret-token",  # 代理的认证 Token
    transport="rest",
    client_options={"api_endpoint": "your-app.fly.dev/google"},
)
```

### 直接调用

```bash
# OpenAI Chat
curl https://your-app.fly.dev/openai/v1/chat/completions \
  -H "Authorization: Bearer sk-proxy-token" \
  -H "Content-Type: application/json" \
  -d '{"model":"gpt-4","messages":[{"role":"user","content":"Hello"}]}'

# Anthropic Claude
curl https://your-app.fly.dev/anthropic/v1/messages \
  -H "Authorization: Bearer sk-proxy-token" \
  -H "x-api-key: sk-ant-xxx" \
  -H "Content-Type: application/json" \
  -d '{"model":"claude-3-opus-20240229","max_tokens":1000,"messages":[{"role":"user","content":"Hello"}]}'

# 流式请求（添加 stream: true）
curl -N https://your-app.fly.dev/v1/chat/completions \
  -H "Authorization: Bearer sk-proxy-token" \
  -H "Content-Type: application/json" \
  -d '{"model":"gpt-4","stream":true,"messages":[{"role":"user","content":"Hello"}]}'
```

## ⚙️ 配置项

| 环境变量 | 说明 | 必需 |
|---------|------|------|
| `PROXY_AUTH_TOKEN` | 代理认证 Token | 强烈建议 |
| `OPENAI_API_KEY` | OpenAI API Key | 按需 |
| `ANTHROPIC_API_KEY` | Anthropic API Key | 按需 |
| `GOOGLE_API_KEY` | Google AI API Key | 按需 |
| `RATE_LIMIT_WINDOW_MS` | 速率限制时间窗口（默认 60000） | 可选 |
| `RATE_LIMIT_MAX` | 窗口内最大请求数（默认 60） | 可选 |

## 🏗 项目结构

```
ai-proxy/
├── src/
│   ├── index.js    # Express 服务入口
│   ├── config.js   # 配置管理
│   └── proxy.js    # 核心代理转发逻辑
├── Dockerfile      # 容器构建
├── fly.toml        # fly.dev 部署配置
├── package.json
└── .env.example
```

## 📝 许可证

MIT
