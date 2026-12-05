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
  const PASSWORD = { min: 10, max: 128, minScore: 2 };
  const LEVELS = [
    { label: 'Very Weak', color: '#d23b33' },
    { label: 'Weak', color: '#ef8a3c' },
    { label: 'Medium', color: '#d8a41c' },
    { label: 'Strong', color: '#4c9a2a' },
    { label: 'Very Strong', color: '#1f8a58' },
  ];

  /** Passwords are compared exactly as typed, after the same Unicode normalisation on every device. */
  const normalizePassword = (pw) => String(pw == null ? '' : pw).normalize('NFKC');

  /**
   * Rate a password. `estimate` is a zxcvbn-ts checker: (password, userInputs) => { score, feedback }.
   * The minimum is "Medium": at least 10 characters and a zxcvbn score of 2 or more,
   * and it may not contain the username or the first part of the email address.
   */
  function passwordStrength(raw, { username = '', email = '' } = {}, estimate) {
    const pw = normalizePassword(raw);
    const inputs = [username, email, email.split('@')[0], 'ekigo', 'kuro', 'nihongo', 'japanese'].filter(Boolean);
    const r = pw && estimate ? estimate(pw.slice(0, 128), inputs) : { score: 0, feedback: { warning: null, suggestions: [] } };
    let score = pw ? r.score : 0;
    const problems = [];
    if (pw.length < PASSWORD.min) { problems.push(`Use at least ${PASSWORD.min} characters (${pw.length} so far).`); score = Math.min(score, 1); }
    if (pw.length > PASSWORD.max) problems.push(`Use at most ${PASSWORD.max} characters.`);
    const lower = pw.toLowerCase();
    const local = String(email).toLowerCase().split('@')[0];
    if (username && username.length >= 3 && lower.includes(String(username).toLowerCase())) { problems.push('Don\'t include your username.'); score = Math.min(score, 1); }
    else if (local && local.length >= 4 && lower.includes(local)) { problems.push('Don\'t include your email address.'); score = Math.min(score, 1); }
    if (pw.length >= PASSWORD.min && score < PASSWORD.minScore) problems.push('Too easy to guess. Add more words or mix in unusual ones.');
    const ok = problems.length === 0 && score >= PASSWORD.minScore;
    const hints = [];
    if (r.feedback && r.feedback.warning) hints.push(r.feedback.warning);
    ((r.feedback && r.feedback.suggestions) || []).forEach((s) => hints.push(s));
    return { score, ok, label: pw ? LEVELS[score].label : '', color: LEVELS[score].color, problems, hints: hints.slice(0, 3) };
  }

  NN.rules = { USERNAME, PASSWORD, LEVELS, checkUsername, normalizeEmail, checkEmail, normalizePassword, passwordStrength };
})(typeof window !== 'undefined' ? window : globalThis);
