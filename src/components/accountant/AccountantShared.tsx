import React from 'react';
import { formatMoney } from '../../../shared/accountingEngine';
import type { SupportedCurrency, VoucherStatus } from '../../../shared/accountingCatalog';

export function MoneyText({
  minor,
  currency,
  compact,
  colorize,
  className = '',
}: {
  minor: number;
  currency: SupportedCurrency;
  compact?: boolean;
  colorize?: boolean;
  className?: string;
}) {
  const color = colorize
    ? minor > 0
      ? 'text-emerald-700 dark:text-emerald-400'
      : minor < 0
      ? 'text-rose-700 dark:text-rose-400'
      : 'text-slate-900 dark:text-slate-100'
    : '';
  return <span className={`tabular-nums font-mono ${color} ${className}`}>{formatMoney(minor, currency, { compact })}</span>;
}

export function StatusLabel({ status }: { status: VoucherStatus }) {
  const map: Record<VoucherStatus, { label: string; cls: string }> = {
    draft: { label: 'Draft', cls: 'text-slate-600 dark:text-slate-400' },
    pending_approval: { label: 'Pending Approval', cls: 'text-amber-700 dark:text-amber-400' },
    approved: { label: 'Approved', cls: 'text-sky-700 dark:text-sky-400' },
    posted: { label: 'Posted', cls: 'text-emerald-700 dark:text-emerald-400' },
    rejected: { label: 'Rejected', cls: 'text-rose-700 dark:text-rose-400' },
    reversed: { label: 'Reversed', cls: 'text-slate-500 dark:text-slate-400 line-through' },
  };
  const meta = map[status] || map.draft;
  return <span className={`text-xs font-medium ${meta.cls}`}>{meta.label}</span>;
}

export function SectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
      <div className="min-w-0">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-display">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function StatCell({
  label,
  value,
  meta,
}: {
  label: string;
  value: React.ReactNode;
  meta?: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
        {value}
      </div>
      {meta && <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{meta}</div>}
    </div>
  );
}

/**
 * Clean inline SVG bar chart for monthly revenue vs expenses.
 */
export function MonthlyCashflowChart({
  data,
  currency,
}: {
  data: Array<{ month: string; revenueMinor: number; expenseMinor: number; profitMinor: number }>;
  currency: SupportedCurrency;
}) {
  if (data.length === 0) {
    return (
      <div className="h-52 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
        Post sales or expense vouchers to render monthly trend.
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(Math.abs(d.revenueMinor), Math.abs(d.expenseMinor)))
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span>Monthly Revenue vs Expenses</span>
        <span className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-indigo-600 dark:bg-indigo-400" />
            Revenue
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-slate-400 dark:bg-slate-600" />
            Expenses
          </span>
        </span>
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.max(data.length, 1)}, minmax(0, 1fr))` }}>
        {data.map((d) => {
          const revH = Math.max(3, Math.round((Math.max(0, d.revenueMinor) / maxVal) * 140));
          const expH = Math.max(3, Math.round((Math.max(0, d.expenseMinor) / maxVal) * 140));
          return (
            <div key={d.month} className="flex flex-col items-center gap-1.5">
              <div className="h-36 w-full flex items-end justify-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-0.5">
                <div
                  title={`Revenue: ${formatMoney(d.revenueMinor, currency)}`}
                  style={{ height: `${revH}px` }}
                  className="w-4 sm:w-6 rounded-t bg-indigo-600 dark:bg-indigo-400 transition-all"
                />
                <div
                  title={`Expenses: ${formatMoney(d.expenseMinor, currency)}`}
                  style={{ height: `${expH}px` }}
                  className="w-4 sm:w-6 rounded-t bg-slate-400 dark:bg-slate-600 transition-all"
                />
              </div>
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 tabular-nums">
                {d.month.slice(5)}/{d.month.slice(2, 4)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Clean horizontal bar breakdown for expenses or health score metrics.
 */
export function HorizontalBarList({
  items,
}: {
  items: Array<{ label: string; valueText: string; pct: number; tone?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate' }>;
}) {
  const toneClass = (tone?: string) => {
    if (tone === 'emerald') return 'bg-emerald-600 dark:bg-emerald-500';
    if (tone === 'amber') return 'bg-amber-500 dark:bg-amber-400';
    if (tone === 'rose') return 'bg-rose-600 dark:bg-rose-500';
    if (tone === 'slate') return 'bg-slate-500 dark:bg-slate-400';
    return 'bg-indigo-600 dark:bg-indigo-400';
  };
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={item.label} className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-700 dark:text-slate-300 truncate pr-2">{item.label}</span>
            <span className="tabular-nums font-mono font-medium text-slate-900 dark:text-slate-100 shrink-0">
              {item.valueText}
            </span>
          </div>
          <div className="h-2 w-full rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded ${toneClass(item.tone)}`}
              style={{ width: `${Math.min(100, Math.max(2, item.pct))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ModalShell({
  title,
  onClose,
  children,
  maxWidth = 'max-w-2xl',
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className={`w-full ${maxWidth} max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden`}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Close
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}
