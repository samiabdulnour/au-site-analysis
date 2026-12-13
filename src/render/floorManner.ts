// The manner a floors drawing is drawn in.
//
// A deck's style sets its pages; the floors drawing (a scheme taken apart tier by tier, its top floors looked into)
// may be drawn in a manner of its own. Z. 2026-12 gave four isometrics as references, "something like this for
// kingfisher", "something like this for flamengo", then "flamengo or kingfisher. draw them all and then lets compare
// them". A manner is the inks of that one drawing and nothing of its geometry: its line, the faces of its walls, its
// floors by the kind of apartment, what stands on them, and the town round it.
//
//   print   two or three inks as a press lays them: everything in one blue line, the cut walls solid blue, a floor
//           of yellow boards, of blue dots or of a blue grid by its kind, the seats red, the shade a grey violet
//   planes  a black line on flat pastel planes: each kind of apartment a pale floor, its furniture in saturated
//           colours by what it is (a chair red, a sofa blue, a counter orange), the town white on a pale teal ground
//   line    a fine coloured line on white and no fill at all: the building in a pale blue line, what stands in an
//           apartment in the line of its kind, its floor stippled in it, the town dotted in a pale grey
//   paint   no line: every face a flat pastel, the walls white on top and grey on their sides, the floors warm, a
//           counter teal, the facade beige, the town cream
//
// Then, the four compared, each style was given one in its own colours: Flamingo the paint ("I need this in flamengo
// colours and flamengo trees and people if possible"), Kingfisher the line ("this is gonna be kingfisher. use its
// colours"), Canary the print in black ("dont do the blue lines and shades, but do them black so its canary").
// Flamingo's painting then took the outlines of the illustrated towns it was shown, in its navy: "keep there outlines,
// just not black".
// Then, the choices offered, "merge everything": Kingfisher's line took the town of the deck's other 3D views and the
// strong colour of each kind, in its palette; Canary's one-bedroom its dots in black.
// Then (Z. 2026-12, of Canary's floors, their furniture red in every apartment: "for exploded plans. maybe change the
// colours of the furniture inside so you can clearly see, what unit type is it inside") Canary's furniture took the
// colour of its apartment's kind, on a floor in a pale cut of it (CANARY_KINDS).
// Then (Z. 2026-12, of those floors: "furniture looks ok. but the interior walls inside the appartments could have
// colour too. and the kitchen is too black. make it colour too"; and, marked on a tier's outer wall under the cut,
// "this should be yellow too. or just have some colour - ideally the same as on volume sketches") everything in a
// Canary apartment took a tone of its kind (CANARY_ROOM), and its tiers the colours its massing pages draw the scheme
// in, shaded and hatched as they are (`shaded`; render/feasibilitySheet.ts, asShadedManner).
// Then (Z. 2026-12, of those walls, the scheme's lemon shaded toward black: "that yellow on sides is too dark, too
// mustard please explore different options"; and, of the way taken, two yellows lit from the right, "so far the
// best") the scheme's walls, on its massing pages and here, are a pale lemon to the light and Canary's warm yellow
// turned from it, lit from the reader's right on every site (render/axonometric.ts CANARY_LEMON_WALLS). And ("also
// you can keep trees cars and people colourfull on plans page") the town's trees, traffic and people are the style's
// own, as its massing pages draw them (`town.entourage`): in Canary's deck its green crowns and its traffic and people
// in colour. The buildings round the scheme stay the pale grey, on white ground.
// Then (Z. 2026-12, of the kinds' colours, a one-bedroom then Canary's blue, a two-bedroom its yellow and a studio its
// green: "find different colours for unit so you dont use yellow for unit but something else"; "use orange - dont use
// blue at all for units"; and "the canary is hard. dont use green to - just warm colours, yellow, orange, red please")
// Canary's kinds are warm colours and no other: a one-bedroom its yellow, a two-bedroom an orange, a three-bedroom
// its red, a four-bedroom its deep red, a studio an amber (CANARY_KINDS). The scheme's walls keep their two yellows.
// Then (Z. 2026-12, of those floors, an apartment's furniture in its own colour: "also make the furniture different
// numbers - it does not has to match the unit colour", "numbers" read as colours; and, other colours tried for it,
// "ok, last time. the original furniture colours") Canary's furniture is as its print first drew it, the same in
// every apartment: furniture and joinery white, the seats red. An apartment's kind is told by its floor and the
// faces of its walls, which keep the kind's colour.
//
// The drawing as a style draws it without one is the feasibility sheet's own to make (its `plain`), and is Heron's: the
// feasibility sheet's FLOOR_MANNER_OF gives each style its own, and FEASIBILITY_FLOORS_MANNER names another for one run.

import type { UnitInks } from './unitAxo.js';
import { duoRoof, shade, type AxoTone } from './axonometric.js';
import { shadeHex, tint, duoShade } from './template.js';

export type FloorKind = 'studio' | 'one' | 'two' | 'three' | 'four';
/** The four drawn from the references, each in its own inks, to be set side by side. */
export const FLOOR_MANNERS = ['print', 'planes', 'line', 'paint'] as const;
/** A style's own: one of the four in the style's colours (Flamingo the paint, Kingfisher the line, Canary the print in black). */
export const STYLE_MANNERS = ['flamingo', 'kingfisher', 'canary'] as const;
export type FloorMannerId = 'plain' | (typeof FLOOR_MANNERS)[number] | (typeof STYLE_MANNERS)[number];

/** A floor's texture, on the page: boards, dots or a grid of tiles in an ink, so far apart, so heavy; millimetres. */
export interface GroundTexture { kind: 'planks' | 'dots' | 'grid'; ink: string; pitch: number; w: number }
export interface FloorGround { fill: string; texture?: GroundTexture }

export interface FloorManner {
  id: FloorMannerId;
  /** What is written and measured: the figures, the dimensions' lines, the north point. */
  ink: string;
  /** The outline of every face; 'none' where the manner draws none. */
  edge: string;
  /** A symbol's lines on a face: the cross of the lifts and stairs. */
  sym: string;
  /** A cut wall's top, and its outline. */
  cut: string;
  cutEdge: string;
  /** A tier's outer faces: full to the light, turned from it. */
  outer: { lit: string; shade: string };
  /** The skin's inner faces, seen behind what stands on a floor: of a wall whose outside is lit (so in shade within), of one whose outside is not. */
  inner: { lit: string; shade: string };
  /** The top of a sill and of a balustrade. */
  ledge: string;
  glass: string;
  /** A storey's rule along a tier's wall. */
  rule: string;
  /**
   * The tiers drawn as the style's massings draw what is built (Canary's: render/axonometric.ts WallRule,
   * ruledWall): each wall in its use's massing colour by that use's wall rule, as far as it turns from the reader's
   * light, a wall turned from it hatched fine as the massing's is, its storeys ruled in the rule's line. Not the wall
   * to the paper's left in `outer.lit` and the other in `outer.shade`, which are then the pair a home's tier has full
   * to the light and full from it (what the key draws an outer wall in), nor a storey in `rule`.
   */
  shaded?: true;
  /**
   * The tiers in two colours, as the style's massings draw what is built (Flamingo's: render/axonometric.ts
   * flamingoDuo): the wall to the light in `outer.lit`, the wall turned from it in `outer.shade`, its second colour,
   * and each wall's storeys ruled in a darker cut of that wall, not in `rule` (which the key's swatch keeps).
   */
  duo?: true;
  /**
   * Drawn as the deck's massings draw (Flamingo's feasibility in its mix: render/feasibilitySheet.ts, flamingoMix):
   * the town in their two-colour model on their ground, under their light, each neighbour in `town`'s neutral
   * outlined in gold, not a white model in `town`'s inks; the tiers lit as they light what is built, from the
   * viewer's right a little from behind, each wall from its use's colour to its second over their band of turn
   * (DUO), not from the paper's left (`outer` the residential pair, for what has no use); the tiers' outline as wide
   * as theirs, 0.2 m as drawn.
   */
  massings?: true;
  /** The floor no apartment takes, its corridor, and the top of the lifts and stairs. */
  plate: string;
  core: string;
  /** The sides of the lifts and stairs' box, to the light and turned from it, where they are not an apartment's walls (a manner whose apartments' walls take their kind's colour). */
  coreSides?: { lit: string; shade: string };
  /** The faint lines: an envelope, a lift line, a ring's tick. */
  faint: string;
  /** A separation's witness line; what is asked, under its figure, on a building of the town and off one. */
  witness: string;
  asked: { onTown: string; off: string };
  /**
   * The ink of a figure, or of what is asked under it, that lies whole on a wall of a tier darker than its own ink
   * reads on: a manner whose tiers have such a wall (drawn as the massings draw, the wall turned from the light).
   */
  onDark?: string;
  /** A street's name on the ground. */
  street: string;
  /** What lies on an apartment's floor: its fixtures, and its doors and windows. */
  floorLine: { rest: string; lines: string };
  /** An apartment's floor, by its kind; `slot`: on a floor drawn as slots, each apartment a box and nothing in it. */
  ground: (u: FloorKind, slot?: boolean) => FloorGround;
  /** What stands in an apartment of a kind; unset, a unit's own inks. */
  stand: (u: FloorKind) => UnitInks | undefined;
  /**
   * The town: its buildings' fill, and the white model's inks where they are not its greys; `entourage: 'style'`, its
   * trees, people and traffic the style's own; `own`, the whole town as the style draws its 3D views (Kingfisher's line
   * model: render/axonometric.ts KF_LINE), no fill or tone of the manner's; `busy`, the style's busy ground under it
   * all the same (Flamingo's: its streets coloured, its open ground scattered, its fences and its animals, the
   * buildings left in the tone: render/axonometric.ts AxoScene.busy).
   */
  town: { fill?: string; tone?: AxoTone; entourage?: 'style'; own?: true; busy?: true };
  /**
   * A tier that is not looked into: its top by its use (`own` is the style's colour for the use) and the top's
   * outline; `plate` the floor no apartment takes where a floor is drawn as slots.
   */
  roof: { fill: (use: string, own: string) => string; edge: string; w: number; plate: string };
  /** The site's boundary, where it is not the style's. */
  site?: string;
  /** A tier's ring: its line, its ground, its figure. */
  badge?: { ring: string; fill: string; text: string };
  /** The ink of the key's swatches, where it is not black. */
  key?: string;
  /** Every line of the drawing, of its key's swatches and of its table's chips, this many times as wide as drawn, a dashed or dotted line's dashes and gaps with it; unset, 1. */
  weight?: number;
  /** The words on the drawing's plate (its name and scale), where they are not the deck's black. */
  label?: string;
  /** What the key says of it: a cut wall's top, the corridor, the town's buildings, a building whose height is not recorded, and how what stands in an apartment is drawn (said after "Furniture and joinery"); `stoodAs`, that last in sentences of its own, where more is said of an apartment than follows those words (Canary's: its kitchens, its bathrooms' fittings, its walls inside). */
  words: { cut: string; plate: string; town: string; unrecorded: string; stood: string; stoodAs?: string };
}

const SEATS = new Set(['chair', 'stool', 'sofa', 'armchair']);
const STORES = new Set(['joinery', 'robe', 'console']);
const WET = new Set(['basin', 'bath', 'toilet']);
/** A block in one colour: its top, its side to the light a little deeper, its side turned from it deeper still. */
const solid = (c: string, lit = 0.9, shade = 0.74) => ({ top: c, lit: shadeHex(c, lit), shade: shadeHex(c, shade) });

// ── print ────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * What in an apartment takes how much of its kind's colour, each a share of it on white: the faces of the walls
 * inside it, to the light and turned from it; and the side turned from the light of what stands in it, which is
 * white (a bed, a table, a kitchen's bench and joinery, a robe, what stands in a bathroom).
 */
interface RoomTones { wall: { lit: number; shade: number }; white: number }
/** A print's inks: its one line, the tints of it, its two press colours, each kind's floor, and the town's greys of the line. */
interface PrintInks {
  line: string; mid: string; pale: string; haze: string; violet: string; mist: string; glass: string;
  red: string; deepRed: string; rose: string;
  grounds: Record<FloorKind, FloorGround>;
  /** The town's buildings, the ground's lines and the shade of its walls; `entourage`, its trees, people and traffic the style's own, not white in the line. */
  town: { fill: string; line: string; shade: string; entourage?: 'style' };
  words: { cut: string; town: string };
  /**
   * Each kind's colour (`of`), where an apartment is drawn in tones of its kind's, and how much of it each thing
   * takes (`room`): the faces of its walls, and the side turned from the light of what stands in it, which is white.
   * Unset, the walls and what stands are white, shaded in the line's greys, a kitchen's bench on a side in the line
   * itself. Either way the seats alone are coloured, in the red, the same in every apartment.
   */
  kinds?: { of: Record<FloorKind, string>; room: RoomTones };
  /** Each kind's floor where nothing stands on it (a floor drawn as slots); unset, `grounds`. */
  slots?: Record<FloorKind, FloorGround>;
}
const printIn = (id: FloorMannerId, P: PrintInks): FloorManner => ({
  id,
  ink: P.line, edge: P.line, sym: P.line, cut: P.line, cutEdge: P.line,
  outer: { lit: '#ffffff', shade: P.violet }, inner: { lit: P.violet, shade: '#ffffff' }, ledge: '#ffffff', glass: P.glass,
  rule: P.mid, plate: '#ffffff', core: P.mist, coreSides: { lit: '#ffffff', shade: P.haze },
  faint: P.pale, witness: P.mid, asked: { onTown: P.line, off: P.mid }, street: P.red,
  floorLine: { rest: P.pale, lines: P.line },
  ground: (u, slot) => (slot && P.slots ? P.slots[u] : P.grounds[u]),
  stand: (u) => {
    // (a seat, the one thing coloured of what stands: the red, its side turned from the light the deep red)
    const lines = { cut: P.line, line: P.line, mark: P.line }, seat = { top: P.red, lit: P.red, shade: P.deepRed };
    if (!P.kinds) return { ...lines, wall: '#ffffff', shade: P.haze, block: '#ffffff', blockShade: P.haze,
      blockOf: (k) => (k && STORES.has(k) ? { top: '#ffffff', lit: P.pale, shade: P.line } : k && SEATS.has(k) ? seat : undefined) };
    // (its walls' faces tones of its kind's colour; what stands in it white, a kitchen's bench as a bed, a table or
    // a bath, its side turned from the light a pale tone of the kind's and not a grey or the line's black; its seats
    // the red, as in the print it is cut from. Black is its line and its cut walls. `block` white: no colour of its
    // furniture tells the kind, so a key's swatch of the kind draws none on its floor)
    const c = P.kinds.of[u], T = P.kinds.room, white = { top: '#ffffff', lit: '#ffffff', shade: tint(c, T.white) };
    return { ...lines, wall: tint(c, T.wall.lit), shade: tint(c, T.wall.shade), block: white.top, blockShade: white.shade,
      blockOf: (k) => (k && SEATS.has(k) ? seat : white) };
  },
  town: { fill: P.town.fill, tone: { edge: P.pale, line: P.town.line, kerb: P.pale, figure: P.red, glass: P.mist, chassis: P.haze, shade: P.town.shade, cast: P.line, tree: '#ffffff', treeEdge: P.line, trunk: P.line }, ...(P.town.entourage ? { entourage: P.town.entourage } : {}) },
  roof: { fill: (use) => (use === 'residential' ? P.mist : P.rose), edge: P.line, w: 0.3, plate: P.mist },
  site: P.red, badge: { ring: P.red, fill: '#ffffff', text: P.red }, key: P.line,
  words: { cut: P.words.cut, plate: 'white', town: P.words.town, unrecorded: 'dashed', ...(P.kinds ? { stood: 'white, seats red, in every apartment', stoodAs: 'Furniture and joinery white, seats red, in every apartment. Kitchens and bathroom fittings white. Inside walls in paler tones of the apartment colour' } : { stood: 'white, seats red' }) },
});
const PRINT = { blue: '#2733c9', red: '#f0412e', deepRed: '#bf2c1c', yellow: '#ffd92e', board: '#eba800', haze: '#b5b9d6', violet: '#c9cce6', mist: '#e4e6f4', pale: '#8f97cf', mid: '#5560c8', rose: '#ffc9c2' };
const print = printIn('print', {
  line: PRINT.blue, mid: PRINT.mid, pale: PRINT.pale, haze: PRINT.haze, violet: PRINT.violet, mist: PRINT.mist, glass: '#d9defb',
  red: PRINT.red, deepRed: PRINT.deepRed, rose: PRINT.rose,
  grounds: {
    two: { fill: PRINT.yellow, texture: { kind: 'planks', ink: PRINT.board, pitch: 0.62, w: 0.07 } },
    three: { fill: PRINT.rose, texture: { kind: 'planks', ink: PRINT.red, pitch: 0.62, w: 0.055 } },
    one: { fill: '#ffffff', texture: { kind: 'dots', ink: PRINT.blue, pitch: 0.5, w: 0.17 } },
    studio: { fill: '#ffffff', texture: { kind: 'grid', ink: PRINT.pale, pitch: 0.9, w: 0.06 } },
    four: { fill: PRINT.mist, texture: { kind: 'grid', ink: PRINT.blue, pitch: 0.9, w: 0.05 } },
  },
  town: { fill: '#f4f5fb', line: '#d5d8ee', shade: '#cfd2e8' },
  words: { cut: 'blue', town: 'pale blue' },
});
// Canary's: the print in black (Z. 2026-12, of the print: "dont do the blue lines and shades, but do them black so its
// canary"). Its line and every shade of it are the greys of the blue's own lightness; its red and its yellow are
// Canary's, and each kind's floor is in Canary's colour for it (CANARY_INK, as its plan page keys them: Z. 2026-11,
// "use canary colour, and use different colour for 1bed, 2bed, 3bed"), a one-bedroom dotted in black (its plan page's
// lilac blue at first; then, the choices offered, "merge everything": in black, so the print carries no blue at all).
// Then (Z. 2026-12, of these floors, a two-bedroom's yellow, a three-bedroom's pink, a one-bedroom's white under black
// dots, and the seats red in every one: "for exploded plans. maybe change the colours of the furniture inside so you
// can clearly see, what unit type is it inside") the furniture tells the kind, and the floor with it: each kind has one
// strong colour of Canary's (CANARY_KINDS), its beds, tables and seats in it, its floor a pale cut of it under the
// kind's texture in its line. That supersedes the full yellow floor, on which yellow furniture is lost, and the
// one-bedroom's black dots, which greyed its floor: its dots took its kind's line. The line and the cut walls stay
// black. A floor drawn as slots, where nothing stands, has each kind's colour in full.
// Then (Z. 2026-12, of those floors, their walls white and grey, a kitchen's bench white on a black side: "furniture
// looks ok. but the interior walls inside the appartments could have colour too. and the kitchen is too black. make
// it colour too") everything else in an apartment took a tone of its kind too (CANARY_ROOM): the faces of its walls
// pale, a kitchen's bench and joinery and a robe a middle tone, lighter than the furniture, which is left as it was
// and stays the strongest thing in a room. What stands in a bathroom stays white, shaded in a pale tone: it reads on
// the tinted walls round it. Three ways were drawn and set side by side; the two not taken: the walls at a middle
// tone and the kitchens in the full colour, an apartment one block of its colour with its furniture lost in it; and
// the kitchens in a deep cut of the colour, still the darkest thing in a room where Z. had said "too black". Nothing
// in an apartment is a black or a grey fill now; a wall's top stays black, the partitions' with the walls between
// apartments: at this scale a partition's top is a hairline, and it is the plan's line.
// Then (Z. 2026-12: "also you can keep trees cars and people colourfull on plans page") the town's trees, traffic and
// people are the style's own (`town.entourage`, as Flamingo's manner keeps its): Canary's green crowns and its
// traffic and people in colour, as its massing pages draw them, where the crowns were white in the black line, the
// people red and the traffic grey. The buildings round the scheme stay the pale grey and the ground white.
// Then the kinds' colours themselves. They ran cool to warm as the apartment grows: a studio Canary's green, a
// one-bedroom the blue of its massings' industrial zone, a two-bedroom its yellow, a three-bedroom its red, a
// four-bedroom its deep red. Z. 2026-12, of those floors beside the scheme's yellow walls: "find different colours for
// unit so you dont use yellow for unit but something else"; then "use orange - dont use blue at all for units"; then
// "the canary is hard. dont use green to - just warm colours, yellow, orange, red please". So every kind is a warm
// colour now, deeper as the apartment grows, and no green, blue or violet is in an apartment, in its colour or in any
// tone of it: a one-bedroom is Canary's yellow, its dots in the gold the yellow's boards had; a two-bedroom, the kind
// most floors hold, is an orange and not the yellow of the walls round it, its boards in a deeper cut of the orange,
// as its boards were a deeper cut of its yellow; a three-bedroom keeps Canary's red on its rose floor and a
// four-bedroom its deep red. A studio, the green before, is an amber: of the full ambers the one that stands as far
// from the yellow as from the orange (OKLab: 0.104 and 0.105, where the orange stands 0.101 from the red), its floor
// 0.026 from either's. The tones are as they were (CANARY_FLOOR, CANARY_ROOM). The building's own walls are not the
// kinds': they keep the two yellows of its massings (render/axonometric.ts CANARY_LEMON_WALLS).
// Then the furniture. Z. 2026-12, of those floors, a one-bedroom's furniture a stronger yellow, a two-bedroom's a
// stronger orange and so on: "also make the furniture different numbers - it does not has to match the unit colour"
// ("numbers" read as colours). Three ways were offered, each kind of piece one colour in every apartment, all of it
// black, all of it white in the black line; Z. chose "a", and the pieces' colours were tried three ways: three of
// the kinds' own, a bed yellow, a sofa red, a table orange ("no. the furniture can have whatever colour", then "look
// to the pallete"); a blue, a green and a purple of Canary's palette ("ok. what about kind of real colours. brown
// and white. as a real furniture"); a timber brown, a darker brown and white linen. Then, with a picture of these
// floors as they were first drawn, their key reading "Furniture and joinery white, seats red": "ok, last time. the
// original furniture colours". So what stands in an apartment is white again and its seats (a sofa, an armchair, a
// chair, a stool) are the print's red on a deep red side, the inks they were first drawn in (`seat` in printIn), the
// same in every apartment. That supersedes "its beds, tables and seats in it" above, and the kitchens' and robes'
// middle tone of the kind. What has come since the first drawing stays: the floors' and the walls' warm tones, and
// no grey or black side, since "the kitchen is too black. make it colour too" stands: the side turned from the light
// of a white thing, a kitchen's bench as a bed or a bath, is a pale tone of the apartment's colour (CANARY_ROOM),
// where the first drawing had a grey and, on a kitchen's bench, the black of the line. An apartment's kind is told
// by its floor, pale under its texture, and by the faces of its walls; the key's swatch of a kind and the table's
// chip show its floor alone. The seats' red is a three-bedroom's own colour and stands on its floor, a pale cut of
// it, as it did on the rose that floor first had: in OKLab 0.303 from a three-bedroom's floor (0.314 from the rose),
// 0.283 or more from every kind's (a four-bedroom's the nearest) and 0.180 or more from a face of a wall inside.
const CANARY = { black: '#111111', red: '#ff483b', deepRed: '#c8231a', rose: '#ffdcd8', yellow: '#ffd400', board: '#e0b800', orange: '#ff7a00', rust: '#e06b00', amber: '#ffa900', ochre: '#e09400' };
/**
 * Canary's kinds, one strong colour each, warm and no other (Z. 2026-12: "just warm colours, yellow, orange, red
 * please"), deeper as the apartment grows: a one-bedroom its yellow, a two-bedroom an orange, a three-bedroom its red,
 * a four-bedroom its deep red; a studio an amber, between the yellow and the orange. Here an apartment's floor and
 * the faces of its walls are pale cuts of its kind's, and so are its swatch in the key and its chip in the table; a
 * floor drawn as slots has it in full. Drawn without a manner or as flat plans, its floors take the same
 * (feasibilitySheet.ts bedInks).
 */
export const CANARY_KINDS: Record<FloorKind, string> = { studio: CANARY.amber, one: CANARY.yellow, two: CANARY.orange, three: CANARY.red, four: CANARY.deepRed };
/** How pale a kind's floor is under its furniture: this much of its colour on white. */
const CANARY_FLOOR = 0.22;
/**
 * And what else in an apartment takes of its kind's colour. A wall's face to the light is paler than the floor and
 * its face turned from it deeper, so a room's walls stand off its floor either way; what stands in it is white (a
 * bed, a table, a kitchen's bench, a robe, a bath), its side turned from the light between the two, a pale tone and
 * not the grey, or on a kitchen's bench the black, it first was.
 */
const CANARY_ROOM: RoomTones = { wall: { lit: 0.14, shade: 0.42 }, white: 0.3 };
/**
 * Canary's floors' textures, each in the line of its kind: boards, dots or tiles. A light colour's line is a deeper
 * cut of it (the yellow's gold, the orange's rust, the amber's ochre, each about 0.88 of its colour); a red's is the red.
 */
const CANARY_TEXTURE: Record<FloorKind, GroundTexture> = {
  two: { kind: 'planks', ink: CANARY.rust, pitch: 0.62, w: 0.07 },
  three: { kind: 'planks', ink: CANARY.red, pitch: 0.62, w: 0.055 },
  one: { kind: 'dots', ink: CANARY.board, pitch: 0.5, w: 0.17 },
  studio: { kind: 'grid', ink: CANARY.ochre, pitch: 0.9, w: 0.06 },
  four: { kind: 'grid', ink: CANARY.deepRed, pitch: 0.9, w: 0.05 },
};
const canaryFloors = (fill: (u: FloorKind) => string, ink: (u: FloorKind) => string) => Object.fromEntries((Object.keys(CANARY_KINDS) as FloorKind[]).map((u) => [u, { fill: fill(u), texture: { ...CANARY_TEXTURE[u], ink: ink(u) } }])) as Record<FloorKind, FloorGround>;
const canary = printIn('canary', {
  line: CANARY.black, mid: '#696969', pale: '#9b9b9b', haze: '#bbbbbb', violet: '#cecece', mist: '#e7e7e7', glass: '#e0e0e0',
  red: CANARY.red, deepRed: CANARY.deepRed, rose: CANARY.rose,
  kinds: { of: CANARY_KINDS, room: CANARY_ROOM },
  grounds: canaryFloors((u) => tint(CANARY_KINDS[u], CANARY_FLOOR), (u) => CANARY_TEXTURE[u].ink),
  // (a slot's texture in a deeper cut of its colour: the line its floor's texture has where that is one, as a
  // two-bedroom's slots had their floors' boards, and a deeper cut of a red, whose floor's texture is the red itself)
  slots: canaryFloors((u) => CANARY_KINDS[u], (u) => (CANARY_TEXTURE[u].ink === CANARY_KINDS[u] ? shadeHex(CANARY_KINDS[u], 0.8) : CANARY_TEXTURE[u].ink)),
  town: { fill: '#f5f5f5', line: '#dadada', shade: '#d4d4d4', entourage: 'style' },
  words: { cut: 'black', town: 'pale grey' },
});

// ── planes ───────────────────────────────────────────────────────────────────────────────────────────────────────
// (the kinds in the order of hue a deck's own colours for them run in, green, blue, orange, red, violet: its plan
// page keys an apartment "in the colour of its bedrooms, as named on its floors' page")
const PLANES_FLOOR: Record<FloorKind, string> = { studio: '#c6ebd0', one: '#bcd9f7', two: '#ffe1b3', three: '#fbcdd2', four: '#e3d4f5' };
// (what stores things is one colour: a robe is told from a bench by its plan symbol, and not always)
const PLANES_THING: Record<string, string> = { chair: '#e5402a', stool: '#e5402a', sofa: '#2f4bd8', armchair: '#2f4bd8', joinery: '#f59a23', robe: '#f59a23', console: '#f59a23', bed: '#ffd43a' };
const planes: FloorManner = {
  id: 'planes',
  ink: '#111111', edge: '#111111', sym: '#111111', cut: '#ffffff', cutEdge: '#111111',
  outer: { lit: '#ffffff', shade: '#e9e9e9' }, inner: { lit: '#e2e2e2', shade: '#ffffff' }, ledge: '#ffffff', glass: '#cfeaf0',
  rule: '#9a9a9a', plate: '#ffffff', core: '#c9c9c9',
  faint: '#6f6f6f', witness: '#4f4f4f', asked: { onTown: '#333333', off: '#4f4f4f' }, street: '#3f7f7a',
  floorLine: { rest: '#8a8a8a', lines: '#3a3a3a' },
  ground: (u) => ({ fill: PLANES_FLOOR[u] }),
  stand: () => ({ wall: '#ffffff', shade: '#e2e2e2', cut: '#ffffff', line: '#111111', block: '#ffffff', blockShade: '#dcdcdc', mark: '#111111',
    blockOf: (k) => (k && PLANES_THING[k] ? solid(PLANES_THING[k], 1, 0.78) : undefined) }),
  town: { fill: '#ffffff', tone: { edge: '#2b2b2b', line: '#8fc4bf', kerb: '#2b2b2b', figure: '#ffffff', figureEdge: '#2b2b2b', glass: '#cfeaf0', chassis: '#9a9a9a', ground: '#a9d6d2', road: '#ffffff', park: '#8fd0a0', tree: '#5fbf7a', treeEdge: '#111111', trunk: '#111111' } },
  roof: { fill: (use, own) => (use === 'residential' ? '#f1f1f1' : tint(own, 0.45)), edge: '#111111', w: 0.3, plate: '#f1f1f1' },
  site: '#111111', badge: { ring: '#111111', fill: '#ffffff', text: '#111111' },
  words: { cut: 'white', plate: 'white', town: 'white', unrecorded: 'dashed', stood: 'coloured by what each piece is' },
};

// ── line ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A line drawing's inks: the building's line and its tints, the town's dotted grey, its trees' line and its people's, and each kind's line. */
interface LineInks {
  wall: string; pale: string; deep: string; mid: string; faint: string; glass: string;
  /** The town: a ghost in these (its buildings' dots, the ground's lines, the kerbs, the trees, the people's outline); or 'own', as the style draws it. */
  town: { ghost: string; line: string; kerb: string; green: string; red: string } | 'own';
  kind: Record<FloorKind, string>;
  /** The site's boundary; unset, the deck's own. */
  site?: string; ring: string;
  words: { cut: string };
  weight?: number; label?: string;
}
const lineIn = (id: FloorMannerId, L: LineInks): FloorManner => ({
  id,
  ink: L.deep, edge: L.wall, sym: L.wall, cut: '#ffffff', cutEdge: L.wall,
  outer: { lit: '#ffffff', shade: '#ffffff' }, inner: { lit: '#ffffff', shade: '#ffffff' }, ledge: '#ffffff', glass: L.glass,
  rule: L.pale, plate: '#ffffff', core: '#ffffff',
  faint: L.faint, witness: L.mid, asked: { onTown: L.deep, off: L.mid }, street: L.faint,
  floorLine: { rest: L.pale, lines: L.wall },
  ground: (u) => ({ fill: '#ffffff', texture: { kind: 'dots', ink: L.kind[u], pitch: 0.62, w: 0.12 } }),
  stand: (u) => ({ wall: '#ffffff', shade: '#ffffff', cut: '#ffffff', line: L.wall, block: '#ffffff', blockShade: '#ffffff', mark: L.kind[u], blockLine: L.kind[u] }),
  town: L.town === 'own' ? { own: true } : { fill: '#ffffff', tone: { edge: L.town.ghost, line: L.town.line, kerb: L.town.kerb, figure: '#ffffff', figureEdge: L.town.red, glass: '#ffffff', chassis: '#ffffff', shade: '#ffffff', cast: 'none', tree: '#ffffff', treeEdge: L.town.green, trunk: L.town.green, dotted: '0.18,0.42', unknown: { dash: '0.18,1.3' } } },
  roof: { fill: () => '#ffffff', edge: L.wall, w: 0.2, plate: '#ffffff' },
  ...(L.site ? { site: L.site } : {}), badge: { ring: L.ring, fill: '#ffffff', text: L.ring }, key: L.deep,
  words: { cut: L.words.cut, plate: 'white', ...(L.town === 'own' ? { town: 'grey walls, white roofs, dotted edges', unrecorded: 'dashed' } : { town: 'dotted grey', unrecorded: 'dots further apart' }), stood: 'outlined in the apartment colour' },
  ...(L.weight ? { weight: L.weight } : {}), ...(L.label ? { label: L.label } : {}),
});
const LINE = { wall: '#7ea6e8', pale: '#c5d8f6', deep: '#1c36b8', mid: '#5d7fd6', ghost: '#b9bec9', green: '#12a05a', red: '#e8322d' };
const line = lineIn('line', {
  wall: LINE.wall, pale: LINE.pale, deep: LINE.deep, mid: LINE.mid, faint: '#9db9ea', glass: '#dbe8fb',
  town: { ghost: LINE.ghost, line: '#e6e8ee', kerb: '#d5d9e2', green: LINE.green, red: LINE.red },
  kind: { studio: '#12a05a', one: '#2b5fe0', two: '#e6a100', three: '#e8322d', four: '#8a3fd1' },
  site: LINE.deep, ring: LINE.deep,
  words: { cut: 'white in a blue line' },
});
// Kingfisher's: the line in its colours (Z. 2026-12, of the line: "this is gonna be kingfisher. use its colours", then
// "for kingfisher use a bit thicker lines and no black. every line there should follow the pallete"). Every ink is one
// of Kingfisher's own (its template's, and its salmon: render/template.ts), none of its near-black navy or its greys,
// and every line half as wide again, so its pale colours carry: the building in its blue, its storeys ruled in its
// cyan, the dimensions and the plate's words in its bus routes' blue, the tiers' rings in its salmon. Then, its two
// looks offered side by side (this and the deck's other 3D views, drawn in coloured line:
// render/axonometric.ts KF_LINE), "merge everything": the town is drawn as those views draw it (town.own: each
// building white in a line of its zone's colour, each tree of a few kinds, the ground planted; or, with
// KINGFISHER_TOWN=today, KINGFISHER_TREES=ring and KINGFISHER_GROUND=plain, grey walls under white roofs, dotted, and
// each tree a green ring; the kerbs orange; each vehicle and person in a line of its own colour; the site in the
// deck's deep blue, as on its plan page), and
// each kind takes the strong colour those views' floors gave it, in the nearest of Kingfisher's own (a studio its green,
// a one-bedroom its bus routes' blue, a two-bedroom its peach, a three-bedroom its magenta, a four-bedroom its purple),
// its floor's dots and its furniture firm in it, its plan page in a light cut of it (feasibilitySheet.ts bedInks).
const KF = { blue: '#7b91b0', cyan: '#b3dadc', violet: '#b6b2d3', bus: '#5b8fd6', peach: '#e39a6f', green: '#1f8a5a', magenta: '#c2367c', salmon: '#d27b63', purple: '#753583', cyanGround: '#def5f8' };
/** Kingfisher's kinds: each its colour on the floors drawing, a light cut of it on the plan page. */
export const KINGFISHER_KINDS: Record<FloorKind, string> = { studio: KF.green, one: KF.bus, two: KF.peach, three: KF.magenta, four: KF.purple };
const kingfisher = lineIn('kingfisher', {
  wall: KF.blue, pale: KF.cyan, deep: KF.bus, mid: KF.blue, faint: KF.violet, glass: KF.cyanGround,
  town: 'own',
  kind: KINGFISHER_KINDS,
  ring: KF.salmon,
  words: { cut: 'white in a blue line' },
  weight: 1.5, label: KF.bus,
});

// ── paint ────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * A painting's inks: each kind's floor and the deeper tone of it its furniture takes, the walls' faces, the town's;
 * `counter`, the one colour of its counters and joinery whatever the apartment (unset, they stand in their
 * apartment's deeper tone, as its furniture does).
 */
interface PaintInks {
  floor: Record<FloorKind, FloorGround>; deep: Record<FloorKind, string>; counter?: string;
  text: string; soft: string; faint: string; line: string; sym: string; accent: string;
  outer: { lit: string; shade: string }; inner: { lit: string; shade: string }; glass: string; rule: string; plate: string; core: string;
  stand: { wall: string; shade: string; white: string };
  town: { fill: string; tone: AxoTone; entourage?: 'style'; busy?: true };
  roof: string; site: string; ring: string;
  /** The tiers in two colours (FloorManner.duo): `outer.shade` the second colour of `outer.lit`. */
  duo?: true;
  /** What the key says: of the corridor, of the town, and of how what stands in an apartment is drawn (FloorManner.words). */
  words: { plate: string; town: string; stood: string };
  /** Every face's outline, the furniture's, a cut top's and a roof's, where the painting keeps one; unset, it draws none. */
  outline?: string;
}
const paintIn = (id: FloorMannerId, P: PaintInks, O = P.outline ?? 'none'): FloorManner => ({
  id,
  ink: P.text, edge: O, sym: P.sym, cut: '#ffffff', cutEdge: O,
  outer: P.outer, inner: P.inner, ledge: '#ffffff', glass: P.glass,
  rule: P.rule, plate: P.plate, core: P.core,
  faint: P.faint, witness: P.soft, asked: { onTown: P.text, off: P.soft }, street: P.faint,
  floorLine: { rest: '#ffffff', lines: P.accent },
  ground: (u) => P.floor[u],
  stand: (u) => ({ wall: P.stand.wall, shade: P.stand.shade, cut: '#ffffff', line: O, block: P.deep[u], blockShade: shadeHex(P.deep[u], 0.76), mark: '#ffffff',
    // (a white top's lines in a grey: a bath's bowl, a mattress's fold; the rest's in white)
    blockOf: (k) => (P.counter && k && STORES.has(k) ? solid(P.counter) : (k && WET.has(k)) || k === 'table' || k === 'side' ? { top: '#ffffff', lit: P.stand.white, shade: P.stand.shade, mark: P.line }
      : k === 'bed' ? { top: '#ffffff', lit: shadeHex(P.deep[u], 0.92), shade: shadeHex(P.deep[u], 0.76), mark: P.line } : solid(P.deep[u])) }),
  town: { fill: P.town.fill, tone: P.town.tone, ...(P.town.entourage ? { entourage: P.town.entourage } : {}), ...(P.town.busy ? { busy: true as const } : {}) },
  ...(P.duo ? { duo: true as const } : {}),
  roof: { fill: (use, own) => (use === 'residential' ? P.roof : tint(own, 0.4)), edge: O, w: O === 'none' ? 0 : 0.2, plate: P.plate },
  site: P.site, badge: { ring: P.ring, fill: '#ffffff', text: P.ring }, key: P.outline ?? P.text,
  words: { cut: 'white', plate: P.words.plate, town: P.words.town, unrecorded: 'paler', stood: P.words.stood },
});
const PAINT = { text: '#4b4640', soft: '#8a8278', faint: '#a39b8f', line: '#b9b2a6', teal: '#3a9a94', salmon: '#e9907c', white: '#ffffff' };
const paint = paintIn('paint', {
  floor: {
    studio: { fill: '#d9ead3' }, one: { fill: '#c4dfe8' }, two: { fill: '#f7dc8f' },
    three: { fill: '#f8cfc4', texture: { kind: 'grid', ink: PAINT.salmon, pitch: 0.8, w: 0.07 } }, four: { fill: '#d9cfe8' },
  },
  deep: { studio: '#8fbf84', one: '#6fa9c2', two: '#e6ad3c', three: '#e58a74', four: '#a48fc9' }, counter: PAINT.teal,
  text: PAINT.text, soft: PAINT.soft, faint: PAINT.faint, line: PAINT.line, sym: '#b3aa9c', accent: PAINT.salmon,
  outer: { lit: '#ecdcc7', shade: '#d9c5ab' }, inner: { lit: '#cfc8bd', shade: '#e6e1d8' }, glass: '#bfe0ea', rule: '#c9b393', plate: '#ebe7df', core: '#d5d0c8',
  stand: { wall: '#ece8e1', shade: '#cfc9bf', white: '#e9e5de' },
  town: { fill: '#e7e3da', tone: { edge: 'none', line: '#e4dfd5', kerb: 'none', figure: PAINT.salmon, glass: '#cfe3e8', chassis: '#b9b2a6', ground: '#f5f3ee', road: '#eae7e0', park: '#d7e6c9', shade: '#c9c3b7', cast: '#8a7a66', tree: '#a9cf9a', treeEdge: 'none', trunk: '#8a7a66', body: '#fbfaf7', unknown: { fill: '#f3f0ea' } } },
  roof: '#f6f2ea', site: '#d9735a', ring: PAINT.text,
  words: { plate: 'warm grey', town: 'warm grey', stood: 'in a deeper shade of the apartment colour, counters teal' },
});
// Flamingo's: the painting in its colours, with its own trees and people (Z. 2026-12, of the painting: "I need this in
// flamengo colours and flamengo trees and people if possible"). Each kind's floor a pale cut of Flamingo's colour for
// it (its teal, its blue grey, its sand, its coral: as its plan page keys them), its furniture that colour, a counter
// the teal its people's clothes take, the facade its peach, the glass its water, the site its coral; the town a pale
// grey on its cream paper, its parks its pale teal, and in it the style's own flat teal trees, its people and its
// traffic in line. Then (Z. 2026-12, of two illustrated towns, every face flat in its colour inside a dark outline:
// "keep there outlines, just not black") every face outlined, the town's buildings and the furniture too, in the navy
// of Flamingo's transit, and the line its people, its traffic and its paper trees are drawn in the same navy.
// Then (Z. 2026-12, of its massings in two colours on a busier ground, worked on beside this: "incorporate those
// changes into yeild sheets to = the neighbours stay neutral though") its tiers as its massings draw what is built:
// the wall to the light in the peach of a residential massing, the wall turned from it in its second colour (a rose,
// its hue turned toward violet: template.ts duoShade), each wall's storeys ruled in a darker cut of it, a tier's top a
// paler cut; both a half cut of the massing's, and its rose less deep, for the figures written on a wall (a separation
// raised to the floor looked into) to read on it, dark on either at better than 4.5 to 1. And its town on the
// massings' ground: the streets coloured on their sandy footpaths, a few hills, bushes and tufts, the lots' fences and
// a few animals, its buildings left in their pale grey.
// Then (Z. 2026-12, of the massings and these floors coloured alike in two ways and set side by side: "can we took
// the colours from right images - just to keep surorunding buildings with grey, as they are on the image left. i like
// the yellow outline better on the images on right") Flamingo's own feasibility draws this manner in the massings'
// full colours and dark line, its town this pale grey in a gold outline (render/feasibilitySheet.ts, flamingoMix and
// asMassingsManner). The inks below are the manner's own: what it draws for another style that asks for it by name,
// or where the massings are not the two-colour model, and what the mix takes its floors, furniture and grey from.
// Then (Z. 2026-12, with a close crop of the town those massings drew before the mix, each building a pale top over a
// stronger wall of a turned hue, lilac over purple, mint over teal, yellow over orange: "ok. in flamengo. make the
// colours of units inside more funky. use this colour pallete to show unit size - beds") each kind of apartment takes
// one pair of that town's colours (FLAMINGO_KINDS), and no longer a pale cut of Flamingo's teal, blue grey, sand and
// coral, the last of them now the walls': its floor the pair's lighter colour, a top's, and all that stands on it the
// stronger, a wall's, its counters and joinery too (their teal is the one-bedroom's furniture now; tried in the
// manner's navy, its warm grey and its kerb's blue grey, they were the heaviest thing on a floor, or read as walls, or
// sank into a lilac one). A bed, a bath and a table stay white on top. The three-bedroom keeps its grid, in its purple:
// it tells that floor from a studio's blue to a reader who is red-green colour-blind.
const FL = { coral: '#e8705a', peachDeep: '#e8957c', text: '#3c3f44', soft: '#56616b', faint: '#8a8a8a', line: '#bdb8af', navy: '#3b4f8a', kerb: '#c3c9dc' };
/**
 * Flamingo's kinds of apartment, each a pair as the town its massings drew before the mix had them (a building's top
 * and the second colour of its wall: template.ts duoShade): `floor`, the lighter, an apartment's ground wherever the
 * feasibility marks a kind (the floors drawing, its key, its table's chips, a sketch of a typical floor); `stood`, the
 * stronger, what stands on it. The three pairs of Z.'s picture go to the three kinds most floors hold: its mint and
 * teal a one-bedroom, its yellow and orange a two-bedroom, its lilac and purple a three-bedroom; a studio and a
 * four-bedroom take the town's blue and its green, and no floor its apricot, too near the coral walls. Three ways of
 * dealing them were drawn side by side (the calm mint to the two-bedroom, most of a floor, in the other two). This
 * one parts the kinds best at a preview's size, most of a floor warm and the rest cool, and keeps the two-bedroom
 * yellow, as the other styles have it. The studio is the blue and the four-bedroom the green, not the other way: each
 * then shares a floor with kinds far from it (a studio with one-bedrooms, a four with threes), not with the pair
 * nearest its own.
 * Six of the ten are the town's own: the mint, the yellow and the lilac, the teal and the purple that were the walls
 * under the mint and the lilac, and the green that was the wall under its green. Four are not. Three are the town's
 * deepened, each in its own hue: the orange (it was 0.04 from the gold round the neighbours and 0.08 from the coral
 * wall, in OKLab), the blue floor (0.05 from the lilac) and the green floor (0.07 from the mint). The fourth is no
 * colour of the town's: a studio's furniture, a deeper blue of its floor's own hue and not a turned one. The town's
 * wall under its blue was a violet (#877dd0), 0.03 from the three-bedroom's purple.
 * So each floor is 0.08 or more from every other, and every colour here 0.07 or more from every other and from the
 * walls' coral and deep red, the neighbours' gold and the site's line; a floor is 0.06 or more from every grey of the
 * page (the mint the nearest, to a neighbour's shaded wall and the lifts' top); the figures' ink reads on every floor
 * at better than 4.5 to 1 (test/feasibility.mts holds them to it). To a red-green colour-blind reader the one-, two-
 * and three-bedrooms stay 0.08 apart by their floors and 0.07 by their furniture. Weak to that reader: a
 * four-bedroom's green floor beside a two-bedroom's yellow, with no texture to part them; a studio's blue floor beside
 * a three-bedroom's lilac and its furniture beside a three-bedroom's (0.03 to a red-weak reader), so the grid alone
 * tells those two; a four-bedroom's furniture beside the coral wall; and the mint, which goes as grey as the lifts'
 * top and a neighbour's shaded wall: told by its teal furniture, and on a floor of slots, where nothing stands, by
 * the kind written on it alone.
 */
export const FLAMINGO_KINDS: Record<FloorKind, { floor: string; stood: string }> = {
  studio: { floor: '#7fb2ee', stood: '#3f73d0' },
  one: { floor: '#a6dccf', stood: '#11a9bb' },
  two: { floor: '#f6d26b', stood: '#cf7422' },
  three: { floor: '#c4b8ee', stood: '#9773d1' },
  four: { floor: '#b5e08f', stood: '#29b783' },
};
/** Each of Flamingo's kinds, by its pair. */
const ofFlamingoKinds = <T>(f: (pair: { floor: string; stood: string }, u: FloorKind) => T) => Object.fromEntries((Object.keys(FLAMINGO_KINDS) as FloorKind[]).map((u) => [u, f(FLAMINGO_KINDS[u], u)])) as Record<FloorKind, T>;
/** Flamingo's tiers: the wall to the light, a half cut of its massings' residential peach, and the wall turned from it. */
const FL_WALL = tint(FL.peachDeep, 0.5), FL_WALL_TURNED = duoShade(FL_WALL, { drop: 0.12 });
const flamingo = paintIn('flamingo', {
  floor: ofFlamingoKinds((pair, u): FloorGround => (u === 'three' ? { fill: pair.floor, texture: { kind: 'grid', ink: pair.stood, pitch: 0.8, w: 0.07 } } : { fill: pair.floor })),
  deep: ofFlamingoKinds((pair) => pair.stood),
  text: FL.text, soft: FL.soft, faint: FL.faint, line: FL.line, sym: '#bab4aa', accent: FL.peachDeep,
  outer: { lit: FL_WALL, shade: FL_WALL_TURNED }, inner: { lit: '#d8d4cd', shade: '#ebe8e2' }, glass: '#b4d0dc', rule: shade(FL_WALL, 0.72), plate: '#eeebe5', core: '#d9d5ce',
  stand: { wall: '#eeebe6', shade: '#d2cdc4', white: '#ebe8e2' },
  town: { fill: '#eceae4', entourage: 'style', busy: true, tone: { edge: FL.navy, pen: FL.navy, line: '#ece5d3', kerb: FL.kerb, figure: FL.coral, glass: '#d6e6ec', chassis: '#b9b4aa', ground: '#f9f5e4', road: '#fcf9ee', park: '#c3ebe0', shade: '#d6d1c6', cast: '#7a6f60', tree: '#79d2b9', treeEdge: 'none', trunk: '#397262', body: '#fcf9ee', unknown: { fill: '#f7f6f2' } } },
  roof: duoRoof(FL_WALL), site: FL.coral, ring: FL.coral,
  words: { plate: 'pale grey', town: 'pale grey', stood: 'in the apartment\'s stronger colour, beds, baths and tables white' },
  outline: FL.navy, duo: true,
});

const NAMED: Record<Exclude<FloorMannerId, 'plain'>, FloorManner> = { print, planes, line, paint, flamingo, kingfisher, canary };
/** The manner of a name; null for `plain`, for none and for a name that is not a manner's. */
export const floorMannerNamed = (id: string | undefined): FloorManner | null => (id && Object.prototype.hasOwnProperty.call(NAMED, id) ? NAMED[id as Exclude<FloorMannerId, 'plain'>] : null);

/**
 * A floor's texture within its outline: boards along the apartment's x, dots a row and a row between, or a grid of
 * tiles; set out in the apartment's own metres (so it turns and mirrors with the apartment) and drawn in the page's
 * millimetres. `at` carries a point of the apartment to the page; `k` is the page's millimetres to a metre.
 */
export function groundTexture(ring: [number, number][], at: (x: number, y: number) => number[], t: GroundTexture, k: number): string {
  if (ring.length < 3 || !(k > 0) || !(t.pitch > 0)) return '';
  const pm = t.pitch / k, xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // (too fine to draw, by its rows, its columns or, for dots, the count of them: nothing)
  const nx = (x1 - x0) / pm, ny = (y1 - y0) / pm;
  if (nx > 600 || ny > 600 || (t.kind === 'dots' && nx * ny > 40000)) return '';
  const f = (v: number[]) => `${v[0].toFixed(2)},${v[1].toFixed(2)}`;
  /** Where a line across the outline lies within it: along x at a y (`flip` false), or along y at an x. */
  const spans = (c: number, flip: boolean): [number, number][] => {
    const hits: number[] = [];
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], [au, av] = flip ? [a[1], a[0]] : a, [bu, bv] = flip ? [b[1], b[0]] : b;
      if ((av > c) !== (bv > c)) hits.push(au + ((bu - au) * (c - av)) / (bv - av));
    });
    hits.sort((p, q) => p - q);
    const out: [number, number][] = [];
    for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1] - hits[i] > 1e-6) out.push([hits[i], hits[i + 1]]);
    return out;
  };
  const d: string[] = [];
  if (t.kind === 'dots') {
    let row = 0;
    for (let y = y0 + pm / 2; y < y1; y += pm, row++) for (const [a, b] of spans(y, false)) {
      const first = x0 + (row % 2 ? pm : pm / 2);
      for (let x = first + Math.max(0, Math.ceil((a - first) / pm)) * pm; x < b; x += pm) d.push(`M${f(at(x, y))}h0`);
    }
  } else {
    for (let y = y0 + pm / 2; y < y1; y += pm) for (const [a, b] of spans(y, false)) d.push(`M${f(at(a, y))}L${f(at(b, y))}`);
    if (t.kind === 'grid') for (let x = x0 + pm / 2; x < x1; x += pm) for (const [a, b] of spans(x, true)) d.push(`M${f(at(x, a))}L${f(at(x, b))}`);
  }
  return d.length ? `<path data-ground-texture="${t.kind}" d="${d.join('')}" fill="none" stroke="${t.ink}" stroke-width="${t.w}"${t.kind === 'dots' ? ' stroke-linecap="round"' : ''}/>` : '';
}
