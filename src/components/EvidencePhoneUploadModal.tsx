import { useState, useEffect, useRef, useCallback } from "react";
import { useModalClosing } from "../lib/useModalClosing";
import { PopupAlertBanner, UnifiedModal } from "./PopupSystem";
import {
  Smartphone,
  Wifi,
  ShieldCheck,
  CheckCircle2,
  Clock,
  RefreshCw,
  AlertCircle,
  FileText,
  Copy,
  Check,
  QrCode,
  Trash2,
} from "lucide-react";

export interface TransferredEvidenceFile extends File {
  sha256Hash?: string;
  source?: "phone_wifi";
  customDescription?: string;
  downloadUrl?: string;
}

interface EvidenceSessionData {
  sessionId: string;
  pin: string;
  lanIp: string;
  port: number;
  maxFiles?: number;
  uploadUrl: string;
  qrCodeDataUrl: string;
  expiresAt: number;
}

interface UploadedFileData {
  fileName: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  sha256Hash: string;
  uploadedAt: string;
  downloadUrl: string;
  description?: string;
}

interface SyncedEvidenceItem {
  meta: UploadedFileData;
  file: TransferredEvidenceFile;
  previewUrl?: string;
}

interface EvidencePhoneUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEvidenceAttached?: (file: TransferredEvidenceFile) => void;
  onEvidencesAttached?: (files: TransferredEvidenceFile[]) => void;
  maxFiles?: number;
  existingCount?: number;
}

export default function EvidencePhoneUploadModal({
  isOpen,
  onClose,
  onEvidenceAttached,
  onEvidencesAttached,
  maxFiles = 10,
  existingCount = 0,
}: EvidencePhoneUploadModalProps) {
  const availableSlots = Math.max(1, maxFiles - existingCount);
  const [loading, setLoading] = useState(false);
  const [session, setSession] = useState<EvidenceSessionData | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(600);
  const [status, setStatus] = useState<"idle" | "waiting" | "verified" | "expired" | "error">("idle");
  const [syncedItems, setSyncedItems] = useState<SyncedEvidenceItem[]>([]);
  const [downloadingCount, setDownloadingCount] = useState<number>(0);
  const [showQrInVerified, setShowQrInVerified] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedHashKey, setCopiedHashKey] = useState<string | null>(null);
  const { isClosing, requestClose } = useModalClosing(isOpen, onClose);

  const pollingTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const processedFileNamesRef = useRef<Set<string>>(new Set());
  const isFetchingNewFilesRef = useRef<boolean>(false);

  const clearTimers = useCallback(() => {
    if (pollingTimerRef.current) {
      window.clearInterval(pollingTimerRef.current);
      pollingTimerRef.current = null;
    }
    if (countdownTimerRef.current) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  const initSession = useCallback(async () => {
    clearTimers();
    processedFileNamesRef.current.clear();
    isFetchingNewFilesRef.current = false;
    setLoading(true);
    setErrorMsg("");
    setStatus("idle");
    setSyncedItems([]);
    setDownloadingCount(0);
    setShowQrInVerified(false);

    try {
      const res = await fetch("/api/evidence-transfer/init", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxFiles: availableSlots }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null) as { error?: string } | null;
        throw new Error(errBody?.error || `Failed to initialize session (${res.status})`);
      }
      const data: EvidenceSessionData = await res.json();
      setSession(data);

      const remaining = Math.max(0, Math.floor((data.expiresAt - Date.now()) / 1000));
      setSecondsRemaining(remaining);
      setStatus("waiting");
    } catch (err) {
      console.error("Error creating evidence transfer session:", err);
      setErrorMsg(err instanceof Error ? err.message : "Could not connect to local kiosk server.");
      setStatus("error");
    } finally {
      setLoading(false);
    }
  }, [clearTimers, availableSlots]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (isOpen) {
        void initSession();
      } else {
        clearTimers();
        setSyncedItems((prev) => {
          prev.forEach((item) => {
            if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
          });
          return [];
        });
        setSession(null);
        setStatus("idle");
        setErrorMsg("");
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      clearTimers();
    };
  }, [isOpen, initSession, clearTimers]);

  useEffect(() => {
    if ((status === "waiting" || status === "verified") && session) {
      countdownTimerRef.current = window.setInterval(() => {
        setSecondsRemaining((prev) => {
          if (prev <= 1) {
            clearTimers();
            setStatus("expired");
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (countdownTimerRef.current) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    };
  }, [status, session, clearTimers]);

  // Continuously poll the active session so additional files streamed from the same phone scan appear live
  useEffect(() => {
    if ((status === "waiting" || status === "verified") && session?.sessionId) {
      pollingTimerRef.current = window.setInterval(async () => {
        if (isFetchingNewFilesRef.current) return;
        try {
          const res = await fetch(`/api/evidence-transfer/session/${session.sessionId}`, {
            credentials: "include",
            cache: "no-store",
          });
          if (res.status === 410 || res.status === 404) {
            clearTimers();
            setStatus("expired");
            return;
          }
          if (!res.ok) return;

          const data = await res.json() as {
            status?: string;
            files?: UploadedFileData[];
            fileData?: UploadedFileData | null;
          };
          const incomingList: UploadedFileData[] = Array.isArray(data.files) && data.files.length > 0
            ? data.files
            : data.fileData
              ? [data.fileData]
              : [];

          const pendingDownloads = incomingList.filter(
            (meta) => meta?.fileName && !processedFileNamesRef.current.has(meta.fileName)
          );
          if (pendingDownloads.length === 0) return;

          isFetchingNewFilesRef.current = true;
          setDownloadingCount(pendingDownloads.length);
          try {
            const downloadedItems: SyncedEvidenceItem[] = [];
            for (const meta of pendingDownloads) {
              try {
                const fileRes = await fetch(meta.downloadUrl, { credentials: "include" });
                if (!fileRes.ok) {
                  throw new Error(`Failed to retrieve transferred file (${fileRes.status})`);
                }
                const blob = await fileRes.blob();
                const constructedFile = new File([blob], meta.originalName, {
                  type: meta.mimeType || blob.type || "application/octet-stream",
                });
                const transferredFile: TransferredEvidenceFile = Object.assign(constructedFile, {
                  sha256Hash: meta.sha256Hash,
                  source: "phone_wifi" as const,
                  customDescription: meta.description || "",
                  downloadUrl: meta.downloadUrl,
                });
                const previewUrl = meta.mimeType.startsWith("image/")
                  ? URL.createObjectURL(blob)
                  : undefined;

                processedFileNamesRef.current.add(meta.fileName);
                downloadedItems.push({ file: transferredFile, meta, previewUrl });
              } catch (fileErr) {
                console.error("Error fetching evidence file over LAN:", fileErr);
              }
            }

            if (downloadedItems.length > 0) {
              setSyncedItems((prev) => [...prev, ...downloadedItems]);
              setStatus("verified");
            }
          } finally {
            setDownloadingCount(0);
            isFetchingNewFilesRef.current = false;
          }
        } catch (err) {
          console.error("Polling error during evidence transfer:", err);
        }
      }, 1400);
    }

    return () => {
      if (pollingTimerRef.current) {
        window.clearInterval(pollingTimerRef.current);
        pollingTimerRef.current = null;
      }
    };
  }, [status, session, clearTimers]);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const formatFileSize = (bytes: number) => {
    if (!bytes) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const handleCopyHash = (hash: string, key: string) => {
    if (!hash) return;
    navigator.clipboard?.writeText(hash).catch(() => { });
    setCopiedHashKey(key);
    window.setTimeout(() => setCopiedHashKey((cur) => (cur === key ? null : cur)), 1800);
  };

  const handleRemoveSyncedItem = (fileName: string) => {
    setSyncedItems((prev) => {
      const removed = prev.find((item) => item.meta.fileName === fileName);
      if (removed?.previewUrl) {
        URL.revokeObjectURL(removed.previewUrl);
      }
      const next = prev.filter((item) => item.meta.fileName !== fileName);
      if (next.length === 0) {
        setStatus("waiting");
      }
      return next;
    });
  };

  const handleConfirmAttach = () => {
    if (syncedItems.length === 0) return;
    const filesToAttach = syncedItems.map((item) => item.file);
    if (onEvidencesAttached) {
      onEvidencesAttached(filesToAttach);
    } else if (onEvidenceAttached) {
      filesToAttach.forEach((f) => onEvidenceAttached(f));
    }
    requestClose();
  };

  const statusLabel =
    status === "verified"
      ? `${syncedItems.length} Synced`
      : status === "waiting"
        ? "Awaiting Phone"
        : status === "expired"
          ? "Expired"
          : loading
            ? "Starting…"
            : "Error";

  const statusToneClass =
    status === "verified"
      ? "is-verified"
      : status === "expired"
        ? "is-expired"
        : status === "error"
          ? "is-error"
          : "";

  const isUrgentCountdown = secondsRemaining > 0 && secondsRemaining <= 60;

  const modalFooter = (() => {
    if (!loading && status === "error") {
      return (
        <>
          <button
            type="button"
            className="svms-popup-btn svms-popup-btn--secondary"
            onClick={requestClose}
          >
            Close
          </button>
          <button
            type="button"
            onClick={initSession}
            className="svms-popup-btn svms-popup-btn--primary"
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Retry Session</span>
          </button>
        </>
      );
    }

    if (!loading && status === "expired") {
      return (
        <>
          <button
            type="button"
            className="svms-popup-btn svms-popup-btn--secondary"
            onClick={requestClose}
          >
            Close
          </button>
          <button
            type="button"
            onClick={initSession}
            className="svms-popup-btn svms-popup-btn--primary"
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Generate Fresh QR Code</span>
          </button>
        </>
      );
    }

    if (!loading && session && status === "waiting") {
      return (
        <>
          <span className="p2p-footer-live">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>
              {downloadingCount > 0
                ? `Downloading ${downloadingCount} item(s) over LAN…`
                : "Listening for incoming uploads"}
            </span>
          </span>
          <button
            type="button"
            className="svms-popup-btn svms-popup-btn--secondary"
            onClick={requestClose}
          >
            Cancel
          </button>
        </>
      );
    }

    if (!loading && session && status === "verified") {
      return (
        <>
          <button
            type="button"
            className="svms-popup-btn svms-popup-btn--secondary"
            onClick={requestClose}
          >
            Discard All
          </button>
          <button
            type="button"
            onClick={handleConfirmAttach}
            disabled={syncedItems.length === 0}
            className="svms-popup-btn svms-popup-btn--primary"
          >
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>
              Attach {syncedItems.length} Evidence File{syncedItems.length === 1 ? "" : "s"} to Complaint
            </span>
          </button>
        </>
      );
    }

    return (
      <button
        type="button"
        className="svms-popup-btn svms-popup-btn--secondary"
        onClick={requestClose}
      >
        Cancel
      </button>
    );
  })();

  return (
    <UnifiedModal
      open={isOpen}
      isClosing={isClosing}
      onClose={requestClose}
      size="lg"
      className="svms-modal-card--w640 p2p-modal-shell"
      tone="emerald"
      headerVariant="emerald-command"
      eyebrow="Local Wi-Fi Evidence Transfer"
      title="Phone Evidence Transfer"
      subtitle="Pair a smartphone on school Wi-Fi to transfer photos, PDFs, or videos directly into this report."
      icon={<Smartphone size={20} />}
      zIndex={9999}
      closeLabel="Close P2P pairing modal"
      footerAlign={!loading && session && status === "waiting" ? "between" : "end"}
      headerRight={
        <span className={`p2p-modal-status-pill ${statusToneClass}`.trim()} role="status" aria-live="polite">
          <span className="p2p-modal-status-dot" aria-hidden="true" />
          {statusLabel}
        </span>
      }
      subHeader={
        session && (status === "waiting" || status === "verified") ? (
          <div className="p2p-modal-telemetry">
            <span className="p2p-modal-telemetry-item">
              <Wifi size={14} aria-hidden="true" />
              <span className="p2p-modal-telemetry-label">Session</span>
              <strong className="p2p-modal-telemetry-val">{session.sessionId.slice(0, 8)}</strong>
            </span>
            <span className="p2p-modal-telemetry-item">
              <span className="p2p-modal-telemetry-label">Queue Slots</span>
              <strong className="p2p-modal-telemetry-val">
                {syncedItems.length} / {availableSlots}
              </strong>
            </span>
            <span className="p2p-modal-telemetry-item">
              <Clock size={14} aria-hidden="true" />
              <span className="p2p-modal-telemetry-label">Expires in</span>
              <strong className={`p2p-modal-telemetry-val ${isUrgentCountdown ? "is-urgent" : ""}`.trim()}>
                {formatTime(secondsRemaining)}
              </strong>
            </span>
          </div>
        ) : undefined
      }
      footer={modalFooter}
    >
      {loading && (
        <div
          className="p2p-pairing-sheet"
          aria-busy="true"
          aria-label="Initializing local Wi-Fi pairing session"
        >
          <div className="p2p-qr-column">
            <div className="p2p-skeleton-block p2p-skeleton-qr" />
            <div className="p2p-skeleton-block p2p-skeleton-caption" />
          </div>
          <div className="p2p-pairing-details">
            <div className="p2p-pin-region">
              <div>
                <div className="p2p-section-label">One-Time Kiosk PIN</div>
                <div className="p2p-skeleton-block p2p-skeleton-pin" />
              </div>
              <div className="p2p-skeleton-block p2p-skeleton-btn" />
            </div>
            <div className="p2p-steps-region">
              <div className="p2p-steps-list">
                <div className="p2p-skeleton-block p2p-skeleton-line" />
                <div className="p2p-skeleton-block p2p-skeleton-line" />
                <div className="p2p-skeleton-block p2p-skeleton-line p2p-skeleton-line--short" />
              </div>
            </div>
            <div className="p2p-url-region">
              <div className="p2p-skeleton-block p2p-skeleton-line p2p-skeleton-line--short" />
              <div className="p2p-skeleton-block p2p-skeleton-btn" />
            </div>
          </div>
        </div>
      )}

      {!loading && status === "error" && (
        <div className="p2p-state-panel">
          <div className="p2p-state-head">
            <div className="p2p-state-icon is-error">
              <AlertCircle size={18} aria-hidden="true" />
            </div>
            <h3 className="p2p-state-title">Session Initialization Failed</h3>
          </div>
          <PopupAlertBanner
            kind="error"
            compact
            message={errorMsg || "Unable to reach the local kiosk server."}
          />
        </div>
      )}

      {!loading && status === "expired" && (
        <div className="p2p-state-panel">
          <div className="p2p-state-head">
            <div className="p2p-state-icon is-warning">
              <AlertCircle size={18} aria-hidden="true" />
            </div>
            <h3 className="p2p-state-title">Pairing Session Expired</h3>
          </div>
          <PopupAlertBanner
            kind="warning"
            compact
            message="For intake privacy, pairing sessions expire automatically. Generate a fresh QR code to continue."
          />
        </div>
      )}

      {!loading && session && status === "waiting" && (
        <div className="p2p-pairing-sheet">
          <div className="p2p-qr-column">
            <div className="p2p-qr-canvas">
              <img
                src={session.qrCodeDataUrl}
                alt="Scan QR code with phone camera to upload evidence"
                className="p2p-qr-image"
              />
            </div>
            <p className="p2p-qr-caption">Scan QR code with phone camera</p>
          </div>

          <div className="p2p-pairing-details">
            <div className="p2p-pin-region">
              <div>
                <div className="p2p-section-label">One-Time Kiosk PIN</div>
                <div className="p2p-pin-digits">{session.pin}</div>
              </div>
              <button
                type="button"
                className={`p2p-action-btn ${copiedHashKey === "__pin__" ? "is-copied" : ""}`.trim()}
                onClick={() => handleCopyHash(session.pin, "__pin__")}
              >
                {copiedHashKey === "__pin__" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                <span>{copiedHashKey === "__pin__" ? "Copied" : "Copy PIN"}</span>
              </button>
            </div>

            <div className="p2p-steps-region">
              <ol className="p2p-steps-list">
                <li className="p2p-step-item">
                  <span className="p2p-step-num">1</span>
                  <span>Connect your smartphone to the same local school Wi-Fi network.</span>
                </li>
                <li className="p2p-step-item">
                  <span className="p2p-step-num">2</span>
                  <span>Scan the QR code or open the link below to auto-fill the pairing PIN.</span>
                </li>
                <li className="p2p-step-item">
                  <span className="p2p-step-num">3</span>
                  <span>Select photos, PDFs, or videos (up to 10 MB per file).</span>
                </li>
              </ol>
            </div>

            <div className="p2p-url-region" title={session.uploadUrl}>
              <span className="p2p-url-code">{session.uploadUrl}</span>
              <button
                type="button"
                className={`p2p-action-btn ${copiedHashKey === "__url__" ? "is-copied" : ""}`.trim()}
                onClick={() => handleCopyHash(session.uploadUrl, "__url__")}
              >
                {copiedHashKey === "__url__" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                <span>{copiedHashKey === "__url__" ? "Copied" : "Copy Link"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {!loading && session && status === "verified" && (
        <>
          <div className="p2p-verified-bar">
            <div className="p2p-verified-lead">
              <CheckCircle2 size={20} className="p2p-verified-check" aria-hidden="true" />
              <div>
                <div className="p2p-verified-title">
                  {syncedItems.length} Evidence File{syncedItems.length === 1 ? "" : "s"} Verified &amp; Staged
                </div>
                <div className="p2p-verified-sub">
                  {downloadingCount > 0
                    ? `Receiving ${downloadingCount} more file(s)…`
                    : "SHA-256 integrity verified · Add more from phone or attach below."}
                </div>
              </div>
            </div>

            {syncedItems.length < availableSlots && (
              <button
                type="button"
                className="p2p-action-btn"
                onClick={() => setShowQrInVerified((prev) => !prev)}
                aria-expanded={showQrInVerified}
              >
                <QrCode size={15} aria-hidden="true" />
                <span>{showQrInVerified ? "Hide QR" : "Show QR"}</span>
              </button>
            )}
          </div>

          {showQrInVerified && (
            <div className="p2p-qr-drawer">
              <img
                src={session.qrCodeDataUrl}
                alt="QR Code for another phone"
                className="p2p-qr-mini"
              />
              <div>
                <div className="p2p-qr-drawer-pin">
                  Active PIN: <code>{session.pin}</code>
                </div>
                <div className="p2p-qr-drawer-copy">
                  Scan with another device or keep submitting from your open smartphone browser tab.
                </div>
              </div>
            </div>
          )}

          <div className="p2p-evidence-ledger">
            {syncedItems.map(({ meta, previewUrl }) => (
              <div key={meta.fileName} className="p2p-evidence-row">
                <div className="p2p-evidence-top">
                  {previewUrl ? (
                    <img src={previewUrl} alt={meta.originalName} className="p2p-evidence-thumb" />
                  ) : (
                    <div className="p2p-evidence-filebox">
                      <FileText size={20} aria-hidden="true" />
                    </div>
                  )}
                  <div className="p2p-evidence-meta">
                    <div className="p2p-evidence-name" title={meta.originalName}>
                      {meta.originalName}
                    </div>
                    <div className="p2p-evidence-sub">
                      {formatFileSize(meta.fileSize)} · {meta.mimeType || "Document"}
                    </div>
                    {meta.description && (
                      <div className="p2p-evidence-note">
                        Note: &ldquo;{meta.description}&rdquo;
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="p2p-remove-btn"
                    onClick={() => handleRemoveSyncedItem(meta.fileName)}
                    title="Remove from attachment queue"
                    aria-label={`Remove ${meta.originalName} from attachment queue`}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>

                <div className="p2p-hash-line">
                  <span className="p2p-hash-text" title={meta.sha256Hash}>
                    <span className="p2p-hash-label">SHA-256:</span> {meta.sha256Hash}
                  </span>
                  <button
                    type="button"
                    className={`p2p-action-btn ${copiedHashKey === meta.fileName ? "is-copied" : ""}`.trim()}
                    onClick={() => handleCopyHash(meta.sha256Hash, meta.fileName)}
                  >
                    {copiedHashKey === meta.fileName ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                    <span>{copiedHashKey === meta.fileName ? "Copied" : "Copy Hash"}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </UnifiedModal>
  );
}
