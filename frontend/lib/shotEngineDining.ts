/**
 * Dining shot-list engine — Item/Kit rules for dining series (chairs,
 * barstools, tables, counter-height tables, cabinets/curios/racks/servers, and
 * table/rack kits), plus a room-scene combination generator (table x seat
 * variety x seat count x cabinet).
 *
 * Fully separate from shotEngine.ts (Bedroom rules) — only imports its
 * generic, non-bedroom-specific helpers (parsePim, suffix, the asset-type
 * constants). No bedroom logic is reused or modified.
 */

import { suffix, pick, kitInfo, parseMembers, SWEEP, LIFESTYLE, SW_PACKAGE } from "./shotEngine";
import type { Shot, ParsedPIM, PimRow } from "./shotEngine";

// Default seat counts used for the auto-generated room-scene combinations
// when no explicit package list is supplied.
export const DEFAULT_SEAT_COUNTS = [4, 6];

type Role = "chair" | "barstool" | "table" | "counterTable" | "cabinet" | "rackBase" | "other";

function roleOf(desc: string): Role {
  const d = (desc || "").toLowerCase();
  if (/barstool|bar stool/.test(d)) return "barstool";
  if (/chair/.test(d)) return "chair";
  if (/counter height/.test(d) && /table/.test(d)) return "counterTable";
  if (/table/.test(d)) return "table";
  // A rack base is also sold standalone (outside its base+hutch kit), but gets
  // its own reduced open/closed shot pair rather than the full cabinet set.
  if (/rack/.test(d) && /base/.test(d)) return "rackBase";
  if (/cabinet|curio|rack|server/.test(d)) return "cabinet";
  return "other";
}

interface DiningItem {
  num: string;
  suf: string;
  desc: string;
  role: Role;
}

// --- per-item shot sets ------------------------------------------------------

const SEAT_PAIR_SET = ["ANGLE-ALT-SW", "ANGLE-SW", "BACK-SW", "HEAD-ON-SW", "SIDE-ALT-SW", "SIDE-SW"];
const TABLE_SET = ["ANGLE-ALT-SW", "ANGLE-SW", "BACK-SW", "HEAD-ON-SW", "SIDE-ALT-SW", "SIDE-SW", "TOP-SW"];
const CABINET_SET = ["ANGLE-ALT-SW", "ANGLE-OPEN-SW", "ANGLE-SW", "BACK-SW", "HEAD-ON-SW", "SIDE-SW"];

// A round table has no distinct "alt" viewpoint (it's rotationally
// symmetric), so those two shots are dropped from its TABLE_SET.
const TABLE_ALT_SHOTS = new Set(["ANGLE-ALT-SW", "SIDE-ALT-SW"]);

function isExtendedTable(desc: string): boolean {
  return /extension/i.test(desc || "");
}

function isRoundTable(desc: string): boolean {
  return /round/i.test(desc || "");
}

function tableShotSet(desc: string): string[] {
  return isRoundTable(desc) ? TABLE_SET.filter((sh) => !TABLE_ALT_SHOTS.has(sh)) : TABLE_SET;
}

const SEAT_LABEL: Partial<Record<Role, string>> = { chair: "Chairs", barstool: "Barstools" };

function deriveItems(P: ParsedPIM): DiningItem[] {
  return Object.entries(P.items).map(([num, it]) => ({
    num,
    suf: suffix(P.series, num),
    desc: it.desc,
    role: roleOf(it.desc),
  }));
}

export function genDiningNmi(P: ParsedPIM): Shot[] {
  const series = P.series;
  const shots: Shot[] = [];
  const month = `Month_${series}`;

  function push(fileName: string, kitInfoStr: string, streamline: string, assetType?: string) {
    shots.push({
      fileName,
      series,
      kitInfo: kitInfoStr || "",
      assetType: assetType ?? (fileName.endsWith("-SW") ? SWEEP : LIFESTYLE),
      streamline,
    });
  }

  const items = deriveItems(P);

  function genSeatItem(it: DiningItem) {
    const base = `${series}-${it.suf}`;
    const label = SEAT_LABEL[it.role] ?? "Seats";
    push(`${base}(2)-ANGLE-SW`, `Both ${label} Facing Forward`, month);
    push(`${base}-SET`, "", month);
    for (const sh of SEAT_PAIR_SET) push(`${base}-${sh}`, "", month);
    push(`${base}-DETAIL`, "", month);
  }

  function genTableItem(it: DiningItem) {
    const base = `${series}-${it.suf}`;
    for (const sh of tableShotSet(it.desc)) push(`${base}-${sh}`, "", month);
    if (isExtendedTable(it.desc)) {
      push(`${base}-ANGLE-NO-LEAF-SW`, "", month);
      push(`${base}-ANGLE-LEAF-DETAIL-SW`, "", month);
    }
    push(`${base}-SET`, "", month);
    push(`${base}-DETAIL`, "", month);
  }

  function genCabinetItem(it: DiningItem) {
    const base = `${series}-${it.suf}`;
    for (const sh of CABINET_SET) push(`${base}-${sh}`, "", month);
    push(`${base}-SET`, "", month);
    push(`${base}-DETAIL`, "", month);
  }

  function genRackBaseItem(it: DiningItem) {
    const base = `${series}-${it.suf}`;
    push(`${base}-ANGLE-CLSD-SW`, "", month);
    push(`${base}-ANGLE-OPEN-SW`, "", month);
  }

  for (const it of items) {
    if (it.role === "chair" || it.role === "barstool") genSeatItem(it);
    else if (it.role === "table" || it.role === "counterTable") genTableItem(it);
    else if (it.role === "cabinet") genCabinetItem(it);
    else if (it.role === "rackBase") genRackBaseItem(it);
  }

  // --- Kits: e.g. table base+top, rack base+hutch ---
  for (const [num, kit] of Object.entries(P.kits)) {
    const memberSufs = kit.members.map((m) => suffix(series, m.sku));
    const base = `${series}-${memberSufs.join("-")}`;
    const info = kitInfo(num, kit.members);
    const isTable = /table/i.test(kit.desc);
    const shotSet = isTable ? tableShotSet(kit.desc) : CABINET_SET;
    for (const sh of shotSet) push(`${base}-${sh}`, info, num);
    if (isTable && isExtendedTable(kit.desc)) {
      push(`${base}-ANGLE-NO-LEAF-SW`, info, num);
      push(`${base}-ANGLE-LEAF-DETAIL-SW`, info, num);
    }
    push(`${base}-SET`, info, month);
    push(`${base}-DETAIL`, info, month);
  }

  // --- Room-scene combinations -------------------------------------------
  // table/counter-table x seat variety x seat count (default 4/6) x cabinet
  // (including a "no cabinet" pass), fully cross-joined. Package-driven
  // combos are a separate mode (SWEEP PKG) — see genDiningPackageCombos.
  const cabinets: (DiningItem | null)[] = [...items.filter((i) => i.role === "cabinet"), null];

  // Round tables are only ever shot seating 4 — no 6-seat variant.
  function seatCountsFor(table: DiningItem): number[] {
    return isRoundTable(table.desc) ? [4] : DEFAULT_SEAT_COUNTS;
  }

  function genCombos(tables: DiningItem[], seats: DiningItem[]) {
    for (const table of tables) {
      for (const seat of seats) {
        for (const count of seatCountsFor(table)) {
          for (const cabinet of cabinets) {
            const parts = [table.suf, `${seat.suf}(${count})`];
            if (cabinet) parts.push(cabinet.suf);
            const fileName = `${series}-${parts.join("-")}-ANGLE-SW`;
            const members = [
              { sku: table.num, qty: 1 },
              { sku: seat.num, qty: count },
              ...(cabinet ? [{ sku: cabinet.num, qty: 1 }] : []),
            ];
            const info = members.map((m) => `${m.sku},${m.qty}`).join(";");
            push(fileName, info, month, LIFESTYLE);
          }
        }
      }
    }
  }

  genCombos(
    items.filter((i) => i.role === "table"),
    items.filter((i) => i.role === "chair")
  );
  genCombos(
    items.filter((i) => i.role === "counterTable"),
    items.filter((i) => i.role === "barstool")
  );

  return shots;
}

// ============================================================
// PACKAGE-DRIVEN ROOM-SCENE COMBOS (NMI only) — reads an explicit
// PackageId/PackageItemQuantity sheet instead of auto-generating every
// table x chair x count combination.
// ============================================================

const PKG_COL = {
  id: ["PackageId", "Package Id", "Package ID", "PackageID", "PKGID"],
  status: ["PackageStatus", "Package Status", "Status"],
  qty: ["PackageItemQuantity", "Package Item Quantity", "PackageItemQty", "ItemComponentQuantity"],
};

export interface DiningPackage {
  id: string;
  members: { sku: string; qty: number }[];
  raw: string;
}

export function parseDiningPackages(rows: PimRow[]): DiningPackage[] {
  const pkgs: DiningPackage[] = [];
  for (const r of rows) {
    const id = String(pick(r, PKG_COL.id)).trim();
    if (!id) continue;
    const status = String(pick(r, PKG_COL.status)).trim().toUpperCase();
    if (status && status !== "C" && status !== "N") continue;
    const raw = String(pick(r, PKG_COL.qty)).trim();
    const members = parseMembers(raw);
    if (!members.length) continue;
    pkgs.push({ id, members, raw });
  }
  return pkgs;
}

export function genDiningPackageCombos(P: ParsedPIM, pkgs: DiningPackage[]): Shot[] {
  const series = P.series;
  const shots: Shot[] = [];
  const month = `Month_${series}`;
  const itemDesc = (sku: string) => (P.all[sku] ?? { desc: "" }).desc;
  const itemRole = (sku: string) => roleOf(itemDesc(sku));

  function findMember(pkg: DiningPackage, roles: Role[]) {
    return pkg.members.find((m) => roles.includes(itemRole(m.sku)));
  }

  for (const pkg of pkgs) {
    const tableMember = findMember(pkg, ["table", "counterTable"]);
    const seatMember = findMember(pkg, ["chair", "barstool"]);
    if (!tableMember || !seatMember) continue;

    const otherMembers = pkg.members.filter((m) => m !== tableMember && m !== seatMember);
    const parts = [suffix(series, tableMember.sku), `${suffix(series, seatMember.sku)}(${seatMember.qty})`];
    for (const m of otherMembers) {
      const suf = suffix(series, m.sku);
      parts.push(m.qty > 1 ? `${suf}(${m.qty})` : suf);
    }
    const base = `${series}-${parts.join("-")}`;
    const fileName = `${base}-SW`;
    const baseInfo = `${pkg.id} (${pkg.raw})`;

    // The sweep render for the package itself — SW Package asset type so it
    // files under the Packages bucket, not 2D Sweep.
    // NO lifestyle shots for Sweep Package category.
    shots.push({ fileName, series, kitInfo: baseInfo, assetType: SW_PACKAGE, streamline: month });
  }

  return shots;
}

// ============================================================
// AGR GENERATION — single-item shots only, every file "-AGR"
// ============================================================

const AGR_SEAT_SET = ["ANGLE-SW", "BACK-ANGLE-SW", "DETAIL-SW", "DIM", "HEAD-ON-SW", "SIDE-SW"];
const AGR_TABLE_SET = ["ANGLE-SW", "DETAIL-SW", "DIM", "HEAD-ON-SW", "SIDE-SW", "TOP-SW"];
const AGR_CABINET_SET = [
  "ANGLE-OPEN-SW",
  "ANGLE-SW",
  "BACK-ANGLE-SW",
  "DETAIL-DOOR-OPEN-SW",
  "DETAIL-SW",
  "DIM",
  "HEAD-ON-SW",
  "SIDE-SW",
];
const AGR_CURIO_EXTRA = "DETAIL-DRAWER-OPEN-SW";

export function genDiningAgr(P: ParsedPIM): Shot[] {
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

  function shotName(base: string, sh: string): string {
    return sh === "DIM" ? `${base}-DIM-AGR` : `${base}-${sh}-AGR`;
  }

  const items = deriveItems(P);

  for (const it of items) {
    const base = `${series}-${it.suf}`;
    if (it.role === "chair" || it.role === "barstool") {
      const label = SEAT_LABEL[it.role] ?? "Seats";
      push(`${base}-AGR`, "");
      push(`${base}(2)-ANGLE-SW-AGR`, `Both ${label} Facing Forward`);
      for (const sh of AGR_SEAT_SET) push(shotName(base, sh), "");
    } else if (it.role === "table" || it.role === "counterTable") {
      push(`${base}-AGR`, "");
      for (const sh of AGR_TABLE_SET) push(shotName(base, sh), "");
      if (isExtendedTable(it.desc)) {
        push(`${base}-ANGLE-NO-LEAF-SW-AGR`, "");
        push(`${base}-ANGLE-LEAF-DETAIL-SW-AGR`, "");
      }
    } else if (it.role === "cabinet") {
      push(`${base}-AGR`, "");
      for (const sh of AGR_CABINET_SET) push(shotName(base, sh), "");
      if (/curio/i.test(it.desc)) push(shotName(base, AGR_CURIO_EXTRA), "");
    }
  }

  return shots;
}
