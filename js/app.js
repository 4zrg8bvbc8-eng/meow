/* Neko Nihongo: UI, state and lesson flow. */
(function () {
  'use strict';
  const NN = window.NN;
  const { course, kana: K, srs: SRS, speech, ex: EX } = NN;
  const { items } = course;
  const $app = document.getElementById('app');
  const STORE_KEY = 'neko-nihongo:v1';

  // ---------------------------------------------------------------- state
  const defaults = () => ({
    v: 1, xp: 0, xpByDay: {}, streak: 0, best: 0, lastDay: null, done: {}, srs: {},
    settings: { furigana: true, romaji: true, audio: true, sfx: true, goal: 30, unlockAll: false },
  });
  let storageOk = true;
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        const d = defaults();
        return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
      }
    } catch (e) { storageOk = false; }
    return defaults();
  }
  let state = load();
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); storageOk = true; } catch (e) { storageOk = false; }
  }

  // ---------------------------------------------------------------- dates & XP
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const shiftDay = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n)); };
  function streakNow() {
    const t = dayKey();
    return state.lastDay === t || state.lastDay === shiftDay(t, -1) ? state.streak : 0;
  }
  const todayXP = () => state.xpByDay[dayKey()] || 0;
  function addXP(n) {
    const t = dayKey();
    if (state.lastDay !== t) {
      state.streak = state.lastDay === shiftDay(t, -1) ? state.streak + 1 : 1;
      state.lastDay = t;
    }
    state.best = Math.max(state.best || 0, state.streak);
    state.xp += n;
    state.xpByDay[t] = (state.xpByDay[t] || 0) + n;
    const cutoff = shiftDay(t, -60);
    Object.keys(state.xpByDay).forEach((k) => { if (k < cutoff) delete state.xpByDay[k]; });
  }

  // ---------------------------------------------------------------- progress
  const isUnlocked = (l) => state.settings.unlockAll || l.index === 0 || !!state.done[l.id] || !!state.done[course.lessons[l.index - 1].id];
  const nextLesson = () => course.lessons.find((l) => !state.done[l.id] && isUnlocked(l)) || null;
  const dueCount = () => SRS.dueIds(state.srs).length;
  const learnedCount = () => Object.keys(state.srs).length;

  // ---------------------------------------------------------------- html helpers
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function ruby(jp, reading, furigana) {
    if (!furigana || !K.hasKanji(jp) || jp === reading) return esc(jp);
    let p = 0;
    while (p < jp.length && p < reading.length && jp[p] === reading[p]) p++;
    let s = 0;
    while (s < jp.length - p && s < reading.length - p && jp[jp.length - 1 - s] === reading[reading.length - 1 - s]) s++;
    return esc(jp.slice(0, p)) + `<ruby>${esc(jp.slice(p, jp.length - s))}<rt>${esc(reading.slice(p, reading.length - s))}</rt></ruby>` + esc(jp.slice(jp.length - s));
  }

  /** Japanese for an item. opts: furigana, romaji (booleans) */
  function jp(item, opts = {}) {
    const fur = opts.furigana ?? state.settings.furigana;
    const rom = opts.romaji ?? state.settings.romaji;
    const body = item.type === 'sentence'
      ? item.tokens.map((t) => ruby(t.jp, t.reading, fur)).join('')
      : ruby(item.jp, item.reading, fur);
    return `<span class="jp" lang="ja">${body}</span>` + (rom ? `<span class="rom">${esc(item.romaji)}</span>` : '');
  }
  const spoken = (item) => (item.type === 'sentence' ? item.jp : item.reading);
  const say = (item, slow) => { if (state.settings.audio) speech.speak(spoken(item), { slow }); };
  const meaning = (item) => (item.type === 'kana' ? item.romaji : item.en);

  const ICON = {
    route: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 3v18M18 3v18"/><circle cx="6" cy="7" r="2.4" fill="currentColor"/><circle cx="18" cy="16" r="2.4" fill="currentColor"/><path d="M6 12c0 3 12 0 12 4"/></svg>',
    review: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="6" width="13" height="15" rx="2"/><path d="M8 3h10a2 2 0 0 1 2 2v13"/><path d="M8 13.5l2 2 4-4.5"/></svg>',
    me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
    slow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17h15a3 3 0 0 0 3-3v-1"/><path d="M5 17a7 7 0 0 1 14 0"/><circle cx="12" cy="13" r="2.5"/><path d="M19 13h2"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    chev: '<svg class="chev" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>',
    flame: '<svg viewBox="0 0 32 32"><path d="M16 3c1 6 8 8 8 16a8 8 0 0 1-16 0c0-5 3-7 4-10 1 3 2 4 4 4-1-4-1-7 0-10z" fill="#ff8a3d"/><path d="M16 30a4.5 4.5 0 0 1-4.5-4.5c0-3 2.5-4 3-6 1 2 6 3 6 6A4.5 4.5 0 0 1 16 30z" fill="#ffd166"/></svg>',
    review_card: '<svg viewBox="0 0 32 32"><rect x="5" y="8" width="18" height="20" rx="3" fill="#8fa3e6"/><rect x="9" y="4" width="18" height="20" rx="3" fill="#fff"/><path d="M13 14l3 3 6-6" stroke="#1d2b53" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>',
  };
  const ring = (frac) => {
    const r = 12, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac));
    return `<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="${r}" fill="none" stroke="#3a4c85" stroke-width="5"/><circle cx="16" cy="16" r="${r}" fill="none" stroke="#ffd166" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 16 16)"/></svg>`;
  };
  const train = (c) => `<svg class="train" viewBox="0 0 38 26" aria-hidden="true"><rect x="2" y="3" width="34" height="18" rx="7" fill="${c}"/><rect x="2" y="3" width="34" height="18" rx="7" fill="none" stroke="#fff" stroke-width="2"/><rect x="24" y="7" width="8" height="6" rx="2" fill="#fff"/><rect x="8" y="7" width="12" height="6" rx="2" fill="#fff" opacity=".85"/><circle cx="11" cy="23" r="2.4" fill="#555"/><circle cx="27" cy="23" r="2.4" fill="#555"/></svg>`;

  /** Kuro, the station-master cat. */
  const cat = (mood = 'happy') => `<svg viewBox="0 0 64 64" aria-hidden="true">
    <path d="M12 30 L14 9 L28 21 Z" fill="#232a44"/><path d="M52 30 L50 9 L36 21 Z" fill="#232a44"/>
    <path d="M15.5 25 L16 14 L24 21 Z" fill="#f29b8f"/><path d="M48.5 25 L48 14 L40 21 Z" fill="#f29b8f"/>
    <ellipse cx="32" cy="38" rx="22" ry="19" fill="#232a44"/>
    <path d="M17 22 Q32 12 47 22 L47 25 Q32 20 17 25 Z" fill="#e0452b"/><rect x="15" y="24" width="34" height="4" rx="2" fill="#141a30"/>
    <circle cx="32" cy="18.5" r="2.4" fill="#ffd166"/>
    ${mood === 'happy'
      ? '<path d="M21 37 q3.5 -4 7 0" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/><path d="M36 37 q3.5 -4 7 0" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
      : '<circle cx="24.5" cy="37" r="3.4" fill="#ffd166"/><circle cx="39.5" cy="37" r="3.4" fill="#ffd166"/><circle cx="24.5" cy="37" r="1.5" fill="#141a30"/><circle cx="39.5" cy="37" r="1.5" fill="#141a30"/>'}
    <path d="M30 43 h4 l-2 2.2 z" fill="#f29b8f"/><path d="M32 45.2 q-2.5 3 -5 1 M32 45.2 q2.5 3 5 1" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M8 41 h10 M9 46 l9 -2 M56 41 h-10 M55 46 l-9 -2" stroke="#8b93b8" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`;

  const roundel = (lesson, cls = '') => {
    const st = state.done[lesson.id] ? 'done' : isUnlocked(lesson) ? '' : 'locked';
    return `<span class="roundel ${st} ${cls}" style="--c:${lesson.line.color}"><b>${lesson.line.id}</b><small>${lesson.id.slice(1)}</small></span>`;
  };

  // ---------------------------------------------------------------- sound effects
  let audioCtx = null;
  function blip(ok) {
    if (!state.settings.sfx) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const now = audioCtx.currentTime;
      const notes = ok ? [660, 990] : [220, 180];
      notes.forEach((f, i) => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = ok ? 'sine' : 'triangle';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, now + i * 0.09);
        g.gain.exponentialRampToValueAtTime(0.15, now + i * 0.09 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 0.18);
        o.connect(g).connect(audioCtx.destination);
        o.start(now + i * 0.09);
        o.stop(now + i * 0.09 + 0.2);
      });
    } catch (e) { /* no audio */ }
  }

  // ---------------------------------------------------------------- modal & toast
  function modal({ title, body, actions }) {
    const el = document.createElement('div');
    el.className = 'modal';
    el.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="mtitle"><h2 id="mtitle">${esc(title)}</h2><p>${esc(body)}</p><div class="row">${actions.map((a, i) => `<button class="btn ${a.ghost ? 'ghost' : ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div></div>`;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-i]');
      if (b) { el.remove(); actions[b.dataset.i].run?.(); } else if (e.target === el) el.remove();
    });
    document.body.appendChild(el);
    el.querySelector('button').focus();
  }
  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  // ---------------------------------------------------------------- tabs
  const TABS = [
    { id: 'route', label: 'Route', icon: ICON.route },
    { id: 'review', label: 'Review', icon: ICON.review },
    { id: 'kana', label: 'Kana', icon: '<span class="jp-ico" lang="ja">あ</span>' },
    { id: 'me', label: 'Me', icon: ICON.me },
  ];
  const currentTab = () => (TABS.some((t) => '#' + t.id === location.hash) ? location.hash.slice(1) : 'route');

  function shell(tab, inner) {
    const goal = state.settings.goal;
    const due = dueCount();
    return `<div class="app">
      <nav class="nav" aria-label="Main">${TABS.map((t) => `<a href="#${t.id}" ${t.id === tab ? 'aria-current="page"' : ''}>${t.icon}<span>${t.label}</span></a>`).join('')}</nav>
      <header class="band"><div class="wrap">
        <div class="brand">${cat()}<div><h1>Neko Nihongo</h1><p lang="ja">ねこにほんご · Japanese, one stop at a time</p></div></div>
        <div class="stats">
          <div class="stat">${ICON.flame}<div><b>${streakNow()}</b><small>day streak</small></div></div>
          <div class="stat">${ring(todayXP() / goal)}<div><b>${todayXP()}/${goal}</b><small>XP today</small></div></div>
          <a class="stat" href="#review" style="color:inherit;text-decoration:none">${ICON.review_card}<div><b>${due}</b><small>to review</small></div></a>
        </div>
      </div></header>
      <main>${inner}</main>
    </div>`;
  }

  function render() {
    if (session) return renderExercise();
    const tab = currentTab();
    const view = { route: viewRoute, review: viewReview, kana: viewKana, me: viewMe }[tab];
    $app.innerHTML = shell(tab, view());
    document.title = 'Neko Nihongo';
  }

  // ---------------------------------------------------------------- route view
  function viewRoute() {
    const next = nextLesson();
    const nextCard = next
      ? `<div class="next-card" style="--c:${next.line.color}">
          <div class="kicker"><i></i>Next stop · ${esc(next.line.name)} <span lang="ja">${esc(next.line.jp)}</span></div>
          ${roundel(next, 'big here')}
          <div><h2>${esc(next.title)}</h2><p>${esc(next.tip || next.line.blurb)}</p></div>
          <div class="go"><button class="btn" data-start="${next.id}">Board this lesson</button>${dueCount() ? `<a class="btn ghost" href="#review">Review ${dueCount()} due</a>` : ''}</div>
        </div>`
      : `<div class="next-card"><div class="kicker">Terminal reached</div>${cat()}<div><h2>You've ridden every line!</h2><p>Keep your memory fresh with reviews, or replay any station.</p></div><div class="go"><a class="btn" href="#review">Review</a></div></div>`;

    const openLine = (next || course.lessons[course.lessons.length - 1]).line.id;
    const lines = course.lines.map((line) => {
      const done = line.lessons.filter((l) => state.done[l.id]).length;
      const stations = line.lessons.map((l) => {
        const unlocked = isUnlocked(l);
        const isNext = next && next.id === l.id;
        const d = state.done[l.id];
        const sub = d ? `Completed${d.times > 1 ? ` ×${d.times}` : ''} · best ${d.best}%` : isNext ? 'Next stop' : unlocked ? 'Open' : 'Locked';
        const act = !unlocked ? `<span class="lock" title="Locked">${ICON.lock}</span>`
          : `<button class="btn ${d ? 'ghost' : ''} act" data-start="${l.id}">${d ? 'Replay' : 'Start'}</button>`;
        return `<li class="station ${unlocked ? '' : 'locked'}">${roundel(l, isNext ? 'here' : '')}<div><div class="t">${esc(l.title)}</div><div class="s">${sub}</div></div>${act}</li>`;
      }).join('');
      return `<details class="line" style="--c:${line.color}" ${line.id === openLine ? 'open' : ''}>
        <summary><span class="line-code">${line.id}</span><div><h3>${esc(line.name)}<span lang="ja">${esc(line.jp)}</span></h3><p>${esc(line.blurb)}</p><div class="meter"><i style="width:${(done / line.lessons.length) * 100}%"></i></div></div><span class="count">${done}/${line.lessons.length} ${ICON.chev}</span></summary>
        <ol class="stations">${stations}</ol>
      </details>`;
    }).join('');

    return `<div class="wrap">
      <section class="next">${nextCard}</section>
      <section class="section"><h2>Route map</h2>${lines}</section>
      ${storageOk ? '' : '<p class="muted">Your browser is blocking storage here, so progress will not be kept after you close this page.</p>'}
      ${about()}
    </div>`;
  }

  const about = () => `<footer class="about">Neko Nihongo is an independent, open learning app. Audio uses your device's built-in Japanese voice. Progress is stored only in this browser.</footer>`;

  // ---------------------------------------------------------------- review view
  function viewReview() {
    const learned = learnedCount();
    const due = dueCount();
    if (!learned) {
      return `<div class="wrap section"><div class="panel empty">${cat('curious')}<h2>Nothing to review yet</h2><p class="muted">Finish your first station and the words you meet will show up here, timed so you see them just before you'd forget.</p><button class="btn" data-start="${nextLesson()?.id}">Start the first lesson</button></div></div>`;
    }
    const counts = [1, 2, 3, 4, 5, 6].map((b) => Object.values(state.srs).filter((r) => r.box === b).length);
    const max = Math.max(1, ...counts);
    const labels = ['New', '1 day', '3 days', '1 week', '2 weeks', 'Mastered'];
    const tricky = Object.entries(state.srs).filter(([, r]) => r.wrong > 0).sort((a, b) => b[1].wrong - a[1].wrong).slice(0, 8);
    return `<div class="wrap">
      <section class="section">
        <div class="panel"><h2 style="font-size:clamp(26px,6vw,36px)">${due ? `${due} item${due > 1 ? 's' : ''} ready for review` : 'All caught up'}</h2>
        <p class="muted">${due ? 'Reviewing right before you forget is the fastest way to lock words in.' : 'Nothing is due right now. Extra practice on your weakest items still helps.'}</p>
        <div class="row"><button class="btn" data-review="${due ? 'due' : 'weak'}">${due ? 'Start review' : 'Practise weakest items'}</button></div></div>
      </section>
      <section class="section"><h2>Memory boxes</h2>
        <p class="muted">Each right answer moves an item to the next box and a longer gap. A miss sends it back to box 1.</p>
        <div class="panel"><div class="boxes">${counts.map((c, i) => `<div class="bar" style="--c:${i === 5 ? 'var(--accent)' : 'var(--indigo-2)'}"><em>${c}</em><i style="height:${(c / max) * 100}%"></i><span>${labels[i]}</span></div>`).join('')}</div></div>
      </section>
      ${tricky.length ? `<section class="section"><h2>Trickiest so far</h2><div class="grid2">${tricky.map(([id, r]) => { const it = items[id]; return it ? `<button class="tile" data-say="${esc(id)}" style="text-align:left"><b lang="ja">${ruby(it.jp, it.reading, true)}</b><span>${esc(meaning(it))} · missed ${r.wrong}×</span></button>` : ''; }).join('')}</div></section>` : ''}
      ${about()}
    </div>`;
  }

  // ---------------------------------------------------------------- kana chart
  let kanaScript = 'hiragana';
  function viewKana() {
    const H = 'あいうえお かきくけこ さしすせそ たちつてと なにぬねの はひふへほ まみむめも や_ゆ_よ らりるれろ わ___を ん____';
    const D = 'がぎぐげご ざじずぜぞ だ__でど ばびぶべぼ ぱぴぷぺぽ';
    const C = 'きゃきゅきょ しゃしゅしょ ちゃちゅちょ';
    const conv = (s) => (kanaScript === 'katakana' ? K.toKatakana(s) : s);
    const prefix = kanaScript === 'hiragana' ? 'h:' : 'k:';
    const cell = (ch) => {
      if (ch === '_') return '<div class="kcell empty"></div>';
      const k = conv(ch);
      const r = state.srs[prefix + k];
      const rom = K.toHiragana(k) === 'を' ? 'wo' : K.toRomaji(k);
      return `<button class="kcell" ${r ? `data-box="${r.box}"` : ''} data-speak="${esc(k)}" aria-label="${esc(k)} ${rom}"><b lang="ja">${esc(k)}</b><small>${rom}</small></button>`;
    };
    const grid = (rows, cls = '') => `<div class="kana-grid ${cls}">${rows.split(' ').map((r) => (cls ? r.match(/../g) : Array.from(r)).map(cell).join('')).join('')}</div>`;
    return `<div class="wrap section">
      <div class="row" style="justify-content:space-between"><h2 style="font-size:22px">Kana chart</h2>
        <div class="seg" role="group" aria-label="Script"><button data-script="hiragana" aria-pressed="${kanaScript === 'hiragana'}">Hiragana</button><button data-script="katakana" aria-pressed="${kanaScript === 'katakana'}">Katakana</button></div></div>
      <p class="muted">Tap any character to hear it. Colours show how well you know each one.</p>
      <div class="legend"><span><i></i>Not learned</span><span><i style="background:color-mix(in srgb,var(--accent) 14%,var(--card))"></i>Learning</span><span><i style="background:color-mix(in srgb,var(--accent) 34%,var(--card))"></i>Familiar</span><span><i style="background:var(--accent)"></i>Mastered</span></div>
      ${grid(H)}
      <h2 style="font-size:19px;margin:22px 0 10px">Voiced sounds · <span lang="ja">${kanaScript === 'hiragana' ? 'だくおん' : 'ダクオン'}</span></h2>
      ${grid(D)}
      <h2 style="font-size:19px;margin:22px 0 10px">Combinations · <span lang="ja">${kanaScript === 'hiragana' ? 'ようおん' : 'ヨウオン'}</span></h2>
      ${grid(C, 'combo')}
      ${speech.available() ? '' : '<p class="muted">No Japanese voice was found on this device, so tapping is silent. See the Me tab for how to add one.</p>'}
    </div>`;
  }

  // ---------------------------------------------------------------- me view
  function viewMe() {
    const days = Array.from({ length: 7 }, (_, i) => shiftDay(dayKey(), i - 6));
    const vals = days.map((d) => state.xpByDay[d] || 0);
    const max = Math.max(state.settings.goal, ...vals);
    const wd = (d) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString(undefined, { weekday: 'short' }); };
    const sw = (key, title, sub) => `<label class="setting"><span>${title}<small>${sub}</small></span><input type="checkbox" class="switch" data-setting="${key}" ${state.settings[key] ? 'checked' : ''}></label>`;
    const voice = speech.available()
      ? 'A Japanese voice is installed, so listening exercises are on.'
      : 'No Japanese voice found. Listening exercises are skipped. To add one: on iPhone/Mac, Settings → Accessibility → Spoken Content → Voices → Japanese; on Windows, Settings → Time & language → Speech → Add voices; on Android, install Japanese in Google Text-to-speech.';
    return `<div class="wrap">
      <section class="section"><h2>Your journey</h2>
        <div class="grid2">
          <div class="tile"><b>${streakNow()}</b><span>day streak (best ${state.best || 0})</span></div>
          <div class="tile"><b>${state.xp}</b><span>total XP</span></div>
          <div class="tile"><b>${learnedCount()}</b><span>items learned</span></div>
          <div class="tile"><b>${Object.keys(state.done).length}/${course.lessons.length}</b><span>stations completed</span></div>
        </div>
      </section>
      <section class="section"><h2>Last 7 days</h2>
        <div class="panel"><div class="bars">${days.map((d, i) => `<div class="bar ${i === 6 ? 'today' : ''}"><em>${vals[i] || ''}</em><i style="height:${(vals[i] / max) * 100}%"></i><span>${wd(d)}</span></div>`).join('')}</div></div>
      </section>
      <section class="section"><h2>Daily goal</h2>
        <div class="seg" role="group" aria-label="Daily XP goal">${[10, 20, 30, 50, 80].map((g) => `<button data-goal="${g}" aria-pressed="${state.settings.goal === g}">${g} XP</button>`).join('')}</div>
        <p class="muted">A lesson is worth 10–15 XP; each correct review answer earns 1 XP.</p>
      </section>
      <section class="section"><h2>Settings</h2><div class="panel">
        ${sw('furigana', 'Furigana', 'Small kana readings above kanji')}
        ${sw('romaji', 'Romaji', 'Latin-letter readings under Japanese. Turn off once kana feels easy.')}
        ${sw('audio', 'Japanese audio', voice)}
        ${sw('sfx', 'Sound effects', 'Short chimes for right and wrong answers')}
        ${sw('unlockAll', 'Unlock all stations', 'Skip ahead if you already know some Japanese')}
      </div></section>
      <section class="section"><h2>Backup</h2>
        <p class="muted">Progress lives in this browser only. Copy it to move it to another device, then paste it there.</p>
        <textarea id="backup" aria-label="Progress backup" placeholder="Paste a backup here to restore it"></textarea>
        <div class="row" style="margin-top:10px"><button class="btn dark" data-act="export">Copy my progress</button><button class="btn ghost" data-act="import">Restore from pasted text</button><button class="btn ghost" data-act="reset">Reset everything</button></div>
      </section>
      ${about()}
    </div>`;
  }

  // ---------------------------------------------------------------- lesson session
  let session = null;
  const ctx = () => ({ known: new Set(Object.keys(state.srs)), audio: state.settings.audio && speech.available(), srs: state.srs });

  function startLesson(id) {
    const lesson = course.lessons.find((l) => l.id === id);
    if (!lesson || !isUnlocked(lesson)) return;
    begin({ kind: 'lesson', lesson, color: lesson.line.color, queue: EX.forLesson(lesson, ctx()) });
  }
  function startReview(mode) {
    let ids = SRS.dueIds(state.srs).filter((id) => items[id]);
    if (mode !== 'due' || !ids.length) ids = SRS.weakestIds(state.srs, 12).filter((id) => items[id]);
    ids = ids.slice(0, 12);
    if (!ids.length) return;
    begin({ kind: 'review', color: '#1d2b53', queue: EX.forReview(ids, ctx()) });
  }
  function begin(s) {
    session = { ...s, i: 0, first: new Map(), misses: new Map(), mistakes: 0, start: Date.now(), answered: false, result: null, sel: null };
    resetSel();
    renderExercise();
    window.scrollTo(0, 0);
  }
  const cur = () => session.queue[session.i];
  function resetSel() {
    const ex = cur();
    session.answered = false;
    session.result = null;
    session.sel = ex.kind === 'build' ? [] : ex.kind === 'type' ? '' : ex.kind === 'match' ? { left: null, right: null, done: [], wrong: [] } : null;
  }

  function quit() {
    modal({
      title: 'Leave this lesson?', body: 'Your answers in this lesson will not be saved.',
      actions: [{ label: 'Keep going', ghost: true }, { label: 'Leave', run: () => { session = null; render(); } }],
    });
  }

  // -------- exercise rendering
  function renderExercise() {
    const ex = cur();
    const pct = (session.i / session.queue.length) * 100;
    $app.innerHTML = `<div class="lesson" style="--c:${session.color}">
      <div class="lesson-top"><button class="icon-btn" data-act="quit" aria-label="Leave lesson">${ICON.close}</button>
        <div class="rail" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="Lesson progress"><div class="rail-fill" style="width:${pct}%"></div><span style="position:absolute;inset:0">${train(session.color).replace('class="train"', `class="train" style="left:${Math.max(pct, 4)}%"`)}</span></div>
      </div>
      <main class="stage" id="stage">${exerciseBody(ex)}</main>
      <footer class="actionbar" id="bar">${footer(ex)}</footer>
    </div>`;
    document.title = (session.kind === 'lesson' ? session.lesson.title : 'Review') + ' · Neko Nihongo';
    if (ex.kind === 'intro' || (ex.kind === 'choice' && ex.mode === 'listen') || (ex.kind === 'build' && ex.mode === 'listen')) setTimeout(() => say(ex.item), 250);
    if (ex.kind === 'type') setTimeout(() => document.getElementById('typed')?.focus(), 50);
  }

  const speakBtns = (item, cls = '') => `<div class="speak-row"><button class="speak ${cls}" data-say="${esc(item.id)}" aria-label="Play audio">${ICON.speaker}</button>${cls.includes('huge') ? `<button class="speak small" data-say-slow="${esc(item.id)}" aria-label="Play slowly">${ICON.slow}</button>` : ''}</div>`;
  const canSpeak = () => state.settings.audio && speech.available();
  const kindWord = (item) => ({ kana: 'character', word: 'word', sentence: 'sentence' }[item.type]);

  function exerciseBody(ex) {
    const it = ex.item;
    switch (ex.kind) {
      case 'intro': {
        const note = it.note || (it.type === 'kana' ? `Sounds like “${it.romaji}”.` : '');
        return `<div class="prompt-label">New ${kindWord(it)}</div>
          <div class="hero ${it.type === 'kana' ? 'kana' : ''}">
            ${canSpeak() ? speakBtns(it) : ''}
            ${jp(it, { romaji: false })}
            <div class="rom">${esc(it.romaji)}</div>
            ${it.type !== 'kana' ? `<div class="en">${esc(it.en)}</div>` : ''}
            ${note ? `<p class="note">${esc(note)}</p>` : ''}
          </div>`;
      }
      case 'choice': return choiceBody(ex);
      case 'match': return matchBody(ex);
      case 'type': {
        const reading = ex.mode === 'reading';
        return `<div class="prompt-label">${reading ? `How do you read this ${kindWord(it)}?` : `Write <q>${esc(it.en)}</q> in Japanese`}</div>
          ${reading ? `<div class="hero ${it.type === 'kana' ? 'kana' : ''}">${jp(it, { romaji: false, furigana: false })}</div>` : ''}
          <div class="type-box"><input id="typed" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="Type in romaji or kana" aria-label="Your answer" value="${esc(session.sel)}" ${session.answered ? 'disabled' : ''}>
          <div class="preview" id="preview" lang="ja" aria-live="polite">${esc(K.typedToKana(session.sel))}</div></div>`;
      }
      case 'build': return buildBody(ex);
    }
    return '';
  }

  function choiceBody(ex) {
    const it = ex.item;
    const quizFur = !it.kanjiFocus && state.settings.furigana;
    let prompt, hero;
    if (ex.mode === 'read') {
      prompt = it.type === 'kana' ? 'Which sound is this?' : 'What does this mean?';
      hero = `<div class="hero ${it.type === 'kana' ? 'kana' : ''}">${it.type !== 'kana' && canSpeak() ? speakBtns(it, 'small') : ''}${jp(it, { romaji: it.type !== 'kana' && !it.kanjiFocus && state.settings.romaji, furigana: quizFur })}</div>`;
    } else if (ex.mode === 'recall') {
      prompt = `Which is <q>${esc(it.type === 'kana' ? it.romaji : it.en)}</q>?`;
      hero = '';
    } else {
      prompt = 'What do you hear?';
      hero = `<div class="hero">${speakBtns(it, 'huge')}</div>`;
    }
    const face = (o) => {
      if (ex.mode === 'read') return `<span>${esc(meaning(o))}</span>`;
      const showRom = o.type !== 'kana' && ex.mode === 'recall' && state.settings.romaji && !o.kanjiFocus;
      return jp(o, { romaji: showRom, furigana: ex.mode === 'recall' && !o.kanjiFocus && state.settings.furigana });
    };
    const isKanaFace = it.type === 'kana' && ex.mode !== 'read';
    const opts = ex.options.map((id, i) => {
      const o = items[id];
      let cls = '';
      if (session.answered) { if (id === it.id) cls = 'right'; else if (id === session.sel) cls = 'wrong'; }
      return `<button class="opt ${isKanaFace ? 'kana' : ''} ${cls}" data-opt="${esc(id)}" aria-pressed="${session.sel === id}" ${session.answered ? 'disabled' : ''}><span class="k">${i + 1}</span>${face(o)}</button>`;
    }).join('');
    return `<div class="prompt-label">${prompt}</div>${hero}<div class="options ${it.type === 'sentence' ? 'one' : ''} ${isKanaFace || (it.type === 'kana') ? 'kana-opts' : ''}">${opts}</div>`;
  }

  function matchBody(ex) {
    const s = session.sel;
    const btn = (side, id) => {
      const o = items[id];
      const gone = s.done.includes(id);
      const sel = s[side] === id;
      const face = side === 'left' ? jp(o, { romaji: false, furigana: !o.kanjiFocus && state.settings.furigana }) : `<span>${esc(meaning(o))}</span>`;
      return `<button class="opt ${o.type === 'kana' && side === 'left' ? 'kana' : ''} ${gone ? 'gone' : ''}" data-match="${side}" data-id="${esc(id)}" aria-pressed="${sel}" ${gone ? 'disabled' : ''}>${face}</button>`;
    };
    return `<div class="prompt-label">Tap the matching pairs</div>
      <div class="match"><div class="col">${ex.left.map((id) => btn('left', id)).join('')}</div><div class="col">${ex.right.map((id) => btn('right', id)).join('')}</div></div>`;
  }

  function tileFace(ex, t) {
    if (ex.mode === 'en') return `<span>${esc(t.text)}</span>`;
    return `<span class="jp" lang="ja">${ruby(t.jp, t.reading, state.settings.furigana)}</span>${state.settings.romaji ? `<span class="rom">${esc(t.romaji)}</span>` : ''}`;
  }

  function buildBody(ex) {
    const it = ex.item;
    let prompt, hero;
    if (ex.mode === 'en') {
      prompt = 'Translate this sentence';
      hero = `<div class="hero">${canSpeak() ? speakBtns(it, 'small') : ''}${jp(it)}</div>`;
    } else if (ex.mode === 'jp') {
      prompt = 'Say this in Japanese';
      hero = `<div class="hero"><div class="en">${esc(it.en)}</div></div>`;
    } else {
      prompt = 'Tap what you hear';
      hero = `<div class="hero">${speakBtns(it, 'huge')}</div>`;
    }
    const chosen = session.sel.map((ti) => `<button class="tok" data-unpick="${ti}" ${session.answered ? 'disabled' : ''}>${tileFace(ex, ex.tiles[ti])}</button>`).join('');
    const bank = ex.tiles.map((t, ti) => `<button class="tok ${session.sel.includes(ti) ? 'used' : ''}" data-pick="${ti}" ${session.answered ? 'disabled' : ''}>${tileFace(ex, t)}</button>`).join('');
    return `<div class="prompt-label">${prompt}</div>${hero}<div class="answer-area" aria-label="Your answer">${chosen}</div><div class="bank">${bank}</div>`;
  }

  function canCheck(ex) {
    switch (ex.kind) {
      case 'choice': return !!session.sel;
      case 'type': return session.sel.trim().length > 0;
      case 'build': return session.sel.length > 0;
      default: return true;
    }
  }

  function footer(ex) {
    if (!session.answered) {
      if (ex.kind === 'intro') return `<div class="inner"><button class="btn wide" data-act="next" style="max-width:320px">Got it</button></div>`;
      if (ex.kind === 'match') return `<div class="inner"><span class="muted" style="flex:1">Pick one from each side.</span><button class="btn ghost" data-act="skip-match">Can't do this now</button></div>`;
      return `<div class="inner">${ex.kind === 'type' ? '<button class="btn ghost" data-act="dunno">I don\'t know</button>' : ''}<button class="btn" data-act="check" ${canCheck(ex) ? '' : 'disabled'} style="min-width:160px">Check</button></div>`;
    }
    const ok = session.result;
    const praise = ['Nice!', 'Spot on!', 'Great work!', 'すごい!', 'Correct!', 'いいね!'];
    const it = ex.item;
    let ans = '';
    if (ex.kind === 'match') ans = ok ? 'All pairs matched.' : 'Matched, with a few slips. They will come back for review.';
    else if (it.type === 'sentence') ans = `<div>${jp(it, { romaji: false })}<span class="rom">${esc(it.romaji)}</span></div><div>${esc(it.en)}</div>`;
    else if (it.type === 'kana') ans = `<span class="jp" lang="ja">${esc(it.jp)}</span><span class="rom">${esc(it.romaji)}</span>`;
    else ans = `<span class="jp" lang="ja">${ruby(it.jp, it.reading, true)}</span><span class="rom">${esc(it.romaji)}</span> = ${esc(it.en)}`;
    const note = !ok && it && it.note ? `<div class="note" style="margin:4px 0 0">${esc(it.note)}</div>` : '';
    return `<div class="inner"><div class="fb"><span class="stamp" aria-hidden="true">${ok ? '◯' : '✕'}</span><div><h3>${ok ? praise[Math.floor(Math.random() * praise.length)] : 'Not quite'}</h3><div class="ans">${ok ? '' : 'Answer: '}${ans}</div>${note}</div></div>
      <button class="btn" data-act="next" style="min-width:160px;${ok ? 'background:var(--ok)' : 'background:var(--bad)'}">Continue</button></div>`;
  }

  // -------- answering
  function record(id, ok) {
    if (!session.first.has(id)) session.first.set(id, ok);
  }

  function check(giveUp = false) {
    const ex = cur();
    if (session.answered) return;
    let ok = false;
    if (ex.kind === 'choice') ok = session.sel === ex.item.id;
    else if (ex.kind === 'type') ok = !giveUp && EX.checkTyped(ex, session.sel);
    else if (ex.kind === 'build') ok = EX.checkBuild(ex, session.sel.map((i) => ex.tiles[i]));
    record(ex.item.id, ok);
    finishExercise(ok);
    if (ok) say(ex.item);
  }

  function finishExercise(ok) {
    const ex = cur();
    session.answered = true;
    session.result = ok;
    if (!ok) {
      session.mistakes += 1;
      const id = ex.item?.id;
      const n = session.misses.get(id) || 0;
      if (id && ex.kind !== 'match' && n < 2) {
        session.misses.set(id, n + 1);
        session.queue.push(EX.regenerate(ex, ctx()));
      }
    }
    blip(ok);
    $app.querySelector('#stage').innerHTML = exerciseBody(ex);
    const bar = $app.querySelector('#bar');
    bar.className = 'actionbar ' + (ok ? 'ok' : 'bad');
    bar.innerHTML = footer(ex);
    bar.querySelector('[data-act=next]')?.focus();
  }

  function next() {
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
      if (a === b) {
        s.done.push(a);
        if (!s.wrong.includes(a)) record(a, true);
        say(items[a]);
        s.left = s.right = null;
      } else {
        [a, b].forEach((x) => { if (!s.wrong.includes(x)) s.wrong.push(x); record(x, false); });
        session.mistakes += 1;
        s.left = s.right = null;
        blip(false);
        $app.querySelector('#stage').innerHTML = matchBody(ex);
        $app.querySelectorAll(`[data-match="left"][data-id="${CSS.escape(a)}"], [data-match="right"][data-id="${CSS.escape(b)}"]`).forEach((el) => el.classList.add('shake'));
        return;
      }
    }
    if (s.done.length === ex.items.length) {
      session.answered = true;
      session.result = s.wrong.length === 0;
      blip(true);
      const bar = $app.querySelector('#bar');
      bar.className = 'actionbar ' + (session.result ? 'ok' : 'bad');
      bar.innerHTML = footer(ex);
      bar.querySelector('[data-act=next]')?.focus();
    }
    $app.querySelector('#stage').innerHTML = matchBody(ex);
  }

  function finishSession() {
    const s = session;
    const now = Date.now();
    const lessonIds = s.kind === 'lesson' ? s.lesson.items : [];
    const fresh = new Set(lessonIds.filter((id) => !state.srs[id]));
    lessonIds.forEach((id) => SRS.learn(state.srs, id, now));
    s.first.forEach((ok, id) => { if (state.srs[id] && !fresh.has(id)) SRS.grade(state.srs, id, ok, now); });

    const total = s.first.size || 1;
    const right = [...s.first.values()].filter(Boolean).length;
    const acc = Math.round((right / total) * 100);
    const firstTime = s.kind === 'lesson' && !state.done[s.lesson.id];
    let xp;
    if (s.kind === 'lesson') {
      xp = (firstTime ? 10 : 5) + (s.mistakes === 0 ? 5 : 0);
      const d = state.done[s.lesson.id] || { times: 0, best: 0 };
      state.done[s.lesson.id] = { times: d.times + 1, best: Math.max(d.best, acc), at: now };
    } else {
      xp = Math.max(1, right);
    }
    const before = todayXP();
    addXP(xp);
    save();
    const goalHit = before < state.settings.goal && todayXP() >= state.settings.goal;
    const secs = Math.round((now - s.start) / 1000);
    const time = `${Math.floor(secs / 60)}:${pad(secs % 60)}`;
    const following = s.kind === 'lesson' ? nextLesson() : null;
    session = null;

    const head = s.kind === 'lesson'
      ? `<div class="route">${roundel(s.lesson)}<div><b>${esc(s.lesson.title)}</b><span class="sub">${esc(s.lesson.line.name)}</span></div></div>`
      : `<div><b>Review</b><span class="sub">${total} items refreshed</span></div>`;
    $app.innerHTML = `<div class="done-screen">
      <div style="width:110px;height:110px">${cat()}</div>
      <div><h1>${s.kind === 'lesson' ? (firstTime ? 'Station reached!' : 'Station revisited!') : 'Review complete!'}</h1>
      <p>${s.mistakes === 0 ? 'A perfect run. Kuro the station cat approves.' : 'Every mistake you made will come back in reviews until it sticks.'}</p></div>
      ${goalHit ? '<div class="goal-hit">Daily goal reached</div>' : ''}
      <div class="ticket"><header>${head}<span class="sub" lang="ja">${s.kind === 'lesson' ? 'とうちゃく' : 'ふくしゅう'}</span></header>
        <div class="cells"><div><b>+${xp}</b><span>XP</span></div><div><b>${acc}%</b><span>accuracy</span></div><div><b>${time}</b><span>time</span></div></div>
        <span class="punch">${dayKey().slice(5).replace('-', '/')}</span>
      </div>
      <div class="row" style="justify-content:center">
        ${following && s.kind === 'lesson' ? `<button class="btn" data-start="${following.id}">Next: ${esc(following.title)}</button>` : ''}
        <button class="btn ${following && s.kind === 'lesson' ? 'ghost' : ''}" style="${following && s.kind === 'lesson' ? 'color:#fff;border-color:#4a5b92' : ''}" data-act="home">Back to the map</button>
      </div>
    </div>`;
    $app.querySelector('.btn')?.focus();
  }

  // ---------------------------------------------------------------- events
  $app.addEventListener('click', (e) => {
    const t = e.target.closest('button, [data-act]');
    if (!t) return;
    const d = t.dataset;
    if (d.start) return startLesson(d.start);
    if (d.review) return startReview(d.review);
    if (d.say) { const it = items[d.say]; if (it) speech.speak(spoken(it)); return; }
    if (d.saySlow) { const it = items[d.saySlow]; if (it) speech.speak(spoken(it), { slow: true }); return; }
    if (d.speak) return speech.speak(d.speak);
    if (d.script) { kanaScript = d.script; return render(); }
    if (d.goal) { state.settings.goal = Number(d.goal); save(); return render(); }
    if (session) {
      const ex = cur();
      if (d.opt && !session.answered) {
        session.sel = d.opt;
        if (ex.item.type !== 'kana' && ex.mode !== 'read') say(items[d.opt]);
        $app.querySelectorAll('.opt').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.opt === d.opt)));
        $app.querySelector('[data-act=check]').disabled = false;
        return;
      }
      if (d.match && !session.answered) return onMatch(d.match, d.id);
      if (d.pick !== undefined && !session.answered) {
        const i = Number(d.pick);
        if (!session.sel.includes(i)) session.sel.push(i);
        if (ex.mode !== 'en') speech.speak(ex.tiles[i].reading);
        $app.querySelector('#stage').innerHTML = buildBody(ex);
        $app.querySelector('[data-act=check]').disabled = !canCheck(ex);
        return;
      }
      if (d.unpick !== undefined && !session.answered) {
        session.sel = session.sel.filter((x) => x !== Number(d.unpick));
        $app.querySelector('#stage').innerHTML = buildBody(ex);
        $app.querySelector('[data-act=check]').disabled = !canCheck(ex);
        return;
      }
    }
    switch (d.act) {
      case 'quit': return quit();
      case 'check': return check();
      case 'dunno': return check(true);
      case 'next': return next();
      case 'skip-match': { cur().items.forEach((id) => record(id, false)); return next(); }
      case 'home': location.hash = '#route'; return render();
      case 'export': return exportProgress();
      case 'import': return importProgress();
      case 'reset': return modal({
        title: 'Reset all progress?', body: 'This clears your streak, XP, completed stations and review boxes on this device.',
        actions: [{ label: 'Cancel', ghost: true }, { label: 'Reset', run: () => { state = defaults(); save(); render(); toast('Progress reset'); } }],
      });
    }
  });

  $app.addEventListener('change', (e) => {
    const k = e.target.dataset.setting;
    if (!k) return;
    state.settings[k] = e.target.checked;
    save();
    render();
  });

  $app.addEventListener('input', (e) => {
    if (e.target.id !== 'typed' || !session) return;
    session.sel = e.target.value;
    $app.querySelector('#preview').textContent = K.typedToKana(session.sel);
    $app.querySelector('[data-act=check]').disabled = !canCheck(cur());
  });

  document.addEventListener('keydown', (e) => {
    if (document.querySelector('.modal')) { if (e.key === 'Escape') document.querySelector('.modal').remove(); return; }
    if (!session) return;
    const ex = cur();
    const inInput = e.target.tagName === 'INPUT';
    if (e.key === 'Escape') { e.preventDefault(); return quit(); }
    if (e.key === 'Enter') {
      const act = e.target.dataset?.act;
      if (e.target.tagName === 'BUTTON' && act && act !== 'next' && act !== 'check') return; // quit, skip etc. activate normally
      e.preventDefault();
      if (session.answered || ex.kind === 'intro') return next();
      if (canCheck(ex) && ex.kind !== 'match') return check();
      return;
    }
    if (inInput || session.answered) return;
    const n = Number(e.key);
    if (ex.kind === 'choice' && n >= 1 && n <= ex.options.length) $app.querySelector(`[data-opt="${CSS.escape(ex.options[n - 1])}"]`)?.click();
    if (ex.kind === 'build' && n >= 1 && n <= ex.tiles.length && !session.sel.includes(n - 1)) $app.querySelector(`[data-pick="${n - 1}"]`)?.click();
    if (ex.kind === 'build' && e.key === 'Backspace' && session.sel.length) { session.sel.pop(); $app.querySelector('#stage').innerHTML = buildBody(ex); $app.querySelector('[data-act=check]').disabled = !canCheck(ex); }
  });

  window.addEventListener('hashchange', () => {
    if (session) { session = null; }
    render();
    window.scrollTo(0, 0);
  });

  // ---------------------------------------------------------------- backup
  async function exportProgress() {
    const text = JSON.stringify(state);
    const area = document.getElementById('backup');
    area.value = text;
    try { await navigator.clipboard.writeText(text); toast('Progress copied to clipboard'); } catch (e) { area.select(); toast('Select the text above and copy it'); }
  }
  function importProgress() {
    const area = document.getElementById('backup');
    try {
      const s = JSON.parse(area.value);
      if (!s || typeof s !== 'object' || !s.srs || !s.done) throw new Error('bad');
      const d = defaults();
      state = { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
      save();
      render();
      toast('Progress restored');
    } catch (e) { toast('That does not look like a Neko Nihongo backup'); }
  }

  // ---------------------------------------------------------------- boot
  speech.init();
  speech.onChange(() => { if (!session) render(); });
  render();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
