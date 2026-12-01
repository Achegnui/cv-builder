"use client";

import React from "react";
import { useTranslation } from "./language-context";

/**
 * Shown on /privacy and /terms when the user selects French.
 * Legal pages are intentionally NOT machine-translated; this marks the
 * French translation as a placeholder that needs legal review.
 */
export function LegalLanguageNotice() {
  const { locale, setLocale, t } = useTranslation();

  if (locale !== "fr") return null;

  return (
    <div
      role="note"
      className="mb-6 rounded-xl border-l-4 border-amber-500 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <span className="font-bold uppercase tracking-wide text-amber-900">
          {t.legal.frNoticeTitle}
        </span>
        <span className="inline-block rounded bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-950">
          {t.legal.needsLegalReviewBadge}
        </span>
      </div>
      <p className="text-amber-900 leading-relaxed mb-2">{t.legal.frNoticeBody}</p>
      <button
        type="button"
        onClick={() => setLocale("en")}
        className="text-xs font-semibold underline text-amber-950 hover:text-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
      >
        Switch interface back to English (EN)
      </button>
    </div>
  );
}
