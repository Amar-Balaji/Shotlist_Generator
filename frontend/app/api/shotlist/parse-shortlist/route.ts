import { NextRequest, NextResponse } from "next/server";
import * as engine from "../../../../lib/shotEngine";
import { parsePimWorkbook, categorizeItemNumber } from "../../../../lib/excelUtils";
import { genShortlist } from "../../../../lib/shotEngineShortlist";
import { isSupportedCategory, ShortlistRow } from "../../../../lib/types";

export const runtime = "nodejs";

const NUMBER_COLS = ["ItemNumber", "Item Number", "SKU", "ItemNo"];
const STATUS_COLS = ["ItemStatus", "Item Status", "Status"];
const STATUS_LABEL: Record<string, string> = { N: "New", C: "Current" };

/**
 * SHORTLIST mode (replaces NMI + AGR): reads the PIM export and returns one
 * row per deliverable, each tagged with its Monday parent (Item / Kit).
 */
export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ detail: "A PIM file is required." }, { status: 400 });
  }
  let pimRows: engine.PimRow[];
  try {
    pimRows = await parsePimWorkbook(Buffer.from(await file.arrayBuffer()));
  } catch (exc) {
    return NextResponse.json({ detail: (exc as Error).message }, { status: 400 });
  }
  if (!pimRows.length) {
    return NextResponse.json({ detail: "No item rows found in this file." }, { status: 400 });
  }

  const P = engine.parsePim(pimRows);
  const seriesNo = String(formData.get("series_no") ?? "").trim().toUpperCase() || P.series;
  const category = categorizeItemNumber(P.series);
  if (!isSupportedCategory(category)) {
    return NextResponse.json({ detail: `${category} isn't supported yet.` }, { status: 400 });
  }

  const statusMap: Record<string, string> = {};
  for (const r of pimRows) {
    const num = String(engine.pick(r, NUMBER_COLS)).trim();
    const st = String(engine.pick(r, STATUS_COLS)).trim().toUpperCase();
    if (num) statusMap[num] = STATUS_LABEL[st] ?? st;
  }

  const shots = genShortlist(P, category, (num) => statusMap[num] ?? "");
  const rows: ShortlistRow[] = shots.map((s) => ({
    fileName: s.fileName,
    series: s.series,
    itemRef: s.kitInfo,
    status: false,
    assetCategory: s.assetType as ShortlistRow["assetCategory"],
    parent: s.parent,
    parentDesc: s.parentDesc,
    parentType: s.parentType,
    components: s.components,
    kitOrder: s.kitOrder,
    pimStatus: s.pimStatus,
  }));

  return NextResponse.json({
    seriesNo,
    category,
    project: "SHORTLIST",
    excluded: P.excluded,
    ignored: P.ignored,
    packages: 0,
    rows,
    excludedItems: P.excludedItems,
  });
}
