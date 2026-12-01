"use client";

import Link from "next/link";
import { useTranslation } from "@/components/i18n/language-context";

export function Footer() {
  const { t } = useTranslation();

  return (
    <footer className="no-print mt-auto border-t border-neutral-200 bg-white py-6 text-xs text-neutral-700">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <p className="font-semibold text-neutral-900">
            {t.app.title}
          </p>
          <p className="text-neutral-600 mt-0.5">
            {t.footer.promise}
          </p>
        </div>

        <nav aria-label="Legal and site navigation" className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs font-medium">
          <Link
            href="/"
            className="text-neutral-700 hover:text-neutral-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-600 rounded"
          >
            {t.app.builderLink}
          </Link>
          <span className="text-neutral-400" aria-hidden="true">•</span>
          <Link
            href="/privacy"
            className="text-neutral-700 hover:text-neutral-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-600 rounded"
          >
            {t.app.privacyLink}
          </Link>
          <span className="text-neutral-400" aria-hidden="true">•</span>
          <Link
            href="/terms"
            className="text-neutral-700 hover:text-neutral-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-600 rounded"
          >
            {t.app.termsLink}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
