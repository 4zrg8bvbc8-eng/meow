/* Original illustrations: time-of-day hero scene, Kuro the station cat, stamps and icons. */
(function (root) {
  const NN = root.NN;

  function timeOfDay(d = new Date()) {
    const h = d.getHours();
    if (h >= 5 && h < 10) return 'morning';
    if (h >= 10 && h < 17) return 'day';
    if (h >= 17 && h < 20) return 'evening';
    return 'night';
  }

  const SKY = {
    morning: { top: '#7fb7f0', mid: '#ffc9a8', low: '#ffe9c7', sun: '#ffb35c', fuji: '#5b6fa8', fujiShade: '#4a5c93', hill: '#3e5a8a', hill2: '#2f466f', ground: '#22355a', glow: 'rgba(255,190,140,.55)' },
    day: { top: '#3d8fe0', mid: '#8fcaf7', low: '#d9f0ff', sun: '#ffe58a', fuji: '#5878b8', fujiShade: '#4766a4', hill: '#3f7f6a', hill2: '#2f6655', ground: '#22463e', glow: 'rgba(255,245,200,.55)' },
    evening: { top: '#3a2f78', mid: '#c95f7b', low: '#ffab6b', sun: '#ff7a45', fuji: '#5a3f78', fujiShade: '#4a3266', hill: '#43305f', hill2: '#33244c', ground: '#241a3a', glow: 'rgba(255,140,90,.6)' },
    night: { top: '#070c24', mid: '#16214f', low: '#2b3b78', sun: '#f4eed2', fuji: '#2a3566', fujiShade: '#212b57', hill: '#1b2550', hill2: '#141c3f', ground: '#0d1330', glow: 'rgba(200,210,255,.35)' },
  };

  const N_ = (s) => s; // marks text that is translated where it's shown
  const GREETING = {
    morning: ['おはよう', N_('Good Morning')],
    day: ['こんにちは', N_('Good Afternoon')],
    evening: ['こんばんは', N_('Good Evening')],
    night: ['こんばんは', N_('Studying late?')],
  };

  const blossom = '<g id="bl"><circle r="3.1" cx="0" cy="-3.2"/><circle r="3.1" cx="3" cy="-1"/><circle r="3.1" cx="1.9" cy="2.6"/><circle r="3.1" cx="-1.9" cy="2.6"/><circle r="3.1" cx="-3" cy="-1"/><circle r="1.4" fill="#f7d36b"/></g>';

  /** Full-bleed landscape: sky, Fuji, a viaduct with a passing train, cherry blossom. */
  function hero(tod = timeOfDay()) {
    const s = SKY[tod];
    const night = tod === 'night';
    const stars = night ? Array.from({ length: 110 }, (_, i) => {
      const x = (i * 97) % 1400 - 500, y = (i * 53) % 120, r = (i % 3) * 0.35 + 0.5;
      return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${0.4 + (i % 5) / 10}" class="tw" style="animation-delay:${(i % 7) * 0.6}s"/>`;
    }).join('') : '';
    const clouds = night ? '' : `<g class="drift" fill="#fff" opacity=".75"><ellipse cx="80" cy="58" rx="34" ry="9"/><ellipse cx="98" cy="52" rx="20" ry="9"/><ellipse cx="300" cy="40" rx="28" ry="7"/><ellipse cx="315" cy="35" rx="15" ry="7"/><ellipse cx="-150" cy="44" rx="30" ry="8"/><ellipse cx="-134" cy="38" rx="16" ry="7"/><ellipse cx="560" cy="66" rx="32" ry="8"/><ellipse cx="578" cy="60" rx="17" ry="7"/></g>`;
    const sunY = tod === 'evening' ? 120 : tod === 'morning' ? 98 : 58;
    const moon = night ? `<circle cx="318" cy="56" r="17" fill="${s.sun}"/><circle cx="326" cy="50" r="15" fill="${s.top}" opacity=".95"/>` : `<circle cx="318" cy="${sunY}" r="${tod === 'evening' ? 30 : 22}" fill="${s.sun}"/>`;
    const windows = Array.from({ length: 4 }, (_, i) => `<rect x="${8 + i * 13}" y="4" width="8" height="5" rx="1.5" fill="${night || tod === 'evening' ? '#ffe7a3' : '#cfe8ff'}"/>`).join('');
    const car = (x, front) => `<g transform="translate(${x} 0)"><rect width="60" height="15" rx="${front ? 7 : 3}" fill="#f5f3ee"/><rect y="10" width="60" height="2.5" fill="#e2553d"/>${windows}</g>`;
    // The scene is composed in a 400×260 frame and continues to the sides, so wide screens
    // see more landscape instead of a zoomed-in strip (see fit() below).
    return `<svg class="hero-art" viewBox="0 0 400 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky-${tod}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="260"><stop offset="0" stop-color="${s.top}"/><stop offset=".62" stop-color="${s.mid}"/><stop offset="1" stop-color="${s.low}"/></linearGradient>
        <radialGradient id="glow-${tod}" gradientUnits="userSpaceOnUse" cx="320" cy="140" r="200" gradientTransform="scale(1 .65)"><stop offset="0" stop-color="${s.glow}"/><stop offset="1" stop-color="rgba(0,0,0,0)"/></radialGradient>
        <linearGradient id="snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dfe8ff"/></linearGradient>
        ${blossom}
      </defs>
      <rect x="-1200" width="2800" height="260" fill="url(#sky-${tod})"/>
      <rect x="-1200" width="2800" height="260" fill="url(#glow-${tod})"/>
      ${stars}${moon}${clouds}
      <path d="M-470 205 L-330 138 Q-318 132 -306 138 L-150 205 Z M480 205 L610 146 Q622 140 634 146 L800 205 Z" fill="${s.fuji}" opacity=".55"/>
      <path d="M40 205 L170 92 Q200 74 230 92 L372 205 Z" fill="${s.fuji}"/>
      <path d="M200 83 Q215 83 230 92 L372 205 L250 205 Z" fill="${s.fujiShade}"/>
      <path d="M169.4 92.4 Q200 72.6 230.6 92.4 L255 111.9 L244 108 L233 117 L221 106 L208 118 L196 105 L183 116 L171 107 L160 113 L147 112 Z" fill="url(#snow)"/>
      <path d="M0 190 Q60 160 120 182 T250 176 T400 168 V260 H0 Z M-1200 184 Q-600 160 -300 180 T0 190 V260 H-1200 Z M400 168 Q560 150 720 176 T1100 170 T1600 180 V260 H400 Z" fill="${s.hill}"/>
      <path d="M0 210 Q90 188 170 204 T400 196 V260 H0 Z M-1200 206 Q-800 190 -500 204 T0 210 V260 H-1200 Z M400 196 Q600 184 800 202 T1600 200 V260 H400 Z" fill="${s.hill2}"/>
      <g class="viaduct" fill="none" stroke="${s.ground}" stroke-width="3">
        <path d="M-1210 214 H1610" stroke-width="5"/>
        ${Array.from({ length: 56 }, (_, j) => j - 24).map((i) => `<path d="M${i * 50 - 5} 260 V226 Q${i * 50 + 20} 212 ${i * 50 + 45} 226 V260"/>`).join('')}
      </g>
      <g class="train-run"><g transform="translate(0 197)">${car(0)}${car(63)}${car(126, true)}<path d="M180 0 Q194 0 196 13 L186 15 Z" fill="#f5f3ee"/></g></g>
      <rect x="-1200" y="232" width="2800" height="28" fill="${s.ground}"/>
      <g class="branch" transform="translate(400 0) scale(-1 1)">
        <path d="M-6 6 Q40 22 70 18 Q100 14 128 34 M58 19 Q66 40 92 46" stroke="#4a2c2a" stroke-width="4" fill="none" stroke-linecap="round"/>
        <g fill="#f6a8bf">${[[18, 14], [34, 22], [52, 14], [70, 24], [86, 16], [104, 26], [122, 36], [76, 38], [92, 48], [40, 8]].map(([x, y], i) => `<use href="#bl" transform="translate(${x} ${y}) scale(${0.9 + (i % 3) * 0.15}) rotate(${i * 23})"/>`).join('')}</g>
      </g>
      <g class="petals" fill="#f6a8bf">${Array.from({ length: 20 }, (_, i) => `<ellipse cx="${-400 + i * 63}" cy="-10" rx="2.6" ry="1.6" style="animation-delay:${i * 1.3}s;animation-duration:${9 + (i % 4)}s"/>`).join('')}</g>
    </svg>`;
  }

  /**
   * Fit a hero scene to its box: narrow boxes crop the sides of the 400×260 frame, wide boxes
   * widen the view so the whole of Fuji stays in shot. The branch and the train follow the visible edges.
   */
  function fit(svg) {
    const w = svg.clientWidth;
    const h = svg.clientHeight;
    if (!w || !h) return;
    const vw = 260 * (w / h);
    const vx = 200 - vw / 2;
    if (vw > 400) {
      svg.setAttribute('viewBox', `${vx.toFixed(1)} 0 ${vw.toFixed(1)} 260`);
      svg.setAttribute('preserveAspectRatio', 'xMidYMax meet');
    } else {
      svg.setAttribute('viewBox', '0 0 400 260');
      svg.setAttribute('preserveAspectRatio', 'xMidYMax slice');
    }
    svg.querySelector('.branch')?.setAttribute('transform', `translate(${(vx + vw).toFixed(1)} 0) scale(-1 1)`);
    svg.style.setProperty('--run-from', `${Math.round(vx - 220)}px`);
    svg.style.setProperty('--run-to', `${Math.round(vx + vw + 40)}px`);
    svg.style.setProperty('--run-time', `${Math.max(10, (16 * (vw + 260)) / 660).toFixed(1)}s`);
  }
  const fitAll = () => document.querySelectorAll('.hero-art').forEach(fit);
  if (root.addEventListener) {
    let t;
    root.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(fitAll, 60); });
  }

  /** Kuro, the station-master cat. moods: happy, curious, cheer, sleepy */
  function cat(mood = 'happy', cls = '') {
    const eyes = {
      happy: '<path d="M21 37 q3.5 -4 7 0" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/><path d="M36 37 q3.5 -4 7 0" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/>',
      curious: '<circle cx="24.5" cy="37" r="3.6" fill="#ffd166"/><circle cx="39.5" cy="37" r="3.6" fill="#ffd166"/><circle cx="25" cy="37.2" r="1.7" fill="#101527"/><circle cx="40" cy="37.2" r="1.7" fill="#101527"/><circle cx="23.6" cy="35.8" r=".8" fill="#fff"/><circle cx="38.6" cy="35.8" r=".8" fill="#fff"/>',
      cheer: '<path d="M21 38 l3.5 -4 l3.5 4" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M36 38 l3.5 -4 l3.5 4" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      sleepy: '<path d="M21 37 h7 M36 37 h7" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><text x="48" y="22" font-size="8" fill="#9fb0ff" font-weight="900">z</text>',
    }[mood];
    const mouth = mood === 'cheer'
      ? '<path d="M28 45 q4 6 8 0 z" fill="#e2553d"/>'
      : '<path d="M32 45.2 q-2.5 3 -5 1 M32 45.2 q2.5 3 5 1" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>';
    return `<svg class="cat ${cls}" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M12 30 L14 9 L28 21 Z" fill="#232a44"/><path d="M52 30 L50 9 L36 21 Z" fill="#232a44"/>
      <path d="M15.5 25 L16 14 L24 21 Z" fill="#f29b8f"/><path d="M48.5 25 L48 14 L40 21 Z" fill="#f29b8f"/>
      <ellipse cx="32" cy="38" rx="22" ry="19" fill="#232a44"/>
      <ellipse cx="32" cy="44" rx="11" ry="7" fill="#2f3758"/>
      <path d="M17 22 Q32 12 47 22 L47 25 Q32 20 17 25 Z" fill="#e2553d"/><rect x="15" y="24" width="34" height="4" rx="2" fill="#141a30"/>
      <circle cx="32" cy="18.5" r="2.4" fill="#ffd166"/>
      ${eyes}
      <ellipse cx="19" cy="43" rx="3.2" ry="2" fill="#f29b8f" opacity=".55"/><ellipse cx="45" cy="43" rx="3.2" ry="2" fill="#f29b8f" opacity=".55"/>
      <path d="M30 42 h4 l-2 2.2 z" fill="#f29b8f"/>${mouth}
      <path d="M6 40 h10 M7 45 l9 -2 M58 40 h-10 M57 45 l-9 -2" stroke="#8b93b8" stroke-width="1.4" stroke-linecap="round"/>
    </svg>`;
  }

  /** A commemorative station stamp (eki stamp) — circular, in the line's colour. */
  function stamp(label, sub, color, earned = true) {
    const id = 'sp' + Math.random().toString(36).slice(2, 8);
    return `<svg class="stamp-art ${earned ? '' : 'unearned'}" viewBox="0 0 100 100" aria-hidden="true">
      <defs><path id="${id}" d="M50 50 m-35 0 a35 35 0 1 1 70 0 a35 35 0 1 1 -70 0"/></defs>
      <g fill="none" stroke="${color}" stroke-width="3"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="40" stroke-width="1.5" stroke-dasharray="2 3"/></g>
      <text font-size="9.5" font-weight="900" fill="${color}" letter-spacing="1.5"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${sub}</textPath></text>
      <text x="50" y="62" text-anchor="middle" font-size="34" font-weight="700" fill="${color}" class="stamp-glyph">${label}</text>
    </svg>`;
  }

  const ICON = {
    route: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 3v18M18 3v18"/><circle cx="6" cy="7" r="2.4" fill="currentColor"/><circle cx="18" cy="16" r="2.4" fill="currentColor"/><path d="M6 12c0 3 12 0 12 4"/></svg>',
    practice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="6" width="13" height="15" rx="2"/><path d="M8 3h10a2 2 0 0 1 2 2v13"/><path d="M8 13.5l2 2 4-4.5"/></svg>',
    me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
    slow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17h15a3 3 0 0 0 3-3v-1"/><path d="M5 17a7 7 0 0 1 14 0"/><circle cx="12" cy="13" r="2.5"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>',
    lantern: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M13 3h6v3h-6z" fill="#3a2a22"/><rect x="7" y="6" width="18" height="21" rx="9" fill="#e8553b"/><path d="M8 11.5h16M7.4 16.5h17.2M8 21.5h16" stroke="#b83a26" stroke-width="1.2"/><path d="M13 27h6v2.5h-6z" fill="#3a2a22"/><ellipse cx="13" cy="14" rx="2.6" ry="5" fill="#ffb27a" opacity=".55"/><text x="16" y="20.5" font-size="8.5" font-weight="900" text-anchor="middle" fill="#fff4e0">日</text></svg>',
    train: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9 29l3-4M23 29l-3-4" stroke="#c9d3f5" stroke-width="2.2" stroke-linecap="round"/><rect x="7" y="3" width="18" height="22" rx="6" fill="#ffd36b"/><rect x="10" y="7" width="12" height="7.5" rx="2.2" fill="#1d2b53"/><path d="M7 18h18" stroke="#e8a93a" stroke-width="1.4"/><circle cx="11.5" cy="21" r="1.7" fill="#fff4e0"/><circle cx="20.5" cy="21" r="1.7" fill="#fff4e0"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.6A8.2 8.2 0 0 1 9.4 4 8.4 8.4 0 1 0 20 14.6z"/></svg>',
    cards: '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="5" y="8" width="18" height="20" rx="3" fill="#8fa3e6"/><rect x="9" y="4" width="18" height="20" rx="3" fill="#fff"/><path d="M13 14l3 3 6-6" stroke="#1d2b53" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>',
    replay: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>',
    hint: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/></svg>',
    brush: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4l6 6-8.5 8.5-6-6z"/><path d="M5.5 12.5C3 13 3 16 2 21c5-1 8-1 8.5-3.5"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2z"/><path d="M12 6v14"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
    skip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5l8 7-8 7zM16 5v14"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>',
  };

  const SKILL = {
    read: { glyph: '読', label: N_('Read'), icon: ICON.book, verb: N_('Learn & Read') },
    speak: { glyph: '話', label: N_('Speak'), icon: ICON.chat, verb: N_('Speak Aloud') },
    write: { glyph: '書', label: N_('Write'), icon: ICON.brush, verb: N_('Write It') },
  };

  /** Petal confetti on a canvas, for celebrations. */
  function petals(canvas, ms = 2600) {
    if (!canvas || root.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    const dpr = root.devicePixelRatio || 1;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.scale(dpr, dpr);
    const cols = ['#f6a8bf', '#ffd0dc', '#ffd166', '#ffffff', '#e2553d'];
    const ps = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: -20 - Math.random() * H * 0.6, r: 3 + Math.random() * 4, vy: 1.2 + Math.random() * 2, vx: -0.8 + Math.random() * 1.6, a: Math.random() * 6, va: -0.08 + Math.random() * 0.16, c: cols[Math.floor(Math.random() * cols.length)] }));
    const start = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, W, H);
      ps.forEach((p) => {
        p.x += p.vx + Math.sin((t + p.r * 100) / 500) * 0.6; p.y += p.vy; p.a += p.va;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      });
      if (t - start < ms) requestAnimationFrame(frame); else ctx.clearRect(0, 0, W, H);
    })(start);
  }

  NN.art = { hero, fit, fitAll, cat, stamp, ICON, SKILL, petals, timeOfDay, GREETING };
})(typeof window !== 'undefined' ? window : globalThis);
