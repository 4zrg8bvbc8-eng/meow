#!/usr/bin/env node
/*
 * Translations for the app's own languages.
 *
 *   node tools/i18n.js extract            list every English string the app shows  → i18n/source.json
 *   node tools/i18n.js missing <lang> [n]  print up to n strings that <lang> doesn't translate yet (JSON)
 *   node tools/i18n.js build              check every language and write www/lang/<lang>.js
 *   node tools/i18n.js dump <lang> <kind> <file> / merge <lang> <kind> <dumpfile> <trfile>   translate in batches
 *
 * Translations live in i18n/<lang>/*.json as { "English text": "translation" }. Every file in the folder is
 * merged; later files win, so a language can keep hand fixes in a file named zz-fixes.json.
 * English text in the code is wrapped in t('…'), tn(n, '…', '…'), th('…'), N_('…') or tr('…'); course and
 * exam content is gathered from the data itself. Messages from the accounts server and the shared rules are
 * gathered from their source, with ${…} turned into {n} (or {email}).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const WWW = path.join(ROOT, 'www');
const DIR = path.join(ROOT, 'i18n');
const LANGS = ['zh-Hans', 'zh-Hant', 'ko', 'es', 'fr', 'de', 'pt', 'vi', 'id'];

// ---------------------------------------------------------------- reading the code
const LIT = String.raw`'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|` + '`(?:[^`\\\\$]|\\\\.|\\$(?!\\{))*`';
const evalLit = (lit) => Function('"use strict"; return (' + lit + ');')();

function uiStrings() {
  const files = fs.readdirSync(path.join(WWW, 'js')).filter((f) => f.endsWith('.js')).map((f) => path.join(WWW, 'js', f));
  const out = new Set();
  const one = new RegExp(String.raw`(?:^|[^\w.$])(?:t|th|N_|tr)\(\s*(` + LIT + ')', 'g');
  const two = new RegExp(String.raw`(?:^|[^\w.$])tn\([^,()]+(?:\([^()]*\))?[^,()]*,\s*(` + LIT + String.raw`)\s*,\s*(` + LIT + ')', 'g');
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(one)) out.add(evalLit(m[1]));
    for (const m of src.matchAll(two)) { out.add(evalLit(m[1])); out.add(evalLit(m[2])); }
  }
  return out;
}

/** Messages that reach the screen from the server, the shared rules and the API client. */
function messageStrings() {
  const files = ['www/js/rules.js', 'www/js/api.js', 'www/js/social.js', 'server/src/app.js', 'server/src/oauth.js', 'server/src/http.js']
    .map((f) => path.join(ROOT, f)).filter((f) => fs.existsSync(f));
  const any = new RegExp(String.raw`'(?:[^'\\\n]|\\.)*'|` + '`(?:[^`\\\\]|\\\\.)*`', 'g');
  const out = new Set();
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const line of src.split('\n')) {
      if (/^\s*(\/\/|\*|\/\*)/.test(line) || /log\.(info|warn|error)|console\.|throw new Error\(/.test(line)) continue;
      for (const m of line.matchAll(any)) {
        let s = m[0];
        if (s.startsWith('`')) s = s.slice(1, -1).replace(/\$\{\s*email(\.value)?\s*\}/g, '{email}').replace(/\$\{[^}]*\}/g, '{n}');
        else s = evalLit(s);
        const sentence = /^[A-Z{][^<>]*[a-z].*[.!?…]$/.test(s) && /\s/.test(s);
        const label = /\blabel:\s*$/.test(line.slice(0, m.index));
        if ((sentence || label) && !/^[A-Z_]+$/.test(s) && !/https?:|\/v1\/|\{ /.test(s) && !/^(SELECT|UPDATE|DELETE|INSERT|CREATE)\b/.test(s)) out.add(s);
      }
    }
  }
  return out;
}

/** Course and exam text: meanings, notes, titles, grammar, story questions, explanations. */
function contentStrings() {
  global.window = global;
  global.NN = {};
  for (const f of ['config', 'i18n', 'kana', 'course', 'exams']) require(path.join(WWW, 'js', f + '.js'));
  const NN = global.NN;
  const SKIP = new Set(['id', 'romaji', 'romajiText', 'reading', 'jp', 'kanji', 'type', 'script', 'kind', 'line', 'stage', 'color', 'motif', 'glyph',
    'accept', 'write', 'requires', 'part', 'say', 'alt', 'enTokens', 'tokens', 'display', 'speaker', 'skills', 'items', 'exam', 'lines', 'stages', 'o', 'q', 'pre', 'post', 'order', 'ins', 'passage', 'script', 'ask', 'text', 'who', 'group', 'qs']);
  const out = new Set();
  const seen = new WeakSet();
  const walk = (o, key) => {
    if (o && typeof o === 'object') {
      if (seen.has(o)) return;
      seen.add(o);
      if (Array.isArray(o)) {
        // Grammar examples are [Japanese, English] pairs.
        if (key === 'examples') { o.forEach((pair) => { if (Array.isArray(pair) && pair[1]) out.add(pair[1]); }); return; }
        o.forEach((v) => walk(v, key));
        return;
      }
      for (const [k, v] of Object.entries(o)) if (!SKIP.has(k)) walk(v, k);
    } else if (typeof o === 'string' && /[A-Za-z]{2}/.test(o)) {
      out.add(o);
    }
  };
  walk(NN.course.lines, '');
  walk(NN.course.stages.map((s) => ({ name: s.name, blurb: s.blurb })), '');
  walk(NN.course.goals.map((g) => ({ name: g.name, blurb: g.blurb, expects: g.expects })), '');
  // Every item, including ones only reachable by id (story lines, kanji).
  walk(Object.values(NN.course.items).filter((it) => it.type !== 'kana').map((it) => ({ en: it.en, note: it.note })), '');
  // Story questions.
  NN.course.lessons.forEach((l) => (l.questions || []).forEach(([q, opts]) => { out.add(q); (opts || []).forEach((x) => out.add(x)); }));
  // Exams: names, instructions in English, explanations.
  NN.exams.LEVELS.forEach((lv) => {
    out.add(lv.name); out.add(lv.blurb);
    lv.parts.forEach((p) => out.add(p.name));
    lv.sections.forEach((s) => { out.add(s.name); s.groups.forEach((g) => { if (g.info && g.info.en) out.add(g.info.en); g.qs.forEach((q) => { if (q.e) out.add(q.e); }); }); });
  });
  Object.values(NN.exams.KINDS).forEach((k) => { out.add(k.name); out.add(k.en); });
  out.delete(undefined); out.delete(null); out.delete('');
  // Leave out strings with no letters to translate (numbers, romaji-only answers stay as they are).
  return new Set([...out].filter((s) => typeof s === 'string' && /[A-Za-z]{2}/.test(s)));
}

function extract() {
  const ui = uiStrings();
  const msg = messageStrings();
  const content = contentStrings();
  const all = {};
  for (const s of ui) all[s] = 'ui';
  for (const s of msg) if (!all[s]) all[s] = 'msg';
  for (const s of content) if (!all[s]) all[s] = 'content';
  return all;
}

// ---------------------------------------------------------------- translations
function readLang(code) {
  const dir = path.join(DIR, code);
  if (!fs.existsSync(dir)) return {};
  const out = {};
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    Object.assign(out, data);
  }
  return out;
}

const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');

function check(code, source, dict) {
  const problems = [];
  let missing = 0;
  for (const en of Object.keys(source)) {
    const tr = dict[en];
    if (tr == null || tr === '') { missing++; continue; }
    if (holes(en) !== holes(tr)) problems.push(`${code}: placeholders differ in "${en}" → "${tr}"`);
  }
  return { missing, problems };
}

function build() {
  const source = extract();
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, 'source.json'), JSON.stringify(Object.keys(source).sort(), null, 1) + '\n');
  fs.mkdirSync(path.join(WWW, 'lang'), { recursive: true });
  const report = [];
  let bad = 0;
  for (const code of LANGS) {
    const dict = readLang(code);
    const { missing, problems } = check(code, source, dict);
    problems.forEach((p) => console.error(p));
    bad += problems.length;
    // Only strings the app still uses go into the pack.
    const pack = {};
    for (const en of Object.keys(source).sort()) if (dict[en]) pack[en] = dict[en];
    const body = `/* Ekigo · ${code} · generated by tools/i18n.js from i18n/${code}/. Edit those files, not this one. */\n`
      + `NN.i18n.add(${JSON.stringify(code)}, ${JSON.stringify(pack, null, 0).replace(/","/g, '",\n"')});\n`;
    fs.writeFileSync(path.join(WWW, 'lang', code + '.js'), body);
    report.push(`${code.padEnd(8)} ${String(Object.keys(pack).length).padStart(5)} translated, ${String(missing).padStart(5)} missing`);
  }
  console.log(`${Object.keys(source).length} English strings`);
  report.forEach((r) => console.log(r));
  if (bad) process.exitCode = 1;
}

function missing(code, n = 200, kind) {
  const source = extract();
  const dict = readLang(code);
  const list = Object.keys(source).filter((en) => !dict[en] && (!kind || source[en] === kind)).slice(0, Number(n));
  process.stdout.write(JSON.stringify(list, null, 1) + '\n');
}


/** Write the strings of one kind still missing in <lang>, numbered, one per line (for translating in batches). */
function dump(code, kind, file) {
  const source = extract();
  const dict = readLang(code);
  const list = Object.keys(source).filter((en) => !dict[en] && source[en] === kind);
  fs.writeFileSync(file, list.map((s, i) => `${i}\t${s}`).join('\n') + '\n');
  console.log(list.length, 'strings →', file);
}

/** Read numbered translations (same numbers as dump) and merge them into i18n/<lang>/<kind>.json. */
function merge(code, kind, dumpFile, trFile) {
  const src = new Map(fs.readFileSync(dumpFile, 'utf8').split('\n').filter(Boolean).map((l) => { const i = l.indexOf('\t'); return [l.slice(0, i), l.slice(i + 1)]; }));
  const file = path.join(DIR, code, kind + '.json');
  const out = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  let n = 0;
  for (const line of fs.readFileSync(trFile, 'utf8').split('\n')) {
    const m = line.match(/^(\d+)[\t ](.*)$/);
    if (!m) { if (line.trim()) console.error('bad line:', line); continue; }
    const en = src.get(m[1]);
    if (en == null) { console.error('no source for', m[1]); continue; }
    if (holes(en) !== holes(m[2])) console.error(`placeholders differ #${m[1]}: ${en} → ${m[2]}`);
    out[en] = m[2]; n++;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const sorted = {}; Object.keys(out).sort().forEach((k) => { sorted[k] = out[k]; });
  fs.writeFileSync(file, JSON.stringify(sorted, null, 1) + '\n');
  console.log(code, kind, '+' + n, '=', Object.keys(out).length);
}

const [cmd, a, b, c, d] = require.main === module ? process.argv.slice(2) : [];
if (!cmd) { /* required as a module */ }
else if (cmd === 'dump') dump(a, b, c);
else if (cmd === 'merge') merge(a, b, c, d);
else if (cmd === 'extract') { const s = extract(); const counts = {}; Object.values(s).forEach((k) => { counts[k] = (counts[k] || 0) + 1; }); console.log(counts); }
else if (cmd === 'missing') missing(a, b, c);
else if (cmd === 'build') build();
else { console.log('Usage: node tools/i18n.js extract | missing <lang> [n] [ui|msg|content] | dump | merge | build'); process.exitCode = 1; }

module.exports = { extract };
