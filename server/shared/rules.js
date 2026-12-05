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
  const LEVELS = [
    { label: 'Very Weak', color: '#d23b33' },
    { label: 'Weak', color: '#ef8a3c' },
    { label: 'Medium', color: '#d8a41c' },
    { label: 'Strong', color: '#4c9a2a' },
    { label: 'Very Strong', color: '#1f8a58' },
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
   * used only for the strength bar and tips: it never blocks a password.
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
    return { score, ok: problems.length === 0, label: pw ? LEVELS[score].label : '', color: LEVELS[score].color, checks, problems, hints: hints.slice(0, 3) };
  }

  NN.rules = { USERNAME, PASSWORD, LEVELS, REQUIREMENTS, checkUsername, normalizeEmail, checkEmail, normalizePassword, passwordStrength };
})(typeof window !== 'undefined' ? window : globalThis);
