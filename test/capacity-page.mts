/* The capacity and opportunity page's lots (capLot, src/render/slides.ts): a
 * lot with development potential is a green ground, one with little a red
 * one, where a tick or a cross stood on each (Z. 2026-11); why a lot is held
 * is a pattern over its ground. Heron stays black and white: potential is
 * the white paper, and a held lot is never white. No network, no bundle.
 *
 *   npx tsx test/capacity-page.mts
 */

import { readFileSync } from 'node:fs';
import { capLot } from '../src/render/slides.js';
import { withTemplate, templateFor } from '../src/render/template.js';

const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) failures.push(`${name}${detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); };
const rgb = (hex: string) => { const n = parseInt(hex.slice(1, 7), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const grey = (hex?: string) => { if (!hex) return true; const [r, g, b] = rgb(hex); return Math.max(r, g, b) - Math.min(r, g, b) <= 6; };
const light = (hex: string) => { const [r, g, b] = rgb(hex); return (r * 299 + g * 587 + b * 114) / 1000; };

// (Kingfisher's tinted page, as it was: KINGFISHER_LAND=fill; its page in line is checked below)
process.env.KINGFISHER_LAND = 'fill';
process.env.FLAMINGO_CAP = 'flat';
for (const style of ['flamingo', 'kingfisher', 'canary']) {
  withTemplate(templateFor('slides', style), () => {
    const yes = capLot({ mark: 'tick' }), no = capLot({ mark: 'cross' });
    const [yr, yg] = rgb(yes.bg!), [nr, ng] = rgb(no.bg!);
    check(`${style}: a lot with potential is a green ground`, !!yes.bg && yg > yr + 12, yes.bg);
    check(`${style}: a lot with little is a red ground`, !!no.bg && nr > ng + 12, no.bg);
    check(`${style}: neither carries a pattern of its own, and each has its fine lot line`, !yes.kind && !no.kind && !!yes.outline && !!no.outline && (yes.outlineW ?? 1) <= 0.2);
    const h = capLot({ mark: 'cross', heritageItem: 'Lord Roberts Hotel' }), m = capLot({ mark: 'cross', mature: true }), s = capLot({ mark: 'cross', strata: true });
    check(`${style}: why a lot is held is a pattern over the same red: upright for heritage, dots for mature, a hatch for strata`, h.kind === 'vlines' && m.kind === 'dots' && s.kind === 'hatch' && h.bg === no.bg && m.bg === no.bg && s.bg === no.bg, [h.kind, m.kind, s.kind]);
    check(`${style}: the pattern is the ground's own colour, deeper`, [h, m, s].every((f) => { const [r, g] = rgb(f.ink!); return r > g && light(f.ink!) < light(f.bg!) - 25; }), [h.ink, m.ink, s.ink, no.bg]);
    check(`${style}: one reason is drawn: heritage before mature before strata`, capLot({ mark: 'cross', heritageItem: 'x', mature: true, strata: true }).kind === 'vlines' && capLot({ mark: 'cross', mature: true, strata: true }).kind === 'dots');
    const kept = capLot({ mark: 'tick', strata: true });
    check(`${style}: a strata scheme the author gives potential is green, hatched in green`, kept.bg === yes.bg && kept.kind === 'hatch' && rgb(kept.ink!)[1] > rgb(kept.ink!)[0], kept);
  });
}

delete process.env.KINGFISHER_LAND;
delete process.env.FLAMINGO_CAP;

// Flamingo textured (Sami 2026-12-15: "this should be more flamengo. more texture"): teal and peach grounds, each with
// fine lines in a deeper shade of it; the lines' kind tells why a lot is held
withTemplate(templateFor('slides', 'flamingo'), () => {
  const yes = capLot({ mark: 'tick' }), no = capLot({ mark: 'cross' });
  const h = capLot({ mark: 'cross', heritageItem: 'x' }), m = capLot({ mark: 'cross', mature: true }), st = capLot({ mark: 'cross', strata: true });
  const all = [yes, no, h, m, st];
  check('flamingo textured: potential a green ground, little a red one', rgb(yes.bg!)[1] > rgb(yes.bg!)[0] + 12 && rgb(no.bg!)[0] > rgb(no.bg!)[1] + 12, [yes.bg, no.bg]);
  check('flamingo textured: every lot carries lines in a deeper shade of its ground', all.every((f) => !!f.kind && !!f.ink && light(f.ink) < light(f.bg!) - 25), all.map((f) => [f.bg, f.ink]));
  check('flamingo textured: diagonal for plain, upright heritage, dots mature, crossed strata, all on the same red', no.kind === 'hatch' && h.kind === 'vlines' && m.kind === 'dots' && st.kind === 'cross' && [h, m, st].every((f) => f.bg === no.bg), all.map((f) => f.kind));
});

// Kingfisher in line (Sami 2026-12: "colourfull lines rather then fills"): no ground laid flat, each lot a hatch in
// the colour of its potential inside a line of it; why a lot is held the hatch's own kind
withTemplate(templateFor('slides', 'kingfisher'), () => {
  const yes = capLot({ mark: 'tick' }), no = capLot({ mark: 'cross' });
  const h = capLot({ mark: 'cross', heritageItem: 'x' }), m = capLot({ mark: 'cross', mature: true }), st = capLot({ mark: 'cross', strata: true }), kept = capLot({ mark: 'tick', strata: true });
  const all = [yes, no, h, m, st, kept];
  check('kingfisher in line: every lot white, no colour laid flat', all.every((f) => f.bg === '#ffffff'), all.map((f) => f.bg));
  check('kingfisher in line: each lot hatched and outlined in one ink', all.every((f) => !!f.kind && !!f.ink && f.outline === f.ink && (f.outlineW ?? 0) >= 0.25), all.map((f) => [f.kind, f.ink, f.outline]));
  check('kingfisher in line: potential green, little red', rgb(yes.ink!)[1] > rgb(yes.ink!)[0] + 12 && rgb(no.ink!)[0] > rgb(no.ink!)[1] + 12 && rgb(kept.ink!)[1] > rgb(kept.ink!)[0], [yes.ink, no.ink, kept.ink]);
  check('kingfisher in line: the hatch tells why: falling for potential, rising for little, upright heritage, dots mature, crossed strata', yes.kind === 'hatch' && no.kind === 'rise' && h.kind === 'vlines' && m.kind === 'dots' && st.kind === 'cross', all.map((f) => f.kind));
});

// Heron: black and white alone
withTemplate(templateFor('slides', 'heron'), () => {
  const yes = capLot({ mark: 'tick' }), no = capLot({ mark: 'cross' });
  const all = [yes, no, capLot({ mark: 'cross', heritageItem: 'x' }), capLot({ mark: 'cross', mature: true }), capLot({ mark: 'cross', strata: true })];
  check('heron: no lot takes a colour', all.every((f) => grey(f.bg) && grey(f.ink) && grey(f.outline)), all.map((f) => [f.bg, f.ink, f.outline]));
  check('heron: potential is the white paper inside a firm line', !yes.bg && !yes.kind && !!yes.outline, yes);
  check('heron: a held lot is never white: a fine hatch where it has no reason of its own to show', no.kind === 'hatch' && !!no.ink, no);
  check('heron: heritage ruled upright, mature dotted, strata a tone', all[2].kind === 'vlines' && all[3].kind === 'dots' && !!all[4].bg && !all[4].kind, all.slice(2).map((f) => [f.kind, f.bg]));
});

// the tick and the cross are gone from the page
const src = readFileSync(new URL('../src/render/slides.ts', import.meta.url), 'utf8');
check('the page draws no tick and no cross', !/capMark\(/.test(src) && !/capTick|capCross/.test(src));
check('every lot is drawn as potential or low, and the roads and rails go over the lots', /data-cap-lot="\$\{q\.mark === 'tick' \? 'potential' : 'low'\}"/.test(src) && src.indexOf('data-cap-lot=') < src.indexOf("// the roads, the railway and its stations over the lots"));
// the buildings as they stand: outlines alone, over the lots and the site's ground, under the roads and the site's line
{
  const lotsAt = src.indexOf('data-cap-lot='), groundAt = src.indexOf('parts.push(capSiteGround(b, proj));'), buildingsAt = src.indexOf('<path data-cap-buildings='), roadsAt = src.indexOf('// the roads, the railway and its stations over the lots'), lineAt = src.indexOf('parts.push(capSiteLine(b, proj));');
  check('the standing buildings are drawn over the lots and the site\'s ground, under the roads and the site\'s line', lotsAt > 0 && lotsAt < groundAt && groundAt < buildingsAt && buildingsAt < roadsAt && roadsAt < lineAt, [lotsAt, groundAt, buildingsAt, roadsAt, lineAt]);
  const drawn = src.slice(buildingsAt, src.indexOf('\n', buildingsAt));
  check('as outlines alone, so each lot\'s ground and pattern show through', /fill="none" stroke="\$\{CAP_BUILDING\.ink\}"/.test(drawn), drawn.slice(0, 200));
  check('they are in the key and in the sources', /label: 'Buildings as they stand'/.test(src) && /building footprints from \$\{b\.buildings\.source === 'overture'/.test(src));
}

if (failures.length) { console.error(`capacity-page: ${failures.length} failure(s)\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log('capacity-page: green lots and red lots in three styles, black and white in Heron; all checks pass');
