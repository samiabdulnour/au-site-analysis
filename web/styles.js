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
  const FLIP_MS = 1600;

  function flip(fig) {
    const style = fig.dataset.flip;
    const img = document.createElement('img');
    const cap = document.createElement('figcaption');
    fig.append(img, cap);
    let i = 0, timer = 0, visible = false, started = false;
    const set = (n) => {
      const [name, label] = FLIP_PAGES[n];
      img.src = src(name, style);
      img.alt = label + ' in ' + LABEL[style] + '.';
      cap.textContent = label;
    };
    const tick = () => {
      clearTimeout(timer);
      if (!visible || still) return;
      timer = setTimeout(async () => {
        const n = (i + 1) % FLIP_PAGES.length;
        await load(src(FLIP_PAGES[n][0], style));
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

  /* ---- the made-up block --------------------------------------------------- */

  // A seeded random, so every visit draws the same block.
  const rng = (seed) => () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const W = 400, H = 280;
  const rect = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}z`;
  const f1 = (n) => Math.round(n * 10) / 10;

  // One town for all four styles.
  const TOWN = (() => {
    const r = rng(7);
    const blocks = [
      { x: 0,   y: 0,   w: 176, h: 118, zone: 'R3', front: 'bottom' },
      { x: 192, y: 0,   w: 208, h: 118, zone: 'MU', front: 'bottom' },
      { x: 0,   y: 134, w: 70,  h: 116, zone: 'RE', front: 'top' },
      { x: 70,  y: 134, w: 106, h: 116, zone: 'R4', front: 'top' },
      { x: 192, y: 134, w: 208, h: 116, zone: 'R4', front: 'top', site: true },
    ];
    const lots = [], buildings = [];
    let site = null;
    const storeys = { R3: [2, 4], R4: [4, 8], MU: [3, 8] };
    blocks.forEach((b) => {
      if (b.zone === 'RE') return;
      const rowH = b.h / 2;
      for (let row = 0; row < 2; row++) {
        const y = b.y + row * rowH;
        const frontRow = (b.front === 'top') === (row === 0);
        let x = b.x, k = 0;
        while (x < b.x + b.w - 1) {
          let w = 24 + r() * 14;
          if (b.x + b.w - (x + w) < 20) w = b.x + b.w - x;
          const lot = { x, y, w, h: rowH, zone: b.zone };
          if (b.site && frontRow && k === 1) {
            // The site: two lots joined.
            let w2 = 24 + r() * 14;
            lot.w = w + w2; w = lot.w; lot.site = true; site = lot;
          }
          lots.push(lot);
          if (!lot.site) {
            const [lo, hi] = storeys[b.zone];
            const depth = rowH * (0.5 + r() * 0.3);
            const by = frontRow ? (b.front === 'top' ? y + 5 : y + rowH - 5 - depth) : (b.front === 'top' ? y + rowH - 4 - depth : y + 4);
            buildings.push({ x: x + 3, y: by, w: lot.w - 6, h: depth, storeys: lo + Math.floor(r() * (hi - lo + 1)), zone: b.zone });
          }
          x += w; k++;
        }
      }
    });
    const contours = Array.from({ length: 7 }, (_, k) => {
      const y0 = 18 + k * 42;
      let d = '';
      for (let x = -10; x <= W + 10; x += 10) {
        const y = y0 + 14 * Math.sin(x / 62 + k * 0.7) + 6 * Math.sin(x / 23 + k);
        d += (d ? 'L' : 'M') + x + ' ' + f1(y);
      }
      return d;
    });
    const park = blocks[2];
    const sc = { x: site.x + site.w / 2, y: site.y + site.h / 2 };
    return { blocks, lots, buildings, site, contours, park, sc };
  })();

  const ZONE_BLOCKS = TOWN.blocks.map((b) => ({ d: rect(b.x, b.y, b.w, b.h), zone: b.zone, b }));
  const RAIL = { y0: 256, y1: 280, line: 'M-10 268L410 268' };
  const CATCH = (r) => `M${TOWN.sc.x - r} ${TOWN.sc.y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

  // Animation helpers: each element says how it arrives and when.
  const fade = (d) => `class="cf" style="--d:${d}ms"`;
  const draw = (d) => `class="cl" pathLength="1" style="--d:${d}ms"`;
  const pop = (d) => `class="cp" style="--d:${d}ms"`;
  const P = (d, attrs, anim) => `<path d="${d}" ${attrs} ${anim}/>`;

  const hatch = (id, ink, w, gap, angle) =>
    `<pattern id="${id}" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse" patternTransform="rotate(${angle})"><path d="M0 0V${gap}" stroke="${ink}" stroke-width="${w}"/></pattern>`;
  const dots = (id, ink, r, gap) =>
    `<pattern id="${id}" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse"><circle cx="${gap / 2}" cy="${gap / 2}" r="${r}" fill="${ink}"/></pattern>`;
  const aerial = (id) =>
    `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="4" seed="3"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="1.5" intercept="-.15"/><feFuncG type="linear" slope="1.5" intercept="-.15"/><feFuncB type="linear" slope="1.5" intercept="-.15"/></feComponentTransfer></filter>`;
  const text = (x, y, s, ink, size, anim, rot) =>
    `<text x="${x}" y="${y}" fill="${ink}" font-size="${size}" font-family="Arial Narrow, Arial, sans-serif" letter-spacing=".06em" text-anchor="middle"${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''} ${anim}>${s}</text>`;
  // The streets on the aerial, a shade darker than the blocks, as a photograph shows them.
  const roads = (d) => `<path d="M0 118h${W}v16h${-W}zM176 0h16v250h-16z" fill="#3a3a3a" fill-opacity=".45" ${fade(d)}/>`;
  const streetNames = (ink, d) =>
    text(95, 129, 'MARY STREET', ink, 7, fade(d)) + text(184, 60, 'JOHN STREET', ink, 7, fade(d), -90);

  const KF_RAMP = ['#3f63c9', '#1fa5a0', '#36a982', '#d9a12a', '#ee8a3a', '#e0505a', '#d95ba0', '#9466d6'];

  const DRAW = {
    flamingo(id) {
      const Z = { R3: ['#f3b8a4', 0.5], R4: ['#e8957c', 0.65], MU: ['#f1cf98', 0.55], RE: ['#5a9c89', 0.55] };
      const TEX = { R4: `url(#${id}l)`, MU: `url(#${id}d)`, RE: `url(#${id}p)` };
      const ramp = ['#5a9c89', '#86b7a9', '#b3d2c8', '#f3c1c8', '#e8a1ad', '#e48c9c', '#d45d75'];
      let s = `<defs>${hatch(id + 'l', '#b5614a', 0.5, 4, 45)}${dots(id + 'd', '#c49a52', 0.55, 4)}${dots(id + 'p', '#ffffff', 0.7, 4)}</defs>`;
      s += `<rect width="${W}" height="${H}" fill="#ffffff"/>`;
      ZONE_BLOCKS.forEach((z, i) => {
        const [c, o] = Z[z.zone];
        s += `<g ${fade(1500 + i * 150)}>${P(z.d, `fill="${c}" fill-opacity="${o}"`, '')}${TEX[z.zone] ? P(z.d, `fill="${TEX[z.zone]}"`, '') : ''}</g>`;
      });
      s += `<rect x="0" y="${RAIL.y0}" width="${W}" height="${RAIL.y1 - RAIL.y0}" fill="#d9d9d9" fill-opacity=".45" ${fade(2100)}/>`;
      TOWN.lots.forEach((l) => { s += P(rect(l.x, l.y, l.w, l.h), 'fill="none" stroke="#ffffff" stroke-width=".8"', fade(2200)); });
      TOWN.buildings.forEach((b, i) => { s += P(rect(b.x, b.y, b.w, b.h), 'fill="#ffffff" stroke="#1c1c1c" stroke-width=".5"', pop(150 + i * 22)); });
      TOWN.contours.forEach((d, k) => { s += P(d, `fill="none" stroke="${ramp[k]}" stroke-width="${k % 5 === 0 ? 1.4 : 0.7}"`, draw(2500 + k * 100)); });
      s += P(RAIL.line, 'fill="none" stroke="#d43d33" stroke-width="2" stroke-linecap="round" stroke-dasharray=".1 4"', fade(2600));
      const S = TOWN.site;
      s += P(rect(S.x, S.y, S.w, S.h), 'fill="#e8705a" fill-opacity=".6" stroke="#e8705a" stroke-width="1.4"', pop(3000));
      s += P(CATCH(92), 'fill="none" stroke="#1f8a5a" stroke-width="1.6" stroke-linecap="round" stroke-dasharray=".1 3.5"', fade(3400));
      s += text(TOWN.sc.x, TOWN.sc.y - 98, '5 MIN', '#1f8a5a', 7, fade(3400));
      s += streetNames('#5f9a58', 1800);
      return s;
    },

    kingfisher(id) {
      const Z = { R3: '#e58fc0', R4: '#5fb7bd', MU: '#ef9a7f', RE: '#36a982' };
      let s = '<defs>';
      ZONE_BLOCKS.forEach((z, i) => { s += `<clipPath id="${id}c${i}"><path d="${z.d}"/></clipPath>`; });
      s += `</defs><rect width="${W}" height="${H}" fill="#ffffff"/>`;
      // The ground: each zone hatched in its colour, plotted line by line.
      ZONE_BLOCKS.forEach((z, i) => {
        const b = z.b; let g = '';
        const gap = z.zone === 'RE' ? 5 : 7;
        for (let t = -b.h; t < b.w; t += gap) {
          g += `<path d="M${b.x + t} ${b.y + b.h}l${b.h} ${-b.h}" stroke="${Z[z.zone]}" stroke-width=".45" fill="none" ${draw(Math.max(1500, 1500 + i * 120 + t * 2))}/>`;
        }
        s += `<g clip-path="url(#${id}c${i})" opacity=".7">${g}</g>`;
        s += P(z.d, 'fill="none" stroke="#ee8a3a" stroke-width=".9"', draw(i * 100));
      });
      TOWN.lots.forEach((l, i) => { s += P(rect(l.x, l.y, l.w, l.h), 'fill="none" stroke="#7fbcc0" stroke-width=".6"', draw(200 + i * 10)); });
      TOWN.buildings.forEach((b, i) => {
        s += P(rect(b.x, b.y, b.w, b.h), `fill="#ffffff" stroke="${KF_RAMP[b.storeys - 1]}" stroke-width="1.1"`, draw(500 + i * 22));
      });
      TOWN.contours.forEach((d, k) => { s += P(d, `fill="none" stroke="${KF_RAMP[k]}" stroke-width="${k % 5 === 0 ? 1.1 : 0.6}"`, draw(2400 + k * 120)); });
      s += P(RAIL.line, 'fill="none" stroke="#9b4f9e" stroke-width="1.3"', draw(2600));
      s += P('M-10 264L410 264M-10 272L410 272', 'fill="none" stroke="#9b4f9e" stroke-width=".5"', draw(2700));
      const S = TOWN.site;
      s += P(rect(S.x, S.y, S.w, S.h), 'fill="none" stroke="#e0705a" stroke-width="2"', draw(3200));
      s += P(CATCH(92), 'fill="none" stroke="#1fa5a0" stroke-width="1.4" stroke-linecap="round" stroke-dasharray=".1 3.5"', fade(3600));
      s += streetNames('#e39a6f', 2000);
      return s;
    },

    heron(id) {
      const TEX = { R3: `url(#${id}h1)`, R4: `url(#${id}h2)`, MU: `url(#${id}h3)`, RE: `url(#${id}h4)` };
      let s = `<defs>${aerial(id + 'a')}${hatch(id + 'h1', '#1a1a1a', 0.45, 5, 45)}${hatch(id + 'h2', '#1a1a1a', 0.45, 3, -45)}${hatch(id + 'h3', '#1a1a1a', 0.45, 4, 0)}${dots(id + 'h4', '#1a1a1a', 0.6, 3.5)}</defs>`;
      s += `<g ${fade(0)}><rect width="${W}" height="${H}" filter="url(#${id}a)"/><rect width="${W}" height="${H}" fill="#ffffff" fill-opacity=".45"/></g>` + roads(0);
      ZONE_BLOCKS.forEach((z, i) => { s += P(z.d, `fill="${TEX[z.zone]}" opacity=".55"`, fade(1700 + i * 180)); });
      TOWN.lots.forEach((l, i) => { s += P(rect(l.x, l.y, l.w, l.h), 'fill="none" stroke="#ffffff" stroke-width="1.3"', draw(300 + i * 8)); });
      TOWN.buildings.forEach((b, i) => { s += P(rect(b.x, b.y, b.w, b.h), 'fill="#e6e6e6" fill-opacity=".9" stroke="#1a1a1a" stroke-width=".6"', pop(600 + i * 18)); });
      TOWN.contours.forEach((d, k) => { s += P(d, `fill="none" stroke="#1a1a1a" stroke-opacity=".55" stroke-width="${k % 5 === 0 ? 0.8 : 0.4}"`, draw(2500 + k * 100)); });
      s += P(RAIL.line, 'fill="none" stroke="#1a1a1a" stroke-width="1.6" stroke-dasharray="6 3"', fade(2700));
      s += P(CATCH(92), 'fill="none" stroke="#1a1a1a" stroke-width="1" stroke-dasharray="4 3"', fade(2900));
      s += text(TOWN.sc.x, TOWN.sc.y - 98, '5 MIN', '#1a1a1a', 7, fade(2900));
      s += streetNames('#ffffff', 1500);
      const S = TOWN.site;
      s += `<g class="cs" style="--d:3500ms">${P(rect(S.x, S.y, S.w, S.h), 'fill="#e8962e" fill-opacity=".6" stroke="#e8962e" stroke-width="1.8"', '')}</g>`;
      return s;
    },

    canary(id) {
      const Z = { R3: '#ff776e', R4: '#ff483b', MU: '#959dc2', RE: '#55ff00' };
      const CODE = { R3: 'R3', R4: 'R4', MU: 'MU1', RE: 'RE1' };
      let s = `<defs>${aerial(id + 'a')}</defs>`;
      s += `<g ${fade(0)}><rect width="${W}" height="${H}" filter="url(#${id}a)"/><rect width="${W}" height="${H}" fill="#ffffff" fill-opacity=".12"/></g>` + roads(0);
      let labels = '';
      ZONE_BLOCKS.forEach((z, i) => {
        const b = z.b, d = 1700 + i * 260;
        s += P(z.d, `fill="${Z[z.zone]}" fill-opacity=".62"`, fade(d));
        labels += `<g ${pop(d + 150)}><rect x="${b.x + b.w / 2 - 13}" y="${b.y + b.h / 2 - 8}" width="26" height="14" fill="#ffffff"/>${text(b.x + b.w / 2, b.y + b.h / 2 + 2.5, CODE[z.zone], '#1c1c1c', 8, '')}</g>`;
      });
      s += `<rect x="0" y="${RAIL.y0}" width="${W}" height="${RAIL.y1 - RAIL.y0}" fill="#ffff70" fill-opacity=".62" ${fade(2500)}/>`;
      labels += `<g ${pop(2650)}><rect x="${W / 2 - 13}" y="261" width="26" height="14" fill="#ffffff"/>${text(W / 2, 271.5, 'SP2', '#1c1c1c', 8, '')}</g>`;
      TOWN.lots.forEach((l, i) => { s += P(rect(l.x, l.y, l.w, l.h), 'fill="none" stroke="#ffffff" stroke-width="1"', draw(300 + i * 8)); });
      TOWN.buildings.forEach((b, i) => { s += P(rect(b.x, b.y, b.w, b.h), 'fill="none" stroke="#ffffff" stroke-width=".7"', draw(600 + i * 12)); });
      s += P(CATCH(92), 'fill="none" stroke="#1c1c1c" stroke-width=".9"', draw(3400));
      s += labels;
      s += text(TOWN.sc.x, TOWN.sc.y + 104, '5 MIN \u00b7 400 M', '#1c1c1c', 7, fade(3600));
      s += streetNames('#ffffff', 2800);
      const S = TOWN.site;
      s += P(rect(S.x, S.y, S.w, S.h), 'fill="#ffffff" fill-opacity=".25" stroke="#cf4a2e" stroke-width="2.2"', pop(3900));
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
    noise: 'M-0.984,0.012L-0.750,-0.109L-0.250,0.564L0.250,-0.076L0.750,0.531L1.016,0.012L0.984,-0.012L0.750,0.109L0.250,-0.564L-0.250,0.076L-0.750,-0.531L-1.016,-0.012Z',
  };

  // Each style's pens for the marks, as its site sheet has them.
  const PENS = {
    flamingo:   { sun: '#f5b400', sunFill: '#fcddd4', wind: '#5ba8e1', view: '#2e9257', noise: '#3f6fc2', noiseKind: 'ribbon',
                  transit: '#3b4f8a', disc: '#c49a52', discPark: '#5f9a58', north: '#1c1c1c', tree: '#5a9c89', treeEdge: '#3f7f6d', box: '#ffffff' },
    kingfisher: { sun: '#e8835e', sunFill: '#ffffff', wind: '#5b8fd6', view: '#1f8a5a', noise: '#365696', noiseKind: 'dots',
                  transit: '#365696', disc: '#e39a6f', discPark: '#8faf6a', north: '#1c1c1c', tree: '#ffffff', treeEdge: '#36a982', box: '#ffffff' },
    heron:      { sun: '#1a1a1a', sunFill: '#ffffff', wind: '#1a1a1a', view: '#1a1a1a', noise: '#1a1a1a', noiseKind: 'band',
                  transit: '#1a1a1a', disc: '#1a1a1a', discPark: '#1a1a1a', north: '#1a1a1a', tree: '#ffffff', treeEdge: '#1a1a1a', box: '#ffffff' },
    canary:     { sun: '#1c1c1c', sunFill: '#ffffff', wind: '#1c1c1c', view: '#1c1c1c', noise: '#3b4f8a', noiseKind: 'zigzag',
                  transit: '#3b4f8a', disc: '#1c1c1c', discPark: '#1c1c1c', north: '#1c1c1c', tree: '#1f7a4d', treeEdge: '#0f4a2d', box: '#ffffff' },
  };

  // When each feature arrives, in ms from the start, and what the caption
  // under the drawing calls it. The 3D view follows the marks.
  const T = { sun: 4400, wind: 5900, noise: 7100, view: 8200, stops: 9200, places: 9900, trees: 10500, tilt: 12000, rise: 1300, hold: 24000 };
  const CAPTIONS = [
    [0, 'Lots and buildings'], [1600, 'Zones'], [2500, 'Contours'], [3100, 'The site'],
    [T.sun, 'Sun path'], [T.wind, 'Winds'], [T.noise, 'Noise'],
    [T.view, 'Views'], [T.stops, 'Bus stops'], [T.places, 'Places'], [T.trees, 'Trees'],
    [T.tilt, '3D view'], [T.tilt + 3600, 'The proposal, floor by floor'],
  ];

  // The animation goes on a group round the symbol: a CSS transform would
  // replace the symbol's own placing transform.
  const sym = (d, x, y, size, rot, fill, edge, ew, anim) =>
    `<g ${anim}><path d="${d}" transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(rot)}) scale(${size})" fill="${fill}"${edge ? ` stroke="${edge}" stroke-width="${Math.round(ew / size * 1000) / 1000}" stroke-linejoin="round"` : ''}/></g>`;
  const polar = (az, r) => [TOWN.sc.x + r * Math.sin(az * Math.PI / 180), TOWN.sc.y - r * Math.cos(az * Math.PI / 180)];
  // An arc about the site from azimuth a0 to a1 (degrees, a1 < a0), the
  // way through north.
  const arc = (a0, a1, r) => {
    let d = '';
    for (let a = a0; a >= a1 - 0.01; a -= 4) { const [x, y] = polar(a, r); d += (d ? 'L' : 'M') + f1(x) + ' ' + f1(y); }
    return d;
  };

  function marks(style) {
    const K = PENS[style];
    let s = '';
    // Sun path, as Sydney sees it: the sun crosses the north. Summer rises
    // south of east and sets south of west, high at noon (the inner arc);
    // winter rises and sets in the north-east and north-west, low (the outer).
    s += P(arc(118, -118, 56), `fill="none" stroke="${K.sun}" stroke-width="1.3" stroke-dasharray="6 3"`, fade(T.sun));
    s += P(arc(62, -62, 74), `fill="none" stroke="${K.sun}" stroke-width="1.6" stroke-dasharray=".1 3" stroke-linecap="round"`, fade(T.sun + 300));
    [[118, 56], [0, 56], [-118, 56], [62, 74], [0, 74], [-62, 74]].forEach(([az, r], i) => {
      const [x, y] = polar(az, r);
      s += sym(SYM.sun, x, y, i % 3 === 1 ? 8 : 6, 0, K.sunFill, K.sun, 0.8, pop(T.sun + 300 + i * 120));
    });
    s += text(TOWN.sc.x + 30, TOWN.sc.y - 60, 'SUMMER', K.sun, 5, fade(T.sun + 600));
    s += text(TOWN.sc.x + 50, TOWN.sc.y - 78, 'WINTER', K.sun, 5, fade(T.sun + 900));
    // Winds: the summer sea breeze from the north-east, the winter westerly.
    [[55, 112, 'SEA BREEZE'], [262, 118, 'WESTERLY']].forEach(([az, r, word], i) => {
      const [x, y] = polar(az, r);
      s += sym(SYM.wind, x, y, 10, az + 90, K.wind, null, 0, pop(T.wind + i * 300));
      s += text(x, y + 17, word, K.wind, 5.5, fade(T.wind + 150 + i * 300));
    });
    // Noise off Mary Street, the busy road.
    if (K.noiseKind === 'ribbon') {
      for (let x = 14; x < W; x += 46) if (x < 166 || x > 200) s += sym(SYM.noise, x, 141, 7, 0, K.noise, null, 0, pop(T.noise + x * 2));
    } else if (K.noiseKind === 'dots') {
      let g = '';
      for (let x = 2; x < W; x += 3) for (let y = 135.5; y < 135.5 + 3 * (2 + Math.round(1.5 + 1.5 * Math.sin(x / 30))); y += 3) g += `<circle cx="${x}" cy="${f1(y)}" r=".7"/>`;
      s += `<g fill="${K.noise}" ${fade(T.noise)}>${g}</g>`;
    } else if (K.noiseKind === 'band') {
      s += `<path d="M0 135h${W}v6h${-W}z" fill="${K.noise}" fill-opacity=".18" ${fade(T.noise)}/>` + P(`M0 141H${W}`, `stroke="${K.noise}" stroke-width=".6" fill="none"`, draw(T.noise));
    } else {
      let d = 'M0 139';
      for (let x = 4; x <= W; x += 4) d += `L${x} ${x % 8 ? 136 : 142}`;
      s += P(d, `fill="none" stroke="${K.noise}" stroke-width=".7"`, draw(T.noise));
    }
    s += text(120, 148, 'NOISE', K.noise, 5.5, fade(T.noise + 300));
    // Views from the site: over the park and up John Street.
    const S = TOWN.site;
    s += sym(SYM.view, S.x - 2, S.y + 30, 11, 180, K.view, null, 0, pop(T.view));
    s += sym(SYM.view, S.x + S.w / 2, S.y - 4, 11, -90, K.view, null, 0, pop(T.view + 300));
    // Bus stops on the streets, numbered places, trees in the park.
    [[60, 126], [262, 126], [184, 200]].forEach(([x, y], i) => {
      s += `<g ${pop(T.stops + i * 150)}><circle cx="${x}" cy="${y}" r="5" fill="${K.transit}"/>${text(x, y + 2.4, 'B', '#ffffff', 6.5, '')}</g>`;
    });
    [[250, 40, 1, K.disc], [120, 30, 2, K.disc], [35, 170, 3, K.discPark]].forEach(([x, y, n, ink], i) => {
      s += `<g ${pop(T.places + i * 150)}><circle cx="${x}" cy="${y}" r="6" fill="${ink}"/>${text(x, y + 2.5, n, '#ffffff', 7, '')}</g>`;
    });
    return s;
  }

  // The park's trees, in plan and standing in the 3D view.
  const TREES = (() => {
    const r = rng(11), out = [];
    for (let i = 0; i < 14; i++) out.push([8 + r() * 54, 190 + r() * 54, 3.5 + r() * 2.5]);
    return out;
  })();
  const treesPlan = (style) => {
    const K = PENS[style];
    return TREES.map(([x, y, rr], i) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(rr)}" fill="${K.tree}" stroke="${K.treeEdge}" stroke-width=".6" ${pop(T.trees + i * 40)}/>`).join('');
  };

  /* ---- the 3D view --------------------------------------------------------- */
  // The plan turns and tilts into a map-like 3D view (CSS, .tilt .plan) and the
  // buildings rise out of their footprints. TILT is that same transform, so
  // the buildings stand exactly on the tilted plan.
  const TILT = { cx: 200, cy: 140, tx: 200, ty: 150, sx: 0.72, sy: 0.4, a: 30 * Math.PI / 180 };
  const proj = (x, y) => {
    const dx = x - TILT.cx, dy = y - TILT.cy;
    const c = Math.cos(TILT.a), s = Math.sin(TILT.a);
    return [TILT.tx + TILT.sx * (dx * c - dy * s), TILT.ty + TILT.sy * (dx * s + dy * c)];
  };
  const STOREY = 3.6;   // px a storey stands in the 3D view

  const MASS = {
    flamingo:   (b) => ({ top: '#ffffff', lit: '#f4efe8', dark: '#e3d9cc', edge: '#1c1c1c', ew: 0.4 }),
    kingfisher: (b) => ({ top: '#ffffff', lit: '#ffffff', dark: '#ffffff', edge: KF_RAMP[Math.min(7, b.storeys - 1)], ew: 0.8 }),
    heron:      (b) => ({ top: '#f3f3f3', lit: '#dcdcdc', dark: '#bdbdbd', edge: '#1a1a1a', ew: 0.45 }),
    canary:     (b) => {
      const c = { R3: ['#ffd6d2', '#ffb3ac', '#ff8d83'], R4: ['#ffc2bd', '#ff8f86', '#ff5a4e'], MU: ['#e3e6f2', '#bfc4dd', '#959dc2'] }[b.zone];
      return { top: c[0], lit: c[1], dark: c[2], edge: '#1c1c1c', ew: 0.35 };
    },
  };
  const SITE_MASS = {
    flamingo:   { top: '#f6b3a5', lit: '#ee8e7b', dark: '#e8705a', edge: '#a9432f', ew: 0.6, storeys: 9 },
    kingfisher: { top: '#ffffff', lit: '#ffffff', dark: '#ffffff', edge: '#e0705a', ew: 1.4, storeys: 9 },
    heron:      { top: '#f7c98c', lit: '#efac57', dark: '#e8962e', edge: '#1a1a1a', ew: 0.6, storeys: 9 },
    canary:     { top: '#ffffff', lit: '#f2f2f2', dark: '#dddddd', edge: '#cf4a2e', ew: 1.2, storeys: 9 },
  };

  function prism(x, y, w, h, storeys, ink, lift = 0) {
    const base = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => { const [px, py] = proj(a, b); return [px, py - lift]; });
    const up = storeys * STOREY;
    const top = base.map(([a, b]) => [a, b - up]);
    let faces = '';
    for (let i = 0; i < 4; i++) {
      const a = base[i], b = base[(i + 1) % 4];
      const nx = b[1] - a[1], ny = -(b[0] - a[0]);   // outward, the ring runs clockwise on screen
      if (ny <= 0) continue;                           // faces away from the viewer
      const pts = [a, b, [b[0], b[1] - up], [a[0], a[1] - up]];
      faces += `<path d="M${pts.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L')}Z" fill="${nx > 0 ? ink.lit : ink.dark}"/>`;
    }
    faces += `<path d="M${top.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L')}Z" fill="${ink.top}"/>`;
    return { faces, depth: Math.max(...base.map((p) => p[1])) };
  }

  function axo(style) {
    const list = TOWN.buildings.map((b) => ({ ...prism(b.x, b.y, b.w, b.h, b.storeys, MASS[style](b)), ink: MASS[style](b) }));
    // The proposal goes up floor by floor: each storey a slab set down on
    // the one below, its floor line left showing, as a building is built.
    const S = TOWN.site, SM = SITE_MASS[style];
    const floors = Array.from({ length: SM.storeys }, (_, k) => prism(S.x + 4, S.y + 5, S.w - 8, S.h - 12, 1, SM, k * STOREY).faces);
    const siteBase = prism(S.x + 4, S.y + 5, S.w - 8, S.h - 12, 1, SM);
    list.push({ faces: '', floors, depth: siteBase.depth, ink: SM, site: true });
    const K = PENS[style];
    TREES.forEach(([x, y, rr]) => {
      const [px, py] = proj(x, y);
      list.push({ faces: `<path d="M${f1(px)} ${f1(py)}v${-rr * 1.6}" stroke="${K.treeEdge}" stroke-width=".7"/><circle cx="${f1(px)}" cy="${f1(py - rr * 2.2)}" r="${f1(rr * 0.85)}" fill="${K.tree}" stroke="${K.treeEdge}" stroke-width=".6"/>`, depth: py, ink: {}, tree: true });
    });
    list.sort((a, b) => a.depth - b.depth);
    return list.map((m, i) => {
      if (m.site) {
        return `<g stroke="${m.ink.edge}" stroke-width="${m.ink.ew}" stroke-linejoin="round">` +
          m.floors.map((f, k) => `<g class="fl" style="--d:${T.rise + 2400 + k * 260}ms">${f}</g>`).join('') + '</g>';
      }
      const d = m.tree ? T.rise + 2000 : T.rise + i * 22;
      const edge = m.tree ? '' : ` stroke="${m.ink.edge}" stroke-width="${m.ink.ew}" stroke-linejoin="round"`;
      return `<g class="pr${m.site ? ' prs' : ''}" style="--d:${d}ms"${edge}>${m.faces}</g>`;
    }).join('');
  }

  const CONCEPT_MS = T.hold;   // the plan builds, the marks arrive, the 3D view rises, holds, and it starts again

  function concept(fig) {
    const style = fig.dataset.concept, id = 'c' + style;
    fig.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true"><rect width="${W}" height="${H}" fill="#ffffff"/>` +
      `<g class="plan">${DRAW[style](id)}${treesPlan(style)}<g class="marks">${marks(style)}</g></g><g class="axo">${axo(style)}</g></svg>` +
      '<figcaption></figcaption>';
    const svg = fig.firstChild, cap = fig.lastChild;
    let timers = [];
    const clear = () => { timers.forEach(clearTimeout); timers = []; };
    const play = () => {
      clear();
      svg.classList.remove('play', 'tilt'); void svg.getBoundingClientRect(); svg.classList.add('play');
      CAPTIONS.forEach(([t, word]) => timers.push(setTimeout(() => { cap.textContent = word; }, t)));
      timers.push(setTimeout(() => svg.classList.add('tilt'), T.tilt));
      timers.push(setTimeout(play, CONCEPT_MS));
    };
    if (still) { svg.classList.add('done'); cap.textContent = 'Zones, buildings, contours, sun, winds, noise, views'; return; }
    onScreen(fig, (v) => { clear(); if (v) play(); });
  }

  document.querySelectorAll('[data-concept]').forEach(concept);
  document.querySelectorAll('[data-flip]').forEach(flip);
  const w = document.querySelector('[data-wipe]');
  if (w) wipe(w);
})();
