/* Ekigo — interface, progress and sessions. */
(function () {
  'use strict';
  const NN = window.NN;
  const { course, kana: K, srs: SRS, speech, ex: EX, art: ART, platform: PF, legal: LEGAL, writing: WR } = NN;
  const CFG = NN.config;
  const I18N = NN.i18n;
  const { t, tn, tc } = I18N;
  const N_ = (s) => s; // marks text that is translated where it's shown
  const { items } = course;
  const ICON = ART.ICON;
  const $app = document.getElementById('app');
  const KEY = 'ekigo:v2';
  // Progress saved before the app was renamed (and by version 1) is picked up automatically.
  const OLD_KEYS = ['neko-nihongo:v2', 'neko-nihongo:v1'];
  const oldRaw = () => OLD_KEYS.map((k) => localStorage.getItem(k)).find(Boolean);

  // ================================================================ state
  // Daily goal tiers are named after Japanese train services; progress is counted in kilometres travelled.
  const GOALS = [
    { km: 15, glyph: '各', name: N_('Local'), ja: '各駅停車' },
    { km: 30, glyph: '快', name: N_('Rapid'), ja: '快速' },
    { km: 45, glyph: '急', name: N_('Express'), ja: '急行' },
    { km: 75, glyph: '新', name: N_('Shinkansen'), ja: '新幹線' },
  ];
  const nearestGoal = (n) => GOALS.reduce((a, b) => (Math.abs(b.km - n) < Math.abs(a.km - n) ? b : a)).km;
  const defaults = () => ({
    v: 2, xp: 0, xpByDay: {}, streak: 0, best: 0, lastDay: null,
    done: {}, srs: {}, writeStats: {}, testedOut: {}, stamps: {}, exams: {}, lastLine: null,
    onboarded: false, accepted: null, placementQueue: [],
    settings: {
      goal: 30, target: '', lang: '', furigana: true, romaji: true, audio: true, sfx: true, haptics: true,
      skills: { speak: true, write: true }, theme: '', unlockAll: false,
      reminder: { on: false, time: '19:00' },
    },
  });
  let storageOk = true;

  function hydrate(raw) {
    const s = JSON.parse(raw);
    const d = defaults();
    const out = { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}), skills: { ...d.settings.skills, ...((s.settings || {}).skills || {}) }, reminder: { ...d.settings.reminder, ...((s.settings || {}).reminder || {}) } } };
    if (!s.v || s.v < 2) { // migrate v1: done[id] = { times, best }
      out.done = {};
      Object.entries(s.done || {}).forEach(([id, r]) => { out.done[id] = { read: { times: r.times || 1, best: r.best || 0, at: r.at || Date.now() } }; });
      out.onboarded = true; out.v = 2;
    }
    out.settings.goal = nearestGoal(Number(out.settings.goal) || 30);
    // Goal (what Ekigo prepares you for): people who started before goals existed get the level they've reached.
    if (!course.goals.some((g) => g.id === out.settings.target)) {
      const reached = course.stages.filter((st) => st.lines.some((l) => l.lessons.some((x) => out.done[x.id]))).pop();
      out.settings.target = reached ? reached.id : 'N5';
    }
    return out;
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY) || oldRaw();
      if (raw) return hydrate(raw);
    } catch (e) { storageOk = false; }
    return defaults();
  }
  let state = load();
  function saveLocal() {
    const raw = JSON.stringify(state);
    try { localStorage.setItem(KEY, raw); storageOk = true; } catch (e) { storageOk = false; }
    PF.persist(KEY, raw);
  }
  /** Save on this device, then (if signed in) queue an encrypted upload to the account. */
  function save() {
    saveLocal();
    NN.account?.schedule();
  }
  /** Erase everything Ekigo keeps on this device (progress, settings, reminder). */
  function wipeLocal() {
    try { localStorage.removeItem(KEY); OLD_KEYS.forEach((k) => localStorage.removeItem(k)); } catch (e) { /* ignore */ }
    PF.forget(KEY); OLD_KEYS.forEach((k) => PF.forget(k)); PF.setReminder(false);
    NN.examUI.forget();
    state = defaults();
    onb = { step: 0, target: 'N5', level: 0 };
  }

  // ================================================================ dates & XP
  const pad2 = (n) => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const shiftDay = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n)); };
  const streakNow = () => { const t = dayKey(); return state.lastDay === t || state.lastDay === shiftDay(t, -1) ? state.streak : 0; };
  const todayXP = () => state.xpByDay[dayKey()] || 0;
  function addXP(n) {
    const t = dayKey();
    if (state.lastDay !== t) { state.streak = state.lastDay === shiftDay(t, -1) ? state.streak + 1 : 1; state.lastDay = t; }
    state.best = Math.max(state.best || 0, state.streak);
    state.xp += n;
    state.xpByDay[t] = (state.xpByDay[t] || 0) + n;
    const cutoff = shiftDay(t, -90);
    Object.keys(state.xpByDay).forEach((k) => { if (k < cutoff) delete state.xpByDay[k]; });
  }

  // ================================================================ progress
  const lineById = (id) => course.lines.find((l) => l.id === id);
  const lessonById = (id) => course.lessons.find((l) => l.id === id);
  const rec = (l) => state.done[l.id] || {};
  const readDone = (l) => !!rec(l).read;
  const cleared = (l) => readDone(l) || !!rec(l).skipped;
  const skillOn = (s) => s === 'read' || !!state.settings.skills[s];
  const skillDone = (l, s) => !!rec(l)[s];
  const lineComplete = (line) => !!state.testedOut[line.id] || line.lessons.every(cleared);
  // Passing the mock exam for one stage opens every line of the next stage.
  const stageOf = (line) => course.stages.find((st) => st.id === line.stage);
  const prevStage = (st) => course.stages[course.stages.indexOf(st) - 1];
  const examPassed = (id) => !!(state.exams && state.exams[id] && state.exams[id].passed);
  /** Lines open in order along your goal's path. A line whose usual prerequisites aren't on the path
   *  (the Travel goal skips some) opens after the line before it on the path instead. */
  function lineUnlocked(line) {
    if (state.settings.unlockAll || line.lessons.some(cleared) || state.testedOut[line.id]) return true;
    const before = prevStage(stageOf(line));
    if (before && examPassed(before.id)) return true;
    const path = (course.goals.find((g) => g.id === state.settings.target) || course.goals[1]).lines;
    let req = line.requires;
    if (path.includes(line.id)) {
      req = req.filter((id) => path.includes(id));
      if (!req.length && line.requires.length) req = [path[path.indexOf(line.id) - 1]].filter(Boolean);
    }
    return req.every((id) => lineComplete(lineById(id)));
  }
  function stationUnlocked(l) {
    if (!lineUnlocked(l.line)) return false;
    const i = l.line.lessons.indexOf(l);
    return state.settings.unlockAll || i === 0 || cleared(l) || cleared(l.line.lessons[i - 1]);
  }
  function nextLesson() {
    const open = (line) => line.lessons.find((l) => !cleared(l) && stationUnlocked(l));
    const path = (course.goals.find((g) => g.id === state.settings.target) || course.goals[1]).lines.map(lineById);
    const last = state.lastLine && lineById(state.lastLine);
    if (last && path.includes(last)) { const l = open(last); if (l) return l; }
    for (const line of path) { const l = open(line); if (l) return l; }
    return null;
  }
  // Stations passed by a test-out don't queue speaking/writing (still available from the station itself).
  const pending = () => course.lessons.flatMap((l) => (readDone(l) && !state.done[l.id]?.read?.tested ? l.skills.filter((s) => s !== 'read' && skillOn(s) && !skillDone(l, s)).map((skill) => ({ lesson: l, skill })) : []));
  const skippedList = () => course.lessons.filter((l) => rec(l).skipped && !readDone(l));
  const dueCount = () => SRS.dueIds(state.srs).filter((id) => items[id]).length;
  const learnedCount = () => Object.keys(state.srs).filter((id) => items[id]).length;
  const setRec = (l, patch) => { state.done[l.id] = { ...rec(l), ...patch }; };

  // ================================================================ stamps (rewards)
  const MILESTONES = [
    { id: 'streak7', glyph: '連', sub: '7 DAYS IN A ROW', color: '#e2553d', test: () => state.best >= 7, label: () => t('7 Days in a Row') },
    { id: 'streak30', glyph: '続', sub: '30 DAYS IN A ROW', color: '#c0392b', test: () => state.best >= 30, label: () => t('30 Days in a Row') },
    { id: 'words100', glyph: '百', sub: '100 WORDS', color: '#d8961c', test: () => learnedCount() >= 100, label: () => t('100 Words Learned') },
    { id: 'words300', glyph: '達', sub: '300 WORDS', color: '#8a4fc0', test: () => learnedCount() >= 300, label: () => t('300 Words Learned') },
    { id: 'voice', glyph: '声', sub: 'FIRST WORDS', color: '#0e7c6b', test: () => course.lessons.some((l) => skillDone(l, 'speak')), label: () => t('First Speaking Session') },
    { id: 'brush', glyph: '筆', sub: 'FIRST BRUSH', color: '#2a2f45', test: () => course.lessons.some((l) => skillDone(l, 'write')), label: () => t('First Writing Session') },
    { id: 'reader', glyph: '読', sub: 'FIRST STORY', color: '#2f7fd6', test: () => course.lessons.some((l) => l.story && readDone(l)), label: () => t('First Story Read') },
  ];
  // The small text round a stamp's edge stays in English capitals, like the station stamps it imitates.
  function allStamps() {
    return [
      ...course.lines.map((line) => ({ id: 'line:' + line.id, glyph: line.motif, sub: line.name.toUpperCase().replace(' LINE', ''), color: line.color, test: () => lineComplete(line), label: tc(line.name) })),
      ...MILESTONES.map((m) => ({ ...m, label: m.label() })),
      ...NN.exams.LEVELS.map((lv) => ({ id: 'exam:' + lv.id, glyph: NN.examUI.GLYPH[lv.id], sub: lv.id + ' MOCK PASSED', color: NN.examUI.COLORS[lv.id], test: () => examPassed(lv.id), label: t('{level} Mock Exam Passed', { level: lv.id }) })),
    ];
  }
  function awardStamps() {
    const fresh = [];
    allStamps().forEach((s) => { if (!state.stamps[s.id] && s.test()) { state.stamps[s.id] = dayKey(); fresh.push(s); } });
    return fresh;
  }

  // ================================================================ html helpers
  /** Add a closing full stop unless the text already ends in punctuation; stop(s, '') removes a trailing one (for text inside quotes). */
  const stop = (s, end = '.') => { const t = String(s ?? '').trim(); if (end === '') return t.replace(/[.。]$/, ''); return /[.!?…:。！？」)"”]$/.test(t) ? t : t + end; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** Translated text with HTML (links) placed into its {placeholders}: the text is escaped, the HTML is not. */
  const th = (s, html) => I18N.fill(esc(t(s)), html);
  function ruby(jp, reading, furigana) {
    if (!furigana || !K.hasKanji(jp) || jp === reading) return esc(jp);
    let p = 0;
    while (p < jp.length && p < reading.length && jp[p] === reading[p]) p++;
    let s = 0;
    while (s < jp.length - p && s < reading.length - p && jp[jp.length - 1 - s] === reading[reading.length - 1 - s]) s++;
    return esc(jp.slice(0, p)) + `<ruby>${esc(jp.slice(p, jp.length - s))}<rt>${esc(reading.slice(p, reading.length - s))}</rt></ruby>` + esc(jp.slice(jp.length - s));
  }
  function jp(item, opts = {}) {
    const fur = opts.furigana ?? state.settings.furigana;
    const rom = opts.romaji ?? state.settings.romaji;
    const body = item.type === 'sentence' ? item.tokens.map((t) => ruby(t.jp, t.reading, fur)).join('') + esc(item.display.slice(item.jp.length)) : ruby(item.jp, item.reading, fur);
    return `<span class="jp" lang="ja">${body}</span>` + (rom ? `<span class="rom">${esc(romText(item))}</span>` : '');
  }
  const romText = (item) => item.romajiText || item.romaji;
  const spoken = (item) => (item.type === 'sentence' ? item.jp : item.reading);
  const audioOn = () => state.settings.audio && speech.available();
  const say = (item, slow) => (state.settings.audio && item ? speech.speak(spoken(item), { slow }) : Promise.resolve());
  const meaning = (item) => (item.type === 'kana' ? item.romaji : tc(item.en));
  const roundel = (l, cls = '') => {
    const st = readDone(l) ? 'done' : rec(l).skipped ? 'skipped' : stationUnlocked(l) ? '' : 'locked';
    return `<span class="roundel ${st} ${cls}" style="--c:${l.line.color}"><b>${l.line.id}</b><small>${l.id.slice(l.line.id.length)}</small></span>`;
  };
  const train = (c) => `<svg class="train" viewBox="0 0 40 26" aria-hidden="true"><rect x="2" y="3" width="36" height="18" rx="8" fill="${c}"/><rect x="2" y="3" width="36" height="18" rx="8" fill="none" stroke="#fff" stroke-width="2"/><rect x="26" y="7" width="8" height="6" rx="2" fill="#fff"/><rect x="8" y="7" width="13" height="6" rx="2" fill="#fff" opacity=".85"/><circle cx="12" cy="23" r="2.4" fill="#556"/><circle cx="28" cy="23" r="2.4" fill="#556"/></svg>`;
  const ringSvg = (frac, color) => { const r = 20, c = 2 * Math.PI * r; return `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="${r}" fill="none" stroke="var(--panel)" stroke-width="5"/><circle cx="24" cy="24" r="${r}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c * Math.min(1, frac)} ${c}"/></svg>`; };

  // ================================================================ feedback (sound, haptics)
  let audioCtx = null;
  function blip(ok) {
    if (state.settings.haptics) PF.haptic(ok ? 'ok' : 'bad');
    if (!state.settings.sfx) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const now = audioCtx.currentTime;
      // Our own cues: a small three-note glockenspiel run for a right answer, one soft wooden "tok" for a miss.
      const notes = ok ? [[1047, 0], [1319, 0.07], [1568, 0.14]] : [[180, 0]];
      notes.forEach(([f, at]) => {
        [1, 2.76].forEach((mult, h) => { // fundamental plus a bell-like partial
          const o = audioCtx.createOscillator(), g = audioCtx.createGain();
          o.type = ok ? 'sine' : 'square';
          o.frequency.value = ok ? f * mult : f * (h ? 1.5 : 1);
          const t = now + at, peak = ok ? (h ? 0.035 : 0.1) : (h ? 0.02 : 0.06), len = ok ? 0.45 : 0.12;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
          g.gain.exponentialRampToValueAtTime(0.0001, t + len);
          o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + len + 0.02);
        });
      });
    } catch (e) { /* no audio */ }
  }

  // ================================================================ overlays
  function closeOverlay() { document.querySelector('.overlay')?.remove(); }
  function overlay(html, { center = false, onClose } = {}) {
    closeOverlay();
    const el = document.createElement('div');
    el.className = 'overlay' + (center ? ' center' : '');
    el.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${center ? '' : '<div class="grab"></div>'}${html}</div>`;
    el.addEventListener('click', (e) => { if (e.target === el) { el.remove(); onClose?.(); } });
    document.body.appendChild(el);
    el.querySelector('button, a')?.focus({ preventScroll: true });
    return el;
  }
  function confirmBox({ title, body, ok, cancel = t('Cancel'), danger = false, run }) {
    const el = overlay(`<div class="dialog"><h2>${esc(title)}</h2><p class="muted">${esc(body)}</p><div class="row"><button class="btn ghost" data-x="no">${esc(cancel)}</button><button class="btn ${danger ? 'bad' : ''}" data-x="yes">${esc(ok)}</button></div></div>`, { center: true });
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-x]'); if (!b) return; el.remove(); if (b.dataset.x === 'yes') run(); });
  }
  function toast(msg) {
    document.querySelector('.toast')?.remove();
    const el = document.createElement('div');
    el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  // ================================================================ routing
  const TABS = [
    { id: 'home', label: N_('Learn'), icon: ICON.route },
    { id: 'practice', label: N_('Practice'), icon: ICON.practice },
    { id: 'me', label: N_('Me'), icon: ICON.me },
  ];
  // Screens opened from a tab: that tab stays highlighted.
  const SUB = { chars: 'practice', grammar: 'practice', stories: 'practice', settings: 'me', stamps: 'me' };
  const route = () => {
    const h = location.hash.slice(1);
    if (h.startsWith('legal-') || h === 'account' || /^exam-N[1-5](-review)?$/.test(h)) return h;
    return TABS.some((x) => x.id === h) || SUB[h] ? h : 'home';
  };
  const go = (hash) => { if (location.hash === '#' + hash) render(); else location.hash = '#' + hash; };

  /** Day or night: the scene follows the Day / Night setting, or the clock when it's on Auto. */
  function sceneTod() {
    const clock = ART.timeOfDay();
    if (state.settings.theme === 'dark') return 'night';
    if (state.settings.theme === 'light') return ['evening', 'night'].includes(clock) ? 'day' : clock;
    return clock;
  }
  const nightNow = () => (state.settings.theme ? state.settings.theme === 'dark' : ['evening', 'night'].includes(ART.timeOfDay()));
  const sceneButton = () => {
    const night = nightNow();
    return `<button class="scene-toggle" data-scene aria-label="${esc(night ? t('Switch to Day Mode') : t('Switch to Night Mode'))}">${night ? ICON.sun : ICON.moon}<span>${esc(night ? t('Day') : t('Night'))}</span></button>`;
  };

  function applyTheme() {
    const mode = state.settings.theme;
    if (mode) document.documentElement.dataset.theme = mode; else delete document.documentElement.dataset.theme;
    PF.styleStatusBar(true);
  }

  function render() {
    if (session) return renderExercise();
    const r = route();
    // Very first launch: choose the app's language before anything else.
    if (!state.onboarded && !I18N.chosen() && !NN.account.signedIn()) return renderLanguagePick();
    if (r === 'account') {
      $app.innerHTML = NN.account.view();
      document.title = t('Account') + ' · Ekigo';
      return NN.account.mounted();
    }
    // An account is required: until someone signs in, the app shows the welcome screen, then the sign-in screen.
    if (NN.account.gated() && !(r.startsWith('legal-') && state.onboarded)) {
      if (!state.onboarded && onb.step === 0) return renderOnboarding();
      $app.innerHTML = NN.account.gateView();
      document.title = t('Sign In') + ' · Ekigo';
      window.scrollTo(0, 0);
      return NN.account.mounted();
    }
    if (!state.onboarded) return renderOnboarding();
    if (r.startsWith('legal-')) return renderLegal(r.slice(6));
    if (r.startsWith('exam-')) {
      $app.innerHTML = NN.examUI.view(r);
      document.title = t('Mock Exam') + ' · Ekigo';
      return;
    }
    const views = { home: viewHome, practice: viewPractice, me: viewMe, chars: viewChars, grammar: viewGrammar, stories: viewStories, settings: viewSettings, stamps: viewStamps };
    const tab = SUB[r] || r;
    const badge = pending().length + dueCount();
    $app.innerHTML = `<div class="app">
      ${views[r]()}
      <nav class="nav" aria-label="${esc(t('Main'))}">${TABS.map((x) => `<a href="#${x.id}" ${x.id === tab ? 'aria-current="page"' : ''}>${x.icon}<span>${esc(t(x.label))}</span>${x.id === 'practice' && badge ? `<span class="dot">${badge > 99 ? '99+' : badge}</span>` : ''}</a>`).join('')}</nav>
    </div>`;
    document.title = 'Ekigo';
    ART.fitAll();
  }

  /** Title row for screens opened from a tab, with a way back. */
  const subHead = (title, sub = '', back = 'practice') => `<section class="section sub-head" style="padding-top:12px">
      <a class="back-link" href="#${back}" aria-label="${esc(t('Back'))}">${ICON.chev.replace('class="chev"', 'class="chev" style="transform:rotate(90deg)"')}</a>
      <div><h1>${esc(title)}</h1>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}</div></section>`;

  // ================================================================ goal
  const goalById = (id) => course.goals.find((g) => g.id === id);
  const goalOf = () => goalById(state.settings.target) || goalById('N5');
  const goalName = (g) => tc(g.name);
  function goalProgress(g = goalOf()) {
    const stations = g.lines.flatMap((id) => lineById(id).lessons);
    const done = stations.filter(cleared).length;
    return { done, total: stations.length, pct: Math.round((done / stations.length) * 100) };
  }
  /** Pick a goal: used in setup and from the Learn and Me screens. */
  const goalChoices = (current, attr = 'pickgoal') => `<div class="choices">${course.goals.map((g) => `<button class="choice" data-${attr}="${g.id}" aria-pressed="${current === g.id}">
      <span class="g" lang="ja" style="${g.exam ? `color:${NN.examUI.COLORS[g.exam]}` : ''}">${g.glyph}</span>
      <span>${esc(goalName(g))}<small>${esc(tc(g.blurb))}</small></span><span class="tick">${ICON.check}</span></button>`).join('')}</div>`;
  function openGoalSheet() {
    const el = overlay(`<div><h2>${esc(t('What should Ekigo prepare you for?'))}</h2>
      <p class="muted" style="margin:4px 0 14px">${esc(t('Your path, lessons and mock exams follow your goal. Your progress is kept if you change it.'))}</p>
      ${goalChoices(state.settings.target)}
      <div class="sheet-foot"><span></span><button class="btn small ghost" data-x="close">${esc(t('Close'))}</button></div></div>`);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.x === 'close') return el.remove();
      if (b.dataset.pickgoal) {
        state.settings.target = b.dataset.pickgoal; save(); el.remove(); render();
        toast(t('New goal: {goal}.', { goal: goalName(goalOf()) }));
      }
    });
  }

  // ================================================================ language
  const langChoices = (current) => `<div class="choices lang-list">${I18N.LANGS.map((l) => `<button class="choice" data-pick-lang="${l.code}" aria-pressed="${current === l.code}">
      <span><span lang="${l.code}">${esc(l.name)}</span>${l.english !== l.name ? `<small>${esc(l.english)}</small>` : ''}</span><span class="tick">${ICON.check}</span></button>`).join('')}</div>`;
  async function chooseLanguage(code) {
    await I18N.set(code);
    state.settings.lang = I18N.lang;
    if (state.onboarded) save();
    render();
  }
  function renderLanguagePick() {
    $app.innerHTML = `<div class="onb"><div class="onb-art">${ART.hero(sceneTod())}${ART.cat('happy')}</div><div class="onb-body">
      <h1>${esc(t('Choose your language'))}</h1><p class="lead">${esc(t('Ekigo teaches Japanese in the language you choose. You can change it later in Settings.'))}</p>
      ${langChoices(I18N.lang)}
      <div class="onb-foot"><button class="btn wide" data-lang-ok>${esc(t('Continue'))}</button></div></div></div>`;
    ART.fitAll();
  }
  function openLanguageSheet() {
    const el = overlay(`<div><h2>${esc(t('App Language'))}</h2>
      <p class="muted" style="margin:4px 0 14px">${esc(t('Menus, meanings, grammar notes and explanations appear in this language. Japanese stays Japanese.'))}</p>
      ${langChoices(I18N.lang)}
      <div class="sheet-foot"><span></span><button class="btn small ghost" data-x="close">${esc(t('Close'))}</button></div></div>`);
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.x === 'close') return el.remove();
      if (b.dataset.pickLang) { el.remove(); await chooseLanguage(b.dataset.pickLang); }
    });
  }

  // ================================================================ learn (home)
  function viewHome() {
    const tod = sceneTod();
    const [gj, ge] = ART.GREETING[tod];
    const goal = goalOf();
    const prog = goalProgress(goal);
    const next = nextLesson();
    const due = dueCount();
    const pq = state.placementQueue.filter((id) => !lineComplete(lineById(id)));

    let ticket;
    if (pq.length) {
      const line = lineById(pq[0]);
      ticket = `<div class="ticket-card" style="--c:${line.color}"><div class="tc-main"><div class="tc-kicker"><span class="chip">${esc(t('Placement'))}</span>${esc(tc(line.name))}</div>
        <span class="emblem seigaiha" style="--c:${line.color}"><span>${esc(line.motif)}</span></span>
        <div><h2>${esc(t('Skip-Ahead Test: {line}', { line: tc(line.name) }))}</h2><p>${esc(t('Twelve quick questions. Pass and the whole line is marked as done.'))}</p></div></div>
        <div class="tc-go"><button class="btn" data-testout="${line.id}">${esc(t('Take the Test'))}</button><button class="btn ghost" data-act="drop-placement">${esc(t('Start from the Beginning'))}</button></div></div>`;
    } else if (next) {
      const about = next.tip ? tc(next.tip) : next.grammar ? t('Grammar: {title}', { title: tc(next.grammar.title) }) : tc(next.line.blurb);
      ticket = `<div class="ticket-card" style="--c:${next.line.color}">
        <div class="tc-main"><div class="tc-kicker"><span class="chip">${esc(t('Next Stop'))}</span>${esc(tc(next.line.name))} <span lang="ja">${esc(next.line.jp)}</span></div>
          ${roundel(next, 'big here')}
          <div><h2>${esc(tc(next.title))}</h2><p>${esc(about)}</p></div></div>
        <div class="tc-go"><button class="btn" data-run="read:${next.id}">${esc(next.story ? t('Read the Story') : t('Start'))}</button><button class="btn ghost" data-station="${next.id}">${esc(t('More'))}</button></div>
      </div>`;
    } else if (goal.exam) {
      ticket = `<div class="ticket-card" style="--c:${NN.examUI.COLORS[goal.exam]}"><div class="tc-main"><div class="tc-kicker"><span class="chip">${esc(t('Terminal'))}</span></div>${ART.cat('cheer')}
        <div><h2>${esc(t('You\'ve finished the {goal} path!', { goal: goalName(goal) }))}</h2><p>${esc(t('Take the mock exam to see where you stand, keep reviewing, or set a new goal.'))}</p></div></div>
        <div class="tc-go"><a class="btn" href="#exam-${goal.exam}">${esc(t('Take the {level} Mock Exam', { level: goal.exam }))}</a><button class="btn ghost" data-act="goal">${esc(t('New Goal'))}</button></div></div>`;
    } else {
      ticket = `<div class="ticket-card"><div class="tc-main"><div class="tc-kicker"><span class="chip">${esc(t('Terminal'))}</span></div>${ART.cat('cheer')}
        <div><h2>${esc(t('You\'re ready for your trip!'))}</h2><p>${esc(t('Keep your memory sharp with reviews, or set a new goal such as the JLPT N5.'))}</p></div></div>
        <div class="tc-go"><button class="btn" data-act="goal">${esc(t('New Goal'))}</button></div></div>`;
    }

    const review = due ? `<button class="review-strip" data-review="due">${ICON.cards}<span><b>${esc(tn(due, '{n} word ready to review', '{n} words ready to review'))}</b><small>${esc(t('A quick review now keeps them from slipping away.'))}</small></span><span class="go-txt">${esc(t('Review'))}</span></button>` : '';

    const lineCard = (line) => {
      const unlocked = lineUnlocked(line);
      const n = line.lessons.filter(cleared).length;
      const open = next && next.line.id === line.id;
      const stations = line.lessons.map((l) => {
        const ok = stationUnlocked(l);
        const isNext = next && next.id === l.id;
        const sub = readDone(l) ? t('Done') : rec(l).skipped ? t('Skipped') : isNext ? t('Next Stop') : ok ? (l.story ? t('Story') : '') : t('Locked');
        return `<li class="station ${ok ? '' : 'locked'} ${isNext ? 'next' : ''}">${roundel(l, isNext ? 'here' : '')}
          <div><div class="t">${esc(tc(l.title))}</div>${sub ? `<div class="s">${esc(sub)}</div>` : ''}</div>
          ${ok ? `<button class="go" data-station="${l.id}" aria-label="${esc(t('Open {name}', { name: tc(l.title) }))}">${ICON.chev.replace('class="chev"', 'style="transform:rotate(-90deg)"')}</button>` : `<span class="lock" aria-label="${esc(t('Locked'))}">${ICON.lock}</span>`}</li>`;
      }).join('');
      return `<details class="line-card" style="--c:${line.color}" ${open ? 'open' : ''}>
        <summary><span class="emblem seigaiha"><span>${esc(line.motif)}</span></span>
          <div><h3>${esc(tc(line.name))}<span>${esc(line.jp)}</span></h3><p>${esc(tc(line.blurb))}</p></div>
          <span class="ring">${ringSvg(n / line.lessons.length, line.color)}<span>${n}/${line.lessons.length}</span></span></summary>
        <ol class="stations">${stations}</ol>
        ${!lineComplete(line) ? `<div class="line-locked"><span>${esc(t('Already know this?'))}</span><button class="btn small ghost" data-testout="${line.id}">${esc(t('Skip-Ahead Test'))}</button></div>` : ''}
      </details>`;
    };
    // The path is split into stages that follow the JLPT levels; each stage ends at its mock exam.
    const blocks = goal.stages.map((sid) => {
      const st = course.stages.find((x) => x.id === sid);
      const lines = st.lines.filter((l) => goal.lines.includes(l.id));
      const stations = lines.flatMap((l) => l.lessons);
      const done = stations.filter(cleared).length;
      const before = prevStage(st);
      const shut = !lines.some(lineUnlocked);
      const current = next ? next.line.stage === st.id : false;
      const color = NN.examUI.COLORS[st.id];
      const last = goal.exam === st.id;
      const exam = goal.exam ? `<a class="exam-card ${last ? 'final' : ''}" href="#exam-${st.id}"><span class="exam-badge small" aria-hidden="true">${NN.examUI.GLYPH[st.id]}</span>
          <div><b>${esc(last ? t('Final Stop: {level} Mock Exam', { level: st.id }) : t('{level} Mock Exam', { level: st.id }))}</b><span>${esc(NN.examUI.badge(st.id))}</span></div><span class="exam-go">${esc(NN.examUI.inProgress(st.id) ? t('Resume') : examPassed(st.id) ? t('Retake') : t('Take the Mock'))}</span></a>` : '';
      return `<details class="stage-block" style="--c:${color}" ${current || (!next && last) ? 'open' : ''}>
        <summary class="stage-head"><span class="stage-n">${esc(t('Stage {n}', { n: st.n }))}</span><h3>${esc(st.id)} · ${esc(tc(st.name))} <span lang="ja">${esc(st.jp)}</span></h3>
          <small>${esc(t('{done}/{total} stations', { done, total: stations.length }))}</small></summary>
        ${shut && before ? `<p class="stage-early">${th('Already at this level? Pass the {exam} to open this stage now.', { exam: `<a href="#exam-${before.id}">${esc(t('{level} mock exam', { level: before.id }))}</a>` })}</p>` : ''}
        ${lines.map(lineCard).join('')}
        ${exam}
      </details>`;
    }).join('');

    return `<header class="hero">${ART.hero(tod)}
        <div class="wrap hero-in">
          <div class="hero-top"><div class="brandline">${ART.cat('happy')} Ekigo</div>${sceneButton()}</div>
          <div class="greet"><span class="jp" lang="ja">${gj}</span><span class="en">${esc(t(ge))}</span></div>
          <div class="pills">
            <span class="pill">${ICON.lantern}<span class="pill-t"><b>${streakNow()}</b> <i>${esc(tn(streakNow(), 'Day in a Row', 'Days in a Row'))}</i></span></span>
            <button class="pill" data-act="goal"><span class="pill-g" lang="ja">${goal.glyph}</span><span class="pill-t"><b>${prog.pct}%</b> <i>${esc(t('of {goal}', { goal: goalName(goal) }))}</i></span></button>
          </div>
        </div>
        ${ART.cat(tod === 'night' ? 'sleepy' : 'happy')}
      </header>
      <div class="wrap">
        ${ticket}
        ${review}
        <section class="section"><div class="path-head"><h2 class="h2">${esc(t('Your Path to {goal}', { goal: goalName(goal) }))}</h2><button class="link" data-act="goal">${esc(t('Change Goal'))}</button></div>
          <div class="goalbar big" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${prog.pct}" aria-label="${esc(t('Progress'))}"><i style="width:${prog.pct}%"></i></div>
          <p class="muted path-sub">${esc(t('{done} of {total} stations', { done: prog.done, total: prog.total }))}${goal.exam ? ' · ' + esc(t('Mock exams are open any time.')) : ''}</p>
          ${blocks}
          ${goal.id !== 'N1' ? `<p class="muted further">${esc(t('Want to go further?'))} <button class="link" data-act="goal">${esc(t('Choose a bigger goal'))}</button></p>` : ''}
        </section>
        ${storageOk ? '' : `<p class="muted">${esc(t('Storage is blocked here, so progress won\'t be kept after you close this page.'))}</p>`}
        ${footer()}
      </div>`;
  }
  const footer = () => `<footer class="about">Ekigo ${esc(CFG.version)} · <a href="#legal-privacy">${esc(t('Privacy'))}</a> · <a href="#legal-terms">${esc(t('Terms'))}</a> · <a href="#legal-credits">${esc(t('Credits'))}</a></footer>`;

  // ---------------------------------------------------------------- station sheet
  function openStation(id) {
    const l = lessonById(id);
    if (!l) return;
    if (!stationUnlocked(l)) return toast(t('Finish the station before this one first.'));
    const desc = {
      read: l.story ? t('Read the story, then answer questions.') : l.kind === 'kana' ? t('Learn the characters and their sounds.') : t('Learn new words and sentences.'),
      speak: l.story ? t('Read the story aloud, line by line.') : t('Say each word and sentence aloud.'),
      write: l.kind === 'kana' || l.kind === 'kanji' ? t('Trace and write each character.') : l.kind === 'sentences' ? t('Compose the sentences yourself.') : t('Write the words by hand.'),
    };
    const rows = l.skills.map((s) => {
      const r = rec(l)[s];
      const done = r ? (r.best != null ? t('Done · best {n}%', { n: r.best }) : t('Done')) : desc[s];
      return `<div class="skill-row ${r ? 'done' : ''}"><span class="g" lang="ja">${ART.SKILL[s].glyph}</span>
        <div><b>${esc(t(ART.SKILL[s].label))}${skillOn(s) ? '' : ` <small>(${esc(t('Switched Off'))})</small>`}</b><small>${esc(done)}</small></div>
        <button class="btn small ${r ? 'ghost' : ''}" data-run="${s}:${l.id}">${esc(r ? t('Again') : t('Start'))}</button></div>`;
    }).join('');
    const g = l.grammar ? `<p class="lead"><b>${esc(t('Grammar'))}:</b> ${esc(tc(l.grammar.title))}</p>` : '';
    const el = overlay(`<div style="--c:${l.line.color}">
      <div class="sheet-head">${roundel(l, 'big')}<div><h2>${esc(tc(l.title))}</h2><p class="muted">${esc(tc(l.line.name))} · <span lang="ja">${esc(l.line.jp)}</span></p></div></div>
      ${l.tip ? `<p class="lead">${esc(tc(l.tip))}</p>` : ''}${g}
      <div class="skill-rows">${rows}</div>
      <div class="sheet-foot">${cleared(l) ? `<span class="muted">${esc(rec(l).skipped && !readDone(l) ? t('Skipped. Finish it whenever you like.') : t('Speaking and writing can be done any time.'))}</span>` : `<button class="link" data-skip="${l.id}">${ICON.skip.replace('<svg', '<svg width="16" height="16"')} ${esc(t('Skip This Station for Now'))}</button>`}<button class="btn small ghost" data-x="close">${esc(t('Close'))}</button></div>
    </div>`);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.x === 'close') return el.remove();
      if (b.dataset.run) { el.remove(); runSpec(b.dataset.run); }
      if (b.dataset.skip) { el.remove(); skipStation(l); }
    });
  }
  function skipStation(l) {
    setRec(l, { skipped: true });
    state.lastLine = l.line.id;
    save(); render();
    toast(t('Skipped {name}. It\'s waiting in Practice under "Saved for Later".', { name: tc(l.title) }));
  }

  // ================================================================ practice
  const libRow = (href, glyph, title, sub) => `<a class="lib-row" href="${href}"><span class="g" lang="ja">${glyph}</span><span><b>${esc(title)}</b><small>${esc(sub)}</small></span>${ICON.chev.replace('class="chev"', 'class="chev" style="transform:rotate(-90deg)"')}</a>`;
  function viewPractice() {
    const due = dueCount();
    const learned = learnedCount();
    const later = [...pending().map((p) => ({ ...p, kind: 'skill' })), ...skippedList().map((l) => ({ lesson: l, skill: 'read', kind: 'skipped' }))];
    const grammars = course.lessons.filter((l) => l.grammar);
    const stories = course.lessons.filter((l) => l.story);
    const goal = goalOf();
    const levels = [...NN.exams.LEVELS].sort((a, b) => (a.id === goal.exam ? -1 : b.id === goal.exam ? 1 : 0));
    return `<div class="wrap" style="padding-top:calc(18px + var(--safe-t))">
      <section class="section" style="padding-top:12px"><h1 style="font-size:32px">${esc(t('Practice'))}</h1></section>
      <section class="section" style="padding-top:8px"><div class="card feature" style="--c:var(--accent)">${ART.cat(due ? 'curious' : 'happy')}<div style="flex:1">
        <h2 style="font-size:24px">${esc(!learned ? t('Nothing to Review Yet') : due ? tn(due, '{n} Word Ready', '{n} Words Ready') : t('All Caught Up'))}</h2>
        <p class="muted" style="margin:4px 0 12px">${esc(!learned ? t('Finish your first station and its words will come back here just before you\'d forget them.') : due ? t('Spaced review is the fastest way to make words stick.') : t('Nothing is due. Extra practice on weak words still helps.'))}</p>
        ${learned ? `<button class="btn" data-review="${due ? 'due' : 'weak'}">${esc(due ? t('Start Review') : t('Practise Weakest'))}</button>` : ''}</div></div></section>
      ${later.length ? `<section class="section"><h2 class="h2">${esc(t('Saved for Later'))} <small>${later.length}</small></h2><div class="shelf">${later.map(({ lesson: l, skill, kind }) => `
        <button class="mini" style="--c:${l.line.color}" data-g="${ART.SKILL[skill].glyph}" data-run="${skill}:${l.id}"><span class="k">${esc(kind === 'skipped' ? t('Skipped Station') : t(ART.SKILL[skill].verb))}</span><b>${esc(tc(l.title))}</b><span>${esc(tc(l.line.name))}</span></button>`).join('')}</div></section>` : ''}
      <section class="section"><h2 class="h2">${esc(t('Mock Exams'))}</h2><p class="muted" style="margin:-4px 0 10px">${esc(t('Practice tests in the style of the JLPT. Take any level, any time.'))}</p>
        <div class="shelf">${levels.map((lv) => `<a class="mini" style="--c:${NN.examUI.COLORS[lv.id]}" data-g="${NN.examUI.GLYPH[lv.id]}" href="#exam-${lv.id}"><span class="k">${esc(NN.examUI.badge(lv.id))}</span><b>${lv.id} · ${esc(tc(lv.name))}</b><span>${esc(tn(lv.count, '{n} question', '{n} questions'))}</span></a>`).join('')}</div></section>
      <section class="section"><h2 class="h2">${esc(t('Library'))}</h2><div class="lib">
        ${libRow('#chars', '字', t('Kana & Kanji'), t('Charts with sounds and stroke order. Tap to practise writing.'))}
        ${libRow('#grammar', '文', t('Grammar Notes'), tn(grammars.length, '{n} note', '{n} notes'))}
        ${libRow('#stories', '読', t('Stories'), t('{done} of {total} read', { done: stories.filter(readDone).length, total: stories.length }))}
      </div></section>
      ${footer()}
    </div>`;
  }

  function viewGrammar() {
    const notes = course.lessons.filter((l) => l.grammar);
    return `<div class="wrap" style="padding-top:calc(18px + var(--safe-t))">
      ${subHead(t('Grammar Notes'), t('Every grammar point in the course, in order.'))}
      <section class="section" style="padding-top:8px">${course.stages.map((st) => {
        const list = notes.filter((l) => l.line.stage === st.id);
        return list.length ? `<h2 class="h2">${esc(st.id)} · ${esc(tc(st.name))}</h2>${list.map((l) => `<details class="note-card"><summary><span class="pip" style="background:${l.line.color};color:#fff">${esc(l.line.motif)}</span>${esc(tc(l.grammar.title))}</summary><div class="body"><p>${esc(tc(l.grammar.body))}</p>${l.grammar.examples.map(([j, e]) => `<div class="ex"><button class="speak small" data-say-text="${esc(j)}" aria-label="${esc(t('Play'))}">${ICON.speaker}</button><div><span lang="ja">${esc(j)}</span><div class="muted">${esc(tc(e))}</div></div></div>`).join('')}<p class="muted" style="margin-top:10px;font-size:13px">${esc(tc(l.line.name))} · ${esc(tc(l.title))}</p></div></details>`).join('')}` : '';
      }).join('')}</section>
      ${footer()}
    </div>`;
  }

  function viewStories() {
    const stories = course.lessons.filter((l) => l.story);
    return `<div class="wrap" style="padding-top:calc(18px + var(--safe-t))">
      ${subHead(t('Stories'), t('Short readings with audio and questions. Each opens when you reach its station.'))}
      <section class="section" style="padding-top:8px"><div class="lib">${stories.map((l) => {
        const ok = stationUnlocked(l) || readDone(l);
        return `<button class="lib-row" ${ok ? `data-run="read:${l.id}"` : 'disabled'} style="--c:${l.line.color}"><span class="g" lang="ja">${esc(l.line.motif)}</span><span><b>${esc(tc(l.title))}</b><small>${esc(tc(l.line.name))} · ${esc(readDone(l) ? t('Read') : ok ? t('New Story') : t('Locked'))}</small></span>${ok ? ICON.chev.replace('class="chev"', 'class="chev" style="transform:rotate(-90deg)"') : ICON.lock}</button>`;
      }).join('')}</div></section>
      ${footer()}
    </div>`;
  }

  // ================================================================ characters (writing practice)
  let charTab = 'hiragana';
  function viewChars() {
    const H = 'あいうえお かきくけこ さしすせそ たちつてと なにぬねの はひふへほ まみむめも や_ゆ_よ らりるれろ わ___を ん____';
    const D = 'がぎぐげご ざじずぜぞ だ__でど ばびぶべぼ ぱぴぷぺぽ';
    const C = 'きゃきゅきょ しゃしゅしょ ちゃちゅちょ';
    const kata = charTab === 'katakana';
    const conv = (s) => (kata ? K.toKatakana(s) : s);
    const prefix = kata ? 'k:' : 'h:';
    const cell = (ch) => {
      if (ch === '_') return '<div class="kcell empty"></div>';
      const k = conv(ch);
      const r = state.srs[prefix + k];
      const rom = K.toHiragana(k) === 'を' ? 'wo' : K.toRomaji(k);
      return `<button class="kcell" ${r ? `data-box="${r.box}"` : ''} data-char="${esc(k)}" aria-label="${esc(k)} ${rom}">${state.writeStats[k]?.ok ? '<i class="wdot"></i>' : ''}<b lang="ja">${esc(k)}</b><small>${rom}</small></button>`;
    };
    const grid = (rows, cls = '') => `<div class="kgrid ${cls}">${rows.split(' ').map((r) => (cls === 'combo' ? r.match(/../g) : Array.from(r)).map(cell).join('')).join('')}</div>`;
    let body;
    if (charTab === 'kanji') {
      const kj = Object.values(items).filter((i) => i.type === 'kanji');
      body = `<div class="kgrid wide">${kj.map((i) => { const r = state.srs[i.id]; return `<button class="kcell" ${r ? `data-box="${r.box}"` : ''} data-char="${esc(i.kanji)}" data-item="${esc(i.id)}">${state.writeStats[i.kanji]?.ok ? '<i class="wdot"></i>' : ''}<b lang="ja">${esc(i.kanji)}</b><small>${esc(tc(i.en).split(' / ')[0])}</small></button>`; }).join('')}</div>`;
    } else {
      body = `${grid(H)}<h2 class="h2" style="margin-top:22px">${esc(t('Voiced Sounds'))} <small lang="ja">${kata ? 'ダクオン' : 'だくおん'}</small></h2>${grid(D)}<h2 class="h2" style="margin-top:22px">${esc(t('Combinations'))} <small lang="ja">${kata ? 'ヨウオン' : 'ようおん'}</small></h2>${grid(C, 'combo')}`;
    }
    const tabs = [['hiragana', t('Hiragana')], ['katakana', t('Katakana')], ['kanji', t('Kanji')]];
    return `<div class="wrap" style="padding-top:calc(18px + var(--safe-t))">
      ${subHead(t('Kana & Kanji'), t('Tap any character to hear it, watch its stroke order and practise writing it.'))}
      <section class="section" style="padding-top:8px"><div class="segs" role="group" aria-label="${esc(t('Script'))}">${tabs.map(([k, n]) => `<button data-chartab="${k}" aria-pressed="${charTab === k}">${esc(n)}</button>`).join('')}</div>
      <div class="legend"><span><i></i>${esc(t('New'))}</span><span><i style="background:color-mix(in srgb,var(--sakura) 30%,var(--card))"></i>${esc(t('Learning'))}</span><span><i style="background:color-mix(in srgb,var(--accent) 32%,var(--card))"></i>${esc(t('Familiar'))}</span><span><i style="background:var(--accent)"></i>${esc(t('Known'))}</span><span><i style="background:var(--ok);border-radius:50%"></i>${esc(t('Written'))}</span></div>
      ${body}</section>
      ${footer()}
    </div>`;
  }

  function openChar(ch, itemId) {
    const item = itemId ? items[itemId] : items['h:' + ch] || items['k:' + ch];
    const strokes = (NN.strokes || {})[ch] || null;
    const label = item ? (item.type === 'kanji' ? `${item.jp} (${item.reading}) — ${tc(item.en)}` : item.romaji) : K.toRomaji(ch);
    const el = overlay(`<div style="--c:var(--accent)">
      <div class="sheet-head"><div style="font:600 64px/1 var(--jp)" lang="ja">${esc(ch)}</div><div><h2>${esc(label)}</h2><p class="muted">${esc(strokes ? tn(strokes.length, '{n} stroke. Trace the grey guide in order.', '{n} strokes. Trace the grey guide in order.') : t('A combination of two characters.'))}</p>${item?.note ? `<p class="muted" style="font-size:14px">${esc(tc(item.note))}</p>` : ''}</div></div>
      <div class="write-wrap" style="margin:14px 0"><div id="charpad"></div>
        <div class="pad-tools"><button class="btn small ghost" data-say-text="${esc(item ? spoken(item) : ch)}">${ICON.speaker} ${esc(t('Listen'))}</button><button class="btn small ghost" data-pad="demo">${ICON.replay} ${esc(t('Stroke Order'))}</button><button class="btn small ghost" data-pad="restart">${esc(t('Clear'))}</button></div></div>
      <div class="sheet-foot"><span class="muted" id="padmsg"></span><button class="btn small ghost" data-x="close">${esc(t('Close'))}</button></div></div>`);
    const padHost = el.querySelector('#charpad');
    const cpad = WR.mount(padHost, {
      text: ch, mode: 'trace',
      onDone: (r) => {
        const good = r.misses <= 2;
        Array.from(ch).forEach((c) => { const w = state.writeStats[c] || { ok: 0, miss: 0 }; if (good) w.ok += 1; else w.miss += 1; state.writeStats[c] = w; });
        save();
        el.querySelector('#padmsg').textContent = good ? t('Beautifully written!') + ' きれい！' : t('Done. Try again for a cleaner run.');
        blip(good);
        setTimeout(() => cpad.restart(), 1400);
      },
    });
    say(item || { type: 'kana', reading: ch });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.x === 'close') el.remove();
      if (b.dataset.pad === 'demo') cpad.demo();
      if (b.dataset.pad === 'restart') cpad.restart();
      if (b.dataset.sayText) speech.speak(b.dataset.sayText);
    });
  }

  // ================================================================ me
  function viewMe() {
    const goal = goalOf();
    const prog = goalProgress(goal);
    const stamps = allStamps();
    const have = stamps.filter((s) => state.stamps[s.id]).length;
    return `<div class="wrap" style="padding-top:calc(18px + var(--safe-t))">
      <section class="section" style="padding-top:12px;display:flex;gap:14px;align-items:center">${ART.cat('happy').replace('class="cat ', 'style="width:72px" class="cat ')}<div><h1 style="font-size:32px">${esc(t('Your Journey'))}</h1></div></section>
      <section class="section" style="padding-top:8px"><div class="stats three">
        <div class="stat"><b>${streakNow()}</b><span>${esc(tn(streakNow(), 'Day in a Row', 'Days in a Row'))}</span></div>
        <div class="stat"><b>${learnedCount()}</b><span>${esc(t('Words Learned'))}</span></div>
        <div class="stat"><b>${course.lessons.filter(readDone).length}</b><span>${esc(t('Stations'))}</span></div>
      </div></section>
      <section class="section"><button class="goal-card" data-act="goal" style="--c:${goal.exam ? NN.examUI.COLORS[goal.exam] : 'var(--accent)'}">
        <span class="g" lang="ja">${goal.glyph}</span>
        <span class="gc-main"><small>${esc(t('Your Goal'))}</small><b>${esc(goalName(goal))}</b><span class="goalbar"><i style="width:${prog.pct}%"></i></span><small>${esc(t('{pct}% of the way · {done} of {total} stations', { pct: prog.pct, done: prog.done, total: prog.total }))}</small></span>
        <span class="go-txt">${esc(t('Change'))}</span></button>
        <p class="muted goal-expects"><b>${esc(t('What you\'ll be able to do'))}:</b> ${esc(tc(goal.expects))}</p></section>
      ${NN.account.meSection()}
      <section class="section"><div class="list-links">
        <a href="#stamps">${esc(t('Stamp Book'))} <small>${have}/${stamps.length}</small>${ICON.chev}</a>
        <a href="#settings">${esc(t('Settings'))} <small>${esc(I18N.info().name)}</small>${ICON.chev}</a>
      </div></section>
      ${footer()}
    </div>`;
  }

  function viewStamps() {
    const stamps = allStamps();
    return `<div class="wrap" style="padding-top:calc(18px + var(--safe-t))">
      ${subHead(t('Stamp Book'), t('Japanese stations keep a rubber stamp for travellers to collect. Complete lines and milestones to fill your book.'), 'me')}
      <section class="section" style="padding-top:8px"><div class="stamps">${stamps.map((s) => `<div class="stamp-cell">${ART.stamp(s.glyph, s.sub, s.color, !!state.stamps[s.id])}<div>${esc(s.label)}</div></div>`).join('')}</div></section>
      ${footer()}
    </div>`;
  }

  function viewSettings() {
    const sw = (path, title, sub) => {
      const val = path.split('.').reduce((o, k) => o[k], state.settings);
      return `<label class="setting"><span>${esc(title)}<small>${esc(sub)}</small></span><input type="checkbox" class="switch" data-setting="${path}" ${val ? 'checked' : ''}></label>`;
    };
    const voice = audioOn() ? t('Using {voice}.', { voice: speech.voiceName() }) : speech.available() ? t('Audio is off.') : t('No Japanese voice on this device yet. Add one in your device\'s speech or text-to-speech settings.');
    const missing = LEGAL.missing();
    const row = (act, title, value) => `<button class="setting nav-row" data-act="${act}"><span>${esc(title)}</span><span class="val">${esc(value)}${ICON.chev.replace('class="chev"', 'class="chev" style="transform:rotate(-90deg)"')}</span></button>`;
    return `<div class="wrap" style="padding-top:calc(18px + var(--safe-t))">
      ${subHead(t('Settings'), '', 'me')}
      <section class="section" style="padding-top:8px"><div class="card">
        ${row('lang', t('App Language'), I18N.info().name)}
        ${row('goal', t('Goal'), goalName(goalOf()))}
        <div class="setting"><span>${esc(t('Daily Goal'))}<small>${esc(t('Every lesson moves Kuro\'s train down the line.'))}</small></span></div>
        <div class="segs wrap4" role="group" aria-label="${esc(t('Daily Goal'))}">${GOALS.map((g) => `<button data-goal="${g.km}" aria-pressed="${state.settings.goal === g.km}">${esc(t(g.name))} · ${g.km} km</button>`).join('')}</div>
      </div></section>
      <section class="section"><h2 class="h2">${esc(t('Skills'))}</h2><div class="card">
        ${sw('skills.speak', t('Speaking'), t('Say words and sentences aloud. Turn off to hide speaking practice; it will be waiting if you turn it back on.'))}
        ${sw('skills.write', t('Writing'), t('Trace and write kana and kanji, and compose sentences.'))}
      </div></section>
      <section class="section"><h2 class="h2">${esc(t('Display & Sound'))}</h2><div class="card">
        ${sw('furigana', t('Furigana'), t('Small readings above kanji.'))}
        ${sw('romaji', t('Romaji'), t('Latin-letter readings. Turn off once kana feels comfortable.'))}
        <div class="setting"><span>${esc(t('Day or Night Mode'))}<small>${esc(t('Auto follows the clock and your device.'))}</small></span><div class="segs">${[['', t('Auto')], ['light', t('Day')], ['dark', t('Night')]].map(([v, n]) => `<button data-theme="${v}" aria-pressed="${state.settings.theme === v}">${esc(n)}</button>`).join('')}</div></div>
        ${sw('audio', t('Japanese Audio'), voice)}
        ${sw('sfx', t('Sound Effects'), t('Chimes for right and wrong answers.'))}
        ${sw('haptics', t('Vibration'), t('A light tap on answers (phone app).'))}
        ${PF.canRemind() ? `<div class="setting"><span>${esc(t('Daily Reminder'))}<small>${esc(t('A gentle nudge at the same time each day.'))}</small></span><span class="row"><input type="time" value="${esc(state.settings.reminder.time)}" data-remindtime aria-label="${esc(t('Reminder Time'))}"><input type="checkbox" class="switch" data-setting="reminder.on" ${state.settings.reminder.on ? 'checked' : ''}></span></div>` : ''}
        ${sw('unlockAll', t('Unlock Everything'), t('Open every line and station now.'))}
      </div></section>
      <section class="section"><h2 class="h2">${esc(t('Backup'))}</h2><p class="muted" style="margin-bottom:10px">${esc(NN.account.signedIn() ? t('Your progress syncs to your account automatically. You can also copy a backup by hand.') : t('Progress lives on this device. Copy it to move to another device, then paste it there.'))}</p>
        <textarea id="backup" aria-label="${esc(t('Progress Backup'))}" placeholder="${esc(t('Paste a backup here to restore it.'))}"></textarea>
        <div class="row" style="margin-top:10px"><button class="btn dark small" data-act="export">${esc(t('Copy My Progress'))}</button><button class="btn ghost small" data-act="import">${esc(t('Restore'))}</button></div></section>
      <section class="section"><h2 class="h2">${esc(t('About & Legal'))}</h2>
        ${missing.length ? `<p class="muted" style="margin-bottom:10px"><mark class="todo">Publisher Details Missing</mark> Fill in js/config.js before publishing.</p>` : ''}
        <div class="list-links">${[['privacy', t('Privacy Policy')], ['terms', t('Terms of Use')], ['storage', t('Cookies & Storage')], ['credits', t('Credits & Licences')]].map(([k, n]) => `<button data-legal="${k}">${esc(n)}${ICON.chev}</button>`).join('')}</div>
        <div class="row" style="margin-top:16px"><button class="btn ghost small" data-act="reset">${esc(t('Delete All My Data'))}</button></div></section>
      ${footer()}
    </div>`;
  }

  function renderLegal(doc) {
    const fn = LEGAL[doc];
    if (!fn) return go('home');
    const note = I18N.lang !== 'en' ? `<p class="lang-note">${esc(t('This document is only available in English.'))}</p>` : '';
    $app.innerHTML = `<div class="legal"><button class="btn small ghost" data-act="back">← ${esc(t('Back'))}</button>${note}<div lang="en">${fn()}</div>${LEGAL.missing().length ? '<p class="muted" style="margin-top:30px">Draft: the highlighted details still need filling in (see js/config.js).</p>' : ''}</div>`;
    document.title = t('Legal') + ' · Ekigo';
    window.scrollTo(0, 0);
  }

  // ================================================================ onboarding
  // Welcome → (account) → goal → starting point. Everything else has a sensible default and lives in Settings.
  let onb = { step: 0, target: 'N5', level: 0 };
  function renderOnboarding() {
    const steps = 3;
    const s = onb.step;
    const dots = `<div class="onb-dots">${Array.from({ length: steps }, (_, i) => `<i class="${i === s ? 'on' : ''}"></i>`).join('')}</div>`;
    const choice = (attr, val, pressed, glyph, title, sub) => `<button class="choice" data-onb="${attr}" data-val="${val}" aria-pressed="${pressed}"><span class="g" lang="ja">${glyph}</span><span>${esc(title)}<small>${esc(sub)}</small></span><span class="tick">${ICON.check}</span></button>`;
    let body;
    if (s === 0) {
      body = `<h1>${esc(t('Learn Japanese, one station at a time.'))}</h1><p class="lead">${esc(t('Read it, say it, write it. Short daily lessons from your first あ to the JLPT, with Kuro the station cat.'))}</p>
        <div class="onb-foot"><button class="btn wide" data-onbnext>${esc(t('Get Started'))}</button>${NN.account.available() ? `<button class="btn ghost wide" data-acct="go" data-to="login">${esc(t('I Already Have an Account'))}</button>` : ''}
        <button class="link lang-switch" data-act="lang">${esc(I18N.info().name)} · ${esc(t('Change Language'))}</button></div>`;
    } else if (s === 1) {
      body = `${dots}<h1>${esc(t('What should Ekigo prepare you for?'))}</h1><p class="lead">${esc(t('Your path, lessons and mock exams follow your goal. You can change it any time.'))}</p>
        ${goalChoices(onb.target, 'onbgoal')}
        <div class="onb-foot"><button class="btn wide" data-onbnext>${esc(t('Continue'))}</button></div>`;
    } else {
      const g = goalById(onb.target);
      body = `${dots}<h1>${esc(t('Where should we start?'))}</h1><p class="lead">${esc(t('Already know some? Take a short test and skip ahead.'))}</p><div class="choices">
        ${choice('level', 0, onb.level === 0, 'あ', t('I\'m brand new'), t('Start from the very first character.'))}
        ${choice('level', 1, onb.level === 1, 'か', t('I can read hiragana'), t('Take the hiragana test first.'))}
        ${choice('level', 2, onb.level === 2, 'カ', t('I can read hiragana and katakana'), t('Take a skip-ahead test for both scripts.'))}
        </div>
        ${g.exam && g.exam !== 'N5' ? `<p class="muted" style="margin-top:12px">${esc(t('Already past the basics? Every stage opens when you pass the mock exam before it, so you can test your way forward.'))}</p>` : ''}
        <div class="onb-foot"><button class="btn wide" data-onbdone>${esc(t('Start Learning'))}</button>
        ${NN.account.required() ? '' : `<p class="consent">${th('By continuing you agree to the {terms} and confirm you\'ve read the {privacy}.', { terms: `<a href="#legal-terms" data-peek="terms">${esc(t('Terms of Use'))}</a>`, privacy: `<a href="#legal-privacy" data-peek="privacy">${esc(t('Privacy Policy'))}</a>` })}</p>`}</div>`;
    }
    $app.innerHTML = `<div class="onb"><div class="onb-art">${ART.hero(sceneTod())}${ART.cat(s === 0 ? 'happy' : s === steps - 1 ? 'cheer' : 'curious')}</div><div class="onb-body">${body}</div></div>`;
    ART.fitAll();
    window.scrollTo(0, 0);
  }
  function finishOnboarding() {
    state.settings.target = onb.target;
    state.settings.lang = I18N.lang;
    state.placementQueue = onb.level === 2 ? ['H', 'K'] : onb.level === 1 ? ['H'] : [];
    state.accepted = { at: new Date().toISOString(), terms: CFG.effectiveDate };
    state.onboarded = true;
    save();
    go('home');
  }

  // ================================================================ sessions
  let session = null;
  const ctx = () => ({ known: new Set(Object.keys(state.srs).filter((id) => items[id])), audio: state.settings.audio && speech.available(), srs: state.srs, lang: I18N.lang });

  function runSpec(spec) {
    const [skill, id] = spec.split(':');
    const l = lessonById(id);
    if (!l) return;
    if (!stationUnlocked(l) && !cleared(l)) return toast(t('This station isn\'t open yet.'));
    state.lastLine = l.line.id;
    if (skill === 'read') return begin({ kind: 'read', lesson: l, color: l.line.color, queue: EX.forLesson(l, ctx()) });
    if (skill === 'speak') return begin({ kind: 'speak', lesson: l, color: l.line.color, queue: EX.forSpeak(l) });
    if (skill === 'write') {
      const q = EX.forWrite(l, NN.strokes);
      if (!q.length) return toast(t('Nothing to write in this station.'));
      return begin({ kind: 'write', lesson: l, color: l.line.color, queue: q });
    }
  }
  function startReview(mode) {
    let ids = SRS.dueIds(state.srs).filter((id) => items[id]);
    if (mode !== 'due' || !ids.length) ids = SRS.weakestIds(state.srs, 14).filter((id) => items[id]);
    ids = ids.slice(0, 14);
    if (!ids.length) return;
    begin({ kind: 'review', color: '#2d3d7a', queue: EX.forReview(ids, ctx()) });
  }
  function startTestOut(lineId) {
    const line = lineById(lineId);
    begin({ kind: 'testout', line, color: line.color, queue: EX.forTestOut(line, ctx()) });
  }
  function begin(s) {
    if (!s.queue.length) return toast(t('Nothing to practise here yet.'));
    closeOverlay();
    session = { ...s, i: 0, first: new Map(), misses: new Map(), mistakes: 0, start: Date.now(), answered: false, result: null, sel: null };
    resetSel();
    renderExercise();
    window.scrollTo(0, 0);
  }
  const cur = () => session.queue[session.i];
  function resetSel() {
    const ex = cur();
    session.answered = false; session.result = null; session.extra = null;
    session.sel = { build: [], type: '', compose: '', match: { left: null, right: null, done: [], wrong: [] }, speak: { status: 'idle', heard: [], score: 0, tries: 0, self: !speech.canListen() } }[ex.kind] ?? null;
  }
  function quit() {
    confirmBox({ title: t('Leave this session?'), body: t('Your answers so far in this session won\'t be saved.'), ok: t('Leave'), cancel: t('Keep Going'), danger: true, run: () => { speech.stop(); session = null; render(); } });
  }

  // ---------------------------------------------------------------- exercise rendering
  const skillOfSession = () => ({ read: 'read', review: 'read', testout: 'read', speak: 'speak', write: 'write' }[session.kind]);
  function renderExercise() {
    const ex = cur();
    const pct = (session.i / session.queue.length) * 100;
    const tag = { review: '復習 ' + t('Review'), testout: '試 ' + t('Test'), read: session.lesson?.story ? '読 ' + t('Story') : '読 ' + t('Read'), speak: '話 ' + t('Speak'), write: '書 ' + t('Write') }[session.kind];
    $app.innerHTML = `<div class="lesson" style="--c:${session.color}">
      <div class="lesson-top"><button class="icon-btn" data-act="quit" aria-label="${esc(t('Leave'))}">${ICON.close}</button>
        <div class="rail" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="${esc(t('Progress'))}"><div class="rail-fill" style="width:${pct}%"></div><span style="position:absolute;inset:0">${train(session.color).replace('class="train"', `class="train" style="left:${Math.max(pct, 5)}%"`)}</span></div>
        <span class="skill-tag">${esc(tag)}</span></div>
      <main class="stage" id="stage">${body(ex)}</main>
      <footer class="actionbar" id="bar">${foot(ex)}</footer>
    </div>`;
    document.title = (session.lesson ? tc(session.lesson.title) : t('Practice')) + ' · Ekigo';
    afterRender(ex);
  }
  function afterRender(ex) {
    if (ex.kind === 'intro' || (ex.kind === 'choice' && ex.mode === 'listen') || (ex.kind === 'build' && ex.mode === 'listen') || ex.kind === 'speak') setTimeout(() => say(ex.item), 280);
    if (ex.kind === 'type' || ex.kind === 'compose') setTimeout(() => document.getElementById('typed')?.focus(), 60);
    if (ex.kind === 'write') mountWrite(ex);
  }
  function rerenderStage() { $app.querySelector('#stage').innerHTML = body(cur()); }
  function rerenderBar(cls = '') { const bar = $app.querySelector('#bar'); bar.className = 'actionbar ' + cls; bar.innerHTML = foot(cur()); }

  const speakBtns = (item, size = '') => `<div class="speak-row"><button class="speak ${size}" data-say="${esc(item.id)}" aria-label="${esc(t('Play Audio'))}">${ICON.speaker}</button>${size === 'huge' || size === 'big' ? `<button class="speak small" data-say-slow="${esc(item.id)}" aria-label="${esc(t('Play Slowly'))}">${ICON.slow}</button>` : ''}</div>`;

  function body(ex) {
    const it = ex.item;
    switch (ex.kind) {
      case 'grammar': {
        const g = ex.grammar;
        return `<div class="grammar-card"><header class="seigaiha" style="--c:${session.color}"><small>${esc(t('Grammar Note'))}</small><h2>${esc(tc(g.title))}</h2></header><div class="body"><p>${esc(tc(g.body))}</p>${g.examples.map(([j, e]) => `<div class="ex"><button class="speak small" data-say-text="${esc(j)}" aria-label="${esc(t('Play'))}">${ICON.speaker}</button><div><span lang="ja">${esc(j)}</span><div class="muted">${esc(tc(e))}</div></div></div>`).join('')}</div></div>`;
      }
      case 'intro': {
        const note = it.note ? tc(it.note) : it.type === 'kana' ? t('Sounds like “{sound}”.', { sound: it.romaji }) : '';
        const head = { kana: t('New Character'), word: t('New Word'), kanji: t('New Kanji'), sentence: t('New Sentence') }[it.type];
        return `<div class="prompt">${esc(head)}</div><div class="focus ${it.type === 'kana' ? 'kana' : ''}">
          ${it.type === 'kanji' ? `<span class="kicker-chip">${esc(t('Kanji'))} ${esc(it.kanji)}</span>` : ''}
          ${jp(it, { romaji: false })}<div class="rom">${esc(romText(it))}</div>
          ${it.type !== 'kana' ? `<div class="en">${esc(tc(it.en))}</div>` : ''}
          ${note ? `<p class="note">${esc(note)}</p>` : ''}
          ${audioOn() ? speakBtns(it, 'big') : ''}</div>`;
      }
      case 'choice': return choiceBody(ex);
      case 'match': return matchBody(ex);
      case 'type': {
        const reading = ex.mode === 'reading';
        const howRead = { kana: t('How do you read this character?'), word: t('How do you read this word?'), kanji: t('How do you read this kanji?'), sentence: t('How do you read this sentence?') }[it.type];
        return `<div class="prompt">${reading ? esc(howRead) : th('Type {meaning} in Japanese.', { meaning: `<q>${esc(stop(tc(it.en), ''))}</q>` })}</div>
          ${reading ? `<div class="focus ${it.type === 'kana' ? 'kana' : ''}">${jp(it, { romaji: false, furigana: false })}</div>` : ''}
          <div class="type-box"><input id="typed" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="${esc(t('Type in romaji or kana.'))}" aria-label="${esc(t('Your Answer'))}" value="${esc(session.sel)}" ${session.answered ? 'disabled' : ''}>
          <div class="preview" id="preview" lang="ja" aria-live="polite">${esc(K.typedToKana(session.sel))}</div></div>`;
      }
      case 'compose': return `<div class="prompt">${esc(t('Type this sentence in Japanese.'))}</div><div class="focus"><div class="en">${esc(tc(it.en))}</div>${it.note ? `<p class="note">${esc(tc(it.note))}</p>` : ''}</div>
          <div class="type-box"><input id="typed" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="${esc(t('Type in romaji or kana, e.g. watashi wa…'))}" aria-label="${esc(t('Your Sentence'))}" value="${esc(session.sel)}" ${session.answered ? 'disabled' : ''}>
          <div class="preview" id="preview" lang="ja" aria-live="polite">${esc(K.typedToKana(session.sel))}</div></div>`;
      case 'build': return buildBody(ex);
      case 'story': return storyBody(ex);
      case 'quiz': return `<div class="prompt">${esc(tc(ex.question))}</div><div class="options one">${ex.options.map((o, i) => {
        let cls = '';
        if (session.answered) { if (o === ex.answer) cls = 'right'; else if (o === session.sel) cls = 'wrong'; }
        return `<button class="opt ${cls}" data-quiz="${i}" aria-pressed="${session.sel === o}" ${session.answered ? 'disabled' : ''}><span class="k">${i + 1}</span><span>${esc(tc(o))}</span></button>`;
      }).join('')}</div>`;
      case 'speak': return speakBody(ex);
      case 'write': return writeBody(ex);
    }
    return '';
  }

  function choiceBody(ex) {
    const it = ex.item;
    const fur = !it.kanjiFocus && state.settings.furigana;
    let prompt, focus = '';
    if (ex.mode === 'read') {
      prompt = esc(it.type === 'kana' ? t('Which sound is this?') : t('What does this mean?'));
      focus = `<div class="focus ${it.type === 'kana' ? 'kana' : ''}">${jp(it, { romaji: it.type !== 'kana' && !it.kanjiFocus && state.settings.romaji, furigana: fur, punct: true })}${it.type !== 'kana' && audioOn() ? speakBtns(it, 'small') : ''}</div>`;
    } else if (ex.mode === 'recall') {
      prompt = th('Which is {meaning}?', { meaning: `<q>${esc(meaning(it))}</q>` });
    } else {
      prompt = esc(t('Which one did you hear?'));
      focus = `<div class="focus">${speakBtns(it, 'huge')}</div>`;
    }
    const kanaFace = it.type === 'kana' && ex.mode !== 'read';
    const face = (o) => (ex.mode === 'read' ? `<span>${esc(meaning(o))}</span>` : jp(o, { romaji: o.type !== 'kana' && ex.mode === 'recall' && state.settings.romaji && !o.kanjiFocus, furigana: ex.mode === 'recall' && !o.kanjiFocus && state.settings.furigana, punct: true }));
    const opts = ex.options.map((id, i) => {
      let cls = '';
      if (session.answered) { if (id === it.id) cls = 'right'; else if (id === session.sel) cls = 'wrong'; }
      return `<button class="opt ${kanaFace ? 'kana' : ''} ${cls}" data-opt="${esc(id)}" aria-pressed="${session.sel === id}" ${session.answered ? 'disabled' : ''}><span class="k">${i + 1}</span>${face(items[id])}</button>`;
    }).join('');
    return `<div class="prompt">${prompt}</div>${focus}<div class="options ${it.type === 'sentence' ? 'one' : ''} ${it.type === 'kana' ? 'kana-opts' : ''}">${opts}</div>`;
  }

  function matchBody(ex) {
    const s = session.sel;
    const btn = (side, id) => {
      const o = items[id];
      const face = side === 'left' ? jp(o, { romaji: false, furigana: !o.kanjiFocus && state.settings.furigana }) : `<span>${esc(meaning(o))}</span>`;
      return `<button class="opt ${o.type === 'kana' && side === 'left' ? 'kana' : ''} ${s.done.includes(id) ? 'gone' : ''}" data-match="${side}" data-id="${esc(id)}" aria-pressed="${s[side] === id}" ${s.done.includes(id) ? 'disabled' : ''}>${face}</button>`;
    };
    return `<div class="prompt">${esc(t('Connect each pair.'))}</div><div class="match"><div class="col">${ex.left.map((id) => btn('left', id)).join('')}</div><div class="col">${ex.right.map((id) => btn('right', id)).join('')}</div></div>`;
  }

  const tileFace = (ex, t) => (ex.mode === 'en' ? `<span>${esc(t.text)}</span>` : `<span class="jp" lang="ja">${ruby(t.jp, t.reading, state.settings.furigana)}</span>${state.settings.romaji ? `<span class="rom">${esc(t.romaji)}</span>` : ''}`);
  function buildBody(ex) {
    const it = ex.item;
    const prompt = esc({ en: t('What does this sentence mean?'), jp: t('Build this in Japanese.'), listen: t('Build the sentence you hear.') }[ex.mode]);
    const focus = ex.mode === 'en' ? `<div class="focus">${jp(it)}${audioOn() ? speakBtns(it, 'small') : ''}</div>`
      : ex.mode === 'jp' ? `<div class="focus"><div class="en">${esc(tc(it.en))}</div></div>` : `<div class="focus">${speakBtns(it, 'huge')}</div>`;
    const chosen = session.sel.map((ti) => `<button class="tok" data-unpick="${ti}" ${session.answered ? 'disabled' : ''}>${tileFace(ex, ex.tiles[ti])}</button>`).join('');
    const bank = ex.tiles.map((t, ti) => `<button class="tok ${session.sel.includes(ti) ? 'used' : ''}" data-pick="${ti}" ${session.answered ? 'disabled' : ''}>${tileFace(ex, t)}</button>`).join('');
    return `<div class="prompt">${prompt}</div>${focus}<div class="answer-area" aria-label="${esc(t('Your Answer'))}">${chosen}</div><div class="bank">${bank}</div>`;
  }

  let showTr = false;
  function storyBody(ex) {
    const l = ex.lesson;
    const lines = l.lines.map((id) => items[id]);
    const dialogue = lines.some((s) => s.speaker);
    return `<div class="story ${showTr ? 'show-tr' : ''}" style="--c:${session.color}"><div class="row" style="justify-content:space-between"><h2>${esc(tc(l.title))}</h2>
        <div class="row">${audioOn() ? `<button class="btn small" data-act="playall">${ICON.speaker} ${esc(t('Play All'))}</button>` : ''}<button class="btn small ghost" data-act="tr">${esc(showTr ? t('Hide Translation') : t('Show Translation'))}</button></div></div>
      <p class="muted" style="font-size:14px">${esc(t('Tap a line to hear it. Read it through, then answer the questions.'))}</p>
      ${lines.map((s) => `<div class="sline ${s.speaker || 'A'}">${dialogue ? `<span class="who">${esc(s.speaker || '')}</span>` : ''}<button class="bubble" data-say="${esc(s.id)}">${jp(s, { punct: true })}<span class="tr">${esc(tc(s.en))}</span></button></div>`).join('')}
    </div>`;
  }

  function speakBody(ex) {
    const it = ex.item;
    const sp = session.sel;
    let zone;
    if (sp.self) {
      const canRec = typeof MediaRecorder !== 'undefined' && navigator.mediaDevices;
      zone = `<div class="mic-zone"><p class="muted" style="text-align:center">${esc(canRec ? t('Listen, then say it aloud. Record yourself to compare.') : t('Listen, then say it aloud.'))}</p>
        <div class="row" style="justify-content:center">${audioOn() ? `<button class="btn ghost small" data-say="${esc(it.id)}">${ICON.speaker} ${esc(t('Listen'))}</button>` : ''}${canRec ? `<button class="btn ghost small" data-act="record">${session.extra?.rec ? '■ ' + esc(t('Stop')) : ICON.mic + ' ' + esc(t('Record Me'))}</button>${session.extra?.url ? `<button class="btn ghost small" data-act="playme">▶ ${esc(t('Play Me'))}</button>` : ''}` : ''}</div></div>`;
    } else {
      const meter = sp.status === 'done' ? `<div class="meter"><i style="width:${Math.round(sp.score * 100)}%"></i></div><div class="heard">${sp.heard.length ? th('We heard: {text}', { text: `<span lang="ja">${esc(sp.heard[0])}</span>` }) : esc(t('We didn\'t catch that.'))}</div>` : '';
      zone = `<div class="mic-zone"><button class="mic ${sp.status === 'listening' ? 'listening' : ''}" data-act="mic" aria-label="${esc(sp.status === 'listening' ? t('Listening') : t('Tap and Speak'))}" ${session.answered ? 'disabled' : ''}>${ICON.mic}</button>
        <div class="muted" style="font-weight:800">${esc(sp.status === 'listening' ? t('Listening… speak now.') : sp.status === 'done' && !session.answered ? t('Close! Tap to try again.') : session.answered ? '' : t('Tap the microphone and speak.'))}</div>${meter}</div>`;
    }
    return `<div class="prompt">${esc(t('Say this aloud.'))}</div><div class="focus">${jp(it)}<div class="en">${esc(tc(it.en))}</div>${audioOn() ? speakBtns(it, 'big') : ''}</div>${zone}`;
  }

  function writeBody(ex) {
    const it = ex.item;
    const q = (x) => `<q>${esc(x)}</q>`;
    const rd = `<span lang="ja">(${esc(it.reading)})</span>`;
    const prompt = ex.mode === 'trace'
      ? (it.type === 'kana' ? th('Trace {char} ({sound}).', { char: q(it.jp), sound: esc(it.romaji) }) : th('Trace {text} ({meaning}).', { text: q(ex.text), meaning: esc(stop(tc(it.en), '')) }))
      : (it.type === 'kana' ? (it.script === 'katakana' ? th('Write the katakana for {sound}.', { sound: q(it.romaji) }) : th('Write the hiragana for {sound}.', { sound: q(it.romaji) })) : it.type === 'kanji' ? th('Write the kanji for {meaning} {reading}.', { meaning: q(tc(it.en)), reading: rd }) : th('Write {meaning} {reading}.', { meaning: q(stop(tc(it.en), '')), reading: rd }));
    return `<div class="prompt">${prompt}</div><div class="write-wrap"><div id="padhost"></div>
      <div class="pad-tools"><button class="btn small ghost" data-pad="demo">${ICON.replay} ${esc(t('Stroke Order'))}</button><button class="btn small ghost" data-pad="hint">${ICON.hint} ${esc(t('Hint'))}</button><button class="btn small ghost" data-pad="restart">${esc(t('Clear'))}</button></div></div>`;
  }
  let pad = null;
  function mountWrite(ex) {
    const host = document.getElementById('padhost');
    if (!host) return;
    pad = WR.mount(host, {
      text: ex.text, mode: ex.mode,
      onStroke: (ok) => { if (!ok && state.settings.haptics) PF.haptic('bad'); },
      onDone: (r) => {
        if (session?.answered) return;
        const ok = r.misses <= Math.max(1, Math.floor(r.total / 3));
        Array.from(ex.text).forEach((c) => { const w = state.writeStats[c] || { ok: 0, miss: 0 }; if (ok) w.ok += 1; else w.miss += 1; state.writeStats[c] = w; });
        record(ex.item.id, ok);
        session.extra = { writeMisses: r.misses };
        finishExercise(ok, { keepStage: true });
      },
    });
  }

  function canCheck(ex) {
    switch (ex.kind) {
      case 'choice': case 'quiz': return session.sel != null;
      case 'type': case 'compose': return session.sel.trim().length > 0;
      case 'build': return session.sel.length > 0;
      default: return true;
    }
  }

  function foot(ex) {
    if (!session.answered) {
      const b = (act, text, cls = '') => `<button class="btn ${cls}" data-act="${act}">${esc(text)}</button>`;
      if (ex.kind === 'intro' || ex.kind === 'grammar') return `<div class="inner">${b('next', ex.kind === 'grammar' ? t('Got It') : t('Continue'))}</div>`;
      if (ex.kind === 'story') return `<div class="inner">${b('next', t('I\'ve Read It'))}</div>`;
      if (ex.kind === 'match') return `<div class="inner"><span class="muted" style="flex:1;font-weight:700">${esc(t('Pick one from each side.'))}</span>${b('skip-ex', t('Skip'), 'ghost small')}</div>`;
      if (ex.kind === 'speak') return `<div class="inner">${session.sel.self ? b('skip-ex', t('Skip'), 'ghost') + b('said', t('I Said It')) : b('skip-ex', t('Skip Speaking for Now'), 'ghost') + (session.sel.tries >= 2 ? b('said', t('Continue')) : '')}</div>`;
      if (ex.kind === 'write') return `<div class="inner">${b('skip-ex', t('Skip This One'), 'ghost')}</div>`;
      return `<div class="inner">${ex.kind === 'type' || ex.kind === 'compose' ? b('dunno', t('I Don\'t Know'), 'ghost') : ''}<button class="btn" data-act="check" ${canCheck(ex) ? '' : 'disabled'}>${esc(t('Check'))}</button></div>`;
    }
    const ok = session.result;
    const praise = [t('Right on schedule!'), t('Spot on!'), 'すごい！', t('All aboard!'), 'いいね！', t('Clean run!'), 'よし！'];
    const it = ex.item;
    let ans = '';
    if (ex.kind === 'match') ans = esc(ok ? t('All pairs matched.') : t('Matched with a few slips. They\'ll come back in reviews.'));
    else if (ex.kind === 'quiz') ans = esc(tc(ex.answer));
    else if (ex.kind === 'write') ans = esc(ok ? (session.extra?.writeMisses ? tn(session.extra.writeMisses, 'Clean strokes ({n} retry).', 'Clean strokes ({n} retries).') : t('Clean strokes.')) : t('Finished, but some strokes needed help. Try it again from the station any time.'));
    else if (ex.kind === 'speak') ans = esc(session.sel.self ? t('Keep practising out loud. It builds confidence.') : ok ? t('Pronunciation match {n}%.', { n: Math.round(session.sel.score * 100) }) : t('Keep practising this one.'));
    else if (it.type === 'sentence') ans = `<div>${jp(it, { romaji: false })}<span class="rom">${esc(romText(it))}</span></div><div>${esc(tc(it.en))}</div>`;
    else if (it.type === 'kana') ans = `<span class="jp" lang="ja">${esc(it.jp)}</span><span class="rom">${esc(it.romaji)}</span>`;
    else ans = `<span class="jp" lang="ja">${ruby(it.jp, it.reading, true)}</span><span class="rom">${esc(it.romaji)}</span> = ${esc(tc(it.en))}`;
    const note = !ok && it && it.note ? `<div class="note" style="margin:4px 0 0">${esc(tc(it.note))}</div>` : '';
    return `<div class="inner"><div class="fb"><span class="hanko" aria-hidden="true">${ok ? '◯' : '✕'}</span><div><h3>${esc(ok ? praise[Math.floor(Math.random() * praise.length)] : ex.kind === 'speak' || ex.kind === 'write' ? t('Keep Going') : t('Not Quite'))}</h3><div class="ans">${ok || ex.kind === 'speak' || ex.kind === 'write' || ex.kind === 'match' ? '' : esc(t('Answer:')) + ' '}${ans}</div>${note}</div></div>
      <button class="btn ${ok ? 'ok' : 'bad'}" data-act="next">${esc(t('Continue'))}</button></div>`;
  }

  // ---------------------------------------------------------------- answering
  function record(id, ok) { if (id && !session.first.has(id)) session.first.set(id, ok); }

  function check(giveUp = false) {
    const ex = cur();
    if (session.answered) return;
    let ok = false;
    if (ex.kind === 'choice') ok = session.sel === ex.item.id;
    else if (ex.kind === 'type') ok = !giveUp && EX.checkTyped(ex, session.sel);
    else if (ex.kind === 'compose') ok = !giveUp && EX.checkCompose(ex.item, session.sel);
    else if (ex.kind === 'build') ok = EX.checkBuild(ex, session.sel.map((i) => ex.tiles[i]));
    else if (ex.kind === 'quiz') ok = session.sel === ex.answer;
    if (ex.item) record(ex.item.id, ok);
    else session.first.set('q:' + session.i, ok);
    finishExercise(ok);
    if (ok && ex.item) say(ex.item);
  }

  function finishExercise(ok, { keepStage = false } = {}) {
    const ex = cur();
    session.answered = true;
    session.result = ok;
    if (!ok) {
      session.mistakes += 1;
      const id = ex.item?.id;
      const n = session.misses.get(id) || 0;
      if (id && ['choice', 'build', 'type'].includes(ex.kind) && session.kind !== 'testout' && n < 2) {
        session.misses.set(id, n + 1);
        session.queue.push(EX.regenerate(ex, ctx()));
      }
    }
    blip(ok);
    if (!keepStage) rerenderStage();
    rerenderBar(ok ? 'ok' : 'bad');
    $app.querySelector('#bar [data-act=next]')?.focus({ preventScroll: true });
  }

  function next() {
    speech.stop();
    if (session.extra?.url) URL.revokeObjectURL(session.extra.url);
    session.i += 1;
    if (session.i >= session.queue.length) return finishSession();
    resetSel();
    renderExercise();
  }

  function onMatch(side, id) {
    const s = session.sel;
    const ex = cur();
    s[side] = s[side] === id ? null : id;
    if (s.left && s.right) {
      const a = s.left, b = s.right;
      s.left = s.right = null;
      if (a === b) {
        s.done.push(a);
        if (!s.wrong.includes(a)) record(a, true);
        say(items[a]);
        if (state.settings.haptics) PF.haptic('ok');
      } else {
        [a, b].forEach((x) => { if (!s.wrong.includes(x)) s.wrong.push(x); record(x, false); });
        session.mistakes += 1;
        blip(false);
        rerenderStage();
        $app.querySelectorAll(`[data-match="left"][data-id="${CSS.escape(a)}"], [data-match="right"][data-id="${CSS.escape(b)}"]`).forEach((el) => el.classList.add('shake'));
        return;
      }
    }
    rerenderStage();
    if (s.done.length === ex.items.length) {
      session.answered = true;
      session.result = s.wrong.length === 0;
      blip(true);
      rerenderBar(session.result ? 'ok' : 'bad');
    }
  }

  async function doListen() {
    const sp = session.sel;
    if (sp.status === 'listening') { speech.stopListening(); return; }
    speech.stop();
    sp.status = 'listening';
    rerenderStage();
    try {
      const heard = await speech.listen();
      if (!session || cur().kind !== 'speak') return;
      sp.heard = heard; sp.tries += 1;
      sp.score = EX.speechScore(cur().item, heard);
      sp.status = 'done';
      if (sp.score >= 0.6) { record(cur().item.id, true); finishExercise(true); return; }
      blip(false);
      rerenderStage(); rerenderBar();
    } catch (e) {
      if (!session) return;
      sp.status = 'idle'; sp.self = true;
      toast(e.message === 'permission' || /not-allowed|denied/i.test(e.message) ? t('Microphone access was refused, so you\'ll check yourself instead.') : t('Speech recognition isn\'t available here, so you\'ll check yourself.'));
      rerenderStage(); rerenderBar();
    }
  }

  async function toggleRecord() {
    session.extra = session.extra || {};
    const x = session.extra;
    if (x.rec) { x.rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      const r = new MediaRecorder(stream);
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (x.url) URL.revokeObjectURL(x.url);
        x.url = URL.createObjectURL(new Blob(chunks, { type: r.mimeType }));
        x.rec = null;
        rerenderStage();
        new Audio(x.url).play().catch(() => {});
      };
      x.rec = r; r.start();
      setTimeout(() => { if (x.rec === r) r.stop(); }, 8000);
      rerenderStage();
    } catch (e) { toast(t('Recording isn\'t available here.')); }
  }

  async function playAll() {
    const ex = cur();
    for (const id of ex.lesson.lines) {
      if (!session || cur() !== ex) return;
      const el = $app.querySelector(`[data-say="${CSS.escape(id)}"]`);
      el?.classList.add('playing');
      await say(items[id]);
      el?.classList.remove('playing');
    }
  }

  // ---------------------------------------------------------------- finishing
  function finishSession() {
    const s = session;
    const now = Date.now();
    const total = s.first.size || 1;
    const right = [...s.first.values()].filter(Boolean).length;
    const acc = Math.round((right / total) * 100);
    let xp = 0, title = t('Station reached!'), sub = '', headline = '', nextBtn = '';
    const prevGoal = todayXP() >= state.settings.goal;

    if (s.kind === 'read') {
      const l = s.lesson;
      const fresh = new Set(l.items.filter((id) => !state.srs[id]));
      l.items.forEach((id) => SRS.learn(state.srs, id, now));
      s.first.forEach((ok, id) => { if (state.srs[id] && !fresh.has(id)) SRS.grade(state.srs, id, ok, now); });
      const first = !readDone(l);
      const r = rec(l).read || { times: 0, best: 0 };
      setRec(l, { read: { times: r.times + 1, best: Math.max(r.best, acc), at: now }, skipped: false });
      xp = l.story ? (first ? 12 : 6) : (first ? 10 : 5) + (s.mistakes === 0 ? 5 : 0);
      title = l.story ? t('Story finished!') : first ? t('Station reached!') : t('Station revisited!');
      const nextSkill = l.skills.find((k) => k !== 'read' && skillOn(k) && !skillDone(l, k));
      const following = nextLesson();
      if (nextSkill) nextBtn = `<button class="btn" data-run="${nextSkill}:${l.id}">${esc(t(ART.SKILL[nextSkill].verb))}</button>`;
      if (following) nextBtn += `<button class="btn ${nextSkill ? 'ghost' : ''}" data-run="read:${following.id}">${esc(t('Next: {name}', { name: tc(following.title) }))}</button>`;
      headline = `<div class="route">${roundel(l)}<div><b>${esc(tc(l.title))}</b><span class="sub">${esc(tc(l.line.name))}</span></div></div>`;
    } else if (s.kind === 'review') {
      s.first.forEach((ok, id) => SRS.grade(state.srs, id, ok, now));
      xp = Math.max(1, right);
      title = t('Review complete!');
      headline = `<div><b>${esc(t('Review'))}</b><span class="sub">${esc(tn(total, '{n} Word Refreshed', '{n} Words Refreshed'))}</span></div>`;
    } else if ((s.kind === 'speak' || s.kind === 'write') && s.first.size === 0) {
      title = t('Saved for Later');
      sub = t('You skipped everything, so this practice is still waiting for you in Practice under "Saved for Later".');
      headline = `<div class="route">${roundel(s.lesson)}<div><b>${esc(tc(s.lesson.title))}</b><span class="sub">${esc(tc(s.lesson.line.name))}</span></div></div>`;
    } else if (s.kind === 'speak' || s.kind === 'write') {
      const l = s.lesson;
      const r = rec(l)[s.kind] || { times: 0, best: 0 };
      setRec(l, { [s.kind]: { times: r.times + 1, best: Math.max(r.best, acc), at: now } });
      xp = r.times ? 4 : 8;
      title = s.kind === 'speak' ? t('Well spoken!') : t('Beautifully written!');
      headline = `<div class="route">${roundel(l)}<div><b>${esc(tc(l.title))}</b><span class="sub">${s.kind === 'speak' ? '話 ' + esc(t('Speaking')) : '書 ' + esc(t('Writing'))} · ${esc(tc(l.line.name))}</span></div></div>`;
      const other = l.skills.find((k) => k !== 'read' && k !== s.kind && skillOn(k) && !skillDone(l, k));
      if (other) nextBtn = `<button class="btn" data-run="${other}:${l.id}">${esc(t(ART.SKILL[other].verb))}</button>`;
      const following = nextLesson();
      if (following) nextBtn += `<button class="btn ${other ? 'ghost' : ''}" data-run="read:${following.id}">${esc(t('Next: {name}', { name: tc(following.title) }))}</button>`;
    } else if (s.kind === 'testout') {
      const pass = right >= Math.ceil(total * 0.8);
      const line = s.line;
      if (pass) {
        state.testedOut[line.id] = true;
        line.lessons.forEach((l) => {
          l.items.forEach((id) => { SRS.learn(state.srs, id, now); state.srs[id].box = Math.max(state.srs[id].box, 2); });
          if (!readDone(l)) setRec(l, { read: { times: 0, best: acc, at: now, tested: true }, skipped: false });
        });
        xp = 20; title = t('Test passed!'); sub = t('{line} is complete. On to the next line!', { line: tc(line.name) });
      } else {
        xp = 3; title = t('Not This Time'); sub = t('You got {right} of {total}. Ride the {line} from the start; you\'ll fly through it.', { right, total, line: tc(line.name) });
      }
      state.placementQueue = pass ? state.placementQueue.filter((id) => id !== line.id) : [];
      headline = `<div class="route"><span class="emblem seigaiha" style="--c:${line.color}"><span>${esc(line.motif)}</span></span><div><b>${esc(t('Skip-Ahead Test: {line}', { line: tc(line.name) }))}</b><span class="sub">${esc(t('{right}/{total} correct · pass mark 80%', { right, total }))}</span></div></div>`;
      if (pass && state.placementQueue.length) nextBtn = `<button class="btn" data-testout="${state.placementQueue[0]}">${esc(t('Next Test: {line}', { line: tc(lineById(state.placementQueue[0]).name) }))}</button>`;
    }
    addXP(xp);
    const stamps = awardStamps();
    save();
    const goalHit = !prevGoal && todayXP() >= state.settings.goal;
    const secs = Math.round((now - s.start) / 1000);
    session = null;
    $app.innerHTML = `<div class="done-screen"><canvas aria-hidden="true"></canvas>
      ${ART.cat(s.mistakes === 0 ? 'cheer' : 'happy')}
      <div><h1>${esc(title)}</h1><p style="margin-top:6px">${esc(sub || (s.mistakes === 0 ? t('A perfect run. Kuro the station cat approves.') : t('Anything you missed will come back in reviews until it sticks.')))}</p></div>
      ${goalHit ? `<div class="goal-hit">${esc(t('Today\'s journey is complete!'))} 到着</div>` : ''}
      ${stamps.map((st) => `<div class="new-stamp">${ART.stamp(st.glyph, st.sub, '#ffd166', true)}<span>${esc(t('New Stamp: {name}', { name: st.label }))}</span></div>`).join('')}
      <div class="kippu"><header>${headline}<span class="kippu-side"><span class="sub" lang="ja">${{ read: 'とうちゃく', review: 'ふくしゅう', speak: 'はなす', write: 'かく', testout: 'しけん' }[s.kind]}</span><span class="punch">${dayKey().slice(5).replace('-', '/')}</span></span></header>
        <div class="cells"><div><b>+${xp}</b><span>km</span></div><div><b>${acc}%</b><span>${esc(s.kind === 'speak' ? t('Spoken') : t('Accuracy'))}</span></div><div><b>${Math.floor(secs / 60)}:${pad2(secs % 60)}</b><span>${esc(t('Time'))}</span></div></div></div>
      <div class="row" style="justify-content:center">${nextBtn}<button class="btn ${nextBtn ? 'ghost' : ''}" data-act="home">${esc(t('Back to Your Path'))}</button></div>
    </div>`;
    ART.petals($app.querySelector('.done-screen canvas'), s.mistakes === 0 || stamps.length ? 3200 : 1800);
    $app.querySelector('.done-screen .btn')?.focus({ preventScroll: true });
  }

  // ================================================================ events
  $app.addEventListener('click', (e) => {
    if (NN.examUI.onClick(e)) return;
    const tgt = e.target.closest('button, a[data-peek]');
    if (!tgt) return;
    const d = tgt.dataset;

    // onboarding
    // First launch: tapping a language shows the screen in it; Continue confirms.
    if (d.pickLang) { I18N.preview(d.pickLang).then(render); return; }
    if (d.langOk !== undefined) { I18N.set(I18N.lang).then(render); return; }
    if (d.onbnext !== undefined) {
      if (onb.step === 0 && NN.account.gated()) return NN.account.open('gate', { returnTo: 'home' }); // sign in first
      onb.step += 1;
      return renderOnboarding();
    }
    if (d.onbgoal) { onb.target = d.onbgoal; return renderOnboarding(); }
    if (d.onb) {
      if (d.onb === 'level') onb.level = Number(d.val);
      return renderOnboarding();
    }
    if (d.onbdone !== undefined) return finishOnboarding();
    if (d.peek) { e.preventDefault(); return overlay(`<div class="legal" style="padding:0">${LEGAL[d.peek]()}</div>`); }

    if (d.run) return runSpec(d.run);
    if (d.station) return openStation(d.station);
    if (d.testout) return startTestOut(d.testout);
    if (d.review) return startReview(d.review);
    if (d.say) { const it = items[d.say]; if (it) speech.speak(spoken(it)); return; }
    if (d.saySlow) { const it = items[d.saySlow]; if (it) speech.speak(spoken(it), { slow: true }); return; }
    if (d.sayText) return speech.speak(d.sayText);
    if (d.char) return openChar(d.char, d.item);
    if (d.chartab) { charTab = d.chartab; return render(); }
    if (d.goal) { state.settings.goal = Number(d.goal); save(); return render(); }
    if (d.theme !== undefined && tgt.closest('.segs')) { state.settings.theme = d.theme; save(); applyTheme(); return render(); }
    if (d.scene !== undefined) {
      state.settings.theme = nightNow() ? 'light' : 'dark';
      save(); applyTheme(); render();
      document.querySelector('[data-scene]')?.focus({ preventScroll: true });
      return toast(state.settings.theme === 'dark' ? t('Night mode on. Choose Auto in Settings to follow the clock again.') : t('Day mode on. Choose Auto in Settings to follow the clock again.'));
    }
    if (d.legal) return go('legal-' + d.legal);
    if (d.pad && pad) return pad[d.pad]();

    if (session) {
      const ex = cur();
      if (d.opt && !session.answered) {
        session.sel = d.opt;
        if (ex.item.type !== 'kana' && ex.mode !== 'read') say(items[d.opt]);
        $app.querySelectorAll('[data-opt]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.opt === d.opt)));
        $app.querySelector('[data-act=check]').disabled = false;
        return;
      }
      if (d.quiz !== undefined && !session.answered) {
        session.sel = ex.options[Number(d.quiz)];
        $app.querySelectorAll('[data-quiz]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.quiz === d.quiz)));
        $app.querySelector('[data-act=check]').disabled = false;
        return;
      }
      if (d.match && !session.answered) return onMatch(d.match, d.id);
      if (d.pick !== undefined && !session.answered) {
        const i = Number(d.pick);
        if (!session.sel.includes(i)) session.sel.push(i);
        if (ex.mode !== 'en' && state.settings.audio) speech.speak(ex.tiles[i].reading);
        rerenderStage();
        $app.querySelector('[data-act=check]').disabled = !canCheck(ex);
        return;
      }
      if (d.unpick !== undefined && !session.answered) {
        session.sel = session.sel.filter((x) => x !== Number(d.unpick));
        rerenderStage();
        $app.querySelector('[data-act=check]').disabled = !canCheck(ex);
        return;
      }
    }

    switch (d.act) {
      case 'quit': return quit();
      case 'check': return check();
      case 'dunno': return check(true);
      case 'next': return next();
      case 'skip-ex': {
        const ex = cur();
        if (ex.kind === 'match') ex.items.forEach((id) => record(id, false));
        return next();
      }
      case 'said': { const ex = cur(); record(ex.item.id, true); return finishExercise(true); }
      case 'mic': return doListen();
      case 'record': return toggleRecord();
      case 'playme': if (session.extra?.url) new Audio(session.extra.url).play().catch(() => {}); return;
      case 'tr': showTr = !showTr; return rerenderStage();
      case 'playall': return playAll();
      case 'home': return go('home');
      case 'goal': return openGoalSheet();
      case 'lang': return openLanguageSheet();
      case 'back': return history.length > 1 ? history.back() : go('me');
      case 'drop-placement': state.placementQueue = []; save(); return render();
      case 'export': return exportProgress();
      case 'import': return importProgress();
      case 'reset': return confirmBox({
        title: t('Delete all your data?'),
        body: NN.account.signedIn()
          ? t('This erases your progress, streak, review schedule and settings from this device and logs you out here. Your account and its synced copy stay on the server; delete those in Account → Delete My Account.')
          : t('This permanently erases your progress, streak, review schedule and settings from this device.'),
        ok: t('Delete Everything'), danger: true,
        run: async () => {
          if (NN.account.signedIn()) { try { await NN.api.call('POST', '/v1/auth/logout', {}); } catch (e) { /* offline: forget the token anyway */ } NN.api.store(null); }
          wipeLocal(); go('home'); toast(t('All data deleted from this device.'));
        },
      });
    }
  });

  $app.addEventListener('change', async (e) => {
    const path = e.target.dataset.setting;
    if (path) {
      const keys = path.split('.');
      const last = keys.pop();
      const obj = keys.reduce((o, k) => o[k], state.settings);
      obj[last] = e.target.checked;
      if (path === 'reminder.on') {
        const r = await PF.setReminder(e.target.checked, state.settings.reminder.time);
        if (!r.ok && e.target.checked) { state.settings.reminder.on = false; toast(r.reason === 'denied' ? t('Notifications are blocked in your phone settings.') : t('Couldn\'t set a reminder.')); }
        else if (e.target.checked) toast(t('Reminder set for {time} every day.', { time: state.settings.reminder.time }));
      }
      save(); return render();
    }
    if (e.target.dataset.remindtime !== undefined) {
      state.settings.reminder.time = e.target.value || '19:00';
      if (state.settings.reminder.on) await PF.setReminder(true, state.settings.reminder.time);
      save();
    }
  });

  $app.addEventListener('input', (e) => {
    if (e.target.id !== 'typed' || !session) return;
    session.sel = e.target.value;
    $app.querySelector('#preview').textContent = K.typedToKana(session.sel);
    $app.querySelector('[data-act=check]').disabled = !canCheck(cur());
  });

  document.addEventListener('keydown', (e) => {
    if (document.querySelector('.overlay')) { if (e.key === 'Escape') closeOverlay(); return; }
    if (!session) return;
    const ex = cur();
    const inInput = e.target.tagName === 'INPUT';
    if (e.key === 'Escape') { e.preventDefault(); return quit(); }
    if (e.key === 'Enter') {
      const act = e.target.dataset?.act;
      if (e.target.tagName === 'BUTTON' && act && act !== 'next' && act !== 'check') return;
      e.preventDefault();
      if (session.answered || ['intro', 'grammar', 'story'].includes(ex.kind)) return next();
      if (canCheck(ex) && !['match', 'speak', 'write'].includes(ex.kind)) return check();
      return;
    }
    if (inInput || session.answered) return;
    const n = Number(e.key);
    if (ex.kind === 'choice' && n >= 1 && n <= ex.options.length) $app.querySelector(`[data-opt="${CSS.escape(ex.options[n - 1])}"]`)?.click();
    if (ex.kind === 'quiz' && n >= 1 && n <= ex.options.length) $app.querySelector(`[data-quiz="${n - 1}"]`)?.click();
    if (ex.kind === 'build' && n >= 1 && n <= ex.tiles.length && !session.sel.includes(n - 1)) $app.querySelector(`[data-pick="${n - 1}"]`)?.click();
    if (ex.kind === 'build' && e.key === 'Backspace' && session.sel.length) { session.sel.pop(); rerenderStage(); $app.querySelector('[data-act=check]').disabled = !canCheck(ex); }
  });

  window.addEventListener('hashchange', () => {
    closeOverlay();
    speech.stop();
    if (session) session = null;
    render();
    window.scrollTo(0, 0);
  });

  // Android hardware back button inside the phone app.
  const appPlugin = window.Capacitor?.Plugins?.App;
  if (appPlugin && PF.isNative()) {
    appPlugin.addListener('backButton', () => {
      if (document.querySelector('.overlay')) return closeOverlay();
      if (session) return quit();
      if (route() !== 'home') return go('home');
      appPlugin.exitApp();
    });
  }

  // ================================================================ backup
  async function exportProgress() {
    const text = JSON.stringify(state);
    const area = document.getElementById('backup');
    area.value = text;
    try { await navigator.clipboard.writeText(text); toast(t('Progress copied to clipboard.')); } catch (e) { area.select(); toast(t('Select the text above and copy it.')); }
  }
  function importProgress() {
    const area = document.getElementById('backup');
    try {
      const s = hydrate(area.value);
      if (!s.srs || !s.done) throw new Error('bad');
      state = s; state.onboarded = true;
      save(); applyTheme(); render();
      toast(t('Progress restored.'));
    } catch (e) { toast(t('That doesn\'t look like an Ekigo backup.')); }
  }

  // ================================================================ boot
  async function boot() {
    if (!localStorage.getItem?.(KEY) && PF.isNative()) {
      const raw = (await PF.restore(KEY)) || (await PF.restore(OLD_KEYS[0]));
      if (raw) try { state = hydrate(raw); } catch (e) { /* ignore */ }
    }
    await I18N.init();
    if (state.settings.lang && state.settings.lang !== I18N.lang && !I18N.chosen()) await I18N.set(state.settings.lang);
    applyTheme();
    NN.account.init({
      getState: () => state,
      setState: (s) => { state = hydrate(JSON.stringify(s)); applyTheme(); },
      // A language chosen on this device wins over one carried in from the account.
      language: () => I18N.lang,
      saveLocal, wipeLocal, render, toast, overlay, confirmBox, go, route,
      refresh: () => { if (!session && route() !== 'account') render(); },
      // After signing in for the first time: carry on with the setup questions.
      continueOnboarding: () => { onb.step = Math.max(1, onb.step); if (route() !== 'home') go('home'); else render(); },
      backToWelcome: () => { onb.step = 0; if (route() !== 'home') go('home'); else render(); },
      icon: ICON.me, chev: ICON.chev,
    });
    NN.examUI.init({ getState: () => state, save, render, toast, overlay, confirmBox, go, addXP, awardStamps, ICON });
    speech.onChange(() => { if (!session && route() === 'settings') render(); });
    speech.init();
    await NN.account.boot().catch(() => {}); // reads the saved sign-in; syncing continues in the background
    render();
    PF.hideSplash();
    if (!PF.isNative() && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  boot();

  // Test hook (read-only snapshot) used by the automated UI tests.
  window.__ekigo = { state: () => state, session: () => session, run: (spec) => runSpec(spec), testOut: (id) => startTestOut(id) };
})();
