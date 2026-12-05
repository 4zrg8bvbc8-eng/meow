'use strict';
/* Sign in with Google / Apple: token checks, nonces, account creation, no silent linking, re-auth, Apple revocation. */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { start, STRONG } = require('./helpers');

const GOOGLE_ID = 'test-web-client.apps.googleusercontent.com';
const APPLE_ID = 'com.example.ekigo';
const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const attacker = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwks = { keys: [{ ...rsa.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] };

function sign(claims, { key = rsa.privateKey, kid = 'k1', alg = 'RS256' } = {}) {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const data = enc({ alg, kid, typ: 'JWT' }) + '.' + enc(claims);
  return data + '.' + crypto.sign('RSA-SHA256', Buffer.from(data), key).toString('base64url');
}

let t, calls;
test.beforeEach(async () => {
  calls = [];
  const fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), body: opts.body ? String(opts.body) : '' });
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } });
    if (/googleapis\.com\/oauth2\/v3\/certs|appleid\.apple\.com\/auth\/keys/.test(url)) return json(jwks);
    if (/appleid\.apple\.com\/auth\/token/.test(url)) return json({ access_token: 'a', refresh_token: 'apple-refresh-123', id_token: 'x' });
    if (/appleid\.apple\.com\/auth\/revoke/.test(url)) return new Response('', { status: 200 });
    throw new Error('unexpected fetch ' + url);
  };
  t = await start({
    fetch,
    env: {
      GOOGLE_CLIENT_IDS: GOOGLE_ID, APPLE_CLIENT_IDS: APPLE_ID, APPLE_TEAM_ID: 'TEAM123456', APPLE_KEY_ID: 'KEY1234567',
      APPLE_PRIVATE_KEY: ec.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    },
  });
});
test.afterEach(async () => { await t.stop(); });

const nowS = () => Math.floor(Date.now() / 1000);
async function nonce() { const r = await t.call('POST', '/v1/auth/oauth/nonce', { body: {} }); assert.equal(r.status, 200); return r.body.nonce; }
function googleToken(n, extra = {}) {
  return sign({ iss: 'https://accounts.google.com', aud: GOOGLE_ID, sub: '1100220033', email: 'mika@gmail.com', email_verified: true, name: 'Mika Sato', iat: nowS(), exp: nowS() + 3600, nonce: n, ...extra });
}
function appleToken(n, extra = {}) {
  return sign({ iss: 'https://appleid.apple.com', aud: APPLE_ID, sub: '000123.abc.456', email: 'xyz@privaterelay.appleid.com', email_verified: 'true', iat: nowS(), exp: nowS() + 600, nonce: crypto.createHash('sha256').update(n).digest('hex'), ...extra });
}
const details = { username: 'mika_s', acceptTerms: true, ageConfirmed: true };

test('providers endpoint reports what is configured', async () => {
  const r = await t.call('GET', '/v1/auth/providers');
  assert.deepEqual(r.body, { google: true, apple: true });
});

test('Google: new person is asked for details, then the account is created and signed in', async () => {
  const n = await nonce();
  const idToken = googleToken(n);
  const first = await t.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken, nonce: n } });
  assert.equal(first.status, 400);
  assert.equal(first.body.error, 'details_required');
  assert.equal(first.body.suggestedUsername, 'Mika_Sato');
  const noTerms = await t.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken, nonce: n, username: 'mika_s', acceptTerms: false, ageConfirmed: true } });
  assert.equal(noTerms.status, 400);
  assert.equal(noTerms.body.field, 'acceptTerms');
  const made = await t.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken, nonce: n, ...details } });
  assert.equal(made.status, 201);
  assert.match(made.body.token, /^ekg_/);
  assert.deepEqual(made.body.user.signInWith, ['google']);
  assert.equal(made.body.user.hasPassword, false);
  // The nonce is now used up: the same token can't be replayed.
  const replay = await t.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken, nonce: n } });
  assert.equal(replay.status, 401);
  // A fresh sign-in logs straight in.
  const n2 = await nonce();
  const again = await t.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken: googleToken(n2), nonce: n2 } });
  assert.equal(again.status, 200);
  assert.equal(again.body.user.username, 'mika_s');
});

test('Google: the provider user ID and email are stored only encrypted or hashed', async () => {
  const n = await nonce();
  await t.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken: googleToken(n), nonce: n, ...details } });
  const dump = JSON.stringify(t.db.prepare('SELECT * FROM identities').all()) + JSON.stringify(t.db.prepare('SELECT * FROM users').all());
  assert.ok(!dump.includes('1100220033'));
  assert.ok(!dump.includes('mika@gmail.com'));
});

test('tokens are rejected when forged, for another app, expired, too old, unverified or without our nonce', async () => {
  const n = await nonce();
  const bad = [
    sign({ iss: 'https://accounts.google.com', aud: GOOGLE_ID, sub: '1', email: 'a@gmail.com', email_verified: true, iat: nowS(), exp: nowS() + 600, nonce: n }, { key: attacker.privateKey }),
    googleToken(n, { aud: 'someone-elses-app' }),
    googleToken(n, { iss: 'https://evil.example' }),
    googleToken(n, { exp: nowS() - 3600, iat: nowS() - 7200 }),
    googleToken(n, { iat: nowS() - 3600 }),
    googleToken(n, { email_verified: false }),
    googleToken('not-our-nonce'),
    googleToken(n).replace(/\.[^.]+$/, '.AAAA'),
    'not-a-jwt',
  ];
  for (const idToken of bad) {
    const r = await t.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken, nonce: n, ...details } });
    assert.equal(r.status, 401, idToken.slice(0, 30));
  }
  const unknown = await t.call('POST', '/v1/auth/oauth', { body: { provider: 'facebook', idToken: googleToken(n), nonce: n } });
  assert.equal(unknown.status, 401);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
});

test('an expired nonce is refused', async () => {
  const n = await nonce();
  t.advance(11 * 60 * 1000);
  const r = await t.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken: googleToken(n, { iat: nowS() + 660, exp: nowS() + 4000 }), nonce: n } });
  assert.equal(r.status, 401);
});

test('an email that already has a password account is never linked automatically', async () => {
  await t.signup('mika@gmail.com', 'mika_pw', STRONG);
  const n = await nonce();
  const r = await t.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken: googleToken(n), nonce: n, ...details } });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, 'email_in_use');
  assert.equal(r.body.hasPassword, true);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM identities').get().n, 0);
});

test('Google-only accounts cannot be logged into with a password', async () => {
  const n = await nonce();
  await t.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken: googleToken(n), nonce: n, ...details } });
  const r = await t.call('POST', '/v1/auth/login', { body: { login: 'mika_s', password: '' + STRONG } });
  assert.equal(r.status, 401);
  assert.equal(r.body.error, 'invalid_login');
});

test('sensitive actions need a fresh sign-in with the linked provider; a password can be added that way', async () => {
  const n = await nonce();
  const made = await t.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken: googleToken(n), nonce: n, ...details } });
  const token = made.body.token;
  const noProof = await t.call('POST', '/v1/me/delete', { token, body: { password: 'anything at all 123' } });
  assert.equal(noProof.status, 403);
  assert.equal(noProof.body.error, 'reauth_required');
  // A different Google account can't confirm.
  const n2 = await nonce();
  const other = await t.call('POST', '/v1/me/password', { token, body: { provider: 'google', idToken: googleToken(n2, { sub: '999' }), nonce: n2, newPassword: STRONG } });
  assert.equal(other.status, 403);
  assert.equal(other.body.error, 'wrong_account');
  const n3 = await nonce();
  const setPw = await t.call('POST', '/v1/me/password', { token, body: { provider: 'google', idToken: googleToken(n3), nonce: n3, newPassword: STRONG } });
  assert.equal(setPw.status, 200);
  const login = await t.call('POST', '/v1/auth/login', { body: { login: 'mika_s', password: STRONG } });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.hasPassword, true);
});

test('Apple: sign-up stores an encrypted refresh token and deletion revokes it', async () => {
  const n = await nonce();
  const made = await t.call('POST', '/v1/auth/oauth', { body: { provider: 'apple', idToken: appleToken(n), nonce: n, authorizationCode: 'c0de', ...details } });
  assert.equal(made.status, 201);
  const exchange = calls.find((c) => c.url.endsWith('/auth/token'));
  assert.ok(exchange, 'code exchanged');
  const params = new URLSearchParams(exchange.body);
  assert.equal(params.get('client_id'), APPLE_ID);
  // client_secret is an ES256 JWT signed with our Apple key.
  const [h, p, sig] = params.get('client_secret').split('.');
  assert.equal(JSON.parse(Buffer.from(h, 'base64url')).kid, 'KEY1234567');
  assert.equal(JSON.parse(Buffer.from(p, 'base64url')).iss, 'TEAM123456');
  assert.ok(crypto.verify('sha256', Buffer.from(h + '.' + p), { key: ec.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  const row = t.db.prepare('SELECT refresh_enc FROM identities').get();
  assert.ok(row.refresh_enc && !row.refresh_enc.includes('apple-refresh-123'));

  const n2 = await nonce();
  const del = await t.call('POST', '/v1/me/delete', { token: made.body.token, body: { provider: 'apple', idToken: appleToken(n2), nonce: n2 } });
  assert.equal(del.status, 200);
  const revoke = calls.find((c) => c.url.endsWith('/auth/revoke'));
  assert.ok(revoke, 'token revoked');
  assert.equal(new URLSearchParams(revoke.body).get('token'), 'apple-refresh-123');
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM identities').get().n, 0);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
});

test('export lists linked sign-ins', async () => {
  const n = await nonce();
  const made = await t.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken: googleToken(n), nonce: n, ...details } });
  const r = await t.call('GET', '/v1/me/export', { token: made.body.token });
  assert.equal(r.body.linkedSignIns[0].provider, 'Google');
});

test('without client IDs configured, Google and Apple are switched off', async () => {
  const plain = await start();
  try {
    const r = await plain.call('GET', '/v1/auth/providers');
    assert.deepEqual(r.body, { google: false, apple: false });
  } finally { await plain.stop(); }
});
