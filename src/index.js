import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';

import config from './config.js';
import { handleProxy } from './proxy.js';

// ============================================================
// Express 应用
// ============================================================

const app = express();

// ---------- 基础中间件 ----------
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(morgan(':method :url :status :response-time ms - :res[content-length]'));

// ---------- 速率限制 ----------
if (config.rateLimit.max > 0) {
  const limiter = rateLimit({
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'rate_limit_exceeded',
      message: '请求过于频繁，请稍后重试',
    },
  });
  app.use(limiter);
}

// ---------- 认证中间件 ----------
app.use((req, res, next) => {
  // 健康检查和管理接口不需要认证
  if (req.path === '/health' || req.path === '/') {
    return next();
  }

  if (config.auth.enabled) {
    const authHeader = req.headers['authorization'];
    if (!authHeader || authHeader !== `Bearer ${config.auth.token}`) {
      return res.status(401).json({
        error: 'unauthorized',
        message: '缺少或无效的认证令牌。请在 Authorization 头中使用 Bearer Token。',
      });
    }
  }

  next();
});

// ============================================================
// 路由
// ============================================================

// 健康检查
app.get('/', (_req, res) => {
  res.json({
    service: 'AI API Proxy',
    version: '1.0.0',
    status: 'running',
    providers: Object.entries(config.upstreams)
      .filter(([, u]) => u.isConfigured())
      .map(([name]) => name),
  });
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 配置检查（需要认证）
app.get('/config', (_req, res) => {
  res.json({
    providers: Object.entries(config.upstreams).reduce((acc, [name, u]) => {
      acc[name] = { configured: u.isConfigured(), baseUrl: u.baseUrl };
      return acc;
    }, {}),
    auth: config.auth.enabled ? 'enabled' : 'disabled',
    rateLimit: `${config.rateLimit.max} req / ${config.rateLimit.windowMs}ms`,
  });
});

// ---------- 代理路由（通配） ----------
app.all('/*', handleProxy);

// ---------- 错误处理 ----------
app.use((err, _req, res, _next) => {
  console.error('[Error]', err.message);
  res.status(err.status || 500).json({
    error: 'internal_error',
    message: process.env.NODE_ENV === 'production'
      ? '服务器内部错误'
      : err.message,
  });
});

// ============================================================
// 启动服务器
// ============================================================

app.listen(config.port, () => {
  console.log(`\n  🚀 AI API Proxy 已启动`);
  console.log(`  📡 端口: ${config.port}`);
  console.log(`  🔐 认证: ${config.auth.enabled ? '已启用' : '未启用（不推荐）'}`);
  console.log(`  ⚡ 已配置的上游:`);
  for (const [name, upstream] of Object.entries(config.upstreams)) {
    const status = upstream.isConfigured() ? '✅' : '❌';
    console.log(`     ${status} ${name.padEnd(12)} ${upstream.baseUrl}`);
  }
  console.log(`\n  使用方式:`);
  console.log(`   OpenAI:    POST /openai/v1/chat/completions`);
  console.log(`   Anthropic: POST /anthropic/v1/messages`);
  console.log(`   Google:    POST /google/v1beta/models/gemini-pro:generateContent`);
  console.log(`   或直接使用标准路径（自动检测）:`);
  console.log(`   POST /v1/chat/completions → OpenAI`);
  console.log(`   POST /v1/messages         → Anthropic`);
  console.log();
});
