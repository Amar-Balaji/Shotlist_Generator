"use client";
import { useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import { RequestCategory, ShortlistRow, toEngineProject } from "../../lib/types";
import type { ParentMeta } from "../../lib/boardColumns";
import { exportShotlist } from "../../lib/pimApi";
import SuccessCheck from "./SuccessCheck";
interface Step5Props {
  rows: ShortlistRow[];
  seriesNo: string;
  category: RequestCategory;
  parentMeta?: Record<string, ParentMeta>;
  onBack: () => void;
  onStartNew: () => void;
}
export default function Step5Download({
  rows,
  seriesNo,
  category,
  parentMeta = {},
  onBack,
  onStartNew,
}: Step5Props) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState("");
  const handleDownload = async () => {
    const project = toEngineProject(category);
    if (!project) return;
    setIsDownloading(true);
    setError("");
    try {
      await exportShotlist(project, seriesNo, rows, parentMeta);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export the shot-list.");
    } finally {
      setIsDownloading(false);
    }
  };
  return (
    <div className="download-screen">
      <p className="step-eyebrow">Step 5 of 5</p>
      <SuccessCheck animate={false} />
      <p className="wizard-title wizard-title-page" style={{ marginTop: 0 }}>
        Shot-list file is created.
      </p>
      <div className="download-recap">
        <div className="receipt-list">
          <div className="receipt-row">
            <span className="receipt-label">Series No</span>
            <span className="receipt-value">{seriesNo.trim().toUpperCase()}</span>
          </div>
          <div className="receipt-row">
            <span className="receipt-label">Project</span>
            <span className="receipt-value accent">{category}</span>
          </div>
        </div>
      </div>
      <p className="recap-total">
        <strong>{rows.length}</strong> shots ready to export
      </p>
      {error && <p className="dropzone-error">{error}</p>}
      <div className="wizard-actions">
        <button className="btn-ashley-outline" onClick={onBack} disabled={isDownloading}>
          Back
        </button>
        <button className="btn-ashley-outline" onClick={onStartNew} disabled={isDownloading}>
          <RotateCcw size={15} /> Start new
        </button>
        <button className="btn-ashley-primary" onClick={handleDownload} disabled={isDownloading}>
          <Download size={15} /> {isDownloading ? "Exporting…" : "Download"}
        </button>
      </div>
    </div>
  );
}
