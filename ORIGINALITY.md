# Originality review

This review checks that Ekigo does not copy Duolingo or other language apps. It goes through each area where an app could get into intellectual-property trouble: names, look and feel, wording, game mechanics, teaching methods, content and third-party material. For each, it records what Ekigo does, what it resembles, and what was changed. **It is not legal advice.** Have a lawyer and a trademark search confirm it before you publish commercially.

Last reviewed: 5 December 2026.

## How the law sees it (in brief)

- **Ideas, methods and game mechanics are not protected by copyright.** Flashcards, multiple choice, matching, typing answers, spaced repetition, streaks and points can all be used by anyone. What is protected is the specific *expression*: artwork, characters, text, sounds and code.
- **Trademarks** protect names, logos and mascots that identify a company. A new app must not use a name or brand that could be confused with another app's, especially in the same field.
- **Trade dress** can protect a distinctive overall look, but only one that people recognise as identifying a particular company, and never functional features.
- **Patents** protect specific technical inventions. Long-established techniques such as the Leitner system (1972) cannot be patented by anyone today.

## Area by area

| Area | What Ekigo does | Similar to | Status |
| --- | --- | --- | --- |
| **App name** | **Ekigo** (駅 *eki* "station" + 語 *go* "language"), a made-up word | A Japanese-learning app called **"Neko"** ([nekolang.app](https://nekolang.app/)) | **Changed.** The app was "Neko Nihongo", which could be confused with Neko because "Nihongo" just means "Japanese". A web search found no app or mark called Ekigo; the nearest, JR East's "Ekitag", is a different word for a station-stamp app. A formal trademark search is still needed (see below). |
| **Mascot** | Kuro, a black cat in a station-master's cap | Duolingo's owl; Tama, the real station-master cat at Kishi Station | Original drawing and name. A cat in a railway cap is a general idea. Kuro shares nothing with Tama's design (a calico cat) or Tama's merchandise. |
| **Colours and type** | Indigo night sky, vermilion and sakura pink; Zen Maru Gothic and Klee One fonts | Duolingo uses bright lime green and its own Feather font | Different palette and typefaces. No green-led branding. |
| **Buttons and cards** | Rounded pill buttons with a soft glow; answer cards with a hairline border and soft shadow | Duolingo's chunky buttons with a solid darker "3D" bottom edge | **Changed.** The earlier build used that solid-edge style; it was replaced. |
| **Answer feedback** | A paper slip with a dotted ticket-perforation edge and a rotating hanko stamp (◯ / ✕, the marks Japanese teachers use) | Duolingo's full-width tinted green/red banner | **Changed.** The full tinted banner was replaced with the ticket slip. |
| **Sounds** | A three-note glockenspiel run for a right answer and a single wooden "tok" for a miss, generated in code | Duolingo's two-note chime | **Changed.** It was a two-note chime; now our own. No real station melodies (*eki-melo*) are used, since those are copyrighted compositions. |
| **Course map** | A railway diagram: each unit is a coloured train *line*, each lesson a numbered *station* (H 01, H 02…), and Kuro's train moves along the progress bar | Duolingo's winding path of round lesson buttons | Different concept and look. Line-letter-plus-number station codes are a public signage convention used by railways across Japan and the world. Line colours follow a rainbow order; two happen to resemble Tokyo Metro lines (G, N), with no logos or names borrowed. |
| **Daily goal** | Pick a train: **Local · Rapid · Express · Shinkansen** (15 / 30 / 45 / 75 km). Progress is **kilometres travelled** | Duolingo's tiers Casual / Regular / Serious / Intense at 10 / 20 / 30 / 50 **XP** | **Changed.** The earlier build used exactly those tier names and values; both were replaced, and "XP" was replaced with km. |
| **Daily habit** | "Days in a row" with a paper-lantern icon | Duolingo's "day streak" with a flame | **Changed** wording and icon. Counting consecutive days is a general habit-app mechanic. |
| **Rewards** | Eki-stamp book (one rubber-stamp design per line and per milestone), ticket-shaped (*kippu*) completion card, petal confetti | Duolingo's achievements, gems, hearts and leagues | Based on the real Japanese station-stamp tradition, with our own stamp designs. No hearts, lives, gems, leagues or paywalled retries. |
| **Exercise wording** | "Connect each pair", "Build the sentence you hear", "Which one did you hear?", "Skip speaking for now", "Right on schedule!" | Duolingo's own phrases such as "Tap the matching pairs", "Tap what you hear" and "Can't speak now" | **Changed.** Those exact phrases were in the earlier build and have been reworded. Very generic words such as "Check" and "Continue" remain. |
| **Exercise types** | Picture-free multiple choice, matching, typing with a live kana preview, word-tile sentence building, listening, story reading, pronunciation, stroke-order tracing | Common to Duolingo, LingoDeer, Busuu, Babbel, Memrise, Drops and others | General teaching methods in use for decades (tile building descends from classroom word-card activities). The code is written from scratch. |
| **Skipping** | Skip any station or skill; "Saved for later" queue; skip-ahead tests per line; placement during setup | Duolingo's "jump ahead" / test-out | Placement and challenge exams are standard in education. The term was **changed** from "test out" to "skip-ahead test". |
| **Spaced repetition** | Leitner boxes: 1 day → 3 → 7 → 16 → 35 → 90 days | Duolingo's "half-life regression" and Birdbrain models, WaniKani's SRS stages, Anki's SM-2 | Uses the public-domain Leitner system (1972), not any company's algorithm, model or stage names. |
| **Stories** | Seven short original dialogues and texts with comprehension questions | Duolingo Stories and graded readers in general | "Stories" is a generic word; the stories, characters and questions are original. |
| **Handwriting** | Simple geometric stroke comparison (resampled points, direction, length) against KanjiVG stroke data | Many kanji apps | Own implementation of a straightforward comparison; it uses no machine-learning recognition technique from another company. |
| **Speech** | The phone's own speech recogniser (Google / Apple), scored by edit distance | Duolingo's speaking exercises | Uses the operating system's public speech recognition. Scoring is a standard string-similarity measure. |
| **Course content** | All vocabulary lists, example sentences, grammar notes and stories written for this app | Genki, Minna no Nihongo and other textbooks | Basic phrases like 私は学生です are common to every beginner course and not owned by anyone. **Changed:** a story character "Maria, from America" read too much like Genki's lead "Mary", so she became **Amara, from Kenya**. No textbook text, dialogues or exercises were copied. |
| **JLPT stages and mock exams** | Five stages named after the JLPT levels (N5–N1), each ending in an original mock exam with the same section layout and question types as the real test, and an estimated score using the published pass marks | The official JLPT sample questions and past-paper workbooks published by the Japan Foundation and JEES; commercial JLPT prep books and apps | The level names, test structure, question-type names and pass marks are public facts used by every prep course. **Every question, passage, listening script and explanation was written for Ekigo**; nothing is copied from official sample papers, past tests or prep books. The app says plainly, on the exam screen and in Credits, that the mocks are unofficial and Ekigo is not connected with the Japan Foundation or JEES. "JLPT" is used only to describe what the exams practise for, not as Ekigo's own branding. |

## Third-party material (all properly licensed and credited)

| Material | Licence | Where it is credited |
| --- | --- | --- |
| KanjiVG stroke data © Ulrich Apel | CC BY-SA 3.0; the derived `www/data/strokes.js` is shared under the same licence | Me → Credits; file header |
| Zen Maru Gothic © The Zen Maru Gothic Project Authors; Klee One © The Klee Project Authors | SIL OFL 1.1. Subsetting is allowed because neither font has a Reserved Font Name. | Me → Credits; `www/licenses/OFL.txt` |
| Capacitor and plugins © Ionic and contributors | MIT | Me → Credits |

Every illustration (hero scenes, Kuro, stamps, icons, app icon and splash) is drawn in code for this app. No stock art, emoji fonts or other apps' assets are used.

## Patents

Duolingo's patent filings reported publicly are few and centre on educational assessment ([CB Insights](https://www.cbinsights.com/company/duolingo)), such as its English proficiency test. Ekigo does not do adaptive proficiency testing, does not use Duolingo's published models, and uses only long-established methods. The patent checks for this review were general web searches. Ekigo has no server, no AI tutor and no adaptive engine, which leaves little surface for software patents. Before a commercial launch, ask a patent attorney for a short freedom-to-operate opinion, or at least search Google Patents for the assignees "Duolingo", "Babbel" and "Busuu".

## Things you should still do

1. **Trademark search for "Ekigo"** in the USPTO, UK IPO, EUIPO and Japan's J-PlatPat (classes 9 and 41), and in both app stores. Consider registering it yourself once clear.
2. **Don't describe Ekigo by comparison** with "like Duolingo" or by using another app's name in your store listing, keywords or ads. Referring to the JLPT descriptively is fine ("covers roughly JLPT N5"). Don't use its logo or imply endorsement.
3. **Keep new features original.** If you add something inspired by another app, write it from scratch and give it your own name and look.
4. **Have a lawyer review** this document, the Terms and the Privacy Policy before a paid or large-scale launch.
