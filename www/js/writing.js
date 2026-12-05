/*
 * Handwriting pad: the learner draws each stroke with a finger or mouse and it
 * is compared with KanjiVG stroke data (shape, position and direction).
 */
(function (root) {
  const NN = root.NN;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const N = 24;

  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function polyLength(pts) { let l = 0; for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]); return l; }
  function resample(pts, n) {
    if (pts.length === 1) return Array.from({ length: n }, () => pts[0]);
    const total = polyLength(pts), step = total / (n - 1), out = [pts[0]];
    let acc = 0, i = 1, prev = pts[0];
    while (out.length < n - 1 && i < pts.length) {
      const d = dist(prev, pts[i]);
      if (acc + d >= step && d > 0) {
        const t = (step - acc) / d;
        const p = [prev[0] + t * (pts[i][0] - prev[0]), prev[1] + t * (pts[i][1] - prev[1])];
        out.push(p); prev = p; acc = 0;
      } else { acc += d; prev = pts[i]; i++; }
    }
    while (out.length < n) out.push(pts[pts.length - 1]);
    return out;
  }
  const centroid = (pts) => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  function meanDist(a, b, ca = [0, 0], cb = [0, 0]) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.hypot(a[i][0] - ca[0] - (b[i][0] - cb[0]), a[i][1] - ca[1] - (b[i][1] - cb[1]));
    return s / a.length;
  }

  /** Score a drawn stroke against the expected one. Returns { ok, score }. */
  function judge(user, expected, expectedLen, mode) {
    const u = resample(user, N);
    const lenU = polyLength(user);
    const short = expectedLen < 18;
    if (lenU < 2.5 && !short) return { ok: false, why: 'tap' };
    const ratio = lenU / Math.max(expectedLen, 1);
    if (!short && (ratio < 0.3 || ratio > 2.8)) return { ok: false, why: 'length' };
    const rev = expected.slice().reverse();
    let fwd, back;
    if (mode === 'trace') {
      fwd = meanDist(u, expected);
      back = meanDist(u, rev);
    } else {
      const cu = centroid(u), ce = centroid(expected);
      const off = dist(cu, ce) * 0.45;
      fwd = meanDist(u, expected, cu, ce) + off;
      back = meanDist(u, rev, cu, ce) + off;
    }
    const limit = (mode === 'trace' ? 15 : 19) + (short ? 5 : 0);
    const directionOk = short || fwd <= back + 1.5;
    return { ok: fwd < limit && directionOk, score: fwd, why: directionOk ? 'shape' : 'direction' };
  }

  function el(name, attrs = {}, parent) {
    const e = document.createElementNS(SVGNS, name);
    Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
    if (parent) parent.appendChild(e);
    return e;
  }

  /**
   * mount(container, { text, mode: 'trace'|'recall', onDone, onStroke })
   * Returns { demo, hint, restart, destroy }.
   */
  function mount(container, opts) {
    const data = NN.strokes || {};
    const chars = Array.from(opts.text).filter((c) => data[c]);
    let ci = 0, si = 0, misses = 0, strokeMisses = 0, busy = false, total = 0;
    chars.forEach((c) => { total += data[c].length; });

    container.innerHTML = `
      ${chars.length > 1 ? `<div class="pad-chars">${chars.map((c, i) => `<span class="pc" data-i="${i}">${opts.mode === 'trace' ? c : '・'}</span>`).join('')}</div>` : ''}
      <div class="pad" role="application" aria-label="Writing pad. Draw each stroke in order."></div>`;
    const padEl = container.querySelector('.pad');
    const svg = el('svg', { viewBox: '0 0 109 109', class: 'pad-svg' }, padEl);
    const grid = el('g', { class: 'pad-grid' }, svg);
    el('rect', { x: 1, y: 1, width: 107, height: 107, rx: 6 }, grid);
    el('line', { x1: 54.5, y1: 4, x2: 54.5, y2: 105 }, grid);
    el('line', { x1: 4, y1: 54.5, x2: 105, y2: 54.5 }, grid);
    const guide = el('g', { class: 'pad-guide' }, svg);
    const measure = el('g', { class: 'pad-measure' }, svg);
    const done = el('g', { class: 'pad-done' }, svg);
    const hintG = el('g', { class: 'pad-hint' }, svg);
    const live = el('path', { class: 'pad-live', d: '' }, svg);
    const dot = el('circle', { class: 'pad-dot', r: 3.2, cx: -10, cy: -10 }, svg);

    let expected = [];
    function loadChar() {
      guide.innerHTML = ''; done.innerHTML = ''; hintG.innerHTML = ''; measure.innerHTML = '';
      const strokes = data[chars[ci]];
      expected = strokes.map((d) => {
        const p = el('path', { d }, measure);
        const len = p.getTotalLength();
        const pts = Array.from({ length: N }, (_, i) => { const q = p.getPointAtLength((len * i) / (N - 1)); return [q.x, q.y]; });
        return { d, len, pts };
      });
      if (opts.mode === 'trace') strokes.forEach((d) => el('path', { d }, guide));
      container.querySelectorAll('.pc').forEach((s, i) => s.classList.toggle('now', i === ci));
      placeDot();
    }
    function placeDot() {
      const e = expected[si];
      if (e && opts.mode === 'trace') { dot.setAttribute('cx', e.pts[0][0]); dot.setAttribute('cy', e.pts[0][1]); } else { dot.setAttribute('cx', -10); }
    }

    function animateStroke(group, d, cls, ms = 450) {
      const p = el('path', { d, class: cls, pathLength: 100 }, group);
      p.style.animationDuration = ms + 'ms';
      return p;
    }

    function hint() {
      const e = expected[si];
      if (!e || busy) return;
      hintG.innerHTML = '';
      const p = animateStroke(hintG, e.d, 'hint-stroke draw', 700);
      setTimeout(() => p.remove(), 1600);
    }

    function demo() {
      if (busy) return;
      busy = true;
      hintG.innerHTML = '';
      const strokes = data[chars[ci]];
      strokes.forEach((d, i) => setTimeout(() => animateStroke(hintG, d, 'demo-stroke draw', 420), i * 480));
      setTimeout(() => { hintG.innerHTML = ''; busy = false; }, strokes.length * 480 + 700);
    }

    function accept() {
      animateStroke(done, expected[si].d, 'ink draw', 220);
      si += 1; strokeMisses = 0;
      opts.onStroke?.(true);
      if (si >= expected.length) {
        const span = container.querySelector(`.pc[data-i="${ci}"]`);
        if (span) { span.textContent = chars[ci]; span.classList.add('ok'); }
        ci += 1; si = 0;
        if (ci >= chars.length) { dot.setAttribute('cx', -10); busy = true; setTimeout(() => opts.onDone?.({ misses, total }), 450); return; }
        busy = true;
        setTimeout(() => { busy = false; loadChar(); }, 650);
        return;
      }
      placeDot();
    }

    function reject() {
      misses += 1; strokeMisses += 1;
      opts.onStroke?.(false);
      padEl.classList.remove('miss'); void padEl.offsetWidth; padEl.classList.add('miss');
      if (strokeMisses >= (opts.mode === 'trace' ? 1 : 2)) hint();
    }

    // Pointer handling
    let pts = null;
    const toSvg = (e) => {
      const m = svg.getScreenCTM();
      if (!m) return [0, 0];
      const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
      const q = p.matrixTransform(m.inverse());
      return [q.x, q.y];
    };
    const draw = () => { live.setAttribute('d', pts.length ? 'M' + pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L') : ''); };
    const down = (e) => { if (busy || ci >= chars.length) return; e.preventDefault(); svg.setPointerCapture?.(e.pointerId); pts = [toSvg(e)]; draw(); };
    const move = (e) => { if (!pts) return; e.preventDefault(); const p = toSvg(e); if (dist(p, pts[pts.length - 1]) > 0.6) { pts.push(p); draw(); } };
    const up = () => {
      if (!pts) return;
      const drawn = pts; pts = null;
      const e = expected[si];
      const r = judge(drawn, e.pts, e.len, opts.mode);
      live.setAttribute('d', '');
      if (r.ok) accept(); else {
        const ghost = el('path', { d: 'M' + drawn.map((p) => p.join(',')).join('L'), class: 'pad-wrong' }, svg);
        setTimeout(() => ghost.remove(), 500);
        reject();
      }
    };
    svg.addEventListener('pointerdown', down);
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', () => { pts = null; live.setAttribute('d', ''); });

    function restart() { ci = 0; si = 0; misses = 0; strokeMisses = 0; busy = false; container.querySelectorAll('.pc').forEach((s) => { s.classList.remove('ok'); if (opts.mode !== 'trace') s.textContent = '・'; }); loadChar(); }

    if (!chars.length) { setTimeout(() => opts.onDone?.({ misses: 0, total: 0, skipped: true }), 0); return { demo() {}, hint() {}, restart() {}, destroy() {} }; }
    loadChar();
    return { demo, hint, restart, destroy() { container.innerHTML = ''; } };
  }

  NN.writing = { mount, judge, resample };
})(typeof window !== 'undefined' ? window : globalThis);
