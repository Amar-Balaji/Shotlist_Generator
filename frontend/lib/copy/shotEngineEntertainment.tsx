/**
 * Entertainment / TV Stand shot-list engine (W-series: TV stands, TV
 * stands with an integrated electric fireplace, and Piers that combine
 * with a TV stand into "N-Piece Entertainment Center" Kits). Unlike every
 * other category built so far, a standalone Component (the Pier) gets its
 * own full shot block too, not just Items and Kits.
 *
 * Verified against the W2721 example for the structural per-piece and
 * per-kit shot pattern. Explicitly out of scope for this pass, per direct
 * instruction: color-variant rows (e.g. -BLUE/-RED/-WHITE/-DK-BLUE/-GREEN/
 * -PURPLE) and the hand-annotated rows seen in that same ground truth (a
 * "-RAC" suffix carrying a "Will need to combine X and Y" note, and a
 * "Uses model <other kit id>" cross-reference) — neither is derivable from
 * the PIM data itself. The "-LIT" angle variant IS included on TV Stand
 * pieces, per explicit instruction.
 *
 * Fully separate from shotEngine.ts / shotEngineDining.ts / shotEngineEB.ts
 * / shotEngineTable.ts / shotEngineHomeOffice.ts — only imports the fully
 * generic, series-agnostic helpers.
 */

import { suffix, kitInfo, SWEEP, LIFESTYLE } from "./shotEngine";
import type { Shot, ParsedPIM } from "./shotEngine";

const PIER_SET = ["ANGLE", "ANGLE-ALT", "BACK", "HEAD-ON", "SIDE", "SIDE-ALT", "TOP"];
const TV_STAND_SET = ["ANGLE", "ANGLE-ALT", "ANGLE-LIT", "BACK", "HEAD-ON", "SIDE", "SIDE-ALT", "TOP"];
const KIT_SET = ["ANGLE", "ANGLE-ALT", "HEAD-ON"];

type Role = "pier" | "tvstand";

function isTvStandDesc(d: string): boolean {
  return /tv stand/i.test(d || "");
}

function roleOf(desc: string): Role {
  const d = (desc || "").toLowerCase();
  if (/pier/.test(d)) return "pier";
  // TV Stand pieces and any unclassified piece (e.g. the shared W100-XX
  // fireplace-insert component, which has no description row of its own
  // in this PIM) both get the fuller set — unclassified defaulting to
  // "tvstand" here is inferred, not verified.
  return "tvstand";
}

function shotSetFor(role: Role): string[] {
  return role === "pier" ? PIER_SET : TV_STAND_SET;
}

// Kit filename member order: the TV Stand piece goes first, everything
// else (Pier, shared fireplace component) after — verified against all
// three kit examples in the ground truth, which put the TV Stand suffix
// first regardless of the PIM's own raw member-list order.
function orderKitMembers(
  series: string,
  members: { sku: string; qty: number }[],
  descLookup: (sku: string) => string
): string[] {
  const ranked = members.map((m) => ({ ...m, isTvStand: isTvStandDesc(descLookup(m.sku)) }));
  ranked.sort((a, b) => Number(b.isTvStand) - Number(a.isTvStand));
  return ranked.map((m) => {
    const token = suffix(series, m.sku);
    return m.qty > 1 ? `${token}(${m.qty})` : token;
  });
}

export function genEntertainmentNmi(P: ParsedPIM): Shot[] {
  const series = P.series;
  const shots: Shot[] = [];
  const month = `Month_${series}`;
  const descLookup = (sku: string) => (P.all[sku] ?? { desc: "" }).desc;

  function push(fileName: string, kitInfo: string, streamline: string, assetType: string) {
    shots.push({ fileName, series, kitInfo, assetType, streamline });
  }

  // Items and the Pier Component both get their own individual shot block.
  const pieces = [...Object.entries(P.items), ...Object.entries(P.comps)];
  for (const [num, it] of pieces) {
    const base = `${series}-${suffix(series, num)}`;
    for (const sh of shotSetFor(roleOf(it.desc))) push(`${base}-${sh}-SW`, "", base, SWEEP);
    push(base, "", month, LIFESTYLE);
    push(`${base}-DETAIL`, "", month, LIFESTYLE);
  }

  // Kits: TV Stand + Pier(s), or TV Stand + external fireplace component.
  for (const [num, kit] of Object.entries(P.kits)) {
    const ordered = orderKitMembers(series, kit.members, descLookup);
    const base = `${series}-${ordered.join("-")}`;
    const info = kitInfo(num, kit.members);
    for (const sh of KIT_SET) push(`${base}-${sh}-SW`, info, num, SWEEP);
    push(base, info, month, LIFESTYLE);
    push(`${base}-DETAIL`, info, month, LIFESTYLE);
  }

  return shots;
}
