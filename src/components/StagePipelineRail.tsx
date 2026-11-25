import { Check } from "lucide-react";

export interface StagePipelineItem {
  id: string | number;
  stepNumber: number;
  label: string;
  subtitle?: string;
  done?: boolean;
  disabled?: boolean;
}

export interface StagePipelineRailProps {
  stages: StagePipelineItem[];
  activeStep: number;
  onSelectStep: (stepNumber: number) => void;
  ariaLabel?: string;
  variant?: "workspace" | "kiosk";
}

/**
 * Unified architectural multi-stage stepper used consistently across
 * Public Confidential Incident Report, Standalone Complaint Intake,
 * Internal Formal Complaint Filing, and Investigation Reports.
 */
export default function StagePipelineRail({
  stages,
  activeStep,
  onSelectStep,
  ariaLabel = "Workflow stages",
  variant = "workspace",
}: StagePipelineRailProps) {
  const total = Math.max(1, stages.length);
  const currentIndex = Math.max(
    0,
    stages.findIndex((s) => s.stepNumber === activeStep),
  );
  const currentStage = stages[currentIndex] || stages[0];
  const readyCount = stages.filter((s) => Boolean(s.done)).length;
  const pct = Math.min(100, Math.round(((currentIndex + 1) / total) * 100));

  return (
    <div className={`svms-stage-rail svms-stage-rail--${variant}`}>
      <div className="svms-stage-rail__head">
        <div className="svms-stage-rail__meta">
          <span className="svms-stage-rail__badge">
            Stage {currentIndex + 1} of {total}
          </span>
          {currentStage && (
            <span className="svms-stage-rail__active-copy">
              <strong>{currentStage.label}</strong>
              {currentStage.subtitle ? ` — ${currentStage.subtitle}` : ""}
            </span>
          )}
        </div>
        <div className="svms-stage-rail__progress" aria-hidden="true">
          <span className="svms-stage-rail__progress-text">
            {readyCount}/{total} Complete
          </span>
          <div className="svms-stage-rail__track">
            <div className="svms-stage-rail__fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      <div
        className={`svms-stage-grid cols-${Math.min(4, Math.max(2, total))}`}
        role="tablist"
        aria-label={ariaLabel}
      >
        {stages.map((st, idx) => {
          const isActive = st.stepNumber === activeStep;
          const isDone = Boolean(st.done) && !isActive;
          const stateText = isActive ? "In Progress" : isDone ? "Completed" : `Step ${idx + 1}`;
          return (
            <button
              key={st.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              disabled={st.disabled}
              className={`svms-stage-tab${isActive ? " is-active" : ""}${isDone ? " is-done" : ""}`}
              onClick={() => onSelectStep(st.stepNumber)}
            >
              <div className="svms-stage-tab__top">
                <span className="svms-stage-node" aria-hidden="true">
                  {isDone ? <Check size={12} strokeWidth={2.75} /> : idx + 1}
                </span>
                <span className="svms-stage-connector" aria-hidden="true" />
                <span className="svms-stage-status">{stateText}</span>
              </div>
              <span className="svms-stage-title">{st.label}</span>
              {st.subtitle && <span className="svms-stage-sub">{st.subtitle}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
