/*
 * Account rules shared by the app and the server, so both always agree:
 * usernames, email addresses and password strength.
 * The server re-checks everything; the app's checks are only for instant feedback.
 */
(function (root) {
  const NN = (root.NN = root.NN || {});

  // ---------------------------------------------------------------- usernames
  const USERNAME = { min: 3, max: 20 };
  const RESERVED = new Set([
    'admin', 'administrator', 'root', 'system', 'support', 'help', 'helpdesk', 'security', 'staff', 'team',
    'official', 'moderator', 'mod', 'owner', 'ekigo', 'kuro', 'api', 'www', 'mail', 'email', 'noreply',
    'no_reply', 'null', 'undefined', 'anonymous', 'guest', 'user', 'username', 'test', 'account', 'settings',
  ]);

  // Slurs, hate terms and sexual or abusive words people can't use in a username.
  // Kept in ROT13 so the source isn't a wall of slurs; decoded once when the file loads.
  // ANYWHERE terms are blocked inside any word. WHOLE terms are blocked only as a separate word,
  // because they hide inside ordinary words and Japanese names (class, title, therapist, Matsushita, Fukuoka).
  // No word filter catches everything, so names can still be reported and changed by us.
  const rot13 = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97));
  const words = (s) => rot13(s).split(' ');
  const BLOCKED_ANYWHERE = words('avtt avttre snttbg sntbg puvax jrgonpx ornare gbjryurnq enturnq qnexvr wvtnobb cbepuzbaxrl whatyrohaal mvccreurnq genaal furznyr ergneq zbatbybvq anmv uvgyre fvrturvy xxx juvgrcbjre juvgrcevqr tnfpunzore xvyylbhefrys shpx zbgures phag ovgpu juber fyhg gjng jnaxre jnaxvat onfgneq nffubyr nefrubyr qvpxurnq pbpxfhpxre ohyyfuvg ubefrfuvg fuvgurnq qvyqb cbea wvmm oybjwbo unaqwbo cnrqb crqbcuvy cnrqbcuvy vaprfg zbyrfg obyybpx cravf intvan encvfg cvff abapr');
  const BLOCKED_WHOLE = new Set(words('snt sntf xvxr xvxrf fcvp fcvpf tbbx tbbxf cnxv cnxvf pbba pbbaf wnc wncf qlxr qlxrf ubzb ubzbf fcnm gneq gneqf fuvg fuvgf fuvggl fuvgr nff nefr phz pbpx pbpxf qvpx qvpxf cevpx cevpxf gvg gvgf gvggl gvggvrf obbo obbof nany nahf encr encrq encvat encrf frk frkl chffl chffvrf xlf crqb crqbf anmvf fxnax fxnaxf jnax jnaxf ubr ubrf arteb artebrf shx'));
  // Real words and names that contain a blocked term by accident.
  const ALLOWED_INSIDE = ['scunthorpe', 'penistone', 'therapist', 'nazir', 'nazim'];
  const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g' };

  /** The ways a username might spell a word: as typed, with look-alike numbers swapped for letters, with stretched letters squashed. */
  function spellings(token) {
    const out = new Set();
    const bare = token.replace(/^\d+|\d+$/g, '');
    [token, bare].forEach((t) => {
      const i = t.replace(/\d/g, (d) => LEET[d] || '');
      const l = t.replace(/\d/g, (d) => (d === '1' ? 'l' : LEET[d] || ''));
      [i, l].forEach((w) => { out.add(w); out.add(w.replace(/(.)\1{2,}/g, '$1$1')); out.add(w.replace(/(.)\1+/g, '$1')); });
    });
    out.delete('');
    return [...out];
  }

  /** True if a username contains a slur or an offensive word, including spaced-out (b_a_d), camelCase and number-for-letter spellings. */
  function isOffensive(value) {
    const parts = String(value).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[\s_.]+/).filter(Boolean);
    // Runs of one- or two-letter pieces are joined back together, so "b.a.d" and "Ba_D" are read as one word.
    const tokens = [];
    let run = '';
    parts.forEach((p) => {
      if (p.length <= 2) { run += p; return; }
      if (run) tokens.push(run);
      run = '';
      tokens.push(p);
    });
    if (run) tokens.push(run);
    return tokens.some((tok) => spellings(tok).some((w) => {
      if (BLOCKED_WHOLE.has(w)) return true;
      const inside = ALLOWED_INSIDE.reduce((acc, ok) => acc.split(ok).join('-'), w);
      return BLOCKED_ANYWHERE.some((b) => inside.includes(b));
    }));
  }

  /** Usernames: 3–20 letters, numbers, underscores or full stops. No spaces. Case is kept for display; matching ignores case. */
  function checkUsername(raw) {
    const value = String(raw == null ? '' : raw);
    if (/\s/.test(value)) return { ok: false, error: 'Usernames can\'t contain spaces. Try an underscore instead, like kuro_fan.' };
    if (value.length < USERNAME.min) return { ok: false, error: `Use at least ${USERNAME.min} characters.` };
    if (value.length > USERNAME.max) return { ok: false, error: `Use at most ${USERNAME.max} characters.` };
    if (!/^[A-Za-z0-9_.]+$/.test(value)) return { ok: false, error: 'Use only English letters, numbers, underscores (_) and full stops (.).' };
    if (!/^[A-Za-z0-9]/.test(value)) return { ok: false, error: 'Start with a letter or number.' };
    if (/\.$/.test(value)) return { ok: false, error: 'Don\'t end with a full stop.' };
    if (/\.\./.test(value)) return { ok: false, error: 'Don\'t use two full stops in a row.' };
    const canonical = value.toLowerCase();
    if (RESERVED.has(canonical) || RESERVED.has(canonical.replace(/[_.]/g, ''))) return { ok: false, error: 'That username is reserved. Please choose another.' };
    if (isOffensive(value)) return { ok: false, error: 'That username isn\'t allowed. Please choose another.' };
    return { ok: true, display: value, canonical };
  }

  // ---------------------------------------------------------------- email addresses
  /** Normalised form used for matching (lower-case, trimmed, Unicode NFC). */
  const normalizeEmail = (raw) => String(raw == null ? '' : raw).normalize('NFC').trim().toLowerCase();

  function checkEmail(raw) {
    const value = normalizeEmail(raw);
    if (!value) return { ok: false, error: 'Enter your email address.' };
    if (value.length > 254) return { ok: false, error: 'That email address is too long.' };
    // Deliberately simple: one @, something before it, a dotted domain after it, no spaces or angle brackets.
    if (!/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:.]{2,}$/.test(value) || value.split('@')[0].length > 64) {
      return { ok: false, error: 'That doesn\'t look like an email address.' };
    }
    return { ok: true, value };
  }

  // ---------------------------------------------------------------- passwords
  // The only requirements: one lower-case letter, one upper-case letter, one number and one special character.
  // Anything beyond that is up to you. (128 characters is a technical ceiling, not a rule people will meet.)
  const PASSWORD = { max: 128 };
  // The strength bar has four steps. Missing requirements keep it at Weak; meeting all four makes it Medium;
  // a longer or harder-to-guess password makes it Good.
  const LEVELS = [
    { label: 'Weak', color: '#d23b33' },
    { label: 'Weak', color: '#ef8a3c' },
    { label: 'Medium', color: '#d8a41c' },
    { label: 'Good', color: '#2f9a4a' },
  ];
  const REQUIREMENTS = [
    { key: 'lower', label: 'Lowercase letter', missing: 'Add a lowercase letter.', test: (pw) => /\p{Ll}/u.test(pw) },
    { key: 'upper', label: 'Uppercase letter', missing: 'Add an uppercase letter.', test: (pw) => /\p{Lu}/u.test(pw) },
    { key: 'number', label: 'Number', missing: 'Add a number.', test: (pw) => /\p{Nd}/u.test(pw) },
    { key: 'special', label: 'Special character', missing: 'Add a special character, like ! ? # or @.', test: (pw) => /[^\p{L}\p{N}]/u.test(pw) },
  ];

  /** Passwords are compared exactly as typed, after the same Unicode normalisation on every device. */
  const normalizePassword = (pw) => String(pw == null ? '' : pw).normalize('NFKC');

  /**
   * Check a password. `estimate` is an optional zxcvbn-ts checker, (password, userInputs) => { score, feedback },
   * used only to decide between Medium and Good on the strength bar, and for tips: it never blocks a password.
   * A password is accepted when it has a lower-case letter, an upper-case letter, a number and a special character.
   */
  function passwordStrength(raw, { username = '', email = '' } = {}, estimate) {
    const pw = normalizePassword(raw);
    const checks = REQUIREMENTS.map((r) => ({ key: r.key, label: r.label, met: r.test(pw) }));
    const problems = REQUIREMENTS.filter((r, i) => !checks[i].met).map((r) => r.missing);
    if (pw.length > PASSWORD.max) problems.push(`Use at most ${PASSWORD.max} characters.`);
    const inputs = [username, email, String(email).split('@')[0], 'ekigo', 'kuro', 'nihongo', 'japanese'].filter(Boolean);
    const r = pw && estimate ? estimate(pw.slice(0, 128), inputs) : { score: 0, feedback: { warning: null, suggestions: [] } };
    const score = pw ? Math.max(0, Math.min(4, r.score | 0)) : 0;
    const hints = [];
    if (r.feedback && r.feedback.warning) hints.push(r.feedback.warning);
    ((r.feedback && r.feedback.suggestions) || []).forEach((t) => hints.push(t));
    const ok = problems.length === 0;
    const met = checks.filter((c) => c.met).length;
    // Good: the checker rates it hard to guess, or it is long (12+ characters) and not an obvious one.
    const good = estimate ? score >= 3 || (pw.length >= 12 && score >= 2) : pw.length >= 12;
    const level = !pw ? 0 : ok ? (good ? 3 : 2) : met >= 3 ? 1 : 0;
    return { score, level, ok, label: pw ? LEVELS[level].label : '', color: LEVELS[level].color, checks, problems, hints: hints.slice(0, 3) };
  }

  NN.rules = { USERNAME, PASSWORD, LEVELS, REQUIREMENTS, checkUsername, normalizeEmail, checkEmail, normalizePassword, passwordStrength };
})(typeof window !== 'undefined' ? window : globalThis);
