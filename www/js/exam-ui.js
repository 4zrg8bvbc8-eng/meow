/*
 * Mock exam screens: the introduction, taking the exam (timed or practice), the score report and the answer review.
 * Questions and scoring live in exams.js. Progress (best score, passed) is kept in the synced state as state.exams;
 * an exam in progress and the answers for review stay on this device only.
 */
(function (root) {
  const NN = root.NN;
  const EX = NN.exams;
  const KEY = 'ekigo:exam';
  const COLORS = { N5: '#e2553d', N4: '#c2571a', N3: '#5b55b5', N2: '#a33b3b', N1: '#6b2d5c' };
  const GLYPH = { N5: '五', N4: '四', N3: '三', N2: '二', N1: '一' };
  const NUM_JA = ['いち', 'に', 'さん', 'よん'];
  let h = null; // hooks from app.js
  let store = load();
  let timer = null;
  let playing = false;
  let showScript = false;

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || { sitting: null, review: {} }; } catch (e) { return { sitting: null, review: {} }; }
  }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* storage blocked: the exam still works for this visit */ } }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** Question text: {underlined}, （　） blanks and line breaks. */
  const fmt = (s) => esc(s).replace(/\{([^}]*)\}/g, '<u class="ul">$1</u>').replace(/（　）/g, '<span class="blank" aria-label="blank">（　）</span>').replace(/\n/g, '<br>');
  const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const results = () => (h.getState().exams = h.getState().exams || {});
  const sitting = () => store.sitting;
  const levelOf = (id) => EX.byId[id];
  const sectionQs = (sec) => sec.groups.flatMap((g) => g.qs);
  const audioOK = () => NN.speech.available();

  // ================================================================ status for other screens
  /** { best, passed, attempts, last } for a level, or null if never taken. */
  const status = (id) => results()[id] || null;
  const inProgress = (id) => !!(store.sitting && store.sitting.level === id);
  function badge(id) {
    const r = status(id);
    if (inProgress(id)) return 'In progress';
    if (!r) return 'Not taken yet';
    return `Best ${r.best}/180${r.passed ? ' · Passed' : ''}`;
  }

  // ================================================================ views
  /** Route "exam-N5" shows the intro or the exam itself; "exam-N5-review" shows the answers from the last sitting. */
  function view(routeName) {
    const [, id, sub] = routeName.split('-');
    const lv = levelOf(id);
    if (!lv) { h.go('home'); return ''; }
    const s = sitting();
    if (s && s.level === id && s.phase !== 'done') return s.phase === 'section' ? sectionIntro(lv, s) : questionView(lv, s);
    if (sub === 'review' && store.review[id]) return reviewView(lv);
    return introView(lv);
  }

  function shell(lv, inner, { top = '', bar = '' } = {}) {
    return `<div class="lesson exam" style="--c:${COLORS[lv.id]}">
      <div class="lesson-top">${top}</div>
      <main class="stage exam-stage" id="exam-stage">${inner}</main>
      ${bar ? `<footer class="actionbar" id="bar"><div class="inner">${bar}</div></footer>` : ''}
    </div>`;
  }
  const backTop = (label = 'Back to Route') => `<button class="icon-btn" data-exam="leave" aria-label="${label}">${h.ICON.close}</button><div class="exam-title"><b>Mock Exam</b></div>`;

  function introView(lv) {
    const r = status(lv.id);
    const rev = store.review[lv.id];
    const other = sitting() && sitting().level !== lv.id ? levelOf(sitting().level) : null;
    const sections = lv.sections.map((sec) => {
      const n = sectionQs(sec).length;
      return `<li><b lang="ja">${esc(sec.jp)}</b><span>${esc(sec.name)} · ${n} questions${sec.minutes ? ` · ${sec.minutes} min` : ' · at the speed of the audio'}</span></li>`;
    }).join('');
    const parts = lv.parts.map((p) => `<li><b>${esc(p.name)}</b><span>0–${p.max} points · at least ${p.min} needed</span></li>`).join('');
    const last = r && r.last ? scoreCard(lv, r.last) : '';
    return shell(lv, `
      <div class="exam-hero"><span class="exam-badge" aria-hidden="true">${GLYPH[lv.id]}</span>
        <div><p class="kicker-chip">JLPT-Style Mock Exam</p><h1>${lv.id} · ${esc(lv.name)}</h1><p class="muted">${esc(lv.blurb)}</p></div></div>
      ${last ? `<section><h2 class="h2">Your Last Result</h2>${last}${rev ? `<div class="row-btns"><a class="btn ghost" href="#exam-${lv.id}-review">Review Answers</a></div>` : ''}</section>` : ''}
      <section class="card exam-facts">
        <h2 class="h2">What's in It</h2>
        <ol class="exam-list">${sections}</ol>
        <h2 class="h2">How It's Scored</h2>
        <ul class="exam-list">${parts}</ul>
        <p class="muted">Pass mark: ${lv.pass} of 180, and the minimum in every section. ${lv.count} questions, about a third of the real test, so your score is an estimate.</p>
      </section>
      ${other ? `<p class="exam-warn">You have an unfinished ${other.id} mock exam. Starting this one ends it.</p>` : ''}
      <section class="exam-modes">
        <button class="mode-card" data-exam="start" data-mode="exam"><b>Exam Conditions</b><span>Timed sections. Each listening question plays once. No going back to a finished section.</span></button>
        <button class="mode-card" data-exam="start" data-mode="practice"><b>Practice Mode</b><span>No timer. Replay the audio and read the script if you need to.</span></button>
      </section>
      <p class="muted small-print">Ekigo's mock exams are original practice questions in the style of the Japanese-Language Proficiency Test. They are not official JLPT materials, and Ekigo is not connected with the Japan Foundation or JEES, who run the test.</p>
    `, { top: backTop() });
  }

  function scoreCard(lv, res) {
    const bars = res.parts.map((p) => {
      const part = lv.parts.find((x) => x.id === p.id) || p;
      const pct = (p.points / part.max) * 100;
      const minPct = (part.min / part.max) * 100;
      return `<div class="sbar ${p.points >= part.min ? '' : 'low'}"><div class="sbar-h"><span>${esc(part.name)}</span><b>${p.points}<small>/${part.max}</small></b></div>
        <div class="sbar-t"><i style="width:${pct}%"></i><em style="left:${minPct}%" title="Minimum ${part.min}"></em></div></div>`;
    }).join('');
    return `<div class="card score-card ${res.passed ? 'pass' : 'fail'}">
      <div class="score-top"><div><span class="muted">Estimated Score</span><div class="score-big">${res.total}<small>/180</small></div></div>
        <span class="verdict">${res.passed ? '合格 Pass' : 'Not Yet'}</span></div>
      ${bars}
      <p class="muted">${res.passed ? `Above the ${lv.pass}-point pass mark and every section minimum.` : res.total >= lv.pass ? 'Your total is high enough, but one section is below its minimum. The real test needs both.' : `The pass mark is ${lv.pass}. ${res.correct != null ? `You got ${res.correct} of ${res.count} questions right.` : ''}`}</p>
    </div>`;
  }

  function sectionIntro(lv, s) {
    const sec = lv.sections[s.s];
    const n = sectionQs(sec).length;
    const timed = s.mode === 'exam' && sec.minutes;
    const listen = sec.id === 'listen';
    return shell(lv, `
      <div class="exam-hero small"><span class="exam-badge" aria-hidden="true">${GLYPH[lv.id]}</span>
        <div><p class="kicker-chip">${lv.id} · Section ${s.s + 1} of ${lv.sections.length}</p><h1 lang="ja">${esc(sec.jp)}</h1><p class="muted">${esc(sec.name)}</p></div></div>
      <div class="card exam-facts"><ul class="exam-list">
        <li><b>${n} questions</b><span>${timed ? `${sec.minutes} minutes. The section ends when time runs out.` : listen ? 'Untimed: it moves at the speed of the audio.' : 'No time limit in practice mode.'}</span></li>
        ${listen ? `<li><b>Turn your sound on</b><span>${audioOK() ? (s.mode === 'exam' ? 'Each recording plays once, as in the real test.' : 'You can replay each recording.') : 'No Japanese voice was found on this device, so the scripts will be shown as text instead.'}</span></li>` : ''}
        <li><b>${s.mode === 'exam' ? 'Exam conditions' : 'Practice mode'}</b><span>${s.mode === 'exam' ? 'You can move between questions in this section, but not back to an earlier section.' : 'Answers are checked at the end, as in the real test.'}</span></li>
      </ul></div>
    `, { top: `<button class="icon-btn" data-exam="quit" aria-label="Stop the Exam">${h.ICON.close}</button><div class="exam-title"><b>${lv.id} Mock Exam</b></div>`, bar: `<button class="btn" data-exam="begin-section">Start Section ${s.s + 1}</button>` });
  }

  function questionView(lv, s) {
    const sec = lv.sections[s.s];
    const qs = sectionQs(sec);
    const q = qs[s.i];
    const g = q.group;
    const gi = sec.groups.indexOf(g) + 1;
    const order = s.orders[q.id];
    const chosen = s.answers[q.id];
    const listen = sec.id === 'listen';
    const hideText = q.spoken && audioOK() && !showScript;
    const opts = order.map((oi, k) => `<button class="opt exam-opt" data-exam-opt="${oi}" aria-pressed="${chosen === oi}"><span class="k">${k + 1}</span>${hideText ? `<span class="jp">${k + 1}</span>` : `<span class="jp" lang="ja">${esc(q.o[oi])}</span>`}</button>`).join('');
    const passage = g.passage ? `<details class="passage" open><summary>${g.kind === 'info' ? 'Information' : 'Text'}</summary><div class="passage-body" lang="ja">${esc(g.passage).replace(/\n/g, '<br>')}</div></details>` : '';
    const player = listen ? listenCard(q, s) : '';
    const stem = q.star
      ? `<p class="ex-stem" lang="ja">${fmt(q.pre)} ${q.order.map((_, k) => `<span class="slot ${k === q.at ? 'star' : ''}">${k === q.at ? '★' : ''}</span>`).join(' ')} ${fmt(q.post)}</p>`
      : q.q ? `<p class="ex-stem" lang="ja">${fmt(q.q)}</p>` : '';
    const ask = listen && q.ask ? `<p class="ex-stem" lang="ja">${esc(q.ask)}</p>` : '';
    const answered = qs.filter((x) => s.answers[x.id] !== undefined).length;
    const left = s.deadline ? s.deadline - Date.now() : null;
    return shell(lv, `
      <div class="ex-ins"><span class="kicker-chip" lang="ja">問題${gi} · ${esc(g.info.jp)}</span><p lang="ja">${esc(g.info.ins)}</p><p class="muted">${esc(g.info.en)}</p></div>
      ${passage}${player}
      <div class="ex-q"><span class="ex-num">${q.n}</span><div>${stem}${ask}${q.kind === 'usage' ? '<p class="muted">Which sentence uses it correctly?</p>' : ''}</div></div>
      <div class="options one" role="group" aria-label="Answers">${opts}</div>
    `, {
      top: `<button class="icon-btn" data-exam="quit" aria-label="Stop the Exam">${h.ICON.close}</button>
        <div class="exam-title"><b lang="ja">${esc(sec.jp)}</b><span>Question ${s.i + 1} of ${qs.length} · ${answered} answered</span></div>
        ${left != null ? `<span class="timer ${left < 60000 ? 'low' : ''}" id="exam-timer" role="timer" aria-label="Time left">${mmss(left)}</span>` : ''}
        <button class="icon-btn" data-exam="map" aria-label="All Questions">${GRID}</button>`,
      bar: `<button class="btn ghost" data-exam="prev" ${s.i === 0 ? 'disabled' : ''}>Back</button>${s.i < qs.length - 1 ? '<button class="btn" data-exam="next">Next</button>' : `<button class="btn" data-exam="end-section">${s.s < lv.sections.length - 1 ? 'Finish Section' : 'Finish Exam'}</button>`}`,
    });
  }
  const GRID = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/></svg>';

  function listenCard(q, s) {
    const played = !!s.played[q.id];
    const once = s.mode === 'exam';
    const voice = audioOK();
    const canPlay = voice && !playing && !(once && played);
    const label = playing ? 'Playing…' : !voice ? 'No Japanese voice on this device' : once && played ? 'Played. In the real test you hear it once.' : played ? 'Play Again' : 'Play the Recording';
    const script = !voice || showScript ? transcript(q) : '';
    return `<div class="listen-card">
      <button class="speak huge" data-exam="play" ${canPlay ? '' : 'disabled'} aria-label="${esc(label)}">${h.ICON.speaker}</button>
      <p class="muted">${esc(label)}</p>
      ${voice && s.mode === 'practice' ? `<button class="btn small ghost" data-exam="script">${showScript ? 'Hide the Script' : 'Show the Script'}</button>` : ''}
      ${script}
    </div>`;
  }
  function transcript(q) {
    const who = { M: '男', F: '女', '': '' };
    const lines = [
      q.say ? `<p class="tr-line"><span class="who">🔈</span><span lang="ja">${esc(q.say)}</span></p>` : '',
      ...q.script.map((l) => `<p class="tr-line"><span class="who" lang="ja">${who[l.who] || ''}</span><span lang="ja">${esc(l.text)}</span></p>`),
      q.ask ? `<p class="tr-line"><span class="who">？</span><span lang="ja">${esc(q.ask)}</span></p>` : '',
      ...(q.spoken ? q.o.map((o, i) => `<p class="tr-line"><span class="who">${i + 1}</span><span lang="ja">${esc(o)}</span></p>`) : []),
    ];
    return `<div class="transcript">${lines.join('')}</div>`;
  }

  // ---------------------------------------------------------------- review
  function reviewView(lv) {
    const rev = store.review[lv.id];
    const answers = rev.answers;
    const res = EX.score(lv, answers);
    const body = lv.sections.map((sec) => `<h2 class="h2" lang="ja">${esc(sec.jp)} <small>${esc(sec.name)}</small></h2>` + sec.groups.map((g, gi) => {
      const head = `<div class="ex-ins"><span class="kicker-chip" lang="ja">問題${gi + 1} · ${esc(g.info.jp)}</span><p class="muted">${esc(g.info.en)}</p></div>`;
      const passage = g.passage ? `<details class="passage"><summary>${g.kind === 'info' ? 'Information' : 'Text'}</summary><div class="passage-body" lang="ja">${esc(g.passage).replace(/\n/g, '<br>')}</div></details>` : '';
      const items = g.qs.map((q) => {
        const right = q.star ? q.at : 0;
        const mine = answers[q.id];
        const ok = mine === right;
        const stem = q.star ? `${fmt(q.pre)} ${q.order.map((p, k) => `<span class="slot filled ${k === q.at ? 'star' : ''}">${esc(p)}</span>`).join(' ')} ${fmt(q.post)}` : fmt(q.q || q.ask || '');
        const opts = q.o.map((o, i) => `<li class="${i === right ? 'right' : i === mine ? 'wrong' : ''}"><span lang="ja">${esc(o)}</span>${i === right ? ' <b>✓</b>' : i === mine ? ' <b>✗ Your answer</b>' : ''}</li>`).join('');
        return `<div class="rv ${ok ? 'ok' : 'bad'}"><div class="rv-h"><span class="ex-num">${q.n}</span><span class="rv-mark">${ok ? 'Right' : mine === undefined ? 'Not answered' : 'Wrong'}</span></div>
          ${q.script ? `<div class="rv-listen"><button class="btn small ghost" data-exam="replay" data-q="${esc(q.id)}">${h.ICON.speaker} Play</button>${transcript(q)}</div>` : ''}
          ${stem ? `<p class="ex-stem" lang="ja">${stem}</p>` : ''}
          <ul class="rv-opts">${q.star ? '' : opts}</ul>
          ${q.star ? `<p class="muted">★ is <b lang="ja">${esc(q.order[q.at])}</b>${mine !== undefined && !ok ? `; you chose <span lang="ja">${esc(q.order[mine])}</span>` : ''}.</p>` : ''}
          <p class="rv-e">${esc(q.e)}</p></div>`;
      }).join('');
      return head + passage + items;
    }).join('')).join('');
    const kinds = res.kinds.map((k) => `<li><span>${esc(k.name)}</span><b>${k.correct}/${k.total}</b></li>`).join('');
    return shell(lv, `
      <div class="exam-hero small"><span class="exam-badge" aria-hidden="true">${GLYPH[lv.id]}</span><div><p class="kicker-chip">${lv.id} Mock Exam · ${rev.mode === 'exam' ? 'Exam Conditions' : 'Practice Mode'}</p><h1>Answers</h1><p class="muted">${res.correct} of ${res.count} right. Explanations are under every question.</p></div></div>
      ${scoreCard(lv, { ...res })}
      <div class="card"><h2 class="h2">By Question Type</h2><ul class="kind-list">${kinds}</ul></div>
      ${body}
    `, { top: `<button class="icon-btn" data-exam="intro" aria-label="Back">${h.ICON.close}</button><div class="exam-title"><b>${lv.id} Answers</b></div>`, bar: `<button class="btn ghost" data-exam="intro">Done</button><button class="btn" data-exam="start" data-mode="${rev.mode}">Try Again</button>` });
  }

  // ================================================================ taking the exam
  function start(id, mode) {
    const lv = levelOf(id);
    const orders = {};
    EX.questions(lv).forEach((q) => { orders[q.id] = EX.arrange(q).order; });
    store.sitting = { level: id, mode, s: 0, i: 0, answers: {}, orders, played: {}, phase: 'section', deadline: null, at: Date.now() };
    persist();
    showScript = false;
    paint();
  }
  function beginSection() {
    const s = sitting(); const lv = levelOf(s.level); const sec = lv.sections[s.s];
    s.phase = 'question'; s.i = 0;
    s.deadline = s.mode === 'exam' && sec.minutes ? Date.now() + sec.minutes * 60000 : null;
    persist(); paint();
  }
  function endSection(auto = false) {
    const s = sitting(); const lv = levelOf(s.level);
    NN.speech.stop(); playing = false; showScript = false;
    if (s.s < lv.sections.length - 1) {
      s.s++; s.i = 0; s.phase = 'section'; s.deadline = null;
      persist(); paint();
      if (auto) h.toast('Time is up for that section.');
      return;
    }
    finish(auto);
  }
  function finish(auto) {
    const s = sitting(); const lv = levelOf(s.level);
    const res = EX.score(lv, s.answers);
    const all = results();
    const prev = all[lv.id] || { best: 0, passed: false, attempts: 0 };
    const last = { total: res.total, passed: res.passed, correct: res.correct, count: res.count, mode: s.mode, at: Date.now(), parts: res.parts.map((p) => ({ id: p.id, points: p.points })) };
    all[lv.id] = { best: Math.max(prev.best || 0, res.total), passed: !!prev.passed || res.passed, attempts: (prev.attempts || 0) + 1, last };
    store.review[lv.id] = { answers: s.answers, mode: s.mode, at: Date.now() };
    store.sitting = null;
    persist();
    h.addXP(Math.max(5, res.correct));
    h.awardStamps();
    h.save();
    if (auto) h.toast('Time is up. Here is your result.');
    h.go(`exam-${lv.id}-review`);
    window.scrollTo(0, 0);
  }

  async function play(q) {
    if (playing) return;
    const s = sitting();
    playing = true;
    if (s) { s.played[q.id] = true; persist(); }
    paint({ keepScroll: true });
    const clean = (t) => t.replace(/[ 　]+/g, '');
    const say = async (t, opt = {}) => { if (playing && t) await NN.speech.speak(clean(t), { rate: 0.95, ...opt }); };
    const pitch = { M: 0.8, F: 1.2, '': 1 };
    await say(q.say);
    if (q.ask && q.kind !== 'summary') await say(q.ask);
    for (const l of q.script) await say(l.text, { pitch: pitch[l.who] });
    if (q.ask) await say(q.ask);
    if (q.spoken) for (let i = 0; i < q.o.length; i++) await say(`${NUM_JA[i]}、${q.o[i]}`);
    playing = false;
    if (sitting() || location.hash.endsWith('-review')) paint({ keepScroll: true });
  }

  function choose(oi) {
    const s = sitting(); const lv = levelOf(s.level); const q = sectionQs(lv.sections[s.s])[s.i];
    s.answers[q.id] = oi; persist();
    document.querySelectorAll('[data-exam-opt]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.examOpt) === oi)));
    const t = document.querySelector('.exam-title span');
    if (t) t.textContent = `Question ${s.i + 1} of ${sectionQs(lv.sections[s.s]).length} · ${sectionQs(lv.sections[s.s]).filter((x) => s.answers[x.id] !== undefined).length} answered`;
  }
  function move(d) {
    const s = sitting(); const lv = levelOf(s.level); const n = sectionQs(lv.sections[s.s]).length;
    const i = Math.min(n - 1, Math.max(0, s.i + d));
    if (i === s.i) return;
    if (playing) { NN.speech.stop(); playing = false; }
    s.i = i; showScript = false; persist(); paint();
  }
  function confirmEnd() {
    const s = sitting(); const lv = levelOf(s.level); const qs = sectionQs(lv.sections[s.s]);
    const blank = qs.filter((q) => s.answers[q.id] === undefined).length;
    const last = s.s === lv.sections.length - 1;
    if (!blank) return endSection();
    h.confirmBox({
      title: last ? 'Finish the exam?' : 'Finish this section?',
      body: `${blank} question${blank > 1 ? 's are' : ' is'} still unanswered.${s.mode === 'exam' && !last ? ' You can\'t come back to this section later.' : ''} In the real test there is no penalty for guessing.`,
      ok: last ? 'Finish Exam' : 'Finish Section', cancel: 'Keep Going', run: () => endSection(),
    });
  }
  function openMap() {
    const s = sitting(); const lv = levelOf(s.level); const qs = sectionQs(lv.sections[s.s]);
    const el = h.overlay(`<div class="sheet-head"><div><h2>All Questions</h2><p class="muted" lang="ja">${esc(lv.sections[s.s].jp)}</p></div></div>
      <div class="qmap">${qs.map((q, i) => `<button class="${s.answers[q.id] !== undefined ? 'done' : ''} ${i === s.i ? 'here' : ''}" data-goto="${i}" aria-label="Question ${q.n}${s.answers[q.id] !== undefined ? ', answered' : ''}">${q.n}</button>`).join('')}</div>
      <div class="sheet-foot"><span class="muted">${qs.filter((q) => s.answers[q.id] !== undefined).length} of ${qs.length} answered</span><button class="btn small ghost" data-x="close">Close</button></div>`);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.goto) { el.remove(); s.i = Number(b.dataset.goto); showScript = false; persist(); paint(); }
      if (b.dataset.x) el.remove();
    });
  }
  function quit() {
    const s = sitting();
    h.confirmBox({
      title: 'Stop the mock exam?', body: 'Your answers so far won\'t be scored. You can start again from the beginning any time.',
      ok: 'Stop the Exam', cancel: 'Keep Going', danger: true,
      run: () => { NN.speech.stop(); playing = false; store.sitting = null; persist(); h.go(`exam-${s.level}`); h.render(); },
    });
  }

  // ================================================================ wiring
  function paint({ keepScroll = false } = {}) {
    const y = window.scrollY;
    h.render();
    if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
  }

  function onClick(e) {
    const t = e.target.closest('[data-exam], [data-exam-opt]');
    if (!t || !document.querySelector('.exam')) return false;
    const hash = location.hash.slice(1);
    const id = hash.split('-')[1];
    if (t.dataset.examOpt !== undefined) { choose(Number(t.dataset.examOpt)); return true; }
    switch (t.dataset.exam) {
      case 'leave': h.go('home'); return true;
      case 'intro': h.go(`exam-${id}`); return true;
      case 'start': {
        const begin = () => { if (location.hash !== `#exam-${id}`) h.go(`exam-${id}`); start(id, t.dataset.mode); };
        if (sitting() && sitting().level !== id) h.confirmBox({ title: `End your ${sitting().level} mock exam?`, body: 'It isn\'t finished, so it won\'t be scored.', ok: 'Start This One', run: begin });
        else begin();
        return true;
      }
      case 'begin-section': beginSection(); return true;
      case 'next': move(1); return true;
      case 'prev': move(-1); return true;
      case 'end-section': confirmEnd(); return true;
      case 'map': openMap(); return true;
      case 'quit': quit(); return true;
      case 'script': showScript = !showScript; paint({ keepScroll: true }); return true;
      case 'play': { const s = sitting(); const lv = levelOf(s.level); play(sectionQs(lv.sections[s.s])[s.i]); return true; }
      case 'replay': { const q = EX.questions(levelOf(id)).find((x) => x.id === t.dataset.q); if (q) play(q); return true; }
      default: return false;
    }
  }

  function onKey(e) {
    const s = sitting();
    if (!s || s.phase !== 'question' || !document.querySelector('.exam') || document.querySelector('.overlay')) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    const lv = levelOf(s.level); const q = sectionQs(lv.sections[s.s])[s.i];
    const n = Number(e.key);
    if (n >= 1 && n <= q.o.length) { e.preventDefault(); choose(s.orders[q.id][n - 1]); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); }
  }

  function tick() {
    const s = sitting();
    if (!s || s.phase !== 'question' || !s.deadline) return;
    const left = s.deadline - Date.now();
    const el = document.getElementById('exam-timer');
    if (el) { el.textContent = mmss(left); el.classList.toggle('low', left < 60000); }
    if (left <= 0) {
      if (document.querySelector('.overlay')) document.querySelector('.overlay').remove();
      if (location.hash !== `#exam-${s.level}`) { h.go(`exam-${s.level}`); }
      endSection(true);
    }
  }

  function init(hooks) {
    h = hooks;
    document.addEventListener('keydown', onKey);
    clearInterval(timer);
    timer = setInterval(tick, 1000);
  }

  NN.examUI = { init, view, onClick, status, badge, inProgress, COLORS, GLYPH, forget: () => { store = { sitting: null, review: {} }; persist(); } };
})(typeof window !== 'undefined' ? window : globalThis);
