/**
 * EB shot-list engine — Item/Kit rules for the EB series, where the
 * platform bed itself is a standalone sellable item (not a
 * headboard+footboard+rails kit) that optionally pairs with a separate
 * headboard item via a 2-piece Kit.
 *
 * Fully separate from shotEngine.ts (B-series Bedroom rules) and
 * shotEngineDining.ts — only imports the fully generic, series-agnostic
 * helpers (parsePim, suffix, pick, the asset-type constants). No B-series
 * or Dining logic is reused or modified.
 */

import {
  suffix,
  kitInfo,
  isFlatDesc,
  isStorageItemDesc,
  SWEEP,
  LIFESTYLE,
  NMI_FLAT,
  NMI_STORAGE_ITEM,
  NMI_STD_BED,
  NMI_STORAGE_BED,
  AGR_ITEM_KIT,
  AGR_STD_BED,
  AGR_STORAGE_BED,
} from "./shotEngine";
import type { Shot, ParsedPIM, Member } from "./shotEngine";

// --- component role -> canonical filename order --------------------------
// Dresser(1) Mirror(2) Chest(3) Headboard(4) Footboard(5) Storage(6) Rails(7)
// Nightstand(8), same ordering convention as the B-series engine.
function roleOf(desc: string): number {
  const d = (desc || "").toLowerCase();
  if (/nightstand|night stand/.test(d)) return 8;
  if (d.includes("headboard")) return 4;
  if (d.includes("footboard")) return 5;
  if (/under ?bed storage|underbed/.test(d)) return 6;
  if (d.includes("rail")) return 7;
  if (d.includes("chest")) return 3;
  if (d.includes("mirror")) return 2;
  if (d.includes("dresser")) return 1;
  return 5.5;
}

// The thing that's new about EB series: a standalone whole-bed item (e.g.
// "Twin Platform Bed") rather than a headboard/footboard component.
function isPlatformBedDesc(d: string): boolean {
  return /\bbed\b/i.test(d || "") && !/headboard|footboard/i.test(d || "");
}

function isStorageBedDesc(d: string): boolean {
  return /storage/i.test(d || "");
}

function bedSize(d: string): string {
  const s = (d || "").toLowerCase();
  if (s.includes("queen")) return "Queen";
  if (s.includes("king")) return "King";
  if (s.includes("full")) return "Full";
  if (s.includes("twin")) return "Twin";
  return "Unknown";
}

function orderMembers(series: string, members: Member[], descLookup: (sku: string) => string): string[] {
  const withRole = members.map((m) => ({ ...m, role: roleOf(descLookup(m.sku)) }));
  withRole.sort((a, b) => a.role - b.role);
  return withRole.map((m) => {
    const token = suffix(series, m.sku);
    return m.qty > 1 ? `${token}(${m.qty})` : token;
  });
}

interface CaseGoods {
  dresser: string | null;
  mirror: string | null;
  chest: string | null;
  nightstand: string | null;
}

function findCaseGoods(P: ParsedPIM): CaseGoods {
  const series = P.series;
  let dresser: string | null = null;
  let mirror: string | null = null;
  let chest: string | null = null;
  let nightstand: string | null = null;
  for (const [num, it] of Object.entries(P.items)) {
    const d = it.desc.toLowerCase();
    const suf = suffix(series, num);
    if (!dresser && d.includes("dresser")) dresser = suf;
    if (d.includes("mirror")) mirror = mirror || suf;
    if (!chest && d.includes("chest")) chest = suf;
    if (!nightstand && /nightstand|night stand/.test(d)) nightstand = suf;
  }
  return { dresser, mirror, chest, nightstand };
}

export function genEbNmi(P: ParsedPIM): Shot[] {
  const series = P.series;
  const descLookup = (sku: string) => (P.all[sku] ?? { desc: "" }).desc;
  const cg = findCaseGoods(P);
  const shots: Shot[] = [];
  const month = `Month_${series}`;

  function push(fileName: string, kitInfoStr: string, streamline: string) {
    shots.push({
      fileName,
      series,
      kitInfo: kitInfoStr || "",
      assetType: fileName.endsWith("-SW") ? SWEEP : LIFESTYLE,
      streamline,
    });
  }

  // dresser + mirror + chest + (the bed side, either a bare bed item or a
  // headboard+bed kit) + nightstand(2), cross-joined into one room scene.
  function roomScene(bedMembers: Member[], info: string, mood: boolean) {
    const roomMembers: Member[] = [];
    if (cg.dresser) roomMembers.push({ sku: `${series}-${cg.dresser}`, qty: 1 });
    if (cg.mirror) roomMembers.push({ sku: `${series}-${cg.mirror}`, qty: 1 });
    if (cg.chest) roomMembers.push({ sku: `${series}-${cg.chest}`, qty: 1 });
    for (const m of bedMembers) roomMembers.push(m);
    if (cg.nightstand) roomMembers.push({ sku: `${series}-${cg.nightstand}`, qty: 2 });

    const room = `${series}-${orderMembers(series, roomMembers, descLookup).join("-")}`;
    push(room, info, month);
    if (mood) {
      // Mood variants drop the trailing "(qty)" — e.g. "...-291(2)" base
      // room becomes "...-291-MOOD-A", not "...-291(2)-MOOD-A".
      const moodBase = room.replace(/\(\d+\)$/, "");
      push(`${moodBase}-MOOD-A`, info, month);
      push(`${moodBase}-MOOD-B`, info, month);
    }
  }

  // --- Items ---
  for (const [num, it] of Object.entries(P.items)) {
    const suf = suffix(series, num);
    const base = `${series}-${suf}`;

    if (isFlatDesc(it.desc)) {
      for (const sh of NMI_FLAT) push(`${base}-${sh}-SW`, "", base);
    } else if (isPlatformBedDesc(it.desc)) {
      const shotSet = isStorageBedDesc(it.desc) ? NMI_STORAGE_BED : NMI_STD_BED;
      for (const sh of shotSet) push(`${base}-${sh}-SW`, "", base);
      push(`${base}-SET`, "", month);

      // Headboard-less room scene, built straight off the bare bed item —
      // not every size necessarily ships with a matching headboard Kit.
      roomScene([{ sku: num, qty: 1 }], "", false);
    } else if (isStorageItemDesc(it.desc)) {
      for (const sh of NMI_STORAGE_ITEM) push(`${base}-${sh}-SW`, "", base);
      push(`${base}-SET`, "", month);
      push(`${base}-DETAIL`, "", month);
    }
  }

  // --- Kits: headboard + platform bed ---
  for (const [num, kit] of Object.entries(P.kits)) {
    const isBed =
      kit.members.some((m) => {
        const role = roleOf(descLookup(m.sku));
        return role >= 4 && role <= 7;
      }) || /\bbed\b/i.test(kit.desc);
    if (!isBed) continue; // EB kits observed so far are all headboard+bed combos

    const ordered = orderMembers(series, kit.members, descLookup);
    const base = `${series}-${ordered.join("-")}`;
    const info = kitInfo(num, kit.members);
    const storage =
      isStorageBedDesc(kit.desc) || kit.members.some((m) => isStorageBedDesc(descLookup(m.sku)));
    const shotSet = storage ? NMI_STORAGE_BED : NMI_STD_BED;

    for (const sh of shotSet) push(`${base}-${sh}-SW`, info, num);
    push(`${base}-HDBD-DETAIL`, info, month);
    push(`${base}-SET`, info, month);

    const size = bedSize(kit.desc);
    roomScene(kit.members, info, size === "Full" || size === "Queen");
  }

  return shots;
}

// ============================================================
// AGR GENERATION — same shot sets/shape as the B-series engine
// (AGR_ITEM_KIT / AGR_STD_BED / AGR_STORAGE_BED), no room scenes.
// Headboards aren't shot standalone in AGR, same as B-series.
// ============================================================

export function genEbAgr(P: ParsedPIM): Shot[] {
  const series = P.series;
  const descLookup = (sku: string) => (P.all[sku] ?? { desc: "" }).desc;
  const shots: Shot[] = [];

  function teamOf(fn: string): string {
    if (fn.endsWith("-DIM-AGR")) return "POST";
    if (fn.endsWith("-SW-AGR")) return "CGI";
    return "AI";
  }

  function assetOf(fn: string): string {
    return fn.endsWith("-SW-AGR") || fn.endsWith("-DIM-AGR") ? SWEEP : LIFESTYLE;
  }

  function push(fileName: string, kitInfoStr: string) {
    shots.push({
      fileName,
      series,
      kitInfo: kitInfoStr || "",
      total: 1,
      imageTeam: teamOf(fileName),
      assetType: assetOf(fileName),
    });
  }

  function block(base: string, info: string, shotSet: string[], extraOpenLifestyle: boolean) {
    push(`${base}-AGR`, info);
    if (extraOpenLifestyle) push(`${base}-ANGLE-OPEN-AGR`, info);
    for (const sh of shotSet) {
      push(sh === "DIM" ? `${base}-DIM-AGR` : `${base}-${sh}-AGR`, info);
    }
  }

  for (const [num, it] of Object.entries(P.items)) {
    if (isFlatDesc(it.desc)) continue;
    const base = `${series}-${suffix(series, num)}`;
    if (isPlatformBedDesc(it.desc)) {
      const storage = isStorageBedDesc(it.desc);
      block(base, "", storage ? AGR_STORAGE_BED : AGR_STD_BED, storage);
    } else if (isStorageItemDesc(it.desc)) {
      block(base, "", AGR_ITEM_KIT, false);
    }
  }

  for (const [num, kit] of Object.entries(P.kits)) {
    const isBed =
      kit.members.some((m) => {
        const role = roleOf(descLookup(m.sku));
        return role >= 4 && role <= 7;
      }) || /\bbed\b/i.test(kit.desc);
    if (!isBed) continue;

    const ordered = orderMembers(series, kit.members, descLookup);
    const base = `${series}-${ordered.join("-")}`;
    const info = kitInfo(num, kit.members);
    const storage =
      isStorageBedDesc(kit.desc) || kit.members.some((m) => isStorageBedDesc(descLookup(m.sku)));
    block(base, info, storage ? AGR_STORAGE_BED : AGR_STD_BED, storage);
  }

  return shots;
}
