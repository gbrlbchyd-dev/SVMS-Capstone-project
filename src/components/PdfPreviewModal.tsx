import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download, Eye, Printer } from "lucide-react";
import type { jsPDF } from "jspdf";
import { UnifiedModal } from "./PopupSystem";
import { downloadPdf } from "../lib/pdfMetadata";
import { useModalClosing } from "../lib/useModalClosing";

interface PdfPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  pdfDoc: jsPDF | null;
  filename: string;
  previewSheet?: ReactNode;
}

export default function PdfPreviewModal({
  open,
  onClose,
  title,
  subtitle,
  pdfDoc,
  filename,
  previewSheet,
}: PdfPreviewModalProps) {
  const [blobState, setBlobState] = useState<{ doc: jsPDF; url: string } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (!open || !pdfDoc) return;
    let active = true;
    const blob = pdfDoc.output("blob");
    const url = URL.createObjectURL(blob);
    const frameId = window.requestAnimationFrame(() => {
      if (active) setBlobState({ doc: pdfDoc, url });
    });
    return () => {
      active = false;
      window.cancelAnimationFrame(frameId);
      URL.revokeObjectURL(url);
    };
  }, [open, pdfDoc]);

  const blobUrl = open && pdfDoc && blobState?.doc === pdfDoc ? blobState.url : "";

  const handlePrint = () => {
    if (!blobUrl) return;
    try {
      const frameWin = iframeRef.current?.contentWindow;
      if (frameWin) {
        frameWin.focus();
        frameWin.print();
        return;
      }
    } catch {
      // Fallback to dedicated preview window if direct frame print is restricted
    }
    const win = window.open(blobUrl, "_blank", "noopener,noreferrer");
    if (win) {
      win.addEventListener("load", () => {
        try {
          win.print();
        } catch {
          // User can print directly from PDF tab controls
        }
      });
    }
  };

  const modalOpen = open && Boolean(pdfDoc);
  const { isClosing, requestClose } = useModalClosing(modalOpen, onClose, true, 140, false);

  return (
    <UnifiedModal
      open={modalOpen}
      isClosing={isClosing}
      onClose={requestClose}
      size="lg"
      className="svms-modal-card--preview"
      zIndex={9700}
      eyebrow="Print Preview"
      title={title}
      subtitle={subtitle}
      icon={<Eye size={18} />}
      footerAlign="between"
      footer={
        <>
          <button
            type="button"
            className="svms-popup-btn svms-popup-btn--secondary"
            onClick={requestClose}
          >
            Close
          </button>
          <div className="svms-popup-actions">
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              disabled={!blobUrl}
              onClick={handlePrint}
            >
              <Printer size={14} aria-hidden="true" />
              <span>Print</span>
            </button>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--primary"
              disabled={!pdfDoc}
              onClick={() => {
                if (pdfDoc) downloadPdf(pdfDoc, filename);
              }}
            >
              <Download size={14} aria-hidden="true" />
              <span>Download PDF</span>
            </button>
          </div>
        </>
      }
    >
      <div
        style={{
          fontSize: 12,
          color: "#475569",
          marginBottom: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <span>Verify crests, student details, dry seal box, and signatures before printing.</span>
      </div>
      <div
        style={{
          width: "100%",
          height: "66vh",
          minHeight: 400,
          borderRadius: 8,
          border: "1px solid #cbd5e1",
          overflow: previewSheet ? "auto" : "hidden",
          background: previewSheet ? "#cbd5e1" : "#f1f5f9",
          padding: previewSheet ? "20px 18px" : 0,
        }}
      >
        {previewSheet ? (
          <div
            className="svms-pdf-preview-sheet"
            style={{
              width: "100%",
              maxWidth: 680,
              margin: "0 auto",
              background: "#ffffff",
              border: "1px solid #94a3b8",
              boxShadow: "0 6px 20px rgba(15, 23, 42, 0.14)",
              padding: "20px 24px",
              color: "#0f172a",
            }}
          >
            {previewSheet}
          </div>
        ) : blobUrl ? (
          <iframe
            ref={iframeRef}
            title={title}
            src={`${blobUrl}#toolbar=1&view=FitH`}
            style={{ width: "100%", height: "100%", border: "none", display: "block" }}
          />
        ) : (
          <div
            style={{
              height: "100%",
              display: "grid",
              placeItems: "center",
              fontSize: 13,
              color: "#64748b",
            }}
          >
            Preparing PDF preview...
          </div>
        )}
      </div>
    </UnifiedModal>
  );
}
