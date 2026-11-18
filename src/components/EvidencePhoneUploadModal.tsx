import { useState, useEffect, useRef, useCallback } from "react";
import { useModalClosing } from "../lib/useModalClosing";
import {
  Smartphone,
  Wifi,
  ShieldCheck,
  CheckCircle2,
  Clock,
  RefreshCw,
  AlertCircle,
  X,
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
    return () => {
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
    navigator.clipboard?.writeText(hash).catch(() => {});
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

  if (!isOpen && !isClosing) return null;

  return (
    <div
      className={`svms-popup-backdrop p2p-modal-backdrop ${isClosing ? "is-closing" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="p2p-modal-title"
    >
      <div className={`svms-popup-card p2p-modal-card ${isClosing ? "is-closing" : ""}`}>
        {/* Forest-Emerald Command Header */}
        <div className="p2p-modal-header">
          <div className="p2p-modal-brand">
            <div className="p2p-modal-badge-icon">
              <Smartphone size={21} />
            </div>
            <div>
              <div className="p2p-modal-eyebrow">MFMC Guidance Office · Local Wi-Fi Sync</div>
              <h3 id="p2p-modal-title" className="p2p-modal-title">
                Peer-to-Peer Phone Evidence Transfer
              </h3>
              <p className="p2p-modal-subtitle">
                Scan the pairing QR code to stream incident photos, videos, or PDFs directly to this kiosk.
              </p>
            </div>
          </div>

          <div className="p2p-modal-header-right">
            <span className="p2p-modal-status-pill">
              <span className={`p2p-modal-status-dot ${status === "verified" ? "is-verified" : ""}`} />
              {status === "verified"
                ? `${syncedItems.length} Synced`
                : status === "waiting"
                  ? "Awaiting Phone"
                  : status === "expired"
                    ? "Expired"
                    : loading
                      ? "Starting…"
                      : "Error"}
            </span>
            <button
              type="button"
              onClick={requestClose}
              aria-label="Close P2P pairing modal"
              className="p2p-modal-close"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Live Telemetry Bar */}
        {session && (status === "waiting" || status === "verified") && (
          <div className="p2p-modal-telemetry">
            <span className="p2p-modal-telemetry-item">
              <Wifi size={14} />
              LAN Kiosk Session: <strong>{session.sessionId.slice(0, 8)}</strong>
            </span>
            <span className="p2p-modal-telemetry-item">
              <span>Queue Slots:</span>
              <strong>
                {syncedItems.length} / {availableSlots}
              </strong>
            </span>
            <span className="p2p-modal-telemetry-item">
              <Clock size={14} />
              <span>Expires in</span>
              <strong>{formatTime(secondsRemaining)}</strong>
            </span>
          </div>
        )}

        {/* Modal Body */}
        <div className="p2p-modal-body">
          {loading && (
            <div className="p2p-modal-center-state">
              <RefreshCw
                size={28}
                className="animate-spin"
                style={{ color: "#059669", margin: "0 auto 12px" }}
              />
              <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#0f172a" }}>
                Initializing Local Wi-Fi Session…
              </div>
              <p style={{ margin: "6px 0 0", fontSize: "0.8rem", color: "#64748b" }}>
                Binding ephemeral session token &amp; generating encrypted LAN QR endpoint
              </p>
            </div>
          )}

          {!loading && status === "error" && (
            <div className="p2p-modal-center-state">
              <AlertCircle size={34} style={{ color: "#ef4444", margin: "0 auto 10px" }} />
              <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#991b1b" }}>
                Session Initialization Failed
              </div>
              <p style={{ margin: "6px 0 16px", fontSize: "0.82rem", color: "#b91c1c" }}>
                {errorMsg || "Unable to reach the local kiosk server."}
              </p>
              <button type="button" onClick={initSession} className="p2p-kiosk-btn">
                <RefreshCw size={15} /> Retry Session
              </button>
            </div>
          )}

          {!loading && status === "expired" && (
            <div className="p2p-modal-center-state">
              <AlertCircle size={34} style={{ color: "#d97706", margin: "0 auto 10px" }} />
              <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#92400e" }}>
                Pairing Session Expired
              </div>
              <p style={{ margin: "6px 0 16px", fontSize: "0.82rem", color: "#64748b" }}>
                For intake privacy, temporary kiosk pairing sessions expire automatically. Generate a fresh QR code to continue.
              </p>
              <button type="button" onClick={initSession} className="p2p-kiosk-btn">
                <RefreshCw size={15} /> Generate Fresh QR Code
              </button>
            </div>
          )}

          {!loading && session && status === "waiting" && (
            <>
              <div className="p2p-pairing-grid">
                <div className="p2p-qr-stage">
                  <div className="p2p-qr-frame">
                    <img
                      src={session.qrCodeDataUrl}
                      alt="Scan QR code with phone camera to upload evidence"
                      className="p2p-qr-image"
                    />
                  </div>
                  <div className="p2p-qr-caption">Point Smartphone Camera Here</div>
                  <div style={{ fontSize: "0.7rem", color: "#64748b", marginTop: "2px", textAlign: "center" }}>
                    No app install · Works offline on school Wi-Fi
                  </div>
                </div>

                <div className="p2p-pairing-info">
                  <div className="p2p-pin-card">
                    <div>
                      <div className="p2p-pin-eyebrow">One-Time Kiosk PIN</div>
                      <div className="p2p-pin-digits">{session.pin}</div>
                    </div>
                    <button
                      type="button"
                      className="p2p-copy-chip"
                      onClick={() => handleCopyHash(session.pin, "__pin__")}
                    >
                      {copiedHashKey === "__pin__" ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedHashKey === "__pin__" ? "Copied" : "Copy PIN"}</span>
                    </button>
                  </div>

                  <div className="p2p-steps-card">
                    <ol className="p2p-steps-list">
                      <li className="p2p-step-item">
                        <span className="p2p-step-num">1</span>
                        <span>Connect your smartphone to the same local school Wi-Fi network.</span>
                      </li>
                      <li className="p2p-step-item">
                        <span className="p2p-step-num">2</span>
                        <span>Scan the QR code (or open the LAN link below) — the 4-digit PIN fills automatically.</span>
                      </li>
                      <li className="p2p-step-item">
                        <span className="p2p-step-num">3</span>
                        <span>Capture photos or pick PDFs/videos (max 10 MB each); items appear here immediately.</span>
                      </li>
                    </ol>
                  </div>

                  <div className="p2p-url-strip" title={session.uploadUrl}>
                    <span className="p2p-url-code">{session.uploadUrl}</span>
                    <button
                      type="button"
                      className="p2p-copy-chip"
                      onClick={() => handleCopyHash(session.uploadUrl, "__url__")}
                    >
                      {copiedHashKey === "__url__" ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedHashKey === "__url__" ? "Copied" : "Copy Link"}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="p2p-modal-footer-wait">
                <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                  <ShieldCheck size={15} style={{ color: "#059669", flexShrink: 0 }} />
                  <span>
                    {downloadingCount > 0
                      ? `Downloading ${downloadingCount} incoming item(s) over LAN…`
                      : "Listening for incoming smartphone uploads in real time…"}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={requestClose}
                  style={{
                    background: "none",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    padding: "5px 12px",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    color: "#475569",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
              </div>
            </>
          )}

          {!loading && session && status === "verified" && (
            <>
              <div className="p2p-verified-banner">
                <div className="p2p-verified-lead">
                  <div className="p2p-verified-icon">
                    <CheckCircle2 size={19} />
                  </div>
                  <div>
                    <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "#064e3b" }}>
                      {syncedItems.length} Evidence File{syncedItems.length === 1 ? "" : "s"} Verified &amp; Staged
                    </div>
                    <div style={{ fontSize: "0.74rem", color: "#047857" }}>
                      {downloadingCount > 0
                        ? `Receiving ${downloadingCount} more file(s)…`
                        : "SHA-256 integrity confirmed · Continue sending on phone or attach below."}
                    </div>
                  </div>
                </div>

                {syncedItems.length < availableSlots && (
                  <button
                    type="button"
                    className="p2p-copy-chip"
                    onClick={() => setShowQrInVerified((prev) => !prev)}
                  >
                    <QrCode size={13} />
                    <span>{showQrInVerified ? "Hide QR" : "Show QR"}</span>
                  </button>
                )}
              </div>

              {showQrInVerified && (
                <div className="p2p-qr-drawer">
                  <img
                    src={session.qrCodeDataUrl}
                    alt="QR Code for another phone"
                    style={{
                      width: "92px",
                      height: "92px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ fontSize: "0.76rem", color: "#334155" }}>
                    <div style={{ fontWeight: 700, color: "#0f3d2b", fontSize: "0.82rem" }}>
                      Active PIN: <span style={{ letterSpacing: "0.14em" }}>{session.pin}</span>
                    </div>
                    <div style={{ color: "#64748b", marginTop: "3px", lineHeight: 1.4 }}>
                      Scan with another device or keep submitting from your open smartphone browser tab.
                    </div>
                  </div>
                </div>
              )}

              <div className="p2p-evidence-list">
                {syncedItems.map(({ meta, previewUrl }) => (
                  <div key={meta.fileName} className="p2p-evidence-item">
                    <div className="p2p-evidence-top">
                      {previewUrl ? (
                        <img src={previewUrl} alt={meta.originalName} className="p2p-evidence-thumb" />
                      ) : (
                        <div className="p2p-evidence-filebox">
                          <FileText size={22} />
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
                          <div style={{ fontSize: "0.72rem", color: "#065f46", marginTop: "3px" }}>
                            Note: &ldquo;{meta.description}&rdquo;
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveSyncedItem(meta.fileName)}
                        title="Remove from attachment queue"
                        style={{
                          background: "#fef2f2",
                          border: "1px solid #fecaca",
                          color: "#dc2626",
                          width: "28px",
                          height: "28px",
                          borderRadius: "8px",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                          flexShrink: 0,
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <div className="p2p-hash-row">
                      <span className="p2p-hash-text" title={meta.sha256Hash}>
                        <strong style={{ color: "#065f46" }}>SHA-256:</strong> {meta.sha256Hash}
                      </span>
                      <button
                        type="button"
                        className="p2p-copy-chip"
                        style={{
                          padding: "3px 8px",
                          fontSize: "0.68rem",
                          color: copiedHashKey === meta.fileName ? "#16a34a" : "#475569",
                        }}
                        onClick={() => handleCopyHash(meta.sha256Hash, meta.fileName)}
                      >
                        {copiedHashKey === meta.fileName ? <Check size={11} /> : <Copy size={11} />}
                        <span>{copiedHashKey === meta.fileName ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p2p-modal-actions">
                <button
                  type="button"
                  onClick={requestClose}
                  style={{
                    background: "#ffffff",
                    border: "1px solid #cbd5e1",
                    borderRadius: "10px",
                    padding: "9px 16px",
                    fontSize: "0.82rem",
                    fontWeight: 600,
                    color: "#475569",
                    cursor: "pointer",
                  }}
                >
                  Discard All
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAttach}
                  disabled={syncedItems.length === 0}
                  className="p2p-kiosk-btn"
                  style={{
                    opacity: syncedItems.length === 0 ? 0.55 : 1,
                    cursor: syncedItems.length === 0 ? "not-allowed" : "pointer",
                  }}
                >
                  <CheckCircle2 size={16} />
                  Attach {syncedItems.length} Evidence File{syncedItems.length === 1 ? "" : "s"} to Complaint
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
