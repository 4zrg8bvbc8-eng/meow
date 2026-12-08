/*
 * Ekigo accounts: sign up with email, Google or Apple, verify email, log in, reset password, manage and
 * delete the account, and sync progress between devices.
 *
 * When an accounts server is configured (config.apiBase) an account is required: "Get Started" leads to
 * the sign-in screen before the setup questions, and signing out returns there. Without a server (or with
 * config.requireAccount set to false) the app works on its own and accounts are optional.
 *
 * Security notes for the app side:
 *  - Passwords are never stored, logged or put back into the page; they live only in the input fields.
 *  - Username, email and password rules come from js/rules.js, which the server shares and re-checks.
 *  - New passwords need a lowercase letter, an uppercase letter, a number and a special character. That's all.
 *    The strength bar (zxcvbn-ts, loaded only when a password field is shown) is a guide and never blocks a password.
 */
(function (root) {
  const NN = root.NN;
  const R = NN.rules;
  const API = NN.api;
  const CFG = NN.config;
  let H = null; // hooks from app.js

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { t, tmsg } = NN.i18n;
  const th = (s, html) => NN.i18n.fill(esc(t(s)), html);

  // ================================================================ password strength (zxcvbn-ts, loaded lazily)
  let estimator = null;
  let estimatorLoading = null;
  function loadEstimator() {
    if (estimator) return Promise.resolve(estimator);
    if (!estimatorLoading) {
      const load = (name) => new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = `vendor/zxcvbn/${name}.js`;
        s.onload = resolve;
        s.onerror = () => reject(new Error('load ' + name));
        document.head.appendChild(s);
      });
      estimatorLoading = load('core').then(() => load('language-common')).then(() => load('language-en')).then(() => {
        const z = root.zxcvbnts;
        const common = z['language-common'];
        const en = z['language-en'];
        const factory = new z.core.ZxcvbnFactory({ translations: en.translations, graphs: common.adjacencyGraphs, dictionary: { ...common.dictionary, ...en.dictionary } });
        estimator = (pw, inputs) => factory.check(pw, inputs);
        return estimator;
      }).catch((e) => { estimatorLoading = null; throw e; });
    }
    return estimatorLoading;
  }

  // ================================================================ screen state (memory only; never passwords)
  let screen = 'start';
  let form = {};      // remembered non-secret values: email, username, login
  let notice = '';     // message shown at the top of a screen
  let returnTo = 'me';
  let resendAt = 0;
  let resendTimer = null;
  let pendingOAuth = null; // Google / Apple sign-in waiting for a username and consent (memory only)

  const required = () => API.configured() && CFG.requireAccount !== false;
  const gated = () => required() && !API.signedIn();
  const AUTH_SCREENS = ['gate', 'signup', 'verify', 'login', 'forgot', 'reset', 'oauth-details'];
  const ACCOUNT_SCREENS = ['manage', 'username', 'password', 'email', 'email-verify', 'delete'];
  const me = () => (API.session() && API.session().user) || {};
  const hasPassword = () => me().hasPassword !== false;
  const providerName = () => NN.social.NAMES[(me().signInWith || [])[0]] || 'Google';

  function open(name, opts = {}) {
    screen = name;
    notice = opts.notice || '';
    if (opts.returnTo) returnTo = opts.returnTo;
    if (opts.form) form = { ...form, ...opts.form };
    H.go('account');
    H.render();
  }

  // ================================================================ markup helpers
  const fieldId = (name) => 'f-' + name;
  function field({ name, label, type = 'text', value = '', auto = 'off', hint = '', attrs = '' }) {
    const id = fieldId(name);
    const isPw = type === 'password';
    const input = `<input id="${id}" name="${name}" type="${type}" value="${isPw ? '' : esc(value)}" autocomplete="${auto}" aria-describedby="${id}-err ${hint ? id + '-hint' : ''}" ${attrs}>`;
    return `<div class="fld" data-fld="${name}">
      <label for="${id}">${esc(label)}</label>
      ${isPw ? `<div class="pw">${input}<button type="button" class="pw-eye" data-acct="eye" aria-controls="${id}" aria-pressed="false">${esc(t('Show'))}</button></div>` : input}
      <small class="fe" id="${id}-err" aria-live="polite"></small>
      ${name === 'username' ? `<small class="fa" id="${id}-avail" aria-live="polite"></small>` : ''}
      ${hint ? `<small class="fh" id="${id}-hint">${esc(hint)}</small>` : ''}
    </div>`;
  }
  const meter = (name) => `<div class="pwm" data-meter="${name}">
      <div class="pwm-bar" role="meter" aria-label="${esc(t('Password Strength'))}" aria-valuemin="0" aria-valuemax="4" aria-valuenow="0" aria-valuetext="${esc(t('No Password Yet'))}"><i></i><i></i><i></i><i></i></div>
      <div class="pwm-row"><b class="pwm-label">${esc(t('Password Strength'))}</b><span class="pwm-req">${esc(t('Needs all four'))}</span></div>
      <ul class="pwm-checks" aria-label="${esc(t('Password requirements'))}">${R.REQUIREMENTS.map((q) => `<li data-req="${q.key}"><span class="pwm-dot" aria-hidden="true"></span>${esc(t(q.label))}<span class="sr-only">: ${esc(t('not yet'))}</span></li>`).join('')}</ul>
      <ul class="pwm-tips"></ul>
    </div>`;
  const check = (name, html) => `<div class="fld chk" data-fld="${name}"><label class="tick-row"><input type="checkbox" name="${name}" id="${fieldId(name)}"><span>${html}</span></label><small class="fe" id="${fieldId(name)}-err" aria-live="polite"></small></div>`;
  const usernameAttrs = `inputmode="text" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="${R.USERNAME.max}" pattern="[A-Za-z0-9_.]+"`;
  const emailAttrs = 'inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="254"';
  const codeAttrs = 'inputmode="numeric" pattern="[0-9]*" maxlength="6" autocapitalize="none" class="code-input"';
  const pwAttrs = `maxlength="${R.PASSWORD.max}" autocapitalize="none" autocorrect="off" spellcheck="false"`;
  const terms = () => `<a href="#legal-terms" data-peek="terms">${esc(t('Terms of Use'))}</a>`;
  const privacy = () => `<a href="#legal-privacy" data-peek="privacy">${esc(t('Privacy Policy'))}</a>`;
  const consentBoxes = () => `
      ${check('ageConfirmed', esc(t('I\'m {age} or older.', { age: CFG.minimumAge })))}
      ${check('acceptTerms', th('I agree to the {terms} and have read the {privacy}.', { terms: terms(), privacy: privacy() }))}`;
  const nameHint = () => t('{min}–{max} characters: letters, numbers, underscores and full stops. No spaces. Other learners may see it later.', { min: R.USERNAME.min, max: R.USERNAME.max });
  const b = (x) => `<b>${esc(x)}</b>`;
  const linkBtn = (to, text) => `<button class="link" data-acct="go" data-to="${to}">${esc(text)}</button>`;

  /** title and sub are plain text; subHtml is already-escaped HTML. */
  function page(title, sub, body, { back = true, subHtml = '' } = {}) {
    return `<div class="acct"><div class="acct-in">
      ${back ? `<button class="btn small ghost acct-back" data-acct="back">← ${esc(t('Back'))}</button>` : ''}
      <div class="acct-head"><span class="acct-badge" aria-hidden="true">${H.icon}</span><h1>${esc(title)}</h1>${sub || subHtml ? `<p class="muted">${subHtml || esc(sub)}</p>` : ''}</div>
      ${notice ? `<p class="acct-note" role="status">${esc(notice)}</p>` : ''}
      ${body}
    </div></div>`;
  }
  const formTag = (name, inner, submit) => `<form class="acct-form" data-form="${name}" novalidate>
      ${inner}
      <p class="form-err" role="alert" aria-live="assertive"></p>
      <button class="btn wide" type="submit" data-submit>${esc(submit)}</button>
    </form>`;
  const confirmWith = () => `<p class="fh">${esc(t('You\'ll be asked to sign in with {provider} to confirm it\'s you.', { provider: providerName() }))}</p>`;

  // ================================================================ screens
  const SCREENS = {
    gate: () => {
      const st = H.getState();
      const av = NN.social.available();
      const social = av.google || av.apple;
      return page(st.onboarded ? t('Sign In to Continue') : t('Join Ekigo'), st.onboarded
        ? t('Sign in or create an account to keep learning. Progress on this device is saved to your account.')
        : t('Your account keeps your progress safe and lets you carry on from any phone or computer.'), `
        ${social ? `<div class="sso-list">${NN.social.buttons()}</div><p class="form-err social-err" role="alert" aria-live="assertive"></p>
        <div class="or" role="separator"><span>${esc(t('or'))}</span></div>` : ''}
        <div class="acct-actions"><button class="btn wide" data-acct="go" data-to="signup">${esc(social ? t('Create an Account with Email') : t('Create an Account'))}</button></div>
        <p class="acct-alt">${esc(t('Already have an account?'))} ${linkBtn('login', t('Log In'))}</p>
        ${social ? `<p class="consent">${esc(t('With Google or Apple we only receive your name and email address, never your password.'))}</p>` : ''}`, { back: !st.onboarded });
    },

    'oauth-details': () => page(t('Finish Creating Your Account'), '', formTag('oauth-details', `
      ${field({ name: 'username', label: t('Username'), value: form.username, auto: 'username', attrs: usernameAttrs, hint: nameHint() })}
      ${consentBoxes()}
    `, t('Create Account')), { subHtml: th('Signed in with {provider} as {email}. Choose a username to finish.', { provider: esc(NN.social.NAMES[pendingOAuth?.provider] || ''), email: b(form.oauthEmail || '') }) }),

    start: () => page(t('Your Ekigo Account'), t('Optional. Back up your progress and carry on from any phone or computer.'), `
      <ul class="acct-points">
        <li>${th('{title} stations, reviews, streak and stamps between devices.', { title: b(t('Sync')) })}</li>
        <li>${th('{title}: your email and username are encrypted on our server and your password is stored only as a salted Argon2id hash.', { title: b(t('Private by Design')) })}</li>
        <li>${th('{title} from this screen, along with everything we hold.', { title: b(t('Delete Any Time')) })}</li>
      </ul>
      <div class="acct-actions"><button class="btn wide" data-acct="go" data-to="signup">${esc(t('Create an Account'))}</button><button class="btn ghost wide" data-acct="go" data-to="login">${esc(t('I Already Have One'))}</button></div>`),

    signup: () => page(t('Create Your Account'), t('Takes a minute. We\'ll email you a code to confirm it\'s you.'), formTag('signup', `
      ${field({ name: 'email', label: t('Email'), type: 'email', value: form.email, auto: 'email', attrs: emailAttrs })}
      ${field({ name: 'username', label: t('Username'), value: form.username, auto: 'username', attrs: usernameAttrs, hint: nameHint() })}
      ${field({ name: 'password', label: t('Password'), type: 'password', auto: 'new-password', attrs: pwAttrs })}
      ${meter('password')}
      ${field({ name: 'confirm', label: t('Confirm Password'), type: 'password', auto: 'new-password', attrs: pwAttrs })}
      ${consentBoxes()}
    `, t('Create Account')) + `<p class="acct-alt">${esc(t('Already have an account?'))} ${linkBtn('login', t('Log In'))}</p>`),

    verify: () => page(t('Check Your Email'), '', formTag('verify', `
      ${field({ name: 'code', label: t('Verification Code'), value: '', auto: 'one-time-code', attrs: codeAttrs })}
    `, t('Confirm & Sign In')) + `<p class="acct-alt"><button class="link" data-acct="resend" data-kind="signup">${esc(t('Send a New Code'))}</button> · ${linkBtn('signup', t('Use a Different Email'))}</p>`,
    { subHtml: th('Enter the 6-digit code we sent to {email}. It expires in 15 minutes. Can\'t see it? Check your spam folder.', { email: b(form.email) }) }),

    login: () => page(t('Welcome Back'), t('Log in to sync your progress. Progress already on this device is combined with your account.'), formTag('login', `
      ${field({ name: 'login', label: t('Email or Username'), value: form.login || form.email, auto: 'username', attrs: 'autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="254"' })}
      ${field({ name: 'password', label: t('Password'), type: 'password', auto: 'current-password', attrs: pwAttrs })}
      <p class="consent">${th('By logging in you agree to the {terms} and confirm you\'ve read the {privacy}.', { terms: terms(), privacy: privacy() })}</p>
    `, t('Log In')) + `<p class="acct-alt">${linkBtn('forgot', t('Forgot your password?'))} · ${linkBtn('signup', t('Create an Account'))}</p>`
      + (NN.social.available().google || NN.social.available().apple ? `<div class="or" role="separator"><span>${esc(t('or'))}</span></div><div class="sso-list">${NN.social.buttons()}</div><p class="form-err social-err" role="alert" aria-live="assertive"></p>` : '')),

    forgot: () => page(t('Reset Your Password'), t('Enter your account\'s email. If it has an account, we\'ll send a 6-digit code.'), formTag('forgot', `
      ${field({ name: 'email', label: t('Email'), type: 'email', value: form.email, auto: 'email', attrs: emailAttrs })}
    `, t('Send Code'))),

    reset: () => page(t('Choose a New Password'), '', formTag('reset', `
      ${field({ name: 'code', label: t('Code from the Email'), value: '', auto: 'one-time-code', attrs: codeAttrs })}
      ${field({ name: 'password', label: t('New Password'), type: 'password', auto: 'new-password', attrs: pwAttrs })}
      ${meter('password')}
      ${field({ name: 'confirm', label: t('Confirm New Password'), type: 'password', auto: 'new-password', attrs: pwAttrs })}
    `, t('Save Password & Sign In')) + `<p class="acct-alt"><button class="link" data-acct="resend" data-kind="reset">${esc(t('Send a New Code'))}</button></p>`,
    { subHtml: th('Enter the code we sent to {email}, then a new password. You\'ll be signed out on every other device.', { email: b(form.email) }) }),

    manage: () => {
      const s = API.session();
      if (!s) return SCREENS.start();
      const u = s.user || {};
      const since = u.createdAt ? new Date(u.createdAt).toLocaleDateString(NN.i18n.lang, { year: 'numeric', month: 'long', day: 'numeric' }) : '';
      const via = (u.signInWith || []).map((p) => NN.social.NAMES[p] || p);
      return page(u.username || t('Your Account'), `${u.email || ''}${since ? ' · ' + t('joined {date}', { date: since }) : ''}`, `
        <div class="card acct-sync"><div><b>${esc(t('Sync'))}</b><small id="sync-status">${esc(syncText())}</small></div><button class="btn small ghost" data-acct="sync">${esc(t('Sync Now'))}</button></div>
        <h2 class="h2">${esc(t('Account'))}</h2>
        <div class="list-links">
          <button data-acct="go" data-to="username">${esc(t('Change Username'))}<span class="muted">${esc(u.username || '')}</span>${H.chev}</button>
          <button data-acct="go" data-to="email">${esc(t('Change Email'))}${H.chev}</button>
          <button data-acct="go" data-to="password">${esc(hasPassword() ? t('Change Password') : t('Set a Password'))}${H.chev}</button>
        </div>
        ${via.length ? `<p class="muted acct-linked">${esc(hasPassword() ? t('You sign in with {providers} or your password.', { providers: via.join(' / ') }) : t('You sign in with {providers}.', { providers: via.join(' / ') }))}</p>` : ''}
        <h2 class="h2">${esc(t('Your Data'))}</h2>
        <div class="list-links">
          <button data-acct="export">${esc(t('Download a Copy of My Data'))}${H.chev}</button>
          <button data-acct="signout">${esc(t('Log Out'))}${H.chev}</button>
          <button data-acct="signout-all">${esc(t('Log Out on All Devices'))}${H.chev}</button>
        </div>
        <div class="acct-actions"><button class="btn ghost wide danger-text" data-acct="go" data-to="delete">${esc(t('Delete My Account'))}</button></div>`);
    },

    username: () => page(t('Change Username'), t('Letters, numbers, underscores and full stops. No spaces.'), formTag('username', `
      ${field({ name: 'username', label: t('New Username'), value: (API.session()?.user || {}).username, auto: 'username', attrs: usernameAttrs, hint: t('{min}–{max} characters.', { min: R.USERNAME.min, max: R.USERNAME.max }) })}
    `, t('Save Username'))),

    password: () => page(hasPassword() ? t('Change Password') : t('Set a Password'), hasPassword()
      ? t('You\'ll stay signed in here and be signed out everywhere else.')
      : t('Add a password so you can also log in with your email or username. You\'ll confirm it\'s you with {provider} first.', { provider: providerName() }), formTag('password', `
      <input type="text" name="user-hint" autocomplete="username" value="${esc((API.session()?.user || {}).username)}" hidden>
      ${hasPassword() ? field({ name: 'currentPassword', label: t('Current Password'), type: 'password', auto: 'current-password', attrs: pwAttrs }) : ''}
      ${field({ name: 'password', label: t('New Password'), type: 'password', auto: 'new-password', attrs: pwAttrs })}
      ${meter('password')}
      ${field({ name: 'confirm', label: t('Confirm New Password'), type: 'password', auto: 'new-password', attrs: pwAttrs })}
    `, hasPassword() ? t('Change Password') : t('Set Password')) + (hasPassword() ? `<p class="acct-alt">${linkBtn('forgot', t('Forgot your current password?'))}</p>` : '')),

    email: () => page(t('Change Email'), t('We\'ll send a code to the new address, and let your current address know.'), formTag('email', `
      ${field({ name: 'email', label: t('New Email'), type: 'email', value: '', auto: 'email', attrs: emailAttrs })}
      ${hasPassword() ? field({ name: 'password', label: t('Your Password'), type: 'password', auto: 'current-password', attrs: pwAttrs }) : confirmWith()}
    `, t('Send Code'))),

    'email-verify': () => page(t('Confirm Your New Email'), '', formTag('email-verify', `
      ${field({ name: 'code', label: t('Verification Code'), value: '', auto: 'one-time-code', attrs: codeAttrs })}
    `, t('Confirm New Email')), { subHtml: th('Enter the 6-digit code we sent to {email}.', { email: b(form.newEmail) }) }),

    delete: () => page(t('Delete Your Account'), '', `
      <div class="card acct-warn"><p>${th('{warning} Your account, username, email address, password hash, sign-ins and the synced copy of your progress are permanently erased from our server straight away.', { warning: b(t('This can\'t be undone.')) })}</p>
      <p class="muted">${esc(t('Progress saved on this device stays here. To remove it too, use Settings → Delete All My Data afterwards.'))}</p></div>` + formTag('delete', `
      <input type="text" name="user-hint" autocomplete="username" value="${esc((API.session()?.user || {}).username)}" hidden>
      ${hasPassword() ? field({ name: 'password', label: t('Enter Your Password to Confirm'), type: 'password', auto: 'current-password', attrs: pwAttrs }) : confirmWith()}
      ${check('understand', esc(t('I understand my account will be permanently deleted.')))}
    `, t('Delete My Account Permanently'))),
  };

  function view() {
    if (!API.configured()) {
      return page(t('Accounts'), '', `<div class="card"><p>${esc(t('Accounts and sync aren\'t switched on in this version of Ekigo. Your progress is saved on this device; you can copy it to another device from Settings → Backup.'))}</p></div>`);
    }
    if (API.signedIn() && ['start', ...AUTH_SCREENS].includes(screen) && screen !== 'reset') screen = 'manage';
    if (!API.signedIn() && ACCOUNT_SCREENS.includes(screen)) screen = required() ? 'gate' : 'start';
    if (screen === 'start' && required()) screen = 'gate';
    if (screen === 'oauth-details' && !pendingOAuth) screen = 'gate';
    return (SCREENS[screen] || SCREENS.start)();
  }

  /** After the view is in the page: start the strength checker, focus the first field, set the submit state. */
  function mounted() {
    const f = document.querySelector('.acct-form');
    if (!f) return;
    if (f.querySelector('[data-meter]')) loadEstimator().then(() => validate(f)).catch(() => validate(f));
    const first = [...f.querySelectorAll('input:not([hidden])')].find((i) => !i.value && i.type !== 'checkbox');
    if (first && matchMedia('(pointer: fine)').matches) first.focus({ preventScroll: true });
    validate(f);
    if (f.elements.username && f.elements.username.value) checkName(f, 0);
    if (screen === 'verify' || screen === 'reset') tickResend();
  }

  // ================================================================ "is this username free?"
  // Asked of the server shortly after typing stops. Only the server's answer counts in the end:
  // someone could take the name between this check and pressing the button.
  function setAvail(wrap, state, html = '') {
    wrap.dataset.avail = state;
    const out = wrap.querySelector('.fa');
    out.className = 'fa' + (state ? ' ' + state : '');
    out.innerHTML = html;
  }
  function checkName(f, delay = 450) {
    const el = f.elements.username;
    const wrap = el && el.closest('[data-fld]');
    if (!wrap || !wrap.querySelector('.fa')) return;
    clearTimeout(wrap._avail);
    const value = el.value;
    const local = R.checkUsername(value);
    if (!local.ok) {
      // Say what's wrong (too short, not allowed…) once they pause, not only when they leave the field.
      setAvail(wrap, '');
      if (value) wrap._avail = setTimeout(() => { if (el.value === value) { touched.add(el); validate(f); } }, delay);
      return;
    }
    if (!API.configured()) return setAvail(wrap, '');
    if (f.dataset.form === 'username' && local.canonical === String(me().username || '').toLowerCase()) {
      return setAvail(wrap, 'same', esc(t('This is your current username.')));
    }
    if (wrap.dataset.availFor === local.canonical && ['yes', 'no'].includes(wrap.dataset.avail)) return; // already answered
    setAvail(wrap, 'checking', esc(t('Checking if it\'s available…')));
    wrap._avail = setTimeout(async () => {
      try {
        const email = val(f, 'email') || form.oauthEmail || '';
        const r = await API.call('POST', '/v1/auth/username/check', { username: value, email }, { auth: false, timeoutMs: 8000 });
        if (el.value !== value) return; // they've kept typing
        const d = r.data || {};
        wrap.dataset.availFor = local.canonical;
        if (d.available) setAvail(wrap, 'yes', th('{name} is available.', { name: `<b>${esc(local.display)}</b>` }));
        else if (d.reason === 'taken') {
          setAvail(wrap, 'no', th('{name} is taken.', { name: `<b>${esc(local.display)}</b>` }) + (d.suggestion ? ' ' + th('Try {name}.', { name: `<button type="button" class="link" data-acct="use-name" data-name="${esc(d.suggestion)}">${esc(d.suggestion)}</button>` }) : ''));
        } else setAvail(wrap, '');
      } catch (e) {
        if (el.value === value) setAvail(wrap, ''); // offline or busy: the server still checks on submit
      }
      validate(f);
    }, delay);
  }

  // ================================================================ validation
  const touched = new WeakSet();
  const val = (f, name) => { const el = f.elements[name]; return el ? (el.type === 'checkbox' ? el.checked : el.value) : undefined; };

  function rulesFor(name, f) {
    const v = val(f, name);
    switch (name) {
      case 'email': { const r = R.checkEmail(v); return r.ok ? '' : tmsg(r.error); }
      case 'username': { const r = R.checkUsername(v); return r.ok ? '' : tmsg(r.error); }
      case 'login': return String(v).trim() ? '' : t('Enter your email or username.');
      case 'currentPassword': return v ? '' : t('Enter your current password.');
      case 'code': return /^\d{6}$/.test(v) ? '' : t('Enter the 6 digits from the email.');
      case 'password': {
        if (['login', 'email', 'delete'].includes(f.dataset.form)) return v ? '' : t('Enter your password.');
        const s = strength(f);
        if (!s.ok) return tmsg(s.problems[0]);
        if (f.elements.currentPassword && v && v === val(f, 'currentPassword')) return t('Choose a password that\'s different from your current one.');
        return '';
      }
      case 'confirm': return v && v === val(f, 'password') ? '' : (v ? t('Passwords don\'t match.') : t('Type the password again.'));
      case 'ageConfirmed': return v ? '' : t('You need to be {age} or older to create an account.', { age: CFG.minimumAge });
      case 'acceptTerms': return v ? '' : t('Please agree to the Terms to continue.');
      case 'understand': return v ? '' : t('Tick to confirm.');
      default: return '';
    }
  }

  function context(f) {
    const u = API.session()?.user || {};
    return { username: val(f, 'username') || u.username || '', email: val(f, 'email') || form.email || u.email || '' };
  }
  function strength(f) {
    return R.passwordStrength(val(f, 'password') || '', context(f), estimator);
  }

  function paintMeter(f) {
    const m = f.querySelector('[data-meter]');
    if (!m) return;
    const pw = val(f, 'password') || '';
    const s = strength(f);
    const filled = pw ? s.level + 1 : 0;
    m.style.setProperty('--m', pw ? s.color : 'transparent');
    m.querySelectorAll('.pwm-bar i').forEach((seg, i) => seg.classList.toggle('on', i < filled));
    const bar = m.querySelector('.pwm-bar');
    bar.setAttribute('aria-valuenow', String(filled));
    bar.setAttribute('aria-valuetext', pw ? t(s.label) : t('No Password Yet'));
    m.querySelector('.pwm-label').textContent = pw ? t(s.label) : t('Password Strength');
    m.querySelector('.pwm-label').style.color = pw ? s.color : '';
    const req = m.querySelector('.pwm-req');
    req.textContent = s.ok ? '✓ ' + t('Good to go') : t('Needs all four');
    req.classList.toggle('met', s.ok);
    s.checks.forEach((c) => {
      const li = m.querySelector(`[data-req="${c.key}"]`);
      li.classList.toggle('met', c.met);
      li.querySelector('.sr-only').textContent = ': ' + (c.met ? t('done') : t('not yet'));
    });
    // Optional tips for getting from Medium to Good, once the four requirements are met.
    // (The estimator's own tips are in English; other languages get the one general tip.)
    const tips = pw && s.ok && s.level < 3 ? (s.hints.length && NN.i18n.lang === 'en' ? s.hints : ['A longer password, like a short phrase, makes it Good.']) : [];
    m.querySelector('.pwm-tips').innerHTML = [...new Set(tips)].slice(0, 2).map((x) => t(/[.!?]$/.test(x.trim()) ? x.trim() : x.trim() + '.')).map((x) => `<li>${esc(x)}</li>`).join('');
  }

  function validate(f, { showAll = false } = {}) {
    let ok = true;
    f.querySelectorAll('[data-fld]').forEach((wrap) => {
      const name = wrap.dataset.fld;
      const msg = rulesFor(name, f);
      if (msg) ok = false;
      if (name === 'username' && !msg && wrap.dataset.avail === 'no') ok = false; // shown in the "available" line
      const el = f.elements[name];
      const show = msg && (showAll || touched.has(el) || (name === 'username' && /\s/.test(val(f, name) || '')));
      const err = wrap.querySelector('.fe');
      if (err && !wrap.dataset.spaceNote) err.textContent = show ? msg : ''; // keep the "no spaces" note on screen briefly
      if (el) el.setAttribute('aria-invalid', show ? 'true' : 'false');
      wrap.classList.toggle('bad', !!show);
    });
    paintMeter(f);
    const btn = f.querySelector('[data-submit]');
    if (btn && !btn.dataset.busy) btn.setAttribute('aria-disabled', ok ? 'false' : 'true');
    return ok;
  }

  // ================================================================ submitting
  function setBusy(f, busy) {
    const btn = f.querySelector('[data-submit]');
    if (!btn) return;
    if (busy) { btn.dataset.busy = '1'; btn.dataset.label = btn.textContent; btn.textContent = t('Please wait…'); btn.disabled = true; }
    else { delete btn.dataset.busy; btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
  }
  function showError(f, err) {
    const mins = Math.max(1, Math.ceil((err.retryAfter || 0) / 60));
    const msg = err.code === 'rate_limited' || err.status === 429
      ? tmsg(err.message || 'Too many attempts.') + (err.retryAfter ? ' ' + NN.i18n.tn(mins, 'Try again in {n} minute.', 'Try again in {n} minutes.') : '')
      : tmsg(err.message);
    const wrap = err.field && f.querySelector(`[data-fld="${CSS.escape(err.field === 'newPassword' ? 'password' : err.field)}"]`);
    if (wrap) {
      wrap.classList.add('bad');
      wrap.querySelector('.fe').textContent = msg;
      const el = wrap.querySelector('input');
      el?.setAttribute('aria-invalid', 'true');
      el?.focus();
    } else {
      f.querySelector('.form-err').textContent = msg;
    }
  }

  const handlers = {
    async signup(f) {
      const email = R.checkEmail(val(f, 'email')).value;
      const username = val(f, 'username');
      await API.call('POST', '/v1/auth/signup', { email, username, password: val(f, 'password'), acceptTerms: true, ageConfirmed: true }, { auth: false });
      form = { ...form, email, username };
      resendAt = Date.now() + 60000;
      open('verify');
    },
    async verify(f) {
      const r = await API.call('POST', '/v1/auth/signup/verify', { email: form.email, code: val(f, 'code'), device: API.deviceLabel() }, { auth: false });
      await signedIn(r.data, t('Account created. Your progress is now backed up.'));
    },
    async login(f) {
      const login = String(val(f, 'login')).trim();
      form.login = login;
      const r = await API.call('POST', '/v1/auth/login', { login, password: val(f, 'password'), device: API.deviceLabel() }, { auth: false });
      await signedIn(r.data, t('Welcome back, {name}.', { name: r.data.user.username }));
    },
    async forgot(f) {
      const email = R.checkEmail(val(f, 'email')).value;
      await API.call('POST', '/v1/auth/password/forgot', { email }, { auth: false });
      form.email = email;
      resendAt = Date.now() + 60000;
      open('reset', { notice: t('If that email has an account, a code is on its way.') });
    },
    async reset(f) {
      const r = await API.call('POST', '/v1/auth/password/reset', { email: form.email, code: val(f, 'code'), password: val(f, 'password'), device: API.deviceLabel() }, { auth: false });
      await signedIn(r.data, t('Password changed. You\'ve been signed out everywhere else.'));
    },
    async username(f) {
      const r = await API.call('POST', '/v1/me/username', { username: val(f, 'username') });
      API.update({ user: r.data.user });
      open('manage', { notice: t('Your username is now {name}.', { name: r.data.user.username }) });
    },
    async password(f) {
      const had = hasPassword();
      const proof = had ? { currentPassword: val(f, 'currentPassword') } : await providerProof();
      const r = await API.call('POST', '/v1/me/password', { ...proof, newPassword: val(f, 'password') });
      if (!had) API.update({ user: { ...me(), hasPassword: true } });
      open('manage', { notice: had ? t('Password changed. Other devices have been signed out.') : t('Password added. You can now also log in with your email or username.') });
      return r;
    },
    async email(f) {
      const email = R.checkEmail(val(f, 'email')).value;
      const proof = hasPassword() ? { password: val(f, 'password') } : await providerProof();
      await API.call('POST', '/v1/me/email', { email, ...proof });
      form.newEmail = email;
      open('email-verify', { notice: t('If that address can receive email, a code is on its way.') });
    },
    async 'email-verify'(f) {
      const r = await API.call('POST', '/v1/me/email/verify', { code: val(f, 'code') });
      API.update({ user: r.data.user });
      open('manage', { notice: t('Email address updated.') });
    },
    async delete(f) {
      const proof = hasPassword() ? { password: val(f, 'password') } : await providerProof();
      await API.call('POST', '/v1/me/delete', proof);
      API.store(null);
      sync.status = 'off';
      screen = required() ? 'gate' : 'start';
      notice = '';
      H.toast(t('Your account has been deleted.'));
      H.go(returnTo === 'home' ? 'home' : 'me');
    },
  };

  const handlers2 = {
    async 'oauth-details'(f) {
      if (!pendingOAuth) return open('gate', { notice: t('Please sign in again.') });
      try {
        await finishOAuth(pendingOAuth, { username: val(f, 'username'), acceptTerms: true, ageConfirmed: true });
      } catch (err) {
        if (err.code === 'provider_failed') { pendingOAuth = null; return open('gate', { notice: tmsg(err.message) }); }
        throw err;
      }
    },
  };
  Object.assign(handlers, handlers2);

  // ================================================================ Google / Apple
  const getNonce = async () => (await API.call('POST', '/v1/auth/oauth/nonce', {}, { auth: false })).data.nonce;

  /** For accounts without a password: a fresh Google / Apple sign-in proves it's really them. */
  async function providerProof() {
    const provider = (me().signInWith || [])[0];
    if (!provider) throw new API.ApiError(403, 'reauth_required', 'Please log out and sign in again first.');
    const nonce = await getNonce();
    const tok = await NN.social.signIn(provider, nonce);
    return { provider, idToken: tok.idToken, nonce };
  }

  async function finishOAuth(p, extra = {}) {
    try {
      const r = await API.call('POST', '/v1/auth/oauth', {
        provider: p.provider, idToken: p.idToken, nonce: p.nonce, authorizationCode: p.authorizationCode || undefined, device: API.deviceLabel(), ...extra,
      }, { auth: false });
      pendingOAuth = null;
      await signedIn(r.data, r.status === 201 ? t('Welcome to Ekigo, {name}!', { name: r.data.user.username }) : t('Welcome back, {name}.', { name: r.data.user.username }));
    } catch (err) {
      if (err.code === 'details_required') {
        pendingOAuth = p;
        form = { ...form, username: (err.data && err.data.suggestedUsername) || '', oauthEmail: err.data && err.data.email };
        return open('oauth-details');
      }
      if (err.code === 'email_in_use' && err.data && err.data.hasPassword) {
        pendingOAuth = null;
        return open('login', { notice: tmsg(err.message), form: { login: err.data.email || '' } });
      }
      throw err;
    }
  }

  let socialBusy = false;
  async function socialSignIn(provider, btn) {
    if (socialBusy) return;
    socialBusy = true;
    const errEl = document.querySelector('.social-err');
    if (errEl) errEl.textContent = '';
    document.querySelectorAll('[data-acct="social"]').forEach((b) => { b.disabled = true; });
    btn.setAttribute('aria-busy', 'true');
    try {
      const nonce = await getNonce();
      const tok = await NN.social.signIn(provider, nonce);
      await finishOAuth({ provider, idToken: tok.idToken, authorizationCode: tok.authorizationCode, nonce });
    } catch (err) {
      if (!err.cancelled) {
        const el = document.querySelector('.social-err');
        const msg = tmsg(err.message || 'Sign-in didn\'t work. Please try again.');
        if (el) el.textContent = msg; else H.toast(msg);
      }
    } finally {
      socialBusy = false;
      document.querySelectorAll('[data-acct="social"]').forEach((b) => { b.disabled = false; b.removeAttribute('aria-busy'); });
    }
  }

  async function signedIn(data, message) {
    API.store({ token: data.token, expiresAt: data.expiresAt, user: data.user, rev: null, syncedAt: null });
    form = {};
    pendingOAuth = null;
    await syncNow({ pull: true }); // progress already on this device is combined with the account's
    screen = 'manage';
    H.toast(message);
    if (!H.getState().onboarded) return H.continueOnboarding(); // new learners answer the setup questions next
    H.go(['account', 'me'].includes(returnTo) || !returnTo ? 'home' : returnTo);
    H.render();
  }

  async function onSubmit(e) {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    f.querySelector('.form-err').textContent = '';
    if (!validate(f, { showAll: true })) {
      f.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    const name = f.dataset.form;
    if (name === 'delete') {
      return H.confirmBox({ title: t('Delete your account?'), body: t('Your account and its synced progress will be erased from the server. This can\'t be undone.'), ok: t('Delete Forever'), danger: true, run: () => submit(f, name) });
    }
    return submit(f, name);
  }
  async function submit(f, name) {
    setBusy(f, true);
    try { await handlers[name](f); } catch (err) {
      if (err instanceof NN.social.SocialError) { setBusy(f, false); if (!err.cancelled) showError(f, err); return; }
      if (!(err instanceof API.ApiError)) { console.error(err); err = { message: 'Something went wrong. Please try again.' }; }
      setBusy(f, false);
      if (err.status === 401 && !API.signedIn() && !['login', 'signup', 'verify', 'forgot', 'reset'].includes(name)) { open('login', { notice: t('Please log in again.') }); return; }
      showError(f, err);
      return;
    }
    if (document.body.contains(f)) setBusy(f, false);
  }

  // ================================================================ resend cooldown
  function tickResend() {
    clearInterval(resendTimer);
    const paint = () => {
      const b = document.querySelector('[data-acct="resend"]');
      if (!b) { clearInterval(resendTimer); return; }
      const left = Math.ceil((resendAt - Date.now()) / 1000);
      b.disabled = left > 0;
      b.textContent = left > 0 ? t('Send a new code ({n}s)', { n: left }) : t('Send a New Code');
      if (left <= 0) clearInterval(resendTimer);
    };
    paint();
    resendTimer = setInterval(paint, 1000);
  }
  async function resend(kind) {
    try {
      if (kind === 'signup') await API.call('POST', '/v1/auth/signup/resend', { email: form.email }, { auth: false });
      else await API.call('POST', '/v1/auth/password/forgot', { email: form.email }, { auth: false });
      resendAt = Date.now() + 60000;
      tickResend();
      H.toast(t('A new code is on its way.'));
    } catch (err) { H.toast(tmsg(err.message || 'Couldn\'t send a code.')); }
  }

  // ================================================================ other actions
  function signOutDialog(all) {
    const el = H.overlay(`<div class="dialog"><h2>${esc(all ? t('Log out on all devices?') : t('Log out?'))}</h2>
      <p class="muted">${esc(t('Your account and its synced progress stay safe on the server.'))} ${all ? esc(t('Every phone and browser signed in to this account will need to log in again.')) : ''}</p>
      <p class="muted">${esc(t('Keep this device\'s progress for offline use, or remove it (useful on a shared device).'))}</p>
      <div class="col"><button class="btn" data-x="keep">${esc(t('Log Out, Keep Progress Here'))}</button><button class="btn ghost" data-x="wipe">${esc(t('Log Out & Remove Progress from This Device'))}</button><button class="btn ghost" data-x="no">${esc(t('Cancel'))}</button></div></div>`, { center: true });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-x]');
      if (!b) return;
      el.remove();
      if (b.dataset.x === 'no') return;
      await flush();
      try { await API.call('POST', all ? '/v1/auth/logout-all' : '/v1/auth/logout', {}); } catch (err) { /* the token is dropped locally either way */ }
      API.store(null);
      sync.status = 'off';
      screen = required() ? 'gate' : 'start';
      notice = '';
      if (b.dataset.x === 'wipe') H.wipeLocal();
      H.toast(b.dataset.x === 'wipe' ? t('Logged out and removed progress from this device.') : t('Logged out.'));
      H.go(b.dataset.x === 'wipe' ? 'home' : 'me');
      H.render();
    });
  }

  async function exportData() {
    try {
      const r = await API.call('GET', '/v1/me/export');
      const text = JSON.stringify(r.data, null, 2);
      const el = H.overlay(`<div class="dialog wide"><h2>${esc(t('Your Data'))}</h2><p class="muted">${esc(t('Everything our server holds about your account, decrypted for you.'))}</p>
        <textarea readonly class="export-box" aria-label="${esc(t('Your Data'))}">${esc(text)}</textarea>
        <div class="row"><button class="btn small" data-x="copy">${esc(t('Copy'))}</button>${API.deviceLabel().includes('web') ? `<button class="btn small ghost" data-x="save">${esc(t('Save as File'))}</button>` : ''}<button class="btn small ghost" data-x="close">${esc(t('Close'))}</button></div></div>`, { center: true });
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-x]');
        if (!b) return;
        if (b.dataset.x === 'close') return el.remove();
        if (b.dataset.x === 'copy') {
          try { await navigator.clipboard.writeText(text); H.toast(t('Copied.')); } catch (err) { el.querySelector('textarea').select(); H.toast(t('Select the text and copy it.')); }
        }
        if (b.dataset.x === 'save') {
          const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
          const a = Object.assign(document.createElement('a'), { href: url, download: 'ekigo-account-data.json' });
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
        }
      });
    } catch (err) { H.toast(tmsg(err.message)); }
  }

  // ================================================================ sync
  const PUSH_DELAY = 8000;      // wait for a burst of saves to settle
  const PUSH_SPACING = 30000;   // the server allows 120 saves an hour
  const sync = { status: 'off', at: 0, busy: false, again: false, timer: null, lastPush: 0, lastPull: 0, lastSent: '' };

  function syncText() {
    const ago = (when) => {
      const s = Math.round((Date.now() - when) / 1000);
      if (s < 60) return t('Up to date. Synced just now.');
      if (s < 3600) return t('Up to date. Synced {n} min ago.', { n: Math.round(s / 60) });
      return t('Up to date. Synced {when}.', { when: new Date(when).toLocaleString(NN.i18n.lang, { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) });
    };
    const at = sync.at || API.session()?.syncedAt;
    switch (sync.status) {
      case 'syncing': return t('Syncing…');
      case 'offline': return t('Offline. Changes will sync when you\'re back online.');
      case 'error': return t('Couldn\'t sync just now. We\'ll try again.');
      case 'pending': return t('Changes waiting to sync…');
      default: return at ? ago(at) : t('Not synced yet.');
    }
  }
  function paintStatus() {
    document.querySelectorAll('#sync-status').forEach((el) => { el.textContent = syncText(); });
  }

  function applyRemote(remote) {
    if (!remote) return false;
    const st = H.getState();
    const merged = NN.sync.merge(st, remote);
    if (JSON.stringify(merged) === JSON.stringify(st)) return false;
    H.setState(merged);
    return true;
  }

  async function syncNow({ pull = false } = {}) {
    if (!API.signedIn()) return;
    if (sync.busy) { sync.again = true; return; }
    clearTimeout(sync.timer); sync.timer = null;
    sync.busy = true;
    sync.status = 'syncing'; paintStatus();
    let changed = false;
    try {
      let rev = API.session().rev;
      if (pull || rev == null) {
        const r = await API.call('GET', '/v1/progress');
        changed = applyRemote(r.data.data) || changed;
        rev = r.data.rev;
        sync.lastPull = Date.now();
        sync.lastSent = r.data.data ? JSON.stringify(r.data.data) : '';
      }
      for (let tries = 0; tries < 4; tries++) {
        const data = NN.sync.syncable(H.getState());
        const json = JSON.stringify(data);
        if (json === sync.lastSent) break; // nothing new to upload
        const r = await API.call('PUT', '/v1/progress', { rev, data });
        if (r.status === 409) { changed = applyRemote(r.data.data) || changed; rev = r.data.rev; sync.lastSent = r.data.data ? JSON.stringify(r.data.data) : ''; continue; }
        rev = r.data.rev;
        sync.lastSent = json;
        sync.lastPush = Date.now();
        break;
      }
      if (!API.signedIn()) return; // signed out while syncing
      sync.at = Date.now();
      API.update({ rev, syncedAt: sync.at });
      sync.status = 'idle';
      if (changed) { H.saveLocal(); H.refresh(); }
    } catch (err) {
      sync.status = err.code === 'offline' ? 'offline' : API.signedIn() ? 'error' : 'off';
    } finally {
      sync.busy = false;
      paintStatus();
      if (sync.again) { sync.again = false; schedule(); }
    }
  }

  /** Called after every local save: upload soon, but not too often. */
  function schedule() {
    if (!API.signedIn()) return;
    if (sync.busy) { sync.again = true; return; }
    if (sync.status !== 'syncing') { sync.status = sync.status === 'offline' ? 'offline' : 'pending'; }
    clearTimeout(sync.timer);
    const wait = Math.max(PUSH_DELAY, sync.lastPush + PUSH_SPACING - Date.now());
    sync.timer = setTimeout(() => syncNow(), wait);
  }
  /** Upload now if anything is waiting (app going to the background, logging out). */
  async function flush() {
    if (sync.timer && API.signedIn()) await syncNow();
  }

  // ================================================================ Me tab section
  function meSection() {
    if (!API.configured()) return '';
    if (!API.signedIn()) {
      return `<section class="section"><h2 class="h2">${esc(t('Account'))}</h2><div class="card acct-promo">
        <div class="acct-promo-text"><b>${esc(t('Keep Your Journey Safe'))}</b><p class="muted">${esc(t('Create a free account to back up your progress and continue on any device. Optional: Ekigo works fully without one.'))}</p></div>
        <div class="row"><button class="btn small" data-acct="go" data-to="signup">${esc(t('Create Account'))}</button><button class="btn small ghost" data-acct="go" data-to="login">${esc(t('Log In'))}</button></div></div></section>`;
    }
    const u = API.session().user || {};
    return `<section class="section"><h2 class="h2">${esc(t('Account'))}</h2><div class="card acct-me">
      <span class="avatar" aria-hidden="true">${esc((u.username || '?').slice(0, 1).toUpperCase())}</span>
      <div class="acct-me-text"><b>${esc(u.username)}</b><small>${esc(u.email)}</small><small id="sync-status">${esc(syncText())}</small></div>
      <button class="btn small ghost" data-acct="go" data-to="manage">${esc(t('Manage'))}</button></div></section>`;
  }

  // ================================================================ events
  function onClick(e) {
    const b = e.target.closest('[data-acct]');
    if (!b) return;
    const a = b.dataset.acct;
    if (a === 'go') { e.preventDefault(); return open(b.dataset.to, { returnTo: H.route() === 'account' ? returnTo : H.route() }); }
    if (a === 'social') return socialSignIn(b.dataset.provider, b);
    if (a === 'use-name') {
      const f = b.closest('form');
      f.elements.username.value = b.dataset.name;
      f.elements.username.focus({ preventScroll: true });
      validate(f);
      return checkName(f, 0);
    }
    if (a === 'back') {
      if (['verify'].includes(screen)) return open('signup');
      if (['reset'].includes(screen)) return open('forgot');
      if (ACCOUNT_SCREENS.includes(screen) && API.signedIn()) return open('manage');
      if (gated()) {
        notice = '';
        if (screen === 'gate') return H.backToWelcome();
        if (screen === 'oauth-details') pendingOAuth = null;
        return open('gate');
      }
      notice = '';
      return H.go(returnTo === 'account' ? 'me' : returnTo);
    }
    if (a === 'eye') {
      const input = document.getElementById(b.getAttribute('aria-controls'));
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      b.textContent = show ? t('Hide') : t('Show');
      b.setAttribute('aria-pressed', String(show));
      b.setAttribute('aria-label', show ? t('Hide Password') : t('Show Password'));
      return;
    }
    if (a === 'resend') return resend(b.dataset.kind);
    if (a === 'sync') return syncNow({ pull: true });
    if (a === 'export') return exportData();
    if (a === 'signout') return signOutDialog(false);
    if (a === 'signout-all') return signOutDialog(true);
  }

  function onInput(e) {
    const el = e.target;
    const f = el.form;
    if (!f || !f.dataset.form) return;
    if (el.name === 'username' && /\s/.test(el.value)) {
      // No spaces in usernames: remove them as they're typed and say why.
      const pos = el.selectionStart - (el.value.slice(0, el.selectionStart).match(/\s/g) || []).length;
      el.value = el.value.replace(/\s+/g, '');
      el.setSelectionRange(pos, pos);
      const wrap = el.closest('[data-fld]');
      wrap.dataset.spaceNote = '1';
      wrap.querySelector('.fe').textContent = t('Usernames can\'t contain spaces. Try an underscore instead, like kuro_fan.');
      clearTimeout(wrap._t);
      wrap._t = setTimeout(() => { delete wrap.dataset.spaceNote; validate(f); }, 2500);
      validate(f);
      checkName(f);
      return;
    }
    if (el.name === 'code') el.value = el.value.replace(/\D/g, '').slice(0, 6);
    if (el.name === 'username') checkName(f);
    if (el.name === 'confirm' || (el.name === 'password' && f.elements.confirm && f.elements.confirm.value)) touched.add(f.elements.confirm);
    validate(f);
  }
  function onBlur(e) {
    const el = e.target;
    if (!el.form || !el.form.dataset.form || !el.name) return;
    if (el.value || el.type === 'checkbox') touched.add(el);
    validate(el.form);
  }
  function onChange(e) {
    const el = e.target;
    if (el.type === 'checkbox' && el.form && el.form.dataset.form) { touched.add(el); validate(el.form); }
  }

  // ================================================================ start-up
  function init(hooks) {
    H = hooks;
    API.onSignedOut = () => {
      sync.status = 'off';
      screen = 'login';
      H.toast(t('You\'ve been signed out. Log in again to keep syncing.'));
      if (H.route() === 'account' || H.route() === 'me') H.render();
    };
    const appEl = document.getElementById('app');
    appEl.addEventListener('click', onClick);
    appEl.addEventListener('submit', onSubmit);
    appEl.addEventListener('input', onInput);
    appEl.addEventListener('change', onChange);
    appEl.addEventListener('focusout', onBlur);
    document.addEventListener('visibilitychange', () => {
      if (!API.signedIn()) return;
      if (document.visibilityState === 'hidden') flush();
      else if (Date.now() - sync.lastPull > 120000) syncNow({ pull: true });
    });
    root.addEventListener('online', () => { if (API.signedIn() && sync.status === 'offline') syncNow({ pull: true }); });
  }

  async function boot() {
    await API.restore();
    if (!API.signedIn() || !API.configured()) return;
    sync.at = API.session().syncedAt || 0;
    // Refresh in the background so start-up never waits for the network.
    (async () => {
      try {
        const before = JSON.stringify(API.session().user);
        const r = await API.call('GET', '/v1/me');
        API.update({ user: r.data.user });
        if (JSON.stringify(r.data.user) !== before) H.refresh();
      } catch (e) { /* offline: keep the stored details */ }
      await syncNow({ pull: true });
    })();
  }

  /** Shows the sign-in screen in place of the app (used while an account is required and nobody is signed in). */
  function gateView() {
    if (!AUTH_SCREENS.includes(screen)) screen = 'gate';
    return view();
  }

  NN.account = {
    init, boot, view, gateView, mounted, meSection, open, schedule, flush, syncNow, loadEstimator,
    signedIn: () => API.signedIn(), available: () => API.configured(), required, gated,
  };
})(typeof window !== 'undefined' ? window : globalThis);
