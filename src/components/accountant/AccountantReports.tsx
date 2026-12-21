import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import type { AccountantCompany, LedgerAccount, VoucherRecord } from '../../../shared/accountingCatalog';
import {
  formatMoney,
  fromMinor,
  getLedgerStatement,
  type BalanceSheetReport,
  type CashFlowReport,
  type GstTdsSummary,
  type TradingAndPnLReport,
  type TrialBalanceReport,
} from '../../../shared/accountingEngine';
import {
  exportFinancialWorkbookXlsx,
  exportRowsToCsv,
  exportStatementPdf,
} from '../../lib/accountantExports';
import { MoneyText, SectionHeader } from './AccountantShared';

interface BaseProps {
  company: AccountantCompany;
  fyLabel: string;
  ledgers: LedgerAccount[];
  vouchers: VoucherRecord[];
  tb: TrialBalanceReport;
  pnl: TradingAndPnLReport;
  priorPnl?: TradingAndPnLReport | null;
  bs: BalanceSheetReport;
  cf: CashFlowReport;
  gst: GstTdsSummary;
}

export function LedgerView({ company, fyLabel, ledgers, vouchers }: Pick<BaseProps, 'company' | 'fyLabel' | 'ledgers' | 'vouchers'>) {
  const [selectedId, setSelectedId] = useState(ledgers[0]?.id || '');
  const [search, setSearch] = useState('');
  const filteredLedgers = useMemo(
    () =>
      ledgers.filter(
        (l) =>
          !search.trim() ||
          l.name.toLowerCase().includes(search.toLowerCase()) ||
          l.code.toLowerCase().includes(search.toLowerCase()) ||
          l.subGroup.toLowerCase().includes(search.toLowerCase())
      ),
    [ledgers, search]
  );
  const selectedLedger = ledgers.find((l) => l.id === selectedId) || filteredLedgers[0];
  const stmt = selectedLedger ? getLedgerStatement(selectedLedger, vouchers, { fyLabel }) : null;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="General & Subsidiary Ledgers"
        subtitle={`${ledgers.length} Chart of Accounts ledgers · Running balances derived strictly from posted vouchers`}
        actions={
          selectedLedger && stmt && (
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  `Ledger_${selectedLedger.code}_${fyLabel}.csv`,
                  ['Date', 'Voucher', 'Type', 'Party', 'Narration', 'Debit', 'Credit', 'Balance', 'Dr/Cr'],
                  stmt.entries.map((e) => [
                    e.date,
                    e.voucherNumber,
                    e.voucherType,
                    e.partyName || '',
                    e.narration,
                    fromMinor(e.debitMinor),
                    fromMinor(e.creditMinor),
                    fromMinor(e.runningBalanceMinor),
                    e.runningBalanceSide.toUpperCase(),
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ledger code or name..."
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="max-h-[520px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
            {filteredLedgers.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setSelectedId(l.id)}
                className={`w-full text-left px-3 py-2.5 text-xs transition-colors ${
                  selectedLedger?.id === l.id
                    ? 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="font-medium truncate">
                  <span className="font-mono text-slate-400 mr-1.5">{l.code}</span>
                  {l.name}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{l.subGroup}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-hidden">
          {selectedLedger && stmt ? (
            <>
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {selectedLedger.code} — {selectedLedger.name}
                  </div>
                  <div className="text-xs text-slate-500">
                    {selectedLedger.subGroup} · Normal Balance: {selectedLedger.normalBalance.toUpperCase()}
                  </div>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  Closing:{' '}
                  <strong>
                    {stmt.closingDebitMinor > 0
                      ? `${formatMoney(stmt.closingDebitMinor, company.currency)} Dr`
                      : `${formatMoney(stmt.closingCreditMinor, company.currency)} Cr`}
                  </strong>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50 dark:bg-slate-900">
                      <th className="py-2 px-3 text-left font-medium">Date</th>
                      <th className="py-2 px-3 text-left font-medium">Voucher</th>
                      <th className="py-2 px-3 text-left font-medium">Narration</th>
                      <th className="py-2 px-3 text-right font-medium">Debit</th>
                      <th className="py-2 px-3 text-right font-medium">Credit</th>
                      <th className="py-2 px-3 text-right font-medium">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    <tr className="bg-slate-50/60 dark:bg-slate-800/30 font-medium">
                      <td className="py-2 px-3" colSpan={3}>Opening Balance</td>
                      <td className="py-2 px-3 text-right"><MoneyText minor={stmt.openingDebitMinor} currency={company.currency} /></td>
                      <td className="py-2 px-3 text-right"><MoneyText minor={stmt.openingCreditMinor} currency={company.currency} /></td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {stmt.openingDebitMinor > 0 ? `${formatMoney(stmt.openingDebitMinor, company.currency)} Dr` : `${formatMoney(stmt.openingCreditMinor, company.currency)} Cr`}
                      </td>
                    </tr>
                    {stmt.entries.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          No posted transactions in {fyLabel} for this ledger.
                        </td>
                      </tr>
                    )}
                    {stmt.entries.map((e, i) => (
                      <tr key={`${e.voucherId}_${i}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 whitespace-nowrap font-mono tabular-nums">{e.date}</td>
                        <td className="py-2 px-3 whitespace-nowrap font-mono">{e.voucherNumber}</td>
                        <td className="py-2 px-3 text-slate-700 dark:text-slate-300 max-w-xs truncate">{e.narration}</td>
                        <td className="py-2 px-3 text-right">{e.debitMinor > 0 ? <MoneyText minor={e.debitMinor} currency={company.currency} /> : '—'}</td>
                        <td className="py-2 px-3 text-right">{e.creditMinor > 0 ? <MoneyText minor={e.creditMinor} currency={company.currency} /> : '—'}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatMoney(e.runningBalanceMinor, company.currency)} {e.runningBalanceSide === 'debit' ? 'Dr' : 'Cr'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">Select a ledger account.</div>
          )}
        </div>
      </div>
    </div>
  );
}

export function TrialBalanceView({ company, fyLabel, tb, pnl, bs, cf, gst, vouchers }: BaseProps) {
  const [hideZero, setHideZero] = useState(true);
  const rows = hideZero
    ? tb.rows.filter(
        (r) =>
          r.openingDebitMinor ||
          r.openingCreditMinor ||
          r.periodDebitMinor ||
          r.periodCreditMinor ||
          r.closingDebitMinor ||
          r.closingCreditMinor
      )
    : tb.rows;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Trial Balance"
        subtitle={`${fyLabel} · ${tb.balanced ? 'Strictly balanced (Closing Dr = Cr)' : `OUT OF BALANCE by ${formatMoney(tb.closingDifferenceMinor, company.currency)}`}`}
        actions={
          <>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 mr-2">
              <input type="checkbox" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} />
              Hide zero-balance
            </label>
            <button
              type="button"
              onClick={() => exportFinancialWorkbookXlsx({ company, fyLabel, tb, pnl, bs, cf, gst, vouchers })}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
            </button>
            <button
              type="button"
              onClick={() =>
                exportStatementPdf({
                  company,
                  title: 'Trial Balance',
                  fyLabel,
                  sections: [
                    {
                      heading: 'Closing Balances',
                      rows: [
                        ...rows.map((r) => ({
                          label: `${r.code} ${r.name}`,
                          value:
                            r.closingDebitMinor > 0
                              ? `${formatMoney(r.closingDebitMinor, company.currency)} Dr`
                              : `${formatMoney(r.closingCreditMinor, company.currency)} Cr`,
                        })),
                        { label: 'TOTAL DEBIT', value: formatMoney(tb.closingDebitTotalMinor, company.currency), bold: true },
                        { label: 'TOTAL CREDIT', value: formatMoney(tb.closingCreditTotalMinor, company.currency), bold: true },
                      ],
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <FileText className="h-3.5 w-3.5" /> Export PDF
            </button>
          </>
        }
      />

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50 dark:bg-slate-900">
              <th className="py-2.5 px-3 text-left font-medium">Code</th>
              <th className="py-2.5 px-3 text-left font-medium">Ledger Account</th>
              <th className="py-2.5 px-3 text-right font-medium">Opening Dr</th>
              <th className="py-2.5 px-3 text-right font-medium">Opening Cr</th>
              <th className="py-2.5 px-3 text-right font-medium">Period Dr</th>
              <th className="py-2.5 px-3 text-right font-medium">Period Cr</th>
              <th className="py-2.5 px-3 text-right font-medium">Closing Dr</th>
              <th className="py-2.5 px-3 text-right font-medium">Closing Cr</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
            {rows.map((r) => (
              <tr key={r.ledgerId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="py-2 px-3 font-mono text-slate-500">{r.code}</td>
                <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">{r.name}</td>
                <td className="py-2 px-3 text-right">{r.openingDebitMinor ? <MoneyText minor={r.openingDebitMinor} currency={company.currency} /> : '—'}</td>
                <td className="py-2 px-3 text-right">{r.openingCreditMinor ? <MoneyText minor={r.openingCreditMinor} currency={company.currency} /> : '—'}</td>
                <td className="py-2 px-3 text-right">{r.periodDebitMinor ? <MoneyText minor={r.periodDebitMinor} currency={company.currency} /> : '—'}</td>
                <td className="py-2 px-3 text-right">{r.periodCreditMinor ? <MoneyText minor={r.periodCreditMinor} currency={company.currency} /> : '—'}</td>
                <td className="py-2 px-3 text-right font-medium">{r.closingDebitMinor ? <MoneyText minor={r.closingDebitMinor} currency={company.currency} /> : '—'}</td>
                <td className="py-2 px-3 text-right font-medium">{r.closingCreditMinor ? <MoneyText minor={r.closingCreditMinor} currency={company.currency} /> : '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-300 dark:border-slate-700 font-semibold bg-slate-50 dark:bg-slate-900">
              <td className="py-2.5 px-3" colSpan={2}>Totals</td>
              <td className="py-2.5 px-3 text-right"><MoneyText minor={tb.openingDebitTotalMinor} currency={company.currency} /></td>
              <td className="py-2.5 px-3 text-right"><MoneyText minor={tb.openingCreditTotalMinor} currency={company.currency} /></td>
              <td className="py-2.5 px-3 text-right"><MoneyText minor={tb.periodDebitTotalMinor} currency={company.currency} /></td>
              <td className="py-2.5 px-3 text-right"><MoneyText minor={tb.periodCreditTotalMinor} currency={company.currency} /></td>
              <td className="py-2.5 px-3 text-right"><MoneyText minor={tb.closingDebitTotalMinor} currency={company.currency} /></td>
              <td className="py-2.5 px-3 text-right"><MoneyText minor={tb.closingCreditTotalMinor} currency={company.currency} /></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export function TradingAccountView({ company, fyLabel, pnl }: Pick<BaseProps, 'company' | 'fyLabel' | 'pnl'>) {
  return (
    <div className="space-y-5">
      <SectionHeader
        title="Trading Account"
        subtitle={`${fyLabel} · Opening Stock + Purchases + Direct Expenses − Closing Stock = COGS`}
      />
      <div className="grid gap-5 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2.5 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Debit Side (Cost of Goods)</div>
          <div className="flex justify-between"><span>Opening Stock</span><MoneyText minor={pnl.openingStockMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Purchases (Net)</span><MoneyText minor={pnl.purchasesNetMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Direct Wages & Expenses</span><MoneyText minor={pnl.directExpensesMinor} currency={company.currency} /></div>
          <div className="flex justify-between font-semibold border-t border-slate-200 dark:border-slate-800 pt-2">
            <span>Gross Profit c/d</span>
            <MoneyText minor={Math.max(0, pnl.grossProfitMinor)} currency={company.currency} colorize />
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2.5 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Credit Side (Sales & Closing Stock)</div>
          <div className="flex justify-between"><span>Gross Sales Revenue</span><MoneyText minor={pnl.revenueGrossMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Less: Sales Returns</span><MoneyText minor={-pnl.salesReturnsMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Closing Stock</span><MoneyText minor={pnl.closingStockMinor} currency={company.currency} /></div>
          <div className="flex justify-between font-semibold border-t border-slate-200 dark:border-slate-800 pt-2">
            <span>Gross Margin</span>
            <span className="font-mono tabular-nums">{pnl.grossMarginPct.toFixed(2)}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProfitLossView({ company, fyLabel, pnl, priorPnl }: Pick<BaseProps, 'company' | 'fyLabel' | 'pnl' | 'priorPnl'>) {
  const rows: Array<{ label: string; current: number; prior?: number; bold?: boolean }> = [
    { label: 'Revenue from Operations (Net)', current: pnl.revenueNetMinor, prior: priorPnl?.revenueNetMinor, bold: true },
    { label: 'Cost of Goods Sold (COGS)', current: pnl.cogsMinor, prior: priorPnl?.cogsMinor },
    { label: 'Gross Profit', current: pnl.grossProfitMinor, prior: priorPnl?.grossProfitMinor, bold: true },
    { label: 'Other Income', current: pnl.otherIncomeMinor, prior: priorPnl?.otherIncomeMinor },
    { label: 'Salaries & Employee Benefits', current: pnl.employeeExpenseMinor, prior: priorPnl?.employeeExpenseMinor },
    { label: 'Rent & Facilities', current: pnl.rentExpenseMinor, prior: priorPnl?.rentExpenseMinor },
    { label: 'Electricity & Utilities', current: pnl.utilityExpenseMinor, prior: priorPnl?.utilityExpenseMinor },
    { label: 'Marketing & Advertising', current: pnl.marketingExpenseMinor, prior: priorPnl?.marketingExpenseMinor },
    { label: 'Admin, Software & Professional Fees', current: pnl.adminExpenseMinor, prior: priorPnl?.adminExpenseMinor },
    { label: 'Depreciation & Amortization', current: pnl.depreciationMinor, prior: priorPnl?.depreciationMinor },
    { label: 'Finance Cost & Interest', current: pnl.financeCostMinor, prior: priorPnl?.financeCostMinor },
    { label: 'Other Operating Expenses', current: pnl.otherIndirectExpenseMinor, prior: priorPnl?.otherIndirectExpenseMinor },
    { label: 'EBITDA', current: pnl.ebitdaMinor, prior: priorPnl?.ebitdaMinor, bold: true },
    { label: 'Profit Before Tax (PBT)', current: pnl.pbtMinor, prior: priorPnl?.pbtMinor, bold: true },
    { label: 'Income Tax Expense', current: pnl.taxExpenseMinor, prior: priorPnl?.taxExpenseMinor },
    { label: 'Profit After Tax (PAT)', current: pnl.patMinor, prior: priorPnl?.patMinor, bold: true },
  ];

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Profit & Loss Account"
        subtitle={`${fyLabel} · Gross Margin ${pnl.grossMarginPct.toFixed(1)}% · Net Margin ${pnl.netMarginPct.toFixed(1)}%`}
        actions={
          <button
            type="button"
            onClick={() =>
              exportStatementPdf({
                company,
                title: 'Profit and Loss Statement',
                fyLabel,
                sections: [
                  {
                    heading: 'Statement of Profit & Loss',
                    rows: rows.map((r) => ({ label: r.label, value: formatMoney(r.current, company.currency), bold: r.bold })),
                  },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <FileText className="h-3.5 w-3.5" /> Export PDF
          </button>
        }
      />

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 bg-slate-50 dark:bg-slate-900">
              <th className="py-2.5 px-4 text-left font-medium">Particulars</th>
              <th className="py-2.5 px-4 text-right font-medium">{fyLabel}</th>
              {priorPnl && <th className="py-2.5 px-4 text-right font-medium">{priorPnl.fyLabel}</th>}
              {priorPnl && <th className="py-2.5 px-4 text-right font-medium">YoY Change</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
            {rows.map((r) => {
              const delta = priorPnl && r.prior !== undefined && r.prior !== 0
                ? (((r.current - r.prior) / Math.abs(r.prior)) * 100).toFixed(1) + '%'
                : '—';
              return (
                <tr key={r.label} className={r.bold ? 'bg-slate-50/70 dark:bg-slate-800/35 font-semibold' : ''}>
                  <td className="py-2.5 px-4 text-slate-900 dark:text-slate-100">{r.label}</td>
                  <td className="py-2.5 px-4 text-right"><MoneyText minor={r.current} currency={company.currency} colorize={r.label.includes('PAT') || r.label.includes('Gross Profit')} /></td>
                  {priorPnl && <td className="py-2.5 px-4 text-right text-slate-600 dark:text-slate-400"><MoneyText minor={r.prior ?? 0} currency={company.currency} /></td>}
                  {priorPnl && <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">{delta}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pnl.budgetComparison.length > 0 && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Budget vs Actual ({fyLabel})</h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 text-left">Budget Line</th>
                <th className="py-2 text-right">Actual</th>
                <th className="py-2 text-right">Annual Budget</th>
                <th className="py-2 text-right">Variance</th>
              </tr>
            </thead>
            <tbody>
              {pnl.budgetComparison.map((b) => (
                <tr key={b.label} className="border-b border-slate-100 dark:border-slate-800/50">
                  <td className="py-2 text-slate-800 dark:text-slate-200">{b.label}</td>
                  <td className="py-2 text-right"><MoneyText minor={b.actualMinor} currency={company.currency} /></td>
                  <td className="py-2 text-right"><MoneyText minor={b.budgetMinor} currency={company.currency} /></td>
                  <td className="py-2 text-right"><MoneyText minor={b.varianceMinor} currency={company.currency} colorize /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function BalanceSheetView({ company, fyLabel, bs }: Pick<BaseProps, 'company' | 'fyLabel' | 'bs'>) {
  const [layout, setLayout] = useState<'SCHEDULE_III' | 'IFRS'>(company.framework === 'IFRS' ? 'IFRS' : 'SCHEDULE_III');

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Balance Sheet"
        subtitle={`${fyLabel} · ${bs.balanced ? 'Verified: Assets = Equity + Liabilities' : `Difference: ${formatMoney(bs.differenceMinor, company.currency)}`} · ${layout === 'SCHEDULE_III' ? 'Indian Schedule III' : 'IFRS Presentation'}`}
        actions={
          <>
            <select
              value={layout}
              onChange={(e) => setLayout(e.target.value as 'SCHEDULE_III' | 'IFRS')}
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
            >
              <option value="SCHEDULE_III">Indian Schedule III</option>
              <option value="IFRS">IFRS Layout</option>
            </select>
            <button
              type="button"
              onClick={() =>
                exportStatementPdf({
                  company,
                  title: `Balance Sheet (${layout})`,
                  fyLabel,
                  sections: [
                    {
                      heading: 'Assets',
                      rows: [
                        ...bs.assetLines.map((l) => ({ label: l.label, value: formatMoney(l.amountMinor, company.currency) })),
                        { label: 'TOTAL ASSETS', value: formatMoney(bs.totalAssetsMinor, company.currency), bold: true },
                      ],
                    },
                    {
                      heading: 'Equity & Liabilities',
                      rows: [
                        ...bs.equityAndLiabilityLines.map((l) => ({ label: l.label, value: formatMoney(l.amountMinor, company.currency) })),
                        { label: 'TOTAL EQUITY & LIABILITIES', value: formatMoney(bs.totalEquityAndLiabilitiesMinor, company.currency), bold: true },
                      ],
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <FileText className="h-3.5 w-3.5" /> Export PDF
            </button>
          </>
        }
      />

      <div className="grid gap-5 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 pb-1 border-b border-slate-200 dark:border-slate-800">
            Assets
          </div>
          <div className="flex justify-between"><span>Fixed Assets (Gross)</span><MoneyText minor={bs.fixedAssetsGrossMinor} currency={company.currency} /></div>
          <div className="flex justify-between text-slate-500"><span>Less: Accumulated Depreciation</span><MoneyText minor={-bs.accumulatedDepreciationMinor} currency={company.currency} /></div>
          <div className="flex justify-between font-medium"><span>Net Fixed Block</span><MoneyText minor={bs.fixedAssetsNetBlockMinor} currency={company.currency} /></div>
          <div className="flex justify-between pt-2"><span>Inventory</span><MoneyText minor={bs.inventoryMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Trade Receivables</span><MoneyText minor={bs.tradeReceivablesMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Cash in Hand</span><MoneyText minor={bs.cashMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Bank Balances</span><MoneyText minor={bs.bankMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Investments</span><MoneyText minor={bs.investmentsMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Loans, Advances & GST ITC</span><MoneyText minor={bs.loansAndAdvancesMinor + bs.otherCurrentAssetsMinor} currency={company.currency} /></div>
          <div className="flex justify-between font-semibold border-t-2 border-slate-300 dark:border-slate-700 pt-2.5 text-base">
            <span>Total Assets</span>
            <MoneyText minor={bs.totalAssetsMinor} currency={company.currency} />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 pb-1 border-b border-slate-200 dark:border-slate-800">
            Equity & Liabilities
          </div>
          <div className="flex justify-between"><span>Share / Owner Capital</span><MoneyText minor={bs.shareCapitalMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Reserves & Retained Earnings</span><MoneyText minor={bs.reservesAndSurplusMinor + bs.retainedEarningsMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Current Period Profit / (Loss)</span><MoneyText minor={bs.currentYearProfitMinor} currency={company.currency} colorize /></div>
          <div className="flex justify-between font-medium border-t border-slate-100 dark:border-slate-800 pt-1"><span>Total Equity</span><MoneyText minor={bs.totalEquityMinor} currency={company.currency} /></div>
          <div className="flex justify-between pt-2"><span>Long-Term Borrowings</span><MoneyText minor={bs.longTermBorrowingsMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Short-Term Borrowings</span><MoneyText minor={bs.shortTermBorrowingsMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Trade Payables</span><MoneyText minor={bs.tradePayablesMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>GST & TDS Liabilities</span><MoneyText minor={bs.gstAndTdsLiabilitiesMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Outstanding Expenses & Other</span><MoneyText minor={bs.outstandingExpensesMinor + bs.otherCurrentLiabilitiesMinor} currency={company.currency} /></div>
          <div className="flex justify-between font-semibold border-t-2 border-slate-300 dark:border-slate-700 pt-2.5 text-base">
            <span>Total Equity & Liabilities</span>
            <MoneyText minor={bs.totalEquityAndLiabilitiesMinor} currency={company.currency} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function CashFlowView({ company, fyLabel, cf }: Pick<BaseProps, 'company' | 'fyLabel' | 'cf'>) {
  return (
    <div className="space-y-5">
      <SectionHeader
        title="Cash Flow Statement"
        subtitle={`${fyLabel} · Indirect Method · ${cf.reconciled ? 'Reconciled with Cash & Bank ledger' : `Variance ${formatMoney(cf.reconciliationDiffMinor, company.currency)}`}`}
      />
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 divide-y divide-slate-100 dark:divide-slate-800 text-sm">
        <div className="p-4 space-y-2">
          <div className="text-xs font-semibold uppercase text-slate-500">A. Operating Activities</div>
          <div className="flex justify-between"><span>Profit Before Tax</span><MoneyText minor={cf.operatingActivities.pbtMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Add: Depreciation</span><MoneyText minor={cf.operatingActivities.addDepreciationMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Add: Finance Cost</span><MoneyText minor={cf.operatingActivities.addFinanceCostMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Working Capital Changes</span><MoneyText minor={cf.operatingActivities.workingCapitalChangesMinor} currency={company.currency} colorize /></div>
          <div className="flex justify-between font-semibold pt-1"><span>Net Cash from Operating Activities</span><MoneyText minor={cf.operatingActivities.netCashFromOperatingMinor} currency={company.currency} colorize /></div>
        </div>
        <div className="p-4 space-y-2">
          <div className="text-xs font-semibold uppercase text-slate-500">B. Investing Activities</div>
          <div className="flex justify-between"><span>Fixed Asset Additions / Disposals</span><MoneyText minor={cf.investingActivities.fixedAssetPurchasesMinor} currency={company.currency} colorize /></div>
          <div className="flex justify-between font-semibold pt-1"><span>Net Cash from Investing Activities</span><MoneyText minor={cf.investingActivities.netCashFromInvestingMinor} currency={company.currency} colorize /></div>
        </div>
        <div className="p-4 space-y-2">
          <div className="text-xs font-semibold uppercase text-slate-500">C. Financing Activities</div>
          <div className="flex justify-between"><span>Borrowings Change</span><MoneyText minor={cf.financingActivities.borrowingsChangeMinor} currency={company.currency} colorize /></div>
          <div className="flex justify-between"><span>Equity / Capital Change</span><MoneyText minor={cf.financingActivities.equityChangeMinor} currency={company.currency} colorize /></div>
          <div className="flex justify-between"><span>Interest Paid</span><MoneyText minor={cf.financingActivities.interestPaidMinor} currency={company.currency} colorize /></div>
          <div className="flex justify-between font-semibold pt-1"><span>Net Cash from Financing Activities</span><MoneyText minor={cf.financingActivities.netCashFromFinancingMinor} currency={company.currency} colorize /></div>
        </div>
        <div className="p-4 space-y-2 bg-slate-50 dark:bg-slate-900">
          <div className="flex justify-between"><span>Opening Cash & Bank</span><MoneyText minor={cf.openingCashAndBankMinor} currency={company.currency} /></div>
          <div className="flex justify-between"><span>Net Change in Cash & Bank</span><MoneyText minor={cf.netCashChangeMinor} currency={company.currency} colorize /></div>
          <div className="flex justify-between font-semibold text-base"><span>Closing Cash & Bank</span><MoneyText minor={cf.closingCashAndBankMinor} currency={company.currency} /></div>
        </div>
      </div>
    </div>
  );
}
