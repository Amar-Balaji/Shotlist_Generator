"use client";

import { useMemo, useState } from "react";
import { Search, Plus } from "lucide-react";
import { ShortlistRow } from "../../lib/types";
import { classifyBucket, ShortlistBucket } from "../../lib/shortlistFilters";

const FILTERS: { key: "All" | ShortlistBucket; label: string }[] = [
  { key: "All", label: "All" },
  { key: "Sweeps", label: "2D Sweep" },
  { key: "Lifestyle", label: "2D Lifestyle" },
  { key: "Packages", label: "Packages" },
];

const ASSET_TYPE_OPTIONS = ["2D Sweep", "2D Lifestyle Shot", "SW Package"];
const IMAGE_TEAM_OPTIONS = ["AI", "CGI", "POST"];
const SUGGESTION_LIMIT = 12;

function uniqueValues(rows: ShortlistRow[], pick: (r: ShortlistRow) => string | undefined): string[] {
  const set = new Set<string>();
  rows.forEach((r) => {
    const v = (pick(r) || "").trim();
    if (v) set.add(v);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function filterSuggestions(all: string[], query: string): string[] {
  const q = query.trim().toLowerCase();
  const matches = q ? all.filter((v) => v.toLowerCase().includes(q)) : all;
  return matches.slice(0, SUGGESTION_LIMIT);
}

function AutocompleteInput({
  value,
  onChange,
  options,
  placeholder,
  onEnter,
  withSearchIcon,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder: string;
  onEnter?: () => void;
  withSearchIcon?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const suggestions = filterSuggestions(options, value);

  return (
    <div className="manual-autocomplete">
      {withSearchIcon && (
        <Search
          size={14}
          style={{
            position: "absolute",
            left: "0.6rem",
            top: "50%",
            transform: "translateY(-50%)",
            color: "var(--ink-soft)",
            pointerEvents: "none",
            zIndex: 1,
          }}
        />
      )}
      <input
        className="shortlist-search"
        style={withSearchIcon ? { paddingLeft: "1.8rem" } : undefined}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            setOpen(false);
            onEnter?.();
          }
          if (e.key === "Escape") setOpen(false);
        }}
        autoComplete="off"
      />
      {open && suggestions.length > 0 && (
        <ul className="manual-autocomplete-list">
          {suggestions.map((s) => (
            <li key={s}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(s);
                  setOpen(false);
                }}
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface Step4Props {
  seriesNo: string;
  rows: ShortlistRow[];
  excluded: number;
  ignored: number;
  onBack: () => void;
  onSubmit: () => void;
  onAddManualRow: (row: ShortlistRow) => void;
}

export default function Step4ShortlistTable({
  seriesNo,
  rows,
  excluded,
  ignored,
  onBack,
  onSubmit,
  onAddManualRow,
}: Step4Props) {
  const [activeFilter, setActiveFilter] = useState<"All" | ShortlistBucket>("All");
  const [teamFilter, setTeamFilter] = useState("");
  const [search, setSearch] = useState("");
  const [showManualForm, setShowManualForm] = useState(false);

  const [manualFileName, setManualFileName] = useState("");
  const [manualSeries, setManualSeries] = useState(seriesNo.trim().toUpperCase());
  const [manualItemRef, setManualItemRef] = useState("");
  const [manualAssetType, setManualAssetType] = useState(ASSET_TYPE_OPTIONS[0]);
  const [manualStreamline, setManualStreamline] = useState("");
  const [manualImageTeam, setManualImageTeam] = useState("");
  const [manualModelExists, setManualModelExists] = useState(false);

  const counts = useMemo(() => {
    const c: Record<ShortlistBucket, number> = { Sweeps: 0, Lifestyle: 0, Packages: 0 };
    rows.forEach((r) => {
      c[classifyBucket(r)] += 1;
    });
    return c;
  }, [rows]);

  const showStreamline = rows.some((r) => r.streamline !== undefined);
  const showImageTeam = rows.some((r) => r.imageTeam !== undefined);

  const teamOptions = useMemo(() => {
    const fromRows = uniqueValues(rows, (r) => r.imageTeam);
    return Array.from(new Set([...IMAGE_TEAM_OPTIONS, ...fromRows]));
  }, [rows]);
  const fileNameOptions = useMemo(() => uniqueValues(rows, (r) => r.fileName), [rows]);
  const seriesOptions = useMemo(() => uniqueValues(rows, (r) => r.series), [rows]);
  const itemRefOptions = useMemo(() => uniqueValues(rows, (r) => r.itemRef), [rows]);
  const assetTypeOptions = useMemo(() => {
    const fromRows = uniqueValues(rows, (r) => r.assetCategory);
    return Array.from(new Set([...ASSET_TYPE_OPTIONS, ...fromRows]));
  }, [rows]);
  const streamlineOptions = useMemo(() => uniqueValues(rows, (r) => r.streamline), [rows]);

  const visibleRows = useMemo(() => {
    return rows.filter((r) => {
      if (activeFilter !== "All" && classifyBucket(r) !== activeFilter) {
        return false;
      }
      if (teamFilter.trim() && !(r.imageTeam || "").toLowerCase().includes(teamFilter.trim().toLowerCase())) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          r.fileName.toLowerCase().includes(q) ||
          r.itemRef.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rows, activeFilter, teamFilter, search]);

  const handleAddManualRow = () => {
    const fileName = manualFileName.trim();
    if (!fileName) return;

    const seriesVal = manualSeries.trim().toUpperCase();
    const itemRefVal = manualItemRef.trim();
    const streamlineVal = manualStreamline.trim();
    const assetType = manualAssetType.trim() || ASSET_TYPE_OPTIONS[0];
    const imageTeam = manualImageTeam.trim();

    onAddManualRow({
      fileName,
      series: seriesVal,
      itemRef: itemRefVal,
      status: manualModelExists,
      assetCategory: assetType as ShortlistRow["assetCategory"],
      streamline: showStreamline ? streamlineVal || undefined : undefined,
      imageTeam: showImageTeam ? imageTeam || undefined : undefined,
    });

    setManualFileName("");
    setManualItemRef("");
    setManualStreamline("");
    setManualModelExists(false);
    setShowManualForm(false);
  };

  return (
    <>
      <div className="shortlist-panel">
        <div className="shortlist-heading-row">
          <div>
            <p className="step-eyebrow">Step 4 of 5</p>
            <p className="wizard-title" style={{ margin: 0, textAlign: "left" }}>
              Shot-list — {seriesNo.trim().toUpperCase() || "—"}
            </p>
          </div>
        </div>

        <div className="stat-grid">
          <div className="stat-box">
            <div className="stat-box-n">{rows.length}</div>
            <div className="stat-box-l">Total</div>
          </div>
          <div
            className={`stat-box stat-box-sweep ${activeFilter === "Sweeps" ? "stat-box-active" : ""}`}
            role="button"
            onClick={() => setActiveFilter(activeFilter === "Sweeps" ? "All" : "Sweeps")}
          >
            <div className="stat-box-n">{counts.Sweeps}</div>
            <div className="stat-box-l">2D Sweep</div>
          </div>
          <div
            className={`stat-box stat-box-lifestyle ${activeFilter === "Lifestyle" ? "stat-box-active" : ""}`}
            role="button"
            onClick={() => setActiveFilter(activeFilter === "Lifestyle" ? "All" : "Lifestyle")}
          >
            <div className="stat-box-n">{counts.Lifestyle}</div>
            <div className="stat-box-l">2D Lifestyle</div>
          </div>
          {counts.Packages > 0 && (
            <div
              className={`stat-box ${activeFilter === "Packages" ? "stat-box-active" : ""}`}
              role="button"
              onClick={() => setActiveFilter(activeFilter === "Packages" ? "All" : "Packages")}
            >
              <div className="stat-box-n">{counts.Packages}</div>
              <div className="stat-box-l">Packages</div>
            </div>
          )}
          {excluded > 0 && (
            <div className="stat-box stat-box-warn">
              <div className="stat-box-n">{excluded}</div>
              <div className="stat-box-l">Excluded</div>
            </div>
          )}
        </div>

        <div className="shortlist-toolbar">
          <div className="filter-chips">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                className={`filter-chip ${activeFilter === f.key ? "active" : ""}`}
                onClick={() => setActiveFilter(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="shortlist-toolbar-search">
            {showImageTeam && (
              <AutocompleteInput
                placeholder="Image Team"
                value={teamFilter}
                onChange={setTeamFilter}
                options={teamOptions}
                withSearchIcon
              />
            )}

            <div style={{ position: "relative" }}>
              <Search
                size={14}
                style={{
                  position: "absolute",
                  left: "0.6rem",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--ink-soft)",
                }}
              />
              <input
                className="shortlist-search"
                style={{ paddingLeft: "1.8rem" }}
                placeholder="Search file name or item ref"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="empty-shortlist-note">
            <p>
              <strong>No shots were generated.</strong>{" "}
              {excluded > 0
                ? `${excluded} row${excluded !== 1 ? "s" : ""} in this PIM export ${excluded !== 1 ? "were" : "was"} excluded — their ItemStatus wasn't N (New) or C (Current). Check that column in the source file.`
                : "The PIM export didn't contain any Item or Kit rows this engine recognizes."}
              {ignored > 0 &&
                ` ${ignored} row${ignored !== 1 ? "s" : ""} were also ignored (room bundles / rework rows).`}
            </p>
          </div>
        ) : (
          <div className="shortlist-table-wrap">
            <table className="shortlist-table">
              <thead>
                <tr>
                  <th>Image File Name</th>
                  <th>Series</th>
                  <th>Kit Components - APK - PKG - Info</th>
                  <th>Model Exists</th>
                  <th>Asset Type</th>
                  {showStreamline && <th>Streamline Project</th>}
                  {showImageTeam && <th>Image Team</th>}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((r, i) => (
                  <tr key={i}>
                    <td className="cell-mono">{r.fileName}</td>
                    <td className="cell-mono">{r.series}</td>
                    <td className="cell-mono">{r.itemRef || "—"}</td>
                    <td>{r.status ? "✓" : "—"}</td>
                    <td>{r.assetCategory}</td>
                    {showStreamline && <td className="cell-mono">{r.streamline || "—"}</td>}
                    {showImageTeam && <td>{r.imageTeam || "—"}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {visibleRows.length === 0 && (
              <p className="empty-row-note">No shots match this filter/search.</p>
            )}
          </div>
        )}

        <div className="manual-row-add">
          {!showManualForm ? (
            <button
              type="button"
              className="btn-ashley-outline"
              onClick={() => setShowManualForm(true)}
            >
              <Plus size={14} style={{ marginRight: "0.35rem" }} />
              Add Manual Shot List
            </button>
          ) : (
            <div className="manual-row-add-panel">
              <div className="manual-row-add-panel-header">
                <p className="manual-row-add-label">Add a manual shot row</p>
                <button
                  type="button"
                  className="manual-row-add-close"
                  onClick={() => setShowManualForm(false)}
                  aria-label="Close"
                >
                  ×
                </button>
              </div>
              <div className="manual-row-add-fields">
                <div className="manual-row-add-fields-grid">
                  <AutocompleteInput
                    placeholder="Image File Name"
                    value={manualFileName}
                    onChange={setManualFileName}
                    options={fileNameOptions}
                    onEnter={handleAddManualRow}
                  />
                  <AutocompleteInput
                    placeholder="Series"
                    value={manualSeries}
                    onChange={setManualSeries}
                    options={seriesOptions}
                  />
                  <AutocompleteInput
                    placeholder="Kit Components - APK - PKG - Info"
                    value={manualItemRef}
                    onChange={setManualItemRef}
                    options={itemRefOptions}
                  />
                  <label className="manual-model-exists">
                    <input
                      type="checkbox"
                      checked={manualModelExists}
                      onChange={(e) => setManualModelExists(e.target.checked)}
                    />
                    Model Exists
                  </label>

                  <AutocompleteInput
                    placeholder="Asset Type"
                    value={manualAssetType}
                    onChange={setManualAssetType}
                    options={assetTypeOptions}
                  />

                  {showStreamline && (
                    <AutocompleteInput
                      placeholder="Streamline Project"
                      value={manualStreamline}
                      onChange={setManualStreamline}
                      options={streamlineOptions}
                    />
                  )}

                  {showImageTeam && (
                    <AutocompleteInput
                      placeholder="Image Team"
                      value={manualImageTeam}
                      onChange={setManualImageTeam}
                      options={teamOptions}
                    />
                  )}
                </div>

                <div className="manual-row-add-actions">
                  <button type="button" className="btn-ashley-primary" onClick={handleAddManualRow}>
                    <Plus size={14} style={{ marginRight: "0.35rem" }} />
                    Add
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="wizard-actions">
        <button className="btn-ashley-outline" onClick={onBack}>
          Back
        </button>
        <button className="btn-ashley-primary" onClick={onSubmit}>
          Submit
        </button>
      </div>
    </>
  );
}
