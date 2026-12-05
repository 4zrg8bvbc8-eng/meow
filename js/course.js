/*
 * Course content. Each "line" is a unit; each "station" is a lesson.
 *
 * Word format:      'surface|reading'  (reading omitted when the surface is kana)
 * Sentence format:  tokens separated by spaces, each 'surface|reading'
 */
(function (root) {
  const NN = root.NN;
  const K = NN.kana;
  const items = {};

  function kana(script, list) {
    const chars = Array.isArray(list) ? list : (list.includes(' ') ? list.split(' ') : Array.from(list));
    const prefix = script === 'hiragana' ? 'h' : 'k';
    return chars.map((k) => {
      const id = prefix + ':' + k;
      const romaji = K.toRomaji(k) === 'o' && K.toHiragana(k) === 'を' ? 'wo' : K.toRomaji(k);
      items[id] = { id, type: 'kana', script, jp: k, reading: k, romaji, en: romaji, accept: [] };
      return id;
    });
  }

  function words(list, opts = {}) {
    return list.map(([spec, en, extra = {}]) => {
      const [jp, reading = jp] = spec.split('|');
      const id = 'w:' + jp;
      if (items[id]) throw new Error('Duplicate word ' + id);
      items[id] = {
        id, type: 'word', jp, reading, en,
        romaji: extra.romaji || K.toRomaji(reading),
        alt: extra.alt || [],
        accept: [...(extra.accept || []), ...(extra.romaji ? [extra.romaji] : [])],
        note: extra.note || '',
        kanjiFocus: !!opts.kanjiFocus,
      };
      return id;
    });
  }

  function sentences(list) {
    return list.map(([spec, en, alt = [], note = '']) => {
      const tokens = spec.split(' ').map((t) => {
        const [jp, reading = jp] = t.split('|');
        return { jp, reading, romaji: K.tokenRomaji(reading) };
      });
      const jp = tokens.map((t) => t.jp).join('');
      const id = 's:' + jp;
      if (items[id]) throw new Error('Duplicate sentence ' + id);
      items[id] = {
        id, type: 'sentence', tokens, jp, en, alt, note,
        reading: tokens.map((t) => t.reading).join(''),
        romaji: tokens.map((t) => t.romaji).join(' '),
        enTokens: en.replace(/[.,!?]/g, '').split(/\s+/).filter(Boolean),
      };
      return id;
    });
  }

  const L = (title, ids, extra = {}) => ({ title, items: ids, ...extra });

  const lines = [
    {
      id: 'H', name: 'Hiragana Line', jp: 'ひらがな線', color: '#d1462f',
      blurb: 'The core phonetic script. Every native word can be written with these 46 shapes.',
      lessons: [
        L('Vowels', kana('hiragana', 'あいうえお')),
        L('K row', kana('hiragana', 'かきくけこ')),
        L('S row', kana('hiragana', 'さしすせそ'), { tip: 'し is "shi", not "si".' }),
        L('T row', kana('hiragana', 'たちつてと'), { tip: 'ち is "chi" and つ is "tsu".' }),
        L('N row', kana('hiragana', 'なにぬねの')),
        L('H row', kana('hiragana', 'はひふへほ'), { tip: 'ふ sits between "fu" and "hu". Blow gently, lips barely touching.' }),
        L('M row', kana('hiragana', 'まみむめも')),
        L('Y & W', kana('hiragana', 'やゆよわをん'), { tip: 'を is only used as a particle and sounds like "o". ん is the only kana that is a lone consonant.' }),
        L('R row', kana('hiragana', 'らりるれろ'), { tip: 'The Japanese R is a light tap of the tongue, somewhere between R, L and D.' }),
        L('Dakuten: G & Z', kana('hiragana', 'がぎぐげござじずぜぞ'), { tip: 'The two small marks (゛) voice a sound: か ka becomes が ga.' }),
        L('Dakuten: D & B', kana('hiragana', 'だでどばびぶべぼ')),
        L('Handakuten: P', kana('hiragana', 'ぱぴぷぺぽ'), { tip: 'The small circle (゜) turns the H row into P sounds.' }),
        L('Combos', kana('hiragana', 'きゃ きゅ きょ しゃ しゅ しょ ちゃ ちゅ ちょ'), { tip: 'A small ゃ ゅ ょ blends with the kana before it into one beat.' }),
      ],
    },
    {
      id: 'G', name: 'Greetings Line', jp: 'あいさつ線', color: '#c48a12',
      blurb: 'Everyday greetings and polite phrases you will hear on your first day.',
      lessons: [
        L('Hello', words([
          ['こんにちは', 'hello', { romaji: 'konnichiwa', alt: ['good afternoon', 'hi'], note: 'The final は is read "wa".' }],
          ['おはよう', 'good morning (casual)', { alt: ['good morning', 'morning'] }],
          ['おはようございます', 'good morning (polite)', { alt: ['good morning'] }],
          ['こんばんは', 'good evening', { romaji: 'konbanwa', note: 'The final は is read "wa".' }],
          ['さようなら', 'goodbye', { alt: ['bye'] }],
        ])),
        L('Thanks & sorry', words([
          ['ありがとう', 'thanks', { alt: ['thank you'] }],
          ['ありがとうございます', 'thank you very much', { alt: ['thank you'] }],
          ['すみません', 'excuse me / sorry', { alt: ['excuse me', 'sorry'] }],
          ['ごめんなさい', "I'm sorry", { alt: ['sorry'] }],
          ['おやすみなさい', 'good night'],
        ])),
        L('Yes, no, please', words([
          ['はい', 'yes'],
          ['いいえ', 'no'],
          ['おねがいします', 'please', { note: 'Used when asking for something.' }],
          ['いただきます', 'said before eating', { note: 'Literally "I humbly receive".' }],
          ['ごちそうさまでした', 'said after eating', { note: 'Thanks for the meal.' }],
          ['じゃあね', 'see you', { alt: ['bye'], note: 'Casual, for friends.' }],
        ])),
        L('Small talk', sentences([
          ['おはようございます 先生|せんせい', 'Good morning teacher', ['Good morning sensei'], '先生 (sensei) means teacher. It also follows a name, like Tanaka-sensei.'],
          ['ありがとうございます 先生|せんせい', 'Thank you teacher', ['Thank you very much teacher']],
          ['はい おねがいします', 'Yes please'],
          ['いいえ けっこうです', 'No thank you', ['No thanks'], 'けっこうです politely declines an offer.'],
          ['じゃあ また 明日|あした', 'See you tomorrow', ['Well see you tomorrow'], 'また means "again"; 明日 (ashita) means tomorrow.'],
        ])),
      ],
    },
    {
      id: 'K', name: 'Katakana Line', jp: 'カタカナ線', color: '#2563a8',
      blurb: 'The angular script used for foreign words, names and emphasis.',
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
        L('Loanwords', words([
          ['コーヒー', 'coffee', { note: 'ー stretches the vowel before it.' }],
          ['テレビ', 'TV', { alt: ['television'] }],
          ['カメラ', 'camera'],
          ['ホテル', 'hotel'],
          ['タクシー', 'taxi'],
          ['パン', 'bread', { note: 'From Portuguese "pão".' }],
        ])),
      ],
    },
    {
      id: 'S', name: 'Self-Intro Line', jp: 'じこしょうかい線', color: '#7a3e9d',
      blurb: 'Introduce yourself: who you are, where you are from, what you do.',
      lessons: [
        L('People', words([
          ['私|わたし', 'I / me', { alt: ['I', 'me'] }],
          ['あなた', 'you'],
          ['先生|せんせい', 'teacher'],
          ['学生|がくせい', 'student'],
          ['名前|なまえ', 'name'],
          ['友達|ともだち', 'friend'],
        ])),
        L('Countries', words([
          ['日本|にほん', 'Japan'],
          ['日本人|にほんじん', 'Japanese person', { note: '人 (jin) after a country means a person from there.' }],
          ['アメリカ', 'America', { alt: ['USA'] }],
          ['アメリカ人|アメリカじん', 'American person', { alt: ['American'] }],
          ['イギリス', 'the UK', { alt: ['UK', 'Britain', 'England'] }],
          ['カナダ', 'Canada'],
        ])),
        L('I am…', sentences([
          ['私|わたし は 学生|がくせい です', 'I am a student', ["I'm a student"], 'は (wa) marks the topic; です (desu) works like "am / is / are".'],
          ['私|わたし は 田中|たなか です', 'I am Tanaka', ["I'm Tanaka"], '田中 (Tanaka) is a common family name.'],
          ['あなた は 先生|せんせい です か', 'Are you a teacher', [], 'か at the end turns a sentence into a question.'],
          ['私|わたし は アメリカ人|アメリカじん です', 'I am American', ["I'm American", 'I am an American']],
        ])),
        L('Nice to meet you', [
          ...words([
            ['はじめまして', 'nice to meet you', { note: 'Said when meeting someone for the first time.' }],
            ['よろしくおねがいします', 'pleased to meet you', { alt: ['nice to meet you'], note: 'Closes an introduction: "please treat me kindly".' }],
          ]),
          ...sentences([
            ['私|わたし の 名前|なまえ は 田中|たなか です', 'My name is Tanaka', [], 'の links nouns: 私の名前 = my name.'],
            ['先生|せんせい は 日本人|にほんじん です', 'The teacher is Japanese', ['The teacher is a Japanese person']],
            ['友達|ともだち は カナダ人|カナダじん です', 'My friend is Canadian', ['The friend is Canadian', 'My friend is a Canadian']],
          ]),
        ]),
      ],
    },
    {
      id: 'N', name: 'Numbers Line', jp: 'すうじ線', color: '#0f8a8a',
      blurb: 'Count, ask prices and pay in yen.',
      lessons: [
        L('One to five', words([
          ['一|いち', 'one (1)', { alt: ['1', 'one'] }],
          ['二|に', 'two (2)', { alt: ['2', 'two'] }],
          ['三|さん', 'three (3)', { alt: ['3', 'three'] }],
          ['四|よん', 'four (4)', { alt: ['4', 'four'], accept: ['し'], note: 'Also read し (shi), but よん is safer: し sounds like "death".' }],
          ['五|ご', 'five (5)', { alt: ['5', 'five'] }],
        ])),
        L('Six to ten', words([
          ['六|ろく', 'six (6)', { alt: ['6', 'six'] }],
          ['七|なな', 'seven (7)', { alt: ['7', 'seven'], accept: ['しち'], note: 'Also read しち (shichi).' }],
          ['八|はち', 'eight (8)', { alt: ['8', 'eight'] }],
          ['九|きゅう', 'nine (9)', { alt: ['9', 'nine'], accept: ['く'], note: 'Also read く (ku).' }],
          ['十|じゅう', 'ten (10)', { alt: ['10', 'ten'] }],
        ])),
        L('Shopping words', words([
          ['百|ひゃく', 'hundred (100)', { alt: ['100', 'hundred'] }],
          ['千|せん', 'thousand (1000)', { alt: ['1000', 'thousand'] }],
          ['円|えん', 'yen'],
          ['いくら', 'how much'],
          ['これ', 'this'],
          ['それ', 'that'],
        ])),
        L('At the till', sentences([
          ['これ は いくら です か', 'How much is this', [], 'いくら asks for a price.'],
          ['それ は 百|ひゃく 円|えん です', 'That is 100 yen', ["That's 100 yen", 'That is one hundred yen']],
          ['これ は 五百|ごひゃく 円|えん です', 'This is 500 yen', ['This is five hundred yen'], '五百 = 5 × 100. Numbers are built by stacking.'],
          ['これ を ください', 'This please', ['I will take this', 'Please give me this'], 'を (o) marks the object; ください means "please give me".'],
        ])),
      ],
    },
    {
      id: 'F', name: 'Food Line', jp: 'たべもの線', color: '#5f7d1f',
      blurb: 'Order food and drink, and say what you like.',
      lessons: [
        L('Drinks', words([
          ['水|みず', 'water'],
          ['お茶|おちゃ', 'tea', { alt: ['green tea'] }],
          ['ビール', 'beer'],
          ['牛乳|ぎゅうにゅう', 'milk'],
          ['ジュース', 'juice'],
        ])),
        L('Food', words([
          ['ご飯|ごはん', 'rice / meal', { alt: ['rice', 'meal'] }],
          ['魚|さかな', 'fish'],
          ['肉|にく', 'meat'],
          ['野菜|やさい', 'vegetables', { alt: ['vegetable'] }],
          ['寿司|すし', 'sushi'],
          ['ラーメン', 'ramen', { alt: ['noodles'] }],
        ])),
        L('Eat & drink', words([
          ['食べます|たべます', 'eat', { alt: ['to eat'] }],
          ['飲みます|のみます', 'drink', { alt: ['to drink'] }],
          ['おいしい', 'delicious', { alt: ['tasty'] }],
          ['ください', 'please give me', { alt: ['please'] }],
          ['好き|すき', 'like', { alt: ['to like'], note: 'Used as 〜が好きです: "I like …".' }],
        ])),
        L('Ordering', sentences([
          ['水|みず を ください', 'Water please', ['Please give me water', 'Please give me some water']],
          ['コーヒー を ください', 'Coffee please', ['Please give me coffee', 'Please give me a coffee']],
          ['私|わたし は 寿司|すし を 食べます|たべます', 'I eat sushi', ['I will eat sushi'], 'Japanese puts the verb last: I-(topic) sushi-(object) eat.'],
          ['お茶|おちゃ を 飲みます|のみます', 'I drink tea', ['I will drink tea'], 'The "I" is understood, so it is often left out.'],
        ])),
        L('Tastes', sentences([
          ['この ラーメン は おいしい です', 'This ramen is delicious', ['This ramen is tasty'], 'この (kono) = "this" before a noun.'],
          ['私|わたし は 肉|にく を 食べません|たべません', "I don't eat meat", ['I do not eat meat'], '〜ません is the negative of 〜ます.'],
          ['コーヒー が 好き|すき です', 'I like coffee', [], 'が (ga) marks what you like.'],
          ['魚|さかな が 好き|すき です か', 'Do you like fish', [], 'か makes it a question.'],
        ])),
      ],
    },
    {
      id: 'T', name: 'Town Line', jp: 'まち線', color: '#9a5b34',
      blurb: 'Find your way around: places, directions and getting there.',
      lessons: [
        L('Places', words([
          ['駅|えき', 'station'],
          ['学校|がっこう', 'school'],
          ['家|いえ', 'house / home', { alt: ['house', 'home'] }],
          ['店|みせ', 'shop', { alt: ['store'] }],
          ['トイレ', 'toilet', { alt: ['restroom', 'bathroom'] }],
          ['病院|びょういん', 'hospital'],
        ])),
        L('Where & when', words([
          ['どこ', 'where'],
          ['ここ', 'here'],
          ['そこ', 'there'],
          ['今日|きょう', 'today'],
          ['明日|あした', 'tomorrow'],
          ['昨日|きのう', 'yesterday'],
        ])),
        L('Going places', words([
          ['行きます|いきます', 'go', { alt: ['to go'] }],
          ['来ます|きます', 'come', { alt: ['to come'] }],
          ['帰ります|かえります', 'go home', { alt: ['return', 'return home'] }],
          ['電車|でんしゃ', 'train'],
          ['バス', 'bus'],
        ])),
        L('Asking the way', sentences([
          ['駅|えき は どこ です か', 'Where is the station'],
          ['トイレ は どこ です か', 'Where is the toilet', ['Where is the restroom', 'Where is the bathroom']],
          ['私|わたし は 学校|がっこう に 行きます|いきます', 'I go to school', ['I am going to school', "I'm going to school", 'I will go to school'], 'に (ni) marks the destination.'],
        ])),
        L('Plans', sentences([
          ['明日|あした 駅|えき に 行きます|いきます', 'I will go to the station tomorrow', ['Tomorrow I will go to the station', "I'm going to the station tomorrow", 'I am going to the station tomorrow'], 'The ます form covers both present habits and the future.'],
          ['今日|きょう 家|いえ に 帰ります|かえります', 'I will go home today', ['Today I will go home', 'I am going home today', "I'm going home today"]],
          ['電車|でんしゃ で 学校|がっこう に 行きます|いきます', 'I go to school by train', ['I will go to school by train', 'I am going to school by train'], 'で (de) marks how you do something.'],
        ])),
      ],
    },
    {
      id: 'C', name: 'Kanji Line', jp: 'かんじ線', color: '#2b2f3a',
      blurb: 'Your first kanji: simple pictures that became characters.',
      lessons: [
        L('Nature', words([
          ['日|ひ', 'sun / day', { alt: ['sun', 'day'], note: 'Also read にち (nichi) in compounds like 日本.' }],
          ['月|つき', 'moon / month', { alt: ['moon', 'month'] }],
          ['火|ひ', 'fire'],
          ['木|き', 'tree', { alt: ['wood'] }],
          ['山|やま', 'mountain'],
          ['川|かわ', 'river'],
        ], { kanjiFocus: true })),
        L('Body', words([
          ['人|ひと', 'person', { alt: ['people'] }],
          ['口|くち', 'mouth'],
          ['目|め', 'eye'],
          ['手|て', 'hand'],
          ['耳|みみ', 'ear'],
          ['足|あし', 'foot / leg', { alt: ['foot', 'leg'] }],
        ], { kanjiFocus: true })),
        L('Position', words([
          ['上|うえ', 'up / above', { alt: ['up', 'above', 'top'] }],
          ['下|した', 'down / below', { alt: ['down', 'below', 'under'] }],
          ['中|なか', 'inside / middle', { alt: ['inside', 'middle', 'in'] }],
          ['右|みぎ', 'right'],
          ['左|ひだり', 'left'],
        ], { kanjiFocus: true })),
      ],
    },
  ];

  // Assign station codes like H01, H02 …
  const lessons = [];
  lines.forEach((line) => {
    line.lessons.forEach((lesson, i) => {
      lesson.id = line.id + String(i + 1).padStart(2, '0');
      lesson.line = line;
      lesson.index = lessons.length;
      lessons.push(lesson);
    });
  });

  NN.course = { lines, lessons, items };
})(typeof window !== 'undefined' ? window : globalThis);
