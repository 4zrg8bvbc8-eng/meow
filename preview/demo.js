/*
 * PREVIEW ONLY: a pretend accounts server that runs inside the browser, so the sign-in screens can be tried in
 * the web preview before the real server (server/) is online. It is not part of the app: it lives outside www/,
 * so `npx cap sync` and the app builds never include it. tools/build-preview.js adds it to the preview page.
 *
 * Everything stays in this browser's storage. "Emails" appear as a banner; Google and Apple are simulated.
 */
(function (root) {
  const NN = (root.NN = root.NN || {});
  const KEY = 'ekigo:demo-server';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } };
  let db = load() || { users: [], sessions: {}, pending: {}, nonces: {}, progress: {} };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* storage full */ } };

  const rnd = (n = 16) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
  const code6 = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
  async function hash(pw) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ekigo-demo:' + pw));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  const R = () => NN.rules;
  const byEmail = (e) => db.users.find((u) => u.email === e);
  const byName = (n) => db.users.find((u) => u.username.toLowerCase() === String(n).toLowerCase());
  // Pretend other learners, so the "username taken" message can be tried in the preview.
  const OTHERS = ['kuro_fan', 'sakura', 'yuki_92', 'hana', 'tanuki', 'ekiben', 'neko'];
  const nameTaken = (n) => !!byName(n) || OTHERS.includes(String(n).toLowerCase());
  const pub = (u) => ({ username: u.username, email: u.email, createdAt: u.createdAt, hasPassword: !!u.pw, signInWith: Object.keys(u.links || {}) });
  const session = (u, device) => { const token = 'ekg_' + rnd(32).slice(0, 43); db.sessions[token] = { id: u.id, device }; save(); return { token, expiresAt: new Date(Date.now() + 30 * 864e5).toISOString(), user: pub(u) }; };

  // ---------------------------------------------------------------- visible "emails"
  function banner(text) {
    let el = document.getElementById('demo-mail');
    if (!el) {
      el = document.createElement('div');
      el.id = 'demo-mail';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:9999;max-width:min(92vw,420px);background:#141c3f;color:#fff;border-radius:14px;padding:12px 16px;font:600 15px/1.4 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.3)';
      document.body.appendChild(el);
    }
    el.innerHTML = '<div style="opacity:.7;font-size:12px;letter-spacing:.06em;margin-bottom:4px">DEMO EMAIL</div>' + text + '<div style="opacity:.7;font-size:12px;margin-top:6px">Tap to close.</div>';
    el.onclick = () => el.remove();
  }

  // ---------------------------------------------------------------- the pretend API
  const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  const fail = (status, error, message, extra = {}) => reply(status, { error, message, ...extra });

  async function handle(method, path, body, token) {
    const s = token && db.sessions[token];
    const me = s && db.users.find((u) => u.id === s.id);
    const needAuth = () => (!me ? fail(401, 'unauthenticated', 'Please log in.') : null);
    const reauth = async (field = 'password') => {
      if (body.idToken) {
        const t = parseToken(body.idToken);
        if (!t || !db.nonces[body.nonce]) return fail(401, 'provider_failed', 'This sign-in has expired. Please try again.');
        delete db.nonces[body.nonce];
        if (!me.links || me.links[t.provider] !== t.sub) return fail(403, 'wrong_account', 'That account isn\'t linked to this Ekigo account.');
        return null;
      }
      if (!me.pw) return fail(403, 'reauth_required', 'Please confirm it\'s you by signing in again.');
      return (await hash(body[field] || '')) === me.pw ? null : fail(403, 'wrong_password', 'That password isn\'t right.', { field });
    };
    const strong = async (pw, ctx) => { const est = await NN.account.loadEstimator().catch(() => null); return !!pw && R().passwordStrength(pw, ctx, est).ok; };

    switch (method + ' ' + path) {
      case 'GET /v1/auth/providers': return reply(200, { google: true, apple: true });
      case 'POST /v1/auth/signup': {
        const e = R().checkEmail(body.email); if (!e.ok) return fail(400, 'invalid', e.error, { field: 'email' });
        const n = R().checkUsername(body.username); if (!n.ok) return fail(400, 'invalid', n.error, { field: 'username' });
        if (!await strong(body.password, { username: n.display, email: e.value })) return fail(400, 'weak_password', 'Choose a stronger password.', { field: 'password' });
        if (nameTaken(n.display)) return fail(409, 'username_taken', 'That username is taken. Please choose another.', { field: 'username' });
        const c = code6();
        db.pending[e.value] = { username: n.display, pw: await hash(body.password), code: c };
        save();
        banner(byEmail(e.value) ? `To ${e.value}: someone tried to sign up with this email, but it already has an account.` : `To ${e.value}: your Ekigo code is <b style="font-size:20px;letter-spacing:.1em">${c}</b>`);
        return reply(202, { status: 'check_email' });
      }
      case 'POST /v1/auth/signup/resend': {
        const p = db.pending[body.email]; if (p) { p.code = code6(); save(); banner(`To ${body.email}: your new Ekigo code is <b style="font-size:20px;letter-spacing:.1em">${p.code}</b>`); }
        return reply(202, { status: 'check_email' });
      }
      case 'POST /v1/auth/signup/verify': {
        const p = db.pending[body.email];
        if (!p || p.code !== body.code || byEmail(body.email)) return fail(400, 'invalid_code', 'That code is wrong or has expired.', { field: 'code' });
        const u = { id: rnd(), email: body.email, username: p.username, pw: p.pw, createdAt: new Date().toISOString(), links: {} };
        db.users.push(u); delete db.pending[body.email];
        return reply(201, session(u, body.device));
      }
      case 'POST /v1/auth/login': {
        const l = String(body.login || '').trim();
        const u = l.includes('@') ? byEmail(R().normalizeEmail(l)) : byName(l);
        if (!u || !u.pw || (await hash(body.password)) !== u.pw) return fail(401, 'invalid_login', 'That email/username and password don\'t match an account.');
        return reply(200, session(u, body.device));
      }
      case 'POST /v1/auth/logout': delete db.sessions[token]; save(); return reply(200, { ok: true });
      case 'POST /v1/auth/logout-all': if (me) Object.keys(db.sessions).forEach((k) => { if (db.sessions[k].id === me.id) delete db.sessions[k]; }); save(); return reply(200, { ok: true });
      case 'POST /v1/auth/password/forgot': {
        const u = byEmail(body.email);
        if (u) { u.reset = code6(); save(); banner(`To ${u.email}: your password reset code is <b style="font-size:20px;letter-spacing:.1em">${u.reset}</b>`); }
        return reply(202, { status: 'check_email' });
      }
      case 'POST /v1/auth/password/reset': {
        const u = byEmail(body.email);
        if (!u || !u.reset || u.reset !== body.code) return fail(400, 'invalid_code', 'That code is wrong or has expired.', { field: 'code' });
        if (!await strong(body.password, u)) return fail(400, 'weak_password', 'Choose a stronger password.', { field: 'password' });
        u.pw = await hash(body.password); delete u.reset;
        return reply(200, session(u, body.device));
      }
      case 'POST /v1/auth/oauth/nonce': { const n = rnd(); db.nonces[n] = Date.now(); save(); return reply(200, { nonce: n, expiresIn: 600 }); }
      case 'POST /v1/auth/oauth': {
        const t = parseToken(body.idToken);
        if (!t || t.nonce !== body.nonce || !db.nonces[body.nonce]) return fail(401, 'provider_failed', 'This sign-in has expired. Please try again.');
        const linked = db.users.find((u) => u.links && u.links[t.provider] === t.sub);
        if (linked) { delete db.nonces[body.nonce]; return reply(200, session(linked, body.device)); }
        const existing = byEmail(t.email);
        if (existing) return fail(409, 'email_in_use', `${t.email} already has an Ekigo account. Log in with your email and password instead.`, { email: t.email, hasPassword: !!existing.pw });
        if (body.username === undefined) {
          let base = (t.name || t.email.split('@')[0]).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 16) || 'learner';
          let cand = base; for (let i = 2; nameTaken(cand); i++) cand = base + i;
          return fail(400, 'details_required', 'Choose a username to finish creating your account.', { email: t.email, suggestedUsername: cand });
        }
        const n = R().checkUsername(body.username); if (!n.ok) return fail(400, 'invalid', n.error, { field: 'username' });
        if (nameTaken(n.display)) return fail(409, 'username_taken', 'That username is taken. Please choose another.', { field: 'username' });
        if (body.acceptTerms !== true || body.ageConfirmed !== true) return fail(400, 'invalid', 'Please accept the Terms.', { field: 'acceptTerms' });
        delete db.nonces[body.nonce];
        const u = { id: rnd(), email: t.email, username: n.display, pw: '', createdAt: new Date().toISOString(), links: { [t.provider]: t.sub } };
        db.users.push(u);
        return reply(201, session(u, body.device));
      }
      case 'GET /v1/me': return needAuth() || reply(200, { user: pub(me) });
      case 'POST /v1/auth/username/check': {
        const n = R().checkUsername(body.username); if (!n.ok) return reply(200, { available: false, reason: 'invalid', message: n.error });
        const pendingOther = Object.entries(db.pending).some(([em, p]) => p.username.toLowerCase() === n.canonical && em !== String(body.email || '').trim().toLowerCase());
        if (!nameTaken(n.display) && !pendingOther) return reply(200, { available: true, username: n.display });
        let i = 2; while (nameTaken(n.display.slice(0, 18) + i)) i++;
        return reply(200, { available: false, reason: 'taken', message: 'That username is taken.', suggestion: (n.display.slice(0, 18) + i) });
      }
      case 'POST /v1/me/username': {
        if (!me) return needAuth();
        const n = R().checkUsername(body.username); if (!n.ok) return fail(400, 'invalid', n.error, { field: 'username' });
        const o = byName(n.display); if ((o && o !== me) || (!o && nameTaken(n.display))) return fail(409, 'username_taken', 'That username is taken. Please choose another.', { field: 'username' });
        me.username = n.display; save(); return reply(200, { user: pub(me) });
      }
      case 'POST /v1/me/password': {
        if (!me) return needAuth();
        const r = await reauth('currentPassword'); if (r) return r;
        if (!await strong(body.newPassword, me)) return fail(400, 'weak_password', 'Choose a stronger password.', { field: 'newPassword' });
        me.pw = await hash(body.newPassword); save(); return reply(200, { ok: true });
      }
      case 'POST /v1/me/email': {
        if (!me) return needAuth();
        const r = await reauth(); if (r) return r;
        const e = R().checkEmail(body.email); if (!e.ok) return fail(400, 'invalid', e.error, { field: 'email' });
        me.pendingEmail = e.value; me.emailCode = code6(); save();
        banner(`To ${e.value}: your code to confirm this address is <b style="font-size:20px;letter-spacing:.1em">${me.emailCode}</b>`);
        return reply(202, { status: 'check_email' });
      }
      case 'POST /v1/me/email/verify': {
        if (!me) return needAuth();
        if (!me.emailCode || body.code !== me.emailCode) return fail(400, 'invalid_code', 'That code is wrong or has expired.', { field: 'code' });
        me.email = me.pendingEmail; delete me.pendingEmail; delete me.emailCode; save();
        return reply(200, { user: pub(me) });
      }
      case 'GET /v1/me/export': return needAuth() || reply(200, { note: 'Demo data, stored only in this browser.', account: pub(me), progress: (db.progress[me.id] || {}).data || null });
      case 'POST /v1/me/delete': {
        if (!me) return needAuth();
        const r = await reauth(); if (r) return r;
        db.users = db.users.filter((u) => u !== me);
        Object.keys(db.sessions).forEach((k) => { if (db.sessions[k].id === me.id) delete db.sessions[k]; });
        delete db.progress[me.id]; save();
        return reply(200, { deleted: true });
      }
      case 'GET /v1/progress': { if (!me) return needAuth(); const p = db.progress[me.id]; return reply(200, p ? { rev: p.rev, data: p.data } : { rev: 0, data: null }); }
      case 'PUT /v1/progress': {
        if (!me) return needAuth();
        const p = db.progress[me.id] || { rev: 0, data: null };
        if (body.rev !== p.rev) return reply(409, { error: 'conflict', rev: p.rev, data: p.data });
        db.progress[me.id] = { rev: p.rev + 1, data: body.data }; save();
        return reply(200, { rev: p.rev + 1 });
      }
      default: return fail(404, 'not_found', 'Not found.');
    }
  }

  async function demoFetch(url, opts = {}) {
    const path = String(url).replace(/^demo:/, '');
    const body = opts.body ? JSON.parse(opts.body) : {};
    const auth = (opts.headers && opts.headers.Authorization) || '';
    await new Promise((r) => setTimeout(r, 250)); // feel like a network
    db = load() || db;
    const res = await handle(opts.method || 'GET', path, body, auth.replace(/^Bearer /, ''));
    save();
    return res;
  }

  // ---------------------------------------------------------------- pretend Google / Apple
  const DEMO_PEOPLE = {
    google: { sub: 'g-1001', email: 'hana.demo@gmail.com', name: 'Hana Demo', label: 'Hana Demo', sub2: 'hana.demo@gmail.com' },
    apple: { sub: 'a-2002', email: 'k7q2x9@privaterelay.appleid.com', name: 'Kai Demo', label: 'Kai Demo', sub2: 'Hide My Email' },
  };
  const parseToken = (tok) => { try { return /^demo\./.test(tok) ? JSON.parse(decodeURIComponent(escape(atob(tok.slice(5))))) : null; } catch (e) { return null; } };
  const makeToken = (o) => 'demo.' + btoa(unescape(encodeURIComponent(JSON.stringify(o))));

  function socialSignIn(provider, nonce) {
    const who = DEMO_PEOPLE[provider];
    const name = provider === 'google' ? 'Google' : 'Apple';
    return new Promise((resolve, reject) => {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'position:fixed;inset:0;z-index:9998;background:rgba(10,14,30,.55);display:grid;place-items:center;padding:20px';
      wrap.innerHTML = `<div role="dialog" aria-modal="true" aria-label="Demo ${name} sign-in" style="background:#fff;color:#1f1f1f;border-radius:20px;padding:22px;width:min(360px,100%);font:16px/1.4 system-ui,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.35)">
        <div style="font-size:12px;letter-spacing:.06em;color:#777;margin-bottom:6px">DEMO · NOT REALLY ${name.toUpperCase()}</div>
        <div style="font-weight:700;font-size:19px;margin-bottom:4px">Sign in with ${name}</div>
        <div style="color:#555;margin-bottom:16px">to continue to Ekigo.</div>
        <button data-d="ok" style="display:flex;gap:12px;align-items:center;width:100%;text-align:left;border:1px solid #ddd;border-radius:14px;padding:12px;background:#fafafa;cursor:pointer;font:inherit">
          <span style="width:38px;height:38px;border-radius:50%;background:${provider === 'google' ? '#4285F4' : '#000'};color:#fff;display:grid;place-items:center;font-weight:700">${who.label[0]}</span>
          <span><b>${who.label}</b><br><small style="color:#666">${who.sub2}</small></span></button>
        <button data-d="no" style="margin-top:12px;width:100%;border:0;background:none;color:#555;padding:10px;cursor:pointer;font:inherit">Cancel</button></div>`;
      document.body.appendChild(wrap);
      wrap.addEventListener('click', (e) => {
        const b = e.target.closest('[data-d]');
        if (!b && e.target !== wrap) return;
        wrap.remove();
        if (b && b.dataset.d === 'ok') resolve({ idToken: makeToken({ provider, sub: who.sub, email: who.email, name: who.name, nonce }), authorizationCode: '', name: who.name });
        else reject(new NN.social.SocialError('Sign-in was cancelled.', true));
      });
    });
  }

  function reset() { localStorage.removeItem(KEY); db = { users: [], sessions: {}, pending: {}, nonces: {}, progress: {} }; }

  NN.demo = { fetch: demoFetch, socialSignIn, reset };
  // Show the account sections of the Privacy Policy and Terms, as an app with a real server would.
  if (NN.config) {
    NN.config.apiBase = NN.config.apiBase || 'https://accounts.example.invalid';
    NN.config.google = { ...(NN.config.google || {}), webClientId: (NN.config.google || {}).webClientId || 'demo' };
    NN.config.apple = { ...(NN.config.apple || {}), enabled: true };
  }

  // A small, always-visible note so nobody mistakes the preview for the real thing.
  document.addEventListener('DOMContentLoaded', () => {
    const tag = document.createElement('div');
    tag.textContent = 'Preview · accounts are simulated';
    tag.style.cssText = 'position:fixed;z-index:9997;background:rgba(20,28,63,.85);color:#fff;font:600 11px/1 system-ui,sans-serif;padding:6px 9px;border-radius:999px;pointer-events:none;letter-spacing:.02em';
    // Phones: top centre (the tab bar is at the bottom). Wide screens: bottom left, clear of the top tab bar.
    const wide = matchMedia('(min-width: 900px)');
    // On phones, lesson and exam screens use the top row for their own header, so the note hides there
    // and shows again everywhere else (including the sign-in screens).
    const place = () => Object.assign(tag.style, wide.matches
      ? { left: '12px', top: 'auto', bottom: '12px', transform: 'none', display: '' }
      : { left: '50%', top: '6px', bottom: 'auto', transform: 'translateX(-50%)', display: document.querySelector('.lesson-top') ? 'none' : '' });
    place();
    wide.addEventListener('change', place);
    new MutationObserver(place).observe(document.body, { childList: true, subtree: true });
    document.body.appendChild(tag);
  });
})(window);
