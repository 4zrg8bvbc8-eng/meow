/* Ekigo: the language the app speaks to you in.
 *
 * Text is written in English in the code and wrapped in t('…'). Each language pack in lang/<code>.js
 * maps the English text to its translation; anything missing falls back to English. Placeholders
 * look like {n} and are filled from the second argument: t('{n} Stations', { n: 3 }).
 * Course content (meanings, grammar notes, exam explanations) goes through the same dictionary.
 */
(function (root) {
  'use strict';
  const NN = (root.NN = root.NN || {});

  // Native names, so everyone can find their own language. `font` picks system fonts for scripts
  // the bundled rounded font doesn't cover well.
  const LANGS = [
    { code: 'en', name: 'English', english: 'English' },
    { code: 'zh-Hans', name: '简体中文', english: 'Chinese (Simplified)', font: 'zh-Hans' },
    { code: 'zh-Hant', name: '繁體中文', english: 'Chinese (Traditional)', font: 'zh-Hant' },
    { code: 'ko', name: '한국어', english: 'Korean', font: 'ko' },
    { code: 'es', name: 'Español', english: 'Spanish' },
    { code: 'fr', name: 'Français', english: 'French' },
    { code: 'de', name: 'Deutsch', english: 'German' },
    { code: 'pt', name: 'Português', english: 'Portuguese' },
    { code: 'vi', name: 'Tiếng Việt', english: 'Vietnamese', font: 'vi' },
    { code: 'id', name: 'Bahasa Indonesia', english: 'Indonesian' },
  ];
  const KEY = 'ekigo:lang';
  const packs = { en: {} };
  let lang = 'en';

  const known = (code) => LANGS.some((l) => l.code === code);

  /** The best match for the device's languages, or English. */
  function detect(list) {
    const prefs = list || (root.navigator && (navigator.languages || [navigator.language])) || [];
    for (const raw of prefs) {
      const p = String(raw || '').toLowerCase();
      if (!p) continue;
      if (p.startsWith('zh')) return /hant|tw|hk|mo/.test(p) ? 'zh-Hant' : 'zh-Hans';
      const base = p.split('-')[0];
      const hit = LANGS.find((l) => l.code === base);
      if (hit) return hit.code;
    }
    return 'en';
  }

  function saved() {
    try { const v = root.localStorage && localStorage.getItem(KEY); return v && known(v) ? v : null; } catch (e) { return null; }
  }

  function fill(s, vars) {
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
  }

  /** Translate interface text. */
  function t(s, vars) {
    if (s == null) return '';
    const pack = packs[lang];
    const out = (pack && pack[s]) || s;
    return fill(out, vars);
  }
  /** One/many: tn(3, '{n} Station', '{n} Stations'). Languages without plurals use the same text for both. */
  const tn = (n, one, many, vars) => t(n === 1 ? one : many, { n, ...(vars || {}) });
  /** Translate a message that arrived from the accounts server or the shared rules, where numbers or an
   *  email address are filled in: 'Use at least 3 characters.' matches 'Use at least {n} characters.'. */
  function tmsg(s) {
    if (s == null) return '';
    s = String(s);
    const pack = packs[lang];
    if (!pack || pack[s]) return t(s);
    const nums = s.match(/\d+/g);
    if (nums && nums.length === 1) { const k = s.replace(/\d+/, '{n}'); if (pack[k]) return fill(pack[k], { n: nums[0] }); }
    const mail = s.match(/\S+@\S+?(?=\s|$)/);
    if (mail) { const k = s.replace(mail[0], '{email}'); if (pack[k]) return fill(pack[k], { email: mail[0] }); }
    return s;
  }
  /** Translate course content. Same dictionary; kept separate so content strings are easy to find. */
  const tc = (s) => (s == null ? '' : t(String(s)));
  /** Is there a translation (not the English fallback)? */
  const has = (s) => lang === 'en' || !!(packs[lang] && packs[lang][s]);

  function load(code) {
    if (packs[code]) return Promise.resolve();
    if (typeof document === 'undefined') return Promise.resolve();
    return new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = 'lang/' + code + '.js';
      s.onload = () => resolve();
      s.onerror = () => resolve(); // offline and not cached: English until it loads
      document.head.appendChild(s);
    });
  }

  function apply() {
    if (typeof document === 'undefined') return;
    const info = LANGS.find((l) => l.code === lang) || LANGS[0];
    document.documentElement.lang = lang;
    if (info.font) document.documentElement.dataset.font = info.font; else delete document.documentElement.dataset.font;
  }

  /** Switch language (loads its pack first). Remembered on this device. */
  async function set(code) {
    if (!known(code)) code = 'en';
    await load(code);
    lang = packs[code] ? code : 'en';
    try { localStorage.setItem(KEY, lang); } catch (e) { /* storage blocked */ }
    apply();
    return lang;
  }

  /** Show the app in a language without remembering the choice yet (the first-launch picker). */
  async function preview(code) {
    if (!known(code)) return lang;
    await load(code);
    if (packs[code]) lang = code;
    apply();
    return lang;
  }

  /** At start-up: the saved choice, else the device language. */
  async function init() {
    const code = saved() || detect();
    await load(code);
    lang = packs[code] ? code : 'en';
    apply();
    return lang;
  }

  NN.i18n = {
    LANGS, t, tn, tc, tmsg, has, set, preview, init, detect, fill,
    get lang() { return lang; },
    chosen: () => !!saved(),
    info: () => LANGS.find((l) => l.code === lang) || LANGS[0],
    /** Called by each language pack. */
    add(code, dict) { packs[code] = Object.assign(packs[code] || {}, dict); },
    /** For tests and tools. */
    _use(code) { lang = code; },
  };
  NN.t = t; NN.tn = tn; NN.tc = tc;
})(typeof window !== 'undefined' ? window : globalThis);
