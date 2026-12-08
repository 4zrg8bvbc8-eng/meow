/*
 * Mock exams for every level of the Japanese-Language Proficiency Test (JLPT), N5 (beginner) to N1 (advanced).
 *
 * Every question here is original, written for Ekigo in the style of the real test: the same kinds of question,
 * in the same order, scored in the same sections. Nothing is copied from official or published practice tests.
 * Ekigo is not affiliated with or endorsed by the Japan Foundation or JEES, who run the JLPT.
 *
 * The mocks are shorter than the real test (about 30 questions instead of 70–110), so a score is an estimate.
 *
 * Formats:
 *   Q(question, [right, wrong, wrong, wrong], explanation)   – the right answer is listed first; options are shuffled when shown
 *   STAR(before, [pieces in the right order], index of the ★ piece, after, explanation)
 *   LQ(situation, script, question, [right, wrong…], explanation)   – listening; script lines start with "M:" or "F:"
 * In questions, {braces} mark the underlined part and （　） is a blank.
 */
(function (root) {
  const NN = (root.NN = root.NN || {});

  const Q = (q, o, e) => ({ q, o, e });
  const STAR = (pre, order, at, post, e) => ({ star: true, pre, order, at, post, e, o: order });
  const LQ = (say, script, ask, o, e) => ({
    say, ask, o, e,
    script: script.trim().split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = l.match(/^([MF]):\s*(.*)$/);
      return m ? { who: m[1], text: m[2] } : { who: '', text: l };
    }),
  });

  // What each kind of question asks, in Japanese (as on the test paper) and English.
  const KINDS = {
    kanji: { name: 'Kanji Reading', jp: '漢字読み', ins: '＿＿＿の ことばの 読み方として いちばん いい ものを えらんで ください。', en: 'Choose the correct reading of the underlined word.' },
    write: { name: 'Writing Words', jp: '表記', ins: '＿＿＿の ことばは どう 書きますか。いちばん いい ものを えらんで ください。', en: 'Choose how the underlined word is written.' },
    form: { name: 'Word Formation', jp: '語形成', ins: '（　）に 入れる のに いちばん いい ものを えらんで ください。', en: 'Choose the prefix or suffix that fits the blank.' },
    context: { name: 'Word in Context', jp: '文脈規定', ins: '（　）に 入れる のに いちばん いい ものを えらんで ください。', en: 'Choose the word that best fits the blank.' },
    paraphrase: { name: 'Paraphrase', jp: '言い換え類義', ins: '＿＿＿と だいたい 同じ 意味の ものを えらんで ください。', en: 'Choose the option closest in meaning to the underlined part.' },
    usage: { name: 'Usage', jp: '用法', ins: 'つぎの ことばの 使い方として いちばん いい ものを えらんで ください。', en: 'Choose the sentence that uses the word correctly.' },
    grammar: { name: 'Grammar Form', jp: '文法形式の判断', ins: '（　）に 入れる のに いちばん いい ものを えらんで ください。', en: 'Choose the grammar that best fits the blank.' },
    star: { name: 'Sentence Building', jp: '文の組み立て', ins: '★に 入る いちばん いい ものを えらんで ください。', en: 'Put the four pieces in order. Which piece goes in the ★ space?' },
    reading: { name: 'Reading', jp: '内容理解', ins: 'つぎの 文章を 読んで、しつもんに 答えて ください。', en: 'Read the text and answer the questions.' },
    info: { name: 'Finding Information', jp: '情報検索', ins: 'つぎの 案内を 見て、しつもんに 答えて ください。', en: 'Look at the information and answer the question.' },
    integrated: { name: 'Comparing Texts', jp: '統合理解', ins: 'つぎの AとBの 文章を 読んで、しつもんに 答えて ください。', en: 'Read texts A and B and answer the questions.' },
    task: { name: 'Task-Based Listening', jp: '課題理解', ins: 'しつもんを 聞いて、話を 聞いて ください。それから 正しい 答えを えらんで ください。', en: 'Listen, then choose what the person will do.' },
    point: { name: 'Listening for Details', jp: 'ポイント理解', ins: 'しつもんを 聞いて、話を 聞いて ください。それから 正しい 答えを えらんで ください。', en: 'Listen for the detail the question asks about.' },
    summary: { name: 'Listening for the Gist', jp: '概要理解', ins: '話を 聞いて、話す 人が いちばん 言いたい ことを えらんで ください。', en: 'Listen and choose what the speaker most wants to say.' },
    utterance: { name: 'What Do You Say?', jp: '発話表現', ins: 'どう 言いますか。音声を 聞いて、いちばん いい ものを えらんで ください。', en: 'Listen to the situation and the three replies, then choose what you would say.' },
    quick: { name: 'Quick Response', jp: '即時応答', ins: 'ことばを 聞いて、いちばん いい 返事を えらんで ください。', en: 'Listen to what is said and the three replies, then choose the best reply.' },
  };
  // In these listening questions the options are only heard, as on the real test.
  const SPOKEN_OPTIONS = ['utterance', 'quick'];

  // Scoring sections and pass marks as published for the real test (total 0–180).
  // N1–N3: Language Knowledge 0–60, Reading 0–60, Listening 0–60. N4–N5: Language Knowledge and Reading together 0–120, Listening 0–60.
  const PARTS_UPPER = [
    { id: 'lang', name: 'Language Knowledge (Vocabulary and Grammar)', max: 60, min: 19 },
    { id: 'reading', name: 'Reading', max: 60, min: 19 },
    { id: 'listen', name: 'Listening', max: 60, min: 19 },
  ];
  const PARTS_LOWER = [
    { id: 'lang', name: 'Language Knowledge (Vocabulary and Grammar) and Reading', max: 120, min: 38 },
    { id: 'listen', name: 'Listening', max: 60, min: 19 },
  ];

  // ================================================================ N5
  const N5 = {
    id: 'N5', level: 'N5', name: 'Beginner', pass: 80, parts: PARTS_LOWER, spaced: true,
    blurb: 'Basic hiragana, katakana and about 100 kanji. Everyday words and simple sentences.',
    sections: [
      {
        id: 'vocab', name: 'Language Knowledge (Vocabulary)', jp: '言語知識（文字・語彙）', minutes: 9,
        groups: [
          { kind: 'kanji', part: 'lang', qs: [
            Q('{雨}が ふって います。', ['あめ', 'あま', 'ゆき', 'かさ'], `雨 is read あめ (rain). あま- appears only in compounds like 雨具 (あまぐ).`),
            Q('この {本}は 五百円です。', ['ほん', 'もと', 'ぼん', 'ほう'], `本 is ほん (book). It becomes ぼん or ぽん after some numbers (三本, 一本).`),
            Q('{来週}、きょうとへ いきます。', ['らいしゅう', 'らいしゅ', 'こんしゅう', 'せんしゅう'], `来週 is らいしゅう (next week), with a long う at the end. 今週 is こんしゅう and 先週 is せんしゅう.`),
            Q('{毎朝} 六時に おきます。', ['まいあさ', 'まいにち', 'まいばん', 'めいあさ'], `毎朝 is まいあさ (every morning). 毎日 is まいにち and 毎晩 is まいばん.`),
            Q('{大きい} いぬが います。', ['おおきい', 'おきい', 'ちいさい', 'だいきい'], `大きい is おおきい (big), with a long お.`),
          ] },
          { kind: 'write', part: 'lang', qs: [
            Q('まいばん {てれび}を みます。', ['テレビ', 'テルビ', 'テレビー', 'ラレビ'], `TV is テレビ. Watch for look-alikes: ル (ru) and レ (re), ラ (ra) and テ (te).`),
            Q('きのう {やま}に のぼりました。', ['山', '川', '田', '出'], `やま (mountain) is 山. 川 is river, 田 is rice field and 出 is "go out".`),
            Q('ともだちと でんわで {はなし}ました。', ['話し', '語し', '読し', '言し'], `はなします (speak) is 話します. 読みます is "read" and 言います is "say".`),
          ] },
          { kind: 'context', part: 'lang', qs: [
            Q('のどが かわいたので、みずを（　）。', ['のみました', 'たべました', 'よみました', 'ききました'], `"I was thirsty, so I drank water." Water is drunk: のみました.`),
            Q('へやが くらいですから、でんきを（　）ください。', ['つけて', 'けして', 'あけて', 'しめて'], `"The room is dark, so please turn on the light." Lights are turned on with つけます and off with けします.`),
            Q('この りんごは ひとつ 百（　）です。', ['えん', 'ほん', 'まい', 'にん'], `"These apples are 100 yen each." Prices take 円 (えん).`),
            Q('あついですね。まどを（　）ましょうか。', ['あけ', 'しめ', 'つけ', 'かけ'], `"It's hot. Shall I open the window?" Windows are opened with あけます.`),
          ] },
          { kind: 'paraphrase', part: 'lang', qs: [
            Q('{りょうしんは げんきです。}', ['ちちと ははは げんきです。', 'あにと あねは げんきです。', 'おじと おばは げんきです。', 'そふと そぼは げんきです。'], `りょうしん (両親) means "parents", so it is the same as "my father and mother".`),
            Q('{おととい} デパートへ いきました。', ['ふつか まえに', 'きのう', 'あした', 'あさって'], `おととい is "the day before yesterday", which is two days ago (ふつか まえ).`),
          ] },
        ],
      },
      {
        id: 'grammar', name: 'Language Knowledge (Grammar) and Reading', jp: '言語知識（文法）・読解', minutes: 15,
        groups: [
          { kind: 'grammar', part: 'lang', qs: [
            Q('わたしは まいあさ パン（　）たべます。', ['を', 'が', 'に', 'で'], `The thing you eat is the object, marked with を.`),
            Q('きのう としょかん（　）べんきょうしました。', ['で', 'を', 'へ', 'が'], `The place where an action happens takes で.`),
            Q('A「この かばんは だれの ですか。」\nB「（　）です。」', ['わたしの', 'わたし', 'わたしに', 'わたしが'], `"Whose bag is this?" "It's mine." Mine is わたしの.`),
            Q('いっしょに えいがを（　）に いきませんか。', ['み', 'みる', 'みて', 'みた'], `Going somewhere to do something is verb stem + に いきます: みに いきます.`),
            Q('この へやは しずか（　）ひろいです。', ['で', 'くて', 'と', 'に'], `To join a な-adjective to another adjective, use で: しずかで ひろい ("quiet and big"). い-adjectives use くて.`),
            Q('あしたは あめ（　）。', ['でしょう', 'ましょう', 'ません', 'ください'], `"It will probably rain tomorrow." でしょう makes a guess.`),
          ] },
          { kind: 'star', part: 'lang', qs: [
            STAR('つくえの', ['うえ', 'に', 'ほん', 'が'], 2, 'あります。', `つくえの うえに ほんが あります: "There is a book on the desk."`),
            STAR('A「その', ['くつは', 'どこ', 'で', 'かいました'], 2, 'か。」\nB「えきの まえの みせです。」', `その くつは どこで かいましたか: "Where did you buy those shoes?"`),
          ] },
          { kind: 'reading', part: 'lang', passage: `たなかさんへ

あしたの パーティーは 六時からです。わたしは 五時半に えきの まえで まって います。のみものは わたしが かいますから、たなかさんは ケーキを かって きて ください。

やまだ`, qs: [
            Q('たなかさんは なにを かいますか。', ['ケーキ', 'のみもの', 'ケーキと のみもの', 'なにも かいません'], `やまださん buys the drinks; たなかさん is asked to buy a cake (ケーキを かって きて ください).`),
            Q('やまださんは 何時に えきの まえに いますか。', ['五時半', '六時', '五時', '六時半'], `"五時半に えきの まえで まって います": half past five. The party starts at six.`),
          ] },
          { kind: 'info', part: 'lang', passage: `ひがしまち としょかん

あいて いる 日：かようび〜にちようび
じかん：かようび〜きんようび　９：００〜１９：００
　　　　どようび・にちようび　１０：００〜１７：００
やすみ：げつようび

ほんは ２しゅうかん かりる ことが できます。`, qs: [
            Q('リンさんは どようびの ごご 六時に としょかんへ いきたいです。いけますか。', ['いけません。どようびは 五時までです。', 'いけます。', 'いけません。どようびは やすみです。', 'いけます。七時まで あいて います。'], `On Saturdays the library is open 10:00–17:00, so it is closed at six.`),
            Q('ほんは どのぐらい かりる ことが できますか。', ['２しゅうかん', '１しゅうかん', '２日', '１か月'], `"ほんは ２しゅうかん かりる ことが できます": two weeks.`),
          ] },
        ],
      },
      {
        id: 'listen', name: 'Listening', jp: '聴解',
        groups: [
          { kind: 'task', part: 'listen', qs: [
            LQ('おとこの ひとと みせの ひとが はなして います。おとこの ひとは なにを かいますか。', `
              M: すみません、りんごを みっつ ください。
              F: はい。みかんも いかがですか。きょうは やすいですよ。
              M: そうですか。じゃあ、みかんも いつつ ください。
              F: ありがとうございます。
            `, 'おとこの ひとは なにを かいますか。', ['りんご みっつと みかん いつつ', 'りんご いつつと みかん みっつ', 'りんご みっつだけ', 'みかん いつつだけ'], `He asks for three apples, then adds five mandarins because they are cheap today.`),
            LQ('せんせいが がくせいに はなして います。がくせいは あした 何時までに がっこうへ きますか。', `
              F: みなさん、あしたは バスで こうえんへ いきます。バスは 九時に でますから、八時半までに がっこうへ きて ください。おべんとうを わすれないで くださいね。
            `, 'がくせいは あした 何時までに がっこうへ きますか。', ['八時半', '九時', '八時', '九時半'], `The bus leaves at nine, but students must arrive by half past eight (八時半までに).`),
          ] },
          { kind: 'point', part: 'listen', qs: [
            LQ('おとこの ひとと おんなの ひとが はなして います。おんなの ひとは きのう なにを しましたか。', `
              M: きのうは なにを しましたか。
              F: あめでしたから、どこも いきませんでした。いえで ほんを よみました。
              M: そうですか。わたしは ともだちと えいがを みました。
            `, 'おんなの ひとは きのう なにを しましたか。', ['いえで ほんを よみました', 'ともだちと えいがを みました', 'こうえんへ いきました', 'かいものを しました'], `She stayed in because of the rain and read a book. The man is the one who saw a film.`),
            LQ('おとこの ひとと おんなの ひとが はなして います。おんなの ひとは なんにん かぞくですか。', `
              M: やまださんは なんにん かぞくですか。
              F: りょうしんと あにと わたしの 四人です。あ、いぬも います。
              M: いいですね。
            `, 'おんなの ひとは なんにん かぞくですか。', ['四人', '三人', '五人', '二人'], `Parents (2) + older brother + herself = four people. The dog isn't counted with 人.`),
          ] },
          { kind: 'utterance', part: 'listen', qs: [
            LQ('ともだちに ほんを かりたいです。なんと いいますか。', '', '', ['この ほん、かして ください。', 'この ほん、かりて ください。', 'この ほん、かりました。'], `To borrow something you ask the other person to lend it: かして ください ("please lend me").`),
          ] },
          { kind: 'quick', part: 'listen', qs: [
            LQ('', 'M: おさきに しつれいします。', '', ['おつかれさまでした。', 'いただきます。', 'いってきます。'], `When a colleague leaves first (おさきに しつれいします), you reply おつかれさまでした.`),
            LQ('', 'F: これ、どうぞ。', '', ['ありがとうございます。', 'どういたしまして。', 'はじめまして。'], `When someone offers you something, thank them. どういたしまして answers a "thank you".`),
          ] },
        ],
      },
    ],
  };

  // ================================================================ N4
  const N4 = {
    id: 'N4', level: 'N4', name: 'Elementary', pass: 90, parts: PARTS_LOWER, spaced: true,
    blurb: 'About 300 kanji and 1,500 words. Conversations and short texts about everyday life.',
    sections: [
      {
        id: 'vocab', name: 'Language Knowledge (Vocabulary)', jp: '言語知識（文字・語彙）', minutes: 10,
        groups: [
          { kind: 'kanji', part: 'lang', qs: [
            Q('この {地図}を 見て ください。', ['ちず', 'じず', 'ちと', 'じと'], `地図 is ちず (map). 地 is usually ち or じ; here it is ち.`),
            Q('駅まで {急いで} 行きました。', ['いそいで', 'およいで', 'さわいで', 'ぬいで'], `急ぐ (いそぐ) means "hurry".`),
            Q('毎日 {運動}を して います。', ['うんどう', 'うんど', 'うんとう', 'うどう'], `運動 is うんどう (exercise), with a long う at the end.`),
            Q('{台所}で 料理を します。', ['だいどころ', 'たいどころ', 'だいところ', 'だいしょ'], `台所 is だいどころ (kitchen). 所 becomes どころ here.`),
          ] },
          { kind: 'write', part: 'lang', qs: [
            Q('しゅくだいを {わすれました}。', ['忘れました', '忙れました', '忌れました', '志れました'], `わすれる (forget) is 忘れる. 忙 is in 忙しい (busy).`),
            Q('父は {ぎんこう}で 働いて います。', ['銀行', '金行', '銀港', '鉄行'], `ぎんこう (bank) is 銀行.`),
          ] },
          { kind: 'context', part: 'lang', qs: [
            Q('雨が 降って きたので、かさを（　）。', ['さしました', 'かけました', 'はきました', 'かぶりました'], `Umbrellas are put up with さす. はく is for shoes, かぶる for hats.`),
            Q('テストは とても（　）でした。ぜんぶ わかりました。', ['かんたん', 'ふくざつ', 'たいへん', 'むり'], `"I understood everything", so the test was easy: かんたん.`),
            Q('この 道は 車が 多くて（　）です。', ['あぶない', 'ねむい', 'うれしい', 'おもい'], `"This road has lots of cars, so it's dangerous."`),
          ] },
          { kind: 'paraphrase', part: 'lang', qs: [
            Q('{この 町は にぎやかです。}', ['この 町には 人が たくさん います。', 'この 町には 人が あまり いません。', 'この 町は とても きれいです。', 'この 町は とても 古いです。'], `にぎやか means lively and busy, with lots of people.`),
            Q('きのう、{アルバイトを 休みました}。', ['アルバイトに 行きませんでした', 'アルバイトを 始めました', 'アルバイトが 早く 終わりました', 'アルバイトを たくさん しました'], `休む here means "take a day off", so you didn't go to your part-time job.`),
          ] },
          { kind: 'usage', part: 'lang', qs: [
            Q('じゅうぶん', ['時間は じゅうぶん ありますから、ゆっくり 食べて ください。', 'この 部屋は じゅうぶん せまいです。', '私は じゅうぶん 日本へ 行きたいです。', '田中さんは じゅうぶん 来ませんでした。'], `じゅうぶん means "enough": "There's enough time, so take your time eating."`),
          ] },
        ],
      },
      {
        id: 'grammar', name: 'Language Knowledge (Grammar) and Reading', jp: '言語知識（文法）・読解', minutes: 20,
        groups: [
          { kind: 'grammar', part: 'lang', qs: [
            Q('雨が 降って いる（　）、出かけません。', ['ので', 'のに', 'けど', 'と'], `ので gives a reason: "It's raining, so I won't go out."`),
            Q('この 薬を 飲めば、熱が（　）でしょう。', ['下がる', '下がって', '下がった', '下がり'], `でしょう follows the plain form: 下がるでしょう, "it will probably go down".`),
            Q('先生に 作文を 直して（　）。', ['いただきました', 'あげました', 'さしあげました', 'やりました'], `The teacher did you a favour, so you received it humbly: 直していただきました.`),
            Q('漢字が 読める（　）、毎日 練習して います。', ['ように', 'ために', 'そうに', 'ほどに'], `With a potential form (読める), "so that" is ように. ために needs a verb you control directly.`),
            Q('私は まだ すしを 食べた（　）が ありません。', ['こと', 'もの', 'ところ', 'とき'], `Past + ことが ありません: "I have never…".`),
            Q('部屋に 入る（　）、くつを ぬいで ください。', ['前に', '後で', 'ながら', 'ために'], `"Please take off your shoes before entering the room." Dictionary form + 前に.`),
          ] },
          { kind: 'star', part: 'lang', qs: [
            STAR('この', ['本は', 'おもしろい', 'から', '読んで みて'], 2, 'ください。', `この 本は おもしろいから 読んで みて ください: "This book is interesting, so give it a read."`),
            STAR('あした 雨が', ['降る', 'かも', 'しれない', 'と'], 2, '思います。', `あした 雨が 降るかもしれないと 思います: "I think it might rain tomorrow."`),
          ] },
          { kind: 'reading', part: 'lang', passage: `リーさん

来週の 土曜日、うちで 日本料理の 会を します。いっしょに すしや てんぷらを 作りませんか。材料は 私が 用意して おきますから、何も 持って こなくても いいです。でも、エプロンが あったら、持って きて ください。十一時に 始めますから、十時五十分ごろ 来て ください。
もし 来られなかったら、金曜日までに れんらくして ください。

山本`, qs: [
            Q('リーさんは 何を 持って 行ったら いいですか。', ['エプロン', 'すしと てんぷらの 材料', '飲み物', 'お金'], `山本さん prepares the ingredients; Lee is asked to bring an apron if they have one.`),
            Q('来られない ときは、どう しますか。', ['金曜日までに 山本さんに れんらくする', '土曜日の 朝 山本さんに れんらくする', '何も しなくても いい', '十時五十分に 電話する'], `"もし 来られなかったら、金曜日までに れんらくして ください": let them know by Friday.`),
          ] },
          { kind: 'reading', part: 'lang', passage: `私は 去年 日本に 来ました。来た ときは、日本語が ぜんぜん 話せませんでした。駅で 切符を 買う ことも できませんでした。でも、近所の 人が いつも ゆっくり 話して くれたので、少しずつ わかる ように なりました。今は 買い物も 一人で できます。来年は 日本の 会社で 働きたいと 思って います。`, qs: [
            Q('この 人は どうして 日本語が わかる ように なりましたか。', ['近所の 人が ゆっくり 話して くれたから', '学校で 毎日 勉強したから', '駅で 切符を 買ったから', '日本の 会社で 働いたから'], `"近所の 人が いつも ゆっくり 話して くれたので": neighbours always spoke slowly to them.`),
            Q('この 人が 今 できる ことは 何ですか。', ['一人で 買い物を する こと', '日本の 会社で 働く こと', '日本語を 教える こと', '駅で 働く こと'], `"今は 買い物も 一人で できます". Working at a Japanese company is next year's hope.`),
          ] },
        ],
      },
      {
        id: 'listen', name: 'Listening', jp: '聴解',
        groups: [
          { kind: 'task', part: 'listen', qs: [
            LQ('会社で 女の 人と 男の 人が 話して います。男の 人は このあと まず 何を しますか。', `
              F: 山田さん、会議の 資料、もう コピーしましたか。
              M: いえ、まだです。今から します。
              F: あ、その 前に、部長に 資料を 見せて ください。直す ところが あるかも しれませんから。
              M: わかりました。
            `, '男の 人は このあと まず 何を しますか。', ['部長に 資料を 見せる', '資料を コピーする', '資料を 直す', '会議に 出る'], `Before copying, he must first show the documents to the manager (その 前に、部長に 見せて ください).`),
            LQ('店で 男の 人と 店の 人が 話して います。男の 人は いくら 払いますか。', `
              M: この シャツ、いくらですか。
              F: 三千円です。今日は セールで、二枚 買うと 五千円に なります。
              M: じゃあ、二枚 ください。
            `, '男の 人は いくら 払いますか。', ['五千円', '三千円', '六千円', '二千五百円'], `Two shirts are 5,000 yen in the sale, and he buys two.`),
          ] },
          { kind: 'point', part: 'listen', qs: [
            LQ('男の 人と 女の 人が 話して います。女の 人は どうして 引っ越しますか。', `
              M: 引っ越すんですか。今の 部屋、駅から 近くて 便利でしょう。
              F: ええ、便利なんですけど、となりの 部屋の 人が 夜 うるさくて、よく 寝られないんです。
              M: それは 大変ですね。
            `, '女の 人は どうして 引っ越しますか。', ['となりの 人が うるさいから', '駅から 遠いから', '部屋が 高いから', '部屋が せまいから'], `The room is convenient, but the neighbour is noisy at night and she can't sleep.`),
            LQ('女の 人と 男の 人が 話して います。男の 人は 週末 何を しましたか。', `
              F: 週末は どこか 行きましたか。
              M: 山に 登る つもりだったんですが、雨だったので、家で 映画を 見て いました。
              F: それは 残念でしたね。
            `, '男の 人は 週末 何を しましたか。', ['家で 映画を 見た', '山に 登った', '映画館に 行った', '雨の 中を 歩いた'], `He planned to climb a mountain, but it rained, so he watched films at home.`),
          ] },
          { kind: 'utterance', part: 'listen', qs: [
            LQ('先生の 部屋に 入ります。何と 言いますか。', '', '', ['失礼します。', 'お先に 失礼します。', 'お邪魔しました。'], `Entering a teacher's or boss's room: 失礼します. お邪魔しました is for leaving someone's home.`),
          ] },
          { kind: 'quick', part: 'listen', qs: [
            LQ('', 'F: すみません、この 席、空いて いますか。', '', ['ええ、どうぞ。', 'いいえ、けっこうです。', 'はい、空いて いました。'], `"Is this seat free?" "Yes, go ahead."`),
            LQ('', 'M: 明日の 会議、何時からでしたっけ。', '', ['十時からですよ。', '会議室ですよ。', '一時間ぐらいですよ。'], `The question asks what time it starts (何時から). でしたっけ checks something you've forgotten.`),
          ] },
        ],
      },
    ],
  };

  // ================================================================ N3
  const N3 = {
    id: 'N3', level: 'N3', name: 'Intermediate', pass: 95, parts: PARTS_UPPER,
    blurb: 'About 650 kanji and 3,700 words. Everyday Japanese at near-natural speed.',
    sections: [
      {
        id: 'vocab', name: 'Language Knowledge (Vocabulary)', jp: '言語知識（文字・語彙）', minutes: 12,
        groups: [
          { kind: 'kanji', part: 'lang', qs: [
            Q('部屋の温度を{調節}してください。', ['ちょうせつ', 'ちょうせい', 'ちょうし', 'じょうせつ'], `調節 is ちょうせつ (adjust). 調整 (ちょうせい) also means adjust, but uses a different kanji.`),
            Q('この店はいつも{込んで}いる。', ['こんで', 'かんで', 'すんで', 'よんで'], `込む (こむ) means "be crowded".`),
            Q('{横断}歩道を渡るときは気をつけて。', ['おうだん', 'おうたん', 'よこだん', 'こうだん'], `横断 is おうだん (crossing). 横 is よこ on its own, but おう in compounds.`),
            Q('友人の{意見}を聞いてみた。', ['いけん', 'いげん', 'いみ', 'いけ'], `意見 is いけん (opinion).`),
          ] },
          { kind: 'write', part: 'lang', qs: [
            Q('古い写真を{せいり}した。', ['整理', '正理', '製理', '整利'], `せいり (sorting out) is 整理.`),
            Q('荷物を家まで{とどけて}もらった。', ['届けて', '屈けて', '届て', '居けて'], `とどける (deliver) is 届ける, with okurigana けて.`),
          ] },
          { kind: 'context', part: 'lang', qs: [
            Q('この書類に名前と住所を（　）してください。', ['記入', '記録', '記事', '記念'], `Filling in a form is 記入する.`),
            Q('会議の時間が二時から三時に（　）になった。', ['変更', '交換', '交代', '変化'], `A change of plans or times is 変更.`),
            Q('雨の日は道が（　）やすいので、気をつけてください。', ['すべり', 'こぼれ', 'ながれ', 'ゆれ'], `Roads become slippery: すべりやすい.`),
          ] },
          { kind: 'paraphrase', part: 'lang', qs: [
            Q('{たまに}外で食事をする。', ['ときどき', 'よく', 'いつも', 'ぜんぜん'], `たまに means "once in a while", close to ときどき.`),
            Q('この問題は{ややこしい}。', ['複雑だ', '簡単だ', '大切だ', '新しい'], `ややこしい means complicated or confusing: 複雑だ.`),
          ] },
          { kind: 'usage', part: 'lang', qs: [
            Q('さっそく', ['新しいパソコンを買ったので、さっそく使ってみた。', '彼はさっそく歩くので、いつも遅れる。', 'この料理はさっそくおいしい。', '昨日はさっそく雨が降っていた。'], `さっそく means "straight away", about starting something you have been waiting to do.`),
          ] },
        ],
      },
      {
        id: 'grammar', name: 'Language Knowledge (Grammar) and Reading', jp: '言語知識（文法）・読解', minutes: 22,
        groups: [
          { kind: 'grammar', part: 'lang', qs: [
            Q('子どものころ、よく母に部屋を掃除（　）。', ['させられた', 'させた', 'された', 'した'], `Causative-passive: "I was made to clean my room by my mother."`),
            Q('このケーキ、おいし（　）ですね。', ['そう', 'よう', 'らしい', 'みたい'], `Stem + そう: "looks delicious". ようだ, らしい and みたい need the full form おいしい.`),
            Q('日本の大学に入る（　）、毎日勉強している。', ['ために', 'ように', 'ばかり', 'とおり'], `入る is something you set out to do, so "in order to" is ために.`),
            Q('電気をつけた（　）、寝てしまった。', ['まま', 'ばかり', 'ところ', 'うちに'], `た-form + まま: "with the light still on".`),
            Q('駅に着いた（　）、電車が出てしまった。', ['とたん', 'まま', 'うちに', 'ながら'], `た-form + とたん: "the moment I arrived, the train left".`),
            Q('彼が来る（　）、もう少し待ちましょう。', ['かもしれないから', 'はずがないから', 'ことにするから', 'ようにするから'], `"He might come, so let's wait a bit longer."`),
          ] },
          { kind: 'star', part: 'lang', qs: [
            STAR('この本は', ['字が', '大きい', 'ので', '子どもにも'], 2, '読みやすい。', `この本は字が大きいので子どもにも読みやすい: "The print is big, so even children find it easy to read."`),
            STAR('雨が', ['降って', 'いる', 'にもかかわらず', '彼は'], 1, '出かけた。', `雨が降っているにもかかわらず彼は出かけた: "Even though it was raining, he went out."`),
          ] },
          { kind: 'reading', part: 'reading', passage: `お知らせ

3月10日（日）、マンションの水道工事を行います。工事中（9:00〜15:00）は水が使えませんので、必要な水は前の日までに用意しておいてください。工事の時間が変わる場合は、エレベーターの前にはり紙でお知らせします。

管理事務所`, qs: [
            Q('住んでいる人は何をしなければなりませんか。', ['9日までに水を用意しておく', '10日に管理事務所へ行く', '工事の時間を管理事務所に知らせる', '15時までマンションの外にいる'], `"必要な水は前の日までに用意しておいてください": have water ready by the day before (the 9th).`),
          ] },
          { kind: 'reading', part: 'reading', passage: `最近、駅や電車の中で、本を読んでいる人をあまり見なくなった。多くの人がスマートフォンを見ている。私も以前はそうだった。しかし、あるとき、通勤の一時間を何に使っているのか考えてみた。ニュースを読んでいるつもりでも、実際は同じような情報を何度も見ているだけだった。そこで、毎朝電車では紙の本を読むことにした。最初は退屈だと感じたが、一か月で四冊読み終わった。今では通勤時間が一日でいちばん楽しみな時間になっている。`, qs: [
            Q('筆者はどうして紙の本を読むことにしましたか。', ['スマートフォンで同じ情報ばかり見ていると気づいたから', '電車でスマートフォンが使えないから', '本のほうが安いから', '友人にすすめられたから'], `"実際は同じような情報を何度も見ているだけだった. そこで…": the writer realised they kept reading the same information.`),
            Q('筆者は今、通勤時間をどう感じていますか。', ['一日でいちばん楽しみな時間だ', '退屈な時間だ', '疲れる時間だ', '短すぎる時間だ'], `It felt boring at first, but now it is "一日でいちばん楽しみな時間".`),
          ] },
          { kind: 'info', part: 'reading', passage: `市民センター　春の料理教室

A　和食の基本　　　毎週月曜　10:00〜12:00　4回　6,000円
B　パン作り　　　　毎週水曜　18:30〜20:30　4回　8,000円
C　子どもと作るおやつ　第2・第4土曜　10:00〜11:30　2回　3,000円（親子で）
D　男性のための料理　毎週金曜　19:00〜21:00　4回　7,000円

※申し込みは3月20日まで`, qs: [
            Q('会社員の林さん（女性）は平日18時まで働いています。8,000円以内で、平日の夜の教室に参加したいです。どれがいいですか。', ['B　パン作り', 'A　和食の基本', 'C　子どもと作るおやつ', 'D　男性のための料理'], `A is on a weekday morning, C is on Saturdays, and D is for men. B is on Wednesday evenings and costs 8,000 yen, which is within budget.`),
          ] },
        ],
      },
      {
        id: 'listen', name: 'Listening', jp: '聴解',
        groups: [
          { kind: 'task', part: 'listen', qs: [
            LQ('会社で女の人と男の人が話しています。男の人はこの後何をしますか。', `
              F: 田中さん、明日の出張の新幹線、予約してくれた？
              M: はい、10時の新幹線を予約しました。
              F: ありがとう。あ、でも会議が1時からに変わったから、もう少し早いほうがいいな。
              M: じゃあ、8時のに変更します。
              F: お願い。ホテルは私が自分で予約するから。
            `, '男の人はこの後何をしますか。', ['新幹線の予約を変える', 'ホテルを予約する', '会議の時間を変える', '10時の新幹線に乗る'], `The meeting moved earlier, so he will change the booking to the 8:00 train. She books the hotel herself.`),
            LQ('大学で男の学生と女の学生が話しています。女の学生はレポートをどうしますか。', `
              M: レポート、もう出した？
              F: まだ。明日出そうと思って。
              M: え、締め切り、今日の5時だよ。メールで出してもいいって先生が言ってたよ。
              F: 本当？じゃあ、図書館で書き終わったらすぐメールで送る。
            `, '女の学生はレポートをどうしますか。', ['今日メールで出す', '明日先生に渡す', '明日メールで出す', '今日先生に渡す'], `The deadline is 5:00 today and email is allowed, so she'll email it as soon as she finishes.`),
          ] },
          { kind: 'point', part: 'listen', qs: [
            LQ('女の人と男の人が話しています。男の人はどうして自転車で通勤していますか。', `
              F: 最近、自転車で会社に来ているんですね。健康のためですか。
              M: 健康のためってよく言われるんですけど、実は朝の電車が込みすぎていて、それがいやなんです。
              F: なるほど。
            `, '男の人はどうして自転車で通勤していますか。', ['電車が込んでいるのがいやだから', '健康のためだから', '電車代が高いから', '会社が近いから'], `People assume it's for his health, but really he hates the crowded morning trains.`),
          ] },
          { kind: 'summary', part: 'listen', qs: [
            LQ('ラジオで男の人が話しています。', `
              M: 最近、朝ご飯を食べない若い人が増えています。しかし、朝ご飯を食べないと、午前中、頭がよく働きません。忙しい朝でも、バナナやヨーグルトなど、簡単なものでいいので、何か食べるようにしましょう。
            `, '男の人がいちばん言いたいことは何ですか。', ['簡単なものでも朝ご飯を食べたほうがいい', '若い人は忙しい', '朝ご飯にはバナナがいちばんいい', '午前中は頭が働かない'], `The point is the last sentence: eat something for breakfast, even something simple.`),
          ] },
          { kind: 'utterance', part: 'listen', qs: [
            LQ('友だちの家で、帰る時間になりました。何と言いますか。', '', '', ['そろそろ失礼します。', 'どうぞお上がりください。', 'いってらっしゃい。'], `そろそろ失礼します: "I should be going." お上がりください is what a host says to invite you in.`),
          ] },
          { kind: 'quick', part: 'listen', qs: [
            LQ('', 'M: この資料、明日までに見ておいてもらえる？', '', ['はい、わかりました。', 'いいえ、見ておきました。', 'はい、見てもらいます。'], `"Could you look over this by tomorrow?" "Yes, of course."`),
            LQ('', 'F: 昨日は遅くまで手伝ってくれて、ありがとう。', '', ['いえ、お役に立ててよかったです。', 'いえ、また手伝ってください。', 'はい、手伝ってもらいました。'], `A modest reply to thanks: "I'm glad I could help."`),
          ] },
        ],
      },
    ],
  };

  // ================================================================ N2
  const N2 = {
    id: 'N2', level: 'N2', name: 'Upper Intermediate', pass: 90, parts: PARTS_UPPER,
    blurb: 'About 1,000 kanji and 6,000 words. Newspapers, business emails and natural-speed conversation.',
    sections: [
      {
        id: 'lang', name: 'Language Knowledge (Vocabulary, Grammar) and Reading', jp: '言語知識（文字・語彙・文法）・読解', minutes: 35,
        groups: [
          { kind: 'kanji', part: 'lang', qs: [
            Q('彼は{慎重}に言葉を選んだ。', ['しんちょう', 'しんじゅう', 'ちんちょう', 'しんちょ'], `慎重 is しんちょう (careful).`),
            Q('会社の経営が{傾いて}いる。', ['かたむいて', 'かたぶいて', 'かたまいて', 'かたよって'], `傾く (かたむく) means "lean" or "decline". 偏る (かたよる) is "be biased".`),
            Q('新しい制度の{導入}が決まった。', ['どうにゅう', 'どうにゅ', 'とうにゅう', 'どうじゅう'], `導入 is どうにゅう (introduction of a system).`),
          ] },
          { kind: 'write', part: 'lang', qs: [
            Q('予定を{へんこう}することになった。', ['変更', '返更', '変交', '編更'], `へんこう (change) is 変更.`),
          ] },
          { kind: 'form', part: 'lang', qs: [
            Q('（　）責任な発言はやめてください。', ['無', '不', '非', '未'], `無責任 (むせきにん): irresponsible.`),
          ] },
          { kind: 'context', part: 'lang', qs: [
            Q('長い間準備してきた計画が、ようやく（　）した。', ['実現', '実行', '現実', '発生'], `A plan "comes true": 計画が実現する. 実行 needs を (計画を実行する).`),
            Q('疲れているときは無理をせず、（　）休んだほうがいい。', ['ゆっくり', 'さっぱり', 'はっきり', 'うっかり'], `ゆっくり休む: rest properly, take it easy.`),
          ] },
          { kind: 'paraphrase', part: 'lang', qs: [
            Q('会議は{ただちに}中止された。', ['すぐに', '結局', '一時的に', '静かに'], `ただちに means "immediately".`),
            Q('この店の料理は{ありふれている}。', ['どこにでもある', 'とても珍しい', '値段が高い', '量が多い'], `ありふれた means common or ordinary, found everywhere.`),
          ] },
          { kind: 'usage', part: 'lang', qs: [
            Q('手間', ['手作りの料理は手間がかかるが、おいしい。', '毎日手間をして会社に行く。', 'この箱は手間なので持てない。', '手間が痛くて字が書けない。'], `手間 is the time and trouble something takes: 手間がかかる.`),
          ] },
          { kind: 'grammar', part: 'lang', qs: [
            Q('約束した以上、最後まで（　）。', ['やらなければならない', 'やるわけがない', 'やりかねない', 'やるものか'], `〜以上: "since…, then…". "Since I promised, I have to see it through."`),
            Q('社長の許可（　）、この部屋には入れません。', ['なしには', 'ばかりか', 'に際して', 'に沿って'], `なしには: "without". "You can't enter without the president's permission."`),
            Q('この店は値段が安い（　）、味もいい。', ['うえに', 'わりに', 'くせに', 'ものの'], `うえに adds a second good point: "cheap, and tasty too". The も in 味も shows it's an addition.`),
            Q('子どもに（　）、この本は難しすぎる。', ['とって', 'ついて', '対して', 'よって'], `にとって: "for (from the point of view of) children".`),
            Q('彼女は疲れている（　）、一日中働き続けた。', ['にもかかわらず', 'おかげで', 'ばかりに', 'からには'], `にもかかわらず: "despite being tired".`),
            Q('結果がどう（　）、全力を尽くすつもりだ。', ['であれ', 'であると', 'だとすれば', 'だったら'], `どうであれ: "whatever the result".`),
          ] },
          { kind: 'star', part: 'lang', qs: [
            STAR('彼は忙しい', ['にも', 'かかわらず', '私の', '引っ越しを'], 2, '手伝ってくれた。', `彼は忙しいにもかかわらず私の引っ越しを手伝ってくれた: "Despite being busy, he helped me move."`),
            STAR('この映画は', ['子ども', 'から', '大人', 'まで'], 1, '楽しめる。', `この映画は子どもから大人まで楽しめる: "Everyone from children to adults can enjoy this film."`),
          ] },
          { kind: 'reading', part: 'reading', passage: `件名：打ち合わせ日程変更のお願い

株式会社ミナト　営業部　佐藤様

いつもお世話になっております。北山商事の木村です。
来週15日（水）14時からお約束しておりました打ち合わせですが、弊社の都合により、日程を変更させていただけないでしょうか。
大変勝手ながら、16日（木）または17日（金）の午後で、ご都合のよい時間をお知らせいただけますと幸いです。
ご迷惑をおかけし、申し訳ございません。どうぞよろしくお願いいたします。`, qs: [
            Q('このメールで木村さんがいちばん伝えたいことは何か。', ['打ち合わせの日を変えてほしい', '打ち合わせを中止したい', '15日の時間を午後にしたい', '佐藤さんの会社に行けなくなった'], `"日程を変更させていただけないでしょうか": Kimura is asking to move the meeting to another day.`),
            Q('佐藤さんはこの後何をすればいいか。', ['16日か17日の午後で都合のいい時間を知らせる', '15日の14時に北山商事へ行く', '新しい日程を木村さんの上司に相談する', '次の週の予定をすべて送る'], `Sato is asked to reply with a convenient time on the afternoon of the 16th or 17th.`),
          ] },
          { kind: 'reading', part: 'reading', passage: `「失敗は成功のもと」とよく言われる。しかし、失敗さえすれば成功に近づけるわけではない。大切なのは、なぜうまくいかなかったのかを冷静に分析し、次に生かすことだ。同じ失敗を繰り返している人は、失敗から学んでいるのではなく、ただ失敗を経験しているだけにすぎない。失敗を恐れて何もしないのはもちろん問題だが、失敗した後の振り返りこそが、人を成長させるのである。`, qs: [
            Q('筆者の考えに合うものはどれか。', ['失敗した理由を考えて次に生かすことが大切だ', '失敗を多く経験すれば必ず成功できる', '失敗を恐れて挑戦しないほうが安全だ', '同じ失敗を繰り返すことで人は成長する'], `"大切なのは、なぜうまくいかなかったのかを冷静に分析し、次に生かすことだ."`),
            Q('「ただ失敗を経験しているだけ」とはどういう意味か。', ['失敗から何も学んでいない', '失敗を一度しかしていない', '失敗を人に話していない', '失敗を楽しんでいる'], `It contrasts with "失敗から学んでいる": they go through failure without learning from it.`),
          ] },
        ],
      },
      {
        id: 'listen', name: 'Listening', jp: '聴解',
        groups: [
          { kind: 'task', part: 'listen', qs: [
            LQ('会社で男の人と女の人が話しています。女の人はこの後まず何をしなければなりませんか。', `
              M: 来月の説明会の件だけど、会場はもう押さえた？
              F: はい、先週予約しました。あとは案内状を送るだけです。
              M: その前に、参加者の名簿をもう一度確認してくれる？先方から変更があったみたいなんだ。
              F: わかりました。確認が済み次第、案内状を発送します。
            `, '女の人はこの後まず何をしなければなりませんか。', ['参加者の名簿を確認する', '会場を予約する', '案内状を送る', '先方に電話する'], `The venue is booked. Before sending invitations, she must check the participant list again.`),
          ] },
          { kind: 'point', part: 'listen', qs: [
            LQ('女の人と男の人が話しています。男の人はどうして引っ越しをやめましたか。', `
              F: 引っ越すって言ってなかった？
              M: そうなんだけど、やめたんだ。
              F: 新しい部屋、家賃が高かったの？
              M: いや、家賃は今と同じくらいだったんだけど、会社が来年移転することになってね。今の部屋のほうが新しい会社に近いんだ。
              F: なるほどね。
            `, '男の人はどうして引っ越しをやめましたか。', ['会社が移転して、今の部屋のほうが近くなるから', '新しい部屋の家賃が高かったから', '今の部屋が気に入っているから', '引っ越しの費用が足りないから'], `The rent was about the same; the reason is that his company is moving closer to his current flat.`),
            LQ('ラジオでアナウンサーが話しています。', `
              F: 今日は一日晴れて気温が上がりますが、夕方から天気が急に変わり、所によって激しい雨が降るおそれがあります。お出かけの際は傘をお持ちください。
            `, 'アナウンサーは何に気をつけるように言っていますか。', ['夕方からの激しい雨', '一日中続く雨', '朝の低い気温', '昼間の強い風'], `"夕方から…激しい雨が降るおそれがあります": heavy rain is possible from the evening.`),
          ] },
          { kind: 'summary', part: 'listen', qs: [
            LQ('講演会で男の人が話しています。', `
              M: 私たちは「時間がない」とよく言います。しかし、本当に時間がないのでしょうか。一日の行動を記録してみると、スマートフォンを見ている時間が思った以上に長いことに気づきます。時間がないのではなく、時間の使い方を自分で選んでいないだけなのです。
            `, '男の人がいちばん言いたいことは何ですか。', ['時間の使い方を意識して選ぶべきだ', 'スマートフォンは使わないほうがいい', '一日の行動を毎日記録するべきだ', '現代人は本当に時間がない'], `The conclusion: it's not that we lack time; we don't consciously choose how we use it.`),
          ] },
          { kind: 'quick', part: 'listen', qs: [
            LQ('', 'M: 例の件、どうなった？', '', ['まだ先方から返事がないんです。', '例えば、こういうことです。', 'はい、どういたしまして。'], `例の件 is "that matter (we both know about)". He's asking for an update.`),
            LQ('', 'F: せっかく来ていただいたのに、あいにく部長は外出しておりまして。', '', ['そうですか。では、また改めて伺います。', 'いいえ、外出してください。', 'はい、部長に来ていただきました。'], `The manager is out, so you politely say you'll come back another time.`),
          ] },
        ],
      },
    ],
  };

  // ================================================================ N1
  const N1 = {
    id: 'N1', level: 'N1', name: 'Advanced', pass: 100, parts: PARTS_UPPER,
    blurb: 'The highest level: about 2,000 kanji and 10,000 words. Editorials, essays, lectures and fast speech.',
    sections: [
      {
        id: 'lang', name: 'Language Knowledge (Vocabulary, Grammar) and Reading', jp: '言語知識（文字・語彙・文法）・読解', minutes: 40,
        groups: [
          { kind: 'kanji', part: 'lang', qs: [
            Q('彼の指摘はいつも{的確}だ。', ['てきかく', 'まとかく', 'てっかく', 'てきたし'], `的確 is てきかく (precise, to the point).`),
            Q('長年の夢をついに{遂げた}。', ['とげた', 'ついげた', 'すいげた', 'とうげた'], `遂げる (とげる): accomplish. 遂 is すい in compounds like 遂行.`),
            Q('事態の{収拾}に追われる。', ['しゅうしゅう', 'しゅうじゅう', 'しゅうひろ', 'しゅしゅう'], `収拾 is しゅうしゅう (bringing a situation under control).`),
          ] },
          { kind: 'context', part: 'lang', qs: [
            Q('彼女はどんな困難にも（　）せず、研究を続けた。', ['屈', '慢', '怠', '迫'], `困難に屈する: give in to difficulties. 屈せず: without giving in.`),
            Q('予算の都合で、計画の一部を（　）せざるを得なかった。', ['断念', '放置', '撤去', '退治'], `断念する: give up (a plan).`),
            Q('彼の一言が、会議の雰囲気を（　）変えた。', ['がらりと', 'ぐったりと', 'ひっそりと', 'うっとりと'], `がらりと変わる: change completely, all at once.`),
          ] },
          { kind: 'paraphrase', part: 'lang', qs: [
            Q('彼の予想は{ことごとく}外れた。', ['すべて', 'ときどき', 'ほとんど', 'わずかに'], `ことごとく means "every single one".`),
            Q('その意見には{いささか}疑問がある。', ['少し', '大いに', 'まったく', 'ずっと'], `いささか means "a little, somewhat" (formal).`),
          ] },
          { kind: 'usage', part: 'lang', qs: [
            Q('打ち切る', ['視聴率が低かったため、番組は半年で打ち切られた。', '料理のために野菜を細かく打ち切った。', '長い髪を美容院で打ち切ってもらった。', '彼との約束を時間通りに打ち切った。'], `打ち切る means "cut short, discontinue" (a programme, talks, a search). It isn't used for cutting things physically.`),
          ] },
          { kind: 'grammar', part: 'lang', qs: [
            Q('試験に落ちたからといって、そんなに落ち込む（　）。', ['ことはない', 'に違いない', 'わけにはいかない', 'に越したことはない'], `ことはない: "there's no need to". "Just because you failed doesn't mean you need to be so down."`),
            Q('一流の料理人（　）、素材選びには決して妥協しない。', ['ともなると', 'ながらも', 'なりに', 'とばかりに'], `ともなると: "once someone is (at that level)".`),
            Q('彼は合格の知らせを聞く（　）、家族に電話した。', ['なり', 'ばかりか', 'からには', 'ものなら'], `Dictionary form + なり: "as soon as".`),
            Q('社員の反対を（　）、社長は計画を強行した。', ['よそに', 'もとに', 'おいて', 'かねて'], `をよそに: "ignoring (others' feelings or objections)".`),
            Q('あの店のケーキはおいしい（　）、見た目も美しい。', ['のみならず', 'ばかりに', 'ものの', 'ゆえに'], `のみならず: "not only… but also" (formal).`),
            Q('彼の失礼な態度には、怒りを覚え（　）。', ['ずにはいられなかった', 'るに足りなかった', 'ても差し支えなかった', 'るまでもなかった'], `ずにはいられない: "couldn't help (feeling angry)".`),
          ] },
          { kind: 'star', part: 'lang', qs: [
            STAR('', ['彼の', '粘り強い', '協力', 'なくしては'], 2, '、このプロジェクトは成功しなかっただろう。', `彼の粘り強い協力なくしては: "Without his tireless cooperation, the project would not have succeeded."`),
            STAR('試験', ['が', '終わる', 'まで', 'は'], 1, '、少しも気が抜けない。', `試験が終わるまでは、少しも気が抜けない: "Until the exam is over, I can't relax at all."`),
          ] },
          { kind: 'reading', part: 'reading', passage: `便利さを追い求めることは、必ずしも豊かさにつながるわけではない。かつて手紙を書くときには、相手の顔を思い浮かべながら言葉を選び、返事を待つ時間さえも楽しみの一つであった。即座にメッセージが届く今日、私たちは待つことに耐えられなくなりつつある。効率が上がった分、生まれた時間で何をしているのかと問われれば、答えに窮する人も少なくないだろう。便利さそのものを否定するつもりはない。ただ、それによって失われたものに目を向ける余裕だけは、持ち続けたいものである。`, qs: [
            Q('筆者の主張に最も近いものはどれか。', ['便利さによって失ったものにも目を向けるべきだ', '便利な道具は使うべきではない', '手紙のほうがメッセージより優れている', '効率を上げれば時間に余裕ができる'], `The writer doesn't reject convenience ("否定するつもりはない") but wants to keep noticing what it has cost us.`),
            Q('「答えに窮する」とはどういう意味か。', ['うまく答えられない', 'すぐに答えられる', '答えを拒否する', '答えを間違える'], `窮する means "be at a loss"; 答えに窮する: be unable to answer.`),
          ] },
          { kind: 'integrated', part: 'reading', passage: `A
在宅勤務は、通勤時間がなくなるため、育児や介護と仕事を両立しやすくなる。また、自分のペースで集中できるため、生産性が上がる人も多い。

B
在宅勤務では、同僚との何気ない会話が減り、新しいアイデアが生まれにくい。また、仕事と私生活の境目があいまいになり、かえって長時間働いてしまう人もいる。`, qs: [
            Q('AとBは在宅勤務についてどのように述べているか。', ['Aは利点を、Bは問題点を述べている', 'AもBも利点だけを述べている', 'AもBも問題点だけを述べている', 'Aは問題点を、Bは利点を述べている'], `A lists benefits (time, balance, focus); B lists drawbacks (fewer chats, blurred boundaries).`),
            Q('Bが挙げている問題点はどれか。', ['働く時間がかえって長くなることがある', '通勤に時間がかかる', '育児と両立しにくい', '自分のペースで働けない'], `"かえって長時間働いてしまう人もいる": some people end up working longer hours.`),
          ] },
        ],
      },
      {
        id: 'listen', name: 'Listening', jp: '聴解',
        groups: [
          { kind: 'task', part: 'listen', qs: [
            LQ('大学で女の学生と先生が話しています。女の学生はこの後まず何をしますか。', `
              F: 先生、卒業論文の題目なんですが、このままでよろしいでしょうか。
              M: うーん、テーマ自体は面白いけど、範囲が広すぎるね。このままだと期限までにまとまらないと思うよ。
              F: では、対象を絞ったほうがいいでしょうか。
              M: そうだね。まず先行研究をいくつか読んで、何がまだ明らかになっていないのかを整理してみたら？題目はそれから考え直しても遅くないから。
              F: わかりました。そうします。
            `, '女の学生はこの後まず何をしますか。', ['先行研究を読んで整理する', '題目をすぐに変える', '論文を書き始める', '対象を一つに決める'], `"まず先行研究をいくつか読んで…整理してみたら？ 題目はそれから": first read existing research; the title comes later.`),
          ] },
          { kind: 'point', part: 'listen', qs: [
            LQ('会社で男の人と女の人が話しています。女の人は新しい企画の何が問題だと言っていますか。', `
              M: 新しい企画書、読んでくれた？費用の面はかなり抑えたつもりなんだけど。
              F: ええ、費用は問題ないと思います。デザインも斬新でいいですね。ただ、発売時期が年末だと、他社の新製品と重なってしまうんじゃないでしょうか。
              M: ああ、そこは考えてなかったな。
            `, '女の人は新しい企画の何が問題だと言っていますか。', ['発売時期が他社と重なること', '費用がかかりすぎること', 'デザインが古いこと', '企画書が長すぎること'], `She's happy with the cost and design. Her concern (ただ…) is the launch clashing with competitors' products.`),
          ] },
          { kind: 'summary', part: 'listen', qs: [
            LQ('テレビで専門家が話しています。', `
              M: 睡眠時間を削って勉強や仕事をする人が少なくありません。しかし、研究によれば、睡眠中に脳はその日覚えた情報を整理し、記憶として定着させていることがわかっています。つまり、睡眠を削ることは、せっかく学んだことを自ら手放しているのと同じなのです。
            `, '専門家がいちばん言いたいことは何ですか。', ['学んだことを身につけるには十分な睡眠が必要だ', '睡眠時間は短いほうが効率がいい', '夜は勉強しないほうがいい', '脳は睡眠中に休んでいる'], `つまり introduces the point: cutting sleep throws away what you've learned.`),
          ] },
          { kind: 'quick', part: 'listen', qs: [
            LQ('', 'M: このたびは、とんだご迷惑をおかけしまして。', '', ['いえいえ、どうかお気になさらないでください。', 'はい、迷惑をおかけしました。', 'それはご迷惑でしたね。'], `He's apologising for the trouble; you reassure him not to worry.`),
            LQ('', 'F: 部長、例の資料、目を通していただけましたか。', '', ['ああ、ざっとだけど見たよ。よくまとまっていたね。', 'いや、目が痛くてね。', 'うん、資料を通しておいたよ。'], `目を通す means "look over". The manager replies that he has skimmed it.`),
            LQ('', 'M: 山田さん、今度の件、引き受けてもらえないかな。', '', ['私でよろしければ、ぜひ。', 'はい、引き受けてもらいます。', 'いいえ、引き受けてください。'], `He's asking you to take on a task. "If I'll do, I'd be glad to."`),
          ] },
        ],
      },
    ],
  };

  const LEVELS = [N5, N4, N3, N2, N1];
  const byId = Object.fromEntries(LEVELS.map((l) => [l.id, l]));

  // Number every question and give it a stable id, e.g. "N3-grammar-12".
  LEVELS.forEach((lv) => {
    let n = 0;
    lv.sections.forEach((sec) => sec.groups.forEach((g) => {
      g.info = KINDS[g.kind];
      g.qs.forEach((q) => { n++; q.n = n; q.id = `${lv.id}-${sec.id}-${n}`; q.kind = g.kind; q.part = g.part; q.group = g; q.section = sec; q.spoken = SPOKEN_OPTIONS.includes(g.kind); });
    }));
    lv.count = n;
  });
  const questions = (lv) => lv.sections.flatMap((s) => s.groups.flatMap((g) => g.qs));

  /** Options in the order to show them for one sitting. `rand` returns 0 ≤ x < 1. Returns { options, answer } where answer is the index of the right one. */
  function arrange(q, rand = Math.random) {
    const idx = q.o.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    const right = q.star ? q.at : 0;
    return { order: idx, answer: idx.indexOf(right) };
  }

  /**
   * Score a sitting. `answers` maps question id → the original option index chosen (or undefined).
   * Each scoring section is scaled to its real maximum, so the result reads like a real score report.
   * This is an estimate: the real test uses statistical scaling across many more questions.
   */
  function score(lv, answers) {
    const qs = questions(lv);
    const right = (q) => answers[q.id] !== undefined && answers[q.id] === (q.star ? q.at : 0);
    const parts = lv.parts.map((p) => {
      const mine = qs.filter((q) => (lv.parts.length === 2 && q.part === 'reading' ? 'lang' : q.part) === p.id);
      const correct = mine.filter(right).length;
      const points = mine.length ? Math.round((correct / mine.length) * p.max) : 0;
      return { ...p, correct, total: mine.length, points, ok: points >= p.min };
    });
    const total = parts.reduce((a, p) => a + p.points, 0);
    const kinds = {};
    qs.forEach((q) => { const k = (kinds[q.kind] = kinds[q.kind] || { kind: q.kind, name: KINDS[q.kind].name, correct: 0, total: 0 }); k.total++; if (right(q)) k.correct++; });
    return {
      parts, total, max: 180, pass: lv.pass,
      passed: total >= lv.pass && parts.every((p) => p.ok),
      correct: qs.filter(right).length, count: qs.length,
      kinds: Object.values(kinds), right,
    };
  }

  NN.exams = { LEVELS, byId, KINDS, SPOKEN_OPTIONS, questions, arrange, score };
})(typeof window !== 'undefined' ? window : globalThis);
