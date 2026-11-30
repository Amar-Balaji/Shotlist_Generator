import { NextRequest, NextResponse } from "next/server";
import * as engine from "../../../../lib/shotEngine";
import type { ParsedPIM, PimRow, Shot } from "../../../../lib/shotEngine";
import * as diningEngine from "../../../../lib/shotEngineDining";
import * as ebEngine from "../../../../lib/shotEngineEB";
import * as tableEngine from "../../../../lib/shotEngineTable";
import * as homeOfficeEngine from "../../../../lib/shotEngineHomeOffice";
import * as entertainmentEngine from "../../../../lib/shotEngineEntertainment";
import * as upholsteryEngine from "../../../../lib/shotEngineUpholstery";
import { parsePimWorkbook, categorizeItemNumber } from "../../../../lib/excelUtils";
import { SUPPORTED_CATEGORIES, SupportedCategory, isSupportedCategory } from "../../../../lib/types";

export const runtime = "nodejs";

type Mode = "NMI" | "AGR" | "SW";
const PROJECT_MODES = new Set<string>(["NMI", "AGR", "SW"]);

// A generator for one (category, mode) pair. SW generators additionally get
// the parsed package sheet and the raw PIM rows, which some of them need for
// description lookups.
type Generate = (P: ParsedPIM, pkgRows: PimRow[], pimRows: PimRow[]) => Shot[];

interface CategoryEngine {
  // Extra up-front check beyond the item-number prefix; returns an error
  // message to reject with, or null to proceed.
  guard?: (pimRows: PimRow[]) => string | null;
  modes: Partial<Record<Mode, Generate>>;
}

const ENGINES: Record<SupportedCategory, CategoryEngine> = {
  Bedroom: {
    // The prefix says Bedroom, but the sheet's own product column gets the
    // final say — a mislabeled export shouldn't run Bedroom rules silently.
    guard: (pimRows) => {
      const detected = engine.detectProduct(pimRows);
      if (detected.category === "bedroom") return null;
      const name = detected.category.charAt(0).toUpperCase() + detected.category.slice(1);
      return `This PIM export looks like ${name} (${detected.reason}) — Bedroom rules only for now.`;
    },
    modes: {
      NMI: (P) => engine.genNmi(P),
      AGR: (P) => engine.genAgr(P),
      SW: (P, pkgRows) => {
        const [shots, unresolved] = engine.genSw(P, engine.parsePackages(pkgRows));
        if (unresolved.length) {
          throw new Error(`Could not expand: ${unresolved.join(", ")} — check the PIM.`);
        }
        return shots;
      },
    },
  },
  "Dining Room": {
    modes: {
      NMI: (P) => diningEngine.genDiningNmi(P),
      AGR: (P) => diningEngine.genDiningAgr(P),
      SW: (P, pkgRows) => diningEngine.genDiningPackageCombos(P, diningEngine.parseDiningPackages(pkgRows)),
    },
  },
  "EB Bedroom": {
    modes: {
      NMI: (P) => ebEngine.genEbNmi(P),
      AGR: (P) => ebEngine.genEbAgr(P),
    },
  },
  "Occasional Table": {
    modes: {
      NMI: (P) => tableEngine.genTableNmi(P),
      AGR: (P) => tableEngine.genTableAgr(P),
      SW: (P, pkgRows, pimRows) => tableEngine.genTableSw(P, tableEngine.parseTablePackages(pkgRows), pimRows),
    },
  },
  "Home Office": {
    modes: {
      NMI: (P) => homeOfficeEngine.genHomeOfficeNmi(P),
      AGR: (P) => homeOfficeEngine.genHomeOfficeAgr(P),
    },
  },
  "Entertainment/TV Stand": {
    modes: {
      NMI: (P) => entertainmentEngine.genEntertainmentNmi(P),
    },
  },
  Upholstery: {
    modes: {
      NMI: (P) => upholsteryEngine.genUpholsteryNmi(P),
      AGR: (P) => upholsteryEngine.genUpholsteryAgr(P),
      SW: (P, pkgRows) => upholsteryEngine.genUpholsterySw(P, engine.parsePackages(pkgRows)),
    },
  },
};

// Wizard-facing names for the modes, used only in the "not supported" message.
const MODE_LABELS: Record<Mode, string> = { NMI: "NMI", AGR: "AGR", SW: "SWEEP PKG" };

// Flattens an engine shot into the frontend's ShortlistRow shape.
function rowFromShot(mode: string, shot: Shot) {
  const row: Record<string, unknown> = {
    fileName: shot.fileName,
    series: shot.series,
    itemRef: shot.kitInfo ?? "",
    status: true,
    assetCategory: shot.assetType,
  };
  if (mode === "AGR") {
    row.imageTeam = shot.imageTeam ?? "";
    row.total = shot.total ?? 1;
  } else {
    row.streamline = shot.streamline ?? "";
  }
  return row;
}

/**
 * Parses an uploaded PIM export (plus, for SWEEP PKG mode, a package list)
 * and returns one row per generated shot, per the shot-code rules of
 * whichever product category the series belongs to.
 */
export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const project = String(formData.get("project") ?? "NMI").trim().toUpperCase();
  const seriesNo = String(formData.get("series_no") ?? "");
  const file = formData.get("file");
  const packageFile = formData.get("package_file");

  if (!PROJECT_MODES.has(project)) {
    return NextResponse.json({ detail: `Unknown project type: ${project}` }, { status: 400 });
  }
  if (!seriesNo.trim()) {
    return NextResponse.json({ detail: "Series No is required." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ detail: "A file is required." }, { status: 400 });
  }

  const mode = project as Mode;
  const category = categorizeItemNumber(seriesNo);
  if (!isSupportedCategory(category)) {
    return NextResponse.json(
      {
        detail: `Only ${SUPPORTED_CATEGORIES.join(", ")} series are supported right now (detected: ${category}).`,
      },
      { status: 400 }
    );
  }

  const { guard, modes } = ENGINES[category];
  const generate = modes[mode];
  if (!generate) {
    const supported = (Object.keys(modes) as Mode[]).map((m) => MODE_LABELS[m]).join(" and ");
    return NextResponse.json(
      {
        detail: `${category} only supports ${supported} ${
          Object.keys(modes).length > 1 ? "modes" : "mode"
        } right now (detected project: ${MODE_LABELS[mode]}).`,
      },
      { status: 400 }
    );
  }
  if (mode === "SW" && !(packageFile instanceof File)) {
    return NextResponse.json(
      { detail: "SWEEP PKG mode needs a package list file as well as the series PIM." },
      { status: 400 }
    );
  }

  // Everything below reports the same way: any failure is a bad upload (400)
  // with the message the parser or engine produced.
  try {
    const pimRows = await parsePimWorkbook(Buffer.from(await file.arrayBuffer()));

    const guardError = guard?.(pimRows);
    if (guardError) return NextResponse.json({ detail: guardError }, { status: 400 });

    const pkgRows =
      mode === "SW" && packageFile instanceof File
        ? await parsePimWorkbook(Buffer.from(await packageFile.arrayBuffer()))
        : [];

    const P = engine.parsePim(pimRows);
    const shots = generate(P, pkgRows, pimRows);

    return NextResponse.json({
      seriesNo: P.series || seriesNo.trim().toUpperCase(),
      category,
      project,
      excluded: P.excluded,
      ignored: P.ignored,
      packages: engine.countPackageIds(pkgRows),
      rows: shots.map((s) => rowFromShot(project, s)),
      excludedItems: P.excludedItems,
    });
  } catch (exc) {
    return NextResponse.json({ detail: (exc as Error).message }, { status: 400 });
  }
}
