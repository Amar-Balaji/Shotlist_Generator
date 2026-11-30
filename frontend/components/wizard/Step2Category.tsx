"use client";
import { CheckCircle2, ListChecks, Package } from "lucide-react";
import { RequestCategory } from "../../lib/types";

// Only two project modes — SHORTLIST and SWEEP PKG.
const CATEGORIES: { value: RequestCategory; icon: typeof ListChecks }[] = [
  { value: "SHORTLIST", icon: ListChecks },
  { value: "SWEEP PKG", icon: Package },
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
          {CATEGORIES.map(({ value, icon: Icon }) => {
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
                {value}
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
