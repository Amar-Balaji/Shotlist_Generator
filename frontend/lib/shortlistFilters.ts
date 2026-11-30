import { ShortlistRow } from "./types";

export type ShortlistBucket = "Sweeps" | "Lifestyle" | "Packages";

/** Buckets a row for the filter chips, straight off its assetCategory. */
export function classifyBucket(row: ShortlistRow): ShortlistBucket {
  if (row.assetCategory === "2D Sweep") return "Sweeps";
  if (row.assetCategory === "SW Package") return "Packages";
  return "Lifestyle";
}
