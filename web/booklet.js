/* The decks' pages shown as the booklet PRINT BOOKLET makes of them.

   Picked BOOKLET, the result frame stops showing the A3 spreads one after
   another and shows them as the printed booklet instead: A3 sheets printed
   double-sided, folded down the middle and stapled twice on the fold
   (src/render/booklet.ts). It opens closed on its front cover, the right half
   of the deck's first spread; each spread after it is the booklet lying open,
   its two A4 pages either side of the fold; it ends closed on its back cover,
   the first spread's left half; then it starts again from the front.

   Open, the booklet fills the frame edge to edge (an open A4 booklet is an A3
   sheet, as the frame is): the paper curving down into the fold, and a
   shadow in it. Closed, its one page lies in the middle of the frame. A page is
   turned the way a flipbook draws it, seen from above (the fold of the
   Jiné písmo specimen's booklet): its corner is pulled across the spine, the
   sheet folds along a slightly tilted line, and the page on its back comes
   over with it, the right way round, with a soft band of shadow at the crease.

   The pages are the same samples the slides show (result-<deck>-<n>-<style>.jpg),
   each a spread drawn on A3: the booklet only ever cuts them in half. Its
   covers are the booklet's own cover spread (result-<deck>-cover-<style>.jpg),
   back on the left and front on the right, as it is printed. It knows
   how many there are once a number has no picture.

   makeBooklet(frame) returns { show(srcOf, alt, cover, last), restyle(srcOf, alt, cover, last), hide(), shown }.
   srcOf(n) is spread n's picture, cover the cover spread's, last how many spreads there are where known. A style picked while it shows keeps its page. */

function makeBooklet(frame) {
  const HOLD_MS = 1500;          // how long a page lies open, as long as the slides hold one
  const FLIP_MS = 700;           // one page turn (Sami: a little faster)
  const HURRY = 0.4;             // pace of a turn while more clicks wait (Sami: fast clicks turn fast)
  const BACK_ZONE = 0.17;          // the strip down the frame's left edge that turns back
  const TILT = 3 * Math.PI / 180;// the fold's tilt at mid-turn, the top corner leading (Sami: less tilted)
  const RATIO = 1685 / 2384;     // a spread's height to its width; one page is half as wide
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- the booklet's parts, built once into the frame ---------------------
  const stage = document.createElement('div');
  stage.className = 'bookstage';
  stage.hidden = true;
  stage.setAttribute('role', 'img');
  stage.innerHTML =
    '<div class="book closed-front">' +
      '<div class="stack stack-l"></div><div class="stack stack-r"></div>' +
      '<div class="leaf leaf-l"><div class="paper"></div><div class="curve"></div></div>' +
      '<div class="leaf leaf-r"><div class="paper"></div><div class="curve"></div></div>' +
      '<canvas class="flip" hidden></canvas>' +
      '<div class="gutter"></div>' +
    '</div>';
  frame.append(stage);
  const q = (s) => stage.querySelector(s);
  const book = q('.book'), flip = q('.flip');
  const leafL = q('.leaf-l'), leafR = q('.leaf-r');
  const paperL = q('.leaf-l .paper'), paperR = q('.leaf-r .paper');
  const stackL = q('.stack-l'), stackR = q('.stack-r');

  // pos 0 is the front cover, closed; pos k (1 … last-1) spread k+1 open;
  // pos last the back cover, closed. `spreads` is known once a picture is missing.
  // The covers are the booklet's own (bookletCover in src/render/slides.ts,
  // the deck's title on the front), drawn as one spread, back | front: coverOf
  // names its picture. A deck with none drawn yet folds its slides cover instead.
  let cover = '';
  function setCover(coverSrc) {
    const mine = run;
    cover = coverSrc || srcOf(1);
    if (coverSrc) pic(coverSrc).then((im) => { if (!im && mine === run) { cover = srcOf(1); if (!busy) put(pos); } });
  }
  let srcOf = null, pos = 0, spreads = 0, timer = 0, held = false, busy = false, run = 0;
  const pics = new Map();                       // src → Promise<HTMLImageElement|null>

  function pic(src) {
    if (!pics.has(src)) {
      pics.set(src, new Promise((resolve) => {
        const im = new Image();
        im.decoding = 'async';
        im.onload = () => resolve(im);
        im.onerror = () => resolve(null);
        im.src = src;
      }));
    }
    return pics.get(src);
  }

  // What lies on each side at a position: { l, r }, each { src, half } or null.
  function sidesAt(p) {
    if (p === 0) return { l: null, r: { src: cover, half: 'right' } };
    if (spreads && p >= spreads) return { l: { src: cover, half: 'left' }, r: null };
    return { l: { src: srcOf(p + 1), half: 'left' }, r: { src: srcOf(p + 1), half: 'right' } };
  }

  // The open booklet fills the frame edge to edge, whatever the frame's
  // shape: the spread covers it, centred on the fold, and what falls outside
  // (a sliver of the pages' white margins) is cut off.
  let BW = 2, BH = 1;
  function size() {
    // On whole device pixels (and a width in fours, so the closed booklet's
    // quarter shift is whole too): the page pictures at rest and the turn's
    // canvas then fall on the same pixels, and nothing shifts as a turn starts.
    const r = stage.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    BW = Math.max(4, Math.ceil(r.width / 4) * 4);
    BH = Math.max(1, Math.ceil(r.height) || Math.round(BW * RATIO));
    const snap = (v) => Math.round(v * dpr) / dpr;
    book.style.left = snap(r.left + (r.width - BW) / 2) - r.left + 'px';
    book.style.top = snap(r.top + (r.height - BH) / 2) - r.top + 'px';
    book.style.width = BW + 'px';
    book.style.height = BH + 'px';
    return BW / 2;
  }
  // The spread's size on screen, covering the open booklet.
  const spreadSize = () => { const w = Math.max(BW, BH / RATIO); return [w, w * RATIO]; };

  function lay(paper, side) {
    paper.style.backgroundImage = side ? 'url("' + side.src + '")' : 'none';
    const [sw, sh] = spreadSize();
    paper.style.backgroundSize = sw + 'px ' + sh + 'px';
    const x = side && side.half === 'right' ? -sw / 2 : BW / 2 - sw / 2;
    paper.style.backgroundPosition = x + 'px ' + (BH - sh) / 2 + 'px';
  }

  // The part of a page's picture that shows on a W × H page, as lay() cuts it.
  function cropOf(pg, W, H) {
    const iw = pg.im.naturalWidth, ih = pg.im.naturalHeight;
    const k = Math.max((2 * W) / iw, H / ih);
    const sw = W / k, sh = H / k;
    return [pg.half === 'right' ? iw / 2 : iw / 2 - sw, (ih - sh) / 2, sw, sh];
  }

  function chrome(p, { stacks = true } = {}) {
    const end = spreads || Math.max(p + 2, 12);
    book.classList.toggle('closed-front', p === 0);
    book.classList.toggle('closed-back', Boolean(spreads) && p >= spreads);
    if (stacks) {
      const before = p / end, after = (end - p) / end;
      stackL.style.width = Math.round(2 + 10 * before) + 'px';
      stackR.style.width = Math.round(2 + 10 * after) + 'px';
      stackL.hidden = p === 0;
      stackR.hidden = Boolean(spreads) && p >= spreads;
    }
  }

  function put(p) {
    const s = sidesAt(p);
    leafL.hidden = !s.l; leafR.hidden = !s.r;
    lay(paperL, s.l); lay(paperR, s.r);
    chrome(p);
  }

  // ---- the fold -----------------------------------------------------------
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  function clipPoly(poly, T, n, keepPositive) {
    const out = [];
    const d = (p) => (p[0] - T[0]) * n[0] + (p[1] - T[1]) * n[1];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const da = keepPositive ? d(a) : -d(a), db = keepPositive ? d(b) : -d(b);
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) {
        const k = da / (da - db);
        out.push([a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])]);
      }
    }
    return out;
  }
  function pathPoly(ctx, poly) {
    ctx.beginPath();
    poly.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
  }

  // One frame of the turn, in CSS px over the whole open booklet: the fold at
  // x = W. A turn back is the same drawn mirrored, its pages still upright.
  // `front` is the page turning, `back` the page on its other side; each
  // { im, half } or null for blank paper.
  // The shadow in the fold, drawn on the turn's canvas under the turning
  // sheet (the fold's own element is hidden while a page turns, or it would
  // show through the sheet). Only on a side with a page lying under it.
  const GUTTER = [[0, 0], [0.36, 0.035], [0.49, 0.1], [0.5, 0.15], [0.52, 0.08], [0.7, 0.025], [1, 0]];
  // each half of it, from the spine outwards
  const GUTTER_HALF = {
    l: [[0, 0.15], [0.02, 0.1], [0.28, 0.035], [1, 0]],
    r: [[0, 0.15], [0.04, 0.08], [0.40, 0.025], [1, 0]],
  };
  function drawGutter(ctx, W, H, left, right) {
    const g = 0.2 * W;
    const grad = ctx.createLinearGradient(W - g / 2, 0, W + g / 2, 0);
    GUTTER.forEach(([at, a]) => grad.addColorStop(at, 'rgba(0,0,0,' + a + ')'));
    ctx.fillStyle = grad;
    if (left) ctx.fillRect(W - g / 2, 0, g / 2, H);
    if (right) ctx.fillRect(W, 0, g / 2, H);
  }

  // The paper curving into the fold, as the leaves' .curve shading draws it
  // at rest (style.css): stops from the spine outwards, per side. The turn
  // draws the same on the pages it paints, so a page looks the same moving
  // as lying still.
  const CURVE = {
    l: [[0, 0.1], [0.04, 0.035], [0.12, 0.01], [0.30, 0], [0.92, 0], [1, 0.05]],
    r: [[0, 0.12], [0.04, 0.045], [0.12, 0.015], [0.30, 0], [0.92, 0], [1, 0.05]],
  };
  function drawCurve(ctx, spineX, outerX, H, stops, k = 1) {
    const g = ctx.createLinearGradient(spineX, 0, outerX, 0);
    stops.forEach(([at, a]) => g.addColorStop(at, 'rgba(0,0,0,' + a * k + ')'));
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(spineX, outerX), 0, Math.abs(outerX - spineX), H);
  }

  // `under` says which sides, in the page's own terms, have a page lying under the sheet.
  function drawFold(ctx, W, H, dir, t, front, back, under) {
    const s = ctx.canvas.width / (2 * W);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    if (dir < 0) { ctx.translate(2 * W, 0); ctx.scale(-1, 1); }

    const e = ease(t), lift = Math.sin(Math.PI * t);
    const phi = TILT * lift;
    const T = [W + W * (1 - e), 0];
    const n = [Math.cos(phi), -Math.sin(phi)];
    const page = [[W, 0], [2 * W, 0], [2 * W, H], [W, H]];
    const kept = clipPoly(page, T, n, false);
    const past = clipPoly(page, T, n, true);
    const folded = past.map((p) => {
      const d = (p[0] - T[0]) * n[0] + (p[1] - T[1]) * n[1];
      return [p[0] - 2 * d * n[0], p[1] - 2 * d * n[1]];
    });
    const band = W * (0.08 + 0.22 * lift);

    const drawImg = (pg, x, w = W) => {
      ctx.save();
      if (dir < 0) { ctx.translate(2 * x + w, 0); ctx.scale(-1, 1); }
      ctx.fillStyle = '#fff'; ctx.fillRect(x, 0, w, H);
      if (pg && pg.im) {
        const [sx, sy, sw, sh] = cropOf(pg, W, H);
        if (pg.bmp) ctx.drawImage(pg.bmp, x, 0, w, H);
        else ctx.drawImage(pg.im, sx, sy, sw, sh, x, 0, w, H);
      }
      ctx.restore();
    };
    const grad = (from, to, a0, a1) => {
      const g = ctx.createLinearGradient(from[0], from[1], to[0], to[1]);
      g.addColorStop(0, 'rgba(0,0,0,' + a0 + ')'); g.addColorStop(1, 'rgba(0,0,0,' + a1 + ')');
      return g;
    };

    // the side the sheet lifts from, and the side it lands on
    const fromSide = dir > 0 ? 'r' : 'l', toSide = dir > 0 ? 'l' : 'r';
    if (kept.length) {
      ctx.save(); pathPoly(ctx, kept); ctx.clip();
      drawImg(front, W);
      drawCurve(ctx, W, 2 * W, H, CURVE[fromSide]);
      ctx.restore();
    }
    if (past.length) {
      ctx.save(); pathPoly(ctx, past); ctx.clip();
      ctx.fillStyle = grad(T, [T[0] + n[0] * band, T[1] + n[1] * band], 0.18 * lift, 0);
      ctx.fillRect(W, 0, W, H);
      ctx.restore();
    }
    ctx.save();
    ctx.setTransform(s, 0, 0, s, 0, 0);
    drawGutter(ctx, W, H, under.l, under.r);
    ctx.restore();
    if (folded.length) {
      ctx.save();
      pathPoly(ctx, folded);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,' + 0.24 * lift + ')';
      ctx.shadowBlur = 16 * lift + 2;
      ctx.shadowOffsetX = -6 * lift; ctx.shadowOffsetY = 4 * lift;
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.restore();
      ctx.clip();
      // The page on the sheet's other side goes over with the sheet: laid
      // where it will land, its outer edge on the sheet's, then reflected
      // across the fold with it, so it turns and is not seen through a window.
      const nx = n[0], ny = n[1], tn = 2 * (T[0] * nx + T[1] * ny);
      ctx.save();
      ctx.transform(-(1 - 2 * nx * nx), 2 * nx * ny, -2 * nx * ny, 1 - 2 * ny * ny,
        2 * W * (1 - 2 * nx * nx) + tn * nx, -4 * W * nx * ny + tn * ny);
      if (dir < 0) { ctx.translate(W, 0); ctx.scale(-1, 1); }
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      if (back && back.im) {
        const [sx, sy, sw, sh] = cropOf(back, W, H);
        if (back.bmp) ctx.drawImage(back.bmp, 0, 0, W, H);
        else ctx.drawImage(back.im, sx, sy, sw, sh, 0, 0, W, H);
      }
      ctx.restore();
      // the curve it will have on landing, growing as it comes over (in the
      // flap's own terms its spine edge is at x = W before the mirror)
      ctx.save();
      ctx.transform(-(1 - 2 * nx * nx), 2 * nx * ny, -2 * nx * ny, 1 - 2 * ny * ny,
        2 * W * (1 - 2 * nx * nx) + tn * nx, -4 * W * nx * ny + tn * ny);
      drawCurve(ctx, W, 0, H, CURVE[toSide], e);
      // and its half of the fold's shadow, which lies over it once it is down
      const g = 0.1 * W;
      drawCurve(ctx, W, W - g, H, GUTTER_HALF[toSide], e);
      ctx.restore();
      ctx.fillStyle = grad(T, [T[0] - n[0] * band, T[1] - n[1] * band], 0.24 * lift, 0);
      ctx.fillRect(0, 0, 2 * W, H);
      ctx.restore();
    }
  }

  async function turn(dir) {
    if (busy || !srcOf) return;
    const mine = run;
    let to = pos + dir;
    if (to < 0) return;
    if (spreads && to > spreads) return;
    // Past the last spread the booklet closes on its back cover: the spread
    // after it is the one with no picture.
    if (!spreads && to >= 1) {
      const im = await pic(srcOf(to + 1));
      if (mine !== run) return;
      if (!im) { spreads = to; }
    }
    busy = true;
    const from = pos, sFrom = sidesAt(from), sTo = sidesAt(to);
    // The size the pages lie at now: measuring again here could move them a
    // pixel just before the sheet lifts.
    const W = BW / 2;
    const want = [sFrom.r, sFrom.l, sTo.r, sTo.l].filter(Boolean).map((x) => pic(x.src));
    await Promise.all(want);
    if (mine !== run) { busy = false; return; }
    // Each page the sheet carries, cut and scaled once, ahead of the turn, to
    // the screen pixels it is drawn at: drawn from the whole picture every
    // frame, the canvas shrinks it the quick way and the sheet looks soft.
    const dpr = still() ? 1 : Math.min(window.devicePixelRatio || 1, 3);
    const pg = async (x) => {
      if (!x) return null;
      const p = { im: await pic(x.src), half: x.half };
      if (!p.im || still() || !window.createImageBitmap) return p;
      const [sx, sy, sw, sh] = cropOf(p, W, BH);
      try {
        p.bmp = await createImageBitmap(p.im, Math.round(sx), Math.round(sy), Math.round(sw), Math.round(sh),
          { resizeWidth: Math.round(W * dpr), resizeHeight: Math.round(BH * dpr), resizeQuality: 'high' });
      } catch (e) { /* drawn from the picture itself */ }
      return p;
    };
    const [front, back] = dir > 0 ? await Promise.all([pg(sFrom.r), pg(sTo.l)]) : await Promise.all([pg(sFrom.l), pg(sTo.r)]);
    if (mine !== run) { busy = false; return; }
    if (dir > 0) { leafR.hidden = !sTo.r; lay(paperR, sTo.r); }
    else { leafL.hidden = !sTo.l; lay(paperL, sTo.l); }
    pos = to;
    chrome(to, { stacks: false });

    if (!still()) {
      // at the screen's own pixels (a phone has 3 to a point), so the sheet is as sharp as the pages lying still
      const H = BH;
      flip.width = Math.round(2 * W * dpr); flip.height = Math.round(H * dpr);
      flip.style.width = 2 * W + 'px'; flip.style.height = H + 'px';
      flip.hidden = false;
      book.classList.add('turning');
      // under the sheet: on its own side the page being uncovered, on the
      // other the page it lands on
      const under = dir > 0 ? { l: Boolean(sFrom.l), r: Boolean(sTo.r) } : { l: Boolean(sTo.l), r: Boolean(sFrom.r) };
      const ctx = flip.getContext('2d');
      await new Promise((resolve) => {
        // progress is summed frame by frame, so a click that comes while the
        // sheet moves speeds up that sheet too, not only the ones after it
        let last = performance.now(), t = 0;
        const frameFn = (now) => {
          if (mine !== run) { resolve(); return; }
          t = Math.min(1, t + Math.max(0, now - last) / (FLIP_MS * (waiting.length ? HURRY : 1)));
          last = now;
          drawFold(ctx, W, H, dir, t, front, back, under);
          if (t < 1) requestAnimationFrame(frameFn); else resolve();
        };
        requestAnimationFrame(frameFn);
      });
    }
    if (mine === run) put(to);
    for (const p of [front, back]) if (p && p.bmp) p.bmp.close();
    flip.hidden = true;
    book.classList.remove('turning');
    busy = false;
    if (pendingSize) { pendingSize = false; resized(); }
    // the page after next, fetched while this one lies open
    if (mine === run && !(spreads && to >= spreads)) pic(srcOf(to + 2));
  }

  // From the back cover the booklet goes back to the front: it fades, and
  // comes back closed on its front cover.
  function restart() {
    const mine = run;
    book.classList.add('away');
    setTimeout(() => {
      if (mine !== run) return;
      pos = 0; put(0);
      book.classList.remove('away');
      schedule();
    }, 450);
  }

  // From the front cover, back round to the back cover: it fades, and comes
  // back closed on the back. How many spreads there are is found first, by
  // asking for pictures until one is missing, where it is not known yet.
  async function toBack() {
    const mine = run;
    busy = true;
    if (!spreads) {
      let n = 2;
      while (await pic(srcOf(n))) { if (mine !== run) return; n++; }
      if (mine !== run) return;
      spreads = n - 1;
    }
    book.classList.add('away');
    setTimeout(() => {
      if (mine !== run) return;
      busy = false;
      pos = spreads; put(pos);
      book.classList.remove('away');
      schedule();
    }, 450);
  }

  function step() {
    if (!srcOf) return;
    if (spreads && pos >= spreads) { restart(); return; }
    turn(1).then(schedule);
  }

  function schedule() {
    clearTimeout(timer);
    if (!srcOf || held || still() || stage.hidden) return;
    timer = setTimeout(step, HOLD_MS);
  }

  // Clicks wait their turn: several fast clicks turn several pages, one
  // after another and quicker while more are waiting. A click the other way
  // takes back the last one still waiting.
  const waiting = [];
  let draining = false;
  async function drain() {
    if (draining) return;
    draining = true;
    while (waiting.length && srcOf) {
      while (busy && srcOf) await new Promise((r) => setTimeout(r, 30));
      if (!waiting.length || !srcOf) break;
      const back = waiting.shift();
      // back from the front cover is the back cover, on from the back the front
      if (back && pos === 0) { waiting.length = 0; toBack(); break; }
      if (!back && spreads && pos >= spreads) { waiting.length = 0; restart(); break; }
      await turn(back ? -1 : 1);
    }
    draining = false;
    schedule();
  }

  stage.addEventListener('click', (ev) => {
    if (!srcOf) return;
    clearTimeout(timer);
    // a click on the strip down the frame's left edge turns back, anywhere
    // else forward, as the slides do (BACK_ZONE in web/app.js)
    const r = stage.getBoundingClientRect();
    const back = ev.clientX < r.left + r.width * BACK_ZONE;
    if (waiting.length && waiting[waiting.length - 1] !== back) waiting.pop();
    else if (waiting.length < 6) waiting.push(back);
    drain();
  });
  frame.addEventListener('mouseenter', () => { held = true; clearTimeout(timer); });
  frame.addEventListener('mouseleave', () => { held = false; schedule(); });
  // The booklet follows the frame's size as soon as it changes (the picture
  // under it loading, the window resized), so the pages never settle while
  // they are about to turn. A change during a turn waits for it to land.
  let pendingSize = false;
  function resized() {
    if (stage.hidden) return;
    if (busy) { pendingSize = true; return; }
    const w = BW, h = BH;
    size();
    if (BW !== w || BH !== h) put(pos);
  }
  if (window.ResizeObserver) new ResizeObserver(resized).observe(frame);
  else window.addEventListener('resize', resized);

  return {
    get shown() { return !stage.hidden; },
    /** Start closed on the front cover. */
    show(fn, alt, coverSrc, last) {
      run++;
      srcOf = fn; pos = 0; spreads = last || 0; busy = false; waiting.length = 0;
      setCover(coverSrc);
      stage.setAttribute('aria-label', alt || '');
      stage.hidden = false;
      frame.classList.add('booked');
      held = frame.matches(':hover');
      size(); put(0);
      pic(srcOf(2));
      schedule();
    },
    /** Another style: the same page, its pictures in that style. */
    restyle(fn, alt, coverSrc, last) {
      if (!srcOf) return this.show(fn, alt, coverSrc, last);
      if (last && !spreads) spreads = last;
      run++; busy = false; waiting.length = 0; flip.hidden = true; book.classList.remove('turning');
      srcOf = fn;   // the same deck in another style has as many spreads
      setCover(coverSrc);
      if (alt) stage.setAttribute('aria-label', alt);
      put(pos);
      schedule();
    },
    hide() {
      run++;
      clearTimeout(timer);
      srcOf = null; busy = false; waiting.length = 0;
      stage.hidden = true;
      frame.classList.remove('booked');
    },
  };
}
