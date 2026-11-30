/**
 * CGI One Ashley shot-list engine — Node/TS port of the FastAPI/Python
 * ShotEngine (shot_engine.py, itself a port of the client-side
 * CGI_One_Ashley_ShotList_v6.html). Bedroom rules only, NMI / AGR / SW
 * Package modes. Ported function-for-function so all three stay in
 * lockstep.
 */

export const SWEEP = "2D Sweep";
export const LIFESTYLE = "2D Lifestyle Shot";
export const SW_PACKAGE = "SW Package";

// --- flexible column access (PIM sheets aren't uniform) --------------------

export type PimRow = Record<string, unknown>;

function norm(key: unknown): string {
  return String(key).toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function pick(row: PimRow, names: string[]): unknown {
  const normalized: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    normalized[norm(k)] = v;
  }
  for (const name of names) {
    const value = normalized[norm(name)];
    if (value !== null && value !== undefined && value !== "") return value;
  }
  return "";
}

const COL = {
  product: ["sys_fieldset", "ProductType", "Category"],
  number: ["ItemNumber", "Item Number", "SKU", "ItemNo"],
  type: ["ItemType", "Item Type", "Type"],
  status: ["ItemStatus", "Item Status", "Status", "PackageStatus"],
  desc: ["ItemConsumerDescription_en", "ItemConsumerDescription", "Consumer Description", "Description"],
  comp: [
    "ItemComponentQuantity",
    "Item Component Qty",
    "ItemComponentQty",
    "Components",
    "Item Component Quantity",
    "PackageItemQuantity",
    "Package Item Quantity",
    "PackageItemQty",
  ],
  series: ["ItemSeriesNumber", "Series", "ItemSeries", "PackageSeriesNumber"],
  kitorder: ["ItemAssembledKitOrder", "Item Assembled Kit Order", "AssembledKitOrder"],
  pkgid: ["Package ID", "PackageID", "PackageId", "PKGID"],
  pkgtype: ["Type"],
};

// --- helpers -----------------------------------------------------------------

export function getSeries(sku: string): string {
  sku = sku || "";
  // Upholstery with U prefix: series is U + the next 5 digits, rest is
  // item/component/kit (e.g. "U1250008" / "U12500S1" → series "U12500").
  // Must run before the generic letter-prefix match so the whole SKU is
  // not treated as the series.
  const uPrefixed = sku.match(/^U(\d{5})/i);
  if (uPrefixed) return `U${uPrefixed[1]}`;
  const m = sku.match(/^([A-Z]+\d+)/);
  if (m) return m[1];
  // Upholstery SKUs with no letter prefix and no dash (e.g. "2770508",
  // "27705S1") — the series is always the first 5 digits.
  const numeric = sku.match(/^\d{5}/);
  if (numeric) return numeric[0];
  return sku.split("-")[0];
}

export function suffix(series: string, sku: unknown): string {
  const s = String(sku ?? "");
  const prefix = series + "-";
  if (s.startsWith(prefix)) return s.slice(prefix.length);
  // Upholstery U-prefixed: "U1250008" with series "U12500" → "08"
  if (/^U\d{5}$/i.test(series) && s.toUpperCase().startsWith(series.toUpperCase())) {
    return s.slice(series.length);
  }
  // Upholstery numeric: no dash between series and item/component/kit number.
  if (/^\d+$/.test(series) && s.startsWith(series)) return s.slice(series.length);
  return s;
}

function buildStatus(status: unknown): boolean {
  const s = String(status ?? "").trim().toUpperCase();
  return s === "N" || s === "C";
}

function isNoise(typeRaw: unknown, numRaw: unknown): boolean {
  const t = String(typeRaw ?? "").toLowerCase();
  if (!String(numRaw ?? "").trim()) return true;
  if (/roombundle|room bundle|re-?work|bundle/.test(t)) return true;
  return false;
}

// --- component role -> canonical order --------------------------------------
// SERIES -> Dresser(1) Mirror(2) Chest(3) Headboard(4) Footboard(5) Storage(6)
//           Rails(7) Nightstand(8) B100(9)

function roleOf(sku: string, desc: string): number {
  const d = (desc || "").toLowerCase();
  if (/^b100/i.test(sku || "")) return 9;
  if (/nightstand|night stand/.test(d)) return 8;
  if (d.includes("headboard")) return 4; // incl. HB/FB combined
  if (d.includes("footboard")) return 5; // incl. storage FB, FB w/ rails
  if (/under ?bed storage|underbed/.test(d)) return 6;
  if (d.includes("rail")) return 7;
  if (d.includes("chest")) return 3;
  if (d.includes("mirror")) return 2;
  if (d.includes("dresser")) return 1;
  return 5.5;
}

export function isFlatDesc(d: string): boolean {
  return /mirror|headboard|footboard/i.test(d || "");
}

export function isStorageItemDesc(d: string): boolean {
  return /dresser|chest|nightstand|night stand/i.test(d || "");
}

// --- NMI shot sets (ordered) --------------------------------------------------
export const NMI_STORAGE_ITEM = ["HEAD-ON", "ANGLE", "ANGLE-ALT", "ANGLE-OPEN", "SIDE", "SIDE-ALT", "BACK", "TOP"];
export const NMI_CASE_KIT = ["HEAD-ON", "ANGLE", "ANGLE-ALT", "ANGLE-OPEN", "SIDE", "SIDE-ALT", "BACK"];
export const NMI_STD_BED = ["HEAD-ON", "ANGLE", "ANGLE-ALT", "ANGLE-NM", "SIDE", "SIDE-ALT", "BACK"];
export const NMI_STORAGE_BED = ["HEAD-ON", "ANGLE", "ANGLE-ALT", "ANGLE-NM", "ANGLE-OPEN", "SIDE", "SIDE-ALT", "BACK"];
export const NMI_FLAT = ["HEAD-ON", "ANGLE"];

// --- AGR shot sets -------------------------------------------------------------
export const AGR_ITEM_KIT = ["HEAD-ON-SW", "ANGLE-SW", "SIDE-SW", "BACK-ANGLE-SW", "DETAIL-SW", "DETAIL-OPEN-SW", "DIM"];
export const AGR_STD_BED = ["HEAD-ON-SW", "ANGLE-SW", "SIDE-SW", "BACK-ANGLE-SW", "HDBD-DETAIL-SW", "FTBD-DETAIL-SW", "DIM"];
export const AGR_STORAGE_BED = [
  "HEAD-ON-SW",
  "ANGLE-SW",
  "SIDE-SW",
  "BACK-ANGLE-SW",
  "ANGLE-OPEN-SW",
  "HDBD-DETAIL-SW",
  "FTBD-DETAIL-SW",
  "STORAGE-DETAIL-SW",
  "DIM",
];

// --- parsed PIM container -----------------------------------------------------

export interface Member {
  sku: string;
  qty: number;
}

interface PimRecord {
  num: string;
  type: string;
  desc: string;
  members: Member[];
  // Raw ItemAssembledKitOrder cell, e.g. "Sec:55-46-67". Only the Upholstery
  // engine reads it; every other engine still orders kit members by role.
  kitOrder: string;
}

/** One PIM row skipped because ItemStatus wasn't N/C (buildable). */
export interface ExcludedItem {
  num: string;
  type: string;
  desc: string;
  status: string;
}

export interface ParsedPIM {
  items: Record<string, PimRecord>;
  comps: Record<string, PimRecord>;
  kits: Record<string, PimRecord>;
  all: Record<string, { desc: string; type: string }>;
  product: string;
  series: string;
  excluded: number;
  ignored: number;
  /** Details for excluded rows (status not N/C). Length matches `excluded`. */
  excludedItems: ExcludedItem[];
}

function newParsedPIM(): ParsedPIM {
  return {
    items: {},
    comps: {},
    kits: {},
    all: {},
    product: "",
    series: "",
    excluded: 0,
    ignored: 0,
    excludedItems: [],
  };
}

// Mirrors Python's int(str): the whole (trimmed) string must be a valid
// integer literal, or it's treated as unparseable (-> caller default 1).
function strictParseInt(raw: string): number | null {
  const s = raw.trim();
  return /^[+-]?\d+$/.test(s) ? parseInt(s, 10) : null;
}

export function parseMembers(compRaw: string): Member[] {
  const members: Member[] = [];
  if (!compRaw) return members;
  for (const partRaw of compRaw.split(";")) {
    const part = partRaw.trim();
    if (!part) continue;
    const pieces = part.split(",");
    const sku = (pieces[0] ?? "").trim();
    const qtyRaw = (pieces[1] ?? "1").trim();
    const parsed = strictParseInt(qtyRaw);
    members.push({ sku, qty: parsed ?? 1 });
  }
  return members;
}

export function parsePim(rows: PimRow[]): ParsedPIM {
  const P = newParsedPIM();
  for (const r of rows) {
    const num = String(pick(r, COL.number)).trim();
    const type_ = String(pick(r, COL.type)).trim();
    const status = pick(r, COL.status);
    const desc = String(pick(r, COL.desc)).trim();
    const compRaw = String(pick(r, COL.comp)).trim();

    if (!P.product) P.product = String(pick(r, COL.product)).trim();
    if (!P.series && num) P.series = getSeries(num);

    if (isNoise(type_, num)) {
      P.ignored += 1;
      continue;
    }
    // Only enforce the N/C build-status rule when the row actually has a
    // status value. Some PIM exports don't carry an ItemStatus column at
    // all — in that case there's nothing to filter on, so treat every row
    // as buildable rather than excluding everything by default.
    if (String(status).trim() && !buildStatus(status)) {
      P.excluded += 1;
      if (num) {
        P.excludedItems.push({
          num,
          type: type_ || "Item",
          desc,
          status: String(status).trim(),
        });
      }
      continue;
    }

    const members = parseMembers(compRaw);
    const kitOrder = String(pick(r, COL.kitorder)).trim();
    const rec: PimRecord = { num, type: type_, desc, members, kitOrder };
    P.all[num] = { desc, type: type_ };
    const tLower = type_.toLowerCase();
    if (tLower === "kit") P.kits[num] = rec;
    else if (tLower === "component") P.comps[num] = rec;
    else if (tLower === "item") P.items[num] = rec;
  }
  return P;
}

/** Sort key for a filename suffix: leading integer first, non-numeric last. */
export function suffixSortKey(suf: string): number {
  const n = Number(suf.match(/^\d+/)?.[0]);
  return Number.isFinite(n) ? n : Infinity;
}

export function kitInfo(num: string, members: Member[]): string {
  const parts = members.map((m) => `${m.sku},${m.qty}`).join(";");
  return `${num} (${parts})`;
}

function orderMembers(series: string, members: Member[], descLookup: (sku: string) => string): string[] {
  const withRole = members.map((m) => ({ ...m, role: roleOf(m.sku, descLookup(m.sku)) }));
  withRole.sort((a, b) => a.role - b.role);
  return withRole.map((m) => {
    const isB100 = /^b100/i.test(m.sku || "");
    const token = isB100 ? m.sku : suffix(series, m.sku);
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
    if (d.includes("mirror")) {
      if (suf === "36" || !mirror) mirror = suf === "36" ? "36" : mirror || suf;
    }
    if (!chest && d.includes("chest")) chest = suf;
    if (!nightstand && /nightstand|night stand/.test(d)) nightstand = suf;
  }
  const stdMirrorSku = `${series}-36`;
  if (P.all[stdMirrorSku] && /mirror/i.test(P.all[stdMirrorSku].desc || "")) {
    mirror = "36";
  }
  return { dresser, mirror, chest, nightstand };
}

interface KitClass {
  type: "case" | "bed";
  storage?: boolean;
  size?: string;
}

function classifyKit(P: ParsedPIM, kit: PimRecord): KitClass {
  const d = kit.desc.toLowerCase();
  const descLookup = (sku: string) => (P.all[sku] ?? { desc: "" }).desc;
  const hasBedPiece = kit.members.some((m) => {
    const role = roleOf(m.sku, descLookup(m.sku));
    return role >= 4 && role <= 7;
  });
  const isBed = hasBedPiece || /\bbed\b/.test(d);
  if (!isBed) return { type: "case" };
  const storage =
    /storage/.test(d) ||
    kit.members.some((m) => {
      const md = descLookup(m.sku).toLowerCase();
      return /storage/.test(md) && /footboard|under ?bed|underbed/.test(md);
    });
  let size: string;
  if (d.includes("queen")) size = "Queen";
  else if (d.includes("king")) size = "King";
  else if (d.includes("full")) size = "Full";
  else if (d.includes("twin")) size = "Twin";
  else size = "Unknown";
  return { type: "bed", storage, size };
}

// ============================================================
// SHOT SHAPE (mirrors the engine dict shape used by main.py)
// ============================================================

export interface Shot {
  fileName: string;
  series: string;
  kitInfo: string;
  assetType: string;
  streamline?: string;
  imageTeam?: string;
  total?: number;
}

// ============================================================
// NMI GENERATION
// ============================================================

export function genNmi(P: ParsedPIM): Shot[] {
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

  // Items
  for (const [num, it] of Object.entries(P.items)) {
    const suf = suffix(series, num);
    const base = `${series}-${suf}`;
    if (isFlatDesc(it.desc)) {
      for (const sh of NMI_FLAT) push(`${base}-${sh}-SW`, "", base);
    } else if (isStorageItemDesc(it.desc)) {
      for (const sh of NMI_STORAGE_ITEM) push(`${base}-${sh}-SW`, "", base);
      push(`${base}-SET`, "", month);
      push(`${base}-DETAIL`, "", month);
    }
  }

  // Kits
  for (const [num, kit] of Object.entries(P.kits)) {
    const cls = classifyKit(P, kit);
    const ordered = orderMembers(series, kit.members, descLookup);
    const base = `${series}-${ordered.join("-")}`;
    const info = kitInfo(num, kit.members);

    if (cls.type === "case") {
      for (const sh of NMI_CASE_KIT) push(`${base}-${sh}-SW`, info, num);
      push(`${base}-SET`, info, month);
      push(`${base}-DETAIL`, info, month);
    } else {
      const shotSet = cls.storage ? NMI_STORAGE_BED : NMI_STD_BED;
      for (const sh of shotSet) push(`${base}-${sh}-SW`, info, num);
      push(`${base}-HDBD-DETAIL`, info, month);
      push(`${base}-SET`, info, month);

      const roomMembers: Member[] = [];
      if (cg.dresser) roomMembers.push({ sku: `${series}-${cg.dresser}`, qty: 1 });
      if (cg.mirror) roomMembers.push({ sku: `${series}-${cg.mirror}`, qty: 1 });
      if (cg.chest) roomMembers.push({ sku: `${series}-${cg.chest}`, qty: 1 });
      for (const m of kit.members) roomMembers.push({ sku: m.sku, qty: m.qty });
      if (cg.nightstand) roomMembers.push({ sku: `${series}-${cg.nightstand}`, qty: 2 });

      const room = `${series}-${orderMembers(series, roomMembers, descLookup).join("-")}`;
      push(room, info, month);
      if (cls.size === "Queen") {
        push(`${room}-MOOD-A`, info, month);
        push(`${room}-MOOD-B`, info, month);
      }
    }
  }

  return shots;
}

// ============================================================
// AGR GENERATION (flat items excluded; every file -AGR)
// ============================================================

export function genAgr(P: ParsedPIM): Shot[] {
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
    if (!isStorageItemDesc(it.desc)) continue;
    block(`${series}-${suffix(series, num)}`, "", AGR_ITEM_KIT, false);
  }

  for (const [num, kit] of Object.entries(P.kits)) {
    const cls = classifyKit(P, kit);
    const ordered = orderMembers(series, kit.members, descLookup);
    const base = `${series}-${ordered.join("-")}`;
    const info = kitInfo(num, kit.members);
    if (cls.type === "case") {
      block(base, info, AGR_ITEM_KIT, false);
    } else if (cls.storage) {
      block(base, info, AGR_STORAGE_BED, true);
    } else {
      block(base, info, AGR_STD_BED, false);
    }
  }

  return shots;
}

// ============================================================
// SW PACKAGES (two-input: package sheet + series master PIM)
// ============================================================

export interface Package {
  id: string;
  series: string;
  desc: string;
  members: Member[];
}

/** How many distinct Package IDs the uploaded package sheet holds. */
export function countPackageIds(rows: PimRow[]): number {
  const ids = new Set<string>();
  for (const r of rows) {
    const id = String(pick(r, COL.pkgid)).trim();
    if (id) ids.add(id);
  }
  return ids.size;
}

export function parsePackages(rows: PimRow[]): Package[] {
  const pkgs: Package[] = [];
  for (const r of rows) {
    const pkgId = String(pick(r, COL.pkgid)).trim();
    const type_ = String(pick(r, COL.pkgtype)).trim();
    const status = pick(r, COL.status);
    const series = String(pick(r, COL.series)).trim();
    const desc = String(pick(r, COL.desc)).trim();
    const compRaw = String(pick(r, COL.comp)).trim();
    if (!pkgId) continue;
    if (/roombundle|re-?work|bundle/i.test(type_)) continue;
    if (status && !buildStatus(status) && !/current/i.test(String(status))) continue;
    const members = parseMembers(compRaw);
    pkgs.push({
      id: pkgId,
      series: series || getSeries(members[0]?.sku ?? ""),
      desc,
      members,
    });
  }
  return pkgs;
}

function expand(P: ParsedPIM, sku: string, qty: number, out: Member[], unresolved: string[]) {
  const kit = P.kits[sku];
  if (kit) {
    for (const m of kit.members) {
      expand(P, m.sku, (m.qty || 1) * qty, out, unresolved);
    }
    return;
  }
  if (P.all[sku] || P.items[sku] || P.comps[sku]) {
    out.push({ sku, qty });
    return;
  }
  if (/B\d+B\d+/i.test(sku)) {
    unresolved.push(sku);
    return;
  }
  out.push({ sku, qty });
}

export function genSw(P: ParsedPIM, pkgs: Package[]): [Shot[], string[]] {
  const series = P.series;
  const descLookup = (sku: string) => (P.all[sku] ?? { desc: "" }).desc;
  const shots: Shot[] = [];
  const unresolvedAll: string[] = [];
  const seenUnresolved = new Set<string>();

  for (const pkg of pkgs) {
    const flat: Member[] = [];
    const unresolved: string[] = [];
    for (const m of pkg.members) {
      expand(P, m.sku, m.qty || 1, flat, unresolved);
    }
    for (const u of unresolved) {
      if (!seenUnresolved.has(u)) {
        seenUnresolved.add(u);
        unresolvedAll.push(u);
      }
    }
    if (unresolved.length) continue;

    const merged: Record<string, number> = {};
    for (const m of flat) {
      merged[m.sku] = (merged[m.sku] || 0) + m.qty;
    }
    const members: Member[] = Object.entries(merged).map(([sku, qty]) => ({ sku, qty }));
    const ordered = orderMembers(series, members, descLookup);
    const fileName = `${series}-${ordered.join("-")}-SW`;
    shots.push({
      fileName,
      series,
      kitInfo: kitInfo(pkg.id, pkg.members),
      assetType: SW_PACKAGE,
      streamline: `Month_${series}`,
    });
  }

  return [shots, unresolvedAll];
}

// --- product-type detection ---------------------------------------------------

export interface ProductDetection {
  category: "bedroom" | "dining";
  reason: string;
}

export function detectProduct(rows: PimRow[]): ProductDetection {
  const P = parsePim(rows);
  const pt = (P.product || "").toLowerCase();
  if (pt.includes("bed")) return { category: "bedroom", reason: `sys_fieldset = "${P.product}"` };
  if (pt.includes("dining")) return { category: "dining", reason: `sys_fieldset = "${P.product}"` };
  const first = String(rows.length ? pick(rows[0], COL.number) : "")
    .trim()
    .slice(0, 1)
    .toUpperCase();
  if (first === "B") return { category: "bedroom", reason: "prefix B (no product column)" };
  if (first === "D") return { category: "dining", reason: "prefix D (no product column)" };
  return { category: "bedroom", reason: "defaulted" };
}

export const NMI_HEADERS = ["Image File Name", "Series", "Kit Components - APK - PKG - Info", "Model Exists", "Asset Type", "Streamline Project"];
export const AGR_HEADERS = ["Image File Name", "Series", "Kit Components - APK - PKG - Info", "Total # of Images", "Model Exists", "Image Team", "Asset Type"];
export const SW_HEADERS = ["Image File Name", "Series", "Kit Components - APK - PKG - Info", "Model Exists", "Asset Type", "Streamline Project"];

export function toNmiRow(s: Shot): unknown[] {
  return [s.fileName, s.series, s.kitInfo, "", s.assetType, s.streamline];
}

export function toAgrRow(s: Shot): unknown[] {
  return [s.fileName, s.series, s.kitInfo, s.total, "", s.imageTeam, s.assetType];
}

export function toSwRow(s: Shot): unknown[] {
  return [s.fileName, s.series, s.kitInfo, true, s.assetType, s.streamline];
}
