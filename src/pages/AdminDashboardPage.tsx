import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Cpu,
  CreditCard,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  Save,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  formatCurrencyAmount,
  getPaymentMethodDefinition,
} from '../../shared/paymentsCatalog';
import { useAuth } from '../context/AuthContext';
import {
  DEFAULT_MERCHANT_SETTINGS,
  adminListAllUsers,
  adminListContactMessages,
  adminListRecentUsageLogs,
  adminListSubscriptions,
  adminSaveMerchantSettings,
  adminUpdateSubscriptionStatus,
  adminUpdateUserPlanAndRole,
  getMerchantSettings,
  type ContactMessageRecord,
  type MerchantSettings,
  type PlanTier,
  type SubscriptionRecord,
  type UsageLogRecord,
  type UserProfile,
  type UserRole,
} from '../lib/firestoreService';
import { BrowserAdminPanel } from '../components/browser/BrowserAdminPanel';
import { StoryVerseAdminPanel } from '../components/storyverse/StoryVerseAdminPanel';

function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function detectMerchantCardNetwork(
  digits: string
): 'Visa' | 'Mastercard' | 'RuPay' | 'Amex' | 'Other' {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^(60|65|81|82|508)/.test(digits)) return 'RuPay';
  return 'Other';
}

function formatReceivingExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

const PLAN_DAILY_LIMITS: Record<PlanTier, number> = {
  free: 25,
  basic: 150,
  pro: 500,
  enterprise: 5000,
};

interface SelfSystemStatusItem {
  id: string;
  name: string;
  engineType: 'self_software' | 'self_plus_web';
  status: 'active';
  summary: string;
}

interface AdminRevenueAnalyticsPayload {
  revenue: {
    totalRevenueInr: number;
    totalRefundedInr: number;
    estimatedMrrInr: number;
    paidInvoiceCount: number;
    refundedInvoiceCount: number;
    activeSubscriptionCount: number;
    failedPaymentCount: number;
  };
  recentInvoices: Array<{
    invoiceNumber: string;
    paymentId: string;
    uid: string;
    email: string;
    description: string;
    totalInr: number;
    status: 'paid' | 'refunded';
    issuedAt: string;
    refundId?: string;
  }>;
  usage: {
    activeTrackedUsers: number;
    requestsTodayTotal: number;
    requestsAllTimeTotal: number;
    totalCreditsCirculating: number;
    topTools: Array<{ toolId: string; requests: number }>;
    topUsers: Array<{
      uid: string;
      email: string;
      requestsToday: number;
      totalRequests: number;
      creditsBalance: number;
      lastToolId?: string;
    }>;
  };
}

export function AdminDashboardPage() {
  const { isAdmin, authReady, getIdToken } = useAuth();
  const [tab, setTab] = useState<'users' | 'revenue' | 'usage' | 'subscriptions' | 'payments' | 'systems' | 'browser' | 'storyverse' | 'contact'>(
    'users'
  );
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [logs, setLogs] = useState<UsageLogRecord[]>([]);
  const [subs, setSubs] = useState<SubscriptionRecord[]>([]);
  const [messages, setMessages] = useState<ContactMessageRecord[]>([]);
  const [revenueAnalytics, setRevenueAnalytics] = useState<AdminRevenueAnalyticsPayload | null>(null);
  const [confirmRefundPaymentId, setConfirmRefundPaymentId] = useState<string | null>(null);
  const [refundingPaymentId, setRefundingPaymentId] = useState<string | null>(null);
  const [merchantForm, setMerchantForm] = useState<Omit<MerchantSettings, 'updatedAt'>>({
    ...DEFAULT_MERCHANT_SETTINGS,
  });
  const [receivingCardDigitsInput, setReceivingCardDigitsInput] = useState<string>('');
  const [previewQrDataUrl, setPreviewQrDataUrl] = useState<string>('');
  const [savingMerchant, setSavingMerchant] = useState(false);
  const [engineMode, setEngineMode] = useState<'hybrid' | 'self_only'>('hybrid');
  const [cloudAiActive, setCloudAiActive] = useState(false);
  const [subsystems, setSubsystems] = useState<SelfSystemStatusItem[]>([]);
  const [savingEngineMode, setSavingEngineMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [savingSubId, setSavingSubId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const userMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of users) {
      map.set(u.uid, u);
    }
    return map;
  }, [users]);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken().catch(() => '');
      const [u, l, s, m, merchant, engineResp, analyticsResp] = await Promise.all([
        adminListAllUsers(),
        adminListRecentUsageLogs(),
        adminListSubscriptions(),
        adminListContactMessages(),
        getMerchantSettings(),
        fetch('/api/system/engine-mode').then((r) => r.json()).catch(() => null),
        token
          ? fetch('/api/razorpay/admin-analytics', {
              headers: { Authorization: `Bearer ${token}` },
            })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          : Promise.resolve(null),
      ]);
      setUsers(u);
      setLogs(l);
      setSubs(s);
      setMessages(m);
      if (analyticsResp && typeof analyticsResp === 'object' && analyticsResp.revenue && analyticsResp.usage) {
        const rev = analyticsResp.revenue;
        const usg = analyticsResp.usage;
        setRevenueAnalytics({
          revenue: {
            totalRevenueInr: Number(rev.totalRevenueInr ?? 0) || 0,
            totalRefundedInr: Number(rev.totalRefundedInr ?? 0) || 0,
            estimatedMrrInr: Number(rev.estimatedMrrInr ?? 0) || 0,
            paidInvoiceCount: Number(rev.paidInvoiceCount ?? 0) || 0,
            refundedInvoiceCount: Number(rev.refundedInvoiceCount ?? 0) || 0,
            activeSubscriptionCount: Number(rev.activeSubscriptionCount ?? 0) || 0,
            failedPaymentCount: Number(rev.failedPaymentCount ?? 0) || 0,
          },
          recentInvoices: Array.isArray(analyticsResp.recentInvoices)
            ? analyticsResp.recentInvoices
            : [],
          usage: {
            activeTrackedUsers: Number(usg.activeTrackedUsers ?? usg.trackedUsers ?? 0) || 0,
            requestsTodayTotal: Number(usg.requestsTodayTotal ?? usg.totalRequestsToday ?? 0) || 0,
            requestsAllTimeTotal: Number(usg.requestsAllTimeTotal ?? usg.totalLifetimeRequests ?? 0) || 0,
            totalCreditsCirculating: Number(usg.totalCreditsCirculating ?? usg.totalCirculatingCredits ?? 0) || 0,
            topTools: Array.isArray(usg.topTools)
              ? usg.topTools.map((t: { toolId?: string; requests?: number; count?: number }) => ({
                  toolId: String(t.toolId ?? 'unknown'),
                  requests: Number(t.requests ?? t.count ?? 0) || 0,
                }))
              : [],
            topUsers: Array.isArray(usg.topUsers)
              ? usg.topUsers.map(
                  (usr: {
                    uid?: string;
                    email?: string;
                    requestsToday?: number;
                    totalRequests?: number;
                    creditsBalance?: number;
                    lastToolId?: string;
                  }) => ({
                    uid: String(usr.uid ?? ''),
                    email: String(usr.email ?? 'unknown'),
                    requestsToday: Number(usr.requestsToday ?? 0) || 0,
                    totalRequests: Number(usr.totalRequests ?? 0) || 0,
                    creditsBalance: Number(usr.creditsBalance ?? 0) || 0,
                    lastToolId: usr.lastToolId,
                  })
                )
              : [],
          },
        });
      }
      if (engineResp && (engineResp.mode === 'hybrid' || engineResp.mode === 'self_only')) {
        setEngineMode(engineResp.mode);
        setCloudAiActive(Boolean(engineResp.cloudAiActive));
        if (Array.isArray(engineResp.subsystems)) {
          setSubsystems(engineResp.subsystems as SelfSystemStatusItem[]);
        }
      }

      setMerchantForm({
        merchantName: merchant.merchantName || 'M2M AI',
        upiId: merchant.upiId || '',
        paypalLink: merchant.paypalLink || '',
        wiseLink: merchant.wiseLink || '',
        payoneerHandle: merchant.payoneerHandle || '',
        amazonPayId: merchant.amazonPayId || '',
        bankDetails: merchant.bankDetails || '',
        customQrUrl: merchant.customQrUrl || '',
        autoActivatePayments: Boolean(merchant.autoActivatePayments),
        receivingCardHolder: merchant.receivingCardHolder || '',
        receivingCardBank: merchant.receivingCardBank || '',
        receivingCardType: merchant.receivingCardType || '',
        receivingCardNetwork: merchant.receivingCardNetwork || '',
        receivingCardLast4: merchant.receivingCardLast4 || '',
        receivingCardExpiry: merchant.receivingCardExpiry || '',
        receivingCardSettlementAlias: merchant.receivingCardSettlementAlias || '',
      });
      setReceivingCardDigitsInput(
        merchant.receivingCardLast4 ? `•••• •••• •••• ${merchant.receivingCardLast4}` : ''
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authReady && isAdmin) {
      void loadAll();
    } else if (authReady) {
      setLoading(false);
    }
  }, [authReady, isAdmin]);

  useEffect(() => {
    const cleanUpi = merchantForm.upiId.trim();
    if (!cleanUpi) {
      setPreviewQrDataUrl('');
      return;
    }
    const payeeName = merchantForm.merchantName.trim() || 'M2M AI';
    const upiUri = `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(
      payeeName
    )}&am=299&cu=INR&tn=${encodeURIComponent('M2M Pro Monthly')}`;
    let canceled = false;
    QRCode.toDataURL(upiUri, { width: 220, margin: 2 })
      .then((dataUrl) => {
        if (!canceled) setPreviewQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!canceled) setPreviewQrDataUrl('');
      });
    return () => {
      canceled = true;
    };
  }, [merchantForm.upiId, merchantForm.merchantName]);

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Admin Access Required
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            This console is restricted to verified M2M AI administrators.
          </p>
        </div>
      </div>
    );
  }

  const handlePlanChange = async (user: UserProfile, nextPlan: PlanTier) => {
    setSavingUid(user.uid);
    try {
      const nextLimit = PLAN_DAILY_LIMITS[nextPlan];
      await adminUpdateUserPlanAndRole({
        targetUid: user.uid,
        plan: nextPlan,
        role: user.role,
        dailyLimit: nextLimit,
      });
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === user.uid ? { ...u, plan: nextPlan, dailyLimit: nextLimit } : u
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user plan.');
    } finally {
      setSavingUid(null);
    }
  };

  const handleRoleChange = async (user: UserProfile, nextRole: UserRole) => {
    setSavingUid(user.uid);
    try {
      await adminUpdateUserPlanAndRole({
        targetUid: user.uid,
        plan: user.plan,
        role: nextRole,
        dailyLimit: user.dailyLimit,
      });
      setUsers((prev) =>
        prev.map((u) => (u.uid === user.uid ? { ...u, role: nextRole } : u))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user role.');
    } finally {
      setSavingUid(null);
    }
  };

  const handleActivateSub = async (sub: SubscriptionRecord) => {
    setSavingSubId(sub.id);
    setError(null);
    setNotice(null);
    try {
      const nextProvider =
        sub.provider === 'stripe_pending' ? 'admin_granted' : sub.provider || 'admin_granted';
      const result = await adminUpdateSubscriptionStatus({
        subscription: sub,
        status: 'active',
        provider: nextProvider,
        upgradeUserAccount: true,
      });
      setSubs((prev) =>
        prev.map((s) =>
          s.id === sub.id ? { ...s, status: 'active', provider: nextProvider } : s
        )
      );
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === sub.userId
            ? {
                ...u,
                plan: sub.plan,
                dailyLimit: result.upgradedLimit || PLAN_DAILY_LIMITS[sub.plan],
              }
            : u
        )
      );
      setNotice(
        `Payment confirmed and ${sub.plan.toUpperCase()} access activated for ${
          userMap.get(sub.userId)?.email || sub.userId
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update subscription.');
    } finally {
      setSavingSubId(null);
    }
  };

  const handleCancelSub = async (sub: SubscriptionRecord) => {
    setSavingSubId(sub.id);
    setError(null);
    setNotice(null);
    try {
      await adminUpdateSubscriptionStatus({
        subscription: sub,
        status: 'canceled',
        provider: sub.provider,
        upgradeUserAccount: false,
      });
      setSubs((prev) =>
        prev.map((s) => (s.id === sub.id ? { ...s, status: 'canceled' } : s))
      );
      if (sub.status === 'active') {
        setUsers((prev) =>
          prev.map((u) =>
            u.uid === sub.userId && (u.activeSubscriptionId === sub.id || u.plan === sub.plan)
              ? {
                  ...u,
                  plan: 'free',
                  dailyLimit: u.role === 'admin' ? u.dailyLimit : 25,
                  activeSubscriptionId: '',
                }
              : u
          )
        );
      }
      setNotice(`Subscription ${sub.id} canceled.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel subscription.');
    } finally {
      setSavingSubId(null);
    }
  };

  const handleSaveMerchantSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (merchantForm.customQrUrl.trim() && !isSafeHttpUrl(merchantForm.customQrUrl)) {
      setError('Custom QR Image URL must start with https:// or http://.');
      return;
    }

    setSavingMerchant(true);
    try {
      await adminSaveMerchantSettings({ ...merchantForm, autoActivatePayments: false });
      if (merchantForm.receivingCardLast4) {
        setReceivingCardDigitsInput(`•••• •••• •••• ${merchantForm.receivingCardLast4}`);
      }
      setNotice(
        'Merchant receiving details & live QR saved. Manual references always remain pending until verified by an admin or gateway webhook.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save payment settings.');
    } finally {
      setSavingMerchant(false);
    }
  };

  const handleRefundPayment = async (paymentId: string) => {
    setRefundingPaymentId(paymentId);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/razorpay/refund', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ paymentId, reason: 'Admin initiated refund' }),
      });
      const data = (await resp.json().catch(() => ({}))) as { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Refund request failed.');
      }
      setConfirmRefundPaymentId(null);
      setNotice(`Refund processed for payment ${paymentId}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refund payment.');
    } finally {
      setRefundingPaymentId(null);
    }
  };

  const handleEngineModeChange = async (nextMode: 'hybrid' | 'self_only') => {
    setSavingEngineMode(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/system/engine-mode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode: nextMode }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        mode?: 'hybrid' | 'self_only';
        cloudAiActive?: boolean;
        subsystems?: SelfSystemStatusItem[];
        error?: string;
      };
      if (!resp.ok || !data.mode) {
        throw new Error(data.error || 'Unable to update system engine mode.');
      }
      setEngineMode(data.mode);
      setCloudAiActive(Boolean(data.cloudAiActive));
      if (Array.isArray(data.subsystems)) setSubsystems(data.subsystems);
      setNotice(
        data.mode === 'self_only'
          ? 'M2M AI is now running 100% on its own self-based software & built-in engines (zero paid external AI calls).'
          : 'Hybrid Auto active: uses Cloud AI when available and automatically falls back to M2M Self-Engine.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update engine mode.');
    } finally {
      setSavingEngineMode(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
            Platform Operations
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#101629] dark:text-white">
            M2M AI Admin Console
          </h1>
          <p className="mt-1 text-sm text-[#525E7A] dark:text-[#A4ADC2]">
            Manage users, subscription quotas, usage audit logs, and contact inquiries.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-xs font-semibold hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* Summary Counts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]">
          <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">Registered Users</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{users.length}</p>
        </div>
        <div className="p-4 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]">
          <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">Recent AI Calls</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{logs.length}</p>
        </div>
        <div className="p-4 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]">
          <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">Subscriptions</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{subs.length}</p>
        </div>
        <div className="p-4 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]">
          <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">Contact Inquiries</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{messages.length}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1.5 bg-[#E8ECF5] dark:bg-[#172038] border border-[#101629]/10 dark:border-white/10 rounded-xl w-fit">
        {(
          [
            { id: 'users', label: 'Users & Plans' },
            { id: 'revenue', label: 'Revenue & Quotas' },
            { id: 'usage', label: 'Usage Audit' },
            { id: 'subscriptions', label: 'Subscriptions' },
            { id: 'payments', label: 'Payment & QR Setup' },
            { id: 'systems', label: 'Self Systems' },
            { id: 'browser', label: 'M2M Browser' },
            { id: 'storyverse', label: 'StoryVerse AI' },
            { id: 'contact', label: 'Contact Inbox' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'm2m-gradient-primary text-white shadow-xs'
                : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="flex items-start gap-2 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-12 flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <Loader2 className="w-6 h-6 animate-spin text-blue-700" />
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {tab === 'users' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4 font-semibold">User</th>
                    <th className="py-3 px-4 font-semibold">Plan</th>
                    <th className="py-3 px-4 font-semibold">Role</th>
                    <th className="py-3 px-4 font-semibold text-right">Today / Limit</th>
                    <th className="py-3 px-4 font-semibold text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {users.map((u) => (
                    <tr key={u.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {u.displayName}
                        </p>
                        <p className="text-slate-500">{u.email}</p>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={u.plan}
                          disabled={savingUid === u.uid}
                          onChange={(e) => void handlePlanChange(u, e.target.value as PlanTier)}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                        >
                          <option value="free">free (25/day)</option>
                          <option value="basic">basic (150/day)</option>
                          <option value="pro">pro (500/day)</option>
                          <option value="enterprise">ultimate (5000/day)</option>
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={u.role}
                          disabled={savingUid === u.uid}
                          onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                        >
                          <option value="user">user</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {u.requestsToday} / {u.dailyLimit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {u.totalRequests}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'revenue' && (
            <div className="p-6 space-y-6">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Revenue, Invoices &amp; API Quota Analytics
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Live totals from server-verified Razorpay orders, GST invoices, and backend daily quota enforcement.
                </p>
              </div>

              {!revenueAnalytics ? (
                <p className="text-xs text-slate-500">
                  No server revenue analytics loaded yet. Click Refresh Data to retry.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                      <p className="text-[11px] text-slate-500">Total Revenue (INR)</p>
                      <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                        ₹{(Number(revenueAnalytics.revenue?.totalRevenueInr) || 0).toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                      <p className="text-[11px] text-slate-500">Estimated MRR</p>
                      <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        ₹{(Number(revenueAnalytics.revenue?.estimatedMrrInr) || 0).toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                      <p className="text-[11px] text-slate-500">Active Subs / Failed</p>
                      <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                        {Number(revenueAnalytics.revenue?.activeSubscriptionCount) || 0} / {Number(revenueAnalytics.revenue?.failedPaymentCount) || 0}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                      <p className="text-[11px] text-slate-500">Refunded Total</p>
                      <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
                        ₹{(Number(revenueAnalytics.revenue?.totalRefundedInr) || 0).toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                      <p className="text-[11px] text-slate-500">API Requests Today</p>
                      <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                        {(Number(revenueAnalytics.usage?.requestsTodayTotal) || 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                      <p className="text-[11px] text-slate-500">Tracked Users</p>
                      <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                        {(Number(revenueAnalytics.usage?.activeTrackedUsers) || 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                      <p className="text-[11px] text-slate-500">Lifetime Tracked Runs</p>
                      <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                        {(Number(revenueAnalytics.usage?.requestsAllTimeTotal) || 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                      <p className="text-[11px] text-slate-500">Circulating Credits</p>
                      <p className="mt-1 font-mono text-xl font-bold tabular-nums text-indigo-700 dark:text-indigo-400">
                        {(Number(revenueAnalytics.usage?.totalCreditsCirculating) || 0).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Recent Verified Invoices &amp; Refunds
                    </h3>
                    {(revenueAnalytics.recentInvoices ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500">No verified invoices recorded yet.</p>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <th className="py-2.5 px-3 font-semibold">Invoice</th>
                              <th className="py-2.5 px-3 font-semibold">Customer</th>
                              <th className="py-2.5 px-3 font-semibold">Description</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                              <th className="py-2.5 px-3 font-semibold">Status</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {(revenueAnalytics.recentInvoices ?? []).map((inv) => (
                              <tr key={inv.invoiceNumber}>
                                <td className="py-2.5 px-3 font-mono font-semibold whitespace-nowrap">
                                  {inv.invoiceNumber}
                                </td>
                                <td className="py-2.5 px-3 truncate max-w-[180px]">{inv.email}</td>
                                <td className="py-2.5 px-3">{inv.description}</td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                  ₹{(Number(inv.totalInr) || 0).toFixed(2)}
                                </td>
                                <td className="py-2.5 px-3 capitalize font-semibold">{inv.status}</td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  {inv.status === 'paid' ? (
                                    confirmRefundPaymentId === inv.paymentId ? (
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          disabled={refundingPaymentId === inv.paymentId}
                                          onClick={() => void handleRefundPayment(inv.paymentId)}
                                          className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-semibold disabled:opacity-60"
                                        >
                                          {refundingPaymentId === inv.paymentId ? 'Refunding...' : 'Confirm'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmRefundPaymentId(null)}
                                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px]"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmRefundPaymentId(inv.paymentId)}
                                        className="px-2.5 py-1 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 text-[11px] font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
                                      >
                                        Refund
                                      </button>
                                    )
                                  ) : (
                                    <span className="text-slate-400 text-[11px]">Refunded</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Top AI Tools (Server-Tracked)
                      </h3>
                      {(revenueAnalytics.usage?.topTools ?? []).length === 0 ? (
                        <p className="text-xs text-slate-500">No tracked tool requests yet.</p>
                      ) : (
                        <div className="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
                          {(revenueAnalytics.usage?.topTools ?? []).slice(0, 8).map((tool) => (
                            <div key={tool.toolId} className="py-1.5 flex justify-between">
                              <span className="capitalize font-medium">{tool.toolId}</span>
                              <span className="font-mono tabular-nums">{(Number(tool.requests) || 0).toLocaleString()}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Top Active Users
                      </h3>
                      {(revenueAnalytics.usage?.topUsers ?? []).length === 0 ? (
                        <p className="text-xs text-slate-500">No tracked users yet.</p>
                      ) : (
                        <div className="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
                          {(revenueAnalytics.usage?.topUsers ?? []).slice(0, 8).map((u) => (
                            <div key={u.uid} className="py-1.5 flex justify-between gap-2">
                              <span className="truncate font-medium">{u.email || u.uid}</span>
                              <span className="font-mono tabular-nums whitespace-nowrap">
                                {(Number(u.requestsToday) || 0).toLocaleString()} today · {(Number(u.totalRequests) || 0).toLocaleString()} total
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'usage' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4 font-semibold">User ID</th>
                    <th className="py-3 px-4 font-semibold">Tool</th>
                    <th className="py-3 px-4 font-semibold">Model</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Chars (In / Out)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-3 px-4 font-mono text-slate-500 truncate max-w-[140px]">
                        {log.userId}
                      </td>
                      <td className="py-3 px-4 capitalize font-medium">{log.toolId}</td>
                      <td className="py-3 px-4 font-mono">{log.model}</td>
                      <td className="py-3 px-4">{log.status}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {log.promptChars} / {log.responseChars}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'subscriptions' && (
            <div className="overflow-x-auto">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                Review PayPal, Wise, Payoneer, UPI, PhonePe, Google Pay, Amazon Pay, and Stripe upgrade submissions. Confirming payment received activates the subscription and upgrades the user&apos;s daily request limit.
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4 font-semibold">User</th>
                    <th className="py-3 px-4 font-semibold">Plan / Cycle</th>
                    <th className="py-3 px-4 font-semibold">Country / Amount</th>
                    <th className="py-3 px-4 font-semibold">Method &amp; Reference</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {subs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center text-slate-500">
                        No subscription payment requests found yet.
                      </td>
                    </tr>
                  ) : (
                    subs.map((sub) => {
                      const matchedUser = userMap.get(sub.userId);
                      const methodInfo = getPaymentMethodDefinition(
                        sub.paymentMethod || sub.provider
                      );
                      const subCurrency = sub.currency || 'USD';
                      const subCountry = sub.countryCode || 'US';
                      const amountLabel =
                        typeof sub.amount === 'number'
                          ? `${formatCurrencyAmount(sub.amount, subCurrency)} ${subCurrency}`
                          : '—';

                      return (
                        <tr key={sub.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {matchedUser?.displayName || 'M2M User'}
                            </p>
                            <p className="text-slate-500 truncate max-w-[180px]">
                              {matchedUser?.email || sub.userId}
                            </p>
                          </td>
                          <td className="py-3 px-4 capitalize">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {sub.plan}
                            </span>{' '}
                            <span className="text-slate-500">· {sub.billingCycle}</span>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                            {subCountry} · {amountLabel}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900 dark:text-white">
                              {sub.plan === 'free' ? 'Free Tier' : methodInfo.shortName}
                              {sub.plan !== 'free' && (
                                <span className="ml-1.5 text-[11px] font-normal text-emerald-700 dark:text-emerald-400">
                                  · Autopay:{' '}
                                  {sub.autopayStatus ||
                                    (sub.autopayEnabled === false ? 'manual' : 'active')}
                                </span>
                              )}
                            </p>
                            <p className="font-mono text-slate-500 truncate max-w-[180px]">
                              {sub.paymentReference || 'No reference submitted'}
                            </p>
                          </td>
                          <td
                            className={`py-3 px-4 font-medium whitespace-nowrap ${
                              sub.status === 'active'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : sub.status === 'payment_submitted'
                                  ? 'text-blue-700 dark:text-blue-400'
                                  : sub.status === 'canceled'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {sub.status === 'payment_submitted'
                              ? 'Payment Received · Verify'
                              : sub.status}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {sub.status !== 'active' && (
                                <button
                                  type="button"
                                  disabled={savingSubId === sub.id}
                                  onClick={() => void handleActivateSub(sub)}
                                  className="px-3 py-1.5 rounded bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold disabled:opacity-60 whitespace-nowrap"
                                >
                                  {savingSubId === sub.id
                                    ? 'Activating...'
                                    : 'Confirm & Activate'}
                                </button>
                              )}
                              {sub.status !== 'canceled' && (
                                <button
                                  type="button"
                                  disabled={savingSubId === sub.id}
                                  onClick={() => void handleCancelSub(sub)}
                                  className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold whitespace-nowrap disabled:opacity-60"
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'payments' && (
            <form onSubmit={(e) => void handleSaveMerchantSettings(e)} className="p-6 space-y-6">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    <span>Direct Receiving Accounts &amp; Live Payment QR Setup</span>
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Add your UPI ID, PayPal, Wise, Payoneer, Amazon Pay, and Bank details here so anyone using your published app pays directly to your account.
                  </p>
                </div>
              </div>

              <div className="grid lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 grid sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="merchant-name"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Merchant / Business Display Name
                    </label>
                    <input
                      id="merchant-name"
                      type="text"
                      required
                      maxLength={120}
                      value={merchantForm.merchantName}
                      onChange={(e) =>
                        setMerchantForm((prev) => ({ ...prev, merchantName: e.target.value }))
                      }
                      placeholder="M2M AI"
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="merchant-upi"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      UPI ID (for UPI, PhonePe, Google Pay &amp; QR)
                    </label>
                    <input
                      id="merchant-upi"
                      type="text"
                      maxLength={120}
                      value={merchantForm.upiId}
                      onChange={(e) =>
                        setMerchantForm((prev) => ({ ...prev, upiId: e.target.value }))
                      }
                      placeholder="yourname@okicici or 9876543210@ybl"
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="merchant-paypal"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      PayPal.me Link or PayPal Email
                    </label>
                    <input
                      id="merchant-paypal"
                      type="text"
                      maxLength={300}
                      value={merchantForm.paypalLink}
                      onChange={(e) =>
                        setMerchantForm((prev) => ({ ...prev, paypalLink: e.target.value }))
                      }
                      placeholder="https://paypal.me/yourname"
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="merchant-wise"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Wise Payment Link or Wise Email
                    </label>
                    <input
                      id="merchant-wise"
                      type="text"
                      maxLength={300}
                      value={merchantForm.wiseLink}
                      onChange={(e) =>
                        setMerchantForm((prev) => ({ ...prev, wiseLink: e.target.value }))
                      }
                      placeholder="https://wise.com/pay/yourname"
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="merchant-payoneer"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Payoneer Receiving Email / ID
                    </label>
                    <input
                      id="merchant-payoneer"
                      type="text"
                      maxLength={200}
                      value={merchantForm.payoneerHandle}
                      onChange={(e) =>
                        setMerchantForm((prev) => ({ ...prev, payoneerHandle: e.target.value }))
                      }
                      placeholder="billing@yourdomain.com"
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="merchant-amazon"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Amazon Pay ID / Merchant UPI
                    </label>
                    <input
                      id="merchant-amazon"
                      type="text"
                      maxLength={200}
                      value={merchantForm.amazonPayId}
                      onChange={(e) =>
                        setMerchantForm((prev) => ({ ...prev, amazonPayId: e.target.value }))
                      }
                      placeholder="yourname@apl or Amazon Pay Merchant ID"
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="merchant-qr-url"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Optional Custom Payment QR Image URL (https://)
                    </label>
                    <input
                      id="merchant-qr-url"
                      type="url"
                      maxLength={500}
                      value={merchantForm.customQrUrl}
                      onChange={(e) =>
                        setMerchantForm((prev) => ({ ...prev, customQrUrl: e.target.value }))
                      }
                      placeholder="https://example.com/your-merchant-qr.png (auto-generated from UPI ID above if blank)"
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="merchant-bank"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Bank Transfer Details (Account Name, Number, IFSC / SWIFT / IBAN)
                    </label>
                    <textarea
                      id="merchant-bank"
                      rows={3}
                      maxLength={1000}
                      value={merchantForm.bankDetails}
                      onChange={(e) =>
                        setMerchantForm((prev) => ({ ...prev, bankDetails: e.target.value }))
                      }
                      placeholder="Account Name · Bank Name · Account No · IFSC / SWIFT"
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>

                  <div className="sm:col-span-2 p-4 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        <CreditCard className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                        <span>Direct Receiving Debit &amp; Credit Card Setup</span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        <Lock className="w-3 h-3" />
                        <span>PCI Safe · Only masked last 4 saved</span>
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Link your Debit or Credit Card &amp; its settlement bank/UPI handle so incoming card payments settle directly into your linked bank account. For your security, full card numbers and CVV are never stored.
                    </p>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="merchant-card-type"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Receiving Card Type
                        </label>
                        <select
                          id="merchant-card-type"
                          value={merchantForm.receivingCardType || ''}
                          onChange={(e) =>
                            setMerchantForm((prev) => ({
                              ...prev,
                              receivingCardType: e.target.value as 'debit' | 'credit' | 'both' | '',
                            }))
                          }
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          <option value="">Select Debit / Credit Card</option>
                          <option value="debit">Debit Card (Direct Bank Linked)</option>
                          <option value="credit">Credit Card (Settlement Linked)</option>
                          <option value="both">Debit &amp; Credit Cards Enabled</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="merchant-card-network"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Card Network
                        </label>
                        <select
                          id="merchant-card-network"
                          value={merchantForm.receivingCardNetwork || ''}
                          onChange={(e) =>
                            setMerchantForm((prev) => ({
                              ...prev,
                              receivingCardNetwork: e.target.value as
                                | 'Visa'
                                | 'Mastercard'
                                | 'RuPay'
                                | 'Amex'
                                | 'Other'
                                | '',
                            }))
                          }
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          <option value="">Auto / Select Network</option>
                          <option value="Visa">Visa</option>
                          <option value="Mastercard">Mastercard</option>
                          <option value="RuPay">RuPay</option>
                          <option value="Amex">American Express</option>
                          <option value="Other">Other Network</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="merchant-card-holder"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Cardholder Name
                        </label>
                        <input
                          id="merchant-card-holder"
                          type="text"
                          maxLength={120}
                          value={merchantForm.receivingCardHolder || ''}
                          onChange={(e) =>
                            setMerchantForm((prev) => ({
                              ...prev,
                              receivingCardHolder: e.target.value,
                            }))
                          }
                          placeholder="Name printed on your Debit/Credit card"
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="merchant-card-bank"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Issuing Bank Name
                        </label>
                        <input
                          id="merchant-card-bank"
                          type="text"
                          maxLength={120}
                          value={merchantForm.receivingCardBank || ''}
                          onChange={(e) =>
                            setMerchantForm((prev) => ({
                              ...prev,
                              receivingCardBank: e.target.value,
                            }))
                          }
                          placeholder="e.g. SBI, HDFC Bank, ICICI, Axis"
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="merchant-card-number"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Card Number or Last 4 Digits
                        </label>
                        <input
                          id="merchant-card-number"
                          type="text"
                          inputMode="numeric"
                          value={receivingCardDigitsInput}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setReceivingCardDigitsInput(raw);
                            const digits = raw.replace(/\D/g, '');
                            if (digits.length >= 4) {
                              const detected =
                                digits.length >= 6 ? detectMerchantCardNetwork(digits) : undefined;
                              setMerchantForm((prev) => ({
                                ...prev,
                                receivingCardLast4: digits.slice(-4),
                                receivingCardNetwork:
                                  detected && !prev.receivingCardNetwork
                                    ? detected
                                    : detected && digits.length >= 6
                                      ? detected
                                      : prev.receivingCardNetwork,
                              }));
                            } else if (digits.length === 0 && !raw.includes('•')) {
                              setMerchantForm((prev) => ({
                                ...prev,
                                receivingCardLast4: '',
                              }));
                            }
                          }}
                          placeholder="Enter card digits or last 4 (saves •••• 1234)"
                          className="w-full px-3 py-2 text-xs sm:text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="merchant-card-expiry"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Expiry (MM/YY, optional)
                        </label>
                        <input
                          id="merchant-card-expiry"
                          type="text"
                          inputMode="numeric"
                          maxLength={5}
                          value={merchantForm.receivingCardExpiry || ''}
                          onChange={(e) =>
                            setMerchantForm((prev) => ({
                              ...prev,
                              receivingCardExpiry: formatReceivingExpiry(e.target.value),
                            }))
                          }
                          placeholder="MM/YY"
                          className="w-full px-3 py-2 text-xs sm:text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor="merchant-card-settlement"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Linked Bank / UPI / Settlement Handle for Card Payouts
                        </label>
                        <input
                          id="merchant-card-settlement"
                          type="text"
                          maxLength={200}
                          value={merchantForm.receivingCardSettlementAlias || ''}
                          onChange={(e) =>
                            setMerchantForm((prev) => ({
                              ...prev,
                              receivingCardSettlementAlias: e.target.value,
                            }))
                          }
                          placeholder="Linked UPI ID (e.g. name@oksbi) or Bank A/C + IFSC for card settlement"
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="sm:col-span-2 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-start gap-3">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      <span className="block font-semibold text-slate-900 dark:text-white">
                        Verified Activation Enforced
                      </span>
                      <span className="block mt-0.5">
                        Manual payment references always require Admin verification (or server-verified Razorpay/Stripe webhooks) before upgrading a customer&apos;s plan or daily quota.
                      </span>
                    </div>
                  </div>
                </div>

                {/* Live QR Preview */}
                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center text-center space-y-3">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <QrCode className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    <span>Live Checkout UPI QR Preview</span>
                  </div>

                  {previewQrDataUrl ? (
                    <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-xs">
                      <img
                        src={previewQrDataUrl}
                        alt="Merchant UPI QR Preview"
                        className="w-44 h-44 object-contain"
                      />
                    </div>
                  ) : isSafeHttpUrl(merchantForm.customQrUrl) ? (
                    <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-xs">
                      <img
                        src={merchantForm.customQrUrl.trim()}
                        alt="Custom Merchant QR Preview"
                        className="w-44 h-44 object-contain"
                      />
                    </div>
                  ) : (
                    <div className="w-44 h-44 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center p-4 text-xs text-slate-500">
                      Enter your UPI ID on the left to generate a live scannable payment QR code.
                    </div>
                  )}

                  <div className="text-xs text-slate-600 dark:text-slate-400 space-y-0.5">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {merchantForm.merchantName || 'M2M AI'}
                    </p>
                    <p className="font-mono break-all">
                      {merchantForm.upiId.trim() || 'No UPI ID entered yet'}
                    </p>
                  </div>

                  {merchantForm.receivingCardLast4 && (
                    <div className="w-full p-3 rounded-xl bg-slate-900 text-white text-left space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-blue-300 font-semibold">
                        <span className="uppercase">
                          {merchantForm.receivingCardType === 'credit'
                            ? 'Credit Card'
                            : merchantForm.receivingCardType === 'both'
                              ? 'Debit / Credit'
                              : 'Debit Card'}
                        </span>
                        <span>{merchantForm.receivingCardNetwork || 'Card'}</span>
                      </div>
                      <p className="font-mono text-xs tracking-wider">
                        •••• •••• •••• {merchantForm.receivingCardLast4}
                      </p>
                      <p className="text-[11px] text-slate-300 truncate">
                        {merchantForm.receivingCardHolder || merchantForm.merchantName}
                        {merchantForm.receivingCardBank ? ` · ${merchantForm.receivingCardBank}` : ''}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingMerchant}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold disabled:opacity-60"
                >
                  {savingMerchant ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{savingMerchant ? 'Saving...' : 'Save Payment & QR Settings'}</span>
                </button>
              </div>
            </form>
          )}

          {tab === 'systems' && (
            <div className="p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    <span>M2M Own Self-Based Software &amp; Engine Mode</span>
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
                    Run M2M AI autonomously on your own built-in software engines or combine them with Cloud AI models when keys/paid tiers are active.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {engineMode === 'self_only'
                      ? '100% Own Self-Software Active'
                      : cloudAiActive
                        ? 'Hybrid Auto · Cloud + Self-Engine'
                        : 'Self-Engine Autonomous Fallback'}
                  </span>
                </span>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                <button
                  type="button"
                  disabled={savingEngineMode}
                  onClick={() => void handleEngineModeChange('self_only')}
                  className={`text-left p-4 rounded-xl border transition-colors ${
                    engineMode === 'self_only'
                      ? 'border-blue-700 bg-blue-50/70 dark:bg-blue-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    100% Own Self-Based Software Only
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Zero external paid AI API calls. Uses M2M&apos;s own Text/Math/Study 3D/Excel core, Procedural SVG &amp; Photo Compositor, Canvas + WebAudio Video &amp; 14-Track DAW, PDF Studio, Proxy Browser, and Self-Voice/ULTRON.
                  </p>
                </button>

                <button
                  type="button"
                  disabled={savingEngineMode}
                  onClick={() => void handleEngineModeChange('hybrid')}
                  className={`text-left p-4 rounded-xl border transition-colors ${
                    engineMode === 'hybrid'
                      ? 'border-blue-700 bg-blue-50/70 dark:bg-blue-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Hybrid Auto (Own Self-Engine + Cloud AI)
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Uses Cloud AI models whenever configured and within quota, and seamlessly switches to M2M&apos;s own built-in software whenever external keys are off or rate-limited.
                  </p>
                </button>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                  Active Built-In Software Subsystems
                </h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {subsystems.map((sys) => (
                    <div
                      key={sys.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {sys.name}
                        </span>
                        <span className="text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                          Active
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                        {sys.summary}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'browser' && <BrowserAdminPanel />}
          {tab === 'storyverse' && (
            <div className="p-4 sm:p-6">
              <StoryVerseAdminPanel />
            </div>
          )}

          {tab === 'contact' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {messages.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No contact inquiries yet.</p>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className="p-5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {m.name} ({m.email})
                      </span>
                      <span>{m.subject}</span>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                      {m.message}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
