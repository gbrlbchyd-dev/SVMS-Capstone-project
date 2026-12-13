import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import {
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileText,
  HelpCircle,
  Info,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  SimpleHandbookCategory,
  SimpleHandbookRule,
  SimpleHandbookWordFileInfo,
} from "../lib/handbookOffensesClient";
import { ConfirmPopupModal, PopupAlertBanner } from "../components/PopupSystem";
import TablePagination from "../components/TablePagination";
import {
  TablePanelControls,
  useTableLayoutPrefs,
  useWorkspaceSearchShortcut,
} from "../components/TableEnhancements";

export interface HandbookManagerProps {
  departmentLabel?: string;
  readOnly?: boolean;
}

const TABS: Array<{
  key: SimpleHandbookCategory;
  label: string;
  singularLabel: string;
}> = [
    { key: "Minor", label: "Light Offenses", singularLabel: "light" },
    { key: "Major", label: "Major Offenses", singularLabel: "major" },
    { key: "Grave", label: "Grave Offenses", singularLabel: "grave" },
  ];

type RowSaveState = "saving" | "saved" | "error";

interface EditableRuleRowProps {
  rule: SimpleHandbookRule;
  saveState?: RowSaveState;
  onAutoSave: (
    ruleId: number,
    patch: Partial<
      Pick<
        SimpleHandbookRule,
        "title" | "first_penalty" | "second_penalty" | "third_penalty"
      >
    >,
  ) => void;
  onRemove: (ruleId: number) => void;
}

function EditableRuleRow({
  rule,
  saveState,
  onAutoSave,
  onRemove,
}: EditableRuleRowProps) {
  const [title, setTitle] = useState(String(rule.title ?? ""));
  const [firstPenalty, setFirstPenalty] = useState(String(rule.first_penalty ?? ""));
  const [secondPenalty, setSecondPenalty] = useState(String(rule.second_penalty ?? ""));
  const [thirdPenalty, setThirdPenalty] = useState(String(rule.third_penalty ?? ""));

  const commitIfChanged = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setTitle(String(rule.title ?? ""));
      return;
    }
    const cleanFirst = firstPenalty.trim();
    const cleanSecond = secondPenalty.trim();
    const cleanThird = thirdPenalty.trim();

    if (
      cleanTitle === rule.title &&
      cleanFirst === rule.first_penalty &&
      cleanSecond === rule.second_penalty &&
      cleanThird === rule.third_penalty
    ) {
      return;
    }

    onAutoSave(rule.id, {
      title: cleanTitle,
      first_penalty: cleanFirst,
      second_penalty: cleanSecond,
      third_penalty: cleanThird,
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      setTitle(rule.title);
      setFirstPenalty(rule.first_penalty);
      setSecondPenalty(rule.second_penalty);
      setThirdPenalty(rule.third_penalty);
      e.currentTarget.blur();
    }
  };

  return (
    <div className={`shb-row ${saveState === "saved" ? "is-just-saved" : ""}`}>
      <div className="shb-cell shb-cell-title">
        <span className="shb-mobile-label">Violation</span>
        <textarea
          rows={1}
          className="shb-inline-input shb-title-input"
          value={title}
          aria-label="Violation name"
          placeholder="Violation name"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitIfChanged}
          onKeyDown={handleKeyDown}
        />
      </div>

      <div className="shb-cell">
        <span className="shb-mobile-label">1st Offense</span>
        <textarea
          rows={1}
          className="shb-inline-input"
          value={firstPenalty}
          aria-label="1st Offense penalty"
          placeholder="Click to set 1st offense penalty"
          onChange={(e) => setFirstPenalty(e.target.value)}
          onBlur={commitIfChanged}
          onKeyDown={handleKeyDown}
        />
      </div>

      <div className="shb-cell">
        <span className="shb-mobile-label">2nd Offense</span>
        <textarea
          rows={1}
          className="shb-inline-input"
          value={secondPenalty}
          aria-label="2nd Offense penalty"
          placeholder="Click to set 2nd offense penalty"
          onChange={(e) => setSecondPenalty(e.target.value)}
          onBlur={commitIfChanged}
          onKeyDown={handleKeyDown}
        />
      </div>

      <div className="shb-cell">
        <span className="shb-mobile-label">3rd Offense</span>
        <textarea
          rows={1}
          className="shb-inline-input"
          value={thirdPenalty}
          aria-label="3rd Offense penalty"
          placeholder="Click to set 3rd offense penalty"
          onChange={(e) => setThirdPenalty(e.target.value)}
          onBlur={commitIfChanged}
          onKeyDown={handleKeyDown}
        />
      </div>

      <div className="shb-cell shb-cell-status">
        {saveState === "saving" && (
          <span className="shb-status-pill is-saving">Saving…</span>
        )}
        {saveState === "saved" && (
          <span className="shb-status-pill is-saved">
            <Check size={12} strokeWidth={2.75} />
            <span>Saved</span>
          </span>
        )}
        {saveState === "error" && (
          <span className="shb-status-pill is-error">Retry</span>
        )}
        <button
          type="button"
          className="shb-remove-btn"
          title="Remove from list"
          aria-label={`Remove ${rule.title}`}
          onClick={() => onRemove(rule.id)}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

function ReadOnlyRuleRow({ rule }: { rule: SimpleHandbookRule }) {
  return (
    <div className="shb-row shb-row--readonly">
      <div className="shb-cell shb-cell-title">
        <span className="shb-mobile-label">Violation</span>
        <span className="shb-readonly-value is-title">{rule.title}</span>
      </div>

      <div className="shb-cell">
        <span className="shb-mobile-label">1st Offense</span>
        <span className="shb-readonly-value">{rule.first_penalty || "—"}</span>
      </div>

      <div className="shb-cell">
        <span className="shb-mobile-label">2nd Offense</span>
        <span className="shb-readonly-value">{rule.second_penalty || "—"}</span>
      </div>

      <div className="shb-cell">
        <span className="shb-mobile-label">3rd Offense</span>
        <span className="shb-readonly-value">{rule.third_penalty || "—"}</span>
      </div>
    </div>
  );
}

export default function HandbookManager({
  departmentLabel,
  readOnly = false,
}: HandbookManagerProps = {}) {
  const [rules, setRules] = useState<SimpleHandbookRule[]>([]);
  const [wordFile, setWordFile] = useState<SimpleHandbookWordFileInfo>({
    exists: false,
    fileName: "",
    uploadedAt: "",
    fileSize: 0,
  });
  const [activeTab, setActiveTab] = useState<SimpleHandbookCategory>("Minor");
  const activeTabMeta = TABS.find((t) => t.key === activeTab) ?? TABS[0];
  const activeTabLabel = activeTabMeta.singularLabel;
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const { railCollapsed, toggleRail, dense, toggleDense } = useTableLayoutPrefs("handbook");
  useWorkspaceSearchShortcut(searchInputRef, () => setSearchQuery(""));
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setCurrentPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [ruleToDelete, setRuleToDelete] = useState<SimpleHandbookRule | null>(null);
  const [deletingRule, setDeletingRule] = useState(false);

  // 1-line quick add bar state
  const [newTitle, setNewTitle] = useState("");
  const [newFirst, setNewFirst] = useState("");
  const [newSecond, setNewSecond] = useState("");
  const [newThird, setNewThird] = useState("");

  // Per-row inline auto-save state + top banner feedback
  const [rowStatus, setRowStatus] = useState<Record<number, RowSaveState>>({});
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const listRowsRef = useRef<HTMLDivElement | null>(null);
  const savedTimersRef = useRef<Record<number, number>>({});

  const showNotice = useCallback((type: "success" | "error", text: string) => {
    setNotice({ type, text });
  }, []);

  const markRowSaved = useCallback((ruleId: number, state: RowSaveState) => {
    setRowStatus((prev) => ({ ...prev, [ruleId]: state }));
    if (savedTimersRef.current[ruleId]) {
      window.clearTimeout(savedTimersRef.current[ruleId]);
    }
    if (state === "saved") {
      savedTimersRef.current[ruleId] = window.setTimeout(() => {
        setRowStatus((prev) => {
          if (prev[ruleId] !== "saved") return prev;
          const next = { ...prev };
          delete next[ruleId];
          return next;
        });
      }, 2400);
    }
  }, []);

  const loadHandbook = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/handbook/simple", {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || "Could not load Student Handbook list.");
      }
      const data = await res.json();
      setRules(Array.isArray(data?.rules) ? data.rules : []);
      if (data?.wordFile) {
        setWordFile(data.wordFile);
      }
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "Could not load Student Handbook.",
      );
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    const timersMap = savedTimersRef.current;
    const initTimer = window.setTimeout(() => {
      void loadHandbook();
    }, 0);
    return () => {
      window.clearTimeout(initTimer);
      Object.values(timersMap).forEach((t) => window.clearTimeout(t));
    };
  }, [loadHandbook]);

  const counts = useMemo(() => {
    const c: Record<SimpleHandbookCategory, number> = {
      Minor: 0,
      Major: 0,
      Grave: 0,
    };
    for (const r of rules) {
      c[r.category] = (c[r.category] || 0) + 1;
    }
    return c;
  }, [rules]);

  const visibleRules = useMemo(() => {
    const q = String(debouncedSearch ?? "").trim().toLowerCase();
    return rules.filter((r) => {
      if (r.category !== activeTab) return false;
      if (!q) return true;
      return (
        String(r.title ?? "").toLowerCase().includes(q) ||
        String(r.first_penalty ?? "").toLowerCase().includes(q) ||
        String(r.second_penalty ?? "").toLowerCase().includes(q) ||
        String(r.third_penalty ?? "").toLowerCase().includes(q)
      );
    });
  }, [rules, activeTab, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(visibleRules.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRules = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return visibleRules.slice(start, start + pageSize);
  }, [visibleRules, safePage, pageSize]);

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(Math.min(Math.max(1, nextPage), totalPages));
    listRowsRef.current?.scrollTo({ top: 0 });
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setCurrentPage(1);
    listRowsRef.current?.scrollTo({ top: 0 });
  };

  const handleAutoSaveRow = useCallback(
    async (
      ruleId: number,
      patch: Partial<
        Pick<
          SimpleHandbookRule,
          "title" | "first_penalty" | "second_penalty" | "third_penalty"
        >
      >,
    ) => {
      markRowSaved(ruleId, "saving");
      try {
        const res = await fetch(`/api/handbook/simple/${ruleId}`, {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload?.error || "Could not save change.");
        }
        if (payload?.rule) {
          setRules((prev) =>
            prev.map((item) => (item.id === ruleId ? payload.rule : item)),
          );
        }
        markRowSaved(ruleId, "saved");
      } catch (err) {
        markRowSaved(ruleId, "error");
        showNotice(
          "error",
          err instanceof Error ? err.message : "Could not save change.",
        );
      }
    },
    [markRowSaved, showNotice],
  );

  const handleAddViolation = async () => {
    const cleanTitle = newTitle.trim();
    if (!cleanTitle) {
      showNotice("error", "Please type a violation name before adding.");
      return;
    }
    setAdding(true);
    try {
      const res = await fetch("/api/handbook/simple", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cleanTitle,
          category: activeTab,
          first_penalty: newFirst.trim() || undefined,
          second_penalty: newSecond.trim() || undefined,
          third_penalty: newThird.trim() || undefined,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload?.error || "Could not add violation.");
      }
      if (payload?.rule) {
        setRules((prev) => [...prev, payload.rule]);
        markRowSaved(payload.rule.id, "saved");
      }
      setNewTitle("");
      setNewFirst("");
      setNewSecond("");
      setNewThird("");
      setNotice(null);
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "Could not add violation.",
      );
    } finally {
      setAdding(false);
    }
  };

  const handleRequestRemoveRule = useCallback(
    (ruleId: number) => {
      const target = rules.find((item) => item.id === ruleId);
      if (target) setRuleToDelete(target);
    },
    [rules],
  );

  const handleConfirmRemoveRule = async () => {
    if (!ruleToDelete) return;
    const ruleId = ruleToDelete.id;
    setDeletingRule(true);
    try {
      const res = await fetch(`/api/handbook/simple/${ruleId}`, {
        method: "DELETE",
        credentials: "include",
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload?.error || "Could not remove violation.");
      }
      setRules((prev) => prev.filter((item) => item.id !== ruleId));
      setRuleToDelete(null);
      setNotice(null);
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "Could not remove violation.",
      );
    } finally {
      setDeletingRule(false);
    }
  };

  const handleWordFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/handbook/simple/upload-docx", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          payload?.error || "Could not read the uploaded Word (.docx) file.",
        );
      }

      if (Array.isArray(payload?.rules)) {
        setRules(payload.rules);
      }
      if (payload?.wordFile) {
        setWordFile(payload.wordFile);
      }
      showNotice(
        "success",
        payload?.message || `Uploaded "${file.name}" successfully.`,
      );
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "Word (.docx) upload failed.",
      );
    } finally {
      setUploading(false);
    }
  };

  const handleOpenWordFile = () => {
    if (!wordFile.exists) return;
    window.open("/api/handbook/simple/word-file", "_blank", "noopener,noreferrer");
  };

  const totalRulesCount = counts.Minor + counts.Major + counts.Grave;

  return (
    <div className="rpt-container">
      {!readOnly && (
        <input
          ref={fileInputRef}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          style={{ display: "none" }}
          onChange={handleWordFileSelected}
        />
      )}

      {/* Unified Module Header Bar */}
      <header className="rpt-header-bar">
        <div className="rpt-header-left">
          <div className="rpt-title-row">
            <h1 className="rpt-title">
              {departmentLabel ? `${departmentLabel} · Student Handbook` : "Student Handbook"}
            </h1>
            <span className="rpt-badge rpt-badge--resolved" style={{ fontSize: 12 }}>
              <BookOpen size={13} aria-hidden="true" />
              <span>{totalRulesCount} Rules</span>
            </span>
            <span className="rpt-role-chip">
              <ShieldCheck size={13} strokeWidth={1.75} aria-hidden="true" />
              {readOnly ? "Read-Only Reference" : "Super Admin"}
            </span>
          </div>
          <p className="rpt-subtitle">
            {readOnly
              ? "Official institutional offense categories, progressive sanctions, and reference Word handbook published by Administration."
              : "Review and edit institutional offense categories and progressive 1st–3rd sanctions. Edits sync live to all complaint and violation forms."}
          </p>
        </div>

        <div
          className="rpt-header-actions svms-common-region"
          style={{ marginLeft: "auto", flexShrink: 0 }}
          role="group"
          aria-label="Handbook primary actions"
        >
          {wordFile.exists && (
            <button
              type="button"
              className="rpt-btn rpt-btn-secondary"
              onClick={handleOpenWordFile}
              title={wordFile.fileName ? `Open ${wordFile.fileName}` : "Open saved Word file"}
            >
              <FileText size={15} aria-hidden="true" />
              <span>Open Word File</span>
              <ExternalLink size={12} aria-hidden="true" />
            </button>
          )}

          {readOnly ? (
            <span className="shb-readonly-pill">Official Read-Only Copy</span>
          ) : (
            <button
              type="button"
              className="rpt-btn rpt-btn-primary"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} aria-hidden="true" />
              <span>
                {uploading ? "Scanning Word File…" : "Upload Word Handbook (.docx)"}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Friendly status banner */}
      {notice && (
        <PopupAlertBanner
          kind={notice.type}
          title={notice.type === "success" ? "Handbook Updated" : "Handbook Notice"}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Unified Category KPI Strip */}
      <div className="rpt-kpi-strip" role="tablist" aria-label="Offense Severity Tiers">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          const toneClass =
            tab.key === "Minor" ? "is-emerald" : tab.key === "Major" ? "is-amber" : "is-rose";
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`rpt-kpi-tile ${isActive ? "is-active" : ""}`}
              onClick={() => {
                if (tab.key === activeTab) return;
                setActiveTab(tab.key);
                setCurrentPage(1);
              }}
            >
              <span className={`rpt-kpi-icon ${toneClass}`} aria-hidden="true">
                <span className={`shb-tab-dot is-${tab.key.toLowerCase()}`} />
              </span>
              <span className="rpt-kpi-copy">
                <span className="rpt-kpi-label">{tab.label}</span>
                <span className="rpt-kpi-val">{counts[tab.key]}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Two-Column Unified Workspace Grid (Primary Matrix + Right Policy Rail) */}
      <div className={`rpt-grid${railCollapsed ? " is-rail-collapsed" : ""}`}>
        <section className="rpt-panel" aria-label="Progressive sanctions matrix">
          <div className="rpt-panel-head">
            <div className="rpt-panel-title-group">
              <FileCheck2 size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
              <h2 className="rpt-panel-title">{activeTabMeta.label} Matrix</h2>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span className="rpt-panel-meta">
                Showing {visibleRules.length} of {counts[activeTab]} rules
              </span>
              <TablePanelControls
                dense={dense}
                onToggleDense={toggleDense}
                railCollapsed={railCollapsed}
                onToggleRail={toggleRail}
              />
            </div>
          </div>

          {/* Search & Quick-Add Toolbar */}
          <div className="rpt-toolbar rpt-toolbar--stacked">
            <div className="rpt-toolbar-row">
              <div className="rpt-search-wrap" style={{ flex: "1 1 280px", maxWidth: "none" }}>
                <Search size={14} className="rpt-search-icon" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="text"
                  className="rpt-search-input"
                  aria-label="Search handbook violations"
                  placeholder="Find a violation or penalty (/ or Ctrl+K)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="rpt-search-clear"
                    aria-label="Clear search"
                    title="Clear search"
                    onClick={() => setSearchQuery("")}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {!readOnly && (
              <form
                className="shb-add-bar"
                style={{ width: "100%", padding: "10px 0 0", border: "none", background: "transparent" }}
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddViolation();
                }}
              >
                <input
                  type="text"
                  className="shb-add-input shb-add-title"
                  placeholder={`Type a new ${activeTabLabel} violation...`}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                />
                <input
                  type="text"
                  className="shb-add-input"
                  placeholder="1st Offense penalty (optional)"
                  value={newFirst}
                  onChange={(e) => setNewFirst(e.target.value)}
                />
                <input
                  type="text"
                  className="shb-add-input"
                  placeholder="2nd Offense penalty (optional)"
                  value={newSecond}
                  onChange={(e) => setNewSecond(e.target.value)}
                />
                <input
                  type="text"
                  className="shb-add-input"
                  placeholder="3rd Offense penalty (optional)"
                  value={newThird}
                  onChange={(e) => setNewThird(e.target.value)}
                />
                <button
                  type="submit"
                  className="rpt-btn rpt-btn-primary rpt-btn-sm"
                  disabled={adding || !newTitle.trim()}
                >
                  <Plus size={14} />
                  <span>{adding ? "Adding…" : "Add Violation"}</span>
                </button>
              </form>
            )}
          </div>

          <div className={`shb-list-header ${readOnly ? "shb-list-header--readonly" : ""}`}>
            <div>Violation Name</div>
            <div>1st Offense</div>
            <div>2nd Offense</div>
            <div>3rd Offense</div>
            {!readOnly && <div className="shb-col-right">Status</div>}
          </div>

          {loading ? (
            <div className="shb-skeleton-list" aria-label="Loading Student Handbook rules">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <div key={idx} className="shb-skeleton-row">
                  <span className="shb-skeleton-bar" style={{ width: "68%" }} />
                  <span className="shb-skeleton-bar" style={{ width: "80%" }} />
                  <span className="shb-skeleton-bar" style={{ width: "74%" }} />
                  <span className="shb-skeleton-bar" style={{ width: "70%" }} />
                  {!readOnly && <span className="shb-skeleton-bar" style={{ width: "44px", justifySelf: "end" }} />}
                </div>
              ))}
            </div>
          ) : visibleRules.length === 0 ? (
            <div className="shb-empty-state">
              <p style={{ margin: 0 }}>
                {debouncedSearch.trim()
                  ? `No ${activeTabLabel} violations matched "${searchQuery.trim()}".`
                  : readOnly
                    ? `No ${activeTabLabel} violations have been published yet.`
                    : `No ${activeTabLabel} violations yet. Add one above or upload your Word handbook (.docx).`}
              </p>
              {debouncedSearch.trim() && (
                <button
                  type="button"
                  className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                  onClick={() => setSearchQuery("")}
                >
                  Reset Search
                </button>
              )}
            </div>
          ) : (
            <div
              ref={listRowsRef}
              key={`${activeTab}-${safePage}`}
              className={`shb-rows ${readOnly ? "shb-rows--readonly" : ""} ${dense ? "is-dense" : ""} rpt-anim-fade`}
              style={{ maxHeight: "none", overflowY: "visible" }}
            >
              {paginatedRules.map((rule) =>
                readOnly ? (
                  <ReadOnlyRuleRow key={rule.id} rule={rule} />
                ) : (
                  <EditableRuleRow
                    key={`${rule.id}-${rule.title}-${rule.first_penalty}-${rule.second_penalty}-${rule.third_penalty}`}
                    rule={rule}
                    saveState={rowStatus[rule.id]}
                    onAutoSave={handleAutoSaveRow}
                    onRemove={handleRequestRemoveRule}
                  />
                ),
              )}
            </div>
          )}

          {!loading && visibleRules.length > 0 && (
            <TablePagination
              currentPage={safePage}
              totalItems={visibleRules.length}
              pageSize={pageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              itemLabel={`${activeTabLabel} violations`}
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
            />
          )}
        </section>

        {/* Right Summary & Reference Rail */}
        <aside className="rpt-rail" aria-label="Handbook summary and reference">
          <div className="rpt-panel">
            <div className="rpt-panel-head">
              <div className="rpt-panel-title-group">
                <BookOpen size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                <h2 className="rpt-panel-title">Offense Inventory</h2>
              </div>
            </div>
            <div className="rpt-stat-list">
              <div className="rpt-stat-row">
                <span className="rpt-stat-label">Total Active Rules</span>
                <span className="rpt-stat-val">{totalRulesCount}</span>
              </div>
              <div className="rpt-stat-row">
                <span className="rpt-stat-label">Light Offenses (LO)</span>
                <span className="rpt-stat-val">{counts.Minor}</span>
              </div>
              <div className="rpt-stat-row">
                <span className="rpt-stat-label">Major Offenses (MO)</span>
                <span className="rpt-stat-val">{counts.Major}</span>
              </div>
              <div className="rpt-stat-row">
                <span className="rpt-stat-label">Grave Offenses (GO)</span>
                <span className="rpt-stat-val">{counts.Grave}</span>
              </div>
            </div>
          </div>

          <div className="rpt-panel">
            <div className="rpt-panel-head">
              <div className="rpt-panel-title-group">
                <FileText size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                <h2 className="rpt-panel-title">Reference Handbook</h2>
              </div>
            </div>
            <div className="rpt-legend-list" style={{ gap: 8, fontSize: 12.5, color: "#475569" }}>
              <div className="rpt-stat-row">
                <span className="rpt-stat-label">Source File</span>
                <span className="rpt-stat-val" style={{ fontSize: 12, maxWidth: 165, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {wordFile.exists ? wordFile.fileName || "Attached (.docx)" : "Manual Matrix"}
                </span>
              </div>
              {wordFile.exists && (
                <button
                  type="button"
                  className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                  style={{ width: "100%", justifyContent: "center" }}
                  onClick={handleOpenWordFile}
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  <span>Open Reference Document</span>
                </button>
              )}
            </div>
          </div>

          <div className="rpt-panel">
            <div className="rpt-panel-head">
              <div className="rpt-panel-title-group">
                <HelpCircle size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                <h2 className="rpt-panel-title">Policy &amp; Sync Guide</h2>
              </div>
            </div>
            <div className="rpt-legend-list" style={{ gap: 8, fontSize: 12.5, color: "#475569", lineHeight: 1.5 }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                <Info size={14} color="#12472d" style={{ marginTop: 2, flexShrink: 0 }} />
                <span>
                  All complaint intake, violations, and repeat-offender resolution workflows read directly from these categories.
                </span>
              </div>
              {!readOnly && (
                <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                  <CheckCircle2 size={14} color="#047857" style={{ marginTop: 2, flexShrink: 0 }} />
                  <span>
                    Click any rule or sanction cell to edit inline; updates save automatically when focus leaves the field.
                  </span>
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {!readOnly && (
        <ConfirmPopupModal
          open={Boolean(ruleToDelete)}
          kind="danger"
          title="Remove Handbook Violation"
          message={
            ruleToDelete
              ? `Remove "${ruleToDelete.title}" from ${activeTabMeta.label}? It will no longer appear in complaint and violation intake selectors.`
              : ""
          }
          confirmLabel="Remove Violation"
          busy={deletingRule}
          onConfirm={() => void handleConfirmRemoveRule()}
          onCancel={() => setRuleToDelete(null)}
        />
      )}
    </div>
  );
}
