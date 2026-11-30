interface WizardLoadingProps {
  tagline: string;
}

export default function WizardLoading({ tagline }: WizardLoadingProps) {
  return (
    <div className="wizard-loading" role="status" aria-live="polite">
      <div className="wizard-loading-spinner" />
      <p className="wizard-loading-tagline">{tagline}</p>
    </div>
  );
}
