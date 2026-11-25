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
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  SimpleHandbookCategory,
  SimpleHandbookRule,
  SimpleHandbookWordFileInfo,
} from "../lib/handbookOffensesClient";
import TablePagination from "../components/TablePagination";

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
  const [title, setTitle] = useState(rule.title);
  const [firstPenalty, setFirstPenalty] = useState(rule.first_penalty);
  const [secondPenalty, setSecondPenalty] = useState(rule.second_penalty);
  const [thirdPenalty, setThirdPenalty] = useState(rule.third_penalty);

  useEffect(() => {
    setTitle(rule.title);
    setFirstPenalty(rule.first_penalty);
    setSecondPenalty(rule.second_penalty);
    setThirdPenalty(rule.third_penalty);
  }, [rule.id, rule.title, rule.first_penalty, rule.second_penalty, rule.third_penalty]);

  const commitIfChanged = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setTitle(rule.title);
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

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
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
        <input
          type="text"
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
        <input
          type="text"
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
        <input
          type="text"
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
        <input
          type="text"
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
  const [tabSwitchAnim, setTabSwitchAnim] = useState<string>("rpt-anim-fade");
  const activeTabMeta = TABS.find((t) => t.key === activeTab) ?? TABS[0];
  const activeTabLabel = activeTabMeta.singularLabel;
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [adding, setAdding] = useState(false);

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
    loadHandbook();
    return () => {
      Object.values(savedTimersRef.current).forEach((t) => window.clearTimeout(t));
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
    const q = searchQuery.trim().toLowerCase();
    return rules.filter((r) => {
      if (r.category !== activeTab) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.first_penalty.toLowerCase().includes(q) ||
        r.second_penalty.toLowerCase().includes(q) ||
        r.third_penalty.toLowerCase().includes(q)
      );
    });
  }, [rules, activeTab, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery, pageSize]);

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

  const handleRemoveRule = async (ruleId: number) => {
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
      setNotice(null);
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "Could not remove violation.",
      );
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

  return (
    <div className="shb-page">
      {!readOnly && (
        <input
          ref={fileInputRef}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          style={{ display: "none" }}
          onChange={handleWordFileSelected}
        />
      )}

      {/* Clean Header */}
      <header className="shb-header">
        <div className="shb-header-copy">
          {/* Jakob's Law: Familiar Interactive Breadcrumb Navigation */}
          <nav className="svms-ux-breadcrumb" aria-label="Student handbook breadcrumb">
            <a
              href={
                !departmentLabel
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
              {departmentLabel ? `${departmentLabel} Dashboard` : "Super Admin Dashboard"}
            </a>
            <span className="svms-ux-crumb-sep" aria-hidden="true">/</span>
            <span className="svms-ux-crumb">School Records</span>
            <span className="svms-ux-crumb-sep" aria-hidden="true">/</span>
            <span className="svms-ux-crumb is-current">Student Handbook</span>
          </nav>
          <div className="shb-title-wrap">
            <BookOpen size={20} className="shb-title-icon" />
            <h1>{departmentLabel ? `${departmentLabel} · Student Handbook` : "Student Handbook"}</h1>
          </div>
          <p className="shb-subtitle">
            {readOnly
              ? "Official institutional offense categories, progressive sanctions, and reference Word handbook published by Administration."
              : "Click directly on any violation name or penalty below to edit it. Changes save automatically and update all complaint and violation forms."}
          </p>
        </div>

        <div className="shb-header-actions svms-common-region" role="group" aria-label="Handbook actions">
          {wordFile.exists && (
            <button
              type="button"
              className="shb-btn shb-btn-secondary"
              onClick={handleOpenWordFile}
              title={wordFile.fileName ? `Open ${wordFile.fileName}` : "Open saved Word file"}
            >
              <FileText size={15} />
              <span>Open Word File</span>
              <ExternalLink size={12} className="shb-ext-icon" />
            </button>
          )}

          {readOnly ? (
            <span className="shb-readonly-pill">Official Read-Only Copy</span>
          ) : (
            <button
              type="button"
              className="shb-btn shb-btn-primary"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} />
              <span>
                {uploading ? "Scanning Word File…" : "Upload Word Handbook (.docx)"}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Friendly status banner */}
      {notice && (
        <div className={`shb-banner ${notice.type}`} role="status">
          {notice.type === "success" ? (
            <CheckCircle2 size={16} />
          ) : (
            <AlertCircle size={16} />
          )}
          <span>{notice.text}</span>
          <button
            type="button"
            className="shb-banner-close"
            aria-label="Dismiss message"
            onClick={() => setNotice(null)}
          >
            ×
          </button>
        </div>
      )}

      {/* 3 Clean Category Tabs + Quick Filter */}
      <div className="shb-tabs-bar">
        <div className="shb-tabs" role="tablist" aria-label="Offense Severity">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`shb-tab ${isActive ? "is-active" : ""} tone-${tab.key.toLowerCase()}`}
                onClick={() => {
                  if (tab.key === activeTab) return;
                  const prevIdx = TABS.findIndex((t) => t.key === activeTab);
                  const nextIdx = TABS.findIndex((t) => t.key === tab.key);
                  setTabSwitchAnim(nextIdx >= prevIdx ? "rpt-anim-right" : "rpt-anim-left");
                  setActiveTab(tab.key);
                }}
              >
                <span>{tab.label}</span>
                <span className="shb-tab-count">{counts[tab.key]}</span>
              </button>
            );
          })}
        </div>

        <div className="shb-search">
          <Search size={14} />
          <input
            type="text"
            placeholder="Find a violation..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* 1-Line Quick Add Bar (Super Admin only) */}
      {!readOnly && (
        <form
          className="shb-add-bar"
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
            className="shb-btn shb-btn-add"
            disabled={adding || !newTitle.trim()}
          >
            <Plus size={15} />
            <span>{adding ? "Adding…" : "Add Violation"}</span>
          </button>
        </form>
      )}

      {/* Checklist Surface */}
      <section className="shb-list-card">
        <div className={`shb-list-header ${readOnly ? "shb-list-header--readonly" : ""}`}>
          <div>Violation Name</div>
          <div>1st Offense</div>
          <div>2nd Offense</div>
          <div>3rd Offense</div>
          {!readOnly && <div className="shb-col-right">Status</div>}
        </div>

        {loading ? (
          <div className="shb-empty-state">
            <div className="shb-spinner" />
            <p>Loading Student Handbook...</p>
          </div>
        ) : visibleRules.length === 0 ? (
          <div className="shb-empty-state">
            <p>
              {searchQuery.trim()
                ? `No ${activeTabLabel} violations matched "${searchQuery}".`
                : readOnly
                  ? `No ${activeTabLabel} violations have been published yet.`
                  : `No ${activeTabLabel} violations yet. Add one above or upload your Word handbook (.docx).`}
            </p>
          </div>
        ) : (
          <div
            ref={listRowsRef}
            key={`${activeTab}-${safePage}`}
            className={`shb-rows ${readOnly ? "shb-rows--readonly" : ""} ${tabSwitchAnim}`}
          >
            {paginatedRules.map((rule) =>
              readOnly ? (
                <ReadOnlyRuleRow key={rule.id} rule={rule} />
              ) : (
                <EditableRuleRow
                  key={rule.id}
                  rule={rule}
                  saveState={rowStatus[rule.id]}
                  onAutoSave={handleAutoSaveRow}
                  onRemove={handleRemoveRule}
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
            itemLabel={`${activeTabLabel} violations`}
            onPageChange={handlePageChange}
            onPageSizeChange={handlePageSizeChange}
          />
        )}
      </section>
    </div>
  );
}
