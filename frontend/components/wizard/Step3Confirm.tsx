"use client";
import { RequestCategory, SeriesType, toEngineProject } from "../../lib/types";
import FileDropzone from "./FileDropzone";
interface Step3Props {
  seriesNo: string;
  seriesType: SeriesType | null;
  category: RequestCategory;
  packageFile: File | null;
  onPackageFileSelect: (file: File) => void;
  onPackageFileClear: () => void;
  error?: string;
  onBack: () => void;
  onSubmit: () => void;
}
export default function Step3Confirm({
  seriesNo,
  seriesType,
  category,
  packageFile,
  onPackageFileSelect,
  onPackageFileClear,
  error = "",
  onBack,
  onSubmit,
}: Step3Props) {
  const project = toEngineProject(category);
  const needsPackageFile = category === "SWEEP PKG";
  const canSubmit = !!project && (!needsPackageFile || !!packageFile);
  // Display label only — internal value stays SHORTLIST for engine routing.
  const projectLabel = category === "SHORTLIST" ? "PDP Shotlist" : category;
  return (
    <>
      <div className="wizard-card">
        <p className="step-eyebrow">Step 3 of 5</p>
        <p className="wizard-title">Confirm before generating</p>
        <div className="receipt-list">
          <div className="receipt-row">
            <span className="receipt-label">Series No</span>
            <span className="receipt-value">{seriesNo.trim().toUpperCase()}</span>
          </div>
          <div className="receipt-row">
            <span className="receipt-label">Series Type</span>
            <span className="receipt-value accent">{seriesType ?? "Unknown"}</span>
          </div>
          <div className="receipt-row">
            <span className="receipt-label">Project</span>
            <span className="receipt-value accent">{projectLabel}</span>
          </div>
        </div>
        {!project && (
          <p className="dropzone-error">
            {projectLabel} isn&apos;t implemented yet — pick PDP Shotlist or SWEEP PKG.
          </p>
        )}
        {needsPackageFile && project && (
          <>
            <p className="wizard-section-label">Package List (also needed for SW Package mode)</p>
            <FileDropzone
              id="package-file-input"
              file={packageFile}
              instruction="Drag the package list here"
              onSelect={onPackageFileSelect}
              onClear={onPackageFileClear}
            />
          </>
        )}
        {error && <p className="dropzone-error">{error}</p>}
      </div>
      <div className="wizard-actions">
        <button className="btn-ashley-outline" onClick={onBack}>
          Back
        </button>
        <button
          className="btn-ashley-primary"
          onClick={onSubmit}
          disabled={!canSubmit}
        >
          Generate shot-list
        </button>
      </div>
    </>
  );
}
