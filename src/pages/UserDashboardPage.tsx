import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Printer,
  Receipt,
  Search,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import { AI_TOOLS, type AiToolDefinition } from '../data/tools';
import {
  getFavoriteToolIds,
  getProductTheme,
  getRecentToolIds,
  toggleFavoriteToolId,
} from '../data/designSystem';
import { useAuth } from '../context/AuthContext';
import {
  getTodayUtcDate,
  subscribeToUserConversations,
  subscribeToUserUsageLogs,
  updateDisplayName,
  type ConversationRecord,
  type UsageLogRecord,
} from '../lib/firestoreService';
import { ToolIcon } from '../components/BrandMark';
import type { AppRoute } from '../components/Navbar';

interface UserDashboardPageProps {
  onNavigate: (route: AppRoute, conversationId?: string) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

interface ServerQuotaSnapshot {
  plan: 'free' | 'basic' | 'pro' | 'enterprise';
  dailyLimit: number;
  requestsToday: number;
  remainingToday: number;
  totalRequests: number;
  creditsBalance: number;
  recentCreditTransactions: Array<{
    id: string;
    delta: number;
    reason: string;
    createdAt: string;
  }>;
}

interface BillingInvoiceItem {
  invoiceNumber: string;
  paymentId: string;
  orderOrSubscriptionId: string;
  description: string;
  subtotalInr: number;
  gstInr: number;
  totalInr: number;
  currency: 'INR';
  status: 'paid' | 'refunded';
  issuedAt: string;
  refundId?: string;
}

export function UserDashboardPage({ onNavigate, onOpenAuth }: UserDashboardPageProps) {
  const { firebaseUser, userProfile, isVerified, getIdToken } = useAuth();
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [usageLogs, setUsageLogs] = useState<UsageLogRecord[]>([]);
  const [serverQuota, setServerQuota] = useState<ServerQuotaSnapshot | null>(null);
  const [invoices, setInvoices] = useState<BillingInvoiceItem[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<BillingInvoiceItem | null>(null);
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [quickSearch, setQuickSearch] = useState('');
  const [favoriteIds, setFavoriteIds] = useState<AiToolDefinition['id'][]>(() =>
    getFavoriteToolIds()
  );
  const [recentIds] = useState<AiToolDefinition['id'][]>(() => getRecentToolIds());

  useEffect(() => {
    if (userProfile) {
      setDisplayNameInput(userProfile.displayName || '');
    }
  }, [userProfile]);

  const dashboardUid = firebaseUser?.uid || '';

  useEffect(() => {
    if (!dashboardUid || !isVerified) return;
    const unsubConv = subscribeToUserConversations(dashboardUid, null, setConversations);
    const unsubLogs = subscribeToUserUsageLogs(dashboardUid, setUsageLogs);

    let active = true;
    void (async () => {
      try {
        const token = await getIdToken();
        const headers = { Authorization: `Bearer ${token}` };
        const [qResp, bResp] = await Promise.all([
          fetch('/api/account/quota', { headers }).catch(() => null),
          fetch('/api/razorpay/billing-history', { headers }).catch(() => null),
        ]);
        if (!active) return;
        if (qResp && qResp.ok) {
          const qData = (await qResp.json()) as ServerQuotaSnapshot;
          setServerQuota(qData);
        }
        if (bResp && bResp.ok) {
          const bData = (await bResp.json()) as { invoices?: BillingInvoiceItem[] };
          if (Array.isArray(bData.invoices)) setInvoices(bData.invoices);
        }
      } catch {
        // Silently keep Firestore metrics visible if server quota call fails
      }
    })();

    return () => {
      active = false;
      unsubConv();
      unsubLogs();
    };
  }, [dashboardUid, isVerified, getIdToken]);

  const favoriteTools = useMemo(
    () =>
      favoriteIds
        .map((id) => AI_TOOLS.find((t) => t.id === id))
        .filter((t): t is AiToolDefinition => Boolean(t)),
    [favoriteIds]
  );

  const recentTools = useMemo(
    () =>
      recentIds
        .map((id) => AI_TOOLS.find((t) => t.id === id))
        .filter((t): t is AiToolDefinition => Boolean(t)),
    [recentIds]
  );

  const searchResults = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return [];
    return AI_TOOLS.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.shortName.toLowerCase().includes(q) ||
        t.categoryLabel.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
    ).slice(0, 6);
  }, [quickSearch]);

  if (!firebaseUser || !isVerified || !userProfile) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="p-8 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
            M2M AI Account
          </p>
          <h1 className="mt-1.5 text-xl font-bold text-[#101629] dark:text-white">
            User Dashboard
          </h1>
          <p className="mt-2 text-sm text-[#525E7A] dark:text-[#A4ADC2]">
            Sign in with a verified account to view your usage limits, favorite tools, saved AI conversations, and subscription status.
          </p>
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-5 py-2.5 rounded-xl m2m-gradient-primary text-white text-sm font-semibold hover:opacity-95"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('signup')}
              className="px-5 py-2.5 rounded-xl border border-[#101629]/15 dark:border-white/15 text-sm font-semibold text-[#101629] dark:text-white"
            >
              Create Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const today = getTodayUtcDate();
  const effectiveDailyLimit = serverQuota?.dailyLimit ?? userProfile.dailyLimit;
  const usedToday =
    serverQuota?.requestsToday ??
    (userProfile.lastRequestDate === today ? userProfile.requestsToday : 0);
  const remaining = serverQuota?.remainingToday ?? Math.max(0, effectiveDailyLimit - usedToday);
  const quotaPct = Math.min(
    100,
    Math.round((usedToday / Math.max(1, effectiveDailyLimit)) * 100)
  );
  const creditsBalance = serverQuota?.creditsBalance ?? 0;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayNameInput.trim()) {
      setProfileError('Display name cannot be empty.');
      return;
    }
    setSavingProfile(true);
    setProfileSaved(false);
    setProfileError(null);
    try {
      await updateDisplayName(userProfile.uid, displayNameInput);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 2500);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#101629]/10 dark:border-white/10">
        <div className="flex items-center gap-4">
          <img
            src={
              firebaseUser.photoURL ||
              '/src/assets/images/avatar_executive_user_1796385210733.jpg'
            }
            alt={userProfile.displayName}
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-full object-cover border-2 border-[#8055F7]/40"
          />
          <div>
            <h1 className="text-2xl font-bold text-[#101629] dark:text-white">
              {userProfile.displayName}
            </h1>
            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              {userProfile.email} · {userProfile.plan.toUpperCase()} Plan · Role:{' '}
              {userProfile.role}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'workspace' })}
            className="px-4 py-2 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-xs font-semibold hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] transition-colors"
          >
            Google Workspace
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'billing' })}
            className="px-4 py-2 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-xs font-semibold hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] transition-colors"
          >
            Manage Plan
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'tool', toolId: 'chat' })}
            className="px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-semibold hover:opacity-95 transition-opacity"
          >
            Open AI Chat
          </button>
        </div>
      </div>

      {/* Global Tool Search + Quick Launch */}
      <div className="p-5 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#101629] dark:text-white">
              Quick Workspace Launcher
            </h2>
            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              Jump straight to any of your 18 AI, media, or design workspaces
            </p>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              placeholder="Find a tool (Studio, Fashion, Browser...)"
              aria-label="Find a workspace tool"
              className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
            />
            {quickSearch && (
              <button
                type="button"
                onClick={() => setQuickSearch('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#525E7A] dark:text-[#A4ADC2]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {quickSearch ? (
          searchResults.length === 0 ? (
            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              No workspaces matched "{quickSearch}".
            </p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {searchResults.map((tool) => {
                const pTheme = getProductTheme(tool.id);
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => onNavigate({ view: 'tool', toolId: tool.id })}
                    className={`p-3.5 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#202B42]/70 ${pTheme.ringHoverClass} text-left flex items-center justify-between gap-3 transition-colors`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-lg ${pTheme.iconBgClass} ${pTheme.iconTextClass} flex items-center justify-center shrink-0`}
                      >
                        <ToolIcon toolId={tool.id} className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#101629] dark:text-white truncate">
                          {tool.name}
                        </p>
                        <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2] truncate">
                          {tool.categoryLabel}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[#8055F7] dark:text-[#16C7DF] shrink-0" />
                  </button>
                );
              })}
            </div>
          )
        ) : (
          <div className="space-y-4">
            {/* Pinned Favorites */}
            <div>
              <div className="flex items-center gap-1.5 mb-2.5 text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                <span>Favorite Tools</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {favoriteTools.map((tool) => {
                  const pTheme = getProductTheme(tool.id);
                  return (
                    <div
                      key={tool.id}
                      className={`group relative p-3 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#202B42]/60 ${pTheme.ringHoverClass} transition-colors`}
                    >
                      <button
                        type="button"
                        onClick={() => onNavigate({ view: 'tool', toolId: tool.id })}
                        className="w-full text-left flex items-center gap-2.5 pr-4"
                      >
                        <span
                          className={`w-7 h-7 rounded-lg ${pTheme.iconBgClass} ${pTheme.iconTextClass} flex items-center justify-center shrink-0`}
                        >
                          <ToolIcon toolId={tool.id} className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-xs font-semibold text-[#101629] dark:text-white truncate">
                          {tool.shortName}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setFavoriteIds(toggleFavoriteToolId(tool.id))}
                        aria-label={`Unpin ${tool.shortName}`}
                        className="absolute right-2 top-2 text-amber-500 opacity-70 hover:opacity-100"
                      >
                        <Star className="w-3 h-3 fill-amber-500" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Recently Visited */}
            {recentTools.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 mb-2 text-[11px] font-bold uppercase tracking-wider text-[#525E7A] dark:text-[#A4ADC2]">
                  <Clock className="w-3.5 h-3.5 text-[#8055F7] dark:text-[#16C7DF]" />
                  <span>Recently Used</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentTools.map((tool) => {
                    const pTheme = getProductTheme(tool.id);
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => onNavigate({ view: 'tool', toolId: tool.id })}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#101629] hover:border-[#8055F7]/50 text-xs font-medium text-[#101629] dark:text-white transition-colors"
                      >
                        <span className={pTheme.iconTextClass}>
                          <ToolIcon toolId={tool.id} className="w-3.5 h-3.5" />
                        </span>
                        <span>{tool.shortName}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]">
          <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">Daily Requests Used</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#101629] dark:text-white">
            {usedToday} / {effectiveDailyLimit}
          </p>
          <div className="mt-3 h-1.5 w-full rounded-full bg-[#E8ECF5] dark:bg-[#202B42] overflow-hidden">
            <div className="h-full m2m-gradient-primary" style={{ width: `${quotaPct}%` }} />
          </div>
          {userProfile.referralBonusCredits ? (
            <p className="mt-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              Includes +{userProfile.referralBonusCredits} Referral Bonus Credits
            </p>
          ) : null}
        </div>

        <div className="p-5 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]">
          <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">Remaining Today</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#101629] dark:text-white">
            {remaining}
          </p>
          <p className="mt-2 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
            Resets daily at 00:00 UTC · Referrals: {Math.min(5, userProfile.referralCount ?? 0)}/5
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]">
          <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-[#8055F7] dark:text-[#16C7DF]" />
            <span>AI Credit Wallet</span>
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#101629] dark:text-white">
            {creditsBalance.toLocaleString()}
          </p>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'billing' })}
            className="mt-2 text-xs font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:underline"
          >
            Top up credits →
          </button>
        </div>

        <div className="p-5 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]">
          <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">Saved Conversations</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#101629] dark:text-white">
            {conversations.length}
          </p>
          <p className="mt-2 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
            Total AI runs: {serverQuota?.totalRequests ?? userProfile.totalRequests}
          </p>
        </div>
      </div>

      {/* Credit Transactions & Verified Billing / GST Invoices */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 p-6 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#101629] dark:text-white flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF]" />
              <span>Credit Wallet Ledger</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'billing' })}
              className="text-xs font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:underline"
            >
              Buy Packs
            </button>
          </div>
          {!serverQuota || serverQuota.recentCreditTransactions.length === 0 ? (
            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">
              No prepaid credit transactions yet. Credits never expire and kick in automatically when your daily plan limit is reached.
            </p>
          ) : (
            <div className="divide-y divide-[#101629]/8 dark:divide-white/8 text-xs">
              {serverQuota.recentCreditTransactions.slice(0, 6).map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-[#101629] dark:text-white truncate">{tx.reason}</p>
                    <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">
                      {new Date(tx.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span
                    className={`font-mono font-bold tabular-nums shrink-0 ${
                      tx.delta >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {tx.delta >= 0 ? `+${tx.delta}` : tx.delta}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 p-6 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#101629] dark:text-white flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF]" />
              <span>Verified Billing &amp; GST Invoices</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'billing' })}
              className="text-xs font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:underline"
            >
              Manage Plan
            </button>
          </div>
          {invoices.length === 0 ? (
            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              GST-ready invoices appear here automatically after verified Razorpay subscription or credit pack payments.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[#525E7A] dark:text-[#A4ADC2] border-b border-[#101629]/10 dark:border-white/10">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Invoice</th>
                    <th className="py-2 pr-3 font-semibold">Description</th>
                    <th className="py-2 pr-3 font-semibold text-right">Total</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 text-right font-semibold">Print</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#101629]/8 dark:divide-white/8">
                  {invoices.map((inv) => (
                    <tr key={inv.invoiceNumber}>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#101629] dark:text-white whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-2.5 pr-3 text-[#525E7A] dark:text-[#A4ADC2]">
                        {inv.description}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums whitespace-nowrap">
                        ₹{inv.totalInr.toFixed(2)}
                      </td>
                      <td className="py-2.5 pr-3 capitalize">
                        <span
                          className={
                            inv.status === 'paid'
                              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              : 'text-amber-700 dark:text-amber-400 font-semibold'
                          }
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(inv)}
                          className="inline-flex items-center gap-1 text-[#8055F7] dark:text-[#16C7DF] font-semibold hover:underline"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Profile Settings & Recent Threads */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 p-6 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]">
          <h2 className="text-base font-bold text-[#101629] dark:text-white">
            Account Profile
          </h2>
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2] mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                maxLength={120}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2] mb-1">
                Account Email
              </label>
              <input
                type="email"
                value={userProfile.email}
                disabled
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#E8ECF5]/60 dark:bg-[#101629]/60 text-[#525E7A] dark:text-[#A4ADC2]"
              />
            </div>

            {profileError && (
              <p className="text-xs text-red-600 dark:text-red-400">{profileError}</p>
            )}

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60 hover:opacity-95"
              >
                {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Profile</span>
              </button>
              {profileSaved && (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Saved</span>
                </span>
              )}
            </div>
          </form>
        </div>

        <div className="lg:col-span-7 p-6 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]">
          <h2 className="text-base font-bold text-[#101629] dark:text-white">
            Recent AI Conversations
          </h2>
          {conversations.length === 0 ? (
            <div className="mt-4 py-4 text-center">
              <p className="text-sm text-[#525E7A] dark:text-[#A4ADC2]">
                You have not started any AI conversations yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'tool', toolId: 'chat' })}
                className="mt-3 px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-semibold"
              >
                Start First Chat
              </button>
            </div>
          ) : (
            <div className="mt-3 divide-y divide-[#101629]/8 dark:divide-white/8">
              {conversations.slice(0, 6).map((conv) => {
                const toolMeta = AI_TOOLS.find((t) => t.id === conv.toolId);
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() =>
                      onNavigate({ view: 'tool', toolId: conv.toolId }, conv.id)
                    }
                    className="w-full py-2.5 flex items-center justify-between gap-4 text-left hover:bg-[#F6F8FC] dark:hover:bg-[#202B42]/60 px-2 rounded-xl transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#101629] dark:text-white truncate">
                        {conv.title}
                      </p>
                      <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                        {toolMeta?.name || conv.toolId} · {conv.messageCount} messages
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF] shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Usage Audit Table */}
      <div className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#101629]/10 dark:border-white/10">
          <h2 className="text-base font-bold text-[#101629] dark:text-white">
            Recent Usage Activity
          </h2>
        </div>

        {usageLogs.length === 0 ? (
          <p className="p-6 text-sm text-[#525E7A] dark:text-[#A4ADC2]">
            No usage records recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F6F8FC] dark:bg-[#101629] text-[#525E7A] dark:text-[#A4ADC2] border-b border-[#101629]/10 dark:border-white/10">
                <tr>
                  <th className="py-3 px-4 font-semibold">Tool</th>
                  <th className="py-3 px-4 font-semibold">Model</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Prompt Chars</th>
                  <th className="py-3 px-4 font-semibold text-right">Output Chars</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#101629]/8 dark:divide-white/8">
                {usageLogs.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-[#F6F8FC] dark:hover:bg-[#202B42]/40"
                  >
                    <td className="py-3 px-4 font-medium text-[#101629] dark:text-white capitalize">
                      {log.toolId}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#525E7A] dark:text-[#A4ADC2]">
                      {log.model}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          log.status === 'success'
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : log.status === 'pending_integration'
                              ? 'text-amber-700 dark:text-amber-400 font-medium'
                              : 'text-red-700 dark:text-red-400 font-medium'
                        }
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {log.promptChars}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {log.responseChars}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Safe In-App Printable GST Invoice Modal */}
      {selectedInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gst-invoice-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8055F7]">
                  Tax Invoice (GST Inclusive)
                </p>
                <h3 id="gst-invoice-title" className="text-lg font-bold font-mono text-slate-900 dark:text-white">
                  {selectedInvoice.invoiceNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                aria-label="Close invoice"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs border-y border-slate-200 dark:border-slate-800 py-3">
              <div className="flex justify-between">
                <span className="text-slate-500">Billed To</span>
                <span className="font-medium text-slate-900 dark:text-white">{userProfile.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Issued Date</span>
                <span>{new Date(selectedInvoice.issuedAt).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment ID</span>
                <span className="font-mono">{selectedInvoice.paymentId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Item</span>
                <span className="text-right font-medium">{selectedInvoice.description}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Taxable Subtotal</span>
                <span className="font-mono">₹{selectedInvoice.subtotalInr.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">GST (18%)</span>
                <span className="font-mono">₹{selectedInvoice.gstInr.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-slate-900 dark:text-white pt-1">
                <span>Total ({selectedInvoice.status.toUpperCase()})</span>
                <span className="font-mono">₹{selectedInvoice.totalInr.toFixed(2)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg m2m-gradient-primary text-white text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
