/* Run with: node tests/run-tests.js */
const path = require('path');
const assert = require('assert');
for (const f of ['config', 'i18n', 'kana', 'course', 'srs', 'exercises', 'legal', 'rules', 'sync', 'exams']) require(path.join(__dirname, '..', 'www', 'js', f + '.js'));
require(path.join(__dirname, '..', 'www', 'data', 'strokes.js'));
const { kana: K, course, srs: SRS, ex: EX, strokes: STROKES, legal: LEGAL, rules: RULES, sync: SYNC, exams: EXAMS } = globalThis.NN;

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; } };

test('kana to romaji', () => {
  const cases = { 'こんにちは': 'konnichiha', 'がっこう': 'gakkou', 'きょう': 'kyou', 'コーヒー': 'koohii', 'まっちゃ': 'matcha', 'しんぶん': 'shinbun', 'ぎゅうにゅう': 'gyuunyuu', 'タクシー': 'takushii' };
  for (const [k, r] of Object.entries(cases)) assert.strictEqual(K.toRomaji(k), r, k);
});
test('romaji to kana', () => {
  const cases = { konnichiwa: 'こんにちわ', gakkou: 'がっこう', kyou: 'きょう', si: 'し', tu: 'つ', hu: 'ふ', matcha: 'まっちゃ', konbanwa: 'こんばんわ', konnbanwa: 'こんばんわ', "hon'ya": 'ほんや', n: 'ん', nn: 'ん', 'ko-hi-': 'こーひー' };
  for (const [r, k] of Object.entries(cases)) assert.strictEqual(K.fromRomaji(r), k, r);
});
test('lenient matching', () => {
  assert(K.matches('koohii', ['コーヒー']));
  assert(K.matches('kōhī', ['コーヒー']));
  assert(K.matches('gakkoo', ['がっこう']));
  assert(K.matches('Gakkou ', ['がっこう']));
  assert(K.matches('がっこう', ['がっこう']));
  assert(K.matches('wo', ['を']) && K.matches('o', ['を']));
  assert(K.matches('konnichiwa', ['こんにちは', 'konnichiwa']));
  assert(K.matches('kinyoubi', ['きんようび']) && K.matches("kin'youbi", ['きんようび']));
  assert.strictEqual(K.toRomaji('きんようび'), "kin'youbi");
  assert(!K.matches('gako', ['がっこう']));
  assert(!K.matches('', ['あ']));
});
test('particles in sentence romaji', () => {
  const s = course.items['s:私は学生です'];
  assert.strictEqual(s.romaji, 'watashi wa gakusei desu');
});

test('course integrity', () => {
  const ids = new Set();
  course.lessons.forEach((l) => {
    if (l.story) l.lines.forEach((id) => assert(course.items[id], 'missing ' + id));
    else assert(l.items.length > 0, l.id + ' empty');
    l.items.forEach((id) => { assert(course.items[id], 'missing ' + id); assert(!ids.has(id), 'item in two lessons: ' + id); ids.add(id); });
  });
  Object.values(course.items).forEach((it) => {
    assert(it.romaji && !/[぀-ヿ一-鿿]/.test(it.romaji), 'bad romaji for ' + it.id + ': ' + it.romaji);
    if (it.type === 'sentence' && !it.story) {
      it.tokens.forEach((t) => assert(!/[一-鿿]/.test(t.reading), 'token reading has kanji in ' + it.id));
      assert(it.enTokens.length > 1, 'too few English tokens ' + it.id);
    } else {
      assert(!/[一-鿿]/.test(it.reading), 'reading has kanji: ' + it.id);
    }
  });
});

test('every exercise is answerable', () => {
  const known = new Set();
  const srs = {};
  for (let run = 0; run < 3; run++) {
    course.lessons.forEach((lesson) => {
      [false, true].forEach((audio) => {
        const seq = EX.forLesson(lesson, { known, audio, srs });
        assert(seq.length >= (lesson.story ? 3 : 4), lesson.id + ' too short');
        seq.forEach((ex) => {
          if (ex.kind === 'choice') {
            assert(ex.options.includes(ex.item.id));
            assert(ex.options.length >= 2, 'few options ' + ex.item.id);
            const faces = ex.options.map((id) => course.items[id][ex.mode === 'read' ? 'en' : 'jp']);
            assert.strictEqual(new Set(faces).size, faces.length, 'duplicate faces ' + ex.item.id);
          }
          if (ex.kind === 'build') {
            if (ex.mode === 'en') {
              const used = [];
              ex.item.enTokens.forEach((t) => { const i = ex.tiles.findIndex((x, j) => x.text === t && !used.includes(j)); assert(i >= 0); used.push(i); });
              assert(EX.checkBuild(ex, used.map((i) => ex.tiles[i])));
            } else {
              const used = [];
              ex.item.tokens.forEach((t) => { const i = ex.tiles.findIndex((x, j) => x.jp === t.jp && !used.includes(j)); assert(i >= 0); used.push(i); });
              assert(EX.checkBuild(ex, used.map((i) => ex.tiles[i])));
            }
          }
          if (ex.kind === 'type') {
            assert(EX.checkTyped(ex, ex.item.romaji), 'romaji not accepted for ' + ex.item.id + ' (' + ex.item.romaji + ')');
            assert(EX.checkTyped(ex, ex.item.reading), 'kana not accepted for ' + ex.item.id);
          }
        });
      });
      lesson.items.forEach((id) => { known.add(id); SRS.learn(srs, id); });
    });
  }
});

test('course shape', () => {
  assert(course.lines.length >= 15, 'lines');
  const lineIds = new Set(course.lines.map((l) => l.id));
  course.lines.forEach((l) => (l.requires || []).forEach((r) => assert(lineIds.has(r), l.id + ' requires unknown ' + r)));
  // Every line is reachable from the start.
  const open = new Set();
  for (let pass = 0; pass < course.lines.length; pass++) course.lines.forEach((l) => { if ((l.requires || []).every((r) => open.has(r))) open.add(l.id); });
  assert.strictEqual(open.size, course.lines.length, 'unreachable lines');
  const lessonIds = course.lessons.map((l) => l.id);
  assert.strictEqual(new Set(lessonIds).size, lessonIds.length, 'duplicate lesson ids');
  course.lessons.forEach((l) => {
    assert(l.skills.includes('read'));
    if (l.kind === 'kana') assert(!l.skills.includes('speak'), l.id + ' kana should not have speak');
    if (l.story) { assert(l.questions.length >= 2, l.id + ' needs questions'); l.questions.forEach(([q, o]) => assert(o.length >= 2 && new Set(o).size === o.length, l.id + ' quiz ' + q)); }
  });
  const kanji = Object.values(course.items).filter((i) => i.type === 'kanji');
  assert(kanji.length >= 60, 'kanji count ' + kanji.length);
  assert(course.lessons.filter((l) => l.story).length >= 5, 'stories');
});

test('stroke data covers every writable character', () => {
  Object.values(course.items).forEach((it) => (it.write || []).forEach((ch) => Array.from(ch).forEach((c) => assert(STROKES[c] && STROKES[c].length, 'no strokes for ' + c))));
  assert.strictEqual(STROKES['あ'].length, 3);
  assert.strictEqual(STROKES['日'].length, 4);
});

test('stages follow the JLPT levels and every line belongs to one', () => {
  assert.deepStrictEqual(course.stages.map((s) => s.id), ['N5', 'N4', 'N3', 'N2', 'N1']);
  course.lines.forEach((l) => assert(course.stages.some((s) => s.id === l.stage), l.id + ' has no stage'));
  course.stages.forEach((s) => assert(s.lines.length >= 3, s.id + ' needs lines'));
  // A line never requires a line from a later stage.
  const rank = (id) => course.stages.findIndex((s) => s.id === course.lines.find((l) => l.id === id).stage);
  course.lines.forEach((l) => l.requires.forEach((r) => assert(rank(r) <= rank(l.id), l.id + ' requires a later stage')));
  course.stages.slice(1).forEach((s) => assert(s.lines.some((l) => l.lessons.some((x) => x.grammar)), s.id + ' teaches grammar'));
});

test('mock exams: one per level, well-formed and answerable', () => {
  assert.deepStrictEqual(EXAMS.LEVELS.map((l) => l.id), ['N5', 'N4', 'N3', 'N2', 'N1']);
  const ids = new Set();
  EXAMS.LEVELS.forEach((lv) => {
    const qs = EXAMS.questions(lv);
    assert(qs.length >= 25, lv.id + ' has ' + qs.length + ' questions');
    assert(lv.sections.some((s) => s.id === 'listen'), lv.id + ' listening');
    assert.strictEqual(lv.parts.reduce((a, p) => a + p.max, 0), 180);
    lv.parts.forEach((p) => assert(qs.some((q) => (lv.parts.length === 2 && q.part === 'reading' ? 'lang' : q.part) === p.id), lv.id + ' no questions for ' + p.id));
    qs.forEach((q) => {
      assert(!ids.has(q.id), 'duplicate ' + q.id); ids.add(q.id);
      assert(EXAMS.KINDS[q.kind], 'kind ' + q.kind);
      assert(q.o.length >= 3 && q.o.length <= 4, q.id + ' options');
      assert.strictEqual(new Set(q.o).size, q.o.length, q.id + ' duplicate options');
      assert(q.e && q.e.length > 10, q.id + ' needs an explanation');
      if (q.star) { assert.strictEqual(q.o.length, 4); assert(q.at >= 0 && q.at < 4); }
      if (q.kind === 'kanji' || q.kind === 'write' || q.kind === 'paraphrase') assert(/\{[^}]+\}/.test(q.q), q.id + ' needs an underlined part');
      if (['context', 'grammar', 'form'].includes(q.kind)) assert(q.q.includes('（　）'), q.id + ' needs a blank');
      if (q.section.id === 'listen') assert(q.script.length || q.say, q.id + ' needs audio');
      if (q.spoken) assert.strictEqual(q.o.length, 3, q.id + ' spoken options come in threes');
      const { order, answer } = EXAMS.arrange(q, () => 0.42);
      assert.deepStrictEqual([...order].sort(), q.o.map((_, i) => i));
      assert.strictEqual(order[answer], q.star ? q.at : 0);
    });
    // Scoring: all right passes with 180, nothing answered fails with 0, and a section minimum can fail a high total.
    const all = {}; qs.forEach((q) => { all[q.id] = q.star ? q.at : 0; });
    const full = EXAMS.score(lv, all);
    assert(full.passed && full.total === 180 && full.correct === qs.length, lv.id + ' full marks');
    const none = EXAMS.score(lv, {});
    assert(!none.passed && none.total === 0);
    const noListen = { ...all }; qs.filter((q) => q.part === 'listen').forEach((q) => { delete noListen[q.id]; });
    const r = EXAMS.score(lv, noListen);
    assert(r.total >= lv.pass && !r.passed, lv.id + ': a zero in listening fails even with a high total');
  });
});

test('speaking and writing sessions', () => {
  course.lessons.forEach((l) => {
    if (l.skills.includes('speak')) {
      const s = EX.forSpeak(l);
      assert(s.length > 0, l.id + ' no speak items');
      s.forEach((e) => assert(e.item && e.item.jp, l.id + ' bad speak item'));
    }
    if (l.skills.includes('write')) {
      const w = EX.forWrite(l, STROKES);
      assert(w.length > 0, l.id + ' no write items');
      w.forEach((e) => { if (e.kind === 'write') Array.from(e.text).forEach((c) => assert(STROKES[c], c)); });
    }
  });
});

test('speech scoring', () => {
  const it = course.items['s:私は学生です'];
  assert(EX.speechScore(it, ['私は学生です']) > 0.99);
  assert(EX.speechScore(it, ['わたしはがくせいです']) > 0.99);
  assert(EX.speechScore(it, ['私は先生です']) < 0.95);
  assert(EX.speechScore(it, ['こんにちは']) < 0.5);
  assert.strictEqual(EX.speechScore(it, []), 0);
});

test('sentence composition', () => {
  const it = course.items['s:私は学生です'];
  assert(EX.checkCompose(it, 'watashi wa gakusei desu'));
  assert(EX.checkCompose(it, 'わたしはがくせいです'));
  assert(EX.checkCompose(it, 'watashiwagakuseidesu'));
  assert(EX.checkCompose(it, '私は学生です'));
  assert(!EX.checkCompose(it, 'watashi wa sensei desu'));
});

test('test-out quiz', () => {
  course.lines.forEach((line) => {
    const seq = EX.forTestOut(line, { known: new Set(), audio: false, srs: {} });
    assert(seq.length >= Math.min(8, line.lessons.flatMap((l) => l.items).length), line.id + ' test-out too short');
  });
});

test('legal texts render, with gaps marked', () => {
  ['privacy', 'terms', 'storage', 'credits'].forEach((k) => assert(LEGAL[k]().length > 400, k));
  globalThis.NN.config.owner = '';
  assert(LEGAL.terms().includes('class="todo"'));
  assert(LEGAL.missing().includes('owner'));
});

test('leitner boxes', () => {
  const s = {}; const t0 = 1e12;
  SRS.learn(s, 'a', t0);
  assert.strictEqual(s.a.box, 1);
  SRS.grade(s, 'a', true, t0); // not yet due: no promotion
  assert.strictEqual(s.a.box, 1);
  SRS.grade(s, 'a', true, t0 + 2 * SRS.DAY);
  assert.strictEqual(s.a.box, 2);
  SRS.grade(s, 'a', false, t0 + 3 * SRS.DAY);
  assert.strictEqual(s.a.box, 1);
  assert.deepStrictEqual(SRS.dueIds(s, t0 + 3 * SRS.DAY), ['a']);
});

test('usernames: no spaces, safe characters, reserved names', () => {
  const bad = ['kuro fan', ' kuro', 'kuro\t', 'ab', 'a'.repeat(21), '_kuro', 'kuro.', 'ku..ro', 'kuro-fan', 'くろ', 'Admin', 'e.k.i.g.o', 'kuro@fan'];
  bad.forEach((u) => assert(!RULES.checkUsername(u).ok, u));
  assert(/spaces/.test(RULES.checkUsername('kuro fan').error));
  const ok = RULES.checkUsername('Kuro_Fan.92');
  assert(ok.ok && ok.display === 'Kuro_Fan.92' && ok.canonical === 'kuro_fan.92');
});

test('usernames: slurs and offensive words are refused, ordinary names and Japanese words are not', () => {
  // The offensive examples are written in ROT13 so this file doesn't spell them out.
  const rot = (s) => s.replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - b + 13) % 26 + b); });
  const blocked = ['shpx_lbh', 'S_H_P_X', 'ovgpu99', 'Ovt_Qvpx', 'f1hg_xheb', 'shhhhpx', 'wnc_ungre', 'xxx_snaf', 'anmv_99', 'cbea_fgne', 'ShPx', 'avttn_cyrnfr', 'XhebFuvg', 's.n.t.t.b.g'].map(rot);
  blocked.forEach((n, i) => {
    const c = RULES.checkUsername(n);
    assert(!c.ok && /isn't allowed/.test(c.error), 'offensive example #' + i);
  });
  ['Matsushita', 'Fukuoka_fan', 'Classic_Kuro', 'therapist_jo', 'Scunthorpe_Utd', 'Niigata_92', 'kikeru_jp', 'Pakistan_jp', 'spicy_ramen', 'peacock',
    'title_holder', 'Assam_tea', 'Dickens_fan', 'hancock', 'cocktail', 'Sussex_Kuro', 'Nazim', 'night_owl', 'pass_hit', 'grape_jp', 'analysis',
    'yoshitaka', 'Yuki_Tanaka', 'shitara_k', 'Hiroshi.T', 'Sanshiro', 'kakashi99', 'cumberland', 'scrapbook', 'Kuro_Fan.92']
    .forEach((n) => assert(RULES.checkUsername(n).ok, n));
});

test('emails and password rules (without the dictionary checker)', () => {
  assert(RULES.checkEmail(' Yuki@Example.COM ').value === 'yuki@example.com');
  ['', 'yuki', 'yuki@', 'yuki@example', 'a b@example.com', '<x>@example.com'].forEach((e) => assert(!RULES.checkEmail(e).ok, e));
  const est = (score) => () => ({ score, feedback: { warning: null, suggestions: [] } });
  ['abcdefgh1!', 'ABCDEFGH1!', 'Abcdefgh!!', 'Abcdefgh12', ''].forEach((p) => assert(!RULES.passwordStrength(p, {}, est(4)).ok, p));
  assert(RULES.passwordStrength('Aa1!', {}, est(0)).ok, 'the four rules are all that is needed');
  assert(RULES.passwordStrength('Kuro fan 9', {}, est(0)).ok, 'a space counts as a special character');
  assert(RULES.passwordStrength('Ünïcode-ok-1', {}, est(0)).ok, 'accented letters count');
  const weak = RULES.passwordStrength('Password1!', {}, est(1));
  assert(weak.ok && weak.label === 'Medium', 'meeting the four rules always reaches Medium, even for a guessable password');
  assert.strictEqual(RULES.passwordStrength('Aa1!', {}, est(0)).label, 'Medium');
  assert.strictEqual(RULES.passwordStrength('Lantern-orbit-maple-91', {}, est(4)).label, 'Good');
  assert.strictEqual(RULES.passwordStrength('Kuro-fan-2026!', {}, est(2)).label, 'Good', 'long and not obvious is Good');
  assert.strictEqual(RULES.passwordStrength('Kuro-fan-2026!', {}).label, 'Good', 'before the checker loads, length decides');
  assert.strictEqual(RULES.passwordStrength('Kuro-fan1!', {}).label, 'Medium');
  assert.deepStrictEqual(['abc', 'abC', 'abC1', 'abC1!'].map((p) => RULES.passwordStrength(p, {}, est(0)).level), [0, 0, 1, 2]);
  assert(['abc', 'abC1'].every((p) => RULES.passwordStrength(p, {}, est(4)).label === 'Weak'), 'missing a rule is always Weak');
  assert.deepStrictEqual(RULES.passwordStrength('abc', {}, est(0)).checks.map((c) => c.met), [true, false, false, false]);
  assert(!RULES.passwordStrength('Aa1!' + 'x'.repeat(130), {}, est(4)).ok, 'over 128 characters fails');
  assert.strictEqual(RULES.LEVELS.length, 4);
});

test('sync merge never loses progress', () => {
  const local = { v: 2, xp: 100, xpByDay: { a: 10, b: 5 }, streak: 2, best: 4, lastDay: '2026-12-04', onboarded: true, accepted: { at: 'x' },
    done: { l1: { read: { times: 1, best: 80, at: 5 } }, l2: { skipped: true } }, srs: { w1: { box: 2, seen: 10, right: 3, wrong: 1 } },
    writeStats: { あ: { ok: 2, miss: 1 } }, testedOut: { H: true }, stamps: { s1: '2026-12-01' }, settings: { goal: 30, theme: 'dark', reminder: { on: true } } };
  const remote = { v: 2, xp: 140, xpByDay: { a: 4, c: 9 }, streak: 5, best: 5, lastDay: '2026-12-05',
    done: { l1: { read: { times: 3, best: 70, at: 9 }, speak: { times: 1, best: 100, at: 9 } }, l2: { read: { times: 1, best: 90, at: 3 } } },
    srs: { w1: { box: 3, seen: 20, right: 4, wrong: 0 }, w2: { box: 1, seen: 1 } }, writeStats: { あ: { ok: 1, miss: 3 } }, testedOut: { K: true },
    stamps: { s1: '2026-11-30', s2: '2026-12-02' }, settings: { goal: 75, theme: 'light' } };
  local.exams = { N5: { best: 120, passed: true, attempts: 2, last: { total: 120, at: 5 } }, N4: { best: 70, passed: false, attempts: 1, last: { total: 70, at: 9 } } };
  remote.exams = { N4: { best: 95, passed: true, attempts: 1, last: { total: 95, at: 7 } }, N3: { best: 60, passed: false, attempts: 1, last: { total: 60, at: 8 } } };
  const m = SYNC.merge(local, remote);
  assert.deepStrictEqual(m.exams.N4, { best: 95, passed: true, attempts: 1, last: { total: 70, at: 9 } });
  assert(m.exams.N5.passed && m.exams.N3.best === 60);
  assert.strictEqual(m.xp, 140);
  assert.deepStrictEqual(m.xpByDay, { a: 10, b: 5, c: 9 });
  assert.strictEqual(m.streak, 5); assert.strictEqual(m.lastDay, '2026-12-05'); assert.strictEqual(m.best, 5);
  assert.deepStrictEqual(m.done.l1.read, { times: 3, best: 80, at: 9 });
  assert(m.done.l1.speak && m.done.l2.read && !m.done.l2.skipped);
  assert.strictEqual(m.srs.w1.box, 3); assert.strictEqual(m.srs.w1.right, 4); assert.strictEqual(m.srs.w1.wrong, 1); assert(m.srs.w2);
  assert.deepStrictEqual(m.writeStats.あ, { ok: 2, miss: 3 });
  assert(m.testedOut.H && m.testedOut.K);
  assert.deepStrictEqual(m.stamps, { s1: '2026-11-30', s2: '2026-12-02' });
  assert.strictEqual(m.settings.goal, 30, 'an existing device keeps its own settings');
  assert.strictEqual(m.settings.theme, 'dark');
  assert(m.onboarded && m.accepted, 'device-only fields stay');
  const fresh = SYNC.merge({ v: 2, xp: 0, done: {}, settings: { goal: 30, theme: '' } }, remote);
  assert.strictEqual(fresh.settings.goal, 75, 'a new device takes the account settings');
  assert.strictEqual(fresh.settings.theme, '', 'but not the theme');
  const up = SYNC.syncable(local);
  assert(!('onboarded' in up) && !('accepted' in up) && !('reminder' in up.settings) && !('theme' in up.settings));
  assert.deepStrictEqual(SYNC.merge(m, m), m, 'merging is idempotent');
});

test('app languages', () => {
  const I = globalThis.NN.i18n;
  assert.strictEqual(I.detect(['zh-TW']), 'zh-Hant');
  assert.strictEqual(I.detect(['zh-Hant-HK']), 'zh-Hant');
  assert.strictEqual(I.detect(['zh-CN']), 'zh-Hans');
  assert.strictEqual(I.detect(['pt-BR']), 'pt');
  assert.strictEqual(I.detect(['ja-JP', 'fr-CA']), 'fr');
  assert.strictEqual(I.detect(['ja']), 'en');
  assert.strictEqual(I.t('{n} Stations', { n: 3 }), '3 Stations');
  // Every language pack loads, keeps every placeholder, and translates the screens people see first.
  const fs = require('fs');
  const dir = path.join(__dirname, '..', 'www', 'lang');
  const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
  for (const { code } of I.LANGS.filter((l) => l.code !== 'en')) {
    const file = path.join(dir, code + '.js');
    assert(fs.existsSync(file), 'no pack for ' + code);
    require(file);
    I._use(code);
    for (const en of ['Get Started', 'Choose your language', 'What should Ekigo prepare you for?', 'Start Learning', 'Practice', 'Settings']) {
      assert(I.has(en), code + ' is missing "' + en + '"');
    }
    const n = I.tn(2, '{n} Station', '{n} Stations');
    assert(n.includes('2'), code + ': ' + n);
    assert(/\d/.test(I.tmsg('Use at least 3 characters.')) && I.tmsg('Use at least 3 characters.') !== 'Use at least 3 characters.', code + ' server messages');
  }
  I._use('en');
  // Packs only hold placeholders the English text has.
  const src = fs.readFileSync(path.join(__dirname, '..', 'i18n', 'source.json'), 'utf8');
  assert(JSON.parse(src).length > 1000);
  for (const code of fs.readdirSync(dir).map((f) => f.replace(/\.js$/, ''))) {
    const body = fs.readFileSync(path.join(dir, code + '.js'), 'utf8');
    const dict = JSON.parse(body.slice(body.indexOf(', {') + 2, body.lastIndexOf(');')));
    for (const [en, tr] of Object.entries(dict)) assert.strictEqual(holes(tr), holes(en), code + ': ' + en);
  }
});

console.log(`${passed} test groups passed` + (process.exitCode ? ' (with failures)' : ''));
console.log(`${course.lines.length} lines, ${course.lessons.length} lessons, ${Object.keys(course.items).length} items`);
