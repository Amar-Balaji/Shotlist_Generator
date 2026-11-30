/**
 * Writes the SHORTLIST board to Excel in the Monday "NMI 2D Content" layout:
 *   parent row (Item / Kit)
 *     -> subitem header, Drop for Post, Art Direction, one row per shot
 * Subitems are grouped with Excel's outline (+/-) so each parent expands and
 * collapses like the board. Columns + values come from boardColumns.ts, the
 * same source the Step 4 board uses.
 */
import ExcelJS from "exceljs";
import type { ShortlistRow } from "./types";
import {
  PARENT_COLS,
  SUB_COLS,
  STATUS_COLORS,
  PRIORITY_COLORS,
  ASSET_COLORS,
  ParentMeta,
  emptyMeta,
  groupRows,
  makeCtx,
  parentValue,
  subValue,
  SubKind,
  ColDef,
} from "./boardColumns";

const solid = (hex: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb: `FF${hex}` } });
const thin = { style: "thin" as const, color: { argb: "FFDBD2C2" } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };

function colourFor(def: ColDef, value: string): { bg: string; fg: string } | null {
  if (def.kind === "status") return STATUS_COLORS[value] ?? null;
  if (def.kind === "priority") return value ? PRIORITY_COLORS[value] ?? null : null;
  if (def.header === "Main Asset Type" || def.header === "Asset Subtype") return ASSET_COLORS[value] ?? null;
  return null;
}

function cellValue(def: ColDef, v: string): ExcelJS.CellValue {
  if (!v) return "";
  if (def.kind === "link") return { text: "Drop for Post", hyperlink: encodeURI(v) };
  if (def.kind === "number" || /^(Total Deliverables|Count|Asset Count|Asset Total)$/.test(def.header)) {
    const n = Number(v);
    return Number.isFinite(n) ? n : v;
  }
  if (def.kind === "date" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(`${v}T00:00:00`);
  return v;
}

function styleRow(row: ExcelJS.Row, cols: ColDef[], values: string[], offset: number) {
  cols.forEach((def, i) => {
    const cell = row.getCell(i + 1 + offset);
    cell.border = BORDER;
    cell.alignment = { vertical: "middle", horizontal: i === 0 ? "left" : "center" };
    const c = colourFor(def, values[i]);
    if (c) {
      cell.fill = solid(c.bg);
      cell.font = { color: { argb: `FF${c.fg}` }, bold: true };
    }
    if (def.kind === "link" && values[i]) cell.font = { color: { argb: "FFA8560A" }, underline: true };
    if (def.kind === "date" && values[i]) cell.numFmt = "mmm d, yyyy";
  });
}

export async function rowsToMondayXlsxBytes(
  series: string,
  rows: ShortlistRow[],
  metaMap: Record<string, ParentMeta> = {}
): Promise<Buffer> {
  const ctx = makeCtx(series);
  const groups = groupRows(rows);

  const wb = new ExcelJS.Workbook();
  wb.creator = "Shot-list Generator";
  const ws = wb.addWorksheet("nmi 2d content", {
    properties: { outlineProperties: { summaryBelow: false, summaryRight: false } },
  });

  const title = ws.addRow([`SHORTLIST ${ctx.series}`]);
  title.font = { bold: true, size: 14, color: { argb: "FFC96A08" } };
  const info = ws.addRow([`${groups.length} Items / ${rows.length} Shotlists — generated ${ctx.today}`]);
  info.font = { italic: true, color: { argb: "FF6E6659" } };

  const head = ws.addRow(PARENT_COLS.map((c) => c.header));
  head.height = 22;
  head.eachCell((c: ExcelJS.Cell) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = solid("201C18");
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    c.border = BORDER;
  });

  for (const g of groups) {
    const meta = metaMap[g.parent] ?? emptyMeta();

    // parent row — keep Subitems empty; shots live on their own rows underneath
    const pVals = PARENT_COLS.map((c) =>
      c.header === "Subitems" ? "" : parentValue(c.header, g, meta, ctx)
    );
    const pr = ws.addRow(PARENT_COLS.map((c, i) => cellValue(c, pVals[i])));
    pr.height = 20;
    styleRow(pr, PARENT_COLS, pVals, 0);
    pr.eachCell((c: ExcelJS.Cell) => {
      if (!c.fill || (c.fill as ExcelJS.FillPattern).pattern !== "solid") c.fill = solid("EFE7DA");
    });
    pr.getCell(1).font = { bold: true };

    // subitem header (indented under parent) — visible, not collapsed into one cell
    const sh = ws.addRow(["", ...SUB_COLS.map((c) => c.header)]);
    sh.outlineLevel = 1;
    sh.hidden = false;
    sh.eachCell((c: ExcelJS.Cell, n: number) => {
      if (n === 1) return;
      c.font = { bold: true, color: { argb: "FF201C18" } };
      c.fill = solid("DBD2C2");
      c.alignment = { horizontal: "center", vertical: "middle" };
      c.border = BORDER;
    });

    // one Excel row per subitem: Drop for Post, Art Direction, then each shot
    const subs: { kind: SubKind; row?: ShortlistRow }[] = [
      { kind: "dfp" },
      { kind: "ad" },
      ...g.rows.map((r) => ({ kind: "shot" as SubKind, row: r })),
    ];
    for (const s of subs) {
      const vals = SUB_COLS.map((c) => subValue(s.kind, c.header, g, meta, ctx, s.row));
      const r = ws.addRow(["", ...SUB_COLS.map((c, i) => cellValue(c, vals[i]))]);
      r.outlineLevel = 1;
      r.hidden = false;
      styleRow(r, SUB_COLS, vals, 1);
    }
  }

  PARENT_COLS.forEach((c, i) => {
    const sub = SUB_COLS[i - 1];
    const px = Math.max(c.width, sub ? sub.width : 0);
    ws.getColumn(i + 1).width = Math.round(px / 7);
  });
  ws.getColumn(1).width = 22;
  ws.views = [{ state: "frozen", xSplit: 1, ySplit: 3 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
