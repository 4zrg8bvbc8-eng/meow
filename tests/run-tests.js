/* Run with: node tests/run-tests.js */
const path = require('path');
const assert = require('assert');
for (const f of ['kana', 'course', 'srs', 'exercises']) require(path.join(__dirname, '..', 'js', f + '.js'));
const { kana: K, course, srs: SRS, ex: EX } = globalThis.NN;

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
    assert(l.items.length > 0, l.id + ' empty');
    l.items.forEach((id) => { assert(course.items[id], 'missing ' + id); assert(!ids.has(id), 'item in two lessons: ' + id); ids.add(id); });
  });
  Object.values(course.items).forEach((it) => {
    assert(it.romaji && !/[぀-ヿ一-鿿]/.test(it.romaji), 'bad romaji for ' + it.id + ': ' + it.romaji);
    if (it.type === 'sentence') {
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
        assert(seq.length >= 4, lesson.id + ' too short');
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
