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
  Lock,
  PauseCircle,
  PlayCircle,
  QrCode,
  Repeat,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Wallet,
  XCircle,
} from 'lucide-react';
import { SUBSCRIPTION_PLANS } from '../data/tools';
import {
  AI_CREDIT_PACKS,
  COUNTRY_CURRENCIES,
  DEVELOPER_API_PLANS,
  FIRST_TIME_BASIC_COUPON_CODE,
  PAYMENT_METHODS,
  TRIAL_29_DURATION_DAYS,
  evaluateCouponCode,
  formatCurrencyAmount,
  getCountryConfig,
  getEffectiveCheckoutPricing,
  getPaymentMethodDefinition,
  getPlanChargeAmount,
  getTrial29ChargeAmount,
  type AiCreditPackSpec,
  type PaymentMethodId,
} from '../../shared/paymentsCatalog';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/Navbar';
import {
  DEFAULT_MERCHANT_SETTINGS,
  adminSaveMerchantSettings,
  cancelUserSubscriptionAnytime,
  computeDefaultNextBillingDate,
  createSubscriptionIntent,
  subscribeToMerchantSettings,
  subscribeToUserSubscriptions,
  toggleSubscriptionAutopay,
  type MerchantSettings,
  type SubscriptionRecord,
  type SubscriptionStatus,
} from '../lib/firestoreService';

interface BillingPageProps {
  onNavigate?: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  preselectPlan?: 'basic' | 'pro' | 'enterprise';
  preselectCycle?: 'monthly' | 'annual';
}

interface GatewayMethodInfo {
  id: PaymentMethodId;
  configured: boolean;
  receiverHandle: string | null;
}

interface RazorpayPublicConfig {
  configured: boolean;
  webhookConfigured: boolean;
  mode: 'test' | 'live' | 'unconfigured';
  keyId: string | null;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if (window.Razorpay) return resolve(true);
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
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

function detectCardBrand(digits: string): 'VISA' | 'MC' | 'AMEX' | 'RUPAY' | 'CARD' {
  if (/^4/.test(digits)) return 'VISA';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'MC';
  if (/^3[47]/.test(digits)) return 'AMEX';
  if (/^(60|65|81|82|508)/.test(digits)) return 'RUPAY';
  return 'CARD';
}

function formatExpiryInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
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
      return localStorage.getItem('m2m_country_code') || 'IN';
    } catch {
      return 'IN';
    }
  });
  const [selectedPlan, setSelectedPlan] = useState<'basic' | 'pro' | 'enterprise'>(
    preselectPlan ||
      (userProfile?.plan === 'pro'
        ? 'enterprise'
        : userProfile?.plan === 'basic'
          ? 'pro'
          : 'basic')
  );
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodId>(() => {
    try {
      const saved = localStorage.getItem('m2m_country_code') || 'IN';
      return getCountryConfig(saved).recommendedMethods[0] || 'upi';
    } catch {
      return 'upi';
    }
  });
  const [useTrial29, setUseTrial29] = useState<boolean>(false);
  const [nonRefundableAccepted, setNonRefundableAccepted] = useState<boolean>(false);
  const [couponInput, setCouponInput] = useState<string>('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string>('');
  const [couponFeedback, setCouponFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [paymentReceivedConfirmed, setPaymentReceivedConfirmed] = useState<boolean>(false);
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [autopayEnabled, setAutopayEnabled] = useState<boolean>(true);
  const [autopayMandateRef, setAutopayMandateRef] = useState<string>('');
  const [togglingAutopayId, setTogglingAutopayId] = useState<string | null>(null);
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

  // Server-verified Razorpay gateway status (no raw card fields ever rendered)
  const [razorpayConfig, setRazorpayConfig] = useState<RazorpayPublicConfig>({
    configured: false,
    webhookConfigured: false,
    mode: 'unconfigured',
    keyId: null,
  });
  const [razorpayBusyKey, setRazorpayBusyKey] = useState<string | null>(null);
  const [razorpayNotice, setRazorpayNotice] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  // Admin inline payment receiving configuration panel
  const [adminPanelOpen, setAdminPanelOpen] = useState<boolean>(false);
  const [adminReceivingCardDigits, setAdminReceivingCardDigits] = useState<string>('');
  const [adminDraft, setAdminDraft] = useState<Omit<MerchantSettings, 'updatedAt'>>({
    merchantName: DEFAULT_MERCHANT_SETTINGS.merchantName,
    upiId: DEFAULT_MERCHANT_SETTINGS.upiId,
    paypalLink: DEFAULT_MERCHANT_SETTINGS.paypalLink,
    wiseLink: DEFAULT_MERCHANT_SETTINGS.wiseLink,
    payoneerHandle: DEFAULT_MERCHANT_SETTINGS.payoneerHandle,
    amazonPayId: DEFAULT_MERCHANT_SETTINGS.amazonPayId,
    bankDetails: DEFAULT_MERCHANT_SETTINGS.bankDetails,
    customQrUrl: DEFAULT_MERCHANT_SETTINGS.customQrUrl,
    autoActivatePayments: DEFAULT_MERCHANT_SETTINGS.autoActivatePayments,
    receivingCardHolder: DEFAULT_MERCHANT_SETTINGS.receivingCardHolder,
    receivingCardBank: DEFAULT_MERCHANT_SETTINGS.receivingCardBank,
    receivingCardType: DEFAULT_MERCHANT_SETTINGS.receivingCardType,
    receivingCardNetwork: DEFAULT_MERCHANT_SETTINGS.receivingCardNetwork,
    receivingCardLast4: DEFAULT_MERCHANT_SETTINGS.receivingCardLast4,
    receivingCardExpiry: DEFAULT_MERCHANT_SETTINGS.receivingCardExpiry,
    receivingCardSettlementAlias: DEFAULT_MERCHANT_SETTINGS.receivingCardSettlementAlias,
  });
  const [savingAdminMerchant, setSavingAdminMerchant] = useState<boolean>(false);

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

    fetch('/api/razorpay/config')
      .then((r) => r.json())
      .then((data: Partial<RazorpayPublicConfig>) => {
        setRazorpayConfig({
          configured: Boolean(data.configured),
          webhookConfigured: Boolean(data.webhookConfigured),
          mode:
            data.mode === 'live' || data.mode === 'test' || data.mode === 'unconfigured'
              ? data.mode
              : 'unconfigured',
          keyId: typeof data.keyId === 'string' ? data.keyId : null,
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return subscribeToMerchantSettings((settings) => {
      setMerchantSettings(settings);
      setAdminDraft({
        merchantName: settings.merchantName || '',
        upiId: settings.upiId || '',
        paypalLink: settings.paypalLink || '',
        wiseLink: settings.wiseLink || '',
        payoneerHandle: settings.payoneerHandle || '',
        amazonPayId: settings.amazonPayId || '',
        bankDetails: settings.bankDetails || '',
        customQrUrl: settings.customQrUrl || '',
        autoActivatePayments: Boolean(settings.autoActivatePayments),
        receivingCardHolder: settings.receivingCardHolder || '',
        receivingCardBank: settings.receivingCardBank || '',
        receivingCardType: settings.receivingCardType || '',
        receivingCardNetwork: settings.receivingCardNetwork || '',
        receivingCardLast4: settings.receivingCardLast4 || '',
        receivingCardExpiry: settings.receivingCardExpiry || '',
        receivingCardSettlementAlias: settings.receivingCardSettlementAlias || '',
      });
      setAdminReceivingCardDigits(
        settings.receivingCardLast4 ? `•••• •••• •••• ${settings.receivingCardLast4}` : ''
      );
      const hasAnyReceiver = Boolean(
        settings.upiId?.trim() ||
          settings.paypalLink?.trim() ||
          settings.wiseLink?.trim() ||
          settings.bankDetails?.trim() ||
          settings.receivingCardLast4?.trim()
      );
      if (!hasAnyReceiver) {
        setAdminPanelOpen(true);
      }
    });
  }, []);

  const billingUid = firebaseUser?.uid || '';

  useEffect(() => {
    if (!billingUid || !isVerified) return;
    return subscribeToUserSubscriptions(billingUid, setSubscriptions);
  }, [billingUid, isVerified]);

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
            planId?: 'basic' | 'pro' | 'enterprise';
            billingCycle?: 'monthly' | 'annual';
            countryCode?: string;
            currency?: string;
            amount?: number;
            couponCode?: string;
            discountAmount?: number;
            regularAmount?: number;
            isTrial29?: boolean;
            trialDays?: number;
            renewalAmount?: number;
            nonRefundableAccepted?: boolean;
            paymentReference?: string;
            error?: string;
          };

          if (resp.ok && data.paid && data.planId) {
            const label =
              data.planId === 'enterprise'
                ? 'ULTIMATE'
                : data.planId.toUpperCase();
            setStatusMessage(
              data.isTrial29
                ? `Stripe starter payment verified (${sessionId}). Your ${label} 30-day starter activates upon server webhook sync.`
                : `Stripe payment verified (${sessionId}). Your ${label} subscription activates upon server webhook confirmation or admin review.`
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
  }, [firebaseUser, isVerified, userProfile, getIdToken]);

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
      receivingCardHolder: (merchantSettings.receivingCardHolder || '').trim(),
      receivingCardBank: (merchantSettings.receivingCardBank || '').trim(),
      receivingCardType: merchantSettings.receivingCardType || '',
      receivingCardNetwork: merchantSettings.receivingCardNetwork || '',
      receivingCardLast4: (merchantSettings.receivingCardLast4 || '').trim(),
      receivingCardExpiry: (merchantSettings.receivingCardExpiry || '').trim(),
      receivingCardSettlementAlias: (merchantSettings.receivingCardSettlementAlias || '').trim(),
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

  const hasRedeemedFirstTimeCoupon = Boolean(userProfile?.hasUsedFirstTimeCoupon);
  const hasPriorPaidSubscription = useMemo(
    () =>
      subscriptions.some(
        (s) =>
          s.plan !== 'free' &&
          (s.status === 'active' ||
            s.status === 'payment_submitted' ||
            Boolean(s.couponCode))
      ),
    [subscriptions]
  );
  const isFirstTimeUser = !hasRedeemedFirstTimeCoupon && !hasPriorPaidSubscription;

  const selectedPlanPricing = useMemo(
    () => getPlanChargeAmount(selectedPlan, billingCycle, countryCode),
    [selectedPlan, billingCycle, countryCode]
  );

  const effectivePricing = useMemo(
    () =>
      getEffectiveCheckoutPricing({
        planId: selectedPlan,
        billingCycle,
        countryCode,
        couponCode: appliedCouponCode,
        isFirstTimeUser,
        useTrial29,
      }),
    [selectedPlan, billingCycle, countryCode, appliedCouponCode, isFirstTimeUser, useTrial29]
  );

  const inrEffectivePricing = useMemo(
    () =>
      getEffectiveCheckoutPricing({
        planId: selectedPlan,
        billingCycle,
        countryCode: 'IN',
        couponCode: appliedCouponCode,
        isFirstTimeUser,
        useTrial29,
      }),
    [selectedPlan, billingCycle, appliedCouponCode, isFirstTimeUser, useTrial29]
  );

  useEffect(() => {
    if (!appliedCouponCode) return;
    const check = evaluateCouponCode({
      code: appliedCouponCode,
      planId: selectedPlan,
      billingCycle,
      countryCode,
      isFirstTimeUser,
      useTrial29,
    });
    if (!check.applied) {
      setAppliedCouponCode('');
      setCouponFeedback(check.error ? { type: 'error', text: check.error } : null);
    }
  }, [appliedCouponCode, selectedPlan, billingCycle, countryCode, isFirstTimeUser, useTrial29]);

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

    const note = inrEffectivePricing.isTrial29
      ? `M2M ${selectedPlan.toUpperCase()} 30D TRIAL29`
      : inrEffectivePricing.appliedCouponCode
        ? `M2M ${selectedPlan.toUpperCase()} ${inrEffectivePricing.appliedCouponCode}`
        : `M2M ${selectedPlan.toUpperCase()} ${billingCycle}`;
    return `upi://pay?pa=${encodeURIComponent(targetVpa)}&pn=${encodeURIComponent(
      effectiveReceivers.merchantName
    )}&am=${inrEffectivePricing.chargeTotal}&cu=INR&tn=${encodeURIComponent(note)}`;
  }, [
    selectedMethod,
    selectedMethodDef,
    effectiveReceivers,
    selectedPlan,
    billingCycle,
    inrEffectivePricing,
  ]);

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

  const handleApplyCoupon = (overrideCode?: string) => {
    const raw = (overrideCode ?? couponInput).trim();
    if (!raw) {
      setAppliedCouponCode('');
      setCouponFeedback({ type: 'error', text: 'Enter coupon code M2Mfamily99 to apply.' });
      return;
    }
    if (useTrial29) {
      setUseTrial29(false);
    }
    const res = evaluateCouponCode({
      code: raw,
      planId: selectedPlan,
      billingCycle,
      countryCode,
      isFirstTimeUser,
      useTrial29: false,
    });
    if (!res.applied) {
      setAppliedCouponCode('');
      setCouponFeedback({
        type: 'error',
        text: res.error || 'Unable to apply coupon code.',
      });
      return;
    }
    setCouponInput(res.normalizedCode);
    setAppliedCouponCode(res.normalizedCode);
    setCouponFeedback({
      type: 'success',
      text: `${res.description} (${formatCurrencyAmount(res.regularAmount, countryCode)} → ${formatCurrencyAmount(res.finalAmount, countryCode)})`,
    });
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

  const handleToggleAutopay = async (sub: SubscriptionRecord) => {
    const currentlyActive = sub.autopayEnabled !== false && sub.autopayStatus !== 'paused';
    const nextEnabled = !currentlyActive;
    setTogglingAutopayId(sub.id);
    setError(null);
    setStatusMessage(null);
    try {
      await toggleSubscriptionAutopay({
        subscriptionId: sub.id,
        autopayEnabled: nextEnabled,
      });
      setStatusMessage(
        nextEnabled
          ? `Autopay resumed for your ${sub.plan.toUpperCase()} plan${
              sub.nextBillingDate ? ` (next billing: ${sub.nextBillingDate})` : ''
            }.`
          : `Autopay paused for your ${sub.plan.toUpperCase()} plan. Your remaining plan quota stays active.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update Autopay status.');
    } finally {
      setTogglingAutopayId(null);
    }
  };

  const handleSaveAdminReceivers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    setStatusMessage(null);
    setSavingAdminMerchant(true);
    try {
      await adminSaveMerchantSettings({ ...adminDraft, autoActivatePayments: false });
      setStatusMessage(
        'Payment receiving details updated. Manual references remain pending until verified by an administrator or confirmed via Razorpay/Stripe webhooks.'
      );
      setAdminPanelOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save payment receiving details.');
    } finally {
      setSavingAdminMerchant(false);
    }
  };

  const handleRazorpaySubscribe = async () => {
    if (!firebaseUser || !isVerified || !userProfile) {
      onOpenAuth('login');
      return;
    }
    setRazorpayNotice(null);
    setRazorpayBusyKey(`sub:${selectedPlan}`);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/razorpay/create-subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ planId: selectedPlan, billingCycle }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        subscriptionId?: string;
        keyId?: string;
        planName?: string;
        amountInr?: number;
        error?: string;
      };
      if (!resp.ok || !data.subscriptionId) {
        setRazorpayNotice({
          type: resp.status === 503 ? 'info' : 'error',
          text:
            data.error ||
            'Razorpay is not configured yet. Add RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET in server secrets to enable verified checkout.',
        });
        return;
      }
      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !window.Razorpay) {
        setRazorpayNotice({
          type: 'error',
          text: 'Unable to load Razorpay Checkout script. Please check your connection and try again.',
        });
        return;
      }
      const rzp = new window.Razorpay({
        key: data.keyId || razorpayConfig.keyId,
        subscription_id: data.subscriptionId,
        name: 'M2M AI',
        description: `${data.planName || selectedPlan.toUpperCase()} (${billingCycle})`,
        prefill: {
          name: userProfile.displayName || undefined,
          email: firebaseUser.email || undefined,
        },
        theme: { color: '#4f46e5' },
        handler: async (response: {
          razorpay_payment_id?: string;
          razorpay_subscription_id?: string;
          razorpay_signature?: string;
        }) => {
          try {
            const verifyResp = await fetch('/api/razorpay/verify', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify(response),
            });
            const verifyData = (await verifyResp.json().catch(() => ({}))) as {
              error?: string;
              invoice?: { invoiceNumber?: string };
            };
            if (!verifyResp.ok) {
              setRazorpayNotice({
                type: 'error',
                text: verifyData.error || 'Signature verification failed.',
              });
              return;
            }
            setRazorpayNotice({
              type: 'success',
              text: `Payment verified${verifyData.invoice?.invoiceNumber ? ` · Invoice ${verifyData.invoice.invoiceNumber}` : ''}. Your subscription record is active in Billing History.`,
            });
          } catch (err) {
            setRazorpayNotice({
              type: 'error',
              text: err instanceof Error ? err.message : 'Unable to verify payment.',
            });
          }
        },
      });
      rzp.open();
    } catch (err) {
      setRazorpayNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to start Razorpay checkout.',
      });
    } finally {
      setRazorpayBusyKey(null);
    }
  };

  const handleRazorpayBuyCredits = async (pack: AiCreditPackSpec) => {
    if (!firebaseUser || !isVerified || !userProfile) {
      onOpenAuth('login');
      return;
    }
    setRazorpayNotice(null);
    setRazorpayBusyKey(`pack:${pack.id}`);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/razorpay/create-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ packId: pack.id }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        orderId?: string;
        amountPaise?: number;
        currency?: string;
        keyId?: string;
        name?: string;
        error?: string;
      };
      if (!resp.ok || !data.orderId) {
        setRazorpayNotice({
          type: resp.status === 503 ? 'info' : 'error',
          text:
            data.error ||
            'Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server secrets (Test Mode first) to purchase AI Credit Packs.',
        });
        return;
      }
      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !window.Razorpay) {
        setRazorpayNotice({
          type: 'error',
          text: 'Unable to load Razorpay Checkout script.',
        });
        return;
      }
      const rzp = new window.Razorpay({
        key: data.keyId || razorpayConfig.keyId,
        order_id: data.orderId,
        amount: data.amountPaise,
        currency: data.currency || 'INR',
        name: 'M2M AI',
        description: `${pack.name} (${pack.credits.toLocaleString()} AI Credits)`,
        prefill: {
          name: userProfile.displayName || undefined,
          email: firebaseUser.email || undefined,
        },
        theme: { color: '#7c3aed' },
        handler: async (response: {
          razorpay_payment_id?: string;
          razorpay_order_id?: string;
          razorpay_signature?: string;
        }) => {
          try {
            const verifyResp = await fetch('/api/razorpay/verify', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify(response),
            });
            const verifyData = (await verifyResp.json().catch(() => ({}))) as {
              error?: string;
              invoice?: { invoiceNumber?: string };
            };
            if (!verifyResp.ok) {
              setRazorpayNotice({
                type: 'error',
                text: verifyData.error || 'Credit pack payment verification failed.',
              });
              return;
            }
            setRazorpayNotice({
              type: 'success',
              text: `${pack.credits.toLocaleString()} AI credits added to your wallet${verifyData.invoice?.invoiceNumber ? ` · Invoice ${verifyData.invoice.invoiceNumber}` : ''}!`,
            });
          } catch (err) {
            setRazorpayNotice({
              type: 'error',
              text: err instanceof Error ? err.message : 'Unable to verify credit pack payment.',
            });
          }
        },
      });
      rzp.open();
    } catch (err) {
      setRazorpayNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to create credit pack order.',
      });
    } finally {
      setRazorpayBusyKey(null);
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

    const effectiveRef = paymentReference.trim();

    const isStripeLiveCheckout =
      selectedMethod === 'stripe_card' &&
      stripeConfigured &&
      !paymentReceivedConfirmed &&
      effectiveRef.length === 0;

    const confirmedPayment = paymentReceivedConfirmed || effectiveRef.length >= 3;

    if (paymentReceivedConfirmed && effectiveRef.length < 3) {
      setError(
        `Please enter your ${selectedMethodDef.referenceLabel} (at least 3 characters) to confirm payment.`
      );
      return;
    }

    if (useTrial29 && !nonRefundableAccepted) {
      setError(
        'Please confirm the non-refundable notice: ₹29 is non-refundable to your account, and your chosen plan + Autopay starts automatically after 30 days.'
      );
      return;
    }

    const effectiveAutopayEnabled = useTrial29 ? true : autopayEnabled;

    setLoadingSubmit(true);
    const nextBillingDate = computeDefaultNextBillingDate(billingCycle, useTrial29);
    const cleanMandateRef = (autopayMandateRef.trim() || effectiveRef).slice(0, 120);

    try {
      // 1. Live Stripe redirect when configured and no inline card or manual reference entered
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
            autopayEnabled: effectiveAutopayEnabled,
            autopayMandateRef: cleanMandateRef,
            couponCode: effectivePricing.appliedCouponCode,
            isFirstTimeUser,
            useTrial29,
            nonRefundableAccepted: useTrial29 ? nonRefundableAccepted : false,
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
              : effectivePricing.chargeTotal,
          paymentMethod: 'stripe_card',
          paymentReference: '',
          status: 'pending_payment',
          provider: 'stripe_pending',
          autopayEnabled: effectiveAutopayEnabled,
          autopayStatus: effectiveAutopayEnabled ? 'active' : 'manual',
          autopayMandateRef: cleanMandateRef,
          nextBillingDate,
          couponCode: effectivePricing.appliedCouponCode,
          discountAmount: effectivePricing.discountAmount,
          regularAmount: effectivePricing.regularAmount,
          isTrial29: useTrial29,
          trialDays: useTrial29 ? TRIAL_29_DURATION_DAYS : 0,
          renewalAmount: effectivePricing.renewalAmount,
          nonRefundableAccepted: useTrial29 ? nonRefundableAccepted : false,
        });

        if (data.mode === 'live' && data.checkoutUrl) {
          window.location.assign(data.checkoutUrl);
          return;
        }
      }

      // Paid subscriptions NEVER self-activate from the client without server webhook or admin verification.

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
          paymentReference: effectiveRef,
          autopayEnabled: effectiveAutopayEnabled,
          autopayMandateRef: cleanMandateRef,
          couponCode: effectivePricing.appliedCouponCode,
          isFirstTimeUser,
          useTrial29,
          nonRefundableAccepted: useTrial29 ? nonRefundableAccepted : false,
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
        confirmedPayment && effectiveRef.length >= 3 ? 'payment_submitted' : 'pending_payment';

      await createSubscriptionIntent({
        userId: firebaseUser.uid,
        plan: selectedPlan,
        billingCycle,
        countryCode: activeCountry.countryCode,
        currency: data.currency || activeCountry.currency,
        amount:
          typeof data.amount === 'number' && data.amount > 0
            ? data.amount
            : effectivePricing.chargeTotal,
        paymentMethod: selectedMethod,
        paymentReference: effectiveRef,
        status: firestoreStatus,
        provider: selectedMethod === 'stripe_card' ? 'stripe_pending' : selectedMethod,
        autopayEnabled: effectiveAutopayEnabled,
        autopayStatus: effectiveAutopayEnabled ? 'active' : 'manual',
        autopayMandateRef: cleanMandateRef,
        nextBillingDate,
        couponCode: effectivePricing.appliedCouponCode,
        discountAmount: effectivePricing.discountAmount,
        regularAmount: effectivePricing.regularAmount,
        isTrial29: useTrial29,
        trialDays: useTrial29 ? TRIAL_29_DURATION_DAYS : 0,
        renewalAmount: effectivePricing.renewalAmount,
        nonRefundableAccepted: useTrial29 ? nonRefundableAccepted : false,
      });

      if (firestoreStatus === 'payment_submitted') {
        setPaymentReference('');
        setPaymentReceivedConfirmed(false);
      }

      setStatusMessage(
        data.message ||
          'Payment record saved. An Admin will verify the transaction reference and activate your plan shortly.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process payment request.');
    } finally {
      setLoadingSubmit(false);
    }
  };

  const trimmedRefLength = paymentReference.trim().length;
  const willAutoActivate = false;
  const safeExternalPayLink = isSafeHttpUrl(selectedReceiverHandle)
    ? selectedReceiverHandle.trim()
    : null;

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header + Country/Currency + Billing Cycle Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
            Ecosystem Subscriptions
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#101629] dark:text-white">
            Plans, Global Currencies &amp; Payments
          </h1>
          <p className="mt-1 text-sm text-[#525E7A] dark:text-[#A4ADC2]">
            Current active plan:{' '}
            <span className="font-semibold text-[#101629] dark:text-white capitalize">
              {userProfile?.plan || 'Free'}
            </span>{' '}
            <span className="font-mono tabular-nums">
              ({userProfile?.dailyLimit?.toLocaleString() || 25} requests/day)
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038]">
            <Globe className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF] shrink-0" />
            <label htmlFor="billing-country-select" className="sr-only">
              Select Country and Currency
            </label>
            <select
              id="billing-country-select"
              value={countryCode}
              onChange={(e) => handleCountryChange(e.target.value)}
              className="bg-transparent text-xs font-semibold text-[#101629] dark:text-white focus:outline-none"
            >
              {COUNTRY_CURRENCIES.map((c) => (
                <option
                  key={c.countryCode}
                  value={c.countryCode}
                  className="bg-white dark:bg-[#172038] text-[#101629] dark:text-white"
                >
                  {c.countryName} ({c.currency} {c.symbol.trim()})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#E8ECF5] dark:bg-[#172038] border border-[#101629]/10 dark:border-white/10 rounded-xl">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                billingCycle === 'monthly'
                  ? 'm2m-gradient-primary text-white shadow-xs'
                  : 'text-[#525E7A] dark:text-[#A4ADC2]'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('annual')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                billingCycle === 'annual'
                  ? 'm2m-gradient-primary text-white shadow-xs'
                  : 'text-[#525E7A] dark:text-[#A4ADC2]'
              }`}
            >
              Annual (20% Off)
            </button>
          </div>
        </div>
      </div>

      {/* Active Subscription Banner with Autopay Control & Cancel Anytime */}
      {firebaseUser &&
        isVerified &&
        userProfile &&
        (userProfile.plan !== 'free' || activePaidSubscriptions.length > 0) && (() => {
          const primarySub = activePaidSubscriptions[0] || null;
          const isAutopayRunning = Boolean(
            primarySub && primarySub.autopayEnabled !== false && primarySub.autopayStatus !== 'paused'
          );
          return (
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
                    {primarySub
                      ? primarySub.isTrial29
                        ? `30-Day Starter Active (₹29 non-refundable) · Autopay ${isAutopayRunning ? 'Active' : 'Paused'}${
                            primarySub.nextBillingDate
                              ? ` · Switches to regular ${formatCurrencyAmount(
                                  primarySub.renewalAmount || primarySub.amount || 0,
                                  primarySub.currency || 'INR'
                                )} ${primarySub.currency || 'INR'} on ${primarySub.nextBillingDate}`
                              : ''
                          }. Cancel anytime.`
                        : isAutopayRunning
                          ? `Autopay Active (${primarySub.billingCycle})${
                              primarySub.couponCode ? ` · Coupon ${primarySub.couponCode}` : ''
                            }${
                              primarySub.nextBillingDate
                                ? ` · Next renewal ${primarySub.nextBillingDate}`
                                : ''
                            }. Your daily quota applies across all AI workspaces.`
                          : 'Autopay Paused · Your active quota remains available until the end of this billing period.'
                      : 'No long-term lock-in. You can cancel your subscription anytime and switch back to the Free tier immediately.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {primarySub && (
                  <button
                    type="button"
                    disabled={togglingAutopayId === primarySub.id}
                    onClick={() => void handleToggleAutopay(primarySub)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
                  >
                    {togglingAutopayId === primarySub.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : isAutopayRunning ? (
                      <PauseCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <PlayCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    )}
                    <span>{isAutopayRunning ? 'Pause Autopay' : 'Resume Autopay'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={openCancelActivePlanModal}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Cancel Plan Anytime</span>
                </button>
              </div>
            </div>
          );
        })()}

      {/* Step 1: Plan Comparison Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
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
              className={`p-6 rounded-2xl border bg-white dark:bg-[#172038] flex flex-col justify-between transition-colors ${
                isSelectedForUpgrade
                  ? 'border-[#8055F7] dark:border-[#8055F7] ring-1 ring-[#8055F7]/30 m2m-glow-subtle'
                  : isCurrent
                    ? 'border-emerald-600/60 dark:border-emerald-500/60'
                    : 'border-[#101629]/10 dark:border-white/10'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                  <span>{plan.audience}</span>
                  {isCurrent && (
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Current Plan
                    </span>
                  )}
                </div>
                <h2 className="mt-1 text-lg font-bold text-[#101629] dark:text-white">
                  {plan.name}
                </h2>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="font-mono text-3xl font-bold tabular-nums text-[#101629] dark:text-white">
                    {formattedMonthly}
                  </span>
                  <span className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                    {activeCountry.currency} / month
                  </span>
                </div>
                {plan.id !== 'free' && billingCycle === 'annual' && (
                  <div className="mt-1 space-y-0.5">
                    <p className="text-xs font-mono tabular-nums text-[#525E7A] dark:text-[#A4ADC2]">
                      <span className="line-through mr-1.5 opacity-70">
                        {formatCurrencyAmount(pricing.regularAnnualTotal, countryCode)}
                      </span>
                      <span>
                        Billed {formattedAnnual} {activeCountry.currency} / year
                      </span>
                    </p>
                    {pricing.savingsAmount > 0 && (
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Save {formatCurrencyAmount(pricing.savingsAmount, countryCode)} ({pricing.discountPercent}% Off Yearly Discount)
                      </p>
                    )}
                  </div>
                )}

                <ul className="mt-5 space-y-2 border-t border-[#101629]/8 dark:border-white/8 pt-4">
                  {plan.specs.map((spec) => (
                    <li
                      key={spec}
                      className="flex items-start gap-2 text-xs sm:text-sm text-[#101629]/85 dark:text-[#E8ECF5]"
                    >
                      <Check className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF] shrink-0 mt-0.5" />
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
                    setSelectedPlan(plan.id as 'basic' | 'pro' | 'enterprise');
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
              {selectedPlan === 'basic'
                ? 'M2M Basic'
                : selectedPlan === 'pro'
                  ? 'M2M Pro'
                  : 'M2M Enterprise'}{' '}
              · <span className="capitalize">{billingCycle}</span>
              {effectivePricing.isTrial29
                ? ' · 30-Day Starter'
                : effectivePricing.appliedCouponCode
                  ? ` · ${effectivePricing.appliedCouponCode}`
                  : ''}
            </p>
            <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {effectivePricing.chargeTotal < effectivePricing.regularAmount && (
                <span className="line-through text-sm font-normal text-slate-400 mr-2">
                  {formatCurrencyAmount(effectivePricing.regularAmount, countryCode)}
                </span>
              )}
              {formatCurrencyAmount(effectivePricing.chargeTotal, countryCode)}{' '}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                {activeCountry.currency}
              </span>
            </p>
            {effectivePricing.isTrial29 ? (
              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                30 days starter (non-refundable) · Auto-renews {formatCurrencyAmount(effectivePricing.renewalAmount, countryCode)} / {billingCycle === 'annual' ? 'yr' : 'mo'}
              </p>
            ) : effectivePricing.appliedCouponCode ? (
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                1st-Time Coupon Applied · Save {formatCurrencyAmount(effectivePricing.discountAmount, countryCode)}
              </p>
            ) : (
              billingCycle === 'annual' &&
              effectivePricing.savingsAmount > 0 && (
                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Save {formatCurrencyAmount(effectivePricing.savingsAmount, countryCode)} ({effectivePricing.discountPercent}% Off)
                </p>
              )
            )}
          </div>
        </div>

        {/* Plan & Cycle Quick Selector inside Checkout */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setSelectedPlan('basic')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedPlan === 'basic'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              M2M Basic (150/day)
            </button>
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
              M2M Ultimate (5,000/day)
            </button>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Base USD: ${effectivePricing.usdBase}{' '}
            {effectivePricing.isTrial29
              ? '/ 30-day starter'
              : billingCycle === 'annual'
                ? '/ year'
                : '/ month'}{' '}
            · Cancel anytime
          </p>
        </div>

        {/* ₹29 30-Day Starter Offer + First-Time Coupon (M2Mfamily99) */}
        <div className="grid lg:grid-cols-2 gap-4">
          {/* Option 1: ₹29 30-Day Starter Trial */}
          <div
            className={`p-4 rounded-xl border transition-colors space-y-3 ${
              useTrial29
                ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/25'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60'
            }`}
          >
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useTrial29}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setUseTrial29(checked);
                  if (checked) {
                    setAutopayEnabled(true);
                    setAppliedCouponCode('');
                    setCouponFeedback(null);
                  } else {
                    setNonRefundableAccepted(false);
                  }
                }}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-amber-600 focus:ring-amber-600"
              />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    Start {selectedPlan === 'basic' ? 'Basic' : selectedPlan === 'pro' ? 'Pro' : 'Ultimate'} for {formatCurrencyAmount(getTrial29ChargeAmount(countryCode), countryCode)} (30 Days)
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Use full chosen plan AI features immediately for 30 days at {formatCurrencyAmount(getTrial29ChargeAmount(countryCode), countryCode)}. After 30 days, Autopay automatically activates and charges {formatCurrencyAmount(selectedPlanPricing.chargeTotal, countryCode)} ({activeCountry.currency} / {billingCycle === 'annual' ? 'year' : 'month'}).
                </p>
              </div>
            </label>

            {useTrial29 && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 space-y-2">
                <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  Non-Refundable Policy: ₹29 will NOT be refunded to your account. You can cancel your plan anytime before the 30-day auto-switch date.
                </p>
                <label className="flex items-start gap-2 cursor-pointer text-xs text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={nonRefundableAccepted}
                    onChange={(e) => setNonRefundableAccepted(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-amber-400 text-amber-600"
                  />
                  <span>
                    I agree that {formatCurrencyAmount(getTrial29ChargeAmount(countryCode), countryCode)} is non-refundable, Autopay will auto-charge {formatCurrencyAmount(selectedPlanPricing.chargeTotal, countryCode)} after 30 days, and I can cancel anytime.
                  </span>
                </label>
              </div>
            )}
          </div>

          {/* Option 2: First-Time Public Coupon M2Mfamily99 */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                <Tag className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Public 1st-Time Coupon Code</span>
              </div>
              {isFirstTimeUser && !useTrial29 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlan('basic');
                    setBillingCycle('monthly');
                    setCouponInput(FIRST_TIME_BASIC_COUPON_CODE);
                    const evalRes = evaluateCouponCode({
                      code: FIRST_TIME_BASIC_COUPON_CODE,
                      planId: 'basic',
                      billingCycle: 'monthly',
                      countryCode,
                      isFirstTimeUser: true,
                      useTrial29: false,
                    });
                    if (evalRes.applied) {
                      setAppliedCouponCode(evalRes.normalizedCode);
                      setCouponFeedback({
                        type: 'success',
                        text: `${evalRes.description} (${formatCurrencyAmount(evalRes.regularAmount, countryCode)} → ${formatCurrencyAmount(evalRes.finalAmount, countryCode)})`,
                      });
                    }
                  }}
                  className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Apply M2Mfamily99 (₹199 → ₹99)
                </button>
              ) : (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {!isFirstTimeUser ? 'Already used (1-time limit)' : 'Disabled during ₹29 trial'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                disabled={useTrial29}
                placeholder="Enter M2Mfamily99 (1st-time Basic 1-month)"
                aria-label="Coupon code"
                className="flex-1 min-w-0 px-3 py-2 text-xs sm:text-sm font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-50"
              />
              {appliedCouponCode ? (
                <button
                  type="button"
                  onClick={() => {
                    setAppliedCouponCode('');
                    setCouponFeedback(null);
                  }}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  disabled={useTrial29}
                  onClick={() => handleApplyCoupon()}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                >
                  Apply
                </button>
              )}
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Valid once per account for first-time public users on M2M Basic (₹199) Monthly plan (1 month @ ₹99).
            </p>
            {couponFeedback && (
              <p
                className={`text-xs font-medium ${
                  couponFeedback.type === 'success'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {couponFeedback.text}
              </p>
            )}
          </div>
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
                          <span>Open UPI App ({formatCurrencyAmount(inrEffectivePricing.chargeTotal, 'IN')})</span>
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

                <div className="flex items-start gap-2 pt-1 text-xs text-slate-600 dark:text-slate-400">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Paid subscriptions are activated only after server-verified Razorpay/Stripe webhook confirmation or administrator verification of your payment reference.
                  </span>
                </div>

                {selectedMethod === 'stripe_card' && (
                  <div className="mt-3 space-y-3">
                    {(effectiveReceivers.receivingCardLast4 || effectiveReceivers.receivingCardSettlementAlias) && (
                      <div className="p-3.5 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-900 dark:text-white">
                            Merchant Direct Receiving Card &amp; Bank Settlement
                          </p>
                          <p className="text-slate-700 dark:text-slate-300">
                            {effectiveReceivers.receivingCardNetwork || 'Card'}{' '}
                            {effectiveReceivers.receivingCardType === 'credit'
                              ? 'Credit Card'
                              : effectiveReceivers.receivingCardType === 'both'
                                ? 'Debit / Credit Card'
                                : 'Debit Card'}
                            {effectiveReceivers.receivingCardLast4
                              ? ` •••• ${effectiveReceivers.receivingCardLast4}`
                              : ''}
                            {effectiveReceivers.receivingCardHolder
                              ? ` · ${effectiveReceivers.receivingCardHolder}`
                              : ''}
                            {effectiveReceivers.receivingCardBank
                              ? ` (${effectiveReceivers.receivingCardBank})`
                              : ''}
                          </p>
                          {effectiveReceivers.receivingCardSettlementAlias && (
                            <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                              Settlement Handle: {effectiveReceivers.receivingCardSettlementAlias}
                            </p>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Bank Linked</span>
                        </span>
                      </div>
                    )}

                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                          <CreditCard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          <span>Hosted Card Checkout (Razorpay &amp; Stripe)</span>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                          <Lock className="w-3 h-3" />
                          <span>No card numbers collected here</span>
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        For your security, card, UPI, and netbanking payments run strictly inside the gateway&apos;s hosted encrypted checkout window. Plans activate only after server-side signature or webhook verification.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`px-2.5 py-1 rounded-md font-semibold ${
                            razorpayConfig.configured
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                              : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-900'
                          }`}
                        >
                          Razorpay: {razorpayConfig.configured ? `${razorpayConfig.mode.toUpperCase()} Ready` : 'Setup Needed'}
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-md font-semibold ${
                            stripeConfigured
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          Stripe: {stripeConfigured ? 'Configured' : 'Optional / Not Configured'}
                        </span>
                      </div>
                      <div className="pt-1 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={razorpayBusyKey !== null}
                          onClick={() => void handleRazorpaySubscribe()}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
                        >
                          {razorpayBusyKey === `sub:${selectedPlan}` && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          )}
                          <span>
                            Subscribe via Razorpay ({selectedPlan === 'basic' ? 'Basic' : selectedPlan === 'pro' ? 'Pro' : 'Ultimate'} · {billingCycle})
                          </span>
                        </button>
                      </div>
                    </div>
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
                    Amount: {formatCurrencyAmount(inrEffectivePricing.chargeTotal, 'IN')} INR · PhonePe / GPay / UPI
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Autopay Auto-Start Configuration */}
          <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 space-y-3">
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useTrial29 ? true : autopayEnabled}
                disabled={useTrial29}
                onChange={(e) => setAutopayEnabled(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-blue-700 focus:ring-blue-600 disabled:opacity-70"
              />
              <div>
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                  <Repeat className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  <span>
                    {useTrial29
                      ? `Autopay required for 30-day starter (${formatCurrencyAmount(effectivePricing.chargeTotal, countryCode)} now → ${formatCurrencyAmount(effectivePricing.renewalAmount, countryCode)} / ${billingCycle === 'annual' ? 'year' : 'month'} after 30 days)`
                      : `Start Autopay automatically (${formatCurrencyAmount(effectivePricing.renewalAmount, countryCode)} / ${billingCycle === 'annual' ? 'year' : 'month'})`}
                  </span>
                </span>
                <span className="block text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {useTrial29
                    ? 'Chosen plan features stay active immediately; Autopay auto-charges the chosen plan rate after 30 days. Starter ₹29 is non-refundable; cancel anytime.'
                    : 'Automatically renews your active subscription quota without interruption. Pause or cancel anytime.'}
                </span>
              </div>
            </label>

            {autopayEnabled && (
              <div>
                <label
                  htmlFor="autopay-mandate-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Optional UPI Autopay ID / Mandate Ref (defaults to your Transaction Ref)
                </label>
                <input
                  id="autopay-mandate-input"
                  type="text"
                  value={autopayMandateRef}
                  onChange={(e) => setAutopayMandateRef(e.target.value)}
                  maxLength={120}
                  placeholder="e.g. yourname@okicici or MANDATE-2026"
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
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
                  I have completed the payment ({formatCurrencyAmount(effectivePricing.chargeTotal, countryCode)} {activeCountry.currency})
                </span>
                <span className="block text-xs text-slate-600 dark:text-slate-400">
                  Submit your {selectedMethodDef.referenceLabel} for verified Admin review.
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
                  {paymentReceivedConfirmed ? '(Required)' : '(Optional until paid)'}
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
              Basic: 150/day (₹199/mo) · Pro: 500/day (₹499/mo) · Ultimate: 5,000/day (₹999/mo) · Cancel anytime.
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
                  ? `Pay ${formatCurrencyAmount(effectivePricing.chargeTotal, countryCode)} with Stripe`
                  : willAutoActivate
                    ? `Activate ${selectedPlan === 'basic' ? 'Basic' : selectedPlan === 'pro' ? 'Pro' : 'Ultimate'}`
                    : paymentReceivedConfirmed || trimmedRefLength >= 3
                      ? `Submit Payment Reference (${selectedMethodDef.shortName})`
                      : `Save ${selectedMethodDef.shortName} Payment Intent`}
              </span>
            </button>
          </div>
        </form>

        {/* Admin: Merchant Payment Receiving Details & Autopay Auto-Activation Setup */}
        {isAdmin && (
          <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Settings2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Receive Payments: Your Payout &amp; Merchant Receiving Details</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Configure the UPI ID, Bank / Card payout details, QR URL, and global handles where customer subscription payments are sent.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdminPanelOpen((prev) => !prev)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {adminPanelOpen ? 'Hide Receiving Setup' : 'Edit Payment Receiving Details'}
              </button>
            </div>

            {adminPanelOpen && (
              <form
                onSubmit={(e) => void handleSaveAdminReceivers(e)}
                className="mt-4 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-4"
              >
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Merchant / Business Name
                    </label>
                    <input
                      type="text"
                      value={adminDraft.merchantName}
                      onChange={(e) => setAdminDraft((d) => ({ ...d, merchantName: e.target.value }))}
                      placeholder="M2M AI"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      UPI ID (PhonePe / GPay / Live QR)
                    </label>
                    <input
                      type="text"
                      value={adminDraft.upiId}
                      onChange={(e) => setAdminDraft((d) => ({ ...d, upiId: e.target.value }))}
                      placeholder="yourname@okicici or 99xxxxxx@ybl"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      PayPal Payout Link / Email
                    </label>
                    <input
                      type="text"
                      value={adminDraft.paypalLink}
                      onChange={(e) => setAdminDraft((d) => ({ ...d, paypalLink: e.target.value }))}
                      placeholder="https://paypal.me/yourhandle"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Wise / Payoneer / Amazon Pay ID
                    </label>
                    <input
                      type="text"
                      value={adminDraft.wiseLink}
                      onChange={(e) => setAdminDraft((d) => ({ ...d, wiseLink: e.target.value }))}
                      placeholder="https://wise.com/pay/..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Bank Transfer / Settlement Account Details
                    </label>
                    <textarea
                      rows={2}
                      value={adminDraft.bankDetails}
                      onChange={(e) => setAdminDraft((d) => ({ ...d, bankDetails: e.target.value }))}
                      placeholder="Beneficiary Name, Bank Name, Account Number, IFSC / SWIFT"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Custom QR Image URL (optional)
                    </label>
                    <input
                      type="url"
                      value={adminDraft.customQrUrl}
                      onChange={(e) => setAdminDraft((d) => ({ ...d, customQrUrl: e.target.value }))}
                      placeholder="https://..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  {/* Direct Receiving Debit & Credit Card Setup */}
                  <div className="sm:col-span-2 p-3.5 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                        <CreditCard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Direct Receiving Debit &amp; Credit Card Setup</span>
                      </span>
                      <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        Only masked last 4 digits saved
                      </span>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Card Type
                        </label>
                        <select
                          value={adminDraft.receivingCardType || ''}
                          onChange={(e) =>
                            setAdminDraft((d) => ({
                              ...d,
                              receivingCardType: e.target.value as 'debit' | 'credit' | 'both' | '',
                            }))
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        >
                          <option value="">Select Debit / Credit Card</option>
                          <option value="debit">Debit Card</option>
                          <option value="credit">Credit Card</option>
                          <option value="both">Debit &amp; Credit Cards</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Card Network
                        </label>
                        <select
                          value={adminDraft.receivingCardNetwork || ''}
                          onChange={(e) =>
                            setAdminDraft((d) => ({
                              ...d,
                              receivingCardNetwork: e.target.value as
                                | 'Visa'
                                | 'Mastercard'
                                | 'RuPay'
                                | 'Amex'
                                | 'Other'
                                | '',
                            }))
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        >
                          <option value="">Auto / Select Network</option>
                          <option value="Visa">Visa</option>
                          <option value="Mastercard">Mastercard</option>
                          <option value="RuPay">RuPay</option>
                          <option value="Amex">Amex</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Cardholder Name
                        </label>
                        <input
                          type="text"
                          value={adminDraft.receivingCardHolder || ''}
                          onChange={(e) =>
                            setAdminDraft((d) => ({ ...d, receivingCardHolder: e.target.value }))
                          }
                          placeholder="Name on your Debit/Credit Card"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Bank Name
                        </label>
                        <input
                          type="text"
                          value={adminDraft.receivingCardBank || ''}
                          onChange={(e) =>
                            setAdminDraft((d) => ({ ...d, receivingCardBank: e.target.value }))
                          }
                          placeholder="e.g. SBI, HDFC Bank, ICICI"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Card Number / Last 4 Digits
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={adminReceivingCardDigits}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setAdminReceivingCardDigits(raw);
                            const digits = raw.replace(/\D/g, '');
                            if (digits.length >= 4) {
                              const brand = detectCardBrand(digits);
                              const mappedNetwork =
                                brand === 'VISA'
                                  ? 'Visa'
                                  : brand === 'MC'
                                    ? 'Mastercard'
                                    : brand === 'RUPAY'
                                      ? 'RuPay'
                                      : brand === 'AMEX'
                                        ? 'Amex'
                                        : 'Other';
                              setAdminDraft((d) => ({
                                ...d,
                                receivingCardLast4: digits.slice(-4),
                                receivingCardNetwork:
                                  digits.length >= 6 ? mappedNetwork : d.receivingCardNetwork,
                              }));
                            } else if (digits.length === 0 && !raw.includes('•')) {
                              setAdminDraft((d) => ({ ...d, receivingCardLast4: '' }));
                            }
                          }}
                          placeholder="Enter card digits or last 4 (e.g. 1234)"
                          className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Expiry (MM/YY)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={5}
                          value={adminDraft.receivingCardExpiry || ''}
                          onChange={(e) =>
                            setAdminDraft((d) => ({
                              ...d,
                              receivingCardExpiry: formatExpiryInput(e.target.value),
                            }))
                          }
                          placeholder="MM/YY"
                          className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Linked Bank / UPI Settlement Account for Card Payouts
                        </label>
                        <input
                          type="text"
                          value={adminDraft.receivingCardSettlementAlias || ''}
                          onChange={(e) =>
                            setAdminDraft((d) => ({
                              ...d,
                              receivingCardSettlementAlias: e.target.value,
                            }))
                          }
                          placeholder="UPI ID (e.g. name@oksbi) or Bank A/C + IFSC linked to your card"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Security policy: manual payment references always require administrator verification (or server-verified Razorpay/Stripe webhooks) before upgrading a plan.
                  </span>
                </p>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingAdminMerchant}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {savingAdminMerchant && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save Receiving Details</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Razorpay AI Credit Packs & Developer API Plans */}
      <div className="space-y-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
                Pay-As-You-Go Top-Ups
              </p>
              <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                Prepaid AI Credit Packs
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Credits never expire and automatically cover requests after your daily plan allowance is used. Powered by server-verified Razorpay Checkout.
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                razorpayConfig.configured
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                  : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-900'
              }`}
            >
              {razorpayConfig.configured
                ? `Razorpay ${razorpayConfig.mode.toUpperCase()} Mode`
                : 'Razorpay Setup Required'}
            </span>
          </div>

          {razorpayNotice && (
            <div
              className={`p-3.5 rounded-lg text-xs border ${
                razorpayNotice.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                  : razorpayNotice.type === 'info'
                    ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
                    : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
              }`}
            >
              {razorpayNotice.text}
            </div>
          )}

          <div className="grid md:grid-cols-3 gap-4">
            {AI_CREDIT_PACKS.map((pack) => (
              <div
                key={pack.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{pack.name}</h3>
                    {pack.badge && (
                      <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                        {pack.badge}
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {countryCode === 'IN' ? `₹${pack.priceInr.toLocaleString('en-IN')}` : `$${pack.priceUsd}`}
                    <span className="ml-1.5 text-xs font-normal text-slate-500">
                      · {pack.credits.toLocaleString()} credits
                    </span>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {pack.description}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={razorpayBusyKey !== null}
                  onClick={() => void handleRazorpayBuyCredits(pack)}
                  className="w-full py-2 px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-60 inline-flex items-center justify-center gap-2"
                >
                  {razorpayBusyKey === `pack:${pack.id}` && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Buy {pack.credits.toLocaleString()} Credits</span>
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
                For Teams &amp; Builders
              </p>
              <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                Developer API Subscriptions
              </h2>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate({ view: 'developer' })}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Open Developer Console
              </button>
            )}
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            {DEVELOPER_API_PLANS.map((apiPlan) => (
              <div
                key={apiPlan.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950 space-y-2"
              >
                <p className="text-sm font-bold text-slate-900 dark:text-white">{apiPlan.name}</p>
                <p className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {countryCode === 'IN' ? `₹${apiPlan.monthlyInr.toLocaleString('en-IN')}` : `$${apiPlan.monthlyUsd}`}
                  <span className="text-xs font-normal text-slate-500"> / mo</span>
                </p>
                <p className="text-[11px] font-medium text-indigo-700 dark:text-indigo-400">
                  {apiPlan.monthlyRequests} · {apiPlan.rateLimit}
                </p>
                <ul className="space-y-1 pt-1 text-xs text-slate-600 dark:text-slate-400">
                  {apiPlan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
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
                        <p>{sub.plan}</p>
                        {sub.isTrial29 && (
                          <span className="inline-block mt-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                            30D Starter · Non-refundable
                          </span>
                        )}
                        {sub.couponCode && (
                          <span className="inline-block mt-0.5 text-[10px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                            {sub.couponCode}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 capitalize text-slate-700 dark:text-slate-300">
                        <p>{sub.billingCycle}</p>
                        {sub.nextBillingDate && sub.status === 'active' && sub.plan !== 'free' && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {sub.isTrial29 && typeof sub.renewalAmount === 'number'
                              ? `Auto-switch ${formatCurrencyAmount(sub.renewalAmount, subCurrency)} on ${sub.nextBillingDate}`
                              : `Next: ${sub.nextBillingDate}`}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {subCountry} · {amountText}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <p>{sub.plan === 'free' ? 'Free Tier' : methodInfo.shortName}</p>
                        {sub.plan !== 'free' && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                            Autopay:{' '}
                            {sub.autopayStatus ||
                              (sub.autopayEnabled === false ? 'manual' : 'active')}
                          </p>
                        )}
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
                          <div className="inline-flex items-center gap-2">
                            {sub.status === 'active' && (
                              <button
                                type="button"
                                disabled={togglingAutopayId === sub.id}
                                onClick={() => void handleToggleAutopay(sub)}
                                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold disabled:opacity-60"
                              >
                                {sub.autopayEnabled !== false && sub.autopayStatus !== 'paused'
                                  ? 'Pause Autopay'
                                  : 'Resume Autopay'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openCancelRowModal(sub)}
                              className="px-2.5 py-1 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-[11px] font-semibold"
                            >
                              Cancel
                            </button>
                          </div>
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
