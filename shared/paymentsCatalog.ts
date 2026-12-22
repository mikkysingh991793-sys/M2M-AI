export type PlanTierId = 'free' | 'basic' | 'pro' | 'enterprise';
export type BillingCycleId = 'monthly' | 'annual';

export const FIRST_TIME_BASIC_COUPON_CODE = 'M2MFAMILY99';
export const TRIAL_29_INR_AMOUNT = 29;
export const TRIAL_29_USD_AMOUNT = 0.35;
export const TRIAL_29_DURATION_DAYS = 30;

export type PaymentMethodId =
  | 'stripe_card'
  | 'paypal'
  | 'wise'
  | 'payoneer'
  | 'upi'
  | 'phonepe'
  | 'gpay'
  | 'amazon_pay'
  | 'bank_transfer';

export interface CountryCurrencyConfig {
  countryCode: string;
  countryName: string;
  currency: string;
  symbol: string;
  rateFromUsd: number;
  decimals: number;
  zeroDecimalStripe?: boolean;
  recommendedMethods: PaymentMethodId[];
}

export interface PaymentMethodDefinition {
  id: PaymentMethodId;
  name: string;
  shortName: string;
  regionNote: string;
  description: string;
  referenceLabel: string;
  referencePlaceholder: string;
  supportsDirectCheckout: boolean;
  upiCompatible?: boolean;
}

export interface RegionalPlanPriceOverride {
  monthly: number;
  annualMonthly: number;
  annualTotal: number;
  regularAnnualTotal?: number;
}

export interface PlanUsdBase {
  planId: PlanTierId;
  name: string;
  monthlyUsd: number;
  annualMonthlyUsd: number;
  annualTotalUsd: number;
  dailyLimit: number;
  regionalOverrides?: Record<string, RegionalPlanPriceOverride>;
}

export const PLAN_USD_CATALOG: Record<PlanTierId, PlanUsdBase> = {
  free: {
    planId: 'free',
    name: 'Starter Free',
    monthlyUsd: 0,
    annualMonthlyUsd: 0,
    annualTotalUsd: 0,
    dailyLimit: 25,
  },
  basic: {
    planId: 'basic',
    name: 'M2M Basic',
    monthlyUsd: 3,
    annualMonthlyUsd: 2.5,
    annualTotalUsd: 30,
    dailyLimit: 150,
    regionalOverrides: {
      IN: {
        monthly: 199,
        annualMonthly: 167,
        annualTotal: 1999,
        regularAnnualTotal: 2388,
      },
    },
  },
  pro: {
    planId: 'pro',
    name: 'M2M Pro',
    monthlyUsd: 9,
    annualMonthlyUsd: 7.5,
    annualTotalUsd: 90,
    dailyLimit: 500,
    regionalOverrides: {
      IN: {
        monthly: 499,
        annualMonthly: 417,
        annualTotal: 4999,
        regularAnnualTotal: 5988,
      },
    },
  },
  enterprise: {
    planId: 'enterprise',
    name: 'M2M Ultimate',
    monthlyUsd: 19,
    annualMonthlyUsd: 16,
    annualTotalUsd: 190,
    dailyLimit: 5000,
    regionalOverrides: {
      IN: {
        monthly: 999,
        annualMonthly: 833,
        annualTotal: 9999,
        regularAnnualTotal: 11988,
      },
    },
  },
};

export interface AiCreditPackSpec {
  id: 'credits_500' | 'credits_2000' | 'credits_10000';
  name: string;
  credits: number;
  priceInr: number;
  priceUsd: number;
  badge?: string;
  description: string;
}

export const AI_CREDIT_PACKS: AiCreditPackSpec[] = [
  {
    id: 'credits_500',
    name: 'Starter Credit Pack',
    credits: 500,
    priceInr: 149,
    priceUsd: 2,
    description: 'Never expires. Auto-used when your daily plan allowance is reached.',
  },
  {
    id: 'credits_2000',
    name: 'Creator Credit Pack',
    credits: 2000,
    priceInr: 449,
    priceUsd: 6,
    badge: 'Best Value',
    description: 'Ideal for heavy image, PDF, accounting OCR, and StoryVerse workloads.',
  },
  {
    id: 'credits_10000',
    name: 'Studio Scale Pack',
    credits: 10000,
    priceInr: 1799,
    priceUsd: 22,
    badge: 'Save 40%',
    description: 'High-volume prepaid AI credits for agencies and multi-project teams.',
  },
];

export interface DeveloperApiPlanSpec {
  id: 'dev_starter' | 'dev_scale' | 'dev_enterprise';
  name: string;
  monthlyInr: number;
  monthlyUsd: number;
  monthlyRequests: string;
  rateLimit: string;
  features: string[];
}

export const DEVELOPER_API_PLANS: DeveloperApiPlanSpec[] = [
  {
    id: 'dev_starter',
    name: 'API Starter',
    monthlyInr: 499,
    monthlyUsd: 7,
    monthlyRequests: '25,000 requests/mo',
    rateLimit: '60 req/min',
    features: ['Scoped API keys', 'Text, Chat & OCR endpoints', 'Usage logs & webhook alerts'],
  },
  {
    id: 'dev_scale',
    name: 'API Scale',
    monthlyInr: 1999,
    monthlyUsd: 25,
    monthlyRequests: '150,000 requests/mo',
    rateLimit: '300 req/min',
    features: ['All AI & PDF Studio routes', 'Priority routing & retries', 'Team key management'],
  },
  {
    id: 'dev_enterprise',
    name: 'API Enterprise',
    monthlyInr: 7999,
    monthlyUsd: 99,
    monthlyRequests: '1,000,000+ requests/mo',
    rateLimit: 'Custom SLA',
    features: ['Dedicated throughput', 'Custom GST invoicing', 'Audit logs & SLA support'],
  },
];

export const COUNTRY_CURRENCIES: CountryCurrencyConfig[] = [
  {
    countryCode: 'IN',
    countryName: 'India',
    currency: 'INR',
    symbol: '₹',
    rateFromUsd: 84,
    decimals: 0,
    recommendedMethods: ['upi', 'phonepe', 'gpay', 'amazon_pay', 'stripe_card', 'paypal', 'wise'],
  },
  {
    countryCode: 'US',
    countryName: 'United States',
    currency: 'USD',
    symbol: '$',
    rateFromUsd: 1,
    decimals: 2,
    recommendedMethods: ['stripe_card', 'paypal', 'amazon_pay', 'wise', 'payoneer'],
  },
  {
    countryCode: 'GB',
    countryName: 'United Kingdom',
    currency: 'GBP',
    symbol: '£',
    rateFromUsd: 0.79,
    decimals: 2,
    recommendedMethods: ['stripe_card', 'paypal', 'wise', 'payoneer', 'amazon_pay', 'bank_transfer'],
  },
  {
    countryCode: 'EU',
    countryName: 'European Union',
    currency: 'EUR',
    symbol: '€',
    rateFromUsd: 0.92,
    decimals: 2,
    recommendedMethods: ['stripe_card', 'paypal', 'wise', 'payoneer', 'amazon_pay', 'bank_transfer'],
  },
  {
    countryCode: 'CA',
    countryName: 'Canada',
    currency: 'CAD',
    symbol: 'C$',
    rateFromUsd: 1.37,
    decimals: 2,
    recommendedMethods: ['stripe_card', 'paypal', 'wise', 'payoneer', 'bank_transfer'],
  },
  {
    countryCode: 'AU',
    countryName: 'Australia',
    currency: 'AUD',
    symbol: 'A$',
    rateFromUsd: 1.53,
    decimals: 2,
    recommendedMethods: ['stripe_card', 'paypal', 'wise', 'payoneer', 'bank_transfer'],
  },
  {
    countryCode: 'AE',
    countryName: 'United Arab Emirates',
    currency: 'AED',
    symbol: 'AED ',
    rateFromUsd: 3.67,
    decimals: 2,
    recommendedMethods: ['stripe_card', 'paypal', 'wise', 'payoneer', 'bank_transfer'],
  },
  {
    countryCode: 'SG',
    countryName: 'Singapore',
    currency: 'SGD',
    symbol: 'S$',
    rateFromUsd: 1.34,
    decimals: 2,
    recommendedMethods: ['stripe_card', 'paypal', 'wise', 'payoneer', 'bank_transfer'],
  },
  {
    countryCode: 'JP',
    countryName: 'Japan',
    currency: 'JPY',
    symbol: '¥',
    rateFromUsd: 154,
    decimals: 0,
    zeroDecimalStripe: true,
    recommendedMethods: ['stripe_card', 'paypal', 'amazon_pay', 'wise', 'payoneer'],
  },
  {
    countryCode: 'BR',
    countryName: 'Brazil',
    currency: 'BRL',
    symbol: 'R$',
    rateFromUsd: 5.65,
    decimals: 2,
    recommendedMethods: ['stripe_card', 'paypal', 'wise', 'payoneer', 'bank_transfer'],
  },
  {
    countryCode: 'MX',
    countryName: 'Mexico',
    currency: 'MXN',
    symbol: 'MX$',
    rateFromUsd: 19.8,
    decimals: 2,
    recommendedMethods: ['stripe_card', 'paypal', 'wise', 'payoneer', 'bank_transfer'],
  },
  {
    countryCode: 'SA',
    countryName: 'Saudi Arabia',
    currency: 'SAR',
    symbol: 'SAR ',
    rateFromUsd: 3.75,
    decimals: 2,
    recommendedMethods: ['stripe_card', 'paypal', 'wise', 'payoneer', 'bank_transfer'],
  },
  {
    countryCode: 'NG',
    countryName: 'Nigeria',
    currency: 'NGN',
    symbol: '₦',
    rateFromUsd: 1580,
    decimals: 0,
    recommendedMethods: ['wise', 'payoneer', 'stripe_card', 'bank_transfer'],
  },
  {
    countryCode: 'PK',
    countryName: 'Pakistan',
    currency: 'PKR',
    symbol: 'Rs ',
    rateFromUsd: 278,
    decimals: 0,
    recommendedMethods: ['payoneer', 'wise', 'stripe_card', 'bank_transfer'],
  },
  {
    countryCode: 'PH',
    countryName: 'Philippines',
    currency: 'PHP',
    symbol: '₱',
    rateFromUsd: 58,
    decimals: 0,
    recommendedMethods: ['paypal', 'wise', 'payoneer', 'stripe_card', 'bank_transfer'],
  },
  {
    countryCode: 'GLOBAL',
    countryName: 'Other Country (Global USD)',
    currency: 'USD',
    symbol: '$',
    rateFromUsd: 1,
    decimals: 2,
    recommendedMethods: ['stripe_card', 'paypal', 'wise', 'payoneer', 'bank_transfer'],
  },
];

export const PAYMENT_METHODS: PaymentMethodDefinition[] = [
  {
    id: 'stripe_card',
    name: 'Credit / Debit Card (Stripe)',
    shortName: 'Card (Stripe)',
    regionNote: 'Global cards & local currency checkout',
    description: 'Pay securely by Visa, Mastercard, or Amex via Stripe Checkout.',
    referenceLabel: 'Stripe Payment / Receipt ID',
    referencePlaceholder: 'pi_3Q... or receipt reference',
    supportsDirectCheckout: true,
  },
  {
    id: 'paypal',
    name: 'PayPal',
    shortName: 'PayPal',
    regionNote: '200+ countries & multi-currency wallet',
    description: 'Send your plan amount via PayPal and submit your PayPal Transaction ID.',
    referenceLabel: 'PayPal Transaction ID',
    referencePlaceholder: 'e.g. 9AB12345CD678901E',
    supportsDirectCheckout: false,
  },
  {
    id: 'wise',
    name: 'Wise',
    shortName: 'Wise',
    regionNote: 'Low-fee global transfers in 40+ currencies',
    description: 'Transfer using Wise multi-currency bank details or Wise link and submit transfer ID.',
    referenceLabel: 'Wise Transfer Number',
    referencePlaceholder: 'e.g. WISE-98451234',
    supportsDirectCheckout: false,
  },
  {
    id: 'payoneer',
    name: 'Payoneer',
    shortName: 'Payoneer',
    regionNote: 'Global business & creator payouts',
    description: 'Pay from your Payoneer balance or receiving account and submit payment reference.',
    referenceLabel: 'Payoneer Transaction ID',
    referencePlaceholder: 'e.g. PYN-55201948',
    supportsDirectCheckout: false,
  },
  {
    id: 'upi',
    name: 'UPI Autopay & Instant Pay',
    shortName: 'UPI',
    regionNote: 'India instant bank transfer & Autopay (INR)',
    description: 'Pay with any UPI app (BHIM, Paytm, Cred, bank UPI) and submit your 12-digit UTR. Autopay starts automatically.',
    referenceLabel: 'UPI UTR / Autopay Mandate Ref',
    referencePlaceholder: 'e.g. 419283746501',
    supportsDirectCheckout: false,
    upiCompatible: true,
  },
  {
    id: 'phonepe',
    name: 'PhonePe',
    shortName: 'PhonePe',
    regionNote: 'India UPI & PhonePe wallet Autopay',
    description: 'Complete payment in PhonePe and enter your PhonePe Transaction ID or UTR.',
    referenceLabel: 'PhonePe Transaction / UTR ID',
    referencePlaceholder: 'e.g. T26041219482716',
    supportsDirectCheckout: false,
    upiCompatible: true,
  },
  {
    id: 'gpay',
    name: 'Google Pay (GPay)',
    shortName: 'GPay',
    regionNote: 'Google Pay / India UPI & Autopay',
    description: 'Send payment via Google Pay and record your Google Transaction ID / UPI Ref.',
    referenceLabel: 'GPay / UPI Transaction ID',
    referencePlaceholder: 'e.g. CICAgKC... or 12-digit UTR',
    supportsDirectCheckout: false,
    upiCompatible: true,
  },
  {
    id: 'amazon_pay',
    name: 'Amazon Pay',
    shortName: 'Amazon Pay',
    regionNote: 'Amazon Pay Wallet, UPI & Global',
    description: 'Pay using Amazon Pay balance or Amazon Pay UPI and submit your Order Reference ID.',
    referenceLabel: 'Amazon Pay Order / Reference ID',
    referencePlaceholder: 'e.g. S01-9283746-1029384',
    supportsDirectCheckout: false,
  },
  {
    id: 'bank_transfer',
    name: 'Direct Bank / Wire Transfer',
    shortName: 'Bank Transfer',
    regionNote: 'SWIFT / SEPA / ACH / NEFT / IMPS',
    description: 'Transfer directly from your bank account and submit your wire or NEFT reference.',
    referenceLabel: 'Bank Wire / NEFT / IMPS Reference',
    referencePlaceholder: 'e.g. SWIFT-882910 or IMPS ref',
    supportsDirectCheckout: false,
  },
];

export const VALID_PAYMENT_METHOD_IDS: PaymentMethodId[] = PAYMENT_METHODS.map((m) => m.id);

export function getCountryConfig(countryCode?: string): CountryCurrencyConfig {
  const code = (countryCode || 'IN').toUpperCase();
  return COUNTRY_CURRENCIES.find((c) => c.countryCode === code) || COUNTRY_CURRENCIES[0];
}

export function getPaymentMethodDefinition(methodId?: string): PaymentMethodDefinition {
  return PAYMENT_METHODS.find((m) => m.id === methodId) || PAYMENT_METHODS[0];
}

export function convertUsdAmount(usdAmount: number, country: CountryCurrencyConfig): number {
  if (usdAmount <= 0) return 0;
  const raw = usdAmount * country.rateFromUsd;
  if (country.decimals === 0) {
    return Math.round(raw);
  }
  return Math.round(raw * 100) / 100;
}

export function getPlanChargeAmount(
  planId: PlanTierId,
  billingCycle: BillingCycleId,
  countryCode?: string
): {
  country: CountryCurrencyConfig;
  monthlyEquivalent: number;
  chargeTotal: number;
  regularAnnualTotal: number;
  savingsAmount: number;
  discountPercent: number;
  usdBase: number;
} {
  const country = getCountryConfig(countryCode);
  const base = PLAN_USD_CATALOG[planId];
  const override = base.regionalOverrides?.[country.countryCode];

  if (override) {
    const chargeTotal = billingCycle === 'annual' ? override.annualTotal : override.monthly;
    const monthlyEquivalent = billingCycle === 'annual' ? override.annualMonthly : override.monthly;
    const regularAnnualTotal = override.regularAnnualTotal || override.monthly * 12;
    const savingsAmount = billingCycle === 'annual' ? Math.max(0, regularAnnualTotal - override.annualTotal) : 0;
    const discountPercent =
      billingCycle === 'annual' && regularAnnualTotal > 0
        ? Math.round((savingsAmount / regularAnnualTotal) * 100)
        : 0;
    const usdBase = billingCycle === 'annual' ? base.annualTotalUsd : base.monthlyUsd;

    return {
      country,
      monthlyEquivalent,
      chargeTotal,
      regularAnnualTotal,
      savingsAmount,
      discountPercent,
      usdBase,
    };
  }

  const usdBase = billingCycle === 'annual' ? base.annualTotalUsd : base.monthlyUsd;
  const monthlyUsd = billingCycle === 'annual' ? base.annualMonthlyUsd : base.monthlyUsd;
  const chargeTotal = convertUsdAmount(usdBase, country);
  const monthlyEquivalent = convertUsdAmount(monthlyUsd, country);
  const regularAnnualTotal = convertUsdAmount(base.monthlyUsd * 12, country);
  const savingsAmount = billingCycle === 'annual' ? Math.max(0, regularAnnualTotal - chargeTotal) : 0;
  const discountPercent =
    billingCycle === 'annual' && regularAnnualTotal > 0
      ? Math.round((savingsAmount / regularAnnualTotal) * 100)
      : 0;

  return {
    country,
    monthlyEquivalent,
    chargeTotal,
    regularAnnualTotal,
    savingsAmount,
    discountPercent,
    usdBase,
  };
}

export function formatCurrencyAmount(amount: number, countryCodeOrCurrency: string): string {
  const match =
    COUNTRY_CURRENCIES.find((c) => c.countryCode === countryCodeOrCurrency.toUpperCase()) ||
    COUNTRY_CURRENCIES.find((c) => c.currency === countryCodeOrCurrency.toUpperCase()) ||
    COUNTRY_CURRENCIES[0];

  const formattedNum =
    match.decimals === 0
      ? Math.round(amount).toLocaleString('en-IN')
      : amount.toLocaleString('en-US', {
          minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
          maximumFractionDigits: 2,
        });

  return `${match.symbol}${formattedNum}`;
}

export function toStripeMinorUnits(amount: number, country: CountryCurrencyConfig): number {
  if (country.zeroDecimalStripe) {
    return Math.round(amount);
  }
  return Math.round(amount * 100);
}

function roundForCountry(value: number, country: CountryCurrencyConfig): number {
  if (country.decimals === 0) {
    return Math.max(1, Math.round(value));
  }
  return Math.max(0.01, Math.round(value * 100) / 100);
}

export function getTrial29ChargeAmount(countryCode?: string): number {
  const country = getCountryConfig(countryCode);
  if (country.countryCode === 'IN') {
    return TRIAL_29_INR_AMOUNT;
  }
  return roundForCountry(convertUsdAmount(TRIAL_29_USD_AMOUNT, country), country);
}

export interface CouponEvaluationResult {
  valid: boolean;
  applied: boolean;
  normalizedCode: string;
  discountAmount: number;
  finalAmount: number;
  regularAmount: number;
  description: string;
  error?: string;
}

export function evaluateCouponCode(params: {
  code?: string;
  planId: Exclude<PlanTierId, 'free'>;
  billingCycle: BillingCycleId;
  countryCode?: string;
  isFirstTimeUser: boolean;
  useTrial29?: boolean;
}): CouponEvaluationResult {
  const pricing = getPlanChargeAmount(params.planId, params.billingCycle, params.countryCode);
  const regularAmount = pricing.chargeTotal;
  const normalizedCode = (params.code || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, 32);

  if (!normalizedCode) {
    return {
      valid: true,
      applied: false,
      normalizedCode: '',
      discountAmount: 0,
      finalAmount: regularAmount,
      regularAmount,
      description: '',
    };
  }

  if (params.useTrial29) {
    return {
      valid: false,
      applied: false,
      normalizedCode,
      discountAmount: 0,
      finalAmount: regularAmount,
      regularAmount,
      description: '',
      error: 'Coupon codes cannot be stacked with the ₹29 30-day starter trial.',
    };
  }

  if (normalizedCode === FIRST_TIME_BASIC_COUPON_CODE) {
    if (!params.isFirstTimeUser) {
      return {
        valid: false,
        applied: false,
        normalizedCode,
        discountAmount: 0,
        finalAmount: regularAmount,
        regularAmount,
        description: '',
        error: 'M2Mfamily99 is valid only one time for first-time subscribers.',
      };
    }
    if (params.planId !== 'basic' || params.billingCycle !== 'monthly') {
      return {
        valid: false,
        applied: false,
        normalizedCode,
        discountAmount: 0,
        finalAmount: regularAmount,
        regularAmount,
        description: '',
        error: 'Coupon M2Mfamily99 is valid only on the M2M Basic (₹199) 1-month plan.',
      };
    }

    if (pricing.country.countryCode === 'IN') {
      return {
        valid: true,
        applied: true,
        normalizedCode,
        discountAmount: 100,
        finalAmount: 99,
        regularAmount: 199,
        description: '1st-time 1-month discount applied: ₹199 -> ₹99 (Save ₹100 once)',
      };
    }

    const discountAmount = roundForCountry(regularAmount * (100 / 199), pricing.country);
    const finalAmount = roundForCountry(Math.max(0.5, regularAmount - discountAmount), pricing.country);
    return {
      valid: true,
      applied: true,
      normalizedCode,
      discountAmount,
      finalAmount,
      regularAmount,
      description: '1st-time 1-month Basic coupon applied (single-use)',
    };
  }

  return {
    valid: false,
    applied: false,
    normalizedCode,
    discountAmount: 0,
    finalAmount: regularAmount,
    regularAmount,
    description: '',
    error: 'Invalid coupon code. Public first-time users can use M2Mfamily99 on Basic Monthly.',
  };
}

export interface EffectiveCheckoutPricing {
  country: CountryCurrencyConfig;
  regularAmount: number;
  chargeTotal: number;
  discountAmount: number;
  appliedCouponCode: string;
  couponError?: string;
  isTrial29: boolean;
  trialDays: number;
  renewalAmount: number;
  savingsAmount: number;
  discountPercent: number;
  usdBase: number;
}

export function getEffectiveCheckoutPricing(params: {
  planId: Exclude<PlanTierId, 'free'>;
  billingCycle: BillingCycleId;
  countryCode?: string;
  couponCode?: string;
  isFirstTimeUser?: boolean;
  useTrial29?: boolean;
}): EffectiveCheckoutPricing {
  const basePricing = getPlanChargeAmount(params.planId, params.billingCycle, params.countryCode);
  const useTrial29 = Boolean(params.useTrial29);

  if (useTrial29) {
    const trialAmount = getTrial29ChargeAmount(params.countryCode);
    return {
      country: basePricing.country,
      regularAmount: basePricing.chargeTotal,
      chargeTotal: trialAmount,
      discountAmount: 0,
      appliedCouponCode: '',
      isTrial29: true,
      trialDays: TRIAL_29_DURATION_DAYS,
      renewalAmount: basePricing.chargeTotal,
      savingsAmount: basePricing.savingsAmount,
      discountPercent: basePricing.discountPercent,
      usdBase: TRIAL_29_USD_AMOUNT,
    };
  }

  const couponEval = evaluateCouponCode({
    code: params.couponCode,
    planId: params.planId,
    billingCycle: params.billingCycle,
    countryCode: params.countryCode,
    isFirstTimeUser: params.isFirstTimeUser !== false,
    useTrial29: false,
  });

  if (couponEval.applied) {
    return {
      country: basePricing.country,
      regularAmount: basePricing.chargeTotal,
      chargeTotal: couponEval.finalAmount,
      discountAmount: couponEval.discountAmount,
      appliedCouponCode: couponEval.normalizedCode,
      isTrial29: false,
      trialDays: 0,
      renewalAmount: basePricing.chargeTotal,
      savingsAmount: basePricing.savingsAmount + couponEval.discountAmount,
      discountPercent: Math.round((couponEval.discountAmount / Math.max(1, basePricing.chargeTotal)) * 100),
      usdBase: basePricing.usdBase,
    };
  }

  return {
    country: basePricing.country,
    regularAmount: basePricing.chargeTotal,
    chargeTotal: basePricing.chargeTotal,
    discountAmount: 0,
    appliedCouponCode: '',
    couponError: couponEval.valid ? undefined : couponEval.error,
    isTrial29: false,
    trialDays: 0,
    renewalAmount: basePricing.chargeTotal,
    savingsAmount: basePricing.savingsAmount,
    discountPercent: basePricing.discountPercent,
    usdBase: basePricing.usdBase,
  };
}

export const DEVELOPER_REG_FEE_INR = 49;
export const DEVELOPER_REG_FEE_USD = 0.99;

export interface DeveloperRegistrationPricing {
  country: CountryCurrencyConfig;
  currency: string;
  amount: number;
  formattedAmount: string;
  baseRuleLabel: string;
  baseCurrency: 'INR' | 'USD';
  baseAmount: number;
  conversionNote: string;
  stripeMinorAmount: number;
}

export function getDeveloperRegistrationPricing(countryCode?: string): DeveloperRegistrationPricing {
  const country = getCountryConfig(countryCode);
  if (country.countryCode === 'IN') {
    return {
      country,
      currency: 'INR',
      amount: DEVELOPER_REG_FEE_INR,
      formattedAmount: '₹49',
      baseRuleLabel: '₹49 INR one-time (India)',
      baseCurrency: 'INR',
      baseAmount: DEVELOPER_REG_FEE_INR,
      conversionNote: 'Configured flat India base rate: ₹49 INR one-time. No recurring developer registration fee.',
      stripeMinorAmount: toStripeMinorUnits(DEVELOPER_REG_FEE_INR, country),
    };
  }

  const converted =
    country.currency === 'USD'
      ? DEVELOPER_REG_FEE_USD
      : roundForCountry(convertUsdAmount(DEVELOPER_REG_FEE_USD, country), country);

  return {
    country,
    currency: country.currency,
    amount: converted,
    formattedAmount: formatCurrencyAmount(converted, country.countryCode),
    baseRuleLabel: '$0.99 USD one-time (International)',
    baseCurrency: 'USD',
    baseAmount: DEVELOPER_REG_FEE_USD,
    conversionNote:
      country.currency === 'USD'
        ? 'Configured International base rate: $0.99 USD one-time. Zero recurring developer registration fee.'
        : `Local estimate from $0.99 USD base rate (1 USD ≈ ${country.rateFromUsd} ${country.currency}). Billed one-time with zero recurring fee.`,
    stripeMinorAmount: toStripeMinorUnits(converted, country),
  };
}

