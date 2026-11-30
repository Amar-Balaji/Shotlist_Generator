/**
 * Home Office shot-list engine (H-series: desks, desk chairs, bookcases,
 * file cabinets, credenzas, hutches, etc). Every PIM row observed for this
 * category so far is a standalone Item — no Kits/Components — so this is a
 * flat per-item generator (sweep set varies by role) plus a desk+chair
 * core-pair room scene, extended into a full room with any remaining items,
 * with MOOD-A/MOOD-B on whichever combo ends up being the full room.
 *
 * Verified against the H556 example (Desk Chair H556-01A + 56" Desk
 * H556-44 + 76" Bookcase H556-70). Roles beyond chair/desk/bookcase (file
 * cabinet, credenza, hutch, etc.) aren't covered by that example — they
 * fall back to the full 8-shot set, an inferred default, not yet verified.
 *
 * Fully separate from shotEngine.ts / shotEngineDining.ts / shotEngineEB.ts
 * / shotEngineTable.ts — only imports the fully generic, series-agnostic
 * helpers.
 */

import { suffix, suffixSortKey, SWEEP, LIFESTYLE } from "./shotEngine";
import type { Shot, ParsedPIM } from "./shotEngine";

const CHAIR_SET = ["ANGLE", "ANGLE-ALT", "BACK", "HEAD-ON", "SIDE", "SIDE-ALT"];
const DESK_SET = ["ANGLE", "ANGLE-ALT", "ANGLE-OPEN", "BACK", "HEAD-ON", "SIDE", "SIDE-ALT", "TOP"];
const BOOKCASE_SET = ["ANGLE", "ANGLE-ALT", "BACK", "HEAD-ON", "SIDE", "SIDE-ALT", "TOP"];

type Role = "chair" | "desk" | "bookcase" | "other";

function roleOf(desc: string): Role {
  const d = (desc || "").toLowerCase();
  if (/chair/.test(d)) return "chair";
  if (/bookcase/.test(d)) return "bookcase";
  if (/desk/.test(d)) return "desk";
  return "other";
}

// "desk" is verified; "other" (file cabinet, credenza, hutch, etc.) is an
// inferred default — assumed to have functional storage like a desk, same
// full-set fallback used for unclassified Occasional Table items.
function shotSetFor(role: Role): string[] {
  if (role === "chair") return CHAIR_SET;
  if (role === "bookcase") return BOOKCASE_SET;
  return DESK_SET;
}

export function genHomeOfficeNmi(P: ParsedPIM): Shot[] {
  const series = P.series;
  const shots: Shot[] = [];
  const month = `Month_${series}`;

  function push(fileName: string, streamline: string, assetType: string) {
    shots.push({ fileName, series, kitInfo: "", assetType, streamline });
  }

  const items = Object.entries(P.items).map(([num, it]) => ({
    suf: suffix(series, num),
    desc: it.desc,
    role: roleOf(it.desc),
  }));

  for (const it of items) {
    const base = `${series}-${it.suf}`;
    for (const sh of shotSetFor(it.role)) push(`${base}-${sh}-SW`, base, SWEEP);
    push(`${base}-DETAIL`, month, LIFESTYLE);
    push(`${base}-SET`, month, LIFESTYLE);
  }

  // Room scene: the first desk + first chair form the core pair; every
  // other item extends that into the "full room" combo, which is the one
  // that gets MOOD-A/MOOD-B. With no extra items, the core pair itself is
  // the full room and carries the MOOD variants instead.
  const bySuf = (a: { suf: string }, b: { suf: string }) => suffixSortKey(a.suf) - suffixSortKey(b.suf);
  const desks = items.filter((i) => i.role === "desk").sort(bySuf);
  const chairs = items.filter((i) => i.role === "chair").sort(bySuf);
  const rest = items.filter((i) => i.role !== "desk" && i.role !== "chair").sort(bySuf);

  if (desks.length && chairs.length) {
    const core = [desks[0], chairs[0]];
    const coreName = `${series}-${core.map((i) => i.suf).join("-")}`;
    if (rest.length) {
      push(coreName, month, LIFESTYLE);
      const fullName = `${series}-${[...core, ...rest].map((i) => i.suf).join("-")}`;
      push(fullName, month, LIFESTYLE);
      push(`${fullName}-MOOD-A`, month, LIFESTYLE);
      push(`${fullName}-MOOD-B`, month, LIFESTYLE);
    } else {
      push(coreName, month, LIFESTYLE);
      push(`${coreName}-MOOD-A`, month, LIFESTYLE);
      push(`${coreName}-MOOD-B`, month, LIFESTYLE);
    }
  }

  return shots;
}

// ============================================================
// AGR GENERATION
//
// No verified Home Office AGR ground truth exists yet (unlike Table, where
// T402-13 pinned this down exactly) — this reuses the mechanism that's
// identical across every AGR engine in this codebase (Bedroom, EB, Dining,
// Table): a base `-AGR` lifestyle shot, per-angle `-SW-AGR` shots (CGI
// team), a closing `-DIM-AGR` (POST team), no `-ALT` angle variants (no
// AGR set anywhere in this codebase carries them), and no room-scene combos
// (AGR is single-item only everywhere else too). The per-role shot set is
// picked by direct analogy to the closest existing AGR set: desk (has a
// drawer, per its NMI ANGLE-OPEN shot) mirrors Bedroom/EB's AGR_ITEM_KIT
// exactly; bookcase is that same set minus the open-drawer detail (no
// doors to open); chair mirrors Dining's AGR_SEAT_SET. Flag this as
// inferred, not verified, until checked against a real example.
// ============================================================

const CHAIR_AGR_SET = ["ANGLE-SW", "HEAD-ON-SW", "SIDE-SW", "BACK-ANGLE-SW", "DETAIL-SW", "DIM"];
const DESK_AGR_SET = ["ANGLE-SW", "HEAD-ON-SW", "SIDE-SW", "BACK-ANGLE-SW", "DETAIL-SW", "DETAIL-OPEN-SW", "DIM"];
const BOOKCASE_AGR_SET = ["ANGLE-SW", "HEAD-ON-SW", "SIDE-SW", "BACK-ANGLE-SW", "DETAIL-SW", "DIM"];

function agrShotSetFor(role: Role): string[] {
  if (role === "chair") return CHAIR_AGR_SET;
  if (role === "bookcase") return BOOKCASE_AGR_SET;
  return DESK_AGR_SET;
}

export function genHomeOfficeAgr(P: ParsedPIM): Shot[] {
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

  function push(fileName: string) {
    shots.push({
      fileName,
      series,
      kitInfo: "",
      total: 1,
      imageTeam: teamOf(fileName),
      assetType: assetOf(fileName),
    });
  }

  for (const [num, it] of Object.entries(P.items)) {
    const base = `${series}-${suffix(series, num)}`;
    push(`${base}-AGR`);
    for (const sh of agrShotSetFor(roleOf(it.desc))) {
      push(sh === "DIM" ? `${base}-DIM-AGR` : `${base}-${sh}-AGR`);
    }
  }

  return shots;
}
