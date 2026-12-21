import {
  ACCOUNT_GROUP_META,
  CURRENCY_META,
  getFinancialYearBounds,
  getFinancialYearForDate,
  type BankStatementLine,
  type BudgetLine,
  type FixedAssetRecord,
  type InventoryItem,
  type LedgerAccount,
  type NormalBalance,
  type PartyRecord,
  type StockMovement,
  type SupportedCurrency,
  type VoucherLine,
  type VoucherRecord,
} from './accountingCatalog';

// --- Decimal-safe integer minor-unit (paise / cents) helpers ---

export function toMinor(value: number | string): number {
  const cleaned = typeof value === 'string' ? value.replace(/[,\s₹$€£]/g, '') : value;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromMinor(minor: number): number {
  return Math.round(minor) / 100;
}

export function formatMoney(
  minor: number,
  currency: SupportedCurrency = 'INR',
  options?: { compact?: boolean; showSign?: boolean }
): string {
  const meta = CURRENCY_META[currency] || CURRENCY_META.INR;
  const absMinor = Math.abs(Math.round(minor));
  const value = absMinor / 100;
  const sign = minor < 0 ? '-' : options?.showSign && minor > 0 ? '+' : '';

  if (options?.compact) {
    if (currency === 'INR') {
      if (absMinor >= 1000000000) return `${sign}${meta.symbol}${(value / 10000000).toFixed(2)} Cr`;
      if (absMinor >= 10000000) return `${sign}${meta.symbol}${(value / 100000).toFixed(2)} L`;
      if (absMinor >= 100000) return `${sign}${meta.symbol}${(value / 1000).toFixed(1)} K`;
    } else {
      if (absMinor >= 100000000000) return `${sign}${meta.symbol}${(value / 1e9).toFixed(2)}B`;
      if (absMinor >= 100000000) return `${sign}${meta.symbol}${(value / 1e6).toFixed(2)}M`;
      if (absMinor >= 100000) return `${sign}${meta.symbol}${(value / 1e3).toFixed(1)}K`;
    }
  }

  return `${sign}${meta.symbol}${value.toLocaleString(meta.locale, {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  })}`;
}

export function calculateGstSplitMinor(
  taxableValueMinor: number,
  gstRatePercent: number,
  isInterState: boolean
): { cgstMinor: number; sgstMinor: number; igstMinor: number; totalTaxMinor: number; totalMinor: number } {
  const totalTaxMinor = Math.round((Math.round(taxableValueMinor) * gstRatePercent) / 100);
  if (isInterState) {
    return {
      cgstMinor: 0,
      sgstMinor: 0,
      igstMinor: totalTaxMinor,
      totalTaxMinor,
      totalMinor: Math.round(taxableValueMinor) + totalTaxMinor,
    };
  }
  const cgstMinor = Math.floor(totalTaxMinor / 2);
  const sgstMinor = totalTaxMinor - cgstMinor;
  return {
    cgstMinor,
    sgstMinor,
    igstMinor: 0,
    totalTaxMinor,
    totalMinor: Math.round(taxableValueMinor) + totalTaxMinor,
  };
}

// --- Voucher validation ---

export interface VoucherValidationResult {
  valid: boolean;
  totalDebitMinor: number;
  totalCreditMinor: number;
  differenceMinor: number;
  errors: string[];
  warnings: string[];
}

export function validateVoucherBalance(
  voucher: Pick<VoucherRecord, 'date' | 'lines' | 'fyLabel' | 'gstTreatment' | 'gstin' | 'invoiceNumber' | 'attachments'>,
  ledgers: LedgerAccount[],
  options?: { lockedFyLabels?: Set<string>; fyStartMonth?: number; materialityThresholdMinor?: number }
): VoucherValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const ledgerIds = new Set(ledgers.map((l) => l.id));

  if (!voucher.date || !/^\d{4}-\d{2}-\d{2}$/.test(voucher.date)) {
    errors.push('Voucher date must be a valid YYYY-MM-DD date.');
  } else {
    const computedFy = getFinancialYearForDate(voucher.date, options?.fyStartMonth ?? 4);
    if (voucher.fyLabel && voucher.fyLabel !== computedFy) {
      errors.push(`Voucher date ${voucher.date} falls in ${computedFy}, not ${voucher.fyLabel}.`);
    }
    if (options?.lockedFyLabels?.has(computedFy)) {
      errors.push(`Financial year ${computedFy} is locked. Unlock it with authorization before posting.`);
    }
  }

  if (!voucher.lines || voucher.lines.length < 2) {
    errors.push('Double-entry voucher requires at least two lines (debit and credit).');
  }

  let totalDebitMinor = 0;
  let totalCreditMinor = 0;

  for (const line of voucher.lines || []) {
    if (!Number.isInteger(line.amountMinor) || line.amountMinor <= 0) {
      errors.push(`Line for "${line.ledgerName || line.ledgerId}" must have a positive integer amount.`);
    }
    if (ledgers.length > 0 && !ledgerIds.has(line.ledgerId)) {
      errors.push(`Unknown ledger account referenced: "${line.ledgerName || line.ledgerId}".`);
    }
    if (line.side === 'debit') totalDebitMinor += Math.round(line.amountMinor || 0);
    else if (line.side === 'credit') totalCreditMinor += Math.round(line.amountMinor || 0);
    else errors.push(`Invalid debit/credit side on line "${line.ledgerName}".`);
  }

  const differenceMinor = totalDebitMinor - totalCreditMinor;
  if (differenceMinor !== 0) {
    errors.push(`Unbalanced voucher: Debit minus Credit difference is ${fromMinor(differenceMinor).toFixed(2)}.`);
  }

  if (
    (voucher.gstTreatment === 'intra_state_gst' || voucher.gstTreatment === 'inter_state_igst') &&
    !voucher.gstin
  ) {
    warnings.push('GST treatment selected without supplier/customer GSTIN.');
  }

  const threshold = options?.materialityThresholdMinor ?? 5000000;
  if (totalDebitMinor >= threshold && (!voucher.attachments || voucher.attachments.length === 0)) {
    warnings.push('Material transaction has no supporting document attached.');
  }

  return {
    valid: errors.length === 0,
    totalDebitMinor,
    totalCreditMinor,
    differenceMinor,
    errors,
    warnings,
  };
}

// --- Ledger balances & statements ---

export interface LedgerBalanceRow {
  ledgerId: string;
  code: string;
  name: string;
  group: LedgerAccount['group'];
  subGroup: string;
  normalBalance: NormalBalance;
  openingDebitMinor: number;
  openingCreditMinor: number;
  periodDebitMinor: number;
  periodCreditMinor: number;
  closingDebitMinor: number;
  closingCreditMinor: number;
  closingSignedMinor: number; // Positive = in normal balance direction
  transactionCount: number;
}

export interface LedgerStatementEntry {
  voucherId: string;
  voucherNumber: string;
  voucherType: VoucherRecord['voucherType'];
  date: string;
  narration: string;
  partyName?: string;
  invoiceNumber?: string;
  debitMinor: number;
  creditMinor: number;
  runningBalanceMinor: number;
  runningBalanceSide: NormalBalance;
}

function netToSide(netDebitMinusCredit: number): { debitMinor: number; creditMinor: number } {
  if (netDebitMinusCredit >= 0) {
    return { debitMinor: netDebitMinusCredit, creditMinor: 0 };
  }
  return { debitMinor: 0, creditMinor: Math.abs(netDebitMinusCredit) };
}

export function isPostedVoucher(v: VoucherRecord): boolean {
  return v.status === 'posted' || v.status === 'reversed';
}

export function computeLedgerBalances(
  ledgers: LedgerAccount[],
  vouchers: VoucherRecord[],
  options?: { fyLabel?: string; fromDate?: string; toDate?: string }
): LedgerBalanceRow[] {
  const activeVouchers = vouchers.filter((v) => isPostedVoucher(v));
  const balances = new Map<
    string,
    {
      openNet: number; // Dr - Cr
      periodDr: number;
      periodCr: number;
      txCount: number;
    }
  >();

  for (const l of ledgers) {
    const openNet =
      l.openingBalanceSide === 'debit'
        ? Math.round(l.openingBalanceMinor || 0)
        : -Math.round(l.openingBalanceMinor || 0);
    balances.set(l.id, { openNet, periodDr: 0, periodCr: 0, txCount: 0 });
  }

  for (const v of activeVouchers) {
    const matchesFy = !options?.fyLabel || v.fyLabel === options.fyLabel;
    const isBeforeFrom = Boolean(options?.fromDate && v.date < options.fromDate);
    const isAfterTo = Boolean(options?.toDate && v.date > options.toDate);

    if (options?.fromDate && isBeforeFrom && matchesFy) {
      for (const line of v.lines) {
        const b = balances.get(line.ledgerId);
        if (!b) continue;
        b.openNet += line.side === 'debit' ? line.amountMinor : -line.amountMinor;
      }
      continue;
    }

    if (!matchesFy || isAfterTo) continue;

    for (const line of v.lines) {
      const b = balances.get(line.ledgerId);
      if (!b) continue;
      if (line.side === 'debit') b.periodDr += line.amountMinor;
      else b.periodCr += line.amountMinor;
      b.txCount += 1;
    }
  }

  return ledgers
    .map((l) => {
      const b = balances.get(l.id)!;
      const openSides = netToSide(b.openNet);
      const closingNet = b.openNet + b.periodDr - b.periodCr;
      const closeSides = netToSide(closingNet);
      const closingSignedMinor = l.normalBalance === 'debit' ? closingNet : -closingNet;
      return {
        ledgerId: l.id,
        code: l.code,
        name: l.name,
        group: l.group,
        subGroup: l.subGroup,
        normalBalance: l.normalBalance,
        openingDebitMinor: openSides.debitMinor,
        openingCreditMinor: openSides.creditMinor,
        periodDebitMinor: b.periodDr,
        periodCreditMinor: b.periodCr,
        closingDebitMinor: closeSides.debitMinor,
        closingCreditMinor: closeSides.creditMinor,
        closingSignedMinor,
        transactionCount: b.txCount,
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
}

export function getLedgerStatement(
  ledger: LedgerAccount,
  vouchers: VoucherRecord[],
  options?: { fyLabel?: string; fromDate?: string; toDate?: string }
): { openingDebitMinor: number; openingCreditMinor: number; entries: LedgerStatementEntry[]; closingDebitMinor: number; closingCreditMinor: number } {
  let runningNet =
    ledger.openingBalanceSide === 'debit'
      ? Math.round(ledger.openingBalanceMinor || 0)
      : -Math.round(ledger.openingBalanceMinor || 0);

  const sorted = vouchers
    .filter((v) => isPostedVoucher(v))
    .filter((v) => !options?.fyLabel || v.fyLabel === options.fyLabel)
    .sort((a, b) => a.date.localeCompare(b.date) || a.voucherNumber.localeCompare(b.voucherNumber));

  const entries: LedgerStatementEntry[] = [];
  let openingNet = runningNet;
  let passedStart = false;

  for (const v of sorted) {
    if (options?.toDate && v.date > options.toDate) continue;
    const matchingLines = v.lines.filter((l) => l.ledgerId === ledger.id);
    if (matchingLines.length === 0) continue;

    if (options?.fromDate && v.date < options.fromDate) {
      for (const line of matchingLines) {
        runningNet += line.side === 'debit' ? line.amountMinor : -line.amountMinor;
        openingNet = runningNet;
      }
      continue;
    }

    if (!passedStart) {
      passedStart = true;
    }

    let debitMinor = 0;
    let creditMinor = 0;
    for (const line of matchingLines) {
      if (line.side === 'debit') debitMinor += line.amountMinor;
      else creditMinor += line.amountMinor;
    }
    runningNet += debitMinor - creditMinor;
    entries.push({
      voucherId: v.id,
      voucherNumber: v.voucherNumber,
      voucherType: v.voucherType,
      date: v.date,
      narration: v.narration,
      partyName: v.partyName,
      invoiceNumber: v.invoiceNumber,
      debitMinor,
      creditMinor,
      runningBalanceMinor: Math.abs(runningNet),
      runningBalanceSide: runningNet >= 0 ? 'debit' : 'credit',
    });
  }

  const openSides = netToSide(openingNet);
  const closeSides = netToSide(runningNet);
  return {
    openingDebitMinor: openSides.debitMinor,
    openingCreditMinor: openSides.creditMinor,
    entries,
    closingDebitMinor: closeSides.debitMinor,
    closingCreditMinor: closeSides.creditMinor,
  };
}

// --- Trial Balance ---

export interface TrialBalanceReport {
  rows: LedgerBalanceRow[];
  openingDebitTotalMinor: number;
  openingCreditTotalMinor: number;
  periodDebitTotalMinor: number;
  periodCreditTotalMinor: number;
  closingDebitTotalMinor: number;
  closingCreditTotalMinor: number;
  openingDifferenceMinor: number;
  periodDifferenceMinor: number;
  closingDifferenceMinor: number;
  balanced: boolean;
  unbalancedVoucherIds: string[];
}

export function computeTrialBalance(
  ledgers: LedgerAccount[],
  vouchers: VoucherRecord[],
  options?: { fyLabel?: string; fromDate?: string; toDate?: string }
): TrialBalanceReport {
  const rows = computeLedgerBalances(ledgers, vouchers, options);
  const openingDebitTotalMinor = rows.reduce((s, r) => s + r.openingDebitMinor, 0);
  const openingCreditTotalMinor = rows.reduce((s, r) => s + r.openingCreditMinor, 0);
  const periodDebitTotalMinor = rows.reduce((s, r) => s + r.periodDebitMinor, 0);
  const periodCreditTotalMinor = rows.reduce((s, r) => s + r.periodCreditMinor, 0);
  const closingDebitTotalMinor = rows.reduce((s, r) => s + r.closingDebitMinor, 0);
  const closingCreditTotalMinor = rows.reduce((s, r) => s + r.closingCreditMinor, 0);

  const unbalancedVoucherIds = vouchers
    .filter((v) => isPostedVoucher(v))
    .filter((v) => {
      const dr = v.lines.filter((l) => l.side === 'debit').reduce((s, l) => s + l.amountMinor, 0);
      const cr = v.lines.filter((l) => l.side === 'credit').reduce((s, l) => s + l.amountMinor, 0);
      return dr !== cr;
    })
    .map((v) => v.id);

  const closingDifferenceMinor = closingDebitTotalMinor - closingCreditTotalMinor;
  const openingDifferenceMinor = openingDebitTotalMinor - openingCreditTotalMinor;
  const periodDifferenceMinor = periodDebitTotalMinor - periodCreditTotalMinor;

  return {
    rows,
    openingDebitTotalMinor,
    openingCreditTotalMinor,
    periodDebitTotalMinor,
    periodCreditTotalMinor,
    closingDebitTotalMinor,
    closingCreditTotalMinor,
    openingDifferenceMinor,
    periodDifferenceMinor,
    closingDifferenceMinor,
    balanced: closingDifferenceMinor === 0 && unbalancedVoucherIds.length === 0,
    unbalancedVoucherIds,
  };
}

// --- Trading Account & Profit & Loss ---

export interface StatementLineItem {
  code: string;
  label: string;
  subGroup: string;
  amountMinor: number;
  budgetMinor?: number;
  varianceMinor?: number;
}

export interface TradingAndPnLReport {
  fyLabel: string;
  revenueGrossMinor: number;
  salesReturnsMinor: number;
  revenueNetMinor: number;
  openingStockMinor: number;
  purchasesNetMinor: number;
  directExpensesMinor: number;
  closingStockMinor: number;
  cogsMinor: number;
  grossProfitMinor: number;
  grossMarginPct: number;
  otherIncomeMinor: number;
  operatingExpenseItems: StatementLineItem[];
  employeeExpenseMinor: number;
  rentExpenseMinor: number;
  utilityExpenseMinor: number;
  marketingExpenseMinor: number;
  adminExpenseMinor: number;
  depreciationMinor: number;
  financeCostMinor: number;
  otherIndirectExpenseMinor: number;
  totalIndirectExpensesMinor: number;
  ebitdaMinor: number;
  pbtMinor: number;
  taxExpenseMinor: number;
  patMinor: number;
  netMarginPct: number;
  revenueItems: StatementLineItem[];
  directExpenseItems: StatementLineItem[];
  otherIncomeItems: StatementLineItem[];
  monthlySeries: Array<{ month: string; revenueMinor: number; expenseMinor: number; profitMinor: number }>;
  budgetComparison: Array<{ label: string; group: string; actualMinor: number; budgetMinor: number; varianceMinor: number }>;
}

export function computeTradingAndPnL(
  ledgers: LedgerAccount[],
  vouchers: VoucherRecord[],
  fyLabel: string,
  options?: { fromDate?: string; toDate?: string; budgets?: BudgetLine[]; closingStockOverrideMinor?: number }
): TradingAndPnLReport {
  const periodVouchers = vouchers
    .filter((v) => isPostedVoucher(v) && v.fyLabel === fyLabel)
    .filter((v) => (!options?.fromDate || v.date >= options.fromDate) && (!options?.toDate || v.date <= options.toDate));

  const movementByLedger = new Map<string, { dr: number; cr: number }>();
  for (const v of periodVouchers) {
    for (const line of v.lines) {
      const m = movementByLedger.get(line.ledgerId) || { dr: 0, cr: 0 };
      if (line.side === 'debit') m.dr += line.amountMinor;
      else m.cr += line.amountMinor;
      movementByLedger.set(line.ledgerId, m);
    }
  }

  let revenueGrossMinor = 0;
  let salesReturnsMinor = 0;
  let purchasesNetMinor = 0;
  let directExpensesMinor = 0;
  let otherIncomeMinor = 0;
  let totalIndirectExpensesMinor = 0;
  let taxExpenseMinor = 0;

  let employeeExpenseMinor = 0;
  let rentExpenseMinor = 0;
  let utilityExpenseMinor = 0;
  let marketingExpenseMinor = 0;
  let adminExpenseMinor = 0;
  let depreciationMinor = 0;
  let financeCostMinor = 0;
  let otherIndirectExpenseMinor = 0;

  const revenueItems: StatementLineItem[] = [];
  const directExpenseItems: StatementLineItem[] = [];
  const otherIncomeItems: StatementLineItem[] = [];
  const operatingExpenseItems: StatementLineItem[] = [];

  for (const l of ledgers) {
    const m = movementByLedger.get(l.id) || { dr: 0, cr: 0 };
    if (l.group === 'income_revenue') {
      const creditNet = m.cr - m.dr;
      if (l.subGroup.toLowerCase().includes('return') || l.normalBalance === 'debit') {
        const ret = m.dr - m.cr;
        salesReturnsMinor += ret;
        if (ret !== 0) revenueItems.push({ code: l.code, label: l.name, subGroup: l.subGroup, amountMinor: -ret });
      } else {
        revenueGrossMinor += creditNet;
        if (creditNet !== 0) revenueItems.push({ code: l.code, label: l.name, subGroup: l.subGroup, amountMinor: creditNet });
      }
    } else if (l.group === 'income_other') {
      const amt = m.cr - m.dr;
      otherIncomeMinor += amt;
      if (amt !== 0) otherIncomeItems.push({ code: l.code, label: l.name, subGroup: l.subGroup, amountMinor: amt });
    } else if (l.group === 'expense_direct') {
      const amt = m.dr - m.cr;
      if (l.subGroup.toLowerCase().includes('purchase')) purchasesNetMinor += amt;
      else directExpensesMinor += amt;
      if (amt !== 0) directExpenseItems.push({ code: l.code, label: l.name, subGroup: l.subGroup, amountMinor: amt });
    } else if (l.group === 'expense_indirect') {
      const amt = m.dr - m.cr;
      totalIndirectExpensesMinor += amt;
      if (amt !== 0) operatingExpenseItems.push({ code: l.code, label: l.name, subGroup: l.subGroup, amountMinor: amt });
      const key = `${l.subGroup} ${l.name}`.toLowerCase();
      if (key.includes('salar') || key.includes('employee')) employeeExpenseMinor += amt;
      else if (key.includes('rent')) rentExpenseMinor += amt;
      else if (key.includes('electric') || key.includes('utilit')) utilityExpenseMinor += amt;
      else if (key.includes('market') || key.includes('advert') || key.includes('selling')) marketingExpenseMinor += amt;
      else if (key.includes('deprec')) depreciationMinor += amt;
      else if (key.includes('interest') || key.includes('finance') || key.includes('bank charge')) financeCostMinor += amt;
      else if (key.includes('admin') || key.includes('software') || key.includes('legal') || key.includes('prof')) adminExpenseMinor += amt;
      else otherIndirectExpenseMinor += amt;
    } else if (l.group === 'expense_tax') {
      taxExpenseMinor += m.dr - m.cr;
    }
  }

  // Opening and closing stock values (simplified periodic view tied to Stock ledger balance)
  const stockLedgers = ledgers.filter((l) => l.subGroup.toLowerCase().includes('inventory') || l.code === '1102');
  const openingStockMinor = stockLedgers.reduce((s, l) => s + (l.openingBalanceSide === 'debit' ? l.openingBalanceMinor : -l.openingBalanceMinor), 0);
  const closingStockMinor =
    options?.closingStockOverrideMinor ??
    stockLedgers.reduce((s, l) => {
      const m = movementByLedger.get(l.id) || { dr: 0, cr: 0 };
      const open = l.openingBalanceSide === 'debit' ? l.openingBalanceMinor : -l.openingBalanceMinor;
      return s + open + m.dr - m.cr;
    }, 0);

  const revenueNetMinor = revenueGrossMinor - salesReturnsMinor;
  const cogsMinor = openingStockMinor + purchasesNetMinor + directExpensesMinor - closingStockMinor;
  const grossProfitMinor = revenueNetMinor - cogsMinor;
  const grossMarginPct = revenueNetMinor > 0 ? (grossProfitMinor / revenueNetMinor) * 100 : 0;

  const pbtMinor = grossProfitMinor + otherIncomeMinor - totalIndirectExpensesMinor;
  const ebitdaMinor = pbtMinor + financeCostMinor + depreciationMinor;
  const patMinor = pbtMinor - taxExpenseMinor;
  const netMarginPct = revenueNetMinor > 0 ? (patMinor / revenueNetMinor) * 100 : 0;

  // Monthly breakdown series
  const ledgerGroupById = new Map(ledgers.map((l) => [l.id, l.group]));
  const monthBuckets = new Map<string, { revenueMinor: number; expenseMinor: number }>();
  for (const v of periodVouchers) {
    const ym = v.date.slice(0, 7);
    const bucket = monthBuckets.get(ym) || { revenueMinor: 0, expenseMinor: 0 };
    for (const line of v.lines) {
      const g = ledgerGroupById.get(line.ledgerId);
      if (g === 'income_revenue' || g === 'income_other') {
        bucket.revenueMinor += line.side === 'credit' ? line.amountMinor : -line.amountMinor;
      } else if (g === 'expense_direct' || g === 'expense_indirect' || g === 'expense_tax') {
        bucket.expenseMinor += line.side === 'debit' ? line.amountMinor : -line.amountMinor;
      }
    }
    monthBuckets.set(ym, bucket);
  }
  const monthlySeries = Array.from(monthBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, d]) => ({
      month,
      revenueMinor: d.revenueMinor,
      expenseMinor: d.expenseMinor,
      profitMinor: d.revenueMinor - d.expenseMinor,
    }));

  // Budget vs Actual comparison
  const budgetComparison = (options?.budgets || [])
    .filter((b) => b.fyLabel === fyLabel)
    .map((b) => {
      let actualMinor = 0;
      if (b.group === 'income_revenue') actualMinor = revenueNetMinor;
      else if (b.group === 'expense_direct') actualMinor = purchasesNetMinor + directExpensesMinor;
      else if (b.group === 'expense_indirect') actualMinor = totalIndirectExpensesMinor;
      else if (b.group === 'income_other') actualMinor = otherIncomeMinor;
      return {
        label: b.label,
        group: ACCOUNT_GROUP_META[b.group]?.label || b.group,
        actualMinor,
        budgetMinor: b.annualBudgetMinor,
        varianceMinor: actualMinor - b.annualBudgetMinor,
      };
    });

  return {
    fyLabel,
    revenueGrossMinor,
    salesReturnsMinor,
    revenueNetMinor,
    openingStockMinor,
    purchasesNetMinor,
    directExpensesMinor,
    closingStockMinor,
    cogsMinor,
    grossProfitMinor,
    grossMarginPct,
    otherIncomeMinor,
    operatingExpenseItems,
    employeeExpenseMinor,
    rentExpenseMinor,
    utilityExpenseMinor,
    marketingExpenseMinor,
    adminExpenseMinor,
    depreciationMinor,
    financeCostMinor,
    otherIndirectExpenseMinor,
    totalIndirectExpensesMinor,
    ebitdaMinor,
    pbtMinor,
    taxExpenseMinor,
    patMinor,
    netMarginPct,
    revenueItems,
    directExpenseItems,
    otherIncomeItems,
    monthlySeries,
    budgetComparison,
  };
}

// --- Balance Sheet ---

export interface BalanceSheetReport {
  fyLabel: string;
  fixedAssetsGrossMinor: number;
  accumulatedDepreciationMinor: number;
  fixedAssetsNetBlockMinor: number;
  inventoryMinor: number;
  tradeReceivablesMinor: number;
  cashMinor: number;
  bankMinor: number;
  investmentsMinor: number;
  loansAndAdvancesMinor: number;
  otherCurrentAssetsMinor: number;
  totalCurrentAssetsMinor: number;
  totalAssetsMinor: number;
  shareCapitalMinor: number;
  reservesAndSurplusMinor: number;
  retainedEarningsMinor: number;
  currentYearProfitMinor: number;
  totalEquityMinor: number;
  longTermBorrowingsMinor: number;
  shortTermBorrowingsMinor: number;
  tradePayablesMinor: number;
  outstandingExpensesMinor: number;
  gstAndTdsLiabilitiesMinor: number;
  otherCurrentLiabilitiesMinor: number;
  totalCurrentLiabilitiesMinor: number;
  totalLiabilitiesMinor: number;
  totalEquityAndLiabilitiesMinor: number;
  differenceMinor: number;
  balanced: boolean;
  assetLines: StatementLineItem[];
  equityAndLiabilityLines: StatementLineItem[];
}

export function computeBalanceSheet(
  ledgers: LedgerAccount[],
  vouchers: VoucherRecord[],
  fyLabel: string,
  options?: { toDate?: string }
): BalanceSheetReport {
  // Include opening balances + all posted vouchers up to end of selected FY
  const rows = computeLedgerBalances(ledgers, vouchers, { fyLabel, toDate: options?.toDate });
  const pnl = computeTradingAndPnL(ledgers, vouchers, fyLabel, { toDate: options?.toDate });

  let fixedAssetsGrossMinor = 0;
  let accumulatedDepreciationMinor = 0;
  let inventoryMinor = 0;
  let tradeReceivablesMinor = 0;
  let cashMinor = 0;
  let bankMinor = 0;
  let investmentsMinor = 0;
  let loansAndAdvancesMinor = 0;
  let otherCurrentAssetsMinor = 0;

  let shareCapitalMinor = 0;
  let reservesAndSurplusMinor = 0;
  let retainedEarningsMinor = 0;
  let longTermBorrowingsMinor = 0;
  let shortTermBorrowingsMinor = 0;
  let tradePayablesMinor = 0;
  let outstandingExpensesMinor = 0;
  let gstAndTdsLiabilitiesMinor = 0;
  let otherCurrentLiabilitiesMinor = 0;

  const assetLines: StatementLineItem[] = [];
  const equityAndLiabilityLines: StatementLineItem[] = [];

  for (const r of rows) {
    const netDr = r.closingDebitMinor - r.closingCreditMinor;
    const netCr = r.closingCreditMinor - r.closingDebitMinor;
    const key = `${r.subGroup} ${r.name}`.toLowerCase();

    if (r.group === 'asset_fixed') {
      if (key.includes('accumulated depreciation')) {
        accumulatedDepreciationMinor += netCr;
        if (netCr !== 0) assetLines.push({ code: r.code, label: r.name, subGroup: 'Accumulated Depreciation', amountMinor: -netCr });
      } else {
        fixedAssetsGrossMinor += netDr;
        if (netDr !== 0) assetLines.push({ code: r.code, label: r.name, subGroup: 'Fixed Assets', amountMinor: netDr });
      }
    } else if (r.group === 'asset_cash_bank') {
      if (key.includes('cash')) cashMinor += netDr;
      else bankMinor += netDr;
      if (netDr !== 0) assetLines.push({ code: r.code, label: r.name, subGroup: 'Cash & Bank', amountMinor: netDr });
    } else if (r.group === 'asset_current') {
      if (key.includes('inventory') || key.includes('stock')) inventoryMinor += netDr;
      else if (key.includes('receivable') && !key.includes('gst') && !key.includes('cgst') && !key.includes('sgst') && !key.includes('igst') && !key.includes('tds')) tradeReceivablesMinor += netDr;
      else if (key.includes('investment')) investmentsMinor += netDr;
      else if (key.includes('loan') || key.includes('advance')) loansAndAdvancesMinor += netDr;
      else otherCurrentAssetsMinor += netDr;
      if (netDr !== 0) assetLines.push({ code: r.code, label: r.name, subGroup: r.subGroup, amountMinor: netDr });
    } else if (r.group === 'liability_equity') {
      if (key.includes('capital')) shareCapitalMinor += netCr;
      else if (key.includes('retained')) retainedEarningsMinor += netCr;
      else reservesAndSurplusMinor += netCr;
      if (netCr !== 0) equityAndLiabilityLines.push({ code: r.code, label: r.name, subGroup: 'Equity', amountMinor: netCr });
    } else if (r.group === 'liability_non_current') {
      longTermBorrowingsMinor += netCr;
      if (netCr !== 0) equityAndLiabilityLines.push({ code: r.code, label: r.name, subGroup: 'Non-Current Liabilities', amountMinor: netCr });
    } else if (r.group === 'liability_current') {
      if (key.includes('loan') || key.includes('borrowing') || key.includes('overdraft') || key.includes('/ cc')) shortTermBorrowingsMinor += netCr;
      else if (key.includes('payable') && (key.includes('trade') || key.includes('creditor'))) tradePayablesMinor += netCr;
      else if (key.includes('gst') || key.includes('tds') || key.includes('tax')) gstAndTdsLiabilitiesMinor += netCr;
      else if (key.includes('outstanding')) outstandingExpensesMinor += netCr;
      else otherCurrentLiabilitiesMinor += netCr;
      if (netCr !== 0) equityAndLiabilityLines.push({ code: r.code, label: r.name, subGroup: r.subGroup, amountMinor: netCr });
    }
  }

  // Carry net profit/loss into Equity & Liabilities side so BS balances automatically
  const currentYearProfitMinor = pnl.patMinor;
  if (currentYearProfitMinor !== 0) {
    equityAndLiabilityLines.push({
      code: 'PAT',
      label: `Current Period Profit / (Loss) — ${fyLabel}`,
      subGroup: 'Equity',
      amountMinor: currentYearProfitMinor,
    });
  }

  const fixedAssetsNetBlockMinor = fixedAssetsGrossMinor - accumulatedDepreciationMinor;
  const totalCurrentAssetsMinor =
    inventoryMinor +
    tradeReceivablesMinor +
    cashMinor +
    bankMinor +
    investmentsMinor +
    loansAndAdvancesMinor +
    otherCurrentAssetsMinor;
  const totalAssetsMinor = fixedAssetsNetBlockMinor + totalCurrentAssetsMinor;

  const totalEquityMinor =
    shareCapitalMinor + reservesAndSurplusMinor + retainedEarningsMinor + currentYearProfitMinor;
  const totalCurrentLiabilitiesMinor =
    shortTermBorrowingsMinor +
    tradePayablesMinor +
    outstandingExpensesMinor +
    gstAndTdsLiabilitiesMinor +
    otherCurrentLiabilitiesMinor;
  const totalLiabilitiesMinor = longTermBorrowingsMinor + totalCurrentLiabilitiesMinor;
  const totalEquityAndLiabilitiesMinor = totalEquityMinor + totalLiabilitiesMinor;
  const differenceMinor = totalAssetsMinor - totalEquityAndLiabilitiesMinor;

  return {
    fyLabel,
    fixedAssetsGrossMinor,
    accumulatedDepreciationMinor,
    fixedAssetsNetBlockMinor,
    inventoryMinor,
    tradeReceivablesMinor,
    cashMinor,
    bankMinor,
    investmentsMinor,
    loansAndAdvancesMinor,
    otherCurrentAssetsMinor,
    totalCurrentAssetsMinor,
    totalAssetsMinor,
    shareCapitalMinor,
    reservesAndSurplusMinor,
    retainedEarningsMinor,
    currentYearProfitMinor,
    totalEquityMinor,
    longTermBorrowingsMinor,
    shortTermBorrowingsMinor,
    tradePayablesMinor,
    outstandingExpensesMinor,
    gstAndTdsLiabilitiesMinor,
    otherCurrentLiabilitiesMinor,
    totalCurrentLiabilitiesMinor,
    totalLiabilitiesMinor,
    totalEquityAndLiabilitiesMinor,
    differenceMinor,
    balanced: differenceMinor === 0,
    assetLines,
    equityAndLiabilityLines,
  };
}

// --- Cash Flow Statement (Indirect Method) & Fund Flow ---

export interface CashFlowReport {
  fyLabel: string;
  openingCashAndBankMinor: number;
  closingCashAndBankMinor: number;
  netCashChangeMinor: number;
  operatingActivities: {
    pbtMinor: number;
    addDepreciationMinor: number;
    addFinanceCostMinor: number;
    workingCapitalChangesMinor: number;
    taxPaidMinor: number;
    netCashFromOperatingMinor: number;
  };
  investingActivities: {
    fixedAssetPurchasesMinor: number;
    netCashFromInvestingMinor: number;
  };
  financingActivities: {
    borrowingsChangeMinor: number;
    equityChangeMinor: number;
    interestPaidMinor: number;
    netCashFromFinancingMinor: number;
  };
  reconciled: boolean;
  reconciliationDiffMinor: number;
}

export function computeCashFlow(
  ledgers: LedgerAccount[],
  vouchers: VoucherRecord[],
  fyLabel: string
): CashFlowReport {
  const rows = computeLedgerBalances(ledgers, vouchers, { fyLabel });
  const pnl = computeTradingAndPnL(ledgers, vouchers, fyLabel);

  const openingCashAndBankMinor = rows
    .filter((r) => r.group === 'asset_cash_bank')
    .reduce((s, r) => s + r.openingDebitMinor - r.openingCreditMinor, 0);
  const closingCashAndBankMinor = rows
    .filter((r) => r.group === 'asset_cash_bank')
    .reduce((s, r) => s + r.closingDebitMinor - r.closingCreditMinor, 0);

  // Delta calculations using period movements (periodDr - periodCr for assets, periodCr - periodDr for liabilities)
  const workingCapitalChangesMinor = rows.reduce((sum, r) => {
    if (r.group === 'asset_current') {
      // Increase in current asset is cash outflow
      return sum - (r.periodDebitMinor - r.periodCreditMinor);
    }
    if (r.group === 'liability_current' && !r.subGroup.toLowerCase().includes('borrowing')) {
      // Increase in current liability is cash inflow
      return sum + (r.periodCreditMinor - r.periodDebitMinor);
    }
    return sum;
  }, 0);

  const addDepreciationMinor = pnl.depreciationMinor;
  const addFinanceCostMinor = pnl.financeCostMinor;
  const taxPaidMinor = -pnl.taxExpenseMinor;
  const netCashFromOperatingMinor =
    pnl.pbtMinor + addDepreciationMinor + addFinanceCostMinor + workingCapitalChangesMinor + taxPaidMinor;

  const fixedAssetPurchasesMinor = rows
    .filter((r) => r.group === 'asset_fixed' && !r.name.toLowerCase().includes('accumulated'))
    .reduce((s, r) => s - (r.periodDebitMinor - r.periodCreditMinor), 0);
  const netCashFromInvestingMinor = fixedAssetPurchasesMinor;

  const borrowingsChangeMinor = rows
    .filter(
      (r) =>
        r.group === 'liability_non_current' ||
        (r.group === 'liability_current' && r.subGroup.toLowerCase().includes('borrowing'))
    )
    .reduce((s, r) => s + (r.periodCreditMinor - r.periodDebitMinor), 0);
  const equityChangeMinor = rows
    .filter((r) => r.group === 'liability_equity')
    .reduce((s, r) => s + (r.periodCreditMinor - r.periodDebitMinor), 0);
  const interestPaidMinor = -pnl.financeCostMinor;
  const netCashFromFinancingMinor = borrowingsChangeMinor + equityChangeMinor + interestPaidMinor;

  const netCashChangeMinor =
    netCashFromOperatingMinor + netCashFromInvestingMinor + netCashFromFinancingMinor;
  const actualCashDelta = closingCashAndBankMinor - openingCashAndBankMinor;
  const reconciliationDiffMinor = actualCashDelta - netCashChangeMinor;

  return {
    fyLabel,
    openingCashAndBankMinor,
    closingCashAndBankMinor,
    netCashChangeMinor: actualCashDelta,
    operatingActivities: {
      pbtMinor: pnl.pbtMinor,
      addDepreciationMinor,
      addFinanceCostMinor,
      workingCapitalChangesMinor,
      taxPaidMinor,
      netCashFromOperatingMinor,
    },
    investingActivities: {
      fixedAssetPurchasesMinor,
      netCashFromInvestingMinor,
    },
    financingActivities: {
      borrowingsChangeMinor,
      equityChangeMinor,
      interestPaidMinor,
      netCashFromFinancingMinor,
    },
    reconciled: Math.abs(reconciliationDiffMinor) <= 100, // Within ₹1 rounding tolerance
    reconciliationDiffMinor,
  };
}

// --- Receivables & Payables Ageing ---

export interface AgeingBucketRow {
  partyName: string;
  invoiceCount: number;
  current0To30Minor: number;
  days31To60Minor: number;
  days61To90Minor: number;
  days90PlusMinor: number;
  totalMinor: number;
}

export function computeAgeing(
  vouchers: VoucherRecord[],
  type: 'receivables' | 'payables',
  asOfDateIso: string
): AgeingBucketRow[] {
  const asOfMs = new Date(`${asOfDateIso}T00:00:00Z`).getTime();
  const map = new Map<string, AgeingBucketRow>();
  const targetVoucherTypes = type === 'receivables' ? ['sales'] : ['purchase'];

  for (const v of vouchers) {
    if (!isPostedVoucher(v) || !targetVoucherTypes.includes(v.voucherType)) continue;
    const party = v.partyName || 'Walk-in / General';
    const refDate = v.dueDate || v.date;
    const ageDays = Math.max(0, Math.floor((asOfMs - new Date(`${refDate}T00:00:00Z`).getTime()) / 86400000));
    const amountMinor = v.totalDebitMinor;
    const row =
      map.get(party) || {
        partyName: party,
        invoiceCount: 0,
        current0To30Minor: 0,
        days31To60Minor: 0,
        days61To90Minor: 0,
        days90PlusMinor: 0,
        totalMinor: 0,
      };
    row.invoiceCount += 1;
    row.totalMinor += amountMinor;
    if (ageDays <= 30) row.current0To30Minor += amountMinor;
    else if (ageDays <= 60) row.days31To60Minor += amountMinor;
    else if (ageDays <= 90) row.days61To90Minor += amountMinor;
    else row.days90PlusMinor += amountMinor;
    map.set(party, row);
  }

  return Array.from(map.values()).sort((a, b) => b.totalMinor - a.totalMinor);
}

// --- Fixed Assets & Dual Depreciation Schedules (Companies Act vs Income Tax Act) ---

export interface DepreciationRow {
  assetId: string;
  assetCode: string;
  name: string;
  category: FixedAssetRecord['category'];
  costMinor: number;
  companiesActMethod: 'SLM' | 'WDV';
  usefulLifeYears: number;
  companiesActAnnualDepMinor: number;
  companiesActAccumulatedMinor: number;
  companiesActNetBookMinor: number;
  incomeTaxBlockRate: number;
  incomeTaxAnnualDepMinor: number;
  incomeTaxWdvMinor: number;
  timingDifferenceMinor: number;
  disposalGainLossMinor?: number;
}

export function computeDepreciationSchedule(
  assets: FixedAssetRecord[],
  fyLabel: string,
  fyStartMonth = 4
): DepreciationRow[] {
  const yearMatch = fyLabel.match(/(\d{4})/);
  const fyStartYear = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
  const { startDate, endDate } = getFinancialYearBounds(fyStartYear, fyStartMonth);
  const fyEndMs = new Date(`${endDate}T00:00:00Z`).getTime();
  const fyStartMs = new Date(`${startDate}T00:00:00Z`).getTime();

  return assets.map((a) => {
    const capMs = new Date(`${a.capitalizationDate}T00:00:00Z`).getTime();
    const depreciableBase = Math.max(0, a.costMinor - a.residualValueMinor);
    const life = Math.max(1, a.usefulLifeYears);

    // Pro-rata days in use up to end of FY
    const elapsedDays = Math.max(0, Math.floor((fyEndMs - capMs) / 86400000));
    const yearsElapsed = elapsedDays / 365.25;
    const daysInFy = capMs > fyEndMs ? 0 : Math.max(0, Math.floor((fyEndMs - Math.max(capMs, fyStartMs)) / 86400000));
    const fyFactor = Math.min(1, daysInFy / 365.25);

    // Companies Act depreciation (SLM or WDV)
    let companiesActAnnualDepMinor = 0;
    let companiesActAccumulatedMinor = 0;
    if (a.companiesActMethod === 'SLM') {
      const fullYearDep = Math.round(depreciableBase / life);
      companiesActAnnualDepMinor = Math.round(fullYearDep * fyFactor);
      companiesActAccumulatedMinor = Math.min(depreciableBase, Math.round(fullYearDep * yearsElapsed));
    } else {
      const residualRatio = a.costMinor > 0 ? Math.max(0.05, a.residualValueMinor / a.costMinor) : 0.05;
      const wdvRate = 1 - Math.pow(residualRatio, 1 / life);
      const priorYears = Math.max(0, yearsElapsed - fyFactor);
      const openingWdv = Math.round(a.costMinor * Math.pow(1 - wdvRate, priorYears));
      companiesActAnnualDepMinor = Math.min(
        Math.max(0, openingWdv - a.residualValueMinor),
        Math.round(openingWdv * wdvRate * fyFactor)
      );
      companiesActAccumulatedMinor = Math.min(depreciableBase, a.costMinor - (openingWdv - companiesActAnnualDepMinor));
    }
    const companiesActNetBookMinor = Math.max(0, a.costMinor - companiesActAccumulatedMinor);

    // Income Tax Act WDV block rate (half-year rule if put to use < 180 days in FY of acquisition)
    const itRate = Math.max(0, a.incomeTaxBlockRate) / 100;
    const acquiredInThisFy = capMs >= fyStartMs && capMs <= fyEndMs;
    const effectiveItRate = acquiredInThisFy && daysInFy < 180 ? itRate / 2 : itRate;
    const priorFullYears = acquiredInThisFy ? 0 : Math.max(0, Math.floor(yearsElapsed - 1));
    const itOpeningWdv = Math.round(a.costMinor * Math.pow(1 - itRate, priorFullYears));
    const incomeTaxAnnualDepMinor = capMs > fyEndMs ? 0 : Math.round(itOpeningWdv * effectiveItRate);
    const incomeTaxWdvMinor = Math.max(0, itOpeningWdv - incomeTaxAnnualDepMinor);

    let disposalGainLossMinor: number | undefined;
    if (a.status === 'disposed' || a.status === 'written_off') {
      disposalGainLossMinor = (a.disposalProceedsMinor ?? 0) - companiesActNetBookMinor;
    }

    return {
      assetId: a.id,
      assetCode: a.assetCode,
      name: a.name,
      category: a.category,
      costMinor: a.costMinor,
      companiesActMethod: a.companiesActMethod,
      usefulLifeYears: a.usefulLifeYears,
      companiesActAnnualDepMinor,
      companiesActAccumulatedMinor,
      companiesActNetBookMinor,
      incomeTaxBlockRate: a.incomeTaxBlockRate,
      incomeTaxAnnualDepMinor,
      incomeTaxWdvMinor,
      timingDifferenceMinor: companiesActNetBookMinor - incomeTaxWdvMinor,
      disposalGainLossMinor,
    };
  });
}

// --- GST, ITC & TDS Summary ---

export interface GstTdsSummary {
  fyLabel: string;
  outputCgstMinor: number;
  outputSgstMinor: number;
  outputIgstMinor: number;
  outputTotalMinor: number;
  inputCgstMinor: number;
  inputSgstMinor: number;
  inputIgstMinor: number;
  inputTotalMinor: number;
  netGstPayableMinor: number;
  itcCarryForwardMinor: number;
  tdsPayableMinor: number;
  gstr1OutwardRows: Array<{
    date: string;
    invoiceNumber: string;
    partyName: string;
    gstin: string;
    taxableMinor: number;
    cgstMinor: number;
    sgstMinor: number;
    igstMinor: number;
    totalMinor: number;
  }>;
  gstr2bItcRows: Array<{
    date: string;
    invoiceNumber: string;
    partyName: string;
    gstin: string;
    taxableMinor: number;
    cgstMinor: number;
    sgstMinor: number;
    igstMinor: number;
    itcEligible: boolean;
  }>;
  tdsBySection: Array<{ section: string; amountMinor: number; voucherCount: number }>;
  complianceWarnings: string[];
}

export function computeGstAndTdsSummary(
  ledgers: LedgerAccount[],
  vouchers: VoucherRecord[],
  fyLabel: string
): GstTdsSummary {
  const fyVouchers = vouchers.filter((v) => isPostedVoucher(v) && v.fyLabel === fyLabel);
  const ledgerById = new Map(ledgers.map((l) => [l.id, l]));

  let outputCgstMinor = 0;
  let outputSgstMinor = 0;
  let outputIgstMinor = 0;
  let inputCgstMinor = 0;
  let inputSgstMinor = 0;
  let inputIgstMinor = 0;
  let tdsPayableMinor = 0;

  const tdsMap = new Map<string, { amountMinor: number; voucherCount: number }>();
  const gstr1OutwardRows: GstTdsSummary['gstr1OutwardRows'] = [];
  const gstr2bItcRows: GstTdsSummary['gstr2bItcRows'] = [];
  const complianceWarnings: string[] = [];

  for (const v of fyVouchers) {
    let vTaxable = 0;
    let vOutCgst = 0;
    let vOutSgst = 0;
    let vOutIgst = 0;
    let vInCgst = 0;
    let vInSgst = 0;
    let vInIgst = 0;

    for (const l of v.lines) {
      const ledger = ledgerById.get(l.ledgerId);
      const name = (ledger?.name || l.ledgerName).toLowerCase();
      if (l.taxableValueMinor) vTaxable += l.taxableValueMinor;

      if (name.includes('output cgst')) {
        const net = l.side === 'credit' ? l.amountMinor : -l.amountMinor;
        outputCgstMinor += net;
        vOutCgst += net;
      } else if (name.includes('output sgst')) {
        const net = l.side === 'credit' ? l.amountMinor : -l.amountMinor;
        outputSgstMinor += net;
        vOutSgst += net;
      } else if (name.includes('output igst')) {
        const net = l.side === 'credit' ? l.amountMinor : -l.amountMinor;
        outputIgstMinor += net;
        vOutIgst += net;
      } else if (name.includes('input cgst')) {
        const net = l.side === 'debit' ? l.amountMinor : -l.amountMinor;
        inputCgstMinor += net;
        vInCgst += net;
      } else if (name.includes('input sgst')) {
        const net = l.side === 'debit' ? l.amountMinor : -l.amountMinor;
        inputSgstMinor += net;
        vInSgst += net;
      } else if (name.includes('input igst')) {
        const net = l.side === 'debit' ? l.amountMinor : -l.amountMinor;
        inputIgstMinor += net;
        vInIgst += net;
      } else if (name.includes('tds payable')) {
        const net = l.side === 'credit' ? l.amountMinor : -l.amountMinor;
        tdsPayableMinor += net;
        const sec = l.tdsSection || 'Unspecified';
        const cur = tdsMap.get(sec) || { amountMinor: 0, voucherCount: 0 };
        cur.amountMinor += net;
        cur.voucherCount += 1;
        tdsMap.set(sec, cur);
      }
    }

    if (v.voucherType === 'sales' || vOutCgst + vOutSgst + vOutIgst > 0) {
      gstr1OutwardRows.push({
        date: v.date,
        invoiceNumber: v.invoiceNumber || v.voucherNumber,
        partyName: v.partyName || 'Unregistered / B2C',
        gstin: v.gstin || '—',
        taxableMinor: vTaxable || v.totalDebitMinor - (vOutCgst + vOutSgst + vOutIgst),
        cgstMinor: vOutCgst,
        sgstMinor: vOutSgst,
        igstMinor: vOutIgst,
        totalMinor: v.totalDebitMinor,
      });
      if ((vOutCgst + vOutSgst + vOutIgst > 0) && !v.gstin) {
        complianceWarnings.push(`Sales invoice ${v.invoiceNumber || v.voucherNumber} has GST but no customer GSTIN (classified as B2C).`);
      }
    }

    if (v.voucherType === 'purchase' || vInCgst + vInSgst + vInIgst > 0) {
      const itcEligible = v.gstTreatment !== 'input_credit_ineligible' && Boolean(v.gstin);
      gstr2bItcRows.push({
        date: v.date,
        invoiceNumber: v.invoiceNumber || v.voucherNumber,
        partyName: v.partyName || 'Unknown Vendor',
        gstin: v.gstin || 'MISSING',
        taxableMinor: vTaxable || v.totalCreditMinor - (vInCgst + vInSgst + vInIgst),
        cgstMinor: vInCgst,
        sgstMinor: vInSgst,
        igstMinor: vInIgst,
        itcEligible,
      });
      if (!v.gstin && vInCgst + vInSgst + vInIgst > 0) {
        complianceWarnings.push(`Purchase bill ${v.invoiceNumber || v.voucherNumber} claims ITC without a valid supplier GSTIN.`);
      }
    }
  }

  const outputTotalMinor = outputCgstMinor + outputSgstMinor + outputIgstMinor;
  const inputTotalMinor = inputCgstMinor + inputSgstMinor + inputIgstMinor;
  const diff = outputTotalMinor - inputTotalMinor;

  return {
    fyLabel,
    outputCgstMinor,
    outputSgstMinor,
    outputIgstMinor,
    outputTotalMinor,
    inputCgstMinor,
    inputSgstMinor,
    inputIgstMinor,
    inputTotalMinor,
    netGstPayableMinor: Math.max(0, diff),
    itcCarryForwardMinor: Math.max(0, -diff),
    tdsPayableMinor,
    gstr1OutwardRows,
    gstr2bItcRows,
    tdsBySection: Array.from(tdsMap.entries()).map(([section, d]) => ({ section, ...d })),
    complianceWarnings,
  };
}

// --- Bank Reconciliation ---

export interface BankReconciliationSummary {
  matchedLines: BankStatementLine[];
  suggestedMatches: Array<{ lineId: string; voucherId: string; confidence: number; reason: string }>;
  unmatchedBankLines: BankStatementLine[];
  unpresentedBookVouchers: VoucherRecord[];
  bankChargesSuggestedMinor: number;
  interestEarnedSuggestedMinor: number;
  bookClosingMinor: number;
  bankClosingMinor: number;
  brsDifferenceMinor: number;
}

export function reconcileBankStatement(
  statementLines: BankStatementLine[],
  bankLedgerId: string,
  vouchers: VoucherRecord[],
  bookClosingMinor: number,
  bankClosingMinor: number
): BankReconciliationSummary {
  const bankVouchers = vouchers.filter(
    (v) => isPostedVoucher(v) && v.lines.some((l) => l.ledgerId === bankLedgerId)
  );

  const usedVoucherIds = new Set<string>(
    statementLines.filter((l) => l.matchStatus === 'matched' && l.matchedVoucherId).map((l) => l.matchedVoucherId!)
  );
  const suggestedMatches: BankReconciliationSummary['suggestedMatches'] = [];
  const matchedLines: BankStatementLine[] = [];
  const unmatchedBankLines: BankStatementLine[] = [];

  let bankChargesSuggestedMinor = 0;
  let interestEarnedSuggestedMinor = 0;

  for (const line of statementLines) {
    if (line.matchStatus === 'matched' && line.matchedVoucherId) {
      matchedLines.push(line);
      continue;
    }

    const lineAmountDr = line.creditMinor; // Deposit -> Debit in our Bank book
    const lineAmountCr = line.debitMinor; // Withdrawal -> Credit in our Bank book
    const lineMs = new Date(`${line.date}T00:00:00Z`).getTime();

    let bestVoucher: VoucherRecord | null = null;
    let bestConfidence = 0;
    let bestReason = '';

    for (const v of bankVouchers) {
      if (usedVoucherIds.has(v.id)) continue;
      const bLine = v.lines.find((l) => l.ledgerId === bankLedgerId);
      if (!bLine) continue;
      const voucherMatchesSide =
        (lineAmountDr > 0 && bLine.side === 'debit' && bLine.amountMinor === lineAmountDr) ||
        (lineAmountCr > 0 && bLine.side === 'credit' && bLine.amountMinor === lineAmountCr);

      if (!voucherMatchesSide) continue;
      const daysApart = Math.abs(Math.floor((lineMs - new Date(`${v.date}T00:00:00Z`).getTime()) / 86400000));
      if (daysApart > 14) continue;

      const conf = daysApart === 0 ? 98 : daysApart <= 3 ? 90 : 78;
      if (conf > bestConfidence) {
        bestConfidence = conf;
        bestVoucher = v;
        bestReason = daysApart === 0 ? `Exact amount & date match (${v.voucherNumber})` : `Exact amount within ${daysApart} days (${v.voucherNumber})`;
      }
    }

    if (bestVoucher) {
      suggestedMatches.push({
        lineId: line.id,
        voucherId: bestVoucher.id,
        confidence: bestConfidence,
        reason: bestReason,
      });
      usedVoucherIds.add(bestVoucher.id);
    } else {
      const desc = line.description.toLowerCase();
      if (line.debitMinor > 0 && (desc.includes('charge') || desc.includes('sms') || desc.includes('folio') || desc.includes('fee'))) {
        bankChargesSuggestedMinor += line.debitMinor;
      } else if (line.creditMinor > 0 && desc.includes('interest')) {
        interestEarnedSuggestedMinor += line.creditMinor;
      }
    }

    unmatchedBankLines.push(line);
  }

  const unpresentedBookVouchers = bankVouchers.filter((v) => !usedVoucherIds.has(v.id));

  return {
    matchedLines,
    suggestedMatches,
    unmatchedBankLines,
    unpresentedBookVouchers,
    bankChargesSuggestedMinor,
    interestEarnedSuggestedMinor,
    bookClosingMinor,
    bankClosingMinor,
    brsDifferenceMinor: bankClosingMinor - bookClosingMinor,
  };
}

// --- Financial Ratios & Transparent Business Health Score ---

export interface RatiosAndHealthReport {
  currentRatio: number;
  quickRatio: number;
  debtToEquity: number;
  grossMarginPct: number;
  netMarginPct: number;
  operatingMarginPct: number;
  returnOnEquityPct: number;
  returnOnAssetsPct: number;
  workingCapitalMinor: number;
  receivableDays: number;
  payableDays: number;
  inventoryDays: number;
  monthlyBurnMinor: number;
  cashRunwayMonths: number;
  healthScore: number; // 0..100
  healthBreakdown: Array<{ metric: string; score: number; maxScore: number; note: string }>;
}

export function computeFinancialRatiosAndHealth(
  pnl: TradingAndPnLReport,
  bs: BalanceSheetReport
): RatiosAndHealthReport {
  const currentLiab = bs.totalCurrentLiabilitiesMinor;
  const currentRatio = currentLiab > 0 ? bs.totalCurrentAssetsMinor / currentLiab : bs.totalCurrentAssetsMinor > 0 ? 4 : 0;
  const quickAssets = bs.totalCurrentAssetsMinor - bs.inventoryMinor;
  const quickRatio = currentLiab > 0 ? quickAssets / currentLiab : quickAssets > 0 ? 3 : 0;
  const totalDebt = bs.longTermBorrowingsMinor + bs.shortTermBorrowingsMinor;
  const debtToEquity = bs.totalEquityMinor > 0 ? totalDebt / bs.totalEquityMinor : totalDebt > 0 ? 5 : 0;
  const operatingProfit = pnl.grossProfitMinor - pnl.totalIndirectExpensesMinor + pnl.financeCostMinor;
  const operatingMarginPct = pnl.revenueNetMinor > 0 ? (operatingProfit / pnl.revenueNetMinor) * 100 : 0;
  const returnOnEquityPct = bs.totalEquityMinor > 0 ? (pnl.patMinor / bs.totalEquityMinor) * 100 : 0;
  const returnOnAssetsPct = bs.totalAssetsMinor > 0 ? (pnl.patMinor / bs.totalAssetsMinor) * 100 : 0;
  const workingCapitalMinor = bs.totalCurrentAssetsMinor - currentLiab;

  const receivableDays = pnl.revenueNetMinor > 0 ? Math.round((bs.tradeReceivablesMinor / pnl.revenueNetMinor) * 365) : 0;
  const payableDays = pnl.purchasesNetMinor > 0 ? Math.round((bs.tradePayablesMinor / pnl.purchasesNetMinor) * 365) : 0;
  const inventoryDays = pnl.cogsMinor > 0 ? Math.round((bs.inventoryMinor / pnl.cogsMinor) * 365) : 0;

  const monthlyBurnMinor = Math.round((pnl.totalIndirectExpensesMinor + Math.max(0, pnl.cogsMinor)) / 12);
  const liquidCash = bs.cashMinor + bs.bankMinor;
  const cashRunwayMonths = monthlyBurnMinor > 0 ? Math.round((liquidCash / monthlyBurnMinor) * 10) / 10 : 99;

  // Transparent rule-based score (no black-box AI hallucination)
  const liquidityPts = currentRatio >= 1.5 ? 25 : currentRatio >= 1.1 ? 18 : currentRatio >= 0.8 ? 10 : 4;
  const profitPts = pnl.netMarginPct >= 15 ? 25 : pnl.netMarginPct >= 8 ? 19 : pnl.netMarginPct >= 0 ? 12 : 4;
  const leveragePts = debtToEquity <= 0.6 ? 20 : debtToEquity <= 1.2 ? 15 : debtToEquity <= 2 ? 9 : 4;
  const balancePts = bs.balanced ? 15 : 0;
  const wcPts = workingCapitalMinor > 0 && receivableDays <= 90 ? 15 : workingCapitalMinor > 0 ? 10 : 4;
  const healthScore = liquidityPts + profitPts + leveragePts + balancePts + wcPts;

  return {
    currentRatio,
    quickRatio,
    debtToEquity,
    grossMarginPct: pnl.grossMarginPct,
    netMarginPct: pnl.netMarginPct,
    operatingMarginPct,
    returnOnEquityPct,
    returnOnAssetsPct,
    workingCapitalMinor,
    receivableDays,
    payableDays,
    inventoryDays,
    monthlyBurnMinor,
    cashRunwayMonths,
    healthScore,
    healthBreakdown: [
      { metric: 'Liquidity (Current Ratio)', score: liquidityPts, maxScore: 25, note: `${currentRatio.toFixed(2)}x` },
      { metric: 'Profitability (Net Margin)', score: profitPts, maxScore: 25, note: `${pnl.netMarginPct.toFixed(1)}%` },
      { metric: 'Solvency (Debt / Equity)', score: leveragePts, maxScore: 20, note: `${debtToEquity.toFixed(2)}x` },
      { metric: 'Books Integrity (Balance Sheet)', score: balancePts, maxScore: 15, note: bs.balanced ? 'Balanced' : 'Out of balance' },
      { metric: 'Working Capital & Collections', score: wcPts, maxScore: 15, note: `${receivableDays} debtor days` },
    ],
  };
}

// --- 13-Rule AI & Deterministic Error Audit ---

export interface AuditFinding {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  code: string;
  title: string;
  description: string;
  voucherId?: string;
  suggestedAction: string;
}

export function runAccountingErrorAudit(params: {
  ledgers: LedgerAccount[];
  vouchers: VoucherRecord[];
  assets: FixedAssetRecord[];
  fyLabel: string;
  fyStartMonth?: number;
  materialityThresholdMinor?: number;
  brsDiffMinor?: number;
}): AuditFinding[] {
  const { ledgers, vouchers, assets, fyLabel } = params;
  const threshold = params.materialityThresholdMinor ?? 5000000;
  const findings: AuditFinding[] = [];
  const fyVouchers = vouchers.filter((v) => v.fyLabel === fyLabel);
  const tb = computeTrialBalance(ledgers, vouchers, { fyLabel });

  // 1. Opening balance mismatch
  if (tb.openingDifferenceMinor !== 0) {
    findings.push({
      id: 'err_opening_diff',
      severity: 'critical',
      code: 'OPENING_IMBALANCE',
      title: 'Opening balance mismatch detected',
      description: `Opening Dr and Cr differ by ${fromMinor(tb.openingDifferenceMinor).toFixed(2)}.`,
      suggestedAction: 'Review ledger opening balances under Settings / Chart of Accounts.',
    });
  }

  // 2. Trial balance imbalance
  if (!tb.balanced) {
    findings.push({
      id: 'err_tb_diff',
      severity: 'critical',
      code: 'TB_IMBALANCE',
      title: 'Trial balance is out of balance',
      description: `Closing Dr and Cr differ by ${fromMinor(tb.closingDifferenceMinor).toFixed(2)}.`,
      suggestedAction: 'Inspect unbalanced vouchers flagged below and pass corrective reversal entries.',
    });
  }

  // 3. Duplicate invoice numbers / vouchers
  const seenInvoices = new Map<string, VoucherRecord>();
  const seenAmountsByParty = new Map<string, VoucherRecord>();
  const amountsByType: Record<string, number[]> = {};

  for (const v of fyVouchers) {
    // 4. Debit-credit mismatch per voucher
    const dr = v.lines.filter((l) => l.side === 'debit').reduce((s, l) => s + l.amountMinor, 0);
    const cr = v.lines.filter((l) => l.side === 'credit').reduce((s, l) => s + l.amountMinor, 0);
    if (dr !== cr) {
      findings.push({
        id: `err_unbal_${v.id}`,
        severity: 'critical',
        code: 'VOUCHER_IMBALANCE',
        title: `Unbalanced voucher ${v.voucherNumber}`,
        description: `Debit total (${fromMinor(dr).toFixed(2)}) != Credit total (${fromMinor(cr).toFixed(2)}).`,
        voucherId: v.id,
        suggestedAction: 'Correct draft voucher lines or reverse and repost if finalized.',
      });
    }

    // 5. Wrong FY period check
    const dateFy = getFinancialYearForDate(v.date, params.fyStartMonth ?? 4);
    if (dateFy !== v.fyLabel) {
      findings.push({
        id: `err_fy_${v.id}`,
        severity: 'critical',
        code: 'WRONG_FY_PERIOD',
        title: `Date outside financial year on ${v.voucherNumber}`,
        description: `Date ${v.date} belongs to ${dateFy} but voucher is tagged ${v.fyLabel}.`,
        voucherId: v.id,
        suggestedAction: 'Reclassify voucher into the correct financial year.',
      });
    }

    // 6. Duplicate invoice check
    if (v.invoiceNumber && v.partyName) {
      const invKey = `${v.partyName.toLowerCase().trim()}::${v.invoiceNumber.toLowerCase().trim()}`;
      if (seenInvoices.has(invKey)) {
        findings.push({
          id: `err_dup_inv_${v.id}`,
          severity: 'warning',
          code: 'DUPLICATE_INVOICE',
          title: `Duplicate invoice ${v.invoiceNumber} for ${v.partyName}`,
          description: `Matches voucher ${seenInvoices.get(invKey)!.voucherNumber}.`,
          voucherId: v.id,
          suggestedAction: 'Verify with supplier/customer and cancel duplicate draft or post reversal.',
        });
      } else {
        seenInvoices.set(invKey, v);
      }
    }

    // 7. Possible duplicate payment/amount on same date
    const amtKey = `${v.voucherType}::${v.partyName || ''}::${v.date}::${dr}`;
    if (v.partyName && seenAmountsByParty.has(amtKey)) {
      findings.push({
        id: `err_dup_amt_${v.id}`,
        severity: 'warning',
        code: 'POSSIBLE_DUPLICATE_ENTRY',
        title: `Same amount & date on ${v.voucherNumber}`,
        description: `Possible duplicate of ${seenAmountsByParty.get(amtKey)!.voucherNumber}.`,
        voucherId: v.id,
        suggestedAction: 'Confirm these are two distinct commercial transactions.',
      });
    } else if (v.partyName) {
      seenAmountsByParty.set(amtKey, v);
    }

    // 8. Missing GST info
    if ((v.gstTreatment === 'intra_state_gst' || v.gstTreatment === 'inter_state_igst') && !v.gstin) {
      findings.push({
        id: `err_gst_${v.id}`,
        severity: 'warning',
        code: 'MISSING_GSTIN',
        title: `Missing GSTIN on ${v.voucherNumber}`,
        description: `Taxable ${v.voucherType} entry lacks a valid GSTIN for GSTR-1 / ITC reconciliation.`,
        voucherId: v.id,
        suggestedAction: 'Add counterparty GSTIN before filing period.',
      });
    }

    // 9. Missing document attachment on material entry
    if (dr >= threshold && (!v.attachments || v.attachments.length === 0) && v.source !== 'depreciation' && v.source !== 'closing') {
      findings.push({
        id: `err_doc_${v.id}`,
        severity: 'info',
        code: 'MISSING_DOCUMENT',
        title: `No attachment on material entry ${v.voucherNumber}`,
        description: `Amount exceeds materiality threshold (${fromMinor(threshold).toFixed(2)}) with no bill attached.`,
        voucherId: v.id,
        suggestedAction: 'Attach invoice scan/PDF for audit trail.',
      });
    }

    // 10. Suspicious unusual journal adjustment
    if (v.voucherType === 'journal' && dr >= threshold * 2) {
      findings.push({
        id: `err_adj_${v.id}`,
        severity: 'warning',
        code: 'LARGE_MANUAL_JOURNAL',
        title: `Large journal adjustment ${v.voucherNumber}`,
        description: `Manual journal exceeds 2x materiality threshold.`,
        voucherId: v.id,
        suggestedAction: 'Require finance manager or auditor sign-off.',
      });
    }

    amountsByType[v.voucherType] = amountsByType[v.voucherType] || [];
    amountsByType[v.voucherType].push(dr);
  }

  // 11. Abnormal amount / expense spike vs peer median
  for (const v of fyVouchers) {
    const arr = amountsByType[v.voucherType] || [];
    if (arr.length < 3) continue;
    const sorted = [...arr].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] || 1;
    const dr = v.totalDebitMinor;
    if (dr > median * 3.5 && dr >= threshold) {
      findings.push({
        id: `err_spike_${v.id}`,
        severity: 'info',
        code: 'ABNORMAL_AMOUNT_SPIKE',
        title: `Unusual amount spike on ${v.voucherNumber}`,
        description: `Value is ${(dr / median).toFixed(1)}x the median ${v.voucherType} entry in ${fyLabel}.`,
        voucherId: v.id,
        suggestedAction: 'Review ledger classification (capital vs revenue expense).',
      });
    }
  }

  // 12. Depreciation check
  const depSchedule = computeDepreciationSchedule(assets, fyLabel, params.fyStartMonth ?? 4);
  const expectedDepMinor = depSchedule.reduce((s, r) => s + r.companiesActAnnualDepMinor, 0);
  const postedDepMinor = fyVouchers
    .filter((v) => isPostedVoucher(v) && v.voucherType === 'depreciation')
    .reduce((s, v) => s + v.totalDebitMinor, 0);
  if (expectedDepMinor > 0 && Math.abs(expectedDepMinor - postedDepMinor) > 100000) {
    findings.push({
      id: 'err_dep_gap',
      severity: 'info',
      code: 'DEPRECIATION_MISMATCH',
      title: 'Depreciation schedule differs from posted vouchers',
      description: `Expected ${fromMinor(expectedDepMinor).toFixed(2)} vs posted ${fromMinor(postedDepMinor).toFixed(2)} for ${fyLabel}.`,
      suggestedAction: 'Review Fixed Assets tab and post period-end depreciation journal.',
    });
  }

  // 13. Bank reconciliation difference
  if (typeof params.brsDiffMinor === 'number' && params.brsDiffMinor !== 0) {
    findings.push({
      id: 'err_brs_diff',
      severity: 'warning',
      code: 'BRS_DIFFERENCE',
      title: 'Unreconciled bank balance difference',
      description: `Bank statement closing balance differs from book balance by ${fromMinor(params.brsDiffMinor).toFixed(2)}.`,
      suggestedAction: 'Open Bank Reconciliation to match entries or book bank charges/interest.',
    });
  }

  return findings;
}

// --- Inventory Valuation Engine (FIFO & Weighted Average Cost) ---

export interface InventoryValuationRow {
  itemId: string;
  sku: string;
  name: string;
  category: string;
  warehouse: string;
  unit: string;
  valuationMethod: 'FIFO' | 'WAC';
  qtyOnHand: number;
  damagedQty: number;
  fifoValueMinor: number;
  wacValueMinor: number;
  bookValueMinor: number; // Selected method value
  effectiveUnitCostMinor: number;
  sellingPriceMinor: number;
  potentialRevenueMinor: number;
  reorderLevel: number;
  belowReorder: boolean;
  expirySoon: boolean;
  expiryDate?: string;
}

export interface InventoryValuationSummary {
  rows: InventoryValuationRow[];
  totalFifoValueMinor: number;
  totalWacValueMinor: number;
  totalBookValueMinor: number;
  totalPotentialRevenueMinor: number;
  reorderAlertCount: number;
  expiringSoonCount: number;
  totalDamagedUnits: number;
}

export function computeInventoryValuation(
  items: InventoryItem[],
  movements: StockMovement[],
  asOfDateIso: string = new Date().toISOString().slice(0, 10)
): InventoryValuationSummary {
  const asOfMs = new Date(`${asOfDateIso}T00:00:00Z`).getTime();
  const rows: InventoryValuationRow[] = [];

  let totalFifoValueMinor = 0;
  let totalWacValueMinor = 0;
  let totalBookValueMinor = 0;
  let totalPotentialRevenueMinor = 0;
  let reorderAlertCount = 0;
  let expiringSoonCount = 0;
  let totalDamagedUnits = 0;

  for (const item of items) {
    const itemMovements = movements
      .filter((m) => m.itemId === item.id && m.date <= asOfDateIso)
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

    // FIFO layers: { qty, unitCostMinor }
    const fifoLayers: Array<{ qty: number; unitCostMinor: number }> = [];
    if (item.openingQty > 0) {
      fifoLayers.push({ qty: item.openingQty, unitCostMinor: item.openingUnitCostMinor });
    }

    // Weighted Average Cost tracker
    let wacQty = item.openingQty;
    let wacTotalMinor = Math.round(item.openingQty * item.openingUnitCostMinor);
    let damagedQty = 0;

    for (const m of itemMovements) {
      const q = Math.max(0, Number(m.quantity) || 0);
      if (q === 0) continue;

      const isInflow =
        m.movementType === 'in_purchase' ||
        m.movementType === 'adjustment_in' ||
        m.movementType === 'bom_produce';

      if (isInflow) {
        const unitCost = Math.max(0, Math.round(m.unitCostMinor || item.openingUnitCostMinor));
        fifoLayers.push({ qty: q, unitCostMinor: unitCost });
        wacQty += q;
        wacTotalMinor += Math.round(q * unitCost);
      } else {
        if (m.movementType === 'damaged') damagedQty += q;
        // Consume FIFO oldest layers first
        let remaining = q;
        while (remaining > 0 && fifoLayers.length > 0) {
          const head = fifoLayers[0];
          if (head.qty <= remaining) {
            remaining -= head.qty;
            fifoLayers.shift();
          } else {
            head.qty -= remaining;
            remaining = 0;
          }
        }
        // Consume WAC at current average cost
        if (wacQty > 0) {
          const avgCost = wacTotalMinor / wacQty;
          const take = Math.min(wacQty, q);
          wacQty -= take;
          wacTotalMinor = Math.max(0, Math.round(wacQty * avgCost));
        }
      }
    }

    const qtyOnHand = fifoLayers.reduce((s, l) => s + l.qty, 0);
    const fifoValueMinor = fifoLayers.reduce((s, l) => s + Math.round(l.qty * l.unitCostMinor), 0);
    const wacValueMinor = Math.max(0, wacTotalMinor);
    const bookValueMinor = item.valuationMethod === 'FIFO' ? fifoValueMinor : wacValueMinor;
    const effectiveUnitCostMinor = qtyOnHand > 0 ? Math.round(bookValueMinor / qtyOnHand) : item.openingUnitCostMinor;
    const potentialRevenueMinor = Math.round(qtyOnHand * item.sellingPriceMinor);
    const belowReorder = qtyOnHand <= item.reorderLevel;

    let expirySoon = false;
    if (item.expiryDate) {
      const daysToExpiry = Math.floor((new Date(`${item.expiryDate}T00:00:00Z`).getTime() - asOfMs) / 86400000);
      expirySoon = daysToExpiry <= 60;
    }

    if (belowReorder) reorderAlertCount += 1;
    if (expirySoon) expiringSoonCount += 1;
    totalDamagedUnits += damagedQty;

    totalFifoValueMinor += fifoValueMinor;
    totalWacValueMinor += wacValueMinor;
    totalBookValueMinor += bookValueMinor;
    totalPotentialRevenueMinor += potentialRevenueMinor;

    rows.push({
      itemId: item.id,
      sku: item.sku,
      name: item.name,
      category: item.category,
      warehouse: item.warehouse,
      unit: item.unit,
      valuationMethod: item.valuationMethod,
      qtyOnHand,
      damagedQty,
      fifoValueMinor,
      wacValueMinor,
      bookValueMinor,
      effectiveUnitCostMinor,
      sellingPriceMinor: item.sellingPriceMinor,
      potentialRevenueMinor,
      reorderLevel: item.reorderLevel,
      belowReorder,
      expirySoon,
      expiryDate: item.expiryDate,
    });
  }

  return {
    rows,
    totalFifoValueMinor,
    totalWacValueMinor,
    totalBookValueMinor,
    totalPotentialRevenueMinor,
    reorderAlertCount,
    expiringSoonCount,
    totalDamagedUnits,
  };
}

// --- Fund Flow Statement ---

export interface FundFlowReport {
  fyLabel: string;
  sources: Array<{ label: string; amountMinor: number }>;
  totalSourcesMinor: number;
  uses: Array<{ label: string; amountMinor: number }>;
  totalUsesMinor: number;
  netWorkingCapitalChangeMinor: number;
  reconciled: boolean;
}

export function computeFundFlowStatement(
  pnl: TradingAndPnLReport,
  bs: BalanceSheetReport,
  cf: CashFlowReport,
  fyLabel: string
): FundFlowReport {
  const fundsFromOperationsMinor = pnl.patMinor + pnl.depreciationMinor + pnl.financeCostMinor;
  const sources: Array<{ label: string; amountMinor: number }> = [];
  const uses: Array<{ label: string; amountMinor: number }> = [];

  if (fundsFromOperationsMinor >= 0) {
    sources.push({ label: 'Funds from Operations (PAT + Depreciation + Finance Cost)', amountMinor: fundsFromOperationsMinor });
  } else {
    uses.push({ label: 'Operating Fund Deficit', amountMinor: Math.abs(fundsFromOperationsMinor) });
  }

  if (cf.financingActivities.borrowingsChangeMinor > 0) {
    sources.push({ label: 'Long-Term Borrowings Raised', amountMinor: cf.financingActivities.borrowingsChangeMinor });
  } else if (cf.financingActivities.borrowingsChangeMinor < 0) {
    uses.push({ label: 'Repayment of Long-Term Borrowings', amountMinor: Math.abs(cf.financingActivities.borrowingsChangeMinor) });
  }

  if (cf.financingActivities.equityChangeMinor > 0) {
    sources.push({ label: 'Fresh Equity / Capital Introduced', amountMinor: cf.financingActivities.equityChangeMinor });
  } else if (cf.financingActivities.equityChangeMinor < 0) {
    uses.push({ label: 'Capital Drawings / Distributions', amountMinor: Math.abs(cf.financingActivities.equityChangeMinor) });
  }

  if (cf.investingActivities.fixedAssetPurchasesMinor < 0) {
    uses.push({ label: 'Purchase of Fixed Assets / Machinery', amountMinor: Math.abs(cf.investingActivities.fixedAssetPurchasesMinor) });
  } else if (cf.investingActivities.fixedAssetPurchasesMinor > 0) {
    sources.push({ label: 'Proceeds from Sale of Fixed Assets', amountMinor: cf.investingActivities.fixedAssetPurchasesMinor });
  }

  if (pnl.financeCostMinor > 0) {
    uses.push({ label: 'Finance Costs & Interest Paid', amountMinor: pnl.financeCostMinor });
  }

  const totalSourcesMinor = sources.reduce((s, r) => s + r.amountMinor, 0);
  const totalUsesMinor = uses.reduce((s, r) => s + r.amountMinor, 0);
  const netWorkingCapitalChangeMinor = totalSourcesMinor - totalUsesMinor;

  return {
    fyLabel,
    sources,
    totalSourcesMinor,
    uses,
    totalUsesMinor,
    netWorkingCapitalChangeMinor,
    reconciled: bs.balanced,
  };
}

// --- Statement of Changes in Equity ---

export interface EquityChangesReport {
  fyLabel: string;
  openingShareCapitalMinor: number;
  openingReservesMinor: number;
  openingRetainedEarningsMinor: number;
  openingTotalEquityMinor: number;
  capitalInfusionsMinor: number;
  currentPeriodProfitMinor: number;
  closingShareCapitalMinor: number;
  closingReservesMinor: number;
  closingRetainedEarningsMinor: number;
  closingTotalEquityMinor: number;
}

export function computeChangesInEquity(
  bs: BalanceSheetReport,
  pnl: TradingAndPnLReport,
  cf: CashFlowReport,
  fyLabel: string
): EquityChangesReport {
  const capitalInfusionsMinor = cf.financingActivities.equityChangeMinor;
  const openingShareCapitalMinor = bs.shareCapitalMinor - capitalInfusionsMinor;
  const openingReservesMinor = bs.reservesAndSurplusMinor;
  const openingRetainedEarningsMinor = bs.retainedEarningsMinor;
  const openingTotalEquityMinor =
    openingShareCapitalMinor + openingReservesMinor + openingRetainedEarningsMinor;
  const currentPeriodProfitMinor = pnl.patMinor;
  const closingRetainedEarningsMinor = openingRetainedEarningsMinor + currentPeriodProfitMinor;
  const closingTotalEquityMinor =
    bs.shareCapitalMinor + bs.reservesAndSurplusMinor + closingRetainedEarningsMinor;

  return {
    fyLabel,
    openingShareCapitalMinor,
    openingReservesMinor,
    openingRetainedEarningsMinor,
    openingTotalEquityMinor,
    capitalInfusionsMinor,
    currentPeriodProfitMinor,
    closingShareCapitalMinor: bs.shareCapitalMinor,
    closingReservesMinor: bs.reservesAndSurplusMinor,
    closingRetainedEarningsMinor,
    closingTotalEquityMinor,
  };
}

// --- Break-Even Analysis ---

export interface BreakEvenReport {
  revenueNetMinor: number;
  variableCostsMinor: number; // COGS / Direct costs
  fixedCostsMinor: number; // Operating indirect + dep + finance cost
  contributionMinor: number;
  contributionMarginPct: number;
  breakEvenRevenueMinor: number;
  marginOfSafetyMinor: number;
  marginOfSafetyPct: number;
  isProfitable: boolean;
}

export function computeBreakEvenAnalysis(pnl: TradingAndPnLReport): BreakEvenReport {
  const variableCostsMinor = Math.max(0, pnl.cogsMinor);
  const fixedCostsMinor = Math.max(0, pnl.totalIndirectExpensesMinor);
  const contributionMinor = pnl.revenueNetMinor - variableCostsMinor;
  const contributionMarginPct =
    pnl.revenueNetMinor > 0 ? (contributionMinor / pnl.revenueNetMinor) * 100 : 0;
  const breakEvenRevenueMinor =
    contributionMarginPct > 0 ? Math.round((fixedCostsMinor / contributionMarginPct) * 100) : 0;
  const marginOfSafetyMinor =
    breakEvenRevenueMinor > 0 ? pnl.revenueNetMinor - breakEvenRevenueMinor : 0;
  const marginOfSafetyPct =
    pnl.revenueNetMinor > 0 && breakEvenRevenueMinor > 0
      ? (marginOfSafetyMinor / pnl.revenueNetMinor) * 100
      : 0;

  return {
    revenueNetMinor: pnl.revenueNetMinor,
    variableCostsMinor,
    fixedCostsMinor,
    contributionMinor,
    contributionMarginPct,
    breakEvenRevenueMinor,
    marginOfSafetyMinor,
    marginOfSafetyPct,
    isProfitable: pnl.revenueNetMinor >= breakEvenRevenueMinor && breakEvenRevenueMinor > 0,
  };
}

// --- Customer / Supplier Party Statements ---

export interface PartyStatementRow {
  partyId: string;
  name: string;
  gstin: string;
  email: string;
  phone: string;
  creditLimitMinor: number;
  paymentTermsDays: number;
  invoicedMinor: number;
  settledMinor: number;
  outstandingMinor: number;
  creditUtilizationPct: number;
  overdueMinor: number;
  invoiceCount: number;
  isOverCreditLimit: boolean;
}

export function computePartyStatements(
  parties: PartyRecord[],
  vouchers: VoucherRecord[],
  partyType: 'customer' | 'supplier',
  asOfDateIso: string = new Date().toISOString().slice(0, 10)
): PartyStatementRow[] {
  const asOfMs = new Date(`${asOfDateIso}T00:00:00Z`).getTime();
  const invType = partyType === 'customer' ? 'sales' : 'purchase';
  const payType = partyType === 'customer' ? 'receipt' : 'payment';

  return parties
    .filter((p) => p.partyType === partyType)
    .map((p) => {
      const nameKey = p.name.trim().toLowerCase();
      let invoicedMinor = p.openingBalanceMinor;
      let settledMinor = 0;
      let overdueMinor = 0;
      let invoiceCount = 0;

      for (const v of vouchers) {
        if (!isPostedVoucher(v)) continue;
        if ((v.partyName || '').trim().toLowerCase() !== nameKey) continue;
        if (v.voucherType === invType) {
          invoicedMinor += v.totalDebitMinor;
          invoiceCount += 1;
          const dueMs = new Date(`${v.dueDate || v.date}T00:00:00Z`).getTime();
          if (dueMs < asOfMs) {
            overdueMinor += v.totalDebitMinor;
          }
        } else if (v.voucherType === payType) {
          settledMinor += v.totalDebitMinor;
        }
      }

      const outstandingMinor = Math.max(0, invoicedMinor - settledMinor);
      const effectiveOverdueMinor = Math.min(overdueMinor, outstandingMinor);
      const creditUtilizationPct =
        p.creditLimitMinor > 0 ? Math.min(999, (outstandingMinor / p.creditLimitMinor) * 100) : 0;

      return {
        partyId: p.id,
        name: p.name,
        gstin: p.gstin || '—',
        email: p.email || '',
        phone: p.phone || '',
        creditLimitMinor: p.creditLimitMinor,
        paymentTermsDays: p.paymentTermsDays,
        invoicedMinor,
        settledMinor,
        outstandingMinor,
        creditUtilizationPct,
        overdueMinor: effectiveOverdueMinor,
        invoiceCount,
        isOverCreditLimit: p.creditLimitMinor > 0 && outstandingMinor > p.creditLimitMinor,
      };
    })
    .sort((a, b) => b.outstandingMinor - a.outstandingMinor);
}

// --- Complete 17 Accounting Books Catalog ---

export type AccountingBookId =
  | 'journal_book'
  | 'general_ledger'
  | 'cash_book'
  | 'bank_book'
  | 'purchase_book'
  | 'sales_book'
  | 'purchase_return_book'
  | 'sales_return_book'
  | 'day_book'
  | 'bills_receivable'
  | 'bills_payable'
  | 'debtors_ledger'
  | 'creditors_ledger'
  | 'fixed_asset_register'
  | 'stock_register'
  | 'expense_register'
  | 'income_register';

export const ACCOUNTING_BOOKS_META: Array<{ id: AccountingBookId; label: string; description: string }> = [
  { id: 'journal_book', label: 'Journal Book', description: 'Chronological double-entry journal postings' },
  { id: 'general_ledger', label: 'General Ledger', description: 'Individual account ledger running balances' },
  { id: 'cash_book', label: 'Cash Book', description: 'All posted cash receipts & payments' },
  { id: 'bank_book', label: 'Bank Book', description: 'All posted bank inflows & outflows' },
  { id: 'purchase_book', label: 'Purchase Book', description: 'All posted credit & cash purchase bills' },
  { id: 'sales_book', label: 'Sales Book', description: 'All posted tax invoices & sales' },
  { id: 'purchase_return_book', label: 'Purchase Return Book', description: 'Purchase returns & debit notes' },
  { id: 'sales_return_book', label: 'Sales Return Book', description: 'Sales returns & credit notes' },
  { id: 'day_book', label: 'Day Book', description: 'Complete daily transaction register' },
  { id: 'bills_receivable', label: 'Bills Receivable Register', description: 'Open customer sales invoices' },
  { id: 'bills_payable', label: 'Bills Payable Register', description: 'Open vendor purchase bills' },
  { id: 'debtors_ledger', label: 'Debtors Ledger', description: 'Trade receivables subsidiary balances' },
  { id: 'creditors_ledger', label: 'Creditors Ledger', description: 'Trade payables subsidiary balances' },
  { id: 'fixed_asset_register', label: 'Fixed Asset Register', description: 'Machinery, IT, vehicles & book values' },
  { id: 'stock_register', label: 'Stock Register', description: 'SKU inventory & FIFO/WAC valuation' },
  { id: 'expense_register', label: 'Expense Register', description: 'Direct & operating expense vouchers' },
  { id: 'income_register', label: 'Income Register', description: 'Operating & other income vouchers' },
];

