const STEPS = [
  { n: 1, label: "Upload" },
  { n: 2, label: "Project" },
  { n: 3, label: "Confirm" },
  { n: 4, label: "Shot-list" },
  { n: 5, label: "Download" },
];

interface StepRailProps {
  current: number;
}

export default function StepRail({ current }: StepRailProps) {
  return (
    <div className="step-rail">
      {STEPS.map((s, i) => (
        <div key={s.n} style={{ display: "flex", alignItems: "flex-start", flex: i < STEPS.length - 1 ? 1 : "0 0 auto" }}>
          <div className="step-node-col">
            <div
              className={`step-node ${current === s.n ? "active" : ""} ${
                current > s.n ? "done" : ""
              }`}
            >
              {current > s.n ? "✓" : s.n}
            </div>
            <span className="step-rail-label">{s.label}</span>
          </div>
          {i < STEPS.length - 1 && (
            <div className={`step-rail-line ${current > s.n ? "done" : ""}`} />
          )}
        </div>
      ))}
    </div>
  );
}
