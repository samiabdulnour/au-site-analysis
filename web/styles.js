/* The styles page (/styles): Flamingo, Kingfisher, Heron and Canary.

   Three kinds of animation, all from this file and none needing a library:

   [data-wipe]     one real sheet wiping through the four styles, a rule
                   sweeping across as the next style is revealed under it;
                   after the four it moves on to another sheet.
   [data-concept]  a small made-up block (lots, buildings, a site, a park,
                   contours, a railway) drawn by each style's rules, building
                   itself up the way the style draws: Flamingo's tints settle,
                   Kingfisher's lines are plotted, Heron's hatches then its one
                   colour, Canary's zones one code at a time. Same geometry in
                   all four, so the difference is only the style.
   [data-flip]     the style's real pages turning, gif-like, one cut at a time.

   The sheets are the generator's samples (web/samples, `npm run samples`).
   SAMPLES and SAMPLE_Q can be set on window before this file loads, so
   another site (loriini.app) can serve the same page from its own copies.
   Everything runs only while on screen, and holds still when the device asks
   for less motion. */

(() => {
  const BASE = window.STYLES_SAMPLES || '/samples/';
  const Q = window.STYLES_SAMPLE_Q ?? '?r=3';
  const STYLES = ['flamingo', 'kingfisher', 'heron', 'canary'];
  const LABEL = { flamingo: 'Flamingo', kingfisher: 'Kingfisher', heron: 'Heron', canary: 'Canary' };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const src = (name, style) => BASE + name + '-' + style + '.jpg' + Q;

  // Calls back while the element is on screen (true) and off it (false).
  const onScreen = (el, fn) => {
    if (!('IntersectionObserver' in window)) { fn(true); return; }
    new IntersectionObserver((es) => es.forEach((e) => fn(e.isIntersecting)), { threshold: 0.15 }).observe(el);
  };
  const load = (url) => new Promise((res) => {
    const i = new Image();
    i.onload = i.onerror = () => (i.decode ? i.decode().catch(() => {}).then(() => res(url)) : res(url));
    i.src = url;
  });

  /* ---- the wipe ------------------------------------------------------------ */

  const WIPE_SHEETS = [
    ['result-feasibility-5', 'Feasibility'],
    ['result-slides-10', 'Site report'],
    ['result-context-2000-north', 'Context sheet'],
    ['result-site-500-north', 'Site sheet'],
  ];
  const WIPE_HOLD = 2200, WIPE_MS = 900;

  function wipe(fig) {
    const picks = [...document.querySelectorAll('[data-pick]')];
    const stage = document.createElement('div');
    stage.className = 'wipe-stage';
    const edge = document.createElement('div');
    edge.className = 'wipe-edge';
    const cap = document.createElement('figcaption');
    fig.append(stage, cap);
    stage.append(edge);
    let sheet = 0, style = 0, timer = 0, busy = false, visible = false;
    const top = () => stage.querySelector('img:last-of-type');

    const mark = () => {
      picks.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pick === STYLES[style])));
      cap.textContent = WIPE_SHEETS[sheet][1] + ' in ' + LABEL[STYLES[style]];
    };
    const show = async (s, st, animate) => {
      busy = true;
      const url = src(WIPE_SHEETS[s][0], STYLES[st]);
      await load(url);
      const img = document.createElement('img');
      img.alt = WIPE_SHEETS[s][1] + ' drawn in ' + LABEL[STYLES[st]] + '.';
      img.src = url;
      sheet = s; style = st;
      if (!animate || still) {
        stage.querySelectorAll('img').forEach((o) => o.remove());
        stage.insertBefore(img, edge);
        mark(); busy = false; return;
      }
      img.className = 'wiping';
      stage.insertBefore(img, edge);
      edge.classList.remove('sweep'); void edge.offsetWidth; edge.classList.add('sweep');
      mark();
      await new Promise((r) => setTimeout(r, WIPE_MS));
      img.className = '';
      [...stage.querySelectorAll('img')].slice(0, -1).forEach((o) => o.remove());
      busy = false;
    };
    const next = () => {
      let st = style + 1, s = sheet;
      if (st >= STYLES.length) { st = 0; s = (sheet + 1) % WIPE_SHEETS.length; }
      return show(s, st, true);
    };
    const loop = () => {
      clearTimeout(timer);
      if (!visible || still) return;
      timer = setTimeout(async () => { await next(); loop(); }, WIPE_HOLD);
    };
    picks.forEach((b) => b.addEventListener('click', async () => {
      const st = STYLES.indexOf(b.dataset.pick);
      if (busy || st === style) return;
      clearTimeout(timer);
      await show(sheet, st, true);
      loop();
    }));
    show(0, 0, false).then(() => onScreen(fig, (v) => { visible = v; v ? loop() : clearTimeout(timer); }));
  }

  /* ---- the flip books ------------------------------------------------------ */

  const FLIP_PAGES = [
    ['result-context-2000-north', 'Context sheet'],
    ['result-site-500-north', 'Site sheet'],
    ['result-feasibility-cover', 'Feasibility'],
    ['result-feasibility-5', 'Massing'],
    ['result-feasibility-15', 'Shadows'],
    ['result-slides-cover', 'Site report'],
    ['result-slides-9', 'Topography'],
    ['result-slides-10', 'Development activity'],
    ['result-slides-13', 'Built form'],
    ['result-slides-15', 'Green and public domain'],
  ];
  const FLIP_MS = 1000;

  function flip(fig) {
    const style = fig.dataset.flip;
    // Heron's context sheet keeps the office's colour palette; the rest of
    // Heron is black, grey and one colour, as its story says, so it starts there.
    const PAGES = style === 'heron' ? FLIP_PAGES.filter(([n]) => !n.startsWith('result-context')) : FLIP_PAGES;
    const img = document.createElement('img');
    const cap = document.createElement('figcaption');
    fig.append(img, cap);
    let i = 0, timer = 0, visible = false, started = false;
    const set = (n) => {
      const [name, label] = PAGES[n];
      img.src = src(name, style);
      img.alt = label + ' in ' + LABEL[style] + '.';
      cap.textContent = label;
    };
    const tick = () => {
      clearTimeout(timer);
      if (!visible || still) return;
      timer = setTimeout(async () => {
        const n = (i + 1) % PAGES.length;
        await load(src(PAGES[n][0], style));
        if (!visible) return;
        i = n; set(i); tick();
      }, FLIP_MS);
    };
    onScreen(fig, (v) => {
      visible = v;
      if (v && !started) { started = true; set(0); }
      v ? tick() : clearTimeout(timer);
    });
  }

  // The drawn block needs its place (web/styles-town.js) loaded first.
  if (window.STYLES_TOWN) {
  /* ---- the real place ------------------------------------------------------ */
  // A real block, drawn the same in every style: 6, 8, 10 Mary Street,
  // Lidcombe, one of the sample sites, its lots, zones, buildings, streets and
  // trees as the generator's kept data has them (web/styles-town.js, made by
  // scripts/styles_town.mjs). Pixels, north up, the site in the middle. The
  // data runs well past the frame so the tilted 3D view still fills it.

  const W = 400, H = 280;
  const f1 = (n) => Math.round(n * 10) / 10;
  const SRC = window.STYLES_TOWN;
  const pairs = (a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };
  const polyD = (pts) => 'M' + pts.map(([x, y]) => f1(x) + ' ' + f1(y)).join('L') + 'Z';
  const lineD = (pts) => 'M' + pts.map(([x, y]) => f1(x) + ' ' + f1(y)).join('L');
  const mid = (pts) => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  const bbox = (pts) => pts.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);
  // what shows in the plan view, with a margin
  const seen = (pts, m = 20) => { const b = bbox(pts); return b[2] > -m && b[0] < W + m && b[3] > -m && b[1] < H + m; };

  const TOWN = (() => {
    const site = pairs(SRC.site);
    const sc = mid(site);
    const dist = (pts) => { const c = mid(pts); return Math.hypot(c[0] - sc[0], c[1] - sc[1]); };
    const lots = SRC.lots.map((l) => { const pts = pairs(l.p); return { pts, d: polyD(pts), zone: l.z, r: dist(pts), seen: seen(pts) }; });
    const buildings = SRC.buildings.map((b) => { const pts = pairs(b.p); return { pts, d: polyD(pts), storeys: Math.min(12, b.h), zone: b.z, r: dist(pts), seen: seen(pts) }; });
    const roads = SRC.roads.map((r) => ({ pts: pairs(r.p), name: r.n, k: r.k }));
    const trees = SRC.trees.filter(([x, y]) => x > -40 && x < W + 40 && y > -40 && y < H + 40);
    // the frontage: the site's edges on the street, its middle and the way out
    const fe = SRC.front.map((i) => [site[i], site[(i + 1) % site.length]]);
    const fa = fe[0][0], fb = fe[fe.length - 1][1];
    const fm = [(fa[0] + fb[0]) / 2, (fa[1] + fb[1]) / 2];
    let nx = fb[1] - fa[1], ny = -(fb[0] - fa[0]); const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
    if ((fm[0] - sc[0]) * nx + (fm[1] - sc[1]) * ny < 0) { nx = -nx; ny = -ny; }
    return { site, siteD: polyD(site), sc: { x: sc[0], y: sc[1] }, lots, buildings, roads, trees, front: { m: fm, n: [nx, ny], name: SRC.frontName } };
  })();
  // The way everything arrives: outwards from the site, as a survey spreads.
  const wave = (r, base, rate = 2.2) => Math.round(base + Math.min(r, 320) * rate);

  // Animation helpers: each element says how it arrives and when.
  const fade = (d) => `class="cf" style="--d:${d}ms"`;
  const draw = (d) => `class="cl" pathLength="1" style="--d:${d}ms"`;
  const pop = (d) => `class="cp" style="--d:${d}ms"`;
  const P = (d, attrs, anim) => `<path d="${d}" ${attrs} ${anim}/>`;

  const hatch = (id, ink, w, gap, angle) =>
    `<pattern id="${id}" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse" patternTransform="rotate(${angle})"><path d="M0 0V${gap}" stroke="${ink}" stroke-width="${w}"/></pattern>`;
  const dots = (id, ink, r, gap) =>
    `<pattern id="${id}" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse"><circle cx="${gap / 2}" cy="${gap / 2}" r="${r}" fill="${ink}"/></pattern>`;
  // The aerial photo in grey, as Heron and Canary lay their sheets on it: a
  // mid grey with a fine photographic grain and the streets darker. It runs
  // past the frame for the 3D view.
  const GROUND = { x: -700, y: -600, w: 1800, h: 1500 };
  const aerial = (id) =>
    `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feColorMatrix type="saturate" values="0"/></filter>`;
  const ground = (id, base, d) =>
    `<g ${fade(d)}><rect x="${GROUND.x}" y="${GROUND.y}" width="${GROUND.w}" height="${GROUND.h}" fill="${base}"/><rect x="${GROUND.x}" y="${GROUND.y}" width="${GROUND.w}" height="${GROUND.h}" filter="url(#${id}a)" opacity=".16"/></g>` + roads('#8c8c8c', 13, d + 200);
  const text = (x, y, s, ink, size, anim, rot) =>
    `<text x="${x}" y="${y}" fill="${ink}" font-size="${size}" font-family="Arial Narrow, Arial, sans-serif" letter-spacing=".06em" text-anchor="middle"${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''} ${anim}>${s}</text>`;
  // The streets, along their centre lines.
  const roads = (ink, w, d) => `<g ${fade(d)} fill="none" stroke="${ink}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">` +
    TOWN.roads.map((r) => `<path d="${lineD(r.pts)}"/>`).join('') + '</g>';
  // The names of the streets in the frame, along the street, upright.
  const NAMES = (() => {
    const out = [], done = new Set();
    TOWN.roads.forEach((r) => {
      if (done.has(r.name)) return;
      let best = null;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [a, b] = [r.pts[i], r.pts[i + 1]];
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (m[0] < 70 || m[0] > W - 70 || m[1] < 24 || m[1] > H - 24 || len < 50) continue;
        const dd = Math.hypot(m[0] - TOWN.sc.x, m[1] - TOWN.sc.y);
        if (dd < 60) continue;
        if (!best || len > best.len) { let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180; best = { m, ang, len }; }
      }
      if (best) { done.add(r.name); out.push({ name: r.name, ...best }); }
    });
    return out;
  })();
  const streetNames = (ink, d) => NAMES.map((n) => text(f1(n.m[0]), f1(n.m[1] + 2.2), n.name, ink, 6, fade(d), f1(n.ang))).join('');

  const KF_RAMP = ['#3f63c9', '#1fa5a0', '#36a982', '#d9a12a', '#ee8a3a', '#e0505a', '#d95ba0', '#9466d6'];
  const kf = (n) => KF_RAMP[Math.max(0, Math.min(7, n - 1))];
  // each lot and building arrives with the wave
  const eachLot = (fn) => TOWN.lots.map(fn).join('');
  const eachBuilding = (fn) => TOWN.buildings.filter((b) => b.seen || b.r < 700).map(fn).join('');

  const DRAW = {
    flamingo(id) {
      const Z = { R2: ['#f7d3c6', 0.55], R3: ['#f3b8a4', 0.55], R4: ['#e8957c', 0.65], E1: ['#f1cf98', 0.6], E4: ['#d8c6e6', 0.6], SP2: ['#d9d9d9', 0.5], RE1: ['#5a9c89', 0.55] };
      const TEX = { R4: `url(#${id}l)`, E1: `url(#${id}d)`, RE1: `url(#${id}p)` };
      let s = `<defs>${hatch(id + 'l', '#b5614a', 0.5, 4, 45)}${dots(id + 'd', '#c49a52', 0.55, 4)}${dots(id + 'p', '#ffffff', 0.7, 4)}</defs>`;
      s += `<rect x="${GROUND.x}" y="${GROUND.y}" width="${GROUND.w}" height="${GROUND.h}" fill="#ffffff"/>`;
      s += eachLot((l) => { const [c, o] = Z[l.zone] ?? ['#e3e3e3', 0.5]; const d = wave(l.r, 1500, 1.6); return `<g ${fade(d)}>${P(l.d, `fill="${c}" fill-opacity="${o}"`, '')}${TEX[l.zone] ? P(l.d, `fill="${TEX[l.zone]}"`, '') : ''}</g>`; });
      s += eachLot((l) => P(l.d, 'fill="none" stroke="#ffffff" stroke-width=".8"', fade(wave(l.r, 1600, 1.6))));
      s += eachBuilding((b) => P(b.d, 'fill="#ffffff" stroke="#1c1c1c" stroke-width=".5"', pop(wave(b.r, 150))));
      s += P(TOWN.siteD, 'fill="#e8705a" fill-opacity=".6" stroke="#e8705a" stroke-width="1.4"', pop(3000));
      s += streetNames('#5f9a58', 2400);
      return s;
    },

    kingfisher(id) {
      const Z = { R2: '#d95ba0', R3: '#e58fc0', R4: '#5fb7bd', E1: '#ef9a7f', E4: '#9466d6', SP2: '#9b4f9e', RE1: '#36a982' };
      let s = '<defs>' + Object.entries(Z).map(([z, c]) => hatch(id + z, c, 0.45, z === 'RE1' ? 5 : 7, 45)).join('') + '</defs>';
      s += `<rect x="${GROUND.x}" y="${GROUND.y}" width="${GROUND.w}" height="${GROUND.h}" fill="#ffffff"/>`;
      // The ground: each zone hatched in its colour, as a plotter would.
      s += eachLot((l) => P(l.d, `fill="url(#${id}${Z[l.zone] ? l.zone : 'R4'})" opacity=".75"`, fade(wave(l.r, 1500, 1.6))));
      s += eachLot((l) => P(l.d, 'fill="none" stroke="#7fbcc0" stroke-width=".6"', l.seen ? draw(wave(l.r, 150)) : fade(wave(l.r, 150))));
      s += eachBuilding((b) => P(b.d, `fill="#ffffff" stroke="${kf(b.storeys)}" stroke-width="1.1"`, b.seen ? draw(wave(b.r, 400)) : fade(wave(b.r, 400))));
      s += P(TOWN.siteD, 'fill="none" stroke="#e0705a" stroke-width="2"', draw(3200));
      s += streetNames('#e39a6f', 2400);
      return s;
    },

    heron(id) {
      const TEX = { R2: `url(#${id}h1)`, R3: `url(#${id}h1)`, R4: `url(#${id}h2)`, E1: `url(#${id}h3)`, E4: `url(#${id}h3)`, RE1: `url(#${id}h4)`, SP2: `url(#${id}h4)` };
      let s = `<defs>${aerial(id + 'a')}${hatch(id + 'h1', '#1a1a1a', 0.45, 5, 45)}${hatch(id + 'h2', '#1a1a1a', 0.45, 3, -45)}${hatch(id + 'h3', '#1a1a1a', 0.45, 4, 0)}${dots(id + 'h4', '#1a1a1a', 0.6, 3.5)}</defs>`;
      s += ground(id, '#c4c4c4', 200);
      s += eachLot((l) => P(l.d, `fill="${TEX[l.zone] ?? TEX.R3}" opacity=".5"`, fade(wave(l.r, 1700, 1.6))));
      s += eachLot((l) => P(l.d, 'fill="none" stroke="#ffffff" stroke-width="1.2"', l.seen ? draw(wave(l.r, 300)) : fade(wave(l.r, 300))));
      s += eachBuilding((b) => P(b.d, 'fill="#e6e6e6" fill-opacity=".9" stroke="#1a1a1a" stroke-width=".6"', pop(wave(b.r, 600))));
      s += streetNames('#ffffff', 2400);
      s += `<g class="cs" style="--d:3200ms">${P(TOWN.siteD, 'fill="#e8962e" fill-opacity=".6" stroke="#e8962e" stroke-width="1.8"', '')}</g>`;
      return s;
    },

    canary(id) {
      const Z = { R2: '#ffa6a3', R3: '#ff776e', R4: '#ff483b', E1: '#99ccff', E4: '#9999ff', SP1: '#ffffa0', SP2: '#ffff70', RE1: '#55ff00' };
      let s = `<defs>${aerial(id + 'a')}</defs>`;
      s += ground(id, '#bdbdbd', 200);
      // As the Canary site sheet: a light wash of the LEP colour over the
      // photo, the buildings left as the photo shows them, outlined in white.
      s += eachLot((l) => P(l.d, `fill="${Z[l.zone] ?? '#d9d9d9'}" fill-opacity=".34"`, fade(wave(l.r, 1700, 1.6))));
      s += eachLot((l) => P(l.d, 'fill="none" stroke="#ffffff" stroke-width="1"', l.seen ? draw(wave(l.r, 300)) : fade(wave(l.r, 300))));
      s += eachBuilding((b) => P(b.d, 'fill="#ffffff" fill-opacity=".12" stroke="#ffffff" stroke-width=".8"', b.seen ? draw(wave(b.r, 600)) : fade(wave(b.r, 600))));
      // One label a zone, on its biggest lot in the frame.
      const best = {};
      TOWN.lots.forEach((l) => {
        const c = mid(l.pts), b = bbox(l.pts), a = (b[2] - b[0]) * (b[3] - b[1]);
        if (c[0] < 30 || c[0] > W - 30 || c[1] < 20 || c[1] > H - 20) return;
        if (Math.hypot(c[0] - TOWN.sc.x, c[1] - TOWN.sc.y) < 45) return;
        if (!best[l.zone] || a > best[l.zone].a) best[l.zone] = { a, c, r: l.r };
      });
      Object.entries(best).forEach(([z, { c, r }]) => {
        s += `<g ${pop(wave(r, 2000, 1.6))}><rect x="${f1(c[0] - 11)}" y="${f1(c[1] - 7)}" width="22" height="12" fill="#ffffff"/>${text(f1(c[0]), f1(c[1] + 1.6), z, '#1c1c1c', 7, '')}</g>`;
      });
      s += streetNames('#ffffff', 2800);
      s += `<g ${pop(3400)}>${P(TOWN.siteD, 'fill="none" stroke="#ffffff" stroke-width="3"', '')}${P(TOWN.siteD, 'fill="none" stroke="#d9452b" stroke-width="1.8" stroke-dasharray="5 2.5"', '')}</g>`;
      return s;
    },
  };

  /* ---- the site-analysis marks -------------------------------------------- */
  // The site sheet's own symbols, unit paths from src/render/climateSymbols.ts
  // (copied: this page is static). Each style draws them in its own pens,
  // as its site sheet does (template.ts, the site themes' looks).
  const SYM = {
    sun: 'M0.226,1.000L-0.193,1.000L-0.096,0.463L0.096,0.463L0.226,1.000M-0.567,0.847L-0.867,0.548L-0.395,0.259L-0.259,0.395L-0.567,0.847M0.571,0.844L0.259,0.395L0.395,0.259L0.867,0.548L0.571,0.844M0.002,0.301C-0.015,0.301 -0.031,0.300 -0.048,0.297C-0.174,0.277 -0.277,0.174 -0.297,0.048C-0.326,-0.140 -0.184,-0.301 0.002,-0.301C0.005,-0.301 0.009,-0.301 0.012,-0.301C0.166,-0.295 0.295,-0.166 0.301,-0.012C0.306,0.162 0.171,0.301 0.002,0.301M1.000,0.197L0.463,0.096L0.463,-0.096L1.000,-0.226L1.000,0.197M-1.000,0.197L-1.000,-0.226L-0.463,-0.096L-0.463,0.096L-1.000,0.197M0.395,-0.259L0.259,-0.395L0.548,-0.867L0.847,-0.567L0.395,-0.259M-0.395,-0.259L-0.844,-0.571L-0.548,-0.867L-0.259,-0.395L-0.395,-0.259M0.096,-0.463L-0.096,-0.463L-0.193,-1.000L0.226,-1.000ZM0.096,-0.463',
    wind: 'M-0.010,0.015C-0.010,0.014 -0.010,0.012 -0.010,0.011C-0.008,-0.148 0.142,-0.264 0.297,-0.318C0.144,-0.376 -0.001,-0.495 -0.001,-0.652C-0.001,-0.653 -0.001,-0.654 -0.001,-0.655C0.002,-0.942 0.378,-0.919 0.378,-0.694C0.378,-0.673 0.375,-0.651 0.368,-0.627L0.273,-0.628C0.275,-0.635 0.275,-0.641 0.275,-0.647C0.275,-0.733 0.146,-0.743 0.144,-0.638C0.144,-0.638 0.144,-0.637 0.144,-0.637C0.144,-0.485 0.438,-0.349 0.618,-0.346L0.617,-0.282C0.436,-0.284 0.138,-0.155 0.136,-0.002C0.136,-0.002 0.136,-0.001 0.136,-0.001C0.136,0.051 0.168,0.075 0.201,0.075C0.234,0.075 0.266,0.051 0.266,0.008C0.266,0.002 0.266,-0.003 0.265,-0.009L0.359,-0.008C0.365,0.014 0.368,0.035 0.368,0.054C0.368,0.169 0.273,0.230 0.179,0.227C0.084,0.224 -0.010,0.158 -0.010,0.015M0.539,0.035C0.542,-0.149 0.735,-0.295 0.815,-0.311C0.736,-0.329 0.549,-0.478 0.549,-0.662C0.549,-0.663 0.549,-0.664 0.549,-0.665L0.725,-0.663C0.725,-0.661 0.725,-0.659 0.725,-0.658C0.725,-0.461 0.881,-0.375 1.000,-0.341L0.999,-0.277C0.878,-0.246 0.718,-0.162 0.716,0.038ZM0.539,0.035M-1.000,0.728C-1.000,0.726 -1.000,0.725 -1.000,0.723C-0.998,0.564 -0.848,0.448 -0.693,0.394C-0.845,0.337 -0.991,0.218 -0.991,0.061C-0.991,0.059 -0.991,0.058 -0.991,0.057C-0.987,-0.230 -0.611,-0.206 -0.611,0.018C-0.611,0.039 -0.615,0.062 -0.622,0.086L-0.716,0.085C-0.715,0.078 -0.714,0.071 -0.714,0.065C-0.714,-0.020 -0.844,-0.030 -0.845,0.074C-0.845,0.075 -0.845,0.075 -0.845,0.076C-0.845,0.228 -0.552,0.364 -0.372,0.366L-0.373,0.431C-0.553,0.428 -0.852,0.558 -0.854,0.710C-0.854,0.711 -0.854,0.711 -0.854,0.712C-0.854,0.764 -0.821,0.788 -0.788,0.788C-0.756,0.788 -0.723,0.764 -0.723,0.720C-0.723,0.715 -0.724,0.709 -0.725,0.703L-0.630,0.705C-0.624,0.727 -0.622,0.748 -0.622,0.767C-0.622,0.881 -0.716,0.942 -0.811,0.940C-0.905,0.937 -1.000,0.870 -1.000,0.728M-0.450,0.748C-0.448,0.563 -0.254,0.417 -0.175,0.401C-0.253,0.383 -0.441,0.234 -0.441,0.051C-0.441,0.050 -0.441,0.049 -0.441,0.047L-0.265,0.050C-0.265,0.051 -0.265,0.053 -0.265,0.055C-0.265,0.251 -0.108,0.338 0.010,0.372L0.010,0.436C-0.111,0.467 -0.271,0.550 -0.274,0.750ZM-0.450,0.748',
    view: 'M1.000,0.562L0.396,0.251L0.395,-0.202L0.996,-0.518L1.000,0.562M0.703,-0.182C0.703,-0.182 0.702,-0.182 0.702,-0.182C0.589,-0.182 0.499,-0.090 0.499,0.022C0.499,0.135 0.591,0.225 0.703,0.225C0.703,0.225 0.703,0.225 0.704,0.225C0.816,0.225 0.907,0.133 0.907,0.021C0.906,-0.091 0.815,-0.182 0.703,-0.182M0.284,0.194L0.049,0.073C0.025,0.061 0.000,0.052 0.000,0.024C0.000,0.000 0.024,-0.009 0.049,-0.021L0.282,-0.144L0.284,0.194M0.697,0.122C0.645,0.122 0.603,0.080 0.602,0.022C0.602,-0.033 0.645,-0.075 0.696,-0.076C0.696,-0.076 0.697,-0.076 0.697,-0.076C0.754,-0.076 0.797,-0.033 0.797,0.021C0.797,0.079 0.755,0.122 0.697,0.122C0.697,0.122 0.697,0.122 0.697,0.122',
    raySun: 'M0.207,0.227C0.354,0.084 0.324,-0.174 0.143,-0.269C-0.007,-0.348 -0.187,-0.294 -0.267,-0.148C-0.444,0.176 -0.018,0.446 0.207,0.227M0.399,-0.931L0.143,-0.464C0.141,-0.461 0.142,-0.458 0.145,-0.456L0.306,-0.368C0.309,-0.367 0.312,-0.368 0.313,-0.370L0.569,-0.838C0.571,-0.841 0.570,-0.844 0.567,-0.845L0.406,-0.933C0.403,-0.935 0.400,-0.934 0.399,-0.931M-0.313,0.370L-0.569,0.838C-0.571,0.841 -0.570,0.844 -0.567,0.845L-0.406,0.933C-0.403,0.935 -0.400,0.934 -0.399,0.931L-0.143,0.464C-0.141,0.461 -0.142,0.458 -0.145,0.456L-0.306,0.368C-0.309,0.367 -0.312,0.368 -0.313,0.370M-0.931,-0.398L-0.464,-0.143C-0.461,-0.141 -0.458,-0.142 -0.456,-0.145L-0.368,-0.306C-0.367,-0.309 -0.368,-0.312 -0.370,-0.313L-0.838,-0.569C-0.841,-0.571 -0.844,-0.570 -0.845,-0.567L-0.933,-0.406C-0.935,-0.403 -0.934,-0.400 -0.931,-0.398M0.370,0.313L0.838,0.569C0.841,0.571 0.844,0.570 0.845,0.567L0.933,0.406C0.935,0.403 0.934,0.400 0.931,0.398L0.464,0.143C0.461,0.141 0.458,0.142 0.456,0.145L0.368,0.306C0.367,0.309 0.368,0.312 0.370,0.313M-0.377,-0.940L-0.227,-0.427C-0.226,-0.425 -0.223,-0.423 -0.220,-0.424L-0.043,-0.476C-0.040,-0.476 -0.038,-0.480 -0.039,-0.482L-0.189,-0.995C-0.190,-0.998 -0.193,-1.000 -0.196,-0.999L-0.374,-0.947C-0.377,-0.946 -0.378,-0.943 -0.377,-0.940M0.039,0.482L0.189,0.995C0.190,0.998 0.193,1.000 0.196,0.999L0.374,0.947C0.377,0.946 0.378,0.943 0.377,0.940L0.227,0.427C0.226,0.425 0.223,0.423 0.220,0.424L0.043,0.476C0.040,0.476 0.038,0.480 0.039,0.482M-0.940,0.377L-0.428,0.227C-0.425,0.226 -0.423,0.223 -0.424,0.220L-0.476,0.043C-0.476,0.040 -0.480,0.038 -0.482,0.039L-0.995,0.189C-0.998,0.190 -1.000,0.193 -0.999,0.196L-0.947,0.374C-0.946,0.377 -0.943,0.378 -0.940,0.377M0.482,-0.039L0.995,-0.189C0.998,-0.190 1.000,-0.193 0.999,-0.196L0.947,-0.374C0.946,-0.377 0.943,-0.378 0.940,-0.377L0.428,-0.227C0.425,-0.226 0.423,-0.223 0.424,-0.220L0.476,-0.043C0.476,-0.040 0.480,-0.038 0.482,-0.039',
    arrow: 'M0.316,-0.101L-0.248,-0.101L-0.248,0.101L0.316,0.101ZM0.740,-0.016C0.477,-0.118 0.248,-0.337 0.053,-0.644L0.230,-0.757C0.453,-0.436 0.709,-0.217 1.000,-0.101L1.000,0.101C0.709,0.217 0.453,0.436 0.231,0.757L0.053,0.644C0.248,0.337 0.477,0.118 0.740,0.015ZM-0.436,-0.101L-1.000,-0.100L-1.000,0.101L-0.436,0.101ZM-0.436,-0.101',
    noise: 'M-0.984,0.012L-0.750,-0.109L-0.250,0.564L0.250,-0.076L0.750,0.531L1.016,0.012L0.984,-0.012L0.750,0.109L0.250,-0.564L-0.250,0.076L-0.750,-0.531L-1.016,-0.012Z',
  };

  // When each feature arrives, in ms from the start, and what the caption
  // under the drawing calls it. The 3D view follows the marks; the drawing
  // fades back to white before it starts again.
  const T = { zoom: 3600, sun: 4400, wind: 6400, view: 7800, noise: 9000, trees: 9900, tilt: 12000, rise: 1300, pages: 20000 };
  const CAPTIONS = [
    [0, '6, 8, 10 Mary Street, Lidcombe'], [1600, 'Lots, buildings and zones'], [3000, 'The site'],
    [T.sun, 'Sun path, summer and winter'], [T.wind, 'Winds'], [T.view, 'Views'], [T.noise, 'Noise'],
    [T.trees, 'Trees'], [T.tilt, '3D view'], [T.tilt + 3400, 'The proposal, floor by floor'],
  ];

  // The animation goes on a group round the symbol: a CSS transform would
  // replace the symbol's own placing transform.
  const sym = (d, x, y, size, rot, fill, edge, ew, anim) =>
    `<g ${anim}><path d="${d}" transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(rot)}) scale(${size})" fill="${fill}"${edge ? ` stroke="${edge}" stroke-width="${Math.round(ew / size * 1000) / 1000}" stroke-linejoin="round"` : ''}/></g>`;
  const polar = (az, r) => [TOWN.sc.x + r * Math.sin(az * Math.PI / 180), TOWN.sc.y - r * Math.cos(az * Math.PI / 180)];
  // An arc about the site from azimuth a0 to a1, stepping down (a1 < a0).
  const arc = (a0, a1, r) => {
    let d = '';
    for (let a = a0; a >= a1 - 0.01; a -= 3) { const [x, y] = polar(a, r); d += (d ? 'L' : 'M') + f1(x) + ' ' + f1(y); }
    return d;
  };
  // A dashed or dotted line drawn along its length: a solid copy plotted in a
  // mask uncovers it, as the dashes themselves can't carry the drawing.
  let maskN = 0;
  const reveal = (d, attrs, delay, width = 12) => {
    const id = 'rv' + (maskN++);
    return `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><path d="${d}" fill="none" stroke="#fff" stroke-width="${width}" ${draw(delay)}/></mask><path d="${d}" ${attrs} mask="url(#${id})"/>`;
  };
  const label = (x, y, lines, ink, d, size = 4.4) =>
    `<g ${fade(d)}>${lines.map((l, k) => text(f1(x), f1(y + k * size * 1.15), l, ink, size, '')).join('')}</g>`;

  // The heron's crown sun and telescope, drawn as its site sheet draws them.
  const CROWN = (() => {
    let d = '';
    for (let k = 0; k < 32; k++) { const a = k * Math.PI / 16, r = k % 2 ? 0.74 : 1; d += (k ? 'L' : 'M') + f1(100 * r * Math.sin(a)) / 100 + ' ' + f1(-100 * r * Math.cos(a)) / 100; }
    return d + 'Z';
  })();
  const TELESCOPE = 'M0 -0.16L1 -0.3L1 0.3L0 0.16Z';

  // The site's climate, in each style's own marks (the site sheets: template.ts, the site themes' looks).
  // Sydney's sun crosses the north. Summer rises south of east and sets
  // south of west: the wide outer ring. Winter rises in the north-east and
  // sets in the north-west: the inner arc.
  const R_SUM = 80, R_WIN = 54;
  const SUNS = [[118, R_SUM, ['SUMMER', 'SUNRISE']], [-118, R_SUM, ['SUMMER', 'SUNSET']], [62, R_WIN, ['WINTER', 'SUNRISE']], [-62, R_WIN, ['WINTER', 'SUNSET']]];
  const WINDS = [[48, ['NE SUMMER', 'SEA BREEZE']], [228, ['W & SW', 'WINTER WINDS']], [160, ['S & SE COOL', 'SUMMER WIND']]];
  // Points along a line every `step` px, with the line's heading, in the frame.
  const along = (pts, step) => {
    const out = []; let carry = step / 2;
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (let t = carry; t < len; t += step) { const x = a[0] + (b[0] - a[0]) * t / len, y = a[1] + (b[1] - a[1]) * t / len; if (x > 4 && x < W - 4 && y > 4 && y < H - 4) out.push([x, y, ang]); }
      carry = (carry - len) % step; if (carry < 0) carry += step;
    }
    return out;
  };
  // The noise comes off the busiest street in the frame.
  const NOISY = (() => {
    const inFrame = TOWN.roads.filter((r) => along(r.pts, 10).length > 8);
    const k = Math.min(...inFrame.map((r) => r.k));
    return inFrame.filter((r) => r.k === k);
  })();
  const noiseAt = (step) => NOISY.flatMap((r) => along(r.pts, step)).filter(([x, y]) => Math.hypot(x - TOWN.sc.x, y - TOWN.sc.y) > 30);
  const noiseD = NOISY.map((r) => lineD(r.pts)).join('');
  // The view from the site, out over its street.
  const VIEW = (() => { const { m, n } = TOWN.front; return [m[0] + n[0] * 3, m[1] + n[1] * 3, Math.atan2(n[1], n[0]) * 180 / Math.PI]; })();

  function marks(style) {
    const sc = TOWN.sc;
    let s = '';
    const sunLabel = (ink) => SUNS.forEach(([az, r, l], i) => { const [x, y] = polar(az, r); s += label(x, y + 11, l, ink, T.sun + 900 + i * 150); });

    if (style === 'flamingo') {
      s += reveal(arc(118, -118, R_SUM), 'fill="none" stroke="#f5b400" stroke-width="1.2" stroke-dasharray="5 3"', T.sun);
      s += reveal(arc(242, 118, R_SUM), 'fill="none" stroke="#5ba8e1" stroke-width="1.2" stroke-dasharray="5 3"', T.wind);
      s += reveal(arc(62, -62, R_WIN), 'fill="none" stroke="#f5b400" stroke-width="1.5" stroke-dasharray=".1 2.6" stroke-linecap="round"', T.sun + 400);
      SUNS.forEach(([az, r], i) => { const [x, y] = polar(az, r); s += sym(SYM.sun, x, y, 6.5, 0, '#f0a21a', null, 0, pop(T.sun + 700 + i * 150)); });
      sunLabel('#d48f00');
      WINDS.forEach(([az, l], i) => { const [x, y] = polar(az, R_SUM + 4); s += sym(SYM.wind, x, y, 8, 0, '#5ba8e1', null, 0, pop(T.wind + 200 + i * 250)); s += label(x, y + 13, l, '#3d8fd1', T.wind + 350 + i * 250); });
      { const [x, y, rot] = VIEW; s += sym(SYM.view, x, y, 10, rot, '#2e9257', null, 0, pop(T.view)); s += label(x + 20 * Math.cos(rot * Math.PI / 180) , y + 20 * Math.sin(rot * Math.PI / 180) + 8, ['STREET VIEW'], '#2e9257', T.view + 150); }
      noiseAt(44).forEach(([x, y, a], i) => { s += sym(SYM.noise, x, y, 6, a * 180 / Math.PI, '#3f6fc2', null, 0, pop(T.noise + i * 60)); });
    }

    if (style === 'kingfisher') {
      s += `<defs><pattern id="kfsun" width="2.2" height="2.2" patternUnits="userSpaceOnUse"><circle cx="1.1" cy="1.1" r=".55" fill="#e8835e"/></pattern>` +
        `<pattern id="kfwind" width="2.2" height="2.2" patternUnits="userSpaceOnUse"><circle cx="1.1" cy="1.1" r=".55" fill="#5b8fd6"/></pattern>` +
        `<pattern id="kfnoise" width="2.4" height="2.4" patternUnits="userSpaceOnUse"><circle cx="1.2" cy="1.2" r=".6" fill="#365696"/></pattern></defs>`;
      s += reveal(arc(118, -118, R_SUM), 'fill="none" stroke="url(#kfsun)" stroke-width="7" opacity=".85"', T.sun, 14);
      s += reveal(arc(62, -62, R_WIN), 'fill="none" stroke="url(#kfsun)" stroke-width="5" opacity=".85"', T.sun + 400, 12);
      SUNS.forEach(([az, r], i) => { const [x, y] = polar(az, r); s += sym(SYM.raySun, x, y, 5, 0, '#e8835e', null, 0, pop(T.sun + 700 + i * 150)); });
      sunLabel('#d27b63');
      WINDS.forEach(([az, l], i) => {
        s += reveal(arc(az + 18, az - 18, R_SUM + 10), 'fill="none" stroke="url(#kfwind)" stroke-width="7"', T.wind + i * 250, 14);
        const [x, y] = polar(az, R_SUM + 10);
        s += sym(SYM.arrow, x, y, 5, az + 90, '#ffffff', '#5b8fd6', 0.5, pop(T.wind + 400 + i * 250));
        const [lx, ly] = polar(az, R_SUM + 24);
        s += label(lx, ly, l, '#5b8fd6', T.wind + 450 + i * 250);
      });
      { const [x, y, rot] = VIEW; s += sym(SYM.view, x, y, 10, rot, '#6fb88c', null, 0, pop(T.view)); }
      s += reveal(noiseD, 'fill="none" stroke="url(#kfnoise)" stroke-width="8"', T.noise, 10);
    }

    if (style === 'heron') {
      // The summer ring whole, white with a black edge, its hours marked; winter a broken arc.
      s += reveal(arc(360, 0, R_SUM), 'fill="none" stroke="#1a1a1a" stroke-width="3.2"', T.sun, 10);
      s += reveal(arc(360, 0, R_SUM), 'fill="none" stroke="#ffffff" stroke-width="2"', T.sun, 10);
      [[0, '12PM'], [30, '11AM'], [60, '10AM'], [-30, '1PM'], [-60, '2PM'], [-90, '3PM'], [90, '9AM']].forEach(([az, h], i) => {
        const [x, y] = polar(az, R_SUM); const [lx, ly] = polar(az, R_SUM + 7);
        s += `<g ${fade(T.sun + 600 + i * 60)}><circle cx="${f1(x)}" cy="${f1(y)}" r="1.3" fill="#ffffff" stroke="#1a1a1a" stroke-width=".4"/>${text(f1(lx), f1(ly + 1.6), h, '#1a1a1a', 4, '')}</g>`;
      });
      s += reveal(arc(62, -62, R_WIN), 'fill="none" stroke="#1a1a1a" stroke-width="2.6" stroke-dasharray="3 1.6"', T.sun + 400);
      s += reveal(arc(62, -62, R_WIN), 'fill="none" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="3 1.6"', T.sun + 400);
      SUNS.forEach(([az, r], i) => {
        const [x, y] = polar(az, r);
        s += `<g ${pop(T.sun + 700 + i * 150)}><path d="${CROWN}" transform="translate(${f1(x)} ${f1(y)}) scale(8)" fill="#ffffff" stroke="#1a1a1a" stroke-width=".07"/><circle cx="${f1(x)}" cy="${f1(y)}" r="4.2" fill="#ffffff" stroke="#1a1a1a" stroke-width=".55"/></g>`;
      });
      sunLabel('#1a1a1a');
      WINDS.forEach(([az, l], i) => {
        const [x, y] = polar(az, R_SUM + 14);
        [-4, 4].forEach((o, k) => {
          const [ox, oy] = [x + o * Math.cos(az * Math.PI / 180), y + o * Math.sin(az * Math.PI / 180)];
          s += sym(SYM.arrow, ox, oy, 8, az + 90, '#ffffff', '#1a1a1a', 0.5, pop(T.wind + i * 250 + k * 80));
        });
        const [lx, ly] = polar(az, R_SUM + 28);
        s += label(lx, ly, l, '#1a1a1a', T.wind + 300 + i * 250);
      });
      { const [x, y, rot] = VIEW;
        s += `<g ${pop(T.view)}><path d="${TELESCOPE}" transform="translate(${f1(x)} ${f1(y)}) rotate(${rot}) scale(16)" fill="#ffffff" stroke="#1a1a1a" stroke-width=".04"/>` +
          `<path d="M.33 -.2V.2M.66 -.25V.25" transform="translate(${f1(x)} ${f1(y)}) rotate(${rot}) scale(16)" stroke="#1a1a1a" stroke-width=".04"/></g>`;
      }
      s += `<path d="${noiseD}" fill="none" stroke="#1a1a1a" stroke-opacity=".22" stroke-width="7" ${fade(T.noise)}/>`;
    }

    if (style === 'canary') {
      s += `<defs>${hatch('cnw', '#1c1c1c', 0.5, 1.6, 45)}</defs>`;
      s += reveal(arc(360, 0, R_SUM), 'fill="none" stroke="#1c1c1c" stroke-width=".9"', T.sun, 6);
      s += reveal(arc(360, 0, R_WIN + 8), 'fill="none" stroke="#1c1c1c" stroke-width=".7" stroke-dasharray="3 2"', T.sun + 400, 6);
      SUNS.forEach(([az, r], i) => { const rr = r === R_WIN ? R_WIN + 8 : r; const [x, y] = polar(az, rr); s += sym(SYM.raySun, x, y, 5, 0, '#ffffff', '#1c1c1c', 0.45, pop(T.sun + 700 + i * 150)); });
      SUNS.forEach(([az, r, l], i) => { const rr = r === R_WIN ? R_WIN + 8 : r; const [x, y] = polar(az, rr); s += label(x, y + 11, l, '#1c1c1c', T.sun + 900 + i * 150); });
      WINDS.forEach(([az, l], i) => {
        s += reveal(arc(az + 16, az - 16, R_SUM + 5), 'fill="none" stroke="url(#cnw)" stroke-width="5"', T.wind + i * 250);
        const [lx, ly] = polar(az, R_SUM + 18);
        s += label(lx, ly, l, '#1c1c1c', T.wind + 300 + i * 250);
      });
      { const az = VIEW[2] + 90;
        s += reveal(arc(az + 14, az - 14, R_SUM - 7), 'fill="none" stroke="#1c1c1c" stroke-width="5"', T.view);
        s += reveal(arc(az + 13.5, az - 13.5, R_SUM - 7), 'fill="none" stroke="#ffffff" stroke-width="3.6"', T.view);
        const [lx, ly] = polar(az, R_SUM - 17);
        s += label(lx, ly, ['STREET VIEW'], '#1c1c1c', T.view + 200); }
      { let d = ''; NOISY.forEach((r) => along(r.pts, 3).forEach(([x, y, a], k) => { const o = k % 2 ? 2.5 : -2.5; d += (k ? 'L' : 'M') + f1(x - Math.sin(a) * o) + ' ' + f1(y + Math.cos(a) * o); }));
        s += P(d, 'fill="none" stroke="#3b4f8a" stroke-width=".7"', fade(T.noise)); }
    }
    return s;
  }

  // The real trees, in plan and standing in the 3D view.
  const TREES = TOWN.trees;
  const TREE_INK = {
    flamingo: { tree: '#5a9c89', treeEdge: '#3f7f6d' }, kingfisher: { tree: '#ffffff', treeEdge: '#36a982' },
    heron: { tree: '#ffffff', treeEdge: '#1a1a1a' }, canary: { tree: '#8bdc5a', treeEdge: '#4fae2a' },
  };
  const treesPlan = (style) => {
    const K = TREE_INK[style];
    return TREES.map(([x, y, rr], i) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(rr)}" fill="${K.tree}" stroke="${K.treeEdge}" stroke-width=".6" ${pop(T.trees + Math.round(Math.hypot(x - TOWN.sc.x, y - TOWN.sc.y) * 3))}/>`).join('');
  };

  /* ---- the 3D view --------------------------------------------------------- */
  // The plan turns and tilts into a map-like 3D view (CSS, .tilt .plan) and the
  // buildings rise out of their footprints. TILT is that same transform, so
  // the buildings stand exactly on the tilted plan.
  const TILT = { cx: TOWN.sc.x, cy: TOWN.sc.y, tx: 200, ty: 150, sx: 1.2, sy: 0.66, a: 30 * Math.PI / 180 };
  const proj = (x, y) => {
    const dx = x - TILT.cx, dy = y - TILT.cy;
    const c = Math.cos(TILT.a), s = Math.sin(TILT.a);
    return [TILT.tx + TILT.sx * (dx * c - dy * s), TILT.ty + TILT.sy * (dx * s + dy * c)];
  };
  const STOREY = 3.2 * SRC.pxm * TILT.sx * 0.8;   // px a 3.2 m storey stands in the 3D view
  const inView = ([x, y]) => x > -30 && x < W + 30 && y > -10 && y < H + 160;

  const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * k)); return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join(''); };
  const LEP = { R2: '#ffa6a3', R3: '#ff776e', R4: '#ff483b', E1: '#99ccff', E4: '#9999ff', SP1: '#ffffa0', SP2: '#ffff70', RE1: '#55ff00' };
  // The town as the report's Built form page draws it: coloured by storeys,
  // 1-2, 3-4, 5-8, 9-15, 16 and more, in each style's own colours.
  const band = (n) => (n <= 2 ? 0 : n <= 4 ? 1 : n <= 8 ? 2 : n <= 15 ? 3 : 4);
  const darken = (hex, k) => { const n = parseInt(hex.slice(1), 16); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - k)).toString(16).padStart(2, '0')).join(''); };
  const FL_BANDS = ['#c4b8ee', '#a9c4ec', '#a6dccf', '#f6d26b', '#f4b07a'];
  const CN_BANDS = ['#3f6fcf', '#58c91e', '#f5c400', '#e3261b', '#8f1f1a'];
  const KF_BANDS = ['#9466d6', '#36a982', '#1fa5a0', '#ee8a3a', '#e0505a'];
  const MASS = {
    flamingo:   (b) => { const c = FL_BANDS[band(b.storeys)]; return { top: shade(c, 0.35), lit: c, dark: darken(c, 0.12), edge: '#d2952d', ew: 0.45 }; },
    kingfisher: (b) => ({ top: '#ffffff', lit: '#ffffff', dark: '#ffffff', edge: KF_BANDS[band(b.storeys)], ew: 0.7 }),
    heron:      (b) => ({ top: '#ffffff', lit: '#ffffff', dark: 'url(#hxw)', edge: '#1a1a1a', ew: 0.4 }),
    canary:     (b) => { const c = CN_BANDS[band(b.storeys)]; return { top: shade(c, 0.2), lit: c, dark: darken(c, 0.18), edge: darken(c, 0.4), ew: 0.3 }; },
  };
  const SITE_MASS = {
    flamingo:   { top: '#f6c9d0', lit: '#eaa0ac', dark: '#d9808e', edge: '#d2952d', ew: 0.9, storeys: 9 },
    kingfisher: { top: '#ffffff', lit: '#ffffff', dark: '#ffffff', edge: '#e0705a', ew: 1.4, storeys: 9 },
    heron:      { top: '#ffffff', lit: '#ffffff', dark: 'url(#hxw)', edge: '#1a1a1a', ew: 0.9, storeys: 9 },
    canary:     { top: '#e58a78', lit: '#c8553f', dark: '#a9432f', edge: '#6e2a1d', ew: 0.5, storeys: 9 },
  };

  // A footprint raised to its height: the walls that face the viewer, then the roof.
  function prism(pts, storeys, ink, lift = 0) {
    let base = pts.map(([a, b]) => { const [px, py] = proj(a, b); return [px, py - lift]; });
    let area = 0; base.forEach((p, i) => { const q = base[(i + 1) % base.length]; area += p[0] * q[1] - q[0] * p[1]; });
    if (area < 0) base = base.reverse();   // clockwise on screen (y down)
    const up = storeys * STOREY;
    const top = base.map(([a, b]) => [a, b - up]);
    let faces = '';
    for (let i = 0; i < base.length; i++) {
      const a = base[i], b = base[(i + 1) % base.length];
      const nx = b[1] - a[1], ny = -(b[0] - a[0]);
      if (ny <= 0) continue;                           // faces away from the viewer
      const pts4 = [a, b, [b[0], b[1] - up], [a[0], a[1] - up]];
      faces += `<path d="M${pts4.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L')}Z" fill="${nx > 0 ? ink.lit : ink.dark}"/>`;
    }
    faces += `<path d="M${top.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L')}Z" fill="${ink.top}"/>`;
    return { faces, depth: Math.max(...base.map((p) => p[1])), seen: base.some(inView) };
  }

  function axo(style) {
    const list = TOWN.buildings.map((b) => ({ ...prism(b.pts, b.storeys, MASS[style](b)), ink: MASS[style](b) })).filter((m) => m.seen);
    // The proposal goes up floor by floor on the site: each storey a slab set
    // down on the one below, its floor line left showing.
    const SM = SITE_MASS[style], c = [TOWN.sc.x, TOWN.sc.y];
    const foot = TOWN.site.map(([x, y]) => [c[0] + (x - c[0]) * 0.86, c[1] + (y - c[1]) * 0.86]);
    const floors = Array.from({ length: SM.storeys }, (_, k) => prism(foot, 1, SM, k * STOREY).faces);
    list.push({ faces: '', floors, depth: prism(foot, 1, SM).depth, ink: SM, site: true });
    const K = TREE_INK[style];
    TREES.forEach(([x, y, rr]) => {
      const [px, py] = proj(x, y);
      if (!inView([px, py])) return;
      const r = rr * 0.8;
      list.push({ faces: `<path d="M${f1(px)} ${f1(py)}v${f1(-r * 1.6)}" stroke="${K.treeEdge}" stroke-width=".7"/><circle cx="${f1(px)}" cy="${f1(py - r * 2.2)}" r="${f1(r * 0.85)}" fill="${K.tree}" stroke="${K.treeEdge}" stroke-width=".6"/>`, depth: py, ink: {}, tree: true });
    });
    list.sort((a, b) => a.depth - b.depth);
    return `<defs>${hatch('hxw', '#1a1a1a', 0.3, 1.6, 75)}</defs>` + list.map((m, i) => {
      if (m.site) {
        return `<g stroke="${m.ink.edge}" stroke-width="${m.ink.ew}" stroke-linejoin="round">` +
          m.floors.map((f, k) => `<g class="fl" style="--d:${T.rise + 2400 + k * 260}ms">${f}</g>`).join('') + '</g>';
      }
      const d = m.tree ? T.rise + 2000 : T.rise + Math.round(i * 1800 / list.length);
      const edge = m.tree ? '' : ` stroke="${m.ink.edge}" stroke-width="${m.ink.ew}" stroke-linejoin="round"`;
      return `<g class="pr" style="--d:${d}ms"${edge}>${m.faces}</g>`;
    }).join('');
  }

  // The plan builds, the marks arrive, the 3D view rises and holds, then the
  // style's real pages follow, and it starts again.
  const PAGE_MS = 4000;

  // Under the 3D town the zones give way to the report's plain ground and streets.
  const GROUND3D = { flamingo: ['#f9f5e4', '#dfe3f1'], canary: ['#fff8e1', '#d6d6d6'] };
  const ground3d = (style) => {
    const g = GROUND3D[style]; if (!g) return '';
    return `<g class="g3"><rect x="${GROUND.x}" y="${GROUND.y}" width="${GROUND.w}" height="${GROUND.h}" fill="${g[0]}"/>` +
      `<g fill="none" stroke="${g[1]}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round">${TOWN.roads.map((r) => `<path d="${lineD(r.pts)}"/>`).join('')}</g>` +
      `<g fill="none" stroke="#ffffff" stroke-width=".6">${TOWN.lots.map((l) => `<path d="${l.d}"/>`).join('')}</g></g>`;
  };

  function concept(fig) {
    const style = fig.dataset.concept, id = 'c' + style;
    fig.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true"><rect width="${W}" height="${H}" fill="#ffffff"/>` +
      `<g class="plan">${DRAW[style](id)}${ground3d(style)}${treesPlan(style)}<g class="marks">${marks(style)}</g></g><g class="axo">${axo(style)}</g></svg>` +
      '<div class="real" aria-hidden="true"></div><figcaption></figcaption>';
    const svg = fig.firstChild, cap = fig.lastChild, real = fig.children[1];
    // After the 3D view, the style's real pages, one after another.
    const PAGES = style === 'heron' ? FLIP_PAGES.filter(([n]) => !n.startsWith('result-context')) : FLIP_PAGES;
    real.innerHTML = PAGES.map(([n, l]) => `<img alt="" data-src="${src(n, style)}" data-label="${l}">`).join('');
    const imgs = [...real.children];
    // The camera closes in on the site while its marks are drawn (.zoom), so
    // they read at the size the site sheet gives them, then draws back into 3D.
    svg.style.setProperty('--zx', -TOWN.sc.x + 'px');
    svg.style.setProperty('--tcx', -TILT.cx + 'px'); svg.style.setProperty('--tcy', -TILT.cy + 'px');
    svg.style.setProperty('--tsx', TILT.sx); svg.style.setProperty('--tsy', TILT.sy);
    svg.style.setProperty('--zy', -(TOWN.sc.y + 10) + 'px');
    let timers = [];
    const clear = () => { timers.forEach(clearTimeout); timers = []; };
    const play = () => {
      clear();
      svg.classList.remove('play', 'zoom', 'tilt', 'out'); real.classList.remove('on'); imgs.forEach((im) => im.classList.remove('on'));
      cap.textContent = ''; void svg.getBoundingClientRect(); svg.classList.add('play');
      imgs.forEach((im) => { if (!im.src) im.src = im.dataset.src; });
      CAPTIONS.forEach(([t, word]) => timers.push(setTimeout(() => { cap.textContent = word; }, t)));
      timers.push(setTimeout(() => svg.classList.add('zoom'), T.zoom));
      timers.push(setTimeout(() => svg.classList.add('tilt'), T.tilt));
      imgs.forEach((im, k) => timers.push(setTimeout(() => {
        real.classList.add('on');
        imgs.forEach((o) => o.classList.toggle('on', o === im));
        cap.textContent = im.dataset.label;
      }, T.pages + k * PAGE_MS)));
      const end = T.pages + imgs.length * PAGE_MS;
      timers.push(setTimeout(() => { real.classList.remove('on'); svg.classList.add('out'); cap.textContent = ''; }, end));
      timers.push(setTimeout(play, end + 1200));
    };
    if (still) { svg.classList.add('done'); cap.textContent = 'Zones, buildings, contours, sun, winds, noise, views'; return; }
    onScreen(fig, (v) => { clear(); if (v) play(); });
  }

  document.querySelectorAll('[data-concept]').forEach(concept);
  }
  document.querySelectorAll('[data-flip]').forEach(flip);
  const w = document.querySelector('[data-wipe]');
  if (w) wipe(w);
})();
