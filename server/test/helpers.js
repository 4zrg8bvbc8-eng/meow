'use strict';
const http = require('node:http');
const { load } = require('../src/config');
const { createApp } = require('../src/app');

const STRONG = 'Lantern-orbit-maple-91';
const STRONG2 = 'Quiet harbour violin 47';

/** Starts the API on a random port with an in-memory database and a captured mailbox. */
async function start(opts = {}) {
  const config = load({ PWNED_CHECK: 'off', ...opts.env });
  config.argon2 = { memoryCost: 4096, timeCost: 2, parallelism: 1 }; // fast for tests
  const outbox = [];
  let clock = Date.now();
  const app = createApp(config, {
    databasePath: ':memory:',
    mailer: { send: async (m) => { outbox.push(m); } },
    pwned: opts.pwned || (async () => 0),
    now: () => clock,
    log: opts.log || { error: () => {} },
    fetch: opts.fetch,
  });
  const server = http.createServer(app.handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  async function call(method, path, { body, token, headers = {}, raw } = {}) {
    const h = { ...headers };
    if (body !== undefined && !raw) h['Content-Type'] = 'application/json';
    if (token) h.Authorization = 'Bearer ' + token;
    const res = await fetch(base + path, { method, headers: h, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
  }
  const lastCode = (to) => {
    const m = [...outbox].reverse().find((x) => x.to === to && /\d{6}/.test(x.subject));
    return m && m.subject.match(/\d{6}/)[0];
  };
  async function signup(email = 'yuki@example.com', username = 'Yuki_92', password = STRONG) {
    const r = await call('POST', '/v1/auth/signup', { body: { email, username, password, acceptTerms: true, ageConfirmed: true } });
    if (r.status !== 202) throw new Error('signup failed: ' + JSON.stringify(r.body));
    const v = await call('POST', '/v1/auth/signup/verify', { body: { email, code: lastCode(email) } });
    if (v.status !== 201) throw new Error('verify failed: ' + JSON.stringify(v.body));
    return v.body;
  }
  return {
    app, config, outbox, call, signup, lastCode, base,
    db: app.store.db,
    advance: (ms) => { clock += ms; },
    stop: () => new Promise((r) => server.close(() => { app.close(); r(); })),
  };
}

module.exports = { start, STRONG, STRONG2 };
