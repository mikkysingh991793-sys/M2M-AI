import assert from 'node:assert/strict';
import {
  buildFinancialYearLabel,
  buildSampleCompanyPack,
  getFinancialYearForDate,
} from '../shared/accountingCatalog';
import {
  ACCOUNTING_BOOKS_META,
  calculateGstSplitMinor,
  computeAgeing,
  computeBalanceSheet,
  computeBreakEvenAnalysis,
  computeCashFlow,
  computeChangesInEquity,
  computeDepreciationSchedule,
  computeFinancialRatiosAndHealth,
  computeFundFlowStatement,
  computeGstAndTdsSummary,
  computeInventoryValuation,
  computePartyStatements,
  computeTradingAndPnL,
  computeTrialBalance,
  fromMinor,
  reconcileBankStatement,
  runAccountingErrorAudit,
  toMinor,
  validateVoucherBalance,
} from '../shared/accountingEngine';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const sample = buildSampleCompanyPack('user_test_1', 'ca@bharatprecision.in');
const {
  ledgers,
  vouchers,
  fixedAssets,
  bankStatements,
  budgets,
  inventoryItems,
  stockMovements,
  parties,
} = sample;

test('Decimal-safe paise conversion avoids float drift', () => {
  assert.equal(toMinor('1,234.56'), 123456);
  assert.equal(toMinor(0.1) + toMinor(0.2), toMinor(0.3));
  assert.equal(fromMinor(10050), 100.5);
});

test('Financial year helpers follow April 1 – March 31 India default', () => {
  assert.equal(buildFinancialYearLabel(2025, 4), 'FY 2025-26');
  assert.equal(getFinancialYearForDate('2025-04-01', 4), 'FY 2025-26');
  assert.equal(getFinancialYearForDate('2025-03-31', 4), 'FY 2024-25');
  assert.equal(getFinancialYearForDate('2026-01-15', 4), 'FY 2025-26');
  assert.equal(getFinancialYearForDate('2025-12-31', 1), 'CY 2025');
});

test('GST split preserves exact integer sum on odd paise', () => {
  const intra = calculateGstSplitMinor(10001, 18, false);
  assert.equal(intra.cgstMinor + intra.sgstMinor, intra.totalTaxMinor);
  assert.equal(intra.totalMinor, 10001 + intra.totalTaxMinor);

  const inter = calculateGstSplitMinor(100000, 18, true);
  assert.equal(inter.cgstMinor, 0);
  assert.equal(inter.sgstMinor, 0);
  assert.equal(inter.igstMinor, 18000);
});

test('Double-entry validator blocks unbalanced & locked-period vouchers', () => {
  const locked = new Set(['FY 2024-25']);
  const bad = validateVoucherBalance(
    {
      date: '2025-05-01',
      fyLabel: 'FY 2025-26',
      gstTreatment: 'none',
      lines: [
        { id: '1', ledgerId: ledgers[0].id, ledgerName: 'Cash', side: 'debit', amountMinor: 1000 },
        { id: '2', ledgerId: ledgers[1].id, ledgerName: 'Bank', side: 'credit', amountMinor: 900 },
      ],
    },
    ledgers,
    { lockedFyLabels: locked }
  );
  assert.equal(bad.valid, false);
  assert.equal(bad.differenceMinor, 100);

  const lockedCheck = validateVoucherBalance(
    {
      date: '2025-02-01',
      fyLabel: 'FY 2024-25',
      gstTreatment: 'none',
      lines: [
        { id: '1', ledgerId: ledgers[0].id, ledgerName: 'Cash', side: 'debit', amountMinor: 1000 },
        { id: '2', ledgerId: ledgers[1].id, ledgerName: 'Bank', side: 'credit', amountMinor: 1000 },
      ],
    },
    ledgers,
    { lockedFyLabels: locked }
  );
  assert.equal(lockedCheck.valid, false);
  assert.ok(lockedCheck.errors.some((e) => e.includes('locked')));
});

test('Sample Trial Balance is strictly balanced (Dr === Cr)', () => {
  const tb = computeTrialBalance(ledgers, vouchers, { fyLabel: 'FY 2025-26' });
  assert.equal(tb.openingDifferenceMinor, 0, 'Opening Dr must equal Cr');
  assert.equal(tb.periodDifferenceMinor, 0, 'Period Dr must equal Cr');
  assert.equal(tb.closingDifferenceMinor, 0, 'Closing Dr must equal Cr');
  assert.equal(tb.balanced, true);
  assert.equal(tb.unbalancedVoucherIds.length, 0);
});

test('Trading A/C & P&L flows directly into balanced Balance Sheet', () => {
  const pnl = computeTradingAndPnL(ledgers, vouchers, 'FY 2025-26', { budgets });
  const bs = computeBalanceSheet(ledgers, vouchers, 'FY 2025-26');
  assert.equal(pnl.revenueNetMinor, 115000000); // 32L + 38L + 45L = ₹11.5L (115000000 paise)
  assert.equal(bs.currentYearProfitMinor, pnl.patMinor);
  assert.equal(bs.differenceMinor, 0, `BS must balance, diff was ${bs.differenceMinor}`);
  assert.equal(bs.balanced, true);
});

test('Cash Flow reconciles opening + net change to closing Cash & Bank', () => {
  const cf = computeCashFlow(ledgers, vouchers, 'FY 2025-26');
  assert.equal(
    cf.openingCashAndBankMinor + cf.netCashChangeMinor,
    cf.closingCashAndBankMinor
  );
  assert.equal(cf.reconciled, true);
});

test('Dual depreciation separates Companies Act and Income Tax Act schedules', () => {
  const rows = computeDepreciationSchedule(fixedAssets, 'FY 2025-26', 4);
  assert.equal(rows.length, fixedAssets.length);
  const cnc = rows.find((r) => r.assetCode === 'FA-PM-001')!;
  assert.equal(cnc.companiesActMethod, 'SLM');
  assert.ok(cnc.companiesActAnnualDepMinor > 0);
  assert.ok(cnc.incomeTaxAnnualDepMinor > 0);
  assert.notEqual(cnc.companiesActNetBookMinor, cnc.incomeTaxWdvMinor);
});

test('GST & TDS summary accurately splits output, input ITC, and TDS', () => {
  const gst = computeGstAndTdsSummary(ledgers, vouchers, 'FY 2025-26');
  assert.equal(gst.outputCgstMinor, 6930000);
  assert.equal(gst.outputSgstMinor, 6930000);
  assert.equal(gst.outputIgstMinor, 6840000);
  assert.equal(gst.outputTotalMinor, 20700000);
  assert.ok(gst.inputTotalMinor > 0);
  assert.ok(gst.tdsPayableMinor > 0);
  assert.equal(gst.gstr1OutwardRows.length, 3);
});

test('Bank reconciliation detects exact matches and bank charges without auto-confirming', () => {
  const stmt = bankStatements[0];
  const tb = computeTrialBalance(ledgers, vouchers, { fyLabel: 'FY 2025-26' });
  const hdfcRow = tb.rows.find((r) => r.code === '1002')!;
  const recon = reconcileBankStatement(
    stmt.lines,
    hdfcRow.ledgerId,
    vouchers,
    hdfcRow.closingDebitMinor - hdfcRow.closingCreditMinor,
    stmt.closingBalanceMinor
  );
  assert.ok(recon.suggestedMatches.length >= 6);
  assert.equal(recon.bankChargesSuggestedMinor, 135000);
});

test('Ageing buckets classify receivables & payables cleanly', () => {
  const ar = computeAgeing(vouchers, 'receivables', '2025-08-15');
  assert.ok(ar.length >= 3);
  const totalAr = ar.reduce((s, r) => s + r.totalMinor, 0);
  const sumBuckets = ar.reduce(
    (s, r) => s + r.current0To30Minor + r.days31To60Minor + r.days61To90Minor + r.days90PlusMinor,
    0
  );
  assert.equal(totalAr, sumBuckets);
});

test('Ratios & Health Score compute transparently and audit catches injected errors', () => {
  const pnl = computeTradingAndPnL(ledgers, vouchers, 'FY 2025-26', { budgets });
  const bs = computeBalanceSheet(ledgers, vouchers, 'FY 2025-26');
  const ratios = computeFinancialRatiosAndHealth(pnl, bs);
  assert.ok(ratios.healthScore >= 0 && ratios.healthScore <= 100);
  assert.equal(ratios.healthBreakdown.length, 5);

  // Inject duplicate invoice + missing GSTIN to verify audit catches both
  const dirty = [
    ...vouchers,
    {
      ...vouchers.find((v) => v.voucherNumber === 'SL-2526-001')!,
      id: 'dup_test_voucher',
      voucherNumber: 'SL-2526-DUP',
      gstin: '',
    },
  ];
  const findings = runAccountingErrorAudit({
    ledgers,
    vouchers: dirty,
    assets: fixedAssets,
    fyLabel: 'FY 2025-26',
  });
  assert.ok(findings.some((f) => f.code === 'DUPLICATE_INVOICE'));
  assert.ok(findings.some((f) => f.code === 'MISSING_GSTIN'));
});

test('Inventory valuation computes accurate FIFO & WAC values and reorder alerts', () => {
  const val = computeInventoryValuation(inventoryItems, stockMovements, '2025-07-31');
  assert.equal(val.rows.length, 3);

  const en24 = val.rows.find((r) => r.sku === 'RM-EN24-ROD')!;
  assert.equal(en24.qtyOnHand, 6400);
  assert.equal(en24.fifoValueMinor, 5000 * 18000 + 1400 * 18571);
  assert.equal(en24.bookValueMinor, en24.fifoValueMinor);
  assert.equal(en24.belowReorder, false);

  const al6061 = val.rows.find((r) => r.sku === 'RM-AL6061-BLK')!;
  assert.equal(al6061.qtyOnHand, 2750);
  assert.equal(al6061.wacValueMinor, 2200 * 32000 + 550 * 32727);
  assert.equal(al6061.bookValueMinor, al6061.wacValueMinor);

  const fg = val.rows.find((r) => r.sku === 'FG-HYD-MANI')!;
  assert.equal(fg.qtyOnHand, 10);
  assert.equal(fg.fifoValueMinor, 10 * 490000);
  assert.equal(fg.belowReorder, true);
  assert.equal(val.reorderAlertCount, 1);

  assert.equal(
    val.totalBookValueMinor,
    val.rows.reduce((s, r) => s + r.bookValueMinor, 0)
  );
  assert.equal(
    val.totalPotentialRevenueMinor,
    val.rows.reduce((s, r) => s + r.potentialRevenueMinor, 0)
  );

  // Verify FIFO diverges from WAC when an outflow consumes an older lower-cost layer
  const fifoDiff = computeInventoryValuation(
    [inventoryItems[0]],
    [
      stockMovements[0],
      {
        ...stockMovements[0],
        id: 'sm_test_out',
        date: '2025-05-01',
        movementType: 'out_sale',
        quantity: 5000,
        unitCostMinor: 18000,
      },
    ],
    '2025-07-31'
  );
  assert.equal(fifoDiff.rows[0].qtyOnHand, 1400);
  assert.equal(fifoDiff.rows[0].fifoValueMinor, 1400 * 18571);
  assert.notEqual(fifoDiff.rows[0].fifoValueMinor, fifoDiff.rows[0].wacValueMinor);
});

test('Fund Flow Statement & Changes in Equity reconcile with BS, P&L and Cash Flow', () => {
  const pnl = computeTradingAndPnL(ledgers, vouchers, 'FY 2025-26', { budgets });
  const bs = computeBalanceSheet(ledgers, vouchers, 'FY 2025-26');
  const cf = computeCashFlow(ledgers, vouchers, 'FY 2025-26');

  const ff = computeFundFlowStatement(pnl, bs, cf, 'FY 2025-26');
  assert.equal(ff.reconciled, true);
  assert.equal(ff.totalSourcesMinor, ff.sources.reduce((s, r) => s + r.amountMinor, 0));
  assert.equal(ff.totalUsesMinor, ff.uses.reduce((s, r) => s + r.amountMinor, 0));
  assert.equal(ff.netWorkingCapitalChangeMinor, ff.totalSourcesMinor - ff.totalUsesMinor);

  const eq = computeChangesInEquity(bs, pnl, cf, 'FY 2025-26');
  assert.equal(
    eq.openingTotalEquityMinor + eq.capitalInfusionsMinor + eq.currentPeriodProfitMinor,
    eq.closingTotalEquityMinor
  );
  assert.equal(eq.closingTotalEquityMinor, bs.totalEquityMinor);
});

test('Break-Even Analysis computes contribution margin, BEP and margin of safety', () => {
  const pnl = computeTradingAndPnL(ledgers, vouchers, 'FY 2025-26', { budgets });
  const bep = computeBreakEvenAnalysis(pnl);
  assert.equal(bep.contributionMinor, bep.revenueNetMinor - bep.variableCostsMinor);
  assert.ok(bep.contributionMarginPct > 0 && bep.contributionMarginPct <= 100);
  assert.ok(bep.breakEvenRevenueMinor > 0);
  assert.equal(bep.marginOfSafetyMinor, bep.revenueNetMinor - bep.breakEvenRevenueMinor);
  assert.equal(bep.isProfitable, bep.revenueNetMinor >= bep.breakEvenRevenueMinor);
});

test('Party Statements reconcile customer AR and supplier AP balances against sample vouchers', () => {
  const customers = computePartyStatements(parties, vouchers, 'customer', '2025-08-15');
  assert.equal(customers.length, 3);

  const bharatForge = customers.find((c) => c.name === 'Bharat Forge Components')!;
  assert.equal(bharatForge.invoicedMinor, 37760000);
  assert.equal(bharatForge.settledMinor, 37760000);
  assert.equal(bharatForge.outstandingMinor, 0);

  const ashokLeyland = customers.find((c) => c.name === 'Ashok Leyland Industrial')!;
  assert.equal(ashokLeyland.invoicedMinor, 44840000);
  assert.equal(ashokLeyland.settledMinor, 30000000);
  assert.equal(ashokLeyland.outstandingMinor, 14840000);
  assert.equal(ashokLeyland.overdueMinor, 14840000);

  const suppliers = computePartyStatements(parties, vouchers, 'supplier', '2025-08-15');
  assert.equal(suppliers.length, 2);
  const kalyani = suppliers.find((s) => s.name === 'Kalyani Specialty Steels')!;
  assert.equal(kalyani.outstandingMinor, 0);
  const hindalco = suppliers.find((s) => s.name === 'Hindalco Precision Alloys')!;
  assert.equal(hindalco.outstandingMinor, 21240000);
});

test('Complete 17 Accounting Books catalog has unique IDs and labels', () => {
  assert.equal(ACCOUNTING_BOOKS_META.length, 17);
  const ids = new Set(ACCOUNTING_BOOKS_META.map((b) => b.id));
  assert.equal(ids.size, 17);
  assert.ok(ids.has('journal_book'));
  assert.ok(ids.has('general_ledger'));
  assert.ok(ids.has('stock_register'));
  assert.ok(ids.has('fixed_asset_register'));
});

test('End-to-end Ultimate acceptance flow reconciles all statements', () => {
  const newVoucher = {
    date: '2025-07-25',
    fyLabel: 'FY 2025-26',
    gstTreatment: 'none' as const,
    lines: [
      { id: 'e2e1', ledgerId: ledgers.find((l) => l.code === '1002')!.id, ledgerName: 'HDFC Bank', side: 'debit' as const, amountMinor: 10000000 },
      { id: 'e2e2', ledgerId: ledgers.find((l) => l.code === '1101')!.id, ledgerName: 'Trade Receivables', side: 'credit' as const, amountMinor: 10000000 },
    ],
  };
  const check = validateVoucherBalance(newVoucher, ledgers);
  assert.equal(check.valid, true);

  const allVouchers = [
    ...vouchers,
    {
      ...vouchers[0],
      id: 'e2e_v_posted',
      voucherNumber: 'RC-2526-E2E',
      voucherType: 'receipt' as const,
      partyName: 'Kirloskar Pneumatic Co.',
      date: '2025-07-25',
      fyLabel: 'FY 2025-26',
      status: 'posted' as const,
      lines: newVoucher.lines,
      totalDebitMinor: 10000000,
      totalCreditMinor: 10000000,
    },
  ];
  const tb = computeTrialBalance(ledgers, allVouchers, { fyLabel: 'FY 2025-26' });
  const pnl = computeTradingAndPnL(ledgers, allVouchers, 'FY 2025-26', { budgets });
  const bs = computeBalanceSheet(ledgers, allVouchers, 'FY 2025-26');
  const cf = computeCashFlow(ledgers, allVouchers, 'FY 2025-26');
  const gst = computeGstAndTdsSummary(ledgers, allVouchers, 'FY 2025-26');
  const dep = computeDepreciationSchedule(fixedAssets, 'FY 2025-26', 4);
  const ratios = computeFinancialRatiosAndHealth(pnl, bs);
  const ff = computeFundFlowStatement(pnl, bs, cf, 'FY 2025-26');
  const eq = computeChangesInEquity(bs, pnl, cf, 'FY 2025-26');

  assert.equal(tb.balanced, true);
  assert.equal(bs.balanced, true);
  assert.equal(cf.reconciled, true);
  assert.equal(gst.outputTotalMinor, 20700000);
  assert.equal(dep.length, fixedAssets.length);
  assert.ok(ratios.healthScore > 0);
  assert.equal(ff.reconciled, true);
  assert.equal(eq.closingTotalEquityMinor, bs.totalEquityMinor);
});

console.log(`\nALL ${passed} ACCOUNTING ENGINE TESTS PASSED.`);
