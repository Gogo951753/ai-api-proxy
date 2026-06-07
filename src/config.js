import 'dotenv/config';

/**
 * 应用配置
 * 所有配置通过环境变量注入，支持 .env 文件
 */
const config = {
  // 服务端口
  port: parseInt(process.env.PORT || '8080', 10),

  // 代理认证
  auth: {
    token: process.env.PROXY_AUTH_TOKEN || '',
    get enabled() {
      return !!this.token;
    },
  },

  // 上游 AI 提供商配置
  upstreams: {
    openai: {
      apiKey: process.env.OPENAI_API_KEY || '',
      baseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com').replace(/\/+$/, ''),
      authHeader: 'Authorization',
      getAuthValue: () => `Bearer ${process.env.OPENAI_API_KEY}`,
      isConfigured: () => !!process.env.OPENAI_API_KEY,
    },
    anthropic: {
      apiKey: process.env.ANTHROPIC_API_KEY || '',
      baseUrl: (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, ''),
      authHeader: 'x-api-key',
      getAuthValue: () => process.env.ANTHROPIC_API_KEY,
      isConfigured: () => !!process.env.ANTHROPIC_API_KEY,
    },
    google: {
      apiKey: process.env.GOOGLE_API_KEY || '',
      baseUrl: (process.env.GOOGLE_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/+$/, ''),
      authType: 'query',   // Google uses query param "key" instead of header
      authQuery: 'key',
      isConfigured: () => !!process.env.GOOGLE_API_KEY,
    },
  },

  // 速率限制
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10),
    max: parseInt(process.env.RATE_LIMIT_MAX || '60', 10),
  },

  // 是否允许无认证的请求（仅当 PROXY_AUTH_TOKEN 未设置时）
  get allowUnauthenticated() {
    return !this.auth.token;
  },
};

export default config;
