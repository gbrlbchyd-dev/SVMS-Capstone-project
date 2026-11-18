import type { ReactNode } from "react";

type ReportSurfaceKind = "violation" | "complaint";

interface ReportSurfaceProps {
  children: ReactNode;
  kind: ReportSurfaceKind;
  stepKey?: string | number;
}

export default function ReportSurface({ children, kind, stepKey }: ReportSurfaceProps) {
  const isViolation = kind === "violation";

  return (
    <>
      {!isViolation && (
        <style>{`
          .complain-main .admin-report-card.card {
            background: linear-gradient(180deg, #ffffff 0%, #f8fafc 100%);
            border: 1px solid #e2e8f0;
            border-radius: 22px;
            padding: 20px 48px 36px;
            color: #0f172a;
            font-family: 'Inter', sans-serif;
            box-shadow: 0 4px 32px rgba(0,0,0,.09);
          }
          .complain-main .admin-report-card.card .card-title {
            font-family: 'Inter', sans-serif;
            font-size: 30px;
            font-weight: 800;
            letter-spacing: -0.04em;
            color: #0f172a;
          }
          .complain-main .admin-report-card.card .card-subtitle {
            font-size: .9rem;
            font-style: normal;
            color: #475569;
            line-height: 1.55;
            margin-bottom: 18px;
          }
          .complain-main .admin-report-card.card .form-progress {
            display: flex;
            align-items: center;
            gap: 10px;
            margin-bottom: 24px;
            color: #64748b;
            font-size: .78rem;
            font-weight: 600;
          }
          .complain-main .admin-report-card.card .form-progress-step {
            display: inline-flex;
            align-items: center;
            gap: 7px;
          }
          .complain-main .admin-report-card.card .form-progress-number {
            display: grid;
            place-items: center;
            width: 24px;
            height: 24px;
            border-radius: 50%;
            background: #e2e8f0;
            color: #64748b;
          }
          .complain-main .admin-report-card.card .form-progress-step.active { color: #166534; }
          .complain-main .admin-report-card.card .form-progress-step.active .form-progress-number {
            background: #166534;
            color: #fff;
          }
          .complain-main .admin-report-card.card .form-progress-line {
            width: 34px;
            height: 1px;
            background: #cbd5e1;
          }
          .complain-main .admin-report-card.card .section-block {
            border: 1px solid #e2e8f0;
            border-radius: 16px;
            padding: 20px 24px 16px;
            margin-bottom: 20px;
          }
          .complain-main .admin-report-card.card .section-header { color: #166534; }
          .complain-main .admin-report-card.card .section-note { color: #64748b; }
          .complain-main .admin-report-card.card .field { gap: 6px; }
          .complain-main .admin-report-card.card .field label {
            font-size: .82rem;
            font-weight: 700;
            color: #334155;
            line-height: 1.3;
          }
          .complain-main .admin-report-card.card .field input,
          .complain-main .admin-report-card.card .field select,
          .complain-main .admin-report-card.card .field textarea {
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 10px 11px;
            font-family: 'Inter', sans-serif;
            color: #0f172a;
            caret-color: #0f172a;
            background: #f4f7fa;
          }
          .complain-main .admin-report-card.card .field input,
          .complain-main .admin-report-card.card .field textarea {
            cursor: var(--svms-cursor-text, text);
          }
          .complain-main .admin-report-card.card .field textarea {
            resize: vertical;
            min-height: 72px;
            border-radius: 6px;
            padding: 8px 10px;
            margin-top: 2px;
          }
          .complain-main .admin-report-card.card .field input:focus,
          .complain-main .admin-report-card.card .field select:focus,
          .complain-main .admin-report-card.card .field textarea:focus {
            border-color: #3d7a1f;
            box-shadow: 0 0 0 3px rgba(61,122,31,.12);
          }
          .complain-main .admin-report-card.card .field select {
            color: #64748b;
            appearance: auto;
          }
          .complain-main .admin-report-card.card .field select.has-value { color: #0f172a; }
          .complain-main .admin-report-card.card .field input[readonly] {
            background: #f1f5f9;
            color: #334155;
            cursor: not-allowed;
          }
          .complain-main .admin-report-card.card .field input[readonly]:focus {
            border-color: #cbd5e1;
            box-shadow: none;
          }
          .complain-main .admin-report-card.card .affected-toggle {
            border-color: #e2e8f0;
            border-radius: 12px;
            background: #f8fafc;
          }
          .complain-main .admin-report-card.card .affected-toggle .at-title,
          .complain-main .admin-report-card.card .checkbox-item,
          .complain-main .admin-report-card.card .cert-box p { color: #334155; }
          .complain-main .admin-report-card.card .checkbox-item input,
          .complain-main .admin-report-card.card .cert-box input[type="checkbox"] {
            accent-color: #166534;
          }
          .complain-main .admin-report-card.card .entry-card {
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            background: #f8fafc;
          }
          .complain-main .admin-report-card.card .entry-card-header { color: #166534; }
          .complain-main .admin-report-card.card .btn-add-entry {
            border-color: #86efac;
            color: #166534;
          }
          .complain-main .admin-report-card.card .btn-add-entry:hover { background: #f0fdf4; }
          .complain-main .admin-report-card.card .dropzone,
          .complain-main .admin-report-card.card .file-item {
            border-color: #cbd5e1;
            background: #f8fafc;
          }
          .complain-main .admin-report-card.card .dropzone p,
          .complain-main .admin-report-card.card .file-item .fi-name { color: #334155; }
          .complain-main .admin-report-card.card .cert-box {
            border-color: #e2e8f0;
            border-radius: 10px;
          }
          .complain-main .admin-report-card.card .btn-primary {
            border: 1px solid var(--svms-btn-green-border, hsl(158, 64%, 20%));
            background: var(--svms-btn-green-bg, linear-gradient(180deg, hsl(158, 55%, 26%) 0%, hsl(158, 64%, 20%) 100%));
            color: #fff;
            box-shadow: var(--svms-btn-green-shadow, 0 2px 4px rgba(15, 23, 42, 0.08));
            transition: var(--svms-btn-green-transition, transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, background 180ms ease);
          }
          .complain-main .admin-report-card.card .btn-primary:hover:not(:disabled) {
            background: var(--svms-btn-green-bg-hover, linear-gradient(180deg, hsl(158, 56%, 29%) 0%, hsl(158, 70%, 15%) 100%));
            border-color: var(--svms-btn-green-border-hover, hsl(158, 70%, 15%));
            transform: translateY(-1.5px);
            box-shadow: var(--svms-btn-green-shadow-hover, 0 8px 18px -4px rgba(18, 84, 56, 0.34));
          }
          .complain-main .admin-report-card.card .btn-primary:active:not(:disabled) {
            background: var(--svms-btn-green-bg-active, linear-gradient(180deg, hsl(158, 64%, 20%) 0%, hsl(158, 74%, 13%) 100%));
            transform: translateY(0) scale(0.985);
            box-shadow: var(--svms-btn-green-shadow-active, 0 2px 5px rgba(18, 84, 56, 0.24));
          }
          .complain-main .admin-report-card.card .btn-secondary,
          .complain-main .admin-report-card.card .btn-outline {
            border-color: #166534;
            color: #166534;
          }
          .complain-main .admin-report-card.card .btn-secondary:hover,
          .complain-main .admin-report-card.card .btn-outline:hover { background: #f0fdf4; }
          .complain-main .admin-report-card.card .btn { font-family: 'Inter', sans-serif; }
          .complain-main .admin-report-card.card .dot { background: #cbd5e1; }
          .complain-main .admin-report-card.card .dot.active { background: #166534; }
          @media (max-width: 600px) {
            .complain-main .admin-report-card.card { padding: 28px 20px 24px; }
            .complain-main .admin-report-card.card .row-2,
            .complain-main .admin-report-card.card .row-3 { grid-template-columns: 1fr; }
            .complain-main .admin-report-card.card .action-btns { flex-direction: column; }
          }
        `}</style>
      )}
      <main className={`admin-report-main ${isViolation ? "sve-main" : "complain-main"}`}>
        <div
          key={stepKey}
          className={`admin-report-card ${isViolation ? "sve-card" : "card"}`}
        >
          {children}
        </div>
      </main>
    </>
  );
}
