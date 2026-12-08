/*
 * "Continue with Google" and "Continue with Apple".
 *
 *  - Phone apps: the native sign-in sheets, through the SocialLogin plugin (@capgo/capacitor-social-login).
 *    Apple sign-in is offered on iPhone and iPad only.
 *  - Web: Google in a popup (OpenID Connect, ID token + nonce, returned to oauth-callback.html), and Apple with
 *    Apple's own "Sign in with Apple JS", loaded only when someone taps the button.
 *
 * Either way the app only receives a signed ID token, which the Ekigo server checks (signature, audience,
 * expiry and a single-use nonce it issued). Google and Apple passwords never pass through Ekigo.
 */
(function (root) {
  const NN = root.NN;
  const PF = NN.platform;
  const CFG = NN.config;
  const g = () => CFG.google || {};
  const a = () => CFG.apple || {};
  const plugin = () => root.Capacitor && root.Capacitor.Plugins && root.Capacitor.Plugins.SocialLogin;

  class SocialError extends Error {
    constructor(message, cancelled = false) { super(message); this.cancelled = cancelled; }
  }
  const NAMES = { google: 'Google', apple: 'Apple' };
  const tr = (s, vars) => (NN.i18n ? NN.i18n.t(s, vars) : s);

  /** Which buttons to show on this device. */
  function available() {
    if (NN.demo) return { google: true, apple: true };
    if (PF.isNative()) {
      const ios = PF.platform() === 'ios';
      return {
        google: !!(plugin() && g().webClientId && (!ios || g().iosClientId)),
        apple: !!(plugin() && ios && a().enabled),
      };
    }
    return { google: !!g().webClientId, apple: !!(a().enabled && a().serviceId && a().redirectUri) };
  }

  // ---------------------------------------------------------------- native (Capacitor plugin)
  let nativeReady = null;
  function initNative() {
    if (!nativeReady) {
      const opts = {};
      if (g().webClientId) opts.google = { webClientId: g().webClientId, iOSClientId: g().iosClientId, iOSServerClientId: g().webClientId, mode: 'online' };
      if (PF.platform() === 'ios') opts.apple = { clientId: a().bundleId || 'ekigo', useProperTokenExchange: true };
      nativeReady = plugin().initialize(opts).catch((e) => { nativeReady = null; throw e; });
    }
    return nativeReady;
  }
  async function nativeSignIn(provider, nonce) {
    await initNative();
    const options = provider === 'apple' ? { scopes: ['email', 'name'], nonce } : { nonce };
    const r = await plugin().login({ provider, options });
    const res = (r && r.result) || {};
    if (!res.idToken) throw new SocialError(tr('{provider} didn\'t return a sign-in. Please try again.', { provider: NAMES[provider] }));
    const p = res.profile || {};
    const name = [p.givenName, p.familyName].filter(Boolean).join(' ') || p.name || '';
    return { idToken: res.idToken, authorizationCode: res.authorizationCode || '', name };
  }

  // ---------------------------------------------------------------- web
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if ([...document.scripts].some((s) => s.src === src)) return resolve();
      const s = Object.assign(document.createElement('script'), { src, async: true, crossOrigin: 'anonymous' });
      s.onload = resolve;
      s.onerror = () => reject(new SocialError('Couldn\'t reach Apple. Check your connection and try again.'));
      document.head.appendChild(s);
    });
  }
  const randomState = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

  function googleWeb(nonce) {
    const state = randomState();
    const redirect = new URL('oauth-callback.html', location.href).href.split('#')[0];
    const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: g().webClientId, redirect_uri: redirect, response_type: 'id_token', scope: 'openid email profile',
      nonce, state, prompt: 'select_account',
    });
    const w = 480; const h = 640;
    const popup = root.open(url, 'ekigo-google', `popup,width=${w},height=${h},left=${Math.max(0, (screen.width - w) / 2)},top=${Math.max(0, (screen.height - h) / 2)}`);
    if (!popup) return Promise.reject(new SocialError('Your browser blocked the Google window. Allow pop-ups for this site and try again.'));
    return new Promise((resolve, reject) => {
      const done = (fn, v) => { root.removeEventListener('message', onMsg); clearInterval(timer); fn(v); };
      function onMsg(e) {
        if (e.origin !== location.origin || !e.data || e.data.type !== 'ekigo-oauth') return;
        const p = e.data.params || {};
        if (p.state !== state) return; // not our request
        if (p.error) return done(reject, new SocialError(p.error === 'access_denied' ? 'Sign-in was cancelled.' : 'Google sign-in didn\'t work. Please try again.', p.error === 'access_denied'));
        if (!p.id_token) return done(reject, new SocialError('Google didn\'t return a sign-in. Please try again.'));
        done(resolve, { idToken: p.id_token, authorizationCode: '', name: '' });
      }
      root.addEventListener('message', onMsg);
      const timer = setInterval(() => { if (popup.closed) done(reject, new SocialError('Sign-in was cancelled.', true)); }, 600);
    });
  }

  async function appleWeb(nonce) {
    await loadScript('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js');
    root.AppleID.auth.init({ clientId: a().serviceId, scope: 'name email', redirectURI: a().redirectUri, usePopup: true, nonce, state: randomState() });
    try {
      const r = await root.AppleID.auth.signIn();
      const n = (r.user && r.user.name) || {};
      return { idToken: r.authorization.id_token, authorizationCode: r.authorization.code || '', name: [n.firstName, n.lastName].filter(Boolean).join(' ') };
    } catch (e) {
      const cancelled = e && /popup_closed|user_cancelled/i.test(e.error || '');
      throw new SocialError(cancelled ? 'Sign-in was cancelled.' : 'Apple sign-in didn\'t work. Please try again.', cancelled);
    }
  }

  /** Opens Google's or Apple's sign-in and resolves with { idToken, authorizationCode, name }. */
  async function signIn(provider, nonce) {
    if (!NAMES[provider]) throw new SocialError('Unknown sign-in option.');
    if (NN.demo) return NN.demo.socialSignIn(provider, nonce);
    try {
      if (PF.isNative()) return await nativeSignIn(provider, nonce);
      return provider === 'google' ? await googleWeb(nonce) : await appleWeb(nonce);
    } catch (e) {
      if (e instanceof SocialError) throw e;
      const msg = String((e && (e.message || e.code)) || '');
      const cancelled = /cancel|canceled|cancelled|1001|12501|dismiss/i.test(msg);
      throw new SocialError(cancelled ? 'Sign-in was cancelled.' : tr('{provider} sign-in didn\'t work. Please try again.', { provider: NAMES[provider] }), cancelled);
    }
  }

  // ---------------------------------------------------------------- buttons (Google and Apple branding guidelines)
  const GOOGLE_G = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  const APPLE_LOGO = '<svg viewBox="0 0 384 512" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/></svg>';
  // Both companies publish these button labels in many languages; ours follow the app's language.
  function buttons(attr = 'data-acct="social"') {
    const av = available();
    return (av.apple ? `<button type="button" class="sso sso-apple" ${attr} data-provider="apple">${APPLE_LOGO}<span>${tr('Continue with Apple')}</span></button>` : '')
      + (av.google ? `<button type="button" class="sso sso-google" ${attr} data-provider="google">${GOOGLE_G}<span>${tr('Continue with Google')}</span></button>` : '');
  }

  NN.social = { available, signIn, buttons, SocialError, NAMES };
})(typeof window !== 'undefined' ? window : globalThis);
