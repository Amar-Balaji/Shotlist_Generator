/**
 * Shared column model for the SHORTLIST board — used by BOTH the Step 4
 * Monday-style board (ShortlistBoard.tsx) and the Excel export
 * (mondayExport.ts), so the screen and the file always have the same
 * columns, in the same order, with the same values.
 *
 * "computed" columns come from the PIM / shot list and are read-only.
 * Every other column is editable; edits are stored by header name in
 * ParentMeta.fields (parent rows), ParentMeta.dfp / .ad (the fixed
 * Drop for Post / Art Direction subitems) and ShortlistRow.fields (shots).
 */
import type { ShortlistRow } from "./types";

export type ColKind =
  | "computed"
  | "name"
  | "status"
  | "priority"
  | "person"
  | "date"
  | "number"
  | "text"
  | "link"
  | "progress";

export interface ColDef {
  header: string;
  kind: ColKind;
  width: number; // px on screen
}

// ---- options + Ashley-palette colours (hex, no '#') -------------------------

export const STATUS_OPTIONS = ["New", "In Progress", "Completed", "Stuck", "On Hold"];
export const STATUS_COLORS: Record<string, { bg: string; fg: string }> = {
  New: { bg: "A89E8E", fg: "FFFFFF" },
  "In Progress": { bg: "F4820A", fg: "FFFFFF" },
  Completed: { bg: "3F9142", fg: "FFFFFF" },
  Stuck: { bg: "C73F3F", fg: "FFFFFF" },
  "On Hold": { bg: "6E6659", fg: "FFFFFF" },
};
export const PRIORITY_OPTIONS = ["", "Critical", "High", "Medium", "Low"];
export const PRIORITY_COLORS: Record<string, { bg: string; fg: string }> = {
  "": { bg: "EFE7DA", fg: "6E6659" },
  Critical: { bg: "201C18", fg: "FFFFFF" },
  High: { bg: "C96A08", fg: "FFFFFF" },
  Medium: { bg: "A8560A", fg: "FFFFFF" },
  Low: { bg: "DBD2C2", fg: "201C18" },
};
export const ASSET_COLORS: Record<string, { bg: string; fg: string }> = {
  Deliverable: { bg: "3F9142", fg: "FFFFFF" },
  SW: { bg: "A8560A", fg: "FFFFFF" },
  Lifestyle: { bg: "F4820A", fg: "FFFFFF" },
};

// ---- columns (same order as the Monday board export) ------------------------

export const PARENT_COLS: ColDef[] = [
  { header: "Name", kind: "computed", width: 200 },
  // Kept for Excel layout compatibility only — not shown on the board (Monday
  // does not dump child names on the parent row; children live under expand).
  { header: "Subitems", kind: "computed", width: 220 },
  { header: "PM", kind: "person", width: 140 },
  { header: "Status - NMI", kind: "status", width: 130 },
  { header: "Priority", kind: "priority", width: 110 },
  { header: "NMI Priority", kind: "priority", width: 110 },
  { header: "Subitems Status", kind: "progress", width: 130 },
  { header: "Total Deliverables", kind: "computed", width: 90 },
  { header: "Timeline - Start", kind: "date", width: 135 },
  { header: "Timeline - End", kind: "date", width: 135 },
  { header: "AI", kind: "text", width: 80 },
  { header: "Date Added", kind: "date", width: 135 },
  { header: "Project ID", kind: "text", width: 120 },
  { header: "Ashcomm", kind: "text", width: 110 },
  { header: "Total Deliverables", kind: "computed", width: 90 },
  { header: "SeriesNumber", kind: "computed", width: 110 },
  { header: "Component Quantity", kind: "computed", width: 220 },
  { header: "Assembled Kit Order", kind: "computed", width: 150 },
  { header: "SeriesName", kind: "text", width: 120 },
  { header: "Description", kind: "computed", width: 200 },
  { header: "Item Type", kind: "computed", width: 100 },
  { header: "Drop for Post", kind: "link", width: 110 },
  { header: "Work Type", kind: "text", width: 110 },
  { header: "Content Due Date", kind: "date", width: 135 },
  { header: "ATP Date", kind: "date", width: 135 },
  { header: "Count", kind: "computed", width: 70 },
  { header: "Date Completed", kind: "date", width: 135 },
  { header: "Hero", kind: "text", width: 90 },
  { header: "Category", kind: "computed", width: 170 },
  { header: "PIM Status", kind: "computed", width: 100 },
  { header: "Import/Domestic", kind: "text", width: 120 },
  { header: "Exclusive Comment", kind: "text", width: 160 },
  { header: "Reporting - Completed This Week", kind: "text", width: 150 },
  { header: "Reporting - Completed Today", kind: "text", width: 150 },
  { header: "Item", kind: "computed", width: 120 },
  { header: "link to Subitems of Creative NMI Hub (Intake)", kind: "computed", width: 150 },
  { header: "Creative NMI Hub (Intake)", kind: "computed", width: 150 },
];

/**
 * Parent columns shown on the Step 4 board (Monday-style summary row).
 * Order matches the Monday "NMI 2D Content" parent board. No packed Subitems
 * name list — children only appear under expand. Excel still uses PARENT_COLS.
 */
export const BOARD_PARENT_COLS: ColDef[] = [
  { header: "Name", kind: "computed", width: 180 },
  { header: "PM", kind: "person", width: 150 },
  { header: "Status - NMI", kind: "status", width: 130 },
  { header: "Priority", kind: "priority", width: 110 },
  { header: "NMI Priority", kind: "priority", width: 120 },
  { header: "Subitems Status", kind: "progress", width: 130 },
  { header: "Total Deliverables", kind: "computed", width: 100 },
  { header: "Timeline - Start", kind: "date", width: 135 },
  { header: "Timeline - End", kind: "date", width: 135 },
  { header: "AI", kind: "text", width: 80 },
  { header: "Date Added", kind: "date", width: 120 },
  { header: "Project ID", kind: "text", width: 120 },
  { header: "SeriesNumber", kind: "computed", width: 110 },
  { header: "Description", kind: "computed", width: 180 },
  { header: "Item Type", kind: "computed", width: 100 },
  { header: "Category", kind: "computed", width: 140 },
  { header: "PIM Status", kind: "computed", width: 100 },
];

export const SUB_COLS: ColDef[] = [
  { header: "Name", kind: "name", width: 260 },
  { header: "Assigned To", kind: "person", width: 140 },
  { header: "Status - NMI", kind: "status", width: 130 },
  { header: "Drop for Post", kind: "link", width: 110 },
  { header: "Start Date", kind: "date", width: 135 },
  { header: "Timeline - Start", kind: "date", width: 135 },
  { header: "Timeline - End", kind: "date", width: 135 },
  { header: "Date Completed", kind: "date", width: 135 },
  { header: "Hours", kind: "number", width: 80 },
  { header: "Project ID", kind: "text", width: 120 },
  { header: "Main Asset Type", kind: "computed", width: 120 },
  { header: "Asset Subtype", kind: "computed", width: 110 },
  { header: "SeriesNumber", kind: "computed", width: 110 },
  { header: "Asset Count", kind: "computed", width: 90 },
  { header: "Total Deliverables", kind: "computed", width: 90 },
  { header: "Item", kind: "computed", width: 120 },
  { header: "Ziflow Proofs", kind: "text", width: 120 },
  { header: "Mirror", kind: "text", width: 100 },
  { header: "Proof Status", kind: "text", width: 110 },
  { header: "Proof Version", kind: "text", width: 110 },
  { header: "Proof Stage", kind: "text", width: 110 },
  { header: "Studio Asset Type", kind: "computed", width: 150 },
  { header: "Asset Total", kind: "computed", width: 90 },
  { header: "Priority", kind: "priority", width: 110 },
];

// ---- state shapes -----------------------------------------------------------

export interface ParentMeta {
  fields: Record<string, string>; // parent row edits
  dfp: Record<string, string>; // "Drop for Post" subitem edits
  ad: Record<string, string>; // "Art Direction" subitem edits
}
export function emptyMeta(): ParentMeta {
  return { fields: {}, dfp: {}, ad: {} };
}

export interface ParentGroup {
  parent: string;
  indices: number[]; // positions in the flat rows array
  rows: ShortlistRow[];
}

export function parentOf(r: ShortlistRow): string {
  if (r.parent) return r.parent;
  const ref = (r.itemRef || "").trim().split(/\s+/)[0];
  return ref || r.fileName;
}

/** Groups the flat shot rows by parent, keeping first-appearance order. */
export function groupRows(rows: ShortlistRow[]): ParentGroup[] {
  const map = new Map<string, ParentGroup>();
  rows.forEach((r, i) => {
    const key = parentOf(r);
    if (!map.has(key)) map.set(key, { parent: key, indices: [], rows: [] });
    const g = map.get(key)!;
    g.indices.push(i);
    g.rows.push(r);
  });
  return Array.from(map.values());
}

// ---- computed values --------------------------------------------------------

export interface BoardCtx {
  series: string;
  today: string; // yyyy-mm-dd
  year: number;
}
export function makeCtx(series: string): BoardCtx {
  const now = new Date();
  return { series: (series || "").trim().toUpperCase(), today: now.toISOString().slice(0, 10), year: now.getFullYear() };
}

export function seriesInfo(series: string): { folder: string; category: string } {
  const p = (series || "").trim().toUpperCase()[0] ?? "";
  if (p === "B" || p === "E") return { folder: "B_Bedroom", category: "Bedroom" };
  if (p === "D") return { folder: "D_Dining", category: "DiningRoom" };
  if (p === "T") return { folder: "T_Occasional_Tables", category: "OccasionalTVStandEntertainment" };
  if (p === "W") return { folder: "W_Entertainment", category: "OccasionalTVStandEntertainment" };
  if (p === "H") return { folder: "H_Homeoffice", category: "HomeOffice" };
  return { folder: "U_Upholstery", category: "Upholstery" };
}

export function dropForPostUrl(ctx: BoardCtx, parent: string): string {
  const { folder } = seriesInfo(ctx.series);
  return `https://masterashley.sharepoint.com/sites/cgiteam/Shared Documents/Drop_for_Post/${ctx.year}/${folder}/${ctx.series}/${parent}`;
}

export type SubKind = "dfp" | "ad" | "shot";

export function subValue(
  kind: SubKind,
  header: string,
  g: ParentGroup,
  meta: ParentMeta,
  ctx: BoardCtx,
  row?: ShortlistRow
): string {
  const lifestyle = row?.assetCategory === "2D Lifestyle Shot";
  const series = g.rows[0]?.series || ctx.series;
  switch (header) {
    case "Name":
      return kind === "dfp" ? "Drop for Post" : kind === "ad" ? "Art Direction" : row?.fileName ?? "";
    case "Drop for Post":
      return kind === "dfp" ? dropForPostUrl(ctx, g.parent) : "";
    case "Main Asset Type":
      return kind === "shot" ? "Deliverable" : "";
    case "Asset Subtype":
      return kind === "shot" ? (lifestyle ? "Lifestyle" : "SW") : "";
    case "SeriesNumber":
      return kind === "ad" ? "" : series;
    case "Asset Count":
      return kind === "shot" && lifestyle ? "1" : "";
    case "Total Deliverables":
      return kind === "shot" ? "1" : "0";
    case "Item":
      return kind === "ad" ? "" : g.parent;
    case "Studio Asset Type":
      return kind === "shot" ? (lifestyle ? "2D Lifestyle Image" : "2D SW Image") : "";
    case "Asset Total":
      return "1";
  }
  const store = kind === "dfp" ? meta.dfp : kind === "ad" ? meta.ad : row?.fields ?? {};
  const v = store[header];
  if (v !== undefined) return v;
  if (header === "Status - NMI") return "New";
  return "";
}

export function subStatuses(g: ParentGroup, meta: ParentMeta, ctx: BoardCtx): string[] {
  return [
    subValue("dfp", "Status - NMI", g, meta, ctx),
    subValue("ad", "Status - NMI", g, meta, ctx),
    ...g.rows.map((r) => subValue("shot", "Status - NMI", g, meta, ctx, r)),
  ];
}

export function parentValue(header: string, g: ParentGroup, meta: ParentMeta, ctx: BoardCtx): string {
  const first = g.rows[0];
  switch (header) {
    case "Name":
    case "Item":
    case "Creative NMI Hub (Intake)":
      return g.parent;
    case "Subitems":
      // Excel may still write this column empty; the board never shows it.
      // Monday puts children only under expand — not as a packed parent cell.
      return "";
    case "Subitems Status": {
      const st = subStatuses(g, meta, ctx);
      return `${st.filter((s) => s === "Completed").length}/${st.length}`;
    }
    case "Total Deliverables":
      return String(g.rows.length);
    case "SeriesNumber":
      return first?.series || ctx.series;
    case "Component Quantity":
      return first?.components || "";
    case "Assembled Kit Order":
      return first?.kitOrder || "";
    case "Description":
      return first?.parentDesc || "";
    case "Item Type":
      return first?.parentType || "";
    case "Drop for Post":
      return dropForPostUrl(ctx, g.parent);
    case "Count":
      return "1";
    case "Category":
      return seriesInfo(ctx.series).category;
    case "PIM Status":
      return first?.pimStatus || "";
    case "link to Subitems of Creative NMI Hub (Intake)":
      return "NMI 2D Content";
  }
  const v = meta.fields[header];
  if (v !== undefined) return v;
  if (header === "Status - NMI") return "New";
  if (header === "Date Added") return ctx.today;
  return "";
}
