import { useState } from "react";
import { Download, LoaderCircle } from "lucide-react";

const styles = `
  .department-dashboard-page .main-content {
    padding: clamp(18px, 3vw, 36px) !important;
    background:
      radial-gradient(circle at 92% 2%, rgba(20, 83, 45, .08), transparent 28%),
      linear-gradient(145deg, #f8fbf9 0%, #eef5f0 100%) !important;
  }
  .department-dashboard-page .main-content-inner {
    width: min(100%, 1480px);
    margin: 0 auto;
  }
  .department-dashboard-page .workspace-card,
  .department-dashboard-page .main-content-inner {
    border: 1px solid #dce8df;
    border-radius: 20px;
    background: rgba(255, 255, 255, .96);
    box-shadow: 0 16px 40px rgba(15, 47, 37, .07);
  }
  .department-dashboard-page .workspace-card {
    width: min(100%, 1480px);
    min-height: 0;
    margin: 0 auto;
    padding: clamp(20px, 3vw, 36px);
  }
  .department-dashboard-page .department-dashboard-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    margin-bottom: 26px;
    padding: 4px 0 20px;
    border-bottom: 1px solid #e8efea;
  }
  .department-dashboard-header__copy { min-width: 0; }
  .department-dashboard-header__eyebrow {
    margin: 0 0 7px;
    color: #558065;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .1em;
    text-transform: uppercase;
  }
  .department-dashboard-page .workspace-title,
  .department-dashboard-page .page-title {
    margin: 0;
    color: #123b27;
    font-family: 'Inter', sans-serif;
    font-size: clamp(24px, 2.5vw, 32px);
    font-weight: 750;
    line-height: 1.2;
    letter-spacing: -.035em;
  }
  .department-dashboard-header__description {
    margin: 7px 0 0;
    color: #647568;
    font-size: 13px;
    line-height: 1.5;
  }
  .department-dashboard-header__actions {
    display: grid;
    justify-items: end;
    gap: 6px;
    flex: 0 0 auto;
  }
  .department-dashboard-download {
    display: inline-flex;
    min-height: 44px;
    align-items: center;
    justify-content: center;
    gap: 9px;
    padding: 0 17px;
    border: 1px solid var(--svms-btn-green-border, hsl(158, 64%, 20%));
    border-radius: 11px;
    color: #fff;
    background: var(--svms-btn-green-bg, linear-gradient(180deg, hsl(158, 55%, 26%) 0%, hsl(158, 64%, 20%) 100%));
    box-shadow: var(--svms-btn-green-shadow, 0 2px 4px rgba(15, 23, 42, 0.08));
    font: 700 13px 'Inter', sans-serif;
    cursor: pointer;
    transition: var(--svms-btn-green-transition, transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, background 180ms ease);
  }
  .department-dashboard-download:hover:not(:disabled) {
    transform: translateY(-1.5px);
    background: var(--svms-btn-green-bg-hover, linear-gradient(180deg, hsl(158, 56%, 29%) 0%, hsl(158, 70%, 15%) 100%));
    border-color: var(--svms-btn-green-border-hover, hsl(158, 70%, 15%));
    box-shadow: var(--svms-btn-green-shadow-hover, 0 8px 18px -4px rgba(18, 84, 56, 0.34));
  }
  .department-dashboard-download:active:not(:disabled) {
    transform: translateY(0) scale(0.985);
    background: var(--svms-btn-green-bg-active, linear-gradient(180deg, hsl(158, 64%, 20%) 0%, hsl(158, 74%, 13%) 100%));
    box-shadow: var(--svms-btn-green-shadow-active, 0 2px 5px rgba(18, 84, 56, 0.24));
  }
  .department-dashboard-download:focus-visible {
    outline: none;
    box-shadow: var(--svms-btn-green-shadow), 0 0 0 3px var(--svms-primary-focus-ring, rgba(16, 185, 129, 0.24));
  }
  .department-dashboard-download:disabled { opacity: .56; cursor: wait; transform: none; box-shadow: none; }
  .department-dashboard-download__spinner { animation: department-dashboard-spin 800ms linear infinite; }
  @keyframes department-dashboard-spin { to { transform: rotate(360deg); } }
  .department-dashboard-download__hint { color: #718176; font-size: 11px; }
  .department-dashboard-download-error {
    max-width: 440px;
    margin: 0;
    color: #a12b24;
    font-size: 12px;
    text-align: right;
  }
  .department-dashboard-page .metrics-grid,
  .department-dashboard-page .stat-row {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
    margin: 0 0 26px;
  }
  .department-dashboard-page .metric-card,
  .department-dashboard-page .stat-card {
    min-width: 0;
    border: 1px solid #e0eae3;
    border-radius: 15px;
    background: linear-gradient(155deg, #fff, #f8fbf9);
    box-shadow: 0 7px 18px rgba(15, 47, 37, .045);
    transition: border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease;
  }
  .department-dashboard-page .metric-card:hover,
  .department-dashboard-page .stat-card:hover {
    transform: translateY(-2px);
    border-color: #b8d5c1;
    box-shadow: 0 11px 24px rgba(15, 47, 37, .08);
  }
  .department-dashboard-page .metric-card { padding: 21px; }
  .department-dashboard-page .metric-card__label,
  .department-dashboard-page .metric-label { color: #607267; }
  .department-dashboard-page .metric-value { color: #153e29; }
  .department-dashboard-page .search-filter-row,
  .department-dashboard-page .filter-row {
    margin-top: 22px;
    margin-bottom: 18px;
  }
  .department-dashboard-page .record-table-scroll {
    overflow: auto;
    border: 1px solid #dfe9e2;
    border-radius: 13px;
    background: #fff;
  }
  .department-dashboard-page .record-table {
    margin: 0;
    border-collapse: separate;
    border-spacing: 0;
  }
  .department-dashboard-page .record-table thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: #14532d;
    color: #fff;
    font-weight: 650;
    white-space: nowrap;
  }
  .department-dashboard-page .record-table tbody tr { transition: background-color 130ms ease; }
  .department-dashboard-page .record-table tbody tr:hover { background: #f1f8f3; }
  .department-dashboard-page .record-table td { border-bottom-color: #edf2ee; }
  @media (max-width: 900px) {
    .department-dashboard-page .metrics-grid,
    .department-dashboard-page .stat-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 620px) {
    .department-dashboard-page .main-content { padding: 14px !important; }
    .department-dashboard-page .workspace-card,
    .department-dashboard-page .main-content-inner { padding: 18px; border-radius: 15px; }
    .department-dashboard-page .department-dashboard-header { align-items: stretch; flex-direction: column; gap: 15px; }
    .department-dashboard-header__actions { justify-items: stretch; }
    .department-dashboard-download { width: 100%; }
    .department-dashboard-download-error { text-align: left; }
    .department-dashboard-page .metrics-grid,
    .department-dashboard-page .stat-row { grid-template-columns: 1fr; gap: 12px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .department-dashboard-page *,
    .department-dashboard-page *::before,
    .department-dashboard-page *::after { transition-duration: .01ms !important; }
  }
`;

interface DepartmentDashboardHeaderProps {
  title: string;
  onDownload: () => Promise<void>;
}

export default function DepartmentDashboardHeader({
  title,
  onDownload,
}: DepartmentDashboardHeaderProps) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");

  const handleDownload = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    setDownloadError("");
    try {
      await onDownload();
    } catch (error) {
      console.error(`Failed to download ${title} report:`, error);
      setDownloadError("Could not generate the PDF. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <>
      <style>{styles}</style>
      <header className="department-dashboard-header">
        <div className="department-dashboard-header__copy">
          <p className="department-dashboard-header__eyebrow">Department overview</p>
          <h1 className="workspace-title page-title">{title}</h1>
          <p className="department-dashboard-header__description">
            Monitor student records, violations, and case activity.
          </p>
        </div>
        <div className="department-dashboard-header__actions">
          <button
            type="button"
            className="department-dashboard-download"
            onClick={() => void handleDownload()}
            disabled={isDownloading}
            aria-busy={isDownloading}
          >
            {isDownloading
              ? <LoaderCircle size={17} className="department-dashboard-download__spinner" aria-hidden="true" />
              : <Download size={17} aria-hidden="true" />}
            {isDownloading ? "Preparing PDF..." : "Download Report"}
          </button>
          <span className="department-dashboard-download__hint">PDF · Student records</span>
          {downloadError && <p className="department-dashboard-download-error" role="alert">{downloadError}</p>}
        </div>
      </header>
    </>
  );
}
