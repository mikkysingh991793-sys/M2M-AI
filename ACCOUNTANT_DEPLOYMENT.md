# M2M AI Accountant — Architecture & Deployment Guide

## Overview
**M2M AI Accountant** (`Ultimate AI Accounting & CFO`, Tool `#20 · accountant`) is an enterprise double-entry bookkeeping, Indian GST/TDS compliance, fixed asset depreciation, bank reconciliation, and AI CFO platform integrated inside the M2M AI ecosystem.

## Key Architecture
- **Deterministic Accounting Core (`/shared/accountingEngine.ts`, `/shared/accountingCatalog.ts`)**
  - Uses integer minor units (`paise` for INR, `cents` for USD/EUR/GBP, `fils` for AED) — zero floating-point drift.
  - Authoritative statements (General Ledger, Trial Balance, Trading Account, Profit & Loss, Balance Sheet, Cash Flow, Ageing, GST/TDS, Depreciation, Ratios & Health Score, 13-rule Error Audit) are computed deterministically independent of generative AI.
- **Server-Side AI Layer (`/server/services/accountantService.ts`, `/server/routes/accountantRoutes.ts`)**
  - Uses `@google/genai` Interactions API (`gemini-helium` primary, `gemini-3.5-flash-lite` fallback, `store: false`, `User-Agent: 'aistudio-build'`).
  - `GEMINI_API_KEY` stays strictly server-side.
  - Routes: `GET /api/accountant/health` (public non-secret capabilities), `POST /scan-document`, `POST /parse-bank-statement`, `POST /ai-cfo`, `POST /board-narrative`, `POST /audit-explain` (all authenticated via Firebase ID token `requireAuth` + rate-limited).
- **Persistence & Security (`/firestore.rules`, `/storage.rules`, `/src/lib/accountantFirestore.ts`)**
  - Collections: `acct_companies`, `acct_financial_years`, `acct_ledgers`, `acct_vouchers`, `acct_fixed_assets`, `acct_bank_statements`, `acct_budgets`, `acct_audit_logs`.
  - Posted vouchers are **immutable** in Firestore rules; corrections require an authorized linked **reversal voucher** recorded in the append-only `acct_audit_logs` collection.
  - Storage path: `/accountant/{userId}/{companyId}/{fileName}` (25 MB limit, MIME allow-list).
- **Exports (`/src/lib/accountantExports.ts`)**
  - Real PDF (`pdf-lib`), multi-sheet Excel `.xlsx` (`xlsx`), PowerPoint `.pptx` Board Meeting Deck (`pptxgenjs`), CSV, and JSON backup.

## Sample Data Disclaimer
No demo numbers are silently mixed into user books. The opt-in **Load Sample Company** button creates a separate company (`Bharat Precision Engineering (Sample)`, `isSample: true`) strictly isolated from real companies.

## Statutory Compliance Disclaimer
GST (GSTR-1/3B/2B) and TDS summaries are preparation schedules only. No returns are filed automatically without an authorized GSTN/TRACES GSP integration. Review statutory statements and tax positions with a qualified Chartered Accountant before filing.

## Verification & Tests
```bash
# Run deterministic accounting invariant unit tests (12 tests)
npx tsx tests/accountingEngine.test.ts

# Validate Firestore security rules with ESLint
npx --no-install eslint firestore.rules

# Production build
npm run build
```

## Deployment Checklist
1. Ensure `GEMINI_API_KEY` is configured as a server-side secret.
2. Deploy `firestore.rules` (and `storage.rules` if using Storage uploads).
3. Review multi-user company `memberUids` rules and RBAC permissions before enabling external team invitations.
4. Build and run with `npm run build && npm start` (port 3000).
