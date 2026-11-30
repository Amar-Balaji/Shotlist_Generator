// NMI and AGR are merged into one "SHORTLIST" project (Monday layout export).
// SWEEP PKG is unchanged. CUSTOM still has no engine.
export type RequestCategory = "SHORTLIST" | "SWEEP PKG" | "CUSTOM";
export type SeriesType =
  | "Home Accent"
  | "Bedroom"
  | "EB Bedroom"
  | "Dining Room"
  | "Home Office"
  | "Lighting"
  | "Mattress/Foundation"
  | "Outdoor"
  | "Top of Bed"
  | "Rug"
  | "Occasional Table"
  | "Upholstery"
  | "Entertainment/TV Stand"
  | "Unknown";
// The product categories with a shot engine behind them. Single source of
// truth: the upload step, the detect route, and the parse routes all read it,
// so wiring up a new category is a one-line change here.
export const SUPPORTED_CATEGORIES = [
  "Bedroom",
  "Dining Room",
  "EB Bedroom",
  "Occasional Table",
  "Home Office",
  "Entertainment/TV Stand",
  "Upholstery",
] as const;
export type SupportedCategory = (typeof SUPPORTED_CATEGORIES)[number];
export function isSupportedCategory(category: string): category is SupportedCategory {
  return (SUPPORTED_CATEGORIES as readonly string[]).includes(category);
}
export type AssetCategory = "2D Sweep" | "2D Lifestyle Shot" | "SW Package";

/** PIM row skipped because ItemStatus wasn't N (New) or C (Current). */
export interface ExcludedItem {
  num: string;
  type: string;
  desc: string;
  status: string;
}

export interface ShortlistRow {
  fileName: string;
  series: string;
  itemRef: string; // blank for a plain Item; "{KitNo} ({ItemComponentQuantity})" for a Kit, or the Package ID for SW
  status: boolean;
  assetCategory: AssetCategory;
  streamline?: string; // SW Package rows
  imageTeam?: string; // legacy AGR rows
  total?: number; // legacy AGR rows
  // --- SHORTLIST (Monday layout) only: the parent Item/Kit this shot belongs to
  parent?: string;
  parentDesc?: string;
  parentType?: string;
  components?: string;
  kitOrder?: string;
  pimStatus?: string;
  fields?: Record<string, string>; // edits made on the board (by column header)
}
// Backend engine project codes, keyed by the wizard's RequestCategory.
// "NMI" / "AGR" stay in the type so the old engines and export still compile,
// but the wizard no longer offers them. "CUSTOM" has no engine yet.
export type EngineProject = "NMI" | "AGR" | "SW" | "SHORTLIST";
export function toEngineProject(category: RequestCategory): EngineProject | null {
  if (category === "SHORTLIST") return "SHORTLIST";
  if (category === "SWEEP PKG") return "SW";
  return null;
}
