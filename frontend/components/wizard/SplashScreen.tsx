interface SplashScreenProps {
  onStart: () => void;
}

export default function SplashScreen({ onStart }: SplashScreenProps) {
  return (
    <div className="splash-screen">
      <div className="splash-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo.png"
          alt="Ashley Content Shot-list Generator"
          width={190}
          height={45}
          className="splash-logo"
        />
        <p className="splash-title">Shot-list Generator</p>
        <p className="splash-description">
          Drop a PIM export and get a shoot-ready shot-list back — series,
          product type, and every 2D Sweep and 2D Lifestyle shot code,
          generated automatically.
        </p>
        <button className="btn-ashley-primary splash-start" onClick={onStart}>
          Start
        </button>
      </div>
    </div>
  );
}
