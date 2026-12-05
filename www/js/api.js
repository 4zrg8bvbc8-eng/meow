/*
 * Talks to the Ekigo accounts server (server/). The session token is kept in the phone's app storage
 * (or this browser's storage on the web) and sent as a bearer token; no cookies are used.
 * Only HTTPS servers are accepted, except a server on this computer during development.
 */
(function (root) {
  const NN = root.NN;
  const PF = NN.platform;
  const SESSION_KEY = 'ekigo:session';

  class ApiError extends Error {
    constructor(status, code, message, extra = {}) {
      super(message);
      Object.assign(this, { status, code }, extra);
    }
  }

  function base() {
    const url = String((NN.config && NN.config.apiBase) || '').replace(/\/+$/, '');
    if (!url) return '';
    try {
      const u = new URL(url);
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
      if (u.protocol === 'https:' || (u.protocol === 'http:' && local)) return url;
    } catch (e) { /* invalid */ }
    console.warn('Ekigo: apiBase must be an https:// address. Accounts are disabled.');
    return '';
  }

  // ---------------------------------------------------------------- session storage
  let session = null; // { token, expiresAt, user, rev, syncedAt }
  async function restore() {
    let raw = null;
    if (PF.isNative()) raw = await PF.restore(SESSION_KEY);
    else try { raw = localStorage.getItem(SESSION_KEY); } catch (e) { raw = null; }
    try { session = raw ? JSON.parse(raw) : null; } catch (e) { session = null; }
    if (session && (!session.token || (session.expiresAt && Date.parse(session.expiresAt) < Date.now() - 180 * 864e5))) session = null;
    return session;
  }
  function store(s) {
    session = s;
    const raw = s ? JSON.stringify(s) : null;
    if (PF.isNative()) { if (raw) PF.persist(SESSION_KEY, raw); else PF.forget(SESSION_KEY); return; }
    try { if (raw) localStorage.setItem(SESSION_KEY, raw); else localStorage.removeItem(SESSION_KEY); } catch (e) { /* storage blocked */ }
  }
  const update = (patch) => store({ ...session, ...patch });

  // ---------------------------------------------------------------- requests
  async function call(method, path, body, { auth = true, timeoutMs = 20000 } = {}) {
    const url = NN.demo ? 'demo:' : base(); // NN.demo exists only in the web preview, never in app builds
    if (!url) throw new ApiError(0, 'not_configured', 'Accounts aren\'t available in this version of the app.');
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && session && session.token) headers.Authorization = 'Bearer ' + session.token;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let res;
    try {
      res = await (NN.demo ? NN.demo.fetch : fetch)(url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    } catch (e) {
      throw new ApiError(0, 'offline', 'Can\'t reach the Ekigo server. Check your internet connection and try again.');
    } finally { clearTimeout(timer); }
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    // Only a dead or revoked session signs you out (a wrong password on a settings form is a 403).
    if (res.status === 401 && auth && session && (!data || data.error === 'unauthenticated')) {
      store(null);
      NN.api.onSignedOut && NN.api.onSignedOut();
    }
    if (!res.ok && res.status !== 409) {
      const d = data || {};
      throw new ApiError(res.status, d.error || 'error', d.message || 'Something went wrong. Please try again.', { field: d.field, retryAfter: d.retryAfter, data: d });
    }
    return { status: res.status, data };
  }

  /** Short device label so you can recognise your sessions in a data export. */
  function deviceLabel() {
    const p = PF.platform();
    if (p === 'android') return 'Android App';
    if (p === 'ios') return 'iPhone/iPad app';
    const ua = navigator.userAgent;
    const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    return browser + ' (web)';
  }

  NN.api = {
    ApiError, call, restore, store, update, deviceLabel,
    configured: () => !!(NN.demo || base()),
    session: () => session,
    signedIn: () => !!(session && session.token),
    onSignedOut: null,
  };
})(typeof window !== 'undefined' ? window : globalThis);
