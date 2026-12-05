/* Run with: node tests/run-tests.js */
const path = require('path');
const assert = require('assert');
for (const f of ['config', 'kana', 'course', 'srs', 'exercises', 'legal']) require(path.join(__dirname, '..', 'www', 'js', f + '.js'));
require(path.join(__dirname, '..', 'www', 'data', 'strokes.js'));
const { kana: K, course, srs: SRS, ex: EX, strokes: STROKES, legal: LEGAL } = globalThis.NN;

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

console.log(`${passed} test groups passed` + (process.exitCode ? ' (with failures)' : ''));
console.log(`${course.lines.length} lines, ${course.lessons.length} lessons, ${Object.keys(course.items).length} items`);
