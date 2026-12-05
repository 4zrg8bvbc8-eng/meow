# Neko Nihongo ねこにほんご

A small, original Japanese-learning web app. Units are drawn as **train lines** and lessons as numbered **stations**. Kuro, the station-master cat, rides along with you.

## What's inside

| Line | Content |
| --- | --- |
| H · Hiragana | All 46 basic hiragana, dakuten (が, ば …), handakuten (ぱ …) and combos (きゃ …) |
| G · Greetings | こんにちは, ありがとう, すみません … plus short phrases |
| K · Katakana | All katakana, voiced forms, and common loanwords (コーヒー, タクシー …) |
| S · Self-intro | 私, 学生, 日本人 … and sentences like 私は学生です |
| N · Numbers | 1–10, 100, 1000, yen, and asking prices |
| F · Food | Drinks, dishes, ordering (水をください) and saying what you like |
| T · Town | Places, when/where words, and going places (駅はどこですか) |
| C · Kanji | First kanji: nature, body parts and positions |

50 lessons and about 280 kana, words and sentences in total.

**Exercise types:** new-item cards, multiple choice (reading, recall, listening), matching pairs, typing (romaji or kana, with a live kana preview and lenient spelling: `shi`/`si`, `kōhī`/`koohii` all work), and building sentences from word tiles in both directions.

**Review:** every item you meet goes into a Leitner-box spaced-repetition system (1 day → 3 days → 1 week → 2 weeks → 5 weeks → 3 months). Mistakes send an item back to box 1. The Review tab shows what's due.

**Also:** day streak, daily XP goal, 7-day chart, kana chart coloured by how well you know each character, furigana and romaji toggles, keyboard shortcuts (1–4 to choose, Enter to check / continue, Esc to leave), copy/paste backup of your progress, dark mode, and offline install as a PWA.

Audio uses your device's built-in Japanese text-to-speech voice. If none is installed, listening exercises are skipped automatically (the Me tab explains how to add one).

## Run it

No build step and no dependencies.

- Open `index.html` directly in a browser, **or**
- serve the folder (`python3 -m http.server`) and open http://localhost:8000 — this also enables offline install ("Add to Home Screen").
- To host it, any static host works (GitHub Pages, Netlify, Cloudflare Pages …).

Progress is saved in the browser's `localStorage` on that device.

## Tests

```sh
node tests/run-tests.js
```

Checks the kana/romaji converters, the course data, that every generated exercise is answerable, and the spaced-repetition maths.

## Adding content

Everything lives in `js/course.js`. Words are written `'漢字|かんじ'` (surface|reading); sentences are space-separated tokens in the same format:

```js
L('Ordering', sentences([
  ['水|みず を ください', 'Water please', ['Please give me water']],
])),
```

Romaji, furigana, distractors and exercises are all generated from that.

## Originality

This is an independent project, not affiliated with or modelled on the assets of any commercial app. Its name, cat mascot, railway theme, artwork, colours and course text are original. It uses only long-established, generic learning techniques: flashcards, multiple choice, matching, word-tile translation and Leitner-box spaced repetition (published in 1972). If you plan to publish it commercially, have a lawyer review it. This note isn't legal advice.
