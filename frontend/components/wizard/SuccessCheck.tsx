interface SuccessCheckProps {
  animate?: boolean;
}

export default function SuccessCheck({ animate = true }: SuccessCheckProps) {
  return (
    <svg
      className={`success-check ${animate ? "" : "static"}`}
      viewBox="0 0 52 52"
      role="img"
      aria-label="Completed"
    >
      <circle className="success-check-circle" cx="26" cy="26" r="24" fill="none" />
      <path className="success-check-mark" fill="none" d="M14 27l7 7 16-16" />
    </svg>
  );
}
