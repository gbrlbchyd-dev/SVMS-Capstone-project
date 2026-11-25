import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FileText,
  FolderOpen,
  History,
  Paperclip,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import marcellinoLogo from "../assets/marcellino.png";
import alaminosLogo from "../assets/alaminos.png";
import HandbookSearch, { type HandbookSearchPage } from "../components/HandbookSearch";
import UnifiedSelect from "../components/UnifiedSelect";
import { UnifiedDatePicker } from "../components/UnifiedDateTimePicker";
import {
  HandbookMarkdownContent,
  exportHandbookToPdf,
  type HandbookDocumentPayload,
  type HandbookMetadata,
  type HandbookPageData,
  type HandbookScopeKey,
} from "../lib/handbookMarkdown";

export interface HandbookWorkspaceProps {
  departmentLabel: string;
  defaultScope: HandbookScopeKey;
}

type WorkspaceMode = "reader" | "editor" | "files";
type EditorPaneMode = "split" | "edit" | "preview";
const WORKSPACE_MODE_ORDER: Record<WorkspaceMode, number> = {
  reader: 0,
  editor: 1,
  files: 2,
};
type FlipState =
  | ""
  | "flip-out-next"
  | "flip-in-next"
  | "flip-out-prev"
  | "flip-in-prev";

const EMPTY_METADATA: HandbookMetadata = {
  title: "Marcelino Fule Memorial College — Student Handbook",
  department: "Institutional Handbook",
  edition: "Revised 2025",
  effectiveDate: "",
  revisionSummary: "",
  updatedBy: "",
  updatedAt: "",
};

const MARKDOWN_SNIPPETS: Array<{ label: string; snippet: string }> = [
  { label: "+ Heading", snippet: "\n### Section Heading\n\nParagraph text here.\n" },
  { label: "+ Table", snippet: "\n| Column A | Column B |\n| :--- | :--- |\n| Item 1 | Details |\n| Item 2 | Details |\n" },
  { label: "+ Notice", snippet: "\n:::callout Official Policy Note\nWrite important institutional guidance here.\n:::\n" },
  { label: "+ Light Offense", snippet: "\n:::light Light Offenses\n- Example light offense item\n:::\n" },
  { label: "+ Major Offense", snippet: "\n:::major Major Offenses\n- Example major offense item\n:::\n" },
  { label: "+ Grave Offense", snippet: "\n:::grave Grave Offenses\n- Example grave offense item\n:::\n" },
  { label: "+ Penalty", snippet: "\n:::penalty Administrative Sanctions\n- **1st Offense:** Written Warning & Guidance Counseling\n:::\n" },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function stripMarkdownQuick(md: string): string {
  return md
    .replace(/^:::\s*[a-zA-Z0-9_-]*.*$/gm, " ")
    .replace(/[#>*_`~|\[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export default function HandbookWorkspace({
  departmentLabel,
  defaultScope,
}: HandbookWorkspaceProps) {
  const [selectedScope, setSelectedScope] = useState<HandbookScopeKey>(defaultScope);
  const [payload, setPayload] = useState<HandbookDocumentPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [mode, setMode] = useState<WorkspaceMode>("reader");
  const [modeAnimClass, setModeAnimClass] = useState<string>("rpt-anim-fade");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const switchWorkspaceMode = (nextMode: WorkspaceMode) => {
    if (nextMode === mode) return;
    setModeAnimClass(
      WORKSPACE_MODE_ORDER[nextMode] >= WORKSPACE_MODE_ORDER[mode]
        ? "rpt-anim-right"
        : "rpt-anim-left",
    );
    setMode(nextMode);
  };

  // Reader state
  const [curPage, setCurPage] = useState(0);
  const [flipState, setFlipState] = useState<FlipState>("");
  const [searchQuery, setSearchQuery] = useState("");
  const flipTimeoutRef = useRef<number | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // Visual editor state
  const [draftMeta, setDraftMeta] = useState<HandbookMetadata>(EMPTY_METADATA);
  const [draftPages, setDraftPages] = useState<HandbookPageData[]>([]);
  const [selectedEditIdx, setSelectedEditIdx] = useState(0);
  const [editorPane, setEditorPane] = useState<EditorPaneMode>("split");
  const [hasUnsavedSections, setHasUnsavedSections] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Raw file & import state
  const [draftRaw, setDraftRaw] = useState("");
  const [hasUnsavedRaw, setHasUnsavedRaw] = useState(false);
  const [importEdition, setImportEdition] = useState("");
  const [importEffectiveDate, setImportEffectiveDate] = useState("");
  const [importSummary, setImportSummary] = useState("");
  const [confirmRestore, setConfirmRestore] = useState<
    | null
    | { target: "master" | "default-2025" | "revision"; revisionFileName?: string; label: string }
  >(null);

  const importFileRef = useRef<HTMLInputElement | null>(null);
  const pdfAttachRef = useRef<HTMLInputElement | null>(null);

  const syncDraftsFromPayload = useCallback((doc: HandbookDocumentPayload) => {
    setDraftMeta({ ...doc.metadata });
    setDraftPages(doc.pages.map((p) => ({ ...p })));
    setDraftRaw(doc.rawMarkdown);
    setHasUnsavedSections(false);
    setHasUnsavedRaw(false);
    setSelectedEditIdx((prev) => Math.min(prev, Math.max(0, doc.pages.length - 1)));
    setCurPage((prev) => Math.min(prev, Math.max(0, doc.pages.length - 1)));
    setImportEdition(doc.metadata.edition || "");
    setImportEffectiveDate(doc.metadata.effectiveDate || "");
    setImportSummary("");
  }, []);

  const fetchHandbook = useCallback(
    async (scopeToLoad: HandbookScopeKey) => {
      setLoading(true);
      try {
        const res = await fetch(`/api/handbook?scope=${encodeURIComponent(scopeToLoad)}`, {
          credentials: "include",
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || "Failed to load Student Handbook file.");
        }
        setPayload(data as HandbookDocumentPayload);
        syncDraftsFromPayload(data as HandbookDocumentPayload);
      } catch (err) {
        setFeedback({
          type: "error",
          text: err instanceof Error ? err.message : "Could not read Student Handbook file.",
        });
      } finally {
        setLoading(false);
      }
    },
    [syncDraftsFromPayload],
  );

  useEffect(() => {
    fetchHandbook(selectedScope);
  }, [fetchHandbook, selectedScope]);

  useEffect(() => {
    return () => {
      if (flipTimeoutRef.current) {
        window.clearTimeout(flipTimeoutRef.current);
      }
    };
  }, []);

  const readerPages = payload?.pages || [];

  const searchablePages: HandbookSearchPage[] = useMemo(
    () =>
      readerPages.map((p) => ({
        tag: p.tag,
        title: p.title,
        searchText: p.searchText || `${p.tag} ${p.title} ${stripMarkdownQuick(p.markdown)}`,
      })),
    [readerPages],
  );

  const flipToPage = useCallback(
    (targetIdx: number) => {
      if (readerPages.length === 0) return;
      const clamped = Math.max(0, Math.min(readerPages.length - 1, targetIdx));
      if (clamped === curPage) return;

      const isForward = clamped > curPage;
      if (flipTimeoutRef.current) {
        window.clearTimeout(flipTimeoutRef.current);
      }
      setFlipState(isForward ? "flip-out-next" : "flip-out-prev");
      flipTimeoutRef.current = window.setTimeout(() => {
        setCurPage(clamped);
        if (wrapRef.current) {
          wrapRef.current.scrollTop = 0;
        }
        setFlipState(isForward ? "flip-in-next" : "flip-in-prev");
        flipTimeoutRef.current = window.setTimeout(() => {
          setFlipState("");
        }, 280);
      }, 210);
    },
    [curPage, readerPages.length],
  );

  // Keyboard navigation in Reader view
  useEffect(() => {
    if (mode !== "reader" && payload?.canEdit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowRight") flipToPage(curPage + 1);
      if (e.key === "ArrowLeft") flipToPage(curPage - 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, payload?.canEdit, curPage, flipToPage]);

  const scopeOptions = useMemo(() => {
    if (!payload) return [];
    if (payload.isSuperAdmin) {
      return payload.scopes.map((s) => ({
        value: s.scope,
        label:
          s.scope === "master"
            ? `${s.label} (${s.filename})`
            : `${s.label}${s.hasOverride ? " • Custom Override" : " • Inherits Master"}`,
      }));
    }
    const assigned = payload.assignedScope || defaultScope;
    const assignedEntry = payload.scopes.find((s) => s.scope === assigned);
    return [
      {
        value: assigned,
        label: `${assignedEntry?.label || departmentLabel}${assignedEntry?.hasOverride ? " (Custom Edition)" : " (Inherits Master)"
          }`,
      },
      {
        value: "master",
        label: "Institutional Master (Read-Only Reference)",
      },
    ];
  }, [payload, defaultScope, departmentLabel]);

  const handleScopeChange = (nextScope: string) => {
    const typed = nextScope as HandbookScopeKey;
    setSelectedScope(typed);
    setCurPage(0);
    setFeedback(null);
    if (!payload?.canEdit && mode !== "reader") {
      setMode("reader");
    }
  };

  const handleSaveSections = async () => {
    if (!payload?.canEdit || saving) return;
    if (draftPages.length === 0) {
      setFeedback({ type: "error", text: "Handbook must contain at least one section." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/handbook", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          scope: selectedScope,
          metadata: draftMeta,
          pages: draftPages.map((p) => ({
            tag: p.tag,
            title: p.title,
            markdown: p.markdown,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to save Student Handbook changes.");
      }
      setPayload(data as HandbookDocumentPayload);
      syncDraftsFromPayload(data as HandbookDocumentPayload);
      setFeedback({
        type: "success",
        text: data.message || `Saved changes to ${data.activeFile}.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save changes.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRaw = async () => {
    if (!payload?.canEdit || saving) return;
    if (!draftRaw.trim()) {
      setFeedback({ type: "error", text: "Raw markdown file cannot be empty." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/handbook", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          scope: selectedScope,
          rawMarkdown: draftRaw,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to save raw handbook file.");
      }
      setPayload(data as HandbookDocumentPayload);
      syncDraftsFromPayload(data as HandbookDocumentPayload);
      setFeedback({
        type: "success",
        text: data.message || `Saved raw file ${data.activeFile}.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save raw handbook file.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !payload?.canEdit || saving) return;

    setSaving(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("scope", selectedScope);
      if (importEdition.trim()) formData.append("edition", importEdition.trim());
      if (importEffectiveDate.trim()) formData.append("effectiveDate", importEffectiveDate.trim());
      if (importSummary.trim()) formData.append("revisionSummary", importSummary.trim());

      const res = await fetch("/api/handbook/import", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Could not import handbook file.");
      }
      setPayload(data as HandbookDocumentPayload);
      syncDraftsFromPayload(data as HandbookDocumentPayload);
      setCurPage(0);
      setFeedback({
        type: "success",
        text: data.message || `Imported ${file.name} successfully.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to import handbook file.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAttachPdf = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !payload?.canEdit || saving) return;

    setSaving(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("scope", selectedScope);
      const res = await fetch("/api/handbook/attachment", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Could not attach PDF circular.");
      }
      setPayload(data as HandbookDocumentPayload);
      syncDraftsFromPayload(data as HandbookDocumentPayload);
      setFeedback({
        type: "success",
        text: data.message || `Attached PDF circular "${file.name}".`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to attach PDF circular.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAttachment = async () => {
    if (!payload?.canEdit || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/handbook/attachment?scope=${encodeURIComponent(selectedScope)}`,
        {
          method: "DELETE",
          credentials: "include",
        },
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Could not remove PDF circular.");
      }
      setPayload(data as HandbookDocumentPayload);
      syncDraftsFromPayload(data as HandbookDocumentPayload);
      setFeedback({
        type: "success",
        text: data.message || "Official PDF circular removed.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to remove PDF circular.",
      });
    } finally {
      setSaving(false);
    }
  };

  const executeRestore = async () => {
    if (!confirmRestore || !payload?.canEdit || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/handbook/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          scope: selectedScope,
          target: confirmRestore.target,
          revisionFileName: confirmRestore.revisionFileName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Could not restore handbook revision.");
      }
      setPayload(data as HandbookDocumentPayload);
      syncDraftsFromPayload(data as HandbookDocumentPayload);
      setConfirmRestore(null);
      setFeedback({
        type: "success",
        text: data.message || "Handbook revision restored.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to restore revision.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async () => {
    if (!payload || exportingPdf) return;
    setExportingPdf(true);
    setFeedback(null);
    try {
      await exportHandbookToPdf(payload, departmentLabel);
      setFeedback({
        type: "success",
        text: `Generated official PDF (${payload.metadata.edition || "Handbook"}).`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to generate Handbook PDF.",
      });
    } finally {
      setExportingPdf(false);
    }
  };

  // Visual editor section helpers
  const activeDraftPage = draftPages[selectedEditIdx] || draftPages[0] || null;

  const updateDraftPage = (idx: number, patch: Partial<HandbookPageData>) => {
    setDraftPages((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    );
    setHasUnsavedSections(true);
  };

  const addDraftSection = () => {
    const newSec: HandbookPageData = {
      id: String(Date.now()),
      tag: `NEW SECTION`,
      title: `Untitled Policy Revision`,
      markdown: "## Policy Revision Title\n\nEnter the revised policy provisions here.\n",
      searchText: "",
    };
    setDraftPages((prev) => {
      const next = [...prev, newSec];
      setSelectedEditIdx(next.length - 1);
      return next;
    });
    setHasUnsavedSections(true);
  };

  const moveDraftSection = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draftPages.length) return;
    setDraftPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setSelectedEditIdx(target);
    setHasUnsavedSections(true);
  };

  const removeDraftSection = (idx: number) => {
    if (draftPages.length <= 1) {
      setFeedback({ type: "error", text: "The handbook must keep at least one section." });
      return;
    }
    setDraftPages((prev) => prev.filter((_, i) => i !== idx));
    setSelectedEditIdx((prev) => Math.max(0, Math.min(prev, draftPages.length - 2)));
    setHasUnsavedSections(true);
  };

  const insertMarkdownSnippet = (snippet: string) => {
    if (!activeDraftPage) return;
    const el = textareaRef.current;
    if (!el) {
      updateDraftPage(selectedEditIdx, {
        markdown: `${activeDraftPage.markdown}${snippet}`,
      });
      return;
    }
    const start = el.selectionStart ?? activeDraftPage.markdown.length;
    const end = el.selectionEnd ?? start;
    const nextMd =
      activeDraftPage.markdown.slice(0, start) +
      snippet +
      activeDraftPage.markdown.slice(end);
    updateDraftPage(selectedEditIdx, { markdown: nextMd });
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const activeReaderPage = readerPages[curPage] || readerPages[0] || null;
  const canSwitchToEdit = Boolean(payload?.canEdit);
  const effectiveMode: WorkspaceMode = canSwitchToEdit ? mode : "reader";

  return (
    <div className="hb-workspace">
      {/* Top Toolbar */}
      <div className="hb-toolbar">
        <div className="hb-toolbar-left">
          <nav className="svms-ux-breadcrumb" aria-label="Handbook workspace breadcrumb">
            <a
              href={
                !departmentLabel || departmentLabel === "All Departments"
                  ? "/dash"
                  : departmentLabel.toLowerCase().includes("elementary")
                    ? "/elemdash"
                    : departmentLabel.toLowerCase().includes("junior")
                      ? "/jhdash"
                      : departmentLabel.toLowerCase().includes("senior")
                        ? "/shdash"
                        : "/collegedash"
              }
              className="svms-ux-crumb"
            >
              {!departmentLabel || departmentLabel === "All Departments"
                ? "Super Admin Dashboard"
                : `${departmentLabel} Dashboard`}
            </a>
            <span className="svms-ux-crumb-sep" aria-hidden="true">/</span>
            <span className="svms-ux-crumb is-current">Student Handbook</span>
          </nav>
          <div className="hb-file-badge" title={payload?.storagePath || "db/handbooks/master.md"}>
            <FileText size={15} />
            <span className="hb-file-name">{payload?.activeFile || "master.md"}</span>
            <span
              className={`hb-source-pill ${payload?.source === "department-override"
                ? "is-custom"
                : payload?.source === "inherited-master"
                  ? "is-inherited"
                  : "is-master"
                }`}
            >
              {payload?.source === "department-override"
                ? "Custom Dept File"
                : payload?.source === "inherited-master"
                  ? "Inherits Master"
                  : "Institutional Master"}
            </span>
          </div>

          {payload?.metadata?.edition && (
            <div className="hb-edition-meta">
              <span className="hb-edition-chip">{payload.metadata.edition}</span>
              {payload.metadata.effectiveDate && (
                <span className="hb-updated-text">
                  Effective {payload.metadata.effectiveDate}
                </span>
              )}
              {payload.metadata.updatedAt && (
                <span className="hb-updated-text">
                  • Updated {formatDateTime(payload.metadata.updatedAt)}
                  {payload.metadata.updatedBy ? ` by ${payload.metadata.updatedBy}` : ""}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="hb-toolbar-right">
          {scopeOptions.length > 0 && (
            <div className="hb-scope-select-wrap">
              <UnifiedSelect
                value={selectedScope}
                onValueChange={handleScopeChange}
                options={scopeOptions}
                aria-label="Handbook File Scope"
              />
            </div>
          )}

          {canSwitchToEdit ? (
            <div className="hb-mode-tabs" role="tablist" aria-label="Handbook Workspace Modes">
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === "reader"}
                className={`hb-mode-tab ${effectiveMode === "reader" ? "is-active" : ""}`}
                onClick={() => switchWorkspaceMode("reader")}
              >
                <BookOpen size={14} />
                <span>Reader</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === "editor"}
                className={`hb-mode-tab ${effectiveMode === "editor" ? "is-active" : ""}`}
                onClick={() => switchWorkspaceMode("editor")}
              >
                <Edit3 size={14} />
                <span>Edit Sections</span>
                {hasUnsavedSections && <span className="hb-dirty-dot" />}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === "files"}
                className={`hb-mode-tab ${effectiveMode === "files" ? "is-active" : ""}`}
                onClick={() => switchWorkspaceMode("files")}
              >
                <FolderOpen size={14} />
                <span>File & Revisions</span>
                {hasUnsavedRaw && <span className="hb-dirty-dot" />}
              </button>
            </div>
          ) : payload ? (
            <span
              className="hb-readonly-pill"
              title="Only the Super Admin and Associate Super Admin have the authority to revise the Student Handbook."
            >
              Read-Only • Super Admin / Associate Authority
            </span>
          ) : null}

          <div className="hb-action-cluster">
            {effectiveMode === "reader" && (
              <HandbookSearch
                pages={searchablePages}
                query={searchQuery}
                onQueryChange={setSearchQuery}
                onSelect={(idx) => flipToPage(idx)}
              />
            )}
            <a
              href={`/api/handbook/download?scope=${encodeURIComponent(selectedScope)}`}
              className="hb-btn hb-btn-secondary"
              title="Download editable Markdown (.md) handbook file"
            >
              <Download size={14} />
              <span>.MD File</span>
            </a>
            <button
              type="button"
              className="hb-btn hb-btn-primary"
              onClick={handleExportPdf}
              disabled={loading || exportingPdf || !payload}
              title="Generate official branded PDF copy"
            >
              <FileText size={14} />
              <span>{exportingPdf ? "Exporting..." : "Export PDF"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div className={`hb-feedback-banner ${feedback.type}`} role="status">
          {feedback.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{feedback.text}</span>
          <button
            type="button"
            className="hb-feedback-close"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notice"
          >
            ×
          </button>
        </div>
      )}

      {/* Official PDF Circular Banner (when attached) */}
      {payload?.attachment && (
        <div className="hb-circular-banner">
          <div className="hb-circular-info">
            <Paperclip size={15} />
            <span>
              <strong>Official Revision Circular Attached:</strong>{" "}
              {payload.attachment.originalName} ({formatBytes(payload.attachment.sizeBytes)})
              {payload.attachment.inheritedFromMaster ? " • Inherited from Master" : ""}
            </span>
          </div>
          <div className="hb-circular-actions">
            <a
              href={payload.attachment.url}
              target="_blank"
              rel="noopener noreferrer"
              className="hb-btn hb-btn-secondary hb-btn-xs"
            >
              <ExternalLink size={13} />
              <span>View PDF Circular</span>
            </a>
            {payload.canEdit && !payload.attachment.inheritedFromMaster && (
              <button
                type="button"
                className="hb-btn hb-btn-danger hb-btn-xs"
                onClick={handleDeleteAttachment}
                disabled={saving}
              >
                <Trash2 size={13} />
                <span>Remove</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      {loading ? (
        <div className="hb-loading-state">
          <div className="hb-spinner" />
          <p>Loading Student Handbook file from disk...</p>
        </div>
      ) : !payload ? (
        <div className="hb-loading-state">
          <AlertCircle size={28} />
          <p>Unable to load handbook file.</p>
          <button
            type="button"
            className="hb-btn hb-btn-primary"
            onClick={() => fetchHandbook(selectedScope)}
          >
            Retry
          </button>
        </div>
      ) : (
        <div key={`${selectedScope}-${effectiveMode}`} className={modeAnimClass}>
          {effectiveMode === "reader" ? (
            /* ── READER VIEW ─────────────────────────────────────────────────── */
            <div className="hb-reader-layout">
              <aside className="hb-toc-panel" aria-label="Handbook Table of Contents">
                <div className="hb-toc-header">
                  <span>Table of Contents</span>
                  <span className="hb-toc-count">{readerPages.length} Sections</span>
                </div>
                <div className="hb-toc-list">
                  {readerPages.map((p, idx) => (
                    <button
                      key={p.id || idx}
                      type="button"
                      className={`hb-toc-item ${idx === curPage ? "is-active" : ""}`}
                      onClick={() => flipToPage(idx)}
                    >
                      <span className="hb-toc-num">{String(idx + 1).padStart(2, "0")}</span>
                      <div className="hb-toc-text">
                        <span className="hb-toc-tag">{p.tag}</span>
                        <span className="hb-toc-title">{p.title}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </aside>

              <section className="hb-stage">
                <div className="hb-scene">
                  <div className={`hb-book ${flipState}`}>
                    <div className="hb-page">
                      <div className="hb-wrap" ref={wrapRef}>
                        <header className="hb-letterhead">
                          <img src={marcellinoLogo} alt="MFMC Seal" className="hb-lh-logo" />
                          <div className="hb-lh-center">
                            <div className="hb-lh-college">MARCELINO FULE MEMORIAL COLLEGE</div>
                            <div className="hb-lh-dept">
                              {payload.metadata.department || departmentLabel}
                            </div>
                            <div className="hb-lh-address">
                              M.H. Del Pilar St., Poblacion 1, Alaminos, Laguna •{" "}
                              {payload.metadata.edition}
                            </div>
                          </div>
                          <img src={alaminosLogo} alt="Alaminos Seal" className="hb-lh-logo" />
                        </header>

                        {activeReaderPage && (
                          <>
                            <div className="hb-page-meta-bar">
                              <span className="hb-page-tag">{activeReaderPage.tag}</span>
                              <span className="hb-page-index">
                                Section {curPage + 1} of {readerPages.length}
                              </span>
                            </div>
                            <h2 className="hb-page-heading">{activeReaderPage.title}</h2>
                            <div className="hb-content">
                              <HandbookMarkdownContent
                                markdown={activeReaderPage.markdown}
                                searchQuery={searchQuery}
                                pageKey={`${payload.scope}-${curPage}`}
                              />
                            </div>
                          </>
                        )}
                      </div>

                      <footer className="hb-pager">
                        <button
                          type="button"
                          className="hb-pager-btn"
                          onClick={() => flipToPage(curPage - 1)}
                          disabled={curPage <= 0}
                        >
                          <ChevronLeft size={16} />
                          <span>Previous</span>
                        </button>

                        <div className="hb-pager-center">
                          <span>
                            Page <strong>{curPage + 1}</strong> / {readerPages.length}
                          </span>
                          {payload.canEdit && (
                            <button
                              type="button"
                              className="hb-quick-edit-link"
                              onClick={() => {
                                setSelectedEditIdx(curPage);
                                switchWorkspaceMode("editor");
                              }}
                            >
                              <Edit3 size={12} />
                              <span>Edit this section</span>
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          className="hb-pager-btn"
                          onClick={() => flipToPage(curPage + 1)}
                          disabled={curPage >= readerPages.length - 1}
                        >
                          <span>Next</span>
                          <ChevronRight size={16} />
                        </button>
                      </footer>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          ) : effectiveMode === "editor" ? (
            /* ── VISUAL SECTION EDITOR ───────────────────────────────────────── */
            <div className="hb-editor-layout">
              <div className="hb-meta-card">
                <div className="hb-meta-card-title">Document Information</div>
                <div className="hb-meta-grid">
                  <label className="hb-field">
                    <span>Document Title</span>
                    <input
                      type="text"
                      value={draftMeta.title}
                      onChange={(e) => {
                        setDraftMeta((m) => ({ ...m, title: e.target.value }));
                        setHasUnsavedSections(true);
                      }}
                    />
                  </label>
                  <label className="hb-field">
                    <span>Department / Unit Label</span>
                    <input
                      type="text"
                      value={draftMeta.department}
                      onChange={(e) => {
                        setDraftMeta((m) => ({ ...m, department: e.target.value }));
                        setHasUnsavedSections(true);
                      }}
                    />
                  </label>
                  <label className="hb-field">
                    <span>Edition / Revision Version</span>
                    <input
                      type="text"
                      placeholder="e.g. Revised 2026"
                      value={draftMeta.edition}
                      onChange={(e) => {
                        setDraftMeta((m) => ({ ...m, edition: e.target.value }));
                        setHasUnsavedSections(true);
                      }}
                    />
                  </label>
                  <div className="hb-field">
                    <span>Effective Date</span>
                    <UnifiedDatePicker
                      value={draftMeta.effectiveDate}
                      onValueChange={(val) => {
                        setDraftMeta((m) => ({ ...m, effectiveDate: val }));
                        setHasUnsavedSections(true);
                      }}
                      placeholder="Select effective date"
                    />
                  </div>
                  <label className="hb-field hb-field-wide">
                    <span>Revision Summary / Higher Education Memo Reference</span>
                    <input
                      type="text"
                      placeholder="e.g. Updated in compliance with CHED / Higher Education Board Resolution"
                      value={draftMeta.revisionSummary}
                      onChange={(e) => {
                        setDraftMeta((m) => ({ ...m, revisionSummary: e.target.value }));
                        setHasUnsavedSections(true);
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="hb-editor-split">
                <aside className="hb-section-sidebar">
                  <div className="hb-section-sidebar-head">
                    <span>Sections ({draftPages.length})</span>
                    <button
                      type="button"
                      className="hb-btn hb-btn-secondary hb-btn-xs"
                      onClick={addDraftSection}
                    >
                      <Plus size={13} />
                      <span>Add</span>
                    </button>
                  </div>
                  <div className="hb-section-list">
                    {draftPages.map((p, idx) => (
                      <div
                        key={p.id || idx}
                        className={`hb-section-item ${idx === selectedEditIdx ? "is-active" : ""}`}
                      >
                        <button
                          type="button"
                          className="hb-section-select"
                          onClick={() => setSelectedEditIdx(idx)}
                        >
                          <span className="hb-section-num">{idx + 1}</span>
                          <div className="hb-section-labels">
                            <span className="hb-section-tag">{p.tag}</span>
                            <span className="hb-section-title">{p.title}</span>
                          </div>
                        </button>
                        <div className="hb-section-row-actions">
                          <button
                            type="button"
                            onClick={() => moveDraftSection(idx, -1)}
                            disabled={idx === 0}
                            title="Move up"
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveDraftSection(idx, 1)}
                            disabled={idx === draftPages.length - 1}
                            title="Move down"
                          >
                            <ArrowDown size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeDraftSection(idx)}
                            disabled={draftPages.length <= 1}
                            title="Delete section"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </aside>

                {activeDraftPage && (
                  <div className="hb-section-editor-main">
                    <div className="hb-section-editor-header">
                      <div className="hb-section-fields">
                        <label className="hb-field">
                          <span>Section Badge / Tag</span>
                          <input
                            type="text"
                            value={activeDraftPage.tag}
                            onChange={(e) =>
                              updateDraftPage(selectedEditIdx, { tag: e.target.value })
                            }
                          />
                        </label>
                        <label className="hb-field hb-field-grow">
                          <span>Section Heading Title</span>
                          <input
                            type="text"
                            value={activeDraftPage.title}
                            onChange={(e) =>
                              updateDraftPage(selectedEditIdx, { title: e.target.value })
                            }
                          />
                        </label>
                      </div>

                      <div className="hb-pane-toggle">
                        <button
                          type="button"
                          className={editorPane === "split" ? "is-active" : ""}
                          onClick={() => setEditorPane("split")}
                        >
                          Split
                        </button>
                        <button
                          type="button"
                          className={editorPane === "edit" ? "is-active" : ""}
                          onClick={() => setEditorPane("edit")}
                        >
                          <Edit3 size={12} /> Markdown
                        </button>
                        <button
                          type="button"
                          className={editorPane === "preview" ? "is-active" : ""}
                          onClick={() => setEditorPane("preview")}
                        >
                          <Eye size={12} /> Preview
                        </button>
                      </div>
                    </div>

                    {editorPane !== "preview" && (
                      <div className="hb-snippet-bar">
                        <span>Insert Block:</span>
                        {MARKDOWN_SNIPPETS.map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            className="hb-snippet-btn"
                            onClick={() => insertMarkdownSnippet(item.snippet)}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className={`hb-editor-panes is-${editorPane}`}>
                      {editorPane !== "preview" && (
                        <textarea
                          ref={textareaRef}
                          className="hb-md-textarea"
                          value={activeDraftPage.markdown}
                          onChange={(e) =>
                            updateDraftPage(selectedEditIdx, { markdown: e.target.value })
                          }
                          spellCheck
                        />
                      )}
                      {editorPane !== "edit" && (
                        <div className="hb-md-preview-box">
                          <div className="hb-page-meta-bar">
                            <span className="hb-page-tag">{activeDraftPage.tag}</span>
                            <span className="hb-page-index">Live Preview</span>
                          </div>
                          <h2 className="hb-page-heading">{activeDraftPage.title}</h2>
                          <div className="hb-content">
                            <HandbookMarkdownContent
                              markdown={activeDraftPage.markdown}
                              pageKey={`preview-${selectedEditIdx}`}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="hb-editor-footer">
                      <button
                        type="button"
                        className="hb-btn hb-btn-secondary"
                        disabled={!hasUnsavedSections || saving}
                        onClick={() => syncDraftsFromPayload(payload)}
                      >
                        <RotateCcw size={14} />
                        <span>Discard Unsaved Changes</span>
                      </button>
                      <button
                        type="button"
                        className="hb-btn hb-btn-primary"
                        disabled={saving}
                        onClick={handleSaveSections}
                      >
                        <Save size={14} />
                        <span>
                          {saving
                            ? "Saving to File..."
                            : `Save Revisions to ${payload.targetFile}`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ── FILE & REVISIONS MANAGER ───────────────────────────────────── */
            <div className="hb-files-layout">
              <div className="hb-files-top-grid">
                {/* Import File Card */}
                <div className="hb-file-card">
                  <div className="hb-file-card-head">
                    <Upload size={17} />
                    <div>
                      <h3>Import Revised Handbook File (.docx, .md, .txt)</h3>
                      <p>
                        Upload a revised Word document or Markdown file issued by Higher
                        Education / Administration to replace{" "}
                        <code>{payload.targetFile}</code>.
                      </p>
                    </div>
                  </div>

                  <div className="hb-import-fields">
                    <label className="hb-field">
                      <span>Edition Label</span>
                      <input
                        type="text"
                        value={importEdition}
                        placeholder="e.g. Revised 2026"
                        onChange={(e) => setImportEdition(e.target.value)}
                        disabled={!payload.canEdit}
                      />
                    </label>
                    <div className="hb-field">
                      <span>Effective Date</span>
                      <UnifiedDatePicker
                        value={importEffectiveDate}
                        onValueChange={setImportEffectiveDate}
                        disabled={!payload.canEdit}
                      />
                    </div>
                    <label className="hb-field hb-field-wide">
                      <span>Revision Note</span>
                      <input
                        type="text"
                        value={importSummary}
                        placeholder="Optional summary (e.g. Higher Education Board Memo 2026)"
                        onChange={(e) => setImportSummary(e.target.value)}
                        disabled={!payload.canEdit}
                      />
                    </label>
                  </div>

                  <input
                    ref={importFileRef}
                    type="file"
                    accept=".docx,.md,.markdown,.txt"
                    className="hb-hidden-input"
                    onChange={handleImportFile}
                  />
                  <button
                    type="button"
                    className="hb-btn hb-btn-primary"
                    disabled={!payload.canEdit || saving}
                    onClick={() => importFileRef.current?.click()}
                  >
                    <Upload size={14} />
                    <span>Choose .docx / .md / .txt to Import</span>
                  </button>
                </div>

                {/* Official PDF Circular Card */}
                <div className="hb-file-card">
                  <div className="hb-file-card-head">
                    <Paperclip size={17} />
                    <div>
                      <h3>Official Signed PDF Circular / Addendum</h3>
                      <p>
                        Attach a scanned or official PDF memorandum from CHED, DepEd, or
                        College Dean alongside the editable handbook text.
                      </p>
                    </div>
                  </div>

                  <div className="hb-circular-status-box">
                    {payload.attachment ? (
                      <>
                        <div className="hb-circular-file-row">
                          <strong>{payload.attachment.originalName}</strong>
                          <span>{formatBytes(payload.attachment.sizeBytes)}</span>
                        </div>
                        <div className="hb-circular-meta-row">
                          Uploaded {formatDateTime(payload.attachment.uploadedAt)}
                          {payload.attachment.inheritedFromMaster
                            ? " (inherited from Master)"
                            : ""}
                        </div>
                      </>
                    ) : (
                      <p className="hb-muted-text">
                        No PDF circular is currently attached to this handbook scope.
                      </p>
                    )}
                  </div>

                  <input
                    ref={pdfAttachRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hb-hidden-input"
                    onChange={handleAttachPdf}
                  />
                  <div className="hb-card-actions-row">
                    <button
                      type="button"
                      className="hb-btn hb-btn-primary"
                      disabled={!payload.canEdit || saving}
                      onClick={() => pdfAttachRef.current?.click()}
                    >
                      <Upload size={14} />
                      <span>{payload.attachment ? "Replace PDF Circular" : "Attach PDF Circular"}</span>
                    </button>
                    {payload.attachment && (
                      <a
                        href={payload.attachment.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hb-btn hb-btn-secondary"
                      >
                        <ExternalLink size={14} />
                        <span>Open PDF</span>
                      </a>
                    )}
                    {payload.attachment &&
                      payload.canEdit &&
                      !payload.attachment.inheritedFromMaster && (
                        <button
                          type="button"
                          className="hb-btn hb-btn-danger"
                          disabled={saving}
                          onClick={handleDeleteAttachment}
                        >
                          <Trash2 size={14} />
                          <span>Remove</span>
                        </button>
                      )}
                  </div>
                </div>
              </div>

              <div className="hb-files-bottom-grid">
                {/* Raw File Editor Card */}
                <div className="hb-file-card">
                  <div className="hb-file-card-head">
                    <FileCode2 size={17} />
                    <div>
                      <h3>
                        Raw File Source — <code>{payload.storagePath}</code>
                      </h3>
                      <p>
                        Size: {formatBytes(payload.fileStats.sizeBytes)} •{" "}
                        {payload.fileStats.pageCount} sections • Direct Markdown source on disk.
                      </p>
                    </div>
                  </div>

                  <textarea
                    className="hb-raw-textarea"
                    value={draftRaw}
                    readOnly={!payload.canEdit}
                    onChange={(e) => {
                      setDraftRaw(e.target.value);
                      setHasUnsavedRaw(true);
                    }}
                  />

                  <div className="hb-card-actions-row">
                    {payload.canEdit && (
                      <button
                        type="button"
                        className="hb-btn hb-btn-primary"
                        disabled={saving || !hasUnsavedRaw}
                        onClick={handleSaveRaw}
                      >
                        <Save size={14} />
                        <span>Save Raw File to Disk</span>
                      </button>
                    )}
                    <a
                      href={`/api/handbook/download?scope=${encodeURIComponent(selectedScope)}`}
                      className="hb-btn hb-btn-secondary"
                    >
                      <Download size={14} />
                      <span>Download {payload.activeFile}</span>
                    </a>
                  </div>
                </div>

                {/* Revision History & Restore Card */}
                <div className="hb-file-card">
                  <div className="hb-file-card-head">
                    <History size={17} />
                    <div>
                      <h3>Revision History & Baseline Restore</h3>
                      <p>
                        Automatic backups are saved to disk before every edit or file import.
                      </p>
                    </div>
                  </div>

                  {payload.canEdit && (
                    <div className="hb-baseline-actions">
                      {selectedScope !== "master" && payload.hasOverride && (
                        <button
                          type="button"
                          className="hb-btn hb-btn-secondary hb-btn-xs"
                          onClick={() =>
                            setConfirmRestore({
                              target: "master",
                              label: `Remove ${payload.scopeLabel} custom override and inherit Institutional Master (master.md)?`,
                            })
                          }
                        >
                          <RotateCcw size={13} />
                          <span>Revert to Master Baseline</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="hb-btn hb-btn-secondary hb-btn-xs"
                        onClick={() =>
                          setConfirmRestore({
                            target: "default-2025",
                            label: `Restore ${payload.scopeLabel} to the Institutional Revised 2025 default file (default-2025.md)? A backup of the current file will be saved first.`,
                          })
                        }
                      >
                        <RotateCcw size={13} />
                        <span>Restore Revised 2025 Seed</span>
                      </button>
                    </div>
                  )}

                  {confirmRestore && (
                    <div className="hb-confirm-box">
                      <p>{confirmRestore.label}</p>
                      <div className="hb-card-actions-row">
                        <button
                          type="button"
                          className="hb-btn hb-btn-primary hb-btn-xs"
                          disabled={saving}
                          onClick={executeRestore}
                        >
                          Confirm Restore
                        </button>
                        <button
                          type="button"
                          className="hb-btn hb-btn-secondary hb-btn-xs"
                          disabled={saving}
                          onClick={() => setConfirmRestore(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="hb-revision-list">
                    {payload.revisions.length === 0 ? (
                      <p className="hb-muted-text">
                        No previous revision snapshots yet for {payload.scopeLabel}. Editing
                        or importing automatically creates timestamped snapshots here.
                      </p>
                    ) : (
                      payload.revisions.map((rev) => (
                        <div key={rev.fileName} className="hb-revision-item">
                          <div className="hb-revision-info">
                            <strong>{rev.edition}</strong>
                            <span className="hb-revision-summary">{rev.revisionSummary}</span>
                            <span className="hb-revision-meta">
                              {formatDateTime(rev.updatedAt)} • {rev.updatedBy} •{" "}
                              {formatBytes(rev.sizeBytes)}
                            </span>
                          </div>
                          {payload.canEdit && (
                            <button
                              type="button"
                              className="hb-btn hb-btn-secondary hb-btn-xs"
                              disabled={saving}
                              onClick={() =>
                                setConfirmRestore({
                                  target: "revision",
                                  revisionFileName: rev.fileName,
                                  label: `Restore snapshot "${rev.edition}" (${rev.fileName})? The current version will be backed up first.`,
                                })
                              }
                            >
                              <RotateCcw size={12} />
                              <span>Restore</span>
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
