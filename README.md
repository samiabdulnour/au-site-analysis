# au-site-analysis — the autonomous site analyst

Give it a NSW street address; it produces the curated site-analysis drawings
an architectural office prepares when entering the DA (Development
Application) stage — fetched entirely from open data, no site visit, no
screenshots.

Planned report sections: executive summary, regional context, site context,
sun analysis, heritage context, transport and access, walkability, public
space, amenities, planning controls, SWOT, design opportunities, design
response / massing ideas.

The options table offers four drawings: **context**, **site**, **feasibility** and
**site report**. The feasibility (`--type feasibility`) took the development summary's
place: see *The feasibility* below. The site report is the `slides` mode,
relabelled on the page and in `/about`; its API value, its files and its CLI
`--type` are still `slides`. The summary is still drawn for a request that
names it (`--type summary`, `sheet: "summary"`), so older batches keep working.

The site report, `slides`, is the content part of a feasibility study or
design report: an overall-analysis deck (context, planning, development
activity, topography, height of buildings, built form, movement, site, sun and views, constraints,
Country, people and market, opportunities). Each A3 landscape sheet is laid
out as a book spread that folds at its vertical centre into two A4 pages —
the left page the title, narrative and side column, the right page the
figures, with running heads, facing folios and fold ticks — so the printed
deck binds into an A4 booklet. `docs/SLIDES_SPEC.md` fixes its
slide set and records which of that content can be fetched from the web,
endpoint by endpoint, and which stays manual.

**Current stage: sheet 1 — CONTEXT ANALYSIS** (see `docs/SHEET_SPEC.md` for
the target format learned from `examples/`, and `docs/DATA_SOURCES.md` for
the open-data endpoints used).

## Usage

```bash
npm install
npm run generate -- "26-30 Campsie St, Campsie NSW 2194"
```

### Web interface

```bash
npm run serve        # http://localhost:3000  (PORT=… to change)
```

One address field with the drawing options as a table of cells under it —
one font, one size, hairline rules, yellow for what is chosen or what to
press. Under the table, a frame of its own shows the expected result: the
sheet the chosen options produce — drawing, scale, north and style together —
drawn for an example address, the picture alone. It follows what is picked,
not what the pointer is over. `/about` explains the tool to
anyone who lands on it: what the four drawings contain, where the data
comes from, and what the output must not be relied on for. The generator
itself sits behind a free account (see *Free, one address, and subscription* below), and
`/pricing` compares the two sides. Sample thumbnails live in `web/samples/`
and are served from `/samples/<name>.jpg` (whitelisted names only).

While a sheet is drawn the page shows one word for where it is — queued (and
how many are ahead, with a rough ETA), drawing, done — over a yellow bar. The
pipeline does not know its own fraction, so the bar is filled by time, quickly
at first and ever more slowly, and only reaches the end when the server says
done; what the pipeline is fetching stays in the server's log, not the page. Where
there is a mouse, the pointer is a turning sun the whole time, over the button
and anywhere else on the page: Flamingo's sun, eight tapered rays round a disc
as the site sheets draw it at sunrise and sunset, in the page's yellow with a
black hairline. The result's picture cannot be dragged and takes no pointer
while a drawing is made: a press on it began a native image drag, and the
system's arrow came back beside the sun. The system can also show its cursor
again without the page asking (macOS does after a press on some things), and
a browser sets a cursor afresh only when it changes, so while a drawing is
made the page alternates, at every pointer move or press, between `none` and
a transparent 2 × 2 cursor image of its own, each as invisible as the other:
an arrow that came back goes with the next move or press.
Once done, the page shows the drawing itself as a picture about 2400 px wide
(`preview.jpg`, taken in the same Chromium session that prints the PDF: under
a megabyte against an A1 PDF's several megabytes; a deck's is its first page
at about 3200 px) with the downloads
(and **edit**, which opens the PDF in Drawing Editor: see *EDIT* below)
under it — the PDF is downloaded rather than opened in the browser, which
could take a long while at that size. Dashed and dotted lines are cut to the
map or panel they are drawn in before they are printed (`src/lib/dashes.ts`):
Chromium writes every dash into the PDF as a shape of its own, the ones a clip
hides as well, and bus routes running kilometres past the map's edge and dotted
textures drawn across the whole of it once made context sheets of 85 MB and
site report decks of 41 MB, which PDF.js, the viewer in most browsers and chat
apps, could not draw in two minutes. The picture is the same for every plan,
like the examples. Jobs run in a pool of `WORKERS` (one by default), and
what they may ask of each public data service is counted across all of them,
so simultaneous users don't hammer it — see *Many at once* below. Put `TFNSW_API_KEY=…` in `.env`
for authoritative bus stops. The deck's existing-condition slide takes Google
Street View frames of each street frontage with `GOOGLE_MAPS_API_KEY=…` (a
Google Cloud key whose project has the Street View Static API enabled, and the
Map Tiles API for the streetscape page's 3D tiles; add
`GOOGLE_MAPS_SIGNING_SECRET=…` if the project signs its URLs, and take it out
with a key from another project, since a signature is the project's), and
Mapillary's frames with `MAPILLARY_TOKEN=…` (a free client token); without
either it reads KartaView alone. With the Google key, Street View's frames are
the photographs and the open sources (KartaView, Mapillary) are asked only
when Street View has none to give: no panorama in front of the site, no
answer, or frames that will not download. On the server they go in
`/etc/site-analyst.env`, which the deployer passes to the container.

**The aerial photograph is Google's, with NSW Imagery's behind it.** With
`GOOGLE_MAPS_API_KEY` set (its project needs the Map Tiles API, as the 3D
tiles do), Google's satellite imagery is asked first: 2D tiles at the zoom
nearest the page's resolution, set side by side and cut to the window
(`src/fetch/googleAerial.ts`). NSW Imagery through SIX Maps stands behind it:
the photograph for a window Google does not give (a WARN in the log), and
the one asked first out of the towns, where Google's imagery stops two zooms
or more short of what the page wants (said plainly, not a WARN; Google's
coarse picture is taken there only if NSW Imagery has none, and for the
site's own aerial only after NSW Imagery's wider windows). Without a key the
photograph is NSW Imagery's, as it always was. `AERIAL_SOURCE` in
`/etc/site-analyst.env` changes the order: `six-first` asks NSW Imagery
first with Google behind it for the window SIX refuses or cannot give;
`six` is NSW Imagery alone, Google never asked. A key Google refuses for
these tiles (its project without the Map Tiles API) is said once in the log,
not as a WARN, and NSW Imagery stands alone until it is mended; `/status`
has a row, *aerial photograph*, that says whose is in use and what stands
behind it.

Three things follow from Google's Map Tiles API policies, and the code keeps
to them wherever a Google picture is used:

- *Shown, not read.* Nothing is measured or traced off Google's tiles: the
  canopy, the green of the gardens and the tree crowns are read from NSW
  Imagery, whichever photograph the page shows.
- *Not kept.* A Google picture goes into the one drawing's own folder and
  nowhere else: not the area store, not the kept answers that stand in when
  a service is down.
- *Credited.* Each page that shows Google's photograph names Google and the
  imagery's providers as Google's own answer gives them (the decks' sources
  lines and data table, the legends of the context and site sheets, the
  feasibility's first page). Google publishes no capture date for its
  tiles, so a page on Google's photograph states none; NSW Imagery's
  capture date is printed only under NSW Imagery's photograph.

Why Google is first: in the towns its photograph is the sharper and the
newer one at a site plan's scale (115 Evaline Street, Campsie, December
2026: Google's at zoom 21 against NSW Imagery's 2021 capture), it answers in
a third of the time, and Google is the steadier service of the two. What
it costs: tiles beyond Google's free monthly allowance are billed to the
key's project, tall buildings lean a little more than in NSW Imagery's
orthophoto, so a lot line can sit off a tower's roof edge, and the tiles
carry Google's own faint mark. `AERIAL_SOURCE=six-first` is there for an
office that would rather have the State's photograph.

With the key, slide 03 shows each numbered place from the street (the
camera aimed at the place's building, a view blocked by another building
refused) and slide 13 walks the site's street end to end in eight frames.
To control a picture by hand, put `photo_overrides.json` in the address's
output folder and run again:

```json
{ "places": { "1": { "lat": -33.8925, "lon": 151.2070, "heading": 95, "fov": 70 }, "5": { "skip": true } },
  "street": { "3": { "heading": 270 } } }
```

A camera point takes the nearest panorama to it; `heading`, `pitch` and
`fov` turn it; `skip` drops the frame.

The frame's pictures are `web/samples/result-<sheet>-<scale>-<rotate>-<style>.jpg`
for the two maps (the context sheet in each of its four templates, the site
sheet in each of its themes), and `result-feasibility-1-<style>.jpg`, `-2-<style>`… and
`result-slides-1-<style>.jpg`, `-2-<style>`… for the feasibility's and the site report's
pages in each of the four styles (the frame turns through them in the style
picked) — one for every
combination the table offers, the names `web/app.js` asks for. A combination without one says so in the frame
rather than showing a broken image. They are drawn for 150 George Street,
Parramatta, but for the feasibility's, drawn for 6, 8, 10 Mary Street,
Lidcombe: Parramatta's is a commercial centre, whose deck has no floors, no
solar analysis and no path rebuilt to what stands. To redraw them, or to move
them to another address (and change `EXAMPLE_ADDRESS`, or `EXAMPLE_FOR` for
the feasibility, in `web/app.js` to match):

```bash
pip install pymupdf      # rasterises the PDFs
npm run samples -- "150 George Street, Parramatta NSW 2150"
npm run samples -- "6, 8, 10 Mary Street, Lidcombe NSW 2141" --only feasibility
# or a part at a time: --only context | site | feasibility | slides (| summary, which the table no longer offers)
# or only the link-preview card, from the context sheet already drawn: npm run samples -- --only card
# or the welcome animation's sheets, for their own addresses: npm run samples -- --only hero
```

The welcome's two animated windows and *How it works*' one (`web/hero.js`)
turn through `hero-1.jpg` … `hero-31.jpg`, sheets drawn for addresses around
NSW rather than the frame's example: the maps 1 to 14, a context or site
sheet each in one of the four styles (Sydney, Wollongong, Katoomba,
Woollahra, Newcastle, Blacktown, Manly, Orange, Coffs Harbour, Wagga Wagga,
Byron Bay, Taree, Armidale, Kiama); the feasibility's pages 15 to 18 (Manly,
Wollongong, Newcastle), in the four styles mixed; the site report's 19 to
27 (Katoomba, Orange, and Newcastle's streetscape on Google's 3D tiles), in
its default style; and the feasibility's 28 to 31, the pages its rework added
(a path's floors, the shadow compliance, the sun eye views and the solar
analysis): the shadow compliance and the sun eye views Wollongong's and
Newcastle's, the floors and the solar analysis Lidcombe's (6, 8, 10 Mary
Street, three lots as one site), whose deck has them, where Manly's paths hold
no apartments to lay out and Wollongong's none to test. A frame whose address's
deck lacks its page keeps its picture; one with no picture yet is a WARN, which
stops the workflow's commit. Each address's deck is printed once
in each style its frames ask for. `HERO` in `src/samples.ts` names each frame's address,
drawing, scale, orientation, style and page, and `--only hero` (a `hero` run of
the workflow) redraws the set at the frame's size, one pipeline a map and
one an address for the decks; `HERO_FRAMES=16,27` redraws those frames alone.
A page an address no longer takes leaves its picture as it was. The
illustrations cut in among them, `art-1` … `art-8`, are the studio's
graphics, resized once from their 4961 × 3508 originals, and are not drawn
here.

Or let GitHub draw them: **Actions → samples → Run workflow**
(`.github/workflows/samples.yml`) runs the same script on GitHub's runner,
inside the image the server runs, so it needs nothing installed and reaches
every service the pipelines read. Pick which drawing (`site` by default) and
the address. Started on `main`, it pushes the pictures to a new branch,
`samples/run-<n>`, and opens a pull request into `main`. If the repository
does not let Actions open pull requests, the run's summary links to opening
one by hand. Started on another branch, it commits them to that branch. A
run in which any data source failed (any `WARN` line in its log) commits
nothing and lists the failures in its summary, since its pictures would be
missing that source's layer; `allow_warnings` overrides that when the gap is
known. A refused run is not wasted: the answers Overpass gave it are kept for
the next run on the same branch (the pipelines' own thirty-day cache,
`out/.cache/osm`, carried between runs), so when the mirrors have a bad
minute half way through, the run after asks them only for what failed. A
drawing whose pipeline fails outright is tried once more after two minutes
before the run gives up, and the addresses the NSW register has placed are
carried between runs the same way as Overpass's answers. It only ever runs when started by hand, so like `checks` it never
spends the public services' capacity on its own. The TfNSW, Google Maps and
Mapillary keys are read from repository secrets of the same names when they
are set.

Each scale and orientation is fetched once and drawn in every style,
since a style changes how a sheet looks and never what it fetches. The
site report's frame turns through its pages, one every second and a half, from
`result-slides-1-<style>.jpg` until a number has no picture; the pointer over it
holds the page and a click turns it.

`web/samples/og.jpg` is the image a shared link previews with, drawn from
`web/og-card.html` — a crop of the context sheet the landing page opens on
(`result-context-3000-north-flamingo.jpg`) over a strip naming the tool. The
script redraws it whenever it draws the context sheets, by hand or in the
workflow, and `--only card` (a `card` run of the workflow) redraws it alone,
after a change to the card itself. Each redraw writes the picture's hash into
the `?v=` on the `og:image` and `twitter:image` tags of `index.html` and
`about.html`, since a scraper keeps a picture by its URL and would go on
showing the old card under the old one; the workflow commits those two pages
with the pictures.

### EDIT: the PDF in Drawing Editor

Beside a finished drawing's **download pdf** sits **edit pdf**. It opens
[Drawing Editor](https://github.com/samiabdulnour/render-markup), the markup
tool from the same hands, in a new tab with the drawing's PDF already open in
it: to mark up, measure, dimension, add notes and stamps, and export again.

The editor is another site and a page with no server of its own, so it cannot
ask this server for the PDF: the cookie that says who may have it is not sent
with a request from elsewhere. The page does the reading instead
(`openInEditor`, `web/app.js`). The press opens the editor's tab at
`?handoff=1`; the page reads the PDF as the download link would; the editor's
tab says it is ready; and the page hands it the file, from one tab of the
browser to the other. Nothing is uploaded, and the server serves nothing it
did not serve before: no new route, no token, no header for another origin.

- **The same file as the download.** Stamped for a free account and clean
  where the address is unlocked or subscribed, the slides or the booklet as
  PRINT says, under the download's own name. Whoever is not offered the PDF
  (no account) is not offered EDIT.
- **As long as the download, and said as it goes.** The PDF reaches the page
  no faster than its download would: a report is some 50 MB, a minute and
  more on a slow line, and the visitor is looking at the editor's tab the
  whole time. So the page reads it as it arrives and says how much has: a
  percentage on EDIT, and to the editor's tab a few times a second, which
  shows it ("Receiving the drawing from Site Analyst… 21 of 50 MB"). The
  editor gives up only after three minutes with no word. The first version
  said nothing and the editor gave up after two minutes, on a drawing that
  was still on its way. The PDF's route now states its `Content-Length`,
  which is what the progress is measured against. A tab closed while the PDF
  is arriving stops the read.
- **Only to the editor.** The file is addressed to the origin the editor's
  tab answered from, which has to be the configured one or the editor's own
  (`https://drawingeditor.com`: an address that only sends the browser on to
  the editor, as its old `github.io` one does, ends there), and to the window
  this press opened; the editor, for its part, takes a file only
  from the window that opened it and only from Site Analyst's addresses.
- **On a network that blocks the editor.** Some office networks block new
  domains, drawingeditor.com among them, and the editor's tab then shows the
  network's refusal and never says it is ready. So the same tab is sent on to
  the editor's other address, `https://samiabdulnour.github.io/render-markup/`
  (the same files), and the wait starts again there. A refusal the page can
  see sends it on at once: the press also asks the editor's address for its
  headers (`HEAD`, `no-cors`, nothing of it readable), and a network that
  refuses the tab refuses that too. A refusal it cannot see, a page of the
  network's own in the editor's place, sends it on after 10 seconds with no
  word. An editor that answers is never sent on.
- **When it cannot.** A browser that blocks the new tab is told to allow
  pop-ups. A PDF the server refuses (a session that has ended) closes the
  editor's empty tab and the page says what the server said. An editor that
  does not answer in 45 seconds is closed the same way, with the download as
  the way round. Closing the editor's tab before the drawing arrives is no
  error: EDIT is simply there again.
- **Where the editor is.** `https://drawingeditor.com/`, unless `EDITOR_URL`
  says otherwise (in `/etc/site-analyst.env`, which the deployer passes on):
  the editor's `github.io` address while the domain is not up, a local copy
  when both are run on one machine, or `off` to leave EDIT off the page.
  `EDITOR_ELSEWHERE_URL` is the address for a network that blocks that one:
  the editor's `github.io` address unless it says otherwise, `off` for none,
  and none when it is on the same origin as `EDITOR_URL`. The server gives
  both with the job (`editor` and `editorElsewhere`, for a viewer who may
  have the PDF), so moving the editor is not a change to the page.

`test/edit.mts` presses EDIT in a browser, with the editor stood in for: the
file handed over is the download's own, byte for byte, and the editor is told
how much of it had arrived; and, with the editor's address blocked (the
connection refused, or a page of the network's own), the tab is sent on to the
other address and handed the file there.

### Free, one address, and subscription

Anyone generates every drawing, with or without an account, from the same
data, drawn the same way, and sees it on the page; what differs is what can be
taken away:

| | no account | free account | one address | subscription |
|---|---|---|---|---|
| drawing on the page | yes | yes | yes | yes |
| PDF | — | stamped with the watermark | clean, for that address | clean |
| CAD (DXF/DWG) | — | — | for that address | yes |
| data (CSV, JSON) | — | — | for that address | yes |
| lasts | — | — | 30 days | while subscribed |

Without an account the finished drawing shows as its picture (the job's
`preview.jpg`, the same for every plan) with SIGN UP FREE TO DOWNLOAD THE PDF
under it, which opens the account form and brings the visitor back to the same
drawing, now with its watermarked PDF. The server refuses the PDF and the
batch zip to a visitor without a session (401, since a free account is all it
takes), so the page offers only what the server will serve.

An address is bought from any of its drawings: under a finished sheet the
viewer cannot take clean, a line says what unlocking gives, and UNLOCK THIS
ADDRESS goes to Stripe for one payment and back to the same drawing, now
clean. A visitor without an account is asked to make one on the way — buying
is what an account is for — and carries straight on to Stripe. It covers
every drawing of that address — context, site, feasibility and site report — at any
scale or style, matched on the address with case, punctuation and spacing
ignored. It is named for the address rather than the site because "this site"
read as this one drawing. An address is what most offices need once per
project; the subscription is for whoever screens sites every week. (The code
and its settings still say site: `STRIPE_SITE_PRICE_ID`, `unlockSite`.)

`src/plans.ts` is that table in code, and every download route reads it, so a
new privilege is a new column there rather than a new condition in the server.

**Terms of use.** `/terms` (`web/terms.html`) says what every drawing is: made
from open public data as it stands when it is drawn, with no guarantee that the
data is complete, current or correct, and no substitute for a s10.7 certificate,
a survey or professional advice. Every footer says so, and that using the site
is accepting the terms; sign-up asks nothing more. An account stores the version
in force when it was made (`TERMS_VERSION` in `src/terms.ts`, the page's version
line) and when, carried through the emailed link from the sign-up form.
The same sentence stands before every payment: on `/pricing`, beside UNLOCK THIS
ADDRESS, and above the pay button on Stripe's Checkout page (`custom_text`).
Accounts from before the terms carry no version. The page is a plain-language
draft and wants a lawyer's reading before it is relied on.

**Accounts.** Drawing never asks for one: the tool is the landing page, and
the account form opens only from SIGN IN in the nav, from SIGN UP FREE TO
DOWNLOAD THE PDF under a drawing (the PDF starts with an account), from an
unlock or the pricing page (buying starts with one too), and from the emailed
verification and reset links. Anyone can make one with an email and a
password (`SIGN UP`, with the terms agreed to), and starts on the free side,
with watermarked PDFs. What holds the open side
down is the per-IP budgets (12 sheets an hour, and the sign-in and sign-up
limiters), the bounded worker pool, and for a visitor without a session the
human check and a ceiling on guests' sheets (see *Bots* below). Accounts live in `out/accounts/accounts.json`
on the host volume, beside the job index and written the same way, with scrypt
password hashes; the key that signs session cookies is `SESSION_SECRET`, or,
unset, one made once and kept in the same directory, so a deploy signs nobody
out. `ACCESS_CODE` still works and carries the subscription, so the office keeps
clean PDFs and CAD without an account; unset it once everyone has one.
`SUBSCRIPTION_EMAILS=a@x.com,b@y.com` gives those accounts the subscription
without charge, which is also the way to see the subscriber's side before
billing is switched on — once the address is verified: an account still
waiting on its verification click gets nothing from the list, or anyone could
claim a listed address that had not signed up yet. On a server without email
there is no verifying, so list only addresses that already have accounts.

**Email: sign-up and password reset.** With email on, a sign-up is not an
account until its mailbox answers: `SIGN UP` emails a link (`/?confirm=…`),
the page it opens has a `FINISH SIGNING UP` button, and the press makes the
account, verified, and signs that browser in. A press rather than the link's
own opening, because mail scanners open every link in a message. Until then
the address and the password's hash wait in `out/accounts/pending.json` for
24 hours. Every sign-up is answered alike, so the form does not say which
addresses are taken; a taken address is emailed "you already have an
account" instead of a link. An account somebody made on an address and never
verified (before this, sign-up made the account at once) is left as it is,
but a sign-up from that address gets a link, and the press hands the account
to whoever proved the mailbox, with their password, signing the other out.
The sign-in form's `reset` emails a password-reset link, which opens the page
asking for the new password; setting it signs that browser in and every other
one out (the cookie's signature covers the password hash). Each link's token
is random and stored only as its SHA-256, so neither file ever holds anything
that opens an account. One inbox is sent at most three emails an hour and ten
a day, and the server at most `EMAIL_MAX_PER_HOUR` (100) in all, with a
warning in the log when it holds some back: the forms mail whatever address is
typed into them, and a mailbox used to flood strangers is one its host
suspends.

They go out one of two ways (`src/email.ts`). Through a mailbox of your own
over SMTP — Namecheap Private Email, for one — in `/etc/site-analyst.env`:

```
SMTP_HOST=mail.privateemail.com
SMTP_PORT=465                                     # SSL; 587 for STARTTLS
SMTP_USER=no-reply@site-analyst.com               # the mailbox's full address
SMTP_PASS='the mailbox password'
EMAIL_FROM='Site Analyst <no-reply@site-analyst.com>'
```

or through [Resend](https://resend.com)'s REST API, with plain fetch the way the
server talks to Stripe:

```
RESEND_API_KEY=re_…                               # resend.com, with the sending domain verified
EMAIL_FROM='Site Analyst <no-reply@site-analyst.com>'
```

SMTP wins when both are set, and the container's log says which at start
(`email smtp`, `email resend` or `email off`). Keep the quotes: the deployer
reads the file with bash, where an unquoted `<` is a syntax error that stops
the deploy, and a password's `$` or space would be taken apart. Over SMTP,
`EMAIL_FROM` must be the mailbox itself or one of its aliases — a mail server
refuses, or marks as spam, mail "from" an address it does not hold — and the
domain wants the mail host's SPF and DKIM records, or the links land in spam
(Namecheap adds them itself when it runs the DNS). The host has to be allowed
to connect out on port 465 or 587; many cloud providers block both until
asked. Sending is not awaited on sign-up, so a failure shows only in the log;
the page's RESEND button awaits it, which makes it the quickest test.

With neither way complete nothing is sent and both features switch themselves
off: `SIGN UP` makes the account at once, as it did before email, and the
reset form says this server cannot email a link. Accounts from before
verification existed count as verified — the feature arriving must not lock
out everyone already signed up.

**Bots.** Sign-up, the reset email and sign-in are what a bot fills in, and
a new sheet is what a bot without an account asks for — the one request that
costs the public data services anything — so they carry these defences on top
of the per-IP limits:

- **A human check**, [Cloudflare Turnstile](https://www.cloudflare.com/products/turnstile/)
  (`src/human.ts`), which asks most people nothing and the rest to tick a
  box. It stands in front of every sign-up and reset email, in front of
  sign-in after three wrong passwords at one account or five from one
  address — never a lockout, which would let a stranger keep an owner out —
  and in front of every new sheet or batch from a visitor without a session,
  with a widget of its own under the address bar. A sheet already drawn is
  handed back without asking, and a session (an account, which passed the
  check at sign-up, or a code) is never asked.
  Make a widget for the domain on the Turnstile page of a free Cloudflare
  account (the DNS stays where it is), then in `/etc/site-analyst.env`:

  ```
  TURNSTILE_SITE_KEY=0x4AAA…        # public: it goes to the page
  TURNSTILE_SECRET_KEY=0x4AAA…      # this server's alone
  ```

  Unset, there is no check. Then ten wrong passwords at one account in
  fifteen minutes hold it for the rest of the window instead, whichever
  addresses they came from. If Cloudflare does not answer, the check refuses
  rather than lets through, and says so in the log.
- **A honeypot**, a field off the page that only a bot fills in: it is
  answered like anyone, and nothing is made or sent.
- **The email caps** above, so the forms cannot be turned on strangers'
  inboxes however many addresses a bot comes from.
- **A ceiling on guests' sheets**: `GUEST_JOBS_PER_HOUR` (default 30) new
  sheets an hour for every visitor without a session together, whichever
  addresses they come from, so a bot spread over many addresses — or one that
  pays to have the check solved — cannot take the queue from everyone signed
  in. Past it, a visitor is told to sign up free to carry on. It holds with or
  without Turnstile; `0` leaves guests only the sheets already drawn, a switch
  for a bad hour.

The per-IP limits read the address Caddy adds as the last `X-Forwarded-For`
entry, not the first, which is whatever the visitor sent. They are held in
memory, so a deploy clears them; a visitor cannot make a deploy happen.

**The watermark.** The office's bird sheet, `assets/watermark/watermark.pdf`:
one vector page laid over the whole of each page at 30% opacity, with
`site-analyst.com` in the bottom-left corner, in the margin under the map (the
folder's README says how to replace the birds; a `watermark.png` there is used
instead when the PDF is missing). It is stamped when a free account downloads, not when the
sheet is drawn, so the sheet on disk stays clean and one job serves both sides:
a subscriber asking for an address a free account has just drawn gets it at
once, clean. Without either file, the words `SITE ANALYST · FREE` stand in. If
stamping fails the download is refused rather than served clean.

**Payment.** Stripe Checkout sells both, and Stripe's customer portal manages
the subscription (card, invoices, cancelling), so no card number reaches this
server. To switch it on, in Stripe's dashboard:

1. Make a product with a recurring price; its `price_…` id is `STRIPE_PRICE_ID`.
   Make another with a one-off price for a site; its id is `STRIPE_SITE_PRICE_ID`.
   Either can be left out, and that way to pay stays closed.
2. Add a webhook endpoint at `https://<domain>/api/billing/webhook` sending
   `checkout.session.completed` and `.async_payment_succeeded`, and
   `customer.subscription.created`, `.updated` and `.deleted`; its signing
   secret is `STRIPE_WEBHOOK_SECRET`. The second is a site paid for by a
   method that settles days later, which the dashboard's payment-method
   settings decide whether to offer.
3. The customer portal (Settings → Billing → Customer portal), which is
   where a subscriber cancels, or changes the card. Save its settings once,
   or MANAGE BILLING has nothing to open, and in it:
   - **Cancellations:** on, *at the end of the billing period*, as the terms
     say. With them off the portal opens and has no cancel button.
   - **Activate link**, under *Ways to get started*: the portal's login link,
     `https://billing.stripe.com/p/login/…`, where a subscriber gives the
     email address and signs in with a code Stripe mails, with nothing of
     this server involved. The server reads it from Stripe (or from
     `STRIPE_PORTAL_LOGIN_URL`, if set), and `/account` (and `/manage`,
     `/cancel`) sends visitors on to it with a 302; until it is active,
     `/account` goes to `/pricing`. Once active, Stripe puts it on its own
     receipts too.
   - In Settings → Business → Public details, give
     `https://<domain>/account` as the support website, so Stripe's emails
     and Link's *Manage at …* land on it.

Then in `/etc/site-analyst.env`:

```
STRIPE_SECRET_KEY=sk_live_…     # sk_test_… to try it first
STRIPE_PRICE_ID=price_…           # the subscription
STRIPE_SITE_PRICE_ID=price_…      # one site
STRIPE_WEBHOOK_SECRET=whsec_…
# STRIPE_PORTAL_LOGIN_URL=https://billing.stripe.com/p/login/…   # optional, public; read from Stripe when unset
PRICE_LABEL='A$49 a month'        # what /pricing says each costs
SITE_PRICE_LABEL='A$79'
```

The labels are in single quotes because the deployer reads this file as bash,
under `set -u`: unquoted, `A$49` is the shell's `$4`, unset, and the deploy
stops there with `$4: unbound variable` (the running container is left as it
was, but nothing deploys until the line is fixed). A space unquoted ends the
value.

Unset, `/pricing` says subscriptions open soon and the free side works alone.
`/api/version` reports whether `billing` is on. Once it is, `/status` asks Stripe
what it has and says, a line each: which Stripe account the key belongs to and
whether it is live or test, each price and whether it is the right kind
(recurring for the subscription, one-off for a site), the webhook endpoint and any event it is
missing, whether the customer portal is saved, lets a subscriber cancel and
has its login link active, and whether an event has arrived
signed with `STRIPE_WEBHOOK_SECRET` — Stripe never shows the secret again, so
use the endpoint's "send test event" once and this line turns to `matches`. The
same lines go to `docker logs site-analyst` at every start. A subscription is on while Stripe calls it `active`
or `trialing`; the webhook moves the account back to free when it lapses, and
on again when a retried payment lands.

The routes: `POST /api/signup` and `/api/login` (`{email, password}`, or
`{code}` as before), `POST /api/billing/checkout` and `/api/billing/portal`
and `/api/billing/unlock` (`{job}`; each answers `{url}` to send the browser
to), and the webhook. `/api/me` reports the session's `plan`, its `grants`, its
`account` with the sites it has bought, and which ways to pay are open;
`/api/jobs/<id>` reports what this viewer may take of that drawing (`grants`)
and, where the site can be bought, its price (`unlock`). A free account asking
for `/cad` or `/data` of a site it has not bought gets `402`. `test/plans.mts` drives all of it on a
planted sheet, without drawing anything or calling Stripe.

### One door, and an operator code

`/` is the only entrance. There used to be a second, for a private
house style, but that sheet is drawn by an ArchiCAD plugin now, and a door
whose only privilege was a graphic template had nothing left to grant.

What did not go with it is the operator permission. `/status` names the
addresses people searched for and why their sheets failed, and it had been
riding on the office tier because that was the only notion of "privileged" this
server had. It takes its own credential now:

```
ACCESS_CODE=…    # generates drawings, with the subscription; optional
ADMIN_CODE=…     # also opens /status; omit and nothing opens it
```

The operator code is a superset — it generates as well — so an operator holds
one session rather than two, and the link to `/status` appears on the page only
once that code has been given. `/api/status` refuses everyone else regardless,
since hiding a link only stops the people who use links.

`ADMIN_CODE` is its own secret and is deliberately not inherited from the office
code that used to gate the house style. Those grant different things: one drew a
template, this one shows every address anyone searched for and why their sheets
failed. Promoting the old code to this one would have quietly widened what that
secret was worth, so the variable that held it is simply gone — delete it from
`/etc/site-analyst.env` and choose a fresh `ADMIN_CODE`.

Until one is set, nothing opens `/status`. That is the right way for it to fail:
an ops view that is closed until someone deliberately opens it, rather than one
that stays open on a credential nobody meant to repurpose.

Authentication: drawing needs none — the site is open, and a visitor without
a session sees each drawing on the page but downloads nothing; such a visitor
meets the human check and the guests' ceiling instead (*Bots* above). Signing in (an
account, or `ACCESS_CODE` once) sets a 30-day session cookie and is what
downloads, buying, clean PDFs and the office's grants hang off. Login attempts, sign-ups and job
submissions are rate-limited per IP, and job outputs are deleted after 24h.
`ALLOW_NO_AUTH=1` is for local use only, and only while no `ACCESS_CODE` is
set: everything granted, no sign-in offered.

The code lives in `/etc/site-analyst.env` on the server and never in the repo,
so rotating it is a change on the host rather than a deploy:

```bash
sed -i 's/^ACCESS_CODE=.*/ACCESS_CODE=<new code>/' /etc/site-analyst.env
/opt/site-analyst/deploy/update.sh --force     # --force: the commit has not changed
```

Every existing session dies with the old code — the cookie is an HMAC of it —
so everyone signs in again. If the deploy prints `deferring`, a sheet is
generating; run it again once `"busy"` is false.

### What a deploy is allowed to cost

Nothing that anyone is waiting on. The auto-deployer replaces the container
whenever `main` moves, so anything the app keeps only in memory or only in the
container's own filesystem is gone every few minutes of active development.

`out/` is therefore a host volume (`SITE_OUT`, default
`/var/lib/site-analyst/out`), and the job list is mirrored to
`out/web/jobs.json` on every state change and read back at boot. A visitor who
generated a sheet before the deploy still has their download link afterwards;
what was mid-flight comes back as `interrupted by a server restart, run
again`, because the pipeline's work was in the process that died. The same
volume carries the OSM disk cache (`out/.cache/osm`), which is what keeps
sheets generating while Overpass is down — it used to be discarded on every
deploy, so the outage protection was reset just as often as the code changed.

Retention has two ceilings, swept hourly rather than only after a job, since an
idle server reclaimed nothing before: 24h of age, and `WEB_OUT_BUDGET_MB` of
total size (default 4096, floor 256) with the oldest sheets going first. What
the sheets are really competing for is the free space the Overpass database
needs to rebuild — that rebuild is a fresh download rather than a diff and
refuses to start below 12GB free, so unbounded retention would not fill the
volume so much as quietly stop the data under the sheets being refreshed. A record whose files the
sweep took is dropped with them, so a stale link 404s instead of failing at the
download.

### Asking twice

An identical request is answered with the sheet already drawn for it rather
than by drawing it again — instantly, instead of one to three minutes of
somebody else's public data services. Identical means the address and every
option that changes the drawing; the typed address is normalised for case,
punctuation and spacing, so `1 Bay Street, Botany` and `1 BAY STREET BOTANY,`
are one request. Two genuinely different spellings of the same address are
still two, because the geocode that would settle it happens inside the pipeline
this is avoiding — and the type-ahead hands back one canonical string, which is
what most repeats are.

A request that matches one still running follows it instead of queueing behind
it, so two people asking at once do not draw the sheet twice.

The page says which it got — `this sheet was drawn 20 minutes ago — reusing
it` — because an instant PDF is otherwise indistinguishable from a stale one,
and offers `generate a fresh one` beside the claim, which posts `fresh: true`
and runs the pipeline regardless. Reuse is checked before the rate limit, since
the 12-an-hour budget exists to protect the upstream services and a sheet that
is already drawn does not touch them; a forced fresh run does spend it.

Nothing is cached beyond the retention window above, so a reused sheet is at
most 24h old.

### Several at once

A dozen sites is an ordinary afternoon, and submitting them one at a time means
coming back every two minutes to start the next. The page used to collect them
with an `ADD` button beside GENERATE; that is gone, to keep the bar to the
address and the one button, and the page runs one address at a time. Running
several at once is still the batch endpoint below.

A batch is nothing but a named list of ordinary jobs. They queue on the same
queue, in the same order, and each goes through the same reuse check, so
a batch of twelve where five were drawn this morning runs seven. Two spellings
of one address inside a batch share a single job, and the hour's budget is
charged for the sheets it will actually draw rather than the rows submitted.

A batch gets no workers of its own. It shares the pool with everyone else, so
one office submitting a dozen holds the site up for the next visitor only for
as long as the pool takes to get through them.

Jobs used to run strictly one at a time, for two reasons. The first was the
promise this tool makes to the free services it is a guest of; that is now
kept by a count per service rather than by the queue (*Many at once*, below).
The second was the graphic template. It was a module-level
global in `src/render/template.ts`, read from forty-five places across the
renderers, and two simultaneous renders would not have failed — the second's
`setTemplate` would have changed the palette out from under the first, and out
would have come a sheet in the wrong house style, silently, and only when two
jobs happened to overlap.

Threading it through forty-five call sites was one answer. `withTemplate()` is
the other: the active template is per-async-context rather than per-process, so
a render keeps its own across every await it makes, however deep, and the
drawing code is untouched. `test/template-isolation.mts` holds both mechanisms
to the same interleaving and requires the old one to leak and the new one not
to — a test that only proves something while it can still see the bug it was
written for.

The DXF export no longer runs through `spawnSync`, which blocked the event loop
for its whole duration: for the seconds it took, the server answered nothing at
all — no progress for the visitor waiting on that sheet, and no response to
anyone else. (`src/cli.ts` still uses it, and should: a one-shot process has
nothing else to serve.)

### Many at once

`WORKERS=n` draws n sheets at once, each in a process of its own
(`src/worker.ts`, forked by the server for one job and gone when it is done),
and the rest wait in order. One is the default, which behaves as the site
always has. A process rather than more of the server's own loop because
composing a sheet and encoding its PNGs is CPU on the main thread — ten jobs
in one loop would take turns with each other and with every page request —
and because a job that crashes or leaks then takes only itself down.

What the workers share is counted in the server, not in each worker
(`src/lib/slots.ts`): a worker asks for a slot over the channel it was forked
with, and a dead worker's slots go back when it exits.

- **Requests to one host** — `UPSTREAM_PER_HOST`, default 16, or
  `UPSTREAM_LIMITS="mapprod3.environment.nsw.gov.au=8,…"` for one host. Every
  outbound request goes through `src/lib/http.ts`, which holds the host's slot
  until the body has been read. This is what keeps the promise the serial queue
  used to: however many sheets are drawing, a service sees at most that many
  requests at once. The local Overpass, and anything else on this machine or
  the Docker network, is ours and not counted.
- **Printing browsers** — `PRINT_SLOTS`, default 2. A sheet's memory peaks in
  Chromium, so it is the number printing at once, not the number of jobs, that
  the machine has to hold.

Printing side by side once cost a sheet half its drawing. A page opened on
Playwright's `networkidle` alone was printed when no request had been in flight
for half a second, which on a busy machine came before Chromium had finished
parsing the sheet's HTML: about one print in a dozen, with four or eight at
once, was a valid PDF with the map up to its zoning and a blank title block.
Memory was not the cause; eight A1 context sheets printing together held
under 3 GB more than the machine at rest, about 350 MB a browser. The pages now
wait for their `load` (`src/render/pdf.ts`), and every PDF is read back
(`src/render/printCheck.ts`): a sheet for its title block and its pictures, a
deck for every page, each with its number and title or its footer, which the
page draws last, and its pictures. A short print is printed once more and then
fails the job, with the PDF moved aside, so a sheet or deck that is served is
whole. `scripts/print-stress.ts` prints sheets side by
side, in processes of their own, and reports what each PDF lacks.

`JOB_TIMEOUT_MS` (default 20 minutes) stops a job that has hung on a service
that never answers, so it cannot hold a worker for good. The queue position and
the wait the page shows count rounds of the pool, and `/status` shows the
workers and any slot something is waiting for.

The shared caches under `out/.cache` are written beside and moved into place,
so one job never reads another's half-written census table.

How many workers a machine takes is measured, not guessed:

```bash
npx tsx scripts/loadtest.ts --workers 10 --levels 5,10,30 --sheet context
```

boots a server of its own on throwaway directories with that many workers,
submits each level's sheets together, each for a different address, follows
every one to the end, and reports how long the lot took, each one's wait and
drawing time, what failed and why, and the machine's CPU and memory peaks
(`out/loadtest/<time>.json`). `--sheet mix` takes the four kinds in turn,
`--base` tests a server already running. The sheets are real and fetch from the
real services, within the per-host slots: run the big levels where the data is
held locally. As a rule of thumb from one sheet of each kind, measured on four
cores: a sheet keeps about a core busy while it composes and holds 1.2–1.8 GB
while it prints.

### Batches

`POST /api/batches` takes `{ addresses: [...], sheet, scale, rotate, template }`
and at most twelve, one hour's worth of the per-IP job budget. All or nothing:
half a batch accepted is worse than none, since there is no way to tell from
the outside which half. `GET /api/batches/<id>` reports a row per address, and
`GET /api/batches/<id>/zip` returns the finished sheets named by address.

Batches live in `out/web/batches.json`, beside the job index rather than inside
it: that file is an array an older container still reads, and a rollback that
met an object there would find no jobs at all.

### Identifying this tool

Being a good guest is also being a recognisable one. The firewall in front of a
government endpoint decides whether to trust a request largely from its
`User-Agent`, and whether that identity resolves to something a human can look
up; an anonymous request — what Node's `fetch` sends by default, a bare `node`
— is what such a firewall blocks. So every outbound request carries one
identity, defined once in `src/lib/http.ts` and attached by `retryFetch` to any
request that does not set its own, naming the tool and linking this repository
with the `+URL` convention:

```
au-site-analysis/1.0 (NSW architectural site-analysis tool; +https://github.com/samiabdulnour/au-site-analysis)
```

The link is the point. A provider who looks it up lands on
[`SECURITY.md`](SECURITY.md), which says what the tool fetches, how lightly (one
address at a time, cached, backed off on 429/503), and how to reach or block the
operator. The running site serves the same record at `/.well-known/security.txt`
(RFC 9116), so the identity holds from both ends — the request points at the
repo, and the site points back at the same policy.

`SITE_ANALYSIS_CONTACT` adds a direct contact to that identity. Set it to an
email or a URL and it is appended to the `User-Agent`, sent as a `From` header,
and listed first in `security.txt`, so a provider has someone to email before
reaching for a block. Like the rest, it lives in `/etc/site-analyst.env`:

```
SITE_ANALYSIS_CONTACT=hi@site-analyst.com
```

Unset, the identity still names the tool and links the repo — only the direct
contact is missing, and `security.txt` keeps its GitHub advisory and issues
links regardless.

### Status view

`/status` is the operator's window onto what the server has been doing: version
and uptime, whether the local Overpass is actually serving, queue depth, how
much of the output budget the sheets are using and how much room is left on the
volume underneath — and the last 24 hours of jobs with their address, options,
door, duration, size, and, for the ones that failed, the reason.

`/api/version` stays the public window and says only whether the thing is up.
This one names addresses people searched for and why their sheets failed, so it
answers the operator code and nothing else: no session and an ordinary session
both get `403 Operator access only`, and the link to it appears on the page only
once that code has been given. The page itself is served to anyone — it holds
nothing — and says to sign in with the operator code.

It refreshes every ten seconds. A failing job is the thing it exists for, so
the reason sits under the address in red rather than behind a click; the
running job is the yellow row; and `volume free` is the number to look at first
when sheets start failing for no reason the log explains, because the Overpass
database shares that disk.

### Whether the deployer is alive

It once was not, for six days, and nothing said so. An expired credential made
`git fetch` fail on the deployer's first command; `set -euo pipefail` ended the
pass there, so `ensure-domain.sh` and `ensure-overpass.sh` never ran either, and
`/api/version` went on serving the `domain` and `osmSetup` lines that earlier
passes had left behind. From outside the host it looked like a healthy server
that simply had no new commits. The only record was a log on a machine nobody
had logged into for a fortnight.

So `deploy/update.sh` now reports itself, from a trap rather than a line at the
end — `set -e` exits from wherever the failure is, and where it got to is the
thing worth knowing:

```
deployed a34daa6c1 2026-09-13T02:50:03Z     # the good case
up-to-date a34daa6c1 2026-09-13T02:55:01Z   # nothing new
deferred 3/6 2026-09-13T03:00:01Z           # a sheet is generating
unhealthy a34daa6c1 2026-09-13T02:52:10Z    # built and ran, never answered
FAILED fetch rc=128 2026-09-13T02:50:01Z    # the six-day case
```

It lands in `/var/lib/site-analyst/deploy.status` and is published at
`GET /api/version` as `deploy`, alongside the age in seconds. Public, like the
rest of that endpoint and deliberately so: being unable to see this from off
the host was the whole failure, and it carries nothing but a sha that endpoint
already publishes and a stage name.

The age is half of it. `up-to-date` from a deployer that stopped running last
week reads exactly like `up-to-date` from one that ran a minute ago, so
`/status` shows the age beside the text and marks the row red when it is a
`FAILED`, or when nothing has been written for fifteen minutes — three missed
passes of a five-minute cron, by which point it has stopped rather than merely
not run yet.

### When the deployer itself changes

A deploy replaces `deploy/update.sh` while it is running, and the shell carries
on with the copy it opened. The pass that brought the `MIRROR` setting therefore
started the container without it and reported `deployed`; every pass after found
nothing new, so the layer copier was merged, deployed and off. Now a pass that
finds its own script changed by the reset hands over to the new one, which
finishes the deploy. It hands over once, and the new one does not wait again for
a quiet moment.

### The public door

A visitor arriving from a search result used to be shown a password field and
nothing else. The landing now says what the tool is before it asks for a code —
what it draws, from what, and what comes out — with `/about` a click away. The
operator sees the same page; there is only one now.

`robots.txt` and `sitemap.xml` are generated per request rather than kept as
files, so they follow the domain the app is actually served on instead of
naming one that `SITE_DOMAIN` could disagree with. `/api/` and `/status`
are disallowed: not secrets — the code is what grants anything — but nothing
that belongs in a search result.

A shared link previews with `og.jpg`, a 1200×630 card drawn from
`web/og-card.html`. A whole A1 sheet scaled to that width is a grey field of
unreadable lines, so the card crops one to about the size it is read at and
puts the name under it. `og:url`, `og:image` and the canonical link have to be
absolute, and a scraper resolves them without ever seeing the request, so the
pages write `%ORIGIN%` and the server fills it in from the host it was asked
for.

### Zones, neighbours, sun and wind on the site sheet

The site sheet no longer writes the neighbours' zone on the map. Each zone is
a hatch in its family's ink (the active template's palette) with a fine
outline, so the aerial stays visible under it; the pattern is the
category's texture (lines where it has none) and its strength the category's,
and the legend names each zone once. A theme can also tint each zone in its
category's fill under the hatch (`zoneTint`, the tint's opacity), multiplied
into the photograph so the roofs and trees still show through it. Nothing is
drawn over the site.

Each neighbouring building carries two short lines: its street number(s) and
its storeys — `26` over `3ST` (a run of numbers on one building reads
`32–34`). Storeys are Overture's count, or its measured height at 3.1 m a
storey, or OpenStreetMap's `building:levels` where Overture has neither; with
no height anywhere the building keeps its number and no storey line. Street
names are plain bold text along the road, without the white arrow band, slid
along it clear of the labels already set. The numbers and street names are white, and every word on the map and in the
legend is set in Arial Narrow (Liberation Sans Narrow on the server).

Every word on the map is one size, which a theme can scale as a whole
(`textScale`; Heron sets it a fifth larger). Potential views are a telescope just
outside the site edge, aimed along the bearing, with what it found — the
distance and "TERRAIN CLEAR" — written under it, along its line, in the site
pen's lettering. The site itself — boundary, corners,
dimensions and levels — is in Heron's one colour, and the sun, winds and views are drawn
in grey, so the site reads first and the analysis quietly round it.

The sun, the winds and the noise are drawn in one hand, in open white-filled
marks (in Heron the sun, the winds and the noise in grey): a sun drawn as an open jagged crown
of twelve teeth round a plain circle, four of them short, broad flames — at the summer and winter sunrise and sunset, on a solid
summer arc and a dashed winter arc, each arc marked with a dot and the time at
every solar hour; the prevailing winds as three widening arrows blowing in
toward the site, stopping short of a sun from the same quarter. Noise — the
busy roads and the railway — is drawn like the wind but in blue, white in a
blue pen, beside the source on the site's side: one continuous band, swaying
gently and swelling a little along its length. A view's distance and "TERRAIN CLEAR" are set in two rows. The
sun, wind and view lettering is set heavy. Contours are green; the cadastre
and the neighbours' building outlines are white over the aerial.

### Trees, parking bays and views on the site sheet

Three things the site sheet draws that the data has to be coaxed into:

- **Trees at canopy size.** Every tree is drawn as its canopy at ground scale
  rather than a fixed dot. The size is the recorded one where a council
  publishes its inventory under an open licence (City of Sydney: 49,640 trees
  with height and spread, CC BY 4.0), estimated from height or trunk where OSM
  tags one, and a nominal 6 m otherwise — drawn dashed, so the sheet never
  claims a measurement it does not have. Adding a council is one entry in
  `TREE_SOURCES` in `src/fetch/trees.ts`; an inventory with no licence
  statement does not qualify, however good it is.
- **Kerbside bays.** OSM tags parking on the road way; the cadastre says where
  the kerb is (the road reserve is the gap between the lot boundaries either
  side, less a verge). Bays are set out along that kerb at AS/NZS 2890.5
  sizes — 6.0 m parallel, 2.6 m at 90°, 3.7 m along the kerb at 45° — one
  quad per bay, none where a driveway crosses, with the count in the legend.
  Off-street car parks and individually mapped bays are drawn as OSM has
  them. The count is kerb length divided by bay length, not a survey.
- **Potential views.** The nearest skyline, the water within reach and the
  park next door are the candidates; each sight line is tested against NSW's
  5 m elevation surface from just under the site's LEP height limit, and a
  cone is drawn at the site edge, as the office draws them, only where the
  ground leaves the line clear. Buildings and trees in between are not open
  data, so the legend says: ground only.

- **Services, where the licence allows.** The pipes, pits, poles and lines
  next to the site come from publishers that release them under an open
  licence, and nowhere else: City of Sydney's stormwater pipes (with their
  diameter), drainage pits (with their invert level) and light poles (CC BY
  4.0, inside the LGA), Geoscience Australia's high-voltage lines and
  substations (CC BY 4.0, everywhere), and what OpenStreetMap maps (ODbL):
  overhead lines, cables, pipelines, substations and transformers, street
  cabinets and manholes. Adding a publisher is one entry in
  `SERVICE_SOURCES` in `src/fetch/services.ts`. A public layer with no licence
  statement does not qualify, nor one whose terms contradict its label: that
  leaves out Parramatta's, Canterbury-Bankstown's and Bayside's stormwater,
  Essential Energy's network and Before You Dig's Look Up and Live layers.
  Endeavour Energy's portal (ODbL on the datasets, use-only terms on the
  portal) is wired in as a trial, off unless asked for with
  `SERVICES_TRIAL=endeavour` or `--trial-services endeavour`: its cables
  (11 kV labelled), poles, pillars and substations with today's spare kVA,
  every row of the legend marked TRIAL until Endeavour confirms the ODbL in
  writing. Water and sewer mains, gas, electrical cables and telecom pits are
  not open anywhere; every site sheet says, under its legend, that what it
  draws is open data only and no substitute for a Before You Dig enquiry. The
  colours are AS 5488.1's for marking buried services: electricity orange
  (underground dashed, overhead solid, high voltage heavier in a deeper
  orange), water blue, stormwater green, sewer cream (darkened to read on
  paper), gas yellow, communications black. The CAD export carries the
  services on `SA_SERVICES-<KIND>` layers in the same colours.
- **The trees by the site, with their data.** The trees within 15 m of the
  boundary are numbered T1, T2… nearest first (sixteen at most) and listed in
  the legend with what their source recorded — species, height, canopy and
  trunk — and, where a trunk diameter is recorded, their tree protection zone
  is drawn dashed: AS 4970-2009's 12 × DBH, between 2 and 15 m.

The licences' attributions are folded by holder ("Trees, contours, drainage
and light poles © City of Sydney, CC BY 4.0") and printed under the date, or
at the foot of the legend when they run longer than a line.

Where a council publishes finer contours under an open licence (City of
Sydney: 1 m, from a 2020 aerial survey), they replace the state's 2 m contours
when they cover the whole sheet, and the legend names the source. Same
registry pattern: `CONTOUR_SOURCES` in `src/fetch/siteData.ts`.

### Local OpenStreetMap (recommended for production)

The public Overpass network is frequently unavailable, which costs the site
sheet its trees, driveways, parking zones and street furniture. Run a local
Overpass seeded with the New South Wales extract instead.

On a server running the auto-deployer this installs itself: every pass runs
`deploy/ensure-overpass.sh`, which launches the Overpass container if it is
missing (a 300 MB download, then about twenty minutes building the database
inside the container), keeps it running, and — once it actually answers queries —
writes `OVERPASS_LOCAL` into `/etc/site-analyst.env` and redeploys the app.
Progress is in `/var/log/site-analyst-overpass.log`; `GET /api/version`
reports `"osm": "local"` when the switch has happened, and `osmSetup` says
which extract is serving and how old it is (`serving age=2d extract=nsw`).

Anywhere else, run it by hand:

```bash
bash deploy/setup-overpass.sh
```

**Which extract.** The whole State, from `deploy/osm-extract.sh`: the
openstreetmap.fr extract, and Geofabrik's when that one does not answer. The
build is held to 3 GB of memory by flushing to disk four times as often as
the image does by default (`OVERPASS_FLUSH_SIZE=4`; left at 16, the same
build was killed at 3 GB within a minute; at 4 it peaked at 1.4 GB), and
the database takes 5 GB of disk. A host with less than 3.5 GB of memory
(`OVERPASS_NSW_MIN_MB`) keeps to Greater Sydney (BBBike's extract, 54 MB),
as does one whose whole-State build was killed for memory all the same;
`osmSetup` then says `extract=sydney`, and addresses outside Sydney are
drawn from the public mirrors. `REGION_URL` names another extract.

Built here from the real scripts, it answered the same counts of streets,
buildings, trees and bus stops as a public mirror at eight windows of eight:
Campsie, Broken Hill, Byron Bay, Queanbeyan, Canberra, and across the border
at Albury–Wodonga, Tweed Heads–Coolangatta and Moama–Echuca. The extract
reaches a few kilometres over the border and no further (south of Wodonga it
held 3,083 of 3,922), and the coverage the app is told is a box round the
State, which also takes in country in Victoria and Queensland the extract
does not hold. The sites drawn are in NSW.

A server that was serving Greater Sydney changes over by itself: at the next
rebuild hour `ensure-overpass.sh` sees the database is not the extract wanted
and rebuilds it, without waiting out the week.

**Keeping it accurate.** The extract carries no diff stream, so
`ensure-overpass.sh` rebuilds the database from a fresh download every
`OVERPASS_REFRESH_DAYS` (default 7) at `OVERPASS_REFRESH_HOUR_UTC` (default
16:00 UTC ≈ 02:00–03:00 Sydney). The new extract is downloaded first, and
the old database is stopped only once the file is whole: a publisher that is
down that night costs nothing, and the rebuild is tried again the next
night. The build then takes the local database offline for about twenty
minutes; queries fall back to the public mirrors meanwhile, so sheets keep
generating. The OSM disk cache also drops from 30 days to 6 hours whenever
`OVERPASS_LOCAL` is set, so a cached answer cannot outlive the database it
came from.

Both containers share the `site-net` docker network, so the app resolves
Overpass by container name (`http://overpass-nsw/api/interpreter`); a port
published on the host loopback would not be reachable from the app container.
`OVERPASS_LOCAL` is tried first for every OSM query; the public mirrors and
the 30-day disk cache remain as fallbacks, so nothing breaks while the local
database is still building — or if it is never installed at all.

Needs ~12GB free disk; the setup script refuses to start below that.

### Local routing (Valhalla)

The walking catchments and the journeys (by car, bicycle and on foot) came
from the public Valhalla server, one machine shared by everyone. The server
now builds its own from the same NSW extract, the same way the Overpass is
built: every deployer pass runs `deploy/ensure-valhalla.sh`, which launches
`deploy/setup-valhalla.sh` if the container `valhalla-nsw` is missing, and,
once a ten-minute walk from Campsie station comes back as a polygon, writes
`VALHALLA_LOCAL=http://valhalla-nsw:8002` into `/etc/site-analyst.env` and
redeploys the app. `GET /api/version` says where it stands under `routing`
(`mode` is `local` or `public`; `setup` is the install's own line, `serving
age=0d` when it answers), and the status page has a `routing` row.

The build takes three minutes on four cores and 2.5 GB of memory at its
peak; serving takes 200 MB. On disk it is 3.8 GB, most of it the elevation
tiles for the State (2.8 GB, downloaded once and kept). A host with less
than 3.5 GB of memory or 8 GB of free disk is not built on, and `setup` says
so (`setup-blocked:needs-4G-ram`). The build starts only when 3 GB of memory
is free at that moment, so that it waits rather than a drawing being killed
for it (`setup-blocked:needs-3G-free-ram`, tried again within the hour).

It is built to answer as the public server does, which takes three things
beyond the roads themselves:

| Built with | Without it |
| --- | --- |
| Elevation (`build_elevation`) | A walk is as quick uphill as down: Newcastle's ten minutes were 116 ha where the public server draws 100 |
| The country's rules (`build_admins`) | No side of the road, no local access rules |
| Default speed limits (`use_default_speeds_config`, OpenStreetMapSpeeds) | Every road without a signed limit is driven too fast: Campsie to Parramatta in 17 minutes, where the public server says 27 |

Built that way, ten-minute catchments were the public server's to a tenth of
a hectare at five of six places tried (Campsie, Parramatta, Wollongong,
Broken Hill, Byron Bay; Newcastle 99.4 ha against 100.1), and the same at
six border towns on both sides of the border. Driving, Campsie to
Parramatta was 25 minutes against 27 and Sydney to Newcastle 138 against
139: the public server's extract is of another day.

**What the app believes** (`src/fetch/isochrones.ts`). The local Valhalla is
asked first, once, and only when every point of the request is inside
`VALHALLA_LOCAL_BBOX` (south,west,north,east; NSW's box unless set). Outside
its tiles it does not refuse: asked about Melbourne it answers a catchment of
two hectares. So a catchment smaller than half a hectare for each minute
walked is not believed while the public server has one; if the public server
has none, the small one is drawn rather than nothing. A local Valhalla that
is down, rebuilding or refusing costs one try, and the public server is
asked as it always was.

**Keeping it accurate.** The tiles are rebuilt from a fresh extract every
`VALHALLA_REFRESH_DAYS` (default 7) at `VALHALLA_REFRESH_HOUR_UTC` (default
17:00 UTC, an hour after the Overpass). The extract is downloaded before the
old tiles are touched, as for the Overpass.

### Local copies of the map layers

Nearly everything else on a sheet comes from ArcGIS map layers: the lots, the
properties and addresses, roads, water, contours, every planning control, the
heritage registers. Each is a question to somebody else's server while a
person waits, and when the planning portal has a bad hour the sheets have one
too. With `MIRROR` set the server keeps its own copy of each layer and
fetches it again on a schedule (`src/mirror/`).

**What is copied.** The layers named in `src/mirror/layers.json` (what a run
of every sheet type asked for), and every layer a drawing has asked for since:
each query notes its layer in `out/.mirror/seen.ndjson`, so a layer the app
starts reading tomorrow is copied tomorrow. A layer is copied whole, in
object-id order, a page at a time, into one SQLite file under
`out/.mirror/layers` on the output volume, with every field, the shapes as the
service gave them, and a spatial index. A copy that is stopped (a deploy, a
bad hour at the service) picks up where it was. A copy whose count does not
come out at the service's own is thrown away, not used.

**When.**

| | |
|---|---|
| a layer with no copy | now, whatever the hour, the smallest first |
| planning layers (`mapprod3`) | again every 7 days (`MIRROR_REFRESH_PLANNING_DAYS`) |
| the contours | again every 180 days (`MIRROR_REFRESH_TERRAIN_DAYS`): the largest layer, and the ground does not move |
| everything else | again every 30 days (`MIRROR_REFRESH_DAYS`) |
| refreshes | only between 8 pm and 6 am Sydney time |
| a source that publishes its last edit, unchanged | looked at, not fetched |
| a layer that failed | after 30 minutes, then 2 hours, 8, and so on up to 3 days; after 30 minutes again whenever the try got further than the one before |
| a service called down (its breaker open for the drawings, or `UPSTREAM_DOWN`) | not asked; the layer's copy stops where it is and is picked up 10 minutes on, with no failure counted, and the host's other services are copied meanwhile |

One layer is copied at a time on each service, one request in flight, a
quarter of a second between pages, through the same per-host count the
drawings share (`src/lib/slots.ts`). Nothing the copier meets is told to the
drawings' breakers: a page too heavy for a service, which it asks for again
in smaller pages, is not the service down, and an answer to the copier is not
the service back. Copying stops while the disk has less
than `MIRROR_MIN_FREE_GB` (default 25) free, and a refresh builds the new file
beside the old one and swaps them in one rename, so a drawing reads all of the
old copy or all of the new.

**A feature the service cannot send.** The planning service keeps some layers a
council area to a feature: Coffs Harbour's watercourses are one of some hundred
thousand points, and asked for whole, alone, it answers 500 every time. That one
feature stopped its layer copying at all, and two more layers the same way. The
copier now asks for such a feature with its line let go by a tenth of a metre
(`maxAllowableOffset` 0.000001°), then by a metre, and only then gives up on
the layer; it never leaves a feature out. Which features were so kept, and by
how much, is in the copy (`coarse` in its `meta`) and counted per layer in
`/api/status`.

**Which layer is failing** is in `GET /api/version` (`mirror.failingLayers`) and
on `/status`: its name, the service's error, how far the copy got and when it is
tried again. The count alone used to be all that was public, and the rest was in
the log of a host with no shell.

**What a drawing is made from** is the setting:

| `MIRROR` | |
|---|---|
| unset, `off` | the services, as before; nothing is copied |
| `copy` | the services; the layers are copied |
| `verify` | the services; and each answer the copy would have given is held against the service's, with the differences written to `out/.mirror/verify.ndjson`. When the service fails and the answer kept for the request stands in, that is counted as the service failing, not compared. What the auto-deployer sets. |
| `read` | the copies, where one exists, is not too old (twice its refresh interval, and `MIRROR_MAX_AGE_DAYS`, default 60, at least; and no older than its layer allows a copy, below: 21 days for the planning controls, 45 for the cadastre) and can answer the question; the service otherwise. If the service then fails, an older copy answers after all, or the answer kept for the request if that is newer, said as a copy with its date. |

A copy answers the five questions `src/lib/arcgis.ts` asks (what touches this
rectangle, what holds this point, what holds any of these points, what matches
this clause, how many match it) and declines the rest, which go to the
service: a clause outside the small grammar it reads (`src/mirror/where.ts`),
a point asked of a layer of lines, a field the layer does not have. Whether
the service compares text with or without regard to case is asked of the
service when the layer is copied, and the copy compares the same way. A
clause without a place comes back in object-id order, where a service
promises no order: the same features, but when more match than were asked
for (the geocoder caps its searches) not necessarily the same ones.

**Buildings.** Overture's footprints are files in a bucket in Oregon, not a
map layer, and a sheet reads its window from the footers of a few hundred of
them: eight seconds on a good day, nothing on the day a release is withdrawn.
`src/py/overture_copy.py` writes every building of the newest release in the
state's box into one sorted file under `out/.mirror/overture`
(`buildings-<release>.parquet`, with `buildings.json` saying which release
and box), and does nothing when it already has that release. The copier runs
it at start and once a night. With `MIRROR=read`, `overture_buildings.py`
reads a window from that file (the same rows, in a fiftieth of a second) and
from the bucket when the file has no answer.

**Seeing it.** `GET /api/version` has `mirror`: how many layers, how many
copied, what is being copied now, and how many comparisons came out the same.
`GET /api/status` (operator) adds every layer and each difference found.
The deployer runs the server in `read` (`deploy/update.sh`): it ran in
`verify` first, the 104 layers were copied whole and the comparisons made
over real drawings came out the same, twelve of twelve. `MIRROR=verify` in
`/etc/site-analyst.env` goes back to drawing from the services and comparing.

**What is not copied.** OpenStreetMap has its own local database (above).
Google's photorealistic tiles and Street View (their
terms forbid keeping them), the aerial imagery (the state at 10 cm is
terabytes; it is fetched per sheet), the live feeds (the Online DA register,
TfNSW timetables), and the handful of lookups that do not go through
`src/lib/arcgis.ts` (ABS boundaries, land values, native title). `MIRROR_REGION`
(`minx,miny,maxx,maxy` in degrees) copies one box only, for a small disk or
for trying this on a laptop:

```bash
MIRROR=verify MIRROR_REGION=151.04,-33.97,151.17,-33.85 npm run serve
```

### Loriini reads the copies

Loriini draws these sheets' styles into Archicad, and reads the same public
services to do it. It asks here first: what this server holds, it lends
(`src/dataApi.ts`), and what it does not hold Loriini asks of the service
itself, from its own address, as before. This server never goes to a public
service on Loriini's behalf.

| | |
|---|---|
| `GET /api/data` | what there is: every layer copied and within the age a drawing reads it at, with its date; whether there is a local Overpass, a local Valhalla, a copy of Overture's buildings; the limits |
| `POST /api/data/layer` | `{"layer", "query"}`: one of the five questions a copy answers (`src/mirror/read.ts`), answered as it answers the drawings, in longitude and latitude, with `asOf` |
| `POST /api/data/overpass` | `data=<Overpass QL>`: the local Overpass's answer as it gave it, for a box inside its extract and no more than 0.25° across; `[timeout:]` held to 180 s |
| `GET /api/data/isochrone?json=` | one place, walking, cycling or driving, up to four contours of up to an hour: the local Valhalla's answer, where it holds the place |
| `GET /api/data/buildings?west=&south=&east=&north=` | Overture's buildings from the copy, never the bucket, for a box no more than 0.05° across |

**Who.** A Loriini holding a lease from its licence service, in force,
sent as `Authorization: Loriini-Lease <lease>` (`src/lib/loriiniLease.ts`).
The lease is checked as Loriini checks it: the vendor's Ed25519 signature,
the format, the grant, its days, give or take one. The licence service is
not asked; a lease is its word already. A licence may ask 1200 times in ten
minutes and six at once (`LORIINI_DATA_PER_TEN_MINUTES`,
`LORIINI_DATA_IN_FLIGHT`), and is told 429 with `Retry-After` past either.
Each request is logged by the licence's number and the endpoint, never the
computer.

**What it is told.** 200 is the answer. 404 with `declined` says this
server cannot answer that one, and Loriini asks the service: no copy, or one
past its age; a question the copy cannot read; more than 20,000 features; a
place outside what is held here; a box wider than is lent; an answer the
local Overpass gave up on part-way. 503 says the local service is not here
or did not answer, and Loriini stops asking this server for the rest of its
run. 400 is a request that is not one, 401 a lease not in force.

**A layer with no copy yet** is noted in `out/.mirror/seen.ndjson`, as the
drawings' own layers are, and the copier takes it up: the decline says
`noted, to be copied`. Only a layer's address (`https://…/MapServer/<n>` or
`…/FeatureServer/<n>`, nothing after the number, no port, query or
credentials) on a host `layers.json` already copies from. Anything else is
declined and not noted, so no lease can have this server copy another
server.

### Domain

`site-analyst.com` is served by Caddy on the host, which terminates TLS and
proxies to the app on `127.0.0.1:3100`. Two DNS records at the registrar point
the name here — an `A` record for `@` and one for `www`, both the server's IPv4
address — and `deploy/ensure-domain.sh` adds the Caddy site block on the next
deploy pass. Caddy asks Let's Encrypt for the certificate on the first request
for the name, so DNS has to resolve here and port 80 has to be reachable
before that can succeed. `www` redirects to the bare domain.

The script only ever appends, so whatever served the host before keeps
working, and it is a no-op once the Caddyfile names the domain. There is no
shell access to the host from where it is written, so it validates the edited
config before reloading and restores the backup if either step fails; the
outcome shows up as `"domain"` in `GET /api/version`. Set `SITE_DOMAIN` in
`/etc/site-analyst.env` to use a different name.

### Moving to another server

`deploy/bootstrap.sh` stands the site up on a fresh Ubuntu or Debian machine
and brings the old one's state across. `install-autodeploy.sh` cannot: it
reads the secrets out of a container that is already running. Three steps, on
the new server as root, each safe to run twice:

```bash
curl -fsSL -o bootstrap.sh https://raw.githubusercontent.com/samiabdulnour/au-site-analysis/main/deploy/bootstrap.sh
```

```bash
OLD_HOST=root@<old-ip> bash bootstrap.sh
```

```bash
OLD_HOST=root@<old-ip> bash bootstrap.sh cutover
```

```bash
bash bootstrap.sh finish
```

The first installs Docker, Caddy and the auto-deployer, copies
`/etc/site-analyst.env` and the `out/` volume (sheets, job index, accounts,
the session key, the OSM cache), builds the app, and prints an
`https://<ip>.sslip.io` address to try it at while the old server still
serves the domain. `cutover` stops the old app and its deployer, copies the
volume again so a sign-up made in between is not lost, and restarts on that
copy; the two A records are then changed by hand at the registrar. `finish`,
once DNS has moved, has Caddy fetch the certificate and checks the domain
answers from the new machine. Between `cutover` and DNS spreading (the
records are cached for 30 minutes) some visitors still reach the stopped
server, so it is a quiet-hour job. Going back is two commands on the old
server, written at the top of the script.

The new server has to be let into the old one for the copy: a root password
there, or `ssh -A` on the way in so your own key is offered. The local
Overpass is not copied; `ensure-overpass.sh` builds a new one, and
`OVERPASS_LOCAL` is left out of the copied secrets until it answers.

### Public deployment (Docker)

```bash
docker build -t site-analyst .
docker run -p 3000:3000 -e ACCESS_CODE=… -e TFNSW_API_KEY=… site-analyst
```

The image bundles Chromium and fonts; `examples/` and `.env` are excluded
from the build context (`.dockerignore`) so the private reference sheets
never leave the repo. Works as-is on Fly.io, Railway, Render or any VPS —
put it behind HTTPS (the session cookie is marked Secure when the
`x-forwarded-proto: https` header is present).

Output lands in `out/<address-slug>/`:

- `data/` — everything fetched (GeoJSON bundle + aerial tiles), kept for
  reproducibility and debugging
- `sheet.html` — the composed sheet (open in a browser to inspect)
- `CONTEXT_ANALYSIS.pdf` — A1 landscape sheet
- `CONTEXT_ANALYSIS_CAD.zip` — CAD package for ArchiCAD: `CONTEXT_ANALYSIS.dxf`
  in real-world meters on the MGA2020 grid, one layer per data class, every
  name prefixed `SA_` so the tool's layers are obvious in a merged project
  file (SA_SITE, SA_CADASTRE, SA_ZONE-*, SA_INST-*, SA_HERITAGE, SA_ROADS,
  SA_ROAD-NAMES, SA_RAIL-*, SA_BUS-*, SA_ISOCHRONE-*, SA_LABELS-POI,
  SA_AERIAL), plus georeferenced aerial JPEGs
  with `.jgw` world files and an import README. A true `.dwg` is added
  automatically when the free ODA File Converter is installed on the host
  (download from opendesign.com, then it is found on PATH or via
  `ODA_CONVERTER=/path/to/ODAFileConverter`); ArchiCAD imports the DXF
  natively either way.

Every drawing also exports in an open, editable format:

- **Context analysis** and **site analysis** — `*_CAD.zip` containing a DXF in
  real-world meters on the MGA2020 grid, one `SA_`-prefixed layer per data
  class, plus a true `.dwg` when the ODA File Converter is installed. Site geometry is written at
  true ground scale, so it drops straight under a survey.
- **Feasibility** — `FEASIBILITY.csv` (section, item, controls,
  proposed, compliance) and `FEASIBILITY.json`, the table with the numbers
  behind it: every tier's setbacks and areas, the floor-by-floor floor area,
  the mix, the parking and the affordable-housing scenario.
- **Development summary** — `.csv` (opens in Excel, pastes into a Word or
  InDesign table) and `.json` for anything reading the controls
  programmatically. A table is data, not geometry, so DXF would only produce
  loose text entities.

### Graphic templates

A template is the sheet's appearance — typeface, text scale, line and fill
colours and the land-use palette. Content is identical between templates; only
the look changes. They live in `src/render/template.ts`, so a new house style is
a data change.

Templates are the context sheet's. The site analysis has its own themes (see
Site analysis themes below). The feasibility and the site report take the same four
names and are drawn in that style's palette (see *The decks' styles* below);
the development summary has none and is always drawn in the default template.

There are four: Flamingo, the default, Kingfisher, Heron and Canary.

**Flamingo** (`flamingo`) sits on plain paper. Four tints, each a family —
peach for the residential zones, sand for the centres, teal for open space and
the institutions, blue for water, grey for the rest — with the categories
inside a family told apart by tone and by texture (dots, hatch, cross-hatch,
drawn as real lines so they print crisply) rather than by another colour. The
residential tiers step from a bare blush (R2) through peach (R3) to a deeper
salmon with hatch (R4). The site is the one accent, coral. Every building
footprint (Overture, OpenStreetMap as the fallback) is filled white with a
hairline of its ground's family ink, so a block reads as white figures on a
tint and not as more of the white street; the streets are white strips over
the tints, the road reserve scaled from the function hierarchy, named in a
narrow light cucumber green (Arial Narrow where it is installed, Liberation Sans Narrow
on the server); the parks' number discs share that green and the institutions'
discs take the sand family's light brown. The stops and stations are solid roundels with a white
letter, the bus routes a faint dotted line, the railway a red dotted line, and
the walking catchments green dotted lines with "5 MIN" and "10 MIN" written
along them, twice per ring, on clear straight stretches. Where the sheet holds
more than one train station they are numbered T1, T2… nearest the site first
(light rail L1, L2…), on the map and in the key, in every template. A bus or
light rail stop that would overlap a station or another stop is left off, so
a pair of stops either side of a road reads as one roundel.

**Kingfisher** (`kingfisher`) is Flamingo in the palette of a masterplan
reference, sampled from it: every zone a pale ground with its buildings filled
in the family's strong colour (`footprints: 'colour'`). The residential zones
take the warm colours — yellow ground with orange buildings for R2, pink for
R3, cyan for R4, peach for mixed use — and green is kept for green space alone,
open space the deep mint with black dots. The local and commercial centres and
retail are the blue family, told apart by texture, the institutions lavender,
industry grey on stone; water the bright cyan, heritage purple, the railway
orange. The site is a red terracotta (`#c8553a`), drawn as its site sheet
draws it (`siteMark` on the template; 2026-12, in the site sheet's fine lines):
the lot in the palest tint of the red, on white so the zone under it does not
muddy it, inside a fine 0.6 mm dash-dot line of the red and a white contour
that lifts it off the tints round it; what stands on the lot white, finely
hatched in the red inside a fine line of it (`figure: 'hatch'`), where it was
filled in the full red. The zone grounds on paper are a bitmap of dots
(`groundDots` on the template, `src/render/dither.ts`, 2026-12, after its site
sheet's climate): an ordered (Bayer) dither on a 0.7 mm grid square to the page
(0.45 mm in the report), each dot in the family's strong colour, as dense as
makes it about as dark on the whole as the pale tint it replaces (a quarter to
three fifths of the cells), on white so an institution's ground over its zone
does not let the zone's dots show through. The line and cross textures stay over
the dots; the dot texture (open space's black dots) is dropped, as dots over
dots only muddy; water stays a flat fill. Each dot is a zero-length line with a
round cap, so the PDF prints one short line per dot, not a picture (the
Parramatta sheet's PDF is 5.0 MB dotted, 5.9 MB flat). The report's planning
page lays its zones the same way (`categoryFill` with a cell); a chart's bar of a
dotted ground is a flat tone of the dots' ink, and the feasibility deck, whose plans
are skewed into its axonometric, keeps its tints. It was the reference's
pale salmon at 0.55 in a dashed line, which the decks keep as `site`. The legend swatch shows a few buildings on
their ground. The other colours are exactly those the reference prints. Streets, numbered
places and the dotted lines are Flamingo's, but the street names and the institutions' number discs
are the reference's peach, the parks' discs a light leaf green, and the lots
and every building are drawn in a heavy white line. The lots lie under the
buildings, as part of the ground they stand on, so a lot line never cuts
across a building's fill.

**Heron** (`heron`) is the office sheet the restyle began from: the aerial,
in greyscale (`aerialTone: 'grey'`), with the lots and every building as heavy
white lines over it (`lots: 'white'`, `footprints: 'outline'`) and all its
text in white Arial Narrow (institutions' number discs a reddish brown, parks' green, `discInk` and `discParkInk`), under a light
white veil with the tints at full strength over it (the palette
sampled from that sheet's legend — tan mixed use and centres, peach
residential, mint open space, the institutions in outlined slate blues), no
building footprints and no white street strips, every street named in plain
bold black straight on the photo (no arrow bands or outline;
`streetLabels: 'band'` brings the bands back), and the walking
catchments as continuous green lines at reduced opacity with solid green walker discs. From Flamingo it
takes the solid stop roundels, the red dotted railway and the numbered
places with their key, the discs in black.

**Canary** (`canary`, formerly Conure) is Heron with the zoning in exactly
the NSW ePlanning Land Zoning colours (`zoning: 'lep'`): each zone code in its
statutory fill, keyed by code and name (R2 LOW DENSITY RESIDENTIAL, E1 LOCAL
CENTRE, SP2 INFRASTRUCTURE…), with no institution or railway tints laid over
it and heritage in the ePlanning item tan. The numbered places are black discs, and
the walking catchments plain black lines with their time and distance written
along them ("5 MIN · 400M", `isochrone: 'labelled'`) instead of walker
medallions. The aerial, lines and lettering are Heron's.

The retired ids still resolve: `flamingo-white` to Flamingo, `flamingo-2` to
Kingfisher, `conure` to Canary, and
`flamingo-aerial`, `redfern-white` and `redfern-aerial`, like any unknown id,
to the default.

Common to all: the only words on the map are the street names. Every
institution and park carries a number instead, a solid disc with the number
knocked out, and the legend carries the key: the institutions in the legend's
category order, then the open spaces, then the stations under their roundel
letter. The key has only the column the legend leaves it, so past twenty-four
entries its rows tighten, and when a wide window would still overrun it the
places nearest the site are kept and the rest go, from the map as well as the
key. The aerial tiles are fetched whatever the template; the CAD export
carries them on its own layer.

What differs between templates beyond colour is declared on the template:
`ground` (`paper` or `aerial`, with `veil` and `tintScale` for the aerial), `footprints`
(`white`, `colour`, `outline` or `none`), `lots` (`faint` or `white`), `streets` (`white` or `none`), `streetLabels`
(`plain` or `band`),
`isochrone` (`band`, `line`, `dotted` or `walkers`), `roundel` (`ring` or `solid`), `busLine`
(`dashed` or `dotted`), `railLine` (`sleepers` or `dotted`), `streetFont`
and `streetInk`, and each category's `texture`, `textureColor` and `figure`
(the hairline ink of a white footprint). The CLI takes `--template`; the web
picker has a STYLE row and the job request carries `template`, an unknown one
falling back to the default. The office style that sat beside these left with
the office door, and took the elaborate compass rose with it — that was the
only thing the `symbols` field ever selected between, so it went too.

### Site analysis themes

The site sheet does not take the context templates. It has themes of its own,
listed in `SITE_THEMES` in `src/render/template.ts`; each names the template
it draws on for what it does not set itself (the typeface and the zones'
palette), and the sheet sets the rest — its `look` (`SiteLook`): the face, the
veil and the aerial's tone, the site's pen and dash, how the zones, heritage,
neighbours, streets, suns, winds, noise, views and kerbside parking are drawn,
and in which inks. There are four, on the aerial or on paper:

**Heron** (`heron`, the default) — a conventional black-and-white drawing
over the aerial, with one colour (2026-11; the feasibility and the site report go
the same way, see Heron mono below):
- **The photograph** is grey all over, the lot's own too (`aerial: 'mono'`,
  by the same saturation blend as the context sheet), and a white veil
  (`veil: 0.74`) lifts everything round the lot, so black lines read on it.
- **The lines are black**, not white: the cadastre, the outline of each
  numbered building, the street names, the neighbours' numbers and storeys,
  the fall arrow, the sun and its path, the winds, the telescopes and the
  noise (`lotInk`, `outlineInk`, `streetInk`, …). The contours are dotted, in
  a mid grey (`contourDots`), as a site plan draws them.
- **The zones are hatches, not shades** (`zoneTint: 0`, `hatchInk`): every
  zone in the same black, told apart by its pattern alone. The pattern is
  the category's `hatch` in Heron's mono categories:
  - residential in lines falling to the right, tighter as the density rises
    (R2 wide, R3, R4 tight);
  - the centres cross-hatched, the commercial tighter than the local;
  - mixed use in upright lines;
  - industry and infrastructure in lines rising to the right, the industry
    tighter;
  - open space dotted, water in flat lines.
- **The one colour** is the brick red `#c0533f` (`HERON_ACCENT`): the site's
  dash-dot boundary, its levels, its boundary dimensions and the FALL and AREA
  words, which sit plain on the photograph (`fallWords: 'plain'`).
- Every word on the map is set a fifth larger than the other site themes'
  (`textScale: 1.2`). The sun is an open crown of twelve uneven teeth round a
  plain circle, the four on the diagonals drawn out as short, broad flames;
  the winter path is dashed, the summer path solid.

It draws on Heron's mono template (`HERON_MONO`). It was called Dove (on
Flamingo's palette, with the site in a deeper red) and before that Cardinal
(with the sun in mustard and the winds and views in red); a request that
still names `dove` or `cardinal` is drawn in Heron.

In every style, the services' words (11 kV, Ø 375, DS 1616 · 969 kVA spare) are
plain Arial with no white halo. Where no open tree data reaches the site (no
council register, nothing in OpenStreetMap within 15 m), the legend says so
instead of leaving the trees out without a word.

**Kingfisher** (`kingfisher`) — Kingfisher on paper, with no aerial, drawn
as fine linework in the context sheet's palette (2026-12: delicate and graphic,
as a line axonometric is drawn; every building was filled in its family's
colour). The zones are Kingfisher's pale grounds with their textures, laid on
the lots only so the roads stay white (water is drawn whole). Every building is
white in a 0.7 mm line of its zone family's colour, the slate, coral, cyan or
mint of the context sheet, made vivid enough to carry the line
(`buildingEdgeVivid`), and finely hatched in it (`buildingHatch`, drawn as
lines clipped to the buildings, `buildingHatchLines`, so the PDF prints them
as lines rather than as pictures), and the
contours all but go where they cross it. The
cadastre is white, the lettering Kingfisher's grotesk, the street names its
peach and the neighbours' numbers and storeys its slate. The site is in a red
terracotta (`#c8553a`), the same as on the context sheet, chosen to sit with
the palette's peach and coral: a fine 0.6 mm dash-dot boundary (`siteWidth`),
its corners and levels, the lot in the palest tint of it (`siteTint`) and what
stands on the lot white, finely hatched in the terracotta inside a 0.8 mm
terracotta line. How that building is drawn is the look's `siteFigureStyle`;
Kingfisher's is `hatch`, with the hatch's line and spacing in
`siteFigureHatch` and the line round it in `siteFigureContour`. The others
are filled in the site's colour with the buildings' fine white edge (unset),
filled or white and hatched inside a thick white contour, or white inside a
contour of the site's colour. Flamingo's site sheet keeps its coral site; its
building on the lot takes the coral as its outline and hatch. The climate is
drawn in the office's marks for this palette (`src/render/climateSymbols.ts`,
taken as drawn from its symbol sheet), in the Kingfisher context sheet's own
colours, their fills drawn as a bitmap of dots (`bitmap`, `bitmapDots`,
2026-12): an ordered (Bayer) dither on a 0.7 mm grid square to the page, each
kept cell a round dot (a zero-length line with a round cap, so the PDF
prints one short line per dot rather than four curves), the edges stepping as
a bitmap's do, thin at a crescent's points and densest at its middle, where
they were smooth translucent fills in yellow, blue and green. Each
solstice's sun path a crescent running from the context sheet's rail orange
at its points to its peach in the middle (summer outer, winter inner), with
the office's small rayed sun in the rail orange at each rise and set and
their names in the deep salmon; each wind a smaller crescent in the context
sheet's bus-route blue (15 mm deep,
sweeping 48°) over the quarter it blows from, on the summer ring and slid
along it off a sun from the same quarter, carrying three white broken-shaft
arrows pointing in at the site; each view a triangle opening from the
site edge in the walking catchments' light green, with the eye white in it and
its words in their deep green, its distance written beyond the open end
or, where a sun's name is there, beside it. The wind crescents go down before
the suns, so a sun stands on its wind's band. No word has a white edge, and FALL and AREA sit straight on the site.
It was called Kookaburra; a request that still names `kookaburra` is drawn in
Kingfisher.

**Flamingo** (`flamingo`) — the same paper and plan drawn as the context
sheet's Flamingo draws them: the zones as Flamingo's tints and textures,
every building white in a heavy 0.8 mm outline of its zone family's ink (sand,
peach, teal, grey) so it stands clear of its tinted ground, the cadastre
in the context sheet's fine grey over them, the site in Flamingo's coral, the
street names and the neighbours' numbers and storeys in its green. The
climate is the office's other set of marks, each a pale peach shape in a fine
blue outline: a sun of eight tapered rays at each solstice rise and set, on
the summer arc dashed in yellow and the winter arc dotted; the winds, two
curled arrowheads one behind the other, on the summer ring pointing in, the
ring carried on round the side the sun never reaches dashed in blue; the
views a small wedge pointing back at the site and the eye in a widening
triangle. It draws on Flamingo and shares Kingfisher's paper, kerbs and
lettering.

With no photograph to show them, Kingfisher and Flamingo draw the kerbs, indicatively
(`src/lib/kerbs.ts`): NSW publishes no kerbs or footpath edges as open data
(the state's roads are centre lines only, a few metres out), so each kerb
runs a footpath's width out from the lot boundary on the street side. The
width is measured where OpenStreetMap maps the footpath (Overture Maps'
sidewalks, `src/fetch/footways.ts`; a sidewalk is mapped along its middle,
so the width is twice its distance from the boundary) and typical for the
street's class elsewhere (5 m on an arterial to 3.5 m on a local street),
never closer than a lane's width to the reserve's middle. A lane has no
footpath, so its kerb stands 0.6 m off the boundary, and so does a street
too narrow for one. Along one block face of one street the width is
averaged, so the line does not shift at every lot. Each frontage's kerb runs
straight on to meet the next, and every corner is then rounded to a 3.5 m
kerb return (less where the lot is too near), so the line runs unbroken
along a street, turns each corner and crossroads in one arc and swings into
each lane the same way; a corner splay or curve that runs with neither
street carries the footpath round between them. Where the boundary has no
street at all (a park, a back fence) the kerb ends in a return. A kerb
OpenStreetMap maps as a line is drawn as it is. The legend calls the line
indicative. The kerbs are worked out once, when the site bundle is built
(`kerbs` in `site_bundle.json`; an older bundle has none, and the sheet works
them out as it draws), so the CAD export carries the same lines, whatever the
sheet's style: `SA_KERBS-INDICATIVE`, dashed, for the estimate, and
`SA_KERBS-OSM` for the kerbs OpenStreetMap maps itself.

**Canary** (`canary`) — the office's classic site sheet (the DA 004s at
Arncliffe, Cabramatta and Randwick in `examples/packages`) drawn in the
colours of the context sheet's Canary, so the two drawings of a package match.
The aerial outside the site is greyed (`aerial: 'grey'`) under the same veil,
and the zones are filled in exactly the NSW ePlanning colours (`zones: 'lep'`,
at the context sheet's strength), keyed in the legend by code and name; the
site itself keeps the photograph's colours. The site is a dash in Canary's red
with its levels in the same red, and its boundary dimensions and fall arrow in
its slate; the FALL and AREA words are in the site's red too, set straight on
the site with no box and no white edge (`fallWords: 'plain'`, `fallInk`). The
street names are plain bold black along the road.

The sun, the winds and the views are one black dashed circle about the site,
after the office's view diagrams. Around the outside the winds are only
written (`wind: 'circle'`): each name set along the circle, upright whichever
way the sheet is turned, outside a black hatched band over the quarter it
blows from. Around the inside are the views (`views: 'circle'`): each clear
sight line a white band on the circle with its name inside it; a view whose
name would run into a better-ranked one's is left off. Further in are four
plain suns, open discs with eight rays, where the sun rises and sets at
the two solstices, each named (WINTER SUNRISE, SUMMER SUNSET…) toward the
centre, with no hours (`sun: 'circle'`). Each solstice's path joins its
sunrise to its sunset over north as an arc of a circle about the site, the
climate circle drawn smaller: the summer path solid, 17 mm inside the ring,
the winter one dashed and 17 mm further in, so the three stand evenly apart,
each path with its two suns on it.
North is a black arrowhead standing
out of the circle with N beyond it. The circle sits clear of the lot with room
for the suns' names inside it, and short of the sheet's edge with the winds'
names outside it.

Noise is a navy zigzag beside the busy roads and the railway, and kerbside
parking one hatched street parking zone. The LEP's heritage items are hatched
in the ePlanning tan and its conservation areas in the ePlanning red. Each
neighbour's number and storeys are written in black straight on the map, with
no box behind them and no zone name (the colour under it says the zone), and
the height of building at it in black under them (`HOB = 18m`, or
`HOB = RL 211` where the plan limits by level; `neighbours: 'black'`). No contours: the fall arrow and the levels give the
ground. Its inks are read from the context Canary, so a change to that palette
carries over. It draws on Flamingo for the title block and is set in Arial.
The site bundle now carries the LEP height and heritage layers over the sheet
for it (`heights`, `heritage`); a bundle from before them draws its neighbours
without the height line.

The web picker shows the site sheet's themes in the STYLE row when the site
sheet is chosen, and the same four names for the feasibility and the site report; the job request
carries the theme in `template`, and the server keeps only a theme valid for
the sheet (`themeFor()`). The CLI takes `--site-theme`.

### The decks' styles

**Heron's site report is black and white alone** (Z.'s markup of the Heron
deck for 86, 88-90, 94 Maroubra Road, 2026-11: "do not use different
colours for Heron; just make the site a thick line and the trees black with
a hatch"). It draws on its own template, `HERON_PLAIN`
(`templateFor('slides', 'heron')`, `plain: true`), where the feasibility and the
A1 site sheet keep `HERON_MONO` and its one colour. What follows from it:

- *No red anywhere*: the site's pen, the narrative, the accent's ink family
  (the bars of a chart, a constraint's number, a heritage outline) and the
  walking bands' ramp are black on greys; the site's own land-use category
  is white. `test/heron-mono.mts` holds every ink of the report to a grey.
- *The site is a heavy line*: `siteMark` (`src/render/minimap.ts`) draws it
  as a 0.9 mm dash-dot black line with white under it, so it stands clear of
  a photograph, a hatch or a tone alike, and fills nothing inside it. It is
  one outline round the whole site: an amalgamation's lots are joined
  (`siteOutlineRings`, their corners rounded to a centimetre so two that
  meet do meet, a gap between them no boundary) and the lines between them
  are left to the cadastre, where each lot was outlined and the site read
  as three. Every style's site outline, the black edge over a red map and
  the site on the ground of the built form page take the same joined ring; the
  keys show the same line in a box (`siteSwatch`), and the site plan and the
  condition page take the same boundary. The region's ring and Country's
  dot are black.
- *The zoning map is the context analysis's*: the planning overview, the one
  page that is a zoning map, takes the mapping method of Heron's context
  sheet ("the hatches there are quite confusing; use the same mapping
  method, colours and style, which you use in context analysis for Heron"):
  that sheet's land-use tints at its opacities (the residential zones in
  warm pinks deepening with density, the centres in tans, open space in
  green) over the photograph in grey under its veil, the cadastre in white,
  its heritage ink (`heronContextLook()` in `src/render/template.ts`). Eleven
  hatches in one black ink over the cadastre's fine lines did not read
  apart. The zones' bars and the key take the same tints; the zone codes and
  the street names are black, the names on the streets' white strips; the
  site stays the heavy black line. Every other page keeps the report's own
  black and white categories.
- *The hatches end on a line*: the streets' casing is a firm dark grey and
  heavier (`greyBase`, `overLayers`), so every block has a contour and a
  zone's hatch stops at it; the cadastre is a grey firm enough to read with
  no tint under it; Country's plant communities are each outlined along
  their own edge (`paintMasks` paints a fill's outline along its mask's
  edge), so two patterns that meet have a line between them.
- *The trees are hatched*: on the built form page each crown is ruled in
  black inside its black contour (`crownPicture`'s `hatch`), so the trees
  stand apart from the white buildings; on the green page each tree is a
  black circle, hatched.
- *The capacity study's lots take no colour*: a lot with development
  potential is the white paper inside a firm dark grey line, and a held lot
  is never white. It carries its reason (a strata scheme a grey tone, a
  heritage item ruled upright, a mature development dotted) or, with none of
  those to show (a small site, public land, the railway), a fine hatch.
- *The photographs keep their colours* ("photos can have colours"): what is
  drawn has no colour, but the aerials, the street and the places print as
  they were taken. The report no longer asks for its pictures in grey
  (`--photos: grey` in `deckCss()`, which `greyPhotos` in
  `src/render/pdf.ts` acts on, is now the feasibility's alone), and the site's
  line, black with white under it, reads on a colour photograph as it did
  on a grey one. The streetscape's ground is a heavy line with no dark band
  under the street; its wrapper says `data-photos="colour"`, so its faces
  stay in colour in any deck that prints its other pictures grey.

The feasibility and the site report take the four styles of the two maps, under
the same names, and read each style's palette from its context template
(`deckLook()` and `deckFamilies()` in `src/render/template.ts`). The site
colour sets the site; the narrative on the left of each spread is set in
the colour its map and its diagrams share (the biggest community's on
Country, the motorways' on Location, the policy area's on Strategic
context, the site's contour on Topography, the determined lots' green on
Development activity, the bands' blue on Movement, the shadows' on Grid,
sun and views, the market's orange on People and market), and in black
where no one colour leads the page. The zones take the
land-use categories, with their textures, as the context sheet of that style
tints the land, or in Canary each zone code in its NSW ePlanning colour; the
feasibility's plan tints each neighbour's lot the same way. The atlas kit's five
ink families are drawn from the same categories, and a map takes whichever
of them tell its data apart: colour carries the data on every page, from
across the palette, and no page is held to one family. Ordered data (the
storeys, the metres, the hours of shadow) runs up the palette's ramp, cool
to warm (`paletteRamp`, `heatFills`), and the key shows the ramp as a strip.
The text on a map wears no outline: not a white halo on paper, and not a
black one on the white words over the aerial (zone codes, street names,
the places' names), which stand on the photograph as they are.
The storeys' ramp runs across the palette in every style, Heron's included
(`heightRamp`): the height of buildings page, the massing and the built form page take it, so a city reads in many colours. Kingfisher and Flamingo draw
the massing and the built form page light and glossy
(`massingInks().gloss` and `.pastel`): pastel cuts of the same colours on a
near-white ground, the faces lit bright and barely shaded, the roofs
lighter, the edges softer, and each building casting a
soft blue shadow on the ground instead, its footprint swept away from the
light by its height; Heron and Canary shade the faces themselves, in the
full colours.

Canary marks a building's walls with a hatch (`WALL_HATCH` in
`src/render/axonometric.ts`): a wall turned from the light is hatched as shade,
lines at 45° in a darker cut of the wall's own colour, 0.14 mm wide and 0.9 mm
apart on a wall turned full from the light, opening as the wall turns toward
it; a wall turned to the light is left plain, as is one coloured by its hours
of sun. The lines are drawn and clipped to each wall, not a pattern fill, which
the print would rasterise. Flamingo and Kingfisher, light and glossy with their
shadows on the ground, leave every wall plain: no hatch at all, the storeys
ruled across what is built on the site. (All three laid a pattern of small dark
squares flat over every wall.)

What a feasibility builds on the site, and what stands on it today, take a
wall rule of their own in Canary (`CANARY_LEMON_WALLS`, a `WallRule` a building
carries, `ruledWall()` in `src/render/axonometric.ts`): under a roof of the
scheme's yellow, a wall in the light is a pale lemon, left plain, and a wall
turned from it a warm yellow, hatched and its storeys ruled in gold. They were
the scheme's yellow let down toward black, an olive hatched in a darker olive:
*"that yellow on sides is too dark, too mustard please explore different
options"*. Six ways were drawn, and of this one, *"so far the best"*. Their
light is the reader's (`eyeLight()`): it falls from the reader's right on every
site, whichever way the site faces, so the wall to the right of a corner is the
pale one and the wall to its left the hatched one. (The model's own light
stands in the north-west: a site drawn from its south side had both its walls
turned from it and hatched, one drawn from its north side neither.) A shops' or
an offices' floors keep their own colour and the darker cut of it a wall turned
from the light is shaded to, under that same light (`READER_LIT_WALLS`), so
one building is lit from one side.

And one page is: on those massing pages the town stands under the reader's
light too. A drawing carries the rule of every building it is given none for
(`scene.walls`), and a Canary massing's is `READER_LIT_WALLS`: each neighbour
keeps its zone's colour on the wall to the reader's right and the model's
darker cut of it, hatched, on the wall to the left, a future's glass turns
with it, and so do the boxes the traffic is made of. (The town had kept the
north-west light when the scheme left it. At Manly its shaded side was the
scheme's lit one; at Lidcombe both walls a neighbour shows were dark and
hatched beside the scheme's pale wall.) A neighbour in a yellow, on SP2 land
or any of the zoning map's yellows (`isYellow()`), has a rule of its own
(`CANARY_YELLOW_WALLS`): its wall in the light keeps its zone's yellow, and
its wall turned from the light is Canary's own yellow at full strength,
hatched and outlined in gold. The model's cut of a yellow toward black is an
olive, wall, hatch and outline, the colour turned down on the scheme's own
walls; the gold is the deeper of the two beside the scheme's turned wall, a
pale cut of the same yellow under a black outline, so the neighbour does not
read as part of the scheme. The floors pages' town is not drawn by these: its
neighbours stay grey under the model's light.

In Canary, whose neighbours stand in their zones' ePlanning colours at full
strength, the site is as saturated as they are and a colour none of them takes:
the feasibility's scheme is Canary's yellow (its shops' and offices' floors E1's and
E2's colours at the same strength), what stands on the site today the same
yellow, and the report's built form draws the site's building in the
site's red at full strength. The other styles keep their own tints for the
site.

The 3D views' trees and people follow the style (`lookOf` in
`src/render/axonometric.ts`).
- **Flamingo** follows an illustrator's flat isometric town (Z.'s references of
  2026-11): flat shapes in a few colours on a cream ground, everything that
  moves drawn in line.
  - **Trees:** flat shapes in vector, no outline, shading or shadow
    (`flatCrownSvg` in `src/render/crowns.ts`): a three-lobed crown, a round
    one, a six-sided one, a bell, a conifer's triangle, a cypress's pointed
    oval, a shield ruled down its length and, for a few of the smallest, a low
    bush. Each stands on a thin trunk whose line runs up into the crown with a
    branch or two off it, a short bar on the ground at its foot.
  - **Colour:** two deep teals tree by tree, a lighter one for the shields and
    half the cypresses and bushes (`FLAT_TEAL`); the lines in a crown are a
    deeper cut of its own teal. About one tree in fourteen is left in paper:
    the streets' cream with the figures' line round its crown.
  - **Bars and shadows:** the bar at a tree's foot is pale orange on the paper
    and a thin cut of the tree's teal on a park's green. The buildings' cast
    shadows are flat, in the same pale orange.
  - **People:** in line and in vector (`linePersonSvg` in
    `src/render/people.ts`), after Z.'s sheet of the people: soft, loose
    figures with one thin near-black line round every part and no face.
    - Colour: each part is the cream of the streets, but for the hair, which
      is dark, and some of the clothes, which take one of four flat colours (a
      yellow, an orange, a pale blue, a teal): the trousers, skirt or shorts of
      about half the people, a top now and then, the book or the bag in a hand.
    - Clothes: a loose top with rounded shoulders and full sleeves gathered at
      the wrist; wide trousers flaring to a curved hem, slim ones, a skirt or
      shorts over slender legs; flat shoes. Each sleeve is joined to the body
      at the shoulder (`sleeve`): no line crosses it, the body's outline runs
      into the sleeve's, and the arm parts from the body at the armpit.
    - Poses: standing with the arms folded, a hand on a hip, both, in the
      pockets, waving, or at the sides; walking with the arms swinging, a book
      held up, or a bag on its strap.
    - Hair: short, in a bun, a tail, long and loose, or under a brimmed hat.
    - A pale orange bar lies on the ground under the feet.
  - **Size:** the people are at the town's own scale (`LINE_FIGURE_SIZE`, 1),
    and as many as Kingfisher draws. The line round each part is 0.04 m in the
    scene, so a figure a millimetre tall on paper still reads. (They were tried
    at three times life, as the references draw theirs; set the constant over
    2 and there are fewer of them to suit.)
  - **Cyclists** likewise (`lineRiderSvg`): thin spoked wheels and frame in
    the pen alone, the rider leaning to the bars, a helmet.
  - **Traffic:** Kingfisher's drawn vehicles (below) in line alone, without
    the people's colours: every part in the streets' cream with the one
    near-black line, the windows and the wheels in outline, a pale orange patch
    on the road under each.
  - **Town:** a yellowish cream ground, as the references' paper, the streets
    a shade lighter (`massingInks()`). The line down the middle of each street
    is short dashes drawn in outline and laid on the road (`ROAD_DASH`: 1.7 m
    long, 0.42 m wide, one every 4.2 m), where the other styles rule a dashed
    line.
- **People, Kingfisher:** flat figures after an illustrator's isometric people
  (`src/render/people.ts`):
  - bright tops, trousers or a dress, a face and its hair (short, long or in
    a bun), arms that swing and legs apart when they walk, now and then a bag;
  - a little larger than life;
  - walking the footpaths (some in twos), facing the way they walk, and
    gathered in the parks.
- **Kingfisher** follows an illustrated masterplan and its elevation trees,
  with one thin contour of dark slate (`CONTOUR`) round every tree, person,
  cyclist and vehicle, so they read as one drawing:
  - **Crowns:** a plain mass of leaves in the tree's green with a broken, leafy
    edge and a few small gaps through it at random (one to four, outlined as
    the crown is). The wood, in a terracotta cut of Kingfisher's red, is
    hidden by the leaves as a tree's is: it shows in the trunk, in an arch the
    crown's underside opens round it (where the trunk forks and the lower limbs
    climb into the leaves), and through a gap where a limb passes behind it.
  - **Forms:** round, upright, a fuller oval, three-massed, a cypress for a
    tenth of the small trees and a conifer, a cone broad at its foot, for about
    one tree in eight. None is squat, and each broadleaf form has three ways of
    branching. There is no shadow.
  - **Habit:** each tree stands its own way:
    - half on a single trunk forking in the arch under the crown;
    - some on a trunk forking low into two;
    - some on two or three stems from the ground;
    - a conifer or a cypress on a short trunk.

    Its bare trunk is from a little to well over its crown's radius, so the
    crowns sit low or high, and each crown is a little taller or broader.
  - **Town:** a warm near-white ground, as its pavements; the streets a cool
    pale lilac grey with their kerbs a shade deeper and the line down them
    barely there; the lots faint and the parks a pale sage (`massingInks()`).
  - **Traffic:** each vehicle a body drawn from its side profile and carried
    across its width:
    - a car's bonnet, raked windscreen, roof and rear window;
    - a van's short nose;
    - a truck's cab on its chassis with its box;
    - an articulated truck's long-nosed prime mover and trailer;
    - a bus's band of glass in panes.

    Each has dark glass and wheels with their hubs on the side turned to the
    camera. The colours are Kingfisher's: mostly warm whites and light greys,
    its terracotta, mint, pale and deep blue among them.
- **Cyclists**, in Kingfisher, are painted as its people are: a figure on a
  bicycle, facing the way they ride.
- **Trees off the road:** in every style, a crown read off the aerial over a
  street is moved out past the nearer kerb onto the verge, or left out where
  there is no room there.
- **People off the road:** in every style, a walker is put 1.6 m past the kerb
  as it is drawn (stepping out from the street's axis to where the drawn
  carriageway ends), and left out where that lands on another street's
  carriageway. A street drawn as two lines side by side, or a carriageway
  worked out wider than its class's, used to leave walkers standing in a lane.
  A cyclist rides 1.1 m in from that same kerb.
- **Colour:** each style's trees are in its own green:
  - Flamingo's two deep teals, and a lighter one for its shields;
  - Kingfisher's mint (`massingInks().tree`), in two close cuts, and a soft
    yellow-green for about one tree in five.
- **Canary and the white model** keep the plain discs and slips.
- **Heron** draws a line model (see Heron mono): its trees are the canopies'
  pictures in white, their contour and limbs black.

A drawing holds a few thousand trees. Kingfisher's leafy canopies are too much
to print as vectors tree by tree (tens of megabytes a drawing), so each crown
is painted once as a small picture (`src/render/crowns.ts`) and placed at every
tree that takes it:
- a shape (Kingfisher's five forms by three branchings), in its green, at one
  of three sizes, its outline as wide in the scene as the others';
- its people likewise, thirty of them, each placed facing either way;
- the PDF keeps each picture once, so the illustrated pages print no larger
  than the plain ones did.

Flamingo's flat trees and line figures are a few plain paths each, so they
stay in vector: each form (in each teal, at each of the three sizes) and each
figure is drawn once in the drawing's defs and placed with a `<use>`. The
report's built form, some five thousand trees, prints at about 2.4 MB.

`npx tsx test/trees.mts` checks the pictures and each style's look.

**Heron mono.** Heron's feasibility and site report are a conventional
black-and-white drawing set with one colour (2026-11), as its site sheet is:
black lines, hatches in place of shades, dashed and dotted lines where a map
needs them to be read, nothing saturated. Its context sheet keeps the office
palette.
- **Template.** `templateFor` gives the decks and the site sheet Heron's mono
  template (`HERON_MONO`, `src/render/template.ts`) and the context sheet
  Heron's own. The mono template sets the decks on white paper, so they draw
  in the line technique (hatches, lines and patches), as Flamingo and
  Kingfisher do, not in tones over the photograph.
- **Inks.** The lines, the hatches and the words are black (`HERON_INK`: the
  families' `line`, `deep` and `text`); a light grey is kept for a ground
  where a figure needs one. The accent, Heron's brick red `#c0533f`
  (`HERON_ACCENT`), is for the site, the narrative and what constrains.
- **Zones.** A zone is its category's hatch in black on white
  (`categoryFill`), the same patterns as the site sheet's at the deck's
  scale. Over the photograph of the feasibility's first plan the paper under the
  hatch is a veil, so the roofs still show.
- **Lines told apart by their dash.**
  - The region map's railways are the classic railway: black with white
    sleeper dashes, so they read apart from the motorways' solid black.
  - A separation that holds only with a blank face is dashed black; one that
    holds is solid black, one that falls short is in the accent.
  - The rings, the council boundaries, the walks and the conservation areas
    keep their dashes and dots.
- **Patterns for what was colour.** The Country page's pre-1750 plant
  communities are each a pattern of their own (dots, hatches either way,
  upright and flat lines, cross-hatch, waves) on the bare paper, the
  hillshade under them.
- **3D views: a line model**, after an architect's axonometric
  (`src/render/axonometric.ts`, `LINE`):
  - the massing views (the feasibility's and the report's built form)
    are black and white, with no colour at all, the accent included:
    whatever ink or fill they are given goes to the grey of its own
    lightness (`greyOf`), the site is a black dash-dot boundary on the
    ground with no tint, and the height plane over it a fine black dashed
    outline;
  - the compliance views keep their colour: the walls and roofs in their
    bands of sun hours, the site in the accent;
  - every building is a white volume in a black outline, with no shade on
    its faces;
  - the buildings' outlines are sized on paper, millimetres whatever the
    drawing's scale (`LINE_MM`): a neighbour's 0.2 mm, what is built 0.3 mm
    inside a 0.55 mm outline, a storey's line 0.08 mm. The other styles'
    strokes scale with the drawing, so a town drawn small, as on the built
    form page, had hairlines;
  - there are no grey fills in the massing views: a building given a tone
    (a neighbour's band of storeys, what stands on the site, a shop's
    floors) is white, its walls hatched so the tone reads as shade: the
    closer the darker the tone (`lineHatchPitch`: 1.7 mm for the palest
    down to 0.6 mm), closest on the wall turned from the light and opening
    to nearly twice the spacing on one turned full to it, in a firmer line
    for what is built on the site; the roof stays white;
  - what is built on the site carries the heaviest outline, its storeys
    ruled across its walls and nothing else on them: a massing is a volume,
    not a facade design, so no windows are drawn (`LINE_WINDOWS`, which can
    also draw frames, ribbons or a curtain wall's uprights on the wall as it
    stands);
  - the trees are white canopies in their contour with their limbs drawn
    fine, the people and the traffic white in outline;
  - each ground surface has a hatch of its own (`groundHatch`), sized on
    paper whatever the drawing's scale: a park's lawn closely hatched, rising
    to the right; a lot's garden lightly stippled; the carriageway finely
    ruled across; the footpaths and verges white;
  - under each tree a closer hatch laid the other way, its shadow on
    whatever surface it falls; the buildings cast none;
  - the hatches are lines and dots clipped to each surface, over the frame
    alone, not SVG pattern fills: in print Chromium turns a pattern fill into
    a picture of the shape it fills, and the feasibility went from 27 to 63 MB with
    them; as lines it is 30;
  - the lots and kerbs are fine grey lines;
  - on the report's built form page the low buildings are plain white and
    the taller ones' walls hatched, closer band by band, so the storeys
    still read; its key draws each band as a small block with the same
    hatch on its walls.
- **Plans: line plans**, after an architect's site plan:
  - a building is white in a heavy black outline (`LINE_BUILDING` on the
    feasibility's plans; `grain()` on the report's maps, finer at their scale);
  - what is built on the site has the heaviest outline on the sheet;
  - on the feasibility's path plans a tree is a circle at its crown's size with its
    centre marked, the kerbs and lot lines are fine and grey, and only the
    parks are hatched, lightly; each lot's zone is written on it, and the
    first page's plan keeps its zone hatches over the photograph.
- **Sun hours: the context sheet's colours.** The heat map of sun hours on
  the compliance views (walls, roofs and the key) is the one place the decks
  take colour beside the accent. Its seven bands are `HERON_SUN`: exactly
  the colours Heron's context sheet prints, cool to warm as the other
  styles' bands run:
  - none: the slate of its dimensions (`#3c4c5a`);
  - under 1 h: the grey-blue of its winds (`#6d8a99`);
  - 1–2 h: its schools' pale slate (`#b8d1d7`);
  - 2–3 h: the green of its ten-minute walk (`#6aaf88`);
  - 3–4 h: its retail's sand (`#ecd4ac`);
  - 4–5 h: its commercial centres' tan (`#daa66f`);
  - 5 h and over: the site's red (`#cf4a2e`).
- **Ramps and marks.** The storeys of the height of buildings page and the
  landform's contours run in greys, black and white like the rest; the ramp
  ordered lines run up (the walks' bands) goes from grey to the accent; the
  cars of the 3D views are white; the compliance ticks are black and the
  crosses in the accent.
- **Photographs print in grey**: the aerials, Street View and the places'
  pictures. The page asks for it (`--photos: grey` on its root), and the print
  (`src/render/pdf.ts`) makes each picture grey in the page, as a JPEG, before
  it prints. A CSS filter would grey them on the screen, but in print Chromium
  rasterises the page round a filtered picture, uncompressed: the report went
  from 49 to 121 MB. As done, it stays at about 50.
- **Test.** `npx tsx test/heron-mono.mts` checks that:
  - every ink the decks and the site sheet take in Heron is a grey or the
    accent, and Kingfisher's are not, so the check can fail;
  - the decks are on paper in the line technique, and the site sheet's
    linework is black with no shade under its hatches;
  - each zone category and each plant community has a pattern of its own;
  - a page asking for grey prints its pictures grey and as themselves.

Canary has a punchy sheet of its own (`CANARY_INK`): its red, its yellow, its
lime and its lilac-blue. How a style renders the data differs as its ground does (`technique` on the deck look): Flamingo
and Kingfisher work in hatches, lines and patches on paper (the landform as
contours alone, coloured up the ramp by height, the pre-1750 communities
dotted, the development lots hatched; the storeys are tones up the ramp in
every style, a hatch reading badly at a footprint's size), and so does
Heron since it went black and white (Heron mono, above);
Canary works in tones over the photograph (the landform in a heat
ramp, the storeys and the communities flat). The charts are flat tones in
every style: a bar, a span of a time line, a wedge of a wind rose is its ink
at an opacity, never a pattern (`chartFill` in `src/render/atlasKit.ts`
turns any patterned fill into its ink at the pattern's weight before a bar
is drawn, so no page can hatch a chart), since the patterns do not read at
a bar's size — the height limits in the accent, the site's solid and the
rest lighter; the controls page in black alone, what the plan allows
deepest, what stands lighter, the neighbourhood lightest; the plans' time
line one ink at four tones. The deck's type is Arial in every style, on
its maps and diagrams as on its pages (`MAP_FONT`), whatever face the
style's own sheets are set in: the style is in the colour, not the face. The winter shadows are in the
transit family's blue, deepened, which differs by style. The marks of the development page carry
pictograms, a tick, an hourglass, the scales' beam, a cross, and a star for
a State significant application, so a status reads without the key. The
ground follows the style too, paper for Flamingo, Kingfisher and Heron and the
greyed aerial under the style's veil for Canary (the planning page has
the Character page's photograph; the feasibility reads one over the site's
surroundings, lays it under its plan and skews it into the axonometric's
ground plane, whose projection is affine, so the plan's picture goes in as
one matrix). The buildings on a plan follow it as well: white in a hairline
of their zone family's ink (Flamingo; Heron's in black), filled in the family's colour with a
white edge (Kingfisher), a white line round the photograph's roofs
(Canary), or a quiet grey where an older feasibility bundle has no
photograph. The page's type stays the report's Arial in every
style; the style is in the colour, not the face.

`scripts/recompose.ts` redraws a kept bundle (`KEEP_BUNDLE=1`, for the feasibility
as for the site report) in any style, a page at a time, without fetching.

The frame on the landing page shows the feasibility's and the site report's pages
in the default style whichever is picked: their pages are many, and one set
stands for them all.

The renderers read the active template from an async context rather than a
parameter, so `withTemplate()` also takes a `Template` outright — which is what
lets `test/template-isolation.mts` hold two apart while only one is registered.

Fonts are limited to what the runtime image installs (Liberation — the 1.07
line Debian bookworm ships, which includes Liberation Sans Narrow for the
street names — and DejaVu).
Naming an absent font does not fail; it silently falls back and the sheet
comes out in the wrong face, so add the package to the `Dockerfile` first.

Options (after `--`): `--type context|site|feasibility|slides|streetscape|summary|both`, `--scale 3000` (default 3000;
the web picker offers 1:2000, 1:3000, 1:4000 and 1:5000, the server accepts 1000 to 6000),
`--site-scale 500` (the site sheet's; the web picker offers auto, 1:250, 1:500 and 1:1000, starting on auto;
auto, or left out, takes the tightest of 1:200, 1:250, 1:300, 1:400, 1:500, 1:600, 1:750 and 1:1000 that fits the lot),
`--template flamingo|kingfisher|heron|canary` (the context sheet's template, see Templates below),
`--site-theme heron|kingfisher|flamingo|canary` (the site sheet's theme),
`--slides-scale 8000` (the deck's map panels), `--da-years 5` (the deck's
development window), `--half-length 95` (how far the streetscape runs either
way from the site, metres), `--job 2539`, `--client "Name"`,
`--status "DEVELOPMENT APPLICATION"`, `--sheet "DA 003"`.

### The feasibility

**One camera through a booklet** (Z., 2026-12: *"is it possible to keep
camera on axonometry on the same place through the whole booklet? i dont like
building "jumping" as you go through pages"*; of the massing page and the
Floors page, *"the reason is unification of both results so its narural"*;
and, shown the scales a town page could take, *"Use 1:600"*). Every 3D town
page of a feasibility booklet ("Existing buildings", each option's massing
and each Floors page) is drawn from one camera, worked out once for the
booklet and handed to each page (`feasibilitySheet.ts`, `bookCamera()`,
`bookLettering()`):

- The drawing's box is the same on every one of these pages (2, 17,
  206 × 278 mm), and so are the scale and the place of the site. The middle
  of the site's bounds, on the ground, lies at x 105 mm and at one height on
  every page, so the town does not move as the pages turn.
- The scale is the largest rung of a ladder (1:200, 250, 300, 350, 400, 450,
  500, 600, 750, 1000, 1250, 1500, 2000) at which three things hold: the
  frame shows 80 m of town across (or the site and 14 m, where that is
  less); the site and 6 m round it fit across with 6 mm either side; and the
  tallest massing, with the ground in front of it, fits with 3 mm above and
  below. A height plane is counted while it is no more than 1.6 times the
  tallest massing. A higher one runs past the frame and the page says so.
- The site stands where the massings alone would centre it, and lower as the
  tallest exploded stack needs, to no lower than 70% down the box. Past that
  the whole booklet steps down the ladder, to no smaller than 1:750 for a
  stack's sake. Past that the lifts of that one Floors page are shortened
  evenly until its top tier is under the top of the box. The stacks are
  measured uncut, so the camera is the same with a unit library and without.
- The scale is written in every one of these pages' names ("Indicative
  massing · 1:600 · …", "Typical floors · 1:600 · exploded isometric · …").
- The street names and the north point are settled once and drawn at the same
  places on every one of these pages, the massing pages too. A name takes the
  first of its places that nothing hides on any page. Where none is free it
  takes the one hidden on the fewest pages and is left off those. A Floors
  page's figures and badges are set clear of the names.
- The ground under a name and under the north point's plate is left clear of
  trees, cars and people on every page alike, so the town's furniture is the
  same from page to page. A Floors page lacks only what its own figures
  cover. In a booklet a dimension's figure clears the ground under its
  letters only, not along its whole line.
- At a booklet's scale a short separation can be shorter than its figure
  (6.5 m at 1:600). The figure is then set past the end of its line, as it
  always was, and can lie over what stands beside it.
- The other pages (the site plan, the shadows, the views from the sun, the
  solar analysis and the controls) are not changed.
- `FEASIBILITY_CAMERA=page` draws each page fitted to what it shows, as
  before: the deck is then byte for byte what it was.

**Flamingo in two colours, on a busier ground** (Z., 2026-12, with a picture
of a town drawn in many colours: *"is it possible to keep flamengo more
colourfull? maybe use 2 colour shading or something"*; then *"the ground looks
very flat. is it possible to add there some context so it looks more busy?
leaves, hills, fences,"* and *"roads should have some colurs maybe"*; then
*"this is maybe too bussy … just couple plants and hills"*; then *"maybe some
animals too … like birds and squrels and cats"*, *"but very moderate"*; and
*"this is perfect please push this to the yeild too"*). Flamingo's 3D views
are a two-colour model (`axonometric.ts`, `flamingoDuo()`, `DUO`):

- Every building takes two colours. The wall turned to the light is in the
  building's own colour, and the wall turned from it is in a deeper second
  colour. The second colour is the first in OKLab, darker, a little richer,
  its hue turned toward violet (`duoShade()` in `template.ts`). The roof is a
  paler cut of the first, and the storeys are ruled in a darker cut of each
  wall. The light is set from the camera, so the left walls of the feasibility's
  views take the second colour, and so does the wall square to the eye in the
  report's built form.
- In the feasibility the buildings round the site are a pale grey, each
  outlined in gold (see "Flamingo's feasibility in one mix of colours"
  below). The report keeps its storeys' colours, which carry data.
- The roads are a soft blue with a deeper kerb, laid on a sand footpath, their
  centre line yellow (`DUO_GROUND`).
- On the open ground there are a few tufts of grass, low hills and bushes
  (`busyGround()`, `scatterGround()`). They are spread by the paper's
  millimetre, so a town view and a close one carry about as many: about one
  hill or bush to every 300 mm² of open ground. None stands on the site, a
  building, a road or a footpath.
- In a close view (1.2 mm to the metre or more) the lots' fences are drawn in
  timber, with a few cats, squirrels and birds on the ground and a little
  flock in the sky (`fenceSvg()`). A view from further has none.
- The feasibility's Floors page takes the same two colours and the same busy
  ground (`render/floorManner.ts`): *"incorporate those changes into yeild
  sheets to = the neighbours stay neutral though"*. Its roads, footpaths,
  dashes, hills, bushes, fences and animals are drawn as here.
  `FLAMINGO_GROUND=plain` leaves its ground plain too.
- The keys follow the drawing. Their hill, bush and tuft are marked as drawn
  for the picture, not surveyed.
- The solar access views and the views from the sun keep their grey town and
  white scheme.
- `FLAMINGO_3D=flat` draws the one-colour model as it was. `FLAMINGO_GROUND=plain`
  keeps the two colours on the plain ground.

**Flamingo's feasibility in one mix of colours** (Z., 2026-12). The massing
pages ("Existing buildings" and each option's massing) and the Floors pages
were coloured two ways: a town of six colours round a coral scheme on the
one, a grey town round pink tiers on the other. Z. asked for them alike
(*"the images should have same shading i think … can you make them look the
same by colour?"*, then *"espetially unite colour of outline in fesibility.
maybe show both option"*), saw both ways set side by side, and chose a mix
of the two: *"I like both images. can we took the colours from right images
- just to keep surorunding buildings with grey, as they are on the image
left. i like the yellow outline better on the images on right."* Both kinds
of page now draw so, with no switch (`feasibilitySheet.ts`, `flamingoMix()`):

- The scheme, and each tier of a Floors page, is in its use's massing colour
  and its second colour (the apartments' coral and deep red). It is lit from
  the viewer's right as the two-colour model lights what is built, and drawn
  in the figures' dark line, 0.2 m wide as drawn. What stands on the site
  today keeps its own beige pair in the same line.
- The buildings round the site are the Floors manner's pale grey, with a
  lighter roof and walls shaded darker under the same light. One with no
  height recorded is paler, and dashed. None is coloured by its place.
- Every one of them is outlined in gold, 0.09 m wide as drawn on both kinds
  of page. A wider line hid the last of a fence bay beside it. The gold no
  longer marks a strata scheme on these pages; the land page still keys them.
- The ground, the streets, the trees, the people and the traffic are the
  massings', on both kinds of page. The apartments' plans, their furniture
  and the figures on a Floors page are as they were, but for one ink: what
  is asked under a separation ("min 12 m") is written in the figures' own
  dark grey wherever it lies. Its softer grey was nearly as dark as the deep
  red and did not read over a wall turned from the light.
- The keys draw what the drawings do: a grey block in gold for the
  neighbours, with a paler dashed one beside it only where the drawing shows
  a building of no recorded height; the coral pair for the scheme and for a
  tier; no row for a zone or a strata scheme.
- `FLAMINGO_TOWN=zones` still draws each neighbour of a massing page in its
  zone's colour, in the model's dark line, with a strata scheme outlined and
  the zones keyed. The Floors pages keep the grey town, as they did.
- The views from the sun and the solar analysis keep their grey town. The
  site report and the other styles are not changed.
- The colours are the mix where the massings are Flamingo's two-colour model.
  With `FLAMINGO_3D=flat` or `FEASIBILITY_ISO_MODEL=white`, or where another
  style asks for Flamingo's Floors manner by name, the Floors page draws the
  manner's own pink tiers and navy line, as before.

**Flamingo's apartments by size** (Z., 2026-12, with a close crop of the
town Flamingo's massings drew before the mix, each building a pale top over
a stronger wall: *"ok. in flamengo. make the colours of units inside more
funky. use this colour pallete to show unit size - beds"*). In Flamingo's
feasibility each size of apartment has one pair of that town's colours
(`floorManner.ts`, `FLAMINGO_KINDS`). The floor is the lighter colour. All
that stands on it is the stronger one.

| Size | Floor | Furniture |
| --- | --- | --- |
| Studio | blue `#7fb2ee` | `#3f73d0` |
| 1 bed | mint `#a6dccf` | teal `#11a9bb` |
| 2 bed | yellow `#f6d26b` | orange `#cf7422` |
| 3 bed | lilac `#c4b8ee`, ruled | purple `#9773d1` |
| 4 bed | green `#b5e08f` | `#29b783` |

- The three pairs of Z.'s picture go to the three sizes most floors hold.
  A studio and a four-bedroom take the town's blue and its green. No floor
  takes its apricot: it is too near the coral walls.
- Three ways of dealing the pairs were drawn side by side. This one parts
  the sizes best at a preview's size, and keeps the two-bedroom yellow, as
  the other styles have it.
- Six of the ten colours are the town's own. Four are not. Three are deeper
  than the town had them, each in its own hue: the orange (it was near the
  gold round the neighbours), the blue floor (near the lilac) and the green
  floor (near the mint). The fourth is new: a studio's furniture is a deeper
  blue of its floor's own hue. The town's wall under its blue was a violet
  (`#877dd0`), too near the three-bedroom's purple (0.03).
- Counters and joinery stand in the pair's stronger colour, as the seats
  do. Their teal would have read as a one-bedroom's furniture. A bed, a
  bath and a table stay white on top.
- The three-bedroom keeps its grid, now in its purple. It tells that floor
  from a studio's blue to a red-green colour-blind reader.
- One pair to a size wherever the booklet marks one: the Floors drawing,
  its key, the chips in its table, and the sketches, key and table of flat
  floors (`FEASIBILITY_PLAN_FLOORS=flat`). Another style that asks for
  Flamingo's Floors manner by name draws the pairs too.
- Measured in OKLab: any two floors are 0.08 or more apart, and a floor is
  0.08 or more from the coral, the deep red and the gold. Any two of the
  ten colours are 0.07 or more apart. A floor is 0.06 or more from every
  grey of the page; the mint is the nearest, to a neighbour's shaded wall.
  The figures' ink reads on every floor at better than 4.5 to 1.
- Red-green colour blindness, as far as this palette goes: one, two and
  three bedrooms stay apart. Weak, and held where it is by the tests:
  - a four-bedroom's green floor beside a two-bedroom's yellow (0.04 to
    0.05), with no texture to part them;
  - a studio's blue floor beside a three-bedroom's lilac (0.04 to 0.07),
    and a studio's furniture beside a three-bedroom's (0.03 to a red-weak
    reader): the grid alone tells those two sizes;
  - a four-bedroom's furniture beside the coral wall (0.03, red-weak);
  - the mint floor, which goes as grey as the lifts' top and a neighbour's
    shaded wall. Its teal furniture tells it. On a floor drawn as slots,
    where nothing stands, only the size written on it does.
- Nothing else is changed: what is drawn and its order, the other pages of
  the booklet, the site report and the other three styles.

**Kingfisher's maps in line, not fills** (Sami, 2026-12: *"page 3 with map
should be done more like bitmap. colourfull lines rather then fills - this idea
needs to be pronanced in kingfisher report too"*). In Kingfisher no colour is
laid flat on the land:

- The Feasibility's land page (`02_land`, `landLines()` in
  `feasibilitySheet.ts`): each property is a hatch of fine lines in its class's
  colour on white, with a band of that colour just inside its boundary. One
  owner's hatch falls, a strata scheme's rises, low potential's is level and
  grey. The buildings are white in a heavier line of their property's colour,
  and each lot's figures are set in that colour too, with no halo.
- The Site report's Capacity and opportunity page (`08b`, `capLines()` in
  `slides.ts`): each lot is hatched and outlined in green (potential) or red
  (little). Why a lot is held is the hatch's own kind: ruled upright for a
  heritage item, a bitmap of dots for a mature development, crossed for a
  strata scheme. The site is a close green cross-hatch.
- Water on every map of Kingfisher's Site report (Sami: *"use wobly hatch for
  watter rather then fills"*) is white under wavy lines in a deeper cut of the
  water's blue, inside a shore line of it (`waterPaint`, `waterSwatch` in
  `minimap.ts`). `KINGFISHER_WATER=fill` draws it flat as before. Test:
  `test/kingfisher-water.mts`.
- The noise band on Kingfisher's site analysis sheet (Sami: *"same shape with
  bitmap"*) keeps its shape but is a bitmap of dots in the noise's blue, as
  the sheet's winds and views are, with no line round it (`noiseBitmap` in
  `siteSheet.ts`). `KINGFISHER_NOISE=band` draws the outlined band as before.
- The Site report's Height of buildings plan (Sami: *"these should not be
  fills. but lines only … like isonometry we have"*, then *"use the colours
  from isonometry"*): each footprint is white inside the line the Built form
  page's 3D town draws its storeys in (`kfBandLine` of `massingInks().bands`),
  no fill and no hatch; the key and the bars follow. `KINGFISHER_HEIGHTS=fill`
  draws the tones as before. Test: `test/kingfisher-heights.mts`.
- The Zoning and heritage map (Sami: *"the lots should be partly visible"*):
  the lots in a faint teal hairline under the zones (`KF_ZONE_LOT`), and a
  waterway zone in the wavy hatch. `KINGFISHER_LOTS=white` as before.
- Every report page, no fills and no grey (Sami, 2026-12-15: *"dont use fills
  for kingfisher. only different colour lines"*, *"no fills for buildings.
  and no grey lines, rather colourfull lines"*, *"anywhere in report"*):
  streets, rail, stations, lots and the site take the 3D town's colours
  (`minimap.ts` `kfNoFills`, `KF_MAP`: orange kerbs, teal lots, plum rail,
  a coral site line with no wash); each building is white in its storeys'
  line, or the town's violet with no height (`grainPaths`); a park, heritage
  item, application or hazard drops its tint for its line and a hatch
  (`lineOnly`); the neutral ink family is violet, not grey; charts' dotted
  grids are teal; Topography's contours run up a ramp of the town's strong
  colours (`KF_TOPO`). Left as they are: the photographs, the Streetscape
  elevation, the winter shadows' tones and the dot grounds. `KINGFISHER_FILLS=on`
  draws the fills and greys as before. Test: `test/kingfisher-no-fills.mts`.
- `KINGFISHER_LAND=fill` draws both pages in tints as before. Tests:
  `test/capacity-page.mts`, and the land checks in `test/feasibility.mts`.

**Kingfisher in coloured line** (Z., 2026-12, with a drawing of a floor
plate lifted off its building: *"kingfisher will be dramaticaly changed …
very line like, colourfull lines there"*, then *"make also car and road, all
different colours"*). Kingfisher's 3D views are a line model, as Heron's are,
but in colour (`axonometric.ts`, `KF_LINE`, `kfLine()`):

- What is built is white in a light blue line, with its storeys ruled in a
  paler blue and a firmer blue round it. There is no shade on a face and no
  shadow on the ground.
- The neighbours are white, each in a line of its zone's colour, dashed where
  no height is recorded; the trees are line drawings of a few kinds; the open
  ground is planted with shrubs, low hedges and grass. These are the defaults
  of the three switches described in the next section. Until then the
  neighbours had grey walls under white roofs, their edges dotted grey, and
  each tree was a green ring on a short stem: `KINGFISHER_TOWN=today`,
  `KINGFISHER_TREES=ring` and `KINGFISHER_GROUND=plain` still draw them so. In
  the report's built form each building is outlined in its storeys' colour
  instead.
- The streets' kerbs are orange. Each vehicle, walker and rider is drawn in a
  line of its own colour (`KF_CARS`).
- The site's chain line and the dimensions are a deep blue, on the plans too
  (`siteLineInk()`).
- The Floors page draws its town in the same line model, each neighbour in
  its zone's colour (see below); its scheme is drawn in
  Kingfisher's floors manner (`floorManner.ts`): each apartment's floor dotted
  in the colour of its bedrooms and its furniture drawn in it, the plans
  filled with a light cut of it (`KF_BED`, `KINGFISHER_KINDS`): green for a
  studio, blue for one bedroom, peach for two, magenta for three.
- The massing's key follows the drawing.
- `KINGFISHER_3D=colour` draws Kingfisher's glossy colour model as it was.

The plans keep their own look for now.

**Kingfisher's town in colour, with more planting** (Z., 2026-12, of the page
"Rebuilt to what stands": *"dont use grey fills there i think. it should be
bussy colourfill line like think. grey shouldnt be there. and fills maybe not
too. but i am not sure"*, *"maybe add more plantary"*, *"maybe different trees,
not sure."*). Three switches, each with today's look as one of its choices
(`axonometric.ts`, `kfTown()`, `kfTrees()`, `kfGround()`):

- `KINGFISHER_TOWN=line` (the default): each neighbour white in a line of its
  zone's colour (`KF_TOWN`): low density an ochre, medium density a pink, high
  density a teal, the centres a plum, mixed use a coral, open space a sea
  green, and anything else, or no zone, a violet. Kingfisher's blue stays with
  what is built, which keeps its firmer blue outline, the strongest line, and
  is keyed in it on the page and in the report's built form. A
  neighbour with no recorded height is dashed; a strata scheme has a fine line
  of its land class's colour round it. In the report's built form each keeps
  the line of its storeys' colour, its walls now white, and a building with no
  recorded height is the violet. The lot lines on the ground are a pale cyan,
  not a grey. `tint` gives the walls a pale tint of the line's colour under
  white roofs, a softer colour taking more of itself so that no tint reads
  as a grey (`kfWallTint`). `today` draws the grey walls and dotted grey
  edges as before.
- On the Floors page, drawn in Kingfisher's own manner, every building round
  the scheme is drawn as the massing draws it: white in a line of its zone's
  colour, a strata scheme with its line round it, dashed where no height is
  recorded. Its key names each zone colour that shows in the frame, and the
  strata line where one shows, as the massing's key does. For a while it was
  one teal, because a zone's pink or plum might be read as a three- or
  four-bedroom apartment's colour; the user saw the page in the zones'
  colours and approved it (Z., 2026-12: *"this is good. just do the enviroment
  little less busy"*). The other floors manners
  (`FEASIBILITY_FLOORS_MANNER=print`, `planes`, `line`, `paint`) draw the
  town in their own inks, as before.
- `KINGFISHER_TREES=varied` (the default): each tree a line drawing, white
  inside, in one of a few greens: a broadleaf with its limbs, a columnar tree,
  a conifer, or, on a street's verge away from the site, now and then a palm.
  Each is sized by its crown and stands on a short trunk; its kind is drawn for
  the picture, not surveyed, and is the same on every run. A tree whose foot is
  hidden behind a building or the site is drawn as a broadleaf, so no palm's
  fronds or conifer's point shows on a roof as if it grew there; whatever its
  kind, what stands in front of it covers it. A town draws thousands of
  trees, about half of its drawing's bytes, so each picture is written lean:
  no number with a trailing zero, a trunk a short path straight up. The
  picture is the same. `ring` keeps the green rings.
- `KINGFISHER_GROUND=planted` (the default): line shrubs, low hedges along
  some lot lines and tufts of grass on the open ground, kept off the streets
  and footpaths, the buildings and the site (`KF_PLANT`, placed as Flamingo's
  busy ground is). There are about as many shrubs and tufts to the square
  millimetre of paper as Flamingo's tufts, hills and bushes: the tufts a
  little fewer than Flamingo's tufts, the shrubs a little more than its hills
  and bushes, and a hedge along about one lot line in six. They were twice
  as many, with a hedge on one lot line in three, until the user, looking at
  the Floors page drawn so, asked for a calmer ground (Z., 2026-12: *"this is
  good. just do the enviroment little less busy"*, *"i mean just less grass
  and small things people and cars are ok"*): the grass was cut the most, to
  about two in five, the shrubs to about two in three and the hedges to
  half; the trees, the people and the traffic are as they were. No shrub or
  tuft is drawn on, just behind or just in front of a person, a bicycle or a
  vehicle as it is drawn, nor on a hedge: a shrub planted just behind a
  walker on a footpath stuck out on both sides of them, and the walker read
  as standing in a bush. `plain` leaves the ground bare.
- The keys say what is drawn: each zone colour of a neighbour that shows in
  the frame (one cut away past the frame, or hidden behind nearer buildings,
  is not keyed), the strata line, the kerbs in their orange, the trees' kinds
  and the planting, both "drawn for the picture, not surveyed". A strata
  scheme with no recorded height has its line round it dashed, as its edges
  are.
- These apply to the paths' massings, the Floors pages and the report's built
  form. The views from the sun, the shadow page and the solar analysis keep
  their grey town, which is what casts and catches the shade there.
- `KINGFISHER_TOWN=today KINGFISHER_TREES=ring KINGFISHER_GROUND=plain` draws
  the town (the neighbours, the trees and the ground) as it was. Two changes
  made with it apply in every style and stay whatever the switches say: the
  figures on the bar charts have no white outline, their gridlines stopping
  short of them instead; and a height plane above a massing's frame is noted
  on a line under the drawing's name, its metre a small m, not written on the
  drawing.
- On the Floors page the coloured town's lines, the buildings' in their
  zones' colours, the strata lines, the lots', the kerbs' and the site's,
  stop short of a dimension's figure where they would
  run through it, as the storeys' rules do; the fills stay whole and there is
  no white outline or plate (`linesClearOf`). With `KINGFISHER_TOWN=today`
  they run on, as before.
- Palms are drawn on any street's verge, wherever the site is: the bundle
  holds nothing that tells a coastal street from an inland one.

**The massing in colour again** (Z., 2026-12, on the white massings of
Flamingo, Kingfisher and Canary: *"the roof should not be white"*, *"for
flamengo kingfisher and canary"*, with Flamingo's massing of 2026-11 in
colour: *"in report the images should look like this"*). Kingfisher has
since moved to its coloured line model, above; `KINGFISHER_3D=colour` draws
it this way still.

- A path's massing (what stands today, and each path's own spread) is a
  colour model in those three styles, as it was before the white model:
  each neighbour in its zone's colour, roof and walls, as the plan beneath
  tints its lot (in Flamingo, in one of the drawing's own colours since its
  two-colour model, above); what is built in its use's colour (`massFill()` in
  `src/render/feasibilitySheet.ts`: Flamingo's coral, Kingfisher's light blue,
  Canary's lemon, SP2's ePlanning yellow, so it is a colour none of its
  neighbours takes); what stands on the site the activity family's tint
  (Canary's lemon, `massStanding()`); the ground, streets, trees, people
  and traffic the style's own. Its roof is the colour itself.
- What is built has a fine dark line on its edges and a little firmer one
  round it (`MASS_LINE`; `silhouetteLine` in `src/render/axonometric.ts`).
  The heavy black outline was the white model's, to tell a white scheme
  from white neighbours; the colour does that now.
- What stands on the site with no height recorded, neither a height nor
  storeys, is drawn at a nominal two storeys, its edges and the outline round
  it dashed, in every style; its key, its swatch dashed too, and its
  drawing's name say its height is not recorded (they said "recorded height"
  at Manly, whose building has none).
- The key fills what is built and what stands in the same colours, and
  keys each zone by its lot's tint with a chip of the building's colour.
  Where the land is read, a strata scheme keeps a line of its class's
  colour round it, keyed as the land page keys it.
- Heron keeps its line model. The plans keep what is built white in its
  black line, and the solar access views and the views from the sun keep
  their grey town and white scheme: their colour is the facades' sun.
- `FEASIBILITY_ISO_MODEL=white` draws the white model on a path's page again
  (its zones' lines, its coloured shades, its blue futures, all as below),
  to compare.

**What stands, its compliance, and an amalgamated site** (Z.'s notes on the
feasibility for 86, 88-90, 94 Maroubra Road, 2026-11):

- *"It builds a smaller thing than it is."* The path that rebuilds what
  stands now holds what stands, the whole of it. The summary of what stands
  and the path were read apart: the summary rounded a height into storeys
  and counted every building; the path took a roof allowance off each height
  first, rounded down, and left out a building with no recorded height. So
  four buildings of about 1,743 m² were "rebuilt to what stands" as three of
  707 m². Both now take one reading (`standingStoreys()` in
  `src/lib/feasibility.ts`): every building, at the same storeys, so the path's
  gross building area is the summary's. And what stands is stated on the
  paths' own measure (`standsFloor()` in `src/render/feasibilitySheet.ts`): the
  paths' figures are gross floor area and the LEP's ratio is on it, but what
  stands was given as gross building area, so the same bulk read as
  1,743 m² standing and 1,261 m² rebuilt, and as "≈ 0.6:1" against a 0.50:1
  it is under. The table, the bars and the page now give what stands'
  floor area (≈ 1,261 m², ≈ 0.41:1) with its gross building area beside it;
  a bundle with no outlines of what stands keeps the gross building area,
  labelled as that. The height chart's limit reads 9.5 m, not "10 m".
- *"Always show compliance for current structures on site, after for the
  designed massings."* What stands today has compliance pages of its own,
  always and first (`Stands today: shadow` and `Stands today: solar
  access`, straight after its spread: its sun, the shadow it
  casts, its separations), whether or not rebuilding it is a path; the
  designed massings' sheets follow. The path that rebuilds what stands is
  the same massing, so it has no second sheet.
- *"For multiple sites analysed you need to amalgamate the site."* The lots
  of several addresses were already joined into one boundary and one area,
  but in a low density zone the study designed nothing on it (the LEP's
  land use table takes no apartment building there), so the only massing
  drawn was each lot's own house, rebuilt. The study now reads the Housing
  SEPP's **low and mid-rise housing** controls (chapter 6, `src/lib/lmr.ts`):
  within 800 m of a nominated town centre they permit, in R1 and R2, a
  residential flat building to 9.5 m and 0.8:1 on a lot of at least 500 m²
  and 12 m wide, and the study draws that scheme across the whole site,
  every lot of the amalgamation as one (`Low and mid-rise housing`, a path
  with its own page, controls rows and compliance pages). The town centre
  is the nearest of the Housing SEPP's town-centres map, read to 800 m
  round the site; the distance is the straight line from the site's
  boundary to the centre's mapped edge, where the SEPP's is a walking
  distance, and the land the policy leaves out (constraints, heritage,
  some councils' excluded land) is not checked: the page says both, and
  that eligibility is to confirm with a planner. The mid-rise standards of
  R3 and R4 are not read; those zones keep the LEP's own paths.
- *"The volume is obviously filled and should be higher."* … *"It should
  be unified, one full volume."* … *"Like this without the hole in the
  middle."* The low-rise scheme was first drawn as the study's usual
  building: two storeys in a ring round the whole site with a slot of a
  courtyard in it, because the study keeps 1.5 m of every height for roof
  and plant (two floors were all that left under 9.5 m) and holds an
  apartment building to 18 m of depth. It is now the envelope itself, **one
  solid volume** (`envelope: true` on `computeFeasibility()`): the whole of the
  land inside the setbacks, nothing held out of it for a courtyard or a
  tower's plate, to the whole of its height (`LMR_ROOF_M`, 0.2 m: three
  floors of 3.1 m and a flat roof with no plant or lift overrun over it,
  9.5 m; the policy sets a height and not a storey count, councils read it
  as two to three storeys, and `feasibility_assumptions.json`'s own
  `roofAllowance` stands where set). An envelope holds more than its
  building, so its floor area is the ratio's and not the volume's: the
  0.8:1 is spread over every storey, each the same share of its plate, and
  the page says what share of the envelope that is, and that the plan
  inside it (its depth, its courts, its apartments' sun) is the design's to
  resolve. At Maroubra: an L of three storeys to 9.5 m, 2,457 m² (0.80:1,
  67% of the 3,671 m² the envelope would hold), 28 apartments and 36
  parking spaces. 9.5 m is the policy's limit in R1 and R2: more height is
  a rezoning's, not this path's. (Between the two it was drawn as three
  separate buildings on the office's feasible footprints; that reading is
  gone.)
- *"Can we place the compliance sheet right after the scenario page?"* …
  *"Split solar and shadow with setbacks to two different pages."* …
  *"Make the isometry here for the full half page and remove the plan: the
  plan is visible in shadow. Shadow will be page two."* Every option's
  compliance was one sheet, all of them after the last path: two massings
  105 mm wide over a plan 147 mm high. Each option is now three pages
  running: its spread, the massing alone over the whole right page; its
  **shadow** and separation, the plan the whole page; its **solar
  access**, the two sun-coloured massings one over the other, the width of
  the page each (`deckOrder()`, `complianceSheets()`, `schemeFigures()` in
  `src/render/feasibilitySheet.ts`). The overview's page column follows. Two
  things the larger plan showed are put right with it: a frontage's street
  name, written where its road could not carry it, stood 8 to 14 m off the
  site's edge at the middle of it whatever was there (Glanfield Street, a
  lane, was written across the houses beyond it and through a storey
  number) and now stands 4.5 mm of sheet off the edge, along it to where
  nothing is written; a name along a road is written only where the road
  runs straight under it. And the overview's lot line, which ran into the
  controls beside it with three lots written out, gives several as
  lot/plan (`3 lots: 1/DP965310, 10/DP1118472, 1/DP36591`, `lotsShort()`).
- *"The shadow should be the same scale as plans. Can you merge shadow and
  plans, so the shadow looks more like plan? Also keep the rule with full
  isometry everywhere. If there is nothing interesting for compliance,
  don't show the shadow or plan at all."* … *"The previous shadow was
  better. Just update the scale and colours."* … *"I am not convinced by
  the plan shadow graphics. Can it be the plan like it was before, just
  with shadows? Try different iterations."* … *"Is it possible to make the
  surrounding buildings black and white, without zone? Zones are only
  visible on the second page."* … *"White buildings, hour by hour."* The
  shadow page's drawing went through four versions on the way (the
  report's sun page at 1:1 000; the scheme's shadow alone on the path's
  numbered plan; the sun page in the plans' colours; a board of seven
  shadow styles and three ways of drawing the neighbours). What was
  chosen: the path's plan at the overview's scale, the neighbours white in
  a black line with their street numbers and no zone on them, and every
  building's shadow hour by hour in soft grey layers, the envelope's own
  at 9 am, noon and 3 pm outlined. (The ground coloured by its hours of
  sun, in the solar access diagram's bands, was tried after that: "no,
  colourful shadows are not ideal".) Every path's spread is the isometric
  alone, and a path's only plan is its shadow page, so the paths with
  nothing to test have no plan and no shadow page.
- *"These two are not matching by style or colour. Let's keep the aerial
  map there, but simplify the zoning. For the isometry in the yield
  probably don't show the zoning in 3D, just white neighbour buildings."*
  The overview's plan tinted every lot by its zone over the photograph and
  wrote the zone and height on each, and the page after it drew the town
  in the zones' reds and blues. Now the photograph is the first page: a
  zone is an area inside one line of its colour, its code and height of
  building written once on it, and each lot keeps its street number alone
  (`FEASIBILITY_OVERVIEW_ZONES` drew the alternatives: a light tint in the
  line, the tint alone, or each lot tinted as before; Heron kept its
  hatches. The first page has drawn the site report's plan since 2026-12,
  and the switch went with the zones). And every massing of the deck is a white model, a path's own
  spread as the solar access views already were: the neighbours white at
  their heights, the scheme and what stands the only colours. The zones
  are the overview's alone.
- *"Our site, very thick black. The yellows should be the same
  everywhere."* The site's boundary is one solid black line on every
  drawing of the deck, 1.4 mm on a plan and 1 mm on the ground of a
  massing (`SITE_LINE`; black alone over the first page's photograph too,
  where it stood on a white casing: "no white outlines on black lines").
  It was the accent's, fine and dashed, with a tint of it
  on the ground. And the scheme is one yellow wherever it is drawn: the
  plan's plate is solid (it stood at 55%, paler than the isometric beside
  it), the massing's roof is the colour itself and not lit (`roofFill`),
  the height plane over it has no tint to shift it, and what stands on the
  site takes the same yellow (Canary gave it the deeper of its two).
- *"Do the compliance sheets for every scenario produced … even for
  this"* (the path that rebuilds what stands). Every path with a spread
  has its compliance pages after it: the rebuilt path, which had none
  because its massing is what stands, and a scheme with no apartments,
  which has its shadow page alone with the floor area criterion on it.
- *"The building separation needs to be visible in the drawing. Don't
  put it into text. The shadow of our design should have a different
  colour than the others."* The separations had gone into a table beside
  the plan when the chosen shadow style left the dimension lines off.
  Each is on the plan again, a dimension from the scheme to the building
  near it with what is asked of it (`5.9 / 12 m`), heavier and larger than
  before, and the table is gone. And the scheme's own shadow is the
  style's accent over the neighbours' grey, where the two were one grey.
- *"Don't do white outlines on texts. Not sure with the red shadow or
  yellow. There is some issue with layers on the solar analysis."* …
  *"Try different colours for shadows in plan, context shadow and your
  shadows."* … *"The yellow there is too warm, choose a different yellow
  from the Canary palette."*
  - No word on a plan has a white outline round it: a dimension, a
    shadow's hour, a lot's number and a zone's name are written in their
    ink alone.
  - The scheme's shadow on the plan is the style's blue over the
    neighbours' grey (`ownShadowOnPlan()`), chosen from a board of eight
    pairs: on the accent's red the separations' red figures were lost.
    `FEASIBILITY_SHADOW_LOOK` draws any other pair (`nInk`, `nAlpha`, `own`,
    `oAlpha`).
  - Canary's scheme and what stands are the lemon of its zoning palette
    (`CANARY_SCHEME_YELLOW`, the ePlanning yellow) where they were the
    golden yellow of its ink family; `FEASIBILITY_SCHEME_FILL` draws another.
  - The layers of a massing (`src/render/axonometric.ts`): what is built
    on the site was one item at the site's middle, its buildings in the
    order they were given, and the firmer outline a scene asks round it
    was drawn over the whole drawing at the end. Each building is now
    sorted among the neighbours on its own (the prisms that stand on one
    another together), and its outline is drawn with it, so a building in
    front covers it. At Maroubra the outline of a wall hidden behind No.
    84's roof stood on that roof: a white box on the scheme that was not
    there.
- *"One more try. Use colours for zoning for plan and isometry, but only
  on outlines. Don't make very colourful fills or shades."* The neighbours
  had gone black and white, the zones on the overview alone. They are
  white still, their walls in the model's greys, and each is outlined in
  its zone's colour, on a path's plan and in every massing (`zoneLine()`:
  in Canary the zone's mapped ePlanning colour a step darker, so R2's pink
  and R3's salmon stay two lines; the massing's bold cut made them one
  red, lost against the separations' red figures). The keys name the
  zones by their lines. Heron has none. `FEASIBILITY_ZONE_EDGES=0` draws the
  plain outlines, `FEASIBILITY_ZONE_LINE=vivid` the bold colours.
- *"Can you try to make the shadow on the shadow plan look like this in
  Canary style?"* (a contour plot in reds, oranges and pinks, and a
  shadow-range diagram with each hour's shadow in its own colour). In
  Canary the envelope's own shadow is now contours (`shadeLevels()` in
  `src/lib/solarAccess.ts`): seven bands, the ground in its shadow one hour
  (palest) to all seven (deepest), each a gradient across the day from the
  residential zones' pinks on the morning side to the C zones' oranges on
  the afternoon side (`CANARY_SHADOW_RAMPS`), 9 am, 12 pm and 3 pm named at
  its far end. The neighbours' shadows stay grey, hour by hour; the other
  styles keep the envelope's hours laid over each other in their blue.
  `FEASIBILITY_SHADOW_LOOK` draws the alternatives: `"ramp": "warm"` (cream to
  red, which runs into the scheme's yellow), and `"ownStyle": "sweep"`,
  each hour's shadow in its own colour, outlined and named (`"ramp":
  "pink-lilac"` or `"yellow-red"`).
- *"Don't do yellow buildings anywhere."* … *"Colour should have only
  what we really care about in a drawing; the rest can be black and white
  in the yield, or have colourful outlines, but not fills."* What is built
  on the site, a scheme and what stands, is white in a black line in every
  style and on every drawing (`BUILT_FILL`, `BUILT_LINE`): the homes white,
  shops and offices a light and a mid grey; it was Canary's yellow,
  Flamingo's salmon, Kingfisher's pale blue. In a massing it has a heavy
  black outline (`silhouette`, always on in the feasibility), so it stands out
  in the white town. The tiers' envelopes and badges are grey, and no key
  fills a swatch with a colour. What keeps a coloured fill is what the
  drawing is about: the scheme's shadow on the shadow page and the
  facades' sun on the solar access page. Outlines keep theirs: the zones,
  the separations, the height plane. `FEASIBILITY_SCHEME_FILL` draws the homes
  in a colour again, to compare.
- *"Try colourful shadow with neighbour buildings too."* … *"Make the
  dims there black."* `FEASIBILITY_SHADOW_LOOK` can draw the neighbours'
  shadows as contours too: of their own under the envelope's (`"ground":
  "contours"`, in Canary's blues, `"gRamp": "blue"`), or every building's
  together as one set of contours in
  the envelope's pink to orange, its own reach outlined (`"ground":
  "all"`). By default they stay grey, hour by hour: the colour is the
  envelope's. The separations on the plan are black (`DIM_INK`), dashed
  where only a blank face holds; the criteria table marks each.
- *"Try to make a colourful volume shadow here, don't use grey."* On a
  path's own spread the white model's walls are shaded toward a colour,
  not toward black (`shadeInk` on a prism in `src/render/axonometric.ts`):
  a wall full to the light stays white, one turned from it takes the ink,
  its hatch and storey lines a deeper cut of it. Each neighbour's ink is
  its zone's colour lightened, what is built Canary's light blue
  (`isoShadeOf()`). The solar access views keep the neighbours neutral:
  their colour is the facades' sun. `FEASIBILITY_ISO_SHADE` draws the others:
  `blue` (every wall the light blue), `warm` (the shadow plan's peach),
  `grey` (as it was).
- *"Is this in the Canary palette?"* … *"Swap for Canary, please."* The
  colours were steps between Canary's: zone outlines a shade darker than
  the mapped colour, walls a shade lighter, seven contour bands with five
  in between. They are now exact swatches: a neighbour's outline and its
  shaded walls its zone's mapped ePlanning colour (R2 `#ffa6a3`, R3
  `#ff776e`, E2 `#b4c6e7`; the lines a little wider to carry the lighter
  ones), what is built shaded in Canary's mid blue (`#b4c6e7`), and the
  contours four bands of two hours (`CONTOUR_HOURS`: one or two, three or
  four, five or six, all seven), the residential pinks R5, R2, R3, R4 on
  the morning side and the C zones' oranges C4, C3, C2, C1 on the
  afternoon side (`CANARY_SHADOW_RAMPS`), the hours named in Canary's text
  inks. The sweeps run through swatches too (`CANARY_SWEEPS`).
- *"This colouring, this shading style would be better for Kingfisher;
  Canary has different colours … more colour, like this"* (with Canary's
  solar view). Each style now has its own zone tone (`zoneTone()`):
  Kingfisher takes the mapped ePlanning colours as they are, the soft
  look the Canary isometric had (R2 `#ffa6a3`, E2 `#b4c6e7`), on its zone
  lines, plans and walls, its built walls the light blue; its own olive
  and magenta lines are gone. Canary takes the same hues at the
  saturation of its sun colours (`vividZone()`: R2 `#ff6d68`, R3
  `#ff473b`, E2 `#6a9cf7`; lighter zones stay lighter), on every line of
  the deck and the massing's walls, its built walls its sky blue
  (`#7fa8ff`). `FEASIBILITY_CANARY_ZONES=pastel` draws Canary as it was a round
  ago, `grey` with grey walls.
- *"For shadow of neighbour show only 9, 12 and 15 hours."* The shadow
  plan draws the neighbours' and the scheme's shadows at 9 am, 12 pm and
  3 pm alone, as a shadow diagram is lodged, each layer a firmer tone
  (`THREE_HOUR_ALPHA`); the tables still count every hour.
  `FEASIBILITY_SHADOW_LOOK='{"hours":"hourly"}'` draws the seven again.
- *"The colours for Canary are still off. Please use the same colours you
  use for the isometry in the report."* Canary's town takes the colours
  of the report's built form page (`zoneTone()` `bands`): each neighbour
  in the colour of its storeys (blue one or two, green three or four,
  yellow five to eight, red above: `massingInks().bands`), on its outline
  and its shaded walls in the isometric, whose key names the storeys;
  what is built is shaded in the site's colour, as that page draws what
  stands on the site. Its zones keep their mapped ePlanning colours where
  they are drawn as areas, on the first page. The scheme's three shadows
  are each in a colour of their own, that page's yellow to its red
  (yellow 9 am, orange 12 pm, red 3 pm), outlined and named; the contours
  in the ePlanning pinks are still to be had (`"ownStyle": "contours",
  "ramp": "pink-orange", "hours": "hourly"`). `FEASIBILITY_CANARY_ZONES=vivid`,
  `pastel` or `grey` draw the earlier looks.
- *"Keep the outlines of building black there"* (Canary's shadow plan),
  then *"also please make the other building and their shadow blue, as an
  option to check"*, *"please fill the inside of building with colour
  too, unrelated to zones"*, *"remove the numbering from inside of the
  buildings"* and *"make our shadow one colour, same as the other shades,
  but shade of our building will have contour."* Canary's shadow plan is
  now one blue, the report's (`"town": "blue"` of the page's look, its
  default): every other building filled solid in it, the colour of its
  own line (*"the fill of the building should be same as contour"*;
  `FEASIBILITY_TOWN_FILL=0.5` draws a paler fill), whatever its zone or its
  storeys;
  their shadows at the three hours in that blue; no street number on a
  lot; and the scheme's own three shadows in the same blue, each told by
  a solid dark line round it and named at its far end. The storeys'
  colours are its isometric's alone. `FEASIBILITY_SHADOW_LOOK='{"town":"plain"}'`
  draws the buildings white in a black line with their numbers, the
  shadows grey and the scheme's three in yellow, orange and red, as they
  were.
- *"The Kingfisher isometry has different trees and people normally."* A
  path's own spread keeps the style's trees, people and traffic
  (`entourage: 'style'` on a white model in `src/render/axonometric.ts`):
  Kingfisher's canopies on their stems, its figures and its drawn cars;
  Canary's green crowns and its traffic in colour. The ground, the
  streets and the buildings stay the white model's, and the solar access
  views and the views from the sun stay white throughout.
  `FEASIBILITY_ISO_ENTOURAGE=white` draws the white trees again.
- *"Please add sun eye views"*, with a sheet of one: *"it should respect
  the style, but the layout could be pretty much like this."* A page
  after each option's solar access: see "From the sun" above.
- *"Maybe in this feasibility exercise it is not really important what
  zone you are in, but how many units are in, how much the building is
  worth, what are the LEP + 30 height. Maybe we should rethink what we show
  there in isometry and plan, and put it into future scenarios as well
  with our neighbours."* … *"HOB limit in the area is the other important
  scenario"* … *"LEP + 30 in reasonable cases."* The land page, the
  neighbours' futures under the policies and the bonus, and the massing's
  white town with its strata and its blue futures: see "The land round the
  site" and the future context above.
- *"Please take a different site for testing, with higher density. Don't
  show future context for stands today. The future context should be the
  same rule for our site and the other site: if we go LEP + 30 there
  should be applied for neighbours. For amalgamation we should apply
  amalgamations of small sites together."* The neighbours' futures by the
  rule of each path, none round what stands today, and small sites joined
  up to six lots: see the future context above. The denser test site is
  6, 8, 10 Mary Street, Lidcombe (Cumberland LEP 2021: R4, 29 m, 2.2:1,
  three house lots of 2,249 m² as one, in the Lidcombe TOD area).
- Found on the way to that site: Overture's footprints had stopped coming.
  The release written into `src/py/overture_buildings.py` and
  `overture_footways.py` (2026-09-23.1) was retired, as Overture keeps only
  its last two, and every scan failed with "no files found", so the decks
  fell back to OpenStreetMap alone without saying why (129 buildings at
  Lidcombe against 304, and 177 footprints traced from the meshes against
  12). The scripts now list the bucket and take the newest release
  (`latest_release()`); `OVERTURE_RELEASE` still names one.
- On the Lidcombe deck: *"that is good, I like that. Just there is a small
  mistake on a volume there. In solar analysis, make all surrounding
  buildings grey. The site line and volume lines seem to be too thick,
  there is an issue with layers too. Make the sun eye view graphics on the
  whole page, similar to the reference I gave you: the numbers in the top
  left and the rest are seven squares, three on top, four on the bottom."*
  - **The volume.** Storeys 1 to 4, 24 m wide, were a perimeter round a
    slot of 6 m, and storeys 5 to 8, set further back and 18 m wide, one
    solid bar over it: four storeys round a covered shaft, its walls
    counted as facades with no sun. A courtyard the tier above covers
    whole is now filled (`computeFeasibility()` in `src/lib/feasibility.ts`; the tier
    is `held: 'deep'`, and the building-depth row says its plan is to
    design). The scheme there is 7 storeys where it was 8, the same floor
    area, and 84% of its facade has its sun where 66% had. A traced
    plate's corner is one point: the tracing left two a step apart, drawn
    as a heavy broken line down the corner (`tidy()`).
  - **The solar access views and the views from the sun.** Every building
    round the scheme is a light grey, no zone's or owner's colour on it.
    The site's line, the outline round what is built and its edges are set
    on paper, in millimetres (`SOLAR_LINES`): a width in the drawing's
    metres came out several times as heavy on a view framed close. No
    height plane and no envelope line is drawn there: dashed, over
    everything, they crossed the volumes they stand behind.
  - **The views from the sun** fill the whole spread: a grid of eight under
    the heading, four across and two down. The first cell holds the share
    of the facade with its hours, the facade in sun hour by hour, the key
    and how the views are made; 9, 10 and 11 am stand beside it, 12 to
    3 pm under. The page has no other text.
- *"1. Do this with lower opacity"* (the overview's lots filled by their
  zone): `ZONE_AREA_FILL` is 0.3 where it was 0.5.
- *"2. Make the neighbour building and their shadow grey, our building
  with colour"* (Canary's shadow plan, the town and its shadows one blue):
  `"town": "grey"` is Canary's default now. Every other building is a
  solid grey (`TOWN_GREY`), their shadows grey, the scheme filled in its
  colour (the site's, as its walls are shaded in the massing), and its own
  shadow the same grey with a line of that colour round each hour, named.
  The separations' figures keep off the coloured building.
  `"town": "blue"` draws the blue plan again, `"plain"` the white one.
- *"3. Would it be possible to sketch a simple plan of our building,
  according to the plans I provided before: single-loaded, double-loaded
  volumes?"* On a path's shadow page, beside the plan: "Typical floors · a
  sketch" (`floorSketches()`). A tier whose plate is one bar is drawn to
  its own length and depth: 13.5 m deep or less, a row of apartments off a
  gallery along one side; deeper, two rows either side of a corridor that
  stops short of the ends, the lifts and stairs crossed at its middle. The
  apartments a floor are the study's own (the tier's floor area a storey
  over its average apartment), so the sketch and the schedule agree. A
  plate that is no bar (an envelope's L, a perimeter round a courtyard)
  has no sketch, and what stands today has none. A diagram of how the
  plate could be planned, and the page says it is not a design.
- *"The grey is too dark, it should look like the grey in isometric views.
  Is it possible to draw the typical sketch directly inside the plan?
  Maybe the shadow plan should be separate. I don't really know."* The
  grey town on Canary's plan is the light grey of the solar access views'
  town in their grey line (`TOWN_GREY`). The lowest tier's typical floor
  is drawn inside the building on the plan, cut to its plate, the tiers
  over it a dashed outline (`layout` on `planView()`; `floorBars()` and
  `floorParts()` are shared with the sketches beside the plan;
  `"layout": false` in `FEASIBILITY_SHADOW_LOOK` leaves it off). A plan page
  and a shadow page apart were drawn for Z. to compare with the one page.
- *"Yes split them."* A tested path has two pages where it had one:
  **its plan** (`…_plan_and_separation`: the typical floor in the
  building, each lot's street number, each separation dimensioned, the
  sketches of its floors beside it, the separation's criterion) and
  **its shadow** (`…_shadow`: every building's shadow at 9 am, 12 pm and
  3 pm, the scheme solid, the overshadowing's criterion and the shadow it
  adds). Then its solar access and its views from the sun: five pages a
  path with its spread. `PLAN_LOOK` and `SHADE_LOOK` in
  `complianceSheets()` are the one look with what each page leaves off;
  `keyOf()` writes either page's key.
- *"Lay out the L as two wings."* A plate that is an L (`ellOf()`: three
  corners of its least rectangle built and one not, its inner faces read
  at their middles so a splayed end or a corner cut off the inside does
  not move them) has a typical floor too (`ellParts()`): a row of
  apartments along each outer face, round the corner, where the largest
  turns it; a second row across each wing's corridor (a gallery where a
  wing is 13.5 m deep or less); the lifts and stairs at the corner, on
  the inside, where the corridors meet. Its sketch is drawn the way it
  lies on the plan, to the nearest quarter turn, not mirrored. A sliver
  of a light well in a plate (under 6% of it) no longer leaves it
  without a floor.
- *"The black site border line is too thick. I think the border of the
  site is drawn differently, usually with a red centre-dot line, please
  check it."* It is: the site analysis sheet draws the boundary as a red
  dash-dot line (`siteDash` in its look). The feasibility's `SITE_LINE` is now
  that chain line in the site's own red (`tpl().site`), 0.7 mm on a
  plan, 0.6 mm on the ground of a massing and finer on the views framed
  close, its dashes set on paper; it was one black line, 1.4 mm ("our
  site, very thick black").
- *"This does not work. I think all the plans should sit on the right
  without wide context"* (of the floors sketched in the plan page's text
  column beside the plan of the neighbourhood); *"thinking if plans should
  be visible in some exploded isometry"*; then, of the floors alone
  lifted over a ground cut to a rectangle, *"this does not work I
  think"*, of the plan in its neighbourhood *"this was more successful I
  think"*, and of the isometric *"but finish this"*. So the plan page is
  the plan again (the typical floor in the building, the lots' numbers,
  the separations) with its criterion alone in the column, and a path
  with a floor to draw has a **floors page** after it (`…_floors`): its
  scheme as an exploded isometric (`explodedFloors()`), in the massings'
  own projection, standing on its site and taken apart tier by tier.
  A tier is a volume, its walls ruled storey by storey, its typical
  floor on it in the colours of its bedrooms; the buildings next to it
  lie flat on the ground with a north point (they now stand at their
  heights, see below); each tier is named beside
  it with what a floor holds (it now carries a number, the table what
  the name said: see below), and the column lists the floors.
  `FEASIBILITY_PLAN_FLOORS=flat` draws the floors as flat plans, one over the
  next, in the isometric's place.
- *"Are you able to create units inside using this library?"* (a set of
  unit type sheets). Yes: a floor of the
  exploded isometric is planned with a **unit library** where
  there is one. `scripts/unit_library/import_units.py <sheets.pdf>` reads
  the Archicad unit type sheets (one type a page at 1:100, its layers
  kept in the PDF) into `library/units.json`: each type's number, its
  bedrooms and areas from its title block, its module (party wall to
  party wall, corridor wall to facade) from its dashed grid, and its
  walls, doors and windows, fixtures and furniture as paths in metres,
  the dimensions and the grid taken off. It notes where a type can stand:
  between two neighbours, at a corner, or through the building.
  `src/lib/unitLibrary.ts` reads that file (`UNIT_LIBRARY=<file>` names
  another, `UNIT_LIBRARY=0` plans without), and `libraryBar()` and
  `libraryEll()` set the study's mix along the corridor with its types
  (how a floor is filled is two notes on); a kind no type fits keeps a
  plain slot; a floor the library cannot plan is the diagram it was. Each used
  type is one SVG symbol in its own metres, set where each apartment of
  it stands, on a ground in the tint of its bedrooms; the names, the
  table and the sources named the types (no page does now, see below).
  Not yet placed: types that run
  through the building, two-storey types, and an L with a wing off a
  gallery. **`library/units.json` is committed** (Z. 2026-12: *"i need
  the plans to be working now. it doesnt matter the github is public. you
  can use these documents"*), so the pictures GitHub draws for the website
  and the server's image plan with it; the rest of `library/` stays out of
  git, and the tests use a made-up library
  (`test/fixtures/unit-library.json`).
- *"It has to be a bit more complicated than drawing on slab. Make it
  really axonometric spaces"* (of the library's plans laid flat on each
  tier's floor; with two cut-away axonometrics of houses beside it). A
  tier whose floor is planned from the library now stands to the floor of
  its top storey, and that storey is **cut 1.2 m over its floor and
  looked into** (`src/render/unitAxo.ts`). A unit's wall fills are joined
  into one mass and stand to the cut, their faces pale, their cut tops
  black; a closed outline of a thing's size stands as a block (joinery to
  a bench, furniture and the balcony's table to a seat) with its own
  linework on its top; doors, windows, rugs and loose lines stay on the
  floor. The library holds plans, not models, so a height is its kind's.
  What hides what is settled on the ground, pair by pair: of two pieces
  that share a line of sight the nearer is drawn later, and the walls'
  tops last. A unit is drawn once for each way it is turned to the eye
  and set where each apartment stands; the lifts and stairs stand as a
  crossed box, and an apartment no type fits as its walls alone. Floors
  planned without a library stay flat on their tiers. The rooms are
  small, so the drawing takes what room it can: a tier's name is written
  before the scale is found and keeps only the width its longest line
  needs, and a scheme of one tier lets its name stand over its far edge
  (Lidcombe's floors went from 1:600 to 1:500, Maroubra's from 1:750 to
  1:600).
- *"It looks good. But couple updates"*: *"missing unit"*, *"missing"*,
  *"its not aligned"*, *"this should sit in volume"* (marked on the
  first floors planned from the library, whose apartments stood at their
  own size in the middle of a plate left open, on top of their tier).
  **A floor now fills its plate** (`libraryKit()`): every row runs from
  one end of its facade to the other and from the facade to the
  corridor. A row's types are pressed or drawn out together, by a tenth
  at most (`UNIT_FIT`; *"if the sizes are not exact, you can scale some
  a little"*), further (`UNIT_FORCE`) only where a place has no other
  type, and the sources then say which. The count is what fills the
  plate: of all the ways the rows can be filled, the floor nearest the
  study's count, then its mix, then the least stretched; where it is
  not the study's count the name and the table give both ("11
  apartments a floor, the study about 10"). A scheme whose floor space
  builds less than its envelope's plate is drawn as the part built, the
  envelope dashed round it. **Corner types stand at a row's free ends.**
  Some are drawn round a corridor's end: their module is set out from
  the corridor's far side and holds the corridor's last stretch
  (`unitNotch()`). Such a type stands only where the corridor's end is
  its row's to turn, the corridor running on into it, and its own ground
  (`unitGround()`) leaves that stretch white; set in a row like any
  other it left a strip of coloured floor beside the corridor. Where an
  end has no corner type that fits, the type that stands between
  neighbours takes it, its end wall blank. **The floor sits in its
  tier**: the tier's walls run up to the cut round it as a 0.3 m skin,
  cut with the floor's own walls, its inner faces behind what stands on
  the floor and its near faces over it.
- *"Add windows to the top visible floor or openings if there is and
  lodgia"*; then *"window sill is missing"*, *"lodgias dont have
  glass"* and *"the balustrade there should be solid"*. The skin is open
  where the type against it is (`unitSkin()`), read along each type's
  own facade: wall where its wall stands; a **window** where it is
  glazed, the wall running on under it to a 0.9 m sill and the glass
  standing on the sill to the cut; a **loggia** where a balustrade's
  ticks run, open over a solid balustrade (drawn 1 m high at first, now
  0.6 m: see below), with no glass. A
  type opens to its facade and, a corner type, to the side it is open
  on; the sides it has a neighbour or a corridor on are wall where they
  are a building's outside.
- *"Dont use these adaptable units there."* The importer marks a type
  drawn with its adaptable layout (objects on its sheet's adaptable-wall
  layer) `adaptable` and keeps the adaptable symbols off every other
  type; `unitFor()` leaves adaptable types out of a typical floor. A
  design places those few.
- *"Add context"* and *"add DIMS"* (marked on the ground of the floors
  page). The ground holds the lots, the kerbs and the buildings round
  the site (at first for 20 to 32 m; now as far as the page reaches, see
  below), each street named along its run. The lowest
  tier's **setbacks are dimensioned** on it, square from each wall to
  the boundary, with the **distance to the building next door** where
  one faces a near wall within 18 m (`EXPLODE_DIM`; now the study's
  separations, on every side, see below); a tier built on
  part of its envelope is dimensioned at the envelope. A setback is
  left off where a building hides it (the names give way to the
  dimensions, see below).
- *"Some walls are to complex, too detailed and complicated, try to
  simplify them please"* (of wall ends drawn with every rebate of a
  door's frame, and a facade with a post at every frame). A type sheet
  is drawn to be read at 1:100; on a floor seen whole a step of a few
  centimetres is a cluster of lines. So what stands is drawn plain
  (`WALL_PLAIN`, `plainRing()`): a step or a fin of a wall's outline
  under 8 cm is taken out, the longer wall staying where it is; a nib
  (as thin as a partition, under 0.25 m long) too; a piece of wall under
  0.04 m², a frame's post, is not drawn, nor a void under 0.1 m²; and
  faces that run on from one another (the chords of a round table) are
  one face with a line at its two ends. Furniture is drawn as plainly,
  and a thing drawn within a larger one (a cushion on its chair) is
  linework on it. A type's walls come to about a third of the edges they
  had. The skin is read as plainly: a pier under 0.5 m between two
  openings of a kind (a frame's post, a party wall's end behind the
  glass) is the openings'; an opening under 0.45 m is wall; a window has
  a post every 1.8 m and no line at its foot; a wall runs on under the
  glass beside it, the line at its end starting at the sill.
- *"Lodgias have balustrades all around."* Every side of a loggia that
  is the building's has its solid balustrade: a stretch where a type's
  facade stands back from the building's line was left bare and is now
  a loggia's, and a loggia that turns a corner takes its balustrade
  round it, with no pier at the corner. Where a type's rooms stand back
  behind such a ledge (its balcony standing out past them), **their
  window stands where the type has it**, on its sill behind the
  balustrade (`unitSkin()`'s `back`, up to `SKIN_BACK_M`): without it
  the room would read as open to the air.
- *"Remove the office name from templates. Dont mention the office."*
  The pages and the sheet styles' notes say "the study's feasible
  footprints", "the author's photographs" and "the design team"; no page
  names whose library or template it is.
- *"Its getting there, but still drawing mistakes. Is it possible to
  draw couple more, or better furniture there?"* (marked: *"chairs are
  missing"*, *"couches are not nice enough"*, *"3d toilet?"*, *"overlay
  issue"*; with a line axonometric of a furnished interior beside it).
  Furniture is now **read from its plan symbol and stands as the parts a
  thing of its kind has** (`src/render/unitFurniture.ts`). A sheet draws
  a symbol stroke by stroke, so the strokes are first joined into
  outlines (`stitch()`); `furnish()` then reads each outline by its
  size, its shape and the lines within it. A chair is a seat on four
  legs with a back, turned from the table it stands at; a sofa or an
  armchair is its back, its arms and its seat between them, a seam
  between cushions; a table is a top on four legs, as high as a table
  one sits at where chairs stand at it and low where none do; a round
  table stands on a pedestal and a foot; a bed is its base, mattress and
  pillows under a bedhead; a media unit carries its screen; a toilet is
  a pan, a basin a slab on the wall (a cabinet under a deep one), a bath
  a tub, a robe a box to the cut with its hangers drawn. A rug stays on
  the floor, and whatever is not recognised stands as the plain block it
  was. Heights are a kind's (`FURNITURE_M`): the sheets are plans. Two
  drawing mistakes went with it. What stood against a floor's far wall
  was cut off along the wall's foot: the clip that keeps a floor's
  furniture inside its tier was one path whose far sides wound against
  its floor and cancelled it; it is now the union of its parts. And a
  part that stands wholly on another (a top on its legs, a pillow on its
  mattress) is drawn after it whatever the ground says.
- *"Simplify this. Remove the mension of adaptable units or libraries"*
  (of the floors page's note). The note is a third of its length: how
  the plates are planned ("with typical apartment types, as near the
  study's count and mix as fills the floor"), what is owned up to where
  it applies (a count that differs, an envelope built in part, a type
  stretched), the cut, and that it is not a design. Neither the note,
  the key, the headline nor the drawing speaks of a library or of
  adaptable types.
- *"Draw much wider context please"*; *"it should fill the half page"*.
  The town is drawn **wherever on the drawing's half of the spread it
  falls** (`EXPLODE_VIEW_PAST_MM`), not for some metres round the site:
  the page is read back onto the ground once the scale is found, and
  every lot, kerb and building of the bundle that comes onto it is
  drawn, every street on it named. The scale is still fitted to the site
  and its tiers; the town runs on past them to the page's edges.
- *"The dims number should be isometric too. Not only rotated, by
  tilted."* Lettering on the ground now **lies on the ground**
  (`lying()`): a dimension's figure and a street's name have their line
  along their way as the eye sees it and their uprights along the ground
  square to it, sheared as the ground is, at a size that keeps a
  letter's area; a dimension's ticks are oblique on the ground the same
  way. A figure that would sit astride the site's boundary moves along
  its line to the end that is clear of it. A setback's figure is set on
  its own line, between its ticks, wherever the line is long enough for
  it: over the line, or below it where a tier would stand before its
  letters over it. Lidcombe's 6.1 m, off a tier's corner, had its figure
  set past the line's far end instead, beyond the boundary, on a
  neighbour's ground line, which gave way round it (`linesClearOf`) and
  read as broken; it now lies under its own line.
- *"Are you able to make internal wall thinner so the units are more
  visible and balustrades lower?"* A unit's walls are **drawn thinner
  than they are built** (`WALL_THIN`, `thinWalls()`), where they stand:
  a wall thicker than 0.19 m (a party wall, a corridor's wall) loses
  0.07 m from each face, any other (a partition) 0.02 m, so a 250 mm
  party wall is drawn 110 mm and a 100 mm partition 60 mm. A wall is
  thinned about its middle, so a party wall two neighbours each draw
  still meets itself; one with a face on an edge of its module (a
  corridor's wall) keeps that face and is thinned from within, so no
  strip of the apartment's colour is left in the corridor. A partition
  that ran into a party wall is run on, no wider, to the wall's new
  face. The building's skin, the lifts and stairs and the reading of a
  facade (`unitSkin()`) use the walls as built. A loggia's **balustrade
  is drawn 0.6 m high** (`BALUSTRADE_M`), not the metre it is built, so
  the rooms behind it are seen over it.
- *"I think this is wrong the volumes should be merged"* (of two volumes
  each named "Storeys 1–4", one lifted over the other). They were the
  two buildings of a scheme reshaped to comply, side by side on the
  site, and the drawing lifted every tier over the one before it in the
  list. A tier is now lifted **only over tiers whose storeys end below
  its own**: buildings of the same storeys stand on the ground together,
  each where it is on the site. Two that are alike have one name ("two
  buildings alike, each:") and one row in the table (its plate "23 × 18
  m, two buildings alike"); a tier over two buildings is lifted clear of
  the one it stands over.
- *"Can you also show the isometric plan views with 3D context? As we
  have in other layouts?"* The town under the floors was flat: lots,
  kerbs and footprints. It is now **the massings' town, standing**
  (`massingScene()`, `drawAxonometric()` with the floors' own fit, its
  `fit`): the buildings round the site at their heights, the streets
  kerb to kerb, the lots, trees, traffic and people, as far as the half
  page reaches. The tiers that stand on the ground are handed to it and
  drawn in their place among the buildings (`inserts`), so a building in
  front of the scheme is in front of it and one behind is behind it; the
  lifted tiers, the dimensions and the names are over the town. The
  buildings are the shadow pages' grey (`SOLAR_TOWN`; Heron's line model
  white): on this page a colour is an apartment's kind, and Canary's
  yellow town would be its one-bedrooms' yellow. No tree, vehicle or
  person stands under a dimension or a street's name (`keepClear`).
  Kingfisher's two-bedrooms are the orange its low density housing is
  drawn in (`bedInks()`): its centres' coral was white on a floor, and
  of its three-bedrooms' hue.
- *"Is it possible to show somehow in this axonometric view the
  separation on all sites?"* One distance to a neighbour was drawn, on
  the side facing the eye. The page now draws **every separation its
  plan page measures** (ADG 3F-1: the nearest points of a tier and each
  building round it, in the storeys they share), the distance over a
  fine line and "min 12 m" under it, dashed where it holds only with one
  face blank. One is drawn on the ground where the eye sees it. Where a
  building hides the ground between the two, it is **drawn higher**, at
  the first height it is seen whole: level with the roof of the building
  it runs to, or with the floor looked into, a dashed line dropping from
  its end to that building where it stands over it. A lifted tier is
  lifted clear of a separation drawn behind the tier under it
  (`sepRoom()`); a figure is set where no building hides it and no floor
  lies under it; the tiers' names are set after the dimensions and give
  way to them. The key says where a separation is drawn raised. As on
  the plan, one that holds and runs on through a nearer building,
  itself dimensioned, is left off; the plan's distances to what the
  neighbours might build are the plan's alone, the town here being the
  one that stands. A review of the round then found, and the page now
  holds to: **no separation is left off for want of a clean place for
  its figure** (a tall block close behind the scheme left none: the
  figure is set where it can be, `must`); the shortest is placed first,
  and one is left off as running through a nearer building only when
  that nearer one was in fact drawn, and then wherever along its wall
  the nearer one is dimensioned: the line is read against that
  building's footprint (`lengthInside()`, a metre of it inside), not
  against the end of the nearer dimension alone (a last check of the
  renders found 16.4 m, holding, drawn across a building that stood
  8.3 m away, its own figure 6 m along the wall; the plan page had the
  same); a name is kept off a corner of the site the eye sees, the
  boundary being read at its corners; the north point is kept within
  the drawing where north points down the page; the key's swatches show
  a dashed separation, and a building dashed, only as the page draws
  them; a figure is kept off the site's
  boundary line at any height, off a lift line and off a tier's outline
  where another place serves, and lies on a **white halo** that stops a
  line under its letters (none where it lies on a neighbour's grey
  wall; the halo has since come off, see below); a separation measured from a lifted tier is drawn at that tier
  and the key says so; the key says a tier is "lifted clear of the tier
  under it" only on a page where one is; the lots the site is made of
  are left to the plan, the site here one piece of ground in its
  boundary. *"Dont measure building diagonal from corner to corner. its
  not important. only ortogonal neighbours"*: a separation is measured
  only to a building that **faces a wall** of the scheme (see Separation
  below), so the figures that ran from a corner of the scheme to a
  corner of a building on its diagonal are gone from this page, its plan
  and its counts. A second review then found, and the page now holds to:
  a street is named on **any piece of it in view**, the longest first (a
  street the site fronts went unnamed, its longest piece behind the
  town's buildings); a dimension is drawn on the ground only where its
  **whole run** is seen, a step under a metre apart (three points of it
  let one through that ran over a roof corner); a tier's name has its
  leader from the **part of it that is built**, a dot at its end on the
  corner, broken where a dimension's figure lies on it, and no tree,
  vehicle or person stands under it; a separation drawn at the cut from
  a loggia, whose balustrade stops under it, drops a short dashed line
  to the balustrade; of buildings side by side the
  headline and the table say the floor is one building's ("in each of
  two buildings alike", "4 each"); the drawing is called an **exploded**
  isometric only where a tier is lifted; the key keys only what the page
  draws (a separation dashed for a blank face, a building dashed for a
  height not recorded, the lift lines), and says a separation is
  measured from the envelope where a tier is built in part of one; a
  lift line stops short of a figure lying on it; the note under a figure
  on a neighbour's grey wall is in a darker ink; a separation to a block
  that stands over the tier's cut between the eye and the scheme is
  drawn level with that block's roof, a dashed line down to the tier (it
  was left off whole), and one hidden at every height is counted in the
  key as on the plan page alone. In Heron the floors are
  greys by bedrooms (`HERON_GROUND`), and the north point stands on a
  white plate in every style.
- *"These should sit probably somewhere else. Look to the report -
  transit for example to see how its solved. Or it may be on the left
  side"* (of the white plates that named each tier beside the drawing,
  their leaders running across it); *"remove this names. Dont mension
  the plan library i gave you"* (of the types' numbers written on those
  plates); *"for canary, I want the inside furniture to have colour too.
  The colour of the type of the flat … colourfull inside as we had it
  everywhere else"* (with three isometrics in flat colour); *"no white
  outline for text"* (of a separation's figure). The drawing writes no
  name now. **A tier carries its number in a ring** (`setBadge()`,
  `EXPLODE_BADGE`), the report's way with its stops and the number the
  tier has on the plan and in the schedule: on the longest wall of it
  that has room and that the eye sees, the ring whole inside the wall,
  clear of the dimensions, the lift lines and the site's corners, and of
  any building of the town or tier of the scheme that would stand in
  front of it; a smaller ring where the wall is low; and where no wall
  serves, beside the tier's right-hand corner on a short tick. What a
  plate said is the **table of typical floors** in the column: a row a
  tier, its number first, then its storeys, its plate, how it is
  planned, what a floor holds and its apartments by kind, each with its
  swatch; two buildings alike are one row under both numbers. With no
  column of names to keep, the drawing has its half of the spread across
  (Lidcombe's first two schemes went from 1:600 to 1:500). **No type's
  number is on a page or in its markup**: an apartment is "a 2 bed", a
  stretched one "a 2 bed plan", and the symbols are keyed `t1`, `t2`,
  by their place in the file. In **Canary the furniture and
  joinery stand in their apartment's colour** (`standInks()`): the
  kind's full colour on top and a darker cut of it (`CANARY_STOOD`) on
  the sides turned from the light, on the floor's paler tint, between
  white walls; the key's and the table's swatches show the two. The
  other styles keep them white. (So Canary's floors still are where no
  manner is named for them; its own manner, which its decks draw, has
  them white again and the seats red, below.) **A figure has no
  outline**: it lies on
  the drawing in its ink alone, and a wall's storey rules stop short of
  a figure that lies on the wall (`clearOfFigures()`), as a lift line
  does.
- *"the tree here is wrong. the overlaing issues. please try to solve it
  once for all. its reaccuring"* (Z., 2026-12, of a tree in the notch of
  an L-shaped building drawn over the wing in front of it). Whole things
  had each been painted by one depth, the depth of a middle, and of two
  things that hold each other one depth is wrong somewhere. The floors
  page now paints by the town's own rule (`render/occlusion.ts`): **every
  tier, on the ground or lifted, stands in the town** as one of the
  things that stand, so a building nearer the eye covers a lifted tier
  as it covers one on the ground. In a tier the walls, the skin's faces
  and the bands are painted in the order their faces stand, and what
  stands on a floor that is looked into (`unitSolids()`: each run of a
  wall's faces, each thing that stands, a table's legs as posts) in the
  order of what stands, cut where two hold each other. **What is written
  over the town is drawn after it**: the dimension lines and their ticks,
  the witness, lift and foot lines are each cut where the town or a tier
  hides them (`floorNoteCuts()`). **A figure is never cut**: its whole box
  is read against the solids, and where any of it is hidden it moves to
  its dimension's next place, or is not written (a separation that ran
  along a wall had its figure written on the wall, where the wall hides
  it; it now lies at the cut, where it is seen). The solar page's small
  axonometries paint each tier of each building by the same rule, and
  Flamingo's fences stand among what stands as thin solids, where they
  lay on the ground under it (a car behind a fence was drawn over it).
  `test/overlap-decks.mts` checks every 3D drawing of three sites' decks,
  the solar axonometries and what the floors page writes over its town
  among them, point by point against the true lines of sight. On
  Kingfisher's decks it holds that nothing is painted over what stands in
  front of it, of two points of the check's grid (a quarter of a
  millimetre) or more, but for a crown that runs into a solid and a
  glass's tint over a picture (wrong over no more than the smaller of the
  two ways it can be painted). **A tree is decided against a whole
  building as it is drawn**: each wall turned to the eye and each roof is
  taken whole, never the convex pieces the order cuts a footprint into,
  so a picture is cut only along a line that is drawn (an edge of what
  hides it, or the frame), never down its card's plane through a wall or
  a roof, nor along a seam between pieces. Where a crown runs into a wall
  or a roof, and neither is wholly in front, the tree is **taken whole on
  its trunk's side**, by the line of sight through its foot: in the census
  of the decks today Lidcombe's Kingfisher deck has 24 such pairs,
  43.4 mm² of crown drawn whole where the wall stands nearer, Maroubra's
  8, 10.3 mm², Manly's none, every one on its trunk's side. The gate holds
  each on its trunk's side, none grown, and all of them within 5% of the
  baseline's. **A hedge or a fence never cuts a picture**: drawn as a band
  with a rounded top, or as rails and posts, its slab's outline is drawn
  nowhere, so the tree is taken whole on its trunk's side of it (7 crowns
  that run into a hedge on Lidcombe's Kingfisher deck, 3.6 mm², held so;
  37 that run into a fence on its Flamingo deck, 34.5 mm², held to the
  baseline). A fence is seen through: glass it runs through (a lot's line
  under a neighbour's future) is painted after it and cut only along its
  rails and posts, and the check reads a fence in front of glass only
  where it draws. **A vehicle cuts glass only where it draws**: drawn as
  its side profile carried across its width, inside the box the order
  reads it by, it cuts glass behind it, painted after it, only within
  that drawn shape, grown by its line. Cut by the box, a future's foot
  line on Lidcombe's Flamingo massings was taken off past a car's
  bonnet, where only the road shows (0.8 mm, the same line in five
  drawings). The check reads a vehicle in front of glass only where it
  draws, as it reads a fence. **Two buildings each in front of the other** (one
  wrapped round a stepped corner of the other, in front of it beside the
  corner and behind its step past it): the one in front over more of the
  paper is painted after, cut where the other's step stands in front of
  it. Left to the order the rest of the town gave them, the wrapped one
  was painted first in a drawing of Lidcombe's Kingfisher fixture and the
  other was cut by it along a seam of its own through the corner, where
  nothing is drawn (2.35 mm). **A ring of rules gives way within itself**:
  where the rules hold each other in a ring (a hedge behind one tree's
  foot and before a nearer tree's), one of the ring's own rules gives
  way, and what the ring holds back waits for it and is painted after it,
  as the rules ask. Taken first instead, a tier lifted in front of such a
  ring on Lidcombe's affordable housing bonus floors cut the hedge and a
  tree where no line of it is drawn. **A line written over the drawing
  is judged where it runs**: each track across its stroke is hidden by
  what stands nearer than the line itself where both are seen there, so
  a wall the line runs along a hair behind hides all of its stroke, cut
  along the wall's edge. Each track read at its own point at the line's
  height, a dimension run on past its tick into a tier on Lidcombe's
  Kingfisher reshaped floors was cut lengthwise on the wall's face, where
  nothing is drawn (0.35 mm). **A line crossed by a nearer one is cut
  under the nearer's ink alone**, across its stroke along the edges of the
  nearer's, the lines drawn. Cut across a gap its own half width wider
  each side, the nearer's ink did not reach the gap's edges: on
  Lidcombe's affordable housing bonus floors in the overlap fixtures, a
  dimension's tick crossed by a lift's line was cut where nothing is
  drawn (0.35 mm), and a building behind it showed in the gap.
  `test/overlap/seams.ts` reads where every cut runs
  against what is drawn, and the deck check holds it: on Kingfisher's
  decks no picture is cut where nothing is drawn, nor anything along a
  card's plane on a wall or a roof, a seam between one building's convex
  pieces, or a cut that breaks a ring. Where a neighbour's future's glass
  runs into a building, the line where the two meet is drawn in the
  glass's own line, its crease, and the glass is cut along it; not drawn,
  that cut ran along a line drawn nowhere (about 470 mm on Maroubra's).
  What is left on Kingfisher's decks is held to the baseline, none new
  and none longer: on Lidcombe's, Maroubra's and Manly's, none, nor on
  any other deck. Every other deck's
  pairs and stretches are held to its baseline the same way, none new and
  none grown.
- *"Can you draw the lodgia all around?"* (of a balcony at a corner of
  a building: its balustrade ran along the facade and stopped at a blank
  wall on the building's end). Three things kept a corner's balcony from
  being read round it. A type's own outer line is read along the
  building's only where the two stand close, and a plate is not its
  bar's rectangle to the centimetre: a line 0.9 m off was not read at
  all, and the side was wall. It is read within 1.2 m (`SKIN_SNAP_M`).
  A side a type has a neighbour on was wall whatever the type drew;
  where that side is a building's outside and the type draws a
  balustrade along it, it is a loggia's there (`BLIND_RAIL`), and wall
  where it draws none. And **a balcony at a corner turns it**
  (`SKIN_TURN`): where one side of a corner is a loggia and the other
  wall, the wall is opened from the corner as far as the balcony is
  deep, over the same balustrade, and the two meet at the corner. The
  depth is the type's own (`unitSkin()` reads it to the wall or the
  glass of the room behind, taken over the first 1.5 m from the corner;
  under 0.9 m is not a balcony's, and no more than 4 m is opened). This
  is the drawing's rule, not every type's: a type that draws its party
  wall on past its balcony is opened there too. A tier's wall stands to
  the floor that is looked into, not to the cut, so no wall's end stands
  over a balustrade at a corner; its top storey's rule is its head.
- *"Something like this for kingfisher"* (a two-ink print: blue line,
  yellow boards, red seats), *"something like this for flamengo"* (a
  fine coloured line on white, nothing filled), two more isometrics (a
  black line on flat pastel planes; a soft illustration with no line at
  all), and *"flamengo or kingfisher. Draw them all and then lets
  compare them"*. So the floors drawing has **manners**
  (`render/floorManner.ts`): a manner is that one drawing's inks and
  nothing of its geometry. **`print`**: everything in one blue line, the
  cut walls solid blue, a two-bedroom floor of yellow boards, a
  one-bedroom of blue dots, a studio a blue grid, the seats red, the
  shade a grey violet. **`planes`**: a black line, each kind of
  apartment a pale flat floor, its furniture in a saturated colour by
  what it is (a chair red, a sofa blue, a counter orange, a bed
  yellow), the lifts grey, the town white on a pale teal ground.
  **`line`**: a pale blue line and no fill; what stands in an apartment
  is in the line of its kind and its floor is stippled in it; the town
  is a dotted grey ghost, its trees a green line. **`paint`**: no line;
  every face a flat pastel, the walls white on top and grey on their
  sides, a counter teal, the facade beige, the town a warm grey. The
  four compared, each style was given one in its own colours
  (`FLOOR_MANNER_OF`): **Flamingo** the paint, *"I need this in
  flamengo colours and flamengo trees and people if possible"* (each
  kind's floor a pale cut of Flamingo's colour for it, its furniture
  that colour, a counter teal, the facade its peach, the site its
  coral; the town a pale grey on its cream paper with the style's own
  flat teal trees, its people and its traffic in line:
  `town.entourage`), then, of two illustrated towns, every face flat
  in its colour inside a dark outline, *"keep there outlines, just not
  black"*: every face, the furniture, the cut tops, the roofs and the
  town's buildings outlined in the navy of Flamingo's transit
  (`outline`), its kerbs a pale cut of it, and the line its people,
  its traffic and its paper trees are drawn in that navy too
  (`tone.pen`), nothing in black; then, *"incorporate those changes
  into yeild sheets to = the neighbours stay neutral though"*, the
  massing pages' two colours and busy ground: each tier's lit walls a
  half cut of the massing peach and the walls turned from the light its
  rose (`duo`, `duoShade()`), lighter than the massings' so the dark
  separations written on them read, each wall's storeys ruled in a
  deeper cut of its own colour; under the town the coloured roads, the
  footpaths, the yellow dashes, the hills, bushes and tufts, the fences
  and the animals (`town.busy`, `AxoScene.busy`), keyed as drawn for the
  picture; the neighbours in the pale grey all the same, none of the
  massings' coloured town (`FLAMINGO_GROUND=plain` leaves the ground as
  it was); then, with a close crop of the town its massings once drew,
  *"ok. in flamengo. make the colours of units inside more funky. use
  this colour pallete to show unit size - beds"*: each kind takes one
  pair of that town's colours (`FLAMINGO_KINDS`), its floor the lighter
  and all that stands on it the stronger, its counters too, and no
  longer a pale cut of Flamingo's own colour for it (see "Flamingo's
  apartments by size" above); **Kingfisher** the line, *"this is gonna be
  kingfisher. use its colours"*, then *"for kingfisher use a bit
  thicker lines and no black. every line there should follow the
  pallete"*: every ink of the drawing, its key, its table's chips and
  its plate is one of Kingfisher's own (its template's, and its
  salmon), none of its near-black navy or its greys, and every line,
  dash and gap is half as wide again (`weight`), so its pale colours
  carry (the building in its blue, its storeys ruled in its cyan, the
  dimensions and the plate's words in its bus routes' blue, the tiers'
  rings in its salmon). Then, with its two looks offered side by side,
  *"merge everything"*: the town is drawn as Kingfisher's other 3D views
  draw it (`town.own`: each building white in a line of its zone's
  colour, each tree of a few kinds, the ground planted, or with
  `KINGFISHER_TOWN=today`, `KINGFISHER_TREES=ring` and
  `KINGFISHER_GROUND=plain`, grey walls under white roofs, dotted, and
  each tree a green ring; the kerbs orange; each vehicle and person in a line of
  its own colour; the site in the deck's deep blue, as on its plan
  page), and each kind takes the strong colour those views' floors gave
  it, in the nearest of Kingfisher's own (`KINGFISHER_KINDS`: a studio
  its green, a one-bedroom its bus routes' blue, a two-bedroom its
  peach, a three-bedroom its magenta, a four-bedroom its purple), its
  floor's dots and its furniture firm in it and its plan page in a
  light cut of it; **Canary** the print in black,
  *"dont do the blue lines and shades, but do them black so its
  canary"* (one black line, the cut walls solid black, every shade a
  grey of the blue's own lightness, the shadows laid in black, its seats
  its red, a two-bedroom of its yellow boards, a one-bedroom dotted in
  black); then, *"for exploded plans. maybe change the colours of the
  furniture inside so you can clearly see, what unit type is it
  inside"*: each kind has one strong colour of Canary's (`CANARY_KINDS`:
  then a one-bedroom a blue, a two-bedroom its yellow, a
  three-bedroom its red), its beds, tables and seats in it, its floor a
  pale cut of it under the kind's texture, the line and the cut walls
  still black. That
  supersedes the red seats, the full yellow floor and the black dots; a
  floor drawn as slots, with no plans, has each kind's colour in full.
  Then the colours themselves, beside the scheme's yellow walls: *"find
  different colours for unit so you dont use yellow for unit but
  something else"*; *"use orange - dont use blue at all for units"*;
  *"the canary is hard. dont use green to - just warm colours, yellow,
  orange, red please"*. Every kind is a warm colour now, deeper as the
  apartment grows: a one-bedroom Canary's yellow `#ffd400`, its floor
  dotted in the yellow's gold; a two-bedroom, the kind most floors hold,
  an orange `#ff7a00` and not the yellow of the walls round it, its
  floor boarded in a deeper orange; a three-bedroom Canary's red on its
  rose floor and a four-bedroom its deep red, as they were; a studio an
  amber `#ffa900`, of the full ambers the one as far from the yellow as
  from the orange. No green, blue or violet is in an apartment, in its
  colour or in any tone of it. The tones are as they were
  (`CANARY_FLOOR`, a floor 22% of its colour; `CANARY_ROOM`). Measured
  in OKLab (0 the same colour, 1 black from white), any two kinds'
  colours are 0.10 or more apart (the orange and the red the nearest,
  0.101; the amber 0.104 from the yellow and 0.105 from the orange) and
  any two kinds' floors 0.026 or more; the drawing's black figures read
  on every floor at 13 to 1 or better. The scheme's walls are not the
  kinds': they keep their own two yellows, below. A one-bedroom's
  colour is the yellow the turned wall is a paler cut of (0.035
  apart; its floor is 0.064 from the lit wall and 0.118 from the turned
  one), so a yellow flat is told from the wall beside it by the black
  cut wall between them, its paler floor and its dots, not by its hue.
  Then, of those floors, *"furniture looks ok. but the interior walls
  inside the appartments could have colour too. and the kitchen is too
  black. make it colour too"*: everything else in an apartment is a
  tone of its kind (`CANARY_ROOM`), the faces of its walls pale, its
  kitchens and robes a middle tone, lighter than the furniture, which is
  as it was; what stands in a bathroom stays white, shaded in a pale
  tone. Nothing in an apartment is a black or a grey fill but its walls'
  cut top. Then, of the furniture, each apartment's in a stronger cut
  of its own colour: *"also make the furniture different numbers - it
  does not has to match the unit colour"* ("numbers" read as colours).
  Three ways were offered, each kind of piece one colour in every
  apartment, all of it black, all of it white in the black line, and
  the answer was *"a"*. The pieces' colours were tried three ways:
  three of the kinds' warm colours (*"no. the furniture can have
  whatever colour"*, then *"look to the pallete"*); a blue, a green and
  a purple of Canary's palette (*"ok. what about kind of real colours.
  brown and white. as a real furniture"*); a timber brown, a darker
  brown and white linen. Then, with a picture of these floors as they
  were first drawn, their key reading "Furniture and joinery white,
  seats red": *"ok, last time. the original furniture colours"*. So
  **what stands in an apartment is white again and its seats red, the
  same in every apartment**: a bed, a table, a bedside or a low table,
  a television's bench, a kitchen's bench, a robe and what stands in a
  bathroom white; a sofa, an armchair, a chair and a stool Canary's red
  `#ff483b`, the side turned from the light its deep red `#c8231a`, the
  inks the print first drew them in. That supersedes the beds, tables
  and seats in the kind's colour and the kitchens' and robes' middle
  tone. What has come since the first drawing stays: the floors' and
  the walls' warm tones, and no grey or black side, since *"the kitchen
  is too black"* stands: a white thing's side turned from the light, a
  kitchen's bench as a bed or a bath, is a pale tone of the apartment's
  colour (30% of it, `CANARY_ROOM`), where the first drawing had a grey
  and, on a kitchen's bench, the black of the line. So still nothing in
  an apartment is a black or a grey fill but its walls' cut top. A
  floor, its texture and the faces of the walls inside keep the kind's
  colour and tell the kind; the key's swatch of a kind and the table's
  chip show the floor alone. The seats' red is a three-bedroom's own
  colour and stands on that floor, a pale cut of it, as it did on the
  rose the floor first had: in OKLab it is 0.303 from a three-bedroom's
  floor (0.314 from the rose), 0.283 or more from every kind's floor (a
  four-bedroom's the nearest; 0.322 from a two-bedroom's pale orange)
  and 0.180 or more from a wall's face inside. The key says it:
  "Furniture and joinery white, seats red, in every apartment. Kitchens
  and bathroom fittings white. Inside walls in paler tones of the
  apartment colour".
  And, marked on a tier's outer wall, white and grey then,
  *"this should be yellow too. or just have some colour - ideally the
  same as on volume sketches"*: in Canary's own deck, where its massings
  are in colour, a tier is drawn as its massing page draws the scheme
  (`asShadedManner()`, a manner's `shaded`): each wall by the wall rule
  of its use (`massWalls()`; `ruledWall()` in
  `src/render/axonometric.ts`), a wall turned from the light hatched
  fine in the rule's ink (`WALL_HATCH`, each line cut to its wall and
  broken short of a figure that lies on it), its storeys ruled in that
  ink, a tier's top the colour itself. Those walls were the scheme's
  yellow let down toward black, an olive hatched in a darker olive,
  under a light from the north-west: *"that yellow on sides is too
  dark, too mustard please explore different options"*. Six ways were
  drawn, and of the one drawn now, *"so far the best"*: a wall in the
  light is a pale lemon, left plain, and a wall turned from it a warm
  yellow, hatched and ruled in gold (`CANARY_LEMON_WALLS`), on the
  massing pages and the floors pages alike, for the scheme and for what
  stands on the site today; and the light falls from the reader's right
  on every site (`eyeLight()`), so the lit wall is the one to the right.
  A shops' or an offices' tier keeps its own colour and its own darker
  cut, under that same light. What is asked under a separation's figure
  is written in black there: its grey does not read on a turned wall.
  The key shows a tier so, one entry a use. Named in another style's
  deck, or with the white model, the manner keeps its white and grey
  tiers. Then, of the town round the tiers, its trees in black line and
  its traffic and people in grey and red: *"also you can keep trees
  cars and people colourfull on plans page"*. The town's trees, traffic
  and people are drawn as the massing page draws them, green crowns and
  cars and people in their colours (a manner's `town.entourage`, as
  Flamingo's manner has it); its neighbours stay pale grey on white,
  the site its red, the dimensions as they were. (Named in another
  style's deck, the manner draws that style's own trees, traffic and
  people.)
  Heron's floors
  are drawn as the style draws them (`plain`).
  `FEASIBILITY_FLOORS_MANNER=print|planes|line|paint|flamingo|kingfisher|canary|plain`
  names another for a run (a name that is no manner's leaves the
  style's own). A manner sets the line and the figures' ink, the
  faces of the tier's walls and its skin, the cut tops, each kind's
  floor (`ground()`, with a texture of boards, dots or a grid, drawn as
  lines in the apartment's own metres and kept to its outline:
  `groundTexture()`), what stands on it (`stand()`: a unit's inks, with
  a colour by what a thing is, `UnitInks.blockOf`, and an outline of
  its own, `blockLine`), the town (`AxoScene.tone`: the white model's
  greys, its ground, streets, trees and people, in the manner's inks;
  `'none'` for an edge draws no line), the site's line and a tier's
  ring, the tops of the tiers that are not looked into and their
  outline (`roof`), and the floors drawn as slots where there is no
  typical plan to draw from. The town takes the manner's shade on its
  buildings and its traffic, lays its shadows in the manner's ink, on
  any style, or none (`cast`), and tells a building whose height is not recorded its
  own way (`unknown`: the line manner's dots further apart, the paint
  manner's fill paler); a manner draws the town on Heron too, its line
  model aside. The key and the table's swatches show what the drawing
  draws, in its inks: a cut top, each kind's floor with its texture,
  the lifts' top, a tier's wall, the site's line, a tier's ring in the
  table; and the key's words are the manner's (a cut top "blue", the
  town "a dotted grey line", "its dots further apart: not recorded").
  A manner is the exploded isometric's alone: floors drawn as flat
  plans (`FEASIBILITY_PLAN_FLOORS=flat`) keep the style's inks, and every
  other page is as it was. The planes manner keeps each kind in the
  order of hue the deck's own colours run in (green, blue, orange,
  red), as the plan page keys an apartment "as named on its floors'
  page"; and drawn in colour, a bath 575 mm wide showed up standing as
  a wardrobe (the rounded corners of its bowl read as hangers): a bath
  is now read by its bowl, a ring of its own that takes most of it,
  however narrow it is drawn, and a robe has none.
- *"Is it possible to do shadow analysis for all scenarios? Very
  similarly like loriini makes?"*; *"I changed the idea about shadow
  analysis. Make the shadows like this"* (a sheet of eight plans, 9 am to
  3 pm and every hour laid together), *"full page like this: the page
  template will be like in the report, full double page"*; *"zoom out a
  little bit there. Don't make our building red"*, *"make our shadow
  different"*; and the office's own shadow sheet from loriini, *"look at
  this"*. Both shadow pages are drawn by `shadowHours()` as that sheet
  is. What stands is grey (`SHADOW_FLAT`); a row that might be built is
  blue, laid under the grey, so what shows of it is the ground only it
  shades (`shadowBeyond()` measures it), and its whole shadow is
  outlined, dashed. Shadows fall on the roofs too: a roof is shaded at
  its own height by a taller neighbour and by a scheme's storeys over
  it.
  - **A path's shadow page** (`…_shadow`) was the whole spread: a plan an
    hour from 9 am to 3 pm on 21 June and an eighth with the seven hours
    laid together, one frame and one scale; the scheme's roofs a pale
    blue in a blue line; under each plan its hour and the open ground it
    puts in shadow, as a bar against the day's most; its criterion, its
    measure and its key in the heading. It is gone, with the plan page it
    replaced: see the last of these notes.
  - **Shadow analysis: every path** (`…_shadow_analysis`, before the
    controls, where two paths or more are tested; now Shadow compliance,
    the deck's one shadow page: see the deck's pages below). The
    neighbours' shadow and what is on the site were the grey rows; each
    path's envelope a row, the one within the controls solid blue (now
    hatched as the others are), the others paler and
    hatched in the ink of their outline (the colours the hours of sun
    are drawn in), the larger shadow under the smaller. *"This is the
    better layout placement, but use this graphic and content of the
    second picture"* (of a path's own page beside it): so it is laid out
    as a path's page is. What it says stands under the heading; the
    ground each path adds shadow to at 9 am, 12 pm and 3 pm and the
    shadow legend stand over the right page; and under them are eight
    plans, an hour each and a last one with each path's shadow through
    the day and a line round how far it reaches. (The legend stood in
    the first cell, the hours in the seven after.)
    `FEASIBILITY_SHADOW_COMPARE=0` leaves it out.
- *"Please, use Canary colour. And use different colour for 1 bed, 2 bed,
  3 bed."* An apartment of a typical floor is drawn in its kind's colour,
  the style's own swatches (`bedInks()`): Canary's were its lilac blue a
  one-bedroom, its yellow a two-bedroom, its red a three-bedroom (its lime
  a studio, its deep red a four); Heron's, greys. (Canary's are since
  the colours its floors page draws an apartment in, one colour a kind
  through its booklet, `CANARY_KINDS`: warm colours only, a one-bedroom
  its yellow, a two-bedroom an orange, a three-bedroom its red, a
  four-bedroom its deep red, a studio an amber.) The floor's apartments
  are the study's mix shared over its count (`floorMix()`), each as wide
  as its area asks of its row, the largest at the ends where they turn
  the corner and the smallest by the lifts; a double-loaded floor shares
  them between its two rows so each is as full as the other, and the
  lifts stand where the row beside them parts, at the middle or an
  apartment off it. The sketches beside the plan write the kind in each
  apartment (1B, 2B, 3B) and their caption counts them; the page's key
  names each kind in its colour, in place of the solid massing the plan
  no longer draws.
- *"Dims are not very beautiful, change that."* They were a heavy line
  with square ticks and the whole `13.1 / 12 m` in bold, across whatever
  it met, the site's thick line among it. Now drawn as an architect
  dimensions a plan: a fine line run past its ends, oblique ticks, the
  distance over it in plain figures and `min 12 m` small and grey under
  it, the words where they cross the least and kept off the site's line.
  A separation running on through a nearer, dimensioned building is left
  off where it holds (a house next door and the one beyond it), wherever
  along its wall the nearer one is dimensioned.
- *"If there is nothing, don't print it."* "Within the controls" had a
  spread of its own even in a zone the study draws no building type for:
  every figure a dash, over the height plane alone. A path that builds
  nothing now has no spread (`drawnPath()`); it keeps its row in the
  overview's table, with no page, and the overview says why. At Maroubra
  the deck runs from what stands and its rebuilding straight to the low
  and mid-rise scheme; a site with no path at all is its overview and its
  controls.
- *"the shadow diagram should look different - you presented option with
  hatches without blue fill - I like that one more than the current one.
  there will be one shadow analysis for all options together"*; *"there is
  no reason for plan view when we have isometric plans done i thing. so
  there will be simple plan analysis / scenario axonometric plans /
  shadow complience / sun eye views / solar analysis"*. A path keeps its
  spread and, where it has floors to draw, its floors page; its plan
  page, its shadow page, its solar access page and its views from the sun
  are gone. Its separations (ADG 3F-1), which the plan page tested, are a
  row under the floors page's table (on the spread where a path has no
  floors page, and on what stands' own spread). Its shadow is a row of
  the deck's one shadow page, **Shadow compliance**, after every path's
  pages: every path hatched in its ink over the pale blue, a dashed line
  round it, none solid. The solar figures are left to the solar analysis.
- *"plan on second page doesnt look right. use crop from site analysis
  layout instead"*. The first page's plan lit every lot by its zone over
  a soft photograph. It is the site report's own site plan now, at the
  report's crop: the sharp photograph in colour, the cadastre in white,
  the boundary lengths, the corner levels and what stands on the site.
- *"sun eye views, i am not very convinced if they should be there, if so
  - 1 for sun eye view for all options - same layout as shadow diagram.
  8.th image in right bottom will show the building from south showing
  the sun path around probably"*. One **Sun eye views** page for every
  path, laid out as the shadow page is: seven views along the sun's rays
  on 21 June, 9 am to 3 pm, and the eighth the building from the south
  under the sun's path. `FEASIBILITY_SUN_EYE=0` leaves it out.
- *"solar analysis - that one will be rearanged - the meaning is we want
  to condense information to reasonable ones . so maybe solar acces will
  be showed differently- maybe unfolded volumes? not sure right now"*.
  One **Solar analysis** page for every path in place of a solar access
  page each: every path's building unfolded, its faces flat side by side
  in the colours of their hours of sun, beside the ADG 4A-1 and 4A-2
  figures.
- Four faults found once the rework was built. Page 01's words were cut at
  430 characters, and Lidcombe's lost its TOD controls, its bonus and its
  envelope when the sentence on what stands grew; they now have a sentence
  for every path the deck draws. Page 03's note said "the height at 3.1m a
  storey" after the roof allowance came off the height first; it gives the
  rule from the same constants now, and works the site's heights by it. The
  site plan named every road within 30 m of the site beside it, and Lee
  Street at Lidcombe, which the site does not front, went to the panel's
  corner across a lot line: only the streets the bundle's frontages name
  are named beside the site, at the place along it nearest the road's
  middle (Mary Street's name sat on the zig-zags painted on the road). And
  the paths' inks are kept apart for a reader who cannot tell red from
  green, every two a deck can compare, not only the two Maroubra does.
- *"there are still issues with wrong overlaying. reshape to comply is not
  layed properly. also you cant really read much from this. keep the same
  graphical langguage. just try to find solution so you can see all
  options"*; and of the solar page's figures, *"i think they should be
  kind of writen in diagram. smaller numbers maybe"*. The page drew every
  path into the same eight views, the larger first and the smaller over
  it, and laid the whole site into the town at
  one depth: a lower path stood over the walls of a taller one in front of
  it, the two buildings of the path reshaped to comply were laid one over
  the other the wrong way round, and four hatches over each other could not
  be read. It is small multiples now, a band of the same eight views a path
  (the paths that build the very same envelope one band), each view drawn
  in true depth, face by face, a rule between two faces only where their
  shapes overlap on the paper (rules between faces whose boxes merely met
  painted a podium's roof over the tower on it); the figures are written in
  the views, small, and the table beside them is gone.
- *"not sure about the composition that numbers are on right side here. i
  think they should be kind of writen in diagram. smaller numbers maybe.
  the layout looks very messy. i like the little plan on left. maybe
  little axonometry on left would be even smarter"*. The solar analysis's
  figures are one small line over each row's strips, the key share bold,
  and each face's share is written small under its compass letter; the
  column of big figures and bars on the right page is gone. The little
  plan at each row's left is a little axonometry of the path's buildings,
  their walls in the colours of their hours cell by cell, as the strips
  are, all from one side and at one scale. Each row's name stands over
  its axonometry and its strips run from one left edge, at the largest
  scale that keeps every strip whole on its line: a column a page where
  that is as large as across the spread (Lidcombe's six rows, three a
  page), else across the spread (Maroubra's three).

`--type feasibility` draws FEASIBILITY: what the controls let the site hold, as a
feasibility study first states it, laid out as the site report is — A3
landscape spreads, the left page for what is said (the figures, the tables and
the key, the narrative in red down its left column, the sources at its foot)
and the right page for the drawings, run to its edges as the report's maps
are, each named in a white box in its corner — and printed the same way, one PDF page
and one PNG (`feasibility/<page>.png`) a spread. There is a spread for each path the
site may take, so a site with more paths has more pages:

1. **Feasibility** — the site (area, lot, frontage) and its controls (zone,
   height of building, floor space ratio and the floor area it gives), then
   the paths side by side (`scenarioRows()`, also in the CSV and the JSON):
   each one's storeys, height, floor area, FSR, units, parking, compliance and
   the page it is drawn on, and the floor area and height of each as bars
   against the FSR's floor area and the height of building. The compliance
   mark is a tick where the path keeps to its controls, a cross where it does
   not, and a dash where it waits on a planner: what stands rebuilt under a
   clause 4.6 variation, and the affordable housing bonus and the low and
   mid-rise housing, whose eligibility is to confirm (the low and mid-rise
   housing was ticked, the one page that called it compliant). The words
   over the left column have a sentence for every path the deck draws:
   they were cut at 430 characters (`brief()`, every sentence after the one
   that crossed it dropped), and when the sentence on what stands grew
   (" of floor area") Lidcombe's page lost its TOD controls, its bonus and
   its envelope. Where the zone gives no scheme to set what stands
   against, as at Maroubra, they say what rebuilding it holds.

   The right page is the site report's own site plan (Z. 2026-12: "plan on
   second page doesnt look right. use crop from site analysis layout
   instead"), drawn by the same code (`sitePlanParts` in
   `src/render/slides.ts`, which the report's site page calls too) and at the
   report's crop (`fitSitePanel` in `src/render/minimap.ts`: the smallest
   round scale that keeps the site within 55% of the half page each way, so
   1:500 at Lidcombe and 1:600 at Maroubra; `FEASIBILITY_SITE_SCALE=750`
   asks for another). The aerial photograph runs in full colour to the half
   page's edges; the cadastre is drawn in white hairlines, every lot with its
   street number; the site's outline is in the style's site ink, with each
   boundary length (from the digital cadastre, not the survey) upright along
   its outer edge and the ground level at each corner where the boundary
   turns; what stands on the site is dashed white, with its storeys and
   height; the street names, the scale bar and the north point are drawn
   over it, and "The site · 1:500" names it. The storeys are written white,
   as every word on the photograph, but no outline may stand round words on
   a drawing, and a white metal roof lost them: before the page prints, the
   browser reads the photograph under each (`data-pale-ink`, `inkOnPhotos`
   in `src/render/pdf.ts`), and where white would stand at less than 3:1
   against it the storeys take the page's near black. A street the site
   fronts, as the bundle's frontages name it (`fronts`), is named on the
   stretch nearest the site, and of the points there about as near the
   site as the nearest (within 2 m), at the one nearest the middle of what
   the panel shows of the road: at its very nearest, Mary Street's name at
   Lidcombe sat on the zig-zags painted on the road. Any other street is
   named from the middle of what the panel shows of it, though it pass
   within 30 m of the site: Lee Street at Lidcombe, which the site does not
   front, was taken for a frontage and named at its nearest to the site,
   the panel's corner, across a lot line. Any name walks on along its road
   until it finds room: Glanfield Street, along Maroubra's north, went
   unnamed where its one try, the middle, held the boundary lengths and
   the corner levels. The report's site plan is the same code and draws
   both the same way. The zones, the heights of
   building and the neighbours' buildings are the massing's and the
   controls' pages to show now. The key keys the site and its lengths, the
   corner levels, what stands on the lot and the cadastre; the sources name
   the photograph (NSW Imagery via SIX Maps, with its capture date where the
   imagery gives one) and say the lengths are the digital cadastre's.

   The bundle holds three fields for it. `siteAerial` is a sharp photograph
   of the plan's window at the imagery's own resolution (tiles
   `data/feasibility-site-aerial_*.jpg`; the window is the crop, never
   tighter than 1:750, and a tenth wider each way). `siteImagery` is that
   photograph's block, capture date and resolution. `cornerRLs` holds the
   ground at each corner of the boundary, read off NSW Spatial Services' 2 m
   contours (the same reading as the bundle's `groundRL`). An older bundle
   without them draws the plan on the massing's softer photograph and writes
   no level; a bundle with no photograph at all draws it on white, the
   cadastre and the buildings in grey lines and the words in black.
   `scripts/patch_feasibility_site_aerial.ts out/<slug>` adds the three to an
   older bundle in place, fetching the photograph into the folder's `data/`
   and reading the levels as a run does; what does not answer is left as it
   was. The page is tested in `test/feasibility-site-plan.mts`.

   **The land round the site** (`02_land`) follows it where the bundle
   holds the land (`src/lib/neighbourLand.ts`, tested in
   `test/neighbour-land.mts`): what an investor asks of the land before
   anything is drawn. Each property within 130 m, as the capacity study
   reads it: who holds it (one owner, or a strata scheme with an owner to
   each unit), how many dwellings stand on it, whether it has development
   potential and why not, the Valuer General's latest land value (the land
   alone) and its last sale. The plan, at the overview's scale, fills each
   property by its class (green one owner with potential, yellow strata,
   grey low potential) and writes on each lot its number, its dwellings
   and its land value. Beside it: the site's titles, the properties
   nearest it, and "with the neighbours": what each adjoining single-owner
   property would add, by the floor space ratio alone (land, owners, land
   value, floor area, about how many apartments, land value to an
   apartment). No massing of the larger site is drawn or tested. The
   pipeline reads the land with the bundle; `scripts/patch_feasibility_land.ts
   out/<slug>` adds it to an older one from the report's bundle beside it.
   None of it is a valuation or a title search, and the page says so.
2. **Stands today**, where the building sources record a building on the site
   — its storeys, height, footprint and indicative gross building area (each
   footprint by its storeys), the ratio that makes on the site against the
   LEP's, and the same bars. The right page draws it at its recorded height
   among the neighbours, the whole page: in colour in Flamingo and Canary,
   a line model in Heron (black) and Kingfisher (coloured line). Where the sources have the footprint
   but no height, the height is read from Google's 3D meshes, and the storeys
   are that height less the roof allowance (1.5 m) at 3.1 m each, rounded,
   one at least, or at the study's 3.8 m office floor where the source calls
   the building an office, a shop or another workplace (Overture's class, or
   OpenStreetMap's building tag, which the merge now carries onto an Overture
   footprint that has none: a four-storey office reads about 16 m, five
   storeys of 3.1 m and four of 3.8); where they have no footprint on the lot
   at all, footprint and height alike are traced from the meshes; the page
   says which, and credits the meshes. Its note gives that rule from the
   constants that read the storeys (`standingStoreys()`), so a reader can
   redo them, and works the site's own heights by it: "4.9m reads as 1
   storey", Maroubra's 9.2 m as 2. It said "the height at 3.1m a storey"
   once the roof came off the height first.
3. **Rebuilt to what stands**, where what stands holds more than the controls
   give: a building over today's controls need not come down to them, and in
   a zone that takes no flat building (R2) the controls give the site none.
   Kept and refurbished, or rebuilt on its own footprint at the storeys it
   stands at, under a clause 4.6 variation argued on adding no bulk to what
   stands where it is over the LEP's height or ratio (existing use rights
   carrying a use the zone has since dropped), it keeps its bulk.
   `computeRetained()` in `src/lib/feasibility.ts` builds it: each building's
   footprint a plate, at the storeys the summary of what stands reads it at,
   the zone's uses on them (apartments where the zone takes none), no floor
   space ratio over it; the floor area, apartments and parking as for any
   scheme. Its height is those storeys at the study's floor to floor with the
   roof over them, which need not be the height measured. Its words are built
   from what is true of it (`rebuiltAgainst()`, `rebuiltNarrative()` and
   `rebuiltBasis()` in `src/render/feasibilitySheet.ts`): which of the LEP's
   height and ratio it is over and which it keeps within, by the same tests
   as its table's marks; "to the height it stands at" only where it is, and
   otherwise the height it is rebuilt to and the height read of what stands;
   and the zone, where the zone is why the controls give the site nothing.
   They said it was over both, and rebuilt to the height it stands at,
   wherever it was drawn: on Maroubra Road it is over the 9.5 m (10.8 m, what
   stands read at 10.4 m) and under the 0.50:1 (0.41:1). It is marked to
   confirm, not compliant, since the variation is the consent authority's to
   grant — a planner's call.
4. **Within the controls** — the scheme inside the LEP's height and FSR and
   the ADG's separations: its building type, storeys, floor area, apartments,
   saleable area and parking; the controls it is held to (height, FSR, floor
   area, minimum lot size, ADG 2E depth and 3E deep soil) with a mark each;
   the schedule of tiers — storeys, use, setbacks, plate and floor area, each
   tier's number in the ring the plan draws it in — and the apartments, a row
   for each kind in the mix with its share, ADG 4D-1's least area for it, its
   own area, how many there are and the area they take. Not drawn where
   the zone takes no building type the study draws (a low density zone):
   there is nothing to show, and the overview says so.
5. **Reshaped to comply** — the envelope within the controls laid out again
   in the office's feasible footprints so that it meets the ADG's sun
   (`src/lib/reshape.ts`, tested in `test/reshape.mts`):
   - **The footprints:** single-loaded 12 m deep, its gallery on the face
     with least sun; double-loaded 18 m along an east–west axis, its
     apartments running through to the north; double-loaded 22 m along a
     north–south axis, facing east and west; each 15 to 45 m long, a
     double-loaded one at least as long as it is deep.
   - **Where they stand:** in rows within the setbacks (6 m from the street,
     the ADG's half separation from the side and rear boundaries for their
     storeys), the rows and the buildings in a row the ADG's full separation
     apart (12, 18 or 24 m). The rows run along the main frontage, across
     it, or true east–west or north–south.
   - **How high:** to the height of building and held to the floor space
     ratio. All the buildings take one height, or the northern row is a
     storey or two lower, or the rows step down to the north, since a
     building shades the one south of it.
   - **Which layout:** they are read from the most floor area down, each
     one's apartments for their sun (every half hour, then confirmed at the
     quarter hours). The first that meets 4A-1 and 4A-2 is the scheme; where
     none does, the nearest, and it says so.
   - **Its pages:** its own spread (the schedule names each building's plan)
     and its floors page; the floor area it gives up against the envelope
     is the floor area the sun costs.
6. **TOD controls** — where the site is in a TOD area of the Housing SEPP
   (chapter 5, part 2, `src/lib/tod.ts`, tested in `test/tod.mts`):
   - **What it allows:** residential flat buildings in the residential and
     local centre zones to 22 m and 2.5:1, shop-top housing in the local
     centre and commercial zones to 24 m and 2.5:1, each the LEP's where
     more generous.
   - **What it asks:** a lot at least 21 m wide at the street, and 2% of the
     floor area as affordable housing in perpetuity where the scheme is
     2,000 m² or more.
   - **Its pages:** its own spread and floors page, drawn only where it
     lifts the LEP's height or ratio on a lot wide enough.
   - **Where a council's alternative replaced it:** Ku-ring-gai's for
     Gordon, Killara, Lindfield and Roseville, in its LEP from
     14 November 2025 (State Environmental Planning Policy Amendment
     (Ku-ring-gai Station Precincts) 2025), within about 800 m of the
     stations; and Belmore, Canterbury, Croydon (in part), Lakemba, North
     Wollongong, Punchbowl, St Marys Metro, Wiley Park and Cockle Creek.
     The LEP's maps already carry the alternative's heights and ratios, so
     there is no extra path.
   - **What the sheets say there:** the controls table and the spreads'
     sources name the alternative and the date it began. They also say
     what its maps set that the study does not read (affordable housing up
     to 10% on key sites and 2% across parts of the precincts, key sites,
     active frontages, the low- and mid-rise exclusion), and the savings
     for applications lodged by 13 June 2025.
   - **Deferred and accelerated precincts** are named in the controls table.
7. **Affordable housing bonus** — the same for the Housing SEPP's in-fill
   bonus, 30% more height and FSR for 15% affordable housing, eligibility to
   confirm; drawn only where it gains floor area or apartments.
8. **Envelope to the height** — the setbacks filled to the height plane with
   the FSR set aside, the case a clause 4.6 variation or a planning proposal
   has to carry, marked non-compliant; drawn only where the FSR stops the
   scheme below the height.
9. **Typical floors** (`…_floors`), straight after the spread of each path
   with floors to draw: its scheme as an exploded isometric, tier by tier,
   each tier's typical floor on it, and the table of its floors beside it.
   Under the table, *Against the criteria*: building separation (ADG 3F-1,
   12, 18 and 24 m by storeys), how many buildings that face it stand
   short today and whether it is clear built out, with a mark; the
   separations themselves are drawn, not listed. A path with no floors
   page has that row on its spread, and so has what stands. The path that
   rebuilds what stands is tested so too, though its massing is what
   stands.
10. **Shadow compliance** (`…_shadow_compliance`), after every path's pages,
   where a path other than what stands is tested
   (`FEASIBILITY_SHADOW_COMPARE=0` leaves it out). One page for every path,
   drawn by `shadowHours()` as the office's shadow sheet from loriini is:
   what stands grey (`SHADOW_FLAT`), the neighbours and, darker, what is
   on the site; each path's envelope a row, hatched in its ink over the
   pale blue and outlined, dashed, by its whole shadow, none solid; the
   smaller shadow over the larger, so what shows of a row is the ground
   beyond its own footprint that only it shades: the ground a path's
   building stands on is cut out of its hatch and its figures, as is
   what stands' (it had been counted as shadow, a quarter to four fifths
   of a path's figure, and at noon read as shadow cast north). The inks
   are `comparedPaths()`', which every page comparing the paths shares
   (see the end of this list); in Heron, the paths black and greys, each
   hatched at an angle of its own and dashed its own way, in the plans,
   the legend and the table's chips alike. What it
   says stands under the heading; over the right page, the table, a row a
   path (and what stands, where it is tested): the ground it adds shadow
   to at 9 am, 12 pm and 3 pm, the lots, heritage items and parks it
   shades (ADG 3B-2), the lots it takes below the hours a DCP commonly
   asks of half their open ground, and its mark; beside it the shadow
   legend. A path's figures are against the neighbours and what stands;
   what stands' are against the neighbours alone, every cell of its row
   from one model of it, its buildings at their measured heights. The
   heading names the path that adds the most and the one that adds the
   least; of two paths, the one that adds more. Where two paths build the
   same envelope, the table's note says which covers the other in the
   plans. Under them, eight plans of 21 June: an hour each from 9 am to
   3 pm, and the day laid together with a line round how far each path's
   shadow reaches.

   Every path's own spread draws its massing alone, the whole right page
   and framed close (14 m of town round the site). It was one sheet an
   option, every option's after the last path, the two massings side by
   side over a plan of its own, then a path's spread followed by its plan,
   shadow, solar access and views from the sun: see Z.'s notes above.
11. **Sun eye views** (`…_sun_eye_views`), straight after the shadow page,
   where it is drawn (`FEASIBILITY_SUN_EYE=0` leaves it out). Z. 2026-12:
   *"sun eye views, i am not very convinced if they should be there, if
   so - 1 for sun eye view for all options - same layout as shadow
   diagram. 8.th image in right bottom will show the building from south
   showing the sun path around probably"*; then, of the page that drew
   every path into the same eight views, *"there are still issues with
   wrong overlaying. reshape to comply is not layed properly. also you
   cant really read much from this. keep the same graphical langguage.
   just try to find solution so you can see all options"*, and of the
   solar page's figures, *"i think they should be kind of writen in
   diagram. smaller numbers maybe"*. `sunEyeSlide()`
   (`src/render/feasibilitySunEye.ts`) keeps the shadow page's heading:
   what it says under the title, the legend and the key to the sun's path
   over the right page. Under them are small multiples, a band a path,
   each band the same eight views; paths that build the very same
   envelope, with the same sun on it, share a band and are named together
   (at Lidcombe the TOD controls and the envelope to the height, so four
   bands; Maroubra has two). With three bands or more each band is one row
   of eight views across the spread and the hours are written once over the
   columns; with one or two, each band is two rows of four, larger, the
   hour under each view. The first seven views look along the sun's rays on
   21 June, 9 am to 3 pm on the hour, every one at one scale, the largest
   that holds the site and every band's buildings with a little town round
   them, rounded down to a scale an architect reads and stated once in the
   legend (1:1,750 at Lidcombe, 1:1,250 at Maroubra); the town of an hour is
   drawn once and set in every band. The graphical language is the page's
   own: the town in the views' light grey (a line model in Heron and
   Kingfisher), what stands on the site a darker grey where the path does
   not build (what it builds over is gone), the site in its chain line, and
   the path hatched in its ink over the pale fill, its walls a breath of the
   ink and its outline dashed in it; two paths sharing a band take every
   other line of the hatch and turns round the outline, each in its ink, as
   their swatches over the band are drawn. What a path hides from the sun is
   what it shades. Each path is drawn as its own model, as its massing and floors
   pages build it (its tiers joined at each height, `modelOf()`), so the
   path reshaped to comply is its two separate buildings, 13.9 m to the
   roof, with the gap between them.

   Every view is drawn in true depth, face by face (`eyeView()`): each wall
   turned to the sun and each roof. Of two faces that overlap on the paper,
   `drawnFirst()` says which is painted first by a rule that holds wherever
   they overlap: of two roofs the lower first; a wall below a roof's height
   before it, a roof below a wall's foot before it; of two walls the farther
   along the line of sight first; a wall rising through a roof's height by
   which side of it the roof lies. A roof that lies on both sides of such a
   wall (what stands bent round a corner of the path) has no one rule, and is
   first cut along the wall's line, the pieces drawn with no line at the cut
   (`cutRoof()`). `paintOrder()` keeps a rule only between faces whose shapes
   overlap on the paper, not merely the boxes round them: rules between faces
   that never meet (a tier's side wall and the podium's front wall under it)
   tied faces in rings, and a ring broken at the face least held painted the
   podium's roof over the tower's long wall in most views of Lidcombe's
   stepped paths, and what stands over the reshaped path's far building.
   Should faces that overlap still hold each other in a ring, the face painted
   out of turn is cut where the face in front of it stands, so the drawing is
   right whatever the order; no view of either site needs it. The town is
   drawn under the site, and each face of the site is cut where a building of
   the town stands in front of it, so a neighbour between the sun and the
   path shows over the part of the path it shades, while the path stands over
   the town behind it. The dashed outline stops where the town or what stands
   hides the path. The test casts a ray through the solids at every point of
   two made-up scenes and checks that the face the drawing shows is the
   nearest: a low block in front of a tall one, what stands in front of and
   behind the path, a neighbour nearer the sun and one behind, which the order
   the page drew in first fails; and a tower on a podium, flush with it on one
   side and set back on the others, with an L of what stands round the
   podium's corner, which the order by boxes alone fails. It runs the same
   audit on every view of the page it draws, and fails a view that needs a
   ring broken.

   The figures are written in the drawing, small. In each view's corner, on
   a white plate clear of the buildings, is the share of the path's facade
   in sun at that hour: its windowed walls, by area, lit as its views from
   the sun show it, a blank wall on a boundary or against another part of
   the building left out, as the solar analysis counts them. Over each band
   are its swatch, name, storeys, height and page, and the share with the
   hours ADG 4A-1 asks over the day, the solar analysis's own figure
   (`facadeShare()`), so a path has one figure on both pages. The table
   that stood on the right page is gone. The eighth view is the building
   from the south, raised 25°, at the views' scale where it fits, else at
   its own, stated beside theirs. Over it is the sun's path of 21 June: a
   sun an hour from 9 am to 3 pm (in the sun's colour, white in Heron), the
   hour written in it (beside the arc the words stood on the town, and a
   white outline round them cut its edges), dashed on to sunrise and
   sunset, with the equinox and 21 December fainter, the days told apart
   once for the page in the key. The points come from the solar module,
   set on a dome of one radius round the site, and nothing below the
   horizon is drawn; the arcs pass behind the buildings that stand in
   front of them. The headline names the path that keeps the most of its
   facade in sun and the one that keeps the least, or, with one path
   compared, that path; the note under the key says which paths build the
   same envelope. `test/feasibility-sun-eye.mts` checks it, and
   `test/print-check.mts` checks the bands' layout as printed.
12. **Solar analysis** (`…_solar_analysis`), after the sun eye views,
   where a path has apartments to test. Z. 2026-12: *"solar analysis -
   that one will be rearanged - the meaning is we want to condense
   information to reasonable ones . so maybe solar acces will be showed
   differently- maybe unfolded volumes? not sure right now"*.
   `solarAnalysisSlide()` (`src/render/feasibilitySolar.ts`) puts every
   path's sun on one spread, in place of a solar access page per path.
   Each path with apartments is a row, in the deck's order, with what
   stands first in grey. What stands is not apartments: its row is its
   facades, at its measured heights, and the share of them with the
   hours, for reference, with no apartment count and no ADG 4A mark, and
   it is named by the storeys and height pages 01 and 03 give it ("~1
   storey, 4.9m"). Z. 2026-12, of the page with its figures in a column
   on the right page and a little plan at each row's left: *"not sure
   about the composition that numbers are on right side here. i think they
   should be kind of writen in diagram. smaller numbers maybe. the layout
   looks very messy. i like the little plan on left. maybe little
   axonometry on left would be even smarter"*. Each row is the path's
   name over a little axonometry of its buildings, and beside them its
   strips from one left edge. The strip is the path's building unfolded:
   every face laid flat, side by side, as one walks round it with the
   building on one's left, a storey high and a cell about 3 m wide, each
   cell in the colour of its hours of sun. The compass letters stand under
   the faces, a tick marks each corner, and under each letter, small, the
   share of that face's windowed walls with 2 h or more, the faces stepped
   back over it counted with it (`faceShares()`). A tier over another
   stands over the faces below it, a tier round a courtyard over another
   too. Each building is a strip of its own (`solarStrips()`), numbered
   where a path has more than one. A wall against another part of the
   scheme, or one on a boundary, is grey and not counted. Over the strips,
   one small line holds the row's figures as one reads them, the share in
   bold: its apartments; the share and count with 2 h or more against
   4A-1's 70%, and with none against 4A-2's 15%, each with a small tick or
   cross; the same two with the neighbours built out, where the deck draws
   a future; and the share of its windowed walls, by area, with 2 h or
   more. What stands has only that last. At each row's left is its name,
   under a rule in the path's ink with a swatch hatched in it, its storeys
   and its page each on a line of its own that does not break ("page 04"
   is one word, "Low and mid-rise" breaks only at a space), and under them
   the little axonometry of the path's buildings: each wall cell in
   the colour of its hours, the same cells as its strip, the roofs pale,
   the site's chain line on the ground, a dot where each strip starts and
   an arrow the way it runs, and where it has several strips each one's
   number on its roof (a courtyard's in its opening) or, where a roof has
   no room for it, beside its building (`keyNumbers()`), with no leader.
   Every axonometry is seen from one side, the north-east or the
   north-west, whichever sees more of the walls facing north
   (`axoView()`), and at one scale (1:1 000 to 1:8 000), half the strips'
   or smaller, both stated over each column of them with a north point and
   in the note. The heading says which
   paths meet both tests, which fall short and by how much, and which gives
   the most and the fewest apartments the hours (of two paths, which gives
   more); what stands is left out of it. The sun key, how a row reads and
   what the ADG asks stand over the right page, each key's mark drawn as
   the row draws it. Every strip on the page is at one scale (1:500 to
   1:4 000, stated in the column head and the note): the largest at which
   every strip of every row stands whole on its line (a row of several
   buildings may take a second line) and the rows fit the height. The rows
   stand in a column a page, the first half on the left page and the rest
   on the right, nothing across the fold, where that keeps the strips whole
   at a scale as large as across the spread; else in one column across the
   spread. Where no scale keeps every strip whole, the rows take the
   largest scale at which they fit, a strip longer than a line wrapped
   onto the next at a corner rather than shrunk. The axonometries take the
   largest scale, half the strips' or smaller, that fits the column beside
   them, and the rows stand on one steady pitch down the page, level from
   page to page (`solarLayout()`). Lidcombe's six rows stand three a page
   at 1:1 000, their axonometries at 1:2 000; Maroubra's three stand
   across the spread at 1:750, which keeps its long low scheme and every
   house on one line, its axonometries at 1:1 500.
   `test/feasibility-solar.mts` checks it.

   In Kingfisher the hours are hatched, not coloured. Z. 2026-12: *"on the
   other hand. the solar analysis - hours of sun on facade for kingfisher
   should be done more like heatmap hatches, not colours"*. Kingfisher is
   the line look, and its seven colours of hours were its one page of flat
   colour. Each band is a hatch now (`sunHatches()`,
   `src/render/sunHatch.ts`), in the strips, the little axonometries and
   the key alike, read as a heat map. The bands short of the hours the ADG
   asks are in Kingfisher's deep blue and lean down to the right; the
   bands with them are in its terracotta and lean up. On each side the
   hatch is denser and heavier the further from the hours asked, to a
   mesh for no sun and for five hours and over. So the walls with two
   hours are the terracotta ones and the walls with none the heaviest
   blue, and a band's side is told by its lean with no colour at all.
   Z. saw the scale with its two ends and kept it: *"kingfisher looks
   ok."* The two ends differ in their lines, not in their ink alone: no
   sun is a fine close mesh, five hours and over a bold wider one, so a
   grey print keeps them apart (they were one hatch in two inks). A mesh
   is its ink's leaning lines and a second set square to them, never the
   same lean mirrored: two sets at 60° either way repeat together along
   a row of pixels, and a PDF viewer at a screen's zoom (a page 1 500 to
   2 000 px wide) showed those fields in light and dark stripes. The
   single hatch next to the open one is half as wide again in its line
   and lays three times the ink: in the smallest cell (1.1 mm in an
   axonometry at 1:2 000) the open hatch shows one or two lines and the
   next three, where both showed two.
   No sun is never blank paper: a white wall is a blank wall (no windows,
   not counted), keyed as a white box, and the roofs are white. Every line
   lies on one lattice of the page, so neighbouring cells of a band join
   into one even field, and the line between two cells is fine, in the
   cell's own ink at half strength. No pitch is under 0.35 mm, two pixels
   of the 2 384 px preview. The hatches are lines cut to their cells, not
   SVG patterns, which Chromium prints as a coarse picture. They run at
   60°, not at the 45° of an option's own swatch, which is dashed. Where a
   cell's hours are written in it (1:500 and larger) they stand in a gap
   of the hatch, with no white round them. Under the key's seven swatches
   a rule in each ink says which side of the hours it is ("under 2 h:
   denser hatch, less sun"). Where three hours are asked the inks turn at
   three. `KINGFISHER_3D=colour` keeps the colours. The other looks, and
   the shared table of bands (`sunBands()`), are as they were.

   The drawing round those hatches has no black. Z. 2026-12: *"kingfisher
   looks ok. try to do drawing without black entirely"*. Each wall's
   frame, the ground lines and the ticks at the corners, the axonometries'
   edges, the dots, arrows, rings and north points and the letters set on
   the drawing were the page's black and greys. They are inks of
   Kingfisher's line look now (`SUN_LINE`, `src/render/sunHatch.ts`), none
   made for the page. The frames are the blue the line look outlines what
   is built in (`KF_LINE.outline`), a quarter wider than the black was. The
   deep blue was tried first: it is the cool hatch's own ink, and over the
   ends of a terracotta hatch it turned all but black at the preview's
   size. The paler line was lost where it lay on the hatches between two
   walls of one hatch: Maroubra's walls with no sun, side by side, read as
   one blue block. So in a strip each wall's hatches stop 0.3 mm short of
   its frame (`SUN_JOINT_MM`), a pixel of white each side of the line at
   the preview's size, a fifth of a narrow wall at most. What is measured
   or said on the drawing is the deep blue of the
   line look's site line (`KF_LINE.deep`), 9 to 1 on white: the ground
   lines, the ticks, the dots and arrows, the rings, the north points, and
   the drawing's letters (the way each wall looks, its share, the numbers,
   a cell's hours, the view and the scales over each column). The page's
   own words stay black, as in every look: the title, the address, the
   sentence and the notes, each row's name, storeys and page, the figures
   over each strip, the Apartment Design Guide's column and the keys'
   words. What stands keeps its grey swatch and rule, as the shadow
   compliance and the sun eye views key it. (The line look does have an
   ink for what stands, the firm blue line of its page of existing
   buildings; the swatch does not take it.) `KINGFISHER_3D=colour` and
   the other looks keep their black. `test/feasibility-solar.mts` asks
   each kind of mark for its ink and, as Chromium paints the page, that
   nothing of the drawing is a black or a grey.

   The shadow page, the sun eye views and the solar analysis share one
   rule for the paths and their inks (`comparedPaths()`): the deck's paths
   that have a test, in deck order, leaving out what stands. Each path's
   ink is its own, by the path (`pathLook()`, the inks written in one
   table, `PATH_INKS`), so a path keeps its ink whichever others are
   compared. Six can be compared at once, TOD and low and mid-rise never
   together. The inks are kept apart from the colours the hours of sun
   are drawn in, so on the solar analysis a path's rule or swatch cannot
   be read as a band of hours: in Flamingo, Kingfisher and Canary each
   stands at least ΔE 15 (CIE76) from every band and from the site's line,
   and in Flamingo and Kingfisher is dark enough for a fine hatch on the
   pale fill (Canary draws no hatch: see below). Any two paths'
   inks stand at least ΔE 30 apart, or 20 apart in lightness, for a path
   is read on a 0.2 mm hatch, a dashed line and a small swatch: what is
   rebuilt to what stands was an ochre and low and mid-rise an olive, the
   two paths Maroubra compares, and they looked one colour (to a reader
   who cannot tell red from green, they were one). What is rebuilt is now
   a cerulean, on the blue side of the olive and the golds. And any two
   paths a deck can compare stand at least ΔE 15 apart as a deuteranope
   and a protanope see them (Machado, Oliveira and Fernandes 2009, full
   strength; TOD and low and mid-rise, never in one deck, aside): that was
   asked of what is rebuilt and low and mid-rise alone, and Flamingo's
   bonus wine and envelope grey, which Lidcombe compares, stood 5.5 apart
   to a protanope, its orchid of TOD 8 from the deep blue, and Kingfisher's
   purple 7 from its. So each style's inks are its own, the nearest to
   what they were that keep every rule: Flamingo's envelope near black, its
   orchid lighter and rosier and its cerulean brighter; Kingfisher's TOD a
   plum darker than its purple, its bonus a terracotta lighter than its
   red and its envelope the violet of its line model's traffic
   (`KF_VIOLET`). Kingfisher's envelope was a near black, the one black
   swatch left on its solar analysis once that drawing's lines were its
   own inks: of every ink of Kingfisher's palette the violet alone keeps
   every rule here, and the shadow compliance and the sun eye views draw
   the option in it too. The inks are the style's own families where
   those qualify, the path within the controls in the deep blue.

   Canary draws its paths in flat colour, with no hatch (`flatPaths()`):
   a path's shadow, its chip and its swatches are one light colour, its
   roof seen from the sun that colour and its walls a tone darker, and
   its line, its dashes and its rule on the solar analysis a darker tone
   of the same colour. The colours are written once (`PATH_FILLS`), the
   line tones in `PATH_INKS`. They were the dark inks of a hatch laid
   flat, and were too dark: each is now L* 64 or over, and four of the
   seven are Canary's own, its lilac blue, its lime, its rose and its
   pale yellow; an apricot, a sky blue and a violet are added where its
   hues leave room, as bright as its own. The rules above are asked of
   these colours (any two ΔE 30 apart or 20 in lightness; the 20 pairs a
   deck can compare ΔE 15 apart to a red-green colour-blind reader; 15
   from every band of hours), and with them: 30 or more from every grey
   of shadow, 40 from the site's red line, 35 from the white ground,
   black text on each at 4.5:1 or better, and every wall L* 49 or over.
   One shortfall is named in the test: to a protanope the rose is a warm
   grey, 13 from the grey of the buildings on site, and its deep rose
   line and its own dashes carry it there. The lines are 3:1 or better on
   white and 30 or more from every grey; they are not told apart by hue
   for a colour-blind reader, each has dashes of its own. On the solar
   analysis a path's swatch is a block of its colour with its dashed line
   running on past it, as the shadow page's key draws it, so it is not
   read as a band of hours. `test/feasibility-solar.mts`,
   `test/feasibility-sun-eye.mts` and `test/feasibility.mts` check it.

   In Heron every path is black or a grey, the
   accent left to the site and to what the page says (the bonus was in the
   accent, which read as the heat map's red of five hours and over and
   lay on the red site chain). Each path is told apart by the angle of its
   hatch and the dashes of its line (`PATH_HATCH`), and the paths a deck
   can show at once by their weight too: six greys from black to the
   lightest that keeps 3:1 on the pale fill, 12 apart in lightness (CIE
   L*) but for the bonus and what is rebuilt, which six greys in that
   range cannot keep 12 apart from every other and which are hatched 67.5°
   apart and dashed unlike. TOD and low and mid-rise share a grey, as no
   deck draws both. The other styles hatch at 45° in one dash. Every path
   is hatched; none is solid. `test/feasibility-solar.mts` measures the
   inks, and `test/heron-mono.mts` checks that Heron's pages keep to
   black, greys and the accent, the heat map of the hours of sun apart.
   All three draw and cast what stands as it stands
   (`FeasibilityStudy.standing`, `computeRetained(…, measured: true)`):
   its buildings at the storeys page 03 counts and the heights they are
   measured at, each storey a share of its building's height
   (`Tier.storeyM`, `storeyLevels()`), two storeys' height where none is
   recorded. The path that rebuilds what stands is a model of its own, of
   the same floor area, at the study's floor to floor. A building's
   storeys are counted one way on every page (`standingStoreys()`): its
   height to the ridge less the roof allowance, over its kind's floor to
   floor, so a house of 4.9 m is one storey; page 03 gives a range where
   its buildings differ ("1 to 3 storeys"). Page 01 sets what stands by
   its floor area, as its table does, and the gain within the controls on
   the same measure.
   The sun eye views and the solar analysis also count a facade's sun one
   way (`facadeShare()`), so the share with 2 h or more is the same figure
   on both.
13. **Controls and assumptions** — the assumptions the study rests on (floor
   to floor, efficiencies, the mix, the plates, the parking rates, the nearest
   station) on the left; on the right, the full table the office's
   development summary (DA 002) keeps — CONTROLS, PROPOSED and COMPLIANCE for
   the LEP, the parking, the Apartment Design Guide and the Housing SEPP.
   The assumptions are those of the paths drawn: the scheme within the
   controls', and where the zone takes no building type the study draws, the
   paths' that are drawn; the apartments' rows (their efficiency, the mix,
   the plates, the sun) wherever a path drawn holds apartments, and the low
   and mid-rise housing's own roof beside the study's. They were the scheme
   within the controls' alone, so Maroubra Road's page (R2, the scheme within
   the controls none) gave the commercial efficiencies, GFA 85% of GBA and NLA
   90%, and no mix or sun, where every path it drew was apartments at 72.5%
   and 85%.

A page's text column has to end above its key, and the printer measures it
once the page is laid out (`fitSlides()` in `src/render/pdf.ts`): a feasibility
spread's tables close up, to four fifths of their size at most, where they
would reach the key. Where that still leaves the column's last block less
than 1.5 mm over the key (a long key: Canary's zones beside the neighbours'
future and their heights and the trees, at 30 The Corso, Manly), the key
closes up too, its words, rows and symbols at one scale with the gaps
between the column's blocks, to 85% at most, until the column stands over
the key as it does over its own next block; a page the tables fitted is left
as it was. The key is read where it will print, not where it is laid out:
the page then stands the key's lowest ink on its last line, which can lift
the key (0.74 mm on Lidcombe's TOD page in Kingfisher), so a column that
would print less than 1.5 mm over it has the key closed up for it, or lower
it (0.16 mm on every path page in Flamingo), so a column that would print
clear of it is left alone. A column that still stands on its key, or less
than 1.5 mm over it, is named in the log (`WARN page …: its text column
runs … mm into its key`, said as a tenth at least for any overlap, or
`… stands … mm over its key, less than 1.5 mm`, its Total row on the key's
top rule) rather than printed through the key, or against it, without a
word. `npx tsx test/print-check.mts` lays a made-up deck out in each style,
checks that every column ends above its key, that a long key closes up to
keep a column clear of it and touches no other page, that a column the key
at 85% leaves less than 1.5 mm over it is named, that a key the settle
lifts closes up for its column and one it lowers is left alone, that the
log says which way and how far, and that a column with more in it than its
page holds is caught.

Each drawn path's right page is its indicative massing as an axonometric,
seen from the main street's corner, among the neighbours at their recorded
heights (Overture, its gaps filled from OpenStreetMap, and where neither
records a height Google's 3D meshes over the massing's window, read as the
site report reads them — see *Heights from the meshes*; dashed where none
of them has one), with each tier's envelope
dashed and the LEP's height of building plane over the site. Round it, in pale dashed glass,
the future context (`src/lib/futureContext.ts`, tested in
`test/future-context.mts` and `test/feasibility-futures.mts`): what the neighbours may
build, as the office's building envelope assumptions have it. On each lot
within 120 m that may redevelop (zoned for flats, R1, R3, R4, MU1, E1, E2,
B1–B4, with a height of building of three storeys or more, and not held by the
capacity study), the largest feasible footprint its envelope holds: 22 m deep
where its long faces look east and west (ten apartments a floor), 18 m
double-loaded along an east–west axis (eight), 12 m single-loaded either way,
at most 45 m long and at least 15 m; the envelope the lot set back 6 m from a
street and, from its other boundaries, by the ADG's half separation for the
storeys it rises to (6, 9 and 12 m), the footprint along the street, nearest
it. It rises to the lot's height of building at 3.1 m a storey, and where the
floor space ratio would stop it short, the footprint shortens so the floor
area the ratio gives still reaches the height. A lot too narrow for any
footprint alone, or held below its height by the setbacks, is joined with the
next lot along in the same zone, as owners amalgamate, up to six lots, kept
where the joined lots use the land better, the lots nearest the site first.
A lot still too small even joined, or one the capacity study holds (a strata
scheme, a heritage item, a mature development), stands as it is.

The neighbours rise by the same rule as the path they are drawn round
(`FUTURE_RULE`, `futureOf()` in `src/render/feasibilitySheet.ts`; Z. 2026-11:
"the future context should be the same rule for our site and the other
site; if we go LEP + 30 there should be applied for neighbours"):

- **What stands today**: no future round it. Its pages draw none and test
  nothing built out ("don't show future context for stands today").
- **Rebuilt as it stands, within the controls, reshaped**: each neighbour
  to its LEP's height and ratio.
- **Affordable bonus**: every neighbour that redevelops 30% over its LEP's
  height and ratio, on the same land as within the controls, keeping what
  it was at its limit (`base`). No threshold of size: the site's own path
  has none. (A first cut gave the bonus only to a building of 2,000 m² or
  more in a zone that takes flats, "in reasonable cases"; the lib keeps
  the threshold, `BONUS_MIN_GFA_SQM`, for a caller that wants it.)
- **Low and mid-rise**: the Housing SEPP's chapter where it gives the lot
  more than its LEP (`lmrForLot()` in `src/lib/lmr.ts`; DPHI's summary of
  key provisions, read 2026-11): a residential flat building of 9.5 m and
  0.8:1 on 500 m² or more in R1 and R2, which the LEP's own table does not
  take; in R3 and R4, 22 m and 2.2:1 to six storeys within 400 m of the
  centre, 17.5 m and 1.5:1 to four from 400 to 800 m. A lot's distance
  from the centre is the site's plus its own from the site, so none is
  brought nearer than it is.
- **TOD**: the SEPP's TOD controls where they give the lot more
  (`todForLot()` in `src/lib/tod.ts`): 22 m, 24 m for shop-top housing,
  and 2.5:1, the site being in a TOD area.
- **Envelope to the height**: each neighbour to its LEP's height with no
  ratio over it.

The pages before any path (the land page) take the rule of the path the
study leads with. The keys and the assumptions page say which rule is
drawn and count what each gives; `feasibility.json` carries
`futureContextByPath`. `FEASIBILITY_FUTURE_POLICY=lep` reads the LEP alone
round every path.

Small sites are amalgamated together ("for amalgamation we should apply
amalgamations of small sites together"): a site the capacity study marks
only for being small (under 250 m²) is no longer held as it stands. It
cannot build alone, and is joined with the lots next to it, up to six lots
(it was three), as a developer assembles a block. A strata scheme, a
heritage item and a mature development are still held. The land page
outlines each group of lots joined as one site, dashed in blue.

In a path's massing each neighbour is in its zone's colour (since 2026-12;
it was a white model, still drawn with `FEASIBILITY_ISO_MODEL=white`; in Flamingo
each is a pale grey outlined in gold, `FLAMINGO_TOWN=zones` for its
zone's colour), and a
strata scheme has a line of its class's colour round it (the one class of
ownership a buyer must see in it; not in Flamingo's grey town, where every
neighbour is outlined alike). In the white model a strata scheme alone
is in its colour, and the futures are blue glass over what stands, the
headroom the limits leave; there `FEASIBILITY_ISO_TOWN=classes` draws every class
in its colour, `zones` the zones' or the storeys' colours as before
(`zones` also leaves the strata line off the colour model). The neighbours on
a lot that redevelops stand today and give way to it built out: the
compliance pages test the sun and the separations against both. A height
mapped as an RL is not read for a lot (its ground is not known), and the
bundle carries each lot's zone, height and ratio (a bundle from before the
lots' ratios reads a building's on the lot). The proposal's
outline is drawn over everything, so a future neighbour in front of it does
not hide it, and a future far above what stands runs out of the frame, as the
height plane does, the frame saying how high it goes. The massing is drawn
after the poster maps of a city (`src/render/axonometric.ts`, the drawing
the site report's built form page shares): every neighbour in its
zone's colour, bold, as the plan beneath tints its lot (the ePlanning colour
where the style keeps it, the category's elsewhere), so the plan and the
massing agree (in Canary its walls turned from the light hatched as shade), on a cream ground of
the activity family — paper in every style. (The Feasibility's Canary massings, what stands today and
every option, are on white, their lots in a grey line: *"for canary. please make the background for whole
image white"*. The site report's built form page keeps the cream.) The key names every zone on
the plan, code and name (`R1 General Residential`, `MU1 Mixed Use`), each
with its colour: the lot's tint and, on the spreads that draw the
neighbours in their zones' inks, a block of that ink on it, so the page
says which colour is which zone rather than only that each is its zone's. The photograph goes under the
first page's plan in every style, and under no other page. The town runs to
the frame's every edge: the frame is fitted to the site and 40 m of town
round it (`FOCUS_M` in `src/render/feasibilitySheet.ts`, at the height of what
stands or is built on the site, or of the plane over it where it is near),
and the town is drawn 230 m out from the site, cut at the frame's edges, so
the pipeline reads the streets, lots, zones, controls, trees and neighbours
260 m round the site (`MASSING_M` in `src/pipeline.ts`).
The ground the massing stands on is drawn too: the streets as surfaces, kerb to kerb
(`src/lib/carriageway.ts`: each centreline swept out to the kerb lines where
the sheet has them, to its class's typical width where it has none, the
sweeps joined so a junction is one surface), white with the kerb as their
edge and a dashed line down the middle; the parks in the living green; the
trees, each a crown on a trunk, which the projection draws as a
circle (a sphere's outline), read off the aerial's green
(`src/lib/crowns.ts`: the photograph's green where it has a canopy's light
and shade, peeled into discs, the widest first, so a line of street trees is
a chain of crowns and a lawn is no tree) and merged with the trees
OpenStreetMap or an open council inventory records, which stand in for the
crowns read at them — none on a footprint, and none on the site where a
scheme stands on it, each a bold green with its light to the north-west;
and the traffic, a vehicle every so often down each street
on the left of its axis, none down a lane (`placeTraffic()` in
`src/render/axonometric.ts`, tested in `test/traffic.mts`). Most are cars,
a body with a cabin, in the families' solid colours in turn; among them
delivery vans, white mostly, a box behind a cab and a bonnet; rigid trucks,
a pale box on its chassis behind a cab; on the arterials and above,
articulated trucks, a trailer behind a long-nosed prime mover; and buses, a
skirt in the blue family under a band of glass and a white roof. The mix
goes by the street's class (a rigid truck now and then even down a local
street, a bus on the collector streets and above), the slots nearest the
site taking it first so the frame shows a bit of each. The site report's
built form page keeps its buses to the bus routes OpenStreetMap maps (a
local street a route runs down takes a collector's mix; where Overpass did
not answer, the class decides); the feasibility has no routes and goes by the
class. A vehicle that would stand over a kerb, a building or another vehicle
gives way to the next smaller that fits. And the people: a walker every so
often along each street's footpath, a body on the ground with a head over
it, and a rider every so often down the kerb side of the lane, two wheels
and a frame with the body over them, in the traffic's colours and a dark
grey in turn, none where a building or a vehicle stands and none on the
site. The sources line says they are there for scale, not counted. The bundle carries the trees (`trees`), read when the feasibility is fetched;
a bundle from before them draws the streets and no trees. Under the massing, the
envelope in plan at a round scale, on the ground the site analysis draws, kept to black and
grey: the lot lines, the kerbs (`src/lib/kerbs.ts`, indicative), the
neighbours' buildings, and on each numbered neighbour its street number, zone
and height of building (`NO. 13–17`, `R4 · HOB = 28m`), written inside its
building where they fit and on its lot where there is no building to hold
them; the street names along the roads. Over it each tier's envelope and plate, the tiers numbered in the band
that is each one's own, toward the middle of the main street frontage.

The study (`src/lib/feasibility.ts`, tested in `test/feasibility.mts`) works on the lot in
local metres:

- **Building type, from the zone.** Residential flat buildings in R1, R3 and
  R4; shop-top housing — shops on the ground floor, apartments above — in MU1,
  E1 and the old business zones; offices over a podium in E2–E5, B3, B5–B7 and
  IN1–IN2; nothing apartment-shaped elsewhere (R2, the recreation, special
  purpose and conservation zones), where the sheet gives the FSR's floor area
  alone. Permissibility is the LEP's land use table's to confirm.
- **Storeys, from the height.** A 4.5 m retail ground floor in a mixed zone,
  3.1 m residential storeys, 3.8 m commercial, and 1.5 m kept under the
  height for the roof and plant. A height mapped as an RL (Parramatta CBD's
  `m(RL)`) is read above the ground the contours give at the corners.
- **The envelope, in tiers.** Each boundary is a street frontage (a named road
  within 20 m and 35° of it), the rear (facing away from the main frontage) or
  a side. Apartments step back from the side and rear boundaries by ADG 3F's
  separations — 6 m to four storeys, 9 m to eight, 12 m above — and 6 m from
  the street in a residential zone. In a centre the shops fill the lot, the
  podium (four storeys) is built to the street and side boundaries and kept
  6 m off the rear, and the tower above steps 3 m back from the street. The
  envelope is found on a grid, each cell tested against each boundary's
  setback, so an L-shaped lot keeps both wings.
- **The plates.** Apartments are held to ADG 2E's 18 m depth — a perimeter
  round a courtyard that keeps the separation across it, on a wide lot — and
  a residential tower (nine storeys and up) to a 750 m² plate, centred by
  eroding the envelope evenly.
- **The floor area.** Storey by storey up the tiers, until the height runs
  out or the floor space ratio does; the sheet says which governs. No FSR
  mapped: the height does. GFA is taken from each storey's plate (its gross
  building area, the office template's BEA) by the template's building
  efficiencies, as sun-study's yield analysis keeps them: 72.5% residential,
  95% retail, 85% commercial; the net lettable area is 85% of residential
  GFA and 90% of retail and commercial. Where the FSR governs, a leaner
  efficiency builds the same floor area higher.
- **Apartments.** The net lettable (saleable) area over the mix's
  average size, shared out by the mix. The mix is the office's feasibility
  template, as sun-study's yield analysis keeps it: no studios, 20% one
  bedroom, 70% two, 10% three and no four-bedroom flats, at 35, 50, 75, 100
  and 120 m² — an average of 72.5 m², each at or over ADG 4D-1's minimum
  (35, 50, 70, 90, and 12 m² more a bedroom over three). Four bedrooms park
  at the three-bedroom rate, the Guide's being for three or more.
- **Parking.** Within 800 m of a station or light rail stop, ADG 3J-1 caps a
  council's rates at the Guide to Traffic Generating Developments': its CBD
  rates in Parramatta and Sydney CBDs (0.4, 0.7 and 1.2 a dwelling, a visitor
  space per seven), its sub-regional centres' elsewhere (0.6, 0.9, 1.4, one per
  five). Beyond 800 m a typical DCP's rates stand in, and say so. Retail and
  offices at one space per 100 m² near a station, per 40 m² beyond; bicycles,
  motorcycles (one per fifty car spaces) and the basement levels the spaces
  need at 30 m² each over 90% of the site.
- **The ADG checks.** Communal open space (25%), deep soil (7%, with its
  minimum dimension by site area, against the ground the ground floor leaves),
  the separations, apartment sizes against 4D-1's minima; cross-ventilation is
  marked for the design to test. Solar access and overshadowing are tested on
  the massing, as the next two points say.
- **Sun to the apartments (ADG 4A-1, 4A-2).** `src/lib/solarAccess.ts`, tested
  in `test/solar-access.mts`, gives each drawn path's apartments their hours
  of sun on 21 June between 9 am and 3 pm AEST, by the quarter hour. The study
  knows how many apartments each storey holds, not where, so each storey's
  facade is shared among them in equal lengths: the plate's outline, a
  courtyard's too, less any wall built to a side or rear boundary, where no
  window can go. An apartment has the sun when at least a metre of its
  facade, a metre above its floor, does (the ADG's 1 m² on the living room's
  glass, the living room taken to be on its sunniest face). The line to the
  sun is tested against the neighbours at their recorded heights (a nominal
  two storeys where none is recorded) and the scheme's own tiers. The share
  with the hours asked (two in the Greater Sydney Region's councils and in
  Newcastle and Wollongong, three elsewhere, `adgSunHours()`) is set against
  4A-1's 70%, and the share with none against 4A-2's 15%. Both are given again
  with the neighbours built to their futures, where any rises. The hours are
  counted in all, as the ADG's criteria read; `"sun": { "continuous": true }`
  counts the longest unbroken run instead, for a council that reads them so,
  and the pages say which. The solar access page's massing colours each
  apartment's facade yellow where it has the hours.
- **Sun on each facade and roof.** `facadeSun()` in `src/lib/solarAccess.ts`
  gives every face of a scheme its hours, storey by storey in cells about
  3 m wide, read 1 m above each floor, both today and built out (and
  `roofSun()` every roof, the plate each tier's roof is less the tiers above
  it, in cells about 3 m square, clipped by `polyclip-ts`: the feasibility no
  longer reads it); the compliance sheets colour the massing's facade cells
  by their band of hours
  (`sunBands()` in `src/render/facadeElevation.ts`: seven bands, loriini's,
  none, under 1, 1–2, 2–3, 3–4, 4–5 and 5 hours and over, after the rainbow
  lorikeet: three blues short of two hours, a green where a face just makes
  them, then yellow, orange and #FF5A3D for the most sun; each style takes
  its own blues and greens). The same module can unfold the faces into
  strips (`unfoldedFacades`), which no sheet prints yet.
- **The shadow it adds (ADG 3B-2).** The ground the scheme puts in shadow at
  each hour from 9 am to 3 pm that is in sun today (the neighbours and what
  stands on the site casting theirs), sampled every 1.5 m over the open
  ground of the parks (RE1, C1), the LEP's heritage items and the residential
  lots (R1–R5) it can reach; the ground under a roof is left out. The table
  gives each kind's most and its hour, and the residential lots it shades,
  with those it takes below a common DCP test (half the lot's open ground in
  sun for the same hours), which pass it today. The ADG asks overshadowing
  minimised, a judgement, so a path that adds shadow takes the dash, and one
  that adds none the tick. The bundle carries the heritage items' outlines
  (`heritageItems`); one from before them says the items were not measured.
  The ground is flat and the trees cast no shadow: the figures are a test of
  the massing, for a solar access study to confirm.
- **Separation (ADG 3F-1).** `src/lib/separation.ts`, tested in
  `test/separation.mts`: the least distance in plan from each built tier to
  each building that faces a wall of it within 24 m, in the band of storeys
  the two share, against the separation the ADG asks between buildings: 12 m between habitable
  rooms up to four storeys, 18 m from five to eight, 24 m from nine, and 9,
  13.5 and 18 m where one face is blank. Which faces have windows is the
  design's, so a distance between the two figures holds only if one is
  blank. A neighbour's storeys are its height at 3.1 m (two where none is
  recorded), today and as its controls let it rise; a building across a
  street is left to the street and the DCP, and a tier built to its side
  boundaries (a podium, the shops) has blank walls there and is not
  measured. The envelope already keeps half of each separation to every
  boundary, so a shortfall is a neighbour's nearness to its own.
  **Only a building that faces the scheme is measured** (*"don't measure
  building diagonal from corner to corner. It's not important. Only
  orthogonal neighbours"*, of a dimension drawn from the scheme's corner to
  the corner of a building diagonally across): the distance is taken square
  to a wall of the scheme, to what of the neighbour stands in front of that
  wall for a metre of it or more (`facingDistance()`, `FACING_M`). A
  neighbour in front of none of its walls is corner to corner with it, on a
  diagonal no window looks along, and is left out of the plan, the floors
  page, the table and the count alike. One that faces a wall a little
  turned from it is read at the least distance between the two, as before;
  one that wraps the corner is read where it faces a wall, not on the
  diagonal.
- **The Housing SEPP.** The in-fill affordable housing bonus — up to 30% more
  FSR and height for 15% affordable housing — as a second run of the study,
  and a note where the site is in a TOD area, whose controls may apply instead.

Every one of these numbers is in `DEFAULT_ASSUMPTIONS` and can be overridden
from `feasibility_assumptions.json` in the address's output folder (the CLI's
`out/<slug>/`), any subset of the fields:

```json
{ "mix": { "studio": 0.05, "one": 0.25, "two": 0.55, "three": 0.15, "four": 0 },
  "sizes": { "two": 85 }, "podiumStoreys": 3, "towerPlateMax": 850,
  "parking": { "one": 0.5, "two": 1, "three": 1.5, "visitor": 0.2, "basis": "the council's DCP" },
  "sun": { "hours": 3, "neighbourHours": 3, "continuous": true } }
```

(`sun.hours` sets the hours of mid-winter sun the apartments are held to in
place of ADG 4A-1's for the council, `sun.neighbourHours` those the
neighbours' open ground is (unset, the first), and `sun.continuous` asks
them unbroken.)

The deck prints the ones a run used. It is a feasibility figure, not a design:
DCP setbacks and street wall heights are the design's to test, the sun and
shadow figures are indicative, and mapped controls are not a planning
certificate. Outputs:
`FEASIBILITY.pdf` and `FEASIBILITY.booklet.pdf` (see *The cover and the booklet*), a PNG a spread in
`feasibility/`, `.csv`, `.json`, and
`data/feasibility.json` (the bundle, which redraws with no refetch). A bundle from
before the future heights, the lots' zones and numbers and the kerbs still
draws: without the future neighbours and the plan's labels, its kerbs worked
out from the lots and the roads; one from before the outlines of what stands
gives its figures without drawing it.

### The deck

`--type slides` draws the OVERALL ANALYSIS deck: A3 landscape spreads (each folding into two A4 pages) for the
content part of a feasibility study or design report, specified in
`docs/SLIDES_SPEC.md`. All eighteen slides of the spec exist. The deck
opens on *Country*, as an acknowledgement of the Traditional Custodians (the
page is described below with the layers it holds); then *location*: the
site in its region at 1:100,000 — in Heron and Canary over the region's
photograph in grey under the veil; in Flamingo and Kingfisher the land's
shape banded every 40 m from the elevation model, hatched under its hillshade,
with contours every 20 m traced from the model and a kilometre grid from
the site, the national parks and reserves, the sea in the water's tint and
the harbour, the rivers and the lakes named, the
council areas outlined and named with the site's own tinted, the motorways
cased over the arterial roads, the railways a plain yellow line cased in
white as the motorways are, not a track symbol, and their stations, the suburbs
named, 2, 5 and 10 km rings round the site, and the centres of The Sydney
Plan (2026) by type — with the distance to the Sydney CBD, the nearest
centres, stations and reserves, and the region, the former district and the
council. Then *character*: Wikipedia's summary of the suburb
as the seed text, the places within 1.5 km with articles of their own,
numbered on an aerial of the planning window, and the first eight of them
pictured: each in its own photograph where Commons holds one freely — the
image Wikidata gives the article's item (P18) or the article's lead image,
whichever Commons' own record of the file (its name, description,
categories and where it was taken) says is the place, Wikidata's first; a
montage or a skyline that names no place is not it (the Central Synagogue's
P18 was a montage of Sydney), nor a photograph geotagged more than 1.5 km
away (`judgePlacePhoto` in `src/fetch/character.ts`) — credited with its
author and licence; else from the street where Google Street View is keyed (the nearest
panorama, which can stand in a tunnel, a car park or a museum's hall, so it
comes second); else from above. A photograph of a plan, a logo, a room or a
sign is passed over, and a portrait one is cropped from near its top. All of
it is what the office's own reading and photographs replace. Next to
it the *streetscape*, the street seen before the plans are read:
the site's street as two elevations across the spread, as `--type
streetscape` draws it (both faces on the one spread, every building whole,
the tallest included: the deck's window is the first of 1:1000, 1:1250,
1:1500 and 1:2000 at which the street long enough to fill the spread has its
tallest buildings whole by their recorded heights, `runStreetscapePipeline`
with `fit: 'deck'` and `deckWindows()`, so a low street is drawn 390 m long
at 1:1000 and a street of towers longer and smaller; the meshes are rendered
as high as the tallest building stands and some sky, as fine as the scale
needs; the page then measures the meshes' roofs again and takes the largest
scale that holds them, `layoutFaces` with `whole`; the buildings' lines, heights and
levels over the faces, the conservation areas bracketed, a tower that runs
past its band's top cut there as the meshes are, its tag kept inside the
band; see *The streetscape* below), laid out as the built form page (after height of buildings)
is (the drawing across the whole spread under the deck's heading, no rule
under the subtitle, a lead over the right-hand page, the sources in two
columns across the foot): Street View's photographs laid on Google's
Photorealistic 3D Tiles, and nothing else. The deck takes the page only
where the tiles reach the street, which they do in the cities and not in
every town (Orange and Katoomba have none): a collage of flat Street View
frames reads as a mess, and blocks at their recorded heights are no
streetscape, so a street the tiles miss, a run without
`GOOGLE_MAPS_API_KEY`, a failure, or `DECK_STREETSCAPE=0` leaves the page
out, and the deck fetches no frames to rectify. The recorded heights
(`faceSkyline` in `src/fetch/streetscape.ts`: the footprints on the face's
side within 35 m of its building line, at their heights over the ground,
the tallest where they overlap) choose the deck's window. Then
the planning pair: a
*planning overview* of four maps at 1:8000 around the site (land zoning in the
statutory colours, height of building, heritage with the State Heritage
Register, and the housing-policy maps — TOD areas, town centres, State
significant development sites, precincts) and *planning controls at the site*,
a table of every mapped control with its source and currency: zone, height
(with its units, since some LEPs limit in RL), FSR, lot size, heritage,
local provisions, SEPP maps, the DCP with its link, contributions, tree
canopy and the council's housing target. Then *strategic context*: the
documents over the site, top down and one line each with their links — the
State Land Use Plan, the regional plan at the point (The Sydney Plan since
13 August 2026, which replaced the 2018 Region Plan and the five district
plans; the 2041 regional plans elsewhere), the council's local strategic
planning statement from the Planning Portal's index, the plan, the DCP, the
contributions and the housing target — with the extracts left to the author;
the map holds the housing-policy areas and precincts, each kind in a colour
of its own with a pictogram at its heart (a train for a TOD area, a square
for a town centre, a star for a State significant site, a pennant for a
precinct), and when none lies on the block's page it widens, as far as
1:25 000, until the nearest two do, over the region's roads and rail, the
sea under the land (the council areas are the land; the harbour and the bays
are the boundary layer's unincorporated areas and the open sea the gaps
between them) and the railways in the key; the site's ink made vivid and
cased in white, so a speck at 1:25 000 is seen. On the region maps — this one and
the location's — the railways are a plain line like the motorways', in
yellow and cased in white, not a track symbol, with the stations as discs.
Then *topography*: the landform
at 1:5000: the ground's ramp after the old survey sheets (`terrainRamp()`
in `src/render/atlasKit.ts`: sand on the flats, pink then salmon up the
slopes, violet and the deep blue on the heights, each step the style's own
family, so Heron's is terracotta and indigo and Canary's sharper); in
Heron and Canary the ground in 5 m bands washed along it under a strong
hillshade from the State's 5 m elevation model; in Flamingo and Kingfisher
no fill at all, the contours alone, traced from the model every metre (the
fives heavier and numbered), each coloured by its height up the same ramp,
darkened to read as a line; with the 2 m contours numbered along the index
ones, the water named, the high and low points of the page and the site's
level marked, roads and rail over it and two section lines through the site
(the ground under each section in the map's bands; no water is marked on
them, since the model's level where a line crosses a river read wrong),
A–A′ down the steepest fall and B–B′ across it, each drawn as a section
with the site and its levels marked; the text gives the site's RL range,
fall, grade and aspect and where the high ground and the water are. Then
*height of buildings*: every building footprint in the window coloured by height
band (Overture Maps, read from its public bucket by DuckDB through
`src/py/overture_buildings.py`, its gaps filled from OpenStreetMap through
Overpass — a footprint Overture misses joins, and a footprint it holds with
no height takes OSM's height or storeys; OpenStreetMap alone when DuckDB
or Overture is not there; where no source gives a height, Google's 3D
meshes where the deck has them — see *Heights from the meshes* below — else
the storeys of a determined development application on the lot, hatched
and said so), the
storeys of the buildings within 250 m as a
histogram with the LEP height plane marked on it, and section A–A′ again
with the buildings it meets drawn at their heights and the height plane
dashed over the site. Then *built form*
(`formAtlas`), laid out as the streetscape page is: the
drawing across the whole spread under the deck's heading, a lead over the
right-hand page, the sources across the foot. It is the city 300 m
round the site as the feasibility's massing draws it (`src/render/axonometric.ts`),
the camera off the nearest street looking down 35°, every building in the
colour of its height band as the height of buildings page keys them, windowed, dashed
where no height is recorded; the site's own building in the site's ink, all
keyed as every page's key is, in one column on a white ground padded
alike all round, over the drawing's bottom-right corner, above the
sources' second column (the foot's two columns aligned at their top; a
little block in each storeys' colour, lit as the drawing lights its
buildings, the dashed block of no recorded height and the site's own); the
streets white kerb to kerb (the kerbs worked out from the cadastre), the
parks green, the trees read off the aerial as crowns (`green.crowns`, 330 m
round the site, `lib/crowns.ts`), a little traffic, people on the footpaths
and bicycles at the kerbs. Then *movement*: roads by function, rail and
stations, the walking reach from the site (Valhalla) in bands of three
minutes to fifteen, each band's edge a dashed line in its own colour up the
style's ramp, the warmest nearest, its minutes written on it in the same
colour, over the buildings as a quiet
figure-ground in the family's palest tint, so the blocks read and the
streets between them stay white; the walks themselves from the site to each
place the page lists within fifteen minutes (its parks, schools, halls,
stops and stations), routed on foot on the network by the public router
when the deck is read (`routes` in the movement data), each a thin
translucent line in the family's deepest ink, so a street many walks share
darkens, with an arrowhead where each arrives, the place's dot in its
family (the living green for a park, the activity orange for a school or a
hall, the transit blue for a stop) and numbered to the key; every station
within the reach is routed too, listed or not, and its walk drawn heaviest
with its minutes and metres along it, the corridors of the place; under all
of them every street the reach holds, as a faint mesh in the same ink, the
paths of the place that the walks pick out (no straight lines to the
stations: the walk is the way, not the bearing); the journeys to the
Sydney CBD and the nearest major centre by car and by bicycle from the
public router, as bars of minutes; the car parks OpenStreetMap maps, on the
map as P marks sized by their tagged capacity and as bars of the walk to
the nearest, with their spaces, bus stops (Transport for NSW with the key, else OpenStreetMap),
bus routes, cycleways, footways and one-way streets (OpenStreetMap through
Overpass) and the LEP's active street frontages, with a table of the
nearest stations and a wide walking-reach strip at 1:16000 naming the
suburbs and stations around. Then *green and public domain*: the parks and
reserves around the site (the recreation and conservation zones, and the
Greater Sydney Green Grid's named assets where the Grid reaches), the
National Parks estate, the public facilities — schools, childcare, libraries,
pools, health and community centres — the council's street trees drawn at
crown size where an inventory is open (City of Sydney), the walking
isochrones again, four figures (the canopy on the site's block, the share of
the window that is public open space, the nearest park, the facilities), a
table of the nearest open spaces with area, distance and walk band, and a
wide strip of the 2022 tree canopy by mesh block, against the Region Plan's
40 % target. Then *environmental constraints*: two maps of what the
State's hazard, protection, coastal and corridor layers put around the site
(bushfire prone land, flood planning, landslide, acid sulfate soils,
salinity, mine subsidence, groundwater and drinking-water catchments,
riparian land and wetlands, the coastal maps, biodiversity and scenic
protection, airport noise and obstacle limitation surfaces, rail corridor
and future infrastructure corridors) and a table that gives every layer a
definite answer — at the site with its class, nearest in the window, none in
the window, or not mapped by this LEP at all, checked plan-wide so an
absence is stated rather than implied — with the arterial roads and
railways beside the site as noise sources and the soil landscape at the
site. The map stands on the aerial, greyed and veiled as the planning
overview's is, in the styles that stand on one: on paper alone it was a
blank with a few washes on it. *Country*, the first page: the open layers of Country over the wide strip — the
pre-1750 plant communities of the State Vegetation Type Map over the land's
shape, each named in the key beside its own swatch (the site's said so), with
no chart of their shares, with the watercourses, the coast, the crests read from the elevation
model, the National Parks estate and the gazetted Aboriginal Places — with
the Aboriginal heritage the open registers map over the strip: the LEPs'
scheduled Aboriginal items and the two plans' maps of Aboriginal cultural
landscapes (Lake Macquarie's sensitive Aboriginal landscapes, Moree Plains'
places of Aboriginal cultural significance), Heritage NSW's Aboriginal
Heritage Impact Permit boundaries, active or expired, and the Indigenous
places of the National and Commonwealth Heritage Lists and of the Register
of the National Estate, labelled an archive with no statutory force (a
nomination is said to be one, not a listing: the Sydney Cultural Crescent
Rock Art nomination takes in most of the Sydney samples' strips). With
them the Local Aboriginal Land Council, the National Native Title Tribunal's
registers at the site and over the strip, the plant community and the soil
landscape at the site, the nearest watercourse and foreshore, the site's
level against the nearest crest, the gazetted places within 10 km and the
public ASDST likelihood model; the slide states that AHIMS is not open and
that a search precedes any works, and that the name of Country, the language
and the cultural narrative are the office's to develop with Knowledge
Holders, not generated. The land council areas are named large across the
ground they hold, and no road, rail or cadastre is drawn: the land as it lay,
with contours every 10 m from the model over the communities as a hint of its shape. A motif for an area's ground is its people's to give: the
map draws one over a land council area only where a tile has been placed at
`assets/motifs/<land-council-name>.svg` (or `.png`) with their permission,
and borrows no art style of its own. Then *the site*: the site plan on the aerial at a round scale that
fits the lot, with the boundary lengths from the digital cadastre, the
corner levels from the elevation model, the existing footprint and its
height, the neighbours' numbers and the street names, the easement
geometry where the cadastre has any; a table of what the open data says
before the survey and the title search (lot and plan, areas, frontages,
zone, height, FSR, lot size, heritage, the existing building, levels,
easements, land value, sales, public land, the imagery's capture date);
and the block at 1:4000 with the last two years of single-property sales
within 300 m sized by price, the State government and Crown parcels, and a
table of the latest sales. Then *existing site condition*: with a Google
key, Street View frames of each street frontage (square to it, at the
corners, oblique to the long ones and along the street both ways), kept only
where the camera stands in the street and sees the site past its neighbours;
or, where Street View gives none (or no key is set), the open street-level
frames that look at the site (KartaView, no key; Mapillary with a client
token), one per side of the site where there is one;
all keyed by number to a plan of the camera positions with each view cone
and captioned with the street, the distance and direction from the site, the
direction of view, the source or contributor and the month; the 1943 aerial survey of Sydney beside
today's imagery over the same ground at 1:2500; and, where no open frame
covers a side, placeholders sized for the site visit's photographs, which
replace all of these. Then *grid, sun and views*: the bearings of the
street grid (the roads in the window, length-weighted, in 5° bins, drawn as
a rose) and the site's long axis against them; the sun path computed for the
site (21 June in standard time, 21 December and the equinox in daylight
time, the hours marked) with sunrise, the noon altitude and sunset; the
neighbours' shadows over the site on 21 June, every hour from 9 am to 3 pm,
each hour one translucent layer over the last so that the depth of the
tint is the hours in shadow, cast from the footprints and their recorded
heights at 1:1000 (the sun path, the street-bearings rose and the wind
roses are drawn in the same ink as the shadows, its lighter cuts for the
lesser arcs and the lighter winds, so the page is one colour), with the share of the site each hour leaves in shadow
and the share that keeps the sun all day; and the sight lines
from an eye just under the height limit, over the 5 m elevation model, to
the skylines within range, the named water and the coast and the park next
door — a cone where the ground leaves the line clear, a dashed line to the
point where it rises across it — with a table of them; and summer and winter
wind roses from NASA POWER's hourly reanalysis over the last five years, with
the frontages that face the prevailing winds named. Then *development
activity*: every
application lodged in the council area over the last five years, from the
Planning Portal's Online DA feed, clipped to the window around the site. The
ones of a scale that shapes the context — four storeys, ten dwellings or
$5 M and up, house-scale work discounted — are numbered on the map, coloured
by status and sized by cost, over the TOD and precinct washes and any planning
proposal on exhibition; beside it four figures (applications, sites of scale,
dwellings proposed, value), lodgements per year and a table of the largest
sites as lodged, with storeys, dwellings, cost, status and dates. The feed is
council-wide and slow, so it is cached on the volume for a day
(`out/.cache/da/`); `--da-years 5` sets the window. The State significant
applications come from the Department's Major Projects register, which has
no feed: its listing for the council area and each project's page are read
and cached (`out/.cache/majorprojects/`, a week), and the projects in the
window are drawn as S-numbered diamonds and head the table with their
stage, decision and date, one on the site flagged as such. Then *people and market*:
the site's SA2 and LGA against Greater Sydney (or the rest of the state) from
the 2021 Census — medians, age profile, dwelling structure, tenure, travel to
work — with the ABS population series since 2001 and the TZP24 projection to
2066, SEIFA 2021, the Valuer General's land values of the site and the sales
register within 400 m, and the nearest government schools with their
enrolments. Census tables, projections and the school dataset are cached on
the volume for a month. Last, *opportunities and constraints*: two diagrams
at 1:4000 around the site assembled from the layers the other slides fetched
— reach, the housing-policy maps, active edges, open space, the clear sight
lines and the winter sun's sweep on one; heritage, the hazard and corridor
layers, the busy roads, the neighbours' winter shadows, the fall, easements
and street trees on the other — with numbered markers keyed to two lists of
templated statements (up to nine each) that the data supports and the author
edits: the nearest station and its walk, the TOD or town-centre map, which
frontage faces north, what shades the site, the controls, the heritage item
next door, the arterial road on one edge, the fall across the lot. And
*sources*: every dataset the deck read, grouped by publisher, with the slides
it served, its currency or edition (the LEP maps' currency dates and
amendments, the aerial's capture date, the census and canopy years, the land
values' base dates, the development feed's range, the Overture release), when
it was retrieved or when its cache was filled, and the attribution and
licence; with the layers' own dates, what is computed rather than sourced,
what remains to be obtained outside the open data, and the run's warnings.
Each slide carries the sentences that follow from the data and a marked
placeholder for the author's narrative. Outputs: `OVERALL_ANALYSIS.pdf` (and its booklet, see *The cover and
the booklet* below), `slides/<id>.png` per slide and `overall.json` with everything the deck says.

Where a council publishes its own DCP mapping as open data — the City of
Sydney does — the deck reads it too, for the sites in that LGA: building
height in storeys, street frontage heights, active frontages, setbacks.

Spread 08b is the capacity and opportunity study (see *The capacity and
opportunity site study* above) as a page of the deck: the same rules from
`src/lib/capacity.ts`, drawn on the template over one A4 page at 1:2000, the
author's marks from `capacity_overrides.json` beside the output. On the page
every lot is a ground of colour (Z. 2026-11, where a tick or a cross stood on
each): green where it has development potential, red where it has little, and
over the red why it is held, in the red's own deeper ink: a heritage item
ruled upright, a mature development dotted, a strata scheme hatched (one
reason, in that order). The site is the green, deeper, inside a black line.
The buildings as they stand are drawn over the lots as outlines alone, so
each lot's ground and pattern show through, and the roads, the railway and
its stations over those, so a corridor's ground does not hide its track. A property a railway line runs
through for 120 m or more is read as railway land, public and held: no
public-land layer holds the rail entity's land, the register names it only by
its station, and as a green lot the corridor was the largest "parcel with
potential" on the page. A lot a tunnel passes under is crossed in a lot's
width and keeps its reading. `test/capacity-page.mts` holds the fills in each
style, `test/capacity.mts` the railway. The feasibility
study reads the same study over its neighbours: a neighbour's future form is
raised only where the study finds development potential, and a strata
scheme, a heritage item, a mature development or a site under 250 m² stands
as it is; its last spread says how many were held, and `FEASIBILITY.json`
lists each neighbour's reading.

**Flamingo's built form in six colours** (Z., 2026-12, of the site report
beside a massing page of the feasibility as Flamingo's two-colour model first
drew it, a town of six colours in a gold line: *"how the report looks for
flamengo - thumbnail looks different than design we picked"*, *"report should
have this graphic"*, and, asked which page: *"Site report only, Built form
page. its not in feasibility"*). In Flamingo the built form page now draws its
town so (`slides.ts`, `formTownSix()`):

- Each building round the site is in one of the illustration's six colours
  (`DUO_TOWN` in `axonometric.ts`: a mint, a sky blue, a yellow, an apricot, a
  lilac and a leaf green), chosen by where it stands (`duoTownInk`), so the
  same building is the same colour in every drawing of it. Its roof is a paler
  cut of the colour and the wall turned from the light its second colour, as
  the two-colour model draws everything.
- Every one is outlined in gold, 0.45 m wide as drawn (`FORM_GOLD_M`; the page
  shows 600 m of town across its spread).
- The colour says nothing of the building. Its storeys are keyed on the height
  of buildings page, the plan before this one, and read here off its height;
  the sources line says so, and the key has one row for the town in place of
  the storeys' five.
- A building with no height recorded keeps the neutral, dashed. What stands on
  the site keeps the site's ink in its dark line, the one coral in the town.
  That line is as heavy as the gold round the town (`formSiteEdgeW`, Z.
  2026-12: "the outline for our building in flamengo report should be
  thicker. same thickness as neighbour volumes"); elsewhere it stays the fine
  0.2.
- `FLAMINGO_FORM=storeys` draws the page as it was, each building in its
  storeys' colour in the model's own line. `FLAMINGO_3D=flat`, Canary,
  Kingfisher and Heron keep their storeys' colours.
- The feasibility is not changed: its massing and floors pages keep the grey
  town of its mix.

`test/built-form-town.mts` holds it.

### Corrections from the Maroubra markup (2026-11)

Z.'s marked-up Canary deck for 86, 88-90, 94 Maroubra Road, page by page:

- *Topography*: the ground's ramp is the hypsometric tints of a topographic
  map, green on the low ground through a pale yellow and sand to a
  terracotta brown on the heights (`HYPSOMETRIC`, `terrainRamp()` in
  `src/render/atlasKit.ts`), the same in every colour style; it was drawn
  from each style's families, which on Canary was a page of pinks under a
  red site. Heron's stays in greys.
- *Capacity and opportunity*: the site is all its properties, flats on a
  deposited plan are a single title, and a lot narrower than 9 m is a small
  site (*The capacity and opportunity site study*, below).
- *Height of buildings*: every height is read a second time (*A second look
  at the heights*).
- *Built form*: the drawing fills its frame to the border, 600 m of the
  town across the spread with the site at its middle and the town running
  out past every edge (`AxoScene.frameM`, `frameReachM()` in
  `src/render/axonometric.ts`), where fitting everything within 300 m drew a
  round town in the middle of the sheet with the frame's corners empty. Only
  what can show in the frame is drawn, so the page is no heavier; the lead
  still counts the buildings within 300 m.
- *Movement*: the lines of walking time lie over the streets, not under
  them (a white street broke each line at every crossing), and the key of
  places is drawn last, so a car park's mark or a stop in its corner lies
  under its white ground.
- *Grid, sun and views*: the streets lie under the shadows, which fall
  across a street as they do across a yard.
- *Environmental constraints*: a page with nothing mapped says so in a
  panel of its own under the map's name (`mapNote`: a head over a hairline
  and a line of the key's small caps, on the key's white ground), where it
  was one line of small type across the middle of the map, over the site.
- *Opportunities and constraints*: the streets lie over the parks' ground
  and under everything the page hatches or rules (the shadows, the sight
  lines, the walking reach), and a sight line's ground is a veil, not a
  white fill, so the blocks it crosses show through it.

### The slides' frame and the booklet's spreads

Z., 2026-12-15, with the template *SITE SLIDES A3*: "i need this to be new
template for slides ... the slides for report and feasibility will now look like
this", and then "there is one template called booklet - which is folding. and
slides ... which is not folding - its not really print purpose". So the two
print modes are drawn in two layouts (`src/render/slideFrame.ts`):

- **SLIDES** in the frame: one A3 landscape page, 13 mm margins. Along the top
  a header line, the page's number at 13 mm, its title at 145.3 mm and its
  sources (8 pt grey, up to three lines) at 277.7 mm, over a hairline at
  23.9 mm. Under it the figure's box (13, 36.5 mm; 261.7 by 247.5 mm, to the
  page's last line at 284 mm) and the right column (277.7 mm, 129.3 mm wide, two
  halves of 62.85 mm with 3.6 mm between): the subtitle in 10 pt bold capitals,
  the lead in the page's accent, the tables and charts, and the key in two
  columns ending on the last line. A map's name and scale stand flush in the
  box's top left corner, its scale bar and north point in its bottom left. The
  cover: the mark, the deck's word and the small print on the header line, the
  deck's name in one line of 74 pt between two hairlines (34.1 and 85.1 mm), the
  site under it, the picture on the figure's width from 103.1 mm and the
  contents in 14 pt on the right column. The character page is three rows of
  three photographs over the box. The Feasibility's town is drawn in the box at
  one camera (Lidcombe at 1:600, a tall stack's lifts shortened rather than the
  scale dropped to 1:750); its shadow plans, sun eye views and solar strips are
  set across the box, their notes and keys on the right column.
- **BOOKLET** keeps its spreads: two A4 pages, the words on the left and the
  drawing on the right, the fold at 210 mm, every page drawn as before. The deck
  is drawn twice (`withLayout('frame' | 'spread', ...)`), and the booklet's PDF
  takes every page from the spread drawing (`booklet.spreads` lists all of them),
  so it folds as it always did. Functions the frame changed a great deal keep
  their spread version beside them (`coverPageSpread`, `atlasPageSpread`,
  `streetscapeSlideSpread` and so on).

The deck's panels were fetched for the old 210 by 297 mm right page; the frame
draws each about the same centre in its wider box (`framePanels`), at its own
scale where the ground fetched holds the box, else at the next closer round
scale (`framed`, `framedTo`), so no edge of a photograph shows. Three pages
take the whole page rather than the box, as in the booklet: the Built form's
town runs from under the header rule to the foot with no words over it (only
its key, on a white ground), the streetscape runs from side to side (390 m at
1:1000, the faces cut at their tops if the street is long), and the slides'
cover shows the green map of the template at the largest round scale that
holds the site. The Feasibility's shadow, sun eye and solar pages are drawn as the booklet draws them, margin to
margin under a band of words (`wide`, `WIDE`): the keys in the number's and the sources' columns, the subtitle and
the lead in the title's; the sun eye views without the view from the south, seven hours a row. Tests of the
booklet's layout set it first (`setLayout('spread')`); `test/slide-frame.mts`
checks the frame.

### The cover and the booklet

Both decks open on a cover, page 1 of the deck, so the spreads after it are
numbered from 2. There are two covers, for the two ways a deck is read
(`src/render/slides.ts`, after Z.'s layouts of 2026-11):

- **The slides' cover** (`coverPage`) is one composition across the A3 spread,
  in every style: the SITE ANALYST mark over a rule, the deck's name in 27 mm
  capitals, a word a line (SITE / REPORT, FEASIBILITY), a rule, the site's
  street and suburb with its lot, area and zone beside it, then the picture
  (303 by 182 mm) with the contents down its right, a number and a title a
  spread. The feasibility's contents are a row a section
  (`coverContents()`): a path's test pages (its plan, its floors, its shadow,
  its sun) stand under the path's own row, at the spread it starts on. A row a
  spread ran the list off the foot of the page at forty spreads, and half
  the deck was not listed. The small print (what the deck is and is not, who
  made it and on which day) sits top right.
- **The booklet's cover** (`bookletCover`) is the spread cut in two down the
  fold, its right half the front and its left the back. Flamingo and Kingfisher
  have the picture on the front, under the mark, the name and the site, to the
  page's edges; their back carries the deck's name, the site and the contents.
  Heron and Canary have no picture (`coverHasPicture`): the contents are on the
  front, under the name and the site, and the back carries the deck's name and
  the site alone. Every back closes on the small print in two columns.

The picture is the place's trees as a speckle (`src/lib/coverPicture.ts`):
every tree the deck holds is a fleck of its own, the site in the middle, drawn
at 1:2000, in a blue-grey on a pale sage.
- A small tree is a dot of the heart of its crown (0.6 of its width); a tree
  6 m across or more is the lit side of its crown, a crescent open away from
  the light (the north-west). So trees side by side stay apart and the ground
  between them stays open, where the canopy drawn whole ran into patches.
- The trees are the crowns the decks already read off the aerial's green
  (`src/lib/crowns.ts`: the feasibility's `trees`, the report's `green.crowns`), with
  the trees a council or OpenStreetMap records among them. A street's trees
  fall in a line, a garden's in a cluster, a reserve's in a field of crescents.
- It is the grain of the place, not a map of it: no site mark, no streets.
- Each tree is drawn as itself (`coverShapes()`), not as the half-millimetre
  cells it covers, which printed as a staircase (Z. 2026-12: *"it looks very
  pixalated. is there posibility to be it a vector_"*): a small tree a round
  dot, a wide one a crescent of two true arcs, the crown's edge on the lit side
  and its shade's edge within. All of them are one path, wound alike so crowns
  that touch run together, with no raster, pattern or mask, and Heron, black
  and white and its one colour, inks it in the two colours' greys. The cells
  still measure the share of canopy, and draw a picture kept from before,
  which holds no crowns.
- Trees that stop short of the picture at 1:2000 are drawn closer in, as far
  as 1:1200. A report that holds the aerial's green but no crowns has them
  read off that green when it is drawn (`prepareRasters`); a deck with no trees
  at all has the picture's ground alone.

`npx tsx test/covers.mts` checks the speckle (the dot, the crescent, trees side
by side left apart), the smooth shapes (a dot of two arcs, the crescent open to
the south-east, one path, nothing beyond the field, a picture from before kept
in its cells), the outline (its area the cells' own, holes and corners
included) and which style's cover carries what.

Each deck is also imposed as a booklet (`src/render/booklet.ts`), kept beside
its PDF as `FEASIBILITY.booklet.pdf` or `OVERALL_ANALYSIS.booklet.pdf`. Each
A3 landscape side holds two A4 pages, and the sides come in saddle-stitch
order. Printed double-sided on A3, flipped on the short edge, the sheets
stacked as they come out, folded down the middle and stapled twice on the fold,
they make an A4 portrait booklet:
- The cover's right half is the front and its left half the back.
- Each spread keeps its two halves face to face, as drawn.
- Blank pages go in before the back where the pages fall short of a four.

A thin grey dashed line down the middle of every side marks the fold. Printed
on A4 instead, the same file folds to an A5 booklet.

A spread drawn across both pages with the site in the middle would put the site
in the fold, under the staples. The booklet prints its own version of such a
spread, in which the drawing slides sideways within its frame until the site's
outline is 22 mm clear of the fold (the shorter way, to the right where the two
are even); the heading, lead, key and sources stay where they are. In the report
that is *Built form* (09b), the city drawn round the site. The booklet's cover
is printed the same way, in place of the slides' cover:
- `renderSlides` and `renderFeasibilityDeck` return these spreads as `booklet`: their
  HTML, and the deck page each stands in for (0 the cover).
- `printBooklet` (`src/render/pdf.ts`) prints them beside the deck as
  `OVERALL_ANALYSIS.booklet-spreads.pdf` or `FEASIBILITY.booklet-spreads.pdf`
  (with its HTML and PNGs), then imposes the booklet with them in place.
- The deck's own page is left out of the booklet altogether.

The A3 slides keep the drawing as it was. A deck imposed on demand by the
server (one drawn before this) has none of these spreads: its booklet folds the
deck's own first page round it. Each half is the spread's
own page, drawn once into the booklet and shown through a window, so the
booklet is hardly larger than the deck. The CLI and `scripts/recompose.ts`
impose it after the deck; `npx tsx test/booklet.mts` checks the order and reads
an imposed deck back as printed.

On the page, PRINT under STYLE (for REPORT and FEASIBILITY) picks which of the two the
PDF link downloads: SLIDES, the A3 spreads with their cover, or BOOKLET. It is
not part of what is drawn, so switching it keeps a finished drawing and only
moves its link (`/api/jobs/<id>/pdf?download&print=booklet`, saved as
`…_BOOKLET.pdf`). A deck drawn before booklets existed is imposed on its first
such download and kept beside it; the deck's PNGs show whether it has a cover,
and without one its first spread still opens on pages 2 and 3. A free account's
booklet is stamped with the watermark like its slides.

### Short text on the pages

The readers are architects and presenters who know the method, so the pages
say little (Sami, 2026-12: "less text a better"). The decks write their full
wording and `src/render/terse.ts` cuts it where it is set, on both decks and in
every style:

- the lead: its first two sentences, as many as fit in about 200 characters
  (one at least, cut at a clause where even that runs longer);
- a note or a list item (the location's facts, the opportunities and
  constraints): its first sentence, cut at a clause to about 120 characters,
  never inside brackets; the capacity page's "How it is read" in a few words;
- a key's label: its first sentence, no brackets, cut at a comma, colon or
  semicolon to about 60 characters;
- a page's sources line: `Sources:` and the publishers once each, with the
  credits licences ask for word for word (Google's `© Google; imagery © …`,
  `© OpenStreetMap contributors, ODbL`, ABS's CC BY), a credit named only in the
  key moved onto it, and `Assumptions: page N`. The method, the caveats and the
  disclaimer stay on the cover, the controls and assumptions page and the
  sources page, which keep their full text;
- the shadow compliance, the sun eye views and the solar analysis: one short
  line in place of their method paragraphs, and short keys.

`SHEET_TEXT=full` sets every page as it was.

### The decks' type and alignment

The site report and the feasibility are set to the office's template (Z. 2026-10)
and to its designer's proof corrections of 2026-11, which every page of both
decks keeps:

- **One last line.** Every page has a last line, 284.7 mm from the sheet's top
  (`Z_BASE`, `ATLAS_BASE` in `src/render/minimap.ts`). The sources' last
  baseline, the key's last line of words or the foot of its last symbol
  (whichever is lower), a right page's closing note and the foot of every
  map's scale bar end on it. The printer (`SETTLE_BASE` in
  `src/render/pdf.ts`) measures each as Chromium set it and moves it onto the
  line, so it holds whatever the number of lines or the shape of a symbol.
- **The scale bar** stands in the map name's column, 8 mm in from the fold,
  its words under the name's, in a box as white and opaque as the name's —
  on every right-page map of the report and every full-width plan of the
  feasibility. The map's name sits centred in its box.
- **Keys** are rows under hairlines, the symbol at the left, 6 pt caps beside
  it; no symbol taller than its row. A key on a drawing that fills the
  spread (built form) is set the same way on a white ground; a list keyed
  on a map (the movement page's places) is set as the left page's charts
  are, 6 pt and tracked, a hairline between rows.
- **Tables** end on their last row's words, with no rule under it; symbols
  in a row are centred on its capitals.
- **Charts** keep every value after its bar inside the column: where one
  would run past it, the axis runs on to the next round figure. A value has
  no white outline: the gridlines stop short of it.
- **Text** never breaks between a figure and its unit (`375 km`, `27 %`,
  `$297 K`, `4 storeys`), inside a date (`1 Oct 2015`, `2026-11-02`) or a
  scale (`1:10 000`) — `keepTogether()` in `src/render/slides.ts` glues them.
- **The narrative** takes the page's colour: its chart's, or the site's where
  the page draws the site in its ink; grey on the sources page.
- **A spread-wide page** (streetscape, built form) sets its sources in two
  columns, each as wide as its page's text frame (12–198 mm under the
  title's rule, 222–408 mm on the right), both ending on the last line; the
  printer splits the paragraph where its lines halve (`SPLIT_COLUMNS`). A
  streetscape face's credit sits on the line under its name.
- **Ticks and crosses** are drawn with square ends and sharp corners, without
  a white outline.

### The capacity and opportunity site study

`npm run capacity -- "<address>"` draws the context plan an urban designer
prepares to show which lots around a site are likely, or unlikely, to
redevelop in the short to medium term: an A3 landscape sheet at 1:2000, the
blocks around the site (620 × 594 m) over the faded aerial and the cadastre,
every property outlined by ownership (a single title in white, a strata
scheme filled yellow, a heritage building in orange with a fine hatch, a
mature development patched grey), a tick on the lots with development
potential and a cross on those with low potential (strata, heritage, public
land, mature development), the site in red; a white panel on the left with
the legend, the sources, the plan's title and scale, and north. Outputs
`out/capacity/<slug>/diagram.png` and `diagram.pdf` (4961 × 3508 px, A3 at
300 dpi); `--notes my-notes.html` puts the author's own paragraphs at the top
of the panel, `--overrides marks.json` sets the marks the data cannot see
(a new building on a single title from before the council's register
begins, read off the aerial: `{"121-129 CROWN STREET": {"symbol": "mature",
"note": "new"}}`, keyed by the start of the address as the register writes
it, and the sheet's fine print counts them), `--out` names the folder and `--redraw` draws again
from what was already fetched. `examples/capacity_study/` holds the sheet for
70-76 Riley Street, Darlinghurst, with its overrides file and the notes that
fill the panel (the site's State significant application and the likelihood
of redevelopment around it).

What the sheet reads, all open data (`scripts/capacity_study.ts` fetches,
`src/lib/capacity.ts` classifies, as it does for the deck's spread 08b, `render.py` draws):

- *Ownership* from the NSW cadastre and its property register: a property is
  a strata scheme where a strata plan sits under it, or where the register files
  its addresses as under a strata plan (schemes on stratum lots); the unit
  addresses registered against the scheme are its lot count. Three or more
  unit addresses on a title say so only where the cadastre gave no lot under
  it to read the plan from: where its lots are known and all on a deposited
  plan, the units are flats or shops in one ownership, which is one owner to
  deal with and a single title (94 Maroubra Road, four flats on Lot 1
  DP 306910, was drawn as a strata scheme of four until this was read).
  Everything else on a deposited plan is single ownership. The site is every
  property its lots make up, not only the one under its geocoded point: an
  amalgamation of several addresses is several rows of the register, and each
  of them is the site, none of them its own neighbour (86, 88-90 and 94
  Maroubra Road were drawn as the middle address alone, with a cross on 94
  and "the site adjoins 86 Maroubra Road"). Council land is the council's parks and facilities layers
  (the City of Sydney publishes them), State land the NSW Government
  Property Index as last published, 12 October 2022, which ships with the app
  (see *State government land* below). None of this is a title search, and
  the sheet says so.
- *Heritage items* from the LEP heritage layer.
- *Development* from the council's development monitoring register where it
  publishes one (City of Sydney: applications lodged, approved, under
  construction and completed, with storeys, dwellings and floor space, which
  reaches back only to 2021) and the Planning Portal's Online DA API for live
  applications of a scale that shapes context, alterations to what stands
  left out.
- *When a site was last significantly developed*: the register's completions,
  and the registration of a strata scheme of five or more lots, which follows
  a new building or a substantial conversion. The cadastre's record date for a
  lot is its plan's registration date for every plan after the digital
  cadastre was built in September 1993 (older plans all carry that date, and
  are left undated), so a strata plan dates a building back to then.
- *The marks*, in the style's palette (strata ownership a wash of the
  activity family, a heritage item a hatch of the red, the mature development
  a dotted patch of the transit blue, a tick in the living green, a cross in
  the red): a dotted patch (mature development, unlikely to develop) on a
  site significantly developed in the past 20 years (a strata scheme of five
  or more lots registered, or a new building, or an addition or conversion of
  four storeys, five dwellings or 1,000 m², completed on the register, or the
  author's overrides), with the year under it, and on a site with a current
  approval, construction or live application for a new building; a cross (low
  development potential) on every mature development, on strata ownership
  (the lot count printed under it on a scheme of more than 30 lots), on a
  heritage item, on public land and on a small site, under 250 m² or
  narrower than 9 m (a terrace's lot or one half of a semi-detached pair,
  277 m² at 6.1 m wide along Maroubra Road: the width is the lesser side of
  the title's least bounding rectangle, and 9 m parts those from a detached
  house's lot at 10 m and over), which has
  little ability to develop above its current status; a tick (development
  potential) on every other property. Lane stubs and slivers under 40 m² carry no mark.

### The future context

`npm run future -- out/capacity/<slug> --scenarios scenarios.json` draws, over
a capacity study already fetched for the address, how the blocks round the
site might redevelop: three A3 landscape sheets, one a scenario, each a plan
at 1:500 on the clean aerial (no marks, no labels, the colour drawn down)
beside an axonometric massing looking east over the site's street, with the
scenario's story in the left column and its indicative figures under it.
Outputs, beside `analysis.json`: `future.pdf`, an overview
(`future-summary-<n>.png`, eight scenarios a sheet at most: each scenario's
plan as colour blocks with the blocks round it and their storeys, its
massing, the apartments it adds, and for every new building and the site's
own its FSR, floor space and a rough count of apartments beside the share
of them with their mid-winter sun, the separations and setbacks drawn and
coloured on the plan, with a line on whether the site's massing lets the
neighbours develop; the site's FSR is written on its lot)
followed by a sheet for each scenario in the same form
(`future-option-<n>.png`: the plan at 1:500 on the A3 sheet, so it can be
measured and drawn over, the table and the massing, no running text; the
plan's window holds every lot the scenario builds on and the site's, out to
the middle of each road beside them);
`future-detail.pdf`, the sheets in full (`future-<n>.png`: the plan at 1:500
on the aerial, the massing, the figures, the assumptions); and, where the
scenarios file lays the site's apartments out, `future-sun.pdf`, the sun's
proof for them (`future-sun-<n>.png`, below). `--redraw` draws again from
what was fetched, and `--only <n>` (a scenario's number, or `last`) draws
that scenario's sheets alone, in seconds, leaving the bound PDFs as they
were. Every PDF page is a true A3 (420 × 297 mm), so a plan at a scale
measures true in a viewer, on a print at 100 % and in a CAD or sketching
import; the PNGs are the same sheet at 300 dpi.
`examples/capacity_study/` holds the sheets for 70-76 Riley Street with
their scenarios file.

The scenarios are the author's, in JSON: each parcel named by the start of
its addresses as the register writes them (`"54-56 RILEY STREET"`), each
building by its footprint type, its storeys, and the line its long axis
follows — `along` a street (with a `side` where the street wraps the parcel),
or the party wall of a `neighbour` — with its
`setback` off that line, its ends `sides` off the parcel's, its `length` and
the street end it is kept `from`. Every neighbour's building stands on a podium over its whole lot, the
street wall, with the slab or tower from `base` up. The footprint is fitted
to the real cadastre from that: the three feasible types (single loaded 12 m deep,
double loaded 18 m for 8 units a floor, double loaded up to 22 m for 10 units
facing east and west), no slab over 45 m, a `block` over the whole parcel
with apartments on every face that is not a party wall, a podium or a
consent over the whole parcel. The prose may quote what the fit found (`{A.area}`,
`{A.plate}`, `{A.gap}`, `{A.parity}`, `{units}`), so the numbers on the sheet
are the data's. Heights are set by density parity with the site (its units
at 85 m² of GFA each over its area, about 6:1 at Riley Street): the table says
at how many storeys each parcel reaches it, GFA at 75 % of the envelope,
storeys at 3.2 m over a 4.5 m ground floor.

The site's own scheme is drawn from `site.tower`: a podium of so many
storeys over the lot and a tower inset from it by the setbacks named per
street or neighbour (`"CROWN LANE": 3`). The building may stand in tiers:
`podiumSetbacks` holds the podium's levels above the ground floor off a
street, and each entry of `steps` pushes the tower further back from a
storey up (`{"from": 9, "setbacks": {"66-68 RILEY STREET": 6}}`, storeys
counted from the ground floor as 1; `levelZero` names them as the plans do,
GF then L1). Riley Street's is the plans as marked up on 10 November 2026:
the ground floor over the lot, levels 1 and 2 held 3 m off Crown Lane, and
the tower one footprint from level 3 to the top, 6 m off the lane and 3 m
off the northern boundary, a slot cut into each long face where the
corridor ends (`[null, width, depth]` among a face's apartments). `site.fsr`
states the site's density where it is calculated off the plans (7.5:1, the
sum set out beside it in the file) rather than taken as 75 % of the
envelope; the neighbours' parity reads it. The massing, the sun study and the floor space
read every tier; the separation is read band by band, each from the tier
that stands at that band's levels, and the row is the band that reads
worst. From the setbacks the sheet reads the
separation between that tower and every building within 30 m of it, as it
stands or as the scenario builds it, against the Apartment Design Guide
(3F-1: 24 m between habitable rooms or balconies at levels 9 and over, 18 m
where one face is blank, 18 and 13.5 m at levels 5 to 8, 12 and 9 below, read
at the levels the two buildings share, each building owing its side or rear
boundary half the first figure). A scenario's own `retained` list overrides
the study's, and a scenario's own `site.tower` moves the site's tower for
that sheet, so the later sheets can develop what the earlier ones keep and
try the separation from either side. Riley Street's scenarios are today
(0), the blocks north of the site lot by lot and in full amalgamation, and
then the site the Commission asked about, the three new buildings on Crown
Street across the lane from our tower, eight ways, every building on a
podium over its whole lot: lot by lot (single-loaded slabs on the street),
and the three lots as one site with a single-loaded slab on the street, a double-loaded slab on the street with
our tower as drawn and with it pulled to the ADG's half (9 m off the lane
and the northern neighbour), a tower on a podium, a mirror of ours 3 m off
the lane (neither side then keeps the separation), both towers at the
ADG's half, and two short slabs turned to face north; last, everything
develops with both halves kept. The blocks north of the site stand as they
are on those sheets. The paired amalgamations of the northern blocks
(north pairs, corners, middle, north and south, and three more ways of the
last) are a second file, `…future-pairs.json`, drawn with the same
command. A third file, `…future-density.json`, is every neighbour at the
site's density three ways, the site and its building the same in each:
towers as tall as that density needs, each placed where the sun study
finds it leaves the site's apartments their two hours (a slender tower in
the far corner of the lot to the north, slabs on the far street of the
others); 22 m slabs as long as each lot allows, so as low as the density
lets them; and no taller than the site's own 14 storeys with no unit
depth asked, each floor its lot less its setbacks. A fourth is the two
Crown Street lots across the lane as sketched, a tower on
107-113 Crown St and an L on 115-129 Crown St, both 14 storeys, every other
neighbour as it stands; a fifth the three lots each a site of its own, the
same tower on the first, a tower the full width of 115-119 Crown St built
boundary to boundary, and one 12 m wide at the southern end of 121-129
Crown St; a sixth the first tower again with an L on 121-129 Crown
St alone, 115-119 Crown St between them standing as it is. That file sets
`"deck": "two-sheet"`: each scenario prints as two sheets, its geometry
(`future-option-<n>.png`) and its view from the sun (`future-sun-<n>.png`:
the sun's-eye view at each whole hour from 9 to 3, large, beside the share
of the site's apartments with their two hours), bound in that order into
`future.pdf`, and nothing else is printed. A building of type `plate` is a
tower with no unit depth asked of it, the lot less its setbacks
(`boundary` off its neighbouring lots, `streetBoundary` off its streets,
`streets` naming a street's own figure, `toCentre` a road's middle), and
`maxStoreys` holds a tower at `"parity"` to a height, the table then
saying what density that reaches; a plate with more floor than the density
needs is drawn in from every side alike. A plate may give a neighbouring
lot its own setback (`boundaries`, by address), name one side of a street
that wraps the lot (`"CROWN LANE@south"`), and keep of itself only `wings`,
a band so many metres deep along each street named, so two wings make an
L; a wing may also run along the boundary with a lot, named by its address.
Where a lot carries more than one tower, each of its boundaries is
dimensioned from the tower nearest it. Every option sheet of a deck shares one plan window, so a sketch over
one lies over the others. Each separation is drawn on the plan as a
dimension line between the two buildings, square to the scheme's wall, green where it is
clear, amber where it holds only with one face blank, red where it is short
even of that. Every new building is also read against its own lot: half the
separation off each side or rear boundary with another lot (12 m to
habitable rooms and 6 m to a blank wall at nine storeys and over, 9 and 4.5
at five to eight, 6 and 3 below), a wall on the boundary a blank party wall;
a street or lane frontage is measured and drawn, its setback the council's.
A separation across a road is split at the road's middle, our face to
the middle and the middle to theirs, and so is each street setback; the
middle is a straight line through the road's junctions, fitted halfway
between the lot boundaries either side as the cadastre has them (the roads
layer's own centreline wobbles and sits up to a metre off), and the option
sheets draw it in thin red along each road a dimension is measured to. Two new buildings across a road from each
other are dimensioned the same way and judged as the ADG's separation. A
building's `toCentre` (`{"CROWN LANE": 9}`) holds it that far from a road's
middle and parallel to it, half the separation each side, and
`site.tower.toCentre` holds our own tower the same way; `storeys: "parity"` raises it until
its parcel reaches our density (our building's FSR as the scenario draws
it, or `site.fsr` where the file states one), the podium's floor space
counted and a single tower made shallower from its back so the floor
space lands on that density. Riley Street's last scenario sets every site
round the site, the block across Riley Street with them, at our density.
There each neighbour's tower is a 22 m slab as long as its lot allows, its
end walls blank and 6 m off its neighbouring lots, so it stands as low as
that density lets it (17 to 19 storeys beside our 14). A separation reads
three ways: clear, one face blank, or both faces blank (the ADG's 12, 9 and
6 m), and only two towers that face each other across a road are
dimensioned across it.
The LEP's heritage items come off the planning portal's heritage map with
their numbers (`--heritage` reads them over an earlier fetch): the option
sheets hatch them, name the ones beside a site, and a scenario that puts a
development site on one is warned on its sheet and on the console, as
Riley Street's was for 109 Riley Street, item I436.
The option sheets' plans dimension architecturally (a thin line, oblique
ticks, the figure along the line), write each building's FSR inside it,
and draw a typical floor in every tower: ours as the plans divide it
into apartments, a neighbour's as the 8 m bays the sun study reads, a
deep plate's as a grid square to its street faces: apartments 9 m deep on
each, the core between, a party wall every 9 m or so, and, where the plate
is three bays long or more, each end a bay deep with its apartments side by
side across it, facing the end; an L keeps its wing single-loaded, and no
party wall is drawn within 4 m of an outer wall it runs with; a plate whose
outline
is cut at an angle takes no square grid, and its apartments ring a core.
`neighbourSetback: adg` in the scenarios file fits every slab or tower above
its podium that far off its neighbouring lots where the lot is wide enough,
and builds it to the boundary as a blank party wall where it is not; a
building's own `boundary` sets other metres. `streetSetback: 3` keeps every
slab or tower above its podium at least 3 m off each street and lane, as the
site's own tower keeps, where the lot allows it; the check marks a tower
flush with its podium amber, and a building's own `streetBoundary` sets
other metres.

Where the Loriini repository sits beside this one (or `LORIINI` names it),
each sheet also carries the mid-winter sun over its massing, cast with
Loriini's `core` (numpy alone, so it runs in the drawer's own environment)
and read as the ADG reads it: `scripts/capacity_study/future_solar.py`
takes the prisms the drawer writes for each scenario (`future-scene-<n>.json`:
ours, the scenario's, what stands, and the window's other measured buildings
as context, each with its type), casts 21 June from 9 to 3 at a metre, and
lines every building's residential walls with apartments in 8 m bays, one a
storey, on both long faces of a double-loaded plan or the better face of a
single-loaded one, a corner apartment counted once on both its walls; the two
hours are continuous and read as the convention counts them, sun at three
whole hours in a row as three hourly sun's-eye views show it (9, 10 and 11,
or 10, 11 and 12, and so on; a run from half past nine to half past eleven
does not count; `SUN_RULE=minutes` reads any 120 unbroken minutes at the
study's ten-minute step instead); a bay has them where half its wall at
that storey does, and a building complies where 70 % of its bays do and no
more than 15 % get none (4A-1). Every building stands on its own lot's ground as the
tiles read it, so a higher neighbour's roof cuts the low sun as it does. What
stands is cast as far as its shadow can reach: the runner reads the tiles
300 m round the site (north, east and west, 80 m south; `--sun-context`
reads it again over an earlier fetch), and every building tall enough to
throw a shadow onto the site with the sun 17° up is cast, so the towers on
William Street shade the mid-winter morning as they do. A building 20 m or
taller there is read in its steps, its outline traced off the tiles every
3 m of height, so a tower on a podium, or two towers of two heights on one
lot, casts the shadow each part does rather than one block at the tallest. The
plans and the massing draw what stands round the study as it is mapped:
the runner fetches the building outlines over the sun's reach (Overture,
then OpenStreetMap through Overpass, then OpenStreetMap's own API where no
mirror answers) with the tiles' height over each, and a lot whose building
does not fill it is drawn pale with the building on it, its storeys the
map's own; where nothing is mapped, a tall building is drawn as the tiles
trace it, and a low one as its lot. The sun's-eye views
name a far building where it stands between the sun and ours.
Where the scenarios file lays the site's apartments out as its plans do
(`site.tower.units`, each face from the north end, each apartment its
width and a corner flag), each is tested at its own wall and storey and
the sheet names the ones without their two hours, level by level, and
`future-sun.pdf` proves it a scenario a sheet: the scene as the sun sees it
each hour from 9 to 3 (an orthographic view along the sun's ray, so what it
shows is in sun and what it hides is in shadow, our apartments' walls
coloured by the engine's reading at that instant), and under it an hour
chart with a line an apartment, its sun against the clock, the whole hours
the rule reads marked, and its three hours in a row framed where it has
them.
Each building is read as planned and as it would be single-loaded, facing
the way its better face looks (north, for a slab that runs east-west), with
the scenario standing, and without our tower (ours: with today's buildings
alone), so the sheet says who complies, with what plan, and whom our tower
shades (3B-2: a standing building it costs ten points or more gets a row).
A wall on a shared boundary is a party wall and holds no apartment; a
neighbour's podium holds none; the site's holds them from the storey
`site.tower.homesFrom` names, and the site is read three ways, its podium,
its tower and the building whole. It is a reading on an assumed plan, not
the scheme's own. `--no-sun` leaves it out. A scenario with
`"sun": "all"` lists every neighbour; one with `"number": 0` and no parcels
is today, every building at its measured height.

What the sheets read beyond the capacity study (`scripts/future_context.ts`
fetches, `scripts/capacity_study/future_context.py` fits and draws; it needs
shapely and Pillow): the aerial at its native resolution over the study
window; the LEP's height of buildings and floor space ratio layers, printed
for each parcel, and the heritage conservation area and items the context plan
already holds; and the height of every property in the window off Google's
3D tiles (`GOOGLE_MAPS_API_KEY`, or `GOOGLE_MAPS_KEY_IN_HEADER=1` where a proxy
adds the key), the roof's 80th percentile over the ground round it, so what
is retained or left standing is drawn at its measured storeys and starred
only where the tiles hold nothing. What stays assumed is said on the sheet:
the site's own storeys, units and GFA as the author states them, and the
storeys of a consent the council's register has no record of.

**The sun on the site's facades.** Where Loriini is beside the repository,
`scripts/capacity_study/future_facade_sun.py` reads the site's facades as the
feasibility study does (`src/lib/solarAccess.ts` facadeSun): each face cut into cells
about 3 m wide and a storey high, each read at its middle 1 m over its floor at
the 24 quarter hours from 9 to 3 on 21 June, coloured in the feasibility study's
seven bands (`future-facade-<n>.png`: the massing from the street corner and
the opposite one, a building in front drawn as glass, the faces unfolded,
today over the scenario, and the hours by the way each face looks). Today is
the scenarios file's scenario that rebuilds nothing (`"parcels": []`): a
scenario's scene leaves out the buildings it replaces. Each cell is also read
at the whole hours, so the view from the sun can be drawn where the scheme has
no plans. Without `site.tower.units` the sheets say nothing of the site's
apartments, whose layout is not known: the view from the sun and the plan
sheet's row give the share of its facade with two hours or more instead.
`--no-facade` leaves it out. `examples/capacity_study/70-76-riley-street-darlinghurst.future-sketch.json`
is the sketch of 25 November 2026 read this way, with 67-89 Riley Street (the
HDA's SSD proposal) on its own and with the rest of the sketch.

**Seven scenarios, two comparison pages (the mark-ups of 7 and 8 December 2026).**
`examples/capacity_study/70-76-riley-street-darlinghurst.future-6-william.json`
holds seven: 1, the LEP + 30 %, every block at 7 storeys; 2, today round us
with ours at 14 (the one the facade sheets read against); 3, C, E and ours at
14, A, B and D at the LEP + 30 %; 4, as 3 with C at 18 storeys; 5, every
building round us at 12 storeys and ours at 12; 6, all at 14; 7, as 3 with D at
14. The buildings are lettered A to E, and an amalgamated site by its letters
together (CE and BD in 1), drawn in a pill where a letter's disc will not hold
them. Crown Street north (B) is a tower in 5 and 6, and B and D stand 9 m from
Crown Lane's middle (`toCentre`). `future_solar.py --scene <n>` reads the
apartments' sun, `future_facade_sun.py --scene <n>` our facade's and
`future_neighbour_sun.py --scene <n>` each scene's neighbours; a scenario
renumbered is read again, since every reading is kept by its number.
`future_compare.py --scenes 1,2,3,4` (then `5,6,7`) sets a page of them: our
whole facade with 2 h or more ("Subject site") beside the precinct's, the new
buildings round us together, then one table of every building, ours first as
"Subject site", the new ones A to E by their addresses and the precinct's
total under them ("2 h" never broken over a line). Both comparison pages open
the deck, before each scenario's own sheets. On the massing views each new
building is written flat on the part of its roof the view shows, its letter
over its storeys, set where most of it lies on that roof, clear of the labels
already written and off our site's glass; a retained building's storeys are in
grey and smaller, and left off where its roof is out of sight. The views name
no streets: the plan beside them does.
`"facadeToday": false` on a scenario leaves today round us off its facade
sheet, its plan and its column. The site is named "Subject site" on every
sheet. The plans give a building its letter and storeys alone, larger, with no
plate size or FSR (the yield table keeps them); the heritage items are hatched,
not named. The dashed middle of a road follows it round a bend, and its ends
run on into the roads it meets, so the lines join at a junction.

**A frame for a page of A3.** With `SHEET_FRAME=300x245` (mm) set,
`future_context.py`, `future_facade_sun.py`, `future_neighbour_sun.py` and
`future_compare.py` draw every sheet as a frame of that size: a line of
heading, no running text, to be set at its true size in a page of A3 that keeps
its own title, text strip and footer. The plan shows the whole area, at the
largest round scale that fits it in the frame (1:700 here), with the buildings
in a strip under it; the comparison's miniatures show the whole area too, with
only the new buildings and ours named and the strings across them, no
storeys round them, no street or heritage names; the massing under each is cut
to the study, its context trimmed at the edge, and takes the height the column
leaves (a wide column's plan gives up a little width so it is no less than 0.6
of the column's width high). Print them with `npx tsx scripts/print_sheets.ts --frame 300x245
out.pdf sheets…`, which sets each page to the frame's true width. Print the
plan sheets before the comparison: it cuts each plan from its sheet's picture.

### State government land

The site sheet's block panel hatches the State government's parcels and counts
them, and the capacity study crosses them as land that is not for sale. Both
read the **NSW Government Property Index**: 131,231 lots, 43,718 from the
Government Property Register (schools, hospitals, rail, housing, the agencies'
own land) and 87,513 that lie on Crown land.

The Department published the index once, as it stood on 12 October 2022, and
served it from the Planning Portal's map server (`ePlanning/Planning_Portal_GPI`,
layer 302). That service was withdrawn in November 2026 and nothing replaced
it. No NSW agency serves who owns a lot: the cadastre's authority code is the
same on a hospital as on a house, the Government Property Register on SIX Maps
is closed, and the land tenure layer is a picture, not parcels. The index's
open-data record still lists the 2022 release as current, so the app reads that
release from a file it ships with, `assets/state-land/nsw-government-property-index-2022-10-12.pack`
(16 MB), and nothing outside can take it away again.

- `src/lib/stateLand.ts` reads it: a window's lots come from the few grid
  cells the window touches, in a few hundredths of a second, with the lot
  reference and where the index had the lot from, as the layer answered.
- `scripts/pack_state_land.ts` wrote it. The Department's own download of the
  release sits behind the Planning Portal's browser check, so the file was
  packed from the same release as it was loaded to ArcGIS Online on
  23 October 2022 (same name, same fields, same count), and checked against
  the cadastre first: of 80 lots drawn at random, 72 are today's lots to the
  metre and 8 have been re-surveyed or re-subdivided since. To pack it from
  the Department's file instead, download it by hand, convert it to GeoJSON
  and pass it with `--from`.
- The sheets say the date wherever they cite the layer: "State government
  land from the NSW Government Property Index as last published
  (12 October 2022)". Land bought or sold by the State since then is not in
  it, as it was not in the map service. Crown land and Crown reserves are
  still read live from the Planning Portal's Crown land layers.
- One lot of the release is left out: a sliver under 0.1 m wide.

`test/state-land.mts` packs made-up lots and reads them back (a small lot, one
across a cell's edge, one the size of a district), then reads the shipped file:
its date and counts, a hospital, Parliament House and a Crown park where they
should be, nothing on two private sites, and every lot of the State once.

### The streetscape

`--type streetscape` draws STREETSCAPE: the site's street as two elevations on
one A3 landscape sheet, the site's side above and the side across the road
below, each as a viewer standing in the street sees it, so the two run
opposite ways, at one true scale (the largest round scale at which the
street's length fits the sheet's width and the site's own building fits its
band whole, with a little sky over it: 1:500 for the default 190 m,
`--half-length 95` either way from the site, where nothing on the site
stands taller than its band). Each band takes what it must have, and the
two share what the page has left in proportion to what they want, so the
site's band can stand taller than the other's. The sheet caps a band at
60 m over the ground, cutting a narrow tower; the deck's page does not (see
above): there the window's length and scale follow the street's tallest
buildings, 388 m at 1:1000 at 150 George Street. Under each face every
property's frontage is dashed off and named by its address, the roads and
lanes that come in are named upright in their gaps, and the site is marked in
red between dashed lines, with the stretch across the road from it marked too.

The street is the address's own, its centreline from the NSW Transport
Theme, and `s` is the distance along it, zero opposite the site. From the
centreline every metre a ray goes out square to each side; the first boundary
of the NSW property layer it meets is that metre's frontage, with the
property's own address (a corner lot keeps its other street's), and a ray that
meets nothing near the side's building line is a gap.

**The faces: Street View photographs on Google's 3D city model**
(`--source photo`, the default). The geometry is Google's Photorealistic 3D
Tiles (the Map Tiles API, on the same `GOOGLE_MAPS_API_KEY`, which must have it
and the Street View Static API enabled). The tileset is walked from its root,
opening only the boxes that meet the street's corridor and refining each to the
finest mesh with under 0.6 m of error (`src/fetch/tiles3d.ts`); the meshes stay
in memory, as Google's terms ask, and one root request is the session Google
bills, 1,000 a month free. In a headless Chromium with WebGL in software,
three.js carries them from Earth-centred coordinates into the site's
east-north-up frame in double precision (`src/render/elevation3d.ts`).

For each face rays are cast down on the footpath at the boundary first. The
meshes are one surface draped over everything, with no ground under a canopy
or an awning, so the ground line is the 5 m elevation model's, lifted by the
low fifth of what the rays read over it (21.9 m at Riley Street: the geoid,
the meshes standing on the ellipsoid where the model stands in AHD). Then an
orthographic camera stands on the centreline square to the face, its near
plane on the centreline, so the other side's buildings and trees are cut away,
and its far plane 35 m behind the boundary, so the next street's towers are
left out. The meshes' own textures are the base; over them each Street View
frame (a panorama every 7 m, turned square to the face, low for the footpath
and high for the storeys over it) is projected from where its camera stood,
on the meshes' heights, as a slide projector would. A point takes a frame's
colour where the frame saw it clear: a depth map rendered from the camera says
whether anything stood between (nothing within 4 m of it counts, since the
meshes draw a street tree as a lump the camera on a car's roof is often
inside), and a surface the frame saw nearly edge-on, its normal read from the
position picture's own slopes, is left to another frame. Where several frames
saw a point, the one that saw it largest and most square, nearest along the
street, wins. The street's trees (what stands in the reserve more than 2.5 m
in front of the boundary, and the meshes' green nearer it) keep the meshes'
texture, one material for every tree, and so does what no frame saw clear: a
roof, or the upper floors behind a canopy from every camera. At Riley Street
the photographs hold about two fifths of each face, the rest trees and roofs.
The picture is 24 pixels a metre (300 dpi at 1:500), on a white sky (the page's own paper), over a
band of ground, and runs as high as the face's tallest buildings: nothing
leans, the facades are the photographs, each at its own depth, and the trees
stand where they stand.

`--source mesh` draws the meshes' own textures alone. Google serves these
tiles only to Cloud projects billed outside the European Economic Area (since
8 July 2025 an EEA project gets 403, "not available for your account and
region"), and its finest meshes over Darlinghurst carry 2 m of error, so the
trees are lumps and the outlines are soft, though the textures are sharper
than the meshes. At 70-76 Riley Street in October 2026: 47 meshes, 5.6 MB, 18
panoramas, the whole drawing in under a minute.

**Without the Map Tiles API** (or `--source montage`), the faces are the
Street View frames alone, each rectified onto its side's boundary by its
homography, a CSS `matrix3d`, so the frames meet where the street does, and
not one over a road the Transport Theme puts in a tunnel (the Cross City
Tunnel's are filed as outdoor). What stands in front of the boundary reads
larger and a building set back from it smaller, as in any montage. Without a
key, the faces are their ground and frontages alone. `STREETSCAPE_SOURCE`
sets the source for the server, as `--source` does for the command line.

**Building lines** (`--overlay`). Over the 3D faces, each frontage's building
is drawn gently, a veil of white over the picture with a hairline edge: its
roofline in steps where it changes by more than a metre, down to the ground at
the lot lines, floor lines in white at 3.1 m a storey of its measured height
(evenly spaced, not surveyed), and over its tallest step its height over the
ground and its level in AHD (`21.9 m · 7 ST`, `RL 34.0`), the site's in a pale
red. The tops are read from the render itself: the meshes again with
the camera's near plane a metre short of the building line, so the street's
trees and the awnings over the footpath are cut away and what stands behind
them shows, each column's highest pixel that is not green. At Riley Street the
lines sit on the meshes' buildings to within a metre; over the image model's
picture (`scripts/streetscape-ai.ts import … --overlay`) they show where it
drew lower or higher than the street stands. `--fill none` draws the outlines
alone, and `--fill heritage` tints each building by its contribution to its
conservation area instead of the white veil.

**Heritage.** Each face is read against the LEP's heritage layer (the NSW
Planning EPI layer: conservation areas and heritage items, everywhere in NSW)
and, in the City of Sydney, the DCP 2012 map of building contributions
(contributing, neutral, detracting), each 3 m behind its frontage's boundary,
where its building stands: every 2 m along the frontage (three points at
least), a rating by the most of them, an item where any falls in one
(`src/fetch/streetscapeHeritage.ts`). The conservation areas are bracketed and
named over each face's band, and the sheet's lead says which the street runs
through and how its frontages are rated. With `--fill heritage` the buildings
are tinted sandstone (contributing), white (neutral) or slate (detracting),
unrated ones left clear, the LEP's items outlined in deep red and numbered
once over the run of frontages they cover, with a legend. A corner or a deep
lot can read its neighbour's polygon, so the sheet says the plan's own maps and
schedule govern. At Riley Street, 680 m through Woolloomooloo (C71), William
Street South (C16), East Sydney (C13) and Oxford Street (C17): of 78 rated
frontages 70 contribute, 3 are neutral and 5 detract, and 20 LEP items front
the street.

**A long street** (`--scale 1000`). The sheet takes the largest round scale
at which the window fits A3; `--scale` forces one, on a sheet as long as the
window then needs at A3's height (Riley Street's 680 m at 1:1000 is 710 ×
297 mm), each band as tall as its tallest measured roof (the third highest
metre of the roofs, so a mast is passed over and a narrow tower is not). Over
a long window the street bends, so its axis is the line that best fits its
centreline within the window, not the chord between its farthest points, which
put Riley Street's building lines 24 m out at ±340 m. A face wider than 8,000
pixels is rendered in pieces of whole metres, the camera moved along the axis
for each, and stitched. `--through "Oxford Street"` runs the window on, at the
end nearer that cross street, 40 m past where it crosses (its carriageway and
a little of the far side), so a conservation area's edge at a main road shows
whole; the axis stays the street's within `--half-length` of the site, so the
rest of the drawing is the same picture, moved by the new columns at one end
and any new rows over higher ground (at Riley Street, to within the JPEG's
noise). Its window ran on from 340 to 422 m through Oxford Street, and the 32
image-model tiles already laid went back on, the manifest's boxes moved by as
much, with only the new 82 m to ask for.

Outputs: `STREETSCAPE.pdf` and `streetscape.png`, the pictures and
`data/streetscape_bundle.json` beside them. The overall analysis draws it
too, as the page after character, with the building lines; the image-model
pass below is never part of it. It runs in the image's own Chromium
(Debian's, WebGL in SwiftShader): Riley Street's photographs on the 3D tiles
took 50 s there.

**Through an image model.** The 3D faces can go through an image model that
edits a picture in place (Artlist's Nano Banana Pro, at 21:9 and 4K), which
redraws the meshes' lumps as trees and their melted roofs as roofs, and cleans
the seams between photographs, as an illustrative sheet beside the measured
one. Artlist is reached through its connector in a Claude session (or its own
app), not from this server, so it is three steps:

```bash
npx tsx scripts/streetscape-ai.ts export out/<slug>
```

cuts each face into tiles of the model's frames, each as tall as the street it
holds stands (its ground to just over its roofs), in the widest frame (21:9,
then 16:9, 3:2, 4:3, 1:1) that leaves it no more than two fifths sky, and
overlapping its neighbour by 8 m, into `data/ai/`, with `manifest.json` placing them and the prompt to
ask (to keep the photographed facades, or, for meshes alone, to redraw them). Each tile goes through the model, and its answer is saved beside it as
`<tile>.ai.png`. Then

```bash
npx tsx scripts/streetscape-ai.ts import out/<slug> --model "Nano Banana Pro"
```

checks each answer against its tile, lays it back and prints
`STREETSCAPE_AI.pdf`, labelled AI-enhanced and illustrative
(`STREETSCAPE_AI_HERITAGE.pdf` with `--fill heritage`, `STREETSCAPE_AI_LINES.pdf`
with `--fill none`; `--scale` as for the measured sheet). `sheet` in place of
`import` draws the sheet again from the tiles already laid. An answer that
built on more than a quarter of its tile's sky has redrawn the street rather
than cleaned it (given a strip of street under a band of sky, the model
repeated the street in the sky), so it is refused, named, and the face keeps
its own picture there until it is asked again. One that kept the street is put
back where it slipped to (the shift that best lays its edges on the tile's: 13
px, half a metre, for one Riley Street tile), scaled into its box so a metre is
still a metre, and crossfaded with its neighbour over their overlap. Given the
photographs on the meshes, the model keeps the real facades and redraws the
trees and what no photograph saw; given the meshes alone (`--source mesh`), it
invents the facades, and the sheet says so. At Riley Street the meshes alone
went through whole once a tile holding the 24 m block beside low terraces,
half sky in 21:9 (refused twice, prompt or no), was cut 16:9 instead. Along
680 m of it (32 tiles), 3 of the first 29 answers were refused: one went
through when asked to leave the grey under its trees open, and the other two
stacked the street again through four answers each, a sloping run under a
tall end and a low terrace under one tall tree; each was cut again by hand into
shorter frames (two 16:9; a 3:2, a 1:1 for the tree, a 4:3), entries in
`manifest.json` in place of the one, and all went through. Exporting
again moves the earlier tiles, and any answers, to `data/ai-<when>/`; an
answer can be copied back where its tile is unchanged.

### Heights from the meshes

The open footprint sources carry a height on a quarter of their buildings
and a storey count on half; around a Bondi Road site neither had a height
on any neighbour, and both missed most of the shopping strip's lots. The
streetscape reads its elevations off Google's Photorealistic 3D Tiles, and
the deck now reads the same meshes for the rest of the page: with
`GOOGLE_MAPS_API_KEY` set, the meshes over the 1:5 000 window are fetched as
the streetscape fetches them over its street (`src/fetch/tiles3d.ts`), at a
geometric error of 6 m rather than the streetscape's half-metre: over a
Bondi page (1,050 × 1,485 m) Google's tree gives more than 1,500 meshes at
4 m, which is past the cap and was why the first live run read none, 431
at 6 m (tiles of 2 and 4 m) and 133 at 10 m; a page that holds more than
`MESH_HEIGHTS_MAX_TILES` (900) at the error asked is tried again at 10 m,
then 16 m, since the walk gives up before it fetches a mesh. The page the
elevations are
drawn on (`src/render/elevation3d.ts`) renders them once from straight
above, into a grid of heights a metre apart with a flag where the meshes'
own picture is green; and the meshes are let go. Google's terms bar keeping
them, and nothing of them is written anywhere: what is kept is a number a
building. From the grid (`src/lib/meshHeights.ts`, which has no network and
is tested on grids drawn for it, and on a box in a glTF built for the test
and rendered the same way): a footprint with no height, or only a consent's
storeys, takes its roof — the 80th percentile of the surface inside it, read
where the picture is not green, since a tree over a roof is the tree — over
its ground, the 15th percentile of the surface within 8 m round it leaving
out what other footprints hold, which is the street and the yards; under
2.5 m nothing stands. A built lot with no footprint at all
(`src/lib/gapLots.ts`, the lots the height of buildings page hatched as
gaps in the data) gets one traced from the surface: every cell of it that
rises 3 m over the lot's ground and is not green is built, each patch of
those of 25 m² or more is a footprint, its edges traced round the cells and
the stair-steps smoothed to the wall lines, its height the patch's roof over
the ground. The source's measured heights and storey counts stand; a
determined application's storeys fill only what the meshes could not. The
height of buildings page, the built form, the shadows and the sources page
say how many heights and footprints came from the meshes, and credit Google
and the providers the meshes name. `DECK_MESH_HEIGHTS=0` leaves the meshes
out of the deck; `MESH_HEIGHTS_ERROR_M` sets the error the tree of tiles is
walked down to (6 m by default); `MESH_HEIGHTS_MINUTES` (6) is how long the
meshes may take to come and be read before the deck goes on without them.
A fault in the reading is logged and the footprints stay as the sources gave
them: a deck is never lost to it. The log says how many heights were read
and how many footprints traced when the meshes are read, and again in the
summary line the fetches end on (`mesh-heights:` and `traced:`), which is
the line still in the page's tail of the log when the drawing is done.
The feasibility reads the same meshes over its massing's window (about
600 m across, a few dozen meshes at 6 m), for the neighbours and for what
stands on the site alike, whose lot is traced too when the sources have no
footprint on it; its key, its sources lines and its JSON say so and carry
the credit.
`npx tsx scripts/patch_bundle.ts out/<slug> mesh` reads the meshes into a
kept bundle, so a deck drawn before can be recomposed with the heights
without fetching the rest again. One
root request to the Map Tiles API a
deck, as the streetscape costs, in a session of its own (one more for each
coarser level tried). Read over the Bondi page with Overture's 2,573
footprints: 431 meshes in 16 s, a height on 1,323 of the footprints that
had none, the rest sheds under 2.5 m or specks under 4 m², and against the
37 the source gave storeys for, the meshes read a median 1.2 m higher (a
pitched roof's 80th percentile against storeys × 3.1), 78 % within a
storey. `GOOGLE_MAPS_API_KEY=header` says a proxy in front of the process
adds the key to the tile requests as `X-Goog-Api-Key`, and none goes in the
query.

### A second look at the heights

A source's height was taken as it stood, and one wrong tag drew a tower. At
Maroubra a mapper typed a house's street number into its height
(OpenStreetMap way 1436151685, 62 Boyce Road, `height=62`, which Overture
carried), and the house stood 62 m, twenty storeys: the tallest building on
the height of buildings page, in the massing, the shadows and the
narrative. Every height is now read twice (`src/lib/heightCheck.ts`, pure
arithmetic, `test/height-check.mts`):

- *Against the meshes*, where they are read: the surface gives every
  footprint a height of its own, the sources' included, and a source's
  height grossly apart from it (by more than 8 m and more than six tenths of
  the greater) gives way to the meshes' reading. Over the Maroubra page 199
  of the sources' heights were checked and 14 replaced: the house, 62 m to
  5.6 m, and thirteen blocks the sources had at one or two storeys that
  stand seven to ten (Pacific Square at 6 m, read 33.5 m). The 185 the
  meshes bore out agree to a median 1.8 m (a pitched roof over storeys ×
  3.1), and keep their source's height with the meshes' beside it.
- *Against the footprint and the plan*, where no mesh spoke: a height over
  25 m that is more than five times its footprint's lesser side and more
  than three times the height limit mapped over it (eight times the lesser
  side where no limit is mapped) is set aside, and the building is drawn as
  one with no recorded height. 62 m on 10 × 17 m under a 9.5 m limit fails;
  a slab, or a pencil tower under a limit that allows it, stands.
- *The meshes' own readings*, which take a tree for a roof where its picture
  is not green: a height the meshes read over 12 m, more than one and a half
  times the lesser side, and under no limit (a park) or more than 1.4 times
  it, is a tree or a mast. A source's footprint keeps its place with no
  height; one traced from the meshes alone is not drawn (a 21 m "building"
  of 78 m² in Nagle Park).

What was set aside stays on the building (`doubted`: what it said, from
where, and why), the log names each one so the tag can be mended upstream,
the height and built form pages' sources say how many heights were checked
and how many were not taken, and `overall.json` lists them
(`builtForm.doubted`). `npx tsx scripts/patch_bundle.ts out/<slug> mesh`
applies it to a kept bundle; `… heights` applies the footprint test alone.

## How it works

```
address
  → geocode (NSW Spatial addressing)
  → site lot polygons: every lot of each property an address names (NSW cadastre)
  → in parallel, for the sheet extent around the site:
      zoning + height-of-building + heritage   (NSW ePlanning)
      rail corridors                           (NSW cadastre)
      aerial imagery                           (NSW SIX)
      streets, POIs, bus stops/routes, stations (OSM Overpass)
      5/10-min walking isochrones              (Valhalla)
  → curate land-use categories (zoning as base; schools/hospitals/civic
    overridden by function, labeled by name)
  → compose A1 sheet (SVG/HTML in the active graphic template)
  → print to PDF (headless Chromium)
```

### Long questions to a map layer

A layer is asked in the request's address when the question is short and in
its body when it is long (`src/lib/arcgis.ts`, over 1,800 characters). The NSW
spatial portal's web server answers 404 to a query string over 2,048
characters and 414 to one over about 9,000. A context sheet asks the property
layer for the grounds of every school, hospital and civic building in its
window as one multipoint, and 80 of them are 4,000 characters: on a wide sheet
in a busy centre the question never reached the layer, the sheet warned
"institution properties failed … HTTP 404", and those grounds were drawn in
their zone's colour only. Posted, 300 points are answered. A multipoint answer
cut at the layer's limit is now asked for again from where it stopped, as a
window's is. `test/arcgis-query.mts` holds both against a stand-in layer.

### A download cut part-way

`retryFetch` tries a request again until the server starts to answer. A
transfer that then stops part-way fails later, in the read, where nothing
tried again: the deck's elevation model is one image of some megabytes, and a
connection dropped while it arrived ("elevation model failed: terminated")
cost the deck its topography page. `fetchBytes` (`src/lib/http.ts`) reads a
download whole and asks for it again when it is cut, three times unless told
otherwise; a refusal by status is still the caller's to judge. The elevation
model is read through it. `test/download.mts` holds it against a stand-in
server.

### An address is placed once

A job looks its address up in the NSW address register once for every sheet it
draws, and the register, which answers most lookups in a second, some hours
answers none in ninety: a deck was lost on an address the same run had placed
twenty minutes before. `geocodeKept` (`src/fetch/geocode.ts`) keeps what the
register answered on disk for a week (`out/.cache/geocode`) and reads it back
for the same address, however it is spaced or cased. An answer the register
gave only in part (it warned of a number it did not answer for) is not kept,
so a lot is never left missing from a site for a week. Every pipeline looks
its address up through it; `test/geocode.mts` holds it against a stand-in
register that goes down between the first lookup and the second.

### When a portal is down

> i need to create possibility to fetch all the possible data so we can
> produce drawing even during maitanance of public portals

The NSW portals (the cadastre and address register at
portal.spatial.nsw.gov.au, ePlanning's maps at mapprod3, the imagery at
maps.six, the Planning Portal's APIs) go down for maintenance some evenings and
weekends. Before, every query to a portal that was down waited out its full
patience, five tries of a minute each, for every query of every job, and a
sheet that needed zoning or roads then failed. Now a drawing goes on from
copies and says so.

**Last answers.** Every answer a pipeline gets from a portal is checked first
(JSON of the right shape, a picture that is a picture, not empty; a maintenance
page is never kept) and then kept on disk, keyed by the request
(`src/lib/lastAnswer.ts`, `out/.cache/last-answer`). When that request fails
because the portal is not answering, the kept answer stands in, whatever its
age. So a repeat address draws in full from what its last drawing got. Some
answers are kept in a shape that serves more than one request:

- the site's lots, per site;
- the address's placement, for a week, then still served when the register is
  down;
- the DA feed, per council;
- the aerial, by the window it covers (an area copy, `src/fetch/areaCache.ts`),
  so a repeat site, or a neighbour's sheet over the same window, is drawn on
  the photograph its last drawing got.

A layer tries its last answer, then an area copy, and with neither it is NOT
AVAILABLE and the sheet is drawn without it. Two things are essential: the
address's placement and the site's lots. A site with no copy of either cannot
be drawn, and the job stops with a message naming the portal ("The site's lots
could not be had from the NSW cadastre (portal.spatial.nsw.gov.au)") rather
than drawing a sheet about nothing.

**A breaker per service.** `src/lib/upstreams.ts` sorts each failure by what it
means:

- A 5xx, a web page where JSON or a picture was expected, "service not
  started", "service … not found" (the whole service: a server restarting or
  republishing one has it out of its list for a while, as mapprod3 did with
  the rail corridors on 7 December 2026), or a refused, reset or unknown
  connection: the service is not answering. Only these count toward its
  breaker.
- A timeout the caller set itself (and Overpass's own 40 s: its queries ask the
  servers for longer), a 429, the Planning Portal's 202 (it took the script for
  a bot), and a download that is no picture but neither a page nor an error: a
  copy may stand in, but nothing is counted.
- Any other 4xx, in the status or in an ArcGIS answer's JSON (a layer the
  service does not have, an invalid query): our fault to fix, so it is a
  `WARN` line and no copy hides it.

A service is one ArcGIS service (host and service path), never a whole host.
Three counted failures within two minutes open its breaker. For ten minutes
every request to that service then fails at once, in well under 100 ms, and
goes to its copy. Then one request is let through to see whether the service
is back; an answer closes the breaker. Normal patience is unchanged: a service
that is slow but answering is waited for as before. The server holds the
breakers for every job, and `/status` shows them.

**UPSTREAM_DOWN.** For an announced maintenance window, the operator can name
the hosts, or host/service prefixes, comma-separated, and no request goes to
them while that is set. For example:
`UPSTREAM_DOWN=portal.spatial.nsw.gov.au,mapprod3.environment.nsw.gov.au`.
It can be set in the deploy's environment (`deploy/update.sh` passes it to the
container) or from `/status`, which lasts until the server restarts and
reaches every job, and the map-layer copier, from its next request. Setting
it with the portals up is also the drill that proves the sheets still draw.

**What the drawing says.** The log has a `LOCAL` line for each copy, said once
a job however many of a layer's requests the copy answered:

    LOCAL Zoning: last answer kept 2026-12-02 (mapprod3.environment.nsw.gov.au HTTP 503)

When a layer has no copy, or its copy is older than that layer allows (45 days
for the cadastre, 21 for the planning controls), there is a `WARN` line:

    WARN Heritage: NOT AVAILABLE (...)
    WARN Cadastre: OUT-OF-DATE COPY, kept 2026-09-30, older than 45 days

Each bundle carries this ledger as its `provenance`, one entry a layer: where
a layer was drawn in part from one copy and in part from another (a request's
last answer for the site's lots, the server's copy for the neighbours'), the
entry is the older copy, whatever their kinds. The sheets say it in the title
block and the legend, in each sheet's own small type:

- **The LOCAL COPIES USED line**, in the title block, says which portals were
  down, when, and when each copy was kept:
  `† LOCAL COPIES USED, NSW PORTALS UNAVAILABLE 6 DEC 2026 18:05: CADASTRE KEPT 30 NOV 2026 · ZONING KEPT 2 DEC 2026`.
  A deck carries the note on each page whose sources line names a copy.
- **The dagger** (†) marks each legend row drawn from a copy, and each deck
  page whose sources line names one.
- **NOT AVAILABLE rows** stand where a layer's row would have been, so a
  missing layer is not read as an empty one: `HERITAGE: NOT AVAILABLE (PORTAL DOWN 6 DEC 2026)`.
  The summary's and the feasibility's control rows say NOT AVAILABLE instead of
  a value never read, and a control read from a copy gains
  "as at 30 Nov 2026 (local copy)".
- **The OUT-OF-DATE COPY note** is added under that line when a copy is older
  than its layer allows: `OUT-OF-DATE COPY: CADASTRE KEPT 30 SEP 2026, OLDER THAN 45 DAYS`.
  It is red in every style, Heron included.

A drawing made from copies is handed to the next person who asks for the same
sheet only while those portals are still down. Once they answer, the same
request is drawn again from live data; so it is once a breaker's ten minutes
are over, when the next request would go to the portal anyway.

**The local Overpass's coverage.** The local Overpass holds only its extract
(New South Wales; Greater Sydney on a host too small to build the State).
Outside it, it answers an empty map that is not the truth.
`deploy/ensure-overpass.sh` writes the extract's box to
`/var/lib/site-analyst/overpass.coverage`, which the app reads at
`/hostinfo/overpass.coverage`; `OVERPASS_LOCAL_BBOX` (south,west,north,east)
overrides it. A window outside the box goes to the public mirrors. While the
coverage is not known, an empty local answer is not believed until the public
mirrors have been tried; if none of them answers, the empty answer is drawn but
said NOT AVAILABLE, and not kept.

**How much is kept.** The last answers keep to `CACHE_GB`: unless set, 4 GB or
a tenth of the volume, whichever is less. The aerial's area copies have their
own cap, `IMAGERY_CACHE_GB` (8 unless set). In both stores, the copies used
least recently go first. Every job is a process of its own, so a mark in each
store, shared by them all, says when its size was last looked at and how much
has been written since. Nothing is written while the volume has less than
`CACHE_FLOOR_GB` free (2 unless set). The old server's disk is mostly its
Overpass database, so set `IMAGERY_CACHE_GB` lower there. `deploy/update.sh`
passes these settings, and `OVERPASS_LOCAL_BBOX`, to the container.

**The landing page's pictures.** The samples workflow will not commit pictures
drawn from local copies, because they would carry the copy's note. Run it again
once the portal answers, or tick `allow_local` if that is fine.

`test/outage-drill.mts` holds all of this, with no network. The NSW portals
fail the way a maintenance window fails them: 503s, a 200 maintenance page,
refused connections. The test then checks:

- after one live run, the context, site, summary and feasibility pipelines
  finish in bounded time from copies;
- each service's breaker opens, and no request reaches a service once it has;
- the LOCAL and WARN lines, the bundles' provenance and the sheets' notes all
  say what stood in;
- a site never drawn stops, naming the portal;
- with `UPSTREAM_DOWN` set, nothing is asked of the named hosts.

So far, what stands in is only what this server has already been answered.
Later phases add a local mirror of the NSW portals: the cadastre, the address
points, the planning controls, roads and stations first, then the rest. A new
address will then draw during a maintenance window too.

### A site aerial the imagery refuses small

The deck's site page draws the site panel on the aerial, at 1:200 for a
shop-sized lot: a window some 40 m across. In a country town the NSW imagery
service refuses a window that small however coarse the picture asked for
(120-122 Summer Street, Orange: never at 1:200 to 1:400, always at 1:500), and
the page was drawn on blank paper with "The aerial imagery did not answer for
this window". `siteAerial` (`src/fetch/site.ts`) asks for the panel's window
first and, refused, for one 1.5, 2.5 and then 4 times as wide about the same
centre, and places the picture so the panel shows its middle; the page clips
the rest. `test/site-aerial.mts` holds it against a stand-in imagery service.

### Several addresses as one site

An amalgamation is typed as one address with its numbers as a range or a
list on the one street: `91-109 Riley Street, Darlinghurst` or
`134, 136, 136A, 138 Showground Rd, Castle Hill`. The geocoder finds each
number however the register files it (91-93, 95-97, 99-107 and 109 for the
first), and every drawing takes the lots of all of them as one site: one
outline, one area, every lot in the site's description, and the feasibility worked
on the whole. The sheets name the site by all its addresses in street order,
`91-93, 95-97, 99-107, 109 RILEY STREET DARLINGHURST`.

The register answers some questions in a second and others in a minute and a
half, so the geocoder (`src/fetch/geocode.ts`) asks the quick ones first. Each
number is looked up exactly; once one of the site's addresses is found, the
rest of the street within 250 m of it is read in one query and every number it
covers is taken from that. Where no number is an address of its own (none of
91, 93 … 107 is), the Planning Portal's address search names the properties
there, and they anchor the same query. Only what is still missing is looked up
by number prefix (`address LIKE '91-%'`), the query that cold can take 45 to
over 100 s: a few at a time, each given two minutes, and called off once the
site is complete. Before this a range spent most of the job's twenty minutes on
prefix lookups that were given sixty seconds each, never finished, and failed
the sheet with `The operation was aborted due to timeout`. A number the
register still does not answer for leaves a `WARN` that the site may be
missing its lots, and a register that answers nothing fails with a message
saying so rather than "not found".

A site is the properties its addresses name, not only the lots their points
sit on. 99-107 Riley Street is three lots under one address, its point on the
southern one; each address's property is read from the cadastre's property
layer and every lot inside it is taken (`fetchSiteLots()` in
`src/fetch/nsw.ts`). A property of more than 40 lots or 5 ha, a campus or a
corridor rather than a site, keeps only the lot under the address.

Lots that still do not join, a lane or a lot no address names between them,
are drawn about the largest piece, and the log says so with a `WARN` line.
A range from an odd number to an odd one, or even to even, keeps to that
side of the street, as the register does. A corner or through site whose
lots front two streets cannot yet be typed as one address.

### Street names

On the context sheet every street carries its name as plain bold text set
along, and centred on, its white strip; the width of the strip already says
whether it is an arterial or a lane (Heron, with no strips, sets the same
black name straight on the aerial). The white double-headed arrow band is no
longer drawn in any style, the site sheet's Canary having dropped it; a context
template can still ask for it (`streetLabels: 'band'`), and then a through
street carries its name in the band and a laneway gets a plain label. Neither of the two fields NSW publishes decides
that on its own — Dickson Lane is classified `LocalRoad` exactly like Hall
Street, and plenty of real streets have no lane count recorded — so the rule
combines them: function hierarchy 7+ (service lane, track, path, access way), a
name ending in LANE/WALK/PATH/TRACK, or a recorded single lane means laneway,
otherwise street.

The road network arrives split at every intersection, so the pieces of each
street are chained back into continuous runs before labelling; without that, a
name could never span a junction and an arterial would come out looking like a
laneway. A long street repeats its name up to three times. Every label — street
and place name alike — reserves the ground it covers, and place names go first
because they belong to a parcel and cannot move, so a street name slides along
its road to find clear space or is dropped rather than overprinted.

## Repository is private

`examples/` contains real project sheets used as the style/content reference
— do not make this repository public.
