/*
 * Spaced repetition with Leitner boxes (Sebastian Leitner, 1972).
 * Box 1 = new or forgotten, box 6 = well known. A right answer moves an item
 * up a box, a wrong one sends it back to box 1.
 */
(function (root) {
  const NN = root.NN;
  const DAY = 24 * 60 * 60 * 1000;
  const INTERVAL_DAYS = [0, 1, 3, 7, 16, 35, 90]; // index = box
  const MAX_BOX = 6;

  function learn(srs, id, now = Date.now()) {
    if (srs[id]) return srs[id];
    srs[id] = { box: 1, due: now + INTERVAL_DAYS[1] * DAY, right: 0, wrong: 0, seen: now };
    return srs[id];
  }

  function grade(srs, id, correct, now = Date.now()) {
    const r = srs[id];
    if (!r) return null;
    if (correct) {
      r.right += 1;
      // Only promote when the review was actually due; extra practice
      // keeps an item fresh without inflating its box.
      if (r.due <= now) r.box = Math.min(r.box + 1, MAX_BOX);
      r.due = now + INTERVAL_DAYS[r.box] * DAY;
    } else {
      r.wrong += 1;
      r.box = 1;
      r.due = now; // due again straight away
    }
    r.seen = now;
    return r;
  }

  function dueIds(srs, now = Date.now()) {
    return Object.keys(srs)
      .filter((id) => srs[id].due <= now)
      .sort((a, b) => srs[a].due - srs[b].due);
  }

  /** Items to practise when nothing is due: weakest boxes first, then oldest. */
  function weakestIds(srs, n) {
    return Object.keys(srs)
      .sort((a, b) => srs[a].box - srs[b].box || srs[a].seen - srs[b].seen)
      .slice(0, n);
  }

  NN.srs = { learn, grade, dueIds, weakestIds, MAX_BOX, INTERVAL_DAYS, DAY };
})(typeof window !== 'undefined' ? window : globalThis);
