import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Globe,
  Info,
  Loader2,
  QrCode,
  ShieldCheck,
  Smartphone,
  Wallet,
  XCircle,
} from 'lucide-react';
import { SUBSCRIPTION_PLANS } from '../data/tools';
import {
  COUNTRY_CURRENCIES,
  PAYMENT_METHODS,
  formatCurrencyAmount,
  getCountryConfig,
  getPaymentMethodDefinition,
  getPlanChargeAmount,
  type PaymentMethodId,
} from '../../shared/paymentsCatalog';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/Navbar';
import {
  DEFAULT_MERCHANT_SETTINGS,
  activatePaidSubscriptionWithBatch,
  cancelUserSubscriptionAnytime,
  createSubscriptionIntent,
  subscribeToMerchantSettings,
  subscribeToUserSubscriptions,
  type MerchantSettings,
  type SubscriptionRecord,
  type SubscriptionStatus,
} from '../lib/firestoreService';

interface BillingPageProps {
  onNavigate?: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  preselectPlan?: 'pro' | 'enterprise';
  preselectCycle?: 'monthly' | 'annual';
}

interface GatewayMethodInfo {
  id: PaymentMethodId;
  configured: boolean;
  receiverHandle: string | null;
}

interface CancelTarget {
  title: string;
  description: string;
  subscriptionIdsToCancel: string[];
  revertUserPlan: boolean;
}

const STATUS_LABELS: Record<SubscriptionStatus, string> = {
  active: 'Active',
  payment_submitted: 'Payment Received · Pending Verification',
  pending_payment: 'Awaiting Payment',
  canceled: 'Canceled',
};

function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function BillingPage({
  onNavigate,
  onOpenAuth,
  preselectPlan,
  preselectCycle,
}: BillingPageProps) {
  const { firebaseUser, userProfile, isVerified, isAdmin, getIdToken } = useAuth();
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>(
    preselectCycle || 'monthly'
  );
  const [countryCode, setCountryCode] = useState<string>(() => {
    try {
      return localStorage.getItem('m2m_country_code') || 'US';
    } catch {
      return 'US';
    }
  });
  const [selectedPlan, setSelectedPlan] = useState<'pro' | 'enterprise'>(
    preselectPlan || (userProfile?.plan === 'pro' ? 'enterprise' : 'pro')
  );
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodId>('stripe_card');
  const [paymentReceivedConfirmed, setPaymentReceivedConfirmed] = useState<boolean>(false);
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [stripeConfigured, setStripeConfigured] = useState<boolean>(false);
  const [gatewayMethods, setGatewayMethods] = useState<GatewayMethodInfo[]>([]);
  const [merchantSettings, setMerchantSettings] = useState<MerchantSettings>({
    ...DEFAULT_MERCHANT_SETTINGS,
  });
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [loadingSubmit, setLoadingSubmit] = useState<boolean>(false);
  const [loadingFree, setLoadingFree] = useState<boolean>(false);
  const [canceling, setCanceling] = useState<boolean>(false);
  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const checkoutSectionRef = useRef<HTMLDivElement | null>(null);
  const verifiedSessionRef = useRef<string | null>(null);

  useEffect(() => {
    if (preselectPlan) setSelectedPlan(preselectPlan);
    if (preselectCycle) setBillingCycle(preselectCycle);
  }, [preselectPlan, preselectCycle]);

  useEffect(() => {
    fetch('/api/payments/config')
      .then((r) => r.json())
      .then(
        (data: {
          stripeConfigured?: boolean;
          methods?: GatewayMethodInfo[];
        }) => {
          setStripeConfigured(Boolean(data.stripeConfigured));
          if (Array.isArray(data.methods)) {
            setGatewayMethods(data.methods);
          }
        }
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    return subscribeToMerchantSettings((settings) => {
      setMerchantSettings(settings);
    });
  }, []);

  useEffect(() => {
    if (!firebaseUser || !isVerified) return;
    return subscribeToUserSubscriptions(firebaseUser.uid, setSubscriptions);
  }, [firebaseUser, isVerified]);

  // Verify live Stripe Checkout return if ?checkout=success&session_id=... is present
  useEffect(() => {
    if (!firebaseUser || !isVerified || !userProfile) return;
    let params: URLSearchParams;
    try {
      params = new URLSearchParams(window.location.search);
    } catch {
      return;
    }

    const checkoutState = params.get('checkout');
    const sessionId = params.get('session_id');

    if (checkoutState === 'canceled') {
      setStatusMessage('Card checkout was canceled. No payment was charged.');
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }

    if (checkoutState === 'success' && sessionId && verifiedSessionRef.current !== sessionId) {
      verifiedSessionRef.current = sessionId;
      void (async () => {
        try {
          const token = await getIdToken();
          const resp = await fetch('/api/payments/verify-stripe-session', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ sessionId }),
          });
          const data = (await resp.json()) as {
            paid?: boolean;
            planId?: 'pro' | 'enterprise';
            billingCycle?: 'monthly' | 'annual';
            countryCode?: string;
            currency?: string;
            amount?: number;
            paymentReference?: string;
            error?: string;
          };

          if (resp.ok && data.paid && data.planId) {
            const existingMatch = subscriptions.some(
              (s) => s.paymentReference === sessionId && s.status === 'active'
            );
            if (!existingMatch && merchantSettings.autoActivatePayments) {
              await activatePaidSubscriptionWithBatch({
                uid: firebaseUser.uid,
                userRole: userProfile.role,
                currentDailyLimit: userProfile.dailyLimit,
                plan: data.planId,
                billingCycle: data.billingCycle || 'monthly',
                countryCode: data.countryCode || 'US',
                currency: data.currency || 'USD',
                amount: data.amount || 19,
                paymentMethod: 'stripe_card',
                paymentReference: sessionId,
                provider: 'stripe_pending',
              });
            }
            setStatusMessage(
              `Stripe payment confirmed! Your ${data.planId.toUpperCase()} plan is now active.`
            );
          } else if (data.error) {
            setError(data.error);
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to verify Stripe payment.');
        } finally {
          window.history.replaceState({}, '', window.location.pathname);
        }
      })();
    }
  }, [
    firebaseUser,
    isVerified,
    userProfile,
    getIdToken,
    subscriptions,
    merchantSettings.autoActivatePayments,
  ]);

  const activeCountry = useMemo(() => getCountryConfig(countryCode), [countryCode]);
  const selectedMethodDef = useMemo(
    () => getPaymentMethodDefinition(selectedMethod),
    [selectedMethod]
  );

  // Merge Firestore Admin Payment & QR Settings with server env fallbacks
  const effectiveReceivers = useMemo(() => {
    const serverHandle = (id: PaymentMethodId) =>
      gatewayMethods.find((m) => m.id === id)?.receiverHandle || '';

    const upiId = merchantSettings.upiId.trim() || serverHandle('upi');
    const paypalLink = merchantSettings.paypalLink.trim() || serverHandle('paypal');
    const wiseLink = merchantSettings.wiseLink.trim() || serverHandle('wise');
    const payoneerHandle = merchantSettings.payoneerHandle.trim() || serverHandle('payoneer');
    const amazonPayId = merchantSettings.amazonPayId.trim() || serverHandle('amazon_pay');
    const bankDetails = merchantSettings.bankDetails.trim() || serverHandle('bank_transfer');
    const customQrUrl = isSafeHttpUrl(merchantSettings.customQrUrl)
      ? merchantSettings.customQrUrl.trim()
      : '';

    return {
      merchantName: merchantSettings.merchantName.trim() || 'M2M AI',
      upiId,
      paypalLink,
      wiseLink,
      payoneerHandle,
      amazonPayId,
      bankDetails,
      customQrUrl,
      autoActivatePayments: Boolean(merchantSettings.autoActivatePayments),
    };
  }, [merchantSettings, gatewayMethods]);

  const selectedReceiverHandle = useMemo(() => {
    switch (selectedMethod) {
      case 'upi':
      case 'phonepe':
      case 'gpay':
        return effectiveReceivers.upiId;
      case 'paypal':
        return effectiveReceivers.paypalLink;
      case 'wise':
        return effectiveReceivers.wiseLink;
      case 'payoneer':
        return effectiveReceivers.payoneerHandle;
      case 'amazon_pay':
        return effectiveReceivers.amazonPayId;
      case 'bank_transfer':
        return effectiveReceivers.bankDetails;
      case 'stripe_card':
        return stripeConfigured ? 'Stripe Checkout' : '';
    }
  }, [selectedMethod, effectiveReceivers, stripeConfigured]);

  const orderedMethods = useMemo(() => {
    const recSet = new Set(activeCountry.recommendedMethods);
    return [...PAYMENT_METHODS].sort((a, b) => {
      const aIdx = activeCountry.recommendedMethods.indexOf(a.id);
      const bIdx = activeCountry.recommendedMethods.indexOf(b.id);
      if (recSet.has(a.id) && recSet.has(b.id)) return aIdx - bIdx;
      if (recSet.has(a.id)) return -1;
      if (recSet.has(b.id)) return 1;
      return 0;
    });
  }, [activeCountry]);

  const selectedPlanPricing = useMemo(
    () => getPlanChargeAmount(selectedPlan, billingCycle, countryCode),
    [selectedPlan, billingCycle, countryCode]
  );

  const inrPlanPricing = useMemo(
    () => getPlanChargeAmount(selectedPlan, billingCycle, 'IN'),
    [selectedPlan, billingCycle]
  );

  // Build live UPI URI whenever a UPI-compatible method (or Amazon Pay UPI ID) has a payee VPA
  const liveUpiUri = useMemo(() => {
    const isUpiMethod =
      selectedMethodDef.upiCompatible ||
      (selectedMethod === 'amazon_pay' && effectiveReceivers.amazonPayId.includes('@'));
    if (!isUpiMethod) return null;

    const targetVpa =
      selectedMethod === 'amazon_pay'
        ? effectiveReceivers.amazonPayId
        : effectiveReceivers.upiId;
    if (!targetVpa) return null;

    const note = `M2M ${selectedPlan.toUpperCase()} ${billingCycle}`;
    return `upi://pay?pa=${encodeURIComponent(targetVpa)}&pn=${encodeURIComponent(
      effectiveReceivers.merchantName
    )}&am=${inrPlanPricing.chargeTotal}&cu=INR&tn=${encodeURIComponent(note)}`;
  }, [selectedMethod, selectedMethodDef, effectiveReceivers, selectedPlan, billingCycle, inrPlanPricing.chargeTotal]);

  // Generate local scannable QR code data URL via `qrcode` package
  useEffect(() => {
    if (!liveUpiUri) {
      setQrDataUrl('');
      return;
    }
    let canceled = false;
    QRCode.toDataURL(liveUpiUri, { width: 220, margin: 2 })
      .then((dataUrl) => {
        if (!canceled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!canceled) setQrDataUrl('');
      });
    return () => {
      canceled = true;
    };
  }, [liveUpiUri]);

  const activePaidSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.plan !== 'free' && s.status === 'active'),
    [subscriptions]
  );

  const handleCountryChange = (nextCode: string) => {
    setCountryCode(nextCode);
    try {
      localStorage.setItem('m2m_country_code', nextCode);
    } catch {
      // Ignore storage errors
    }
    const nextConfig = getCountryConfig(nextCode);
    if (nextConfig.recommendedMethods.length > 0) {
      setSelectedMethod(nextConfig.recommendedMethods[0]);
    }
  };

  const handleCopyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleActivateFree = async () => {
    if (!firebaseUser || !isVerified) {
      onOpenAuth('login');
      return;
    }
    setError(null);
    setStatusMessage(null);
    setLoadingFree(true);
    try {
      await createSubscriptionIntent({
        userId: firebaseUser.uid,
        plan: 'free',
        billingCycle,
        countryCode,
        currency: activeCountry.currency,
        amount: 0,
        paymentMethod: 'free_tier',
        paymentReference: '',
        status: 'active',
        provider: 'free_tier',
      });
      setStatusMessage('Starter Free plan record is active on your account.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record Free plan.');
    } finally {
      setLoadingFree(false);
    }
  };

  const openCancelActivePlanModal = () => {
    const idsToCancel = new Set(activePaidSubscriptions.map((s) => s.id));
    if (userProfile?.activeSubscriptionId) {
      const matched = subscriptions.find((s) => s.id === userProfile.activeSubscriptionId);
      if (matched && matched.status !== 'canceled') {
        idsToCancel.add(userProfile.activeSubscriptionId);
      }
    }
    setCancelTarget({
      title: 'Cancel Paid Plan Anytime?',
      description: `Your ${
        userProfile?.plan ? userProfile.plan.toUpperCase() : 'active'
      } subscription will be canceled immediately and your account will switch back to the Starter Free plan (25 requests/day).`,
      subscriptionIdsToCancel: Array.from(idsToCancel),
      revertUserPlan: true,
    });
  };

  const openCancelRowModal = (sub: SubscriptionRecord) => {
    const affectsActivePlan =
      sub.status === 'active' ||
      (userProfile?.activeSubscriptionId !== undefined &&
        userProfile.activeSubscriptionId === sub.id);

    setCancelTarget({
      title: affectsActivePlan ? 'Cancel Active Subscription?' : 'Cancel Payment Request?',
      description: affectsActivePlan
        ? `Canceling this ${sub.plan.toUpperCase()} subscription will deactivate it and return your account to the Free plan.`
        : `This will mark your pending ${sub.plan.toUpperCase()} request as canceled.`,
      subscriptionIdsToCancel: [sub.id],
      revertUserPlan: affectsActivePlan,
    });
  };

  const confirmCancellation = async () => {
    if (!firebaseUser || !userProfile || !cancelTarget) return;
    setCanceling(true);
    setError(null);
    setStatusMessage(null);
    try {
      await cancelUserSubscriptionAnytime({
        uid: firebaseUser.uid,
        userRole: userProfile.role,
        currentDailyLimit: userProfile.dailyLimit,
        subscriptionIdsToCancel: cancelTarget.subscriptionIdsToCancel,
        revertUserPlan: cancelTarget.revertUserPlan,
      });
      setStatusMessage(
        cancelTarget.revertUserPlan
          ? 'Your subscription has been canceled and your account is back on the Free tier.'
          : 'Pending subscription request canceled.'
      );
      setCancelTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel subscription.');
    } finally {
      setCanceling(false);
    }
  };

  const handleUpgradeSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!firebaseUser || !isVerified || !userProfile) {
      onOpenAuth('login');
      return;
    }

    setError(null);
    setStatusMessage(null);

    const trimmedRef = paymentReference.trim();
    const isStripeLiveCheckout =
      selectedMethod === 'stripe_card' && stripeConfigured && !paymentReceivedConfirmed && trimmedRef.length === 0;

    const confirmedPayment = paymentReceivedConfirmed || trimmedRef.length >= 3;

    if (paymentReceivedConfirmed && trimmedRef.length < 3) {
      setError(
        `Please enter your ${selectedMethodDef.referenceLabel} (at least 3 characters) to confirm payment.`
      );
      return;
    }

    if (
      !isStripeLiveCheckout &&
      effectiveReceivers.autoActivatePayments &&
      trimmedRef.length > 0 &&
      trimmedRef.length < 6
    ) {
      setError(
        `Please enter the full ${selectedMethodDef.referenceLabel} (at least 6 characters) for instant automatic activation.`
      );
      return;
    }

    setLoadingSubmit(true);

    try {
      // 1. Live Stripe redirect when configured and no manual reference entered
      if (isStripeLiveCheckout) {
        const token = await getIdToken();
        const resp = await fetch('/api/payments/create-checkout-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            planId: selectedPlan,
            billingCycle,
            countryCode,
            paymentMethod: selectedMethod,
            paymentReceivedConfirmed: false,
            paymentReference: '',
          }),
        });
        const data = (await resp.json()) as {
          error?: string;
          mode?: string;
          checkoutUrl?: string | null;
          currency?: string;
          amount?: number;
        };
        if (!resp.ok) {
          throw new Error(data.error || 'Checkout request failed.');
        }

        await createSubscriptionIntent({
          userId: firebaseUser.uid,
          plan: selectedPlan,
          billingCycle,
          countryCode: activeCountry.countryCode,
          currency: data.currency || activeCountry.currency,
          amount:
            typeof data.amount === 'number' && data.amount > 0
              ? data.amount
              : selectedPlanPricing.chargeTotal,
          paymentMethod: 'stripe_card',
          paymentReference: '',
          status: 'pending_payment',
          provider: 'stripe_pending',
        });

        if (data.mode === 'live' && data.checkoutUrl) {
          window.location.assign(data.checkoutUrl);
          return;
        }
      }

      // 2. Instant Automatic Plan Activation when autoActivatePayments is ON & valid reference >= 6 chars
      if (effectiveReceivers.autoActivatePayments && trimmedRef.length >= 6) {
        const activated = await activatePaidSubscriptionWithBatch({
          uid: firebaseUser.uid,
          userRole: userProfile.role,
          currentDailyLimit: userProfile.dailyLimit,
          plan: selectedPlan,
          billingCycle,
          countryCode: activeCountry.countryCode,
          currency: activeCountry.currency,
          amount: selectedPlanPricing.chargeTotal,
          paymentMethod: selectedMethod,
          paymentReference: trimmedRef,
          provider: selectedMethod === 'stripe_card' ? 'stripe_pending' : selectedMethod,
        });

        setPaymentReference('');
        setPaymentReceivedConfirmed(false);
        setStatusMessage(
          `Payment confirmed (${trimmedRef})! Your M2M ${
            selectedPlan === 'pro' ? 'Pro' : 'Enterprise'
          } plan is now active with ${activated.dailyLimit.toLocaleString()} requests/day. You can cancel anytime.`
        );
        return;
      }

      // 3. Fallback: Save pending_payment or payment_submitted record for Admin verification
      const token = await getIdToken();
      const resp = await fetch('/api/payments/create-checkout-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          planId: selectedPlan,
          billingCycle,
          countryCode,
          paymentMethod: selectedMethod,
          paymentReceivedConfirmed: confirmedPayment,
          paymentReference: trimmedRef,
        }),
      });

      const data = (await resp.json()) as {
        error?: string;
        currency?: string;
        amount?: number;
        message?: string;
      };

      if (!resp.ok) {
        throw new Error(data.error || 'Checkout request failed.');
      }

      const firestoreStatus: SubscriptionStatus =
        confirmedPayment && trimmedRef.length >= 3 ? 'payment_submitted' : 'pending_payment';

      await createSubscriptionIntent({
        userId: firebaseUser.uid,
        plan: selectedPlan,
        billingCycle,
        countryCode: activeCountry.countryCode,
        currency: data.currency || activeCountry.currency,
        amount:
          typeof data.amount === 'number' && data.amount > 0
            ? data.amount
            : selectedPlanPricing.chargeTotal,
        paymentMethod: selectedMethod,
        paymentReference: trimmedRef,
        status: firestoreStatus,
        provider: selectedMethod === 'stripe_card' ? 'stripe_pending' : selectedMethod,
      });

      if (firestoreStatus === 'payment_submitted') {
        setPaymentReference('');
        setPaymentReceivedConfirmed(false);
      }

      setStatusMessage(
        data.message ||
          'Payment record saved. An Admin can review and activate your plan shortly.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process payment request.');
    } finally {
      setLoadingSubmit(false);
    }
  };

  const trimmedRefLength = paymentReference.trim().length;
  const willAutoActivate = effectiveReceivers.autoActivatePayments && trimmedRefLength >= 6;
  const safeExternalPayLink = isSafeHttpUrl(selectedReceiverHandle)
    ? selectedReceiverHandle.trim()
    : null;

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header + Country/Currency + Billing Cycle Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Plans, Global Currencies &amp; Payments
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Current active plan:{' '}
            <span className="font-semibold text-slate-900 dark:text-white capitalize">
              {userProfile?.plan || 'Free'}
            </span>{' '}
            <span className="font-mono tabular-nums">
              ({userProfile?.dailyLimit?.toLocaleString() || 25} requests/day)
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <Globe className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
            <label htmlFor="billing-country-select" className="sr-only">
              Select Country and Currency
            </label>
            <select
              id="billing-country-select"
              value={countryCode}
              onChange={(e) => handleCountryChange(e.target.value)}
              className="bg-transparent text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
            >
              {COUNTRY_CURRENCIES.map((c) => (
                <option
                  key={c.countryCode}
                  value={c.countryCode}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {c.countryName} ({c.currency} {c.symbol.trim()})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                billingCycle === 'monthly'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('annual')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                billingCycle === 'annual'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Annual (20% Off)
            </button>
          </div>
        </div>
      </div>

      {/* Active Subscription Banner with Cancel Anytime */}
      {firebaseUser &&
        isVerified &&
        userProfile &&
        (userProfile.plan !== 'free' || activePaidSubscriptions.length > 0) && (
          <div className="p-5 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white capitalize">
                  Active {userProfile.plan} Subscription ·{' '}
                  <span className="font-mono tabular-nums">
                    {userProfile.dailyLimit.toLocaleString()} requests/day
                  </span>
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  No long-term lock-in. You can cancel your subscription anytime and switch back to the Free tier immediately.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={openCancelActivePlanModal}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <XCircle className="w-4 h-4" />
              <span>Cancel Plan Anytime</span>
            </button>
          </div>
        )}

      {/* Step 1: Plan Comparison Cards */}
      <div className="grid md:grid-cols-3 gap-6">
        {SUBSCRIPTION_PLANS.map((plan) => {
          const pricing = getPlanChargeAmount(plan.id, billingCycle, countryCode);
          const formattedMonthly = formatCurrencyAmount(
            pricing.monthlyEquivalent,
            countryCode
          );
          const formattedAnnual = formatCurrencyAmount(pricing.chargeTotal, countryCode);
          const isCurrent = userProfile?.plan === plan.id;
          const isSelectedForUpgrade = plan.id !== 'free' && selectedPlan === plan.id;

          return (
            <div
              key={plan.id}
              className={`p-6 rounded-xl border bg-white dark:bg-slate-900 flex flex-col justify-between transition-colors ${
                isSelectedForUpgrade
                  ? 'border-blue-600 dark:border-blue-500 ring-1 ring-blue-600/30'
                  : isCurrent
                    ? 'border-emerald-600/60 dark:border-emerald-500/60'
                    : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{plan.audience}</span>
                  {isCurrent && (
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Current Plan
                    </span>
                  )}
                </div>
                <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                  {plan.name}
                </h2>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {formattedMonthly}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {activeCountry.currency} / month
                  </span>
                </div>
                {plan.id !== 'free' && billingCycle === 'annual' && (
                  <p className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Billed {formattedAnnual} {activeCountry.currency} / year
                  </p>
                )}

                <ul className="mt-5 space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
                  {plan.specs.map((spec) => (
                    <li
                      key={spec}
                      className="flex items-start gap-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300"
                    >
                      <Check className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                      <span>{spec}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {plan.id === 'free' ? (
                <button
                  type="button"
                  disabled={isCurrent || loadingFree}
                  onClick={() => void handleActivateFree()}
                  className={`mt-6 w-full py-2.5 px-4 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                    isCurrent
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-default'
                      : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white'
                  }`}
                >
                  {loadingFree && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{isCurrent ? 'Active Free Plan' : 'Use Free Tier'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlan(plan.id as 'pro' | 'enterprise');
                    checkoutSectionRef.current?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'nearest',
                    });
                  }}
                  className={`mt-6 w-full py-2.5 px-4 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                    isSelectedForUpgrade
                      ? 'bg-blue-700 hover:bg-blue-800 text-white'
                      : 'border border-blue-600/60 dark:border-blue-500/60 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30'
                  }`}
                >
                  <span>
                    {isSelectedForUpgrade ? `Selected: ${plan.name}` : `Select ${plan.name}`}
                  </span>
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Step 2: Global & Regional Payment Method + Live QR Code + Instant Activation */}
      <div
        ref={checkoutSectionRef}
        className="p-6 sm:p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Checkout, QR Payment &amp; Instant Plan Activation
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Pay in{' '}
              <span className="font-semibold text-slate-900 dark:text-white">
                {activeCountry.countryName} ({activeCountry.currency})
              </span>{' '}
              via QR / UPI or any global payment method, then enter your Transaction Reference ID to activate your plan.
            </p>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {selectedPlan === 'pro' ? 'M2M Pro' : 'M2M Enterprise'} ·{' '}
              <span className="capitalize">{billingCycle}</span>
            </p>
            <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {formatCurrencyAmount(selectedPlanPricing.chargeTotal, countryCode)}{' '}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                {activeCountry.currency}
              </span>
            </p>
          </div>
        </div>

        {/* Plan & Cycle Quick Selector inside Checkout */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setSelectedPlan('pro')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedPlan === 'pro'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              M2M Pro (500/day)
            </button>
            <button
              type="button"
              onClick={() => setSelectedPlan('enterprise')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedPlan === 'enterprise'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              M2M Enterprise (5,000/day)
            </button>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Base USD: ${selectedPlanPricing.usdBase}{' '}
            {billingCycle === 'annual' ? '/ year' : '/ month'} · Cancel anytime
          </p>
        </div>

        {/* Payment Method Selector Grid */}
        <div>
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
            Select Payment Method
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {orderedMethods.map((method) => {
              const isSelected = selectedMethod === method.id;
              const isRecommended = activeCountry.recommendedMethods.includes(method.id);
              const IconComp =
                method.id === 'stripe_card'
                  ? CreditCard
                  : method.upiCompatible
                    ? Smartphone
                    : Wallet;

              return (
                <button
                  key={method.id}
                  type="button"
                  onClick={() => {
                    setSelectedMethod(method.id);
                    setError(null);
                  }}
                  className={`text-left p-4 rounded-xl border transition-colors flex flex-col justify-between ${
                    isSelected
                      ? 'border-blue-600 dark:border-blue-500 bg-blue-50/50 dark:bg-blue-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <IconComp
                        className={`w-4 h-4 shrink-0 ${
                          isSelected
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                      <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {method.shortName}
                      </span>
                    </div>
                    {isRecommended && (
                      <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0">
                        Recommended
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-snug">
                    {method.regionNote}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Method Payment Card + Live Scannable QR Code + Activation Form */}
        <form
          onSubmit={(e) => void handleUpgradeSubmit(e)}
          className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-5"
        >
          <div className="grid lg:grid-cols-3 gap-5 items-stretch">
            <div className="lg:col-span-2 flex items-start gap-3 p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <Info className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 space-y-3 flex-1 min-w-0">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {selectedMethodDef.name}
                    {selectedMethod === 'stripe_card' &&
                      (stripeConfigured ? ' · Live Card Checkout' : ' · Manual Reference Mode')}
                  </p>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                    {selectedMethodDef.description}
                  </p>
                </div>

                {selectedReceiverHandle && selectedMethod !== 'stripe_card' && (
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Pay directly to ({effectiveReceivers.merchantName}):
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100 break-all whitespace-pre-wrap">
                        {selectedReceiverHandle}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopyText('receiver', selectedReceiverHandle)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedKey === 'receiver' ? 'Copied' : 'Copy'}</span>
                      </button>

                      {safeExternalPayLink && (
                        <a
                          href={safeExternalPayLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                        >
                          <span>Pay via {selectedMethodDef.shortName}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}

                      {liveUpiUri && (
                        <a
                          href={liveUpiUri}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                        >
                          <span>Open UPI App ({formatCurrencyAmount(inrPlanPricing.chargeTotal, 'IN')})</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {!selectedReceiverHandle && selectedMethod !== 'stripe_card' && (
                  <div className="space-y-2">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Direct receiving details for {selectedMethodDef.shortName} have not been added yet.
                    </p>
                    {isAdmin && onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate({ view: 'admin' })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                      >
                        <span>Configure Your UPI ID / QR / Payment Links in Admin Console</span>
                      </button>
                    )}
                  </div>
                )}

                {effectiveReceivers.autoActivatePayments && (
                  <div className="flex items-start gap-2 pt-1 text-xs text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Instant Plan Activation enabled: once you pay and enter your Transaction / UTR Reference ID (6+ characters), your plan activates automatically.
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Live Scannable QR Code Card */}
            {(qrDataUrl || effectiveReceivers.customQrUrl) && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center space-y-2.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <QrCode className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>Scan QR to Pay ({effectiveReceivers.merchantName})</span>
                </div>
                <div className="p-2.5 rounded-xl bg-white border border-slate-200 shadow-xs">
                  <img
                    src={qrDataUrl || effectiveReceivers.customQrUrl}
                    alt="Scan to Pay QR Code"
                    className="w-40 h-40 object-contain"
                  />
                </div>
                {liveUpiUri && (
                  <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                    Amount: {formatCurrencyAmount(inrPlanPricing.chargeTotal, 'IN')} INR · PhonePe / GPay / UPI
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Payment Reference Input + Confirmation */}
          <div className="space-y-4">
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={paymentReceivedConfirmed || trimmedRefLength >= 6}
                onChange={(e) => setPaymentReceivedConfirmed(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-blue-700 focus:ring-blue-600"
              />
              <div>
                <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                  I have completed the payment ({formatCurrencyAmount(selectedPlanPricing.chargeTotal, countryCode)} {activeCountry.currency})
                </span>
                <span className="block text-xs text-slate-600 dark:text-slate-400">
                  {effectiveReceivers.autoActivatePayments
                    ? `Enter your ${selectedMethodDef.referenceLabel} (at least 6 characters) below to activate your ${selectedPlan.toUpperCase()} plan right away.`
                    : `Submit your ${selectedMethodDef.referenceLabel} for Admin verification.`}
                </span>
              </div>
            </label>

            <div>
              <label
                htmlFor="payment-reference-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {selectedMethodDef.referenceLabel}{' '}
                <span className="font-normal text-slate-500">
                  {effectiveReceivers.autoActivatePayments
                    ? '(Required: 6+ chars for instant activation)'
                    : paymentReceivedConfirmed
                      ? '(Required)'
                      : '(Optional until paid)'}
                </span>
              </label>
              <input
                id="payment-reference-input"
                type="text"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                maxLength={120}
                placeholder={selectedMethodDef.referencePlaceholder}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {statusMessage && (
            <div className="flex items-start gap-2.5 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{statusMessage}</span>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs sm:text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pro unlocks 500 daily requests · Enterprise unlocks 5,000 daily requests · Cancel anytime.
            </p>

            <button
              type="submit"
              disabled={loadingSubmit}
              className="px-6 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {loadingSubmit && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {selectedMethod === 'stripe_card' &&
                stripeConfigured &&
                !paymentReceivedConfirmed &&
                trimmedRefLength === 0
                  ? `Pay ${formatCurrencyAmount(selectedPlanPricing.chargeTotal, countryCode)} with Stripe`
                  : willAutoActivate
                    ? `Confirm Payment & Activate ${selectedPlan === 'pro' ? 'Pro' : 'Enterprise'} Instantly`
                    : paymentReceivedConfirmed || trimmedRefLength >= 3
                      ? `Submit Payment Reference (${selectedMethodDef.shortName})`
                      : `Save ${selectedMethodDef.shortName} Payment Intent`}
              </span>
            </button>
          </div>
        </form>
      </div>

      {/* Step 3: Subscription & Payment History with Per-Row Cancel Anytime */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Subscription &amp; Payment History
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">Cancel anytime</span>
        </div>
        {subscriptions.length === 0 ? (
          <p className="p-6 text-sm text-slate-500 dark:text-slate-400">
            No subscription payment records created yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold">Plan</th>
                  <th className="py-3 px-4 font-semibold">Cycle</th>
                  <th className="py-3 px-4 font-semibold">Country / Amount</th>
                  <th className="py-3 px-4 font-semibold">Method</th>
                  <th className="py-3 px-4 font-semibold">Reference ID</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {subscriptions.map((sub) => {
                  const methodInfo = getPaymentMethodDefinition(
                    sub.paymentMethod || sub.provider
                  );
                  const subCurrency = sub.currency || 'USD';
                  const subCountry = sub.countryCode || 'US';
                  const amountText =
                    typeof sub.amount === 'number'
                      ? `${formatCurrencyAmount(sub.amount, subCurrency)} ${subCurrency}`
                      : '—';
                  const canCancel = sub.plan !== 'free' && sub.status !== 'canceled';

                  return (
                    <tr key={sub.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-semibold capitalize text-slate-900 dark:text-white">
                        {sub.plan}
                      </td>
                      <td className="py-3 px-4 capitalize text-slate-700 dark:text-slate-300">
                        {sub.billingCycle}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {subCountry} · {amountText}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {sub.plan === 'free' ? 'Free Tier' : methodInfo.shortName}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400 max-w-[180px] truncate">
                        {sub.paymentReference || '—'}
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
                        {STATUS_LABELS[sub.status] || sub.status}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canCancel ? (
                          <button
                            type="button"
                            onClick={() => openCancelRowModal(sub)}
                            className="px-2.5 py-1 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-[11px] font-semibold"
                          >
                            Cancel
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Custom In-App Cancel Anytime Confirmation Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-plan-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3
                  id="cancel-plan-title"
                  className="text-base font-bold text-slate-900 dark:text-white"
                >
                  {cancelTarget.title}
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  {cancelTarget.description}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={canceling}
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
              >
                Keep Plan
              </button>
              <button
                type="button"
                disabled={canceling}
                onClick={() => void confirmCancellation()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold disabled:opacity-60"
              >
                {canceling && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{canceling ? 'Canceling...' : 'Confirm Cancel'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
