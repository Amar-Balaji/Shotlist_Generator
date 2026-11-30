# Shot List Generator — Ashley Furniture

Turns a PIM export into a production-ready CGI shot list.

You upload a series' PIM `.xlsx` (or pull it straight out of inRiver from
inside the app), pick a project type, and the app applies that product
category's photography rules to produce one row per required image —
filename, series, kit reference, asset type, image team — then hands it back
as an `.xlsx` in the production schema.

The rules are the point. A bedroom storage bed needs a different set of
angles than a dining chair, a sectional kit is named after its assembled
arrangement, an oversized accent ottoman gets no side view. All of that is
encoded per category rather than typed out by hand for every series.

---

## Architecture

Two deployables. Most of the time only the first one matters.

```
┌─────────────────────────────────────────────────┐
│  frontend/          Next.js 15 (App Router)     │   → Vercel
│                                                 │
│  app/page.tsx       5-step wizard, client state │
│  app/api/shotlist/  detect · parse-pim · export │   Node runtime
│  lib/shotEngine*.ts 7 category rule engines     │
│  lib/excelUtils.ts  xlsx read/write (exceljs)   │
└────────────────────────┬────────────────────────┘
                         │ optional: NEXT_PUBLIC_SCRAPER_URL
                         ▼
┌─────────────────────────────────────────────────┐
│  scraper/           FastAPI + Playwright        │   → Render (Docker)
│                                                 │
│  Xvfb :99 ← Chromium (headed)                   │
│  x11vnc → localhost:5900 → /websockify → noVNC  │
└─────────────────────────────────────────────────┘
```

**The frontend is self-contained.** PIM parsing, rule evaluation and Excel
generation all run in Next.js API routes in the same deploy — there is no
separate application backend. The scraper is a convenience: it exists only
so you can fetch a PIM from inRiver without leaving the app. Skip it and
upload the file yourself; everything else works identically.

### Stack

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js 15, App Router | One deploy for UI + API |
| Language | TypeScript, strict | No `.js`/`.jsx`/`.mjs` anywhere in `frontend/` |
| UI | React 18, plain CSS | One `globals.css`, no CSS framework |
| Icons | lucide-react | |
| Excel | exceljs + jszip | Read and write; jszip only for the repair path below |
| Fetcher | Python 3.12, FastAPI, Playwright | Headed Chromium so a human can do SSO |
| Screen share | Xvfb + x11vnc + noVNC | Distro packages, no custom client |

---

## Running it

```bash
cd frontend
npm install
npm run dev          # http://localhost:3000
```

That's the whole app. Node 20+.

The inRiver fetcher is optional and separate:

```bash
cd scraper
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt
.venv/Scripts/python -m uvicorn main:app --reload --port 8000
```

Then set `NEXT_PUBLIC_SCRAPER_URL=http://localhost:8000` in
`frontend/.env.local`. Without it the wizard simply hides the inRiver
button. `start-dev.bat` launches both in separate windows and opens the
browser.

Running the scraper locally, Chromium opens as a **real window on your
desktop** — sign in there. The streamed noVNC view only exists inside the
Docker image, and `/vnc` says so rather than 404-ing.

Other scripts:

```bash
npm run build     # production build
npm run lint
npm run check     # golden-output regression check — see below
```

---

## The pipeline

### 1. Upload → `POST /api/shotlist/detect`

The file is read once and the **series number and product category are
detected from the file itself** — no typing. Category comes from the item
number's leading letter ([excelUtils.ts:14](frontend/lib/excelUtils.ts#L14)):

```
A Home Accent   D Dining Room   L Lighting   Q Top of Bed   U Upholstery
B Bedroom       E EB Bedroom    M Mattress   R Rug          W Entertainment
                H Home Office   P Outdoor    T Occasional Table
```

An item number with **no** letter prefix is Upholstery (`2770538`), as is one
prefixed `U` (`U12500-58`). The response says whether that category has an
engine behind it; the wizard blocks early if not.

### 2. Category → 3. Confirm

Pick **NMI**, **AGR**, **SWEEP PKG**, or **CUSTOM**. SWEEP PKG additionally
needs a package-list sheet, and Step 3 asks for it. CUSTOM has no engine yet.

### 4. Generate → `POST /api/shotlist/parse-pim`

The route ([parse-pim/route.ts](frontend/app/api/shotlist/parse-pim/route.ts))
is a registry, not a switch. Each supported category maps to the generators
it has, plus an optional guard:

| Category | NMI | AGR | SWEEP PKG |
|---|:-:|:-:|:-:|
| Bedroom | ● | ● | ● |
| Dining Room | ● | ● | ● |
| EB Bedroom | ● | ● | |
| Occasional Table | ● | ● | ● |
| Home Office | ● | ● | |
| Entertainment/TV Stand | ● | | |
| Upholstery | ● | ● | ● |

Ask for a combination that doesn't exist and you get a 400 naming what that
category *does* support. Bedroom carries the one guard: the prefix says
Bedroom, but `detectProduct()` reads the sheet's own product column and gets
the final say, so a mislabeled export can't silently run Bedroom rules.

Every failure — bad zip, missing column, unresolvable package — comes back as
a 400 with the message the parser or engine produced. Nothing is a 500.

### 5. Download → `POST /api/shotlist/export`

Rows are sent back (including any added by hand in Step 4) and rebuilt into
the production schema. Column layout depends on the mode:

```
NMI / SW   Image File Name │ Series │ Kit Components - APK - PKG - Info │ Model Exists │ Asset Type │ Streamline Project
AGR        Image File Name │ Series │ Kit Components - APK - PKG - Info │ Total # of Images │ Model Exists │ Image Team │ Asset Type
```

---

## Reading a PIM

[`excelUtils.ts`](frontend/lib/excelUtils.ts) has three readers, tried in
order, because these exports are not uniform:

1. **exceljs**, the normal path.
2. **Namespace repair.** Some ServiceNow-style exports write every OOXML
   element under a non-default prefix — `<x:workbook><x:sheets>` instead of
   `<workbook><sheets>`. exceljs's parser only knows the unprefixed names, so
   it silently builds an empty model and dies on `reading 'sheets'`. We unzip
   with jszip, strip that one prefix from every XML part, re-zip, retry.
3. **Positional reader.** Those same exports often omit the positional
   attributes real Excel always writes — no `r="2"` on `<row>`, no `r="A2"`
   on `<c>` — relying on document order. exceljs throws `Invalid row number
   in model`. Last resort: a dependency-free reader that walks the sheet XML
   by position and ignores refs entirely. Trades fidelity (no date coercion,
   no merged cells) for tolerance.

Column access is fuzzy throughout. `pick()` normalizes header names by
lowercasing and dropping non-alphanumerics, then tries a list of aliases, so
`ItemComponentQuantity`, `Item Component Qty` and `Package Item Quantity` all
resolve to the same field ([shotEngine.ts:32](frontend/lib/shotEngine.ts#L32)).

`parsePim()` then sorts rows into three buckets by `ItemType` — **items**,
**components**, **kits** — dropping noise rows and anything whose build status
isn't buildable. Status filtering only applies when the sheet actually has a
status column; some exports don't carry one, and excluding everything by
default would be worse than not filtering.

---

## The shot engines

Seven modules, one per product category, all in `frontend/lib/`:

```
shotEngine.ts              Bedroom + shared helpers (suffix, kitInfo, parsePim, pick)
shotEngineEB.ts            EB Bedroom — reuses Bedroom's shot sets
shotEngineDining.ts        Dining Room
shotEngineTable.ts         Occasional Table
shotEngineHomeOffice.ts    Home Office
shotEngineEntertainment.ts Entertainment / TV Stand
shotEngineUpholstery.ts    Upholstery
```

Each exports `gen<Category>Nmi(P)` / `gen<Category>Agr(P)` taking a `ParsedPIM`
and returning `Shot[]`. They share only the generic helpers from
`shotEngine.ts` — never each other's rules. A change to Dining cannot move
Bedroom's output, which is the property the regression check enforces.

### How a rule is written

A shot set is a list of angle names; a role classifier picks which list
applies. Bedroom's AGR sets, for example:

```ts
AGR_ITEM_KIT    = ["HEAD-ON-SW", "ANGLE-SW", "SIDE-SW", "BACK-ANGLE-SW", "DETAIL-SW", "DETAIL-OPEN-SW", "DIM"]
AGR_STD_BED     = [...,           "HDBD-DETAIL-SW", "FTBD-DETAIL-SW", "DIM"]
AGR_STORAGE_BED = [..., "ANGLE-OPEN-SW", ..., "STORAGE-DETAIL-SW", "DIM"]
```

The classifier reads the consumer description — a bed with "storage" in it is
a storage bed and earns the open-drawer angles. Filenames are
`{series}-{suffix}-{SHOT}`, where the suffix is the item number with the
series stripped (`2770538` → `38`).

### AGR is one shape everywhere

Every category's AGR mode emits the same block per unit, and the three
metadata columns fall out of the **filename ending** rather than a separate
rule:

```
{base}-AGR              AI     2D Lifestyle Shot
{base}-{SHOT}-SW-AGR    CGI    2D Sweep
{base}-DIM-AGR          POST   2D Sweep
```

```ts
if (fn.endsWith("-DIM-AGR")) return "POST";
if (fn.endsWith("-SW-AGR"))  return "CGI";
return "AI";
```

Only the shot set differs per category — typically HEAD-ON + ANGLE + SIDE +
BACK-ANGLE + DIM, plus one or two DETAIL shots specific to that product's
feature (a drawer that opens, a headboard, a USB port).

### Kits

A kit is a combination SKU whose members come from `ItemComponentQuantity`
(`2770555,1;2770567,1`). The filename is built from the member suffixes, and
**how they're ordered is category-specific**:

- Most categories sort by *role* — dresser, mirror, chest, nightstand — so a
  bedroom set always reads in the same order regardless of PIM row order.
- **Upholstery reads the `ItemAssembledKitOrder` column** (`Sec:55-46-67`),
  which is the physical left-to-right arrangement of the sectional and is
  deliberately *not* sorted. `27705S2` really is `66-56`. Members can repeat,
  and quantities appear inline: `21105-64-46-77-46(2)-17`.

The `Kit Components - APK - PKG - Info` column always carries the raw
`{KitNo} ({members})` string, whatever the filename ordering.

### Upholstery specifics

The newest and most rule-dense engine. Numeric or `U`-prefixed series;
sofas, loveseats, recliners, ottomans, sectional components and kits.

**NMI**

| Unit | Rows |
|---|---|
| Item | 6 sweeps (ANGLE, ANGLE-ALT, BACK, HEAD-ON, SIDE-ALT, SIDE) + one `-T***` lifestyle |
| Ottoman | 3 sweeps (ANGLE, HEAD-ON, TOP) + one `-T***` lifestyle |
| Component | the same 6 sweeps, no lifestyle |
| Kit | one `-SW` sweep + one `-T***` lifestyle |

`-T***` is a deliberate placeholder: the accent table staging a lifestyle
shot isn't chosen at list time, so the T-series number is left for whoever
fills in the sheet (`27705-55-46-67-T***`).

**AGR** follows the house block shape above, with these differences:

| Unit | Sweep set |
|---|---|
| Item | ANGLE, BACK-ANGLE, HEAD-ON, SIDE |
| Ottoman, named exactly "Ottoman" | ANGLE, HEAD-ON, SIDE |
| Ottoman, qualified (Accent, Oversized, …) | ANGLE, HEAD-ON |
| Kit | ANGLE, BACK-ANGLE, HEAD-ON — no SIDE |
| Component | *no rows at all* |

No TOP and no `-ALT` angles anywhere in AGR. Feature-detail shots
(`ARM-DETAIL`, `USB-DETAIL`) are currently out of scope by instruction.

**SWEEP PKG** is one row per Package ID, no more:

```
27705-38-35-SW    SW Package    Month_27705    PKG024690 (2770538,1;2770535,1)
```

Members appear in the order `PackageItemQuantity` lists them — not sorted —
and a member that is itself a kit contributes that kit's assembled
arrangement rather than being flattened into anonymous components, so a
package holding `27705S3` plus two of `2770538` reads
`27705-55-46-67-38(2)-SW` while the Kit Components column still names the
kit: `PKG024691 (27705S3,1;2770538,2)`.

---

## Reviewing and exporting

Step 4 is a real review surface, not a preview: filter chips
(All / Sweeps / Lifestyle / Packages, bucketed off `assetCategory`), an image-team
filter for AGR, free-text search, live counts, and an **Add row** form with
autocomplete for cases the rules don't cover. Manually added rows flow into
the export exactly like generated ones.

---

## Regression check

```bash
npm run check              # verify
node scripts/check-engines.js --update   # re-record after an intended change
```

`scripts/check-engines.js` runs **every engine over every sample PIM** in
`../Datas/` and compares a SHA of the full output — filenames, kit-info
strings, asset types, streamline projects, image teams, row counts — against
`scripts/golden.json`. Currently 52 sample files.

This is the safety net that makes per-category engines workable: change
Upholstery, run the check, and see in one line that the other six categories
produced byte-identical output. `Datas/` is gitignored (it's real product
data), so the check skips cleanly on a machine that doesn't have it.

Any diff fails loudly and prints what moved. `--update` re-records — only run
it once you've read the diff and agree with it.

---

## The inRiver fetcher

Optional, and the only part that needs Docker.

You click **Fetch from inRiver**, a remote Chromium opens *inside the app*,
you complete the SSO/MFA sign-in yourself, and it drives the search and
"Export to Excel" for you — then the downloaded `.xlsx` drops into the same
wizard slot as a manual upload.

Chromium runs **headed** on purpose: headless has nothing for x11vnc to show,
and Google refuses headless sign-ins anyway. So [`start.sh`](scraper/start.sh)
brings up three processes:

- **Xvfb** `:99` — a 1280×800 screen that exists only in RAM
- **x11vnc** — shares that screen on `127.0.0.1:5900`, loopback only
- **uvicorn** — the FastAPI app, the only thing exposed

Render gives one port, so [`main.py:237`](scraper/main.py#L237) bridges
noVNC's WebSocket to x11vnc's TCP socket at `/websockify`. It negotiates the
subprotocol rather than assuming: older noVNC asks for `binary`, newer builds
ask for none, and echoing one the client never offered kills the connection.

Session states are `starting → waiting-for-login → exporting → ready | error`,
with a 5-minute login window and a 6-minute TTL that reaps abandoned sessions
so a closed tab can't hold the browser hostage. Playwright's multi-line call
log is stripped before anything reaches the user — `friendly()` translates the
failures we actually expect into a sentence.

**One session at a time.** A single Xvfb display and one Chromium is all
Render's free 512 MB box fits; that's marked in the source as a known ceiling
with its upgrade path.

Two environment variables:

| Var | Where | Notes |
|---|---|---|
| `INRIVER_URL` | scraper | The inRiver instance to open |
| `ALLOWED_ORIGINS` | scraper | Your Vercel URL. Trailing slashes are tolerated — an Origin header never has one |
| `NEXT_PUBLIC_SCRAPER_URL` | frontend | Unset ⇒ the inRiver button is hidden entirely |

---

## Deploying

**Frontend → Vercel.** Root `frontend/`, zero config. Set
`NEXT_PUBLIC_SCRAPER_URL` if you want the inRiver button.

**Scraper → Render.** [`scraper/render.yaml`](scraper/render.yaml) is a
Docker web service with `/health` as the health check. The Dockerfile starts
from `mcr.microsoft.com/playwright/python`, which already carries Chromium and
its ~100 system libraries — the base image is doing the hard part; we add
`xvfb`, `x11vnc`, `novnc` and the Python deps on top.

The free tier is 512 MB and sleeps after 15 minutes idle. It works, but
Chromium is the thing that will run out of room first.

---

## Conventions

- **TypeScript only.** No `.js`, `.jsx` or `.mjs` in `frontend/` (`scripts/`
  and generated output excepted).
- **Engines never import each other's rules** — only the generic helpers in
  `shotEngine.ts`. If two categories need the same shot set, the constant
  moves to `shotEngine.ts` and both import it.
- **Adding a category** is a one-line change to `SUPPORTED_CATEGORIES` in
  [types.ts](frontend/lib/types.ts) plus an entry in the `ENGINES` registry —
  the upload step, detect route and parse route all read that list.
- **Every generated filename is covered by `golden.json`.** Nothing changes
  output without the check going red first.
- **`ponytail:` comments** mark deliberate shortcuts with their known ceiling
  and upgrade path. Grep for them before assuming something is an oversight.
