/* Native-app helpers: durable storage, haptics, reminders, status bar. All optional in browsers. */
(function (root) {
  const NN = root.NN;
  const cap = () => (root.Capacitor && root.Capacitor.isNativePlatform && root.Capacitor.isNativePlatform() ? root.Capacitor : null);
  const plugin = (name) => cap() && cap().Plugins && cap().Plugins[name];

  /** Mirror progress into native preferences so it survives WebView storage clean-ups. */
  async function restore(key) {
    const prefs = plugin('Preferences');
    if (!prefs) return null;
    try { return (await prefs.get({ key })).value; } catch (e) { return null; }
  }
  function persist(key, value) {
    const prefs = plugin('Preferences');
    if (prefs) prefs.set({ key, value }).catch(() => {});
  }
  function forget(key) {
    const prefs = plugin('Preferences');
    if (prefs) prefs.remove({ key }).catch(() => {});
  }

  function haptic(kind) {
    const h = plugin('Haptics');
    try {
      if (h) {
        if (kind === 'ok') h.impact({ style: 'LIGHT' });
        else if (kind === 'bad') h.notification({ type: 'ERROR' });
        else h.selectionChanged?.();
      } else if (root.navigator && root.navigator.vibrate && kind === 'bad') {
        root.navigator.vibrate(40);
      }
    } catch (e) { /* ignore */ }
  }

  const REMINDER_ID = 7001;
  const N_ = (s) => s; // translated when the reminder is set
  const lines = [
    [N_('Kuro is waiting at the platform!'), N_('A five-minute lesson keeps your streak going.')],
    ['今日も がんばろう！', N_('Let\'s do our best today too. Your next station is ready.')],
    [N_('Time for a quick review!'), N_('Words you learned are about to slip. Catch them now.')],
  ];

  async function setReminder(enabled, time) {
    const ln = plugin('LocalNotifications');
    if (!ln) return { ok: false, reason: 'unsupported' };
    try {
      await ln.cancel({ notifications: [{ id: REMINDER_ID }] }).catch(() => {});
      if (!enabled) return { ok: true };
      const perm = await ln.requestPermissions();
      if (perm.display !== 'granted') return { ok: false, reason: 'denied' };
      const [hour, minute] = time.split(':').map(Number);
      const tr = (s) => (NN.i18n ? NN.i18n.t(s) : s);
      const [title, body] = lines[Math.floor(Math.random() * lines.length)].map(tr);
      await ln.schedule({ notifications: [{ id: REMINDER_ID, title, body, schedule: { on: { hour, minute }, allowWhileIdle: false } }] });
      return { ok: true };
    } catch (e) { return { ok: false, reason: 'error' }; }
  }

  function styleStatusBar(dark) {
    const sb = plugin('StatusBar');
    if (!sb) return;
    sb.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(() => {});
    sb.setBackgroundColor?.({ color: '#141c3f' }).catch(() => {});
  }

  function hideSplash() {
    const sp = plugin('SplashScreen');
    if (sp) sp.hide().catch(() => {});
  }

  function openExternal(url) {
    const br = plugin('Browser');
    if (br) return br.open({ url });
    root.open(url, '_blank', 'noopener');
  }

  NN.platform = {
    isNative: () => !!cap(), platform: () => (cap() ? cap().getPlatform() : 'web'),
    restore, persist, forget, haptic, setReminder, styleStatusBar, hideSplash, openExternal,
    canRemind: () => !!plugin('LocalNotifications'),
  };
})(typeof window !== 'undefined' ? window : globalThis);
