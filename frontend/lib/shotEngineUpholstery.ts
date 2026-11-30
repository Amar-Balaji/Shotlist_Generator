/**
 * Upholstery shot-list engine (numeric item numbers, no letter prefix —
 * sofas, loveseats, recliners, ottomans, sectional components/kits).
 *
 * Fully separate from shotEngine.ts / shotEngineDining.ts / etc — only
 * imports the fully generic, series-agnostic helpers (suffix, kitInfo,
 * the asset-type constants). No other category's logic is reused or
 * modified.
 *
 * NMI rules:
 * - Items (not Ottoman): 6-angle sweep set + one T*** Lifestyle row.
 * - Ottoman (Item whose description contains "ottoman"): only
 *   ANGLE-SW, HEAD-ON-SW, TOP-SW, plus the same T*** Lifestyle row.
 * - Components: same 6-angle sweep set, no Lifestyle.
 * - Kits (sectional combos): one "-SW" sweep + one T*** Lifestyle row.
 * - Lifestyle filenames end in "-T***": the accent table that stages the
 *   shot isn't known at list time, so the T-series number is left as a
 *   placeholder for whoever fills the sheet in.
 * - Kit member order comes from the PIM's ItemAssembledKitOrder column
 *   ("Sec:55-46-67" -> "55-46-67"), which is not sorted — it's the
 *   physical left-to-right arrangement. Falls back to ascending-sorted
 *   suffixes when a PIM has no such column.
 *
 * AGR (genUpholsteryAgr) is deliberately untouched by the NMI rules above.
 */

import { suffix, kitInfo, SWEEP, LIFESTYLE, SW_PACKAGE } from "./shotEngine";
import type { Shot, ParsedPIM, Member, Package } from "./shotEngine";

const PIECE_ANGLE_SET = ["ANGLE-ALT-SW", "ANGLE-SW", "BACK-SW", "HEAD-ON-SW", "SIDE-ALT-SW", "SIDE-SW"];
const OTTOMAN_SET = ["ANGLE-SW", "HEAD-ON-SW", "TOP-SW"];

// The accent table staging a lifestyle shot isn't chosen at list time, so the
// T-series number is left blank for the sheet's owner to fill in.
const TABLE_PLACEHOLDER = "T***";

function isOttoman(desc: string): boolean {
  return /ottoman/i.test(desc || "");
}

/**
 * Kit member arrangement straight from the PIM's ItemAssembledKitOrder cell:
 * "Sec:55-46-67" -> ["55", "46", "67"]. Returns null when the column is
 * absent or holds nothing usable, so callers fall back to the sorted order.
 */
function assembledKitOrder(raw: string): string[] | null {
  const body = (raw || "").split(":").pop()?.trim() ?? "";
  const parts = body.split("-").map((p) => p.trim()).filter(Boolean);
  return parts.length ? parts : null;
}

function orderedKitSuffixes(series: string, members: Member[]): string[] {
  return members
    .map((m) => ({ suf: suffix(series, m.sku), qty: m.qty }))
    .sort((a, b) => (Number(a.suf) || 0) - (Number(b.suf) || 0))
    .map((m) => (m.qty > 1 ? `${m.suf}(${m.qty})` : m.suf));
}

export function genUpholsteryNmi(P: ParsedPIM): Shot[] {
  const series = P.series;
  const shots: Shot[] = [];
  const month = `Month_${series}`;

  function push(fileName: string, kitInfoStr: string, assetType: string) {
    shots.push({ fileName, series, kitInfo: kitInfoStr || "", assetType, streamline: month });
  }

  // Items — full sweep set (3 angles for an ottoman) + one lifestyle
  for (const [num, it] of Object.entries(P.items)) {
    const base = `${series}-${suffix(series, num)}`;
    for (const sh of isOttoman(it.desc) ? OTTOMAN_SET : PIECE_ANGLE_SET) {
      push(`${base}-${sh}`, "", SWEEP);
    }
    push(`${base}-${TABLE_PLACEHOLDER}`, "", LIFESTYLE);
  }

  // Components — sweep angles only, no lifestyle
  for (const [num] of Object.entries(P.comps)) {
    const base = `${series}-${suffix(series, num)}`;
    for (const sh of PIECE_ANGLE_SET) push(`${base}-${sh}`, "", SWEEP);
  }

  // Kits — one sweep + one lifestyle, named by the assembled arrangement
  for (const [num, kit] of Object.entries(P.kits)) {
    const ordered = assembledKitOrder(kit.kitOrder) ?? orderedKitSuffixes(series, kit.members);
    const base = `${series}-${ordered.join("-")}`;
    const info = kitInfo(num, kit.members);
    push(`${base}-SW`, info, SWEEP);
    push(`${base}-${TABLE_PLACEHOLDER}`, info, LIFESTYLE);
  }

  return shots;
}

/**
 * AGR follows the same block shape as every other engine: a bare "-AGR"
 * Lifestyle row (AI), the sweep set as "-{SHOT}-SW-AGR" (CGI), and a closing
 * "-DIM-AGR" (POST). Team and asset type fall out of the filename ending, so
 * there is no separate rule for them.
 *
 * Differences from NMI, all confirmed against a real 21105 AGR sheet:
 * - No TOP and no -ALT angles anywhere.
 * - Kits drop SIDE; Items keep it.
 * - Components get no AGR rows at all.
 * - Only an Item described exactly "Ottoman" gets SIDE — every qualified
 *   ottoman (Accent, Oversized, Cocktail, ...) is head-on/angle only.
 *
 * Feature-detail shots (ARM-DETAIL, USB-DETAIL, DETAIL) are out of scope
 * per explicit instruction, so nothing here emits them.
 */
const AGR_ITEM_SET = ["ANGLE-SW", "BACK-ANGLE-SW", "HEAD-ON-SW", "SIDE-SW"];
const AGR_OTTOMAN_SET = ["ANGLE-SW", "HEAD-ON-SW", "SIDE-SW"];
const AGR_OTTOMAN_NO_SIDE_SET = ["ANGLE-SW", "HEAD-ON-SW"];
const AGR_KIT_SET = ["ANGLE-SW", "BACK-ANGLE-SW", "HEAD-ON-SW"];

/** A bare "Ottoman" earns a side view; "Accent Ottoman" and friends do not. */
function isBareOttoman(desc: string): boolean {
  return (desc || "").trim().toLowerCase() === "ottoman";
}

function agrItemSet(desc: string): string[] {
  if (!isOttoman(desc)) return AGR_ITEM_SET;
  return isBareOttoman(desc) ? AGR_OTTOMAN_SET : AGR_OTTOMAN_NO_SIDE_SET;
}

export function genUpholsteryAgr(P: ParsedPIM): Shot[] {
  const series = P.series;
  const shots: Shot[] = [];

  function teamOf(fn: string): string {
    if (fn.endsWith("-DIM-AGR")) return "POST";
    if (fn.endsWith("-SW-AGR")) return "CGI";
    return "AI";
  }

  function push(fileName: string, kitInfoStr: string) {
    shots.push({
      fileName,
      series,
      kitInfo: kitInfoStr || "",
      total: 1,
      imageTeam: teamOf(fileName),
      assetType: fileName.endsWith("-AGR") && !fileName.endsWith("-SW-AGR") && !fileName.endsWith("-DIM-AGR")
        ? LIFESTYLE
        : SWEEP,
    });
  }

  function block(base: string, info: string, shotSet: string[]) {
    push(`${base}-AGR`, info);
    for (const sh of shotSet) push(`${base}-${sh}-AGR`, info);
    push(`${base}-DIM-AGR`, info);
  }

  for (const [num, it] of Object.entries(P.items)) {
    block(`${series}-${suffix(series, num)}`, "", agrItemSet(it.desc));
  }

  // Components get no AGR rows — only Items and Kits do.

  for (const [num, kit] of Object.entries(P.kits)) {
    const ordered = assembledKitOrder(kit.kitOrder) ?? orderedKitSuffixes(series, kit.members);
    block(`${series}-${ordered.join("-")}`, kitInfo(num, kit.members), AGR_KIT_SET);
  }

  return shots;
}

/**
 * SWEEP PKG: one row per Package ID, no more. The filename is the package's
 * members in the order PackageItemQuantity lists them — a member that is
 * itself a kit contributes that kit's assembled arrangement rather than being
 * flattened into anonymous components, so PKG024691 holding 27705S3 reads
 * "27705-55-46-67-38-SW".
 *
 * The Kit Components column keeps the package's raw membership, kit ids and
 * all, so the sheet still says which kit went in.
 */
export function genUpholsterySw(P: ParsedPIM, pkgs: Package[]): Shot[] {
  const series = P.series;

  // A plain member is its suffix; qty above 1 is marked inline, matching how
  // kits write repeats.
  function memberToken(m: Member): string {
    const suf = suffix(series, m.sku);
    return m.qty > 1 ? `${suf}(${m.qty})` : suf;
  }

  return pkgs.map((pkg) => {
    const tokens: string[] = [];
    for (const m of pkg.members) {
      const kit = P.kits[m.sku];
      if (kit) {
        tokens.push(...(assembledKitOrder(kit.kitOrder) ?? orderedKitSuffixes(series, kit.members)));
      } else {
        tokens.push(memberToken(m));
      }
    }
    return {
      fileName: `${series}-${tokens.join("-")}-SW`,
      series,
      kitInfo: kitInfo(pkg.id, pkg.members),
      assetType: SW_PACKAGE,
      streamline: `Month_${series}`,
    };
  });
}
