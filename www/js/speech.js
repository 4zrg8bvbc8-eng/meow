/*
 * Japanese text-to-speech and speech recognition.
 * Uses native plugins inside the phone app (Capacitor), and the Web Speech API in browsers.
 */
(function (root) {
  const NN = root.NN;
  const cap = () => root.Capacitor && root.Capacitor.isNativePlatform && root.Capacitor.isNativePlatform() ? root.Capacitor : null;
  const plugin = (name) => cap() && cap().Plugins && cap().Plugins[name];

  const webTTS = typeof root.speechSynthesis !== 'undefined' && typeof root.SpeechSynthesisUtterance !== 'undefined';
  const WebSR = root.SpeechRecognition || root.webkitSpeechRecognition;
  let voice = null;
  let nativeTTS = false;
  let nativeSR = false;
  const listeners = [];
  const changed = () => listeners.forEach((fn) => fn());

  function pickWebVoice() {
    if (!webTTS) return;
    const ja = root.speechSynthesis.getVoices().filter((v) => /^ja([-_]|$)/i.test(v.lang));
    voice = ja.find((v) => /natural|premium|enhanced|google|kyoko|o-ren|nanami|siri/i.test(v.name)) || ja[0] || null;
    changed();
  }

  async function init() {
    const tts = plugin('TextToSpeech');
    if (tts) {
      try {
        const { languages } = await tts.getSupportedLanguages();
        nativeTTS = !languages || languages.some((l) => /^ja/i.test(l));
      } catch (e) { nativeTTS = true; }
    }
    const sr = plugin('SpeechRecognition');
    if (sr) {
      try { nativeSR = (await sr.available()).available; } catch (e) { nativeSR = false; }
    }
    if (webTTS) {
      pickWebVoice();
      root.speechSynthesis.addEventListener?.('voiceschanged', pickWebVoice);
    }
    changed();
  }

  const available = () => nativeTTS || !!voice;
  const voiceName = () => (nativeTTS ? 'device voice' : voice ? voice.name : '');

  /** Speak Japanese text. Resolves when finished (or straight away if audio is unavailable). `pitch` tells voices apart in dialogues. */
  function speak(text, { slow = false, pitch = 1, rate } = {}) {
    if (!text) return Promise.resolve();
    const tts = nativeTTS && plugin('TextToSpeech');
    if (tts) {
      return tts.stop().catch(() => {}).then(() => tts.speak({ text, lang: 'ja-JP', rate: rate || (slow ? 0.6 : 0.95), pitch, volume: 1, category: 'playback' })).catch(() => {});
    }
    if (!webTTS) return Promise.resolve();
    return new Promise((resolve) => {
      try {
        root.speechSynthesis.cancel();
        const u = new root.SpeechSynthesisUtterance(text);
        u.lang = 'ja-JP';
        if (voice) u.voice = voice;
        u.rate = rate || (slow ? 0.55 : 0.9);
        u.pitch = pitch;
        u.onend = u.onerror = () => resolve();
        root.speechSynthesis.speak(u);
        setTimeout(resolve, 600 + text.length * 450);
      } catch (e) { resolve(); }
    });
  }

  function stop() {
    const tts = nativeTTS && plugin('TextToSpeech');
    if (tts) tts.stop().catch(() => {});
    else if (webTTS) try { root.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  }

  const canListen = () => nativeSR || !!WebSR;

  /** Listen once for Japanese speech. Resolves with candidate transcripts. */
  async function listen() {
    const sr = nativeSR && plugin('SpeechRecognition');
    if (sr) {
      const perm = await sr.requestPermissions();
      if (perm.speechRecognition && perm.speechRecognition !== 'granted') throw new Error('permission');
      const res = await sr.start({ language: 'ja-JP', maxResults: 5, partialResults: false, popup: false });
      return (res && res.matches) || [];
    }
    if (!WebSR) throw new Error('unsupported');
    return new Promise((resolve, reject) => {
      const rec = new WebSR();
      rec.lang = 'ja-JP';
      rec.maxAlternatives = 5;
      rec.interimResults = false;
      let done = false;
      rec.onresult = (e) => {
        done = true;
        const alts = [];
        for (const r of e.results) for (const a of r) alts.push(a.transcript);
        resolve(alts);
      };
      rec.onerror = (e) => { done = true; reject(new Error(e.error || 'error')); };
      rec.onend = () => { if (!done) resolve([]); };
      try { rec.start(); } catch (e) { reject(e); }
      setTimeout(() => { if (!done) try { rec.stop(); } catch (e) { /* ignore */ } }, 8000);
    });
  }

  function stopListening() {
    const sr = nativeSR && plugin('SpeechRecognition');
    if (sr) sr.stop().catch(() => {});
  }

  NN.speech = { init, available, voiceName, speak, stop, canListen, listen, stopListening, onChange: (fn) => listeners.push(fn), isNative: () => !!cap() };
})(typeof window !== 'undefined' ? window : globalThis);
