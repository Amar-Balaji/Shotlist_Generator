/**
 * Occasional Table shot-list engine (T-series: coffee tables, end tables,
 * consoles, sofa/chairside tables, etc). Every PIM row observed for this
 * category so far is a standalone Item — no Kits/Components — so this
 * engine is a flat per-item generator: every item gets the 4-angle
 * sweep set (HEAD-ON, SIDE, ANGLE, TOP) plus a base lifestyle shot and a
 * DETAIL shot — plus one combined room-scene sweep when a series has more
 * than one item. An item whose description mentions "storage" gets one
 * extra ANGLE-OPEN in the sweep and one extra DETAIL-OPEN lifestyle shot.
 *
 * Fully separate from shotEngine.ts / shotEngineDining.ts / shotEngineEB.ts
 * — only imports the fully generic, series-agnostic helpers.
 */

import { suffix, pick, parseMembers, suffixSortKey, SWEEP, LIFESTYLE, SW_PACKAGE } from "./shotEngine";
import type { Shot, ParsedPIM, PimRow } from "./shotEngine";

const FULL_TABLE_SET = ["HEAD-ON", "SIDE", "ANGLE", "TOP"];

function isCoffeeTableDesc(d: string): boolean {
  return /coffee table/i.test(d || "");
}

// An item whose description calls out storage (e.g. a storage coffee
// table/console) gets one extra OPEN shot in both the 2D sweep and the
// lifestyle set — no other shots change.
function isStorageDesc(d: string): boolean {
  return /storage/i.test(d || "");
}

// A "Set of 3" item (one PIM row standing in for a whole nesting/stacking
// table set) gets its detail shot split into the two distinct piece types
// in the set — center table and end table — instead of one generic DETAIL.
function isSetOfThreeDesc(d: string): boolean {
  return /set of 3/i.test(d || "");
}

// Any "Set of N" item (nesting/stacking nested-table sets in general, not
// just Set of 3) — used to order SW-package combo members last, verified
// against the T671 package combo (Nesting Coffee Table (Set of 2) ends up
// last in the filename even though it's listed first in the package's own
// component string).
function isSetDesc(d: string): boolean {
  return /set of \d+/i.test(d || "");
}

// Combo-shot member ordering: coffee tables first (they anchor the room
// scene), then everything else, each group sorted by ascending numeric
// suffix. Matches the one combo row seen in the ground-truth data
// (T954-8-2-10-HEAD-ON-SW, from Coffee Table T954-8, End Table T954-2,
// Console T954-10).
export function genTableNmi(P: ParsedPIM): Shot[] {
  const series = P.series;
  const shots: Shot[] = [];
  const month = `Month_${series}`;

  function push(fileName: string, kitInfo: string, streamline: string, assetType: string) {
    shots.push({
      fileName,
      series,
      kitInfo,
      assetType,
      streamline,
    });
  }

  const items = Object.entries(P.items);

  for (const [num, it] of items) {
    const base = `${series}-${suffix(series, num)}`;
    const storage = isStorageDesc(it.desc);
    const sweepSet = storage ? [...FULL_TABLE_SET, "ANGLE-OPEN"] : FULL_TABLE_SET;
    for (const sh of sweepSet) push(`${base}-${sh}-SW`, "", base, SWEEP);
    push(base, "", month, LIFESTYLE);
    if (isSetOfThreeDesc(it.desc)) {
      push(`${base}-CT-DETAIL`, "", month, LIFESTYLE);
      push(`${base}-ET-DETAIL`, "", month, LIFESTYLE);
    } else {
      push(`${base}-DETAIL`, "", month, LIFESTYLE);
    }
    if (storage) push(`${base}-DETAIL-OPEN`, "", month, LIFESTYLE);
  }

  // Combined room-scene shot: only generated when the series actually has
  // more than one sellable item to combine.
  if (items.length > 1) {
    const bySuffix = (a: string, b: string) => suffixSortKey(a) - suffixSortKey(b) || a.localeCompare(b);
    const coffeeSuf = items
      .filter(([, it]) => isCoffeeTableDesc(it.desc))
      .map(([num]) => suffix(series, num))
      .sort(bySuffix);
    const restSuf = items
      .filter(([, it]) => !isCoffeeTableDesc(it.desc))
      .map(([num]) => suffix(series, num))
      .sort(bySuffix);
    const combo = `${series}-${[...coffeeSuf, ...restSuf].join("-")}`;
    push(`${combo}-HEAD-ON-SW`, "", "", SWEEP);
  }

  return shots;
}

// ============================================================
// AGR GENERATION
//
// For a "Set of 3" item, AGR breaks the single SKU into its two distinct
// physical pieces — Coffee Table and End Table — each getting its own
// ANGLE/HEAD-ON/SIDE/TOP/DIM block, plus one "full sku" lifestyle shot and
// one "full sku" DIM covering all three pieces together. Verified against
// the T402-13 ground truth. Regular (non-Set-of-3) items get the same
// per-piece block directly off the item's own base name, with no CT-/END-
// prefix and no separate full-sku pair — inferred by analogy, not yet
// checked against a real single-piece AGR example.
// ============================================================

const AGR_PIECE_SET = ["ANGLE-SW", "HEAD-ON-SW", "SIDE-SW", "TOP-SW", "DIM"];

export function genTableAgr(P: ParsedPIM): Shot[] {
  const series = P.series;
  const shots: Shot[] = [];

  function teamOf(fn: string): string {
    if (fn.endsWith("-DIM-AGR")) return "POST";
    if (fn.endsWith("-SW-AGR")) return "CGI";
    return "AI";
  }

  function assetOf(fn: string): string {
    return fn.endsWith("-SW-AGR") || fn.endsWith("-DIM-AGR") ? SWEEP : LIFESTYLE;
  }

  function push(fileName: string, kitInfo: string) {
    shots.push({
      fileName,
      series,
      kitInfo,
      total: 1,
      imageTeam: teamOf(fileName),
      assetType: assetOf(fileName),
    });
  }

  function pieceBlock(base: string, prefix: string, info: string) {
    for (const sh of AGR_PIECE_SET) {
      push(sh === "DIM" ? `${base}-${prefix}DIM-AGR` : `${base}-${prefix}${sh}-AGR`, info);
    }
  }

  for (const [num, it] of Object.entries(P.items)) {
    const base = `${series}-${suffix(series, num)}`;
    if (isSetOfThreeDesc(it.desc)) {
      push(`${base}-AGR`, "(Full Sku all tables)");
      push(`${base}-DIM-AGR`, "(Full Sku all tables)");
      pieceBlock(base, "CT-", "Coffee Table Only");
      pieceBlock(base, "END-", "End Table Only");
    } else {
      push(`${base}-AGR`, "");
      pieceBlock(base, "", "");
    }
  }

  return shots;
}

// ============================================================
// SW PACKAGE GENERATION
//
// Reads a cross-series package sheet (Package ID / Item Status / Market /
// Division / Series / Type / Item Component Qty — the same shape as the
// Bedroom/Dining package lists, but with full-word statuses "New"/"Current"
// instead of single-letter N/C codes) and, for the packages belonging to
// the series currently being processed, emits one combined -SW row per
// package. Member order in the filename is kept exactly as listed in the
// package's own Item Component Qty string (verified against the T623
// example: "T623-8,1;T623-6,2" -> "T623-8-6(2)-SW"). Note: the T671 ground
// truth ("T671-22,1;T671-6,2" -> "T671-6(2)-22-SW") reverses that order
// instead — there may be a role-based rule (e.g. plain table before a
// "Set of N" item) this doesn't capture; flagged for follow-up.
// ============================================================

export interface TablePackage {
  id: string;
  series: string;
  members: { sku: string; qty: number }[];
  raw: string;
}

const PKG_COL = {
  id: ["Package ID", "PackageID", "PackageId", "PKGID"],
  status: ["Item Status", "ItemStatus", "Status"],
  series: ["Series", "ItemSeriesNumber", "ItemSeries"],
  type: ["Type"],
  comp: ["Item Component Qty", "ItemComponentQuantity", "Item Component Quantity", "PackageItemQuantity"],
};

// parsePim()'s P.all is filtered by ItemStatus (N/C only), so it won't have
// an entry for a discontinued item (status "D") even though that item's
// description is still needed to order SW-package combos correctly (e.g.
// T671's items carry status "D" but its packages still exist in production
// ground truth). This reads descriptions straight off the raw PIM rows,
// independent of that status filter, for that one lookup only — it doesn't
// change which items genTableNmi/genTableAgr generate shots for.
function rawDescLookup(rows: PimRow[]): (sku: string) => string {
  const map: Record<string, string> = {};
  for (const r of rows) {
    const num = String(pick(r, ["ItemNumber", "Item Number", "SKU", "ItemNo"])).trim();
    if (num) {
      map[num] = String(
        pick(r, ["ItemConsumerDescription_en", "ItemConsumerDescription", "Consumer Description", "Description"])
      ).trim();
    }
  }
  return (sku: string) => map[sku] ?? "";
}

export function parseTablePackages(rows: PimRow[]): TablePackage[] {
  const pkgs: TablePackage[] = [];
  for (const r of rows) {
    const id = String(pick(r, PKG_COL.id)).trim();
    if (!id) continue;
    const type_ = String(pick(r, PKG_COL.type)).trim();
    if (/roombundle|re-?work|bundle/i.test(type_)) continue;
    const status = String(pick(r, PKG_COL.status)).trim();
    if (status && !/^(new|current)$/i.test(status)) continue;
    const series = String(pick(r, PKG_COL.series)).trim();
    const raw = String(pick(r, PKG_COL.comp)).trim();
    const members = parseMembers(raw);
    if (!members.length) continue;
    pkgs.push({ id, series, members, raw });
  }
  return pkgs;
}

export function genTableSw(P: ParsedPIM, pkgs: TablePackage[], pimRows: PimRow[]): Shot[] {
  const series = P.series;
  const shots: Shot[] = [];
  const descLookup = rawDescLookup(pimRows);

  for (const pkg of pkgs) {
    if (pkg.series.trim().toUpperCase() !== series.toUpperCase()) continue;
    const plain = pkg.members.filter((m) => !isSetDesc(descLookup(m.sku)));
    const sets = pkg.members.filter((m) => isSetDesc(descLookup(m.sku)));
    const tokens = [...plain, ...sets].map((m) => {
      const suf = suffix(series, m.sku);
      return m.qty > 1 ? `${suf}(${m.qty})` : suf;
    });
    shots.push({
      fileName: `${series}-${tokens.join("-")}-SW`,
      series,
      kitInfo: `KEEP HANNAH SW Images ${pkg.id} (${pkg.raw})`,
      assetType: SW_PACKAGE,
      streamline: "",
    });
  }

  return shots;
}
