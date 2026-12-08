/* Ekigo — interface, progress and sessions. */
(function () {
  'use strict';
  const NN = window.NN;
  const { course, kana: K, srs: SRS, speech, ex: EX, art: ART, platform: PF, legal: LEGAL, writing: WR } = NN;
  const CFG = NN.config;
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
    { km: 15, glyph: '各', name: 'Local', ja: '各駅停車', time: 'About 5 minutes a day.' },
    { km: 30, glyph: '快', name: 'Rapid', ja: '快速', time: 'About 10 minutes a day.' },
    { km: 45, glyph: '急', name: 'Express', ja: '急行', time: 'About 15 minutes a day.' },
    { km: 75, glyph: '新', name: 'Shinkansen', ja: '新幹線', time: '25 minutes or more.' },
  ];
  const nearestGoal = (n) => GOALS.reduce((a, b) => (Math.abs(b.km - n) < Math.abs(a.km - n) ? b : a)).km;
  const defaults = () => ({
    v: 2, xp: 0, xpByDay: {}, streak: 0, best: 0, lastDay: null,
    done: {}, srs: {}, writeStats: {}, testedOut: {}, stamps: {}, exams: {}, lastLine: null,
    onboarded: false, accepted: null, placementQueue: [],
    settings: {
      goal: 30, furigana: true, romaji: true, audio: true, sfx: true, haptics: true,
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
    onb = { step: 0, goal: 30, speak: true, write: true, level: 0, remind: false, time: '19:00' };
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
  const lineUnlocked = (line) => state.settings.unlockAll || line.requires.every((id) => lineComplete(lineById(id))) || line.lessons.some(cleared) || !!state.testedOut[line.id]
    || (prevStage(stageOf(line)) ? examPassed(prevStage(stageOf(line)).id) : false);
  function stationUnlocked(l) {
    if (!lineUnlocked(l.line)) return false;
    const i = l.line.lessons.indexOf(l);
    return state.settings.unlockAll || i === 0 || cleared(l) || cleared(l.line.lessons[i - 1]);
  }
  function nextLesson() {
    const open = (line) => line.lessons.find((l) => !cleared(l) && stationUnlocked(l));
    const last = state.lastLine && lineById(state.lastLine);
    if (last) { const l = open(last); if (l) return l; }
    for (const line of course.lines) { const l = open(line); if (l) return l; }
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
    { id: 'streak7', glyph: '連', sub: '7 DAYS IN A ROW', color: '#e2553d', test: () => state.best >= 7, label: '7 Days in a Row' },
    { id: 'streak30', glyph: '続', sub: '30 DAYS IN A ROW', color: '#c0392b', test: () => state.best >= 30, label: '30 Days in a Row' },
    { id: 'words100', glyph: '百', sub: '100 WORDS', color: '#d8961c', test: () => learnedCount() >= 100, label: '100 Items Learned' },
    { id: 'words300', glyph: '達', sub: '300 WORDS', color: '#8a4fc0', test: () => learnedCount() >= 300, label: '300 Items Learned' },
    { id: 'voice', glyph: '声', sub: 'FIRST WORDS', color: '#0e7c6b', test: () => course.lessons.some((l) => skillDone(l, 'speak')), label: 'First Speaking Session' },
    { id: 'brush', glyph: '筆', sub: 'FIRST BRUSH', color: '#2a2f45', test: () => course.lessons.some((l) => skillDone(l, 'write')), label: 'First Writing Session' },
    { id: 'reader', glyph: '読', sub: 'FIRST STORY', color: '#2f7fd6', test: () => course.lessons.some((l) => l.story && readDone(l)), label: 'First Story Read' },
  ];
  function allStamps() {
    return [
      ...course.lines.map((line) => ({ id: 'line:' + line.id, glyph: line.motif, sub: line.name.toUpperCase().replace(' LINE', ''), color: line.color, test: () => lineComplete(line), label: line.name })),
      ...MILESTONES,
      ...NN.exams.LEVELS.map((lv) => ({ id: 'exam:' + lv.id, glyph: NN.examUI.GLYPH[lv.id], sub: lv.id + ' MOCK PASSED', color: NN.examUI.COLORS[lv.id], test: () => examPassed(lv.id), label: lv.id + ' Mock Exam Passed' })),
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
  const meaning = (item) => (item.type === 'kana' ? item.romaji : item.en);
  const kindWord = (item) => ({ kana: 'character', word: 'word', kanji: 'kanji', sentence: 'sentence' }[item.type]);
  const roundel = (l, cls = '') => {
    const st = readDone(l) ? 'done' : rec(l).skipped ? 'skipped' : stationUnlocked(l) ? '' : 'locked';
    return `<span class="roundel ${st} ${cls}" style="--c:${l.line.color}"><b>${l.line.id}</b><small>${l.id.slice(l.line.id.length)}</small></span>`;
  };
  const train = (c) => `<svg class="train" viewBox="0 0 40 26" aria-hidden="true"><rect x="2" y="3" width="36" height="18" rx="8" fill="${c}"/><rect x="2" y="3" width="36" height="18" rx="8" fill="none" stroke="#fff" stroke-width="2"/><rect x="26" y="7" width="8" height="6" rx="2" fill="#fff"/><rect x="8" y="7" width="13" height="6" rx="2" fill="#fff" opacity=".85"/><circle cx="12" cy="23" r="2.4" fill="#556"/><circle cx="28" cy="23" r="2.4" fill="#556"/></svg>`;
  const ringSvg = (frac, color) => { const r = 20, c = 2 * Math.PI * r; return `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="${r}" fill="none" stroke="var(--panel)" stroke-width="5"/><circle cx="24" cy="24" r="${r}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c * Math.min(1, frac)} ${c}"/></svg>`; };
  const pips = (l) => l.skills.map((s) => `<span class="pip ${skillDone(l, s) ? 'done' : ''} ${skillOn(s) ? '' : 'off'}" title="${ART.SKILL[s].label}">${ART.SKILL[s].glyph}</span>`).join('');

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
  function confirmBox({ title, body, ok, cancel = 'Cancel', danger = false, run }) {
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
    { id: 'home', label: 'Route', icon: ICON.route },
    { id: 'practice', label: 'Practice', icon: ICON.practice },
    { id: 'chars', label: 'Letters', icon: '<span class="jp-ico">字</span>' },
    { id: 'me', label: 'Me', icon: ICON.me },
  ];
  const route = () => {
    const h = location.hash.slice(1);
    if (h.startsWith('legal-') || h === 'account' || /^exam-N[1-5](-review)?$/.test(h)) return h;
    return TABS.some((t) => t.id === h) ? h : 'home';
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
    return `<button class="scene-toggle" data-scene aria-label="${night ? 'Switch to Day Mode' : 'Switch to Night Mode'}">${night ? ICON.sun : ICON.moon}<span>${night ? 'Day' : 'Night'}</span></button>`;
  };

  function applyTheme() {
    const t = state.settings.theme;
    if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    PF.styleStatusBar(true);
  }

  function render() {
    if (session) return renderExercise();
    const r = route();
    if (r === 'account') {
      $app.innerHTML = NN.account.view();
      document.title = 'Account · Ekigo';
      return NN.account.mounted();
    }
    // An account is required: until someone signs in, the app shows the welcome screen, then the sign-in screen.
    if (NN.account.gated() && !(r.startsWith('legal-') && state.onboarded)) {
      if (!state.onboarded && onb.step === 0) return renderOnboarding();
      $app.innerHTML = NN.account.gateView();
      document.title = 'Sign In · Ekigo';
      window.scrollTo(0, 0);
      return NN.account.mounted();
    }
    if (!state.onboarded) return renderOnboarding();
    if (r.startsWith('legal-')) return renderLegal(r.slice(6));
    if (r.startsWith('exam-')) {
      $app.innerHTML = NN.examUI.view(r);
      document.title = 'Mock Exam · Ekigo';
      return;
    }
    const views = { home: viewHome, practice: viewPractice, chars: viewChars, me: viewMe };
    const badge = pending().length + dueCount();
    $app.innerHTML = `<div class="app">
      ${views[r]()}
      <nav class="nav" aria-label="Main">${TABS.map((t) => `<a href="#${t.id}" ${t.id === r ? 'aria-current="page"' : ''}>${t.icon}<span>${t.label}</span>${t.id === 'practice' && badge ? `<span class="dot">${badge > 99 ? '99+' : badge}</span>` : ''}</a>`).join('')}</nav>
    </div>`;
    document.title = 'Ekigo';
    ART.fitAll();
    if (r === 'chars') mountCharPads();
  }

  // ================================================================ home
  function viewHome() {
    const tod = sceneTod();
    const [gj, ge] = ART.GREETING[tod];
    const next = nextLesson();
    const goal = state.settings.goal;
    const due = dueCount();
    const later = [...pending().map((p) => ({ ...p, kind: 'skill' })), ...skippedList().map((l) => ({ lesson: l, skill: 'read', kind: 'skipped' }))];
    const pq = state.placementQueue.filter((id) => !lineComplete(lineById(id)));

    let ticket;
    if (pq.length) {
      const line = lineById(pq[0]);
      ticket = `<div class="ticket-card" style="--c:${line.color}"><div class="tc-main"><div class="tc-kicker"><span class="chip">Placement</span>${esc(line.name)}</div>
        <span class="emblem seigaiha" style="--c:${line.color}"><span>${esc(line.motif)}</span></span>
        <div><h2>Prove It: ${esc(line.name.replace(' Line', ''))} Test</h2><p>Twelve quick questions. Pass and the whole line is marked as done.</p></div></div>
        <div class="tc-go"><button class="btn" data-testout="${line.id}">Take the Test</button><button class="btn ghost" data-act="drop-placement">Start from the Beginning</button></div></div>`;
    } else if (next) {
      ticket = `<div class="ticket-card" style="--c:${next.line.color}">
        <div class="tc-main"><div class="tc-kicker"><span class="chip">Next Stop</span>${esc(next.line.name)} <span lang="ja">${esc(next.line.jp)}</span></div>
          ${roundel(next, 'big here')}
          <div><h2>${esc(next.title)}</h2><p>${esc(next.tip || (next.grammar ? 'Grammar: ' + next.grammar.title : next.line.blurb))}</p></div></div>
        <div class="tc-skills">${['read', 'speak', 'write'].map((s) => {
          const has = next.skills.includes(s);
          return `<button class="tc-skill ${skillDone(next, s) ? 'done' : ''} ${has && skillOn(s) ? '' : 'off'}" ${has ? `data-run="${s}:${next.id}"` : 'disabled'} aria-label="${ART.SKILL[s].verb}"><span class="g" lang="ja">${ART.SKILL[s].glyph}</span>${has ? ART.SKILL[s].label : '—'}</button>`;
        }).join('')}</div>
        <div class="tc-go"><button class="btn" data-run="read:${next.id}">${next.story ? 'Read the Story' : 'Board This Lesson'}</button><button class="btn ghost" data-station="${next.id}">Options</button></div>
      </div>`;
    } else {
      ticket = `<div class="ticket-card"><div class="tc-main"><div class="tc-kicker"><span class="chip">Terminal</span></div>${ART.cat('cheer')}<div><h2>You've ridden every line!</h2><p>Keep your memory sharp with reviews and finish any speaking or writing stops you saved for later.</p></div></div><div class="tc-go"><a class="btn" href="#practice">Go to Practice</a></div></div>`;
    }

    const laterHTML = later.length ? `<section class="section"><h2 class="h2">Saved for Later <small>${later.length}</small></h2><div class="shelf">${later.slice(0, 12).map(({ lesson: l, skill, kind }) => `
      <button class="mini" style="--c:${l.line.color}" data-g="${ART.SKILL[skill].glyph}" data-run="${skill}:${l.id}"><span class="k">${kind === 'skipped' ? 'Skipped Station' : ART.SKILL[skill].verb}</span><b>${esc(l.title)}</b><span>${esc(l.line.name)} · ${l.id}</span></button>`).join('')}</div></section>` : '';

    const lineCard = (line) => {
      const unlocked = lineUnlocked(line);
      const n = line.lessons.filter(cleared).length;
      const open = next && next.line.id === line.id;
      const reqNames = line.requires.filter((id) => !lineComplete(lineById(id))).map((id) => lineById(id).name).join(', ');
      const stations = line.lessons.map((l) => {
        const ok = stationUnlocked(l);
        const isNext = next && next.id === l.id;
        const sub = readDone(l) ? `<span class="pips">${pips(l)}</span>` : rec(l).skipped ? 'Skipped. Come back any time.' : isNext ? 'Next Stop' : ok ? (l.story ? 'Story' : 'Open') : 'Locked';
        return `<li class="station ${ok ? '' : 'locked'} ${isNext ? 'next' : ''}">${roundel(l, isNext ? 'here' : '')}
          <div><div class="t">${esc(l.title)}</div><div class="s">${sub}</div></div>
          ${ok ? `<button class="go" data-station="${l.id}" aria-label="Open ${esc(l.title)}">${ICON.chev.replace('class="chev"', 'style="transform:rotate(-90deg)"')}</button>` : `<span class="lock" aria-label="Locked">${ICON.lock}</span>`}</li>`;
      }).join('');
      return `<details class="line-card" style="--c:${line.color}" ${open ? 'open' : ''}>
        <summary><span class="emblem seigaiha"><span>${esc(line.motif)}</span></span>
          <div><h3>${esc(line.name)}<span>${esc(line.jp)}</span></h3><p>${esc(line.blurb)}</p></div>
          <span class="ring">${ringSvg(n / line.lessons.length, line.color)}<span>${n}/${line.lessons.length}</span></span></summary>
        ${unlocked ? '' : `<div class="line-locked"><span>Opens after ${esc(reqNames)}.</span><button class="btn small ghost" data-testout="${line.id}">Skip Ahead</button></div>`}
        <ol class="stations">${stations}</ol>
        ${unlocked && !lineComplete(line) && line.lessons.some((l) => !cleared(l)) ? `<div class="line-locked"><span>Already know this?</span><button class="btn small ghost" data-testout="${line.id}">Take the Skip-Ahead Test</button></div>` : ''}
      </details>`;
    };
    // The route is split into stages that follow the JLPT levels; each stage ends at its mock exam.
    const lines = course.stages.map((st) => {
      const stations = st.lines.flatMap((l) => l.lessons);
      const done = stations.filter(cleared).length;
      const before = prevStage(st);
      const shut = !st.lines.some(lineUnlocked);
      const color = NN.examUI.COLORS[st.id];
      return `<section class="stage-block" style="--c:${color}" aria-label="Stage ${st.n}: ${esc(st.id)}">
        <div class="stage-head"><span class="stage-n">Stage ${st.n}</span><h3>${esc(st.id)} · ${esc(st.name)} <span lang="ja">${esc(st.jp)}</span></h3>
          <p>${esc(st.blurb)}</p><small>${done}/${stations.length} Stations</small>
          ${shut && before ? `<p class="stage-early">Already at this level? Pass the <a href="#exam-${before.id}">${before.id} mock exam</a> to open this stage now.</p>` : ''}</div>
        ${st.lines.map(lineCard).join('')}
        <a class="exam-card" href="#exam-${st.id}"><span class="exam-badge small" aria-hidden="true">${NN.examUI.GLYPH[st.id]}</span>
          <div><b>${st.id} Mock Exam</b><span>${esc(NN.examUI.badge(st.id))}</span></div><span class="exam-go">${NN.examUI.inProgress(st.id) ? 'Resume' : examPassed(st.id) ? 'Retake' : 'Take the Mock'}</span></a>
      </section>`;
    }).join('');

    return `<header class="hero">${ART.hero(tod)}
        <div class="wrap hero-in">
          <div class="hero-top"><div class="brandline">${ART.cat('happy')} Ekigo</div>${sceneButton()}</div>
          <div class="greet"><span class="jp" lang="ja">${gj}</span><span class="en">${ge}</span></div>
          <div class="pills">
            <span class="pill">${ICON.lantern}<span class="pill-t"><b>${streakNow()}</b> <i>${streakNow() === 1 ? 'Day' : 'Days'} in a Row</i></span></span>
            <span class="pill">${ICON.train}<span class="pill-t"><b>${todayXP()}</b> <i>of ${goal} km Today</i></span></span>
            <a class="pill" href="#practice">${ICON.cards}<span class="pill-t"><b>${due}</b> <i>to Review</i></span></a>
          </div>
        </div>
        ${ART.cat(tod === 'night' ? 'sleepy' : 'happy')}
      </header>
      <div class="wrap">
        ${ticket}
        ${laterHTML}
        <section class="section"><div class="cards2">
          <div class="card feature">${ART.cat(todayXP() >= goal ? 'cheer' : 'curious')}<div style="flex:1"><b>Today's Journey</b><div class="muted">${todayXP() >= goal ? 'Arrived for today. よくできました!' : `${goal - todayXP()} km to go.`}</div><div class="goalbar"><i style="width:${Math.min(100, (todayXP() / goal) * 100)}%"></i></div></div></div>
          <button class="card feature" style="border:0;text-align:left" data-review="${due ? 'due' : 'weak'}" ${learnedCount() ? '' : 'disabled'}><span class="big">${due}</span><div><b>${due ? 'Ready to Review' : 'All Caught Up'}</b><div class="muted">${learnedCount() ? (due ? 'Catch these before you forget.' : 'Tap to practise your weakest words.') : 'Finish a station to start reviewing.'}</div></div></button>
        </div></section>
        <section class="section"><h2 class="h2">Route Map <small>${course.lessons.filter(cleared).length}/${course.lessons.length} Stations</small></h2>${lines}</section>
        ${storageOk ? '' : '<p class="muted">Storage is blocked here, so progress won\'t be kept after you close this page.</p>'}
        ${footer()}
      </div>`;
  }
  const footer = () => `<footer class="about">Ekigo ${esc(CFG.version)} · <a href="#legal-privacy">Privacy</a> · <a href="#legal-terms">Terms</a> · <a href="#legal-credits">Credits</a></footer>`;

  // ---------------------------------------------------------------- station sheet
  function openStation(id) {
    const l = lessonById(id);
    if (!l) return;
    if (!stationUnlocked(l)) return toast('Finish the station before this one first.');
    const desc = {
      read: l.story ? 'Read the story, then answer questions.' : l.kind === 'kana' ? 'Learn the characters and their sounds.' : 'Learn new words and sentences.',
      speak: l.story ? 'Read the story aloud, line by line.' : 'Say each word and sentence aloud.',
      write: l.kind === 'kana' || l.kind === 'kanji' ? 'Trace and write each character.' : l.kind === 'sentences' ? 'Compose the sentences yourself.' : 'Write the words by hand.',
    };
    const rows = l.skills.map((s) => {
      const r = rec(l)[s];
      return `<div class="skill-row ${r ? 'done' : ''}"><span class="g" lang="ja">${ART.SKILL[s].glyph}</span>
        <div><b>${ART.SKILL[s].label}${skillOn(s) ? '' : ' <small>(Switched Off)</small>'}</b><small>${r ? `Done${r.times > 1 ? ` ×${r.times}` : ''}${r.best != null ? ` · best ${r.best}%` : ''}` : desc[s]}</small></div>
        <button class="btn small ${r ? 'ghost' : ''}" data-run="${s}:${l.id}">${r ? 'Again' : 'Start'}</button></div>`;
    }).join('');
    const g = l.grammar ? `<p class="lead"><b>Grammar:</b> ${esc(l.grammar.title)}</p>` : '';
    const el = overlay(`<div style="--c:${l.line.color}">
      <div class="sheet-head">${roundel(l, 'big')}<div><h2>${esc(l.title)}</h2><p class="muted">${esc(l.line.name)} · <span lang="ja">${esc(l.line.jp)}</span></p></div></div>
      ${l.tip ? `<p class="lead">${esc(l.tip)}</p>` : ''}${g}
      <div class="skill-rows">${rows}</div>
      <div class="sheet-foot">${cleared(l) ? (rec(l).skipped && !readDone(l) ? '<span class="muted">Skipped — finish it whenever you like.</span>' : '<span class="muted">Speaking and writing can be done any time.</span>') : `<button class="link" data-skip="${l.id}">${ICON.skip.replace('<svg', '<svg width="16" height="16"')} Skip This Station for Now</button>`}<button class="btn small ghost" data-x="close">Close</button></div>
    </div>`);
    el.addEventListener('click', (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.x === 'close') return el.remove();
      if (t.dataset.run) { el.remove(); runSpec(t.dataset.run); }
      if (t.dataset.skip) { el.remove(); skipStation(l); }
    });
  }
  function skipStation(l) {
    setRec(l, { skipped: true });
    state.lastLine = l.line.id;
    save(); render();
    toast(`Skipped ${l.title}. It's waiting under "Saved for Later".`);
  }

  // ================================================================ practice
  function viewPractice() {
    const due = dueCount();
    const learned = learnedCount();
    const pend = pending();
    const skipped = skippedList();
    const counts = [1, 2, 3, 4, 5, 6].map((b) => Object.entries(state.srs).filter(([id, r]) => items[id] && r.box === b).length);
    const max = Math.max(1, ...counts);
    const labels = ['New', '1 Day', '3 Days', '1 Week', '2 Weeks', 'Long-Term'];
    const grammars = course.lessons.filter((l) => l.grammar);
    const stories = course.lessons.filter((l) => l.story);
    const skillsOff = ['speak', 'write'].filter((s) => !skillOn(s));
    return `<div class="wrap" style="padding-top:calc(18px + var(--safe-t))">
      <section class="section" style="padding-top:12px"><h1 style="font-size:32px">Practice</h1><p class="muted" style="margin-top:6px">Reviews keep words fresh; saved skills wait here until you're ready.</p></section>
      <section class="section"><div class="card feature" style="--c:var(--accent)">${ART.cat(due ? 'curious' : 'happy')}<div style="flex:1">
        <h2 style="font-size:24px">${!learned ? 'Nothing to Review Yet' : due ? `${due} Item${due > 1 ? 's' : ''} Ready` : 'All Caught Up'}</h2>
        <p class="muted" style="margin:4px 0 12px">${!learned ? 'Finish your first station and its words will appear here, timed to come back just before you\'d forget them.' : due ? 'Spaced review is the fastest way to make words stick.' : 'Nothing is due. Extra practice on weak items still helps.'}</p>
        ${learned ? `<button class="btn" data-review="${due ? 'due' : 'weak'}">${due ? 'Start Review' : 'Practise Weakest'}</button>` : ''}</div></div></section>
      <section class="section"><h2 class="h2">Mock Exams <small>JLPT N5–N1</small></h2><p class="muted" style="margin:-4px 0 10px">Original practice tests in the style of the Japanese-Language Proficiency Test, with an estimated score for each level.</p>
        <div class="shelf">${NN.exams.LEVELS.map((lv) => `<a class="mini" style="--c:${NN.examUI.COLORS[lv.id]}" data-g="${NN.examUI.GLYPH[lv.id]}" href="#exam-${lv.id}"><span class="k">${esc(NN.examUI.badge(lv.id))}</span><b>${lv.id} · ${esc(lv.name)}</b><span>${lv.count} questions</span></a>`).join('')}</div></section>
      <section class="section"><h2 class="h2">Speaking & Writing Queue <small>${pend.length}</small></h2>
        ${pend.length ? `<div class="shelf">${pend.map(({ lesson: l, skill }) => `<button class="mini" style="--c:${l.line.color}" data-g="${ART.SKILL[skill].glyph}" data-run="${skill}:${l.id}"><span class="k">${ART.SKILL[skill].verb}</span><b>${esc(l.title)}</b><span>${esc(l.line.name)} · ${l.id}</span></button>`).join('')}</div>` : `<p class="muted">Nothing waiting. Finish a station and its speaking and writing practice will queue up here.</p>`}
        ${skillsOff.length ? `<p class="muted" style="margin-top:8px">${skillsOff.map((s) => ART.SKILL[s].label).join(' and ')} ${skillsOff.length > 1 ? 'are' : 'is'} switched off. <a href="#me">Turn on in Me → Skills</a>.</p>` : ''}
      </section>
      ${skipped.length ? `<section class="section"><h2 class="h2">Skipped Stations <small>${skipped.length}</small></h2><div class="shelf">${skipped.map((l) => `<button class="mini" style="--c:${l.line.color}" data-g="${esc(l.line.motif)}" data-run="read:${l.id}"><span class="k">Skipped</span><b>${esc(l.title)}</b><span>${esc(l.line.name)} · ${l.id}</span></button>`).join('')}</div></section>` : ''}
      ${learned ? `<section class="section"><h2 class="h2">Memory Boxes</h2><div class="card"><div class="boxes">${counts.map((c, i) => `<div class="bar"><em>${c}</em><i style="height:${(c / max) * 100}%;${i === 5 ? 'background:var(--ok)' : ''}"></i><span>${labels[i]}</span></div>`).join('')}</div><p class="muted" style="margin-top:10px;font-size:14px">A right answer moves an item to the next box and a longer gap; a miss sends it back to the start.</p></div></section>` : ''}
      <section class="section"><h2 class="h2">Stories <small>${stories.filter(readDone).length}/${stories.length}</small></h2><div class="shelf">${stories.map((l) => { const ok = stationUnlocked(l); return `<button class="mini" style="--c:${l.line.color}" data-g="読" ${ok ? `data-run="read:${l.id}"` : 'disabled'}><span class="k">${readDone(l) ? 'Read Again' : ok ? 'New Story' : 'Locked'}</span><b>${esc(l.title)}</b><span>${esc(l.line.name)}</span></button>`; }).join('')}</div></section>
      <section class="section"><h2 class="h2">Grammar Handbook</h2>${grammars.map((l) => `<details class="note-card"><summary><span class="pip" style="background:${l.line.color};color:#fff">${esc(l.line.motif)}</span>${esc(l.grammar.title)}</summary><div class="body"><p>${esc(l.grammar.body)}</p>${l.grammar.examples.map(([j, e]) => `<div class="ex"><span lang="ja">${esc(j)}</span><span class="muted">${esc(e)}</span></div>`).join('')}<p class="muted" style="margin-top:10px;font-size:13px">From ${esc(l.line.name)} · ${esc(l.title)}</p></div></details>`).join('')}</section>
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
      body = `<div class="kgrid wide">${kj.map((i) => { const r = state.srs[i.id]; return `<button class="kcell" ${r ? `data-box="${r.box}"` : ''} data-char="${esc(i.kanji)}" data-item="${esc(i.id)}">${state.writeStats[i.kanji]?.ok ? '<i class="wdot"></i>' : ''}<b lang="ja">${esc(i.kanji)}</b><small>${esc(i.en.split(' / ')[0])}</small></button>`; }).join('')}</div>`;
    } else {
      body = `${grid(H)}<h2 class="h2" style="margin-top:22px">Voiced Sounds <small lang="ja">${kata ? 'ダクオン' : 'だくおん'}</small></h2>${grid(D)}<h2 class="h2" style="margin-top:22px">Combinations <small lang="ja">${kata ? 'ヨウオン' : 'ようおん'}</small></h2>${grid(C, 'combo')}`;
    }
    return `<div class="wrap" style="padding-top:calc(18px + var(--safe-t))">
      <section class="section" style="padding-top:12px"><h1 style="font-size:32px">Characters</h1><p class="muted" style="margin-top:6px">Tap any character to hear it, watch its stroke order and practise writing it.</p></section>
      <section class="section" style="padding-top:16px"><div class="segs" role="group" aria-label="Script">${['hiragana', 'katakana', 'kanji'].map((t) => `<button data-chartab="${t}" aria-pressed="${charTab === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
      <div class="legend"><span><i></i>New</span><span><i style="background:color-mix(in srgb,var(--sakura) 30%,var(--card))"></i>Learning</span><span><i style="background:color-mix(in srgb,var(--accent) 32%,var(--card))"></i>Familiar</span><span><i style="background:var(--accent)"></i>Known</span><span><i style="background:var(--ok);border-radius:50%"></i>Written</span></div>
      ${body}</section>
      ${footer()}
    </div>`;
  }
  function mountCharPads() { /* pads are mounted inside the character sheet */ }

  function openChar(ch, itemId) {
    const item = itemId ? items[itemId] : items['h:' + ch] || items['k:' + ch];
    const strokes = (NN.strokes || {})[ch] || (ch.length > 1 ? null : null);
    const label = item ? (item.type === 'kanji' ? `${item.jp} (${item.reading}) — ${item.en}` : item.romaji) : K.toRomaji(ch);
    const el = overlay(`<div style="--c:var(--accent)">
      <div class="sheet-head"><div style="font:600 64px/1 var(--jp)" lang="ja">${esc(ch)}</div><div><h2>${esc(label)}</h2><p class="muted">${strokes ? `${strokes.length} stroke${strokes.length > 1 ? 's' : ''}. Trace the grey guide in order.` : 'A combination of two characters.'}</p>${item?.note ? `<p class="muted" style="font-size:14px">${esc(item.note)}</p>` : ''}</div></div>
      <div class="write-wrap" style="margin:14px 0"><div id="charpad"></div>
        <div class="pad-tools"><button class="btn small ghost" data-say-text="${esc(item ? spoken(item) : ch)}">${ICON.speaker} Listen</button><button class="btn small ghost" data-pad="demo">${ICON.replay} Stroke Order</button><button class="btn small ghost" data-pad="restart">Clear</button></div></div>
      <div class="sheet-foot"><span class="muted" id="padmsg"></span><button class="btn small ghost" data-x="close">Close</button></div></div>`);
    const padHost = el.querySelector('#charpad');
    const pad = WR.mount(padHost, {
      text: ch, mode: 'trace',
      onDone: (r) => {
        const good = r.misses <= 2;
        Array.from(ch).forEach((c) => { const w = state.writeStats[c] || { ok: 0, miss: 0 }; if (good) w.ok += 1; else w.miss += 1; state.writeStats[c] = w; });
        save();
        el.querySelector('#padmsg').textContent = good ? 'Beautifully written! きれい！' : 'Done. Try again for a cleaner run.';
        blip(good);
        setTimeout(() => pad.restart(), 1400);
      },
    });
    say(item || { type: 'kana', reading: ch });
    el.addEventListener('click', (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.x === 'close') el.remove();
      if (t.dataset.pad === 'demo') pad.demo();
      if (t.dataset.pad === 'restart') pad.restart();
      if (t.dataset.sayText) speech.speak(t.dataset.sayText);
    });
  }

  // ================================================================ me
  function viewMe() {
    const days = Array.from({ length: 7 }, (_, i) => shiftDay(dayKey(), i - 6));
    const vals = days.map((d) => state.xpByDay[d] || 0);
    const max = Math.max(state.settings.goal, ...vals);
    const wd = (d) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString(undefined, { weekday: 'short' }); };
    const sw = (path, title, sub) => {
      const val = path.split('.').reduce((o, k) => o[k], state.settings);
      return `<label class="setting"><span>${title}<small>${sub}</small></span><input type="checkbox" class="switch" data-setting="${path}" ${val ? 'checked' : ''}></label>`;
    };
    const stamps = allStamps();
    const voice = audioOn() ? `Using ${esc(speech.voiceName())}.` : speech.available() ? 'Audio is off.' : 'No Japanese voice found on this device. iPhone/Mac: Settings → Accessibility → Spoken Content → Voices → Japanese. Android: install Japanese in Google Text-to-speech. Windows: Settings → Time & Language → Speech.';
    const missing = LEGAL.missing();
    return `<div class="wrap" style="padding-top:calc(18px + var(--safe-t))">
      <section class="section" style="padding-top:12px;display:flex;gap:14px;align-items:center">${ART.cat('happy').replace('class="cat ', 'style="width:72px" class="cat ')}<div><h1 style="font-size:32px">Your Journey</h1><p class="muted">${course.lessons.filter(readDone).length} Stations · ${learnedCount()} Items · ${Object.keys(state.stamps).length} Stamps</p></div></section>
      <section class="section"><div class="stats">
        <div class="stat"><b>${streakNow()}</b><span>Days in a Row · Best ${state.best || 0}</span></div>
        <div class="stat"><b>${state.xp}</b><span>km Travelled</span></div>
        <div class="stat"><b>${learnedCount()}</b><span>Items Learned</span></div>
        <div class="stat"><b>${course.lessons.filter((l) => skillDone(l, 'speak')).length + course.lessons.filter((l) => skillDone(l, 'write')).length}</b><span>Speaking & Writing Sessions</span></div>
      </div></section>
      ${NN.account.meSection()}
      <section class="section"><h2 class="h2">This Week</h2><div class="card"><div class="bars">${days.map((d, i) => `<div class="bar ${i === 6 ? 'today' : ''}"><em>${vals[i] || ''}</em><i style="height:${(vals[i] / max) * 100}%"></i><span>${wd(d)}</span></div>`).join('')}</div></div></section>
      <section class="section"><h2 class="h2">Stamp Book <small>${Object.keys(state.stamps).length}/${stamps.length}</small></h2><p class="muted" style="margin:-4px 0 12px">Japanese stations keep a rubber stamp for travellers to collect. Complete lines and milestones to fill your book.</p>
        <div class="stamps">${stamps.map((s) => `<div class="stamp-cell">${ART.stamp(s.glyph, s.sub, s.color, !!state.stamps[s.id])}<div>${esc(s.label)}</div></div>`).join('')}</div></section>
      <section class="section"><h2 class="h2">Daily Journey</h2><div class="segs" role="group" aria-label="Daily Goal">${GOALS.map((g) => `<button data-goal="${g.km}" aria-pressed="${state.settings.goal === g.km}">${g.name} · ${g.km} km</button>`).join('')}</div></section>
      <section class="section"><h2 class="h2">Skills</h2><div class="card">
        <div class="setting"><span>Reading & Listening<small>Always on. Completing it opens the next station.</small></span><input type="checkbox" class="switch" checked disabled></div>
        ${sw('skills.speak', 'Speaking', 'Say words and sentences aloud. Turn off to hide speaking stops; you can switch back any time and they\'ll be waiting.')}
        ${sw('skills.write', 'Writing', 'Trace and write kana and kanji, and compose sentences.')}
      </div></section>
      <section class="section"><h2 class="h2">Display & Sound</h2><div class="card">
        ${sw('furigana', 'Furigana', 'Small readings above kanji.')}
        ${sw('romaji', 'Romaji', 'Latin-letter readings. Turn off once kana feels comfortable.')}
        <div class="setting"><span>Day or Night Mode<small>Auto follows the clock and your device.</small></span><div class="segs">${[['', 'Auto'], ['light', 'Day'], ['dark', 'Night']].map(([v, n]) => `<button data-theme="${v}" aria-pressed="${state.settings.theme === v}">${n}</button>`).join('')}</div></div>
        ${sw('audio', 'Japanese Audio', voice)}
        ${sw('sfx', 'Sound Effects', 'Chimes for right and wrong answers.')}
        ${sw('haptics', 'Vibration', 'A light tap on answers (phone app).')}
        ${PF.canRemind() ? `<div class="setting"><span>Daily Reminder<small>A gentle nudge at the same time each day.</small></span><span class="row"><input type="time" value="${esc(state.settings.reminder.time)}" data-remindtime aria-label="Reminder Time"><input type="checkbox" class="switch" data-setting="reminder.on" ${state.settings.reminder.on ? 'checked' : ''}></span></div>` : ''}
        ${sw('unlockAll', 'Unlock Everything', 'Open every line and station now.')}
      </div></section>
      <section class="section"><h2 class="h2">Backup</h2><p class="muted" style="margin-bottom:10px">${NN.account.signedIn() ? 'Your progress syncs to your account automatically. You can also copy a backup by hand.' : 'Progress lives on this device. Copy it to move to another device, then paste it there.'}</p>
        <textarea id="backup" aria-label="Progress Backup" placeholder="Paste a backup here to restore it."></textarea>
        <div class="row" style="margin-top:10px"><button class="btn dark small" data-act="export">Copy My Progress</button><button class="btn ghost small" data-act="import">Restore</button></div></section>
      <section class="section"><h2 class="h2">About & Legal</h2>
        ${missing.length ? `<p class="muted" style="margin-bottom:10px"><mark class="todo">Publisher Details Missing</mark> Fill in js/config.js before publishing.</p>` : ''}
        <div class="list-links">${[['privacy', 'Privacy Policy'], ['terms', 'Terms of Use'], ['storage', 'Cookies & Storage'], ['credits', 'Credits & Licences']].map(([k, n]) => `<button data-legal="${k}">${n}${ICON.chev}</button>`).join('')}</div>
        <div class="row" style="margin-top:16px"><button class="btn ghost small" data-act="reset">Delete All My Data</button></div></section>
      ${footer()}
    </div>`;
  }

  function renderLegal(doc) {
    const fn = LEGAL[doc];
    if (!fn) return go('home');
    $app.innerHTML = `<div class="legal"><button class="btn small ghost" data-act="back">← Back</button>${fn()}${LEGAL.missing().length ? '<p class="muted" style="margin-top:30px">Draft: the highlighted details still need filling in (see js/config.js).</p>' : ''}</div>`;
    document.title = 'Legal · Ekigo';
    window.scrollTo(0, 0);
  }

  // ================================================================ onboarding
  let onb = { step: 0, goal: 30, speak: true, write: true, level: 0, remind: false, time: '19:00' };
  function renderOnboarding() {
    const steps = PF.canRemind() ? 6 : 5;
    const s = onb.step;
    const dots = `<div class="onb-dots">${Array.from({ length: steps }, (_, i) => `<i class="${i === s ? 'on' : ''}"></i>`).join('')}</div>`;
    const choice = (attr, val, pressed, glyph, title, sub) => `<button class="choice" data-onb="${attr}" data-val="${val}" aria-pressed="${pressed}"><span class="g" lang="ja">${glyph}</span><span>${title}<small>${sub}</small></span><span class="tick">${ICON.check}</span></button>`;
    let body;
    if (s === 0) {
      body = `<h1>Learn Japanese, one station at a time.</h1><p class="lead">Read it, say it, write it. Short daily lessons from your first あ to real conversations, with Kuro the station cat.</p>
        <div class="onb-foot"><button class="btn wide" data-onbnext>Get Started</button>${NN.account.available() ? '<button class="btn ghost wide" data-acct="go" data-to="login">I Already Have an Account</button>' : ''}</div>`;
    } else if (NN.account.required() && s === steps - 1) {
      body = `${dots}<h1>You're all set.</h1><p class="lead">No ads and no tracking. Your progress is saved on this device and backed up, encrypted, to your account. The microphone is only used when you tap it in a speaking exercise.</p>
        <div class="onb-foot"><button class="btn wide" data-onbdone>Start Learning</button></div>`;
    } else if (s === 1) {
      body = `${dots}<h1>Which train are you catching?</h1><p class="lead">Pick a daily pace. Every lesson moves Kuro's train down the line; you can change trains whenever you like.</p><div class="choices">
        ${GOALS.map((g) => choice('goal', g.km, onb.goal === g.km, g.glyph, `${g.name} <span lang="ja" class="muted">${g.ja}</span> · ${g.km} km`, g.time)).join('')}
        </div><div class="onb-foot"><button class="btn wide" data-onbnext>Continue</button></div>`;
    } else if (s === 2) {
      body = `${dots}<h1>What do you want to practise?</h1><p class="lead">Reading is the core of every station. Speaking and writing are optional: skip them now and they'll wait for you in Practice.</p><div class="choices">
        <button class="choice" aria-pressed="true" disabled><span class="g" lang="ja">読</span><span>Reading & Listening<small>Always included.</small></span><span class="tick">${ICON.check}</span></button>
        ${choice('speak', '', onb.speak, '話', 'Speaking', 'Say phrases aloud and get feedback.')}
        ${choice('write', '', onb.write, '書', 'Writing', 'Trace kana and kanji with your finger.')}
        </div><div class="onb-foot"><button class="btn wide" data-onbnext>Continue</button></div>`;
    } else if (s === 3) {
      body = `${dots}<h1>Where should we start?</h1><p class="lead">Already know some? Take a short test and skip ahead.</p><div class="choices">
        ${choice('level', 0, onb.level === 0, 'あ', 'I\'m brand new', 'Start from the very first character.')}
        ${choice('level', 1, onb.level === 1, 'か', 'I can read hiragana', 'Take the hiragana test first.')}
        ${choice('level', 2, onb.level === 2, 'カ', 'I can read hiragana and katakana', 'Take a skip-ahead test for both scripts.')}
        </div><div class="onb-foot"><button class="btn wide" data-onbnext>Continue</button></div>`;
    } else if (s === 4 && PF.canRemind()) {
      body = `${dots}<h1>Want a daily reminder?</h1><p class="lead">Little and often is how languages stick. We'll send one quiet notification a day.</p>
        <div class="card"><div class="setting"><span>Remind Me at<small>You can change or turn this off in Me.</small></span><input type="time" value="${esc(onb.time)}" data-onbtime aria-label="Reminder Time"></div></div>
        <div class="onb-foot"><button class="btn wide" data-onbremind="yes">${ICON.bell} Turn On Reminders</button><button class="btn ghost wide" data-onbremind="no">Not Now</button></div>`;
    } else {
      body = `${dots}<h1>Your privacy, simply.</h1><p class="lead">No ads and no tracking. Your progress stays on this device unless you choose to create an account to sync it. The microphone is only used when you tap it in a speaking exercise.</p>
        <div class="onb-foot"><button class="btn wide" data-onbdone>Agree & Start Learning</button>
        <p class="consent">By continuing you agree to the <a href="#legal-terms" data-peek="terms">Terms of Use</a> and confirm you've read the <a href="#legal-privacy" data-peek="privacy">Privacy Policy</a>.</p></div>`;
    }
    $app.innerHTML = `<div class="onb"><div class="onb-art">${ART.hero(sceneTod())}${ART.cat(s === 0 ? 'happy' : s === steps - 1 ? 'cheer' : 'curious')}</div><div class="onb-body">${body}</div></div>`;
    ART.fitAll();
    window.scrollTo(0, 0);
  }
  async function finishOnboarding() {
    state.settings.goal = onb.goal;
    state.settings.skills = { speak: onb.speak, write: onb.write };
    state.settings.reminder = { on: onb.remind, time: onb.time };
    state.placementQueue = onb.level === 2 ? ['H', 'K'] : onb.level === 1 ? ['H'] : [];
    state.accepted = { at: new Date().toISOString(), terms: CFG.effectiveDate };
    state.onboarded = true;
    save();
    if (onb.remind) await PF.setReminder(true, onb.time);
    go('home');
  }

  // ================================================================ sessions
  let session = null;
  const ctx = () => ({ known: new Set(Object.keys(state.srs).filter((id) => items[id])), audio: state.settings.audio && speech.available(), srs: state.srs });

  function runSpec(spec) {
    const [skill, id] = spec.split(':');
    const l = lessonById(id);
    if (!l) return;
    if (!stationUnlocked(l) && !cleared(l)) return toast('This station isn\'t open yet.');
    state.lastLine = l.line.id;
    if (skill === 'read') return begin({ kind: 'read', lesson: l, color: l.line.color, queue: EX.forLesson(l, ctx()) });
    if (skill === 'speak') return begin({ kind: 'speak', lesson: l, color: l.line.color, queue: EX.forSpeak(l) });
    if (skill === 'write') {
      const q = EX.forWrite(l, NN.strokes);
      if (!q.length) return toast('Nothing to write in this station.');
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
    if (!s.queue.length) return toast('Nothing to practise here yet.');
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
    confirmBox({ title: 'Leave this session?', body: 'Your answers so far in this session won\'t be saved.', ok: 'Leave', cancel: 'Keep Going', danger: true, run: () => { speech.stop(); session = null; render(); } });
  }

  // ---------------------------------------------------------------- exercise rendering
  const skillOfSession = () => ({ read: 'read', review: 'read', testout: 'read', speak: 'speak', write: 'write' }[session.kind]);
  function renderExercise() {
    const ex = cur();
    const pct = (session.i / session.queue.length) * 100;
    const tag = { review: '復習 Review', testout: '試 Test', read: session.lesson?.story ? '読 Story' : '読 Read', speak: '話 Speak', write: '書 Write' }[session.kind];
    $app.innerHTML = `<div class="lesson" style="--c:${session.color}">
      <div class="lesson-top"><button class="icon-btn" data-act="quit" aria-label="Leave">${ICON.close}</button>
        <div class="rail" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="Progress"><div class="rail-fill" style="width:${pct}%"></div><span style="position:absolute;inset:0">${train(session.color).replace('class="train"', `class="train" style="left:${Math.max(pct, 5)}%"`)}</span></div>
        <span class="skill-tag">${tag}</span></div>
      <main class="stage" id="stage">${body(ex)}</main>
      <footer class="actionbar" id="bar">${foot(ex)}</footer>
    </div>`;
    document.title = (session.lesson ? session.lesson.title : 'Practice') + ' · Ekigo';
    afterRender(ex);
  }
  function afterRender(ex) {
    if (ex.kind === 'intro' || (ex.kind === 'choice' && ex.mode === 'listen') || (ex.kind === 'build' && ex.mode === 'listen') || ex.kind === 'speak') setTimeout(() => say(ex.item), 280);
    if (ex.kind === 'type' || ex.kind === 'compose') setTimeout(() => document.getElementById('typed')?.focus(), 60);
    if (ex.kind === 'write') mountWrite(ex);
  }
  function rerenderStage() { $app.querySelector('#stage').innerHTML = body(cur()); }
  function rerenderBar(cls = '') { const bar = $app.querySelector('#bar'); bar.className = 'actionbar ' + cls; bar.innerHTML = foot(cur()); }

  const speakBtns = (item, size = '') => `<div class="speak-row"><button class="speak ${size}" data-say="${esc(item.id)}" aria-label="Play Audio">${ICON.speaker}</button>${size === 'huge' || size === 'big' ? `<button class="speak small" data-say-slow="${esc(item.id)}" aria-label="Play Slowly">${ICON.slow}</button>` : ''}</div>`;

  function body(ex) {
    const it = ex.item;
    switch (ex.kind) {
      case 'grammar': {
        const g = ex.grammar;
        return `<div class="grammar-card"><header class="seigaiha" style="--c:${session.color}"><small>Grammar Note</small><h2>${esc(g.title)}</h2></header><div class="body"><p>${esc(g.body)}</p>${g.examples.map(([j, e]) => `<div class="ex"><button class="speak small" data-say-text="${esc(j)}" aria-label="Play">${ICON.speaker}</button><div><span lang="ja">${esc(j)}</span><div class="muted">${esc(e)}</div></div></div>`).join('')}</div></div>`;
      }
      case 'intro': {
        const note = it.note || (it.type === 'kana' ? `Sounds like “${it.romaji}”.` : '');
        return `<div class="prompt">New ${kindWord(it)}</div><div class="focus ${it.type === 'kana' ? 'kana' : ''}">
          ${it.type === 'kanji' ? `<span class="kicker-chip">Kanji ${esc(it.kanji)}</span>` : ''}
          ${jp(it, { romaji: false })}<div class="rom">${esc(romText(it))}</div>
          ${it.type !== 'kana' ? `<div class="en">${esc(it.en)}</div>` : ''}
          ${note ? `<p class="note">${esc(note)}</p>` : ''}
          ${audioOn() ? speakBtns(it, 'big') : ''}</div>`;
      }
      case 'choice': return choiceBody(ex);
      case 'match': return matchBody(ex);
      case 'type': {
        const reading = ex.mode === 'reading';
        return `<div class="prompt">${reading ? `How do you read this ${kindWord(it)}?` : `Type <q>${esc(stop(it.en, ''))}</q> in Japanese.`}</div>
          ${reading ? `<div class="focus ${it.type === 'kana' ? 'kana' : ''}">${jp(it, { romaji: false, furigana: false })}</div>` : ''}
          <div class="type-box"><input id="typed" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="Type in romaji or kana." aria-label="Your Answer" value="${esc(session.sel)}" ${session.answered ? 'disabled' : ''}>
          <div class="preview" id="preview" lang="ja" aria-live="polite">${esc(K.typedToKana(session.sel))}</div></div>`;
      }
      case 'compose': return `<div class="prompt">Type this sentence in Japanese.</div><div class="focus"><div class="en">${esc(it.en)}</div>${it.note ? `<p class="note">${esc(it.note)}</p>` : ''}</div>
          <div class="type-box"><input id="typed" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="Type in romaji or kana, e.g. watashi wa…" aria-label="Your Sentence" value="${esc(session.sel)}" ${session.answered ? 'disabled' : ''}>
          <div class="preview" id="preview" lang="ja" aria-live="polite">${esc(K.typedToKana(session.sel))}</div></div>`;
      case 'build': return buildBody(ex);
      case 'story': return storyBody(ex);
      case 'quiz': return `<div class="prompt">${esc(ex.question)}</div><div class="options one">${ex.options.map((o, i) => {
        let cls = '';
        if (session.answered) { if (o === ex.answer) cls = 'right'; else if (o === session.sel) cls = 'wrong'; }
        return `<button class="opt ${cls}" data-quiz="${i}" aria-pressed="${session.sel === o}" ${session.answered ? 'disabled' : ''}><span class="k">${i + 1}</span><span>${esc(o)}</span></button>`;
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
      prompt = it.type === 'kana' ? 'Which sound is this?' : 'What does this mean?';
      focus = `<div class="focus ${it.type === 'kana' ? 'kana' : ''}">${jp(it, { romaji: it.type !== 'kana' && !it.kanjiFocus && state.settings.romaji, furigana: fur, punct: true })}${it.type !== 'kana' && audioOn() ? speakBtns(it, 'small') : ''}</div>`;
    } else if (ex.mode === 'recall') {
      prompt = `Which is <q>${esc(meaning(it))}</q>?`;
    } else {
      prompt = 'Which one did you hear?';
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
    return `<div class="prompt">Connect each pair.</div><div class="match"><div class="col">${ex.left.map((id) => btn('left', id)).join('')}</div><div class="col">${ex.right.map((id) => btn('right', id)).join('')}</div></div>`;
  }

  const tileFace = (ex, t) => (ex.mode === 'en' ? `<span>${esc(t.text)}</span>` : `<span class="jp" lang="ja">${ruby(t.jp, t.reading, state.settings.furigana)}</span>${state.settings.romaji ? `<span class="rom">${esc(t.romaji)}</span>` : ''}`);
  function buildBody(ex) {
    const it = ex.item;
    const prompt = { en: 'What does this sentence mean?', jp: 'Build this in Japanese.', listen: 'Build the sentence you hear.' }[ex.mode];
    const focus = ex.mode === 'en' ? `<div class="focus">${jp(it)}${audioOn() ? speakBtns(it, 'small') : ''}</div>`
      : ex.mode === 'jp' ? `<div class="focus"><div class="en">${esc(it.en)}</div></div>` : `<div class="focus">${speakBtns(it, 'huge')}</div>`;
    const chosen = session.sel.map((ti) => `<button class="tok" data-unpick="${ti}" ${session.answered ? 'disabled' : ''}>${tileFace(ex, ex.tiles[ti])}</button>`).join('');
    const bank = ex.tiles.map((t, ti) => `<button class="tok ${session.sel.includes(ti) ? 'used' : ''}" data-pick="${ti}" ${session.answered ? 'disabled' : ''}>${tileFace(ex, t)}</button>`).join('');
    return `<div class="prompt">${prompt}</div>${focus}<div class="answer-area" aria-label="Your Answer">${chosen}</div><div class="bank">${bank}</div>`;
  }

  let showTr = false;
  function storyBody(ex) {
    const l = ex.lesson;
    const lines = l.lines.map((id) => items[id]);
    const dialogue = lines.some((s) => s.speaker);
    return `<div class="story ${showTr ? 'show-tr' : ''}" style="--c:${session.color}"><div class="row" style="justify-content:space-between"><h2>${esc(l.title)}</h2>
        <div class="row">${audioOn() ? `<button class="btn small" data-act="playall">${ICON.speaker} Play All</button>` : ''}<button class="btn small ghost" data-act="tr">${showTr ? 'Hide' : 'Show'} English</button></div></div>
      <p class="muted" style="font-size:14px">Tap a line to hear it. Read it through, then answer the questions.</p>
      ${lines.map((s) => `<div class="sline ${s.speaker || 'A'}">${dialogue ? `<span class="who">${esc(s.speaker || '')}</span>` : ''}<button class="bubble" data-say="${esc(s.id)}">${jp(s, { punct: true })}<span class="tr">${esc(s.en)}</span></button></div>`).join('')}
    </div>`;
  }

  function speakBody(ex) {
    const it = ex.item;
    const sp = session.sel;
    let zone;
    if (sp.self) {
      zone = `<div class="mic-zone"><p class="muted" style="text-align:center">Listen, then say it aloud${typeof MediaRecorder !== 'undefined' ? '. Record yourself to compare' : ''}.</p>
        <div class="row" style="justify-content:center">${audioOn() ? `<button class="btn ghost small" data-say="${esc(it.id)}">${ICON.speaker} Listen</button>` : ''}${typeof MediaRecorder !== 'undefined' && navigator.mediaDevices ? `<button class="btn ghost small" data-act="record">${session.extra?.rec ? '■ Stop' : ICON.mic + ' Record me'}</button>${session.extra?.url ? '<button class="btn ghost small" data-act="playme">▶ Play Me</button>' : ''}` : ''}</div></div>`;
    } else {
      const meter = sp.status === 'done' ? `<div class="meter"><i style="width:${Math.round(sp.score * 100)}%"></i></div><div class="heard">${sp.heard.length ? `We heard: <span lang="ja">${esc(sp.heard[0])}</span>` : 'We didn\'t catch that.'}</div>` : '';
      zone = `<div class="mic-zone"><button class="mic ${sp.status === 'listening' ? 'listening' : ''}" data-act="mic" aria-label="${sp.status === 'listening' ? 'Listening' : 'Tap and Speak'}" ${session.answered ? 'disabled' : ''}>${ICON.mic}</button>
        <div class="muted" style="font-weight:800">${sp.status === 'listening' ? 'Listening… speak now.' : sp.status === 'done' && !session.answered ? 'Close! Tap to try again.' : session.answered ? '' : 'Tap the microphone and speak.'}</div>${meter}</div>`;
    }
    return `<div class="prompt">Say this aloud.</div><div class="focus">${jp(it)}<div class="en">${esc(it.en)}</div>${audioOn() ? speakBtns(it, 'big') : ''}</div>${zone}`;
  }

  function writeBody(ex) {
    const it = ex.item;
    const prompt = ex.mode === 'trace'
      ? (it.type === 'kana' ? `Trace <q>${esc(it.jp)}</q> (${esc(it.romaji)}).` : `Trace <q>${esc(ex.text)}</q> (${esc(stop(it.en, ''))}).`)
      : (it.type === 'kana' ? `Write the ${it.script} for <q>${esc(it.romaji)}</q>.` : it.type === 'kanji' ? `Write the kanji for <q>${esc(it.en)}</q> <span lang="ja">(${esc(it.reading)})</span>.` : `Write <q>${esc(stop(it.en, ''))}</q> <span lang="ja">(${esc(it.reading)})</span>.`);
    return `<div class="prompt">${prompt}</div><div class="write-wrap"><div id="padhost"></div>
      <div class="pad-tools"><button class="btn small ghost" data-pad="demo">${ICON.replay} Stroke Order</button><button class="btn small ghost" data-pad="hint">${ICON.hint} Hint</button><button class="btn small ghost" data-pad="restart">Clear</button></div></div>`;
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
      if (ex.kind === 'intro' || ex.kind === 'grammar') return `<div class="inner"><button class="btn" data-act="next">${ex.kind === 'grammar' ? 'Got It' : 'Continue'}</button></div>`;
      if (ex.kind === 'story') return `<div class="inner"><button class="btn" data-act="next">I've Read It</button></div>`;
      if (ex.kind === 'match') return `<div class="inner"><span class="muted" style="flex:1;font-weight:700">Pick one from each side.</span><button class="btn ghost small" data-act="skip-ex">Skip</button></div>`;
      if (ex.kind === 'speak') return `<div class="inner">${session.sel.self ? '<button class="btn ghost" data-act="skip-ex">Skip</button><button class="btn" data-act="said">I Said It</button>' : `<button class="btn ghost" data-act="skip-ex">Skip Speaking for Now</button>${session.sel.tries >= 2 ? '<button class="btn" data-act="said">Continue</button>' : ''}`}</div>`;
      if (ex.kind === 'write') return `<div class="inner"><button class="btn ghost" data-act="skip-ex">Skip This One</button></div>`;
      return `<div class="inner">${ex.kind === 'type' || ex.kind === 'compose' ? '<button class="btn ghost" data-act="dunno">I Don\'t Know</button>' : ''}<button class="btn" data-act="check" ${canCheck(ex) ? '' : 'disabled'}>Check</button></div>`;
    }
    const ok = session.result;
    const praise = ['Right on schedule!', 'Spot on!', 'すごい！', 'All aboard!', 'いいね！', 'Clean run!', 'よし！'];
    const it = ex.item;
    let ans = '';
    if (ex.kind === 'match') ans = ok ? 'All pairs matched.' : 'Matched with a few slips. They\'ll come back in reviews.';
    else if (ex.kind === 'quiz') ans = esc(ex.answer);
    else if (ex.kind === 'write') ans = ok ? `Clean strokes${session.extra?.writeMisses ? ` (${session.extra.writeMisses} retr${session.extra.writeMisses > 1 ? 'ies' : 'y'})` : ''}.` : 'Finished, but some strokes needed help. Practise it again in the Write tab.';
    else if (ex.kind === 'speak') ans = session.sel.self ? 'Keep practising out loud — it builds confidence.' : ok ? `Pronunciation match ${Math.round(session.sel.score * 100)}%.` : 'Keep practising this one.';
    else if (it.type === 'sentence') ans = `<div>${jp(it, { romaji: false })}<span class="rom">${esc(romText(it))}</span></div><div>${esc(it.en)}</div>`;
    else if (it.type === 'kana') ans = `<span class="jp" lang="ja">${esc(it.jp)}</span><span class="rom">${esc(it.romaji)}</span>`;
    else ans = `<span class="jp" lang="ja">${ruby(it.jp, it.reading, true)}</span><span class="rom">${esc(it.romaji)}</span> = ${esc(it.en)}`;
    const note = !ok && it && it.note ? `<div class="note" style="margin:4px 0 0">${esc(it.note)}</div>` : '';
    return `<div class="inner"><div class="fb"><span class="hanko" aria-hidden="true">${ok ? '◯' : '✕'}</span><div><h3>${ok ? praise[Math.floor(Math.random() * praise.length)] : ex.kind === 'speak' || ex.kind === 'write' ? 'Keep Going' : 'Not Quite'}</h3><div class="ans">${ok || ex.kind === 'speak' || ex.kind === 'write' || ex.kind === 'match' ? '' : 'Answer: '}${ans}</div>${note}</div></div>
      <button class="btn ${ok ? 'ok' : 'bad'}" data-act="next">Continue</button></div>`;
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
      toast(e.message === 'permission' || /not-allowed|denied/i.test(e.message) ? 'Microphone access was refused, so we\'ll check yourself instead.' : 'Speech recognition isn\'t available here, so you\'ll check yourself.');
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
    } catch (e) { toast('Recording isn\'t available here.'); }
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
    let xp = 0, title = 'Station reached!', sub = '', headline = '', nextBtn = '';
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
      title = l.story ? 'Story finished!' : first ? 'Station reached!' : 'Station revisited!';
      const nextSkill = l.skills.find((k) => k !== 'read' && skillOn(k) && !skillDone(l, k));
      const following = nextLesson();
      if (nextSkill) nextBtn = `<button class="btn" data-run="${nextSkill}:${l.id}">${ART.SKILL[nextSkill].verb}</button>`;
      if (following) nextBtn += `<button class="btn ${nextSkill ? 'ghost' : ''}" data-run="read:${following.id}">Next: ${esc(following.title)}</button>`;
      headline = `<div class="route">${roundel(l)}<div><b>${esc(l.title)}</b><span class="sub">${esc(l.line.name)}</span></div></div>`;
    } else if (s.kind === 'review') {
      s.first.forEach((ok, id) => SRS.grade(state.srs, id, ok, now));
      xp = Math.max(1, right);
      title = 'Review complete!';
      headline = `<div><b>Review</b><span class="sub">${total} Items Refreshed</span></div>`;
    } else if ((s.kind === 'speak' || s.kind === 'write') && s.first.size === 0) {
      title = 'Saved for Later';
      sub = 'You skipped everything, so this practice is still waiting for you under "Saved for Later".';
      headline = `<div class="route">${roundel(s.lesson)}<div><b>${esc(s.lesson.title)}</b><span class="sub">${esc(s.lesson.line.name)}</span></div></div>`;
    } else if (s.kind === 'speak' || s.kind === 'write') {
      const l = s.lesson;
      const r = rec(l)[s.kind] || { times: 0, best: 0 };
      setRec(l, { [s.kind]: { times: r.times + 1, best: Math.max(r.best, acc), at: now } });
      xp = r.times ? 4 : 8;
      title = s.kind === 'speak' ? 'Well spoken!' : 'Beautifully written!';
      headline = `<div class="route">${roundel(l)}<div><b>${esc(l.title)}</b><span class="sub">${s.kind === 'speak' ? '話 Speaking' : '書 Writing'} · ${esc(l.line.name)}</span></div></div>`;
      const other = l.skills.find((k) => k !== 'read' && k !== s.kind && skillOn(k) && !skillDone(l, k));
      if (other) nextBtn = `<button class="btn" data-run="${other}:${l.id}">${ART.SKILL[other].verb}</button>`;
      const following = nextLesson();
      if (following) nextBtn += `<button class="btn ${other ? 'ghost' : ''}" data-run="read:${following.id}">Next: ${esc(following.title)}</button>`;
    } else if (s.kind === 'testout') {
      const pass = right >= Math.ceil(total * 0.8);
      const line = s.line;
      if (pass) {
        state.testedOut[line.id] = true;
        line.lessons.forEach((l) => {
          l.items.forEach((id) => { SRS.learn(state.srs, id, now); state.srs[id].box = Math.max(state.srs[id].box, 2); });
          if (!readDone(l)) setRec(l, { read: { times: 0, best: acc, at: now, tested: true }, skipped: false });
        });
        xp = 20; title = 'Test passed!'; sub = `${line.name} is complete. On to the next line!`;
      } else {
        xp = 3; title = 'Not This Time'; sub = `You got ${right} of ${total}. Ride the ${line.name} from the start; you'll fly through it.`;
      }
      state.placementQueue = pass ? state.placementQueue.filter((id) => id !== line.id) : [];
      headline = `<div class="route"><span class="emblem seigaiha" style="--c:${line.color}"><span>${esc(line.motif)}</span></span><div><b>${esc(line.name)} Test</b><span class="sub">${right}/${total} Correct · Pass Mark 80%</span></div></div>`;
      if (pass && state.placementQueue.length) nextBtn = `<button class="btn" data-testout="${state.placementQueue[0]}">Next Test: ${esc(lineById(state.placementQueue[0]).name)}</button>`;
    }
    addXP(xp);
    const stamps = awardStamps();
    save();
    const goalHit = !prevGoal && todayXP() >= state.settings.goal;
    const secs = Math.round((now - s.start) / 1000);
    session = null;
    $app.innerHTML = `<div class="done-screen"><canvas aria-hidden="true"></canvas>
      ${ART.cat(s.mistakes === 0 ? 'cheer' : 'happy')}
      <div><h1>${title}</h1><p style="margin-top:6px">${esc(sub || (s.mistakes === 0 ? 'A perfect run. Kuro the station cat approves.' : 'Anything you missed will come back in reviews until it sticks.'))}</p></div>
      ${goalHit ? '<div class="goal-hit">Today\'s journey is complete! 到着</div>' : ''}
      ${stamps.map((st) => `<div class="new-stamp">${ART.stamp(st.glyph, st.sub, '#ffd166', true)}<span>New Stamp: ${esc(st.label)}</span></div>`).join('')}
      <div class="kippu"><header>${headline}<span class="kippu-side"><span class="sub" lang="ja">${{ read: 'とうちゃく', review: 'ふくしゅう', speak: 'はなす', write: 'かく', testout: 'しけん' }[s.kind]}</span><span class="punch">${dayKey().slice(5).replace('-', '/')}</span></span></header>
        <div class="cells"><div><b>+${xp}</b><span>km</span></div><div><b>${acc}%</b><span>${s.kind === 'speak' ? 'Spoken' : 'Accuracy'}</span></div><div><b>${Math.floor(secs / 60)}:${pad2(secs % 60)}</b><span>Time</span></div></div></div>
      <div class="row" style="justify-content:center">${nextBtn}<button class="btn ${nextBtn ? 'ghost' : ''}" data-act="home">Back to the Map</button></div>
    </div>`;
    ART.petals($app.querySelector('.done-screen canvas'), s.mistakes === 0 || stamps.length ? 3200 : 1800);
    $app.querySelector('.done-screen .btn')?.focus({ preventScroll: true });
  }

  // ================================================================ events
  $app.addEventListener('click', (e) => {
    if (NN.examUI.onClick(e)) return;
    const t = e.target.closest('button, a[data-peek]');
    if (!t) return;
    const d = t.dataset;

    // onboarding
    if (d.onbnext !== undefined) {
      if (onb.step === 0 && NN.account.gated()) return NN.account.open('gate', { returnTo: 'home' }); // sign in first
      onb.step += 1;
      return renderOnboarding();
    }
    if (d.onb) {
      if (d.onb === 'goal') onb.goal = Number(d.val);
      if (d.onb === 'level') onb.level = Number(d.val);
      if (d.onb === 'speak' || d.onb === 'write') onb[d.onb] = !onb[d.onb];
      return renderOnboarding();
    }
    if (d.onbremind) { onb.remind = d.onbremind === 'yes'; onb.step += 1; return renderOnboarding(); }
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
    if (d.theme !== undefined && t.closest('.segs')) { state.settings.theme = d.theme; save(); applyTheme(); return render(); }
    if (d.scene !== undefined) {
      state.settings.theme = nightNow() ? 'light' : 'dark';
      save(); applyTheme(); render();
      document.querySelector('[data-scene]')?.focus({ preventScroll: true });
      return toast(state.settings.theme === 'dark' ? 'Night mode on. Choose Auto in Me to follow the clock again.' : 'Day mode on. Choose Auto in Me to follow the clock again.');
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
      case 'back': return history.length > 1 ? history.back() : go('me');
      case 'drop-placement': state.placementQueue = []; save(); return render();
      case 'export': return exportProgress();
      case 'import': return importProgress();
      case 'reset': return confirmBox({
        title: 'Delete all your data?',
        body: NN.account.signedIn()
          ? 'This erases your progress, streak, review schedule and settings from this device and logs you out here. Your account and its synced copy stay on the server; delete those in Account → Delete My Account.'
          : 'This permanently erases your progress, streak, review schedule and settings from this device.',
        ok: 'Delete Everything', danger: true,
        run: async () => {
          if (NN.account.signedIn()) { try { await NN.api.call('POST', '/v1/auth/logout', {}); } catch (e) { /* offline: forget the token anyway */ } NN.api.store(null); }
          wipeLocal(); go('home'); toast('All data deleted from this device.');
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
        if (!r.ok && e.target.checked) { state.settings.reminder.on = false; toast(r.reason === 'denied' ? 'Notifications are blocked in your phone settings.' : 'Couldn\'t set a reminder.'); }
        else if (e.target.checked) toast(`Reminder set for ${state.settings.reminder.time} every day.`);
      }
      save(); return render();
    }
    if (e.target.dataset.remindtime !== undefined) {
      state.settings.reminder.time = e.target.value || '19:00';
      if (state.settings.reminder.on) await PF.setReminder(true, state.settings.reminder.time);
      save();
    }
    if (e.target.dataset.onbtime !== undefined) onb.time = e.target.value || '19:00';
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
    try { await navigator.clipboard.writeText(text); toast('Progress copied to clipboard.'); } catch (e) { area.select(); toast('Select the text above and copy it.'); }
  }
  function importProgress() {
    const area = document.getElementById('backup');
    try {
      const s = hydrate(area.value);
      if (!s.srs || !s.done) throw new Error('bad');
      state = s; state.onboarded = true;
      save(); applyTheme(); render();
      toast('Progress restored.');
    } catch (e) { toast('That doesn\'t look like an Ekigo backup.'); }
  }

  // ================================================================ boot
  async function boot() {
    if (!localStorage.getItem?.(KEY) && PF.isNative()) {
      const raw = (await PF.restore(KEY)) || (await PF.restore(OLD_KEYS[0]));
      if (raw) try { state = hydrate(raw); } catch (e) { /* ignore */ }
    }
    applyTheme();
    NN.account.init({
      getState: () => state,
      setState: (s) => { state = hydrate(JSON.stringify(s)); applyTheme(); },
      saveLocal, wipeLocal, render, toast, overlay, confirmBox, go, route,
      refresh: () => { if (!session && route() !== 'account') render(); },
      // After signing in for the first time: carry on with the setup questions.
      continueOnboarding: () => { onb.step = Math.max(1, onb.step); if (route() !== 'home') go('home'); else render(); },
      backToWelcome: () => { onb.step = 0; if (route() !== 'home') go('home'); else render(); },
      icon: ICON.me, chev: ICON.chev,
    });
    NN.examUI.init({ getState: () => state, save, render, toast, overlay, confirmBox, go, addXP, awardStamps, ICON });
    speech.onChange(() => { if (!session && route() === 'me') render(); });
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
