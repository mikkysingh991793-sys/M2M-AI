import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AI_CREDIT_PACKS,
  DEVELOPER_API_PLANS,
  PLAN_USD_CATALOG,
  type BillingCycleId,
} from '../../shared/paymentsCatalog.ts';
import { grantAiCredits, getAdminUsageAnalytics } from './quotaService.ts';

const LEDGER_PATH = path.resolve(process.cwd(), '.m2m-razorpay-ledger.json');
const ADMIN_EMAIL = 'mikkysingh991793@gmail.com';

export interface RazorpayOrderRecord {
  id: string; // Razorpay order_id or subscription_id
  kind: 'credit_pack' | 'subscription';
  uid: string;
  email: string;
  planId?: 'basic' | 'pro' | 'enterprise';
  billingCycle?: BillingCycleId;
  creditPackId?: string;
  credits?: number;
  amountInr: number;
  currency: 'INR';
  status: 'created' | 'active' | 'captured' | 'failed' | 'halted' | 'cancelled' | 'refunded';
  paymentId?: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaxInvoiceRecord {
  invoiceNumber: string;
  paymentId: string;
  orderOrSubscriptionId: string;
  uid: string;
  email: string;
  description: string;
  kind: 'credit_pack' | 'subscription' | 'renewal';
  subtotalInr: number;
  gstInr: number; // inclusive 18% GST breakdown
  totalInr: number;
  currency: 'INR';
  status: 'paid' | 'refunded';
  issuedAt: string;
  refundedAt?: string;
  refundId?: string;
}

interface RazorpayLedgerStore {
  orders: RazorpayOrderRecord[];
  invoices: TaxInvoiceRecord[];
  processedEventIds: string[];
  invoiceSeq: number;
}

let ledger: RazorpayLedgerStore = loadLedger();

function loadLedger(): RazorpayLedgerStore {
  try {
    if (!fs.existsSync(LEDGER_PATH)) {
      return { orders: [], invoices: [], processedEventIds: [], invoiceSeq: 1 };
    }
    const raw = fs.readFileSync(LEDGER_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<RazorpayLedgerStore>;
    return {
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
      processedEventIds: Array.isArray(parsed.processedEventIds) ? parsed.processedEventIds : [],
      invoiceSeq: typeof parsed.invoiceSeq === 'number' && parsed.invoiceSeq >= 1 ? parsed.invoiceSeq : 1,
    };
  } catch {
    return { orders: [], invoices: [], processedEventIds: [], invoiceSeq: 1 };
  }
}

function saveLedger(): void {
  try {
    const tmp = `${LEDGER_PATH}.tmp`;
    if (ledger.processedEventIds.length > 2000) {
      ledger.processedEventIds = ledger.processedEventIds.slice(-2000);
    }
    if (ledger.orders.length > 1000) {
      ledger.orders = ledger.orders.slice(-1000);
    }
    if (ledger.invoices.length > 1000) {
      ledger.invoices = ledger.invoices.slice(-1000);
    }
    fs.writeFileSync(tmp, JSON.stringify(ledger, null, 2), 'utf8');
    fs.renameSync(tmp, LEDGER_PATH);
  } catch (err) {
    console.warn('[razorpayService] Failed to persist ledger:', err instanceof Error ? err.message : err);
  }
}

function getRazorpayCredentials() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  const configured = Boolean(keyId && keySecret);
  const mode: 'test' | 'live' | 'unconfigured' = !configured
    ? 'unconfigured'
    : keyId.startsWith('rzp_live_')
      ? 'live'
      : 'test';
  return {
    keyId,
    keySecret,
    webhookSecret,
    configured,
    webhookConfigured: Boolean(webhookSecret),
    mode,
  };
}

function getRazorpayPlanIdFromEnv(planId: 'basic' | 'pro' | 'enterprise', cycle: BillingCycleId): string {
  const envMap: Record<string, string | undefined> = {
    'basic:monthly': process.env.RAZORPAY_PLAN_BASIC_MONTHLY,
    'basic:annual': process.env.RAZORPAY_PLAN_BASIC_ANNUAL,
    'pro:monthly': process.env.RAZORPAY_PLAN_PRO_MONTHLY,
    'pro:annual': process.env.RAZORPAY_PLAN_PRO_ANNUAL,
    'enterprise:monthly': process.env.RAZORPAY_PLAN_ULTIMATE_MONTHLY,
    'enterprise:annual': process.env.RAZORPAY_PLAN_ULTIMATE_ANNUAL,
  };
  return (envMap[`${planId}:${cycle}`] || '').trim();
}

function razorpayAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

function safeCompareHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function nextInvoiceNumber(): string {
  const year = new Date().getUTCFullYear();
  const seq = String(ledger.invoiceSeq).padStart(4, '0');
  ledger.invoiceSeq += 1;
  return `M2M-INV-${year}-${seq}`;
}

function recordInvoice(params: {
  paymentId: string;
  orderOrSubscriptionId: string;
  uid: string;
  email: string;
  description: string;
  kind: 'credit_pack' | 'subscription' | 'renewal';
  totalInr: number;
}): TaxInvoiceRecord {
  const existing = ledger.invoices.find((i) => i.paymentId === params.paymentId);
  if (existing) return existing;

  // Inclusive 18% GST calculation for Indian SaaS invoices
  const totalInr = Math.round(params.totalInr * 100) / 100;
  const subtotalInr = Math.round((totalInr / 1.18) * 100) / 100;
  const gstInr = Math.round((totalInr - subtotalInr) * 100) / 100;

  const inv: TaxInvoiceRecord = {
    invoiceNumber: nextInvoiceNumber(),
    paymentId: params.paymentId,
    orderOrSubscriptionId: params.orderOrSubscriptionId,
    uid: params.uid,
    email: params.email,
    description: params.description,
    kind: params.kind,
    subtotalInr,
    gstInr,
    totalInr,
    currency: 'INR',
    status: 'paid',
    issuedAt: new Date().toISOString(),
  };
  ledger.invoices.push(inv);
  saveLedger();
  return inv;
}

export function getRazorpayPublicConfig() {
  const creds = getRazorpayCredentials();
  return {
    configured: creds.configured,
    webhookConfigured: creds.webhookConfigured,
    mode: creds.mode,
    keyId: creds.configured ? creds.keyId : null,
    plans: (['basic', 'pro', 'enterprise'] as const).map((id) => {
      const p = PLAN_USD_CATALOG[id];
      const inr = p.regionalOverrides?.IN;
      return {
        planId: id,
        name: p.name,
        dailyLimit: p.dailyLimit,
        monthlyInr: inr?.monthly ?? Math.round(p.monthlyUsd * 84),
        annualInr: inr?.annualTotal ?? Math.round(p.annualTotalUsd * 84),
        monthlyUsd: p.monthlyUsd,
        annualUsd: p.annualTotalUsd,
        razorpayMonthlyPlanConfigured: Boolean(getRazorpayPlanIdFromEnv(id, 'monthly')),
        razorpayAnnualPlanConfigured: Boolean(getRazorpayPlanIdFromEnv(id, 'annual')),
      };
    }),
    creditPacks: AI_CREDIT_PACKS,
    developerPlans: DEVELOPER_API_PLANS,
  };
}

export async function createRazorpayCreditOrder(params: {
  uid: string;
  email: string;
  packId: string;
}) {
  const creds = getRazorpayCredentials();
  if (!creds.configured) {
    const err = new Error(
      'Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (use rzp_test_ keys for Test Mode) in Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  const pack = AI_CREDIT_PACKS.find((p) => p.id === params.packId);
  if (!pack) {
    const err = new Error('Selected AI credit pack was not found.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const amountPaise = Math.round(pack.priceInr * 100);
  const resp = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: razorpayAuthHeader(creds.keyId, creds.keySecret),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: `m2m_cr_${Date.now().toString(36)}`,
      notes: {
        uid: params.uid,
        email: params.email,
        kind: 'credit_pack',
        creditPackId: pack.id,
        credits: String(pack.credits),
      },
    }),
  });

  const data = (await resp.json()) as { id?: string; amount?: number; currency?: string; error?: { description?: string } };
  if (!resp.ok || !data.id) {
    const err = new Error(data.error?.description || 'Unable to create Razorpay order.') as Error & { statusCode?: number };
    err.statusCode = 502;
    throw err;
  }

  const now = new Date().toISOString();
  ledger.orders.push({
    id: data.id,
    kind: 'credit_pack',
    uid: params.uid,
    email: params.email,
    creditPackId: pack.id,
    credits: pack.credits,
    amountInr: pack.priceInr,
    currency: 'INR',
    status: 'created',
    createdAt: now,
    updatedAt: now,
  });
  saveLedger();

  return {
    orderId: data.id,
    amountPaise: data.amount ?? amountPaise,
    currency: 'INR' as const,
    keyId: creds.keyId,
    mode: creds.mode,
    pack,
  };
}

export async function createRazorpaySubscription(params: {
  uid: string;
  email: string;
  planId: 'basic' | 'pro' | 'enterprise';
  billingCycle: BillingCycleId;
}) {
  const creds = getRazorpayCredentials();
  if (!creds.configured) {
    const err = new Error(
      'Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (use rzp_test_ keys for Test Mode) in Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const planSpec = PLAN_USD_CATALOG[params.planId];
  const inrOverride = planSpec.regionalOverrides?.IN;
  const amountInr =
    params.billingCycle === 'annual'
      ? inrOverride?.annualTotal ?? Math.round(planSpec.annualTotalUsd * 84)
      : inrOverride?.monthly ?? Math.round(planSpec.monthlyUsd * 84);

  let rzpPlanId = getRazorpayPlanIdFromEnv(params.planId, params.billingCycle);
  if (!rzpPlanId) {
    // Dynamically create a matching Razorpay Plan if env override is not set
    const planResp = await fetch('https://api.razorpay.com/v1/plans', {
      method: 'POST',
      headers: {
        Authorization: razorpayAuthHeader(creds.keyId, creds.keySecret),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        period: params.billingCycle === 'annual' ? 'yearly' : 'monthly',
        interval: 1,
        item: {
          name: `${planSpec.name} (${params.billingCycle === 'annual' ? 'Yearly' : 'Monthly'})`,
          amount: Math.round(amountInr * 100),
          currency: 'INR',
          description: `${planSpec.dailyLimit.toLocaleString()} AI requests/day on M2M AI`,
        },
      }),
    });
    const planData = (await planResp.json()) as { id?: string; error?: { description?: string } };
    if (!planResp.ok || !planData.id) {
      const err = new Error(
        planData.error?.description ||
          'Unable to create Razorpay plan. You can also configure RAZORPAY_PLAN_* IDs in Settings > Secrets.'
      ) as Error & { statusCode?: number };
      err.statusCode = 502;
      throw err;
    }
    rzpPlanId = planData.id;
  }

  const subResp = await fetch('https://api.razorpay.com/v1/subscriptions', {
    method: 'POST',
    headers: {
      Authorization: razorpayAuthHeader(creds.keyId, creds.keySecret),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      plan_id: rzpPlanId,
      total_count: params.billingCycle === 'annual' ? 5 : 60,
      quantity: 1,
      customer_notify: 1,
      notes: {
        uid: params.uid,
        email: params.email,
        kind: 'subscription',
        planId: params.planId,
        billingCycle: params.billingCycle,
      },
    }),
  });

  const subData = (await subResp.json()) as { id?: string; short_url?: string; error?: { description?: string } };
  if (!subResp.ok || !subData.id) {
    const err = new Error(subData.error?.description || 'Unable to create Razorpay subscription.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 502;
    throw err;
  }

  const now = new Date().toISOString();
  ledger.orders.push({
    id: subData.id,
    kind: 'subscription',
    uid: params.uid,
    email: params.email,
    planId: params.planId,
    billingCycle: params.billingCycle,
    amountInr,
    currency: 'INR',
    status: 'created',
    createdAt: now,
    updatedAt: now,
  });
  saveLedger();

  return {
    subscriptionId: subData.id,
    shortUrl: subData.short_url || null,
    keyId: creds.keyId,
    mode: creds.mode,
    planId: params.planId,
    planName: planSpec.name,
    billingCycle: params.billingCycle,
    amountInr,
  };
}

export function verifyRazorpayCheckoutSignature(params: {
  uid: string;
  email: string;
  paymentId: string;
  orderId?: string;
  subscriptionId?: string;
  signature: string;
}) {
  const creds = getRazorpayCredentials();
  if (!creds.configured) {
    throw new Error('Razorpay is not configured on this server.');
  }

  const targetId = params.subscriptionId || params.orderId || '';
  if (!targetId || !params.paymentId || !params.signature) {
    throw new Error('Missing payment verification fields.');
  }

  const order = ledger.orders.find((o) => o.id === targetId);
  if (!order || order.uid !== params.uid) {
    throw new Error('Payment record does not belong to your account.');
  }

  const signedBody = params.subscriptionId
    ? `${params.paymentId}|${params.subscriptionId}`
    : `${params.orderId}|${params.paymentId}`;
  const computed = crypto.createHmac('sha256', creds.keySecret).update(signedBody).digest('hex');

  if (!safeCompareHex(computed, params.signature.trim())) {
    order.status = 'failed';
    order.failureReason = 'Invalid signature';
    order.updatedAt = new Date().toISOString();
    saveLedger();
    throw new Error('Razorpay signature verification failed.');
  }

  const now = new Date().toISOString();
  order.paymentId = params.paymentId;
  order.updatedAt = now;

  if (order.kind === 'credit_pack' && order.credits) {
    order.status = 'captured';
    grantAiCredits({
      uid: order.uid,
      email: order.email,
      credits: order.credits,
      reason: `Razorpay Credit Pack (${order.credits.toLocaleString()} credits)`,
      referenceId: params.paymentId,
    });
    const invoice = recordInvoice({
      paymentId: params.paymentId,
      orderOrSubscriptionId: order.id,
      uid: order.uid,
      email: order.email,
      description: `M2M AI Credit Pack — ${order.credits.toLocaleString()} credits`,
      kind: 'credit_pack',
      totalInr: order.amountInr,
    });
    saveLedger();
    return { verified: true, kind: 'credit_pack' as const, order, invoice };
  }

  order.status = 'active';
  const planName = order.planId ? PLAN_USD_CATALOG[order.planId].name : 'M2M Subscription';
  const invoice = recordInvoice({
    paymentId: params.paymentId,
    orderOrSubscriptionId: order.id,
    uid: order.uid,
    email: order.email,
    description: `${planName} (${order.billingCycle || 'monthly'})`,
    kind: 'subscription',
    totalInr: order.amountInr,
  });
  saveLedger();
  return { verified: true, kind: 'subscription' as const, order, invoice };
}

export function verifyRazorpayWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean {
  const secret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  if (!secret || !signatureHeader) return false;
  const computed = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeCompareHex(computed, signatureHeader.trim());
}

export function processRazorpayWebhookEvent(rawBody: string): { handled: boolean; eventType: string } {
  const payload = JSON.parse(rawBody) as {
    event?: string;
    account_id?: string;
    payload?: {
      payment?: { entity?: { id?: string; order_id?: string; amount?: number; error_description?: string; notes?: Record<string, string> } };
      subscription?: { entity?: { id?: string; notes?: Record<string, string> } };
      refund?: { entity?: { id?: string; payment_id?: string; amount?: number } };
    };
  };

  const eventType = payload.event || 'unknown';
  const payment = payload.payload?.payment?.entity;
  const subscription = payload.payload?.subscription?.entity;
  const refund = payload.payload?.refund?.entity;

  // Idempotency key prevents duplicate crediting/invoicing on retries
  const eventKey = `${eventType}:${payment?.id || refund?.id || subscription?.id || ''}:${payment?.order_id || ''}`;
  if (eventKey.length > 10 && ledger.processedEventIds.includes(eventKey)) {
    return { handled: false, eventType };
  }

  const now = new Date().toISOString();

  if (eventType === 'subscription.activated' || eventType === 'subscription.charged') {
    const subId = subscription?.id || '';
    const order = ledger.orders.find((o) => o.id === subId);
    if (order) {
      order.status = 'active';
      order.updatedAt = now;
      if (payment?.id) {
        order.paymentId = payment.id;
        const planName = order.planId ? PLAN_USD_CATALOG[order.planId].name : 'M2M Subscription';
        recordInvoice({
          paymentId: payment.id,
          orderOrSubscriptionId: order.id,
          uid: order.uid,
          email: order.email,
          description: `${planName} (${eventType === 'subscription.charged' ? 'Renewal' : 'Activation'})`,
          kind: eventType === 'subscription.charged' ? 'renewal' : 'subscription',
          totalInr: payment.amount ? payment.amount / 100 : order.amountInr,
        });
      }
    }
  } else if (eventType === 'subscription.pending' || eventType === 'subscription.halted') {
    const order = ledger.orders.find((o) => o.id === subscription?.id);
    if (order) {
      order.status = 'halted';
      order.failureReason = `Razorpay ${eventType}`;
      order.updatedAt = now;
    }
  } else if (eventType === 'subscription.cancelled') {
    const order = ledger.orders.find((o) => o.id === subscription?.id);
    if (order) {
      order.status = 'cancelled';
      order.updatedAt = now;
    }
  } else if (eventType === 'payment.failed') {
    const order = ledger.orders.find(
      (o) => o.id === payment?.order_id || (payment?.id && o.paymentId === payment.id)
    );
    if (order) {
      order.status = 'failed';
      order.failureReason = payment?.error_description || 'Payment failed';
      order.updatedAt = now;
    }
  } else if (eventType === 'payment.captured' && payment?.id && payment?.order_id) {
    const order = ledger.orders.find((o) => o.id === payment.order_id);
    if (order && order.kind === 'credit_pack' && order.credits && order.status !== 'captured') {
      order.status = 'captured';
      order.paymentId = payment.id;
      order.updatedAt = now;
      grantAiCredits({
        uid: order.uid,
        email: order.email,
        credits: order.credits,
        reason: `Razorpay Credit Pack (${order.credits.toLocaleString()} credits)`,
        referenceId: payment.id,
      });
      recordInvoice({
        paymentId: payment.id,
        orderOrSubscriptionId: order.id,
        uid: order.uid,
        email: order.email,
        description: `M2M AI Credit Pack — ${order.credits.toLocaleString()} credits`,
        kind: 'credit_pack',
        totalInr: payment.amount ? payment.amount / 100 : order.amountInr,
      });
    }
  } else if ((eventType === 'refund.processed' || eventType === 'refund.created') && refund?.payment_id) {
    const inv = ledger.invoices.find((i) => i.paymentId === refund.payment_id);
    if (inv) {
      inv.status = 'refunded';
      inv.refundedAt = now;
      inv.refundId = refund.id;
    }
    const order = ledger.orders.find((o) => o.paymentId === refund.payment_id);
    if (order) {
      order.status = 'refunded';
      order.updatedAt = now;
    }
  }

  ledger.processedEventIds.push(eventKey);
  saveLedger();
  return { handled: true, eventType };
}

export async function cancelRazorpaySubscription(params: {
  uid: string;
  email: string;
  subscriptionId: string;
}) {
  const creds = getRazorpayCredentials();
  const order = ledger.orders.find((o) => o.id === params.subscriptionId && o.kind === 'subscription');
  if (!order) {
    const err = new Error('Subscription not found.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }
  if (order.uid !== params.uid && params.email.toLowerCase() !== ADMIN_EMAIL) {
    const err = new Error('You do not have permission to cancel this subscription.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 403;
    throw err;
  }
  if (!creds.configured) {
    const err = new Error('Razorpay is not configured on this server.') as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const resp = await fetch(
    `https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(params.subscriptionId)}/cancel`,
    {
      method: 'POST',
      headers: {
        Authorization: razorpayAuthHeader(creds.keyId, creds.keySecret),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ cancel_at_cycle_end: 1 }),
    }
  );
  if (!resp.ok) {
    const data = (await resp.json().catch(() => ({}))) as { error?: { description?: string } };
    throw new Error(data.error?.description || 'Unable to cancel Razorpay subscription.');
  }

  order.status = 'cancelled';
  order.updatedAt = new Date().toISOString();
  saveLedger();
  return { ok: true, subscription: order };
}

export async function refundRazorpayPaymentAsAdmin(params: {
  adminEmail: string;
  paymentId: string;
  reason?: string;
}) {
  if (params.adminEmail.toLowerCase() !== ADMIN_EMAIL) {
    const err = new Error('Admin authorization required for refunds.') as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }
  const creds = getRazorpayCredentials();
  if (!creds.configured) {
    const err = new Error('Razorpay is not configured on this server.') as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const inv = ledger.invoices.find((i) => i.paymentId === params.paymentId);
  if (!inv) {
    const err = new Error('Invoice/payment record not found in ledger.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const resp = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.paymentId)}/refund`,
    {
      method: 'POST',
      headers: {
        Authorization: razorpayAuthHeader(creds.keyId, creds.keySecret),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        notes: { reason: params.reason || 'Admin initiated refund' },
      }),
    }
  );
  const data = (await resp.json().catch(() => ({}))) as { id?: string; error?: { description?: string } };
  if (!resp.ok) {
    throw new Error(data.error?.description || 'Razorpay refund failed.');
  }

  inv.status = 'refunded';
  inv.refundId = data.id;
  inv.refundedAt = new Date().toISOString();
  const order = ledger.orders.find((o) => o.paymentId === params.paymentId);
  if (order) {
    order.status = 'refunded';
    order.updatedAt = inv.refundedAt;
  }
  saveLedger();
  return { ok: true, invoice: inv };
}

export function getBillingHistoryForUser(uid: string) {
  return {
    orders: ledger.orders.filter((o) => o.uid === uid).slice().reverse(),
    invoices: ledger.invoices.filter((i) => i.uid === uid).slice().reverse(),
  };
}

export function getAdminRevenueAndQuotaAnalytics() {
  const paidInvoices = ledger.invoices.filter((i) => i.status === 'paid');
  const refundedInvoices = ledger.invoices.filter((i) => i.status === 'refunded');
  const totalRevenueInr = paidInvoices.reduce((s, i) => s + i.totalInr, 0);
  const totalRefundedInr = refundedInvoices.reduce((s, i) => s + i.totalInr, 0);
  const activeSubscriptions = ledger.orders.filter(
    (o) => o.kind === 'subscription' && o.status === 'active'
  );
  const failedPayments = ledger.orders.filter((o) => o.status === 'failed' || o.status === 'halted');
  const estimatedMrrInr = activeSubscriptions.reduce((sum, s) => {
    const monthlyEquivalent = s.billingCycle === 'annual' ? s.amountInr / 12 : s.amountInr;
    return sum + monthlyEquivalent;
  }, 0);

  return {
    revenue: {
      totalRevenueInr: Math.round(totalRevenueInr * 100) / 100,
      totalRefundedInr: Math.round(totalRefundedInr * 100) / 100,
      estimatedMrrInr: Math.round(estimatedMrrInr * 100) / 100,
      paidInvoiceCount: paidInvoices.length,
      refundedInvoiceCount: refundedInvoices.length,
      activeSubscriptionCount: activeSubscriptions.length,
      failedPaymentCount: failedPayments.length,
    },
    recentInvoices: ledger.invoices.slice(-30).reverse(),
    usage: getAdminUsageAnalytics(),
  };
}
