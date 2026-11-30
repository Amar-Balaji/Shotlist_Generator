import { NextRequest, NextResponse } from "next/server";
import type { Shot } from "../../../../lib/shotEngine";
import { rowsToXlsxBytes } from "../../../../lib/excelUtils";
import { rowsToMondayXlsxBytes } from "../../../../lib/mondayExport";
import type { ShortlistRow } from "../../../../lib/types";
import type { ParentMeta } from "../../../../lib/boardColumns";
export const runtime = "nodejs";
const PROJECT_MODES = new Set(["NMI", "AGR", "SW", "SHORTLIST"]);
interface ExportRequest {
  project: string;
  series: string;
  rows: Record<string, unknown>[];
  meta?: Record<string, ParentMeta>; // SHORTLIST board edits, keyed by parent
}
/**
 * Rebuilds the .xlsx from already-generated rows and streams it back.
 * SHORTLIST -> Monday board layout; SW (and legacy NMI/AGR) -> old flat sheet.
 */
export async function POST(req: NextRequest) {
  const payload = (await req.json()) as ExportRequest;
  const project = (payload.project ?? "").trim().toUpperCase();
  if (!PROJECT_MODES.has(project)) {
    return NextResponse.json({ detail: `Unknown project type: ${project}` }, { status: 400 });
  }
  const filename = `${(payload.series.trim().toUpperCase() || "series")}_${project}_ShotList.xlsx`;
  let xlsxBytes: Buffer;
  if (project === "SHORTLIST") {
    xlsxBytes = await rowsToMondayXlsxBytes(
      payload.series,
      payload.rows as unknown as ShortlistRow[],
      payload.meta ?? {}
    );
  } else {
    const shots: Shot[] = payload.rows.map((r) => {
      const shot: Shot = {
        fileName: String(r.fileName ?? ""),
        series: String(r.series ?? payload.series),
        kitInfo: String(r.itemRef ?? ""),
        assetType: String(r.assetCategory ?? ""),
      };
      if (project === "AGR") {
        shot.imageTeam = String(r.imageTeam ?? "");
        shot.total = typeof r.total === "number" ? r.total : 1;
      } else {
        shot.streamline = String(r.streamline ?? "");
      }
      return shot;
    });
    xlsxBytes = await rowsToXlsxBytes(project as "NMI" | "AGR" | "SW", shots);
  }
  return new NextResponse(new Uint8Array(xlsxBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
