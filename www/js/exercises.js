/* Builds exercise queues for every kind of session, and checks answers. */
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

  const isSingle = (i) => i.type !== 'sentence';
  const family = (i) => (i.type === 'kana' ? 'kana-' + i.script : i.type);
  const reviewable = (id) => items[id] && !items[id].story;

  /** Distractors that can't be confused with the right answer. */
  function distractors(item, n, ctx) {
    const clash = (o) => o.id === item.id || o.en === item.en || o.jp === item.jp || K.loose(o.reading) === K.loose(item.reading) || o.story;
    const fam = family(item);
    const ok = (o) => o && family(o) === fam && !clash(o);
    const familiar = [...new Set([...(ctx.lessonIds || []), ...(ctx.known || [])])].map((id) => items[id]).filter(ok);
    let chosen = sample(familiar, n);
    if (chosen.length < n) {
      const rest = Object.values(items).filter((o) => ok(o) && !chosen.includes(o));
      chosen = chosen.concat(sample(rest, n - chosen.length));
    }
    const seen = new Set([item.en, item.jp]);
    return chosen.filter((o) => {
      if (seen.has(o.en) || seen.has(o.jp)) return false;
      seen.add(o.en); seen.add(o.jp);
      return true;
    });
  }

  const intro = (item) => ({ kind: 'intro', item });
  const grammar = (lesson) => ({ kind: 'grammar', grammar: lesson.grammar, item: null });

  function choice(item, mode, ctx) {
    if (mode === 'listen' && !ctx.audio) mode = 'recall';
    const n = item.type === 'sentence' ? 2 : 3;
    return { kind: 'choice', item, mode, options: shuffle([item, ...distractors(item, n, ctx)]).map((o) => o.id) };
  }

  function match(list) {
    const ids = list.map((i) => i.id);
    return { kind: 'match', items: ids, left: shuffle(ids), right: shuffle(ids) };
  }

  /** 'reading': see Japanese, type its reading. 'recall': see English, type the Japanese. */
  function type(item, mode) {
    return { kind: 'type', item, mode: mode || (item.type === 'kana' || item.kanjiFocus ? 'reading' : 'recall') };
  }

  function build(item, mode, ctx) {
    if (mode === 'listen' && !ctx.audio) mode = 'jp';
    // Arranging translated words only works for English (other languages may not split into words the same way).
    if (mode === 'en' && ctx.lang && ctx.lang !== 'en') mode = 'jp';
    const others = Object.values(items).filter((o) => o.type === 'sentence' && o.id !== item.id);
    let tiles;
    if (mode === 'en') {
      const lower = new Set(item.enTokens.map((t) => t.toLowerCase()));
      const pool = [...new Set(others.flatMap((o) => o.enTokens))].filter((t) => !lower.has(t.toLowerCase()));
      tiles = item.enTokens.map((t) => ({ text: t })).concat(sample(pool, item.enTokens.length > 6 ? 2 : 3).map((t) => ({ text: t })));
    } else {
      const have = new Set(item.tokens.map((t) => t.jp));
      const pool = new Map();
      others.forEach((o) => o.tokens.forEach((t) => { if (!have.has(t.jp) && !/[、。！？]/.test(t.jp)) pool.set(t.jp, t); }));
      tiles = item.tokens.concat(sample([...pool.values()], item.tokens.length > 6 ? 2 : 3)).map((t) => ({ ...t }));
    }
    return { kind: 'build', item, mode, tiles: shuffle(tiles) };
  }

  function harder(item, ctx) {
    if (item.type === 'sentence') return build(item, pick(ctx.audio ? ['en', 'listen', 'jp'] : ['en', 'jp']), ctx);
    const kinds = ['recall', 'type'];
    if (ctx.audio) kinds.push('listen');
    const k = pick(kinds);
    return k === 'type' ? type(item) : choice(item, k, ctx);
  }

  function easier(item, ctx) {
    if (item.type === 'sentence') return rnd() < 0.5 ? build(item, 'jp', ctx) : choice(item, 'read', ctx);
    return choice(item, pick(ctx.audio ? ['read', 'recall', 'listen'] : ['read', 'recall']), ctx);
  }

  function regenerate(ex, ctx) {
    switch (ex.kind) {
      case 'choice': return choice(ex.item, ex.mode, ctx);
      case 'build': return build(ex.item, ex.mode, ctx);
      default: return { ...ex };
    }
  }

  // ---------------------------------------------------------------- reading sessions

  function forLesson(lesson, ctx) {
    if (lesson.story) return forStory(lesson);
    ctx = { ...ctx, lessonIds: lesson.items };
    const list = lesson.items.map((id) => items[id]);
    const replay = list.every((i) => ctx.known.has(i.id));
    const singles = list.filter(isSingle);
    const sents = list.filter((i) => !isSingle(i));
    const seq = [];
    if (lesson.grammar && !replay) seq.push(grammar(lesson));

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

    const older = [...ctx.known].filter((id) => reviewable(id) && !lesson.items.includes(id));
    const weakest = older.sort((a, b) => (ctx.srs[a]?.box || 0) - (ctx.srs[b]?.box || 0)).slice(0, 6);
    sample(weakest, 2).forEach((id) => seq.push(harder(items[id], ctx)));
    return seq;
  }

  function forStory(lesson) {
    const seq = [{ kind: 'story', lesson, item: null }];
    lesson.questions.forEach(([q, opts]) => {
      seq.push({ kind: 'quiz', question: q, options: shuffle(opts), answer: opts[0], item: null });
    });
    return seq;
  }

  function forReview(ids, ctx) {
    ctx = { ...ctx, lessonIds: ids };
    const list = ids.filter(reviewable).map((id) => items[id]);
    const box = (i) => ctx.srs[i.id]?.box || 1;
    const seq = [];
    const fresh = list.filter((i) => isSingle(i) && box(i) <= 2);
    if (fresh.length >= 4) seq.push(match(sample(fresh, Math.min(5, fresh.length))));
    list.forEach((i) => seq.push(box(i) <= 2 ? easier(i, ctx) : harder(i, ctx)));
    return seq.length > 1 ? [seq[0], ...shuffle(seq.slice(1))] : seq;
  }

  /** A quick check over a whole line: pass it to skip ahead. */
  function forTestOut(line, ctx) {
    const ids = line.lessons.flatMap((l) => l.items).filter(reviewable);
    ctx = { ...ctx, lessonIds: ids, known: new Set(ids) };
    return sample(ids, 12).map((id) => harder(items[id], ctx));
  }

  // ---------------------------------------------------------------- speaking & writing sessions

  function forSpeak(lesson) {
    const ids = lesson.story ? lesson.lines : lesson.items.filter((id) => items[id].type !== 'kana');
    const chosen = lesson.story ? ids : sample(ids, Math.min(8, ids.length));
    return chosen.map((id) => ({ kind: 'speak', item: items[id] }));
  }

  /** Characters we can stroke-check, given the loaded stroke data. */
  const writable = (text, strokes) => Array.from(text).every((c) => strokes && strokes[c]);

  function forWrite(lesson, strokes) {
    const list = lesson.items.map((id) => items[id]);
    const seq = [];
    if (lesson.kind === 'kana' || lesson.kind === 'kanji') {
      const chars = list.map((i) => i.write.join(''));
      list.forEach((i) => { if (writable(i.write.join(''), strokes)) seq.push({ kind: 'write', item: i, text: i.write.join(''), mode: 'trace' }); });
      shuffle(list).forEach((i) => { if (writable(i.write.join(''), strokes)) seq.push({ kind: 'write', item: i, text: i.write.join(''), mode: 'recall' }); });
      return chars.length ? seq : [];
    }
    list.filter((i) => i.type === 'word').forEach((i) => {
      if (Array.from(i.jp).length <= 4 && writable(i.jp, strokes)) seq.push({ kind: 'write', item: i, text: i.jp, mode: K.hasKanji(i.jp) ? 'trace' : 'recall' });
    });
    const words = seq.slice(0, 5);
    const sentences = list.filter((i) => i.type === 'sentence').map((i) => ({ kind: 'compose', item: i }));
    const out = [...words, ...sentences];
    // A sentence lesson with nothing to draw still practises writing by typing.
    if (!out.length) list.slice(0, 5).forEach((i) => out.push(type(i, 'recall')));
    return out;
  }

  // ---------------------------------------------------------------- answer checking

  const normEn = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

  function typedAnswers(item, mode) {
    if (mode === 'reading' || item.type === 'kana') return [item.reading, item.romaji, ...(item.accept || [])];
    return [item.reading, ...(item.accept || [])];
  }

  const checkTyped = (ex, text) => K.matches(text || '', typedAnswers(ex.item, ex.mode));

  /** Whole-sentence composition: particles may be typed as they sound (wa, o, e). */
  function checkCompose(item, text) {
    const variants = [item.reading];
    const spoken = item.tokens.map((t) => ({ は: 'わ', へ: 'え' }[t.reading] || t.reading)).join('');
    variants.push(spoken);
    const got = K.loose(K.typedToKana(String(text).replace(/\s+/g, '')));
    if (!got) return false;
    if (variants.some((v) => K.loose(v) === got)) return true;
    // Kanji typed with an IME: compare to the written form.
    return K.loose(item.jp) === K.loose(String(text));
  }

  function checkBuild(ex, tiles) {
    if (ex.mode === 'en') {
      const got = normEn(tiles.map((t) => t.text).join(' '));
      return [ex.item.en, ...(ex.item.alt || [])].some((a) => normEn(a) === got);
    }
    return tiles.map((t) => t.jp).join('') === ex.item.jp;
  }

  /** How close a speech-recognition transcript is to the target, 0–1. */
  function speechScore(item, transcripts) {
    const strip = (s) => K.loose(String(s)).replace(/[^぀-ヿ一-鿿0-9a-z]/g, '');
    const targets = [item.jp, item.reading].map(strip);
    let best = 0;
    for (const t of transcripts) {
      for (const cand of [strip(t), strip(K.toHiragana(t))]) {
        for (const target of targets) {
          if (!cand || !target) continue;
          best = Math.max(best, 1 - lev(cand, target) / Math.max(cand.length, target.length));
        }
      }
    }
    return best;
  }

  function lev(a, b) {
    const m = a.length, n = b.length;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }

  Object.assign(api, {
    forLesson, forReview, forTestOut, forSpeak, forWrite, regenerate,
    checkTyped, checkBuild, checkCompose, speechScore, normEn, shuffle, sample, distractors,
    choice, build, type, match, intro,
  });
  NN.ex = api;
})(typeof window !== 'undefined' ? window : globalThis);
