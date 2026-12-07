# Overlap fixtures

`lidcombe.json.gz`, `manly.json.gz` and `maroubra.json.gz` hold the 3D scene geometry of three sites, as the
feasibility deck's drawings were given it, for the overlap test (`test/overlap-decks.mts`, `test/occlusion.mts`).
Each is gzipped JSON with its repeated values pooled; `unpack` in `test/overlap/fixture.ts` reads it.
`scripts/overlap_fixtures.ts` writes them.

## What is in them

For each 3D drawing of the deck, in each style captured:

- the site's outline, and the solids the scheme proposes on it;
- the neighbouring buildings, as footprints with a height and a planning zone code (R2, SP2 and the like);
- the lots around the site, each marked as a park or not;
- road centrelines with their class only, and kerb lines worked out from the lots, the roads and the footways;
- trees, as a point and a crown radius;
- the height of buildings plane in metres, the envelopes the controls allow, and the neighbours' likely futures, as solids;
- the style's colours and the drawing's frame.

They also hold what each floors page drew over its town (lines, markers and their clip paths) and the solar
page's small axonometries as solids.

All positions are metres in a frame about the site, not longitude and latitude. The files hold no addresses, no
street or place names (the roads' names are taken out), no owners, no land values or prices, and no names of
people or businesses. The text of each drawing is taken out too. The only place names are the files' own names
and their `site` keys: lidcombe, manly and maroubra, the suburbs the sites are in.

## Made-up heights

**Many of the buildings' heights in Lidcombe and Maroubra are made up.** Where the open sources below give a building
a height (measured, or its storeys at 3.1 m each), the fixture uses that height. Where they give none, the height is
made up from a hash (FNV-1a) of the building's id in the source. It lies between 3.05 m and 29.95 m, on a 0.1 m step
offset by 0.05 m. A made-up height is not a measurement or an estimate. It says nothing about the real building
and must not be used as its height.

The meshes' heights are rounded to a tenth of a metre, and the made-up heights never fall on a tenth, so none can
equal one. Reading the files back confirms it: no made-up height equals the height the meshes read for the same
building.

| Site | Buildings at the open sources' heights | Buildings at made-up heights | Footprints traced from the meshes, dropped |
|---|---|---|---|
| Lidcombe | 4 | 301 | 12 |
| Maroubra | 27 | 554 (one is a source height set aside: 62 m on a 10 × 17 m footprint under a 9.5 m limit, by the pipeline's height check, `src/lib/heightCheck.ts`) | 12 |
| Manly | 83 neighbours | none: its bundle records no reading of the meshes, and the 196 buildings the sources give no height keep none, drawn as the deck draws a neighbour of unknown height | none |

The Lidcombe and Maroubra counts take in the neighbours and the buildings standing on the site; Manly's count is of
its neighbours.

## Nothing from Google's 3D meshes

The deck's pipeline can read heights from Google's Photorealistic 3D Tiles. It can also trace footprints from
them on lots the sources leave empty, and check the sources' heights against them (`src/lib/meshHeights.ts`).
None of that is in these files. The script composes each deck from a copy of its bundle with the meshes'
contributions taken out (`test/overlap/openSources.ts`):

- every building gets its height back from the open sources' answer, which the pipeline cached for the bundle's
  window, or a made-up height where they give none;
- the footprints traced from the meshes are dropped, and a neighbour that shared a lot with one gets its share
  of the lot's land back;
- the heights the meshes checked or corrected go back to the sources' values.

The same bundle and the same cached answer always give the same file.

## Sources and licences

| Data | Source | Licence |
|---|---|---|
| Building footprints, and heights or storeys where they record them | [Overture Maps Foundation](https://overturemaps.org), buildings theme (release 2026-11-18.0 for Lidcombe and Manly, 2026-09-23.1 for Maroubra). Overture gathers OpenStreetMap with other open building datasets, which it names on its [attribution page](https://docs.overturemaps.org/attribution/). The pipeline does not keep which dataset each footprint came from. | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| Building footprints and heights where Overture has none; trees where OpenStreetMap maps any (`natural=tree`); sidewalks, as Overture's transportation theme republishes them, which place the kerb lines | © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| Lots and the site's boundary (NSW cadastre); road centrelines and their class (NSW topographic roads); the property register the futures are worked out from; NSW Imagery (via SIX Maps), from whose green pixels the tree crowns are read | © Spatial Services, NSW Department of Customer Service | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Zoning, height of buildings, floor space ratio and heritage (EPI Primary Planning Layers): the zone codes, the parks, the height plane, the envelopes and the futures; the NSW Government Property Index as published on 12 October 2022, which marks State land among the futures | © State of NSW (Department of Planning, Housing and Infrastructure) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

The futures, the envelopes and the scheme's solids are the project's own work, derived from the data above.
The project's own work also covers the kerb lines, the tree crowns and the made-up heights.

The files contain data from OpenStreetMap and from Overture's ODbL themes, so as a database they come under the
Open Database License 1.0. Whoever uses them must keep the credits above. A database made from them and shared
must also be offered under the ODbL.
