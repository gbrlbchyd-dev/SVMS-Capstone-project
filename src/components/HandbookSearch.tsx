import { useEffect, useMemo, useRef, useState } from "react";

export interface HandbookSearchPage {
  tag: string;
  title: string;
  searchText: string;
}

export interface HandbookSearchProps {
  pages: readonly HandbookSearchPage[];
  query: string;
  onQueryChange: (q: string) => void;
  onSelect: (idx: number) => void;
}

const CLOSE_DURATION_MS = 155;

export default function HandbookSearch({
  pages,
  query,
  onQueryChange,
  onSelect,
}: HandbookSearchProps) {
  const [open, setOpen] = useState(true);
  const [rendered, setRendered] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [closingResults, setClosingResults] = useState<(HandbookSearchPage & { idx: number })[]>([]);

  const wrapRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const results = useMemo(() => {
    const q = String(query ?? "").trim().toLowerCase();
    if (!q) return [];
    return pages
      .map((p, idx) => ({ idx, ...p }))
      .filter((p) => String(p.searchText ?? "").toLowerCase().includes(q))
      .slice(0, 6);
  }, [pages, query]);

  const shouldOpen = open && query.trim().length > 0;

  const beginOpen = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpen(true);
    setIsClosing(false);
    setRendered(true);
  };

  const beginClose = (snapshot?: (HandbookSearchPage & { idx: number })[]) => {
    setOpen(false);
    if (!rendered) return;
    if (snapshot) setClosingResults(snapshot);
    setIsClosing(true);
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      setRendered(false);
      setIsClosing(false);
      closeTimerRef.current = null;
    }, CLOSE_DURATION_MS);
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!shouldOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        beginClose(results);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        beginClose(results);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  });

  const displayedResults = shouldOpen ? results : closingResults;
  const safeActiveIndex = Math.min(activeIndex, Math.max(0, displayedResults.length - 1));

  return (
    <div className="hb-search-wrap" ref={wrapRef}>
      <input
        type="text"
        className="hb-search-input"
        placeholder="Search the handbook… (e.g. cheating, hazing, suspension)"
        aria-expanded={shouldOpen}
        aria-haspopup="listbox"
        value={query}
        onChange={(e) => {
          const val = e.target.value;
          onQueryChange(val);
          setActiveIndex(0);
          if (val.trim().length > 0) {
            beginOpen();
          } else {
            beginClose(results);
          }
        }}
        onFocus={() => {
          if (query.trim().length > 0) beginOpen();
        }}
        onKeyDown={(e) => {
          if (!shouldOpen || displayedResults.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIndex((prev) => Math.min(prev + 1, displayedResults.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((prev) => Math.max(prev - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            const chosen = displayedResults[safeActiveIndex] ?? displayedResults[0];
            if (chosen) {
              onSelect(chosen.idx);
              beginClose(results);
            }
          }
        }}
      />
      {query ? (
        <button
          type="button"
          className="hb-search-clear"
          onClick={() => {
            onQueryChange("");
            setActiveIndex(0);
            beginClose(results);
          }}
          aria-label="Clear search"
        >
          ✕
        </button>
      ) : (
        <span className="hb-search-icon">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </span>
      )}

      {rendered && (
        <div
          role="listbox"
          className={`svms-dd-inline-panel ${isClosing ? "is-closing" : "is-opening"}`}
          style={{
            maxHeight: 280,
            padding: 6,
            gap: 2,
            zIndex: 300,
          }}
        >
          {displayedResults.length > 0 ? (
            displayedResults.map((r, index) => (
              <button
                key={r.idx}
                type="button"
                role="option"
                aria-selected={index === safeActiveIndex}
                className={`svms-dd-option ${index === safeActiveIndex ? "is-highlighted" : ""}`}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => {
                  onSelect(r.idx);
                  beginClose(results);
                }}
                style={{ justifyContent: "flex-start" }}
              >
                <span className="hb-search-result-tag">{r.tag}</span>
                <span className="hb-search-result-title">{r.title}</span>
              </button>
            ))
          ) : (
            <div className="hb-search-empty">No matching sections found.</div>
          )}
        </div>
      )}
    </div>
  );
}
