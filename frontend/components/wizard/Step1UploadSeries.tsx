"use client";

import { SeriesType, SUPPORTED_CATEGORIES, isSupportedCategory } from "../../lib/types";
import { scraperConfigured } from "../../lib/inriverApi";
import FileDropzone from "./FileDropzone";
import InriverFetch from "./InriverFetch";
import WizardLoading from "./WizardLoading";

interface Step1Props {
  pimFile: File | null;
  seriesNo: string;
  seriesType: SeriesType | null;
  isDetecting: boolean;
  detectError: string;
  onFileSelect: (file: File) => void;
  onFileClear: () => void;
  onSubmit: () => void;
}

export default function Step1UploadSeries({
  pimFile,
  seriesNo,
  seriesType,
  isDetecting,
  detectError,
  onFileSelect,
  onFileClear,
  onSubmit,
}: Step1Props) {
  const isUnsupported = !isDetecting && seriesType !== null && !isSupportedCategory(seriesType);
  const canSubmit = !!pimFile && !!seriesNo && !isDetecting && !detectError && !isUnsupported;


  return (
    <>
      <div className="wizard-card">
        <p className="step-eyebrow">Step 1 of 5</p>
        <p className="wizard-title">Drop the file</p>
        <p className="wizard-subtitle">
          Drop a PIM export — we&apos;ll read the series and product type straight off it.
        </p>

        {isDetecting ? (
          <WizardLoading tagline="Reading the room…" />
        ) : (
          <FileDropzone
            id="pim-file-input"
            file={pimFile}
            instruction="Drag your PIM export here"
            onSelect={onFileSelect}
            onClear={onFileClear}
            showIcon
            showSize
          />
        )}

        {detectError && <p className="dropzone-error">{detectError}</p>}

        {!isDetecting && seriesNo && seriesType && (
          <div className={`detected-card ${isUnsupported ? "unsupported" : ""}`}>
            <span className="detected-card-label">Detected</span>
            <span className="detected-card-value">
              {seriesNo} · {seriesType}
            </span>
          </div>
        )}
        {isUnsupported && (
          <p className="dropzone-error">
            {seriesType} isn&apos;t supported yet — {SUPPORTED_CATEGORIES.join(", ")} series only
            for now.
          </p>
        )}

        {scraperConfigured && !pimFile && !isDetecting && (
          <InriverFetch onFile={onFileSelect} />
        )}
      </div>

      <div className="wizard-actions">
        <button
          className="btn-ashley-primary"
          disabled={!canSubmit}
          onClick={onSubmit}
        >
          Submit
        </button>
      </div>
    </>
  );
}
