export type AccountingFramework = 'IND_AS' | 'AS' | 'COMPANIES_ACT' | 'INCOME_TAX' | 'IFRS';

export type SupportedCurrency = 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED';

export type AccountantUserRole =
  | 'owner'
  | 'finance_manager'
  | 'accountant'
  | 'auditor'
  | 'employee';

export type AccountGroup =
  | 'asset_fixed'
  | 'asset_current'
  | 'asset_cash_bank'
  | 'liability_equity'
  | 'liability_non_current'
  | 'liability_current'
  | 'income_revenue'
  | 'income_other'
  | 'expense_direct'
  | 'expense_indirect'
  | 'expense_tax';

export type NormalBalance = 'debit' | 'credit';

export type VoucherType =
  | 'purchase'
  | 'sales'
  | 'cash'
  | 'bank'
  | 'payment'
  | 'receipt'
  | 'contra'
  | 'journal'
  | 'debit_note'
  | 'credit_note'
  | 'purchase_return'
  | 'sales_return'
  | 'fixed_asset'
  | 'depreciation'
  | 'salary'
  | 'interest'
  | 'loan'
  | 'gst_adjustment'
  | 'tds'
  | 'closing'
  | 'reversal';

export type VoucherStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'posted'
  | 'rejected'
  | 'reversed';

export type GstTreatment =
  | 'none'
  | 'intra_state_gst'
  | 'inter_state_igst'
  | 'exempt'
  | 'zero_rated_export'
  | 'reverse_charge'
  | 'input_credit_ineligible';

export interface AccountantCompany {
  id: string;
  ownerUid: string;
  memberUids: string[];
  rolesByUid: Record<string, AccountantUserRole>;
  name: string;
  legalName: string;
  branchName: string;
  gstin: string;
  pan: string;
  cin: string;
  stateCode: string;
  stateName: string;
  address: string;
  currency: SupportedCurrency;
  framework: AccountingFramework;
  fyStartMonth: number; // 4 for India (April 1 - March 31), 1 for Jan-Dec
  fiscalYearLabel: string;
  isSample?: boolean;
  materialityThresholdMinor: number; // Above this, maker-checker requires approval
  createdAt: string;
  updatedAt: string;
}

export interface FinancialYearRecord {
  id: string;
  companyId: string;
  ownerUid: string;
  label: string; // e.g. "FY 2025-26"
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  locked: boolean;
  lockedBy?: string;
  lockedAt?: string;
  closed: boolean;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerAccount {
  id: string;
  companyId: string;
  ownerUid: string;
  code: string;
  name: string;
  group: AccountGroup;
  subGroup: string;
  normalBalance: NormalBalance;
  openingBalanceMinor: number; // Positive integer minor units
  openingBalanceSide: NormalBalance;
  partyType?: 'customer' | 'supplier' | 'bank' | 'tax' | 'asset' | 'employee' | 'general';
  gstin?: string;
  pan?: string;
  hsnSac?: string;
  bankAccountLast4?: string;
  ifsc?: string;
  isSystem?: boolean;
  active: boolean;
  department?: string;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VoucherLine {
  id: string;
  ledgerId: string;
  ledgerName: string;
  side: NormalBalance;
  amountMinor: number; // Strictly positive integer paise/cents
  costCenter?: string;
  department?: string;
  description?: string;
  hsnSac?: string;
  gstRate?: number;
  taxableValueMinor?: number;
  cgstMinor?: number;
  sgstMinor?: number;
  igstMinor?: number;
  tdsSection?: string;
  tdsMinor?: number;
}

export interface VoucherAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath?: string;
  downloadUrl?: string;
  uploadedAt: string;
}

export interface VoucherRecord {
  id: string;
  companyId: string;
  ownerUid: string;
  voucherNumber: string;
  voucherType: VoucherType;
  date: string; // YYYY-MM-DD
  fyLabel: string;
  partyLedgerId?: string;
  partyName?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  dueDate?: string;
  gstin?: string;
  pan?: string;
  placeOfSupply?: string;
  gstTreatment: GstTreatment;
  narration: string;
  lines: VoucherLine[];
  totalDebitMinor: number;
  totalCreditMinor: number;
  status: VoucherStatus;
  source: 'manual' | 'ai_scan' | 'bank_recon' | 'depreciation' | 'closing' | 'reversal' | 'sample';
  ruleApplied?: string;
  aiConfidence?: number; // 0..100
  warnings?: string[];
  attachments?: VoucherAttachment[];
  poNumber?: string;
  grnNumber?: string;
  department?: string;
  branch?: string;
  reversalOfVoucherId?: string;
  reversedByVoucherId?: string;
  createdByUid: string;
  createdByEmail?: string;
  approvedByUid?: string;
  approvedByEmail?: string;
  approvedAt?: string;
  postedAt?: string;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FixedAssetRecord {
  id: string;
  companyId: string;
  ownerUid: string;
  assetCode: string;
  name: string;
  category:
    | 'machinery'
    | 'computers'
    | 'vehicles'
    | 'furniture'
    | 'building'
    | 'land'
    | 'intangibles';
  purchaseDate: string; // YYYY-MM-DD
  capitalizationDate: string;
  voucherId?: string;
  supplierName?: string;
  invoiceNumber?: string;
  costMinor: number;
  residualValueMinor: number;
  usefulLifeYears: number; // Companies Act
  companiesActMethod: 'SLM' | 'WDV';
  incomeTaxBlockRate: number; // % e.g. 15 for plant & machinery, 40 for computers
  department?: string;
  location?: string;
  status: 'active' | 'disposed' | 'written_off';
  disposalDate?: string;
  disposalProceedsMinor?: number;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BankStatementLine {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  reference?: string;
  debitMinor: number; // Withdrawal
  creditMinor: number; // Deposit
  balanceMinor?: number;
  matchStatus: 'unmatched' | 'suggested' | 'matched' | 'ignored';
  matchedVoucherId?: string;
  matchConfidence?: number;
  categoryHint?: 'bank_charge' | 'interest' | 'customer_receipt' | 'vendor_payment' | 'salary' | 'tax' | 'transfer' | 'unknown';
}

export interface BankStatementRecord {
  id: string;
  companyId: string;
  ownerUid: string;
  bankLedgerId: string;
  bankLedgerName: string;
  fileName: string;
  periodStart: string;
  periodEnd: string;
  openingBalanceMinor: number;
  closingBalanceMinor: number;
  lines: BankStatementLine[];
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetLine {
  id: string;
  companyId: string;
  ownerUid: string;
  fyLabel: string;
  group: AccountGroup;
  label: string;
  ledgerId?: string;
  annualBudgetMinor: number;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AccountantAuditLog {
  id: string;
  companyId: string;
  ownerUid: string;
  actorUid: string;
  actorEmail: string;
  actorRole: AccountantUserRole;
  action:
    | 'company_created'
    | 'company_updated'
    | 'ledger_created'
    | 'ledger_updated'
    | 'voucher_created'
    | 'voucher_submitted'
    | 'voucher_approved'
    | 'voucher_rejected'
    | 'voucher_posted'
    | 'voucher_reversed'
    | 'asset_created'
    | 'asset_disposed'
    | 'bank_statement_imported'
    | 'bank_line_matched'
    | 'fy_created'
    | 'fy_locked'
    | 'fy_unlocked'
    | 'fy_closed'
    | 'document_scanned'
    | 'sample_loaded'
    | 'backup_exported'
    | 'inventory_created'
    | 'inventory_updated'
    | 'stock_movement_recorded'
    | 'party_created'
    | 'party_updated';
  entityType: string;
  entityId: string;
  summary: string;
  previousValue?: string;
  newValue?: string;
  approvalStatus?: string;
  timestamp: string;
}

export type ValuationMethod = 'FIFO' | 'WAC';

export interface InventoryItem {
  id: string;
  companyId: string;
  ownerUid: string;
  sku: string;
  barcode?: string;
  name: string;
  category: string;
  warehouse: string;
  unit: string;
  hsnSac?: string;
  gstRate: number;
  valuationMethod: ValuationMethod;
  openingQty: number;
  openingUnitCostMinor: number;
  sellingPriceMinor: number;
  reorderLevel: number;
  expiryDate?: string;
  batchNumber?: string;
  active: boolean;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type StockMovementType = 'in_purchase' | 'out_sale' | 'damaged' | 'adjustment_in' | 'adjustment_out' | 'bom_consume' | 'bom_produce';

export interface StockMovement {
  id: string;
  companyId: string;
  ownerUid: string;
  itemId: string;
  sku: string;
  itemName: string;
  date: string; // YYYY-MM-DD
  fyLabel: string;
  movementType: StockMovementType;
  quantity: number; // Strictly positive
  unitCostMinor: number; // For stock-in / opening / adjustment_in
  warehouse: string;
  referenceNumber?: string;
  partyName?: string;
  notes?: string;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PartyRecord {
  id: string;
  companyId: string;
  ownerUid: string;
  partyType: 'customer' | 'supplier';
  name: string;
  gstin?: string;
  pan?: string;
  email?: string;
  phone?: string;
  stateName?: string;
  creditLimitMinor: number;
  paymentTermsDays: number;
  openingBalanceMinor: number;
  openingBalanceSide: NormalBalance;
  notes?: string;
  active: boolean;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedDocumentResult {
  documentType:
    | 'purchase_bill'
    | 'sales_invoice'
    | 'expense_receipt'
    | 'payment_voucher'
    | 'receipt_voucher'
    | 'journal_voucher'
    | 'fixed_asset_bill'
    | 'salary_sheet'
    | 'loan_document'
    | 'bank_statement'
    | 'credit_note'
    | 'debit_note';
  languageDetected: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  supplierOrCustomerName: string;
  partyRole: 'supplier' | 'customer' | 'employee' | 'bank' | 'other';
  gstin: string;
  pan: string;
  placeOfSupply: string;
  paymentTerms: string;
  poNumber: string;
  grnNumber: string;
  currency: SupportedCurrency;
  lineItems: Array<{
    description: string;
    hsnSac: string;
    quantity: number;
    unitPriceMinor: number;
    taxableValueMinor: number;
    gstRate: number;
    cgstMinor: number;
    sgstMinor: number;
    igstMinor: number;
    isCapitalAsset: boolean;
    assetCategory?: FixedAssetRecord['category'];
  }>;
  taxableValueMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  roundOffMinor: number;
  totalMinor: number;
  isInterState: boolean;
  isCapitalAssetDetected: boolean;
  handwrittenDetected: boolean;
  gstTreatment: GstTreatment;
  suggestedVoucherType: VoucherType;
  suggestedLines: Array<{
    ledgerHint: string;
    side: NormalBalance;
    amountMinor: number;
    gstRate?: number;
    hsnSac?: string;
    description?: string;
  }>;
  narration: string;
  confidence: number;
  missingFields: string[];
  warnings: string[];
  ruleApplied: string;
}

export const CURRENCY_META: Record<
  SupportedCurrency,
  { symbol: string; label: string; locale: string; decimals: number }
> = {
  INR: { symbol: '₹', label: 'Indian Rupee (INR)', locale: 'en-IN', decimals: 2 },
  USD: { symbol: '$', label: 'US Dollar (USD)', locale: 'en-US', decimals: 2 },
  EUR: { symbol: '€', label: 'Euro (EUR)', locale: 'en-IE', decimals: 2 },
  GBP: { symbol: '£', label: 'British Pound (GBP)', locale: 'en-GB', decimals: 2 },
  AED: { symbol: 'AED ', label: 'UAE Dirham (AED)', locale: 'en-AE', decimals: 2 },
};

export const FRAMEWORK_META: Record<
  AccountingFramework,
  { label: string; description: string }
> = {
  IND_AS: { label: 'Ind AS (Schedule III)', description: 'Indian Accounting Standards for MCA compliance' },
  AS: { label: 'Indian AS (IGAAP)', description: 'Accounting Standards for non-Ind AS entities' },
  COMPANIES_ACT: { label: 'Companies Act, 2013', description: 'Schedule III presentation & SLM/WDV useful life' },
  INCOME_TAX: { label: 'Income Tax Act, 1961', description: 'WDV block depreciation & tax audit schedules' },
  IFRS: { label: 'IFRS (International)', description: 'International Financial Reporting Standards layout' },
};

export const INDIAN_GST_SLABS = [0, 5, 12, 18, 28] as const;

export const INDIAN_TDS_SECTIONS = [
  { code: '194C', label: '194C — Contractor Payments (1% / 2%)', defaultRate: 2 },
  { code: '194J', label: '194J — Professional / Technical Fees (10%)', defaultRate: 10 },
  { code: '194I', label: '194I — Rent on Land / Building / Plant (10%)', defaultRate: 10 },
  { code: '194H', label: '194H — Commission or Brokerage (2%)', defaultRate: 2 },
  { code: '192', label: '192 — Salary TDS (Slab)', defaultRate: 10 },
  { code: '194A', label: '194A — Interest other than Securities (10%)', defaultRate: 10 },
] as const;

export const ACCOUNT_GROUP_META: Record<
  AccountGroup,
  { label: string; statement: 'BS' | 'PL' | 'TRADING'; defaultSide: NormalBalance }
> = {
  asset_fixed: { label: 'Fixed Assets', statement: 'BS', defaultSide: 'debit' },
  asset_current: { label: 'Current Assets', statement: 'BS', defaultSide: 'debit' },
  asset_cash_bank: { label: 'Cash & Bank', statement: 'BS', defaultSide: 'debit' },
  liability_equity: { label: 'Equity & Reserves', statement: 'BS', defaultSide: 'credit' },
  liability_non_current: { label: 'Non-Current Liabilities', statement: 'BS', defaultSide: 'credit' },
  liability_current: { label: 'Current Liabilities', statement: 'BS', defaultSide: 'credit' },
  income_revenue: { label: 'Revenue from Operations', statement: 'TRADING', defaultSide: 'credit' },
  income_other: { label: 'Other Income', statement: 'PL', defaultSide: 'credit' },
  expense_direct: { label: 'Direct Expenses & COGS', statement: 'TRADING', defaultSide: 'debit' },
  expense_indirect: { label: 'Indirect & Operating Expenses', statement: 'PL', defaultSide: 'debit' },
  expense_tax: { label: 'Tax Expense', statement: 'PL', defaultSide: 'debit' },
};

export const VOUCHER_TYPE_LABELS: Record<VoucherType, string> = {
  purchase: 'Purchase Voucher',
  sales: 'Sales Invoice',
  cash: 'Cash Voucher',
  bank: 'Bank Voucher',
  payment: 'Payment Voucher',
  receipt: 'Receipt Voucher',
  contra: 'Contra Entry',
  journal: 'Journal Voucher',
  debit_note: 'Debit Note',
  credit_note: 'Credit Note',
  purchase_return: 'Purchase Return',
  sales_return: 'Sales Return',
  fixed_asset: 'Fixed Asset Purchase',
  depreciation: 'Depreciation Entry',
  salary: 'Salary / Payroll',
  interest: 'Interest Entry',
  loan: 'Loan / Borrowing',
  gst_adjustment: 'GST Adjustment',
  tds: 'TDS / TCS Entry',
  closing: 'Year-End Closing',
  reversal: 'Reversal Entry',
};

export const STANDARD_INDIAN_COA_TEMPLATE: Array<
  Omit<LedgerAccount, 'id' | 'companyId' | 'ownerUid' | 'createdAt' | 'updatedAt' | 'openingBalanceMinor' | 'isSample'>
> = [
  // Cash & Bank
  { code: '1001', name: 'Cash in Hand', group: 'asset_cash_bank', subGroup: 'Cash', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'bank', isSystem: true, active: true },
  { code: '1002', name: 'HDFC Bank Current A/c', group: 'asset_cash_bank', subGroup: 'Bank', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'bank', isSystem: true, active: true },
  { code: '1003', name: 'ICICI Bank Current A/c', group: 'asset_cash_bank', subGroup: 'Bank', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'bank', isSystem: false, active: true },

  // Current Assets
  { code: '1101', name: 'Trade Receivables (Sundry Debtors)', group: 'asset_current', subGroup: 'Trade Receivables', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'customer', isSystem: true, active: true },
  { code: '1102', name: 'Closing Inventory / Stock-in-Trade', group: 'asset_current', subGroup: 'Inventory', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: true, active: true },
  { code: '1103', name: 'Short-Term Investments', group: 'asset_current', subGroup: 'Investments', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: false, active: true },
  { code: '1104', name: 'Loans & Advances (Asset)', group: 'asset_current', subGroup: 'Loans & Advances', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: false, active: true },
  { code: '1105', name: 'Prepaid Expenses', group: 'asset_current', subGroup: 'Other Current Assets', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: false, active: true },
  { code: '1110', name: 'Input CGST Receivable', group: 'asset_current', subGroup: 'GST Input Credit', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'tax', isSystem: true, active: true },
  { code: '1111', name: 'Input SGST Receivable', group: 'asset_current', subGroup: 'GST Input Credit', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'tax', isSystem: true, active: true },
  { code: '1112', name: 'Input IGST Receivable', group: 'asset_current', subGroup: 'GST Input Credit', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'tax', isSystem: true, active: true },
  { code: '1115', name: 'TDS Receivable (26AS)', group: 'asset_current', subGroup: 'Tax Assets', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'tax', isSystem: false, active: true },

  // Fixed Assets
  { code: '1501', name: 'Plant & Machinery', group: 'asset_fixed', subGroup: 'Property, Plant & Equipment', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'asset', isSystem: true, active: true },
  { code: '1502', name: 'Computers & IT Equipment', group: 'asset_fixed', subGroup: 'Property, Plant & Equipment', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'asset', isSystem: true, active: true },
  { code: '1503', name: 'Commercial Vehicles', group: 'asset_fixed', subGroup: 'Property, Plant & Equipment', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'asset', isSystem: false, active: true },
  { code: '1504', name: 'Furniture & Fixtures', group: 'asset_fixed', subGroup: 'Property, Plant & Equipment', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'asset', isSystem: false, active: true },
  { code: '1505', name: 'Office Building & Leasehold', group: 'asset_fixed', subGroup: 'Property, Plant & Equipment', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'asset', isSystem: false, active: true },
  { code: '1590', name: 'Accumulated Depreciation', group: 'asset_fixed', subGroup: 'Accumulated Depreciation', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'asset', isSystem: true, active: true },

  // Equity & Reserves
  { code: '2001', name: 'Share Capital / Owner Capital', group: 'liability_equity', subGroup: 'Capital', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'general', isSystem: true, active: true },
  { code: '2002', name: 'Reserves & Surplus', group: 'liability_equity', subGroup: 'Reserves', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'general', isSystem: true, active: true },
  { code: '2003', name: 'Retained Earnings', group: 'liability_equity', subGroup: 'Retained Earnings', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'general', isSystem: true, active: true },

  // Non-Current Liabilities
  { code: '2101', name: 'Long-Term Term Loan', group: 'liability_non_current', subGroup: 'Long-Term Borrowings', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'bank', isSystem: false, active: true },

  // Current Liabilities
  { code: '2201', name: 'Short-Term Working Capital Loan / CC', group: 'liability_current', subGroup: 'Short-Term Borrowings', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'bank', isSystem: false, active: true },
  { code: '2202', name: 'Trade Payables (Sundry Creditors)', group: 'liability_current', subGroup: 'Trade Payables', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'supplier', isSystem: true, active: true },
  { code: '2203', name: 'Outstanding Expenses & Salary Payable', group: 'liability_current', subGroup: 'Other Current Liabilities', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'general', isSystem: true, active: true },
  { code: '2210', name: 'Output CGST Payable', group: 'liability_current', subGroup: 'GST Liability', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'tax', isSystem: true, active: true },
  { code: '2211', name: 'Output SGST Payable', group: 'liability_current', subGroup: 'GST Liability', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'tax', isSystem: true, active: true },
  { code: '2212', name: 'Output IGST Payable', group: 'liability_current', subGroup: 'GST Liability', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'tax', isSystem: true, active: true },
  { code: '2215', name: 'TDS Payable', group: 'liability_current', subGroup: 'Statutory Dues', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'tax', isSystem: true, active: true },
  { code: '2216', name: 'Provision for Income Tax', group: 'liability_current', subGroup: 'Provisions', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'tax', isSystem: false, active: true },

  // Income
  { code: '3001', name: 'Sales Revenue — Goods & Services', group: 'income_revenue', subGroup: 'Revenue from Operations', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'general', isSystem: true, active: true },
  { code: '3002', name: 'Export Sales Revenue', group: 'income_revenue', subGroup: 'Revenue from Operations', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'general', isSystem: false, active: true },
  { code: '3009', name: 'Sales Returns & Allowances', group: 'income_revenue', subGroup: 'Sales Returns', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: true, active: true },
  { code: '3101', name: 'Interest & Other Income', group: 'income_other', subGroup: 'Other Income', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'general', isSystem: false, active: true },

  // Direct Expenses / COGS
  { code: '4001', name: 'Purchases — Raw Materials & Goods', group: 'expense_direct', subGroup: 'Purchases', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: true, active: true },
  { code: '4002', name: 'Direct Wages & Factory Labour', group: 'expense_direct', subGroup: 'Direct Expenses', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: false, active: true },
  { code: '4003', name: 'Freight Inward & Power', group: 'expense_direct', subGroup: 'Direct Expenses', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: false, active: true },
  { code: '4009', name: 'Purchase Returns', group: 'expense_direct', subGroup: 'Purchase Returns', normalBalance: 'credit', openingBalanceSide: 'credit', partyType: 'general', isSystem: false, active: true },

  // Indirect / Operating Expenses
  { code: '5001', name: 'Salaries & Employee Benefits', group: 'expense_indirect', subGroup: 'Employee Benefit Expense', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'employee', isSystem: true, active: true },
  { code: '5002', name: 'Office & Factory Rent', group: 'expense_indirect', subGroup: 'Rent & Facilities', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: true, active: true },
  { code: '5003', name: 'Electricity & Utilities', group: 'expense_indirect', subGroup: 'Utilities', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: false, active: true },
  { code: '5004', name: 'Marketing & Advertising', group: 'expense_indirect', subGroup: 'Selling & Distribution', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: false, active: true },
  { code: '5005', name: 'Office Admin & Software', group: 'expense_indirect', subGroup: 'Administrative Expenses', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: true, active: true },
  { code: '5006', name: 'Legal & Professional Fees', group: 'expense_indirect', subGroup: 'Administrative Expenses', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: false, active: true },
  { code: '5007', name: 'Depreciation Expense', group: 'expense_indirect', subGroup: 'Depreciation & Amortization', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: true, active: true },
  { code: '5008', name: 'Finance Cost & Loan Interest', group: 'expense_indirect', subGroup: 'Finance Costs', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: true, active: true },
  { code: '5009', name: 'Bank Charges & Fees', group: 'expense_indirect', subGroup: 'Finance Costs', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: false, active: true },
  { code: '5010', name: 'Bad Debts & Doubtful Provisions', group: 'expense_indirect', subGroup: 'Other Expenses', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: false, active: true },
  { code: '5011', name: 'Repairs & Maintenance', group: 'expense_indirect', subGroup: 'Other Expenses', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'general', isSystem: false, active: true },

  // Tax Expense
  { code: '6001', name: 'Income Tax Expense', group: 'expense_tax', subGroup: 'Current Tax', normalBalance: 'debit', openingBalanceSide: 'debit', partyType: 'tax', isSystem: true, active: true },
];

export function buildFinancialYearLabel(startYear: number, fyStartMonth = 4): string {
  if (fyStartMonth === 1) {
    return `CY ${startYear}`;
  }
  const endTwoDigit = String((startYear + 1) % 100).padStart(2, '0');
  return `FY ${startYear}-${endTwoDigit}`;
}

export function getFinancialYearBounds(
  startYear: number,
  fyStartMonth = 4
): { label: string; startDate: string; endDate: string } {
  const label = buildFinancialYearLabel(startYear, fyStartMonth);
  if (fyStartMonth === 1) {
    return {
      label,
      startDate: `${startYear}-01-01`,
      endDate: `${startYear}-12-31`,
    };
  }
  const startMonth = String(fyStartMonth).padStart(2, '0');
  const endMonthDate = new Date(Date.UTC(startYear + 1, fyStartMonth - 1, 0));
  const endYear = endMonthDate.getUTCFullYear();
  const endMonth = String(endMonthDate.getUTCMonth() + 1).padStart(2, '0');
  const endDay = String(endMonthDate.getUTCDate()).padStart(2, '0');
  return {
    label,
    startDate: `${startYear}-${startMonth}-01`,
    endDate: `${endYear}-${endMonth}-${endDay}`,
  };
}

export function getFinancialYearForDate(dateIso: string, fyStartMonth = 4): string {
  const parts = dateIso.split('-').map(Number);
  const year = parts[0] || new Date().getFullYear();
  const month = parts[1] || 4;
  if (fyStartMonth === 1) return buildFinancialYearLabel(year, 1);
  const startYear = month >= fyStartMonth ? year : year - 1;
  return buildFinancialYearLabel(startYear, fyStartMonth);
}

/**
 * Generates an explicitly opt-in, balanced sample company pack
 * (Bharat Precision Engineering Pvt. Ltd.) strictly tagged `isSample: true`.
 */
export function buildSampleCompanyPack(ownerUid: string, ownerEmail: string): {
  company: AccountantCompany;
  financialYears: FinancialYearRecord[];
  ledgers: LedgerAccount[];
  vouchers: VoucherRecord[];
  fixedAssets: FixedAssetRecord[];
  bankStatements: BankStatementRecord[];
  budgets: BudgetLine[];
  inventoryItems: InventoryItem[];
  stockMovements: StockMovement[];
  parties: PartyRecord[];
} {
  const now = new Date().toISOString();
  const companyId = `acct_sample_${ownerUid.slice(0, 8)}`;

  const company: AccountantCompany = {
    id: companyId,
    ownerUid,
    memberUids: [ownerUid],
    rolesByUid: { [ownerUid]: 'owner' },
    name: 'Bharat Precision Engineering (Sample)',
    legalName: 'Bharat Precision Engineering Pvt. Ltd.',
    branchName: 'Pune HQ — Plant 1',
    gstin: '27AABCB1234F1Z5',
    pan: 'AABCB1234F',
    cin: 'U29100MH2021PTC365410',
    stateCode: '27',
    stateName: 'Maharashtra',
    address: 'Plot 14, Chakan Industrial Area, Phase II, Pune 410501',
    currency: 'INR',
    framework: 'IND_AS',
    fyStartMonth: 4,
    fiscalYearLabel: 'FY 2025-26',
    isSample: true,
    materialityThresholdMinor: 5000000, // ₹50,000
    createdAt: now,
    updatedAt: now,
  };

  const financialYears: FinancialYearRecord[] = [
    {
      id: `${companyId}_fy2425`,
      companyId,
      ownerUid,
      label: 'FY 2024-25',
      startDate: '2024-04-01',
      endDate: '2025-03-31',
      locked: true,
      lockedBy: ownerEmail,
      lockedAt: '2025-04-15T10:00:00.000Z',
      closed: true,
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${companyId}_fy2526`,
      companyId,
      ownerUid,
      label: 'FY 2025-26',
      startDate: '2025-04-01',
      endDate: '2026-03-31',
      locked: false,
      closed: false,
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  // Opening balance sheet on 2025-04-01 (perfectly balanced Dr = Cr = ₹1,42,00,000)
  // Assets: Cash 1.5L + HDFC 18.5L + Debtors 24L + Stock 18L + P&M 60L + Computers 8L + Vehicles 12L = 142L
  // Liabilities & Equity: AccDep 12L + ShareCap 50L + Reserves 30L + TermLoan 32L + Creditors 15L + OutExp 3L = 142L
  const openingMap: Record<string, { minor: number; side: NormalBalance }> = {
    '1001': { minor: 15000000, side: 'debit' },
    '1002': { minor: 185000000, side: 'debit' },
    '1101': { minor: 240000000, side: 'debit' },
    '1102': { minor: 180000000, side: 'debit' },
    '1501': { minor: 600000000, side: 'debit' },
    '1502': { minor: 80000000, side: 'debit' },
    '1503': { minor: 120000000, side: 'debit' },
    '1590': { minor: 120000000, side: 'credit' },
    '2001': { minor: 500000000, side: 'credit' },
    '2002': { minor: 300000000, side: 'credit' },
    '2101': { minor: 320000000, side: 'credit' },
    '2202': { minor: 150000000, side: 'credit' },
    '2203': { minor: 30000000, side: 'credit' },
  };

  const ledgers: LedgerAccount[] = STANDARD_INDIAN_COA_TEMPLATE.map((tpl) => {
    const ob = openingMap[tpl.code];
    return {
      ...tpl,
      id: `${companyId}_led_${tpl.code}`,
      companyId,
      ownerUid,
      openingBalanceMinor: ob ? ob.minor : 0,
      openingBalanceSide: ob ? ob.side : tpl.normalBalance,
      isSample: true,
      createdAt: now,
      updatedAt: now,
    };
  });

  const ledgerByCode = new Map(ledgers.map((l) => [l.code, l]));
  const mkLine = (
    id: string,
    code: string,
    side: NormalBalance,
    amountMinor: number,
    extra?: Partial<VoucherLine>
  ): VoucherLine => {
    const l = ledgerByCode.get(code)!;
    return {
      id,
      ledgerId: l.id,
      ledgerName: l.name,
      side,
      amountMinor,
      ...extra,
    };
  };

  const mkVoucher = (
    idx: number,
    opts: {
      voucherNumber: string;
      voucherType: VoucherType;
      date: string;
      fyLabel: string;
      narration: string;
      gstTreatment?: GstTreatment;
      partyName?: string;
      invoiceNumber?: string;
      gstin?: string;
      dueDate?: string;
      status?: VoucherStatus;
      department?: string;
      lines: VoucherLine[];
      ruleApplied: string;
      aiConfidence?: number;
      warnings?: string[];
    }
  ): VoucherRecord => {
    const dr = opts.lines.filter((l) => l.side === 'debit').reduce((s, l) => s + l.amountMinor, 0);
    const cr = opts.lines.filter((l) => l.side === 'credit').reduce((s, l) => s + l.amountMinor, 0);
    const status = opts.status ?? 'posted';
    return {
      id: `${companyId}_v_${idx}`,
      companyId,
      ownerUid,
      voucherNumber: opts.voucherNumber,
      voucherType: opts.voucherType,
      date: opts.date,
      fyLabel: opts.fyLabel,
      partyName: opts.partyName,
      invoiceNumber: opts.invoiceNumber,
      invoiceDate: opts.date,
      dueDate: opts.dueDate,
      gstin: opts.gstin,
      gstTreatment: opts.gstTreatment ?? 'none',
      narration: opts.narration,
      lines: opts.lines,
      totalDebitMinor: dr,
      totalCreditMinor: cr,
      status,
      source: 'sample',
      ruleApplied: opts.ruleApplied,
      aiConfidence: opts.aiConfidence ?? 96,
      warnings: opts.warnings ?? [],
      department: opts.department,
      createdByUid: ownerUid,
      createdByEmail: ownerEmail,
      approvedByUid: status === 'posted' || status === 'approved' ? ownerUid : undefined,
      approvedByEmail: status === 'posted' || status === 'approved' ? ownerEmail : undefined,
      approvedAt: status === 'posted' || status === 'approved' ? opts.date + 'T11:00:00.000Z' : undefined,
      postedAt: status === 'posted' ? opts.date + 'T11:30:00.000Z' : undefined,
      isSample: true,
      createdAt: opts.date + 'T09:00:00.000Z',
      updatedAt: opts.date + 'T11:30:00.000Z',
    };
  };

  const vouchers: VoucherRecord[] = [
    // Prior FY 2024-25 summary entries for YoY comparisons
    mkVoucher(1, {
      voucherNumber: 'SL-2425-099',
      voucherType: 'sales',
      date: '2025-02-20',
      fyLabel: 'FY 2024-25',
      partyName: 'Tata AutoComp Systems',
      invoiceNumber: 'BPE/24-25/099',
      gstin: '27AAACT3910M1Z2',
      gstTreatment: 'intra_state_gst',
      narration: 'FY 2024-25 precision CNC assembly dispatches (sample comparative)',
      ruleApplied: 'Intra-state B2B sales with 18% GST split (9% CGST + 9% SGST)',
      lines: [
        mkLine('v1l1', '1101', 'debit', 100300000),
        mkLine('v1l2', '3001', 'credit', 85000000, { hsnSac: '8466', gstRate: 18, taxableValueMinor: 85000000 }),
        mkLine('v1l3', '2210', 'credit', 7650000, { cgstMinor: 7650000 }),
        mkLine('v1l4', '2211', 'credit', 7650000, { sgstMinor: 7650000 }),
      ],
    }),
    mkVoucher(2, {
      voucherNumber: 'PU-2425-088',
      voucherType: 'purchase',
      date: '2025-02-10',
      fyLabel: 'FY 2024-25',
      partyName: 'Jindal Special Steels Ltd.',
      invoiceNumber: 'JSS/24-25/884',
      gstin: '27AAACJ1245K1Z8',
      gstTreatment: 'intra_state_gst',
      narration: 'Alloy steel billets for FY 2024-25 production',
      ruleApplied: 'Intra-state raw material purchase with ITC',
      lines: [
        mkLine('v2l1', '4001', 'debit', 48000000, { hsnSac: '7207', gstRate: 18, taxableValueMinor: 48000000 }),
        mkLine('v2l2', '1110', 'debit', 4320000, { cgstMinor: 4320000 }),
        mkLine('v2l3', '1111', 'debit', 4320000, { sgstMinor: 4320000 }),
        mkLine('v2l4', '2202', 'credit', 56640000),
      ],
    }),
    mkVoucher(3, {
      voucherNumber: 'JV-2425-101',
      voucherType: 'salary',
      date: '2025-03-31',
      fyLabel: 'FY 2024-25',
      narration: 'FY 2024-25 employee payroll & factory overhead summary',
      ruleApplied: 'Expense recognition against bank payout',
      lines: [
        mkLine('v3l1', '5001', 'debit', 18000000),
        mkLine('v3l2', '5002', 'debit', 4800000),
        mkLine('v3l3', '5007', 'debit', 6000000),
        mkLine('v3l4', '1002', 'credit', 28800000),
      ],
    }),

    // Current FY 2025-26 live activity
    mkVoucher(10, {
      voucherNumber: 'SL-2526-001',
      voucherType: 'sales',
      date: '2025-04-12',
      dueDate: '2025-05-12',
      fyLabel: 'FY 2025-26',
      partyName: 'Bharat Forge Components',
      invoiceNumber: 'BPE/25-26/001',
      gstin: '27AAACB4128Q1Z4',
      gstTreatment: 'intra_state_gst',
      department: 'Automotive',
      narration: 'CNC machined gear shafts — Batch Q1-A (18% GST intra-state)',
      ruleApplied: 'Revenue recognition under Ind AS 115 + 18% CGST/SGST',
      lines: [
        mkLine('v10l1', '1101', 'debit', 37760000),
        mkLine('v10l2', '3001', 'credit', 32000000, { hsnSac: '8483', gstRate: 18, taxableValueMinor: 32000000 }),
        mkLine('v10l3', '2210', 'credit', 2880000, { cgstMinor: 2880000 }),
        mkLine('v10l4', '2211', 'credit', 2880000, { sgstMinor: 2880000 }),
      ],
    }),
    mkVoucher(11, {
      voucherNumber: 'SL-2526-002',
      voucherType: 'sales',
      date: '2025-05-18',
      dueDate: '2025-06-17',
      fyLabel: 'FY 2025-26',
      partyName: 'Ashok Leyland Industrial',
      invoiceNumber: 'BPE/25-26/002',
      gstin: '33AAACA4651L1Z9',
      gstTreatment: 'inter_state_igst',
      department: 'Commercial Vehicles',
      narration: 'Inter-state supply of hydraulic manifold blocks (18% IGST)',
      ruleApplied: 'Inter-state supply to Tamil Nadu (IGST 18%)',
      lines: [
        mkLine('v11l1', '1101', 'debit', 44840000),
        mkLine('v11l2', '3001', 'credit', 38000000, { hsnSac: '8412', gstRate: 18, taxableValueMinor: 38000000 }),
        mkLine('v11l3', '2212', 'credit', 6840000, { igstMinor: 6840000 }),
      ],
    }),
    mkVoucher(12, {
      voucherNumber: 'SL-2526-003',
      voucherType: 'sales',
      date: '2025-07-08',
      dueDate: '2025-08-07',
      fyLabel: 'FY 2025-26',
      partyName: 'Kirloskar Pneumatic Co.',
      invoiceNumber: 'BPE/25-26/003',
      gstin: '27AAACK7342E1Z1',
      gstTreatment: 'intra_state_gst',
      department: 'Industrial',
      narration: 'Precision rotor housings — Q2 contract supply',
      ruleApplied: 'Intra-state B2B supply with 18% GST',
      lines: [
        mkLine('v12l1', '1101', 'debit', 53100000),
        mkLine('v12l2', '3001', 'credit', 45000000, { hsnSac: '8414', gstRate: 18, taxableValueMinor: 45000000 }),
        mkLine('v12l3', '2210', 'credit', 4050000, { cgstMinor: 4050000 }),
        mkLine('v12l4', '2211', 'credit', 4050000, { sgstMinor: 4050000 }),
      ],
    }),
    mkVoucher(13, {
      voucherNumber: 'RC-2526-001',
      voucherType: 'receipt',
      date: '2025-05-05',
      fyLabel: 'FY 2025-26',
      partyName: 'Bharat Forge Components',
      narration: 'NEFT receipt against BPE/25-26/001',
      ruleApplied: 'Bank collection reducing Trade Receivables',
      lines: [
        mkLine('v13l1', '1002', 'debit', 37760000),
        mkLine('v13l2', '1101', 'credit', 37760000),
      ],
    }),
    mkVoucher(14, {
      voucherNumber: 'RC-2526-002',
      voucherType: 'receipt',
      date: '2025-06-14',
      fyLabel: 'FY 2025-26',
      partyName: 'Ashok Leyland Industrial',
      narration: 'RTGS receipt against BPE/25-26/002',
      ruleApplied: 'Bank collection reducing Trade Receivables',
      lines: [
        mkLine('v14l1', '1002', 'debit', 30000000),
        mkLine('v14l2', '1101', 'credit', 30000000),
      ],
    }),
    mkVoucher(15, {
      voucherNumber: 'PU-2526-001',
      voucherType: 'purchase',
      date: '2025-04-06',
      dueDate: '2025-05-06',
      fyLabel: 'FY 2025-26',
      partyName: 'Kalyani Specialty Steels',
      invoiceNumber: 'KSS/25-26/114',
      gstin: '27AAACK9981B1Z2',
      gstTreatment: 'intra_state_gst',
      narration: 'EN24 forged steel rods for CNC machining',
      ruleApplied: 'Raw material purchase + eligible CGST/SGST ITC',
      lines: [
        mkLine('v15l1', '4001', 'debit', 26000000, { hsnSac: '7228', gstRate: 18, taxableValueMinor: 26000000 }),
        mkLine('v15l2', '1110', 'debit', 2340000, { cgstMinor: 2340000 }),
        mkLine('v15l3', '1111', 'debit', 2340000, { sgstMinor: 2340000 }),
        mkLine('v15l4', '2202', 'credit', 30680000),
      ],
    }),
    mkVoucher(16, {
      voucherNumber: 'PU-2526-002',
      voucherType: 'purchase',
      date: '2025-06-10',
      dueDate: '2025-07-10',
      fyLabel: 'FY 2025-26',
      partyName: 'Hindalco Precision Alloys',
      invoiceNumber: 'HPA/25-26/402',
      gstin: '24AAACH1729M1Z5',
      gstTreatment: 'inter_state_igst',
      narration: 'Aluminum 6061-T6 blocks from Gujarat plant (18% IGST)',
      ruleApplied: 'Inter-state purchase + eligible IGST ITC',
      lines: [
        mkLine('v16l1', '4001', 'debit', 18000000, { hsnSac: '7604', gstRate: 18, taxableValueMinor: 18000000 }),
        mkLine('v16l2', '1112', 'debit', 3240000, { igstMinor: 3240000 }),
        mkLine('v16l3', '2202', 'credit', 21240000),
      ],
    }),
    mkVoucher(17, {
      voucherNumber: 'PM-2526-001',
      voucherType: 'payment',
      date: '2025-05-09',
      fyLabel: 'FY 2025-26',
      partyName: 'Kalyani Specialty Steels',
      narration: 'Vendor payout against KSS/25-26/114',
      ruleApplied: 'Bank settlement of Trade Payable',
      lines: [
        mkLine('v17l1', '2202', 'debit', 30680000),
        mkLine('v17l2', '1002', 'credit', 30680000),
      ],
    }),
    mkVoucher(18, {
      voucherNumber: 'FA-2526-001',
      voucherType: 'fixed_asset',
      date: '2025-05-22',
      fyLabel: 'FY 2025-26',
      partyName: 'Ace Micromatic Group',
      invoiceNumber: 'AMG/25-26/772',
      gstin: '29AAACA5421D1Z7',
      gstTreatment: 'inter_state_igst',
      narration: 'Capitalization of 5-Axis Vertical Machining Center (VMC-850)',
      ruleApplied: 'Capitalized under Ind AS 16 — Plant & Machinery',
      lines: [
        mkLine('v18l1', '1501', 'debit', 15000000, { hsnSac: '8457', gstRate: 18, taxableValueMinor: 15000000 }),
        mkLine('v18l2', '1112', 'debit', 2700000, { igstMinor: 2700000 }),
        mkLine('v18l3', '1002', 'credit', 17700000),
      ],
    }),
    mkVoucher(19, {
      voucherNumber: 'SLR-2526-001',
      voucherType: 'salary',
      date: '2025-06-30',
      fyLabel: 'FY 2025-26',
      narration: 'Q1 FY 2025-26 staff salaries, wages & TDS deduction u/s 192',
      ruleApplied: 'Payroll accrual with TDS u/s 192 withheld',
      lines: [
        mkLine('v19l1', '5001', 'debit', 15000000),
        mkLine('v19l2', '4002', 'debit', 9000000),
        mkLine('v19l3', '2215', 'credit', 1800000, { tdsSection: '192', tdsMinor: 1800000 }),
        mkLine('v19l4', '1002', 'credit', 22200000),
      ],
    }),
    mkVoucher(20, {
      voucherNumber: 'EX-2526-001',
      voucherType: 'payment',
      date: '2025-07-02',
      fyLabel: 'FY 2025-26',
      partyName: 'Chakan Industrial Estates',
      narration: 'Plant & office lease rent Q1 with 10% TDS u/s 194I',
      ruleApplied: 'Rent expense with TDS u/s 194I deduction',
      lines: [
        mkLine('v20l1', '5002', 'debit', 3600000),
        mkLine('v20l2', '5003', 'debit', 1200000),
        mkLine('v20l3', '5004', 'debit', 1400000),
        mkLine('v20l4', '5005', 'debit', 850000),
        mkLine('v20l5', '2215', 'credit', 360000, { tdsSection: '194I', tdsMinor: 360000 }),
        mkLine('v20l6', '1002', 'credit', 6690000),
      ],
    }),
    mkVoucher(21, {
      voucherNumber: 'EX-2526-002',
      voucherType: 'payment',
      date: '2025-07-15',
      fyLabel: 'FY 2025-26',
      narration: 'Term loan interest & bank processing charges Q1',
      ruleApplied: 'Finance cost recognition against HDFC Bank',
      lines: [
        mkLine('v21l1', '5008', 'debit', 2400000),
        mkLine('v21l2', '5009', 'debit', 120000),
        mkLine('v21l3', '1002', 'credit', 2520000),
      ],
    }),
    mkVoucher(22, {
      voucherNumber: 'DP-2526-Q1',
      voucherType: 'depreciation',
      date: '2025-06-30',
      fyLabel: 'FY 2025-26',
      narration: 'Q1 FY 2025-26 depreciation provision (Companies Act SLM)',
      ruleApplied: 'SLM depreciation schedule posted to Accumulated Depreciation',
      lines: [
        mkLine('v22l1', '5007', 'debit', 2650000),
        mkLine('v22l2', '1590', 'credit', 2650000),
      ],
    }),
    mkVoucher(23, {
      voucherNumber: 'RC-2526-003',
      voucherType: 'receipt',
      date: '2025-07-20',
      fyLabel: 'FY 2025-26',
      narration: 'Interest income received on fixed deposit sweep',
      ruleApplied: 'Other income credit on bank receipt',
      lines: [
        mkLine('v23l1', '1002', 'debit', 420000),
        mkLine('v23l2', '3101', 'credit', 420000),
      ],
    }),
    // Pending maker-checker approval item so user sees workflow immediately
    mkVoucher(24, {
      voucherNumber: 'EX-2526-003',
      voucherType: 'journal',
      date: '2025-07-24',
      fyLabel: 'FY 2025-26',
      partyName: 'Mehta & Associates CA',
      invoiceNumber: 'MA/25-26/041',
      status: 'pending_approval',
      aiConfidence: 91,
      warnings: ['Material transaction above ₹50,000 threshold — manager approval required.'],
      narration: 'Statutory audit & tax advisory retainer (pending TDS u/s 194J confirmation)',
      ruleApplied: 'Professional fee accrual with 10% TDS u/s 194J',
      lines: [
        mkLine('v24l1', '5006', 'debit', 7500000),
        mkLine('v24l2', '2215', 'credit', 750000, { tdsSection: '194J', tdsMinor: 750000 }),
        mkLine('v24l3', '2203', 'credit', 6750000),
      ],
    }),
  ];

  const fixedAssets: FixedAssetRecord[] = [
    {
      id: `${companyId}_fa_1`,
      companyId,
      ownerUid,
      assetCode: 'FA-PM-001',
      name: 'CNC Turning Center — Mazak QT200',
      category: 'machinery',
      purchaseDate: '2023-06-15',
      capitalizationDate: '2023-06-20',
      supplierName: 'Yamazaki Mazak India',
      invoiceNumber: 'YMI/23-24/204',
      costMinor: 450000000,
      residualValueMinor: 22500000,
      usefulLifeYears: 15,
      companiesActMethod: 'SLM',
      incomeTaxBlockRate: 15,
      department: 'Production',
      location: 'Bay A, Plant 1',
      status: 'active',
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${companyId}_fa_2`,
      companyId,
      ownerUid,
      assetCode: 'FA-PM-002',
      name: '5-Axis Vertical Machining Center VMC-850',
      category: 'machinery',
      purchaseDate: '2025-05-22',
      capitalizationDate: '2025-05-22',
      voucherId: `${companyId}_v_18`,
      supplierName: 'Ace Micromatic Group',
      invoiceNumber: 'AMG/25-26/772',
      costMinor: 15000000,
      residualValueMinor: 750000,
      usefulLifeYears: 15,
      companiesActMethod: 'WDV',
      incomeTaxBlockRate: 15,
      department: 'Production',
      location: 'Bay B, Plant 1',
      status: 'active',
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${companyId}_fa_3`,
      companyId,
      ownerUid,
      assetCode: 'FA-IT-001',
      name: 'CAD/CAM Engineering Workstations (6 units)',
      category: 'computers',
      purchaseDate: '2024-05-10',
      capitalizationDate: '2024-05-12',
      supplierName: 'Dell Technologies India',
      invoiceNumber: 'DELL/24-25/918',
      costMinor: 80000000,
      residualValueMinor: 4000000,
      usefulLifeYears: 3,
      companiesActMethod: 'WDV',
      incomeTaxBlockRate: 40,
      department: 'Design',
      location: 'HQ Floor 2',
      status: 'active',
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${companyId}_fa_4`,
      companyId,
      ownerUid,
      assetCode: 'FA-VH-001',
      name: 'Tata Ultra Delivery Truck',
      category: 'vehicles',
      purchaseDate: '2023-11-01',
      capitalizationDate: '2023-11-05',
      supplierName: 'Tata Motors Commercial',
      invoiceNumber: 'TM/23-24/552',
      costMinor: 120000000,
      residualValueMinor: 6000000,
      usefulLifeYears: 8,
      companiesActMethod: 'SLM',
      incomeTaxBlockRate: 15,
      department: 'Logistics',
      location: 'Dispatch Yard',
      status: 'active',
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const bankStatements: BankStatementRecord[] = [
    {
      id: `${companyId}_bs_1`,
      companyId,
      ownerUid,
      bankLedgerId: `${companyId}_led_1002`,
      bankLedgerName: 'HDFC Bank Current A/c',
      fileName: 'HDFC_Stmt_Q1_FY2526_Sample.csv',
      periodStart: '2025-04-01',
      periodEnd: '2025-07-31',
      openingBalanceMinor: 185000000,
      closingBalanceMinor: 173255000,
      lines: [
        { id: 'bsl_1', date: '2025-05-05', description: 'NEFT CR BHARAT FORGE COMP', reference: 'NEFT5051', debitMinor: 0, creditMinor: 37760000, matchStatus: 'unmatched' },
        { id: 'bsl_2', date: '2025-05-09', description: 'RTGS DR KALYANI STEELS', reference: 'RTGS5092', debitMinor: 30680000, creditMinor: 0, matchStatus: 'unmatched' },
        { id: 'bsl_3', date: '2025-05-22', description: 'RTGS DR ACE MICROMATIC', reference: 'RTGS5229', debitMinor: 17700000, creditMinor: 0, matchStatus: 'unmatched' },
        { id: 'bsl_4', date: '2025-06-14', description: 'RTGS CR ASHOK LEYLAND IND', reference: 'RTGS6140', debitMinor: 0, creditMinor: 30000000, matchStatus: 'unmatched' },
        { id: 'bsl_5', date: '2025-06-30', description: 'CMS PAYROLL BATCH Q1', reference: 'CMS6301', debitMinor: 22200000, creditMinor: 0, matchStatus: 'unmatched' },
        { id: 'bsl_6', date: '2025-07-02', description: 'NEFT DR CHAKAN IND ESTATES', reference: 'NEFT7028', debitMinor: 6690000, creditMinor: 0, matchStatus: 'unmatched' },
        { id: 'bsl_7', date: '2025-07-15', description: 'HDFC TERM LOAN INT DEBIT', reference: 'LNINT715', debitMinor: 2520000, creditMinor: 0, matchStatus: 'unmatched' },
        { id: 'bsl_8', date: '2025-07-20', description: 'SWEEP FD INTEREST CR', reference: 'INT720', debitMinor: 0, creditMinor: 420000, matchStatus: 'unmatched' },
        { id: 'bsl_9', date: '2025-07-28', description: 'HDFC SMS & FOLIO CHARGES', reference: 'CHG728', debitMinor: 135000, creditMinor: 0, matchStatus: 'unmatched', categoryHint: 'bank_charge' },
      ],
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const budgets: BudgetLine[] = [
    { id: `${companyId}_b_rev`, companyId, ownerUid, fyLabel: 'FY 2025-26', group: 'income_revenue', label: 'Operating Revenue Target', annualBudgetMinor: 120000000, isSample: true, createdAt: now, updatedAt: now },
    { id: `${companyId}_b_cog`, companyId, ownerUid, fyLabel: 'FY 2025-26', group: 'expense_direct', label: 'Direct Materials & Wages Budget', annualBudgetMinor: 62000000, isSample: true, createdAt: now, updatedAt: now },
    { id: `${companyId}_b_opx`, companyId, ownerUid, fyLabel: 'FY 2025-26', group: 'expense_indirect', label: 'Operating Expenses Budget', annualBudgetMinor: 30000000, isSample: true, createdAt: now, updatedAt: now },
  ];

  const inventoryItems: InventoryItem[] = [
    {
      id: `${companyId}_inv_1`,
      companyId,
      ownerUid,
      sku: 'RM-EN24-ROD',
      barcode: '8901234500012',
      name: 'EN24 Forged Alloy Steel Rods',
      category: 'Raw Material',
      warehouse: 'Pune Plant 1 — Bay A',
      unit: 'KG',
      hsnSac: '7228',
      gstRate: 18,
      valuationMethod: 'FIFO',
      openingQty: 5000,
      openingUnitCostMinor: 18000, // ₹180/kg
      sellingPriceMinor: 24500,
      reorderLevel: 1200,
      batchNumber: 'EN24-B2501',
      active: true,
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${companyId}_inv_2`,
      companyId,
      ownerUid,
      sku: 'RM-AL6061-BLK',
      barcode: '8901234500029',
      name: 'Aluminum 6061-T6 Machined Blocks',
      category: 'Raw Material',
      warehouse: 'Pune Plant 1 — Bay B',
      unit: 'KG',
      hsnSac: '7604',
      gstRate: 18,
      valuationMethod: 'WAC',
      openingQty: 2200,
      openingUnitCostMinor: 32000, // ₹320/kg
      sellingPriceMinor: 42500,
      reorderLevel: 600,
      batchNumber: 'AL61-2504',
      active: true,
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${companyId}_inv_3`,
      companyId,
      ownerUid,
      sku: 'FG-HYD-MANI',
      barcode: '8901234500036',
      name: 'Hydraulic Manifold Block Assembly',
      category: 'Finished Goods',
      warehouse: 'Finished Goods Store',
      unit: 'PCS',
      hsnSac: '8412',
      gstRate: 18,
      valuationMethod: 'FIFO',
      openingQty: 40,
      openingUnitCostMinor: 490000, // ₹4,900/pcs
      sellingPriceMinor: 760000,
      reorderLevel: 15,
      batchNumber: 'FG-2505-M',
      active: true,
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const stockMovements: StockMovement[] = [
    {
      id: `${companyId}_sm_1`,
      companyId,
      ownerUid,
      itemId: `${companyId}_inv_1`,
      sku: 'RM-EN24-ROD',
      itemName: 'EN24 Forged Alloy Steel Rods',
      date: '2025-04-06',
      fyLabel: 'FY 2025-26',
      movementType: 'in_purchase',
      quantity: 1400,
      unitCostMinor: 18571,
      warehouse: 'Pune Plant 1 — Bay A',
      referenceNumber: 'KSS/25-26/114',
      partyName: 'Kalyani Specialty Steels',
      notes: 'Linked to Purchase Voucher PU-2526-001',
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${companyId}_sm_2`,
      companyId,
      ownerUid,
      itemId: `${companyId}_inv_2`,
      sku: 'RM-AL6061-BLK',
      itemName: 'Aluminum 6061-T6 Machined Blocks',
      date: '2025-06-10',
      fyLabel: 'FY 2025-26',
      movementType: 'in_purchase',
      quantity: 550,
      unitCostMinor: 32727,
      warehouse: 'Pune Plant 1 — Bay B',
      referenceNumber: 'HPA/25-26/402',
      partyName: 'Hindalco Precision Alloys',
      notes: 'Linked to Purchase Voucher PU-2526-002',
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${companyId}_sm_3`,
      companyId,
      ownerUid,
      itemId: `${companyId}_inv_3`,
      sku: 'FG-HYD-MANI',
      itemName: 'Hydraulic Manifold Block Assembly',
      date: '2025-05-18',
      fyLabel: 'FY 2025-26',
      movementType: 'out_sale',
      quantity: 30,
      unitCostMinor: 490000,
      warehouse: 'Finished Goods Store',
      referenceNumber: 'BPE/25-26/002',
      partyName: 'Ashok Leyland Industrial',
      notes: 'Dispatch against Sales Invoice SL-2526-002',
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const parties: PartyRecord[] = [
    {
      id: `${companyId}_pty_c1`,
      companyId,
      ownerUid,
      partyType: 'customer',
      name: 'Bharat Forge Components',
      gstin: '27AAACB4128Q1Z4',
      stateName: 'Maharashtra',
      email: 'ap@bharatforge-sample.example',
      phone: '+91-20-67042500',
      creditLimitMinor: 100000000,
      paymentTermsDays: 30,
      openingBalanceMinor: 0,
      openingBalanceSide: 'debit',
      active: true,
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${companyId}_pty_c2`,
      companyId,
      ownerUid,
      partyType: 'customer',
      name: 'Ashok Leyland Industrial',
      gstin: '33AAACA4651L1Z9',
      stateName: 'Tamil Nadu',
      email: 'vendors@ashokleyland-sample.example',
      phone: '+91-44-22206000',
      creditLimitMinor: 150000000,
      paymentTermsDays: 30,
      openingBalanceMinor: 0,
      openingBalanceSide: 'debit',
      active: true,
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${companyId}_pty_c3`,
      companyId,
      ownerUid,
      partyType: 'customer',
      name: 'Kirloskar Pneumatic Co.',
      gstin: '27AAACK7342E1Z1',
      stateName: 'Maharashtra',
      email: 'finance@kirloskar-sample.example',
      phone: '+91-20-26870133',
      creditLimitMinor: 80000000,
      paymentTermsDays: 30,
      openingBalanceMinor: 0,
      openingBalanceSide: 'debit',
      active: true,
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${companyId}_pty_s1`,
      companyId,
      ownerUid,
      partyType: 'supplier',
      name: 'Kalyani Specialty Steels',
      gstin: '27AAACK9981B1Z2',
      stateName: 'Maharashtra',
      email: 'ar@kalyani-sample.example',
      phone: '+91-20-26871500',
      creditLimitMinor: 60000000,
      paymentTermsDays: 30,
      openingBalanceMinor: 0,
      openingBalanceSide: 'credit',
      active: true,
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${companyId}_pty_s2`,
      companyId,
      ownerUid,
      partyType: 'supplier',
      name: 'Hindalco Precision Alloys',
      gstin: '24AAACH1729M1Z5',
      stateName: 'Gujarat',
      email: 'sales@hindalco-sample.example',
      phone: '+91-22-66917000',
      creditLimitMinor: 75000000,
      paymentTermsDays: 30,
      openingBalanceMinor: 0,
      openingBalanceSide: 'credit',
      active: true,
      isSample: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  return {
    company,
    financialYears,
    ledgers,
    vouchers,
    fixedAssets,
    bankStatements,
    budgets,
    inventoryItems,
    stockMovements,
    parties,
  };
}
