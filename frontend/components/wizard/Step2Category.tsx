"use client";
import { CheckCircle2, ListChecks, Package } from "lucide-react";
import { RequestCategory } from "../../lib/types";

// Only two project modes — SHORTLIST (shown as "PDP Shotlist") and SWEEP PKG.
// value stays "SHORTLIST" for engine/API routing; label is what the user sees.
const CATEGORIES: { value: RequestCategory; label: string; icon: typeof ListChecks }[] = [
  { value: "SHORTLIST", label: "PDP Shotlist", icon: ListChecks },
  { value: "SWEEP PKG", label: "SWEEP PKG", icon: Package },
];

interface Step2Props {
  category: RequestCategory | null;
  onSelect: (category: RequestCategory) => void;
  onBack: () => void;
  onSubmit: () => void;
}

export default function Step2Category({
  category,
  onSelect,
  onBack,
  onSubmit,
}: Step2Props) {
  return (
    <>
      <div className="wizard-card wizard-card-project">
        <p className="step-eyebrow">Step 2 of 5</p>
        <p className="wizard-title">Select the project</p>
        <div className="category-grid category-grid-two">
          {CATEGORIES.map(({ value, label, icon: Icon }) => {
            const selected = category === value;
            return (
              <button
                key={value}
                type="button"
                className={`category-btn ${selected ? "selected" : ""}`}
                onClick={() => onSelect(value)}
              >
                {selected && <CheckCircle2 size={16} className="cat-check" />}
                <Icon size={22} className="cat-icon" />
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="wizard-actions">
        <button className="btn-ashley-outline" onClick={onBack}>
          Back
        </button>
        <button
          className="btn-ashley-primary"
          disabled={!category}
          onClick={onSubmit}
        >
          Submit
        </button>
      </div>
    </>
  );
}
