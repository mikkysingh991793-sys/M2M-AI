import React, { useState } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  Plus,
  Presentation,
  Send,
  ShieldCheck,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  CURRENCY_META,
  FRAMEWORK_META,
  type AccountantAuditLog,
  type AccountantCompany,
  type AccountingFramework,
  type BankStatementRecord,
  type FinancialYearRecord,
  type FixedAssetRecord,
  type LedgerAccount,
  type SupportedCurrency,
  type VoucherRecord,
} from '../../../shared/accountingCatalog';
import {
  computeAgeing,
  computeDepreciationSchedule,
  formatMoney,
  fromMinor,
  reconcileBankStatement,
  toMinor,
  type AuditFinding,
  type BalanceSheetReport,
  type CashFlowReport,
  type GstTdsSummary,
  type RatiosAndHealthReport,
  type TradingAndPnLReport,
  type TrialBalanceReport,
} from '../../../shared/accountingEngine';
import {
  exportBoardMeetingPptx,
  exportCompanyBackupJson,
  exportFinancialWorkbookXlsx,
  exportStatementPdf,
  parseBankStatementSpreadsheet,
} from '../../lib/accountantExports';
import { makeId } from '../../lib/accountantFirestore';
import { HorizontalBarList, MoneyText, SectionHeader, StatCell } from './AccountantShared';

export function FixedAssetsView({
  company,
  fyLabel,
  assets,
  onSaveAsset,
}: {
  company: AccountantCompany;
  fyLabel: string;
  assets: FixedAssetRecord[];
  onSaveAsset: (a: FixedAssetRecord) => Promise<void>;
}) {
  const schedule = computeDepreciationSchedule(assets, fyLabel, company.fyStartMonth);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<FixedAssetRecord['category']>('machinery');
  const [cost, setCost] = useState('');
  const [life, setLife] = useState('10');
  const [method, setMethod] = useState<'SLM' | 'WDV'>('SLM');
  const [itRate, setItRate] = useState('15');
  const [capDate, setCapDate] = useState(new Date().toISOString().slice(0, 10));

  const addAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || toMinor(cost) <= 0) return;
    const now = new Date().toISOString();
    const costMinor = toMinor(cost);
    await onSaveAsset({
      id: makeId('fa'),
      companyId: company.id,
      ownerUid: company.ownerUid,
      assetCode: `FA-${category.slice(0, 2).toUpperCase()}-${String(assets.length + 1).padStart(3, '0')}`,
      name: name.trim(),
      category,
      purchaseDate: capDate,
      capitalizationDate: capDate,
      costMinor,
      residualValueMinor: Math.round(costMinor * 0.05),
      usefulLifeYears: Math.max(1, Number(life) || 10),
      companiesActMethod: method,
      incomeTaxBlockRate: Number(itRate) || 15,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    setName('');
    setCost('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Fixed Assets & Depreciation Register"
        subtitle={`${fyLabel} · Separate Companies Act (SLM/WDV) vs Income Tax Act (WDV Block) schedules`}
        actions={
          <button
            type="button"
            onClick={() => setShowAdd((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" /> Add Fixed Asset
          </button>
        }
      />

      {showAdd && (
        <form onSubmit={addAsset} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 grid gap-3 sm:grid-cols-3">
          <input required placeholder="Asset name (e.g. CNC Lathe)" value={name} onChange={(e) => setName(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm" />
          <select value={category} onChange={(e) => setCategory(e.target.value as FixedAssetRecord['category'])} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm">
            <option value="machinery">Machinery</option>
            <option value="computers">Computers & IT</option>
            <option value="vehicles">Vehicles</option>
            <option value="furniture">Furniture</option>
            <option value="building">Building</option>
          </select>
          <input required type="number" step="0.01" placeholder="Cost" value={cost} onChange={(e) => setCost(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm font-mono" />
          <input type="date" value={capDate} onChange={(e) => setCapDate(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm" />
          <select value={method} onChange={(e) => setMethod(e.target.value as 'SLM' | 'WDV')} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm">
            <option value="SLM">Companies Act: SLM</option>
            <option value="WDV">Companies Act: WDV</option>
          </select>
          <div className="flex gap-2">
            <input type="number" placeholder="Life yrs" value={life} onChange={(e) => setLife(e.target.value)} className="w-1/2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm" />
            <input type="number" placeholder="IT % rate" value={itRate} onChange={(e) => setItRate(e.target.value)} className="w-1/2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm" />
          </div>
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-3 py-1.5 text-xs rounded bg-indigo-600 text-white font-medium">Save Asset</button>
          </div>
        </form>
      )}

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50 dark:bg-slate-900">
              <th className="py-2.5 px-3 text-left font-medium">Code / Asset</th>
              <th className="py-2.5 px-3 text-right font-medium">Cost</th>
              <th className="py-2.5 px-3 text-left font-medium">Co. Act Method</th>
              <th className="py-2.5 px-3 text-right font-medium">Co. Act Dep ({fyLabel})</th>
              <th className="py-2.5 px-3 text-right font-medium">Book NBV</th>
              <th className="py-2.5 px-3 text-right font-medium">IT Act Rate / Dep</th>
              <th className="py-2.5 px-3 text-right font-medium">IT WDV</th>
              <th className="py-2.5 px-3 text-right font-medium">Timing Diff</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
            {schedule.length === 0 && (
              <tr><td colSpan={8} className="py-8 text-center text-slate-500">No fixed assets registered yet.</td></tr>
            )}
            {schedule.map((row) => (
              <tr key={row.assetId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="py-2 px-3">
                  <div className="font-medium text-slate-900 dark:text-slate-100">{row.name}</div>
                  <div className="text-[11px] font-mono text-slate-500">{row.assetCode} · {row.category}</div>
                </td>
                <td className="py-2 px-3 text-right"><MoneyText minor={row.costMinor} currency={company.currency} /></td>
                <td className="py-2 px-3">{row.companiesActMethod} ({row.usefulLifeYears}y)</td>
                <td className="py-2 px-3 text-right"><MoneyText minor={row.companiesActAnnualDepMinor} currency={company.currency} /></td>
                <td className="py-2 px-3 text-right font-medium"><MoneyText minor={row.companiesActNetBookMinor} currency={company.currency} /></td>
                <td className="py-2 px-3 text-right">
                  {row.incomeTaxBlockRate}% · <MoneyText minor={row.incomeTaxAnnualDepMinor} currency={company.currency} />
                </td>
                <td className="py-2 px-3 text-right"><MoneyText minor={row.incomeTaxWdvMinor} currency={company.currency} /></td>
                <td className="py-2 px-3 text-right"><MoneyText minor={row.timingDifferenceMinor} currency={company.currency} colorize /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BankReconciliationView({
  company,
  ledgers,
  vouchers,
  tb,
  bankStatements,
  onSaveStatement,
}: {
  company: AccountantCompany;
  ledgers: LedgerAccount[];
  vouchers: VoucherRecord[];
  tb: TrialBalanceReport;
  bankStatements: BankStatementRecord[];
  onSaveStatement: (stmt: BankStatementRecord, action: 'bank_statement_imported' | 'bank_line_matched') => Promise<void>;
}) {
  const bankLedgers = ledgers.filter((l) => l.group === 'asset_cash_bank' && l.name.toLowerCase().includes('bank'));
  const activeStmt = bankStatements[0];
  const tbRow = activeStmt ? tb.rows.find((r) => r.ledgerId === activeStmt.bankLedgerId) : undefined;
  const bookClosing = tbRow ? tbRow.closingDebitMinor - tbRow.closingCreditMinor : 0;

  const recon = activeStmt
    ? reconcileBankStatement(activeStmt.lines, activeStmt.bankLedgerId, vouchers, bookClosing, activeStmt.closingBalanceMinor)
    : null;

  const handleImport = async (file: File | null) => {
    if (!file || bankLedgers.length === 0) return;
    const lines = await parseBankStatementSpreadsheet(file);
    if (lines.length === 0) return;
    const now = new Date().toISOString();
    const stmt: BankStatementRecord = {
      id: makeId('bs'),
      companyId: company.id,
      ownerUid: company.ownerUid,
      bankLedgerId: bankLedgers[0].id,
      bankLedgerName: bankLedgers[0].name,
      fileName: file.name,
      periodStart: lines[0].date,
      periodEnd: lines[lines.length - 1].date,
      openingBalanceMinor: bookClosing,
      closingBalanceMinor: lines[lines.length - 1].balanceMinor ?? bookClosing,
      lines,
      createdAt: now,
      updatedAt: now,
    };
    await onSaveStatement(stmt, 'bank_statement_imported');
  };

  const confirmMatch = async (lineId: string, voucherId: string) => {
    if (!activeStmt) return;
    const updated: BankStatementRecord = {
      ...activeStmt,
      lines: activeStmt.lines.map((l) =>
        l.id === lineId ? { ...l, matchStatus: 'matched', matchedVoucherId: voucherId } : l
      ),
    };
    await onSaveStatement(updated, 'bank_line_matched');
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Bank Reconciliation (BRS)"
        subtitle="Import CSV or Excel bank statements · Suggested matches always require human confirmation"
        actions={
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500">
            <Upload className="h-3.5 w-3.5" /> Import CSV / Excel
            <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => handleImport(e.target.files?.[0] || null)} />
          </label>
        }
      />

      {activeStmt && recon ? (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            <StatCell label="Book Balance" value={<MoneyText minor={recon.bookClosingMinor} currency={company.currency} compact />} meta={activeStmt.bankLedgerName} />
            <StatCell label="Bank Statement Balance" value={<MoneyText minor={recon.bankClosingMinor} currency={company.currency} compact />} meta={activeStmt.fileName} />
            <StatCell label="BRS Difference" value={<MoneyText minor={recon.brsDifferenceMinor} currency={company.currency} compact colorize />} meta="Requires review" />
            <StatCell label="Unmatched Bank Charges" value={<MoneyText minor={recon.bankChargesSuggestedMinor} currency={company.currency} compact />} meta="Suggested adjustment" />
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50 dark:bg-slate-900">
                  <th className="py-2.5 px-3 text-left font-medium">Date</th>
                  <th className="py-2.5 px-3 text-left font-medium">Description</th>
                  <th className="py-2.5 px-3 text-right font-medium">Withdrawal (Dr)</th>
                  <th className="py-2.5 px-3 text-right font-medium">Deposit (Cr)</th>
                  <th className="py-2.5 px-3 text-left font-medium">Status / Match</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {activeStmt.lines.map((line) => {
                  const sug = recon.suggestedMatches.find((m) => m.lineId === line.id);
                  return (
                    <tr key={line.id}>
                      <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">{line.date}</td>
                      <td className="py-2 px-3">{line.description}</td>
                      <td className="py-2 px-3 text-right">{line.debitMinor > 0 ? <MoneyText minor={line.debitMinor} currency={company.currency} /> : '—'}</td>
                      <td className="py-2 px-3 text-right">{line.creditMinor > 0 ? <MoneyText minor={line.creditMinor} currency={company.currency} /> : '—'}</td>
                      <td className="py-2 px-3">
                        {line.matchStatus === 'matched' ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium">Matched</span>
                        ) : sug ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-amber-700 dark:text-amber-400">{sug.reason} ({sug.confidence}%)</span>
                            <button
                              type="button"
                              onClick={() => confirmMatch(line.id, sug.voucherId)}
                              className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-medium"
                            >
                              Confirm Match
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-500">Unmatched — review</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
          Import a CSV or Excel bank statement to start reconciling against your bank ledger.
        </div>
      )}
    </div>
  );
}

export function GstTaxView({ company, fyLabel, gst }: { company: AccountantCompany; fyLabel: string; gst: GstTdsSummary }) {
  return (
    <div className="space-y-5">
      <SectionHeader
        title="GST, ITC & TDS Compliance"
        subtitle={`${fyLabel} · Preparation schedules only — verify and file on the authorized GST / TRACES portal with your CA`}
      />
      <div className="grid gap-4 sm:grid-cols-4">
        <StatCell label="Output GST Liability" value={<MoneyText minor={gst.outputTotalMinor} currency={company.currency} compact />} meta={`CGST ${formatMoney(gst.outputCgstMinor, company.currency, { compact: true })} · SGST ${formatMoney(gst.outputSgstMinor, company.currency, { compact: true })} · IGST ${formatMoney(gst.outputIgstMinor, company.currency, { compact: true })}`} />
        <StatCell label="Input Tax Credit (ITC)" value={<MoneyText minor={gst.inputTotalMinor} currency={company.currency} compact />} meta="Eligible & claimed input pool" />
        <StatCell label="Net GST Payable" value={<MoneyText minor={gst.netGstPayableMinor} currency={company.currency} compact />} meta={gst.itcCarryForwardMinor > 0 ? `ITC Carry-fwd: ${formatMoney(gst.itcCarryForwardMinor, company.currency, { compact: true })}` : 'GSTR-3B estimate'} />
        <StatCell label="TDS Payable" value={<MoneyText minor={gst.tdsPayableMinor} currency={company.currency} compact />} meta={`${gst.tdsBySection.length} section(s) active`} />
      </div>

      {gst.complianceWarnings.length > 0 && (
        <div className="rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-1 text-xs text-amber-800 dark:text-amber-300">
          {gst.complianceWarnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2"><AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />{w}</div>
          ))}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2">
          <h3 className="text-sm font-semibold">GSTR-1 Outward Supplies Prep</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 text-left">Invoice / Party</th>
                  <th className="py-2 text-left">GSTIN</th>
                  <th className="py-2 text-right">Taxable</th>
                  <th className="py-2 text-right">Total GST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {gst.gstr1OutwardRows.map((r, i) => (
                  <tr key={i}>
                    <td className="py-2">{r.invoiceNumber} · {r.partyName}</td>
                    <td className="py-2 font-mono">{r.gstin}</td>
                    <td className="py-2 text-right"><MoneyText minor={r.taxableMinor} currency={company.currency} /></td>
                    <td className="py-2 text-right"><MoneyText minor={r.cgstMinor + r.sgstMinor + r.igstMinor} currency={company.currency} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2">
          <h3 className="text-sm font-semibold">GSTR-2B ITC Reconciliation Prep</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 text-left">Bill / Vendor</th>
                  <th className="py-2 text-left">GSTIN</th>
                  <th className="py-2 text-right">ITC</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {gst.gstr2bItcRows.map((r, i) => (
                  <tr key={i}>
                    <td className="py-2">{r.invoiceNumber} · {r.partyName}</td>
                    <td className="py-2 font-mono">{r.gstin}</td>
                    <td className="py-2 text-right"><MoneyText minor={r.cgstMinor + r.sgstMinor + r.igstMinor} currency={company.currency} /></td>
                    <td className={`py-2 text-right font-medium ${r.itcEligible ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {r.itcEligible ? 'Eligible' : 'Review'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FinancialAnalysisView({
  company,
  fyLabel,
  ratios,
  vouchers,
}: {
  company: AccountantCompany;
  fyLabel: string;
  ratios: RatiosAndHealthReport;
  vouchers: VoucherRecord[];
}) {
  const ar = computeAgeing(vouchers, 'receivables', new Date().toISOString().slice(0, 10));
  const ap = computeAgeing(vouchers, 'payables', new Date().toISOString().slice(0, 10));

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Financial Analysis & Ratios"
        subtitle={`${fyLabel} · Transparent rule-based health score: ${ratios.healthScore} / 100`}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCell label="Current Ratio" value={`${ratios.currentRatio.toFixed(2)}x`} meta={`Quick Ratio: ${ratios.quickRatio.toFixed(2)}x`} />
        <StatCell label="Debt / Equity" value={`${ratios.debtToEquity.toFixed(2)}x`} meta="Target <= 1.2x" />
        <StatCell label="ROE / ROA" value={`${ratios.returnOnEquityPct.toFixed(1)}%`} meta={`ROA: ${ratios.returnOnAssetsPct.toFixed(1)}%`} />
        <StatCell label="Cash Runway" value={`${ratios.cashRunwayMonths} mo`} meta={`Working Cap: ${formatMoney(ratios.workingCapitalMinor, company.currency, { compact: true })}`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-3">
          <h3 className="text-sm font-semibold">Health Score Breakdown (Transparent Formula)</h3>
          <HorizontalBarList
            items={ratios.healthBreakdown.map((h) => ({
              label: `${h.metric} (${h.note})`,
              valueText: `${h.score} / ${h.maxScore}`,
              pct: (h.score / h.maxScore) * 100,
              tone: h.score / h.maxScore >= 0.75 ? 'emerald' : h.score / h.maxScore >= 0.5 ? 'amber' : 'rose',
            }))}
          />
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-3">
          <h3 className="text-sm font-semibold">Working Capital Cycle</h3>
          <HorizontalBarList
            items={[
              { label: 'Debtor Collection Days', valueText: `${ratios.receivableDays} days`, pct: Math.min(100, ratios.receivableDays), tone: 'indigo' },
              { label: 'Inventory Holding Days', valueText: `${ratios.inventoryDays} days`, pct: Math.min(100, ratios.inventoryDays), tone: 'amber' },
              { label: 'Creditor Payment Days', valueText: `${ratios.payableDays} days`, pct: Math.min(100, ratios.payableDays), tone: 'slate' },
            ]}
          />
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            Trade Receivables invoices: {ar.length} parties · Trade Payables invoices: {ap.length} vendors
          </div>
        </div>
      </div>
    </div>
  );
}

export function AiCfoView({
  company,
  fyLabel,
  verifiedSnapshot,
  authTokenGetter,
  onNavigateModule,
}: {
  company: AccountantCompany;
  fyLabel: string;
  verifiedSnapshot: Record<string, unknown>;
  authTokenGetter: () => Promise<string | null>;
  onNavigateModule?: (moduleId: string) => void;
}) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastActionNote, setLastActionNote] = useState<string | null>(null);
  const [messages, setMessages] = useState<Array<{
    q: string;
    answer: string;
    verifiedFiguresCited: string[];
    estimatesAndAssumptions: string[];
    riskWarnings: string[];
    recommendedActions: string[];
  }>>([]);

  const detectQuickAction = (raw: string): { moduleId: string; label: string } | null => {
    const lower = raw.toLowerCase();
    if (/(open|go to|show|generate|prepare)\s+(my\s+)?trial balance/.test(lower)) return { moduleId: 'trial_balance', label: 'Trial Balance' };
    if (/(open|go to|show|generate|prepare)\s+(my\s+|annual\s+)?balance sheet/.test(lower)) return { moduleId: 'balance_sheet', label: 'Balance Sheet' };
    if (/(open|go to|show|generate|prepare)\s+(my\s+)?trading account/.test(lower)) return { moduleId: 'trading', label: 'Trading Account' };
    if (/(open|go to|show|generate|prepare)\s+(my\s+)?(profit\s*&?\s*loss|p&l)/.test(lower)) return { moduleId: 'pnl', label: 'Profit & Loss' };
    if (/(open|go to|show|create)\s+(a\s+)?(machinery\s+)?depreciation|fixed asset/.test(lower)) return { moduleId: 'fixed_assets', label: 'Fixed Assets & Depreciation' };
    if (/duplicate\s+invoice|audit\s+error|find\s+duplicate/.test(lower)) return { moduleId: 'audit', label: 'Audit Centre (13-Rule Duplicate Check)' };
    if (/board\s+(meeting\s+)?(report|presentation|deck)/.test(lower)) return { moduleId: 'board_reports', label: 'Board Meeting Reports Studio' };
    if (/upload\s+(this\s+)?(purchase\s+)?bill|scan\s+(document|invoice|bill)/.test(lower)) return { moduleId: 'scanner', label: 'AI Document Scanner' };
    if (/inventory|stock\s+register|fifo|warehouse/.test(lower)) return { moduleId: 'inventory', label: 'Inventory & Stock Accounting' };
    if (/outstanding\s+payment|overdue\s+customer|receivable/.test(lower)) return { moduleId: 'customers', label: 'Customers & Receivables' };
    if (/vendor|supplier|payable/.test(lower)) return { moduleId: 'suppliers', label: 'Suppliers & Payables' };
    if (/bank\s+recon/.test(lower)) return { moduleId: 'bank_recon', label: 'Bank Reconciliation' };
    return null;
  };

  const ask = async (customQ?: string) => {
    const q = (customQ || question).trim();
    if (!q) return;

    const matchedAction = detectQuickAction(q);
    if (matchedAction && onNavigateModule && /^(open|go to|take me to)\s+/i.test(q)) {
      setLastActionNote(`Executed action: Opened ${matchedAction.label}.`);
      onNavigateModule(matchedAction.moduleId);
      setQuestion('');
      return;
    }

    setLoading(true);
    setError(null);
    setLastActionNote(
      matchedAction
        ? `Quick link ready for "${matchedAction.label}" — asking AI Accountant using verified ${fyLabel} books.`
        : null
    );
    try {
      const token = await authTokenGetter();
      if (!token) throw new Error('Sign in to use the AI Accountant assistant.');
      const resp = await fetch('/api/accountant/ai-cfo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          companyName: company.name,
          currency: company.currency,
          fyLabel,
          framework: company.framework,
          question: q,
          verifiedSnapshot,
          isSampleData: Boolean(company.isSample),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'AI Accountant request failed.');
      setMessages((prev) => [{ q, ...data.result }, ...prev]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="AI Accountant & CFO Command Centre"
        subtitle={`Grounded strictly in verified ${fyLabel} ledger, inventory, tax & AR/AP figures — execute workflows or ask financial questions`}
      />

      <div className="flex flex-wrap gap-2">
        {[
          'What is my net profit, cash position & working capital?',
          'How much GST is payable and what are our key tax risks?',
          'Which expenses or receivable ageing risks need attention?',
          'Can my business afford new machinery this quarter?',
          'Compare profitability and forecast a 15% revenue drop.',
        ].map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={loading}
            onClick={() => ask(prompt)}
            className="text-xs px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
          >
            {prompt}
          </button>
        ))}
      </div>

      {onNavigateModule && (
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className="text-slate-500 py-1 pr-1">Workflow Actions:</span>
          {[
            { id: 'scanner', label: 'Scan Bill' },
            { id: 'trial_balance', label: 'Trial Balance' },
            { id: 'balance_sheet', label: 'Balance Sheet' },
            { id: 'fixed_assets', label: 'Depreciation Schedule' },
            { id: 'audit', label: 'Find Duplicates' },
            { id: 'board_reports', label: 'Board Presentation' },
          ].map((cmd) => (
            <button
              key={cmd.id}
              type="button"
              onClick={() => onNavigateModule(cmd.id)}
              className="rounded border border-cyan-300/70 dark:border-cyan-800 bg-cyan-50/70 dark:bg-cyan-950/30 px-2.5 py-1 font-medium text-cyan-800 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-900/50"
            >
              {cmd.label}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
        className="flex gap-2"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder='Ask or command: "Open trial balance", "What is my net profit?", "How much GST is payable?"'
          className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Ask AI
        </button>
      </form>

      {lastActionNote && <div className="text-xs text-cyan-700 dark:text-cyan-300">{lastActionNote}</div>}
      {error && <div className="text-sm text-rose-600 dark:text-rose-400">{error}</div>}

      <div className="space-y-4">
        {messages.map((m, idx) => (
          <div key={idx} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-3 text-sm">
            <div className="font-semibold text-slate-900 dark:text-slate-100">Q: {m.q}</div>
            <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line">{m.answer}</p>
            <div className="grid gap-3 md:grid-cols-2 text-xs pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <div className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Verified Ledger Figures</div>
                <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                  {m.verifiedFiguresCited.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </div>
              <div>
                <div className="font-semibold text-sky-700 dark:text-sky-400 mb-1">Estimates &amp; Assumptions</div>
                <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                  {m.estimatesAndAssumptions.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </div>
              <div>
                <div className="font-semibold text-amber-700 dark:text-amber-400 mb-1">Risk Warnings</div>
                <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                  {m.riskWarnings.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </div>
              <div>
                <div className="font-semibold text-indigo-700 dark:text-indigo-400 mb-1">Recommended Actions</div>
                <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                  {m.recommendedActions.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BoardReportsView({
  company,
  fyLabel,
  tb,
  pnl,
  bs,
  cf,
  gst,
  ratios,
  vouchers,
  verifiedSnapshot,
  authTokenGetter,
}: {
  company: AccountantCompany;
  fyLabel: string;
  tb: TrialBalanceReport;
  pnl: TradingAndPnLReport;
  bs: BalanceSheetReport;
  cf: CashFlowReport;
  gst: GstTdsSummary;
  ratios: RatiosAndHealthReport;
  vouchers: VoucherRecord[];
  verifiedSnapshot: Record<string, unknown>;
  authTokenGetter: () => Promise<string | null>;
}) {
  const [generating, setGenerating] = useState(false);
  const [narrative, setNarrative] = useState<{
    executiveSummary: string;
    revenueCommentary: string;
    profitabilityAndMargins: string;
    liquidityAndWorkingCapital: string;
    keyRisks: string[];
    strategicRecommendations: string[];
    boardDecisionsRequired: string[];
    forecastAssumptions: string;
  } | null>(null);

  const buildNarrative = async () => {
    setGenerating(true);
    try {
      const token = await authTokenGetter();
      if (!token) return;
      const resp = await fetch('/api/accountant/board-narrative', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ companyName: company.name, currency: company.currency, fyLabel, framework: company.framework, verifiedSnapshot }),
      });
      const data = await resp.json();
      if (resp.ok && data.result) setNarrative(data.result);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Board Meeting Report Generator"
        subtitle="Generate board-ready decks in PowerPoint (.pptx), Excel (.xlsx), and PDF directly from verified financial statements"
        actions={
          <>
            <button type="button" disabled={generating} onClick={buildNarrative} className="rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
              {generating ? 'Drafting...' : 'Draft AI Commentary'}
            </button>
            <button type="button" onClick={() => exportFinancialWorkbookXlsx({ company, fyLabel, tb, pnl, bs, cf, gst, vouchers })} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
              <FileSpreadsheet className="h-3.5 w-3.5" /> Export XLSX
            </button>
            <button
              type="button"
              onClick={() =>
                exportStatementPdf({
                  company,
                  title: 'Board Financial Report',
                  fyLabel,
                  sections: [
                    {
                      heading: 'Executive Summary',
                      rows: [
                        { label: 'Net Revenue', value: formatMoney(pnl.revenueNetMinor, company.currency), bold: true },
                        { label: 'Gross Profit', value: formatMoney(pnl.grossProfitMinor, company.currency) },
                        { label: 'Profit After Tax (PAT)', value: formatMoney(pnl.patMinor, company.currency), bold: true },
                        { label: 'Total Assets', value: formatMoney(bs.totalAssetsMinor, company.currency) },
                        { label: 'Cash & Bank', value: formatMoney(bs.cashMinor + bs.bankMinor, company.currency) },
                        { label: 'Health Score', value: `${ratios.healthScore} / 100` },
                      ],
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <FileText className="h-3.5 w-3.5" /> Export PDF
            </button>
            <button
              type="button"
              onClick={() => exportBoardMeetingPptx({ company, fyLabel, pnl, bs, cf, ratios, gst, narrative })}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Presentation className="h-3.5 w-3.5" /> Export PPTX Deck
            </button>
          </>
        }
      />

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4 text-sm">
        <div>
          <div className="text-xs font-semibold uppercase text-slate-500">Executive Summary</div>
          <p className="mt-1 text-slate-800 dark:text-slate-200">
            {narrative?.executiveSummary ||
              `Board briefing pack for ${company.legalName || company.name} (${fyLabel}). Net Revenue: ${formatMoney(pnl.revenueNetMinor, company.currency)} · Net Profit (PAT): ${formatMoney(pnl.patMinor, company.currency)} · Total Assets: ${formatMoney(bs.totalAssetsMinor, company.currency)} · Balance Sheet: ${bs.balanced ? 'Balanced' : 'Check required'}.`}
          </p>
        </div>
        {narrative && (
          <div className="grid gap-4 md:grid-cols-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Key Risks</div>
              <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-400">{narrative.keyRisks.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Board Decisions Required</div>
              <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-400">{narrative.boardDecisionsRequired.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-3 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500">
          <div><div className="uppercase tracking-wide text-[10px]">Prepared By</div><div className="mt-1 font-medium text-slate-800 dark:text-slate-200">M2M AI Accountant Engine</div></div>
          <div><div className="uppercase tracking-wide text-[10px]">Reviewed By</div><div className="mt-1 font-medium text-slate-800 dark:text-slate-200">Finance Manager / CA</div></div>
          <div><div className="uppercase tracking-wide text-[10px]">Approved By</div><div className="mt-1 font-medium text-slate-800 dark:text-slate-200">Board of Directors</div></div>
        </div>
        <div className="text-[11px] text-slate-500">
          Note: AI-generated commentary and forward-looking forecasts are labeled separately from deterministic ledger figures. Statutory filings and audits require qualified CA sign-off.
        </div>
      </div>
    </div>
  );
}

export function AuditComplianceView({
  findings,
  auditLogs,
  financialYears,
  onToggleFyLock,
}: {
  findings: AuditFinding[];
  auditLogs: AccountantAuditLog[];
  financialYears: FinancialYearRecord[];
  onToggleFyLock: (fy: FinancialYearRecord) => Promise<void>;
}) {
  return (
    <div className="space-y-5">
      <SectionHeader
        title="Audit Trail & Error Detection"
        subtitle={`13 deterministic control checks · ${findings.length} finding(s) · Append-only immutable audit log`}
      />

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck className="h-4 w-4 text-emerald-600" /> Financial Year Period Locking
        </div>
        <div className="flex flex-wrap gap-3">
          {financialYears.map((fy) => (
            <div key={fy.id} className="flex items-center gap-3 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs">
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{fy.label}</div>
                <div className="text-slate-500">{fy.startDate} to {fy.endDate}</div>
              </div>
              <button
                type="button"
                onClick={() => onToggleFyLock(fy)}
                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-600 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {fy.locked ? <><Unlock className="h-3 w-3" /> Unlock</> : <><Lock className="h-3 w-3" /> Lock</>}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2">
        <h3 className="text-sm font-semibold">Accounting Error Findings ({findings.length})</h3>
        {findings.length === 0 ? (
          <div className="text-sm text-emerald-700 dark:text-emerald-400 py-2">All 13 integrity checks passed cleanly.</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {findings.map((f) => (
              <div key={f.id} className="py-2.5 text-xs space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{f.title}</span>
                  <span className={f.severity === 'critical' ? 'text-rose-600 font-medium' : f.severity === 'warning' ? 'text-amber-600 font-medium' : 'text-slate-500'}>
                    {f.severity.toUpperCase()}
                  </span>
                </div>
                <div className="text-slate-600 dark:text-slate-400">{f.description}</div>
                <div className="text-indigo-700 dark:text-indigo-400">Action: {f.suggestedAction}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2">
        <h3 className="text-sm font-semibold">Immutable Audit Trail ({auditLogs.length})</h3>
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {auditLogs.map((log) => (
            <div key={log.id} className="py-2 flex flex-wrap justify-between gap-2">
              <div>
                <span className="font-medium text-slate-900 dark:text-slate-100">{log.action.replace(/_/g, ' ')}</span>
                <span className="text-slate-500"> · {log.summary}</span>
              </div>
              <div className="font-mono text-[11px] text-slate-500 whitespace-nowrap">
                {log.actorEmail} · {log.timestamp.slice(0, 19).replace('T', ' ')}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SettingsView({
  company,
  ledgers,
  vouchers,
  onSaveCompany,
  onCreateCompany,
  onLoadSample,
}: {
  company: AccountantCompany;
  ledgers: LedgerAccount[];
  vouchers: VoucherRecord[];
  onSaveCompany: (c: AccountantCompany) => Promise<void>;
  onCreateCompany: (name: string, gstin: string, currency: SupportedCurrency, framework: AccountingFramework) => Promise<void>;
  onLoadSample: () => Promise<void>;
}) {
  const [name, setName] = useState(company.name);
  const [gstin, setGstin] = useState(company.gstin);
  const [pan, setPan] = useState(company.pan);
  const [currency, setCurrency] = useState<SupportedCurrency>(company.currency);
  const [framework, setFramework] = useState<AccountingFramework>(company.framework);
  const [threshold, setThreshold] = useState(String(fromMinor(company.materialityThresholdMinor)));
  const [newCoName, setNewCoName] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Company & Accounting Settings"
        subtitle="Configure entity details, GSTIN, currency, accounting standards, backups, or load an opt-in sample company"
        actions={
          <button
            type="button"
            onClick={() => exportCompanyBackupJson({ company, ledgers, vouchers })}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" /> Backup JSON
          </button>
        }
      />

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <label className="space-y-1"><span>Company Name</span><input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" /></label>
          <label className="space-y-1"><span>GSTIN</span><input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" /></label>
          <label className="space-y-1"><span>PAN</span><input value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" /></label>
          <label className="space-y-1">
            <span>Currency</span>
            <select value={currency} onChange={(e) => setCurrency(e.target.value as SupportedCurrency)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm">
              {Object.entries(CURRENCY_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span>Accounting Standard</span>
            <select value={framework} onChange={(e) => setFramework(e.target.value as AccountingFramework)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm">
              {Object.entries(FRAMEWORK_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
            </select>
          </label>
          <label className="space-y-1"><span>Approval Materiality Threshold</span><input type="number" value={threshold} onChange={(e) => setThreshold(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" /></label>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-emerald-600">{savedMsg}</span>
          <button
            type="button"
            onClick={async () => {
              await onSaveCompany({ ...company, name, gstin, pan, currency, framework, materialityThresholdMinor: toMinor(threshold) });
              setSavedMsg('Company settings saved.');
            }}
            className="rounded-md bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            Save Changes
          </button>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-3">
          <h3 className="text-sm font-semibold">Add Another Company / Entity</h3>
          <input value={newCoName} onChange={(e) => setNewCoName(e.target.value)} placeholder="New company name..." className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <button
            type="button"
            disabled={!newCoName.trim()}
            onClick={async () => {
              await onCreateCompany(newCoName, '', currency, framework);
              setNewCoName('');
            }}
            className="rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            Create Company
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2"><Database className="h-4 w-4" /> Sample Company Data (Opt-in)</h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Creates a clearly labeled separate sample company (Bharat Precision Engineering Pvt. Ltd.) with balanced FY 2024-25 &amp; FY 2025-26 entries, assets, and bank statement lines. Never mixed into your real company reports.
          </p>
          <button
            type="button"
            onClick={onLoadSample}
            className="rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Load Sample Company
          </button>
        </div>
      </div>
    </div>
  );
}
