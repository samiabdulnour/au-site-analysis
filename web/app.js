/* Site Analyst UI.
   State lives in one object; the options are plain buttons that write into it,
   which avoids native <select> chrome in a page that is otherwise all text. */

// The report, first in the table, is the drawing the page opens on. It has no
// scale ('0', as picking it sets); picking context brings 1:3000 back.
const state = { sheet: 'slides', scale: '0', rotate: 'north', template: 'flamingo', print: 'slides' };

// [value, label, caption] — the caption is that option's words in the
// sentence that describes the expected result to a screen reader.
// The feasibility took the summary's place; the deck is offered as the site report,
// its button just REPORT. Two to a row, so the report and the feasibility head the
// table and the two maps sit under them.
const SHEETS = [
  ['slides',      'report',      'Site report on A3, its pages shown in turn'],
  ['feasibility', 'feasibility', 'Feasibility on A3, a page a path, shown in turn: the controls, the massing, the floor area, apartments and parking'],
  ['context',     'context',     'Context analysis on A1'],
  ['site',        'site',        'Site analysis on A1'],
];
const SCALES = {
  context: [
    ['2000', '2000', 'at 1:2000'],
    ['3000', '3000', 'at 1:3000'],
    ['4000', '4000', 'at 1:4000'],
    ['5000', '5000', 'at 1:5000'],
  ],
  site: [
    ['0',    'auto', 'at the tightest scale that fits the lot'],
    ['250',  '250',  'at 1:250'],
    ['500',  '500',  'at 1:500'],
    ['1000', '1000', 'at 1:1000'],
  ],
  feasibility: [],
  slides: [],
};
// The styles each drawing takes: the context sheet has its templates, the site
// analysis its own themes, and the feasibility and the site report take the same four
// names, drawn in that style's palette. An unknown one falls back to the
// drawing's default on the server. The four drawings share their style names,
// so every row is in the context's order: a style keeps its column. The frame's
// pictures of the feasibility and the site report are drawn in every style, so
// the pages the frame turns through are the style picked.
const FOUR_STYLES = [
  ['flamingo',   'flamingo',   'in Flamingo'],
  ['kingfisher', 'kingfisher', 'in Kingfisher'],
  ['heron',      'heron',      'in Heron'],
  ['canary',     'canary',     'in Canary'],
];
const STYLES = {
  context: FOUR_STYLES,
  site: FOUR_STYLES,
  feasibility: FOUR_STYLES,
  slides: FOUR_STYLES,
};
const NORTH = [
  ['north', 'up',    'north up'],
  ['auto',  'align', 'long side horizontal'],
];
// How the report and the feasibility are printed: as drawn, A3 spreads with a cover,
// or as a booklet, the same pages imposed to print double-sided on A3, fold
// down the middle and staple twice into an A4 booklet. Only the PDF downloaded
// changes, so this is not part of what is drawn.
const PRINT = [
  ['slides',  'slides',  'printed as A3 slides'],
  ['booklet', 'booklet', 'printed as a booklet, A3 sheets folded to A4'],
];

// Every picture in the expected-result frame is a real sheet drawn for this
// one address, in every combination the table offers (`npm run samples`), so
// what is shown is what the chosen options produce rather than a likeness.
const EXAMPLE_ADDRESS = '150 George Street, Parramatta';
// The feasibility's pictures are drawn for a residential site, whose deck has
// every page (Z. 2026-12: "there should be complitely different layouts we
// agreed already"): Parramatta's is a commercial centre, with no floors, no
// solar analysis and no path rebuilt to what stands.
const EXAMPLE_FOR = { feasibility: '6, 8, 10 Mary Street, Lidcombe' };
const exampleFor = (sheet) => EXAMPLE_FOR[sheet] || EXAMPLE_ADDRESS;

const $ = (id) => document.getElementById(id);
// Yellow from the start when the last page knew of a session, with ACCOUNT
// (or SIGN OUT, for a session without one) where SIGN IN would be;
// applySession puts them right once the server answers.
try {
  if (localStorage.getItem('sa:authed')) {
    $('band').classList.add('hi');
    $('signIn').hidden = true;
    const account = Boolean(localStorage.getItem('sa:account'));
    $('profileLink').hidden = !account;
    $('signOut').hidden = account;
  }
} catch { /* private mode */ }
$('signIn').addEventListener('click', (e) => { e.preventDefault(); openAuth('signin'); });
// The cookie is HttpOnly; only the server can clear it.
$('signOut').addEventListener('click', async () => {
  $('signOut').disabled = true;
  try { await fetch('/api/logout', { method: 'POST' }); } catch { /* offline: ask anyway */ }
  location.replace('/');
});
const f = $('f'), loginForm = $('login'), welcome = $('welcome');
const out = $('out');
const linksEl = $('links'), errEl = $('error'), go = $('go'), noteEl = $('note');
const goWord = $('goWord'), goFill = $('goFill');
const unlockWhat = $('unlockWhat');
const resultImg = $('resultImg'), resultMissing = $('resultMissing');

// ---- token rendering -----------------------------------------------------

// Every row of the options table is the same width, so a row with fewer
// choices than the widest one is padded with blank cells — otherwise the
// table's right edge steps in and out from row to row.
const ROW_CELLS = 4;

function tokens(host, items, current, onPick) {
  // A pick re-renders every row. A row offering the same choices as before
  // keeps its buttons and only moves the pressed one, so the yellow eases
  // from the old choice to the new instead of the row being drawn afresh.
  // The buttons ask the host for the latest handler, so a kept button never
  // runs a stale one.
  host.pick = onPick;
  const key = JSON.stringify(items);
  if (host.dataset.key === key) {
    host.querySelectorAll('.cell').forEach((b, i) =>
      b.setAttribute('aria-pressed', String(items[i][0] === current)));
    return;
  }
  host.dataset.key = key;
  host.innerHTML = '';
  items.forEach(([value, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cell';
    b.textContent = label;
    b.setAttribute('aria-pressed', String(value === current));
    b.addEventListener('click', () => host.pick(value));
    host.append(b);
  });
  for (let i = items.length; i < ROW_CELLS; i++) {
    const fill = document.createElement('span');
    fill.className = 'cell-empty';
    fill.innerHTML = '&nbsp;';
    host.append(fill);
  }
}

function renderAll() {
  tokens($('sheetOpts'), SHEETS, state.sheet,
    (v) => { state.sheet = v; syncScale(); syncStyle(); renderAll(); });

  // A table has neither a scale nor an orientation; the deck's maps are drawn
  // at a fixed scale, north up.
  const scales = SCALES[state.sheet];
  const isTable = state.sheet === 'feasibility' || state.sheet === 'slides';
  $('scaleRow').hidden = isTable || scales.length === 0;
  $('northRow').hidden = isTable;
  if (scales.length) {
    tokens($('scaleOpts'), scales, state.scale, (v) => { state.scale = v; renderAll(); });
  }
  tokens($('northOpts'), NORTH, state.rotate, (v) => { state.rotate = v; renderAll(); });
  const styles = STYLES[state.sheet];
  $('styleRow').hidden = styles.length === 0;
  if (styles.length) tokens($('styleOpts'), styles, state.template, (v) => { state.template = v; renderAll(); });
  renderPrint();
  syncGo();
  renderResult();
}

/** The decks' PRINT row. A pick changes only the PDF link, so a finished drawing and its links stay. */
function renderPrint() {
  const foldable = state.sheet === 'feasibility' || state.sheet === 'slides';
  $('printRow').hidden = !foldable;
  tokens($('printOpts'), PRINT, state.print, (v) => { state.print = v; renderPrint(); if (!drawnShown) renderResult(); });
  if (pdfLink) pdfLink.href = pdfHref(pdfLink.dataset.job);
  showReading();
}

// The finished drawing's PDF link, which the PRINT row points at the slides or the booklet. With BOOKLET there
// are two (Sami, 2026-12-15): the booklet as read, its pages side by side, to look through, and the booklet to
// print, its sheets in order with the fold and the staples marked.
let pdfLink = null, readingLink = null;
const booked = () => (state.sheet === 'feasibility' || state.sheet === 'slides') && state.print === 'booklet';
const pdfHref = (id) => '/api/jobs/' + id + '/pdf?download' + (booked() ? '&print=booklet' : '');
const readingHref = (id) => '/api/jobs/' + id + '/pdf?download&print=reading';
const pdfWords = () => (pdfLink && pdfLink.dataset.clean === '1' ? 'download pdf' : 'download pdf · watermarked');
function showReading() {
  if (!pdfLink) return;
  const words = pdfWords();
  pdfLink.textContent = booked() ? words.replace('download pdf', 'download booklet to print') : words;
  if (readingLink) {
    readingLink.hidden = !booked();
    readingLink.href = readingHref(pdfLink.dataset.job);
    readingLink.textContent = words.replace('download pdf', 'download booklet preview');
    // the first of the links is the one to press: the preview, where it shows
    const first = pdfLink.dataset.first === '1';
    readingLink.className = first ? 'btn primary' : 'btn';
    pdfLink.className = first && !booked() ? 'btn primary' : 'btn';
  }
}

// The address and options a finished drawing's links stand for: they hold
// GENERATE's place while neither changes.
let drawnFor = null;
// PRINT is left out: it picks which PDF of the drawing is downloaded, not what is drawn.
const asked = () => { const { print, ...drawn } = state; return JSON.stringify([addrInput.value.trim(), drawn]); };

/** A finished drawing's links give GENERATE its place back once the address
    or an option changes: what they would download is no longer what is asked. */
function syncGo() {
  if (drawnFor === null || drawnFor === asked()) return;
  drawnFor = null;
  linksEl.innerHTML = ''; pdfLink = null; readingLink = null;
  unlockWhat.hidden = true;
  noteEl.textContent = ''; errEl.textContent = '';
  syncOut();
  goIdle();
}

// What the server last said about this session: who is signed in, which side
// of the site they are on. The page is open either way.
let session = null;
/** What a visitor without an account may take away: the picture, no PDF. */
const GUEST = { pdf: false, cleanPdf: false, openData: false };

/** Take what the server told us about this session. */
function applySession(j) {
  session = j;
  // Signed in, the header band turns yellow: the page says whose it is
  // before a word is read. Remembered for the next page (nav.js), whose band
  // can then be yellow from the start instead of turning yellow on the
  // server's answer.
  $('band').classList.toggle('hi', Boolean(j.authed));
  try {
    localStorage.setItem('sa:authed', j.authed ? '1' : '');
    localStorage.setItem('sa:account', j.account ? '1' : '');
  } catch { /* private mode */ }
  // An account that has not clicked its verification link is told generating
  // waits on it, with the resend beside the words. Just back from the link
  // (?verified=1), the banner's place says so instead.
  const unverified = Boolean(j.account) && j.account.verified === false;
  $('verify').hidden = !unverified;
  if (!unverified && verifiedParam === '1') {
    $('verify').textContent = 'Email verified.';
    $('verify').hidden = false;
  }
  // Without a session, the way in sits in the nav; it is never a wall. A
  // session is a thirty-day cookie and the code field is hidden while one is
  // valid, so without a way to put it down a browser that entered the shared
  // code could not be handed the operator's — for a month. Both are in the
  // page from the start, one hidden, so the nav never gains a word after it
  // is drawn.
  $('signIn').hidden = Boolean(j.authed);
  // An account signs out on its own page (ACCOUNT); a session given by the
  // office's code has no such page, so SIGN OUT ends its row.
  $('signOut').hidden = !(j.authed && j.required) || Boolean(j.account);
  $('profileLink').hidden = !(j.authed && j.account);
  if (j.operator) {
    // The status view is the operator's, so the way to it only exists once the
    // operator code has been given. /api/status refuses anyone else regardless.
    const nav = $('nav');
    if (nav && !document.getElementById('statusLink')) {
      const a = document.createElement('a');
      a.id = 'statusLink';
      a.className = 'btn';
      a.href = '/status';
      a.textContent = 'STATUS';
      nav.append(a);
    }
  }
  renderAll();
}

/** Keep the style valid when the drawing changes: each drawing has its own, or none. */
function syncStyle() {
  const valid = STYLES[state.sheet].map((s) => s[0]);
  if (!valid.includes(state.template)) state.template = valid[0] ?? '';
}

/** Keep the scale valid when the drawing changes — 1:3000 means nothing for a lot. */
function syncScale() {
  const valid = SCALES[state.sheet].map((s) => s[0]);
  if (!valid.length) { state.scale = '0'; return; }
  if (!valid.includes(state.scale)) {
    state.scale = state.sheet === 'context' ? '3000' : valid[0];
  }
}

// ---- expected result -----------------------------------------------------

/** The two sheets that are maps take a scale and an orientation; the feasibility and the site report do not. */
const isMap = () => state.sheet === 'context' || state.sheet === 'site';

function caption(items, value) {
  const hit = items.find((i) => i[0] === value);
  return hit ? hit[2] : '';
}

// The site report and the feasibility have pages, so their frame turns through them:
// one every second and a half, from result-slides-1-<style>.jpg (result-feasibility-1-<style>.jpg:
// both decks' pages are drawn in each style) on until a number has no picture, then back
// to the first; a style picked while a deck turns shows the same page in that style. The pointer over the frame holds the page, a click turns it,
// and with reduced motion asked for it only turns on a click.
const PAGE_MS = 1500;
let deck = null;   // { sheet, template, page, last, timer, held }

// The samples once went out with a day's max-age, and a browser holding one of
// those copies would not ask again until the day was out. The query names them
// afresh, so those copies are never asked for; the server now revalidates every
// picture by its ETag, so this never needs bumping for a redraw.
const SAMPLE_Q = '?r=3';
const pageSrc = (n) => '/samples/result-' + (deck ? deck.sheet : 'slides') + '-' + n + (deck && deck.template ? '-' + deck.template : '') + '.jpg' + SAMPLE_Q;
const PAGED = { slides: 'Site report', feasibility: 'Feasibility' };
// Whose pages are drawn in every style, so the picture's name carries the style picked.
const STYLED_PAGES = { feasibility: true, slides: true };

// PRINT BOOKLET shows the decks' pages as the booklet (web/booklet.js); a
// finished drawing in the frame stays there whatever PRINT says.
const booklet = makeBooklet(resultImg.parentElement);
let drawnShown = false;
// Which of the decks' pages the booklet prints otherwise, drawn beside the samples (npm run samples);
// once known, a booklet on show takes them in at the page it is on.
let bookletPages = {};
// How many pages each deck's samples have (web/samples/pages.json, npm run samples), so a turn back from the
// first page goes round to the last before the frame has turned through them all.
let pageCounts = {};
fetch('/samples/pages.json' + SAMPLE_Q).then((r) => (r.ok ? r.json() : {})).then((j) => { pageCounts = j || {}; }).catch(() => {});
fetch('/samples/booklet-pages.json' + SAMPLE_Q).then((r) => (r.ok ? r.json() : {})).then((j) => {
  bookletPages = j || {};
  if (booklet.shown && !drawnShown) { booklet.key = booklet.key.split(':')[0] + ':?'; renderResult(); }
}).catch(() => {});

function stopDeck() {
  if (deck) clearTimeout(deck.timer);
  deck = null;
}

function showPage(n) {
  deck.page = n;
  swapTo(pageSrc(n));
  resultImg.alt = PAGED[deck.sheet] + ' on A3, page ' + n + (deck.last ? ' of ' + deck.last : '') +
    (deck.template ? ', ' + caption(STYLES[deck.sheet], deck.template) : '') +
    '. An example drawn for ' + exampleFor(deck.sheet) + '.';
}

/** The next page, fetched before it is shown so the frame never blinks; past the last, the first. */
function turnPage() {
  if (!deck) return;
  clearTimeout(deck.timer);
  const d = deck;
  const next = d.last && d.page >= d.last ? 1 : d.page + 1;
  const img = new Image();
  img.onload = () => { if (deck === d) { showPage(next); schedulePage(); } };
  img.onerror = () => { if (deck === d) { d.last = d.page; if (d.page > 1) showPage(1); schedulePage(); } };
  img.src = pageSrc(next);
}

function schedulePage() {
  if (!deck || deck.held || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  clearTimeout(deck.timer);
  deck.timer = setTimeout(turnPage, PAGE_MS);
}

/** The page before, before the first the last; fetched before it is shown, as turnPage does. */
async function turnBack() {
  if (!deck) return;
  clearTimeout(deck.timer);
  const d = deck;
  // The last page, where the frame has not met it yet: as pages.json says, or found by asking for pages until one is missing.
  if (d.page <= 1 && !d.last) d.last = pageCounts[d.sheet] || await lastPage(d);
  if (deck !== d) return;
  const prev = d.page > 1 ? d.page - 1 : d.last;
  if (!prev) { schedulePage(); return; }
  const img = new Image();
  img.onload = () => { if (deck === d) { showPage(prev); schedulePage(); } };
  img.onerror = () => { if (deck === d) schedulePage(); };
  img.src = pageSrc(prev);
}

/** The number of the deck's last sample page, by asking for each page in turn until one is missing. */
async function lastPage(d) {
  const has = (n) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(true); im.onerror = () => ok(false); im.src = pageSrc(n); });
  let n = Math.max(2, d.page + 1);
  while (deck === d && await has(n)) n++;
  return n - 1;
}

// The strip down the frame's left edge, about a sixth of it (the page's left column: its number, lead and
// sources), turns back a page; a click anywhere else on to the next. The pointer shows a back arrow over the
// strip. The booklet keeps the same strip (BACK_ZONE in web/booklet.js).
const BACK_ZONE = 0.17;
const inBackZone = (ev) => {
  const r = resultImg.parentElement.getBoundingClientRect();
  return ev.clientX < r.left + r.width * BACK_ZONE;
};
resultImg.addEventListener('click', (ev) => {
  if (!deck) return;
  if (inBackZone(ev)) turnBack(); else turnPage();
});
resultImg.parentElement.addEventListener('mousemove', (ev) => {
  const paging = Boolean(deck || booklet.shown) && !drawnShown;
  resultImg.parentElement.classList.toggle('paging', paging);
  resultImg.parentElement.classList.toggle('backzone', paging && inBackZone(ev));
});
resultImg.parentElement.addEventListener('mouseleave', () => resultImg.parentElement.classList.remove('backzone', 'paging'));
resultImg.parentElement.addEventListener('mouseenter', () => { if (deck) { deck.held = true; clearTimeout(deck.timer); } });
resultImg.parentElement.addEventListener('mouseleave', () => { if (deck) { deck.held = false; schedulePage(); } });

/** Show the sample for the whole selection, named as `npm run samples` writes it. */
function renderResult() {
  // Whatever finished drawing held the frame, an option picked or a new run
  // started means the frame is the expected sample again.
  drawnShown = false;
  if (PAGED[state.sheet] && state.print === 'booklet') {
    // PRINT BOOKLET: the same pages, as the stapled booklet they print as
    // (web/booklet.js). The picture stays under it, unseen, holding the
    // frame's size.
    const template = STYLED_PAGES[state.sheet] ? state.template : '';
    const key = state.sheet + ':' + template;
    const sheet = state.sheet;
    // Every page past the cover shows as the booklet prints it: the slides are drawn in their own frame (A3, not
    // folding, render/slideFrame.ts), so the booklet has its own picture of every spread, result-<deck>-booklet-<n>
    // (npm run samples). It must never fold a slide's picture: before booklet-pages.json had come, or from a copy of
    // it cached from before the frame, the slides' own pictures were folded (Sami 2026-12-17: "this design should
    // be slides. not booklet").
    const own = (n) => n > 1 || (bookletPages[sheet] || []).includes(n);
    const srcOf = (n) => '/samples/result-' + sheet + '-' + (own(n) ? 'booklet-' : '') + n + (template ? '-' + template : '') + '.jpg' + SAMPLE_Q;
    const alt = PAGED[sheet] + ' printed as an A4 booklet, stapled on the fold, its pages turning' +
      (template ? ', ' + caption(STYLES[sheet], template) : '') + '. An example drawn for ' + exampleFor(sheet) + '.';
    if (booklet.shown && booklet.key === key) return;
    stopDeck();
    resultImg.hidden = false;
    resultMissing.hidden = true;
    if (resultImg.getAttribute('src') !== srcOf(1)) swapTo(srcOf(1));
    resultImg.alt = '';
    // the booklet's own cover spread, back | front (npm run samples draws it)
    const cover = '/samples/result-' + sheet + '-cover' + (template ? '-' + template : '') + '.jpg' + SAMPLE_Q;
    if (booklet.shown && booklet.key.split(':')[0] === sheet) booklet.restyle(srcOf, alt, cover, pageCounts[sheet]);
    else booklet.show(srcOf, alt, cover, pageCounts[sheet]);
    booklet.key = key;
    return;
  }
  booklet.hide();
  if (PAGED[state.sheet]) {
    const template = STYLED_PAGES[state.sheet] ? state.template : '';
    // renderAll runs on every pick; a deck already turning keeps its place, and a style picked shows its page in it.
    if (deck && deck.sheet === state.sheet) {
      if (deck.template !== template) { deck.template = template; deck.last = 0; showPage(deck.page); schedulePage(); }
      return;
    }
    stopDeck();
    deck = { sheet: state.sheet, template, page: 1, last: 0, timer: 0, held: resultImg.parentElement.matches(':hover') };
    resultImg.hidden = false;
    resultMissing.hidden = true;
    showPage(1);
    schedulePage();
    return;
  }
  stopDeck();
  const parts = isMap()
    ? [state.sheet, state.scale, state.rotate, state.template]
    : [state.sheet];
  const src = '/samples/result-' + parts.join('-') + '.jpg' + SAMPLE_Q;
  let text = caption(SHEETS, state.sheet);
  if (isMap()) text += ' ' + caption(SCALES[state.sheet], state.scale) + ', ' + caption(NORTH, state.rotate);
  const style = caption(STYLES[state.sheet], state.template);
  text += (style ? ', ' + style : '') + '.';
  // The frame shows the picture alone; what it is is said to a screen reader.
  resultImg.alt = text + ' An example drawn for ' + exampleFor(state.sheet) + '.';
  // renderAll runs on every pick; asking again for the picture already shown
  // would only make it flicker.
  if (resultImg.getAttribute('src') !== src) {
    resultImg.hidden = false;
    resultMissing.hidden = true;
    swapTo(src);
  }
}
/** A finished drawing takes the result frame, alone: the address field names it. */
function showDrawn(id, address) {
  stopDeck();
  booklet.hide();
  drawnShown = true;
  resultMissing.hidden = true;
  resultImg.hidden = false;
  resultImg.alt = 'The finished drawing for ' + address + '.';
  swapTo('/api/jobs/' + id + '/preview');
}

/* A new picture in the frame crossfades with the one shown: a copy of the old
   one, the ghost, stays over the frame while the next loads under it, and
   fades away once it is in. The last picture is still dimmed while a slow one
   is on its way, so it is not passed off as the new choice's — the ghost
   dims, after a beat, so a picture that is already at hand does not blink.
   With nothing on show yet, or less motion asked for, the picture is just
   swapped, dimmed until it loads. */
let ghost = null;
function dropGhost() {
  if (ghost) ghost.remove();
  ghost = null;
}
function swapTo(src) {
  dropGhost();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!still && !resultImg.hidden && resultImg.complete && resultImg.naturalWidth) {
    const g = resultImg.cloneNode();
    g.removeAttribute('id');
    g.alt = '';
    g.setAttribute('aria-hidden', 'true');
    g.className = 'ghost';
    // Last in the frame, so it is over any ghost still fading from a pick
    // just before.
    resultImg.parentElement.append(g);
    ghost = g;
    setTimeout(() => { if (ghost === g) g.classList.add('loading'); }, 150);
  } else {
    resultImg.classList.add('loading');
  }
  resultImg.src = src;
}

resultImg.addEventListener('load', () => {
  resultImg.classList.remove('loading');
  if (!ghost) return;
  const g = ghost;
  ghost = null;
  g.classList.add('out');
  setTimeout(() => g.remove(), 400);
});
// A combination without a picture says so rather than showing a broken image
// or, worse, the previous choice's picture as if it were this one's.
resultImg.addEventListener('error', () => {
  stopDeck();
  dropGhost();
  resultImg.classList.remove('loading');
  resultImg.hidden = true;
  resultMissing.hidden = false;
});

/* Started from the address field on a phone, GENERATE — the progress now —
   can be below the screen, and the field look as if it did nothing. Bring it
   into view. */
function revealOutput() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  go.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
}

// ---- the welcome page ------------------------------------------------------

/* The welcome's two windows, startHero and stopHero, are web/hero.js. */

function showWelcome() {
  loginForm.hidden = true;
  f.hidden = true;
  welcome.hidden = false;
  startHero();
  markNav();
}

/** GENERATE in the nav carries the accent underline while the tool is the
    view, as the other pages' names do on their own page. */
function markNav() {
  $('navGen').classList.toggle('active', !f.hidden);
}

/** Into the tool, account or none — drawing never asks for one: TRY, GENERATE
    in the nav, and the way back out of the account form. */
function openTool() {
  welcome.hidden = true;
  loginForm.hidden = true;
  stopHero();
  f.hidden = false;
  markNav();
  syncGenHuman();
  addrInput.focus();
}
$('tryBtn').addEventListener('click', openTool);
// On this page GENERATE opens the tool where it stands; from the other pages
// its link, /?generate, lands on it.
$('navGen').addEventListener('click', (e) => { e.preventDefault(); openTool(); });

// ---- http helpers --------------------------------------------------------

// A restart, a proxy hiccup or a rate limit can answer with an empty or
// non-JSON body; r.json() throws "Unexpected end of JSON input" there and the
// raw parser message ends up in front of the user. Always read defensively.
async function readJson(r) {
  const text = await r.text().catch(() => '');
  if (!text) return {};
  try { return JSON.parse(text); } catch { return {}; }
}

function httpMessage(r, j) {
  if (j && j.error) return j.error;
  if (r.status === 401) return 'session expired, reload and unlock again';
  if (r.status === 429) return 'rate limited, wait a minute';
  if (r.status >= 500) return 'service restarting, try again shortly';
  return 'request failed (HTTP ' + r.status + ')';
}

// ---- address type-ahead --------------------------------------------------

const addrInput = $('address');
const suggestBox = $('suggest');
// The empty field names the address the samples in the frame were drawn for.
addrInput.placeholder = EXAMPLE_ADDRESS;
let suggestTimer = null, activeIdx = -1, lastQuery = '';

function closeSuggest() { suggestBox.classList.remove('open'); activeIdx = -1; }

/** A line of guidance in place of results — never selectable. */
function showNote(text) {
  suggestBox.innerHTML = '';
  const li = document.createElement('li');
  li.className = 'hint';
  li.textContent = text;
  suggestBox.append(li);
  suggestBox.classList.add('open');
  activeIdx = -1;
}

function renderSuggest(items) {
  if (!items.length) return showNote('no match, check the street and the suburb');
  suggestBox.innerHTML = '';
  items.forEach((a, i) => {
    const li = document.createElement('li');
    li.textContent = a;
    li.addEventListener('mousedown', (e) => { e.preventDefault(); addrInput.value = a; closeSuggest(); });
    li.addEventListener('mouseenter', () => { activeIdx = i; highlight(); });
    suggestBox.append(li);
  });
  suggestBox.classList.add('open');
}
function highlight() {
  [...suggestBox.children].forEach((li, i) => li.classList.toggle('active', i === activeIdx));
}

addrInput.addEventListener('input', () => {
  syncGo();
  const q = addrInput.value.trim();
  clearTimeout(suggestTimer);
  if (q.length < 4) return closeSuggest();
  // The address register is indexed on the address string, which begins with
  // the house number, so a street-first query cannot be answered at all —
  // matching mid-string takes the service half a minute. Say what to type
  // instead of leaving the field looking broken.
  if (!/^\d/.test(q)) return showNote('start with the house number, e.g. ' + EXAMPLE_ADDRESS);
  suggestTimer = setTimeout(async () => {
    if (q === lastQuery) return;
    lastQuery = q;
    // The lookup runs from about half a second to four, depending on the
    // upstream service, which is long enough for a silent field to read as
    // broken.
    showNote('searching…');
    try {
      const r = await fetch('/api/address?q=' + encodeURIComponent(q));
      const j = await readJson(r);
      if (addrInput.value.trim() !== q) return;        // superseded by newer typing
      // The reply can also land after the field has been left or the job
      // started; rendering then would pop the list back open over the page.
      if (document.activeElement !== addrInput) return closeSuggest();
      renderSuggest(j.suggestions || []);
    } catch { closeSuggest(); }
  }, 250);
});

addrInput.addEventListener('keydown', (e) => {
  if (!suggestBox.classList.contains('open')) return;
  if (suggestBox.querySelector('.hint')) {           // a note, nothing to walk
    if (e.key === 'Escape') closeSuggest();
    return;
  }
  const n = suggestBox.children.length;
  if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx = (activeIdx + 1) % n; highlight(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx = (activeIdx - 1 + n) % n; highlight(); }
  else if (e.key === 'Enter' && activeIdx >= 0) {
    e.preventDefault();
    addrInput.value = suggestBox.children[activeIdx].textContent;
    closeSuggest();
  } else if (e.key === 'Escape') closeSuggest();
});
addrInput.addEventListener('blur', () => setTimeout(closeSuggest, 120));

// ---- session -------------------------------------------------------------

/* Four uses of one form: an account's email and password, a new free account,
   the office's shared code (which also takes the operator code, since that
   grants a superset and an operator should not need two sessions), and asking
   for a password-reset email. The operator's own gate is /admin, which asks
   whatever session is held — this page hides its form once any session exists.
   A fifth state, choosing the new password, arrives only by the emailed link
   (?reset=<token>) and takes the form over. */
const AUTH_MODES = [
  // [value, label, button, password placeholder, autocomplete]
  ['signin', 'sign in',  'SIGN IN',          'password',                       'current-password'],
  ['signup', 'sign up',  'SIGN UP',          'password, 8 characters or more', 'new-password'],
  ['code',   'code',     'UNLOCK',           'access code',                    'off'],
  ['reset',  'reset',    'RESET',            '',                               'off'],
];
const boot = new URLSearchParams(location.search);
// ?signup is where the pricing page sends someone who has no account yet.
let authMode = boot.has('signup') ? 'signup' : 'signin';
// The emailed reset link. The token is spent on the server when the new
// password is set, so the URL is only cleaned then — a reload keeps the form.
let resetToken = /^[0-9a-f]{64}$/.test(boot.get('reset') || '') ? boot.get('reset') : null;
// The emailed sign-up link, which makes the account only when its button is
// pressed: mail scanners open links, and one opening must spend nothing.
let confirmToken = /^[0-9a-f]{64}$/.test(boot.get('confirm') || '') ? boot.get('confirm') : null;

// ---- the human check -----------------------------------------------------
// Cloudflare Turnstile, when the server has a key for it (/api/me says which).
// Asked at sign-up and for a reset email always, at sign-in once the server
// says a few wrong passwords have gone before, and before GENERATE for a
// visitor without a session. Its script is fetched only when a widget is first
// needed, so a signed-in visitor who never opens the form never loads it.
let humanToken = '', humanWidget = null, humanScript = null, signinNeedsHuman = false;
const humanKey = () => (session && session.humanCheck) || null;

/**
 * What to tell someone when Cloudflare could not run the check. The widget is
 * invisible until it needs a click, so a check that fails says nothing itself:
 * the form then asked for a confirmation there was nothing on the page to
 * give. Cloudflare's 110… codes are the key's own set-up, 110200 a page
 * address the key is not registered for (the site reached by another name,
 * a new server before the domain has moved to it); waiting does not cure those.
 */
function humanTrouble(code, wayOut) {
  const c = String(code || '').replace(/[^0-9]/g, '');
  const what = c.startsWith('110')
    ? 'the human check is not set up for this address'
    : 'the human check could not run';
  return what + (c ? ' (Cloudflare ' + c + ')' : '') + (wayOut ? ', ' + wayOut : '');
}

function loadTurnstile() {
  humanScript = humanScript || new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    sc.async = true;
    sc.onload = () => resolve(window.turnstile);
    sc.onerror = () => { humanScript = null; reject(new Error('the human check did not load')); };
    document.head.append(sc);
  });
  return humanScript;
}

/** The widget shown when this form needs it, and put away when it does not. */
async function syncHuman() {
  const box = $('human');
  const wanted = Boolean(humanKey()) && !resetToken && !confirmToken &&
    (authMode === 'signup' || authMode === 'reset' || signinNeedsHuman);
  $('humanBar').hidden = !wanted;
  if (!wanted || humanWidget !== null) return;
  try {
    const ts = await loadTurnstile();
    if (humanWidget !== null) return;
    humanWidget = ts.render(box, {
      sitekey: humanKey(),
      // Invisible unless Cloudflare needs a click: most people see nothing,
      // and the frame appears only for the few it asks.
      appearance: 'interaction-only',
      'before-interactive-callback': () => { $('humanBar').classList.remove('quiet'); },
      'after-interactive-callback': () => { $('humanBar').classList.add('quiet'); },
      callback: (t) => { humanToken = t; $('authError').textContent = ''; },
      'expired-callback': () => { humanToken = ''; },
      'error-callback': (code) => {
        humanToken = '';
        $('authError').textContent = humanTrouble(code, 'reload the page and try again');
      },
    });
  } catch (err) {
    $('authError').textContent = err.message + ', reload the page and try again';
  }
}

/**
 * Pressed before the silent check has answered: wait for it a few seconds,
 * rather than send a form the server will turn away. Not while Cloudflare is
 * asking for a click: that one is the person's to answer.
 */
async function humanReady() {
  const bar = $('humanBar');
  if (bar.hidden || humanToken || !bar.classList.contains('quiet')) return;
  $('authGo').disabled = true;
  for (let i = 0; i < 40 && !humanToken && bar.classList.contains('quiet'); i++)
    await new Promise((r) => setTimeout(r, 250));
  $('authGo').disabled = false;
}

/** A token is good once: after every answer the widget is asked for a fresh one. */
function resetHuman() {
  humanToken = '';
  if (humanWidget !== null && window.turnstile) window.turnstile.reset(humanWidget);
}

// The same check before GENERATE, a widget of its own: the account form and
// the tool are never on the page together, and a token is good for one form.
// Only without a session — an account passed the check at sign-up.
let genToken = '', genWidget = null, genTrouble = '';

async function syncGenHuman() {
  const wanted = Boolean(humanKey()) && !(session && session.authed);
  $('genHumanBar').hidden = !wanted;
  if (!wanted || genWidget !== null) return;
  try {
    const ts = await loadTurnstile();
    if (genWidget !== null) return;
    genWidget = ts.render($('genHuman'), {
      sitekey: humanKey(),
      appearance: 'interaction-only',
      'before-interactive-callback': () => { $('genHumanBar').classList.remove('quiet'); },
      'after-interactive-callback': () => { $('genHumanBar').classList.add('quiet'); },
      callback: (t) => { genToken = t; genTrouble = ''; },
      'expired-callback': () => { genToken = ''; },
      // Kept for GENERATE to say, not said now: the check runs as the page
      // opens, before anything has been asked for.
      'error-callback': (code) => { genToken = ''; genTrouble = humanTrouble(code, 'sign in to draw'); },
    });
  } catch (err) {
    fail(err.message + ', reload the page and try again');
  }
}

/** As humanReady, for GENERATE: wait out the silent check, not a click. */
async function genReady() {
  const bar = $('genHumanBar');
  for (let i = 0; i < 40 && !bar.hidden && !genToken && !genTrouble && bar.classList.contains('quiet'); i++)
    await new Promise((r) => setTimeout(r, 250));
}

function resetGenHuman() {
  genToken = '';
  if (genWidget !== null && window.turnstile) window.turnstile.reset(genWidget);
}
// Back from the verification link: '1' verified, '0' expired or already used.
const verifiedParam = boot.get('verified');
if (verifiedParam !== null) history.replaceState(null, '', '/');
// The about page's search submits here as ?address=: the address is typed
// into the field on landing, once, and the URL cleaned so a reload or a
// shared link does not keep re-searching it.
let bootAddress = (boot.get('address') || '').trim();
if (boot.has('address')) history.replaceState(null, '', '/');
// GENERATE in the other pages' nav asks for the tool the same way, by ?generate.
const bootGenerate = boot.has('generate');
if (bootGenerate) history.replaceState(null, '', '/');

function renderAuth() {
  $('authRow').hidden = Boolean(resetToken || confirmToken);
  syncHuman();
  if (confirmToken) {
    // Nothing to type: the link is the proof, and the press is the person.
    $('emailBar').hidden = true;
    $('codeBar').hidden = true;
    $('code2Bar').hidden = true;
    $('nameBar').hidden = $('firmBar').hidden = true;
    $('authGo').textContent = 'FINISH SIGNING UP';
    note('Your email is confirmed by the link. Press to make the account and sign in.');
    return;
  }
  if (resetToken) {
    $('emailBar').hidden = true;
    $('codeBar').hidden = false;
    $('code').placeholder = 'new password, 8 characters or more';
    $('code').autocomplete = 'new-password';
    $('code2Bar').hidden = false;
    $('nameBar').hidden = $('firmBar').hidden = true;
    $('authGo').textContent = 'SET NEW PASSWORD';
    return;
  }
  tokens($('authOpts'), AUTH_MODES, authMode, (v) => {
    authMode = v; renderAuth();
    $('authError').textContent = ''; $('authNote').hidden = true;
  });
  const m = AUTH_MODES.find((x) => x[0] === authMode);
  $('emailBar').hidden = authMode === 'code';
  // Asking for the reset email takes only the address; a password field here
  // would invite typing the new password into a form that cannot take one yet.
  $('codeBar').hidden = authMode === 'reset';
  $('code2Bar').hidden = authMode !== 'signup';
  // Who the account is, if they care to say: asked at sign up only.
  $('nameBar').hidden = $('firmBar').hidden = authMode !== 'signup';
  $('authGo').textContent = m[2];
  $('code').placeholder = m[3];
  $('code').autocomplete = m[4];
}

function note(text) {
  const n = $('authNote');
  n.textContent = text;
  n.hidden = !text;
}

function showLogin() {
  f.hidden = true;
  welcome.hidden = true;
  stopHero();
  loginForm.hidden = false;
  markNav();
  renderAuth();
  $('authError').textContent = '';
  // Clicked in a browser that holds no session (another device, say): the
  // click still verified, so say so beside the form it lands on.
  if (verifiedParam === '1') note('Email verified. Sign in.');
  else if (verifiedParam === '0') note('That verification link has expired or was already used. Sign in and resend it.');
  if (confirmToken) $('authGo').focus();
  else (resetToken || authMode === 'code' ? $('code') : $('email')).focus();
}

/** The form opened on purpose — SIGN IN, an unlock, an emailed link. */
function openAuth(mode, why) {
  authMode = mode;
  showLogin();
  if (why) note(why);
}

function enter(j) {
  loginForm.hidden = true;
  welcome.hidden = true;
  stopHero();
  f.hidden = false;
  markNav();
  applySession(j);
  syncGenHuman();
  addrInput.focus();
  // Carried over from the about page's search: the field takes the address as
  // if it had been typed, so the suggestions open on what was searched.
  if (bootAddress) {
    addrInput.value = bootAddress;
    bootAddress = '';
    addrInput.dispatchEvent(new Event('input'));
  }
  resumeJob();
  // They came to the form from UNLOCK THIS ADDRESS: carry on to Stripe now
  // that there is an account to buy with.
  if (pendingUnlockJob && j.account) {
    const id = pendingUnlockJob;
    pendingUnlockJob = null;
    unlock(id);
  }
  // They came from SIGN UP FREE TO DOWNLOAD under a drawing, in this page or,
  // through the emailed link, another: show it again, now with its PDF.
  else if (j.authed) {
    const id = takeDownload();
    if (id) {
      startOutput('loading');
      poll(id);
    }
  }
}

// Drawing never waits on the form: this is the way back out of it.

// The emailed reset link outranks whatever session this browser holds: the
// person following it came to set a password, not to be signed straight in.
// Signed in, the tool takes the page; a visitor lands on the welcome, and TRY
// opens the same tool — unless they arrived wanting it: an ?address= from the
// about page's search, GENERATE in another page's nav (?generate), or a ?job=
// link back to a drawing. The form opens only
// where it is wanted: ?signup and ?signin (the pricing page's buttons), or
// back from the verification link with no session to land in.
const wantsTool = Boolean(bootAddress) || bootGenerate || new URLSearchParams(location.search).has('job');
if (resetToken || confirmToken) showLogin();
else fetch('/api/me').then(async (r) => {
  const j = await readJson(r);
  if (!j.authed && (boot.has('signup') || boot.has('signin') || verifiedParam !== null)) {
    applySession(j);
    return showLogin();
  }
  if (!j.authed && !wantsTool) {
    applySession(j);
    return showWelcome();
  }
  enter(j);
}).catch(() => {
  applySession({ authed: false, grants: GUEST });
  if (wantsTool) enter({ authed: false, grants: GUEST });
  else showWelcome();
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const authErr = $('authError');
  authErr.textContent = '';
  note('');
  const password = $('code').value;
  // Choosing a password asks for it twice; a mismatch never leaves the page.
  if (!$('code2Bar').hidden && $('code2').value !== password) {
    authErr.textContent = 'the two passwords do not match';
    $('code2').focus();
    return;
  }
  let path, body;
  if (confirmToken) {
    path = '/api/signup/confirm'; body = { token: confirmToken };
  } else if (resetToken) {
    path = '/api/password/reset'; body = { token: resetToken, password };
  } else if (authMode === 'reset') {
    path = '/api/password/forgot'; body = { email: $('email').value.trim() };
  } else if (authMode === 'code') {
    path = '/api/login'; body = { code: password };
  } else {
    path = authMode === 'signup' ? '/api/signup' : '/api/login';
    body = { email: $('email').value.trim(), password };
    if (authMode === 'signup') { body.name = $('suName').value.trim(); body.company = $('suFirm').value.trim(); }
  }
  // The human check's token, and the trap field that only a bot fills in.
  await humanReady();
  body.human = humanToken;
  body.website = $('website').value;
  let r;
  try {
    r = await fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    authErr.textContent = 'no answer from the server, try again';
    return;
  }
  const j = await readJson(r);
  resetHuman();
  if (!r.ok) {
    authErr.textContent = httpMessage(r, j);
    // A few wrong passwords, and the next try meets the human check.
    if (j.human && !signinNeedsHuman) { signinNeedsHuman = true; syncHuman(); }
    if (confirmToken && r.status === 400) {
      // A spent or expired link: back to an ordinary form, to sign up again.
      confirmToken = null; history.replaceState(null, '', '/'); authMode = 'signup'; renderAuth();
      // This path never asked /api/me, so the human check's key comes now.
      fetch('/api/me').then(readJson).then((m) => { session = m; syncHuman(); }).catch(() => {});
    }
    return;
  }
  if (j.pending) {
    // Signed up, but no account until the emailed link is pressed.
    $('code').value = '';
    $('code2').value = '';
    note(j.message || 'Check your email. The link to finish signing up is on its way.');
    return;
  }
  if (!resetToken && !confirmToken && authMode === 'reset') {
    // One answer whether or not the address has an account — the server's
    // words, so the page cannot be made to say which.
    note(j.message || 'If that email has an account, a reset link is on its way to it.');
    return;
  }
  if (resetToken || confirmToken) { resetToken = confirmToken = null; history.replaceState(null, '', '/'); }
  signinNeedsHuman = false;
  enter(j);
});

// The sign-up's email never arrived, or its link ran out.
$('resend').addEventListener('click', async () => {
  const b = $('resend');
  b.disabled = true;
  let r, j;
  try {
    r = await fetch('/api/verify/resend', { method: 'POST' });
    j = await readJson(r);
  } catch {
    b.disabled = false;
    b.textContent = 'no answer from the server, resend the email';
    return;
  }
  if (r.ok) { b.textContent = j.message || 'sent'; return; }
  b.disabled = false;
  b.textContent = httpMessage(r, j) + ', resend the email';
});

// ---- run -----------------------------------------------------------------

/** How long ago the sheet being handed back was drawn, in words. */
function ago(mins) {
  if (!(mins > 0)) return 'a moment ago';
  if (mins < 60) return mins === 1 ? 'a minute ago' : mins + ' minutes ago';
  const h = Math.round(mins / 60);
  return h === 1 ? 'an hour ago' : h + ' hours ago';
}

/* The server answers an identical request with the sheet it already drew, so
   say so — an instant PDF is otherwise indistinguishable from a stale one — and
   put the way to insist on a new one right next to the claim. */
function noteReused(mins) {
  noteEl.textContent = 'this sheet was drawn ' + ago(mins) + ', reusing it · ';
  const again = document.createElement('button');
  again.type = 'button';
  again.textContent = 'generate a fresh one';
  again.addEventListener('click', () => submit(true));
  noteEl.append(again);
}

/* A drawing made while a public portal was down, from the copies kept of it:
   a small badge says so, the copies and their dates say which, and the way to
   draw it again from live data sits next to it. The drawing's own title block
   says the same in its small print. */
function noteLocal(local) {
  const line = document.createElement('div');
  const badge = document.createElement('span');
  badge.className = 'local-badge';
  badge.textContent = 'Drawn from local copies';
  line.append(badge);
  const kept = (local.copies || []).map((c) => c.label.toLowerCase() + ' kept ' + c.kept);
  const missing = (local.notAvailable || []).map((l) => l.toLowerCase() + ' not available');
  const words = kept.concat(missing).join(' · ');
  if (words) line.append(' ' + words);
  if ((local.copies || []).some((c) => c.outOfDate)) {
    const old = document.createElement('span');
    old.className = 'warn';
    old.textContent = ' · OUT-OF-DATE COPY';
    line.append(old);
  }
  line.append(local.portalsBack ? ' · the portals answer again · ' : ' · ');
  const again = document.createElement('button');
  again.type = 'button';
  again.textContent = 'draw again from live data';
  again.addEventListener('click', () => submit(true));
  line.append(again);
  noteEl.append(line);
}

async function submit(fresh) {
  const address = addrInput.value.trim();
  // The samples' address in the empty field is only its placeholder: the
  // caret there says an address of one's own is wanted.
  if (!address) return addrInput.focus();
  clearTimeout(suggestTimer);
  closeSuggest();
  startOutput('sending');
  revealOutput();
  try {
    await genReady();
    const human = genToken;
    // The check failed and gave no token: say why here, rather than send a
    // request the server can only answer with "confirm you are human".
    if (!human && genTrouble && !$('genHumanBar').hidden) throw new Error(genTrouble);
    resetGenHuman();
    const r = await fetch('/api/jobs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address, scale: state.scale, rotate: state.rotate,
                             sheet: state.sheet, template: state.template, fresh: fresh === true,
                             human }),
    });
    const j = await readJson(r);
    if (!r.ok) throw new Error(httpMessage(r, j));
    if (!j.id) throw new Error('service restarting, try again shortly');
    if (j.reused) noteReused(j.ageMinutes);
    // Someone else asked for this drawing first and it is still running;
    // following their job is why this one does not join the queue behind it.
    else if (j.joined) noteEl.textContent = 'already being drawn for this address, following that run';
    syncOut();
    poll(j.id);
  } catch (err) { fail(err.message); }
}

f.addEventListener('submit', (e) => {
  e.preventDefault();
  submit(false);
});

// ---- progress ------------------------------------------------------------

/* The server says where a job is (queued, drawing, done) and how long drawings
   of its kind have taken lately (expectedSeconds), not how far along it is:
   nothing inside the pipeline knows its own fraction. So GENERATE says the time
   left by that, and its yellow fills by time: steadily to nine tenths at the
   expected length, then ever more slowly, so it never stands still and never
   reaches the end before the server says the drawing is done. */
let runningSince = 0;
let expectedSeconds = 0;

function timeFraction(seconds, expected) {
  const t = seconds / Math.max(10, expected || 120);
  return t < 1 ? 0.9 * t : 0.9 + 0.08 * (1 - Math.exp(-(t - 1) * 2));
}

/** Seconds left, said the way a person would: minutes while there are some, then "under a minute", then "nearly done". */
function timeLeft(seconds) {
  if (seconds >= 75) return 'about ' + Math.round(seconds / 60) + ' min left';
  if (seconds >= 15) return 'under a minute left';
  return 'nearly done';
}

/** GENERATE's word and fill while the drawing runs, between polls too so the time left counts down. */
function tickRunning() {
  if (!runningSince) return;
  const seconds = (Date.now() - runningSince) / 1000;
  goWord.textContent = 'drawing · ' + timeLeft(expectedSeconds - seconds);
  setProgress(timeFraction(seconds, expectedSeconds));
}
setInterval(tickRunning, 1000);

function setProgress(fraction) {
  goFill.style.width = (fraction * 100).toFixed(1) + '%';
}

/** The box under GENERATE, only when there is something in it to say. */
function syncOut() {
  out.hidden = !noteEl.textContent && !errEl.textContent;
}

/** GENERATE at rest: yellow, the way to a drawing. */
function goIdle() {
  go.hidden = false;
  go.disabled = false;
  goWord.textContent = 'GENERATE';
  runningSince = 0;
  setProgress(0);
}

/** GENERATE becomes the drawing's progress, its fill empty, its word `word`;
    nothing of the last drawing is left under it. */
function startOutput(word) {
  drawnFor = null;
  errEl.textContent = ''; linksEl.innerHTML = ''; pdfLink = null; readingLink = null; noteEl.textContent = '';
  syncOut();
  unlockWhat.hidden = true;
  go.hidden = false;
  go.disabled = true;
  goWord.textContent = word;
  runningSince = 0;
  setProgress(0);
  // The result frame goes back to the expected sample while this one draws.
  renderResult();
}

// misses: consecutive transient failures. A generation takes minutes, so a
// deploy or a dropped connection mid-run must not throw the sheet away —
// keep polling for a while before giving up.
async function poll(id, misses) {
  misses = misses || 0;
  try {
    const r = await fetch('/api/jobs/' + id);
    if (r.status >= 500) {
      if (misses < 20) {
        goWord.textContent = 'reconnecting'; runningSince = 0;
        return setTimeout(() => poll(id, misses + 1), 3000);
      }
      throw new Error('service restarting, try again shortly');
    }
    const j = await readJson(r);
    if (r.status === 404) throw new Error('service restarted and lost the job, run again');
    if (!r.ok) throw new Error(httpMessage(r, j));

    if (j.status === 'queued' && j.queuePosition > 0) {
      goWord.textContent = j.queuePosition === 1
        ? 'queued · next in line'
        : 'queued · ' + (j.queuePosition - 1) + ' ahead · ' + timeLeft(j.etaSeconds || j.etaMinutes * 60);
      runningSince = 0;
      setProgress(0);
    } else if (j.status === 'running') {
      // The server's clock, so the time left is right after a reload or a
      // reconnect, and the expected length as the server last knew it.
      expectedSeconds = j.expectedSeconds || 0;
      runningSince = Date.now() - (j.elapsedSeconds || 0) * 1000;
      tickRunning();
    }

    if (j.status === 'done') {
      runningSince = 0;
      // Done says itself: the drawing takes the frame and its downloads take
      // GENERATE's place under the options.
      linksEl.innerHTML = ''; pdfLink = null; readingLink = null;
      // What this viewer may take away of this drawing, as the server says:
      // the plan's, or everything once its site is bought. The server decides
      // regardless — a free account asking for the CAD gets 402.
      const grants = j.grants || GUEST;
      // Back from paying for this site: Stripe tells the server by webhook,
      // which can land a few seconds after the visitor does.
      if (awaitingPayment > 0 && !grants.cleanPdf) {
        awaitingPayment -= 1;
        noteEl.textContent = 'payment received, unlocking the site…';
        syncOut();
        return setTimeout(() => poll(id, 0), 2000);
      }
      if (returnedFromPayment) {
        noteEl.textContent = grants.cleanPdf ? 'site unlocked'
          : 'payment not confirmed yet, reload this page in a minute';
        returnedFromPayment = false;
      }
      // The drawing itself takes the result frame above: a picture of a few
      // hundred kilobytes shows at once where the PDF can be tens of
      // megabytes, so the PDF is downloaded rather than opened.
      if (j.hasPreview) showDrawn(id, j.address);
      // Back from paying or from a link, the field is empty: it names the
      // drawing in the frame all the same.
      if (!addrInput.value.trim() && j.address) addrInput.value = j.address;
      // Without an account the drawing is its picture above; the PDF starts
      // with a free account, and the form brings the visitor back to it.
      if (!grants.pdf) {
        addButton('sign up free to download the pdf', () => {
          rememberDownload(id);
          openAuth('signup', 'A free account downloads the PDF, with a watermark. Sign up, or sign in, and the drawing is waiting.');
        });
      }
      if (j.unlock) {
        // What is bought, said in full: the address, not just this drawing of
        // it. The caveat on a line of its own.
        unlockWhat.textContent = 'Every drawing of this address, clean, with CAD and data, ' +
          'for 30 days.\nMade from open data with no guarantee it is complete (see /terms).';
        unlockWhat.hidden = false;
        addButton('unlock this address · ' + j.unlock, () => unlock(id));
      }
      if (grants.pdf) {
        // with PRINT BOOKLET the booklet as read comes first, to look through, and the booklet to print beside it
        pdfLink = addLink(grants.cleanPdf ? 'download pdf' : 'download pdf · watermarked', pdfHref(id), { download: true });
        pdfLink.dataset.job = id;
        pdfLink.dataset.clean = grants.cleanPdf ? '1' : '';
        pdfLink.dataset.first = pdfLink.classList.contains('primary') ? '1' : '';
        readingLink = addLink('', readingHref(id), { download: true });
        linksEl.insertBefore(readingLink, pdfLink);
        showReading();
        // The same PDF, opened in Drawing Editor to mark up, measure and edit.
        if (j.editor) addEdit(id, j.editor, j.editorElsewhere);
      }
      // The CAD and the data only where they may be taken: the unlock above
      // says what paying adds.
      if (grants.openData) {
        if (j.hasCad) addLink('download cad', '/api/jobs/' + id + '/cad');
        if (j.hasData) addLink(j.sheet === 'slides' ? 'download json' : 'download csv', '/api/jobs/' + id + '/data');
      }
      if (j.local) noteLocal(j.local);
      // The box stays only for something to say: a drawing reused, with the
      // way to a fresh one, a drawing made from local copies, or what came of
      // a payment.
      syncOut();
      goIdle();
      // The links take GENERATE's place until the address or an option changes.
      if (linksEl.childNodes.length) {
        go.hidden = true;
        drawnFor = asked();
      }
      return;
    }
    if (j.status === 'error') throw new Error(j.error || 'generation failed');
    setTimeout(() => poll(id, 0), 2500);
  } catch (err) {
    // fetch() rejects outright when the connection drops — same transient case.
    if (err instanceof TypeError && misses < 20) {
      goWord.textContent = 'reconnecting'; runningSince = 0;
      return setTimeout(() => poll(id, misses + 1), 3000);
    }
    fail(err.message);
  }
}

function addLink(label, href, { newTab, download } = {}) {
  const a = document.createElement('a');
  a.href = href;
  a.textContent = label;
  // The first result is the one to press; the rest sit beside it sharing a rule.
  a.className = linksEl.childNodes.length ? 'btn' : 'btn primary';
  if (newTab) a.target = '_blank';
  // Saved rather than followed, so an error in place of the file never takes
  // the page, and the job on it, away. The server's filename wins over this one.
  if (download) a.download = '';
  linksEl.append(a);
  return a;
}

function addButton(label, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = linksEl.childNodes.length ? 'btn' : 'btn primary';
  b.textContent = label;
  b.addEventListener('click', onClick);
  linksEl.append(b);
  return b;
}

// ---- edit: the PDF, opened in Drawing Editor -------------------------------

// How long the editor's tab has to say it is ready. It is a static page that
// loads in a second or two; the PDF's own download is not counted, since a
// deck of tens of megabytes can take longer than this on a slow line.
const EDITOR_WAIT_MS = 45_000;
// How long the editor's own address has before its tab is sent to the
// editor's other one. Some office networks block new domains, the editor's
// among them, and the tab then shows the network's refusal and never says it
// is ready. A refusal the page can see (the address does not answer it
// either) sends the tab on at once; one it cannot (a page of the network's
// own, in the editor's place) waits this long.
const EDITOR_SWITCH_MS = 10_000;
// The editor's own address, wherever the server says to open it from.
const EDITOR_HOME = 'https://drawingeditor.com';

/** EDIT PDF, beside the PDF's download: the editor in a new tab, holding the PDF. */
function addEdit(id, editor, elsewhere) {
  let origin, other = null;
  try { origin = new URL(editor).origin; } catch { return; }
  try { if (elsewhere) other = new URL(elsewhere); } catch { /* the one address, then */ }
  const b = addButton('edit pdf', () => openInEditor(id, editor, origin, other, b));
  b.title = 'Opens the PDF in Drawing Editor, in a new tab';
}

/**
 * Open the drawing's PDF in Drawing Editor. The editor is another site and a
 * page of its own, so it cannot ask this server for the PDF: the cookie that
 * says who may have it is not sent to a request from elsewhere. So the PDF is
 * read here, as the download link would read it (the same file: stamped or
 * clean, the slides or the booklet as PRINT says), and handed to the editor's
 * tab once that tab says it is ready, from one tab of this browser to the
 * other. It goes only to the editor's own address, and only to the window
 * opened here.
 *
 * A report is some 50 MB and takes as long to arrive as its download does, a
 * minute and more on a slow line, with the visitor looking at the editor's
 * tab the whole time. So how much has arrived is said as it arrives: on EDIT
 * here, and to the editor's tab, which shows it where the visitor is looking.
 *
 * On a network that blocks the editor's domain, as some offices' do, its tab
 * never says it is ready. So the tab is sent on, in place, to `other`, the
 * same editor at its github.io address (EDITOR_SWITCH_MS), and the wait for
 * it starts again there.
 */
async function openInEditor(id, editor, origin, other, b) {
  if (b.disabled) return;
  errEl.textContent = ''; noteEl.textContent = '';
  syncOut();
  const at = new URL(editor);
  at.searchParams.set('handoff', '1');
  // Opened in the press itself, before the PDF is read: a window opened once
  // something has been waited for is a pop-up, and browsers block those.
  const win = window.open(at.href, '_blank');
  if (!win) {
    errEl.textContent = 'the editor opens in a new tab, which this browser blocked: allow pop-ups for this site and press again';
    return syncOut();
  }
  const label = b.textContent;
  b.disabled = true;
  b.textContent = 'opening…';
  // The editor's own address as well as the one configured: an address that
  // only sends the browser on to the editor (its old github.io one) ends at
  // the editor all the same, and it is the editor that answers.
  const editors = new Set([origin, EDITOR_HOME]);
  if (other) editors.add(other.origin);
  // Where the editor's tab answered from, once it has: what it is told goes there.
  let to = null;
  // How much of the PDF has arrived: { loaded, total }, total 0 when unknown.
  let latest = null;
  let onMessage, timer, watch, switching;
  const reading = new AbortController();
  const ready = new Promise((resolve, reject) => {
    const giveUp = () => reject(new Error('the editor did not answer: download the pdf and open it in Drawing Editor with Open'));
    onMessage = (e) => {
      if (e.source !== win || !editors.has(e.origin) || !e.data || e.data.drawingEditor !== 'ready') return;
      to = e.origin;
      clearTimeout(switching);
      // What had arrived before it was there to be told.
      if (latest) win.postMessage({ drawingEditor: 'progress', ...latest }, to);
      resolve();
    };
    window.addEventListener('message', onMessage);
    // Sent on once, and only while nothing has answered: the same tab, so the
    // visitor sees one tab, and the window answering is still `win`.
    let sent = false;
    const sendOn = () => {
      if (sent || to || win.closed) return;
      sent = true;
      clearTimeout(switching);
      clearTimeout(timer);
      const there = new URL(other.href);
      there.searchParams.set('handoff', '1');
      try { win.location.replace(there.href); } catch { return giveUp(); }
      timer = setTimeout(giveUp, EDITOR_WAIT_MS);
    };
    timer = setTimeout(giveUp, EDITOR_WAIT_MS);
    if (other) {
      switching = setTimeout(sendOn, EDITOR_SWITCH_MS);
      // Whether the editor's address answers this page at all: a network that
      // refuses it refuses it here too, and the tab need not wait to be sent
      // on. An answer says nothing (it may be the network's own page), so it
      // is left to the wait. Only its headers are asked for, and nothing of
      // it can be read.
      fetch(editor, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: reading.signal })
        .catch(() => { if (!reading.signal.aborted) sendOn(); });
    }
    // Closed before it had the drawing: nothing to say, EDIT is simply there
    // again, and the rest of the PDF is not read for nobody.
    watch = setInterval(() => { if (win.closed) { reading.abort(); reject(null); } }, 500);
  });
  // Whichever fails first is the one acted on; the other's failure, a moment
  // later, has nobody waiting for it and must not be reported as unhandled.
  ready.catch(() => {});
  // A few times a second at most: a chunk arrives far more often than a
  // number anyone reads can change.
  let said = 0;
  const progress = (loaded, total) => {
    latest = { loaded, total };
    const now = Date.now();
    if (now - said < 250 && loaded !== total) return;
    said = now;
    b.textContent = 'opening… ' + (total ? Math.floor(100 * loaded / total) + '%' : megabytes(loaded));
    if (to) win.postMessage({ drawingEditor: 'progress', loaded, total }, to);
  };
  try {
    const [file] = await Promise.all([pdfFile(id, progress, reading.signal), ready]);
    win.postMessage({ drawingEditor: 'open', files: [file] }, to);
  } catch (err) {
    // A tab closed early is no error (null), and neither is the read it stopped.
    if (err && !reading.signal.aborted) {
      // The tab with nothing in it is not left for the visitor to puzzle over:
      // what went wrong is said here, where EDIT is.
      reading.abort();
      try { win.close(); } catch { /* theirs to close */ }
      errEl.textContent = err.message;
      syncOut();
    }
  } finally {
    window.removeEventListener('message', onMessage);
    clearTimeout(timer); clearTimeout(switching); clearInterval(watch);
    b.disabled = false;
    b.textContent = label;
  }
}

const megabytes = (bytes) => (bytes < 10e6 ? (bytes / 1e6).toFixed(1) : Math.round(bytes / 1e6)) + ' MB';

/** The drawing's PDF as a file, named as the download names it; `progress` hears how much of it has arrived. */
async function pdfFile(id, progress, signal) {
  const r = await fetch(pdfHref(id), { signal });
  if (!r.ok) throw new Error(httpMessage(r, await readJson(r)));
  const named = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '');
  const total = Number(r.headers.get('Content-Length')) || 0;
  // Read as it arrives, so there is something to say meanwhile; where a
  // browser gives no stream, whole.
  const parts = [];
  if (r.body && r.body.getReader) {
    const reader = r.body.getReader();
    let loaded = 0;
    progress(0, total);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      loaded += value.length;
      // A length that was the compressed body's, not the file's, is no total.
      progress(loaded, total >= loaded ? total : 0);
    }
  } else {
    parts.push(await r.blob());
  }
  return new File(parts, named ? named[1] : 'drawing.pdf', { type: 'application/pdf' });
}

// Polls left to wait for a site's payment to arrive, after Stripe sends the
// visitor back (?paid=1) — and the job whose unlock is waiting on the sign-in
// it sent the visitor to first.
let awaitingPayment = 0, returnedFromPayment = false, pendingUnlockJob = null;
// The job whose PDF a visitor without an account asked for, until they have
// one. Kept in the browser as well: where sign-up is finished from the emailed
// link, that page never saw the click. Forgotten after a day, when the
// drawing's files are gone anyway.
let pendingDownloadJob = null;
const PENDING_DOWNLOAD = 'pendingDownload', PENDING_DOWNLOAD_MS = 24 * 3600_000;

function rememberDownload(id) {
  pendingDownloadJob = id;
  try { localStorage.setItem(PENDING_DOWNLOAD, JSON.stringify({ id, at: Date.now() })); } catch { /* this page still has it */ }
}

/** The job waiting on an account, once: this page's, or the one the browser kept. */
function takeDownload() {
  let id = pendingDownloadJob;
  pendingDownloadJob = null;
  try {
    const kept = JSON.parse(localStorage.getItem(PENDING_DOWNLOAD) || 'null');
    localStorage.removeItem(PENDING_DOWNLOAD);
    if (!id && kept && Date.now() - kept.at < PENDING_DOWNLOAD_MS) id = kept.id;
  } catch { /* nothing kept */ }
  return typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id) ? id : null;
}

/** Off to Stripe to pay for this drawing's address; it sends the visitor back here. */
async function unlock(id) {
  // Buying starts with an account; the drawing never did. The form remembers
  // the job, so signing in carries straight on to Stripe.
  if (!session || !session.authed) {
    pendingUnlockJob = id;
    openAuth('signup', 'Buying starts with a free account. Sign up, or sign in, and payment follows.');
    return;
  }
  errEl.textContent = '';
  syncOut();
  try {
    const r = await fetch('/api/billing/unlock', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ job: id }),
    });
    const j = await readJson(r);
    if (r.ok && j.url) return location.assign(j.url);
    errEl.textContent = httpMessage(r, j);
  } catch {
    errEl.textContent = 'no answer from the server, try again';
  }
  syncOut();
}

/** Back from Stripe (or from a link to a drawing): show that drawing again. */
function resumeJob() {
  const params = new URLSearchParams(location.search);
  const id = params.get('job');
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) return;
  if (params.has('paid')) { awaitingPayment = 15; returnedFromPayment = true; }
  // Once, not on every reload.
  history.replaceState(null, '', '/');
  startOutput('loading');
  poll(id);
}

/** GENERATE back at rest, and what went wrong under it. */
function fail(msg) {
  goIdle();
  errEl.textContent = msg;
  syncOut();
}

// ---- the sun while a drawing is made ---------------------------------------

/* GENERATE is disabled while a drawing is made, and the system's wait cursor
   (macOS's spinning ball) sat over it. A cursor cannot be animated, so while a
   drawing is made the system's is hidden over the whole page, not just over
   GENERATE, and a sun turns at the pointer instead: wherever the pointer goes,
   it says the drawing is still coming. The sun is the one the Flamingo sheets
   draw at each sunrise and sunset, eight tapered rays round a disc, in the
   page's yellow. Only where there is a mouse to follow: on a touch screen, or without
   this script, the wait cursor stays over GENERATE as it was. */

/* SUN in src/render/climateSymbols.ts, copied: the page cannot import the
   renderer. Centred on 0,0, its rays reaching a radius of 1. */
const FLAMINGO_SUN = 'M0.226,1.000L-0.193,1.000L-0.096,0.463L0.096,0.463L0.226,1.000M-0.567,0.847L-0.867,0.548L-0.395,0.259L-0.259,0.395L-0.567,0.847M0.571,0.844L0.259,0.395L0.395,0.259L0.867,0.548L0.571,0.844M0.002,0.301C-0.015,0.301 -0.031,0.300 -0.048,0.297C-0.174,0.277 -0.277,0.174 -0.297,0.048C-0.326,-0.140 -0.184,-0.301 0.002,-0.301C0.005,-0.301 0.009,-0.301 0.012,-0.301C0.166,-0.295 0.295,-0.166 0.301,-0.012C0.306,0.162 0.171,0.301 0.002,0.301M1.000,0.197L0.463,0.096L0.463,-0.096L1.000,-0.226L1.000,0.197M-1.000,0.197L-1.000,-0.226L-0.463,-0.096L-0.463,0.096L-1.000,0.197M0.395,-0.259L0.259,-0.395L0.548,-0.867L0.847,-0.567L0.395,-0.259M-0.395,-0.259L-0.844,-0.571L-0.548,-0.867L-0.259,-0.395L-0.395,-0.259M0.096,-0.463L-0.096,-0.463L-0.193,-1.000L0.226,-1.000ZM0.096,-0.463';

const sunCursor = document.createElement('div');
sunCursor.id = 'sunCursor';
sunCursor.setAttribute('aria-hidden', 'true');
sunCursor.innerHTML = `<svg viewBox="-1.05 -1.05 2.1 2.1"><path d="${FLAMINGO_SUN}"/></svg>`;
let pointerAt = null;
// The first busy call lands on `none`, which the browser applies at once; the
// image cursor is applied at once only once it is decoded, so it comes second.
let blink = true;

/** The sun shows at the pointer, and the system's cursor goes, while a drawing
    is made and the pointer is on the page. Each call while busy alternates the
    invisible cursor between two (style.css, .sunblink), so the browser sets it
    afresh and a system cursor that came back goes again. */
function placeSun() {
  const p = pointerAt;
  const on = go.disabled && !go.hidden && Boolean(p);
  sunCursor.classList.toggle('on', on);
  document.documentElement.classList.toggle('sunbusy', on);
  document.documentElement.classList.toggle('sunblink', on && (blink = !blink));
  if (on) sunCursor.style.transform = `translate(${p.x}px, ${p.y}px)`;
}

if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  document.body.append(sunCursor);
  const track = (e) => { pointerAt = { x: e.clientX, y: e.clientY }; };
  document.addEventListener('pointermove', (e) => {
    track(e);
    if (go.disabled || sunCursor.classList.contains('on')) placeSun();
  }, { passive: true });
  // A press or release is when the system is likeliest to show its cursor again: the sun is placed on both.
  const press = (e) => { track(e); if (go.disabled || sunCursor.classList.contains('on')) placeSun(); };
  document.addEventListener('pointerdown', press, { passive: true });
  document.addEventListener('pointerup', press, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { pointerAt = null; placeSun(); });
  // Pressed with the pointer resting on it, GENERATE goes busy with no move to
  // report: the sun is placed the moment it is disabled, and taken away the
  // moment it is not.
  new MutationObserver(placeSun).observe(go, { attributes: true, attributeFilter: ['disabled', 'hidden'] });
}

renderAll();
