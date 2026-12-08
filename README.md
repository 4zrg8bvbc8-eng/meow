# Ekigo えきご

An original Japanese course that teaches you to **read, speak and write**. It runs as a phone app on Android and iPhone, and on the web. Units are drawn as **train lines** and lessons as **stations**. Kuro, the station-master cat, rides along with you.

When you start, you pick **what Ekigo should prepare you for**: a trip to Japan, or one of the JLPT levels from N5 to N1. Your path then shows only the lines that goal needs, and ends at that level's mock exam. You can take any mock exam whenever you like, and change your goal at any time without losing progress.

The app speaks **ten languages**: English, 简体中文, 繁體中文, 한국어, Español, Français, Deutsch, Português, Tiếng Việt and Bahasa Indonesia. The whole interface and all course explanations are translated; the Japanese stays Japanese. See [App languages](#app-languages).

> Publishing it to Google Play or the App Store? Start with **[PUBLISHING.md](PUBLISHING.md)**.

## The course

**Three tabs:** **Learn** (your route map, with the next station always one tap away), **Practice** (reviews, saved-for-later work and the mock exams) and **Me** (stamps, the grammar handbook, stories, charts and settings).

**Goals:**

| Goal | Path |
| --- | --- |
| Travel in Japan | 11 lines: kana, greetings, self-intro, numbers, time, food, town, where-is-it, journey and health (signs, menus, paying, directions, the pharmacy) |
| JLPT N5 | Every N5 line, then the N5 mock exam |
| JLPT N4 · N3 · N2 · N1 | Every line up to and including that level, then its mock exam |

There are 31 lines and 157 stations, grouped into five **stages** that follow the levels of the Japanese-Language Proficiency Test (JLPT), from N5 (beginner) to N1 (advanced). Each stage ends with a **mock exam** for that level.

| Stage | Lines | What it covers |
| --- | --- | --- |
| **N5 Beginner 入門** | 19 lines, 107 stations | Both kana scripts and 80 kanji; introduce yourself, shop, order food, ask for directions, talk about your day, plans and wishes, make requests, text a friend casually |
| **N4 Elementary 初級** | Can-Do · Giving · Reasons | Plain form, the potential form, experience (〜たことがある), giving and receiving, favours, opinions, rules (must / may), conditionals (たら, と, ば) |
| **N3 Intermediate 中級** | Passive · Plans · Keigo | Passive and causative, ておく / てしまう / ところ, ために / ように, seems and looks like, respectful and humble language |
| **N2 Upper Intermediate 中上級** | Opinion · Formal Writing · News | Stating a view, cause and effect, formal notices and emails, obligation (〜ざるを得ない), report language, 〜にもかかわらず, ものの, 〜次第 (as soon as); a news report |
| **N1 Advanced 上級** | Nuance · Essay · Literature | Strong feelings, formal announcements, building an argument, literary written style, body idioms and four-character idioms; a short story |

Each later stage opens when you finish the stage before it, **or when you pass the previous stage's mock exam**, so learners who already know some Japanese can test their way forward.

**Mock exams:** one original JLPT-style exam per level, with the same sections and question types as the real test: Language Knowledge (kanji reading, orthography, word formation, context, paraphrase, usage, grammar form, sentence assembly with ★, text grammar), Reading (short, medium and long passages, integrated comprehension, information retrieval) and Listening (task-based, key points, summary, utterance expressions and quick response), read aloud by the device's Japanese voice. Take one in **exam mode** (timed sections, audio plays once) or **practice mode** (no timer, replay audio, show the transcript). The result shows an estimated scaled score per section and whether it would pass, using the real pass marks and section minimums, followed by a review of every question with explanations.

The mock exams are shorter than the real test (27–33 questions rather than about 100) and the score is an estimate, not a prediction of your real result. The N4–N1 stages teach the core grammar and a sample of the words and kanji for each level, not the full lists the real exam expects. Ekigo is not connected with the Japan Foundation or JEES, who run the JLPT, and the questions are original, not official test material.

**N5 lines:**

| Line | Content |
| --- | --- |
| Hiragana · Katakana | All characters, voiced forms, combos, small っ and long vowels, loanwords |
| Greetings · Self-intro | Set phrases, jobs, nationality, "Meet Yuki" story |
| Numbers · Time | Counting, prices, clock times, days and dates |
| Food · Town · Where is it | Ordering, shopping, directions, location words, two stories |
| Kanji | 80 kanji in 11 lessons, each with a key word and readings |
| Adjectives · Verbs · Family | い/な adjectives, ます verbs in past and negative, family words |
| Wishes · Requests · Health | 〜たい, invitations, the て-form, 〜てください, at the doctor |
| Seasons · Journey · Friends | Weather, travel, casual speech; "A trip to Kyoto", "Texting a friend" |

Each station has three skills:

- **読 Read** (the core): new-item cards, grammar notes, multiple choice, listening, matching, typing (romaji or kana, with lenient spelling), sentence building, and short illustrated stories with comprehension questions.
- **話 Speak** (optional): say each phrase and get a pronunciation match from the device's speech recogniser. Where recognition isn't available, you can record yourself and compare.
- **書 Write** (optional): trace, then write from memory, every kana and kanji with stroke-order checking. Sentence stations practise writing full sentences.

**Skip anything.** Speaking and writing can be switched off entirely, or skipped per station. Skipped work waits under **Saved for later** on the home screen and in Practice. You can skip whole stations too, or **test out** of a line you already know.

**Remembering:** every item goes into a Leitner-box review system (1 day → 3 days → 1 week → 2 weeks → 5 weeks → 3 months). Mistakes send an item back to the start.

**Also included:**

- days-in-a-row count, a daily train goal (Local → Shinkansen, measured in km travelled) and a weekly chart
- a stamp book of station stamps
- a grammar handbook and a stories library
- kana and kanji charts with tap-to-trace
- furigana and romaji toggles
- daily reminder notifications (in the phone app)
- dark mode
- backup and restore
- full offline use
- **accounts** with sync between devices, required once you run the accounts server: "Get Started" leads to *Continue with Google*, *Continue with Apple* or email sign-up (username with no spaces, a live password-strength bar and a simple rule: one lowercase letter, one uppercase letter, one number and one special character, email verification), then the setup questions. Password reset, data export and in-app account deletion included. Emails, usernames, password hashes and progress are encrypted on the server. See [SECURITY.md](SECURITY.md) and [server/README.md](server/README.md).

## Project layout

```
www/                  The app itself (plain HTML/CSS/JS, no build step)
  js/course.js        All course content (stages, lines, lessons, words, sentences, stories, grammar)
  js/exams.js         The N5–N1 mock exams: questions, explanations and scoring
  js/exam-ui.js       Mock-exam screens: timer, listening, question map, results and review
  js/exercises.js     Exercise generators and answer checking
  js/app.js           Screens, goals, progress, sessions
  js/i18n.js          App languages: t() lookups, language detection and the picker list
  lang/*.js           One translation pack per language, loaded only when chosen (generated)
  js/writing.js       Handwriting pad and stroke judging
  js/speech.js        Text-to-speech and speech recognition (native plugins or Web Speech)
  js/platform.js      Phone features: storage, haptics, notifications, status bar
  js/legal.js         Privacy Policy, Terms, storage notice, credits
  js/account.js       Account screens, sign-in gate, password-strength bar, progress sync
  js/social.js        Continue with Google / Apple (native plugin on phones, popup on the web)
  js/rules.js         Username, email and password rules (shared with the server)
  js/api.js, sync.js  Accounts-server client and the progress merge
  js/config.js        ← your publisher details and accounts-server address (fill in before publishing)
  vendor/zxcvbn/      Password-strength estimator (zxcvbn-ts, MIT; loaded only on password screens)
  data/strokes.js     Stroke-order data (generated from KanjiVG)
  fonts/              Subset Zen Maru Gothic and Klee One (bundled, so no font requests)
  privacy.html, terms.html   Standalone legal pages for store listings
  delete-account.html Web page for deleting an account (Google Play asks for one)
  oauth-callback.html Return page for Google sign-in on the web
preview/demo.js       Pretend accounts server for the web preview only (never in app builds; see tools/build-preview.js)
server/               Optional accounts server (Node.js 24 + SQLite, Docker-ready)
android/, ios/        Native projects (Capacitor)
assets/               Icon and splash sources
i18n/<lang>/           Translation sources: ui.json, msg.json (server messages), content.json (course text)
tools/                Scripts that regenerate strokes, fonts, icons and language packs
tests/                Unit tests
```

## Run it

**In a browser:** open `www/index.html`, or run `npm run serve` and visit http://localhost:8080. Serving it over http also enables offline install.

**On your phone:** see [PUBLISHING.md](PUBLISHING.md). In short:

- **Android:** every push to GitHub builds an installable APK in the Actions tab. To build it yourself, run `npm install`, then `npm run android` to open it in Android Studio.
- **iPhone:** needs a Mac with Xcode. Run `npm install`, then `npm run ios`.

The Capacitor CLI needs Node.js 24 or newer.

## Develop

```sh
npm install
npm test                 # course integrity, exercises, kana, SRS, speech scoring, legal pages, account rules, sync merge
cd server && npm install && npm test   # accounts server security tests
npm run sync             # copy www/ into the native projects after any change
```

Regenerating the derived files is only needed when the content changes:

- `npm run build:strokes` refetches stroke data for every kana and kanji used in the course.
- `npm run build:fonts` re-subsets the fonts to the characters in use. First download the TTFs into `tools/fonts-src/`: ZenMaruGothic-Medium, -Bold and -Black, and KleeOne-SemiBold, from Google Fonts.
- `npm run build:assets` re-renders the icon and splash and regenerates every native size.

Content is written in a compact format in `js/course.js`:

```js
L('At the café', S(`
  コーヒー を ください = Coffee, please ; Please give me coffee
  水|みず を ください = Water, please
`), { grammar: G('〜をください', 'Use を ください to ask for something.', [['水をください。', 'Water, please.']]) })
```

Romaji, furigana, distractors and all exercises are generated from that.

## App languages

Choose the language on the first screen, or later under **Me → Settings → App Language**. Ekigo starts in the phone's or browser's language when it's one of the ten. The choice stays on the device; it isn't synced.

Every interface string, server message, goal, lesson title, grammar note, word meaning, story question and mock-exam explanation is translated. English text is the key, so a string with no translation simply shows in English. **What stays in English:** the legal pages (Privacy Policy, Terms), the accounts server's emails, and the password tips from the zxcvbn strength meter.

**Please read before publishing:** the nine translations were written by an AI model, not by professional translators, and have not been checked by native speakers. They are meant to be a solid draft. Have each one reviewed by a fluent speaker who also knows some Japanese, especially the grammar notes and exam explanations, before you advertise that language in a store listing. The Traditional Chinese uses Taiwan wording (帳號, 設定, 公車).

**Changing or adding translations:**

```sh
node tools/i18n.js extract                         # collect every English string into i18n/source.json
node tools/i18n.js missing fr 20                   # show up to 20 strings French still lacks
node tools/i18n.js dump fr content fr-todo.txt     # untranslated strings as numbered lines: "12<TAB>English"
#   … write fr-done.txt with lines "12 Traduction" …
node tools/i18n.js merge fr content fr-todo.txt fr-done.txt
node tools/i18n.js build                           # check placeholders, write www/lang/fr.js
npm test
```

You can also edit `i18n/<lang>/*.json` directly: each file maps the English string to its translation. Keep `{placeholders}` and any Japanese exactly as they are; `build` refuses a translation whose placeholders don't match. To add a language, add it to the `LANGS` list in `www/js/i18n.js`, create its folder under `i18n/`, and run the steps above. For a script the bundled font doesn't cover, give it a `font` entry and a matching system-font rule at the end of `css/style.css`.

## Originality

Ekigo is an independent project. Its name, Kuro the mascot, the railway theme, artwork, sounds, colours, wording and course text are original. It uses only long-established, general teaching techniques: flashcards, multiple choice, matching, tracing, word-tile translation and Leitner-box spaced repetition (1972). **[ORIGINALITY.md](ORIGINALITY.md)** compares it, area by area, with Duolingo and other apps. It records what was changed to keep clear of them, and what you should still check before publishing.

Third-party material is credited in the app under **Me → Credits**:

- KanjiVG stroke data (CC BY-SA 3.0)
- the fonts (SIL OFL 1.1)
- Capacitor (MIT)

None of this is legal advice.
