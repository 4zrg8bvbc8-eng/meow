'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { start, STRONG, STRONG2 } = require('./helpers');
const { createCrypto } = require('../src/crypto');

let t;
test.beforeEach(async () => { t = await start(); });
test.afterEach(async () => { await t.stop(); });

// ------------------------------------------------------------------ transport & hardening

test('security headers on every response', async () => {
  const r = await t.call('GET', '/health');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
});

test('CORS: only listed app origins may call the API', async () => {
  const bad = await t.call('GET', '/health', { headers: { Origin: 'https://evil.example' } });
  assert.equal(bad.status, 403);
  const good = await t.call('GET', '/health', { headers: { Origin: 'capacitor://localhost' } });
  assert.equal(good.status, 200);
  assert.equal(good.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  const pre = await t.call('OPTIONS', '/v1/auth/login', { headers: { Origin: 'https://localhost', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(pre.status, 204);
});

test('only small JSON objects are accepted', async () => {
  assert.equal((await t.call('POST', '/v1/auth/login', { raw: 'login=a&password=b', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status, 415);
  assert.equal((await t.call('POST', '/v1/auth/login', { raw: '[1,2]', headers: { 'Content-Type': 'application/json' } })).status, 400);
  assert.equal((await t.call('POST', '/v1/auth/login', { raw: '{bad json', headers: { 'Content-Type': 'application/json' } })).status, 400);
  const big = { login: 'x'.repeat(40000), password: 'y' };
  assert.equal((await t.call('POST', '/v1/auth/login', { body: big })).status, 413);
});

test('HTTPS is required in production behind a proxy', async () => {
  const p = await start({ env: { NODE_ENV: 'production', EKIGO_DATA_KEY: crypto.randomBytes(32).toString('base64'), EKIGO_INDEX_KEY: crypto.randomBytes(32).toString('base64'), SMTP_URL: 'smtps://u:p@mail.example', MAIL_FROM: 'x <x@example.com>', TRUST_PROXY: 'true' } });
  try {
    assert.equal((await p.call('POST', '/v1/auth/login', { body: { login: 'a', password: 'b' }, headers: { 'X-Forwarded-Proto': 'http' } })).status, 403);
    assert.equal((await p.call('GET', '/v1/me', { headers: { 'X-Forwarded-Proto': 'http' } })).status, 403);
    assert.equal((await p.call('GET', '/health', { headers: { 'X-Forwarded-Proto': 'http' } })).status, 200, 'internal health probe may use HTTP');
    const ok = await p.call('GET', '/health', { headers: { 'X-Forwarded-Proto': 'https' } });
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get('strict-transport-security'), /max-age=63072000/);
  } finally { await p.stop(); }
});

test('production refuses to start without encryption keys or email settings', () => {
  const { load } = require('../src/config');
  assert.throws(() => load({ NODE_ENV: 'production' }), /EKIGO_DATA_KEY/);
  const keys = { EKIGO_DATA_KEY: crypto.randomBytes(32).toString('base64'), EKIGO_INDEX_KEY: crypto.randomBytes(32).toString('base64') };
  assert.throws(() => load({ NODE_ENV: 'production', ...keys }), /SMTP_URL/);
  assert.throws(() => load({ NODE_ENV: 'production', ...keys, EKIGO_INDEX_KEY: keys.EKIGO_DATA_KEY, SMTP_URL: 'smtps://x', MAIL_FROM: 'x' }), /different/);
  assert.throws(() => load({ EKIGO_DATA_KEY: 'c2hvcnQ=' }), /32 random bytes/);
});

// ------------------------------------------------------------------ sign-up rules

test('usernames: no spaces, sensible characters, case-insensitive uniqueness', async () => {
  const base = { email: 'a@example.com', password: STRONG, acceptTerms: true, ageConfirmed: true };
  const bad = ['kuro fan', ' kuro', 'kuro\tfan', 'ab', 'x'.repeat(21), 'kuro-fan', '_kuro', 'kuro.', 'ku..ro', 'admin', 'Ekigo', 'くろ'];
  for (const [i, username] of bad.entries()) {
    if (i && i % 8 === 0) t.advance(61 * 60 * 1000); // stay under the per-IP sign-up limit
    const r = await t.call('POST', '/v1/auth/signup', { body: { ...base, username } });
    assert.equal(r.status, 400, `accepted ${JSON.stringify(username)}`);
    assert.equal(r.body.field, 'username');
  }
  t.advance(61 * 60 * 1000);
  await t.signup('yuki@example.com', 'Yuki_92');
  const dup = await t.call('POST', '/v1/auth/signup', { body: { ...base, username: 'YUKI_92' } });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error, 'username_taken');
});

test('passwords need a lowercase letter, an uppercase letter, a number and a special character', async () => {
  const base = { email: 'sam@example.com', username: 'sam_learns', acceptTerms: true, ageConfirmed: true };
  for (const password of ['short1!', 'password123', 'PASSWORD123!', 'Password!!', 'Password123', '1234567890', 'iloveyou12', '']) {
    const r = await t.call('POST', '/v1/auth/signup', { body: { ...base, password } });
    assert.equal(r.status, 400, `accepted weak password ${password}`);
    assert.equal(r.body.field, 'password');
  }
  t.advance(61 * 60 * 1000); // past the sign-up rate limit
  for (const [i, password] of ['Aa1!', 'Password1!', 'Sam_learns2024'].entries()) {
    const ok = await t.call('POST', '/v1/auth/signup', { body: { ...base, email: `sam${i}@example.com`, username: `sam_learns${i}`, password } });
    assert.equal(ok.status, 202, `refused ${password}`);
  }
});

test('passwords found in data breaches are refused', async () => {
  const p = await start({ pwned: async (pw) => (pw === STRONG ? 12345 : 0) });
  try {
    const r = await p.call('POST', '/v1/auth/signup', { body: { email: 'b@example.com', username: 'breachy', password: STRONG, acceptTerms: true, ageConfirmed: true } });
    assert.equal(r.status, 400);
    assert.equal(r.body.error, 'breached_password');
  } finally { await p.stop(); }
});

test('username check: says if a name is free, suggests another if not, and never reveals emails', async () => {
  const check = (body) => t.call('POST', '/v1/auth/username/check', { body });
  assert.deepEqual((await check({ username: 'Free_Name' })).body, { available: true, username: 'Free_Name' });
  const bad = (await check({ username: 'has space' })).body;
  assert.equal(bad.available, false); assert.equal(bad.reason, 'invalid');
  // Offensive names are refused by the check and by sign-up. (ROT13, so the test doesn't spell it out.)
  const rude = 'ovgpu99'.replace(/[a-z]/g, (c) => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97));
  const r1 = (await check({ username: rude })).body;
  assert.equal(r1.available, false); assert.equal(r1.reason, 'invalid'); assert.match(r1.message, /isn't allowed/);
  const r2 = await t.call('POST', '/v1/auth/signup', { body: { email: 'rude@example.com', username: rude, password: STRONG, acceptTerms: true, ageConfirmed: true } });
  assert.equal(r2.status, 400);
  await t.signup('yuki@example.com', 'Yuki_92');
  const taken = (await check({ username: 'YUKI_92' })).body;
  assert.equal(taken.available, false); assert.equal(taken.reason, 'taken');
  assert.ok(taken.suggestion && taken.suggestion.toLowerCase() !== 'yuki_92');
  assert.equal((await check({ username: taken.suggestion })).body.available, true);
  assert.ok(!JSON.stringify(taken).includes('@'), 'no email in the answer');
  // A pending sign-up holds its name for everyone except the same email address.
  await t.call('POST', '/v1/auth/signup', { body: { email: 'kai@example.com', username: 'Kai_jp', password: STRONG, acceptTerms: true, ageConfirmed: true } });
  assert.equal((await check({ username: 'kai_jp' })).body.available, false);
  assert.equal((await check({ username: 'kai_jp', email: 'KAI@example.com' })).body.available, true);
  // Rate-limited, so it can't be used to list every username.
  let last;
  for (let i = 0; i < 125; i++) last = await check({ username: 'probe' + i });
  assert.equal(last.status, 429);
});

test('terms and minimum age must be confirmed; email must be valid', async () => {
  const base = { email: 'c@example.com', username: 'cee_cee', password: STRONG, acceptTerms: true, ageConfirmed: true };
  assert.equal((await t.call('POST', '/v1/auth/signup', { body: { ...base, acceptTerms: false } })).body.field, 'acceptTerms');
  assert.equal((await t.call('POST', '/v1/auth/signup', { body: { ...base, ageConfirmed: 'yes' } })).body.field, 'ageConfirmed');
  for (const email of ['nope', 'a@b', 'a b@example.com', '<x>@example.com', 'x'.repeat(250) + '@e.com']) {
    assert.equal((await t.call('POST', '/v1/auth/signup', { body: { ...base, email } })).body.field, 'email', email);
  }
});

// ------------------------------------------------------------------ no account enumeration

test('sign-up and password reset reveal nothing about which emails have accounts', async () => {
  await t.signup('yuki@example.com', 'Yuki_92');
  t.outbox.length = 0;
  const existing = await t.call('POST', '/v1/auth/signup', { body: { email: 'yuki@example.com', username: 'other_name', password: STRONG2, acceptTerms: true, ageConfirmed: true } });
  const fresh = await t.call('POST', '/v1/auth/signup', { body: { email: 'new@example.com', username: 'new_name', password: STRONG2, acceptTerms: true, ageConfirmed: true } });
  assert.equal(existing.status, fresh.status);
  assert.deepEqual(Object.keys(existing.body).sort(), Object.keys(fresh.body).sort());
  assert.equal(existing.body.status, fresh.body.status);
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(t.outbox.find((m) => m.to === 'yuki@example.com' && /already/i.test(m.subject + m.text)), 'owner is told someone tried');
  assert.ok(!t.outbox.find((m) => m.to === 'yuki@example.com' && /\d{6}/.test(m.subject)), 'no code sent for an existing account');

  const known = await t.call('POST', '/v1/auth/password/forgot', { body: { email: 'yuki@example.com' } });
  const unknown = await t.call('POST', '/v1/auth/password/forgot', { body: { email: 'ghost@example.com' } });
  assert.equal(known.status, 202);
  assert.equal(unknown.status, 202);
  assert.equal(known.body.status, unknown.body.status);
});

test('login errors are identical for unknown accounts and wrong passwords', async () => {
  await t.signup('yuki@example.com', 'Yuki_92');
  const wrongPw = await t.call('POST', '/v1/auth/login', { body: { login: 'yuki@example.com', password: 'not-the-password-1' } });
  const noUser = await t.call('POST', '/v1/auth/login', { body: { login: 'ghost@example.com', password: 'not-the-password-1' } });
  assert.equal(wrongPw.status, 401);
  assert.deepEqual(wrongPw.body, noUser.body);
});

// ------------------------------------------------------------------ verification codes

test('sign-up codes: wrong codes count, 5 tries then the code is dead, and they expire', async () => {
  const body = { email: 'ken@example.com', username: 'ken_san', password: STRONG, acceptTerms: true, ageConfirmed: true };
  await t.call('POST', '/v1/auth/signup', { body });
  const code = t.lastCode('ken@example.com');
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await t.call('POST', '/v1/auth/signup/verify', { body: { email: body.email, code: wrong } })).status, 400);
  assert.equal((await t.call('POST', '/v1/auth/signup/verify', { body: { email: body.email, code } })).status, 400, 'correct code must fail after 5 wrong tries');

  await t.call('POST', '/v1/auth/signup', { body });
  const code2 = t.lastCode('ken@example.com');
  t.advance(16 * 60 * 1000);
  assert.equal((await t.call('POST', '/v1/auth/signup/verify', { body: { email: body.email, code: code2 } })).status, 400, 'expired code must fail');
});

// ------------------------------------------------------------------ login, sessions, lock-out

test('log in with email or username (any case); log out revokes the token', async () => {
  await t.signup('yuki@example.com', 'Yuki_92');
  const byEmail = await t.call('POST', '/v1/auth/login', { body: { login: ' YUKI@example.com ', password: STRONG } });
  assert.equal(byEmail.status, 200);
  const byName = await t.call('POST', '/v1/auth/login', { body: { login: 'yuki_92', password: STRONG } });
  assert.equal(byName.status, 200);
  assert.equal(byName.body.user.username, 'Yuki_92');
  const me = await t.call('GET', '/v1/me', { token: byName.body.token });
  assert.equal(me.body.user.email, 'yuki@example.com');
  await t.call('POST', '/v1/auth/logout', { token: byName.body.token, body: {} });
  assert.equal((await t.call('GET', '/v1/me', { token: byName.body.token })).status, 401);
  assert.equal((await t.call('GET', '/v1/me', { token: byEmail.body.token })).status, 200, 'other sessions unaffected');
});

test('missing, malformed and forged tokens are rejected', async () => {
  assert.equal((await t.call('GET', '/v1/me')).status, 401);
  assert.equal((await t.call('GET', '/v1/me', { headers: { Authorization: 'Bearer abc' } })).status, 401);
  assert.equal((await t.call('GET', '/v1/me', { token: 'ekg_' + 'A'.repeat(43) })).status, 401);
});

test('sessions expire after 30 idle days', async () => {
  const { token } = await t.signup();
  t.advance(31 * 24 * 3600 * 1000);
  assert.equal((await t.call('GET', '/v1/me', { token })).status, 401);
});

test('repeated wrong passwords lock that account out for a while', async () => {
  await t.signup('yuki@example.com', 'Yuki_92');
  for (let i = 0; i < 5; i++) assert.equal((await t.call('POST', '/v1/auth/login', { body: { login: 'yuki_92', password: 'wrong-password-' + i } })).status, 401);
  const locked = await t.call('POST', '/v1/auth/login', { body: { login: 'yuki_92', password: STRONG } });
  assert.equal(locked.status, 429, 'even the right password waits during a lock-out');
  assert.ok(Number(locked.headers.get('retry-after')) > 0);
  t.advance(16 * 60 * 1000);
  assert.equal((await t.call('POST', '/v1/auth/login', { body: { login: 'yuki_92', password: STRONG } })).status, 200);
});

// ------------------------------------------------------------------ encryption at rest

test('no email, username, password, token or progress is stored in readable form', async () => {
  const { token } = await t.signup('yuki.tanaka@example.com', 'Yuki_92');
  await t.call('PUT', '/v1/progress', { token, body: { rev: 0, data: { secretNote: 'tanuki-marker-123', xp: 42 } } });
  await t.call('POST', '/v1/auth/login', { body: { login: 'yuki_92', password: STRONG, device: 'Pixel test phone' } });
  const dump = [];
  for (const { name } of t.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) {
    for (const row of t.db.prepare(`SELECT * FROM ${name}`).all()) dump.push(JSON.stringify(row));
  }
  const all = dump.join('\n');
  for (const secret of ['yuki.tanaka', 'example.com', 'Yuki_92', 'yuki_92', STRONG, 'argon2', 'tanuki-marker-123', 'Pixel test phone', token, token.slice(4)]) {
    assert.ok(!all.includes(secret), `found "${secret}" in the database`);
  }
});

test('encrypted values are bound to their row and field, and survive key rotation', () => {
  const k1 = crypto.randomBytes(32);
  const k2 = crypto.randomBytes(32);
  const idx = crypto.randomBytes(32);
  const a = createCrypto({ dataKey: k1, dataKeyId: 1, indexKey: idx });
  const sealed = a.seal('yuki@example.com', 'users.email.user1');
  assert.equal(a.open(sealed, 'users.email.user1'), 'yuki@example.com');
  assert.throws(() => a.open(sealed, 'users.email.user2'), 'moved to another user');
  assert.throws(() => a.open(sealed, 'users.username.user1'), 'moved to another field');
  const parts = sealed.split('.');
  parts[3] = Buffer.from(Buffer.from(parts[3], 'base64url').map((b, i) => (i === 0 ? b ^ 1 : b))).toString('base64url');
  assert.throws(() => a.open(parts.join('.'), 'users.email.user1'), 'tampering detected');
  assert.notEqual(a.seal('same', 'x'), a.seal('same', 'x'), 'fresh nonce every time');
  const b = createCrypto({ dataKey: k2, dataKeyId: 2, oldKeys: { 1: k1 }, indexKey: idx });
  assert.equal(b.open(sealed, 'users.email.user1'), 'yuki@example.com', 'old key still readable');
  assert.ok(b.isStale(sealed));
  assert.equal(a.index('email', 'x'), b.index('email', 'x'), 'blind index independent of data key');
});

// ------------------------------------------------------------------ password reset & change

test('password reset: code by email, strength enforced, every other session signed out', async () => {
  const { token: old } = await t.signup('yuki@example.com', 'Yuki_92');
  await t.call('POST', '/v1/auth/password/forgot', { body: { email: 'yuki@example.com' } });
  await new Promise((r) => setTimeout(r, 20));
  const code = t.lastCode('yuki@example.com');
  assert.equal((await t.call('POST', '/v1/auth/password/reset', { body: { email: 'yuki@example.com', code, password: 'password123' } })).status, 400);
  const r = await t.call('POST', '/v1/auth/password/reset', { body: { email: 'yuki@example.com', code, password: STRONG2 } });
  assert.equal(r.status, 200);
  assert.equal((await t.call('GET', '/v1/me', { token: old })).status, 401, 'old session revoked');
  assert.equal((await t.call('GET', '/v1/me', { token: r.body.token })).status, 200);
  assert.equal((await t.call('POST', '/v1/auth/login', { body: { login: 'yuki_92', password: STRONG } })).status, 401);
  assert.equal((await t.call('POST', '/v1/auth/password/reset', { body: { email: 'yuki@example.com', code, password: STRONG } })).status, 400, 'code is single-use');
  await new Promise((r2) => setTimeout(r2, 20));
  assert.ok(t.outbox.find((m) => /password was changed/i.test(m.subject)));
});

test('changing password needs the current one and signs out other devices', async () => {
  const a = await t.signup('yuki@example.com', 'Yuki_92');
  const b = await t.call('POST', '/v1/auth/login', { body: { login: 'yuki_92', password: STRONG } });
  const wrong = await t.call('POST', '/v1/me/password', { token: a.token, body: { currentPassword: 'nope-nope-nope', newPassword: STRONG2 } });
  assert.equal(wrong.status, 403, 'a wrong password is not a dead session');
  assert.equal(wrong.body.field, 'currentPassword');
  assert.equal((await t.call('GET', '/v1/me', { token: a.token })).status, 200);
  assert.equal((await t.call('POST', '/v1/me/password', { token: a.token, body: { currentPassword: STRONG, newPassword: 'yuki_92yuki_92' } })).status, 400);
  assert.equal((await t.call('POST', '/v1/me/password', { token: a.token, body: { currentPassword: STRONG, newPassword: STRONG2 } })).status, 200);
  assert.equal((await t.call('GET', '/v1/me', { token: a.token })).status, 200, 'this device stays signed in');
  assert.equal((await t.call('GET', '/v1/me', { token: b.body.token })).status, 401, 'other device signed out');
});

test('changing email needs the password and a code sent to the new address', async () => {
  const { token } = await t.signup('yuki@example.com', 'Yuki_92');
  assert.equal((await t.call('POST', '/v1/me/email', { token, body: { password: 'wrong-wrong-wrong', email: 'new@example.com' } })).status, 403);
  assert.equal((await t.call('POST', '/v1/me/email', { token, body: { password: STRONG, email: 'new@example.com' } })).status, 202);
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(t.outbox.find((m) => m.to === 'yuki@example.com' && /change/i.test(m.subject)), 'old address warned');
  const v = await t.call('POST', '/v1/me/email/verify', { token, body: { code: t.lastCode('new@example.com') } });
  assert.equal(v.status, 200);
  assert.equal(v.body.user.email, 'new@example.com');
  assert.equal((await t.call('POST', '/v1/auth/login', { body: { login: 'new@example.com', password: STRONG } })).status, 200);
  assert.equal((await t.call('POST', '/v1/auth/login', { body: { login: 'yuki@example.com', password: STRONG } })).status, 401);
});

test('changing username keeps the same rules', async () => {
  const { token } = await t.signup('yuki@example.com', 'Yuki_92');
  await t.signup('ken@example.com', 'ken_san');
  assert.equal((await t.call('POST', '/v1/me/username', { token, body: { username: 'yuki 92' } })).status, 400);
  assert.equal((await t.call('POST', '/v1/me/username', { token, body: { username: 'KEN_SAN' } })).status, 409);
  const ok = await t.call('POST', '/v1/me/username', { token, body: { username: 'YukiTravels' } });
  assert.equal(ok.body.user.username, 'YukiTravels');
});

// ------------------------------------------------------------------ data rights & sync

test('progress sync uses revisions and returns the other copy on conflict', async () => {
  const { token } = await t.signup();
  assert.deepEqual((await t.call('GET', '/v1/progress', { token })).body.rev, 0);
  const first = await t.call('PUT', '/v1/progress', { token, body: { rev: 0, data: { xp: 10 } } });
  assert.equal(first.body.rev, 1);
  const stale = await t.call('PUT', '/v1/progress', { token, body: { rev: 0, data: { xp: 5 } } });
  assert.equal(stale.status, 409);
  assert.deepEqual(stale.body.data, { xp: 10 });
  assert.equal((await t.call('PUT', '/v1/progress', { token, body: { rev: 1, data: { xp: 15 } } })).body.rev, 2);
  assert.deepEqual((await t.call('GET', '/v1/progress', { token })).body.data, { xp: 15 });
  assert.equal((await t.call('PUT', '/v1/progress', { token, body: { rev: 2, data: [1] } })).status, 400);
});

test('export returns everything held about the account, decrypted', async () => {
  const { token } = await t.signup('yuki@example.com', 'Yuki_92');
  await t.call('PUT', '/v1/progress', { token, body: { rev: 0, data: { xp: 7 } } });
  const e = await t.call('GET', '/v1/me/export', { token });
  assert.equal(e.body.account.email, 'yuki@example.com');
  assert.equal(e.body.account.username, 'Yuki_92');
  assert.deepEqual(e.body.progress, { xp: 7 });
  assert.ok(Array.isArray(e.body.signedInDevices));
});

test('deleting the account needs the password and erases everything', async () => {
  const { token } = await t.signup('yuki@example.com', 'Yuki_92');
  await t.call('PUT', '/v1/progress', { token, body: { rev: 0, data: { xp: 7 } } });
  assert.equal((await t.call('POST', '/v1/me/delete', { token, body: { password: 'not-my-password' } })).status, 403);
  assert.equal((await t.call('POST', '/v1/me/delete', { token, body: { password: STRONG } })).status, 200);
  assert.equal((await t.call('GET', '/v1/me', { token })).status, 401);
  for (const table of ['users', 'sessions', 'progress']) assert.equal(t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0, table);
  assert.equal((await t.call('POST', '/v1/auth/login', { body: { login: 'yuki_92', password: STRONG } })).status, 401);
  await t.signup('yuki@example.com', 'Yuki_92'); // the email and username are free again
});

test('the server uses exactly the same account rules as the app', () => {
  const a = fs.readFileSync(path.join(__dirname, '..', 'shared', 'rules.js'), 'utf8');
  const b = fs.readFileSync(path.join(__dirname, '..', '..', 'www', 'js', 'rules.js'), 'utf8');
  assert.equal(a, b, 'server/shared/rules.js is out of date: run "npm run sync-rules" in server/');
});
