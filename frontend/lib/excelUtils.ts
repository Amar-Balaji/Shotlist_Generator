/**
 * Excel I/O for the shot-list wizard: reading an uploaded PIM export into row
 * dicts, and writing the generated shot list back out as .xlsx bytes. Node/TS
 * port of excel_utils.py using exceljs instead of openpyxl. Shot-generation
 * logic itself lives in shotEngine.ts.
 */

import ExcelJS from "exceljs";
import JSZip from "jszip";
import * as engine from "./shotEngine";
import type { PimRow, Shot } from "./shotEngine";

// ItemNumber prefix -> product category, used for the up-front "is this a
// Bedroom series" check before we even try to parse shot rules for it.
const CATEGORY_PREFIX_MAP: Record<string, string> = {
  A: "Home Accent",
  B: "Bedroom",
  D: "Dining Room",
  E: "EB Bedroom",
  H: "Home Office",
  L: "Lighting",
  M: "Mattress/Foundation",
  P: "Outdoor",
  Q: "Top of Bed",
  R: "Rug",
  T: "Occasional Table",
  U: "Upholstery",
  W: "Entertainment/TV Stand",
};

/**
 * Maps an ItemNumber to its product category via its leading letter prefix
 * (e.g. 'B1010-31' -> Bedroom). A number with no letter prefix is Upholstery.
 */
export function categorizeItemNumber(itemNumber: string): string {
  const cleaned = (itemNumber || "").trim().toUpperCase();
  if (!cleaned) return "Unknown";
  const prefix = cleaned[0];
  if (/\d/.test(prefix)) return "Upholstery";
  return CATEGORY_PREFIX_MAP[prefix] ?? "Unknown";
}

// Normalizes an exceljs cell value into the plain JS value pick()/parsePim
// expect: unwrap formula results and rich text, pass numbers/strings/
// booleans/dates through, and collapse empties to null.
function normalizeCellValue(raw: ExcelJS.CellValue): unknown {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "object") {
    if ("richText" in raw && Array.isArray((raw as { richText: { text: string }[] }).richText)) {
      return (raw as { richText: { text: string }[] }).richText.map((t) => t.text).join("");
    }
    if ("result" in raw) {
      return normalizeCellValue((raw as { result: ExcelJS.CellValue }).result);
    }
    if ("text" in raw) {
      return String((raw as { text: unknown }).text);
    }
    if (raw instanceof Date) return raw;
    return raw;
  }
  return raw;
}

// Some source systems (e.g. ServiceNow-style PIM exports) write their OOXML
// parts with every element bound to a non-default namespace prefix, like
// `<x:workbook><x:sheets><x:sheet .../></x:sheets></x:workbook>` instead of
// the unprefixed `<workbook><sheets>...` that real Excel writes. exceljs's
// XML parser only recognizes the unprefixed element names, so it silently
// builds an empty model (`model.sheets` stays undefined) and blows up with
// "Cannot read properties of undefined (reading 'sheets')" — a confusing
// error for what's actually a well-formed, just unusually-prefixed file.
//
// This strips that namespace prefix from element tags (opening/closing) in
// every XML part of the workbook, leaving other prefixes (e.g. the `r:`
// relationship-id prefix, which is standard and expected) untouched, then
// re-zips it into a workbook exceljs can read normally.
const SPREADSHEET_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

function stripNamespacePrefix(xml: string): string {
  const nsMatch = xml.match(new RegExp(`xmlns:([A-Za-z0-9]+)="${SPREADSHEET_NS.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  const prefix = nsMatch?.[1];
  if (!prefix) return xml;
  const open = new RegExp(`<${prefix}:`, "g");
  const close = new RegExp(`</${prefix}:`, "g");
  return xml.replace(open, "<").replace(close, "</");
}

async function repairNamespacedXlsx(fileBytes: Buffer): Promise<Buffer | null> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(fileBytes);
  } catch {
    return null;
  }

  let repaired = false;
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir || !name.endsWith(".xml")) continue;
    const original = await entry.async("string");
    const fixed = stripNamespacePrefix(original);
    if (fixed !== original) {
      zip.file(name, fixed);
      repaired = true;
    }
  }
  if (!repaired) return null;

  return zip.generateAsync({ type: "nodebuffer" });
}

// Beyond the namespace-prefix issue above, some of these same ServiceNow-
// style exports omit the positional attributes real Excel always writes —
// no `r="2"` on <row>, no `r="A2"` on <c> — relying purely on document
// order instead. exceljs's row/cell parser requires those refs (it throws
// "Invalid row number in model" without them), so a prefix-only repair
// isn't enough for those files. This is a last-resort, dependency-free
// reader that walks the raw sheet XML by position instead: namespace
// prefixes are irrelevant to it ([\w:]* swallows any or none), and it never
// needs a row/col ref because it just reads cells in the order they appear.
// It trades fidelity (no dates/number-format coercion, no merged cells)
// for tolerance — exceljs above stays the primary path for normal files.
function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function parseMinimalSheetRows(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRe = /<[\w:]*row\b[^>]*>([\s\S]*?)<\/[\w:]*row>|<[\w:]*row\b[^>]*\/>/g;
  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(xml))) {
    const rowInner = rm[1] ?? "";
    const cells: string[] = [];
    const cellRe = /<[\w:]*c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/[\w:]*c>)/g;
    let cm: RegExpExecArray | null;
    while ((cm = cellRe.exec(rowInner))) {
      const attrs = cm[1] ?? "";
      const inner = cm[2] ?? "";
      const type = attrs.match(/\bt="([^"]+)"/)?.[1] ?? "n";
      if (type === "inlineStr") {
        const t = inner.match(/<[\w:]*t\b[^>]*>([\s\S]*?)<\/[\w:]*t>/);
        cells.push(t ? decodeXmlEntities(t[1]) : "");
      } else {
        const v = inner.match(/<[\w:]*v\b[^>]*>([\s\S]*?)<\/[\w:]*v>/);
        const raw = v ? decodeXmlEntities(v[1]) : "";
        cells.push(type === "s" ? sharedStrings[Number(raw)] ?? "" : raw);
      }
    }
    rows.push(cells);
  }
  return rows;
}

async function parseMinimalWorkbook(fileBytes: Buffer): Promise<PimRow[] | null> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(fileBytes);
  } catch {
    return null;
  }

  const workbookEntry = zip.file("xl/workbook.xml");
  const relsEntry = zip.file("xl/_rels/workbook.xml.rels");
  if (!workbookEntry || !relsEntry) return null;

  const rid = (await workbookEntry.async("string")).match(/<[\w:]*sheet\b[^>]*\sr:id="([^"]+)"/)?.[1];
  const target = rid
    ? (await relsEntry.async("string")).match(
        new RegExp(`<Relationship[^>]*Id="${rid}"[^>]*Target="([^"]+)"`)
      )?.[1]
    : null;
  const sheetPath = target ? `xl/${target.replace(/^\/?(xl\/)?/, "")}` : "xl/worksheets/sheet1.xml";
  const sheetEntry = zip.file(sheetPath);
  if (!sheetEntry) return null;

  const sharedStrings: string[] = [];
  const sstEntry = zip.file("xl/sharedStrings.xml");
  if (sstEntry) {
    const sstXml = await sstEntry.async("string");
    const siRe = /<[\w:]*si\b[^>]*>([\s\S]*?)<\/[\w:]*si>/g;
    let sm: RegExpExecArray | null;
    while ((sm = siRe.exec(sstXml))) {
      const text = Array.from(sm[1].matchAll(/<[\w:]*t\b[^>]*>([\s\S]*?)<\/[\w:]*t>/g))
        .map((tm) => tm[1])
        .join("");
      sharedStrings.push(decodeXmlEntities(text));
    }
  }

  const rows = parseMinimalSheetRows(await sheetEntry.async("string"), sharedStrings);
  if (rows.length < 1) return null;

  const header = rows[0].map((h) => h.trim());
  if (!header.some((h) => h)) return null;

  const records: PimRow[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row.some((v) => v !== "")) continue;
    const record: PimRow = {};
    header.forEach((h, idx) => {
      if (h) record[h] = row[idx] ?? "";
    });
    records.push(record);
  }
  return records;
}

/**
 * Reads the uploaded PIM/package export (first sheet) into a list of row
 * records, keyed by the header row's column names. Column-name matching is
 * left to shotEngine.pick(), so headers don't need to match exactly (aliases,
 * case, punctuation all get normalized there).
 */
export async function parsePimWorkbook(fileBytes: Buffer): Promise<PimRow[]> {
  if (fileBytes.length === 0) {
    throw new Error("The uploaded file is empty.");
  }

  let wb = new ExcelJS.Workbook();
  let loadError: unknown = null;
  try {
    // exceljs's bundled types predate @types/node's generic Buffer<TArrayBuffer>;
    // the cast is a no-op at runtime.
    await wb.xlsx.load(fileBytes as unknown as Parameters<typeof wb.xlsx.load>[0]);
    if (!wb.worksheets[0]) throw new Error("no worksheets found");
  } catch (exc) {
    loadError = exc;
    const repairedBytes = await repairNamespacedXlsx(fileBytes);
    wb = new ExcelJS.Workbook();
    try {
      if (!repairedBytes) throw exc;
      await wb.xlsx.load(repairedBytes as unknown as Parameters<typeof wb.xlsx.load>[0]);
      if (!wb.worksheets[0]) throw new Error("no worksheets found");
    } catch (exc2) {
      loadError = exc2;
      const minimalRecords = await parseMinimalWorkbook(fileBytes);
      if (minimalRecords) return minimalRecords;

      // Legacy .xls (OLE/BIFF) files carry this signature — exceljs only
      // reads the OOXML .xlsx format, so give a message that points at the
      // real fix instead of the misleading "empty" one.
      const isLegacyXls = fileBytes.length >= 4 && fileBytes.readUInt32LE(0) === 0xe011cfd0;
      if (isLegacyXls) {
        throw new Error(
          "This is an old .xls file — please open it in Excel, save as .xlsx, and re-upload."
        );
      }
      const reason = loadError instanceof Error ? loadError.message : String(loadError);
      throw new Error(`This file couldn't be read as an Excel file (${reason}).`);
    }
  }
  const ws = wb.worksheets[0];
  if (!ws || ws.rowCount === 0) {
    throw new Error("The uploaded file is empty.");
  }

  const headerRow = ws.getRow(1);
  const colIndex: Record<string, number> = {};
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const v = normalizeCellValue(cell.value);
    if (v !== null) colIndex[String(v).trim()] = colNumber;
  });
  if (Object.keys(colIndex).length === 0) {
    throw new Error("The uploaded file has no header row.");
  }

  const records: PimRow[] = [];
  const width = ws.columnCount;
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    let hasValue = false;
    for (let c = 1; c <= width; c++) {
      if (normalizeCellValue(row.getCell(c).value) !== null) {
        hasValue = true;
        break;
      }
    }
    if (!hasValue) continue;

    const record: PimRow = {};
    for (const [col, idx] of Object.entries(colIndex)) {
      record[col] = normalizeCellValue(row.getCell(idx).value);
    }
    records.push(record);
  }
  return records;
}

type Mode = "NMI" | "AGR" | "SW";

const MODE_CONFIG: Record<Mode, { headers: string[]; toRow: (s: Shot) => unknown[]; sheetName: string }> = {
  NMI: { headers: engine.NMI_HEADERS, toRow: engine.toNmiRow, sheetName: "NMI Shot List" },
  AGR: { headers: engine.AGR_HEADERS, toRow: engine.toAgrRow, sheetName: "AGR Shot List" },
  SW: { headers: engine.SW_HEADERS, toRow: engine.toSwRow, sheetName: "SW Packages" },
};

/**
 * Builds the production-schema workbook (headers/columns depend on mode:
 * NMI, AGR, or SW) and returns raw .xlsx bytes.
 */
export async function rowsToXlsxBytes(mode: Mode, shots: Shot[]): Promise<Buffer> {
  const { headers, toRow, sheetName } = MODE_CONFIG[mode];

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  ws.addRow(headers);

  const headerRow = ws.getRow(1);
  for (let colIdx = 1; colIdx <= headers.length; colIdx++) {
    const cell = headerRow.getCell(colIdx);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F2933" } };
    cell.font = { color: { argb: "FFFFFFFF" }, bold: true };
    cell.alignment = { horizontal: "center" };
  }

  for (const shot of shots) {
    ws.addRow(toRow(shot));
  }

  headers.forEach((header, i) => {
    const width = header === "Image File Name" ? 44 : header.includes("Kit") ? 40 : 16;
    ws.getColumn(i + 1).width = width;
  });

  ws.views = [{ state: "frozen", ySplit: 1 }];

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
