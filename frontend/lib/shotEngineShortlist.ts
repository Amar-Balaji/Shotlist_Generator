/**
 * SHORTLIST engine — the single shot-list mode that replaces NMI + AGR.
 *
 * Output is grouped the way the Monday "NMI 2D Content" board is: one parent
 * per PIM Item/Kit, and its deliverables as subitems. "Drop for Post" and
 * "Art Direction" subitems are NOT generated here — the board / export add
 * them to every parent automatically.
 *
 * Rules taken from the Monday ground truth (B992 / B9001 bedroom, D992
 * dining, T992 occasional, W654/W858 entertainment, H314 home office):
 *   - every Item / Kit gets its own plain lifestyle shot ("B992-31")
 *   - sweep names end in "-SW", the new angle set uses BACK-ANGLE + DETAIL
 *   - bed kits are named headboard -> footboard -> rails; missing footboard /
 *     rails are added automatically from the series
 *     (B992B2 "54,57" -> "B992-57-54-97", B992B5 "58,94" -> "B992-58-56-94")
 *   - bed kits also get the room shot: dresser-mirror-chest-bed-nightstand(2)
 *
 * Only imports the generic helpers from shotEngine.ts, so the SW engine and
 * the old engines stay untouched.
 */
import { suffix, SWEEP, LIFESTYLE } from "./shotEngine";
import type { ParsedPIM, Member, Shot } from "./shotEngine";

export interface ShortlistShot extends Shot {
  parent: string; // Monday parent Name (ItemNumber or Kit number)
  parentDesc: string;
  parentType: string; // Item / Kit / Component
  components: string; // raw ItemComponentQuantity for kits
  kitOrder: string; // ItemAssembledKitOrder
  pimStatus: string; // New / Current
}

type Rec = { num: string; type: string; desc: string; members: Member[]; kitOrder: string };

// --- small helpers -------------------------------------------------------------

function memberString(members: Member[]): string {
  return members.map((m) => `${m.sku},${m.qty}`).join(";");
}

function token(series: string, sku: string, qty: number): string {
  const t = suffix(series, sku); // foreign SKUs (B100-13, W100-22) stay whole
  return qty > 1 ? `${t}(${qty})` : t;
}

function byNumber(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true });
}

class Builder {
  shots: ShortlistShot[] = [];
  constructor(private P: ParsedPIM, private statusOf: (num: string) => string) {}

  group(rec: Rec) {
    const P = this.P;
    const base = {
      series: P.series,
      parent: rec.num,
      parentDesc: rec.desc,
      parentType: rec.type,
      components: memberString(rec.members),
      kitOrder: rec.kitOrder,
      pimStatus: this.statusOf(rec.num),
    };
    const info = rec.members.length ? `${rec.num} (${memberString(rec.members)})` : rec.num;
    const seen = new Set<string>();
    const add = (fileName: string, kind: "SW" | "LS") => {
      if (seen.has(fileName)) return;
      seen.add(fileName);
      this.shots.push({ ...base, fileName, kitInfo: info, assetType: kind === "SW" ? SWEEP : LIFESTYLE });
    };
    return {
      sw: (name: string) => add(name, "SW"),
      ls: (name: string) => add(name, "LS"),
      swSet: (b: string, set: string[]) => set.forEach((s) => add(`${b}-${s}-SW`, "SW")),
    };
  }
}

const descOf = (P: ParsedPIM) => (sku: string) => (P.all[sku] ?? { desc: "" }).desc;

// ============================================================
// BEDROOM (B-series and EB)
// ============================================================

const BED_ITEM_SET = ["HEAD-ON", "ANGLE", "SIDE", "BACK-ANGLE", "TOP", "DETAIL", "DETAIL-OPEN"];
const BED_CASE_KIT_SET = ["HEAD-ON", "ANGLE", "SIDE", "BACK-ANGLE", "DETAIL", "DETAIL-OPEN"];
const BED_BED_SET = ["HEAD-ON", "ANGLE", "ANGLE-NM", "SIDE", "BACK-ANGLE", "HDBD-DETAIL", "FTBD-DETAIL"];

// Dresser(1) Mirror(2) Chest(3) Headboard(4) Footboard(5) Storage(6) Rails(7)
// Foundation/B100(7.5) Nightstand(8)
function bedRole(sku: string, desc: string): number {
  const d = (desc || "").toLowerCase();
  if (/^b100/i.test(sku || "")) return 7.5;
  if (/nightstand|night stand/.test(d)) return 8;
  if (d.includes("headboard")) return 4;
  if (d.includes("footboard")) return 5;
  if (/under ?bed storage|underbed/.test(d)) return 6;
  if (d.includes("rail")) return 7;
  if (d.includes("chest")) return 3;
  if (d.includes("mirror")) return 2;
  if (d.includes("dresser")) return 1;
  // a bare platform bed item (EB) sits where the headboard would
  if (/\bbed\b/.test(d)) return 4.5;
  return 5.5;
}

function isCaseGood(d: string) {
  return /dresser|chest|nightstand|night stand/i.test(d || "");
}
function isPlatformBed(d: string) {
  return /\bbed\b/i.test(d || "") && !/headboard|footboard|rail/i.test(d || "");
}

function bedSize(desc: string): string {
  const d = (desc || "").toLowerCase();
  if (/california|cal\.? ?king/.test(d)) return "cal";
  if (d.includes("king")) return "king";
  if (d.includes("queen")) return "queen";
  if (d.includes("full")) return "full";
  if (d.includes("twin")) return "twin";
  return "";
}

function fitsSize(pieceDesc: string, size: string): boolean {
  const d = (pieceDesc || "").toLowerCase();
  if (!size) return true;
  if (size === "cal") return /california|cal\.? ?king/.test(d);
  if (size === "king") return d.includes("king") && !/california|cal\.? ?king/.test(d);
  return d.includes(size);
}

/** Series pieces whose description fits the bed size (cal king falls back to king). */
function sizedPieces(P: ParsedPIM, re: RegExp, size: string): string[] {
  const all = Object.keys(P.all)
    .filter((sku) => sku.startsWith(P.series) && re.test(P.all[sku].desc))
    .sort(byNumber);
  const fit = all.filter((sku) => fitsSize(P.all[sku].desc, size));
  if (fit.length || size !== "cal") return fit;
  return all.filter((sku) => fitsSize(P.all[sku].desc, "king"));
}

/**
 * Pieces to add when a bed kit's components leave them out: the footboard
 * when only a headboard is listed, and the rails when none are listed.
 */
function autoBedPieces(P: ParsedPIM, kit: Rec): Member[] {
  const desc = descOf(P);
  const has = (re: RegExp) => kit.members.some((m) => re.test(desc(m.sku)));
  const size = bedSize(kit.desc);
  const platform = /platform/i.test(kit.desc);
  const added: Member[] = [];
  if (has(/headboard/i) && !has(/footboard/i)) {
    const fb = sizedPieces(P, /footboard/i, size);
    if (fb.length) added.push({ sku: fb[0], qty: 1 });
  }
  if (!has(/rail/i)) {
    const rails = sizedPieces(P, /rail/i, size);
    const pick = rails.find((sku) => /platform/i.test(P.all[sku].desc) === platform) ?? rails[0];
    if (pick) added.push({ sku: pick, qty: 1 });
  }
  return added;
}

function orderBed(P: ParsedPIM, members: Member[]): string[] {
  const desc = descOf(P);
  return members
    .map((m) => ({ ...m, role: bedRole(m.sku, desc(m.sku)) }))
    .sort((a, b) => a.role - b.role)
    .map((m) => token(P.series, m.sku, m.qty));
}

export function genShortlistBedroom(P: ParsedPIM, statusOf: (n: string) => string): ShortlistShot[] {
  const S = P.series;
  const B = new Builder(P, statusOf);
  const desc = descOf(P);

  // case goods for the room shot (dresser, mirror, chest, nightstand)
  const pickItem = (re: RegExp) =>
    Object.keys(P.items).sort(byNumber).find((n) => re.test(P.items[n].desc)) ?? null;
  const dresser = pickItem(/dresser/i);
  const mirror = P.all[`${S}-36`] && /mirror/i.test(P.all[`${S}-36`].desc) ? `${S}-36` : pickItem(/mirror/i);
  const chest = pickItem(/chest/i);
  const nightstand = pickItem(/nightstand|night stand/i);

  function roomShot(bedMembers: Member[]): string {
    const room: Member[] = [];
    if (dresser) room.push({ sku: dresser, qty: 1 });
    if (mirror) room.push({ sku: mirror, qty: 1 });
    if (chest) room.push({ sku: chest, qty: 1 });
    room.push(...bedMembers);
    if (nightstand) room.push({ sku: nightstand, qty: 2 });
    return `${S}-${orderBed(P, room).join("-")}`;
  }

  // Items: dresser / chest / nightstand (mirror + headboard only appear in kits)
  for (const num of Object.keys(P.items).sort(byNumber)) {
    const it = P.items[num];
    const base = `${S}-${suffix(S, num)}`;
    if (isCaseGood(it.desc)) {
      const g = B.group(it);
      g.ls(base);
      g.swSet(base, BED_ITEM_SET);
    } else if (isPlatformBed(it.desc)) {
      // EB: a whole bed sold as one Item
      const g = B.group(it);
      g.ls(base);
      g.ls(roomShot([{ sku: num, qty: 1 }]));
      g.swSet(base, BED_BED_SET);
    }
  }

  // Kits
  for (const num of Object.keys(P.kits).sort(byNumber)) {
    const kit = P.kits[num];
    const isBed =
      kit.members.some((m) => {
        const r = bedRole(m.sku, desc(m.sku));
        return r >= 4 && r <= 7.5;
      }) || /\bbed\b/i.test(kit.desc);
    const g = B.group(kit);
    if (!isBed) {
      const base = `${S}-${orderBed(P, kit.members).join("-")}`;
      g.ls(base);
      g.swSet(base, BED_CASE_KIT_SET);
      continue;
    }
    const members = [...kit.members, ...autoBedPieces(P, kit)];
    const base = `${S}-${orderBed(P, members).join("-")}`;
    g.ls(base);
    g.ls(roomShot(members));
    g.swSet(base, BED_BED_SET);
  }
  return B.shots;
}

// ============================================================
// DINING (D-series)
// ============================================================

const SEAT_SET = ["BACK-ANGLE", "DETAIL", "HEAD-ON", "SIDE"];
const DINING_TABLE_SET = ["ANGLE", "BACK-ANGLE", "DETAIL", "HEAD-ON", "SIDE", "TOP"];
const DINING_CABINET_SET = ["ANGLE", "ANGLE-OPEN", "BACK-ANGLE", "DETAIL", "HEAD-ON", "SIDE", "TOP"];
const DINING_TABLE_KIT_SET = ["ANGLE", "DETAIL", "HEAD-ON", "SIDE", "TOP"];
const BENCH_SET = ["ANGLE", "BACK-ANGLE", "DETAIL", "HEAD-ON", "SIDE"];
const SEAT_COUNTS = [4, 6, 8, 10];

type DRole = "chair" | "barstool" | "bench" | "table" | "counterTable" | "cabinet" | "other";
function diningRole(desc: string): DRole {
  const d = (desc || "").toLowerCase();
  if (/barstool|bar stool/.test(d)) return "barstool";
  if (/bench/.test(d)) return "bench";
  if (/chair/.test(d)) return "chair";
  if (/counter/.test(d) && /table/.test(d)) return "counterTable";
  if (/table/.test(d)) return "table";
  if (/server|buffet|cabinet|curio|rack|sideboard|hutch/.test(d)) return "cabinet";
  return "other";
}

export function genShortlistDining(P: ParsedPIM, statusOf: (n: string) => string): ShortlistShot[] {
  const S = P.series;
  const B = new Builder(P, statusOf);
  const desc = descOf(P);
  const items = Object.keys(P.items)
    .sort(byNumber)
    .map((num) => ({ num, rec: P.items[num], suf: suffix(S, num), role: diningRole(P.items[num].desc) }));
  const cabinets = items.filter((i) => i.role === "cabinet");

  function combos(g: ReturnType<Builder["group"]>, tableTokens: string, round: boolean, seatRole: DRole) {
    const seats = items.filter((i) => i.role === seatRole);
    for (const seat of seats) {
      for (const n of round ? [4] : SEAT_COUNTS) {
        const head = `${S}-${tableTokens}-${seat.suf}(${n})`;
        g.sw(`${head}-SW`);
        for (const c of cabinets) g.sw(`${head}-${c.suf}-SW`);
      }
    }
  }

  for (const it of items) {
    const base = `${S}-${it.suf}`;
    const g = B.group(it.rec);
    if (it.role === "chair" || it.role === "barstool") {
      g.ls(`${base}(2)`);
      g.sw(`${base}(2)-ANGLE-SW`);
      g.swSet(base, SEAT_SET);
    } else if (it.role === "bench") {
      g.ls(base);
      g.swSet(base, BENCH_SET);
    } else if (it.role === "table" || it.role === "counterTable") {
      g.ls(base);
      g.ls(`${base}-DETAIL`);
      g.swSet(base, DINING_TABLE_SET);
      combos(g, it.suf, /round/i.test(it.rec.desc), it.role === "table" ? "chair" : "barstool");
    } else {
      g.ls(base);
      g.swSet(base, DINING_CABINET_SET);
    }
  }

  for (const num of Object.keys(P.kits).sort(byNumber)) {
    const kit = P.kits[num];
    const g = B.group(kit);
    const isTable = /table/i.test(kit.desc);
    // table kits: top before base (D992D4 "50B,50T" -> "50T-50B")
    const rank = (sku: string) => {
      const d = desc(sku).toLowerCase();
      const suf = suffix(S, sku).toUpperCase();
      if (/top/.test(d) || suf.endsWith("T")) return 0;
      if (/base/.test(d) || suf.endsWith("B")) return 1;
      return 2;
    };
    const tokens = [...kit.members]
      .sort((a, b) => rank(a.sku) - rank(b.sku))
      .map((m) => token(S, m.sku, m.qty));
    const base = `${S}-${tokens.join("-")}`;
    if (isTable) {
      g.ls(`${base}-SET`);
      g.ls(`${base}-DETAIL`);
      g.swSet(base, DINING_TABLE_KIT_SET);
    } else {
      g.ls(base);
      g.swSet(base, DINING_CABINET_SET);
    }
  }
  return B.shots;
}

// ============================================================
// OCCASIONAL TABLE (T-series)
// ============================================================

const OCC_SET = ["ANGLE", "BACK-ANGLE", "HEAD-ON", "SIDE", "TOP"];

export function genShortlistTable(P: ParsedPIM, statusOf: (n: string) => string): ShortlistShot[] {
  const S = P.series;
  const B = new Builder(P, statusOf);
  const nums = Object.keys(P.items).sort(byNumber);
  const cocktail = nums.find((n) => /cocktail|coffee/i.test(P.items[n].desc)) ?? null;

  for (const num of nums) {
    const it = P.items[num];
    const base = `${S}-${suffix(S, num)}`;
    const g = B.group(it);
    const isCocktail = num === cocktail;
    g.ls(base);
    g.ls(`${base}-DETAIL`);
    // end / chair-side / sofa tables are also staged with the cocktail table
    if (!isCocktail && cocktail && /end|side|sofa|console/i.test(it.desc)) {
      g.ls(`${base}-${suffix(S, cocktail)}`);
    }
    g.swSet(base, isCocktail ? ["ANGLE-OPEN", ...OCC_SET] : OCC_SET);
  }
  for (const num of Object.keys(P.kits).sort(byNumber)) {
    const kit = P.kits[num];
    const base = `${S}-${kit.members.map((m) => token(S, m.sku, m.qty)).join("-")}`;
    const g = B.group(kit);
    g.ls(base);
    g.ls(`${base}-DETAIL`);
    g.swSet(base, OCC_SET);
  }
  return B.shots;
}

// ============================================================
// ENTERTAINMENT / TV STAND (W-series)
// ============================================================

const TV_SET = ["ANGLE", "ANGLE-ALT", "ANGLE-OPEN", "BACK", "HEAD-ON", "SIDE", "SIDE-ALT", "TOP"];
const PIER_SET = ["ANGLE", "ANGLE-ALT", "BACK", "HEAD-ON", "SIDE", "SIDE-ALT", "TOP"];
const TV_KIT_SET = ["ANGLE", "HEAD-ON"];

export function genShortlistEntertainment(P: ParsedPIM, statusOf: (n: string) => string): ShortlistShot[] {
  const S = P.series;
  const B = new Builder(P, statusOf);
  const desc = descOf(P);

  const pieces: Rec[] = [
    ...Object.values(P.items),
    ...Object.values(P.comps).filter((c) => /pier/i.test(c.desc)),
  ].sort((a, b) => byNumber(a.num, b.num));

  for (const it of pieces) {
    const base = `${S}-${suffix(S, it.num)}`;
    const g = B.group(it);
    g.ls(base);
    g.ls(`${base}-DETAIL`);
    g.ls(`${base}-MOOD`);
    g.swSet(base, /pier/i.test(it.desc) ? PIER_SET : TV_SET);
  }
  for (const num of Object.keys(P.kits).sort(byNumber)) {
    const kit = P.kits[num];
    // TV stand first, then the series' own pieces, then foreign parts (W100-22)
    const rank = (sku: string) => {
      if (!sku.startsWith(S)) return 2;
      return /tv stand/i.test(desc(sku)) ? 0 : 1;
    };
    const tokens = [...kit.members]
      .sort((a, b) => rank(a.sku) - rank(b.sku) || byNumber(a.sku, b.sku))
      .map((m) => token(S, m.sku, m.qty));
    const base = `${S}-${tokens.join("-")}`;
    const g = B.group(kit);
    g.ls(base);
    g.ls(`${base}-DETAIL`);
    g.ls(`${base}-MOOD`);
    g.swSet(base, TV_KIT_SET);
  }
  return B.shots;
}

// ============================================================
// HOME OFFICE (H-series)
// ============================================================

const DESK_SET = ["ANGLE", "ANGLE-ALT", "ANGLE-OPEN", "BACK", "HEAD-ON", "SIDE", "SIDE-ALT", "TOP"];
const CHAIR_SET = ["ANGLE", "ANGLE-ALT", "BACK", "HEAD-ON", "SIDE", "SIDE-ALT"];
const BOOKCASE_SET = ["ANGLE", "ANGLE-ALT", "BACK", "HEAD-ON", "SIDE", "SIDE-ALT", "TOP"];

export function genShortlistHomeOffice(P: ParsedPIM, statusOf: (n: string) => string): ShortlistShot[] {
  const S = P.series;
  const B = new Builder(P, statusOf);
  const nums = Object.keys(P.items).sort(byNumber);
  const chair = nums.find((n) => /chair/i.test(P.items[n].desc)) ?? null;

  for (const num of nums) {
    const it = P.items[num];
    const d = it.desc.toLowerCase();
    const base = `${S}-${suffix(S, num)}`;
    const g = B.group(it);
    if (/chair/.test(d)) {
      g.ls(base);
      g.swSet(base, CHAIR_SET);
      continue;
    }
    g.ls(`${base}-DETAIL`);
    g.ls(`${base}-SET`);
    if (/desk/.test(d) && chair) {
      g.ls(`${base}-${suffix(S, chair)}`);
      g.ls(`${base}-${suffix(S, chair)}-MOOD`);
    }
    g.swSet(base, /bookcase/.test(d) ? BOOKCASE_SET : DESK_SET);
  }
  for (const num of Object.keys(P.kits).sort(byNumber)) {
    const kit = P.kits[num];
    const base = `${S}-${kit.members.map((m) => token(S, m.sku, m.qty)).join("-")}`;
    const g = B.group(kit);
    g.ls(base);
    g.ls(`${base}-DETAIL`);
    g.swSet(base, ["ANGLE", "BACK", "HEAD-ON", "SIDE"]);
  }
  return B.shots;
}

// ============================================================
// UPHOLSTERY (numeric / U-prefixed series)
// ============================================================

const UPH_PIECE_SET = ["ANGLE", "ANGLE-ALT", "BACK", "HEAD-ON", "SIDE", "SIDE-ALT"];
const UPH_OTTOMAN_SET = ["ANGLE", "HEAD-ON", "TOP"];
const TABLE_PLACEHOLDER = "T***";

function assembledOrder(raw: string): string[] | null {
  const body = (raw || "").split(":").pop()?.trim() ?? "";
  const parts = body.split("-").map((p) => p.trim()).filter(Boolean);
  return parts.length ? parts : null;
}

export function genShortlistUpholstery(P: ParsedPIM, statusOf: (n: string) => string): ShortlistShot[] {
  const S = P.series;
  const B = new Builder(P, statusOf);
  for (const it of [...Object.values(P.items), ...Object.values(P.comps)].sort((a, b) => byNumber(a.num, b.num))) {
    const base = `${S}-${suffix(S, it.num)}`;
    const g = B.group(it);
    if (it.type.toLowerCase() === "item") g.ls(`${base}-${TABLE_PLACEHOLDER}`);
    g.swSet(base, /ottoman/i.test(it.desc) ? UPH_OTTOMAN_SET : UPH_PIECE_SET);
  }
  for (const num of Object.keys(P.kits).sort(byNumber)) {
    const kit = P.kits[num];
    const ordered =
      assembledOrder(kit.kitOrder) ??
      kit.members
        .map((m) => ({ suf: suffix(S, m.sku), qty: m.qty }))
        .sort((a, b) => byNumber(a.suf, b.suf))
        .map((m) => (m.qty > 1 ? `${m.suf}(${m.qty})` : m.suf));
    const base = `${S}-${ordered.join("-")}`;
    const g = B.group(kit);
    g.ls(`${base}-${TABLE_PLACEHOLDER}`);
    g.sw(`${base}-SW`);
  }
  return B.shots;
}

// ============================================================
// DISPATCH
// ============================================================

export function genShortlist(
  P: ParsedPIM,
  category: string,
  statusOf: (num: string) => string = () => ""
): ShortlistShot[] {
  switch (category) {
    case "Bedroom":
    case "EB Bedroom":
      return genShortlistBedroom(P, statusOf);
    case "Dining Room":
      return genShortlistDining(P, statusOf);
    case "Occasional Table":
      return genShortlistTable(P, statusOf);
    case "Entertainment/TV Stand":
      return genShortlistEntertainment(P, statusOf);
    case "Home Office":
      return genShortlistHomeOffice(P, statusOf);
    case "Upholstery":
      return genShortlistUpholstery(P, statusOf);
    default:
      return [];
  }
}
