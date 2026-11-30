# Project Folder Structure

This project is a single Next.js application — the wizard UI and the shot-list
generation / Excel logic both live under `frontend/`, deployable as one app
(currently on Vercel). There is no separate backend service and no CORS: the
UI calls same-origin API routes. No `.js`/`.jsx`/`.mjs` files anywhere —
everything is `.ts`/`.tsx`.

## Root

- `README.md` — project overview and setup instructions.
- `FOLDER_STRUCTURE.md` — this file, describing the folder layout and how the app works.
- `open-localhost.bat` — opens `http://localhost:3000` in the default browser.
- `start-dev.bat` — starts the Next.js dev server in a visible terminal window and opens the browser automatically.
- `.claude/` — Claude Code project settings.
- `Datas/` — local reference PIM exports used by `npm run check` (gitignored, not shipped).

## frontend/app/ (routes, both pages and API)

- `layout.tsx` — global HTML layout, page `<title>`/metadata, loads `@vercel/analytics`.
- `page.tsx` — the wizard orchestrator: a client component holding all step state (`step` 1–5, uploaded file, detected series/category, chosen request mode, generated rows) and rendering the matching step component.
- `globals.css` — the full design system and every component style (Ashley brand colors/type, step rail, cards, tables, splash screens).

### frontend/app/api/shotlist/ — API routes (Node.js runtime)

- `detect/route.ts` — `POST /api/shotlist/detect`. Reads an uploaded PIM export, parses it, and returns the detected series number + product category (via `categorizeItemNumber`, keyed off the item number's letter prefix) plus whether that category is supported.
- `parse-pim/route.ts` — `POST /api/shotlist/parse-pim`. Re-parses the PIM (and, for SWEEP PKG mode, a second package-list file), routes to the shot-engine module that matches the detected category, and returns the generated shot rows as JSON.
- `export/route.ts` — `POST /api/shotlist/export`. Rebuilds the production-schema `.xlsx` workbook from the already-generated rows (via `rowsToXlsxBytes`) and streams it back as a download.

## frontend/components/wizard/

- `AshleyHeader.tsx` — logo, shown on every step.
- `StepRail.tsx` — the 5-node progress indicator (Upload → Project → Confirm → Shot-list → Download).
- `SplashScreen.tsx` — the landing screen shown before step 1 (`onStart` dismisses it).
- `CompletionSplash.tsx` — brief celebratory screen shown once, right after reaching step 5.
- `SuccessCheck.tsx` — the animated checkmark SVG reused by the completion splash and the download step.
- `WizardLoading.tsx` — spinner + tagline shown while a step is waiting on an API call.
- `FileDropzone.tsx` — the shared drag-or-browse Excel picker (validates the extension, renders the chosen-file chip); used by step 1 for the PIM and step 3 for the package list.
- `Step1UploadSeries.tsx` — PIM drop zone / file picker; calls `detect` on file select and shows the live-detected Series No + category.
- `Step2Category.tsx` — pick the request mode: NMI / AGR / SWEEP PKG / AI LIFESTYLES.
- `Step3Confirm.tsx` — receipt-style summary (Series No, detected category, request mode) before generating; also where the SWEEP PKG package-list file gets attached.
- `Step4ShortlistTable.tsx` — results table with filter chips (All/Sweeps/Lifestyle/Packages via `shortlistFilters.ts`), search, and summary counts.
- `Step5Download.tsx` — recap plus the real **Download** button (calls `exportShotlist`) and **Start new**.

## frontend/lib/ (engine + Excel I/O + client API helpers)

Shot-list generation is split one module per product category. Every module
exposes its own `parsePim()` plus generator functions for whichever request
modes that category supports; `app/api/shotlist/parse-pim/route.ts` is the
only place that routes between them.

| Module | Category | Prefix | Modes implemented |
|---|---|---|---|
| `shotEngine.ts` | Bedroom (also home base for `Shot`/`ParsedPIM`/`PimRow` types and shared helpers like `suffix`, `pick`, `parsePackages`) | `B` | NMI, AGR, SW |
| `shotEngineDining.ts` | Dining Room | `D` | NMI, AGR, SW |
| `shotEngineEB.ts` | EB Bedroom | `E` | NMI, AGR |
| `shotEngineTable.ts` | Occasional Table | `T` | NMI, AGR, SW |
| `shotEngineHomeOffice.ts` | Home Office | `H` | NMI, AGR |
| `shotEngineEntertainment.ts` | Entertainment / TV Stand | `W` | NMI |

Supporting files:

- `excelUtils.ts` — reads uploaded `.xlsx` PIM exports into row records (`parsePimWorkbook`), maps an item number to its product category (`categorizeItemNumber`), and writes generated shot rows back out as `.xlsx` bytes (`rowsToXlsxBytes`), all via `exceljs`. Also holds the fallback raw-XML sheet reader used for PIM exports that omit standard Excel row/cell positional attributes.
- `types.ts` — shared frontend types: `RequestCategory`, `SeriesType`, `AssetCategory`, `ShortlistRow`, `EngineProject`, and `toEngineProject()` (maps a wizard request category to the engine's internal project code). Also the single source of truth for which categories have an engine — `SUPPORTED_CATEGORIES` / `isSupportedCategory()`, read by step 1, the detect route, and the parse route.
- `shortlistFilters.ts` — buckets a `ShortlistRow` into Sweeps / Lifestyle / Packages for the Step 4 filter chips.
- `pimApi.ts` — client-side fetch helpers (`detectPim`, `parsePimFile`, `exportShotlist`) that call the API routes above; `API_BASE = ""` since everything is same-origin.

## frontend/scripts/

- `check-engines.js` — golden-output check. Runs every engine over every sample PIM in `Datas/` and compares a hash of the generated shot list against `golden.json`; any change to a generated filename, kit-info string, asset type, streamline project, image team, or row count fails it. `npm run check` to verify, `node scripts/check-engines.js --update` to re-record after an intended rule change. Skips cleanly when `Datas/` isn't present.
- `golden.json` — the recorded hashes, one entry per sample file.

## How a request flows end-to-end

Every node below names the exact file (and function, where useful) that does
the work — follow the arrows to trace a request from click to file.

```
════════════════════════════════════════════════════════════════════
 1. UPLOAD
════════════════════════════════════════════════════════════════════
  UI      components/wizard/Step1UploadSeries.tsx
  wires   app/page.tsx                 handleFileSelect()
  calls   lib/pimApi.ts                detectPim()
                    │
                    ▼  POST /api/shotlist/detect
════════════════════════════════════════════════════════════════════
 DETECT
════════════════════════════════════════════════════════════════════
  route   app/api/shotlist/detect/route.ts
  uses    lib/excelUtils.ts            parsePimWorkbook()
                                        categorizeItemNumber()  (B/D/E/T/H/W → category)
          lib/shotEngine.ts            parsePim()   — reads the series number
                    │
                    ▼  { series, category } → fills in Step 1's fields
════════════════════════════════════════════════════════════════════
 2. PICK REQUEST MODE            (client-side only — no API route involved)
════════════════════════════════════════════════════════════════════
  UI      components/wizard/Step2Category.tsx
  state   app/page.tsx                 setCategory()   NMI / AGR / SWEEP PKG
                    │
                    ▼
════════════════════════════════════════════════════════════════════
 3. CONFIRM & GENERATE
════════════════════════════════════════════════════════════════════
  UI      components/wizard/Step3Confirm.tsx
  wires   app/page.tsx                 handleStep3Submit()
  calls   lib/pimApi.ts                parsePimFile()
                    │
                    ▼  POST /api/shotlist/parse-pim  (series + mode + file)
════════════════════════════════════════════════════════════════════
 PARSE-PIM  —  category router
════════════════════════════════════════════════════════════════════
  route   app/api/shotlist/parse-pim/route.ts
  uses    lib/excelUtils.ts            categorizeItemNumber(), parsePimWorkbook()

          lib/shotEngine.ts            parsePim()  — one parser, all categories

  then looks the category up in the route's own ENGINES table and calls the
  generator registered for the chosen mode:

    B  Bedroom              lib/shotEngine.ts
                             genNmi() / genAgr() / genSw()
                             (+ a guard: detectProduct() must agree it's Bedroom)
    D  Dining Room           lib/shotEngineDining.ts
                             genDiningNmi() / genDiningAgr() /
                             genDiningPackageCombos()
    E  EB Bedroom            lib/shotEngineEB.ts
                             genEbNmi() / genEbAgr()
    T  Occasional Table      lib/shotEngineTable.ts
                             genTableNmi() / genTableAgr() / genTableSw()
    H  Home Office           lib/shotEngineHomeOffice.ts
                             genHomeOfficeNmi() / genHomeOfficeAgr()
    W  Entertainment/TV      lib/shotEngineEntertainment.ts
                             genEntertainmentNmi()

  A category/mode pair with no entry is rejected with a 400 naming the modes
  that category does support — adding a category is one entry in ENGINES plus
  one line in SUPPORTED_CATEGORIES.
                    │
                    ▼  shot rows (JSON)
════════════════════════════════════════════════════════════════════
 4. REVIEW SHOT LIST
════════════════════════════════════════════════════════════════════
  UI      components/wizard/Step4ShortlistTable.tsx
  uses    lib/shortlistFilters.ts      classifyBucket()   (filter chips)
                    │
                    ▼  POST /api/shotlist/export  (rows + mode)
════════════════════════════════════════════════════════════════════
 EXPORT
════════════════════════════════════════════════════════════════════
  UI      components/wizard/Step5Download.tsx
  calls   lib/pimApi.ts                exportShotlist()
  route   app/api/shotlist/export/route.ts
  uses    lib/excelUtils.ts            rowsToXlsxBytes()   — rebuilds the
                                        production .xlsx schema
                    │
                    ▼  streams the file back
════════════════════════════════════════════════════════════════════
 5. DOWNLOAD  —  browser saves the .xlsx
════════════════════════════════════════════════════════════════════
```

1. **Upload** — Step 1 posts the file to `POST /api/shotlist/detect`, which parses it and returns the series number and category, detected purely from the item number's letter prefix.
2. **Pick mode** — Step 2 is client-only; no API call. The user picks NMI, AGR, or SWEEP PKG.
3. **Confirm & generate** — Step 3 posts the series number, mode, PIM file (and package file, if SWEEP PKG) to `POST /api/shotlist/parse-pim`. The route re-detects the category, looks it up in its `ENGINES` registry (table above), and calls the generator registered for the chosen mode.
4. **Review** — Step 4 renders the returned rows, filterable and searchable.
5. **Download** — Step 5 posts the current rows to `POST /api/shotlist/export`, which rebuilds the production `.xlsx` schema and streams it back for download.

## Recommended startup flow

1. `cd frontend`
2. `npm install`
3. `npm run dev`
4. Open `http://localhost:3000` in the browser.

Run `npm run check` after touching anything under `lib/` — it confirms the
shot output for all 43 sample PIMs is byte-for-byte unchanged.

Or use the batch script `start-dev.bat` from the project root to start the dev server and open the browser automatically.
