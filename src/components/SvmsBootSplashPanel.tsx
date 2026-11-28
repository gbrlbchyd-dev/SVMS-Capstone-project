interface SvmsBootSplashPanelProps {
  statusLabel?: string;
  progressPercent?: number;
  animateEnter?: boolean;
}

export default function SvmsBootSplashPanel({
  statusLabel = "Loading workspace…",
  animateEnter = false,
}: SvmsBootSplashPanelProps) {
  return (
    <div
      className="boot-shell"
      role="status"
      aria-label="System startup status"
      aria-live="polite"
    >
      <div className={`boot-loader${animateEnter ? " is-animated" : ""}`}>
        <div className="boot-ring-stage" aria-hidden="true">
          <svg className="boot-ring-outer" viewBox="0 0 64 64" fill="none">
            <circle cx="32" cy="32" r="28" stroke="#d3e4d9" strokeWidth="2.75" />
            <path d="M32 4A28 28 0 0 1 60 32" stroke="#12472d" strokeWidth="2.75" strokeLinecap="round" />
          </svg>
          <svg className="boot-ring-inner" viewBox="0 0 42 42" fill="none">
            <circle cx="21" cy="21" r="17" stroke="rgba(16, 185, 129, 0.22)" strokeWidth="2.25" />
            <path d="M21 4A17 17 0 0 1 38 21" stroke="#10b981" strokeWidth="2.25" strokeLinecap="round" />
          </svg>
          <span className="boot-ring-dot" />
        </div>
        <span className="boot-ring-label">{statusLabel}</span>
      </div>
    </div>
  );
}
