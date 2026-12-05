/*
 * Renders the app icon and splash screen to PNG (assets/ for the phone apps, www/icons/ for the web app).
 * Run with: node tools/render-assets.js   (needs Playwright + Chromium)
 * Then: npx capacitor-assets generate   (see package.json "build:assets")
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const NAVY = '#141c3f';
const font = (file) => `data:font/woff2;base64,${fs.readFileSync(path.join(ROOT, 'www/fonts', file)).toString('base64')}`;

// The station cat on a rising sun. viewBox 0 0 100 100; the art sits inside the central 66% (Android adaptive-icon safe zone).
const mark = (withSun = true) => `
  ${withSun ? `<defs><radialGradient id="sun" cx="50%" cy="42%" r="60%"><stop offset="0" stop-color="#ffb36b"/><stop offset=".7" stop-color="#ef6a43"/><stop offset="1" stop-color="#d9483a"/></radialGradient></defs>
  <circle cx="50" cy="50" r="31" fill="url(#sun)"/>` : ''}
  <g transform="translate(26 25) scale(.75)">
    <path d="M12 30 L14 9 L28 21 Z" fill="#1b2142"/><path d="M52 30 L50 9 L36 21 Z" fill="#1b2142"/>
    <path d="M15.5 25 L16 14 L24 21 Z" fill="#f29b8f"/><path d="M48.5 25 L48 14 L40 21 Z" fill="#f29b8f"/>
    <ellipse cx="32" cy="38" rx="22" ry="19" fill="#1b2142"/>
    <ellipse cx="32" cy="44" rx="11" ry="7" fill="#283056"/>
    <path d="M17 22 Q32 12 47 22 L47 25 Q32 20 17 25 Z" fill="#fff4e6"/><rect x="15" y="24" width="34" height="4" rx="2" fill="#0d1230"/>
    <circle cx="32" cy="18.5" r="2.4" fill="#ffd166"/>
    <path d="M21 37 q3.5 -4 7 0" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/><path d="M36 37 q3.5 -4 7 0" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <ellipse cx="19" cy="43" rx="3.2" ry="2" fill="#f29b8f" opacity=".6"/><ellipse cx="45" cy="43" rx="3.2" ry="2" fill="#f29b8f" opacity=".6"/>
    <path d="M30 42 h4 l-2 2.2 z" fill="#f29b8f"/>
    <path d="M32 45.2 q-2.5 3 -5 1 M32 45.2 q2.5 3 5 1" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M6 40 h10 M7 45 l9 -2 M58 40 h-10 M57 45 l-9 -2" stroke="#c9cfee" stroke-width="1.4" stroke-linecap="round"/>
  </g>`;

const background = `
  <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#26357a"/><stop offset="1" stop-color="${NAVY}"/></linearGradient></defs>
  <rect width="100" height="100" fill="url(#bg)"/>
  <g fill="none" stroke="#ffffff" stroke-opacity=".07" stroke-width=".8">
    ${[0, 1, 2, 3].map((r) => [-10, 10, 30, 50, 70, 90, 110].map((x) => `<circle cx="${x + (r % 2) * 10}" cy="${70 + r * 10}" r="10"/><circle cx="${x + (r % 2) * 10}" cy="${70 + r * 10}" r="6"/>`).join('')).join('')}
  </g>`;

const svg = (inner, size) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}">${inner}</svg>`;

const jobs = [
  // Capacitor assets sources
  { out: 'assets/icon-only.png', size: 1024, html: svg(background + mark(), 1024) },
  { out: 'assets/icon-foreground.png', size: 1024, html: svg(mark(), 1024), transparent: true },
  { out: 'assets/icon-background.png', size: 1024, html: svg(background, 1024) },
  // Web app icons
  { out: 'www/icons/icon-192.png', size: 192, html: svg(background + mark(), 192) },
  { out: 'www/icons/icon-512.png', size: 512, html: svg(background + mark(), 512) },
  { out: 'www/icons/icon-maskable-512.png', size: 512, html: svg(background + mark(), 512) },
];

const splash = (dark) => `
  <style>
    @font-face { font-family: Zen; src: url(${font('zen-maru-900.woff2')}); font-weight: 900; }
    @font-face { font-family: Klee; src: url(${font('klee-one-600.woff2')}); font-weight: 600; }
    .s { width: 2732px; height: 2732px; display: grid; place-items: center; background: radial-gradient(circle at 50% 44%, ${dark ? '#1f2a5c' : '#2b3c86'} 0, ${dark ? '#0d1230' : NAVY} 62%); }
    .c { display: grid; justify-items: center; gap: 36px; transform: translateY(-40px); }
    .c svg { width: 620px; height: 620px; }
    h1 { margin: 0; font: 900 150px/1 Zen, sans-serif; color: #fff; letter-spacing: 2px; }
    p { margin: 0; font: 600 74px/1 Klee, serif; color: #ffcf9e; letter-spacing: 18px; }
  </style>
  <div class="s"><div class="c">${svg(mark(), 620)}<h1>Neko Nihongo</h1><p>ねこにほんご</p></div></div>`;
jobs.push({ out: 'assets/splash.png', size: 2732, html: splash(false) });
jobs.push({ out: 'assets/splash-dark.png', size: 2732, html: splash(true) });

(async () => {
  fs.mkdirSync(path.join(ROOT, 'assets'), { recursive: true });
  const browser = await chromium.launch();
  for (const j of jobs) {
    const page = await browser.newPage({ viewport: { width: j.size, height: j.size }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${j.html}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(ROOT, j.out), omitBackground: !!j.transparent, clip: { x: 0, y: 0, width: j.size, height: j.size } });
    await page.close();
    console.log('wrote', j.out);
  }
  // Scalable icon for browsers
  fs.writeFileSync(path.join(ROOT, 'www/icons/icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><clipPath id="r"><rect width="100" height="100" rx="22"/></clipPath><g clip-path="url(#r)">${background}${mark()}</g></svg>\n`);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
