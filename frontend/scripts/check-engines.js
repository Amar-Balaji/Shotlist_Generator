/**
 * Golden-output check for the shot engines.
 *
 * Runs every engine over every sample PIM in ../Datas/ and compares a hash of
 * the generated shot list against golden.json. Any change to a generated
 * filename, kit-info string, asset type, streamline project, image team, or
 * row count fails the check.
 *
 *   node scripts/check-engines.js            # verify
 *   node scripts/check-engines.js --update   # re-record after an intended change
 *
 * The sample PIMs are local reference data (Datas/ is gitignored), so this
 * skips cleanly on a machine that doesn't have them.
 */

const { createHash } = require("crypto");
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DATA_DIR = path.join(ROOT, "..", "Datas");
const GOLDEN = path.join(__dirname, "golden.json");
const BUILD = path.join(ROOT, "node_modules", ".enginecheck");

// Sample-data folders to sweep, in a fixed order so the report is stable.
const SAMPLE_DIRS = [
  "Bedroom PIMS",
  "Bedroom PKG PIMS",
  "Dinning PIMS",
  "Dinning PKGs",
  "Entertainment",
  "Home Office",
  "Tables PIMS",
  "Upholstery pims",
];

function compileLib() {
  fs.rmSync(BUILD, { recursive: true, force: true });
  // Run tsc's own entry point with this node, not `npx` — spawning a .cmd
  // shim needs a shell on Windows and Node 24 refuses it.
  execFileSync(
    process.execPath,
    [path.join(ROOT, "node_modules", "typescript", "bin", "tsc"),
     "lib/shotEngine.ts", "lib/shotEngineDining.ts", "lib/shotEngineEB.ts",
     "lib/shotEngineTable.ts", "lib/shotEngineHomeOffice.ts", "lib/shotEngineEntertainment.ts", "lib/shotEngineUpholstery.ts",
     "lib/excelUtils.ts", "--outDir", BUILD, "--module", "commonjs", "--target", "es2020",
     "--moduleResolution", "node", "--esModuleInterop", "--skipLibCheck"],
    { cwd: ROOT, stdio: "inherit" }
  );
}

async function capture() {
  const excel = require(path.join(BUILD, "excelUtils.js"));
  const engines = {
    nmi: [require(path.join(BUILD, "shotEngine.js")), "genNmi"],
    agr: [require(path.join(BUILD, "shotEngine.js")), "genAgr"],
    diningNmi: [require(path.join(BUILD, "shotEngineDining.js")), "genDiningNmi"],
    diningAgr: [require(path.join(BUILD, "shotEngineDining.js")), "genDiningAgr"],
    ebNmi: [require(path.join(BUILD, "shotEngineEB.js")), "genEbNmi"],
    ebAgr: [require(path.join(BUILD, "shotEngineEB.js")), "genEbAgr"],
    tableNmi: [require(path.join(BUILD, "shotEngineTable.js")), "genTableNmi"],
    tableAgr: [require(path.join(BUILD, "shotEngineTable.js")), "genTableAgr"],
    hoNmi: [require(path.join(BUILD, "shotEngineHomeOffice.js")), "genHomeOfficeNmi"],
    hoAgr: [require(path.join(BUILD, "shotEngineHomeOffice.js")), "genHomeOfficeAgr"],
    entNmi: [require(path.join(BUILD, "shotEngineEntertainment.js")), "genEntertainmentNmi"],
    uphNmi: [require(path.join(BUILD, "shotEngineUpholstery.js")), "genUpholsteryNmi"],
    uphAgr: [require(path.join(BUILD, "shotEngineUpholstery.js")), "genUpholsteryAgr"],
  };
  const core = require(path.join(BUILD, "shotEngine.js"));

  const out = {};
  for (const dir of SAMPLE_DIRS) {
    const full = path.join(DATA_DIR, dir);
    if (!fs.existsSync(full)) continue;
    // "~$…" files are Excel's lock files for a workbook someone has open.
    const samples = fs.readdirSync(full).filter((x) => x.endsWith(".xlsx") && !x.startsWith("~$"));
    for (const f of samples.sort()) {
      const key = `${dir}/${f}`;
      let rows;
      try {
        rows = await excel.parsePimWorkbook(fs.readFileSync(path.join(full, f)));
      } catch (e) {
        out[key] = { error: e.message };
        continue;
      }
      const P = core.parsePim(rows);
      const rec = {
        series: P.series,
        category: excel.categorizeItemNumber(P.series),
        excluded: P.excluded,
        ignored: P.ignored,
        detect: JSON.stringify(core.detectProduct(rows)),
      };
      for (const [name, [mod, fn]] of Object.entries(engines)) {
        let shots;
        try {
          shots = mod[fn](P);
        } catch (e) {
          rec[name] = { error: e.message };
          continue;
        }
        const text = shots
          .map((s) => [s.fileName, s.kitInfo, s.assetType, s.streamline ?? "", s.imageTeam ?? "", s.total ?? ""].join("|"))
          .join("\n");
        rec[name] = { n: shots.length, sha: createHash("sha256").update(text).digest("hex").slice(0, 16) };
      }
      out[key] = rec;
    }
  }

  // SW package modes need a second sheet, so they get explicit pairings
  // rather than the sweep above.
  const dining = require(path.join(BUILD, "shotEngineDining.js"));
  const table = require(path.join(BUILD, "shotEngineTable.js"));
  const uph = require(path.join(BUILD, "shotEngineUpholstery.js"));
  const SW_PAIRS = [
    ["Bedroom PIMS/B1010-PIM 1 (1).xlsx", "Bedroom PKG PIMS/B1010-PKG-PIM.xlsx",
      (P, pkgRows) => core.genSw(P, core.parsePackages(pkgRows))[0]],
    ["Dinning PIMS/D954-PIM.xlsx", "Dinning PKGs/Dining_Packages_List.xlsx",
      (P, pkgRows) => dining.genDiningPackageCombos(P, dining.parseDiningPackages(pkgRows))],
    ["Tables PIMS/T671.xlsx", "Tables PIMS/T671.xlsx",
      (P, pkgRows, pimRows) => table.genTableSw(P, table.parseTablePackages(pkgRows), pimRows)],
    ["Upholstery pims/27705-PIM.xlsx", "Upholstery pims/27705-PKG.xlsx",
      (P, pkgRows) => uph.genUpholsterySw(P, core.parsePackages(pkgRows))],
    ["Upholstery pims/29204-PIM.xlsx", "Upholstery pims/29204-PKG.xlsx",
      (P, pkgRows) => uph.genUpholsterySw(P, core.parsePackages(pkgRows))],
  ];
  for (const [pimFile, pkgFile, generate] of SW_PAIRS) {
    const pimPath = path.join(DATA_DIR, pimFile);
    const pkgPath = path.join(DATA_DIR, pkgFile);
    if (!fs.existsSync(pimPath) || !fs.existsSync(pkgPath)) continue;
    const key = `SW: ${pimFile} + ${pkgFile}`;
    try {
      const pimRows = await excel.parsePimWorkbook(fs.readFileSync(pimPath));
      const pkgRows = await excel.parsePimWorkbook(fs.readFileSync(pkgPath));
      const shots = generate(core.parsePim(pimRows), pkgRows, pimRows);
      const text = shots.map((s) => [s.fileName, s.kitInfo, s.assetType, s.streamline ?? ""].join("|")).join("\n");
      out[key] = { sw: { n: shots.length, sha: createHash("sha256").update(text).digest("hex").slice(0, 16) } };
    } catch (e) {
      out[key] = { sw: { error: e.message } };
    }
  }
  return out;
}

async function main() {
  if (!fs.existsSync(DATA_DIR)) {
    console.log("skip: no Datas/ folder (local reference PIMs not present)");
    return;
  }
  compileLib();
  const actual = await capture();
  const fileCount = Object.keys(actual).length;
  if (fileCount === 0) {
    console.log("skip: Datas/ has no sample .xlsx files");
    return;
  }

  if (process.argv.includes("--update")) {
    fs.writeFileSync(GOLDEN, JSON.stringify(actual, null, 1) + "\n");
    console.log(`recorded golden for ${fileCount} sample files`);
    return;
  }

  if (!fs.existsSync(GOLDEN)) {
    throw new Error("golden.json missing — run: node scripts/check-engines.js --update");
  }
  const expected = JSON.parse(fs.readFileSync(GOLDEN, "utf8"));

  const failures = [];
  for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    const e = expected[key];
    const a = actual[key];
    if (!e) { failures.push(`${key}: new sample file, not in golden`); continue; }
    if (!a) { failures.push(`${key}: sample file missing`); continue; }
    for (const field of new Set([...Object.keys(e), ...Object.keys(a)])) {
      const ev = JSON.stringify(e[field]);
      const av = JSON.stringify(a[field]);
      if (ev !== av) failures.push(`${key} [${field}]: expected ${ev}, got ${av}`);
    }
  }

  if (failures.length) {
    console.error(`FAIL — ${failures.length} difference(s) across ${fileCount} sample files:\n`);
    for (const f of failures.slice(0, 40)) console.error("  " + f);
    if (failures.length > 40) console.error(`  ...and ${failures.length - 40} more`);
    console.error("\nIf the change was intended: node scripts/check-engines.js --update");
    process.exit(1);
  }
  console.log(`OK — ${fileCount} sample files, all engine output unchanged`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
