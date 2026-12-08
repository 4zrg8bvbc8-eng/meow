/*
 * Merging progress between devices. Merges never lose learning: for every lesson, review item,
 * stamp and day, the better or more recent record wins. Device-only details (reminders, consent,
 * onboarding) never leave the device.
 */
(function (root) {
  const NN = (root.NN = root.NN || {});

  const LOCAL_ONLY = ['onboarded', 'accepted', 'placementQueue'];
  const LOCAL_SETTINGS = ['reminder', 'theme', 'lang'];

  /** The part of the state that is uploaded. */
  function syncable(state) {
    const out = {};
    Object.keys(state).forEach((k) => { if (!LOCAL_ONLY.includes(k)) out[k] = state[k]; });
    out.settings = { ...(state.settings || {}) };
    LOCAL_SETTINGS.forEach((k) => delete out.settings[k]);
    return out;
  }

  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const num = (x) => (Number.isFinite(x) ? x : 0);

  /** Combine two records of the same skill ({ times, best, at, tested? }) without losing either. */
  function better(a, b) {
    if (!a) return b;
    if (!b) return a;
    const newer = num(b.at) > num(a.at) ? b : a;
    const r = { ...newer, times: Math.max(num(a.times), num(b.times)), best: Math.max(num(a.best), num(b.best)), at: Math.max(num(a.at), num(b.at)) };
    // "tested" marks a station passed by a skip-ahead test rather than played; real play on either device wins.
    if (r.times > 0) delete r.tested; else if (a.tested || b.tested) r.tested = true;
    return r;
  }

  /** Merge remote progress into local state. Returns a new state object. */
  function merge(local, remote) {
    if (!remote) return local;
    const L = obj(local);
    const R = obj(remote);
    const out = { ...L };

    // Totals and streaks
    out.xp = Math.max(num(L.xp), num(R.xp));
    out.xpByDay = { ...obj(R.xpByDay) };
    Object.entries(obj(L.xpByDay)).forEach(([d, v]) => { out.xpByDay[d] = Math.max(num(v), num(out.xpByDay[d])); });
    const lDay = L.lastDay || '';
    const rDay = R.lastDay || '';
    if (rDay > lDay) { out.lastDay = rDay; out.streak = num(R.streak); }
    else if (rDay === lDay) out.streak = Math.max(num(L.streak), num(R.streak));
    out.best = Math.max(num(L.best), num(R.best), num(out.streak));

    // Lessons
    out.done = {};
    new Set([...Object.keys(obj(L.done)), ...Object.keys(obj(R.done))]).forEach((id) => {
      const a = obj(L.done)[id];
      const b = obj(R.done)[id];
      if (!a || !b) { out.done[id] = a || b; return; }
      const rec = {};
      ['read', 'speak', 'write'].forEach((s) => { const m = better(a[s], b[s]); if (m) rec[s] = m; });
      rec.skipped = !!(a.skipped && b.skipped) || (!!a.skipped && !b.read) || (!!b.skipped && !a.read);
      out.done[id] = rec;
    });

    // Review schedule: keep whichever device reviewed the item most recently
    out.srs = { ...obj(R.srs) };
    Object.entries(obj(L.srs)).forEach(([id, r]) => {
      const o = out.srs[id];
      if (!o) { out.srs[id] = r; return; }
      const m = { ...(num(r.seen) >= num(o.seen) ? r : o) };
      ['right', 'wrong'].forEach((k) => { if (k in r || k in o) m[k] = Math.max(num(r[k]), num(o[k])); });
      out.srs[id] = m;
    });

    out.writeStats = { ...obj(R.writeStats) };
    Object.entries(obj(L.writeStats)).forEach(([c, w]) => {
      const o = obj(out.writeStats[c]);
      out.writeStats[c] = { ok: Math.max(num(w.ok), num(o.ok)), miss: Math.max(num(w.miss), num(o.miss)) };
    });
    out.testedOut = { ...obj(R.testedOut), ...obj(L.testedOut) };
    out.stamps = { ...obj(R.stamps) };
    // Stamps: keep every stamp, dated by whichever device earned it first.
    Object.entries(obj(L.stamps)).forEach(([k, v]) => {
      const o = out.stamps[k];
      out.stamps[k] = o && (!v || String(o) < String(v)) ? o : v; // values are dates like 2026-12-05
    });

    // Mock exams: the best score, "passed" and the number of attempts never go down; the newer last result wins.
    out.exams = { ...obj(R.exams) };
    Object.entries(obj(L.exams)).forEach(([id, x]) => {
      const y = out.exams[id];
      if (!y) { out.exams[id] = x; return; }
      const newer = num(obj(x.last).at) >= num(obj(y.last).at) ? x : y;
      out.exams[id] = { best: Math.max(num(x.best), num(y.best)), passed: !!(x.passed || y.passed), attempts: Math.max(num(x.attempts), num(y.attempts)), last: newer.last };
    });

    // Settings: a brand-new device takes the account's settings; otherwise this device's choices stay.
    const fresh = !Object.keys(obj(L.done)).length && !num(L.xp);
    const keep = {};
    LOCAL_SETTINGS.forEach((k) => { if (L.settings && k in L.settings) keep[k] = L.settings[k]; });
    out.settings = fresh ? { ...obj(L.settings), ...obj(R.settings), ...keep } : { ...obj(R.settings), ...obj(L.settings) };
    if (fresh && R.lastLine) out.lastLine = R.lastLine;
    out.v = Math.max(num(L.v), num(R.v)) || 2;
    return out;
  }

  NN.sync = { merge, syncable, LOCAL_ONLY };
})(typeof window !== 'undefined' ? window : globalThis);
