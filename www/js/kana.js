/* Kana utilities: kana <-> romaji conversion and lenient answer matching. */
(function (root) {
  const NN = (root.NN = root.NN || {});

  // Basic hiragana -> Hepburn romaji. Order matters: the first entry for a
  // romaji string wins when building the reverse table.
  const BASE = [
    ['あ', 'a'], ['い', 'i'], ['う', 'u'], ['え', 'e'], ['お', 'o'],
    ['か', 'ka'], ['き', 'ki'], ['く', 'ku'], ['け', 'ke'], ['こ', 'ko'],
    ['さ', 'sa'], ['し', 'shi'], ['す', 'su'], ['せ', 'se'], ['そ', 'so'],
    ['た', 'ta'], ['ち', 'chi'], ['つ', 'tsu'], ['て', 'te'], ['と', 'to'],
    ['な', 'na'], ['に', 'ni'], ['ぬ', 'nu'], ['ね', 'ne'], ['の', 'no'],
    ['は', 'ha'], ['ひ', 'hi'], ['ふ', 'fu'], ['へ', 'he'], ['ほ', 'ho'],
    ['ま', 'ma'], ['み', 'mi'], ['む', 'mu'], ['め', 'me'], ['も', 'mo'],
    ['や', 'ya'], ['ゆ', 'yu'], ['よ', 'yo'],
    ['ら', 'ra'], ['り', 'ri'], ['る', 'ru'], ['れ', 're'], ['ろ', 'ro'],
    ['わ', 'wa'], ['を', 'wo'], ['ん', 'n'],
    ['が', 'ga'], ['ぎ', 'gi'], ['ぐ', 'gu'], ['げ', 'ge'], ['ご', 'go'],
    ['ざ', 'za'], ['じ', 'ji'], ['ず', 'zu'], ['ぜ', 'ze'], ['ぞ', 'zo'],
    ['だ', 'da'], ['ぢ', 'ji'], ['づ', 'zu'], ['で', 'de'], ['ど', 'do'],
    ['ば', 'ba'], ['び', 'bi'], ['ぶ', 'bu'], ['べ', 'be'], ['ぼ', 'bo'],
    ['ぱ', 'pa'], ['ぴ', 'pi'], ['ぷ', 'pu'], ['ぺ', 'pe'], ['ぽ', 'po'],
    ['ゔ', 'vu'],
    ['ぁ', 'a'], ['ぃ', 'i'], ['ぅ', 'u'], ['ぇ', 'e'], ['ぉ', 'o'],
    ['ゃ', 'ya'], ['ゅ', 'yu'], ['ょ', 'yo'], ['ゎ', 'wa'],
  ];

  const DIGRAPHS = {
    'きゃ': 'kya', 'きゅ': 'kyu', 'きょ': 'kyo',
    'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho',
    'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho',
    'にゃ': 'nya', 'にゅ': 'nyu', 'にょ': 'nyo',
    'ひゃ': 'hya', 'ひゅ': 'hyu', 'ひょ': 'hyo',
    'みゃ': 'mya', 'みゅ': 'myu', 'みょ': 'myo',
    'りゃ': 'rya', 'りゅ': 'ryu', 'りょ': 'ryo',
    'ぎゃ': 'gya', 'ぎゅ': 'gyu', 'ぎょ': 'gyo',
    'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo',
    'びゃ': 'bya', 'びゅ': 'byu', 'びょ': 'byo',
    'ぴゃ': 'pya', 'ぴゅ': 'pyu', 'ぴょ': 'pyo',
    'しぇ': 'she', 'ちぇ': 'che', 'じぇ': 'je', 'いぇ': 'ye',
    'てぃ': 'ti', 'でぃ': 'di', 'とぅ': 'tu', 'どぅ': 'du',
    'ふぁ': 'fa', 'ふぃ': 'fi', 'ふぇ': 'fe', 'ふぉ': 'fo',
    'うぃ': 'wi', 'うぇ': 'we', 'うぉ': 'wo',
    'ゔぁ': 'va', 'ゔぃ': 'vi', 'ゔぇ': 've', 'ゔぉ': 'vo', 'つぁ': 'tsa',
  };

  const PUNCT = { '、': ', ', '。': '.', '？': '?', '！': '!', '　': ' ', '・': ' ' };
  const VOWEL_KANA = { a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お' };

  const H2R = {};
  BASE.forEach(([k, r]) => { H2R[k] = r; });
  H2R['を'] = 'o'; // modern pronunciation, used when romanising words

  // Reverse table for typing. Kunrei / wapuro spellings come first so that
  // e.g. "ti" types ち (as in a Japanese keyboard), not てぃ.
  const R2H = {};
  const addR = (r, k) => { if (!(r in R2H)) R2H[r] = k; };
  BASE.forEach(([k, r]) => { if (!/[ぁぃぅぇぉゃゅょゎ]/.test(k)) addR(r, k); });
  Object.entries({
    si: 'し', ti: 'ち', tu: 'つ', hu: 'ふ', zi: 'じ', di: 'ぢ', du: 'づ',
    sya: 'しゃ', syu: 'しゅ', syo: 'しょ', tya: 'ちゃ', tyu: 'ちゅ', tyo: 'ちょ',
    cya: 'ちゃ', cyu: 'ちゅ', cyo: 'ちょ', zya: 'じゃ', zyu: 'じゅ', zyo: 'じょ',
    jya: 'じゃ', jyu: 'じゅ', jyo: 'じょ', thi: 'てぃ', dhi: 'でぃ',
    xa: 'ぁ', xi: 'ぃ', xu: 'ぅ', xe: 'ぇ', xo: 'ぉ', la: 'ぁ', li: 'ぃ', lu: 'ぅ', le: 'ぇ', lo: 'ぉ',
    xya: 'ゃ', xyu: 'ゅ', xyo: 'ょ', lya: 'ゃ', lyu: 'ゅ', lyo: 'ょ',
    xtu: 'っ', ltu: 'っ', xtsu: 'っ', ltsu: 'っ',
  }).forEach(([r, k]) => addR(r, k));
  Object.entries(DIGRAPHS).forEach(([k, r]) => addR(r, k));

  function toHiragana(s) {
    return String(s).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }
  function toKatakana(s) {
    return String(s).replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
  }
  function hasKanji(s) { return /[一-鿿々]/.test(s); }
  function hasLatin(s) { return /[a-zA-Zāīūēōâîûêô]/.test(s); }

  function syllable(s, i) {
    const two = s.substr(i, 2);
    if (DIGRAPHS[two]) return [DIGRAPHS[two], 2];
    const c = s[i];
    if (c in H2R) return [H2R[c], 1];
    return [null, 1];
  }

  /** Kana (hiragana or katakana) to wapuro-style Hepburn romaji. */
  function toRomaji(input) {
    const s = toHiragana(input);
    let out = '';
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === 'っ') {
        const [next] = syllable(s, i + 1);
        if (next && /^[bcdfghjkmprstvwz]/.test(next)) out += next.startsWith('ch') ? 't' : next[0];
        i += 1;
        continue;
      }
      if (c === 'ー') {
        const last = out.slice(-1);
        if ('aiueo'.includes(last) && last) out += last;
        i += 1;
        continue;
      }
      if (c === 'ん') {
        const [next] = syllable(s, i + 1);
        out += next && /^[aiueoy]/.test(next) ? "n'" : 'n';
        i += 1;
        continue;
      }
      const [syl, len] = syllable(s, i);
      out += syl === null ? (PUNCT[c] !== undefined ? PUNCT[c] : c) : syl;
      i += len;
    }
    return out.replace(/\s+/g, ' ').trim();
  }

  /** Romaji for a single sentence token, reading particles the way they are spoken. */
  function tokenRomaji(reading) {
    const h = toHiragana(reading);
    if (h === 'は') return 'wa';
    if (h === 'へ') return 'e';
    if (h === 'を') return 'o';
    return toRomaji(reading);
  }

  /** Romaji typed on a keyboard -> hiragana, like a Japanese input method. */
  function fromRomaji(input) {
    const s = String(input).toLowerCase().normalize('NFC')
      .replace(/[āâ]/g, 'aa').replace(/[īî]/g, 'ii').replace(/[ūû]/g, 'uu')
      .replace(/[ēê]/g, 'ee').replace(/[ōô]/g, 'ou');
    let out = '';
    let i = 0;
    while (i < s.length) {
      const c = s[i], n1 = s[i + 1], n2 = s[i + 2];
      if (c === 'n') {
        if (n1 === "'") { out += 'ん'; i += 2; continue; }
        if (n1 === 'n' && !(n2 && 'aiueoy'.includes(n2))) { out += 'ん'; i += 2; continue; }
        if (!n1 || !'aiueoy'.includes(n1)) { out += 'ん'; i += 1; continue; }
      }
      if (c === n1 && /[bcdfghjkmpqrstvwxz]/.test(c)) { out += 'っ'; i += 1; continue; }
      if (c === 't' && n1 === 'c' && n2 === 'h') { out += 'っ'; i += 1; continue; }
      if (c === '-') { out += 'ー'; i += 1; continue; }
      let matched = false;
      for (let len = 4; len >= 1; len--) {
        const chunk = s.substr(i, len);
        if (chunk.length === len && R2H[chunk]) { out += R2H[chunk]; i += len; matched = true; break; }
      }
      if (!matched) { out += c; i += 1; }
    }
    return out;
  }

  function vowelOf(k) {
    if (!k) return '';
    const r = H2R[k];
    return r ? r.slice(-1) : '';
  }

  /**
   * Normalise kana for lenient comparison: katakana -> hiragana, long-vowel
   * marks expanded, おう/おお treated alike, を = お, punctuation removed.
   */
  function loose(input) {
    const s = toHiragana(input).replace(/[\s、。，．,.!?！？・'"「」~〜]/g, '');
    let out = '';
    for (const ch of s) {
      if (ch === 'ー') { const v = vowelOf(out.slice(-1)); out += v ? VOWEL_KANA[v] : ''; continue; }
      if (ch === 'を') { out += 'お'; continue; }
      if (ch === 'う' && vowelOf(out.slice(-1)) === 'o') { out += 'お'; continue; }
      if (ch === 'ぢ') { out += 'じ'; continue; }
      if (ch === 'づ') { out += 'ず'; continue; }
      out += ch;
    }
    return out;
  }

  /** Turn whatever the learner typed (romaji or kana) into comparable kana. */
  function typedToKana(input) {
    const t = String(input).trim();
    return hasLatin(t) ? fromRomaji(t) : t;
  }

  /**
   * Does typed input match one of the accepted answers? Each answer may be
   * kana or romaji.
   */
  function matches(input, answers) {
    const got = loose(typedToKana(input));
    if (!got) return false;
    if (answers.some((a) => loose(typedToKana(a)) === got)) return true;
    // People often leave out the apostrophe in romaji like kin'youbi: compare letters directly too.
    const letters = (x) => String(x).toLowerCase().replace(/[^a-z]/g, '');
    return hasLatin(input) && answers.some((a) => !hasLatin(a) && letters(toRomaji(a)) === letters(input));
  }

  NN.kana = { toHiragana, toKatakana, toRomaji, tokenRomaji, fromRomaji, loose, matches, typedToKana, hasKanji, hasLatin };
})(typeof window !== 'undefined' ? window : globalThis);
