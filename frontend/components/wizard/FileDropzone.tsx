"use client";

import { useState, ChangeEvent, DragEvent } from "react";
import { UploadCloud, FileSpreadsheet, X } from "lucide-react";

const VALID_EXTENSIONS = [".xlsx", ".xls"];

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface FileDropzoneProps {
  /** DOM id for the file input — must be unique per dropzone on the page. */
  id: string;
  file: File | null;
  instruction: string;
  onSelect: (file: File) => void;
  onClear: () => void;
  /** Step 1's primary dropzone shows the upload icon and the file size; the
   *  secondary package-list dropzone in step 3 is deliberately plainer. */
  showIcon?: boolean;
  showSize?: boolean;
}

/** Drag-or-browse picker for a single Excel file, with the chosen-file chip. */
export default function FileDropzone({
  id,
  file,
  instruction,
  onSelect,
  onClear,
  showIcon = false,
  showSize = false,
}: FileDropzoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState("");

  const handleFile = (picked: File) => {
    const lower = picked.name.toLowerCase();
    if (!VALID_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      setError("Please upload an Excel file (.xlsx or .xls)");
      return;
    }
    setError("");
    onSelect(picked);
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) handleFile(dropped);
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (picked) handleFile(picked);
  };

  if (file) {
    return (
      <div className="pim-file-chip">
        <FileSpreadsheet size={20} className="pim-file-chip-icon" />
        <div className="pim-file-chip-info">
          <div className="pim-file-chip-name">{file.name}</div>
          {showSize && <div className="pim-file-chip-size">{formatSize(file.size)}</div>}
        </div>
        <button
          type="button"
          className="pim-file-chip-remove"
          aria-label="Remove file"
          onClick={onClear}
        >
          <X size={16} />
        </button>
      </div>
    );
  }

  return (
    <>
      <label
        htmlFor={id}
        className={`pim-dropzone ${isDragging ? "dragging" : ""}`}
        onDrop={handleDrop}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
      >
        <input
          id={id}
          type="file"
          accept=".xlsx,.xls"
          className="dropzone-input"
          onChange={handleChange}
        />
        {showIcon && <UploadCloud size={28} className="pim-icon" />}
        <span className="pim-instruction">{instruction}</span>
        <span className="pim-subinstruction">or click to browse — .xlsx, .xls</span>
      </label>
      {error && <p className="dropzone-error">{error}</p>}
    </>
  );
}
