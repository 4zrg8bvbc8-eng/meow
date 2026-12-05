/*
 * A deliberately small HTTP layer: strict JSON only, size limits, security headers, CORS allow-list.
 * No cookies are used (the app sends a bearer token), so cross-site request forgery doesn't apply.
 */
'use strict';

class HttpError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'Cross-Origin-Resource-Policy': 'same-site',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'interest-cohort=()',
};

function send(res, status, body, headers = {}) {
  if (res.headersSent) return;
  const payload = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, { ...headers, 'Content-Length': Buffer.byteLength(payload) });
  res.end(payload);
}

function readJson(req, limitBytes) {
  return new Promise((resolve, reject) => {
    const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') return reject(new HttpError(415, 'unsupported_media_type', 'Send JSON with Content-Type: application/json.'));
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > limitBytes) return reject(new HttpError(413, 'too_large', 'Request is too large.'));
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limitBytes) { reject(new HttpError(413, 'too_large', 'Request is too large.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object');
        resolve(body);
      } catch (e) { reject(new HttpError(400, 'bad_json', 'Request body must be a JSON object.')); }
    });
    req.on('error', () => reject(new HttpError(400, 'bad_request', 'Could not read the request.')));
  });
}

function createRouter() {
  const routes = [];
  const add = (method, pattern, handler, opts = {}) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, handler, opts });
  };
  const match = (method, path) => {
    let allowed = false;
    for (const r of routes) {
      const m = r.re.exec(path);
      if (!m) continue;
      allowed = true;
      if (r.method === method) return { route: r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
    }
    return { route: null, methodNotAllowed: allowed };
  };
  return { add, match };
}

function clientIp(req, trustProxy) {
  if (trustProxy) {
    // The last entry is the address our own proxy saw; earlier entries can be forged by the client.
    const parts = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return req.socket.remoteAddress || 'unknown';
}

function createHandler({ config, router, authenticate, log = console }) {
  const allowed = new Set(config.origins);
  return async function handle(req, res) {
    const headers = { ...SECURITY_HEADERS };
    if (config.production) headers['Strict-Transport-Security'] = 'max-age=63072000; includeSubDomains';
    const origin = req.headers.origin;
    if (origin) {
      if (!allowed.has(origin)) return send(res, 403, { error: 'origin_not_allowed', message: 'This website is not allowed to use the API.' }, headers);
      Object.assign(headers, {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
        'Access-Control-Max-Age': '600',
        Vary: 'Origin',
      });
    }
    if (req.method === 'OPTIONS') return send(res, 204, undefined, headers);
    // The health check carries no data, so the host's internal probe may use plain HTTP.
    if (config.requireHttps && !(req.method === 'GET' && req.url === '/health')) {
      const proto = config.trustProxy ? String(req.headers['x-forwarded-proto'] || '').split(',').pop().trim() : (req.socket.encrypted ? 'https' : 'http');
      if (proto !== 'https') return send(res, 403, { error: 'https_required', message: 'Use HTTPS.' }, headers);
    }

    const url = new URL(req.url, 'http://x');
    const found = router.match(req.method, url.pathname);
    try {
      if (!found.route) throw found.methodNotAllowed ? new HttpError(405, 'method_not_allowed', 'Method not allowed.') : new HttpError(404, 'not_found', 'Not found.');
      const { route, params } = found;
      const ctx = { req, params, ip: clientIp(req, config.trustProxy), body: {}, user: null, session: null };
      if (req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE') ctx.body = await readJson(req, route.opts.limit || 16 * 1024);
      if (route.opts.auth) Object.assign(ctx, await authenticate(req));
      const out = await route.handler(ctx);
      send(res, out && out.status ? out.status : 200, out && 'body' in out ? out.body : out, { ...headers, ...(out && out.headers) });
    } catch (e) {
      if (e instanceof HttpError) {
        const h = e.extra.retryAfter ? { ...headers, 'Retry-After': String(e.extra.retryAfter) } : headers;
        const { retryAfter, ...rest } = e.extra;
        return send(res, e.status, { error: e.code, message: e.message, ...rest, ...(retryAfter ? { retryAfter } : {}) }, h);
      }
      // Never log request bodies: they can contain passwords.
      log.error(`[error] ${req.method} ${url.pathname}: ${e && e.message}`);
      send(res, 500, { error: 'server_error', message: 'Something went wrong. Please try again.' }, headers);
    }
  };
}

module.exports = { HttpError, createRouter, createHandler, send };
