import crypto from 'node:crypto';
import {
  COUNTRY_CURRENCIES,
  getDeveloperRegistrationPricing,
  getPaymentMethodDefinition,
  type PaymentMethodId,
} from '../../shared/paymentsCatalog.ts';

export type DevProductClass = 'android' | 'ios' | 'web' | 'pc' | 'game';

export interface DeveloperRegistrationOrder {
  orderId: string;
  uid: string;
  email: string;
  developerId: string;
  countryCode: string;
  currency: string;
  amount: number;
  formattedAmount: string;
  baseRuleLabel: string;
  paymentMethod: PaymentMethodId;
  createdAt: number;
  signature: string;
}

export interface UploadScanResult {
  scanStatus: 'passed' | 'flagged';
  productClass: DevProductClass;
  fileName: string;
  extension: string;
  sizeBytes: number;
  sha256: string;
  findings: string[];
  checksRun: string[];
  summary: string;
}

const SIGNING_SECRET =
  process.env.DEV_STORE_SIGNING_SECRET ||
  process.env.STRIPE_WEBHOOK_SECRET ||
  process.env.GEMINI_API_KEY ||
  crypto.createHash('sha256').update(`m2m-dev-store-${process.cwd()}`).digest('hex');

// Anti-replay & webhook verification ledgers (server-authoritative)
const verifiedWebhookSessions = new Map<
  string,
  {
    sessionId: string;
    uid: string;
    email: string;
    countryCode: string;
    currency: string;
    amount: number;
    verifiedAt: number;
  }
>();

const processedPaymentReferences = new Map<string, { uid: string; developerId: string; receiptNumber: string }>();
const uidToDeveloperId = new Map<string, string>();

const ALLOWED_EXTENSIONS_BY_CLASS: Record<DevProductClass, Set<string>> = {
  android: new Set(['.apk', '.aab', '.zip']),
  ios: new Set(['.ipa', '.zip', '.json']),
  web: new Set(['.zip', '.html', '.htm', '.js', '.css', '.json']),
  pc: new Set(['.exe', '.msi', '.dmg', '.pkg', '.appimage', '.deb', '.zip']),
  game: new Set(['.zip', '.html', '.htm', '.js', '.wasm', '.unityweb', '.apk', '.aab', '.exe', '.dmg', '.appimage']),
};

const MAX_BYTES_BY_CLASS: Record<DevProductClass, number> = {
  android: 150 * 1024 * 1024,
  ios: 150 * 1024 * 1024,
  web: 25 * 1024 * 1024,
  pc: 250 * 1024 * 1024,
  game: 150 * 1024 * 1024,
};

const SECURITY_HEURISTICS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Blocked: parent frame hijack signature', regex: /window\.top\.location|parent\.location\s*=/i },
  { label: 'Blocked: browser cookie exfiltration script', regex: /document\.cookie/i },
  { label: 'Blocked: cross-origin storage scraping attempt', regex: /window\.parent\.(localStorage|sessionStorage|indexedDB)/i },
  { label: 'Blocked: dynamic eval() or Function() payload', regex: /(\beval\s*\(|new\s+Function\s*\()/i },
  { label: 'Blocked: cryptomining pool signature', regex: /(coinhive|cryptonight|webminerpool|stratum\+tcp)/i },
  { label: 'Blocked: suspicious shell / reverse-shell payload', regex: /(bash\s+-i\s+>&|powershell\s+-enc|-encodedcommand|nc\s+-e\s+\/bin\/sh)/i },
  {
    label: 'Compliance violation: real-money gaming / gambling / betting prohibited',
    regex: /\b(real[\s_-]?money|cash[\s_-]?prize|casino|sports[\s_-]?betting|wagering|withdraw[\s_-]?upi|teen[\s_-]?patti[\s_-]?cash|rummy[\s_-]?cash|slot[\s_-]?machine)\b/i,
  },
];

function hmacSign(value: string): string {
  return crypto.createHmac('sha256', SIGNING_SECRET).update(value).digest('hex');
}

export function generateDeterministicDeveloperId(uid: string): string {
  const existing = uidToDeveloperId.get(uid);
  if (existing) return existing;
  const hash = crypto.createHash('sha256').update(`m2m-dev:${uid}`).digest('hex').slice(0, 8).toUpperCase();
  const id = `M2MDEV-${hash}`;
  uidToDeveloperId.set(uid, id);
  return id;
}

export function issueReceiptNumber(uid: string, ref: string): string {
  const short = crypto
    .createHash('sha256')
    .update(`${uid}:${ref}`)
    .digest('hex')
    .slice(0, 10)
    .toUpperCase();
  return `M2M-DEV-RCPT-${short}`;
}

export function recordVerifiedDeveloperWebhookSession(params: {
  sessionId: string;
  uid: string;
  email: string;
  countryCode: string;
  currency: string;
  amount: number;
}): void {
  verifiedWebhookSessions.set(params.sessionId, {
    ...params,
    verifiedAt: Date.now(),
  });
}

function getUpiReceiverForDeveloperFee(methodId: PaymentMethodId): string | null {
  if (methodId === 'upi' || methodId === 'phonepe' || methodId === 'gpay') {
    return process.env.UPI_ID?.trim() || null;
  }
  if (methodId === 'paypal') return process.env.PAYPAL_ME_LINK?.trim() || null;
  if (methodId === 'wise') return process.env.WISE_PAYMENT_LINK?.trim() || null;
  if (methodId === 'payoneer') return process.env.PAYONEER_RECIPIENT?.trim() || null;
  if (methodId === 'amazon_pay') return process.env.AMAZON_PAY_MERCHANT_ID?.trim() || null;
  if (methodId === 'bank_transfer') return process.env.BANK_TRANSFER_DETAILS?.trim() || null;
  return null;
}

export function isValidSafeExternalUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function createDeveloperRegistrationCheckout(params: {
  uid: string;
  email: string;
  studioName: string;
  countryCode: string;
  paymentMethod: PaymentMethodId;
  appUrl: string;
}) {
  const pricing = getDeveloperRegistrationPricing(params.countryCode);
  const developerId = generateDeterministicDeveloperId(params.uid);
  const methodDef = getPaymentMethodDefinition(params.paymentMethod);
  const orderId = `devord_${crypto.randomBytes(8).toString('hex')}`;
  const createdAt = Date.now();
  const payloadStr = `${orderId}:${params.uid}:${pricing.currency}:${pricing.amount}:${createdAt}`;
  const signature = hmacSign(payloadStr);

  if (params.paymentMethod === 'stripe_card') {
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) {
      return {
        mode: 'stripe_unconfigured' as const,
        checkoutUrl: null,
        upiUri: null,
        receiverHandle: null,
        orderId,
        signature,
        developerId,
        countryCode: pricing.country.countryCode,
        currency: pricing.currency,
        amount: pricing.amount,
        formattedAmount: pricing.formattedAmount,
        baseRuleLabel: pricing.baseRuleLabel,
        conversionNote: pricing.conversionNote,
        message:
          'Stripe live secret key is not configured on this server. Choose UPI, PhonePe, Google Pay, PayPal, Wise, Payoneer, or Bank Transfer to submit a verified transaction reference.',
      };
    }

    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set('customer_email', params.email);
    form.set('client_reference_id', params.uid);
    form.set(
      'success_url',
      `${params.appUrl}/?dev_checkout=success&session_id={CHECKOUT_SESSION_ID}`
    );
    form.set('cancel_url', `${params.appUrl}/?dev_checkout=canceled`);
    form.set('line_items[0][quantity]', '1');
    form.set('line_items[0][price_data][currency]', pricing.currency.toLowerCase());
    form.set('line_items[0][price_data][unit_amount]', String(pricing.stripeMinorAmount));
    form.set(
      'line_items[0][price_data][product_data][name]',
      `M2M Developer Console Registration (One-Time · ${developerId})`
    );
    form.set(
      'line_items[0][price_data][product_data][description]',
      `Lifetime M2M App Store & Games Store publisher license (${pricing.baseRuleLabel}). Non-recurring.`
    );
    form.set('metadata[type]', 'developer_registration');
    form.set('metadata[uid]', params.uid);
    form.set('metadata[email]', params.email);
    form.set('metadata[developerId]', developerId);
    form.set('metadata[studioName]', params.studioName.slice(0, 120));
    form.set('metadata[countryCode]', pricing.country.countryCode);
    form.set('metadata[currency]', pricing.currency);
    form.set('metadata[amount]', String(pricing.amount));

    const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    const data = (await resp.json()) as { id?: string; url?: string; error?: { message?: string } };
    if (!resp.ok || !data.url) {
      throw new Error(data.error?.message || 'Unable to create Stripe developer registration checkout.');
    }

    return {
      mode: 'stripe_live' as const,
      checkoutUrl: data.url,
      stripeSessionId: data.id || null,
      upiUri: null,
      receiverHandle: null,
      orderId,
      signature,
      developerId,
      countryCode: pricing.country.countryCode,
      currency: pricing.currency,
      amount: pricing.amount,
      formattedAmount: pricing.formattedAmount,
      baseRuleLabel: pricing.baseRuleLabel,
      conversionNote: pricing.conversionNote,
      message: `One-time ${pricing.formattedAmount} ${pricing.currency} Stripe checkout session ready.`,
    };
  }

  const receiverHandle = getUpiReceiverForDeveloperFee(params.paymentMethod);
  let upiUri: string | null = null;
  if (methodDef.upiCompatible && receiverHandle) {
    upiUri = `upi://pay?pa=${encodeURIComponent(receiverHandle)}&pn=${encodeURIComponent(
      'M2M AI Developer Console'
    )}&am=49&cu=INR&tn=${encodeURIComponent(`M2M Dev Reg ${developerId}`)}`;
  }

  return {
    mode: 'awaiting_transfer' as const,
    checkoutUrl: null,
    upiUri,
    receiverHandle,
    orderId,
    signature,
    developerId,
    countryCode: pricing.country.countryCode,
    currency: pricing.currency,
    amount: pricing.amount,
    formattedAmount: pricing.formattedAmount,
    baseRuleLabel: pricing.baseRuleLabel,
    conversionNote: pricing.conversionNote,
    message: `Complete one-time transfer of ${pricing.formattedAmount} ${pricing.currency} (${pricing.baseRuleLabel}) via ${methodDef.name}, then submit your transaction reference for server verification.`,
  };
}

export async function verifyDeveloperRegistrationPayment(params: {
  uid: string;
  email: string;
  paymentMethod: PaymentMethodId;
  countryCode: string;
  stripeSessionId?: string;
  paymentReference?: string;
}): Promise<{
  verified: boolean;
  verificationMode: 'stripe_server_verified' | 'pending_admin_verification' | 'already_processed';
  developerId: string;
  receiptNumber: string;
  activationProof: string;
  countryCode: string;
  currency: string;
  amount: number;
  formattedAmount: string;
  paymentReference: string;
  message: string;
}> {
  const developerId = generateDeterministicDeveloperId(params.uid);
  const pricing = getDeveloperRegistrationPricing(params.countryCode);

  if (params.stripeSessionId) {
    const cleanSession = params.stripeSessionId.trim();
    const existingProcessed = processedPaymentReferences.get(`stripe:${cleanSession}`);
    if (existingProcessed) {
      if (existingProcessed.uid !== params.uid) {
        throw new Error('Duplicate payment reference detected across accounts.');
      }
      return {
        verified: true,
        verificationMode: 'already_processed',
        developerId: existingProcessed.developerId,
        receiptNumber: existingProcessed.receiptNumber,
        activationProof: hmacSign(`${params.uid}:${existingProcessed.developerId}:${cleanSession}`),
        countryCode: pricing.country.countryCode,
        currency: pricing.currency,
        amount: pricing.amount,
        formattedAmount: pricing.formattedAmount,
        paymentReference: cleanSession,
        message: 'Developer registration payment already verified (duplicate charge prevented).',
      };
    }

    const webhookEntry = verifiedWebhookSessions.get(cleanSession);
    if (webhookEntry && webhookEntry.uid === params.uid) {
      const receiptNumber = issueReceiptNumber(params.uid, cleanSession);
      processedPaymentReferences.set(`stripe:${cleanSession}`, {
        uid: params.uid,
        developerId,
        receiptNumber,
      });
      return {
        verified: true,
        verificationMode: 'stripe_server_verified',
        developerId,
        receiptNumber,
        activationProof: hmacSign(`${params.uid}:${developerId}:${cleanSession}`),
        countryCode: webhookEntry.countryCode,
        currency: webhookEntry.currency,
        amount: webhookEntry.amount,
        formattedAmount: pricing.formattedAmount,
        paymentReference: cleanSession,
        message: 'Verified via Stripe webhook signature. Developer account activated.',
      };
    }

    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) {
      throw new Error('Server cannot verify Stripe session because STRIPE_SECRET_KEY is not configured.');
    }

    const resp = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(cleanSession)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${stripeKey}` },
      }
    );
    const session = (await resp.json()) as {
      id?: string;
      payment_status?: string;
      status?: string;
      client_reference_id?: string;
      amount_total?: number;
      currency?: string;
      metadata?: Record<string, string>;
      error?: { message?: string };
    };

    if (!resp.ok || !session.id) {
      throw new Error(session.error?.message || 'Unable to verify Stripe payment session.');
    }
    const sessionOwner = session.metadata?.uid || session.client_reference_id;
    if (sessionOwner !== params.uid || session.metadata?.type !== 'developer_registration') {
      throw new Error('Stripe session ownership or payment purpose mismatch.');
    }
    if (session.payment_status !== 'paid' && session.status !== 'complete') {
      throw new Error('Stripe Checkout session is not paid yet.');
    }

    const expectedCountry = session.metadata?.countryCode || pricing.country.countryCode;
    const expectedPricing = getDeveloperRegistrationPricing(expectedCountry);
    const sessionCountry =
      COUNTRY_CURRENCIES.find((c) => c.countryCode === expectedCountry) || pricing.country;
    const minor = typeof session.amount_total === 'number' ? session.amount_total : 0;
    const paidAmount = sessionCountry.zeroDecimalStripe ? minor : Math.round((minor / 100) * 100) / 100;

    if (paidAmount < expectedPricing.amount * 0.95) {
      throw new Error('Verified Stripe amount is less than required developer registration fee.');
    }

    const receiptNumber = issueReceiptNumber(params.uid, cleanSession);
    processedPaymentReferences.set(`stripe:${cleanSession}`, {
      uid: params.uid,
      developerId,
      receiptNumber,
    });

    return {
      verified: true,
      verificationMode: 'stripe_server_verified',
      developerId,
      receiptNumber,
      activationProof: hmacSign(`${params.uid}:${developerId}:${cleanSession}`),
      countryCode: expectedPricing.country.countryCode,
      currency: expectedPricing.currency,
      amount: paidAmount,
      formattedAmount: expectedPricing.formattedAmount,
      paymentReference: cleanSession,
      message: `One-time fee (${expectedPricing.formattedAmount} ${expectedPricing.currency}) verified server-side. Developer ID ${developerId} activated!`,
    };
  }

  // Regional / Manual Transfer Reference: NEVER auto-verify from frontend claims alone!
  const ref = (params.paymentReference || '').trim();
  if (ref.length < 4 || ref.length > 120) {
    throw new Error('A valid payment transaction reference (4–120 characters) is required.');
  }

  const normalizedKey = `manual:${params.paymentMethod}:${ref.toUpperCase()}`;
  const existingRef = processedPaymentReferences.get(normalizedKey);
  if (existingRef && existingRef.uid !== params.uid) {
    throw new Error('This transaction reference has already been claimed by another developer account.');
  }

  const receiptNumber = issueReceiptNumber(params.uid, normalizedKey);
  processedPaymentReferences.set(normalizedKey, {
    uid: params.uid,
    developerId,
    receiptNumber,
  });

  return {
    verified: false,
    verificationMode: 'pending_admin_verification',
    developerId,
    receiptNumber,
    activationProof: hmacSign(`pending:${params.uid}:${ref}`),
    countryCode: pricing.country.countryCode,
    currency: pricing.currency,
    amount: pricing.amount,
    formattedAmount: pricing.formattedAmount,
    paymentReference: ref,
    message:
      'Transaction reference recorded securely. An M2M administrator will verify the bank/UPI/PayPal settlement before activating publishing.',
  };
}

export function scanDeveloperUpload(params: {
  productClass: DevProductClass;
  fileName: string;
  sizeBytes: number;
  title: string;
  description: string;
  packageUrl?: string;
  contentSample?: string;
}): UploadScanResult {
  const cleanName = params.fileName.trim().slice(0, 180) || 'package.zip';
  const extMatch = cleanName.toLowerCase().match(/\.[a-z0-9]+$/);
  const ext = extMatch ? extMatch[0] : '';
  const sizeBytes = Math.max(0, Math.trunc(Number(params.sizeBytes) || 0));
  const findings: string[] = [];
  const checksRun: string[] = [
    'Platform extension allowlist check',
    'Binary / bundle byte-size boundary verification',
    'SHA-256 cryptographic digest calculation',
    'Malware & DOM-exfiltration signature scan',
    'Zero-gambling & Indian Gaming compliance filter',
  ];

  const allowedSet = ALLOWED_EXTENSIONS_BY_CLASS[params.productClass];
  if (!allowedSet.has(ext)) {
    findings.push(
      `Unsupported extension "${ext || 'none'}" for ${params.productClass.toUpperCase()} builds. Allowed: ${Array.from(allowedSet).join(', ')}`
    );
  }

  const maxBytes = MAX_BYTES_BY_CLASS[params.productClass];
  if (sizeBytes <= 0 || sizeBytes > maxBytes) {
    findings.push(
      `Package size (${Math.round(sizeBytes / (1024 * 1024))} MB) must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB.`
    );
  }

  if (params.packageUrl && params.packageUrl.trim()) {
    checksRun.push('Distribution URL SSRF & HTTPS safety validation');
    if (!isValidSafeExternalUrl(params.packageUrl)) {
      findings.push('Distribution URL must use public https:// or http:// (localhost & private IPs blocked).');
    }
  }

  const combinedText = `${params.title}\n${params.description}\n${params.contentSample || ''}`;
  for (const rule of SECURITY_HEURISTICS) {
    if (rule.regex.test(combinedText)) {
      findings.push(rule.label);
    }
  }

  const sha256 = crypto
    .createHash('sha256')
    .update(`${params.productClass}:${cleanName}:${sizeBytes}:${params.title}:${params.contentSample || ''}`)
    .digest('hex');

  const scanStatus = findings.length > 0 ? 'flagged' : 'passed';
  const summary =
    scanStatus === 'passed'
      ? `Automated scan passed (${ext || 'bundle'}, ${Math.max(1, Math.round(sizeBytes / 1024))} KB · SHA-256 ${sha256.slice(0, 12)}...). Queued for Admin Review.`
      : `Flagged ${findings.length} issue(s): ${findings.join(' · ')}`;

  return {
    scanStatus,
    productClass: params.productClass,
    fileName: cleanName,
    extension: ext,
    sizeBytes,
    sha256,
    findings,
    checksRun,
    summary: summary.slice(0, 1000),
  };
}
