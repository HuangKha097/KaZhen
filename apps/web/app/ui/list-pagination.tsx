"use client";

import { useUi } from "../ui-provider";
import { AppIcon } from "./app-icon";

export function ListPagination({ label, summary, page, totalPages, disabled = false, onPageChange }: {
  label: string;
  summary: string;
  page: number;
  totalPages: number;
  disabled?: boolean;
  onPageChange: (page: number) => void;
}) {
  const { t } = useUi();
  const pageNumbers = [...new Set([1, page - 1, page, page + 1, totalPages])]
    .filter(number => number >= 1 && number <= totalPages)
    .sort((a, b) => a - b);

  return (
    <nav aria-label={label} className="lesson-pagination">
      <p className="lesson-pagination-summary" aria-live="polite">{summary}</p>
      <div className="lesson-pagination-controls">
        <button type="button" className="secondary" disabled={disabled || page <= 1} onClick={() => onPageChange(page - 1)} aria-label={t("Trang trước", "Previous page")}>
          <AppIcon name="previous" size={16} /> {t("Trước", "Prev")}
        </button>
        <div className="lesson-page-numbers">
          {pageNumbers.map((number, index) => <span key={number} className="lesson-page-slot">
            {index > 0 && number - pageNumbers[index - 1] > 1 && <span className="lesson-page-ellipsis" aria-hidden="true">…</span>}
            <button type="button" disabled={disabled} aria-label={t(`Trang ${number}`, `Page ${number}`)} aria-current={number === page ? "page" : undefined} onClick={() => onPageChange(number)} className="lesson-page-button">
              {number}
            </button>
          </span>)}
        </div>
        <button type="button" className="secondary" disabled={disabled || page >= totalPages} onClick={() => onPageChange(page + 1)} aria-label={t("Trang tiếp", "Next page")}>
          {t("Sau", "Next")} <AppIcon name="forward" size={16} />
        </button>
      </div>
    </nav>
  );
}
