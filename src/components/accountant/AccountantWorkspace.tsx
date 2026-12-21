import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  Calculator,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Landmark,
  LayoutDashboard,
  Menu,
  Package,
  Plus,
  Presentation,
  ReceiptIndianRupee,
  RotateCcw,
  Scale,
  ScanLine,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  VOUCHER_TYPE_LABELS,
  getFinancialYearForDate,
  type AccountantAuditLog,
  type AccountantCompany,
  type AccountingFramework,
  type BankStatementRecord,
  type BudgetLine,
  type FinancialYearRecord,
  type FixedAssetRecord,
  type GstTreatment,
  type InventoryItem,
  type LedgerAccount,
  type PartyRecord,
  type StockMovement,
  type SupportedCurrency,
  type VoucherLine,
  type VoucherRecord,
  type VoucherType,
} from '../../../shared/accountingCatalog';
import {
  calculateGstSplitMinor,
  computeBalanceSheet,
  computeCashFlow,
  computeFinancialRatiosAndHealth,
  computeGstAndTdsSummary,
  computeInventoryValuation,
  computePartyStatements,
  computeTradingAndPnL,
  computeTrialBalance,
  formatMoney,
  fromMinor,
  runAccountingErrorAudit,
  toMinor,
  validateVoucherBalance,
} from '../../../shared/accountingEngine';
import { useAuth } from '../../context/AuthContext';
import {
  createNewCompanyWithCoa,
  deleteDraftVoucher,
  listUserCompanies,
  loadCompanyData,
  makeId,
  recordStockMovement,
  reversePostedVoucher,
  saveBankStatement,
  saveCompany,
  saveFinancialYear,
  saveFixedAsset,
  saveInventoryItem,
  saveParty,
  saveVoucher,
  seedSampleCompany,
} from '../../lib/accountantFirestore';
import {
  AiCfoView,
  AuditComplianceView,
  BankReconciliationView,
  BoardReportsView,
  FinancialAnalysisView,
  FixedAssetsView,
  GstTaxView,
  SettingsView,
} from './AccountantModules';
import {
  BalanceSheetView,
  CashFlowView,
  ProfitLossView,
  TradingAccountView,
  TrialBalanceView,
} from './AccountantReports';
import { AccountantScanner } from './AccountantScanner';
import {
  AccountingBooksHubView,
  ExtendedStatementsPanel,
  InventoryView,
  PartiesView,
} from './AccountantUltimateModules';
import {
  HorizontalBarList,
  ModalShell,
  MoneyText,
  MonthlyCashflowChart,
  SectionHeader,
  StatCell,
  StatusLabel,
} from './AccountantShared';

type ModuleId =
  | 'dashboard'
  | 'ai_cfo'
  | 'scanner'
  | 'vouchers'
  | 'journals'
  | 'ledger'
  | 'trial_balance'
  | 'trading'
  | 'pnl'
  | 'balance_sheet'
  | 'cash_flow'
  | 'fixed_assets'
  | 'inventory'
  | 'bank_recon'
  | 'gst_tax'
  | 'customers'
  | 'suppliers'
  | 'analysis'
  | 'board_reports'
  | 'audit'
  | 'settings';

const NAV_ITEMS: Array<{ id: ModuleId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'ai_cfo', label: 'AI Accountant', icon: Bot },
  { id: 'scanner', label: 'Scan Documents', icon: ScanLine },
  { id: 'vouchers', label: 'Vouchers', icon: FileCheck2 },
  { id: 'journals', label: 'Journal', icon: BookOpen },
  { id: 'ledger', label: 'Ledger & 17 Books', icon: FileSpreadsheet },
  { id: 'trial_balance', label: 'Trial Balance', icon: Scale },
  { id: 'trading', label: 'Trading Account', icon: BarChart3 },
  { id: 'pnl', label: 'Profit & Loss', icon: TrendingUp },
  { id: 'balance_sheet', label: 'Balance Sheet', icon: Calculator },
  { id: 'cash_flow', label: 'Cash & Fund Flow', icon: Wallet },
  { id: 'fixed_assets', label: 'Fixed Assets', icon: Building2 },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'bank_recon', label: 'Banking', icon: Landmark },
  { id: 'gst_tax', label: 'GST & Tax', icon: ReceiptIndianRupee },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'suppliers', label: 'Suppliers', icon: Truck },
  { id: 'analysis', label: 'Financial Analysis', icon: Activity },
  { id: 'board_reports', label: 'Board Reports', icon: Presentation },
  { id: 'audit', label: 'Audit Centre', icon: ShieldCheck },
  { id: 'settings', label: 'Company Settings', icon: Settings },
];

export default function AccountantWorkspace({ onOpenAuth }: { onOpenAuth: () => void }) {
  const { firebaseUser: user, authReady } = useAuth();

  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const [companies, setCompanies] = useState<AccountantCompany[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string>('');
  const [activeFyLabel, setActiveFyLabel] = useState<string>('FY 2025-26');
  const [loadingData, setLoadingData] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [financialYears, setFinancialYears] = useState<FinancialYearRecord[]>([]);
  const [ledgers, setLedgers] = useState<LedgerAccount[]>([]);
  const [vouchers, setVouchers] = useState<VoucherRecord[]>([]);
  const [fixedAssets, setFixedAssets] = useState<FixedAssetRecord[]>([]);
  const [bankStatements, setBankStatements] = useState<BankStatementRecord[]>([]);
  const [budgets, setBudgets] = useState<BudgetLine[]>([]);
  const [auditLogs, setAuditLogs] = useState<AccountantAuditLog[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [parties, setParties] = useState<PartyRecord[]>([]);

  // Modals
  const [showNewVoucher, setShowNewVoucher] = useState(false);
  const [reversingVoucher, setReversingVoucher] = useState<VoucherRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [newCoName, setNewCoName] = useState('');
  const [creatingCo, setCreatingCo] = useState(false);

  // Manual Voucher Form State
  const [mvType, setMvType] = useState<VoucherType>('sales');
  const [mvDate, setMvDate] = useState(new Date().toISOString().slice(0, 10));
  const [mvParty, setMvParty] = useState('');
  const [mvInvoice, setMvInvoice] = useState('');
  const [mvGstin, setMvGstin] = useState('');
  const [mvGstTreat, setMvGstTreat] = useState<GstTreatment>('none');
  const [mvNarration, setMvNarration] = useState('');
  const [mvLines, setMvLines] = useState<VoucherLine[]>([]);
  const [mvError, setMvError] = useState<string | null>(null);

  const activeCompany = companies.find((c) => c.id === activeCompanyId) || null;

  const authTokenGetter = useCallback(async () => {
    if (!user) return null;
    try {
      return await user.getIdToken();
    } catch {
      return null;
    }
  }, [user]);

  const refreshCompanyData = useCallback(async (uid: string, companyId: string) => {
    setLoadingData(true);
    setErrorBanner(null);
    try {
      const data = await loadCompanyData(uid, companyId);
      setFinancialYears(data.financialYears);
      setLedgers(data.ledgers);
      setVouchers(data.vouchers);
      setFixedAssets(data.fixedAssets);
      setBankStatements(data.bankStatements);
      setBudgets(data.budgets);
      setAuditLogs(data.auditLogs);
      setInventoryItems(data.inventoryItems);
      setStockMovements(data.stockMovements);
      setParties(data.parties);
      if (data.financialYears.length > 0) {
        const current = data.financialYears[0].label;
        setActiveFyLabel((prev) =>
          data.financialYears.some((f) => f.label === prev) ? prev : current
        );
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not load accounting books.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  const refreshCompanies = useCallback(async () => {
    if (!authReady || !user?.uid || !user.emailVerified) return;
    setLoadingData(true);
    setErrorBanner(null);
    try {
      const list = await listUserCompanies(user.uid);
      setCompanies(list);
      if (list.length > 0) {
        const target = list.some((c) => c.id === activeCompanyId) ? activeCompanyId : list[0].id;
        setActiveCompanyId(target);
        await refreshCompanyData(user.uid, target);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load companies.');
    } finally {
      setLoadingData(false);
    }
  }, [authReady, user?.uid, user?.emailVerified, activeCompanyId, refreshCompanyData]);

  useEffect(() => {
    if (authReady && user?.uid && user.emailVerified) {
      void refreshCompanies();
    }
  }, [authReady, user?.uid, user?.emailVerified]);

  const handleSelectCompany = async (id: string) => {
    setActiveCompanyId(id);
    if (user?.uid) await refreshCompanyData(user.uid, id);
  };

  const handleCreateCompany = async (
    name: string,
    gstin = '',
    currency: SupportedCurrency = 'INR',
    framework: AccountingFramework = 'IND_AS'
  ) => {
    if (!user?.uid || !user.email) return;
    setCreatingCo(true);
    setErrorBanner(null);
    try {
      const co = await createNewCompanyWithCoa({
        ownerUid: user.uid,
        ownerEmail: user.email,
        name,
        gstin,
        currency,
        framework,
      });
      setCompanies((prev) => [co, ...prev]);
      setActiveCompanyId(co.id);
      await refreshCompanyData(user.uid, co.id);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to create company.');
    } finally {
      setCreatingCo(false);
    }
  };

  const handleLoadSample = async () => {
    if (!user?.uid || !user.email) return;
    setCreatingCo(true);
    setErrorBanner(null);
    try {
      const co = await seedSampleCompany(user.uid, user.email);
      await refreshCompanies();
      setActiveCompanyId(co.id);
      await refreshCompanyData(user.uid, co.id);
      setActiveModule('dashboard');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load sample company.');
    } finally {
      setCreatingCo(false);
    }
  };

  const openNewVoucherModal = () => {
    const l1 = ledgers.find((l) => l.code === '1101') || ledgers[0];
    const l2 = ledgers.find((l) => l.code === '3001') || ledgers[1] || ledgers[0];
    setMvType('sales');
    setMvDate(new Date().toISOString().slice(0, 10));
    setMvParty('');
    setMvInvoice('');
    setMvGstin('');
    setMvGstTreat('none');
    setMvNarration('');
    setMvError(null);
    setMvLines(
      l1 && l2
        ? [
            { id: makeId('ln'), ledgerId: l1.id, ledgerName: l1.name, side: 'debit', amountMinor: 0 },
            { id: makeId('ln'), ledgerId: l2.id, ledgerName: l2.name, side: 'credit', amountMinor: 0 },
          ]
        : []
    );
    setShowNewVoucher(true);
  };

  const applyGstQuickSplit = (rate: number) => {
    if (mvLines.length === 0) return;
    const baseMinor = Math.max(...mvLines.map((l) => l.amountMinor));
    if (baseMinor <= 0) return;
    const isInter = mvGstTreat === 'inter_state_igst';
    const split = calculateGstSplitMinor(baseMinor, rate, isInter);
    const isSale = mvType === 'sales';
    const party = ledgers.find((l) => l.code === (isSale ? '1101' : '2202')) || ledgers[0];
    const revOrExp = ledgers.find((l) => l.code === (isSale ? '3001' : '4001')) || ledgers[0];
    const cgstLed = ledgers.find((l) => l.code === (isSale ? '2210' : '1110'))!;
    const sgstLed = ledgers.find((l) => l.code === (isSale ? '2211' : '1111'))!;
    const igstLed = ledgers.find((l) => l.code === (isSale ? '2212' : '1112'))!;

    const lines: VoucherLine[] = isSale
      ? [
          { id: makeId('ln'), ledgerId: party.id, ledgerName: party.name, side: 'debit', amountMinor: split.totalMinor },
          { id: makeId('ln'), ledgerId: revOrExp.id, ledgerName: revOrExp.name, side: 'credit', amountMinor: baseMinor, taxableValueMinor: baseMinor, gstRate: rate },
          ...(isInter
            ? [{ id: makeId('ln'), ledgerId: igstLed.id, ledgerName: igstLed.name, side: 'credit' as const, amountMinor: split.igstMinor, igstMinor: split.igstMinor }]
            : [
                { id: makeId('ln'), ledgerId: cgstLed.id, ledgerName: cgstLed.name, side: 'credit' as const, amountMinor: split.cgstMinor, cgstMinor: split.cgstMinor },
                { id: makeId('ln'), ledgerId: sgstLed.id, ledgerName: sgstLed.name, side: 'credit' as const, amountMinor: split.sgstMinor, sgstMinor: split.sgstMinor },
              ]),
        ]
      : [
          { id: makeId('ln'), ledgerId: revOrExp.id, ledgerName: revOrExp.name, side: 'debit', amountMinor: baseMinor, taxableValueMinor: baseMinor, gstRate: rate },
          ...(isInter
            ? [{ id: makeId('ln'), ledgerId: igstLed.id, ledgerName: igstLed.name, side: 'debit' as const, amountMinor: split.igstMinor, igstMinor: split.igstMinor }]
            : [
                { id: makeId('ln'), ledgerId: cgstLed.id, ledgerName: cgstLed.name, side: 'debit' as const, amountMinor: split.cgstMinor, cgstMinor: split.cgstMinor },
                { id: makeId('ln'), ledgerId: sgstLed.id, ledgerName: sgstLed.name, side: 'debit' as const, amountMinor: split.sgstMinor, sgstMinor: split.sgstMinor },
              ]),
          { id: makeId('ln'), ledgerId: party.id, ledgerName: party.name, side: 'credit', amountMinor: split.totalMinor },
        ];
    setMvLines(lines);
  };

  // --- Deterministic Computed Financial Statements ---
  const lockedFyLabels = useMemo(
    () => new Set(financialYears.filter((f) => f.locked).map((f) => f.label)),
    [financialYears]
  );

  const tb = useMemo(
    () => computeTrialBalance(ledgers, vouchers, { fyLabel: activeFyLabel }),
    [ledgers, vouchers, activeFyLabel]
  );
  const pnl = useMemo(
    () => computeTradingAndPnL(ledgers, vouchers, activeFyLabel, { budgets }),
    [ledgers, vouchers, activeFyLabel, budgets]
  );
  const priorFy = useMemo(() => {
    const idx = financialYears.findIndex((f) => f.label === activeFyLabel);
    return idx >= 0 && idx + 1 < financialYears.length ? financialYears[idx + 1].label : null;
  }, [financialYears, activeFyLabel]);
  const priorPnl = useMemo(
    () => (priorFy ? computeTradingAndPnL(ledgers, vouchers, priorFy, { budgets }) : null),
    [ledgers, vouchers, priorFy, budgets]
  );
  const bs = useMemo(
    () => computeBalanceSheet(ledgers, vouchers, activeFyLabel),
    [ledgers, vouchers, activeFyLabel]
  );
  const cf = useMemo(
    () => computeCashFlow(ledgers, vouchers, activeFyLabel),
    [ledgers, vouchers, activeFyLabel]
  );
  const gst = useMemo(
    () => computeGstAndTdsSummary(ledgers, vouchers, activeFyLabel),
    [ledgers, vouchers, activeFyLabel]
  );
  const ratios = useMemo(() => computeFinancialRatiosAndHealth(pnl, bs), [pnl, bs]);
  const brsDiffMinor = useMemo(() => {
    const stmt = bankStatements[0];
    if (!stmt) return undefined;
    const row = tb.rows.find((r) => r.ledgerId === stmt.bankLedgerId);
    const bookClosing = row ? row.closingDebitMinor - row.closingCreditMinor : 0;
    return stmt.closingBalanceMinor - bookClosing;
  }, [bankStatements, tb]);
  const findings = useMemo(
    () =>
      runAccountingErrorAudit({
        ledgers,
        vouchers,
        assets: fixedAssets,
        fyLabel: activeFyLabel,
        fyStartMonth: activeCompany?.fyStartMonth ?? 4,
        materialityThresholdMinor: activeCompany?.materialityThresholdMinor,
        brsDiffMinor,
      }),
    [ledgers, vouchers, fixedAssets, activeFyLabel, activeCompany, brsDiffMinor]
  );

  const invSummary = useMemo(
    () => computeInventoryValuation(inventoryItems, stockMovements),
    [inventoryItems, stockMovements]
  );
  const customerStatements = useMemo(
    () => computePartyStatements(parties, vouchers, 'customer'),
    [parties, vouchers]
  );
  const supplierStatements = useMemo(
    () => computePartyStatements(parties, vouchers, 'supplier'),
    [parties, vouchers]
  );

  const verifiedSnapshot = useMemo(
    () => ({
      revenueNet: fromMinor(pnl.revenueNetMinor),
      grossProfit: fromMinor(pnl.grossProfitMinor),
      grossMarginPct: Number(pnl.grossMarginPct.toFixed(2)),
      operatingExpenses: fromMinor(pnl.totalIndirectExpensesMinor),
      ebitda: fromMinor(pnl.ebitdaMinor),
      pat: fromMinor(pnl.patMinor),
      netMarginPct: Number(pnl.netMarginPct.toFixed(2)),
      totalAssets: fromMinor(bs.totalAssetsMinor),
      totalEquity: fromMinor(bs.totalEquityMinor),
      totalLiabilities: fromMinor(bs.totalLiabilitiesMinor),
      cashAndBank: fromMinor(bs.cashMinor + bs.bankMinor),
      tradeReceivables: fromMinor(bs.tradeReceivablesMinor),
      tradePayables: fromMinor(bs.tradePayablesMinor),
      balanceSheetBalanced: bs.balanced,
      operatingCashFlow: fromMinor(cf.operatingActivities.netCashFromOperatingMinor),
      netGstPayable: fromMinor(gst.netGstPayableMinor),
      tdsPayable: fromMinor(gst.tdsPayableMinor),
      currentRatio: Number(ratios.currentRatio.toFixed(2)),
      debtToEquity: Number(ratios.debtToEquity.toFixed(2)),
      healthScore: ratios.healthScore,
      receivableDays: ratios.receivableDays,
      inventoryBookValue: fromMinor(invSummary.totalBookValueMinor),
      inventorySkuCount: inventoryItems.length,
      inventoryReorderAlerts: invSummary.reorderAlertCount,
      customerOutstanding: fromMinor(customerStatements.reduce((s, r) => s + r.outstandingMinor, 0)),
      customerOverdue: fromMinor(customerStatements.reduce((s, r) => s + r.overdueMinor, 0)),
      supplierOutstanding: fromMinor(supplierStatements.reduce((s, r) => s + r.outstandingMinor, 0)),
      auditFindingCount: findings.length,
    }),
    [pnl, bs, cf, gst, ratios, findings, invSummary, inventoryItems.length, customerStatements, supplierStatements]
  );

  const filteredVouchers = useMemo(
    () =>
      vouchers
        .filter((v) => v.fyLabel === activeFyLabel)
        .filter(
          (v) =>
            !globalSearch.trim() ||
            v.voucherNumber.toLowerCase().includes(globalSearch.toLowerCase()) ||
            v.narration.toLowerCase().includes(globalSearch.toLowerCase()) ||
            (v.partyName || '').toLowerCase().includes(globalSearch.toLowerCase()) ||
            (v.invoiceNumber || '').toLowerCase().includes(globalSearch.toLowerCase())
        ),
    [vouchers, activeFyLabel, globalSearch]
  );

  const pendingApprovals = vouchers.filter((v) => v.status === 'pending_approval');

  const handleSaveManualVoucher = async (targetStatus: 'draft' | 'pending_approval' | 'posted') => {
    if (!activeCompany || !user?.uid || !user.email) return;
    const fyLabel = getFinancialYearForDate(mvDate, activeCompany.fyStartMonth);
    const val = validateVoucherBalance(
      { date: mvDate, fyLabel, gstTreatment: mvGstTreat, gstin: mvGstin, invoiceNumber: mvInvoice, lines: mvLines },
      ledgers,
      { lockedFyLabels, fyStartMonth: activeCompany.fyStartMonth, materialityThresholdMinor: activeCompany.materialityThresholdMinor }
    );
    if (!val.valid && targetStatus !== 'draft') {
      setMvError(val.errors[0]);
      return;
    }
    const now = new Date().toISOString();
    const prefix = mvType.slice(0, 2).toUpperCase();
    const voucher: VoucherRecord = {
      id: makeId('v'),
      companyId: activeCompany.id,
      ownerUid: activeCompany.ownerUid,
      voucherNumber: `${prefix}-${String(vouchers.length + 1).padStart(3, '0')}`,
      voucherType: mvType,
      date: mvDate,
      fyLabel,
      partyName: mvParty || undefined,
      invoiceNumber: mvInvoice || undefined,
      invoiceDate: mvDate,
      gstin: mvGstin || undefined,
      gstTreatment: mvGstTreat,
      narration: mvNarration || `${VOUCHER_TYPE_LABELS[mvType]} entry`,
      lines: mvLines,
      totalDebitMinor: val.totalDebitMinor,
      totalCreditMinor: val.totalCreditMinor,
      status: targetStatus,
      source: 'manual',
      warnings: val.warnings,
      createdByUid: user.uid,
      createdByEmail: user.email,
      approvedByUid: targetStatus === 'posted' ? user.uid : undefined,
      approvedByEmail: targetStatus === 'posted' ? user.email : undefined,
      approvedAt: targetStatus === 'posted' ? now : undefined,
      postedAt: targetStatus === 'posted' ? now : undefined,
      isSample: activeCompany.isSample,
      createdAt: now,
      updatedAt: now,
    };
    await saveVoucher(
      voucher,
      user.email,
      targetStatus === 'posted' ? 'voucher_posted' : targetStatus === 'pending_approval' ? 'voucher_submitted' : 'voucher_created'
    );
    await refreshCompanyData(user.uid, activeCompany.id);
    setShowNewVoucher(false);
  };

  // --- Gate 1: Sign-in required ---
  if (!authReady) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-sm text-slate-500">
        Loading workspace...
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center px-4 py-12 bg-slate-50 dark:bg-slate-950">
        <div className="max-w-lg w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <Calculator className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100 font-display">
            M2M AI Accountant Ultimate
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Global AI Accounting, Finance, Tax &amp; ERP Platform — autonomous document scanning, double-entry books, 17 registers, FIFO/WAC inventory, AR/AP, GST &amp; TDS compliance, Fund Flow, AI Accountant Chat, and Board Meeting Decks.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center justify-center rounded-md bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
          >
            Sign in with Verified Account
          </button>
        </div>
      </div>
    );
  }

  // --- Gate 2: Onboarding (no company yet) ---
  if (!activeCompany) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center px-4 py-12 bg-slate-50 dark:bg-slate-950">
        <div className="max-w-xl w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 space-y-6">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100 font-display">
              Set up M2M AI Accountant
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Create your real company with a full Indian Chart of Accounts, or explore first using a clearly labeled sample company.
            </p>
          </div>
          {errorBanner && <div className="text-xs text-rose-600">{errorBanner}</div>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newCoName.trim()) void handleCreateCompany(newCoName.trim());
            }}
            className="space-y-3"
          >
            <input
              value={newCoName}
              onChange={(e) => setNewCoName(e.target.value)}
              placeholder="Your company legal name (e.g. Sharma Trading Pvt. Ltd.)"
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={creatingCo || !newCoName.trim()}
              className="w-full rounded-md bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {creatingCo ? 'Creating company...' : 'Create My Company'}
            </button>
          </form>
          <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Want to inspect Trial Balance, Balance Sheet, GST/TDS, BRS, and Board Reports right away?
            </div>
            <button
              type="button"
              disabled={creatingCo}
              onClick={handleLoadSample}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Load Sample Company (Bharat Precision Engineering)
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 shrink-0">
        <div className="px-4 py-4 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white lg:rounded-none">
          <div className="text-sm font-semibold font-display tracking-tight">
            M2M AI Accountant Ultimate
          </div>
          <div className="text-[11px] text-cyan-300/90 mt-0.5">
            Global AI Finance, Tax &amp; ERP
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto p-2.5 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`w-full flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
                {item.id === 'vouchers' && pendingApprovals.length > 0 && (
                  <span className="ml-auto font-mono text-[11px] text-amber-700 dark:text-amber-400">
                    {pendingApprovals.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-white dark:bg-slate-900 flex flex-col border-r border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <span className="text-sm font-semibold">Accounting Modules</span>
              <button type="button" onClick={() => setMobileNavOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-2.5 space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveModule(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium ${
                      activeModule === item.id
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-4 py-2.5">
          <button
            type="button"
            className="lg:hidden rounded border border-slate-200 dark:border-slate-700 p-1.5"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="h-4 w-4" />
          </button>

          <select
            value={activeCompany.id}
            onChange={(e) => handleSelectCompany(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium max-w-[220px]"
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={activeFyLabel}
            onChange={(e) => setActiveFyLabel(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium"
          >
            {financialYears.map((fy) => (
              <option key={fy.id} value={fy.label}>
                {fy.label}{fy.locked ? ' (Locked)' : ''}
              </option>
            ))}
          </select>

          <div className="hidden md:flex relative flex-1 max-w-xs ml-2">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search vouchers, invoices, parties..."
              className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveModule('scanner')}
              className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ScanLine className="h-3.5 w-3.5" /> Scan Bill
            </button>
            <button
              type="button"
              onClick={openNewVoucherModal}
              className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" /> New Voucher
            </button>
          </div>
        </header>

        {activeCompany.isSample && (
          <div className="bg-amber-50 dark:bg-amber-950/35 border-b border-amber-200 dark:border-amber-800/70 px-4 py-1.5 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
            <span>Viewing clearly labeled sample company data (Bharat Precision Engineering Pvt. Ltd.).</span>
            <button type="button" onClick={() => setActiveModule('settings')} className="underline font-medium shrink-0">
              Add real company
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {errorBanner && (
            <div className="rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs text-rose-800 dark:text-rose-200">
              {errorBanner}
            </div>
          )}

          {loadingData && (
            <div className="text-xs text-slate-500">Refreshing accounting books...</div>
          )}

          {activeModule === 'dashboard' && (
            <div className="space-y-6">
              <SectionHeader
                title="Executive Financial Dashboard"
                subtitle={`${activeCompany.name} · ${activeFyLabel} · ${activeCompany.framework} · ${bs.balanced ? 'Balance Sheet Balanced' : 'Check Balance Sheet'}`}
                actions={
                  <button
                    type="button"
                    onClick={() => setActiveModule('board_reports')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <FileText className="h-3.5 w-3.5" /> Board Pack
                  </button>
                }
              />

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCell label="Net Revenue" value={<MoneyText minor={pnl.revenueNetMinor} currency={activeCompany.currency} compact />} meta={`Gross Margin: ${pnl.grossMarginPct.toFixed(1)}%`} />
                <StatCell label="Net Profit (PAT)" value={<MoneyText minor={pnl.patMinor} currency={activeCompany.currency} compact colorize />} meta={`Net Margin: ${pnl.netMarginPct.toFixed(1)}%`} />
                <StatCell label="Cash & Bank Balance" value={<MoneyText minor={bs.cashMinor + bs.bankMinor} currency={activeCompany.currency} compact />} meta={`Runway: ${ratios.cashRunwayMonths} months`} />
                <StatCell label="Health Score" value={`${ratios.healthScore} / 100`} meta={`Current Ratio: ${ratios.currentRatio.toFixed(2)}x`} />
                <StatCell label="Trade Receivables" value={<MoneyText minor={bs.tradeReceivablesMinor} currency={activeCompany.currency} compact />} meta={`${ratios.receivableDays} avg debtor days`} />
                <StatCell label="Trade Payables" value={<MoneyText minor={bs.tradePayablesMinor} currency={activeCompany.currency} compact />} meta={`${ratios.payableDays} avg creditor days`} />
                <StatCell label="Net GST Payable" value={<MoneyText minor={gst.netGstPayableMinor} currency={activeCompany.currency} compact />} meta={`TDS Payable: ${formatMoney(gst.tdsPayableMinor, activeCompany.currency, { compact: true })}`} />
                <StatCell label="Pending Approvals" value={String(pendingApprovals.length)} meta={`${findings.length} audit check finding(s)`} />
              </div>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4">
                  <MonthlyCashflowChart data={pnl.monthlySeries} currency={activeCompany.currency} />
                </div>
                <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-3">
                  <h3 className="text-sm font-semibold">Expense Breakdown ({activeFyLabel})</h3>
                  <HorizontalBarList
                    items={[
                      { label: 'Salaries & Employee Benefits', valueText: formatMoney(pnl.employeeExpenseMinor, activeCompany.currency, { compact: true }), pct: pnl.totalIndirectExpensesMinor ? (pnl.employeeExpenseMinor / pnl.totalIndirectExpensesMinor) * 100 : 0, tone: 'indigo' },
                      { label: 'Rent & Facilities', valueText: formatMoney(pnl.rentExpenseMinor, activeCompany.currency, { compact: true }), pct: pnl.totalIndirectExpensesMinor ? (pnl.rentExpenseMinor / pnl.totalIndirectExpensesMinor) * 100 : 0, tone: 'slate' },
                      { label: 'Depreciation', valueText: formatMoney(pnl.depreciationMinor, activeCompany.currency, { compact: true }), pct: pnl.totalIndirectExpensesMinor ? (pnl.depreciationMinor / pnl.totalIndirectExpensesMinor) * 100 : 0, tone: 'amber' },
                      { label: 'Finance Cost & Interest', valueText: formatMoney(pnl.financeCostMinor, activeCompany.currency, { compact: true }), pct: pnl.totalIndirectExpensesMinor ? (pnl.financeCostMinor / pnl.totalIndirectExpensesMinor) * 100 : 0, tone: 'rose' },
                      { label: 'Marketing & Admin', valueText: formatMoney(pnl.marketingExpenseMinor + pnl.adminExpenseMinor, activeCompany.currency, { compact: true }), pct: pnl.totalIndirectExpensesMinor ? ((pnl.marketingExpenseMinor + pnl.adminExpenseMinor) / pnl.totalIndirectExpensesMinor) * 100 : 0, tone: 'emerald' },
                    ]}
                  />
                </div>
              </div>

              {pendingApprovals.length > 0 && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-3">
                  <h3 className="text-sm font-semibold">Maker-Checker Approval Queue</h3>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pendingApprovals.map((v) => (
                      <div key={v.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {v.voucherNumber} · {v.partyName || VOUCHER_TYPE_LABELS[v.voucherType]}
                          </div>
                          <div className="text-slate-500">{v.narration}</div>
                        </div>
                        <div className="flex items-center gap-3">
                          <MoneyText minor={v.totalDebitMinor} currency={activeCompany.currency} className="font-semibold" />
                          <button
                            type="button"
                            onClick={async () => {
                              if (!user.email) return;
                              await saveVoucher(
                                { ...v, status: 'posted', approvedByUid: user.uid, approvedByEmail: user.email, approvedAt: new Date().toISOString(), postedAt: new Date().toISOString() },
                                user.email,
                                'voucher_posted'
                              );
                              await refreshCompanyData(user.uid, activeCompany.id);
                            }}
                            className="rounded bg-emerald-600 px-2.5 py-1 text-white font-medium hover:bg-emerald-500"
                          >
                            Approve &amp; Post
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeModule === 'scanner' && (
            <AccountantScanner
              company={activeCompany}
              ledgers={ledgers}
              vouchers={vouchers}
              activeFyLabel={activeFyLabel}
              lockedFyLabels={lockedFyLabels}
              authTokenGetter={authTokenGetter}
              userUid={user.uid}
              userEmail={user.email || ''}
              onSaveVoucher={async (v, action) => {
                await saveVoucher(v, user.email || '', action);
                await refreshCompanyData(user.uid, activeCompany.id);
              }}
            />
          )}

          {(activeModule === 'vouchers' || activeModule === 'journals') && (
            <div className="space-y-5">
              <SectionHeader
                title={activeModule === 'vouchers' ? 'Vouchers & Approvals' : 'Double-Entry Journal Register'}
                subtitle={`${filteredVouchers.length} voucher(s) in ${activeFyLabel} · Posted vouchers are immutable and require reversal entries`}
                actions={
                  <button
                    type="button"
                    onClick={openNewVoucherModal}
                    className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    <Plus className="h-3.5 w-3.5" /> New Voucher
                  </button>
                }
              />

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50 dark:bg-slate-900">
                      <th className="py-2.5 px-3 text-left font-medium">Date</th>
                      <th className="py-2.5 px-3 text-left font-medium">Voucher #</th>
                      <th className="py-2.5 px-3 text-left font-medium">Type</th>
                      <th className="py-2.5 px-3 text-left font-medium">Party / Narration</th>
                      <th className="py-2.5 px-3 text-right font-medium">Amount</th>
                      <th className="py-2.5 px-3 text-left font-medium">Status</th>
                      <th className="py-2.5 px-3 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {filteredVouchers.map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top">
                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">{v.date}</td>
                        <td className="py-2.5 px-3 font-mono font-medium whitespace-nowrap">{v.voucherNumber}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400">{VOUCHER_TYPE_LABELS[v.voucherType]}</td>
                        <td className="py-2.5 px-3 max-w-sm">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{v.partyName || v.narration}</div>
                          {v.partyName && <div className="text-slate-500 truncate">{v.narration}</div>}
                          {activeModule === 'journals' && (
                            <div className="mt-1 space-y-0.5 text-[11px] font-mono text-slate-500">
                              {v.lines.map((l) => (
                                <div key={l.id}>
                                  {l.side === 'debit' ? 'Dr' : 'Cr'} {l.ledgerName}: {formatMoney(l.amountMinor, activeCompany.currency)}
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap font-medium">
                          <MoneyText minor={v.totalDebitMinor} currency={activeCompany.currency} />
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <StatusLabel status={v.status} />
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                          {v.status === 'pending_approval' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await saveVoucher(
                                  { ...v, status: 'posted', approvedByUid: user.uid, approvedByEmail: user.email || '', approvedAt: new Date().toISOString(), postedAt: new Date().toISOString() },
                                  user.email || '',
                                  'voucher_posted'
                                );
                                await refreshCompanyData(user.uid, activeCompany.id);
                              }}
                              className="text-emerald-600 font-medium hover:underline"
                            >
                              Approve
                            </button>
                          )}
                          {v.status === 'posted' && (
                            <button
                              type="button"
                              onClick={() => {
                                setReversingVoucher(v);
                                setReverseReason('');
                              }}
                              className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 hover:underline"
                            >
                              <RotateCcw className="h-3 w-3" /> Reverse
                            </button>
                          )}
                          {(v.status === 'draft' || v.status === 'rejected') && (
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteDraftVoucher(v);
                                await refreshCompanyData(user.uid, activeCompany.id);
                              }}
                              className="text-rose-600 hover:underline"
                            >
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeModule === 'ledger' && (
            <AccountingBooksHubView
              company={activeCompany}
              fyLabel={activeFyLabel}
              ledgers={ledgers}
              vouchers={vouchers}
              assets={fixedAssets}
              inventoryItems={inventoryItems}
              stockMovements={stockMovements}
            />
          )}
          {activeModule === 'trial_balance' && <TrialBalanceView company={activeCompany} fyLabel={activeFyLabel} ledgers={ledgers} vouchers={vouchers} tb={tb} pnl={pnl} bs={bs} cf={cf} gst={gst} />}
          {activeModule === 'trading' && <TradingAccountView company={activeCompany} fyLabel={activeFyLabel} pnl={pnl} />}
          {activeModule === 'pnl' && <ProfitLossView company={activeCompany} fyLabel={activeFyLabel} pnl={pnl} priorPnl={priorPnl} />}
          {activeModule === 'balance_sheet' && <BalanceSheetView company={activeCompany} fyLabel={activeFyLabel} bs={bs} />}
          {activeModule === 'cash_flow' && (
            <div className="space-y-6">
              <CashFlowView company={activeCompany} fyLabel={activeFyLabel} cf={cf} />
              <ExtendedStatementsPanel company={activeCompany} fyLabel={activeFyLabel} pnl={pnl} bs={bs} cf={cf} />
            </div>
          )}
          {activeModule === 'fixed_assets' && (
            <FixedAssetsView
              company={activeCompany}
              fyLabel={activeFyLabel}
              assets={fixedAssets}
              onSaveAsset={async (a) => {
                await saveFixedAsset(a, user.email || '');
                await refreshCompanyData(user.uid, activeCompany.id);
              }}
            />
          )}
          {activeModule === 'inventory' && (
            <InventoryView
              company={activeCompany}
              fyLabel={activeFyLabel}
              items={inventoryItems}
              movements={stockMovements}
              onSaveItem={async (item, isNew) => {
                await saveInventoryItem(item, user.email || '', isNew);
                await refreshCompanyData(user.uid, activeCompany.id);
              }}
              onRecordMovement={async (mv) => {
                await recordStockMovement(mv, user.email || '');
                await refreshCompanyData(user.uid, activeCompany.id);
              }}
            />
          )}
          {activeModule === 'bank_recon' && (
            <BankReconciliationView
              company={activeCompany}
              ledgers={ledgers}
              vouchers={vouchers}
              tb={tb}
              bankStatements={bankStatements}
              onSaveStatement={async (stmt, action) => {
                await saveBankStatement(stmt, user.email || '', action);
                await refreshCompanyData(user.uid, activeCompany.id);
              }}
            />
          )}
          {activeModule === 'gst_tax' && <GstTaxView company={activeCompany} fyLabel={activeFyLabel} gst={gst} />}
          {activeModule === 'customers' && (
            <PartiesView
              company={activeCompany}
              fyLabel={activeFyLabel}
              partyType="customer"
              parties={parties}
              vouchers={vouchers}
              onSaveParty={async (pty, isNew) => {
                await saveParty(pty, user.email || '', isNew);
                await refreshCompanyData(user.uid, activeCompany.id);
              }}
            />
          )}
          {activeModule === 'suppliers' && (
            <PartiesView
              company={activeCompany}
              fyLabel={activeFyLabel}
              partyType="supplier"
              parties={parties}
              vouchers={vouchers}
              onSaveParty={async (pty, isNew) => {
                await saveParty(pty, user.email || '', isNew);
                await refreshCompanyData(user.uid, activeCompany.id);
              }}
            />
          )}
          {activeModule === 'analysis' && (
            <div className="space-y-6">
              <FinancialAnalysisView company={activeCompany} fyLabel={activeFyLabel} ratios={ratios} vouchers={vouchers} />
              <ExtendedStatementsPanel company={activeCompany} fyLabel={activeFyLabel} pnl={pnl} bs={bs} cf={cf} />
            </div>
          )}
          {activeModule === 'ai_cfo' && (
            <AiCfoView
              company={activeCompany}
              fyLabel={activeFyLabel}
              verifiedSnapshot={verifiedSnapshot}
              authTokenGetter={authTokenGetter}
              onNavigateModule={(modId) => setActiveModule(modId as ModuleId)}
            />
          )}
          {activeModule === 'board_reports' && (
            <BoardReportsView
              company={activeCompany}
              fyLabel={activeFyLabel}
              tb={tb}
              pnl={pnl}
              bs={bs}
              cf={cf}
              gst={gst}
              ratios={ratios}
              vouchers={vouchers}
              verifiedSnapshot={verifiedSnapshot}
              authTokenGetter={authTokenGetter}
            />
          )}
          {activeModule === 'audit' && (
            <AuditComplianceView
              findings={findings}
              auditLogs={auditLogs}
              financialYears={financialYears}
              onToggleFyLock={async (fy) => {
                await saveFinancialYear(
                  { ...fy, locked: !fy.locked, lockedBy: !fy.locked ? user.email || undefined : undefined, lockedAt: !fy.locked ? new Date().toISOString() : undefined },
                  user.email || '',
                  !fy.locked ? 'fy_locked' : 'fy_unlocked'
                );
                await refreshCompanyData(user.uid, activeCompany.id);
              }}
            />
          )}
          {activeModule === 'settings' && (
            <SettingsView
              company={activeCompany}
              ledgers={ledgers}
              vouchers={vouchers}
              onSaveCompany={async (c) => {
                await saveCompany(c, user.email || '');
                await refreshCompanies();
              }}
              onCreateCompany={handleCreateCompany}
              onLoadSample={handleLoadSample}
            />
          )}
        </main>
      </div>

      {/* New Manual Voucher Modal */}
      {showNewVoucher && (
        <ModalShell title="New Double-Entry Voucher" onClose={() => setShowNewVoucher(false)} maxWidth="max-w-3xl">
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4 text-xs">
              <label className="space-y-1">
                <span>Type</span>
                <select value={mvType} onChange={(e) => setMvType(e.target.value as VoucherType)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm">
                  {Object.entries(VOUCHER_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span>Date</span>
                <input type="date" value={mvDate} onChange={(e) => setMvDate(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm" />
              </label>
              <label className="space-y-1">
                <span>GST Treatment</span>
                <select value={mvGstTreat} onChange={(e) => setMvGstTreat(e.target.value as GstTreatment)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm">
                  <option value="none">No GST</option>
                  <option value="intra_state_gst">Intra-State (CGST+SGST)</option>
                  <option value="inter_state_igst">Inter-State (IGST)</option>
                  <option value="exempt">Exempt</option>
                </select>
              </label>
              <label className="space-y-1">
                <span>Invoice #</span>
                <input value={mvInvoice} onChange={(e) => setMvInvoice(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm" />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <label className="space-y-1"><span>Party Name</span><input value={mvParty} onChange={(e) => setMvParty(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm" /></label>
              <label className="space-y-1"><span>GSTIN</span><input value={mvGstin} onChange={(e) => setMvGstin(e.target.value.toUpperCase())} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm font-mono" /></label>
            </div>
            <label className="block text-xs space-y-1"><span>Narration</span><input value={mvNarration} onChange={(e) => setMvNarration(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm" /></label>

            {mvGstTreat !== 'none' && mvGstTreat !== 'exempt' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500">Auto-split GST on base amount:</span>
                {[5, 12, 18, 28].map((r) => (
                  <button key={r} type="button" onClick={() => applyGstQuickSplit(r)} className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
                    {r}% GST
                  </button>
                ))}
              </div>
            )}

            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-1.5 text-left">Ledger</th>
                  <th className="py-1.5 text-left w-24">Dr / Cr</th>
                  <th className="py-1.5 text-right w-36">Amount</th>
                  <th className="py-1.5 w-8" />
                </tr>
              </thead>
              <tbody>
                {mvLines.map((ln, idx) => (
                  <tr key={ln.id} className="border-b border-slate-100 dark:border-slate-800/50">
                    <td className="py-1.5 pr-2">
                      <select
                        value={ln.ledgerId}
                        onChange={(e) => {
                          const led = ledgers.find((l) => l.id === e.target.value);
                          if (!led) return;
                          setMvLines((prev) => prev.map((p, i) => (i === idx ? { ...p, ledgerId: led.id, ledgerName: led.name } : p)));
                        }}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                      >
                        {ledgers.map((l) => <option key={l.id} value={l.id}>{l.code} — {l.name}</option>)}
                      </select>
                    </td>
                    <td className="py-1.5 pr-2">
                      <select
                        value={ln.side}
                        onChange={(e) => setMvLines((prev) => prev.map((p, i) => (i === idx ? { ...p, side: e.target.value as 'debit' | 'credit' } : p)))}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                      >
                        <option value="debit">Debit</option>
                        <option value="credit">Credit</option>
                      </select>
                    </td>
                    <td className="py-1.5 pr-2">
                      <input
                        type="number"
                        step="0.01"
                        value={fromMinor(ln.amountMinor)}
                        onChange={(e) => setMvLines((prev) => prev.map((p, i) => (i === idx ? { ...p, amountMinor: toMinor(e.target.value) } : p)))}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-right font-mono tabular-nums"
                      />
                    </td>
                    <td className="py-1.5 text-right">
                      <button type="button" onClick={() => setMvLines((prev) => prev.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {mvError && <div className="text-xs text-rose-600">{mvError}</div>}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() =>
                  setMvLines((prev) => [
                    ...prev,
                    { id: makeId('ln'), ledgerId: ledgers[0].id, ledgerName: ledgers[0].name, side: 'debit', amountMinor: 0 },
                  ])
                }
                className="text-xs text-indigo-600 font-medium hover:underline"
              >
                + Add Line
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => handleSaveManualVoucher('draft')} className="rounded border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs">Save Draft</button>
                <button type="button" onClick={() => handleSaveManualVoucher('pending_approval')} className="rounded border border-amber-400 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-300">Submit for Approval</button>
                <button type="button" onClick={() => handleSaveManualVoucher('posted')} className="rounded bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500">Approve &amp; Post</button>
              </div>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Reversal Modal */}
      {reversingVoucher && (
        <ModalShell title={`Reverse Posted Voucher ${reversingVoucher.voucherNumber}`} onClose={() => setReversingVoucher(null)} maxWidth="max-w-md">
          <div className="space-y-4 text-sm">
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              Posted vouchers are immutable. Reversing creates an equal opposite voucher linked in the audit trail while preserving the original record.
            </p>
            <input
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="Reason for reversal (required for audit trail)..."
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReversingVoucher(null)} className="rounded border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs">Cancel</button>
              <button
                type="button"
                disabled={!reverseReason.trim()}
                onClick={async () => {
                  await reversePostedVoucher(reversingVoucher, user.uid, user.email || '', reverseReason.trim());
                  await refreshCompanyData(user.uid, activeCompany.id);
                  setReversingVoucher(null);
                }}
                className="rounded bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500 disabled:opacity-50"
              >
                Confirm Reversal
              </button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
