const UPSTREAM_ORIGIN = 'https://generativelanguage.googleapis.com';
const ALLOWED_METHODS = new Set(['GET', 'POST']);
const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
]);

function sanitizeHeaders(incomingHeaders) {
  const headers = {};
  for (const [key, value] of Object.entries(incomingHeaders || {})) {
    if (!value) continue;
    const lowerKey = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lowerKey)) continue;
    if (lowerKey === 'content-type' || lowerKey === 'accept') {
      headers[lowerKey] = value;
    }
  }
  return headers;
}

async function readRawBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) return req.body;
    if (typeof req.body === 'string') return req.body;
    return JSON.stringify(req.body);
  }

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function sendJson(res, status, payload) {
  res.status(status).setHeader('content-type', 'application/json; charset=utf-8');
  res.send(JSON.stringify(payload));
}

export default async function handler(req, res) {
  if (!ALLOWED_METHODS.has(req.method)) {
    res.setHeader('allow', 'GET, POST');
    return sendJson(res, 405, { error: { message: 'Method Not Allowed' } });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return sendJson(res, 500, { error: { message: 'Missing GEMINI_API_KEY env var' } });
  }

  const incomingUrl = new URL(req.url, 'http://localhost');
  if (!incomingUrl.pathname.startsWith('/api/')) {
    return sendJson(res, 400, { error: { message: 'Path must start with /api/' } });
  }

  const upstreamPath = incomingUrl.pathname.replace(/^\/api/, '') || '/';
  const upstreamUrl = new URL(`${UPSTREAM_ORIGIN}${upstreamPath}`);

  for (const [k, v] of incomingUrl.searchParams.entries()) {
    upstreamUrl.searchParams.append(k, v);
  }
  // Always override client key to avoid bad local key leakage.
  upstreamUrl.searchParams.set('key', apiKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method: req.method,
      headers: sanitizeHeaders(req.headers),
      body: req.method === 'GET' ? undefined : await readRawBody(req),
      signal: controller.signal,
    });

    const contentType = upstreamRes.headers.get('content-type') || 'application/json; charset=utf-8';
    const text = await upstreamRes.text();

    res.status(upstreamRes.status);
    res.setHeader('content-type', contentType);
    return res.send(text);
  } catch (error) {
    if (error && error.name === 'AbortError') {
      return sendJson(res, 504, { error: { message: 'Upstream timeout after 30s' } });
    }
    return sendJson(res, 502, { error: { message: 'Bad Gateway', detail: String(error && error.message ? error.message : error) } });
  } finally {
    clearTimeout(timeout);
  }
}
