export type RequestCategory = "NMI" | "AGR" | "SWEEP PKG" | "CUSTOM";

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
// truth: the upload step, the detect route, and the parse route all read it,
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

export interface ShortlistRow {
  fileName: string;
  series: string;
  itemRef: string; // blank for a plain Item; "{KitNo} ({ItemComponentQuantity})" for a Kit, or the Package ID for SW
  status: boolean;
  assetCategory: AssetCategory;
  streamline?: string; // NMI / SW Package rows
  imageTeam?: string; // AGR rows: AI, CGI, or POST
  total?: number; // AGR rows: total # of images
}

// Backend engine project codes, keyed by the wizard's RequestCategory.
// "CUSTOM" has no engine implementation yet.
export type EngineProject = "NMI" | "AGR" | "SW";

export function toEngineProject(category: RequestCategory): EngineProject | null {
  if (category === "NMI") return "NMI";
  if (category === "AGR") return "AGR";
  if (category === "SWEEP PKG") return "SW";
  return null;
}
