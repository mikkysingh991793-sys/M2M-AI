import crypto from 'node:crypto';
import {
  COUNTRY_CURRENCIES,
  PAYMENT_METHODS,
  PLAN_USD_CATALOG,
  formatCurrencyAmount,
  getPaymentMethodDefinition,
  getPlanChargeAmount,
  toStripeMinorUnits,
  type BillingCycleId,
  type PaymentMethodId,
} from '../../shared/paymentsCatalog.ts';

function getReceiverConfigForMethod(methodId: PaymentMethodId): string | null {
  switch (methodId) {
    case 'paypal':
      return process.env.PAYPAL_ME_LINK?.trim() || null;
    case 'wise':
      return process.env.WISE_PAYMENT_LINK?.trim() || null;
    case 'payoneer':
      return process.env.PAYONEER_RECIPIENT?.trim() || null;
    case 'upi':
    case 'phonepe':
    case 'gpay':
      return process.env.UPI_ID?.trim() || null;
    case 'amazon_pay':
      return process.env.AMAZON_PAY_MERCHANT_ID?.trim() || null;
    case 'bank_transfer':
      return process.env.BANK_TRANSFER_DETAILS?.trim() || null;
    case 'stripe_card':
      return process.env.STRIPE_SECRET_KEY ? 'stripe_checkout' : null;
  }
}

export function getPaymentGatewayStatus() {
  const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY);
  const webhookConfigured = Boolean(process.env.STRIPE_WEBHOOK_SECRET);

  const methodStatuses = PAYMENT_METHODS.map((method) => {
    const receiverHandle = getReceiverConfigForMethod(method.id);
    const isStripe = method.id === 'stripe_card';
    return {
      ...method,
      configured: isStripe ? stripeConfigured : Boolean(receiverHandle),
      receiverHandle: isStripe ? null : receiverHandle,
    };
  });

  return {
    stripeConfigured,
    webhookConfigured,
    currency: 'INR',
    defaultCountryCode: 'IN',
    countries: COUNTRY_CURRENCIES,
    methods: methodStatuses,
    plans: Object.values(PLAN_USD_CATALOG).map((plan) => ({
      ...plan,
      inrMonthly: getPlanChargeAmount(plan.planId, 'monthly', 'IN').chargeTotal,
      inrAnnualTotal: getPlanChargeAmount(plan.planId, 'annual', 'IN').chargeTotal,
    })),
  };
}

export function computeNextBillingDate(billingCycle: BillingCycleId): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + (billingCycle === 'annual' ? 365 : 30));
  return d.toISOString().slice(0, 10);
}

export async function createCheckoutSession(params: {
  uid: string;
  email: string;
  planId: 'pro' | 'enterprise';
  billingCycle: BillingCycleId;
  countryCode: string;
  paymentMethod: PaymentMethodId;
  paymentReceivedConfirmed: boolean;
  paymentReference: string;
  autopayEnabled?: boolean;
  autopayMandateRef?: string;
  appUrl: string;
}) {
  const plan = PLAN_USD_CATALOG[params.planId];
  const { country, chargeTotal, usdBase, savingsAmount, discountPercent } = getPlanChargeAmount(
    params.planId,
    params.billingCycle,
    params.countryCode
  );
  const formattedAmount = formatCurrencyAmount(chargeTotal, country.countryCode);
  const methodDef = getPaymentMethodDefinition(params.paymentMethod);
  const autopayEnabled = params.autopayEnabled !== false;
  const autopayStatus = autopayEnabled ? ('active' as const) : ('manual' as const);
  const nextBillingDate = computeNextBillingDate(params.billingCycle);
  const autopayMandateRef =
    params.autopayMandateRef?.trim() ||
    (autopayEnabled
      ? `${params.paymentMethod.toUpperCase()}-AUTOPAY-${params.planId.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`
      : '');

  if (params.paymentMethod === 'stripe_card') {
    const stripeKey = process.env.STRIPE_SECRET_KEY;

    if (!stripeKey) {
      if (params.paymentReceivedConfirmed && params.paymentReference.length >= 3) {
        return {
          mode: 'payment_submitted' as const,
          checkoutUrl: null,
          upiUri: null,
          receiverHandle: null,
          planId: params.planId,
          billingCycle: params.billingCycle,
          countryCode: country.countryCode,
          currency: country.currency,
          amount: chargeTotal,
          formattedAmount,
          savingsAmount,
          discountPercent,
          amountUsd: usdBase,
          paymentMethod: params.paymentMethod,
          paymentReference: params.paymentReference,
          autopayEnabled,
          autopayStatus,
          autopayMandateRef,
          nextBillingDate,
          message: `Card payment reference (${params.paymentReference}) recorded for ${formattedAmount} ${country.currency}.${
            autopayEnabled ? ' Autopay auto-renewal starts once confirmed.' : ''
          }`,
        };
      }

      return {
        mode: 'pending_configuration' as const,
        checkoutUrl: null,
        upiUri: null,
        receiverHandle: null,
        planId: params.planId,
        billingCycle: params.billingCycle,
        countryCode: country.countryCode,
        currency: country.currency,
        amount: chargeTotal,
        formattedAmount,
        savingsAmount,
        discountPercent,
        amountUsd: usdBase,
        paymentMethod: params.paymentMethod,
        paymentReference: params.paymentReference,
        autopayEnabled,
        autopayStatus,
        autopayMandateRef,
        nextBillingDate,
        message: `Card checkout is not enabled in server configuration yet. Select UPI, PhonePe, Google Pay, PayPal, Wise, Payoneer, or Amazon Pay to pay directly and activate your ${plan.name} plan.`,
      };
    }

    const minorAmount = toStripeMinorUnits(chargeTotal, country);
    const form = new URLSearchParams();
    form.set('mode', 'subscription');
    form.set('customer_email', params.email);
    form.set('client_reference_id', params.uid);
    form.set(
      'success_url',
      `${params.appUrl}/?checkout=success&plan=${params.planId}&cycle=${params.billingCycle}&session_id={CHECKOUT_SESSION_ID}`
    );
    form.set('cancel_url', `${params.appUrl}/?checkout=canceled`);
    form.set('line_items[0][quantity]', '1');
    form.set('line_items[0][price_data][currency]', country.currency.toLowerCase());
    form.set('line_items[0][price_data][unit_amount]', String(minorAmount));
    form.set(
      'line_items[0][price_data][recurring][interval]',
      params.billingCycle === 'annual' ? 'year' : 'month'
    );
    form.set('line_items[0][price_data][product_data][name]', `M2M AI — ${plan.name}`);
    form.set('metadata[uid]', params.uid);
    form.set('metadata[planId]', params.planId);
    form.set('metadata[billingCycle]', params.billingCycle);
    form.set('metadata[countryCode]', country.countryCode);
    form.set('metadata[currency]', country.currency);
    form.set('metadata[paymentMethod]', params.paymentMethod);
    form.set('metadata[autopayEnabled]', autopayEnabled ? 'true' : 'false');

    const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    const payload = (await response.json()) as { url?: string; error?: { message?: string } };
    if (!response.ok || !payload.url) {
      throw new Error(payload.error?.message || 'Unable to create Stripe checkout session.');
    }

    return {
      mode: 'live' as const,
      checkoutUrl: payload.url,
      upiUri: null,
      receiverHandle: null,
      planId: params.planId,
      billingCycle: params.billingCycle,
      countryCode: country.countryCode,
      currency: country.currency,
      amount: chargeTotal,
      formattedAmount,
      savingsAmount,
      discountPercent,
      amountUsd: usdBase,
      paymentMethod: params.paymentMethod,
      paymentReference: params.paymentReference,
      autopayEnabled: true,
      autopayStatus: 'active' as const,
      autopayMandateRef,
      nextBillingDate,
      message: 'Recurring Autopay Stripe Checkout session created.',
    };
  }

  // Regional & Global Transfer Methods (PayPal, Wise, Payoneer, UPI, PhonePe, GPay, Amazon Pay, Bank)
  const receiverHandle = getReceiverConfigForMethod(params.paymentMethod);
  let upiUri: string | null = null;
  if (methodDef.upiCompatible && receiverHandle) {
    const inrPricing = getPlanChargeAmount(params.planId, params.billingCycle, 'IN');
    upiUri = `upi://pay?pa=${encodeURIComponent(receiverHandle)}&pn=${encodeURIComponent(
      'M2M AI'
    )}&am=${inrPricing.chargeTotal}&cu=INR&tn=${encodeURIComponent(
      `M2M ${plan.name} ${params.billingCycle}${autopayEnabled ? ' Autopay' : ''}`
    )}`;
  }

  if (params.paymentReceivedConfirmed && params.paymentReference.length >= 3) {
    return {
      mode: 'payment_submitted' as const,
      checkoutUrl: null,
      upiUri,
      receiverHandle,
      planId: params.planId,
      billingCycle: params.billingCycle,
      countryCode: country.countryCode,
      currency: country.currency,
      amount: chargeTotal,
      formattedAmount,
      savingsAmount,
      discountPercent,
      amountUsd: usdBase,
      paymentMethod: params.paymentMethod,
      paymentReference: params.paymentReference,
      autopayEnabled,
      autopayStatus,
      autopayMandateRef,
      nextBillingDate,
      message: `${methodDef.name} payment confirmation (${params.paymentReference}) submitted for ${formattedAmount} ${country.currency}.${
        autopayEnabled ? ` Autopay mandate starts automatically (next billing ${nextBillingDate}).` : ''
      }`,
    };
  }

  return {
    mode: 'awaiting_transfer' as const,
    checkoutUrl: null,
    upiUri,
    receiverHandle,
    planId: params.planId,
    billingCycle: params.billingCycle,
    countryCode: country.countryCode,
    currency: country.currency,
    amount: chargeTotal,
    formattedAmount,
    savingsAmount,
    discountPercent,
    amountUsd: usdBase,
    paymentMethod: params.paymentMethod,
    paymentReference: params.paymentReference,
    autopayEnabled,
    autopayStatus,
    autopayMandateRef,
    nextBillingDate,
    message: receiverHandle
      ? `Send ${formattedAmount} ${country.currency} via ${methodDef.name} to ${receiverHandle}, then enter your transaction reference ID to activate your ${plan.name} plan.`
      : `Send ${formattedAmount} ${country.currency} via ${methodDef.name} using the merchant details shown on screen, then enter your transaction reference ID.`,
  };
}

export async function verifyStripeCheckoutSession(sessionId: string, uid: string) {
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  if (!stripeKey) {
    throw new Error('Stripe is not configured on this server.');
  }

  const response = await fetch(
    `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
      },
    }
  );

  const payload = (await response.json()) as {
    id?: string;
    payment_status?: string;
    status?: string;
    client_reference_id?: string | null;
    amount_total?: number | null;
    currency?: string | null;
    metadata?: Record<string, string>;
    error?: { message?: string };
  };

  if (!response.ok || !payload.id) {
    throw new Error(payload.error?.message || 'Unable to verify Stripe payment session.');
  }

  const ownerUid = payload.metadata?.uid || payload.client_reference_id;
  if (!ownerUid || ownerUid !== uid) {
    throw new Error('This checkout session does not belong to your account.');
  }

  if (payload.payment_status !== 'paid' && payload.status !== 'complete') {
    return {
      paid: false,
      planId: (payload.metadata?.planId as 'pro' | 'enterprise') || 'pro',
      billingCycle: (payload.metadata?.billingCycle as BillingCycleId) || 'monthly',
      countryCode: payload.metadata?.countryCode || 'US',
      currency: (payload.metadata?.currency || payload.currency || 'USD').toUpperCase(),
      paymentReference: payload.id,
    };
  }

  const countryCode = payload.metadata?.countryCode || 'US';
  const currency = (payload.metadata?.currency || payload.currency || 'USD').toUpperCase();
  const country = COUNTRY_CURRENCIES.find((c) => c.countryCode === countryCode) || COUNTRY_CURRENCIES[0];
  const minor = typeof payload.amount_total === 'number' ? payload.amount_total : 0;
  const amount = country.zeroDecimalStripe ? minor : Math.round((minor / 100) * 100) / 100;

  return {
    paid: true,
    planId: (payload.metadata?.planId as 'pro' | 'enterprise') || 'pro',
    billingCycle: (payload.metadata?.billingCycle as BillingCycleId) || 'monthly',
    countryCode,
    currency,
    amount,
    paymentReference: payload.id,
  };
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined
): boolean {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !signatureHeader) {
    return false;
  }
  const elements = signatureHeader.split(',');
  const timestampPart = elements.find((part) => part.startsWith('t='));
  const signaturePart = elements.find((part) => part.startsWith('v1='));
  if (!timestampPart || !signaturePart) {
    return false;
  }
  const timestamp = timestampPart.slice(2);
  const expectedSig = signaturePart.slice(3);
  const signedPayload = `${timestamp}.${rawBody}`;
  const computed = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');

  const computedBuf = Buffer.from(computed, 'hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');
  if (computedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(computedBuf, expectedBuf);
}
