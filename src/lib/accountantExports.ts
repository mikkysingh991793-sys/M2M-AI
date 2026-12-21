import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as XLSX from 'xlsx';
import PptxGenJS from 'pptxgenjs';
import type {
  AccountantCompany,
  BankStatementLine,
  LedgerAccount,
  VoucherRecord,
} from '../../shared/accountingCatalog';
import {
  formatMoney,
  fromMinor,
  toMinor,
  type BalanceSheetReport,
  type CashFlowReport,
  type GstTdsSummary,
  type RatiosAndHealthReport,
  type TradingAndPnLReport,
  type TrialBalanceReport,
} from '../../shared/accountingEngine';

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// --- Clean CSV Export ---

export function exportRowsToCsv(fileName: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), fileName);
}

// --- Real Excel (.xlsx) Workbook Export ---

export function exportFinancialWorkbookXlsx(params: {
  company: AccountantCompany;
  fyLabel: string;
  tb: TrialBalanceReport;
  pnl: TradingAndPnLReport;
  bs: BalanceSheetReport;
  cf: CashFlowReport;
  gst: GstTdsSummary;
  vouchers: VoucherRecord[];
}) {
  const { company, fyLabel, tb, pnl, bs, cf, gst, vouchers } = params;
  const wb = XLSX.utils.book_new();

  // Sheet 1: Trial Balance
  const tbRows = tb.rows.map((r) => ({
    Code: r.code,
    Ledger: r.name,
    Group: r.subGroup,
    'Opening Dr': fromMinor(r.openingDebitMinor),
    'Opening Cr': fromMinor(r.openingCreditMinor),
    'Period Dr': fromMinor(r.periodDebitMinor),
    'Period Cr': fromMinor(r.periodCreditMinor),
    'Closing Dr': fromMinor(r.closingDebitMinor),
    'Closing Cr': fromMinor(r.closingCreditMinor),
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tbRows), 'Trial Balance');

  // Sheet 2: Profit & Loss
  const pnlRows = [
    { Line: 'Revenue from Operations (Gross)', Amount: fromMinor(pnl.revenueGrossMinor) },
    { Line: 'Less: Sales Returns', Amount: -fromMinor(pnl.salesReturnsMinor) },
    { Line: 'Net Revenue', Amount: fromMinor(pnl.revenueNetMinor) },
    { Line: 'Cost of Goods Sold (COGS)', Amount: fromMinor(pnl.cogsMinor) },
    { Line: 'Gross Profit', Amount: fromMinor(pnl.grossProfitMinor) },
    { Line: 'Other Income', Amount: fromMinor(pnl.otherIncomeMinor) },
    { Line: 'Employee Benefit Expense', Amount: fromMinor(pnl.employeeExpenseMinor) },
    { Line: 'Rent & Facilities', Amount: fromMinor(pnl.rentExpenseMinor) },
    { Line: 'Electricity & Utilities', Amount: fromMinor(pnl.utilityExpenseMinor) },
    { Line: 'Marketing & Advertising', Amount: fromMinor(pnl.marketingExpenseMinor) },
    { Line: 'Admin & Professional Fees', Amount: fromMinor(pnl.adminExpenseMinor) },
    { Line: 'Depreciation', Amount: fromMinor(pnl.depreciationMinor) },
    { Line: 'Finance Costs', Amount: fromMinor(pnl.financeCostMinor) },
    { Line: 'Profit Before Tax (PBT)', Amount: fromMinor(pnl.pbtMinor) },
    { Line: 'Tax Expense', Amount: fromMinor(pnl.taxExpenseMinor) },
    { Line: 'Profit After Tax (PAT)', Amount: fromMinor(pnl.patMinor) },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pnlRows), 'Profit & Loss');

  // Sheet 3: Balance Sheet
  const bsRows = [
    { Section: 'Assets', Line: 'Fixed Assets (Gross)', Amount: fromMinor(bs.fixedAssetsGrossMinor) },
    { Section: 'Assets', Line: 'Less: Accumulated Depreciation', Amount: -fromMinor(bs.accumulatedDepreciationMinor) },
    { Section: 'Assets', Line: 'Net Fixed Assets', Amount: fromMinor(bs.fixedAssetsNetBlockMinor) },
    { Section: 'Assets', Line: 'Inventory', Amount: fromMinor(bs.inventoryMinor) },
    { Section: 'Assets', Line: 'Trade Receivables', Amount: fromMinor(bs.tradeReceivablesMinor) },
    { Section: 'Assets', Line: 'Cash in Hand', Amount: fromMinor(bs.cashMinor) },
    { Section: 'Assets', Line: 'Bank Balances', Amount: fromMinor(bs.bankMinor) },
    { Section: 'Assets', Line: 'Other Current Assets & ITC', Amount: fromMinor(bs.otherCurrentAssetsMinor + bs.loansAndAdvancesMinor + bs.investmentsMinor) },
    { Section: 'Assets', Line: 'TOTAL ASSETS', Amount: fromMinor(bs.totalAssetsMinor) },
    { Section: 'Equity & Liabilities', Line: 'Share / Owner Capital', Amount: fromMinor(bs.shareCapitalMinor) },
    { Section: 'Equity & Liabilities', Line: 'Reserves & Retained Earnings', Amount: fromMinor(bs.reservesAndSurplusMinor + bs.retainedEarningsMinor) },
    { Section: 'Equity & Liabilities', Line: 'Current Period Profit', Amount: fromMinor(bs.currentYearProfitMinor) },
    { Section: 'Equity & Liabilities', Line: 'Long-Term Borrowings', Amount: fromMinor(bs.longTermBorrowingsMinor) },
    { Section: 'Equity & Liabilities', Line: 'Trade Payables', Amount: fromMinor(bs.tradePayablesMinor) },
    { Section: 'Equity & Liabilities', Line: 'GST / TDS & Statutory Dues', Amount: fromMinor(bs.gstAndTdsLiabilitiesMinor) },
    { Section: 'Equity & Liabilities', Line: 'Other Current Liabilities', Amount: fromMinor(bs.outstandingExpensesMinor + bs.otherCurrentLiabilitiesMinor + bs.shortTermBorrowingsMinor) },
    { Section: 'Equity & Liabilities', Line: 'TOTAL EQUITY & LIABILITIES', Amount: fromMinor(bs.totalEquityAndLiabilitiesMinor) },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bsRows), 'Balance Sheet');

  // Sheet 4: Cash Flow
  const cfRows = [
    { Activity: 'Operating', Line: 'Profit Before Tax', Amount: fromMinor(cf.operatingActivities.pbtMinor) },
    { Activity: 'Operating', Line: 'Add: Depreciation', Amount: fromMinor(cf.operatingActivities.addDepreciationMinor) },
    { Activity: 'Operating', Line: 'Add: Finance Cost', Amount: fromMinor(cf.operatingActivities.addFinanceCostMinor) },
    { Activity: 'Operating', Line: 'Working Capital Changes', Amount: fromMinor(cf.operatingActivities.workingCapitalChangesMinor) },
    { Activity: 'Operating', Line: 'Net Cash from Operating', Amount: fromMinor(cf.operatingActivities.netCashFromOperatingMinor) },
    { Activity: 'Investing', Line: 'Fixed Asset Purchases', Amount: fromMinor(cf.investingActivities.fixedAssetPurchasesMinor) },
    { Activity: 'Financing', Line: 'Borrowings / Equity / Interest', Amount: fromMinor(cf.financingActivities.netCashFromFinancingMinor) },
    { Activity: 'Summary', Line: 'Opening Cash & Bank', Amount: fromMinor(cf.openingCashAndBankMinor) },
    { Activity: 'Summary', Line: 'Closing Cash & Bank', Amount: fromMinor(cf.closingCashAndBankMinor) },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cfRows), 'Cash Flow');

  // Sheet 5: GST & TDS
  const gstRows = [
    { Head: 'Output CGST', Amount: fromMinor(gst.outputCgstMinor) },
    { Head: 'Output SGST', Amount: fromMinor(gst.outputSgstMinor) },
    { Head: 'Output IGST', Amount: fromMinor(gst.outputIgstMinor) },
    { Head: 'Input CGST ITC', Amount: fromMinor(gst.inputCgstMinor) },
    { Head: 'Input SGST ITC', Amount: fromMinor(gst.inputSgstMinor) },
    { Head: 'Input IGST ITC', Amount: fromMinor(gst.inputIgstMinor) },
    { Head: 'Net GST Payable', Amount: fromMinor(gst.netGstPayableMinor) },
    { Head: 'TDS Payable', Amount: fromMinor(gst.tdsPayableMinor) },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(gstRows), 'GST & TDS');

  // Sheet 6: Journal Register
  const jRows = vouchers
    .filter((v) => v.fyLabel === fyLabel)
    .map((v) => ({
      Voucher: v.voucherNumber,
      Date: v.date,
      Type: v.voucherType,
      Party: v.partyName || '',
      Invoice: v.invoiceNumber || '',
      Status: v.status,
      Debit: fromMinor(v.totalDebitMinor),
      Credit: fromMinor(v.totalCreditMinor),
      Narration: v.narration,
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(jRows), 'Journal Register');

  const safeName = `${company.name.replace(/[^a-zA-Z0-9]+/g, '_')}_${fyLabel.replace(/\s+/g, '_')}.xlsx`;
  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  triggerDownload(
    new Blob([arrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    safeName
  );
}

// --- Parse CSV / Excel Bank Statements Client-Side ---

export async function parseBankStatementSpreadsheet(file: File): Promise<BankStatementLine[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const pick = (row: Record<string, unknown>, candidates: string[]) => {
    for (const key of Object.keys(row)) {
      const lower = key.toLowerCase();
      if (candidates.some((c) => lower.includes(c))) return row[key];
    }
    return '';
  };

  const lines: BankStatementLine[] = [];
  json.forEach((row, idx) => {
    const rawDate = String(pick(row, ['date', 'txn', 'value'])).trim();
    const description = String(pick(row, ['desc', 'narration', 'particular', 'detail', 'memo'])).trim();
    if (!description && !rawDate) return;

    const debit = toMinor(String(pick(row, ['debit', 'withdraw', 'dr', 'out']) || 0));
    const credit = toMinor(String(pick(row, ['credit', 'deposit', 'cr', 'in']) || 0));
    const balanceRaw = pick(row, ['balance', 'closing']);
    const dateIso = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? rawDate
      : new Date().toISOString().slice(0, 10);

    lines.push({
      id: `bsl_imp_${Date.now()}_${idx}`,
      date: dateIso,
      description: description || `Row ${idx + 1}`,
      reference: String(pick(row, ['ref', 'chq', 'utr']) || ''),
      debitMinor: Math.max(0, debit),
      creditMinor: Math.max(0, credit),
      balanceMinor: balanceRaw !== '' ? toMinor(String(balanceRaw)) : undefined,
      matchStatus: 'unmatched',
    });
  });

  return lines;
}

// --- Real PDF Export via pdf-lib ---

export async function exportStatementPdf(params: {
  company: AccountantCompany;
  title: string;
  fyLabel: string;
  sections: Array<{ heading: string; rows: Array<{ label: string; value: string; bold?: boolean }> }>;
  footerNote?: string;
}) {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595;
  const pageHeight = 842;
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 48;

  const ensureSpace = (needed: number) => {
    if (y - needed < 48) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - 48;
    }
  };

  // Header
  page.drawText(params.company.legalName || params.company.name, {
    x: 44,
    y,
    size: 16,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  y -= 18;
  page.drawText(
    `${params.title}  |  ${params.fyLabel}  |  ${params.company.framework}  |  ${params.company.currency}`,
    { x: 44, y, size: 10, font, color: rgb(0.32, 0.37, 0.48) }
  );
  if (params.company.gstin) {
    y -= 14;
    page.drawText(`GSTIN: ${params.company.gstin}   PAN: ${params.company.pan || '—'}`, {
      x: 44,
      y,
      size: 9,
      font,
      color: rgb(0.4, 0.45, 0.55),
    });
  }
  y -= 12;
  page.drawLine({
    start: { x: 44, y },
    end: { x: pageWidth - 44, y },
    thickness: 1,
    color: rgb(0.82, 0.85, 0.9),
  });
  y -= 20;

  for (const sec of params.sections) {
    ensureSpace(36);
    page.drawText(sec.heading, {
      x: 44,
      y,
      size: 11,
      font: bold,
      color: rgb(0.12, 0.18, 0.35),
    });
    y -= 16;

    for (const r of sec.rows) {
      ensureSpace(18);
      const useFont = r.bold ? bold : font;
      const safeLabel = r.label.replace(/[^\x20-\x7E]/g, '').slice(0, 72);
      const safeVal = r.value.replace(/₹/g, 'INR ').replace(/[^\x20-\x7E]/g, '');
      page.drawText(safeLabel, { x: 52, y, size: 9.5, font: useFont, color: rgb(0.12, 0.16, 0.23) });
      const valWidth = useFont.widthOfTextAtSize(safeVal, 9.5);
      page.drawText(safeVal, {
        x: pageWidth - 48 - valWidth,
        y,
        size: 9.5,
        font: useFont,
        color: rgb(0.06, 0.09, 0.16),
      });
      y -= 15;
    }
    y -= 10;
  }

  ensureSpace(32);
  page.drawText(
    (params.footerNote || 'Generated by M2M AI Accountant — Deterministic double-entry ledger output. Review with a qualified CA before statutory filing.').replace(/[^\x20-\x7E]/g, ''),
    { x: 44, y: 30, size: 8, font, color: rgb(0.45, 0.5, 0.58) }
  );

  const bytes = await pdfDoc.save();
  const safeName = `${params.title.replace(/[^a-zA-Z0-9]+/g, '_')}_${params.fyLabel.replace(/\s+/g, '_')}.pdf`;
  triggerDownload(new Blob([bytes as BlobPart], { type: 'application/pdf' }), safeName);
}

// --- Real PowerPoint (.pptx) Board Meeting Deck Generator ---

export async function exportBoardMeetingPptx(params: {
  company: AccountantCompany;
  fyLabel: string;
  pnl: TradingAndPnLReport;
  bs: BalanceSheetReport;
  cf: CashFlowReport;
  ratios: RatiosAndHealthReport;
  gst: GstTdsSummary;
  narrative?: {
    executiveSummary: string;
    revenueCommentary: string;
    profitabilityAndMargins: string;
    liquidityAndWorkingCapital: string;
    keyRisks: string[];
    strategicRecommendations: string[];
    boardDecisionsRequired: string[];
    forecastAssumptions: string;
  } | null;
}) {
  const { company, fyLabel, pnl, bs, cf, ratios, gst, narrative } = params;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'M2M AI Accountant';
  pptx.title = `${company.name} — Board Report (${fyLabel})`;

  const fmt = (m: number) => formatMoney(m, company.currency).replace(/₹/g, 'INR ');

  // Slide 1: Cover
  const s1 = pptx.addSlide();
  s1.background = { color: '0F172A' };
  s1.addText('BOARD FINANCIAL BRIEFING', {
    x: 0.7,
    y: 1.4,
    w: 11,
    h: 0.4,
    fontSize: 13,
    bold: true,
    color: '38BDF8',
  });
  s1.addText(company.legalName || company.name, {
    x: 0.7,
    y: 2.0,
    w: 11.5,
    h: 1.0,
    fontSize: 34,
    bold: true,
    color: 'FFFFFF',
  });
  s1.addText(
    `${fyLabel}  ·  ${company.framework}  ·  Currency: ${company.currency}${company.isSample ? '  ·  SAMPLE DATA' : ''}`,
    { x: 0.7, y: 3.1, w: 11, h: 0.5, fontSize: 15, color: 'CBD5E1' }
  );
  s1.addText('Prepared from verified deterministic double-entry ledger records.', {
    x: 0.7,
    y: 6.4,
    w: 11,
    h: 0.4,
    fontSize: 11,
    color: '94A3B8',
  });

  // Slide 2: Executive KPI Summary
  const s2 = pptx.addSlide();
  s2.addText(`Executive Summary — ${fyLabel}`, { x: 0.6, y: 0.4, w: 12, h: 0.5, fontSize: 22, bold: true, color: '0F172A' });
  const kpis = [
    ['Net Revenue', fmt(pnl.revenueNetMinor)],
    ['Gross Profit', `${fmt(pnl.grossProfitMinor)} (${pnl.grossMarginPct.toFixed(1)}%)`],
    ['Net Profit (PAT)', `${fmt(pnl.patMinor)} (${pnl.netMarginPct.toFixed(1)}%)`],
    ['Cash & Bank', fmt(bs.cashMinor + bs.bankMinor)],
    ['Total Assets', fmt(bs.totalAssetsMinor)],
    ['Health Score', `${ratios.healthScore} / 100`],
  ];
  kpis.forEach(([label, val], idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    s2.addShape(pptx.ShapeType.rect, {
      x: 0.6 + col * 4.1,
      y: 1.2 + row * 1.4,
      w: 3.8,
      h: 1.15,
      fill: { color: 'F8FAFC' },
      line: { color: 'CBD5E1', width: 1 },
    });
    s2.addText(label, { x: 0.8 + col * 4.1, y: 1.38 + row * 1.4, w: 3.4, h: 0.3, fontSize: 11, color: '64748B' });
    s2.addText(val, { x: 0.8 + col * 4.1, y: 1.72 + row * 1.4, w: 3.4, h: 0.45, fontSize: 18, bold: true, color: '0F172A' });
  });
  s2.addText(
    narrative?.executiveSummary ||
      `During ${fyLabel}, ${company.name} recorded Net Revenue of ${fmt(pnl.revenueNetMinor)} and Profit After Tax of ${fmt(pnl.patMinor)}. Balance sheet integrity is ${bs.balanced ? 'verified balanced' : 'out of balance'}.`,
    { x: 0.6, y: 4.3, w: 12.1, h: 2.2, fontSize: 13, color: '334155', valign: 'top' }
  );

  // Slide 3: Profit & Loss Table
  const s3 = pptx.addSlide();
  s3.addText('Profit & Loss Statement', { x: 0.6, y: 0.4, w: 12, h: 0.5, fontSize: 22, bold: true, color: '0F172A' });
  s3.addTable(
    [
      [{ text: 'Line Item', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF' } }, { text: 'Amount', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF', align: 'right' } }],
      ['Revenue from Operations (Net)', fmt(pnl.revenueNetMinor)],
      ['Cost of Goods Sold (COGS)', fmt(pnl.cogsMinor)],
      ['Gross Profit', fmt(pnl.grossProfitMinor)],
      ['Other Income', fmt(pnl.otherIncomeMinor)],
      ['Operating Expenses (Total)', fmt(pnl.totalIndirectExpensesMinor)],
      ['EBITDA', fmt(pnl.ebitdaMinor)],
      ['Profit Before Tax (PBT)', fmt(pnl.pbtMinor)],
      ['Profit After Tax (PAT)', fmt(pnl.patMinor)],
    ] as PptxGenJS.TableRow[],
    { x: 0.6, y: 1.2, w: 12.0, colW: [8.0, 4.0], border: { pt: 0.5, color: 'CBD5E1' }, fontSize: 13 }
  );

  // Slide 4: Balance Sheet Summary
  const s4 = pptx.addSlide();
  s4.addText('Balance Sheet Snapshot', { x: 0.6, y: 0.4, w: 12, h: 0.5, fontSize: 22, bold: true, color: '0F172A' });
  s4.addTable(
    [
      [{ text: 'Assets', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF' } }, { text: 'Amount', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF', align: 'right' } }],
      ['Net Fixed Assets', fmt(bs.fixedAssetsNetBlockMinor)],
      ['Inventory', fmt(bs.inventoryMinor)],
      ['Trade Receivables', fmt(bs.tradeReceivablesMinor)],
      ['Cash & Bank', fmt(bs.cashMinor + bs.bankMinor)],
      ['Other Current Assets & ITC', fmt(bs.otherCurrentAssetsMinor + bs.loansAndAdvancesMinor + bs.investmentsMinor)],
      [{ text: 'Total Assets', options: { bold: true } }, { text: fmt(bs.totalAssetsMinor), options: { bold: true, align: 'right' } }],
    ] as PptxGenJS.TableRow[],
    { x: 0.6, y: 1.2, w: 5.8, colW: [3.6, 2.2], border: { pt: 0.5, color: 'CBD5E1' }, fontSize: 12 }
  );
  s4.addTable(
    [
      [{ text: 'Equity & Liabilities', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF' } }, { text: 'Amount', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF', align: 'right' } }],
      ['Share Capital & Reserves', fmt(bs.shareCapitalMinor + bs.reservesAndSurplusMinor + bs.retainedEarningsMinor)],
      ['Current Period Profit', fmt(bs.currentYearProfitMinor)],
      ['Long-Term Borrowings', fmt(bs.longTermBorrowingsMinor)],
      ['Trade Payables', fmt(bs.tradePayablesMinor)],
      ['GST / TDS & Other Current Liab.', fmt(bs.gstAndTdsLiabilitiesMinor + bs.outstandingExpensesMinor + bs.otherCurrentLiabilitiesMinor + bs.shortTermBorrowingsMinor)],
      [{ text: 'Total Equity & Liab.', options: { bold: true } }, { text: fmt(bs.totalEquityAndLiabilitiesMinor), options: { bold: true, align: 'right' } }],
    ] as PptxGenJS.TableRow[],
    { x: 6.8, y: 1.2, w: 5.8, colW: [3.6, 2.2], border: { pt: 0.5, color: 'CBD5E1' }, fontSize: 12 }
  );

  // Slide 5: Cash Flow & Key Ratios
  const s5 = pptx.addSlide();
  s5.addText('Cash Flow & Financial Ratios', { x: 0.6, y: 0.4, w: 12, h: 0.5, fontSize: 22, bold: true, color: '0F172A' });
  s5.addTable(
    [
      [{ text: 'Cash Flow Activity', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF' } }, { text: 'Amount', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF', align: 'right' } }],
      ['Operating Activities', fmt(cf.operatingActivities.netCashFromOperatingMinor)],
      ['Investing Activities', fmt(cf.investingActivities.netCashFromInvestingMinor)],
      ['Financing Activities', fmt(cf.financingActivities.netCashFromFinancingMinor)],
      ['Closing Cash & Bank', fmt(cf.closingCashAndBankMinor)],
    ] as PptxGenJS.TableRow[],
    { x: 0.6, y: 1.2, w: 5.8, border: { pt: 0.5, color: 'CBD5E1' }, fontSize: 12 }
  );
  s5.addTable(
    [
      [{ text: 'Key Ratio', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF' } }, { text: 'Value', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF', align: 'right' } }],
      ['Current Ratio', `${ratios.currentRatio.toFixed(2)}x`],
      ['Quick Ratio', `${ratios.quickRatio.toFixed(2)}x`],
      ['Debt / Equity', `${ratios.debtToEquity.toFixed(2)}x`],
      ['Debtor Days / Payable Days', `${ratios.receivableDays} / ${ratios.payableDays} days`],
      ['Net GST Payable', fmt(gst.netGstPayableMinor)],
    ] as PptxGenJS.TableRow[],
    { x: 6.8, y: 1.2, w: 5.8, border: { pt: 0.5, color: 'CBD5E1' }, fontSize: 12 }
  );

  // Slide 6: Risks, Actions & Board Decisions
  const s6 = pptx.addSlide();
  s6.addText('Risks, Recommendations & Board Decisions', { x: 0.6, y: 0.4, w: 12, h: 0.5, fontSize: 22, bold: true, color: '0F172A' });
  const risks = narrative?.keyRisks?.length ? narrative.keyRisks : ['Monitor trade receivable ageing beyond 60 days.', 'Verify ITC eligibility before GSTR-3B filing.', 'Review fixed asset depreciation schedules for tax timing differences.'];
  const recs = narrative?.strategicRecommendations?.length ? narrative.strategicRecommendations : ['Maintain working capital reserve above 3 months of operating burn.', 'Enforce maker-checker sign-off on manual journals above threshold.'];
  const decisions = narrative?.boardDecisionsRequired?.length ? narrative.boardDecisionsRequired : ['Approve draft financial statements for statutory audit.', 'Ratify capital expenditure budget for next quarter.'];

  s6.addText(`KEY RISKS\n• ${risks.join('\n• ')}`, { x: 0.6, y: 1.2, w: 5.9, h: 2.5, fontSize: 12, color: '334155', valign: 'top' });
  s6.addText(`RECOMMENDATIONS\n• ${recs.join('\n• ')}`, { x: 6.8, y: 1.2, w: 5.8, h: 2.5, fontSize: 12, color: '334155', valign: 'top' });
  s6.addText(`BOARD DECISIONS REQUIRED\n• ${decisions.join('\n• ')}`, { x: 0.6, y: 4.1, w: 12.0, h: 2.0, fontSize: 12.5, color: '0F172A', valign: 'top' });
  s6.addText(
    narrative?.forecastAssumptions || 'Disclaimer: Projections and recommendations are planning estimates; statutory filings require independent CA review.',
    { x: 0.6, y: 6.3, w: 12.0, h: 0.5, fontSize: 10, color: '64748B' }
  );

  const safeName = `${company.name.replace(/[^a-zA-Z0-9]+/g, '_')}_Board_Deck_${fyLabel.replace(/\s+/g, '_')}.pptx`;
  await pptx.writeFile({ fileName: safeName });
}

// --- Full JSON Backup ---

export function exportCompanyBackupJson(payload: {
  company: AccountantCompany;
  ledgers: LedgerAccount[];
  vouchers: VoucherRecord[];
  [key: string]: unknown;
}) {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...payload }, null, 2)], {
    type: 'application/json',
  });
  triggerDownload(blob, `${payload.company.name.replace(/[^a-zA-Z0-9]+/g, '_')}_backup.json`);
}
