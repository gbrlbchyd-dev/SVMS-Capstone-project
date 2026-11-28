import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import UnifiedSelect from "./UnifiedSelect";

export interface TablePaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  pageSizeOptions?: number[];
  itemLabel?: string;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
}

function buildPageTokens(currentPage: number, totalPages: number): Array<number | "ellipsis-left" | "ellipsis-right"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const tokens: Array<number | "ellipsis-left" | "ellipsis-right"> = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) tokens.push("ellipsis-left");
  for (let p = start; p <= end; p += 1) {
    tokens.push(p);
  }
  if (end < totalPages - 1) tokens.push("ellipsis-right");
  tokens.push(totalPages);
  return tokens;
}

export default function TablePagination({
  currentPage,
  totalItems,
  pageSize,
  pageSizeOptions = [10, 25, 50, 100],
  itemLabel = "entries",
  onPageChange,
  onPageSizeChange,
}: TablePaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIndex = Math.min(totalItems, safePage * pageSize);
  const tokens = buildPageTokens(safePage, totalPages);

  return (
    <nav className="rpt-pagination" aria-label="Table pagination">
      <div className="rpt-pagination-left">
        <span className="rpt-pagination-info">
          Showing <strong>{startIndex}–{endIndex}</strong> of <strong>{totalItems}</strong> {itemLabel}
        </span>

        {onPageSizeChange && (
          <label className="rpt-pagination-size">
            <span>Rows</span>
            <UnifiedSelect
              className="rpt-pagination-select"
              aria-label="Rows per page"
              value={String(pageSize)}
              onChange={(e) => onPageSizeChange(Number(e.target.value) || pageSizeOptions[0])}
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={String(opt)}>
                  {opt} / page
                </option>
              ))}
            </UnifiedSelect>
          </label>
        )}
      </div>

      <div className="rpt-pagination-controls" role="group" aria-label="Page navigation">
        <button
          type="button"
          className="rpt-page-btn rpt-page-btn--icon"
          aria-label="First page"
          title="First page"
          disabled={safePage <= 1}
          onClick={() => onPageChange(1)}
        >
          <ChevronsLeft size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="rpt-page-btn rpt-page-btn--icon"
          aria-label="Previous page"
          title="Previous page"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          <ChevronLeft size={14} aria-hidden="true" />
        </button>

        {tokens.map((token) =>
          typeof token === "number" ? (
            <button
              key={token}
              type="button"
              className={`rpt-page-btn ${token === safePage ? "is-active" : ""}`}
              aria-label={`Page ${token}`}
              aria-current={token === safePage ? "page" : undefined}
              onClick={() => onPageChange(token)}
            >
              {token}
            </button>
          ) : (
            <span key={token} className="rpt-page-ellipsis" aria-hidden="true">
              …
            </span>
          ),
        )}

        <button
          type="button"
          className="rpt-page-btn rpt-page-btn--icon"
          aria-label="Next page"
          title="Next page"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          <ChevronRight size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="rpt-page-btn rpt-page-btn--icon"
          aria-label="Last page"
          title="Last page"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(totalPages)}
        >
          <ChevronsRight size={14} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
