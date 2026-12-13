import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, Download, FileSpreadsheet, LoaderCircle } from "lucide-react";
import { useModalClosing } from "../lib/useModalClosing";

export interface ExportMenuButtonProps {
  label?: string;
  buttonClassName?: string;
  buttonStyle?: CSSProperties;
  disabled?: boolean;
  excelDisabled?: boolean;
  csvDisabled?: boolean;
  title?: string;
  ariaLabel?: string;
  align?: "left" | "right";
  onExportExcel: () => Promise<void> | void;
  onExportCsv: () => Promise<void> | void;
}

export default function ExportMenuButton({
  label = "Export Data",
  buttonClassName = "",
  buttonStyle,
  disabled = false,
  excelDisabled = false,
  csvDisabled = false,
  title = "Export official Excel (.xlsx) or CSV report",
  ariaLabel = "Export official tabular formats",
  align = "right",
  onExportExcel,
  onExportCsv,
}: ExportMenuButtonProps) {
  const [open, setOpen] = useState(false);
  const { isClosing, requestClose } = useModalClosing(open, () => setOpen(false), true, 140, false);
  const popoverVisible = open || isClosing;
  const [busyFormat, setBusyFormat] = useState<"xlsx" | "csv" | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || isClosing) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        requestClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        requestClose();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isClosing, open, requestClose]);

  const handleTrigger = async (fmt: "xlsx" | "csv", handler: () => Promise<void> | void) => {
    if (busyFormat || isClosing) return;
    requestClose();
    setBusyFormat(fmt);
    try {
      await handler();
    } catch (error) {
      console.error("Tabular export failed:", error);
    } finally {
      setBusyFormat(null);
    }
  };

  const isBusy = busyFormat !== null;
  const isAllDisabled = disabled || isBusy || (excelDisabled && csvDisabled);

  return (
    <div className="svms-export-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className={buttonClassName}
        style={buttonStyle}
        disabled={isAllDisabled}
        aria-haspopup="menu"
        aria-expanded={open && !isClosing}
        aria-label={ariaLabel}
        title={title}
        onClick={() => {
          if (open && !isClosing) {
            requestClose();
          } else {
            setOpen(true);
          }
        }}
      >
        {isBusy ? (
          <LoaderCircle size={14} className="dm-spin" aria-hidden="true" />
        ) : (
          <FileSpreadsheet size={14} aria-hidden="true" />
        )}
        <span>{busyFormat === "xlsx" ? "Exporting Excel..." : busyFormat === "csv" ? "Exporting CSV..." : label}</span>
        <ChevronDown
          size={13}
          aria-hidden="true"
          style={{
            marginLeft: 1,
            transition: "transform var(--svms-motion-fast, 140ms) var(--svms-motion-ease, cubic-bezier(0.22, 1, 0.36, 1))",
            transform: open && !isClosing ? "rotate(180deg)" : "rotate(0deg)",
          }}
        />
      </button>

      {popoverVisible && (
        <div
          className={`svms-export-popover svms-export-popover--${align}${isClosing ? " is-closing" : ""}`}
          role="menu"
          aria-label="Spreadsheet export formats"
        >
          <span className="svms-export-popover-label">Spreadsheet Formats</span>
          <button
            type="button"
            role="menuitem"
            className="svms-export-popover-item"
            disabled={disabled || excelDisabled || isBusy}
            onClick={() => void handleTrigger("xlsx", onExportExcel)}
          >
            <FileSpreadsheet size={14} aria-hidden="true" />
            <span>Export Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="svms-export-popover-item"
            disabled={disabled || csvDisabled || isBusy}
            onClick={() => void handleTrigger("csv", onExportCsv)}
          >
            <Download size={14} aria-hidden="true" />
            <span>Export CSV (.csv)</span>
          </button>
        </div>
      )}
    </div>
  );
}
