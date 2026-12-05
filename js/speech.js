/* Text-to-speech using the browser's built-in Japanese voice, when one exists. */
(function (root) {
  const NN = root.NN;
  const supported = typeof root.speechSynthesis !== 'undefined' && typeof root.SpeechSynthesisUtterance !== 'undefined';
  let voice = null;
  const listeners = [];

  function pick() {
    if (!supported) return;
    const voices = root.speechSynthesis.getVoices();
    const ja = voices.filter((v) => /^ja([-_]|$)/i.test(v.lang));
    // Prefer higher-quality voices when the platform offers several.
    voice = ja.find((v) => /natural|premium|enhanced|google|kyoko|o-ren|nanami/i.test(v.name)) || ja[0] || null;
    listeners.forEach((fn) => fn());
  }

  function init() {
    if (!supported) return;
    pick();
    root.speechSynthesis.addEventListener?.('voiceschanged', pick);
  }

  function available() { return !!voice; }

  function speak(text, { slow = false } = {}) {
    if (!supported || !text) return;
    try {
      root.speechSynthesis.cancel();
      const u = new root.SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP';
      if (voice) u.voice = voice;
      u.rate = slow ? 0.55 : 0.9;
      root.speechSynthesis.speak(u);
    } catch (e) { /* audio refused: ignore */ }
  }

  NN.speech = { init, available, speak, supported, onChange: (fn) => listeners.push(fn) };
})(typeof window !== 'undefined' ? window : globalThis);
