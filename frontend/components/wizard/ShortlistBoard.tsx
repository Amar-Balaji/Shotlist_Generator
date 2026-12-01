"use client";
/**
 * Step 4 for SHORTLIST — a Monday-style board in Ashley colours.
 * Parent rows (Item / Kit) expand to show their subitems: Drop for Post,
 * Art Direction, then every shot, plus "+ Add shotlist".
 * Columns + values come from lib/boardColumns.ts (same source as the Excel).
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  X,
} from "lucide-react";
import Lenis from "lenis";
import "./shortlistBoard.css";
import type { ExcludedItem, ShortlistRow } from "../../lib/types";
import {
  ColDef,
  BOARD_PARENT_COLS,
  SUB_COLS,
  STATUS_OPTIONS,
  STATUS_COLORS,
  PRIORITY_OPTIONS,
  PRIORITY_COLORS,
  ASSET_COLORS,
  ParentGroup,
  ParentMeta,
  SubKind,
  emptyMeta,
  groupRows,
  makeCtx,
  parentValue,
  subValue,
} from "../../lib/boardColumns";

const MIN_COL = 72;

function cloneMetaMap(src: Record<string, ParentMeta>): Record<string, ParentMeta> {
  const out: Record<string, ParentMeta> = {};
  for (const [k, v] of Object.entries(src)) {
    out[k] = {
      fields: { ...v.fields },
      dfp: { ...v.dfp },
      ad: { ...v.ad },
    };
  }
  return out;
}

function cloneRows(src: ShortlistRow[]): ShortlistRow[] {
  return src.map((r) => ({ ...r, fields: r.fields ? { ...r.fields } : {} }));
}

function statusLabel(raw: string): string {
  const s = (raw || "").trim().toUpperCase();
  if (s === "N" || s === "NEW") return "New";
  if (s === "C" || s === "CURRENT") return "Current";
  if (s === "D" || s === "DISCONTINUED") return "Discontinued";
  if (s === "O" || s === "OBSOLETE") return "Obsolete";
  return raw || "—";
}

type Filter = "All" | "2D Sweep" | "2D Lifestyle Shot" | "Excluded";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "All", label: "All" },
  { key: "2D Sweep", label: "2D Sweep" },
  { key: "2D Lifestyle Shot", label: "2D Lifestyle" },
  { key: "Excluded", label: "Excluded" },
];

interface BoardProps {
  seriesNo: string;
  rows: ShortlistRow[];
  excluded: number;
  ignored: number;
  excludedItems?: ExcludedItem[];
  parentMeta: Record<string, ParentMeta>;
  onRowsChange: (rows: ShortlistRow[]) => void;
  onParentMetaChange: (meta: Record<string, ParentMeta>) => void;
  onBack: () => void;
  onSubmit: () => void;
}

// ---- cells ------------------------------------------------------------------

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

function Pill({ text, color }: { text: string; color?: { bg: string; fg: string } }) {
  if (!text) return <span className="bd-empty">—</span>;
  return (
    <span className="bd-pill" style={color ? { background: `#${color.bg}`, color: `#${color.fg}` } : undefined}>
      {text}
    </span>
  );
}

function Cell({
  def,
  value,
  onChange,
  editable,
}: {
  def: ColDef;
  value: string;
  onChange?: (v: string) => void;
  editable: boolean;
}) {
  const canEdit = editable && !!onChange;
  const edit = onChange ?? (() => {});
  switch (def.kind) {
    case "status":
    case "priority": {
      const opts = def.kind === "status" ? STATUS_OPTIONS : PRIORITY_OPTIONS;
      const colors = def.kind === "status" ? STATUS_COLORS : PRIORITY_COLORS;
      const c = colors[value] ?? colors[""] ?? { bg: "EFE7DA", fg: "201C18" };
      if (!canEdit) return <Pill text={value || "—"} color={c} />;
      return (
        <select
          className="bd-pill-select"
          style={{ background: `#${c.bg}`, color: `#${c.fg}` }}
          value={value}
          onChange={(e) => edit(e.target.value)}
          aria-label={def.header}
        >
          {opts.map((o) => (
            <option key={o} value={o}>
              {o || "—"}
            </option>
          ))}
        </select>
      );
    }
    case "person":
      // Always show the person slot (PM / Assigned To) so the column is visible
      // even when empty — matches Monday's avatar + name column.
      if (!canEdit) {
        return (
          <div className="bd-person bd-person-readonly bd-person-center" title={value || def.header}>
            <span className={`bd-avatar ${value ? "" : "empty"}`}>{value ? initials(value) : "+"}</span>
            <span className={`bd-text${value ? "" : " bd-person-placeholder"}`}>
              {value || def.header}
            </span>
          </div>
        );
      }
      return (
        <div className="bd-person bd-person-center">
          <span className={`bd-avatar ${value ? "" : "empty"}`}>{value ? initials(value) : "+"}</span>
          <input
            className="bd-input"
            value={value}
            placeholder={def.header}
            onChange={(e) => edit(e.target.value)}
            aria-label={def.header}
          />
        </div>
      );
    case "date":
      if (!canEdit) return <span className="bd-text">{value || "—"}</span>;
      return (
        <input
          type="date"
          className="bd-input bd-date"
          value={value}
          onChange={(e) => edit(e.target.value)}
          aria-label={def.header}
        />
      );
    case "number":
      if (!canEdit) return <span className="bd-text">{value || "—"}</span>;
      return (
        <input
          type="number"
          min={0}
          step="0.25"
          className="bd-input bd-num"
          value={value}
          onChange={(e) => edit(e.target.value)}
          aria-label={def.header}
        />
      );
    case "text":
      if (!canEdit) return <span className="bd-text" title={value}>{value || "—"}</span>;
      return (
        <input className="bd-input" value={value} onChange={(e) => edit(e.target.value)} aria-label={def.header} />
      );
    case "link":
      return value ? (
        <a className="bd-link" href={encodeURI(value)} target="_blank" rel="noreferrer">
          Drop for Post
        </a>
      ) : (
        <span className="bd-empty" />
      );
    case "progress": {
      const [done, total] = value.split("/").map(Number);
      const pct = total ? Math.round((done / total) * 100) : 0;
      return (
        <div className="bd-progress" title={`${value} completed`}>
          <div className="bd-progress-fill" style={{ width: `${pct}%` }} />
          <span>{pct}%</span>
        </div>
      );
    }
    default:
      if (def.header === "Main Asset Type" || def.header === "Asset Subtype")
        return <Pill text={value} color={ASSET_COLORS[value]} />;
      return <span className="bd-text" title={value}>{value || ""}</span>;
  }
}

function ColResizeHandle({
  onDrag,
}: {
  onDrag: (deltaX: number) => void;
}) {
  const startX = useRef(0);
  const onPointerDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.stopPropagation();
    startX.current = e.clientX;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX.current;
      startX.current = ev.clientX;
      if (dx) onDrag(dx);
    };
    const up = () => {
      el.releasePointerCapture(e.pointerId);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return <span className="bd-col-resizer" onPointerDown={onPointerDown} role="separator" aria-orientation="vertical" />;
}

function ShotNameEditor({
  value,
  suggestion,
  onChange,
}: {
  value: string;
  suggestion: string;
  onChange: (value: string) => void;
}) {
  const suffix = suggestion && suggestion.toUpperCase().startsWith(value.toUpperCase())
    ? suggestion.slice(value.length)
    : "";
  return (
    <div className="bd-shot-editor">
      <input
        className="bd-input bd-shot-name"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Tab" && suggestion) {
            e.preventDefault();
            onChange(suggestion);
          } else if (e.key === "Enter" && suggestion) {
            e.preventDefault();
            onChange(suggestion);
          }
        }}
        aria-label="Shot name"
        aria-describedby={suggestion ? "shot-suggestion-hint" : undefined}
        autoComplete="off"
      />
      {suffix && (
        <div className="bd-shot-suggestion" aria-hidden="true">
          <span className="bd-shot-suggestion-prefix">{value}</span><span>{suffix}</span>
        </div>
      )}
      {suggestion && (
        <div className="bd-shot-suggestion-tip" id="shot-suggestion-hint">
          <strong>Tab</strong> to apply <span>{suggestion}</span>
        </div>
      )}
    </div>
  );
}

// ---- add-shot row -----------------------------------------------------------

function AddShotRow({
  onAdd,
  enabled,
}: {
  onAdd: (name: string, lifestyle: boolean) => void;
  enabled: boolean;
}) {
  const [name, setName] = useState("");
  const [lifestyle, setLifestyle] = useState(false);
  if (!enabled) return null;
  const submit = () => {
    const n = name.trim().toUpperCase();
    if (!n) return;
    onAdd(n, lifestyle);
    setName("");
  };
  return (
    <div className="bd-add bd-tree-child">
      <Plus size={14} />
      <input
        className="bd-input bd-add-input"
        placeholder="Add shotlist"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
      />
      <select
        className="bd-add-type"
        value={lifestyle ? "LS" : "SW"}
        onChange={(e) => setLifestyle(e.target.value === "LS")}
        aria-label="Asset type"
      >
        <option value="SW">SW</option>
        <option value="LS">Lifestyle</option>
      </select>
      <button type="button" className="bd-add-btn" onClick={submit} disabled={!name.trim()}>
        Add
      </button>
    </div>
  );
}

// ---- board ------------------------------------------------------------------

export default function ShortlistBoard({
  seriesNo,
  rows,
  excluded,
  ignored,
  excludedItems = [],
  parentMeta,
  onRowsChange,
  onParentMetaChange,
  onBack,
  onSubmit,
}: BoardProps) {
  const ctx = useMemo(() => makeCtx(seriesNo), [seriesNo]);

  // ---- Scrolling ----
  // Board gets Lenis for smooth VERTICAL row scrolling only.
  // Horizontal scroll is kept in lock-step between the parent board and every
  // open child (subwrap) table: scrolling either one — parent or child — moves
  // both together, instead of each table scrolling independently.
  const boardElRef = useRef<HTMLDivElement | null>(null);
  const subElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const scrollHandlersRef = useRef<Map<HTMLDivElement, () => void>>(new Map());
  const syncingRef = useRef(false);

  const syncScrollLeft = useCallback((source: HTMLDivElement, left: number) => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    const board = boardElRef.current;
    if (board && board !== source && board.scrollLeft !== left) board.scrollLeft = left;
    subElsRef.current.forEach((el) => {
      if (el !== source && el.scrollLeft !== left) el.scrollLeft = left;
    });
    syncingRef.current = false;
  }, []);

  const setBoardRef = useCallback(
    (el: HTMLDivElement | null) => {
      const prevEl = boardElRef.current;
      if (prevEl) {
        const prevHandler = scrollHandlersRef.current.get(prevEl);
        if (prevHandler) prevEl.removeEventListener("scroll", prevHandler);
        scrollHandlersRef.current.delete(prevEl);
      }
      const prevLenis = (setBoardRef as any)._rec as { lenis: Lenis; raf: number } | undefined;
      if (prevLenis) {
        cancelAnimationFrame(prevLenis.raf);
        prevLenis.lenis.destroy();
        (setBoardRef as any)._rec = undefined;
      }
      boardElRef.current = el;
      if (!el) return;
      const content = el.firstElementChild as HTMLElement | null;
      if (content) {
        const lenis = new Lenis({
          wrapper: el,
          content,
          eventsTarget: el,
          orientation: "vertical",
          gestureOrientation: "vertical",
          smoothWheel: true,
          syncTouch: true,
          autoResize: true,
        });
        const rec = { lenis, raf: 0 };
        const loop = (time: number) => {
          lenis.raf(time);
          rec.raf = requestAnimationFrame(loop);
        };
        rec.raf = requestAnimationFrame(loop);
        (setBoardRef as any)._rec = rec;
      }
      const onScroll = () => syncScrollLeft(el, el.scrollLeft);
      el.addEventListener("scroll", onScroll, { passive: true });
      scrollHandlersRef.current.set(el, onScroll);
    },
    [syncScrollLeft],
  );

  const subRefCallbacks = useRef<Map<string, (el: HTMLDivElement | null) => void>>(new Map());

  const getSubRef = useCallback(
    (key: string) => {
      let cb = subRefCallbacks.current.get(key);
      if (cb) return cb;
      cb = (el: HTMLDivElement | null) => {
        const prevEl = subElsRef.current.get(key);
        if (prevEl) {
          const prevHandler = scrollHandlersRef.current.get(prevEl);
          if (prevHandler) prevEl.removeEventListener("scroll", prevHandler);
          scrollHandlersRef.current.delete(prevEl);
          subElsRef.current.delete(key);
        }
        if (!el) return;
        // Open at the same horizontal offset the board (and other children) are at.
        const board = boardElRef.current;
        if (board) el.scrollLeft = board.scrollLeft;
        const onScroll = () => syncScrollLeft(el as HTMLDivElement, (el as HTMLDivElement).scrollLeft);
        el.addEventListener("scroll", onScroll, { passive: true });
        subElsRef.current.set(key, el);
        scrollHandlersRef.current.set(el, onScroll);
      };
      subRefCallbacks.current.set(key, cb);
      return cb;
    },
    [syncScrollLeft],
  );

  useEffect(() => {
    return () => {
      scrollHandlersRef.current.forEach((handler, el) => el.removeEventListener("scroll", handler));
      scrollHandlersRef.current.clear();
      subElsRef.current.clear();
      const prev = (setBoardRef as any)._rec as { lenis: Lenis; raf: number } | undefined;
      if (prev) {
        cancelAnimationFrame(prev.raf);
        prev.lenis.destroy();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("All");
  const [search, setSearch] = useState("");

  // Per-row edit key: parent "p:ID" or sub "s:ID:dfp|ad|shot:idx". Draft + confirm per row.
  type EditTarget =
    | { kind: "parent"; parent: string }
    | { kind: "sub"; parent: string; sub: SubKind; idx?: number };

  const editKeyOf = (t: EditTarget): string =>
    t.kind === "parent"
      ? `p:${t.parent}`
      : t.sub === "shot"
        ? `s:${t.parent}:shot:${t.idx}`
        : `s:${t.parent}:${t.sub}`;

  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [draftRows, setDraftRows] = useState<ShortlistRow[]>(() => cloneRows(rows));
  const [draftMeta, setDraftMeta] = useState<Record<string, ParentMeta>>(() => cloneMetaMap(parentMeta));
  const baselineRows = useRef(cloneRows(rows));
  const baselineMeta = useRef(cloneMetaMap(parentMeta));

  // Shared width tracks — same values drive header AND every body row (locked alignment).
  // Board parent columns = Monday summary (no packed Subitems name list).
  const [parentWidths, setParentWidths] = useState(() => BOARD_PARENT_COLS.map((c) => c.width));
  const [subWidths, setSubWidths] = useState(() => SUB_COLS.map((c) => c.width));

  // If BOARD_PARENT_COLS length changes (hot reload / update), resync widths so
  // header and body never share a mismatched grid track count.
  useEffect(() => {
    setParentWidths((prev) => {
      if (prev.length === BOARD_PARENT_COLS.length) return prev;
      return BOARD_PARENT_COLS.map((c) => c.width);
    });
    setSubWidths((prev) => {
      if (prev.length === SUB_COLS.length) return prev;
      return SUB_COLS.map((c) => c.width);
    });
  }, []);

  const isEditing = editingKey !== null;
  const isRowEditing = (key: string) => editingKey === key;
  const parentKey = (p: string) => `p:${p}`;
  const subKey = (p: string, sub: SubKind, idx?: number) =>
    sub === "shot" ? `s:${p}:shot:${idx}` : `s:${p}:${sub}`;
  const editingLabel = editTarget
    ? editTarget.kind === "parent"
      ? editTarget.parent
      : editTarget.sub === "shot"
        ? `shot in ${editTarget.parent}`
        : editTarget.sub === "dfp"
          ? `Drop for Post (${editTarget.parent})`
          : `Art Direction (${editTarget.parent})`
    : "";

  // Keep draft in sync when not actively editing (e.g. re-parse).
  useEffect(() => {
    if (isEditing) return;
    setDraftRows(cloneRows(rows));
    setDraftMeta(cloneMetaMap(parentMeta));
    baselineRows.current = cloneRows(rows);
    baselineMeta.current = cloneMetaMap(parentMeta);
  }, [rows, parentMeta, isEditing]);

  const liveRows = isEditing ? draftRows : rows;
  const liveMeta = isEditing ? draftMeta : parentMeta;
  const groups = useMemo(() => groupRows(liveRows), [liveRows]);

  const counts = useMemo(() => {
    let sw = 0;
    let ls = 0;
    liveRows.forEach((r) => (r.assetCategory === "2D Lifestyle Shot" ? ls++ : sw++));
    return { sw, ls };
  }, [liveRows]);

  const showExcluded = filter === "Excluded";

  const q = search.trim().toLowerCase();
  const view = useMemo(() => {
    if (showExcluded) return [];
    return groups
      .map((g) => {
        const keep = g.indices.filter((idx) => {
          const r = liveRows[idx];
          if (filter !== "All" && r.assetCategory !== filter) return false;
          if (q && !r.fileName.toLowerCase().includes(q) && !g.parent.toLowerCase().includes(q)) return false;
          return true;
        });
        return { g, keep };
      })
      .filter(({ g, keep }) => keep.length > 0 || (!q && filter === "All" && g.indices.length === 0));
  }, [groups, liveRows, filter, q, showExcluded]);

  const shotSuggestions = useMemo(
    () => Array.from(new Set(liveRows.map((r) => r.fileName).filter(Boolean))),
    [liveRows]
  );

  const bestSuggestion = useCallback(
    (typed: string, current: string, parent: string) => {
      const q = typed.trim().toUpperCase();
      if (q.length < 2) return "";
      const parentNames = groupRows(liveRows).find((g) => g.parent === parent)?.rows.map((r) => r.fileName) ?? [];
      const pool = [...parentNames, ...shotSuggestions];
      return pool.find((n) => n !== current && n.toUpperCase().startsWith(q) && n.toUpperCase() !== q) ?? "";
    },
    [liveRows, shotSuggestions]
  );

  const excludedView = useMemo(() => {
    if (!showExcluded) return [];
    return excludedItems.filter((it) => {
      if (!q) return true;
      return (
        it.num.toLowerCase().includes(q) ||
        it.desc.toLowerCase().includes(q) ||
        it.status.toLowerCase().includes(q) ||
        it.type.toLowerCase().includes(q)
      );
    });
  }, [showExcluded, excludedItems, q]);

  const metaOf = (p: string) => liveMeta[p] ?? emptyMeta();
  const setMeta = (p: string, patch: (m: ParentMeta) => ParentMeta) =>
    setDraftMeta((prev) => ({ ...prev, [p]: patch(prev[p] ?? emptyMeta()) }));

  const setParentField = (p: string, header: string, v: string) => {
    if (!isRowEditing(parentKey(p))) return;
    setMeta(p, (m) => ({ ...m, fields: { ...m.fields, [header]: v } }));
  };

  const setSubField = (g: ParentGroup, kind: SubKind, header: string, v: string, idx?: number) => {
    if (!isRowEditing(subKey(g.parent, kind, idx))) return;
    if (kind === "shot" && idx !== undefined) {
      setDraftRows((prev) => {
        const next = prev.slice();
        const r = next[idx];
        next[idx] =
          header === "Name" ? { ...r, fileName: v } : { ...r, fields: { ...(r.fields ?? {}), [header]: v } };
        return next;
      });
      return;
    }
    const key = kind === "dfp" ? "dfp" : "ad";
    setMeta(g.parent, (m) => ({ ...m, [key]: { ...m[key], [header]: v } }));
  };

  const deleteShot = (parent: string, idx: number) => {
    // Allowed only while that shot row is being edited
    if (!isRowEditing(subKey(parent, "shot", idx))) return;
    setDraftRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const addShot = (g: ParentGroup, name: string, lifestyle: boolean) => {
    // Add is available when any row under this parent is being edited (parent or sub)
    if (!editTarget || editTarget.parent !== g.parent) return;
    setDraftRows((prev) => {
      const groupsNow = groupRows(prev);
      const cur = groupsNow.find((x) => x.parent === g.parent);
      if (!cur) return prev;
      const tmpl = cur.rows[0] ?? prev[0];
      if (!tmpl) return prev;
      const row: ShortlistRow = {
        ...tmpl,
        fileName: name,
        assetCategory: lifestyle ? "2D Lifestyle Shot" : "2D Sweep",
        status: false,
        fields: {},
      };
      const at = (cur.indices[cur.indices.length - 1] ?? -1) + 1;
      return [...prev.slice(0, at), row, ...prev.slice(at)];
    });
  };

  const startEdit = (target: EditTarget) => {
    const key = editKeyOf(target);
    if (isEditing && editingKey !== key) return;
    baselineRows.current = cloneRows(rows);
    baselineMeta.current = cloneMetaMap(parentMeta);
    setDraftRows(cloneRows(rows));
    setDraftMeta(cloneMetaMap(parentMeta));
    setEditingKey(key);
    setEditTarget(target);
    setExpanded((s) => new Set(s).add(target.parent));
    setConfirmOpen(false);
  };

  const cancelEdit = () => {
    setDraftRows(cloneRows(baselineRows.current));
    setDraftMeta(cloneMetaMap(baselineMeta.current));
    setEditingKey(null);
    setEditTarget(null);
    setConfirmOpen(false);
  };

  const requestConfirm = () => setConfirmOpen(true);

  const applyConfirm = () => {
    onRowsChange(cloneRows(draftRows));
    onParentMetaChange(cloneMetaMap(draftMeta));
    baselineRows.current = cloneRows(draftRows);
    baselineMeta.current = cloneMetaMap(draftMeta);
    setEditingKey(null);
    setEditTarget(null);
    setConfirmOpen(false);
  };

  const toggle = (p: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n;
    });
  const isOpen = (p: string) =>
    (editTarget?.parent === p) || expanded.has(p) || (!!q && view.some((v) => v.g.parent === p));

  const resizeParent = useCallback((i: number, dx: number) => {
    setParentWidths((prev) => {
      const base = BOARD_PARENT_COLS.map((c, idx) => prev[idx] ?? c.width);
      base[i] = Math.max(MIN_COL, Math.round(base[i]! + dx));
      return base;
    });
  }, []);
  const resizeSub = useCallback((i: number, dx: number) => {
    setSubWidths((prev) => {
      const base = SUB_COLS.map((c, idx) => prev[idx] ?? c.width);
      base[i] = Math.max(MIN_COL, Math.round(base[i]! + dx));
      return base;
    });
  }, []);

  // Fixed pixel tracks shared by header + every body row so columns stay aligned.
  // Edit col wide enough for chevron + pencil, or confirm + cancel, without crush.
  const EDIT_COL = 104;
  const SUB_EDIT_COL = 76;
  const DEL_COL = 40;
  // Minimum width of the trailing empty "filler" column on the parent table
  // (see parentGrid below) so it still reads as a real bordered column even
  // when there's little/no leftover space to stretch into.
  const TAIL_COL = 40;

  // Always derive tracks from BOARD_PARENT_COLS length so header cell count == body cell count.
  const parentWidthsAligned = useMemo(
    () =>
      BOARD_PARENT_COLS.map((c, i) =>
        Math.max(MIN_COL, parentWidths[i] ?? c.width)
      ),
    [parentWidths]
  );
  const subWidthsAligned = useMemo(
    () => SUB_COLS.map((c, i) => Math.max(MIN_COL, subWidths[i] ?? c.width)),
    [subWidths]
  );

  const parentTrack = useMemo(
    () => parentWidthsAligned.map((w) => `${w}px`).join(" "),
    [parentWidthsAligned]
  );
  // Trailing flexible column: when the board is wider than the table content,
  // this stretches to fill the leftover space with one more bordered (empty)
  // column instead of leaving a blank, column-less strip after the last header.
  const parentGrid = useMemo(
    () => `${EDIT_COL}px ${parentTrack} minmax(${TAIL_COL}px, 1fr)`,
    [parentTrack]
  );
  const parentTableWidth = useMemo(
    () => EDIT_COL + parentWidthsAligned.reduce((a, b) => a + b, 0) + TAIL_COL,
    [parentWidthsAligned]
  );
  const subTrack = useMemo(
    () => subWidthsAligned.map((w) => `${w}px`).join(" "),
    [subWidthsAligned]
  );
  // DEL_COL itself stretches to absorb leftover board width (same reasoning
  // as parentGrid's trailing track), so it continues to double as the delete
  // button column while also closing the gap after the last real column.
  const subGrid = useMemo(
    () => `${SUB_EDIT_COL}px ${subTrack} minmax(${DEL_COL}px, 1fr)`,
    [subTrack]
  );
  const subTableWidth = useMemo(
    () => SUB_EDIT_COL + subWidthsAligned.reduce((a, b) => a + b, 0) + DEL_COL,
    [subWidthsAligned]
  );
  // Parent rows and child (sub) rows scroll together inside the SAME .bd-board
  // scroll container, so they must all share one common total width — otherwise
  // whichever table has fewer columns (usually the parent) ends its row short
  // while the board keeps scrolling to match the wider table, exposing raw
  // white background past the end of the shorter row. Use the wider of the
  // two natural totals (or 100% of the board, whichever is larger) for both,
  // so every row's trailing filler column absorbs exactly the same leftover
  // space and both tables' right edges line up.
  const sharedTableWidth = useMemo(
    () => Math.max(parentTableWidth, subTableWidth),
    [parentTableWidth, subTableWidth]
  );
  // Use width:100% + min-width (not the CSS max() function) — more reliably
  // fills every last pixel of the board's content box, including whatever
  // the browser reserves for its own scrollbar gutter, across browsers.
  const tableWidthStyle = useMemo(
    () => ({ width: `${sharedTableWidth}px`, minWidth: `${sharedTableWidth}px` }),
    [sharedTableWidth]
  );

  return (
    <>
      <div className="shortlist-panel bd-panel">
        <div className="shortlist-heading-row">
          <div>
            <p className="step-eyebrow">Step 4 of 5</p>
            <p className="wizard-title" style={{ margin: 0, textAlign: "left" }}>
              Shot-list — {ctx.series || "—"}
            </p>
            {isEditing && (
              <p className="bd-edit-hint">
                Editing <strong>{editingLabel}</strong> — confirm or cancel on that row.
              </p>
            )}
          </div>
        </div>

        <div className="stat-grid">
          <div className="stat-box">
            <div className="stat-box-n">{groups.length}</div>
            <div className="stat-box-l">Items</div>
          </div>
          <div className="stat-box">
            <div className="stat-box-n">{liveRows.length}</div>
            <div className="stat-box-l">Shotlists</div>
          </div>
          <div
            className={`stat-box stat-box-sweep ${filter === "2D Sweep" ? "stat-box-active" : ""}`}
            role="button"
            onClick={() => setFilter(filter === "2D Sweep" ? "All" : "2D Sweep")}
          >
            <div className="stat-box-n">{counts.sw}</div>
            <div className="stat-box-l">2D Sweep</div>
          </div>
          <div
            className={`stat-box stat-box-lifestyle ${filter === "2D Lifestyle Shot" ? "stat-box-active" : ""}`}
            role="button"
            onClick={() => setFilter(filter === "2D Lifestyle Shot" ? "All" : "2D Lifestyle Shot")}
          >
            <div className="stat-box-n">{counts.ls}</div>
            <div className="stat-box-l">2D Lifestyle</div>
          </div>
          {excluded > 0 && (
            <div
              className={`stat-box stat-box-warn ${filter === "Excluded" ? "stat-box-active" : ""}`}
              role="button"
              onClick={() => setFilter(filter === "Excluded" ? "All" : "Excluded")}
              title="Show excluded items"
            >
              <div className="stat-box-n">{excluded}</div>
              <div className="stat-box-l">Excluded</div>
            </div>
          )}
        </div>

        <div className="shortlist-toolbar">
          <div className="filter-chips">
            {FILTERS.map((f) => {
              if (f.key === "Excluded" && excluded <= 0) return null;
              return (
                <button
                  key={f.key}
                  type="button"
                  className={`filter-chip ${filter === f.key ? "active" : ""}${f.key === "Excluded" ? " filter-chip-warn" : ""}`}
                  onClick={() => setFilter(f.key)}
                >
                  {f.key === "Excluded" ? `Excluded (${excluded})` : f.label}
                </button>
              );
            })}
            {!showExcluded && (
              <>
                <button type="button" className="filter-chip" onClick={() => setExpanded(new Set(groups.map((g) => g.parent)))}>
                  Expand all
                </button>
                <button type="button" className="filter-chip" onClick={() => setExpanded(new Set())}>
                  Collapse all
                </button>
              </>
            )}
          </div>
          <div className="shortlist-toolbar-search">
            <div style={{ position: "relative" }}>
              <Search
                size={14}
                style={{ position: "absolute", left: "0.6rem", top: "50%", transform: "translateY(-50%)", color: "var(--ink-soft)" }}
              />
              <input
                className="shortlist-search"
                style={{ paddingLeft: "1.8rem" }}
                placeholder={showExcluded ? "Search excluded item, status, type…" : "Search item or shot name"}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {showExcluded ? (
          <div className="bd-wrap">
            <div className="bd-group-title">
              EXCLUDED — {ctx.series || "series"}
              <span>
                {excludedView.length}
                {excludedItems.length !== excludedView.length ? ` of ${excludedItems.length}` : ""} items · status not N/C
              </span>
            </div>
            {excludedItems.length === 0 ? (
              <div className="empty-shortlist-note">
                <p>
                  <strong>No excluded item details.</strong>{" "}
                  {excluded > 0
                    ? `${excluded} row${excluded !== 1 ? "s were" : " was"} counted as excluded, but item numbers weren't available on those rows.`
                    : "Nothing was excluded from this PIM export."}
                </p>
              </div>
            ) : excludedView.length === 0 ? (
              <p className="empty-row-note">No excluded items match this search.</p>
            ) : (
              <div className="bd-excluded-table-wrap">
                <table className="bd-excluded-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Type</th>
                      <th>Description</th>
                      <th>PIM Status</th>
                      <th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {excludedView.map((it) => (
                      <tr key={`${it.num}-${it.status}-${it.type}`}>
                        <td className="bd-excluded-num">{it.num || "—"}</td>
                        <td>{it.type || "—"}</td>
                        <td className="bd-excluded-desc" title={it.desc}>
                          {it.desc || "—"}
                        </td>
                        <td>
                          <span className="bd-excluded-status">{statusLabel(it.status)}</span>
                        </td>
                        <td className="bd-excluded-reason">Not New / Current</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {ignored > 0 && (
              <p className="bd-excluded-footnote">
                Also ignored (noise / room bundles): <strong>{ignored}</strong>
              </p>
            )}
          </div>
        ) : rows.length === 0 ? (
          <div className="empty-shortlist-note">
            <p>
              <strong>No shots were generated.</strong>{" "}
              {excluded > 0
                ? `${excluded} row${excluded !== 1 ? "s" : ""} in this PIM export ${excluded !== 1 ? "were" : "was"} excluded — their ItemStatus wasn't N (New) or C (Current).`
                : "The PIM export didn't contain any Item or Kit rows this engine recognizes."}
              {ignored > 0 && ` ${ignored} row${ignored !== 1 ? "s" : ""} were also ignored.`}
            </p>
          </div>
        ) : (
          <div className="bd-wrap">
            <div className="bd-group-title">
              SHORTLIST {ctx.series}
              <span>
                {groups.length} Items / {liveRows.length} Shotlists
              </span>
            </div>
            <div className="bd-board" ref={setBoardRef}>
              <div
                className="bd-table-lock"
                style={tableWidthStyle}
              >
                <div
                  className="bd-row bd-head"
                  style={{ gridTemplateColumns: parentGrid, ...tableWidthStyle }}
                >
                  <div className="bd-cell bd-sticky0 bd-actions-head">Edit</div>
                  {BOARD_PARENT_COLS.map((c, i) => {
                    // Monday parent headers: Name shows as Item; every other header
                    // (including PM) must render its own label — never leave blank.
                    const label = i === 0 ? "Item" : c.header;
                    return (
                      <div
                        key={c.header + i}
                        className={`bd-cell bd-head-cell${i === 0 ? " bd-sticky1" : ""}${c.header === "PM" ? " bd-head-pm" : ""}`}
                        title={label}
                      >
                        <span className="bd-head-label">{label}</span>
                        <ColResizeHandle onDrag={(dx) => resizeParent(i, dx)} />
                      </div>
                    );
                  })}
                  <div className="bd-cell" />
                </div>

                {view.map(({ g, keep }) => {
                  const meta = metaOf(g.parent);
                  const open = isOpen(g.parent);
                  const pKey = parentKey(g.parent);
                  const editingParentRow = isRowEditing(pKey);
                  const canAddUnderParent = !!editTarget && editTarget.parent === g.parent;
                  return (
                    <Fragment key={g.parent}>
                      <div
                        className={`bd-row bd-parent ${open ? "open" : ""} ${editingParentRow ? "bd-row-editing" : ""}`}
                        style={{ gridTemplateColumns: parentGrid, ...tableWidthStyle }}
                      >
                        <div className="bd-cell bd-sticky0 bd-row-actions">
                          <button
                            type="button"
                            className="bd-toggle"
                            onClick={() => toggle(g.parent)}
                            aria-expanded={open}
                            aria-label={`${open ? "Collapse" : "Expand"} ${g.parent}`}
                          >
                            {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          </button>
                          {!editingParentRow ? (
                            <button
                              type="button"
                              className="bd-row-edit"
                              onClick={() => startEdit({ kind: "parent", parent: g.parent })}
                              disabled={isEditing}
                              title={isEditing ? `Finish editing ${editingLabel} first` : `Edit ${g.parent}`}
                              aria-label={`Edit ${g.parent}`}
                            >
                              <Pencil size={13} />
                            </button>
                          ) : (
                            <div className="bd-row-edit-live">
                              <button
                                type="button"
                                className="bd-row-confirm"
                                onClick={requestConfirm}
                                title="Confirm changes"
                                aria-label="Confirm changes"
                              >
                                <Check size={13} />
                              </button>
                              <button
                                type="button"
                                className="bd-row-cancel"
                                onClick={cancelEdit}
                                title="Cancel edits"
                                aria-label="Cancel edits"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                        {BOARD_PARENT_COLS.map((c, i) => {
                          const v = parentValue(c.header, g, meta, ctx);
                          if (i === 0)
                            return (
                              <div key={i} className="bd-cell bd-sticky1 bd-name">
                                <span className="bd-name-text">{g.parent}</span>
                                <span className="bd-count">{g.rows.length + 2}</span>
                              </div>
                            );
                          return (
                            <div
                              key={i}
                              className={`bd-cell${c.kind === "person" ? " bd-cell-center" : ""}`}
                            >
                              <Cell
                                def={c}
                                value={v}
                                editable={editingParentRow}
                                onChange={
                                  c.kind === "computed" ? undefined : (nv) => setParentField(g.parent, c.header, nv)
                                }
                              />
                            </div>
                          );
                        })}
                        <div className="bd-cell" />
                      </div>

                      {open && (
                        <div className="bd-subwrap" ref={getSubRef(g.parent)}>
                          {/* One shared grid template on header + every child — no per-cell widths */}
                          <div className="bd-sub" style={tableWidthStyle}>
                            <div
                              className="bd-row bd-subhead"
                              style={{ gridTemplateColumns: subGrid, ...tableWidthStyle }}
                            >
                              <div className="bd-cell bd-sub-edit-head">Edit</div>
                              {SUB_COLS.map((c, i) => (
                                <div
                                  key={i}
                                  className={`bd-cell bd-head-cell${i === 0 ? " bd-sticky-sub" : ""}`}
                                  title={c.header}
                                >
                                  <span className="bd-head-label">{i === 0 ? "Shotlist" : c.header}</span>
                                  <ColResizeHandle onDrag={(dx) => resizeSub(i, dx)} />
                                </div>
                              ))}
                              <div className="bd-cell" />
                            </div>

                            {(
                              [
                                { kind: "dfp" as SubKind },
                                { kind: "ad" as SubKind },
                                ...keep.map((idx) => ({ kind: "shot" as SubKind, idx })),
                              ] as { kind: SubKind; idx?: number }[]
                            ).map((s) => {
                              const row = s.idx !== undefined ? liveRows[s.idx] : undefined;
                              const sKey = subKey(g.parent, s.kind, s.idx);
                              const editingSub = isRowEditing(sKey);
                              return (
                                <div
                                  key={s.kind === "shot" ? `s${s.idx}` : s.kind}
                                  className={`bd-row bd-subrow bd-tree-child ${s.kind !== "shot" ? "fixed" : ""} ${editingSub ? "bd-row-editing" : ""}`}
                                  style={{ gridTemplateColumns: subGrid, ...tableWidthStyle }}
                                >
                                  <div className="bd-cell bd-sub-edit-cell">
                                    {!editingSub ? (
                                      <button
                                        type="button"
                                        className="bd-row-edit"
                                        onClick={() =>
                                          startEdit({
                                            kind: "sub",
                                            parent: g.parent,
                                            sub: s.kind,
                                            idx: s.idx,
                                          })
                                        }
                                        disabled={isEditing}
                                        title={
                                          isEditing
                                            ? `Finish editing ${editingLabel} first`
                                            : `Edit this row`
                                        }
                                        aria-label="Edit row"
                                      >
                                        <Pencil size={13} />
                                      </button>
                                    ) : (
                                      <div className="bd-row-edit-live">
                                        <button
                                          type="button"
                                          className="bd-row-confirm"
                                          onClick={requestConfirm}
                                          title="Confirm changes"
                                          aria-label="Confirm changes"
                                        >
                                          <Check size={13} />
                                        </button>
                                        <button
                                          type="button"
                                          className="bd-row-cancel"
                                          onClick={cancelEdit}
                                          title="Cancel edits"
                                          aria-label="Cancel edits"
                                        >
                                          <X size={13} />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  {SUB_COLS.map((c, i) => {
                                    const v = subValue(s.kind, c.header, g, meta, ctx, row);
                                    if (c.kind === "name") {
                                      return (
                                        <div key={i} className="bd-cell bd-sticky-sub">
                                          {s.kind === "shot" ? (
                                            editingSub ? (
                                              <ShotNameEditor
                                                value={v}
                                                suggestion={bestSuggestion(v, row?.fileName ?? "", g.parent)}
                                                onChange={(nv) => setSubField(g, "shot", "Name", nv, s.idx)}
                                              />
                                            ) : (
                                              <span className="bd-shot-name bd-shot-name-ro" title={v}>
                                                {v}
                                              </span>
                                            )
                                          ) : (
                                            <span className="bd-fixed-name">{v}</span>
                                          )}
                                        </div>
                                      );
                                    }
                                    return (
                                      <div
                                        key={i}
                                        className={`bd-cell${c.kind === "person" || c.header === "Assigned To" ? " bd-cell-center" : ""}`}
                                      >
                                        <Cell
                                          def={c}
                                          value={v}
                                          editable={editingSub}
                                          onChange={
                                            c.kind === "computed"
                                              ? undefined
                                              : (nv) => setSubField(g, s.kind, c.header, nv, s.idx)
                                          }
                                        />
                                      </div>
                                    );
                                  })}
                                  <div className="bd-cell">
                                    {editingSub && s.kind === "shot" && s.idx !== undefined && (
                                      <button
                                        type="button"
                                        className="bd-del"
                                        onClick={() => deleteShot(g.parent, s.idx!)}
                                        aria-label={`Delete ${row?.fileName}`}
                                      >
                                        <X size={14} />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                            <AddShotRow enabled={canAddUnderParent} onAdd={(n, ls) => addShot(g, n, ls)} />
                          </div>
                        </div>
                      )}
                    </Fragment>
                  );
                })}
              </div>
              {view.length === 0 && <p className="empty-row-note">No shots match this filter/search.</p>}
            </div>
          </div>
        )}
      </div>

      {confirmOpen && (
        <div className="bd-confirm-backdrop" role="presentation" onClick={() => setConfirmOpen(false)}>
          <div
            className="bd-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bd-confirm-title"
            onClick={(e) => e.stopPropagation()}
          >
            <p id="bd-confirm-title" className="bd-confirm-title">
              Confirm changes to {editingLabel}?
            </p>
            <p className="bd-confirm-body">
              Apply your edits for this row? Nothing is saved until you confirm.
            </p>
            <div className="bd-confirm-actions">
              <button type="button" className="btn-ashley-outline" onClick={() => setConfirmOpen(false)}>
                Keep editing
              </button>
              <button type="button" className="btn-ashley-primary" onClick={applyConfirm}>
                <Check size={14} /> Yes, apply changes
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="wizard-actions">
        <button className="btn-ashley-outline" onClick={onBack} disabled={isEditing}>
          Back
        </button>
        <button className="btn-ashley-primary" onClick={onSubmit} disabled={isEditing}>
          Submit
        </button>
      </div>
    </>
  );
}
