import { CVForm } from "@/components/cv-form/cv-form";
import { LanguageToggle } from "@/components/i18n/language-toggle";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="no-print border-b border-neutral-200 bg-white">
        <div className="max-w-7xl mx-auto px-3 py-3 sm:px-6 sm:py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-neutral-900 sm:text-2xl">
              CV Builder
            </h1>
            <p className="text-xs sm:text-sm text-neutral-600">
              One profile for every format. Honest, verifiable, and mistake-free.
            </p>
          </div>
          <LanguageToggle />
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 py-4 sm:px-6 sm:py-6">
        <CVForm />
      </main>
    </div>
  );
}
