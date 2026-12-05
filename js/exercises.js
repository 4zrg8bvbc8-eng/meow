/* Builds the exercise queue for lessons and reviews, and checks answers. */
(function (root) {
  const NN = root.NN;
  const K = NN.kana;
  const { items } = NN.course;

  const api = { random: Math.random };
  const rnd = () => api.random();

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const sample = (arr, n) => shuffle(arr).slice(0, n);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

  const sameFamily = (a, b) => a.type === b.type && (a.type !== 'kana' || a.script === b.script);

  /** Distractors that can't be confused with the right answer. */
  function distractors(item, n, ctx) {
    const clash = (o) => o.id === item.id || o.en === item.en || o.jp === item.jp || K.loose(o.reading) === K.loose(item.reading);
    const familiar = [...(ctx.lessonIds || []), ...(ctx.known || [])]
      .map((id) => items[id]).filter((o) => o && sameFamily(o, item) && !clash(o));
    const uniq = (list) => [...new Map(list.map((o) => [o.id, o])).values()];
    let chosen = sample(uniq(familiar), n);
    if (chosen.length < n) {
      const rest = Object.values(items).filter((o) => sameFamily(o, item) && !clash(o) && !chosen.includes(o));
      chosen = chosen.concat(sample(rest, n - chosen.length));
    }
    // Avoid two options with the same face.
    const seen = new Set([item.en, item.jp]);
    return chosen.filter((o) => {
      if (seen.has(o.en) || seen.has(o.jp)) return false;
      seen.add(o.en); seen.add(o.jp);
      return true;
    });
  }

  const intro = (item) => ({ kind: 'intro', item });

  function choice(item, mode, ctx) {
    if (mode === 'listen' && !ctx.audio) mode = 'recall';
    const opts = item.type === 'sentence' ? 2 : 3;
    return { kind: 'choice', item, mode, options: shuffle([item, ...distractors(item, opts, ctx)]).map((o) => o.id) };
  }

  function match(list) {
    const ids = list.map((i) => i.id);
    return { kind: 'match', items: ids, left: shuffle(ids), right: shuffle(ids) };
  }

  /** mode 'reading': see Japanese, type its reading. 'recall': see English, type Japanese. */
  function type(item, mode) {
    return { kind: 'type', item, mode: mode || (item.type === 'kana' || item.kanjiFocus ? 'reading' : 'recall') };
  }

  function build(item, mode, ctx) {
    if (mode === 'listen' && !ctx.audio) mode = 'jp';
    const others = Object.values(items).filter((o) => o.type === 'sentence' && o.id !== item.id);
    let tiles;
    if (mode === 'en') {
      const lower = new Set(item.enTokens.map((t) => t.toLowerCase()));
      const pool = [...new Set(others.flatMap((o) => o.enTokens))].filter((t) => !lower.has(t.toLowerCase()));
      const extra = sample(pool, Math.min(3, Math.max(2, 6 - item.enTokens.length)));
      tiles = item.enTokens.map((t) => ({ text: t })).concat(extra.map((t) => ({ text: t })));
    } else {
      const have = new Set(item.tokens.map((t) => t.jp));
      const poolMap = new Map();
      others.forEach((o) => o.tokens.forEach((t) => { if (!have.has(t.jp)) poolMap.set(t.jp, t); }));
      const extra = sample([...poolMap.values()], Math.min(3, Math.max(2, 6 - item.tokens.length)));
      tiles = item.tokens.concat(extra).map((t) => ({ ...t }));
    }
    return { kind: 'build', item, mode, tiles: shuffle(tiles) };
  }

  /** A stretch exercise for something the learner has met before. */
  function harder(item, ctx) {
    if (item.type === 'sentence') return build(item, pick(ctx.audio ? ['en', 'listen', 'jp'] : ['en', 'jp']), ctx);
    const kinds = ['recall', 'type'];
    if (ctx.audio) kinds.push('listen');
    const k = pick(kinds);
    return k === 'type' ? type(item) : choice(item, k, ctx);
  }

  function easier(item, ctx) {
    if (item.type === 'sentence') return pick([build(item, 'jp', ctx), choice(item, 'read', ctx)]);
    return choice(item, pick(ctx.audio ? ['read', 'recall', 'listen'] : ['read', 'recall']), ctx);
  }

  /** A fresh exercise of the same kind, used when a mistake is re-queued. */
  function regenerate(ex, ctx) {
    switch (ex.kind) {
      case 'choice': return choice(ex.item, ex.mode, ctx);
      case 'build': return build(ex.item, ex.mode, ctx);
      case 'type': return type(ex.item, ex.mode);
      default: return ex;
    }
  }

  function forLesson(lesson, ctx) {
    ctx = { ...ctx, lessonIds: lesson.items };
    const list = lesson.items.map((id) => items[id]);
    const replay = list.every((i) => ctx.known.has(i.id));
    const singles = list.filter((i) => i.type !== 'sentence');
    const sents = list.filter((i) => i.type === 'sentence');
    const seq = [];

    // Meet two new things at a time, then recognise them straight away.
    for (let k = 0; k < singles.length; k += 2) {
      const chunk = singles.slice(k, k + 2);
      if (!replay) chunk.forEach((i) => seq.push(intro(i)));
      chunk.forEach((i) => seq.push(choice(i, 'read', ctx)));
    }
    if (singles.length >= 3) seq.push(match(sample(singles, Math.min(5, singles.length))));
    shuffle(singles).slice(0, singles.length > 6 ? 5 : 6).forEach((i) => seq.push(harder(i, ctx)));

    sents.forEach((s) => {
      if (!replay) seq.push(intro(s));
      seq.push(build(s, 'jp', ctx));
    });
    shuffle(sents).forEach((s) => seq.push(build(s, ctx.audio && rnd() < 0.4 ? 'listen' : 'en', ctx)));

    // Mix in a couple of earlier items so old stations stay fresh.
    const older = [...ctx.known].filter((id) => items[id] && !lesson.items.includes(id));
    const weakest = older.sort((a, b) => (ctx.srs[a]?.box || 0) - (ctx.srs[b]?.box || 0)).slice(0, 6);
    sample(weakest, 2).forEach((id) => seq.push(harder(items[id], ctx)));
    return seq;
  }

  function forReview(ids, ctx) {
    ctx = { ...ctx, lessonIds: ids };
    const list = ids.map((id) => items[id]).filter(Boolean);
    const box = (i) => ctx.srs[i.id]?.box || 1;
    const seq = [];
    const fresh = list.filter((i) => i.type !== 'sentence' && box(i) <= 2);
    if (fresh.length >= 4) seq.push(match(sample(fresh, Math.min(5, fresh.length))));
    list.forEach((i) => seq.push(box(i) <= 2 ? easier(i, ctx) : harder(i, ctx)));
    return seq.length > 1 ? [seq[0], ...shuffle(seq.slice(1))] : seq;
  }

  // ---------- answer checking ----------

  const normEn = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

  function typedAnswers(item, mode) {
    if (mode === 'reading' || item.type === 'kana') return [item.reading, item.romaji, ...(item.accept || [])];
    return [item.reading, ...(item.accept || [])];
  }

  function checkTyped(ex, text) {
    return K.matches(text || '', typedAnswers(ex.item, ex.mode));
  }

  function checkBuild(ex, tiles) {
    if (ex.mode === 'en') {
      const got = normEn(tiles.map((t) => t.text).join(' '));
      return [ex.item.en, ...(ex.item.alt || [])].some((a) => normEn(a) === got);
    }
    return tiles.map((t) => t.jp).join('') === ex.item.jp;
  }

  Object.assign(api, { forLesson, forReview, regenerate, checkTyped, checkBuild, normEn, shuffle, distractors, choice, build, type, match, intro });
  NN.ex = api;
})(typeof window !== 'undefined' ? window : globalThis);
