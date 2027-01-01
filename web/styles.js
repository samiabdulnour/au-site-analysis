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
        s += `<g ${fade(i * 160)}>${P(z.d, `fill="${c}" fill-opacity="${o}"`, '')}${TEX[z.zone] ? P(z.d, `fill="${TEX[z.zone]}"`, '') : ''}</g>`;
      });
      s += `<rect x="0" y="${RAIL.y0}" width="${W}" height="${RAIL.y1 - RAIL.y0}" fill="#d9d9d9" fill-opacity=".45" ${fade(700)}/>`;
      TOWN.lots.forEach((l) => { s += P(rect(l.x, l.y, l.w, l.h), 'fill="none" stroke="#ffffff" stroke-width=".8"', fade(800)); });
      TOWN.buildings.forEach((b, i) => { s += P(rect(b.x, b.y, b.w, b.h), 'fill="#ffffff" stroke="#1c1c1c" stroke-width=".5"', pop(1000 + i * 25)); });
      TOWN.contours.forEach((d, k) => { s += P(d, `fill="none" stroke="${ramp[k]}" stroke-width="${k % 5 === 0 ? 1.4 : 0.7}"`, draw(2000 + k * 120)); });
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
          g += `<path d="M${b.x + t} ${b.y + b.h}l${b.h} ${-b.h}" stroke="${Z[z.zone]}" stroke-width=".45" fill="none" ${draw(Math.max(0, i * 120 + t * 2))}/>`;
        }
        s += `<g clip-path="url(#${id}c${i})" opacity=".7">${g}</g>`;
        s += P(z.d, 'fill="none" stroke="#ee8a3a" stroke-width=".9"', draw(i * 100));
      });
      TOWN.lots.forEach((l, i) => { s += P(rect(l.x, l.y, l.w, l.h), 'fill="none" stroke="#7fbcc0" stroke-width=".6"', draw(700 + i * 12)); });
      TOWN.buildings.forEach((b, i) => {
        s += P(rect(b.x, b.y, b.w, b.h), `fill="#ffffff" stroke="${KF_RAMP[b.storeys - 1]}" stroke-width="1.1"`, draw(1300 + i * 30));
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
      ZONE_BLOCKS.forEach((z, i) => { s += P(z.d, `fill="${TEX[z.zone]}" opacity=".55"`, fade(600 + i * 200)); });
      TOWN.lots.forEach((l, i) => { s += P(rect(l.x, l.y, l.w, l.h), 'fill="none" stroke="#ffffff" stroke-width="1.3"', draw(1300 + i * 10)); });
      TOWN.buildings.forEach((b, i) => { s += P(rect(b.x, b.y, b.w, b.h), 'fill="#e6e6e6" fill-opacity=".9" stroke="#1a1a1a" stroke-width=".6"', pop(1800 + i * 20)); });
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
      s += `<g ${fade(0)}><rect width="${W}" height="${H}" filter="url(#${id}a)"/><rect width="${W}" height="${H}" fill="#ffffff" fill-opacity=".36"/></g>` + roads(0);
      let labels = '';
      ZONE_BLOCKS.forEach((z, i) => {
        const b = z.b, d = 600 + i * 380;
        s += P(z.d, `fill="${Z[z.zone]}" fill-opacity=".62"`, fade(d));
        labels += `<g ${pop(d + 150)}><rect x="${b.x + b.w / 2 - 13}" y="${b.y + b.h / 2 - 8}" width="26" height="14" fill="#ffffff"/>${text(b.x + b.w / 2, b.y + b.h / 2 + 2.5, CODE[z.zone], '#1c1c1c', 8, '')}</g>`;
      });
      s += `<rect x="0" y="${RAIL.y0}" width="${W}" height="${RAIL.y1 - RAIL.y0}" fill="#ffff70" fill-opacity=".62" ${fade(2500)}/>`;
      labels += `<g ${pop(2650)}><rect x="${W / 2 - 13}" y="261" width="26" height="14" fill="#ffffff"/>${text(W / 2, 271.5, 'SP2', '#1c1c1c', 8, '')}</g>`;
      TOWN.lots.forEach((l, i) => { s += P(rect(l.x, l.y, l.w, l.h), 'fill="none" stroke="#ffffff" stroke-width="1"', draw(2800 + i * 8)); });
      TOWN.buildings.forEach((b, i) => { s += P(rect(b.x, b.y, b.w, b.h), 'fill="none" stroke="#ffffff" stroke-width=".7"', draw(3000 + i * 12)); });
      s += P(CATCH(92), 'fill="none" stroke="#1c1c1c" stroke-width=".9"', draw(3400));
      s += labels;
      s += text(TOWN.sc.x, TOWN.sc.y + 104, '5 MIN · 400 M', '#1c1c1c', 7, fade(3600));
      s += streetNames('#ffffff', 2800);
      const S = TOWN.site;
      s += P(rect(S.x, S.y, S.w, S.h), 'fill="#ffffff" fill-opacity=".25" stroke="#cf4a2e" stroke-width="2.2"', pop(3900));
      return s;
    },
  };

  const CONCEPT_MS = 9000;   // the drawing builds in about 4 s, holds, and starts again

  function concept(fig) {
    const style = fig.dataset.concept;
    fig.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true">${DRAW[style]('c' + style)}</svg>`;
    const svg = fig.firstChild;
    let timer = 0;
    const play = () => {
      svg.classList.remove('play'); void svg.getBoundingClientRect(); svg.classList.add('play');
      timer = setTimeout(play, CONCEPT_MS);
    };
    if (still) { svg.classList.add('done'); return; }
    onScreen(fig, (v) => { clearTimeout(timer); if (v) play(); });
  }

  /* ---- the inks ------------------------------------------------------------ */

  const INKS = {
    flamingo: ['#e8705a', '#f3b8a4', '#e8957c', '#f1cf98', '#5a9c89', '#b4d0dc', '#d45d75'],
    kingfisher: KF_RAMP,
    heron: ['#f3f3f3', '#c9c9c9', '#9c9c9c', '#5c5c5c', '#1a1a1a', '#e8962e'],
    canary: ['#ff776e', '#ff483b', '#959dc2', '#55ff00', '#ffff70', '#cf4a2e'],
  };
  function swatches(el) {
    INKS[el.dataset.swatches].forEach((c) => {
      const s = document.createElement('span');
      s.style.background = c; s.title = c;
      el.append(s);
    });
  }

  document.querySelectorAll('[data-swatches]').forEach(swatches);
  document.querySelectorAll('[data-concept]').forEach(concept);
  document.querySelectorAll('[data-flip]').forEach(flip);
  const w = document.querySelector('[data-wipe]');
  if (w) wipe(w);
})();
