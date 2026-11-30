import { NextRequest, NextResponse } from "next/server";
import * as engine from "../../../../lib/shotEngine";
import { parsePimWorkbook, categorizeItemNumber } from "../../../../lib/excelUtils";
import { isSupportedCategory } from "../../../../lib/types";

export const runtime = "nodejs";

/**
 * Reads an uploaded PIM export and returns its series number and product
 * category, straight off the file — no manual typing needed.
 */
export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ detail: "A file is required." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let pimRows;
  try {
    pimRows = await parsePimWorkbook(buffer);
  } catch (exc) {
    return NextResponse.json({ detail: (exc as Error).message }, { status: 400 });
  }

  if (!pimRows.length) {
    return NextResponse.json({ detail: "No item rows found in this file." }, { status: 400 });
  }

  const P = engine.parsePim(pimRows);
  if (!P.series) {
    return NextResponse.json(
      { detail: "Couldn't detect a series number from this file's Item Numbers." },
      { status: 400 }
    );
  }

  const category = categorizeItemNumber(P.series);
  return NextResponse.json({
    series: P.series,
    category,
    supported: isSupportedCategory(category),
  });
}
