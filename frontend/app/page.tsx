"use client";
import { useEffect, useRef, useState } from "react";
import AshleyHeader from "../components/wizard/AshleyHeader";
import StepRail from "../components/wizard/StepRail";
import SplashScreen from "../components/wizard/SplashScreen";
import CompletionSplash from "../components/wizard/CompletionSplash";
import Step1UploadSeries from "../components/wizard/Step1UploadSeries";
import Step2Category from "../components/wizard/Step2Category";
import Step3Confirm from "../components/wizard/Step3Confirm";
import Step4ShortlistTable from "../components/wizard/Step4ShortlistTable";
import ShortlistBoard from "../components/wizard/ShortlistBoard";
import Step5Download from "../components/wizard/Step5Download";
import WizardLoading from "../components/wizard/WizardLoading";
import { ExcludedItem, RequestCategory, SeriesType, ShortlistRow, toEngineProject } from "../lib/types";
import type { ParentMeta } from "../lib/boardColumns";
import { detectPim, parsePimFile } from "../lib/pimApi";
import { clearWizardState, loadWizardState, saveWizardState } from "../lib/wizardPersistence";
type Step = 1 | 2 | 3 | 4 | 5;
export default function Page() {
  const [showSplash, setShowSplash] = useState(true);
  const [step, setStep] = useState<Step>(1);
  const [pimFile, setPimFile] = useState<File | null>(null);
  const [seriesNo, setSeriesNo] = useState<string>("");
  const [seriesType, setSeriesType] = useState<SeriesType | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string>("");
  const [category, setCategory] = useState<RequestCategory | null>(null);
  const [packageFile, setPackageFile] = useState<File | null>(null);
  const [rows, setRows] = useState<ShortlistRow[]>([]);
  // SHORTLIST board edits on parent rows + Drop for Post / Art Direction
  const [parentMeta, setParentMeta] = useState<Record<string, ParentMeta>>({});
  const [excluded, setExcluded] = useState(0);
  const [ignored, setIgnored] = useState(0);
  const [excludedItems, setExcludedItems] = useState<ExcludedItem[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string>("");
  const [celebrating, setCelebrating] = useState(false);
  const hydratedRef = useRef(false);

  // Restore any in-progress session from IndexedDB on first load.
  useEffect(() => {
    loadWizardState().then((saved) => {
      if (saved) {
        setStep(saved.step);
        setPimFile(saved.pimFile);
        setSeriesNo(saved.seriesNo);
        setSeriesType(saved.seriesType);
        setCategory(saved.category);
        setPackageFile(saved.packageFile);
        setRows(saved.rows);
        setParentMeta(saved.parentMeta);
        setExcluded(saved.excluded);
        setIgnored(saved.ignored);
        setExcludedItems(saved.excludedItems);
        setShowSplash(false);
      }
      hydratedRef.current = true;
    });
  }, []);

  // Persist on every change, once the initial restore attempt has finished
  // (so we don't immediately overwrite a saved session with blank defaults).
  useEffect(() => {
    if (!hydratedRef.current) return;
    saveWizardState({
      step,
      pimFile,
      seriesNo,
      seriesType,
      category,
      packageFile,
      rows,
      parentMeta,
      excluded,
      ignored,
      excludedItems,
    });
  }, [step, pimFile, seriesNo, seriesType, category, packageFile, rows, parentMeta, excluded, ignored, excludedItems]);
  const handleFileSelect = async (file: File) => {
    setPimFile(file);
    setSeriesNo("");
    setSeriesType(null);
    setDetectError("");
    setIsDetecting(true);
    try {
      const result = await detectPim(file);
      setSeriesNo(result.series);
      setSeriesType(result.category);
    } catch (err) {
      setDetectError(
        err instanceof Error ? err.message : "Couldn't read this file."
      );
    } finally {
      setIsDetecting(false);
    }
  };
  const handleFileClear = () => {
    setPimFile(null);
    setSeriesNo("");
    setSeriesType(null);
    setDetectError("");
  };
  const handleStep3Submit = async () => {
    if (!pimFile || !category) return;
    const project = toEngineProject(category);
    if (!project) return;
    setIsParsing(true);
    setParseError("");
    try {
      const result = await parsePimFile(pimFile, seriesNo, project, packageFile);
      setRows(result.rows);
      setParentMeta({});
      setExcluded(result.excluded);
      setIgnored(result.ignored);
      setExcludedItems(result.excludedItems ?? []);
      setStep(4);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Failed to parse the PIM file."
      );
    } finally {
      setIsParsing(false);
    }
  };
  const handleAddManualRow = (row: ShortlistRow) => {
    setRows((prev) =>
      [...prev, row].sort((a, b) => a.fileName.localeCompare(b.fileName))
    );
  };
  const handleStartNew = () => {
    setPimFile(null);
    setSeriesNo("");
    setSeriesType(null);
    setDetectError("");
    setCategory(null);
    setPackageFile(null);
    setRows([]);
    setParentMeta({});
    setExcluded(0);
    setIgnored(0);
    setExcludedItems([]);
    setParseError("");
    setCelebrating(false);
    setStep(1);
    clearWizardState();
  };
  const handleReachDownload = () => {
    setStep(5);
    setCelebrating(true);
  };
  if (showSplash) {
    return (
      <div className="wizard-shell">
        <SplashScreen onStart={() => setShowSplash(false)} />
      </div>
    );
  }
  return (
    <div className="wizard-shell">
      <AshleyHeader />
      <StepRail current={step} />
      {step === 1 && (
        <Step1UploadSeries
          pimFile={pimFile}
          seriesNo={seriesNo}
          seriesType={seriesType}
          isDetecting={isDetecting}
          detectError={detectError}
          onFileSelect={handleFileSelect}
          onFileClear={handleFileClear}
          onSubmit={() => setStep(2)}
        />
      )}
      {step === 2 && (
        <Step2Category
          category={category}
          onSelect={setCategory}
          onBack={() => setStep(1)}
          onSubmit={() => setStep(3)}
        />
      )}
      {step === 3 && category && isParsing && (
        <div className="wizard-card">
          <p className="step-eyebrow">Step 3 of 5</p>
          <p className="wizard-title">Generating your shot-list</p>
          <WizardLoading tagline="Framing up your shot list…" />
        </div>
      )}
      {step === 3 && category && !isParsing && (
        <Step3Confirm
          seriesNo={seriesNo}
          seriesType={seriesType}
          category={category}
          packageFile={packageFile}
          onPackageFileSelect={setPackageFile}
          onPackageFileClear={() => setPackageFile(null)}
          error={parseError}
          onBack={() => setStep(2)}
          onSubmit={handleStep3Submit}
        />
      )}
      {step === 4 && category === "SHORTLIST" && (
        <ShortlistBoard
          seriesNo={seriesNo}
          rows={rows}
          excluded={excluded}
          ignored={ignored}
          excludedItems={excludedItems}
          parentMeta={parentMeta}
          onRowsChange={setRows}
          onParentMetaChange={setParentMeta}
          onBack={() => setStep(3)}
          onSubmit={handleReachDownload}
        />
      )}
      {step === 4 && category !== "SHORTLIST" && (
        <Step4ShortlistTable
          seriesNo={seriesNo}
          rows={rows}
          excluded={excluded}
          ignored={ignored}
          onBack={() => setStep(3)}
          onSubmit={handleReachDownload}
          onAddManualRow={handleAddManualRow}
        />
      )}
      {step === 5 && category && celebrating && (
        <CompletionSplash onDone={() => setCelebrating(false)} />
      )}
      {step === 5 && category && !celebrating && (
        <Step5Download
          rows={rows}
          seriesNo={seriesNo}
          category={category}
          parentMeta={parentMeta}
          onBack={() => setStep(4)}
          onStartNew={handleStartNew}
        />
      )}
    </div>
  );
}
