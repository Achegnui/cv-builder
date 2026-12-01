# HANDOFF.md: Project state for switching chats

This file is the memory of the project. Any new chat (or agent) reads it and continues exactly where the last one stopped. Keep it short, under about 150 lines, so it costs little context.

---

### 1. Snapshot
- Project: CV Builder (see MASTER-PLAN.md)
- Track: antigravity
- Date of last update: 2026-12-01
- Current phase: 9a (Bilingual EN/FR, Scholarship mode, Mobile & Accessibility)
- Phase status: done

### 2. Completed
- [x] Phase 0: Setup
- [x] Phase 1: Data model and form
- [x] Phase 2: Template engine and preview
- [x] Phase 3: PDF and Word export
- [x] Phase 4: Regions and CV types
- [x] Phase 5: CV Doctor and Evidence Vault
- [x] Phase 6: Honest AI and Coach mode (hardened)
- [x] Phase 7: Job tailoring, gap report, plain fit labels, synonym matching, and sourced salary benchmarks
- [x] Phase 8a: Accounts and storage (Supabase, multi-version CVs, RLS isolation, delete all data)
- [x] Phase 8b: Payments (Flutterwave, watermarks, webhook verification, idempotency, receipts)
- [x] Phase 8c: Privacy, EU consent notice, Terms of Service draft, zero-log verification
- [x] Phase 8 Production Hardening: fail-fast production guards, Postgres payments/rate-limits/atomic RPCs, webhook amount/currency/user checks, full RLS + live verification script, client-bundle secret check, CSRF & cookie flags, privacy claim audit
- [x] Phase 9a: Bilingual EN/FR i18n, French CV labels & dates, French region notes, Scholarship mode + Coach SOP, 360px mobile, lazy-loaded modals & accessibility
- [ ] Phase 9b: Landing page, privacy-respecting analytics, deployment prep & launch checklist

Notes on what is done inside the current phase:
- Published `/privacy` policy in plain language: specifies stored vs. never-collected data (no government IDs, no card numbers), on-demand Claude API usage, zero model training, retention policies, and cascade account deletion.
- Published `/terms` of service draft: educational disclaimer (no employment guarantees), honest anti-fraud use policy, 100% user IP ownership, one-time payment terms, and refund policy.
- Built accessible `EUConsentBanner` informing users of strictly necessary local storage with `localStorage` persistence (`cv_builder_cookie_consent`).
- Built global `Footer` linking to builder, privacy policy, and terms of service across all pages.
- Highlighted explicit legal review badges (`[LEGAL REVIEW NEEDED]` and `[FLUTTERWAVE COMPLIANCE NOTE]`) for GDPR cross-border transfers, EU statutory withdrawal waivers, and Flutterwave merchant requirements.
- Added production fail-fast guards (`src/lib/config/production-guard.ts`) so missing Supabase, Flutterwave, or AI env vars throw clear errors when `NODE_ENV=production`, and in-memory stores, mock AI, and `/api/payments/test-checkout` are unreachable in production.
- Moved payments, entitlements, receipts, and rate limits into PostgreSQL (`user_entitlements`, `payment_transactions` with `UNIQUE(tx_ref)`, `payment_receipts`, `rate_limits`) with atomic RPCs (`fulfill_payment_transaction`, `consume_export_credit`, `check_and_increment_rate_limit`) and full `cv_versions` RLS (`SELECT`/`INSERT`/`UPDATE`/`DELETE`).
- Hardened `/api/payments/webhook` to verify `verified.txRef`, `verified.currency`, and `verified.amount >= expectedAmount` against `PRICING_PLANS`, and tie fulfillment strictly to `pendingTx.userId`.
- Added CSRF origin checking (`src/lib/security/origin-guard.ts`) on all mutating routes and standardized `httpOnly`, `sameSite: "lax"`, `secure` (in production) cookie options.
- Added `scripts/check-bundle-secrets.mjs` (`npm run build:verify`) and `scripts/test-supabase-rls.mjs` for live Supabase RLS/RPC verification.
- Added `src/lib/i18n/` (`en`/`fr` dictionaries, `formatCVDate`, `formatDateRange`, `getLocalizedSectionLabels`) and `LanguageProvider`/`LanguageToggle` so dates (`YYYY-MM`), CV section labels, and DOCX exports switch cleanly between English and French.
- Added `LegalLanguageNotice` on `/privacy` and `/terms` when French is active, explicitly marking French legal translations as `"Needs legal review"` instead of machine-translating.
- Added `"scholarship"` region profile (`src/lib/regions/profiles.ts`) and `frenchNote` guidance inside region warnings.
- Extended Coach mode (`src/lib/ai/claude.ts`, `coach-modal.tsx`) with `scholarship_sop` support for Masters/grant Statements of Purpose (interview, outline from user words, draft review — never ghostwriting in EN or FR).
- Lazy-loaded secondary modals via `next/dynamic` (reducing `/` First Load JS from 311 kB to 171 kB), fixed 360px horizontal scroll/wrapping, and added keyboard focus-visible/dialog accessibility attributes.
- Added `src/tests/phase9a.test.ts` (11 tests); all 158 tests pass across 15 suites and `npm run build:verify` passes.

### 3. Decisions (keep each to one line, with the reason)
| Decision | Reason |
|---|---|
| Plain-language legal pages | Accessible for students and applicants without dense legal jargon |
| Essential storage notice (no ad tracking) | Complies with EU ePrivacy/GDPR while affirming zero advertising or cross-site tracking |
| Explicit compliance flags in legal pages | Highlights specific clauses requiring formal counsel and Flutterwave merchant sign-off |
| Canary leak tests in test suite | Proves mathematically and empirically that server logs contain zero user CV text or AI inputs |
| Server-initiated checkout | Guarantees price, currency, and plan cannot be manipulated on the client |
| Dual webhook verification | Signature check plus live Flutterwave API lookup prevents forged webhook attacks |
| Idempotent fulfillment | Checking transaction status and timestamp prevents replayed webhooks from granting duplicate passes |
| Server-enforced watermarks | Enforcing watermarks in `/api/export/docx` and `/print` prevents client-side bypass of payment requirements |
| One-time passes, no auto-renewal | Honest monetization model without unexpected trial conversions or hidden recurring charges |
| Supabase for backend storage | PostgreSQL Row Level Security (RLS) guarantees database-engine level isolation of user CV data |
| Free builder without login | Users can create, edit, validate, and export locally; saving multiple cloud versions is the account benefit |
| Cascading delete for account removal | `ON DELETE CASCADE` guarantees complete removal of all CV versions and vault facts when account is deleted |

### 4. Environment
- Node version: v22.19.0
- Package manager: npm (10.8.2)
- Scripts: `npm run dev`, `npm run test`, `npm run build`, `npm run build:verify`, `npm run lint`
- Environment variable NAMES used (no values): `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `FLUTTERWAVE_PUBLIC_KEY`, `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_ENCRYPTION_KEY`, `FLUTTERWAVE_WEBHOOK_SECRET_HASH`
- Hosting target: TBD (Phase 9)

### 5. Key files (only the important ones)
```
src/app/privacy/page.tsx             # Plain-language Privacy Policy page with legal & payment flags
src/app/terms/page.tsx               # Plain-language Terms of Service draft with merchant requirements
src/components/privacy/              # EUConsentBanner for essential browser storage consent
src/components/layout/footer.tsx     # Global site footer with legal navigation links
src/tests/privacy-audit.test.ts      # 7 automated tests auditing server logs for zero CV/AI input leaks
src/lib/payments/                    # Flutterwave integration, rate limiting, pricing matrix, store
src/app/api/payments/                # Server checkout, webhook verification, entitlement, receipts
src/lib/supabase/                    # Multi-tenant storage with Row Level Security policies
```

### 6. Conventions in use
- Follows AGENTS.md
- Strict TypeScript (`noImplicitAny`, strict null checks)
- Dates stored as `YYYY-MM` strings
- Components stay small; logic lives in `src/lib`
- Unfinished placeholders block export completely on client and server
- Unverified numbers are flagged unless confirmed in Evidence Vault
- AI output is validated by Honesty Guard before reaching the user; never invents facts
- Gaps in job tailoring are presented plainly, never concealed
- Row Level Security enforces that users can only read, write, or delete their own data
- Payment status verified only on the server; browser state is never trusted for entitlement
- Zero CV content in server logs or payment payloads

### 7. Known issues and TODO
- None from Phase 8.

### 8. Next task (be exact)
Phase 9b: Landing page explaining the honesty promise and pricing in plain words, privacy-respecting analytics (zero CV content), deployment setup & environment variable guide, and final launch checklist.

### 9. Last session summary
- Implemented Phase 9a: EN/FR i18n (`src/lib/i18n/`, `LanguageToggle`), French CV section labels & date formatting in preview and `.docx` export, `frenchNote` in region warnings, `"needs legal review"` placeholders on `/privacy` and `/terms`, `"scholarship"` CV profile + Coach `scholarship_sop` mode, 360px mobile & accessibility polish, and `next/dynamic` modal lazy loading (`/` First Load JS reduced from 311 kB to 171 kB).
- All 158 tests passing across 15 test suites; `npm run build:verify` passed with 0 secrets in 45 client bundle files.

### 10. Scorecard notes for this track
- Time spent this phase: ~0.75 hours
- Number of fix prompts needed: 0
- Manual steps I had to do myself: 0
