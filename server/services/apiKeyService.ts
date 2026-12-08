import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { PlanTierId } from '../../shared/paymentsCatalog.ts';

let cachedDerivedSecret: Buffer | null = null;
const LAST_RESORT_RANDOM = crypto.randomBytes(32);

function getSigningSecret(): string | Buffer {
  const configured = process.env.API_KEY_SIGNING_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (!cachedDerivedSecret) {
    const { projectId } = loadFirebaseConfig();
    const stableProjectId = projectId || process.env.FIREBASE_PROJECT_ID?.trim() || '';
    const stripeMaterial = process.env.STRIPE_SECRET_KEY?.trim();
    if (stripeMaterial) {
      cachedDerivedSecret = crypto
        .createHmac('sha256', `m2m-api-key-signing:${stableProjectId || 'default'}`)
        .update(stripeMaterial)
        .digest();
    } else if (stableProjectId) {
      cachedDerivedSecret = crypto
        .createHash('sha256')
        .update(`m2m-api-key-signing:${stableProjectId}`)
        .digest();
    } else {
      cachedDerivedSecret = LAST_RESORT_RANDOM;
    }
  }
  return cachedDerivedSecret;
}

interface FirebaseConfigLite {
  projectId: string;
  firestoreDatabaseId: string;
}

function loadFirebaseConfig(): FirebaseConfigLite {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    try {
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw) as {
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      return {
        projectId: parsed.projectId || process.env.FIREBASE_PROJECT_ID || '',
        firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
      };
    } catch {
      // Fallback below
    }
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    firestoreDatabaseId: '(default)',
  };
}

export interface ApiKeyPayload {
  v: 1;
  k: string; // keyId
  u: string; // uid
  p: PlanTierId; // plan
  l: number; // dailyLimit
  i: number; // issuedAt (epoch seconds)
}

export interface VerifiedApiKey {
  keyId: string;
  uid: string;
  plan: PlanTierId;
  dailyLimit: number;
  issuedAt: number;
}

const revokedKeyIds = new Set<string>();
const dailyKeyUsage = new Map<string, { date: string; count: number }>();

function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function toBase64Url(input: Buffer | string): string {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

function signPayload(payloadB64: string): string {
  const mac = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest();
  return toBase64Url(mac);
}

function extractFirestoreString(
  field: { stringValue?: string } | undefined
): string {
  return typeof field?.stringValue === 'string' ? field.stringValue : '';
}

function extractFirestoreInt(
  field: { integerValue?: string | number } | undefined
): number {
  if (typeof field?.integerValue === 'number') return field.integerValue;
  if (typeof field?.integerValue === 'string') {
    const parsed = Number.parseInt(field.integerValue, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export async function fetchUserPlanFromFirestoreWithIdToken(
  idToken: string,
  uid: string
): Promise<{
  plan: PlanTierId;
  dailyLimit: number;
  activeSubscriptionId: string;
  email: string;
}> {
  const { projectId, firestoreDatabaseId } = loadFirebaseConfig();
  if (!projectId || !uid || !idToken) {
    return { plan: 'free', dailyLimit: 25, activeSubscriptionId: '', email: '' };
  }

  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/users/${encodeURIComponent(
    uid
  )}`;

  try {
    const resp = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!resp.ok) {
      return { plan: 'free', dailyLimit: 25, activeSubscriptionId: '', email: '' };
    }
    const docJson = (await resp.json()) as {
      fields?: Record<string, { stringValue?: string; integerValue?: string | number }>;
    };
    const fields = docJson.fields || {};
    const rawPlan = extractFirestoreString(fields.plan);
    const plan: PlanTierId =
      rawPlan === 'enterprise' || rawPlan === 'pro' ? rawPlan : 'free';
    const rawLimit = extractFirestoreInt(fields.dailyLimit);
    const defaultLimit = plan === 'enterprise' ? 5000 : plan === 'pro' ? 500 : 25;
    const dailyLimit = rawLimit >= 1 ? rawLimit : defaultLimit;
    const activeSubscriptionId = extractFirestoreString(fields.activeSubscriptionId);
    const email = extractFirestoreString(fields.email);

    return {
      plan,
      dailyLimit,
      activeSubscriptionId,
      email,
    };
  } catch {
    return { plan: 'free', dailyLimit: 25, activeSubscriptionId: '', email: '' };
  }
}

export function mintUserApiKey(params: {
  uid: string;
  plan: PlanTierId;
  dailyLimit: number;
}): {
  keyId: string;
  apiKey: string;
  keyPrefix: string;
  keyHash: string;
  plan: PlanTierId;
  dailyLimit: number;
  issuedAt: number;
} {
  const ts = Date.now().toString(36);
  const rand = crypto.randomBytes(5).toString('hex');
  const keyId = `key_${ts}_${rand}`;
  const issuedAt = Math.floor(Date.now() / 1000);

  const payload: ApiKeyPayload = {
    v: 1,
    k: keyId,
    u: params.uid,
    p: params.plan,
    l: Math.max(1, Math.trunc(params.dailyLimit)),
    i: issuedAt,
  };

  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const sigB64 = signPayload(payloadB64);
  const apiKey = `m2m_live_${payloadB64}.${sigB64}`;
  const keyHash = crypto.createHash('sha256').update(apiKey).digest('hex');
  const keyPrefix = `${apiKey.slice(0, 16)}...${apiKey.slice(-4)}`;

  return {
    keyId,
    apiKey,
    keyPrefix,
    keyHash,
    plan: payload.p,
    dailyLimit: payload.l,
    issuedAt,
  };
}

export function verifyUserApiKey(rawKey: string): VerifiedApiKey {
  const trimmed = rawKey.trim();
  if (!trimmed.startsWith('m2m_live_') || trimmed.length > 512) {
    throw new Error('Invalid M2M API key format.');
  }

  const body = trimmed.slice('m2m_live_'.length);
  const parts = body.split('.');
  if (parts.length !== 2) {
    throw new Error('Malformed M2M API key.');
  }

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    throw new Error('Malformed M2M API key.');
  }

  const expectedSig = signPayload(payloadB64);
  const providedBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    throw new Error('API key signature verification failed or key expired after server restart.');
  }

  let parsed: ApiKeyPayload;
  try {
    parsed = JSON.parse(fromBase64Url(payloadB64).toString('utf8')) as ApiKeyPayload;
  } catch {
    throw new Error('API key payload could not be decoded.');
  }

  if (
    parsed.v !== 1 ||
    !parsed.k ||
    !parsed.u ||
    (parsed.p !== 'free' && parsed.p !== 'pro' && parsed.p !== 'enterprise') ||
    typeof parsed.l !== 'number' ||
    parsed.l < 1
  ) {
    throw new Error('API key claims are invalid.');
  }

  if (revokedKeyIds.has(parsed.k)) {
    throw new Error('This API key has been revoked. Generate a new key in Plans & Billing.');
  }

  return {
    keyId: parsed.k,
    uid: parsed.u,
    plan: parsed.p,
    dailyLimit: parsed.l,
    issuedAt: parsed.i || 0,
  };
}

export function revokeUserApiKey(keyId: string): void {
  const clean = keyId.trim();
  if (/^[a-zA-Z0-9_-]{1,128}$/.test(clean)) {
    revokedKeyIds.add(clean);
  }
}

export function getApiKeyUsageStatus(key: VerifiedApiKey): {
  usedToday: number;
  dailyLimit: number;
  remainingToday: number;
} {
  const today = getTodayUtcDate();
  const rec = dailyKeyUsage.get(key.keyId);
  const usedToday = rec && rec.date === today ? rec.count : 0;
  return {
    usedToday,
    dailyLimit: key.dailyLimit,
    remainingToday: Math.max(0, key.dailyLimit - usedToday),
  };
}

export function consumeApiKeyQuota(key: VerifiedApiKey): {
  allowed: boolean;
  usedToday: number;
  dailyLimit: number;
  remainingToday: number;
} {
  const today = getTodayUtcDate();
  const current = dailyKeyUsage.get(key.keyId);
  const prevCount = current && current.date === today ? current.count : 0;

  if (prevCount >= key.dailyLimit) {
    return {
      allowed: false,
      usedToday: prevCount,
      dailyLimit: key.dailyLimit,
      remainingToday: 0,
    };
  }

  const nextCount = prevCount + 1;
  dailyKeyUsage.set(key.keyId, { date: today, count: nextCount });
  return {
    allowed: true,
    usedToday: nextCount,
    dailyLimit: key.dailyLimit,
    remainingToday: Math.max(0, key.dailyLimit - nextCount),
  };
}
