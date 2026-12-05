# Ekigo えきご

An original Japanese course that teaches you to **read, speak and write**. It runs as a phone app on Android and iPhone, and on the web. Units are drawn as **train lines** and lessons as **stations**. Kuro, the station-master cat, rides along with you.

> Publishing it to Google Play or the App Store? Start with **[PUBLISHING.md](PUBLISHING.md)**.

## The course

There are 19 lines, 107 stations and about 625 kana, kanji, words and sentences. Together they cover roughly **JLPT N5** (beginner to elementary): enough to read both kana scripts and 80 kanji, introduce yourself, shop, order food, ask for directions, talk about your day, plans and wishes, make requests, and text a friend casually.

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
  js/course.js        All course content (lines, lessons, words, sentences, stories, grammar)
  js/exercises.js     Exercise generators and answer checking
  js/app.js           Screens, progress, sessions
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
tools/                Scripts that regenerate strokes, fonts, icons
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

## Originality

Ekigo is an independent project. Its name, Kuro the mascot, the railway theme, artwork, sounds, colours, wording and course text are original. It uses only long-established, general teaching techniques: flashcards, multiple choice, matching, tracing, word-tile translation and Leitner-box spaced repetition (1972). **[ORIGINALITY.md](ORIGINALITY.md)** compares it, area by area, with Duolingo and other apps. It records what was changed to keep clear of them, and what you should still check before publishing.

Third-party material is credited in the app under **Me → Credits**:

- KanjiVG stroke data (CC BY-SA 3.0)
- the fonts (SIL OFL 1.1)
- Capacitor (MIT)

None of this is legal advice.
