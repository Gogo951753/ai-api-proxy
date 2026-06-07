import config from './config.js';

// ============================================================
// 路径映射
// ============================================================

/** 显式前缀路由：/openai/* → OpenAI，/anthropic/* → Anthropic，等 */
const PREFIX_ROUTES = [
  { prefix: '/openai/',     upstream: 'openai',     stripPrefix: true },
  { prefix: '/anthropic/',  upstream: 'anthropic',  stripPrefix: true },
  { prefix: '/google/',     upstream: 'google',     stripPrefix: true },
];

/** 自动检测路由：根据路径后缀匹配上游 */
const DETECT_ROUTES = [
  {
    // OpenAI 路径
    patterns: [
      '/v1/chat/completions', '/v1/embeddings', '/v1/models',
      '/v1/completions', '/v1/images/', '/v1/audio/',
      '/v1/files', '/v1/fine_tuning', '/v1/moderations',
      '/v1/assistants', '/v1/threads', '/v1/vector_stores',
      '/v1/batches', '/v1/uploads',
    ],
    upstream: 'openai',
  },
  {
    // Anthropic 路径
    patterns: ['/v1/messages', '/v1/complete'],
    upstream: 'anthropic',
  },
  {
    // Google AI 路径
    patterns: ['/v1beta/', '/v1/models'],
    upstream: 'google',
  },
];

// ============================================================
// 上游检测
// ============================================================

/**
 * 检测请求应转发到哪个上游提供商
 * @param {string} path - 请求路径
 * @returns {{ upstream: string, path: string } | null}
 */
function detectUpstream(path) {
  // 1. 检查显式前缀
  for (const route of PREFIX_ROUTES) {
    if (path.startsWith(route.prefix)) {
      const stripped = route.stripPrefix
        ? '/' + path.slice(route.prefix.length)
        : path;
      return { upstream: route.upstream, path: stripped };
    }
  }

  // 2. 自动检测
  for (const detection of DETECT_ROUTES) {
    for (const pattern of detection.patterns) {
      if (path.startsWith(pattern)) {
        return { upstream: detection.upstream, path };
      }
    }
  }

  return null;
}

// ============================================================
// 请求转发
// ============================================================

/** 不应转发的逐跳头 */
const HOP_BY_HOP_HEADERS = new Set([
  'host', 'connection', 'keep-alive', 'transfer-encoding',
  'te', 'trailer', 'upgrade', 'proxy-authorization',
  'proxy-authenticate',
]);

/** 不应传递的请求头（由代理自身处理） */
const STRIP_REQUEST_HEADERS = new Set([
  'content-length',  // 序列化 body 后重新计算
]);

/**
 * 构建转发请求头
 */
function buildForwardHeaders(incomingHeaders, upstream) {
  const headers = {};

  for (const [key, value] of Object.entries(incomingHeaders)) {
    const lower = key.toLowerCase();
    if (!HOP_BY_HOP_HEADERS.has(lower) && !STRIP_REQUEST_HEADERS.has(lower)) {
      headers[key] = value;
    }
  }

  // 注入上游认证信息
  headers[upstream.authHeader] = upstream.getAuthValue();
  headers['host'] = new URL(upstream.baseUrl).host;

  return headers;
}

/**
 * 核心代理转发逻辑
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function handleProxy(req, res) {
  const detected = detectUpstream(req.path);

  if (!detected) {
    return res.status(400).json({
      error: 'unknown_endpoint',
      message: `无法识别 API 路径: ${req.path}。使用 /openai/...、/anthropic/...、/google/... 前缀，或使用标准 AI API 路径。`,
    });
  }

  const upstream = config.upstreams[detected.upstream];
  if (!upstream || !upstream.isConfigured()) {
    return res.status(502).json({
      error: 'upstream_not_configured',
      message: `上游 "${detected.upstream}" 未配置 API Key。请在环境变量中设置 ${detected.upstream.toUpperCase()}_API_KEY。`,
    });
  }

  const targetUrl = new URL(detected.path, upstream.baseUrl);
  if (upstream.authType === 'query') {
    targetUrl.searchParams.set(upstream.authQuery, upstream.apiKey);
  }

  const headers = buildForwardHeaders(req.headers, upstream);

  // 判断是否为流式请求（OpenAI / Anthropic 流式标志）
  const isStreamRequest = req.body?.stream === true;

  try {
    const fetchOptions = {
      method: req.method,
      headers,
    };

    // 对 GET / HEAD 不传 body，其他方法序列化 JSON
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.body) {
      fetchOptions.body = JSON.stringify(req.body);
    }

    // --- 发送请求到上游 ---
    const upstreamResponse = await fetch(targetUrl.toString(), fetchOptions);

    // 设置响应状态码
    res.status(upstreamResponse.status);

    // 设置响应头（过滤逐跳头）
    upstreamResponse.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (!HOP_BY_HOP_HEADERS.has(lower) && lower !== 'content-length') {
        res.setHeader(key, value);
      }
    });

    // --- 处理响应 ---
    if (isStreamRequest && upstreamResponse.ok) {
      // 流式响应：逐块转发
      if (!upstreamResponse.body) {
        res.end();
        return;
      }

      const reader = upstreamResponse.body.getReader();
      const pump = async () => {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) {
              res.end();
              break;
            }
            res.write(value);
          }
        } catch (err) {
          console.error('[Proxy] Stream error:', err.message);
          if (!res.writableEnded) res.end();
        }
      };

      // 处理客户端断开
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });

      await pump();
    } else {
      // 非流式响应：完整传输
      const text = await upstreamResponse.text();
      res.send(text);
    }
  } catch (error) {
    console.error(`[Proxy] ${req.method} ${req.path} → ${targetUrl.href} FAILED:`, error.message);
    res.status(502).json({
      error: 'bad_gateway',
      message: `上游请求失败: ${error.message}`,
    });
  }
}
