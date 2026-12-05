/*
 * Fixed-window rate limits kept in the database, so they survive restarts.
 * Keys (IP addresses, emails, usernames) are stored only as keyed hashes.
 */
'use strict';

function createLimiter(store, crypto, now = () => Date.now()) {
  const get = store.q('SELECT count, window_start, window_ms FROM rate_limits WHERE key = ?');
  const put = store.q('INSERT INTO rate_limits (key, count, window_start, window_ms) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET count = excluded.count, window_start = excluded.window_start, window_ms = excluded.window_ms');
  const del = store.q('DELETE FROM rate_limits WHERE key = ?');
  const k = (name) => crypto.index('ratelimit', name);

  /** Count one attempt. Returns { ok, retryAfter } where retryAfter is in seconds. */
  function hit(name, limit, windowMs) {
    const key = k(name);
    const t = now();
    const row = get.get(key);
    if (!row || t - row.window_start >= row.window_ms) {
      put.run(key, 1, t, windowMs);
      return { ok: true, retryAfter: 0 };
    }
    if (row.count >= limit) return { ok: false, retryAfter: Math.ceil((row.window_start + row.window_ms - t) / 1000) };
    put.run(key, row.count + 1, row.window_start, row.window_ms);
    return { ok: true, retryAfter: 0 };
  }

  /** Check without counting. */
  function blocked(name, limit) {
    const row = get.get(k(name));
    if (!row || now() - row.window_start >= row.window_ms) return { blocked: false, retryAfter: 0 };
    return row.count >= limit ? { blocked: true, retryAfter: Math.ceil((row.window_start + row.window_ms - now()) / 1000) } : { blocked: false, retryAfter: 0 };
  }

  const reset = (name) => del.run(k(name));
  const sweep = () => store.q('DELETE FROM rate_limits WHERE window_start + window_ms < ?').run(now());
  return { hit, blocked, reset, sweep };
}

module.exports = { createLimiter };
