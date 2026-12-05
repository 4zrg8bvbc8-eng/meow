/*
 * Course content. Each "line" is a unit; each "station" is a lesson.
 *
 * Compact formats (one entry per line):
 *   Words     jp|reading = English ; alt ; alt ! accepted readings, comma-separated ~romaji # note
 *   Kanji     字 word|reading = English ! other readings # note
 *   Sentences token token|reading token = English ; alt English # note
 *   Stories   [A:] tokens = English
 * The reading is left out when the Japanese is already all kana.
 */
(function (root) {
  const NN = root.NN;
  const K = NN.kana;
  const items = {};

  const lines = (text) => text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//'));

  function parseMeta(line) {
    let rest = line, note = '', romaji = '', accept = [];
    const hash = rest.indexOf(' # ');
    if (hash >= 0) { note = rest.slice(hash + 3).trim(); rest = rest.slice(0, hash); }
    const tilde = rest.indexOf(' ~');
    if (tilde >= 0) { romaji = rest.slice(tilde + 2).trim(); rest = rest.slice(0, tilde); }
    const bang = rest.indexOf(' ! ');
    if (bang >= 0) { accept = rest.slice(bang + 3).split(',').map((s) => s.trim()).filter(Boolean); rest = rest.slice(0, bang); }
    const eq = rest.indexOf(' = ');
    if (eq < 0) throw new Error('Missing " = " in: ' + line);
    const [en, ...alt] = rest.slice(eq + 3).split(';').map((s) => s.trim());
    return { head: rest.slice(0, eq).trim(), en, alt, accept, romaji, note };
  }

  function kana(script, list) {
    const chars = list.includes(' ') ? list.split(' ') : Array.from(list);
    const prefix = script === 'hiragana' ? 'h' : 'k';
    return chars.map((k) => {
      const id = prefix + ':' + k;
      const romaji = K.toHiragana(k) === 'を' ? 'wo' : K.toRomaji(k);
      items[id] = { id, type: 'kana', script, jp: k, reading: k, romaji, en: romaji, accept: [], write: [k] };
      return id;
    });
  }

  function W(text) {
    return lines(text).map((line) => {
      const m = parseMeta(line);
      const [jp, reading = jp] = m.head.split('|');
      const id = 'w:' + jp;
      if (items[id]) throw new Error('Duplicate word ' + id);
      items[id] = {
        id, type: 'word', jp, reading, en: m.en, alt: m.alt, note: m.note,
        romaji: m.romaji || K.toRomaji(reading),
        accept: [...m.accept, ...(m.romaji ? [m.romaji] : [])],
      };
      return id;
    });
  }

  function KJ(text) {
    return lines(text).map((line) => {
      const m = parseMeta(line);
      const [kanji, spec] = m.head.split(' ');
      const [jp, reading = jp] = spec.split('|');
      const id = 'kj:' + kanji;
      if (items[id]) throw new Error('Duplicate kanji ' + id);
      items[id] = {
        id, type: 'kanji', kanji, jp, reading, en: m.en, alt: m.alt, note: m.note,
        romaji: K.toRomaji(reading), accept: m.accept, kanjiFocus: true, write: [kanji],
      };
      return id;
    });
  }

  function tokenize(spec) {
    return spec.split(' ').filter(Boolean).map((t) => {
      const [jp, reading = jp] = t.split('|');
      return { jp, reading, romaji: K.tokenRomaji(reading.replace(/[、。！？]/g, '')) };
    });
  }

  function sentence(id, spec, en, alt, note, extra = {}) {
    const tokens = tokenize(spec);
    const jp = tokens.map((t) => t.jp).join('');
    const question = /\?$/.test(en) || /か$/.test(jp);
    // Every sentence ends with punctuation in all three forms: English, Japanese and romaji.
    const close = (t) => (/[.!?…"”)]$/.test(t) ? t : t + (question ? '?' : '.'));
    const romaji = tokens.map((t) => t.romaji).join(' ').replace(/\s+,/g, ',');
    return {
      id, type: 'sentence', tokens, jp, en: close(en), alt: (alt || []).map(close), note, ...extra,
      display: jp + (/[。！？]$/.test(jp) ? '' : question ? '？' : '。'),
      reading: tokens.map((t) => t.reading).join(''),
      romaji,
      romajiText: close(romaji.charAt(0).toUpperCase() + romaji.slice(1)),
      enTokens: en.replace(/[.,!?]/g, '').split(/\s+/).filter(Boolean),
    };
  }

  function S(text) {
    return lines(text).map((line) => {
      const m = parseMeta(line);
      const jp = tokenize(m.head).map((t) => t.jp).join('');
      const id = 's:' + jp;
      if (items[id]) throw new Error('Duplicate sentence ' + id);
      items[id] = sentence(id, m.head, m.en, m.alt, m.note);
      return id;
    });
  }

  /** A short reading passage with comprehension questions (first option is right). */
  function story(title, text, questions) {
    const storyLines = lines(text).map((line, n) => {
      let speaker = '';
      const sp = line.match(/^([A-Z]):\s*/);
      if (sp) { speaker = sp[1]; line = line.slice(sp[0].length); }
      const m = parseMeta(line);
      return sentence(`st:${title}:${n}`, m.head, m.en, [], m.note, { speaker, story: true });
    });
    storyLines.forEach((s) => { items[s.id] = s; });
    return { title: titleCase(title), story: true, items: [], lines: storyLines.map((s) => s.id), questions };
  }

  // Titles use title case: small words (a, the, of, to…) stay lowercase unless they come first.
  const MINOR = new Set('a an the and but or nor of to in on at by for as per via vs from with into'.split(' '));
  const titleCase = (s) => {
    let first = true;
    return s.split(/(\s+|·|:|—|–|\/|\()/).map((w) => {
      if (!w) return w;
      if (/^(\s+|·|:|—|–|\/|\()$/.test(w)) { if (w.trim()) first = true; return w; }
      const out = w.split('-').map((p) => {
        const core = p.replace(/[,.!?…]+$/, '');
        return /^\p{Ll}[\p{L}'’]*$/u.test(core) && (first || !MINOR.has(core)) ? p[0].toUpperCase() + p.slice(1) : p;
      }).join('-');
      first = false;
      return out;
    }).join('');
  };
  const L = (title, ids, extra = {}) => ({ title: titleCase(title), items: ids, ...extra });
  const G = (title, body, examples = []) => ({ title: titleCase(title), body, examples });

  const course = [
    {
      id: 'H', name: 'Hiragana Line', jp: 'ひらがな線', color: '#e2553d', motif: 'あ', requires: [],
      blurb: 'The core script. Every native word can be written with these 46 shapes.',
      lessons: [
        L('Vowels', kana('hiragana', 'あいうえお'), { tip: 'Japanese has just five vowels, always pronounced the same way.' }),
        L('K row', kana('hiragana', 'かきくけこ')),
        L('S row', kana('hiragana', 'さしすせそ'), { tip: 'し is "shi", not "si".' }),
        L('T row', kana('hiragana', 'たちつてと'), { tip: 'ち is "chi" and つ is "tsu".' }),
        L('N row', kana('hiragana', 'なにぬねの')),
        L('H row', kana('hiragana', 'はひふへほ'), { tip: 'ふ sits between "fu" and "hu": blow gently, lips barely touching.' }),
        L('M row', kana('hiragana', 'まみむめも')),
        L('Y & W', kana('hiragana', 'やゆよわをん'), { tip: 'を is only used as a particle and sounds like "o". ん is the only lone consonant.' }),
        L('R row', kana('hiragana', 'らりるれろ'), { tip: 'The Japanese R is a light tap of the tongue, between R, L and D.' }),
        L('Dakuten: G & Z', kana('hiragana', 'がぎぐげござじずぜぞ'), { tip: 'Two small marks (゛) voice a sound: か ka becomes が ga.' }),
        L('Dakuten: D & B', kana('hiragana', 'だでどばびぶべぼ')),
        L('Handakuten: P', kana('hiragana', 'ぱぴぷぺぽ'), { tip: 'A small circle (゜) turns the H row into P sounds.' }),
        L('Combos', kana('hiragana', 'きゃ きゅ きょ しゃ しゅ しょ ちゃ ちゅ ちょ'), { tip: 'A small ゃ ゅ ょ blends with the kana before it into one beat.' }),
        L('Small っ & long vowels', W(`
          きって = postage stamp ; stamp
          ざっし = magazine
          おばあさん = grandmother ; grandma # The long あ makes it "grandmother".
          おばさん = aunt # Short vowel: "aunt". Hold long vowels for two beats.
          おじいさん = grandfather ; grandpa
          おじさん = uncle
        `), { tip: 'A small っ is a tiny pause that doubles the next consonant: きって = kit-te.', grammar: G('Beats, not letters', 'Japanese is timed in beats (mora). A small っ, a long vowel and ん each take a full beat. おばさん (o-ba-sa-n, 4 beats) is "aunt"; おばあさん (o-ba-a-sa-n, 5 beats) is "grandmother".', [['きって', 'ki-t-te (3 beats)'], ['おばあさん', 'o-ba-a-sa-n (5 beats)']]) }),
      ],
    },
    {
      id: 'G', name: 'Greetings Line', jp: 'あいさつ線', color: '#d8961c', motif: '礼', requires: ['H'],
      blurb: 'Everyday greetings and polite phrases for your first day in Japan.',
      lessons: [
        L('Hello', W(`
          こんにちは = hello ; good afternoon ; hi ~konnichiwa # The final は is read "wa".
          おはよう = good morning (casual) ; good morning
          おはようございます = good morning (polite) ; good morning
          こんばんは = good evening ~konbanwa # The final は is read "wa".
          さようなら = goodbye ; bye # Fairly final: used when you won't meet again soon.
        `)),
        L('Thanks & sorry', W(`
          ありがとう = thanks ; thank you
          ありがとうございます = thank you very much ; thank you
          すみません = excuse me / sorry ; excuse me ; sorry # Also used to get a waiter's attention.
          ごめんなさい = I'm sorry ; sorry
          おやすみなさい = good night
        `)),
        L('Yes, no, please', W(`
          はい = yes # Also means "I'm listening" or "here you are".
          いいえ = no
          おねがいします = please # Used when asking for something.
          いただきます = said before eating # Literally "I humbly receive".
          ごちそうさまでした = said after eating # "Thank you for the meal."
          じゃあね = see you ; bye # Casual, for friends.
        `)),
        L('Small talk', S(`
          おはようございます、 先生|せんせい = Good morning, teacher ; Good morning sensei # 先生 (sensei) means teacher. It also follows a name: 田中先生.
          ありがとうございます、 先生|せんせい = Thank you, teacher ; Thank you very much teacher
          はい、 おねがいします = Yes, please
          いいえ、 けっこうです = No, thank you ; No thanks # けっこうです politely declines an offer.
          じゃあ、 また 明日|あした = See you tomorrow ; Well see you tomorrow # また means "again".
        `)),
      ],
    },
    {
      id: 'K', name: 'Katakana Line', jp: 'カタカナ線', color: '#2f7fd6', motif: 'ア', requires: ['H'],
      blurb: 'The angular script for foreign words, names and emphasis.',
      lessons: [
        L('Vowels', kana('katakana', 'アイウエオ')),
        L('K row', kana('katakana', 'カキクケコ')),
        L('S row', kana('katakana', 'サシスセソ'), { tip: 'シ (shi) has strokes that lean up; ツ (tsu) has strokes that fall down.' }),
        L('T row', kana('katakana', 'タチツテト')),
        L('N row', kana('katakana', 'ナニヌネノ')),
        L('H row', kana('katakana', 'ハヒフヘホ'), { tip: 'ヘ looks the same in both scripts.' }),
        L('M row', kana('katakana', 'マミムメモ')),
        L('Y & W', kana('katakana', 'ヤユヨワヲン'), { tip: 'ン (n) and ソ (so) look alike: ン is written more horizontally.' }),
        L('R row', kana('katakana', 'ラリルレロ')),
        L('Dakuten: G & Z', kana('katakana', 'ガギグゲゴザジズゼゾ')),
        L('Dakuten: D, B & P', kana('katakana', 'ダデドバビブベボパピプペポ')),
        L('Loanwords', W(`
          コーヒー = coffee # ー stretches the vowel before it.
          テレビ = TV ; television
          カメラ = camera
          ホテル = hotel
          タクシー = taxi
          パン = bread # From Portuguese "pão".
        `), { grammar: G('The long-vowel bar', 'In katakana, ー doubles the length of the vowel before it: コーヒー is ko-o-hi-i. Miss it and the word can change: ビル (building) vs ビール (beer).', [['ビール', 'beer'], ['ビル', 'building']]) }),
        L('Modern life', W(`
          パソコン = computer ; PC # Short for "personal computer".
          スマホ = smartphone # Short for スマートフォン.
          アイスクリーム = ice cream
          ハンバーガー = hamburger ; burger
          レストラン = restaurant
          コンビニ = convenience store # Short for "convenience store".
        `)),
      ],
    },
    {
      id: 'S', name: 'Self-Intro Line', jp: 'じこしょうかい線', color: '#8a4fc0', motif: '私', requires: ['G', 'K'],
      blurb: 'Introduce yourself: who you are, where you are from and what you do.',
      lessons: [
        L('People', W(`
          私|わたし = I / me ; I ; me
          あなた = you # Often avoided: Japanese prefers using the person's name.
          先生|せんせい = teacher
          学生|がくせい = student
          名前|なまえ = name
          友達|ともだち = friend
        `)),
        L('Countries', W(`
          日本|にほん = Japan
          日本人|にほんじん = Japanese person # 人 (jin) after a country means a person from there.
          アメリカ = America ; USA
          アメリカ人|アメリカじん = American (person) ; American
          イギリス = the UK ; UK ; Britain
          カナダ = Canada
        `)),
        L('I am…', S(`
          私|わたし は 学生|がくせい です = I am a student ; I'm a student # は (wa) marks the topic; です (desu) works like "am / is / are".
          私|わたし は 田中|たなか です = I am Tanaka ; I'm Tanaka # 田中 (Tanaka) is a common family name.
          あなた は 先生|せんせい です か = Are you a teacher? # か at the end turns a sentence into a question.
          私|わたし は アメリカ人|アメリカじん です = I am American ; I'm American ; I am an American
        `), { grammar: G('X は Y です', 'The basic sentence: X は Y です = "X is Y". は (written ha, read wa) marks the topic. Add か to the end to ask a question.', [['私は学生です。', 'I am a student.'], ['学生ですか。', 'Are you a student?']]) }),
        L('Nice to meet you', [
          ...W(`
            はじめまして = nice to meet you # Said when meeting someone for the first time.
            よろしくおねがいします = pleased to meet you ; nice to meet you # Closes an introduction: "please treat me kindly".
          `),
          ...S(`
            私|わたし の 名前|なまえ は 田中|たなか です = My name is Tanaka # の links nouns: 私の名前 = my name.
            先生|せんせい は 日本人|にほんじん です = The teacher is Japanese ; The teacher is a Japanese person
            友達|ともだち は カナダ人|カナダじん です = My friend is Canadian ; The friend is Canadian ; My friend is a Canadian
          `),
        ], { grammar: G('の — of, \'s', 'の joins two nouns, like "\'s" or "of": 私の名前 (my name), 日本の車 (a Japanese car), 先生の本 (the teacher\'s book).', [['私の友達', 'my friend']]) }),
        L('Jobs', W(`
          会社員|かいしゃいん = office worker ; company employee
          医者|いしゃ = doctor
          エンジニア = engineer
          大学生|だいがくせい = university student ; college student
          仕事|しごと = job / work ; job ; work
          何|なん = what # Read なん before です and counters, なに elsewhere.
        `)),
        L('What do you do?', S(`
          仕事|しごと は 何|なん です か = What is your job? ; What's your job?
          私|わたし は 会社員|かいしゃいん です = I am an office worker ; I'm an office worker ; I am a company employee
          田中|たなか さん は エンジニア です = Mr. Tanaka is an engineer ; Ms. Tanaka is an engineer ; Tanaka is an engineer # さん is a polite title for others, never for yourself.
          大学生|だいがくせい です か = Are you a university student? ; Are you a college student? # The subject is dropped when it's obvious.
        `)),
        story('Meet Yuki', `
          はじめまして = Nice to meet you.
          私|わたし は ゆき です = I am Yuki.
          日本人|にほんじん です = I am Japanese.
          大学生|だいがくせい です = I am a university student.
          友達|ともだち の アマラ は ケニア人|ケニアじん です = My friend Amara is Kenyan.
          アマラ は 先生|せんせい です = Amara is a teacher.
          よろしく おねがいします = Pleased to meet you.
        `, [
          ['Where is Yuki from?', ['Japan', 'America', 'Canada']],
          ['What does Yuki do?', ['She is a university student.', 'She is a teacher.', 'She is an office worker.']],
          ['Who is Amara?', ["Yuki's friend", "Yuki's teacher", "Yuki's sister"]],
          ['What is Amara\'s job?', ['Teacher', 'Student', 'Doctor']],
        ]),
      ],
    },
    {
      id: 'N', name: 'Numbers Line', jp: 'すうじ線', color: '#139a97', motif: '数', requires: ['G'],
      blurb: 'Count, ask prices and pay in yen.',
      lessons: [
        L('One to five', W(`
          一|いち = one (1) ; 1 ; one
          二|に = two (2) ; 2 ; two
          三|さん = three (3) ; 3 ; three
          四|よん = four (4) ; 4 ; four ! し # Also し (shi), but よん is safer: し sounds like "death".
          五|ご = five (5) ; 5 ; five
        `)),
        L('Six to ten', W(`
          六|ろく = six (6) ; 6 ; six
          七|なな = seven (7) ; 7 ; seven ! しち # Also read しち (shichi).
          八|はち = eight (8) ; 8 ; eight
          九|きゅう = nine (9) ; 9 ; nine ! く # Also read く (ku).
          十|じゅう = ten (10) ; 10 ; ten
        `), { grammar: G('Building numbers', 'Numbers stack like building blocks: 十一 (10+1) = 11, 二十 (2×10) = 20, 二十五 = 25. No new words needed up to 99.', [['十五', '15 (じゅうご)'], ['四十二', '42 (よんじゅうに)']]) }),
        L('Shopping words', W(`
          百|ひゃく = hundred (100) ; 100 ; hundred
          千|せん = thousand (1000) ; 1000 ; thousand
          円|えん = yen
          いくら = how much
          これ = this (near me) ; this
          それ = that (near you) ; that
        `)),
        L('At the till', S(`
          これ は いくら です か = How much is this?
          それ は 百|ひゃく 円|えん です = That is 100 yen ; That's 100 yen ; That is one hundred yen
          これ は 五百|ごひゃく 円|えん です = This is 500 yen ; This is five hundred yen # 五百 = 5 × 100.
          これ を ください = This please ; I'll take this ; Please give me this # を (o) marks the object; ください means "please give me".
        `)),
        L('Big numbers', W(`
          二十|にじゅう = twenty (20) ; 20
          三百|さんびゃく = three hundred (300) ; 300 # ひゃく becomes びゃく after さん.
          六百|ろっぴゃく = six hundred (600) ; 600 # ろく + ひゃく → ろっぴゃく.
          八百|はっぴゃく = eight hundred (800) ; 800
          三千|さんぜん = three thousand (3000) ; 3000 # せん becomes ぜん after さん.
          一万|いちまん = ten thousand (10,000) ; 10000 # Japanese counts big numbers in units of 10,000 (万).
        `)),
      ],
    },
    {
      id: 'D', name: 'Time Line', jp: 'じかん線', color: '#3a5fcd', motif: '時', requires: ['N'],
      blurb: 'Tell the time, name the days and plan your week.',
      lessons: [
        L('Telling time', W(`
          今|いま = now
          何時|なんじ = what time
          一時|いちじ = one o'clock (1:00) ; 1:00
          四時|よじ = four o'clock (4:00) ; 4:00 # Not よんじ.
          七時|しちじ = seven o'clock (7:00) ; 7:00 ! ななじ
          九時|くじ = nine o'clock (9:00) ; 9:00 # Not きゅうじ.
          半|はん = half past ; half
        `)),
        L('Days of the week', W(`
          月曜日|げつようび = Monday
          火曜日|かようび = Tuesday
          水曜日|すいようび = Wednesday
          木曜日|もくようび = Thursday
          金曜日|きんようび = Friday
          土曜日|どようび = Saturday
          日曜日|にちようび = Sunday
        `), { tip: 'The days are named moon, fire, water, wood, gold, earth and sun.' }),
        L('Time words', W(`
          毎日|まいにち = every day
          朝|あさ = morning
          昼|ひる = noon / daytime ; noon ; daytime
          夜|よる = night / evening ; night ; evening
          週末|しゅうまつ = weekend
          来週|らいしゅう = next week
          先週|せんしゅう = last week
        `)),
        L('Making plans', S(`
          今|いま 何時|なんじ です か = What time is it now? ; What time is it?
          三時|さんじ 半|はん です = It is half past three ; It's half past three ; It is three thirty
          毎朝|まいあさ 七時|しちじ に 起きます|おきます = I get up at seven every morning ; Every morning I get up at seven ; I wake up at seven every morning
          月曜日|げつようび に 学校|がっこう に 行きます|いきます = I go to school on Monday ; I go to school on Mondays ; On Monday I go to school
          週末|しゅうまつ は 何|なに を します か = What do you do on the weekend? ; What will you do on the weekend?
        `), { grammar: G('に with times', 'Put に after a clock time or a day: 七時に (at seven), 月曜日に (on Monday). Relative words like 毎日, 今日 and 明日 don\'t take に.', [['七時に起きます。', 'I get up at seven.'], ['明日行きます。', 'I will go tomorrow.']]) }),
      ],
    },
    {
      id: 'F', name: 'Food Line', jp: 'たべもの線', color: '#5f9b2e', motif: '食', requires: ['S'],
      blurb: 'Order food and drink, and say what you like.',
      lessons: [
        L('Drinks', W(`
          水|みず = water
          お茶|おちゃ = tea ; green tea
          ビール = beer
          牛乳|ぎゅうにゅう = milk
          ジュース = juice
        `)),
        L('Food', W(`
          ご飯|ごはん = rice / meal ; rice ; meal
          魚|さかな = fish
          肉|にく = meat
          野菜|やさい = vegetables
          寿司|すし = sushi
          ラーメン = ramen ; noodles
        `)),
        L('Eat & drink', W(`
          食べます|たべます = eat
          飲みます|のみます = drink
          おいしい = delicious ; tasty
          ください = please give me ; please
          好き|すき = like # Used as 〜が好きです: "I like …".
        `)),
        L('Ordering', S(`
          水|みず を ください = Water, please ; Please give me water ; Please give me some water
          コーヒー を ください = Coffee, please ; Please give me coffee ; Please give me a coffee
          私|わたし は 寿司|すし を 食べます|たべます = I eat sushi ; I will eat sushi # The verb comes last: I-(topic) sushi-(object) eat.
          お茶|おちゃ を 飲みます|のみます = I drink tea ; I will drink tea # "I" is understood, so it's left out.
        `), { grammar: G('Verb goes last', 'Japanese word order is Subject – Object – Verb. を (written wo, read o) marks the object: 寿司を食べます = sushi-(object) eat = "I eat sushi".', [['水を飲みます。', 'I drink water.']]) }),
        L('Tastes', S(`
          この ラーメン は おいしい です = This ramen is delicious ; This ramen is tasty # この (kono) = "this" before a noun.
          私|わたし は 肉|にく を 食べません|たべません = I don't eat meat ; I do not eat meat # 〜ません is the negative of 〜ます.
          コーヒー が 好き|すき です = I like coffee # が (ga) marks what you like.
          魚|さかな が 好き|すき です か = Do you like fish?
        `)),
        L('At a restaurant', W(`
          いらっしゃいませ = welcome (to the shop) ; welcome # Staff say this as you enter. No reply needed.
          メニュー = menu
          お会計|おかいけい = the bill / check ; the bill ; the check
          一つ|ひとつ = one (thing) ; one
          二つ|ふたつ = two (things) ; two
          三つ|みっつ = three (things) ; three
        `), { grammar: G('Counting things', 'For general objects, use ひとつ, ふたつ, みっつ… after the item and を: ラーメンを二つください (two ramen, please).', [['ケーキを一つください。', 'One cake, please.']]) }),
        L('Ordering out', S(`
          すみません、 メニュー を ください = Excuse me, the menu please ; Excuse me a menu please
          ラーメン を 二つ|ふたつ ください = Two ramen, please ; Two ramens please
          お会計|おかいけい おねがいします = The bill, please ; Check please
          ごちそうさま でした = Thank you for the meal ; Thanks for the meal
        `)),
        story('At the café', `
          土曜日|どようび に カフェ に 行きました|いきました = On Saturday I went to a café.
          コーヒー を 二つ|ふたつ と ケーキ を 一つ|ひとつ 頼みました|たのみました = I ordered two coffees and one cake.
          友達|ともだち の けん も 来ました|きました = My friend Ken came too.
          ケーキ は とても おいしかった です = The cake was very delicious.
          でも、 コーヒー は 少し|すこし 高かった|たかかった です = But the coffee was a little expensive.
        `, [
          ['When did they go to the café?', ['Saturday', 'Sunday', 'Monday']],
          ['What did they order?', ['Two coffees and a cake', 'Two cakes and a coffee', 'Two teas and a cake']],
          ['How was the cake?', ['Very delicious', 'Too sweet', 'Expensive']],
          ['What was a little expensive?', ['The coffee', 'The cake', 'The café']],
        ]),
      ],
    },
    {
      id: 'T', name: 'Town Line', jp: 'まち線', color: '#b06a3b', motif: '町', requires: ['S'],
      blurb: 'Places, directions and getting there.',
      lessons: [
        L('Places', W(`
          駅|えき = station
          学校|がっこう = school
          家|いえ = house / home ; house ; home
          店|みせ = shop ; store
          トイレ = toilet ; restroom ; bathroom
          病院|びょういん = hospital
        `)),
        L('Where & when', W(`
          どこ = where
          ここ = here
          そこ = there
          今日|きょう = today
          明日|あした = tomorrow
          昨日|きのう = yesterday
        `)),
        L('Going places', W(`
          行きます|いきます = go
          来ます|きます = come
          帰ります|かえります = go home / return ; go home ; return
          電車|でんしゃ = train
          バス = bus
        `)),
        L('Asking the way', S(`
          駅|えき は どこ です か = Where is the station?
          トイレ は どこ です か = Where is the toilet? ; Where is the restroom? ; Where is the bathroom?
          私|わたし は 学校|がっこう に 行きます|いきます = I go to school ; I am going to school ; I'm going to school ; I will go to school # に (ni) marks the destination.
        `)),
        L('Plans', S(`
          明日|あした 駅|えき に 行きます|いきます = I will go to the station tomorrow ; Tomorrow I will go to the station ; I'm going to the station tomorrow # The ます form covers both habits and the future.
          今日|きょう 家|いえ に 帰ります|かえります = I will go home today ; Today I will go home ; I'm going home today
          電車|でんしゃ で 学校|がっこう に 行きます|いきます = I go to school by train ; I will go to school by train # で (de) marks how you do something.
        `), { grammar: G('に, で, へ', 'に marks where you\'re going (学校に行きます). で marks how (電車で) or where an action happens (家で食べます).', [['バスで行きます。', 'I go by bus.']]) }),
        story('Lost at the station', `
          A: すみません、 駅|えき は どこ です か = Excuse me, where is the station?
          B: 駅|えき です か = The station?
          B: まっすぐ 行って|いって ください = Please go straight ahead.
          B: 銀行|ぎんこう の 前|まえ に あります = It's in front of the bank.
          A: ありがとうございます = Thank you very much.
        `, [
          ['What is A looking for?', ['The station', 'The bank', 'A school']],
          ['Which way should A go?', ['Straight ahead', 'Left', 'Right']],
          ['Where is it?', ['In front of the bank', 'Behind the bank', 'Next to the hospital']],
        ]),
      ],
    },
    {
      id: 'C', name: 'Kanji Line', jp: 'かんじ線', color: '#2a2f45', motif: '字', requires: ['S'],
      blurb: '80 essential kanji, learned through the words that use them.',
      lessons: [
        L('Elements', KJ(`
          日 日|ひ = sun / day ! にち, じつ # Also にち, as in 日曜日 (Sunday).
          月 月|つき = moon / month ! げつ, がつ # Also げつ (月曜日) and がつ (一月, January).
          火 火|ひ = fire ! か # Also か, as in 火曜日.
          水 水|みず = water ! すい # Also すい, as in 水曜日.
          木 木|き = tree / wood ! もく # Also もく, as in 木曜日.
          金 お金|おかね = money ! きん, かね # 金 alone (きん) means gold, as in 金曜日.
          土 土|つち = soil / earth ! ど # Also ど, as in 土曜日.
        `), { tip: 'These seven name the days of the week.' }),
        L('Nature', KJ(`
          山 山|やま = mountain ! さん # Also さん, as in 富士山 (Mt Fuji).
          川 川|かわ = river ! がわ
          田 田|た = rice field ! でん, だ
          林 林|はやし = grove / woods
          森 森|もり = forest # Three trees make a forest.
          空 空|そら = sky ! くう # Also くう, as in 空港 (airport).
          雨 雨|あめ = rain
        `)),
        L('Body', KJ(`
          人 人|ひと = person ! じん, にん # じん after countries (日本人), にん when counting (三人).
          口 口|くち = mouth
          目 目|め = eye
          手 手|て = hand
          耳 耳|みみ = ear
          足 足|あし = foot / leg
          力 力|ちから = power / strength
        `)),
        L('Position', KJ(`
          上 上|うえ = up / above
          下 下|した = down / below
          中 中|なか = inside / middle ! ちゅう
          右 右|みぎ = right
          左 左|ひだり = left
          前 前|まえ = front / before
          後 後|あと = after / later ! ご # 後ろ (うしろ) means "behind".
          外 外|そと = outside ! がい # Also がい, as in 外国 (foreign country).
        `)),
        L('Time', KJ(`
          年 年|とし = year / age ! ねん # ねん after numbers: 三年 (three years).
          時 時|とき = time / when ! じ # じ for o'clock: 三時.
          分 分|ふん = minute ! ぷん, ぶん # Also ぷん: 一分 (いっぷん).
          半 半|はん = half
          今 今|いま = now ! こん # Also こん, as in 今週 (this week).
          週 週|しゅう = week
          毎 毎日|まいにち = every day # 毎 (まい) means "every".
          何 何|なに = what ! なん
        `)),
        L('Describing', KJ(`
          大 大きい|おおきい = big ! だい # Also だい, as in 大学 (university).
          小 小さい|ちいさい = small ! しょう # Also しょう, as in 小学校 (primary school).
          高 高い|たかい = high / expensive ! こう # Also こう, as in 高校 (high school).
          安 安い|やすい = cheap
          長 長い|ながい = long ! ちょう
          白 白|しろ = white
          赤 赤|あか = red
          青 青|あお = blue / green # Also used for green traffic lights.
        `)),
        L('School', KJ(`
          学 学生|がくせい = student # 学 (がく) means study.
          校 学校|がっこう = school
          生 先生|せんせい = teacher # 生 (せい) means life or birth.
          先 先週|せんしゅう = last week # 先 (せん) means ahead or previous.
          名 名前|なまえ = name
          語 日本語|にほんご = Japanese (language) ; Japanese # 語 (ご) means language.
          本 本|ほん = book
          字 漢字|かんじ = kanji # 字 (じ) means character.
        `)),
        L('Actions I', KJ(`
          行 行く|いく = go
          来 来る|くる = come
          見 見る|みる = see / look
          聞 聞く|きく = hear / listen
          食 食べる|たべる = eat
          飲 飲む|のむ = drink
        `)),
        L('Actions II', KJ(`
          読 読む|よむ = read
          書 書く|かく = write
          話 話す|はなす = speak / talk
          買 買う|かう = buy
          休 休む|やすむ = rest / take time off
          出 出る|でる = go out / leave
          入 入る|はいる = enter / go in
        `)),
        L('Places', KJ(`
          国 国|くに = country
          町 町|まち = town
          店 店|みせ = shop / store
          駅 駅|えき = station
          道 道|みち = road / way
          会 会社|かいしゃ = company # 会 (かい) means meeting.
          電 電車|でんしゃ = train # 電 (でん) means electricity.
          車 車|くるま = car
        `)),
        L('People', KJ(`
          男 男|おとこ = man
          女 女|おんな = woman
          子 子供|こども = child # 子 (こ) means child.
          父 父|ちち = father
          母 母|はは = mother
          友 友達|ともだち = friend # 友 (とも) means friend.
        `)),
      ],
    },
    {
      id: 'A', name: 'Adjective Line', jp: 'けいようし線', color: '#e0739a', motif: '美', requires: ['F'],
      blurb: 'Describe things: big, cheap, quiet, fun — and say what something isn\'t.',
      lessons: [
        L('い-adjectives', W(`
          大きい|おおきい = big ; large
          小さい|ちいさい = small ; little
          高い|たかい = expensive / tall ; expensive ; tall ; high # Means both "tall" and "expensive".
          安い|やすい = cheap ; inexpensive
          新しい|あたらしい = new
          古い|ふるい = old (things) ; old # For things, not people.
        `)),
        L('Feelings & weather', W(`
          暑い|あつい = hot (weather) ; hot # Hot things (soup, a bath) are 熱い, also あつい.
          寒い|さむい = cold (weather) ; cold
          楽しい|たのしい = fun ; enjoyable
          難しい|むずかしい = difficult ; hard
          いい = good ; nice # Irregular: past is よかった.
          悪い|わるい = bad
        `)),
        L('な-adjectives', W(`
          きれい = pretty / clean ; pretty ; clean ; beautiful # Ends in い but is a な-adjective.
          静か|しずか = quiet
          有名|ゆうめい = famous
          元気|げんき = healthy / lively ; healthy ; energetic ; well
          簡単|かんたん = easy ; simple
          便利|べんり = convenient
        `)),
        L('Describing', S(`
          日本語|にほんご は 難しい|むずかしい です = Japanese is difficult ; Japanese is hard
          東京|とうきょう は 大きい|おおきい です = Tokyo is big ; Tokyo is large
          今日|きょう は 暑い|あつい です ね = It's hot today, isn't it? ; It is hot today isn't it ; Today is hot isn't it # ね asks for agreement, like "isn't it?"
          きれい な 花|はな です ね = It's a pretty flower, isn't it? ; It is a pretty flower isn't it
          静か|しずか な 町|まち です = It is a quiet town ; It's a quiet town
        `), { grammar: G('Two kinds of adjective', 'い-adjectives go straight before a noun: 高い本 (an expensive book). な-adjectives need な: 静かな町 (a quiet town). Both can end a sentence with です.', [['新しい車', 'a new car'], ['有名な店', 'a famous shop']]) }),
        L('Not & was', S(`
          この ラーメン は 高く|たかく ない です = This ramen is not expensive ; This ramen isn't expensive
          日本語|にほんご は 簡単|かんたん じゃ ない です = Japanese is not easy ; Japanese isn't easy
          今日|きょう は 寒く|さむく ない です = It is not cold today ; It isn't cold today ; Today is not cold
          昨日|きのう は 楽しかった|たのしかった です = Yesterday was fun ; It was fun yesterday
          テスト は よかった です = The test was good
        `), { grammar: G('Negative and past', 'い-adjectives: swap い for くない (not) or かった (was): 高い → 高くない → 高かった. いい is irregular: よくない, よかった. な-adjectives use じゃないです (not) and でした (was): 静かでした.', [['寒くないです。', 'It isn\'t cold.'], ['静かでした。', 'It was quiet.']]) }),
      ],
    },
    {
      id: 'B', name: 'Where Is It Line', jp: 'ばしょ線', color: '#c0812f', motif: '在', requires: ['T'],
      blurb: 'Objects, animals and saying where things are.',
      lessons: [
        L('Things & animals', W(`
          本|ほん = book
          かばん = bag
          傘|かさ = umbrella
          時計|とけい = watch / clock ; watch ; clock
          机|つくえ = desk
          椅子|いす = chair
          犬|いぬ = dog
          猫|ねこ = cat # Kuro, our station master, is a 猫.
        `)),
        L('Where things are', W(`
          前|まえ = in front ; front
          後ろ|うしろ = behind ; back
          隣|となり = next to ; beside
          近く|ちかく = near ; nearby
          あります = there is (things) ; to be (things) # For objects and plants.
          います = there is (people, animals) ; to be (living) # For people and animals.
        `)),
        L('It\'s over there', S(`
          机|つくえ の 上|うえ に 本|ほん が あります = There is a book on the desk ; There's a book on the desk
          駅|えき の 前|まえ に 銀行|ぎんこう が あります = There is a bank in front of the station ; There's a bank in front of the station
          猫|ねこ は どこ に います か = Where is the cat?
          椅子|いす の 下|した に います = It is under the chair ; It's under the chair
          公園|こうえん に 犬|いぬ が います = There is a dog in the park ; There's a dog in the park
        `), { grammar: G('あります and います', 'Place に thing が あります = "there is (a thing) at (place)". Use います for people and animals. To say where: 机の上に (on top of the desk), 駅の前に (in front of the station).', [['部屋に猫がいます。', 'There is a cat in the room.']]) }),
      ],
    },
    {
      id: 'V', name: 'Verb Line', jp: 'どうし線', color: '#d04a6a', motif: '動', requires: ['D', 'S'],
      blurb: 'Talk about your day — what you do, did and didn\'t do.',
      lessons: [
        L('Daily routine', W(`
          起きます|おきます = get up ; wake up
          寝ます|ねます = sleep / go to bed ; sleep ; go to bed
          働きます|はたらきます = work
          勉強します|べんきょうします = study
          読みます|よみます = read
          書きます|かきます = write
        `)),
        L('More verbs', W(`
          聞きます|ききます = listen / ask ; listen ; hear ; ask
          話します|はなします = speak ; talk
          買います|かいます = buy
          会います|あいます = meet
          作ります|つくります = make
          待ちます|まちます = wait
        `)),
        L('My day', S(`
          毎日|まいにち 日本語|にほんご を 勉強します|べんきょうします = I study Japanese every day ; Every day I study Japanese
          夜|よる 十一時|じゅういちじ に 寝ます|ねます = I go to bed at eleven at night ; I sleep at eleven at night
          友達|ともだち に 会います|あいます = I will meet a friend ; I meet a friend ; I'm meeting a friend ; I will meet my friend # Use に with 会います.
          音楽|おんがく を 聞きます|ききます = I listen to music
          母|はは に 手紙|てがみ を 書きます|かきます = I write a letter to my mother ; I will write a letter to my mother ; I write my mother a letter
        `)),
        L('Yesterday', S(`
          昨日|きのう 映画|えいが を 見ました|みました = I watched a movie yesterday ; Yesterday I watched a movie ; I saw a movie yesterday
          朝ご飯|あさごはん を 食べませんでした|たべませんでした = I didn't eat breakfast ; I did not eat breakfast
          先週|せんしゅう 京都|きょうと に 行きました|いきました = I went to Kyoto last week ; Last week I went to Kyoto
          何|なに を 買いました|かいました か = What did you buy?
          本|ほん を 二冊|にさつ 買いました|かいました = I bought two books # 冊 (さつ) counts books.
        `), { grammar: G('Past tense', 'ます → ました (did), ません → ませんでした (didn\'t). 食べます → 食べました → 食べませんでした.', [['行きました。', 'I went.'], ['行きませんでした。', 'I didn\'t go.']]) }),
        story('Ken\'s day', `
          けん は 毎朝|まいあさ 六時|ろくじ に 起きます|おきます = Ken gets up at six every morning.
          七時|しちじ に 朝ご飯|あさごはん を 食べます|たべます = He eats breakfast at seven.
          電車|でんしゃ で 会社|かいしゃ に 行きます|いきます = He goes to work by train.
          昼|ひる は 同僚|どうりょう と ラーメン を 食べます|たべます = At lunchtime he eats ramen with a colleague.
          夜|よる は 家|いえ で 英語|えいご を 勉強します|べんきょうします = In the evening he studies English at home.
          十一時|じゅういちじ に 寝ます|ねます = He goes to bed at eleven.
        `, [
          ['What time does Ken get up?', ['6:00', '7:00', '11:00']],
          ['How does he get to work?', ['By train', 'By bus', 'On foot']],
          ['What does he eat for lunch?', ['Ramen', 'Sushi', 'Bread']],
          ['What does he study in the evening?', ['English', 'Japanese', 'Music']],
        ]),
      ],
    },
    {
      id: 'M', name: 'Family Line', jp: 'かぞく線', color: '#ef8a3c', motif: '家', requires: ['S'],
      blurb: 'Talk about your family — and other people\'s.',
      lessons: [
        L('My family', W(`
          家族|かぞく = family
          父|ちち = (my) father ; father
          母|はは = (my) mother ; mother
          兄|あに = (my) older brother ; older brother
          姉|あね = (my) older sister ; older sister
          弟|おとうと = younger brother
          妹|いもうと = younger sister
        `), { tip: 'Use 父 and 母 for your own family; お父さん and お母さん for someone else\'s.' }),
        L('Your family', W(`
          お父さん|おとうさん = (someone's) father ; father ; dad
          お母さん|おかあさん = (someone's) mother ; mother ; mom
          子供|こども = child ; children
          一人|ひとり = one person / alone ; one person ; alone
          二人|ふたり = two people
          何人|なんにん = how many people
        `)),
        L('Family talk', S(`
          私|わたし の 家族|かぞく は 四人|よにん です = There are four people in my family ; My family has four people # Four people is よにん.
          兄|あに が 一人|ひとり います = I have one older brother ; I have an older brother
          母|はは は 先生|せんせい です = My mother is a teacher
          兄弟|きょうだい は 何人|なんにん です か = How many siblings do you have?
          お母さん|おかあさん は お元気|おげんき です か = How is your mother? ; Is your mother well?
        `)),
      ],
    },
    {
      id: 'W', name: 'Wishes Line', jp: 'きぼう線', color: '#7b5ad6', motif: '夢', requires: ['V'],
      blurb: 'Say what you want, invite friends and make plans.',
      lessons: [
        L('Fun things', W(`
          映画|えいが = movie ; film
          音楽|おんがく = music
          写真|しゃしん = photo ; photograph ; picture
          旅行|りょこう = trip / travel ; trip ; travel
          一緒に|いっしょに = together
          誰|だれ = who
        `)),
        L('I want to…', S(`
          日本|にほん に 行きたい|いきたい です = I want to go to Japan
          寿司|すし が 食べたい|たべたい です = I want to eat sushi
          週末|しゅうまつ 何|なに が したい です か = What do you want to do this weekend? ; What do you want to do on the weekend?
          新しい|あたらしい 時計|とけい が 欲しい|ほしい です = I want a new watch ; I want a new clock # 欲しい is for wanting things; たい is for wanting to do.
        `), { grammar: G('Wanting: たい and 欲しい', 'Verb stem + たい = want to do: 行きます → 行きたいです (I want to go). For things, use 欲しい: 車が欲しいです (I want a car).', [['見たいです。', 'I want to see it.']]) }),
        L('Let\'s!', S(`
          一緒に|いっしょに 映画|えいが を 見ません|みません か = Would you like to watch a movie together? ; Won't you watch a movie with me? # 〜ませんか is a polite invitation.
          いい です ね = That sounds good ; Sounds good ; That's nice
          行きましょう|いきましょう = Let's go
          写真|しゃしん を 撮りましょう|とりましょう = Let's take a photo ; Let's take a picture
          駅|えき で 会いましょう|あいましょう = Let's meet at the station
        `), { grammar: G('Inviting', 'Verb + ませんか = "won\'t you…?" (a soft invitation). Verb + ましょう = "let\'s…".', [['食べませんか。', 'Would you like to eat?'], ['食べましょう。', 'Let\'s eat.']]) }),
        story('Weekend plans', `
          A: 週末|しゅうまつ は 何|なに を します か = What are you doing this weekend?
          B: 京都|きょうと に 行きたい|いきたい です = I want to go to Kyoto.
          B: 一緒に|いっしょに 行きません|いきません か = Would you like to come with me?
          A: いい です ね。 行きましょう|いきましょう = Sounds good. Let's go.
          A: 何|なに で 行きます|いきます か = How will we get there?
          B: 新幹線|しんかんせん で 行きましょう|いきましょう = Let's take the bullet train.
        `, [
          ['Where does B want to go?', ['Kyoto', 'Tokyo', 'Osaka']],
          ['When?', ['This weekend', 'Tomorrow', 'Next month']],
          ['How will they travel?', ['By bullet train', 'By bus', 'By plane']],
        ]),
      ],
    },
    {
      id: 'E', name: 'Request Line', jp: 'おねがい線', color: '#0e7c6b', motif: '頼', requires: ['V'],
      blurb: 'The て-form: polite requests and things happening right now.',
      lessons: [
        L('て-form phrases', W(`
          ちょっと = a little / a moment ; a little ; a moment
          ゆっくり = slowly
          もう一度|もういちど = once more ; one more time ; again
          待って|まって = wait (て-form) ; wait
          見て|みて = look (て-form) ; look
          書いて|かいて = write (て-form) ; write
        `), { grammar: G('The て-form', 'The て-form links actions and makes requests. 待ちます → 待って, 見ます → 見て, 書きます → 書いて. Add ください to ask politely: 待ってください (please wait).', [['見てください。', 'Please look.']]) }),
        L('Please…', S(`
          ちょっと 待って|まって ください = Please wait a moment ; Please wait a minute ; Wait a moment please
          もう一度|もういちど 言って|いって ください = Please say it again ; Please say that again
          ゆっくり 話して|はなして ください = Please speak slowly
          ここ に 名前|なまえ を 書いて|かいて ください = Please write your name here
          これ を 見て|みて ください = Please look at this
        `)),
        L('Right now', S(`
          今|いま 何|なに を して います か = What are you doing now?
          雨|あめ が 降って|ふって います = It is raining ; It's raining
          東京|とうきょう に 住んで|すんで います = I live in Tokyo # Where you live uses 〜ています.
          日本語|にほんご を 勉強して|べんきょうして います = I am studying Japanese ; I'm studying Japanese
          姉|あね は 結婚して|けっこんして います = My older sister is married
        `), { grammar: G('〜ています', 'て-form + います describes something happening now (雨が降っています: it\'s raining) or an ongoing state (住んでいます: I live there; 結婚しています: I\'m married).', [['食べています。', 'I am eating.']]) }),
      ],
    },
    {
      id: 'Y', name: 'Seasons Line', jp: 'きせつ線', color: '#e66f86', motif: '季', requires: ['A'],
      blurb: 'Weather, seasons and small talk about both.',
      lessons: [
        L('Weather', W(`
          天気|てんき = weather
          晴れ|はれ = sunny ; clear
          雨|あめ = rain
          雪|ゆき = snow
          風|かぜ = wind
          曇り|くもり = cloudy
        `)),
        L('Seasons', W(`
          春|はる = spring
          夏|なつ = summer
          秋|あき = autumn ; fall
          冬|ふゆ = winter
          桜|さくら = cherry blossom
          一番|いちばん = the most / best ; most ; best ; number one
        `)),
        L('Small talk', S(`
          今日|きょう は いい 天気|てんき です ね = Nice weather today, isn't it? ; It's nice weather today isn't it
          明日|あした は 雨|あめ でしょう = It will probably rain tomorrow ; Tomorrow it will probably rain # でしょう means "probably".
          冬|ふゆ は 寒い|さむい です = Winter is cold ; It is cold in winter
          夏|なつ が 一番|いちばん 好き|すき です = I like summer best ; I like summer the most
          春|はる に 桜|さくら を 見ます|みます = I see the cherry blossoms in spring ; In spring I see cherry blossoms
        `)),
      ],
    },
    {
      id: 'X', name: 'Health Line', jp: 'けんこう線', color: '#d14848', motif: '体', requires: ['E'],
      blurb: 'Explain how you feel at a pharmacy or the doctor\'s.',
      lessons: [
        L('Body & illness', W(`
          頭|あたま = head
          お腹|おなか = stomach ; belly
          喉|のど = throat
          痛い|いたい = painful / sore ; painful ; sore ; hurts
          病気|びょうき = illness / sick ; illness ; sick
          薬|くすり = medicine
          風邪|かぜ = a cold (illness) ; cold # Same sound as 風 (wind)!
          熱|ねつ = fever
        `)),
        L('At the doctor\'s', S(`
          頭|あたま が 痛い|いたい です = I have a headache ; My head hurts
          風邪|かぜ を ひきました = I caught a cold ; I have caught a cold
          熱|ねつ が あります = I have a fever
          薬|くすり を 飲んで|のんで ください = Please take the medicine ; Please take medicine # Medicine is "drunk" (飲む) in Japanese.
          大丈夫|だいじょうぶ です か = Are you okay? ; Are you alright? ; Are you all right?
        `)),
      ],
    },
    {
      id: 'J', name: 'Journey Line', jp: 'たび線', color: '#2c8fb8', motif: '旅', requires: ['T', 'E'],
      blurb: 'Tickets, trains and directions for travelling around Japan.',
      lessons: [
        L('Travel', W(`
          空港|くうこう = airport
          飛行機|ひこうき = airplane ; plane
          新幹線|しんかんせん = bullet train ; shinkansen
          切符|きっぷ = ticket
          地図|ちず = map
          予約|よやく = reservation ; booking
        `)),
        L('Directions', W(`
          まっすぐ = straight ahead ; straight
          右|みぎ = right
          左|ひだり = left
          曲がって|まがって = turn (て-form) ; turn
          角|かど = corner
          次|つぎ = next
          銀行|ぎんこう = bank
        `)),
        L('Getting around', S(`
          まっすぐ 行って|いって ください = Please go straight ahead ; Please go straight
          次|つぎ の 角|かど を 右|みぎ に 曲がって|まがって ください = Please turn right at the next corner ; Turn right at the next corner please
          東京|とうきょう まで の 切符|きっぷ を 二枚|にまい ください = Two tickets to Tokyo, please # 枚 counts flat things like tickets.
          新幹線|しんかんせん で 大阪|おおさか に 行きます|いきます = I will go to Osaka by bullet train ; I'll go to Osaka by bullet train ; I go to Osaka by shinkansen
          ホテル を 予約|よやく しました = I booked a hotel ; I reserved a hotel
        `)),
        story('A trip to Kyoto', `
          先月|せんげつ 友達|ともだち と 京都|きょうと に 行きました|いきました = Last month I went to Kyoto with a friend.
          東京|とうきょう から 新幹線|しんかんせん で 二時間|にじかん でした = It was two hours from Tokyo by bullet train.
          お寺|おてら を たくさん 見ました|みました = We saw lots of temples.
          天気|てんき は 少し|すこし 寒かった|さむかった です が、 とても 楽しかった|たのしかった です = It was a bit cold, but it was a lot of fun.
          また 行きたい|いきたい です = I want to go again.
        `, [
          ['Who did they travel with?', ['A friend', 'Their family', 'Nobody']],
          ['How long was the train ride?', ['Two hours', 'One hour', 'Three hours']],
          ['What did they see a lot of?', ['Temples', 'Mountains', 'Castles']],
          ['What was the weather like?', ['A bit cold', 'Very hot', 'Rainy']],
        ]),
      ],
    },
    {
      id: 'P', name: 'Friends Line', jp: 'ともだち線', color: '#f0a32e', motif: '友', requires: ['W', 'E'],
      blurb: 'Casual Japanese for texting and chatting with friends.',
      lessons: [
        L('Casual verbs', W(`
          行く|いく = go (casual) ; go
          食べる|たべる = eat (casual) ; eat
          見る|みる = see / watch (casual) ; see ; watch
          する = do (casual) ; do
          来る|くる = come (casual) ; come
          うん = yeah ; uh-huh # Casual "yes".
          ううん = nope ; no # Casual "no".
        `), { grammar: G('Plain form', 'With friends, drop ます: 行きます → 行く, 食べます → 食べる, します → する. Questions just rise in tone: no か needed.', [['明日行く？', 'Going tomorrow?']]) }),
        L('Chatting', S(`
          明日|あした どこ 行く|いく = Where are you going tomorrow?
          ラーメン 食べる|たべる = Want to eat ramen? ; Do you want to eat ramen?
          うん、 いい よ = Yeah, sure ; Yeah OK # よ adds emphasis, like "you know" or "sure!".
          何|なに する = What shall we do? ; What should we do?
          ちょっと 待って|まって = Wait a second ; Hang on ; Wait a moment
          また ね = See you ; See you later
        `)),
        story('Texting a friend', `
          A: ねえ、 明日|あした ひま = Hey, are you free tomorrow?
          B: うん、 ひま だ よ = Yeah, I'm free.
          A: 一緒に|いっしょに 映画|えいが 見よう|みよう = Let's watch a movie together.
          B: いい ね！ 何時|なんじ = Nice! What time?
          A: 三時|さんじ に 駅|えき で = At three, at the station.
          B: わかった。 じゃあ ね = Got it. See you then.
        `, [
          ['What does A ask first?', ['If B is free tomorrow', 'If B likes movies', 'Where B lives']],
          ['What will they do?', ['Watch a movie', 'Eat ramen', 'Go shopping']],
          ['Where will they meet?', ['At the station', 'At a café', 'At school']],
          ['What time?', ['3:00', '2:00', '5:00']],
        ]),
      ],
    },
  ];

  // Assign station codes like H01 and flatten.
  const lessons = [];
  course.forEach((line, li) => {
    line.order = li;
    line.lessons.forEach((lesson, i) => {
      lesson.id = line.id + String(i + 1).padStart(2, '0');
      lesson.line = line;
      lesson.index = lessons.length;
      const all = (lesson.story ? lesson.lines : lesson.items).map((id) => items[id]);
      const has = (t) => all.some((x) => x.type === t);
      lesson.kind = lesson.story ? 'story' : has('kana') ? 'kana' : has('kanji') ? 'kanji' : has('sentence') ? 'sentences' : 'words';
      lesson.skills = ['read'];
      if (lesson.kind !== 'kana') lesson.skills.push('speak');
      if (lesson.kind !== 'story') lesson.skills.push('write');
      lessons.push(lesson);
    });
  });

  NN.course = { lines: course, lessons, items };
})(typeof window !== 'undefined' ? window : globalThis);
