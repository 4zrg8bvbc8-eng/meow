/*
 * Ekigo accounts API.
 *
 * Security design (summary; see SECURITY.md in the repository root for the full version):
 *  - Passwords: Argon2id (OWASP parameters), and the resulting hash is itself encrypted at rest.
 *  - Emails, usernames, progress and device names: AES-256-GCM per field; looked up through HMAC blind indexes.
 *  - Sessions: random 256-bit bearer tokens; only SHA-256 hashes are stored; idle and absolute expiry.
 *  - No account enumeration: sign-up, login and password reset give the same answer whether or not an email exists.
 *  - Brute force: per-IP, per-account and per-IP+account limits; 6-digit codes allow 5 tries and expire in 15 minutes.
 *  - New passwords need a lowercase letter, an uppercase letter, a number and a special character (shared rules in
 *    www/js/rules.js). Refusing passwords found in data breaches is optional (PWNED_CHECK=on).
 *  - Sign in with Google / Apple: ID tokens are verified here (signature, issuer, audience, age, single-use nonce);
 *    the provider's user ID is stored only as a keyed hash. See oauth.js.
 */
'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const argon2 = require('argon2');
const { ZxcvbnFactory } = require('@zxcvbn-ts/core');
const zxCommon = require('@zxcvbn-ts/language-common');
const zxEn = require('@zxcvbn-ts/language-en');

const { createCrypto, randomId, newToken, hashToken, newCode, safeEqualHex } = require('./crypto');
const { openDb } = require('./db');
const { createMailer, templates } = require('./mailer');
const { createPwnedCheck } = require('./pwned');
const { createLimiter } = require('./ratelimit');
const { HttpError, createRouter, createHandler } = require('./http');
const { createOAuth, OAuthError } = require('./oauth');

require(path.join(__dirname, '..', 'shared', 'rules.js'));
const rules = globalThis.NN.rules;

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const CODE_TTL = 15 * MIN;
const CODE_TRIES = 5;
const SESSION_IDLE = 30 * DAY;
const SESSION_MAX = 180 * DAY;
const PROGRESS_LIMIT = 512 * 1024;
const NONCE_TTL = 10 * MIN;
const PROVIDER_NAMES = { google: 'Google', apple: 'Apple' };

const GENERIC_LOGIN_ERROR = 'That email/username and password don\'t match an account.';

function createApp(config, deps = {}) {
  const now = deps.now || (() => Date.now());
  const store = openDb(deps.databasePath || config.databasePath);
  const { q, tx } = store;
  const box = createCrypto(config.keys);
  const limiter = createLimiter(store, box, now);
  const mailer = createMailer(config, deps.mailer);
  const mail = templates(config.appName);
  const breached = deps.pwned || createPwnedCheck({ enabled: config.pwnedCheck });
  const log = deps.log || console;
  const oauth = createOAuth(config, { fetch: deps.fetch, now });
  const zx = new ZxcvbnFactory({
    translations: zxEn.translations,
    graphs: zxCommon.adjacencyGraphs,
    dictionary: { ...zxCommon.dictionary, ...zxEn.dictionary },
  });
  const estimate = (pw, inputs) => zx.check(pw, inputs);

  // ---------------------------------------------------------------- password hashing
  const argonOpts = { type: argon2.argon2id, ...config.argon2 };
  // At most a few hashes at once, so a burst of logins can't exhaust memory or CPU.
  let running = 0;
  const waiting = [];
  async function limited(fn) {
    if (running >= 4) await new Promise((r) => waiting.push(r));
    running++;
    try { return await fn(); } finally { running--; const next = waiting.shift(); if (next) next(); }
  }
  const hashPassword = (pw) => limited(() => argon2.hash(pw, argonOpts));
  const verifyHash = (hash, pw) => limited(() => argon2.verify(hash, pw).catch(() => false));
  // Checked when an account doesn't exist, so the response takes the same time either way.
  const dummyHash = argon2.hash('ekigo timing-equaliser ' + randomId(), argonOpts);

  // ---------------------------------------------------------------- helpers
  const aad = (table, col, id) => `${table}.${col}.${id}`;
  const emailIdx = (email) => box.index('email', email);
  const userIdx = (canonical) => box.index('username', canonical);
  const codeHash = (scope, id, code) => box.index('code:' + scope, id + ':' + code);
  const fail = (status, code, message, extra) => { throw new HttpError(status, code, message, extra); };
  const limit = (name, n, windowMs, message = 'Too many attempts. Please wait and try again.') => {
    const r = limiter.hit(name, n, windowMs);
    if (!r.ok) fail(429, 'rate_limited', message, { retryAfter: r.retryAfter });
  };
  const str = (v, max = 512) => (typeof v === 'string' && v.length <= max ? v : '');
  const sendMail = (to, msg) => { Promise.resolve().then(() => mailer.send({ to, ...msg })).catch((e) => log.error('[mail] send failed: ' + (e && e.message))); };

  const getUserById = q('SELECT * FROM users WHERE id = ?');
  const getUserByEmail = q('SELECT * FROM users WHERE email_index = ?');
  const getUserByName = q('SELECT * FROM users WHERE username_index = ?');

  function readUser(row) {
    return {
      id: row.id,
      email: box.open(row.email_enc, aad('users', 'email', row.id)),
      username: box.open(row.username_enc, aad('users', 'username', row.id)),
      // Empty for accounts that only sign in with Google or Apple.
      passwordHash: box.open(row.password_enc, aad('users', 'password', row.id)) || '',
      createdAt: row.created_at,
    };
  }
  const providersOf = (userId) => q('SELECT provider FROM identities WHERE user_id = ? ORDER BY created_at').all(userId).map((r) => r.provider);
  const publicUser = (u) => ({
    username: u.username,
    email: u.email,
    createdAt: new Date(u.createdAt).toISOString(),
    hasPassword: !!u.passwordHash,
    signInWith: providersOf(u.id),
  });
  const subjectIdx = (provider, sub) => box.index('oauth:' + provider, sub);
  const nonceHash = (nonce) => box.index('oauth-nonce', nonce);

  function checkNewPassword(password, { username, email }) {
    const pw = rules.normalizePassword(password);
    if (!pw) fail(400, 'invalid', 'Choose a password.', { field: 'password' });
    const s = rules.passwordStrength(pw, { username, email }, estimate);
    if (!s.ok) fail(400, 'weak_password', s.problems[0] || 'Choose a stronger password.', { field: 'password', score: s.score });
    return pw;
  }
  async function notBreached(pw) {
    const n = await breached(pw);
    if (n > 0) fail(400, 'breached_password', 'This password has appeared in a known data breach, so attackers try it first. Please choose a different one.', { field: 'password' });
  }

  function createSession(userId, device) {
    const token = newToken();
    const id = randomId();
    const t = now();
    q('INSERT INTO sessions (id, user_id, token_hash, device_enc, created_at, last_used_at, expires_at, absolute_expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, userId, hashToken(token), device ? box.seal(device, aad('sessions', 'device', id)) : null, t, t, t + SESSION_IDLE, t + SESSION_MAX);
    return { token, expiresAt: new Date(Math.min(t + SESSION_IDLE, t + SESSION_MAX)).toISOString() };
  }

  async function authenticate(req) {
    const m = /^Bearer (ekg_[A-Za-z0-9_-]{43})$/.exec(String(req.headers.authorization || ''));
    if (!m) fail(401, 'unauthenticated', 'Please log in.');
    const s = q('SELECT * FROM sessions WHERE token_hash = ?').get(hashToken(m[1]));
    const t = now();
    if (!s || s.expires_at < t || s.absolute_expires_at < t) {
      if (s) q('DELETE FROM sessions WHERE id = ?').run(s.id);
      fail(401, 'unauthenticated', 'Your session has ended. Please log in again.');
    }
    if (t - s.last_used_at > HOUR) q('UPDATE sessions SET last_used_at = ?, expires_at = ? WHERE id = ?').run(t, Math.min(t + SESSION_IDLE, s.absolute_expires_at), s.id);
    const row = getUserById.get(s.user_id);
    if (!row) fail(401, 'unauthenticated', 'Please log in.');
    return { user: readUser(row), session: s };
  }

  /** Verifies a Google / Apple ID token and consumes the nonce we issued for it. */
  async function verifyProvider(body, { consume = true } = {}) {
    const provider = str(body.provider, 16);
    const nonce = str(body.nonce, 128);
    let claims;
    try { claims = await oauth.verify(provider, str(body.idToken, 8192)); } catch (e) {
      if (e instanceof OAuthError) fail(401, 'provider_failed', e.message);
      throw e;
    }
    const row = nonce && q('SELECT * FROM oauth_nonces WHERE nonce_hash = ?').get(nonceHash(nonce));
    if (!row || row.expires_at < now() || !oauth.nonceMatches(claims.nonce, nonce)) fail(401, 'provider_failed', 'This sign-in has expired. Please try again.');
    if (consume) q('DELETE FROM oauth_nonces WHERE nonce_hash = ?').run(row.nonce_hash);
    return { provider, claims, subject: subjectIdx(provider, claims.sub) };
  }

  /**
   * Re-check who you are before sensitive changes: your password, or a fresh Google / Apple sign-in
   * linked to this account. 403, not 401: the session itself is still valid.
   */
  async function requireReauth(ctx, body, field = 'password') {
    limit('reauth:' + ctx.user.id, 10, 15 * MIN);
    if (body.idToken) {
      const v = await verifyProvider(body);
      const linked = q('SELECT 1 FROM identities WHERE provider = ? AND subject_index = ? AND user_id = ?').get(v.provider, v.subject, ctx.user.id);
      if (!linked) fail(403, 'wrong_account', `That ${PROVIDER_NAMES[v.provider]} account isn't linked to this Ekigo account.`);
      return;
    }
    if (!ctx.user.passwordHash) fail(403, 'reauth_required', 'Please confirm it\'s you by signing in again.', { signInWith: providersOf(ctx.user.id) });
    const ok = await verifyHash(ctx.user.passwordHash, rules.normalizePassword(str(body[field], 1024)));
    if (!ok) fail(403, 'wrong_password', 'That password isn\'t right.', { field });
  }

  /** A free username based on the person's name or email, e.g. "yuki_tanaka" or "yuki_tanaka2". */
  function suggestUsername(email, name) {
    const base = (String(name || '').normalize('NFKD').replace(/[^A-Za-z0-9 ._-]/g, '').trim().replace(/[\s.-]+/g, '_')
      || email.split('@')[0].replace(/[^A-Za-z0-9_]/g, '_')).replace(/_+/g, '_').replace(/^_+|_+$/g, '').slice(0, 16) || 'learner';
    const padded = base.length < 3 ? base + '_jp' : base;
    for (let i = 0; i < 50; i++) {
      const candidate = i === 0 ? padded : padded + (i < 10 ? i + 1 : crypto.randomInt(100, 9999));
      const c = rules.checkUsername(candidate);
      if (c.ok && !getUserByName.get(userIdx(c.canonical))) return c.display;
    }
    return '';
  }

  // ---------------------------------------------------------------- routes
  const router = createRouter();
  const route = (m, p, h, o) => router.add(m, p, h, o);

  route('GET', '/health', () => ({ ok: true }));

  /**
   * Is a username free? Used for the live "available" message while someone types one.
   * Usernames aren't secret (other learners may see them), but this is rate-limited so it can't be used to list them.
   * Emails are never revealed: `email` only lets a pending sign-up from that same address keep its own name.
   */
  route('POST', '/v1/auth/username/check', (ctx) => {
    limit('namecheck:ip:' + ctx.ip, 120, 15 * MIN);
    const name = rules.checkUsername(str(ctx.body.username, 64));
    if (!name.ok) return { available: false, reason: 'invalid', message: name.error };
    const uIdx = userIdx(name.canonical);
    const email = rules.checkEmail(str(ctx.body.email, 320));
    const pending = q('SELECT email_index FROM pending_signups WHERE username_index = ? AND expires_at > ?').get(uIdx, now());
    const taken = !!getUserByName.get(uIdx) || !!(pending && !(email.ok && pending.email_index === emailIdx(email.value)));
    if (!taken) return { available: true, username: name.display };
    return { available: false, reason: 'taken', message: 'That username is taken.', suggestion: suggestUsername('', name.display) };
  });

  /** Step 1 of sign-up: always answers "check your email", whether or not the address already has an account. */
  route('POST', '/v1/auth/signup', async (ctx) => {
    limit('signup:ip:' + ctx.ip, 10, HOUR);
    const { email: rawEmail, username: rawName, password, acceptTerms, ageConfirmed } = ctx.body;
    const email = rules.checkEmail(str(rawEmail, 320));
    if (!email.ok) fail(400, 'invalid', email.error, { field: 'email' });
    const name = rules.checkUsername(str(rawName, 64));
    if (!name.ok) fail(400, 'invalid', name.error, { field: 'username' });
    if (acceptTerms !== true) fail(400, 'invalid', 'Please accept the Terms of Use and Privacy Policy.', { field: 'acceptTerms' });
    if (ageConfirmed !== true) fail(400, 'invalid', 'You must be at least 13 to create an account.', { field: 'ageConfirmed' });
    const pw = checkNewPassword(str(password, 1024), { username: name.display, email: email.value });
    limit('signup:email:' + email.value, 5, HOUR, 'Too many sign-up attempts for this email. Please wait and try again.');

    const eIdx = emailIdx(email.value);
    const uIdx = userIdx(name.canonical);
    const t = now();
    const takenName = getUserByName.get(uIdx) || q('SELECT 1 FROM pending_signups WHERE username_index = ? AND email_index != ? AND expires_at > ?').get(uIdx, eIdx, t);
    if (takenName) fail(409, 'username_taken', 'That username is taken. Please choose another.', { field: 'username' });
    await notBreached(pw);
    const hash = await hashPassword(pw); // computed in every case, so timing doesn't reveal whether the email exists

    if (getUserByEmail.get(eIdx)) {
      sendMail(email.value, mail.signupExists());
    } else {
      const code = newCode();
      q(`INSERT INTO pending_signups (email_index, email_enc, username_index, username_enc, password_enc, code_hash, attempts, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
         ON CONFLICT(email_index) DO UPDATE SET email_enc = excluded.email_enc, username_index = excluded.username_index, username_enc = excluded.username_enc,
           password_enc = excluded.password_enc, code_hash = excluded.code_hash, attempts = 0, created_at = excluded.created_at, expires_at = excluded.expires_at`)
        .run(eIdx, box.seal(email.value, aad('pending', 'email', eIdx)), uIdx, box.seal(name.display, aad('pending', 'username', eIdx)),
          box.seal(hash, aad('pending', 'password', eIdx)), codeHash('signup', eIdx, code), t, t + CODE_TTL);
      sendMail(email.value, mail.signupCode(code));
    }
    return { status: 202, body: { status: 'check_email', message: `If ${email.value} can receive email, a 6-digit code is on its way.` } };
  });

  route('POST', '/v1/auth/signup/resend', async (ctx) => {
    limit('resend:ip:' + ctx.ip, 10, HOUR);
    const email = rules.checkEmail(str(ctx.body.email, 320));
    if (email.ok) {
      const eIdx = emailIdx(email.value);
      const p = q('SELECT * FROM pending_signups WHERE email_index = ? AND expires_at > ?').get(eIdx, now());
      if (p && limiter.hit('resend:email:' + email.value, 3, HOUR).ok) {
        const code = newCode();
        q('UPDATE pending_signups SET code_hash = ?, attempts = 0, expires_at = ? WHERE email_index = ?').run(codeHash('signup', eIdx, code), now() + CODE_TTL, eIdx);
        sendMail(email.value, mail.signupCode(code));
      }
    }
    return { status: 202, body: { status: 'check_email' } };
  });

  /** Step 2 of sign-up: the emailed code creates the account and logs in. */
  route('POST', '/v1/auth/signup/verify', async (ctx) => {
    limit('verify:ip:' + ctx.ip, 30, HOUR);
    const email = rules.checkEmail(str(ctx.body.email, 320));
    const code = str(ctx.body.code, 12).replace(/\D/g, '');
    const bad = () => fail(400, 'invalid_code', 'That code is wrong or has expired. Check the latest email, or ask for a new code.', { field: 'code' });
    if (!email.ok || code.length !== 6) bad();
    const eIdx = emailIdx(email.value);
    const p = q('SELECT * FROM pending_signups WHERE email_index = ?').get(eIdx);
    if (!p || p.expires_at < now() || p.attempts >= CODE_TRIES) bad();
    if (!safeEqualHex(p.code_hash, codeHash('signup', eIdx, code))) {
      q('UPDATE pending_signups SET attempts = attempts + 1 WHERE email_index = ?').run(eIdx);
      bad();
    }
    const id = randomId();
    const display = box.open(p.username_enc, aad('pending', 'username', eIdx));
    const hash = box.open(p.password_enc, aad('pending', 'password', eIdx));
    const t = now();
    const session = tx(() => {
      if (getUserByEmail.get(eIdx)) { q('DELETE FROM pending_signups WHERE email_index = ?').run(eIdx); bad(); }
      if (getUserByName.get(p.username_index)) fail(409, 'username_taken', 'Someone took that username a moment ago. Please sign up again with another.', { field: 'username' });
      q(`INSERT INTO users (id, email_index, email_enc, username_index, username_enc, password_enc, created_at, password_changed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, eIdx, box.seal(email.value, aad('users', 'email', id)), p.username_index,
        box.seal(display, aad('users', 'username', id)), box.seal(hash, aad('users', 'password', id)), t, t);
      q('DELETE FROM pending_signups WHERE email_index = ?').run(eIdx);
      return createSession(id, str(ctx.body.device, 80));
    });
    return { status: 201, body: { ...session, user: publicUser({ id, username: display, email: email.value, createdAt: t, passwordHash: hash }) } };
  });

  route('POST', '/v1/auth/login', async (ctx) => {
    limit('login:ip:' + ctx.ip, 50, 15 * MIN);
    const login = str(ctx.body.login, 320).normalize('NFC').trim();
    const password = rules.normalizePassword(str(ctx.body.password, 1024));
    if (!login || !password) fail(400, 'invalid', 'Enter your email or username, and your password.');
    const key = login.includes('@') ? 'e:' + rules.normalizeEmail(login) : 'u:' + login.toLowerCase();
    // Lock-outs are per account *and* per account+IP, so one attacker can't easily lock someone else out.
    const pair = limiter.blocked('loginfail:' + key + ':' + ctx.ip, 5);
    const acct = limiter.blocked('loginfail:' + key, 30);
    if (pair.blocked || acct.blocked) fail(429, 'rate_limited', 'Too many wrong passwords. Please wait a while, or reset your password.', { retryAfter: Math.max(pair.retryAfter, acct.retryAfter) });

    const row = login.includes('@') ? getUserByEmail.get(emailIdx(rules.normalizeEmail(login))) : getUserByName.get(userIdx(login.toLowerCase()));
    const user = row ? readUser(row) : null;
    const ok = await verifyHash(user && user.passwordHash ? user.passwordHash : await dummyHash, password);
    if (!user || !user.passwordHash || !ok) {
      limiter.hit('loginfail:' + key + ':' + ctx.ip, 5, 15 * MIN);
      limiter.hit('loginfail:' + key, 30, HOUR);
      fail(401, 'invalid_login', GENERIC_LOGIN_ERROR);
    }
    limiter.reset('loginfail:' + key + ':' + ctx.ip);
    if (argon2.needsRehash(user.passwordHash, argonOpts) || box.isStale(row.password_enc)) {
      const fresh = await hashPassword(password);
      q('UPDATE users SET password_enc = ? WHERE id = ?').run(box.seal(fresh, aad('users', 'password', user.id)), user.id);
    }
    return { ...createSession(user.id, str(ctx.body.device, 80)), user: publicUser(user) };
  });

  route('POST', '/v1/auth/logout', (ctx) => { q('DELETE FROM sessions WHERE id = ?').run(ctx.session.id); return { ok: true }; }, { auth: true });
  route('POST', '/v1/auth/logout-all', (ctx) => { q('DELETE FROM sessions WHERE user_id = ?').run(ctx.user.id); return { ok: true }; }, { auth: true });

  /** Which "Sign in with…" options this server accepts. */
  route('GET', '/v1/auth/providers', () => ({ google: oauth.enabled('google'), apple: oauth.enabled('apple') }));

  /** A single-use value the app passes to Google / Apple; it comes back inside the signed ID token. */
  route('POST', '/v1/auth/oauth/nonce', (ctx) => {
    limit('nonce:ip:' + ctx.ip, 60, HOUR);
    const nonce = newToken().slice(4);
    q('INSERT INTO oauth_nonces (nonce_hash, expires_at) VALUES (?, ?)').run(nonceHash(nonce), now() + NONCE_TTL);
    return { nonce, expiresIn: NONCE_TTL / 1000 };
  });

  /**
   * Sign in (or sign up) with Google or Apple.
   * Existing link → logs in. New person → needs a username and the Terms/age confirmation first:
   * the first call answers 400 "details_required" with a suggested username, and the app calls again
   * with the same token and nonce plus { username, acceptTerms, ageConfirmed }.
   * An email that already belongs to an account is never linked automatically.
   */
  route('POST', '/v1/auth/oauth', async (ctx) => {
    limit('oauth:ip:' + ctx.ip, 30, 15 * MIN);
    const b = ctx.body;
    const v = await verifyProvider(b, { consume: false });
    const consume = () => q('DELETE FROM oauth_nonces WHERE nonce_hash = ?').run(nonceHash(str(b.nonce, 128)));
    const device = str(b.device, 80);

    const link = q('SELECT * FROM identities WHERE provider = ? AND subject_index = ?').get(v.provider, v.subject);
    if (link) {
      consume();
      const row = getUserById.get(link.user_id);
      return { ...createSession(row.id, device), user: publicUser(readUser(row)) };
    }

    const email = rules.checkEmail(String(v.claims.email));
    if (!email.ok) fail(400, 'invalid', `Your ${PROVIDER_NAMES[v.provider]} account's email address can't be used.`);
    const eIdx = emailIdx(email.value);
    const existing = getUserByEmail.get(eIdx);
    if (existing) {
      const ways = [readUser(existing).passwordHash ? 'your email and password' : null, ...providersOf(existing.id).map((p) => PROVIDER_NAMES[p])].filter(Boolean);
      fail(409, 'email_in_use', `${email.value} already has an Ekigo account. Log in with ${ways.join(' or ')} instead.`, { email: email.value, signInWith: providersOf(existing.id), hasPassword: ways.includes('your email and password') });
    }

    const wantsAccount = b.username !== undefined || b.acceptTerms !== undefined || b.ageConfirmed !== undefined;
    if (!wantsAccount) {
      return { status: 400, body: { error: 'details_required', message: 'Choose a username to finish creating your account.', email: email.value, suggestedUsername: suggestUsername(email.value, v.claims.name) } };
    }
    const name = rules.checkUsername(str(b.username, 64));
    if (!name.ok) fail(400, 'invalid', name.error, { field: 'username' });
    if (b.acceptTerms !== true) fail(400, 'invalid', 'Please accept the Terms of Use and Privacy Policy.', { field: 'acceptTerms' });
    if (b.ageConfirmed !== true) fail(400, 'invalid', 'You must be at least 13 to create an account.', { field: 'ageConfirmed' });
    const uIdx = userIdx(name.canonical);
    if (getUserByName.get(uIdx) || q('SELECT 1 FROM pending_signups WHERE username_index = ? AND expires_at > ?').get(uIdx, now())) {
      fail(409, 'username_taken', 'That username is taken. Please choose another.', { field: 'username' });
    }
    limit('oauth:signup:ip:' + ctx.ip, 10, HOUR);

    const refresh = v.provider === 'apple' ? await oauth.appleExchange(v.claims.audience, str(b.authorizationCode, 2048)).catch(() => null) : null;
    const id = randomId();
    const t = now();
    const session = tx(() => {
      if (getUserByEmail.get(eIdx) || q('SELECT 1 FROM identities WHERE provider = ? AND subject_index = ?').get(v.provider, v.subject)) {
        fail(409, 'conflict', 'This account was created a moment ago. Please sign in again.');
      }
      q(`INSERT INTO users (id, email_index, email_enc, username_index, username_enc, password_enc, created_at, password_changed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, eIdx, box.seal(email.value, aad('users', 'email', id)), uIdx,
        box.seal(name.display, aad('users', 'username', id)), box.seal('', aad('users', 'password', id)), t, t);
      q('INSERT INTO identities (provider, subject_index, user_id, client_id, refresh_enc, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(v.provider, v.subject, id, v.claims.audience, refresh ? box.seal(refresh, aad('identities', 'refresh', v.subject)) : null, t);
      consume();
      return createSession(id, device);
    });
    return { status: 201, body: { ...session, user: publicUser({ id, username: name.display, email: email.value, createdAt: t, passwordHash: '' }) } };
  });

  /** Always answers the same way, so it can't be used to find out who has an account. */
  route('POST', '/v1/auth/password/forgot', async (ctx) => {
    limit('forgot:ip:' + ctx.ip, 10, HOUR);
    const email = rules.checkEmail(str(ctx.body.email, 320));
    if (!email.ok) fail(400, 'invalid', email.error, { field: 'email' });
    const row = getUserByEmail.get(emailIdx(email.value));
    if (row && limiter.hit('forgot:user:' + row.id, 3, HOUR).ok) {
      const code = newCode();
      q('UPDATE users SET reset_code = ?, reset_expires = ?, reset_attempts = 0 WHERE id = ?').run(codeHash('reset', row.id, code), now() + CODE_TTL, row.id);
      sendMail(email.value, mail.resetCode(code));
    }
    return { status: 202, body: { status: 'check_email', message: `If ${email.value} has an account, a 6-digit code is on its way.` } };
  });

  route('POST', '/v1/auth/password/reset', async (ctx) => {
    limit('reset:ip:' + ctx.ip, 20, HOUR);
    const email = rules.checkEmail(str(ctx.body.email, 320));
    const code = str(ctx.body.code, 12).replace(/\D/g, '');
    const bad = () => fail(400, 'invalid_code', 'That code is wrong or has expired. Ask for a new one if you need to.', { field: 'code' });
    if (!email.ok || code.length !== 6) bad();
    const row = getUserByEmail.get(emailIdx(email.value));
    if (!row || !row.reset_code || row.reset_expires < now() || row.reset_attempts >= CODE_TRIES) bad();
    if (!safeEqualHex(row.reset_code, codeHash('reset', row.id, code))) {
      q('UPDATE users SET reset_attempts = reset_attempts + 1 WHERE id = ?').run(row.id);
      bad();
    }
    const user = readUser(row);
    const pw = checkNewPassword(str(ctx.body.password, 1024), { username: user.username, email: user.email });
    await notBreached(pw);
    const hash = await hashPassword(pw);
    const session = tx(() => {
      q('UPDATE users SET password_enc = ?, password_changed_at = ?, reset_code = NULL, reset_expires = NULL, reset_attempts = 0 WHERE id = ?')
        .run(box.seal(hash, aad('users', 'password', user.id)), now(), user.id);
      q('DELETE FROM sessions WHERE user_id = ?').run(user.id); // sign out everywhere
      return createSession(user.id, str(ctx.body.device, 80));
    });
    limiter.reset('loginfail:e:' + user.email);
    limiter.reset('loginfail:u:' + user.username.toLowerCase());
    sendMail(user.email, mail.passwordChanged());
    return { ...session, user: publicUser(user) };
  });

  route('GET', '/v1/me', (ctx) => ({ user: publicUser(ctx.user) }), { auth: true });

  route('POST', '/v1/me/password', async (ctx) => {
    // Accounts without a password (Google / Apple only) can add one after signing in with their provider again.
    await requireReauth(ctx, ctx.body, 'currentPassword');
    const pw = checkNewPassword(str(ctx.body.newPassword, 1024), { username: ctx.user.username, email: ctx.user.email });
    if (ctx.user.passwordHash && await verifyHash(ctx.user.passwordHash, pw)) fail(400, 'invalid', 'Choose a password you haven\'t used here before.', { field: 'newPassword' });
    await notBreached(pw);
    const hash = await hashPassword(pw);
    tx(() => {
      q('UPDATE users SET password_enc = ?, password_changed_at = ? WHERE id = ?').run(box.seal(hash, aad('users', 'password', ctx.user.id)), now(), ctx.user.id);
      q('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(ctx.user.id, ctx.session.id);
    });
    sendMail(ctx.user.email, mail.passwordChanged());
    return { ok: true };
  }, { auth: true });

  route('POST', '/v1/me/username', async (ctx) => {
    limit('rename:' + ctx.user.id, 5, DAY, 'You can change your username up to 5 times a day.');
    const name = rules.checkUsername(str(ctx.body.username, 64));
    if (!name.ok) fail(400, 'invalid', name.error, { field: 'username' });
    const uIdx = userIdx(name.canonical);
    const other = getUserByName.get(uIdx);
    if (other && other.id !== ctx.user.id) fail(409, 'username_taken', 'That username is taken. Please choose another.', { field: 'username' });
    if (q('SELECT 1 FROM pending_signups WHERE username_index = ? AND expires_at > ?').get(uIdx, now())) fail(409, 'username_taken', 'That username is taken. Please choose another.', { field: 'username' });
    q('UPDATE users SET username_index = ?, username_enc = ? WHERE id = ?').run(uIdx, box.seal(name.display, aad('users', 'username', ctx.user.id)), ctx.user.id);
    return { user: publicUser({ ...ctx.user, username: name.display }) };
  }, { auth: true });

  /** Changing email: confirm the password, then a code sent to the new address. The old address is told. */
  route('POST', '/v1/me/email', async (ctx) => {
    await requireReauth(ctx, ctx.body);
    limit('emailchange:' + ctx.user.id, 5, DAY);
    const email = rules.checkEmail(str(ctx.body.email, 320));
    if (!email.ok) fail(400, 'invalid', email.error, { field: 'email' });
    if (email.value === ctx.user.email) fail(400, 'invalid', 'That\'s already your email address.', { field: 'email' });
    const eIdx = emailIdx(email.value);
    if (getUserByEmail.get(eIdx)) {
      sendMail(email.value, mail.emailInUse());
      q('UPDATE users SET pending_email_index = NULL, pending_email_enc = NULL, pending_email_code = NULL, pending_email_expires = NULL WHERE id = ?').run(ctx.user.id);
    } else {
      const code = newCode();
      q('UPDATE users SET pending_email_index = ?, pending_email_enc = ?, pending_email_code = ?, pending_email_expires = ?, pending_email_attempts = 0 WHERE id = ?')
        .run(eIdx, box.seal(email.value, aad('users', 'pending_email', ctx.user.id)), codeHash('email', ctx.user.id, code), now() + CODE_TTL, ctx.user.id);
      sendMail(email.value, mail.emailChangeCode(code));
    }
    sendMail(ctx.user.email, mail.emailChangeRequested());
    return { status: 202, body: { status: 'check_email' } };
  }, { auth: true });

  route('POST', '/v1/me/email/verify', async (ctx) => {
    const row = getUserById.get(ctx.user.id);
    const code = str(ctx.body.code, 12).replace(/\D/g, '');
    const bad = () => fail(400, 'invalid_code', 'That code is wrong or has expired.', { field: 'code' });
    if (code.length !== 6 || !row.pending_email_code || row.pending_email_expires < now() || row.pending_email_attempts >= CODE_TRIES) bad();
    if (!safeEqualHex(row.pending_email_code, codeHash('email', row.id, code))) {
      q('UPDATE users SET pending_email_attempts = pending_email_attempts + 1 WHERE id = ?').run(row.id);
      bad();
    }
    const newEmail = box.open(row.pending_email_enc, aad('users', 'pending_email', row.id));
    tx(() => {
      if (getUserByEmail.get(row.pending_email_index)) bad();
      q(`UPDATE users SET email_index = ?, email_enc = ?, pending_email_index = NULL, pending_email_enc = NULL, pending_email_code = NULL,
         pending_email_expires = NULL, pending_email_attempts = 0 WHERE id = ?`).run(row.pending_email_index, box.seal(newEmail, aad('users', 'email', row.id)), row.id);
    });
    sendMail(ctx.user.email, mail.emailChanged());
    return { user: publicUser({ ...ctx.user, email: newEmail }) };
  }, { auth: true });

  /** Everything we hold about you, decrypted (data-protection "right of access"). */
  route('GET', '/v1/me/export', (ctx) => {
    limit('export:' + ctx.user.id, 10, HOUR);
    const p = q('SELECT * FROM progress WHERE user_id = ?').get(ctx.user.id);
    const sessions = q('SELECT id, device_enc, created_at, last_used_at FROM sessions WHERE user_id = ?').all(ctx.user.id).map((s) => ({
      device: s.device_enc ? box.open(s.device_enc, aad('sessions', 'device', s.id)) : null,
      createdAt: new Date(s.created_at).toISOString(),
      lastUsedAt: new Date(s.last_used_at).toISOString(),
    }));
    const linked = q('SELECT provider, created_at FROM identities WHERE user_id = ?').all(ctx.user.id)
      .map((r) => ({ provider: PROVIDER_NAMES[r.provider], linkedAt: new Date(r.created_at).toISOString() }));
    return {
      exportedAt: new Date(now()).toISOString(),
      account: publicUser(ctx.user),
      linkedSignIns: linked,
      signedInDevices: sessions,
      progress: p ? JSON.parse(box.open(p.data_enc, aad('progress', 'data', ctx.user.id))) : null,
    };
  }, { auth: true });

  /** Permanently deletes the account, its sessions and its saved progress. */
  route('POST', '/v1/me/delete', async (ctx) => {
    await requireReauth(ctx, ctx.body);
    // Apple requires its tokens to be revoked when an account is deleted. A failure doesn't stop the deletion.
    const apple = q('SELECT subject_index, client_id, refresh_enc FROM identities WHERE user_id = ? AND provider = ?').all(ctx.user.id, 'apple');
    for (const a of apple) {
      if (!a.refresh_enc) continue;
      try {
        const ok = await oauth.appleRevoke(a.client_id, box.open(a.refresh_enc, aad('identities', 'refresh', a.subject_index)));
        if (!ok) log.error('[apple] token revocation failed');
      } catch (e) { log.error('[apple] token revocation failed: ' + (e && e.message)); }
    }
    q('DELETE FROM users WHERE id = ?').run(ctx.user.id); // sessions, progress and linked sign-ins are removed by ON DELETE CASCADE
    limiter.reset('loginfail:e:' + ctx.user.email);
    sendMail(ctx.user.email, mail.accountDeleted());
    return { deleted: true };
  }, { auth: true });

  route('GET', '/v1/progress', (ctx) => {
    const p = q('SELECT * FROM progress WHERE user_id = ?').get(ctx.user.id);
    if (!p) return { rev: 0, data: null, updatedAt: null };
    return { rev: p.rev, data: JSON.parse(box.open(p.data_enc, aad('progress', 'data', ctx.user.id))), updatedAt: new Date(p.updated_at).toISOString() };
  }, { auth: true });

  /** Optimistic concurrency: send the rev you last saw; if another device saved since, you get theirs back (409) to merge. */
  route('PUT', '/v1/progress', (ctx) => {
    limit('progress:' + ctx.user.id, 120, HOUR);
    const { rev, data } = ctx.body;
    if (!Number.isInteger(rev) || rev < 0 || !data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'invalid', 'Send { rev, data }.');
    const json = JSON.stringify(data);
    if (json.length > PROGRESS_LIMIT) fail(413, 'too_large', 'Progress data is too large.');
    return tx(() => {
      const cur = q('SELECT rev, data_enc, updated_at FROM progress WHERE user_id = ?').get(ctx.user.id);
      const curRev = cur ? cur.rev : 0;
      if (rev !== curRev) {
        return { status: 409, body: { error: 'conflict', message: 'Progress changed on another device.', rev: curRev, data: cur ? JSON.parse(box.open(cur.data_enc, aad('progress', 'data', ctx.user.id))) : null } };
      }
      const t = now();
      q('INSERT INTO progress (user_id, rev, data_enc, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET rev = excluded.rev, data_enc = excluded.data_enc, updated_at = excluded.updated_at')
        .run(ctx.user.id, curRev + 1, box.seal(json, aad('progress', 'data', ctx.user.id)), t);
      return { rev: curRev + 1, updatedAt: new Date(t).toISOString() };
    });
  }, { auth: true, limit: PROGRESS_LIMIT + 4096 });

  // ---------------------------------------------------------------- housekeeping
  function sweep() {
    const t = now();
    q('DELETE FROM pending_signups WHERE expires_at < ?').run(t - DAY);
    q('DELETE FROM sessions WHERE expires_at < ? OR absolute_expires_at < ?').run(t, t);
    q('UPDATE users SET reset_code = NULL, reset_expires = NULL WHERE reset_expires < ?').run(t);
    q('UPDATE users SET pending_email_index = NULL, pending_email_enc = NULL, pending_email_code = NULL, pending_email_expires = NULL WHERE pending_email_expires < ?').run(t);
    q('DELETE FROM oauth_nonces WHERE expires_at < ?').run(t);
    limiter.sweep();
  }

  const handler = createHandler({ config, router, authenticate, log });
  return { handler, sweep, store, close: () => store.close() };
}

module.exports = { createApp };
