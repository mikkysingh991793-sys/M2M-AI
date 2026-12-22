import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AuthenticatedUser } from '../middleware/auth.ts';
import { getStudioEntitlements } from './studioService.ts';

export type QuotaPlanTier = 'free' | 'basic' | 'pro' | 'enterprise';

export const SERVER_PLAN_DAILY_LIMITS: Record<QuotaPlanTier, number> = {
  free: 25,
  basic: 150,
  pro: 500,
  enterprise: 5000,
};

export interface CreditTransaction {
  id: string;
  uid: string;
  delta: number; // positive = top-up/grant, negative = consumed
  reason: string;
  referenceId?: string;
  createdAt: string;
}

export interface UserQuotaRecord {
  uid: string;
  email: string;
  lastDate: string; // YYYY-MM-DD (UTC)
  requestsToday: number;
  totalRequests: number;
  creditsBalance: number;
  lastToolId?: string;
  toolCounts: Record<string, number>;
  updatedAt: string;
}

interface QuotaStorePayload {
  users: Record<string, UserQuotaRecord>;
  creditLedger: CreditTransaction[];
}

const QUOTA_STORE_PATH = path.resolve(process.cwd(), '.m2m-quota-wallet.json');
const MAX_LEDGER_ENTRIES = 2000;

let store: QuotaStorePayload = loadStoreFromDisk();

function getTodayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function loadStoreFromDisk(): QuotaStorePayload {
  try {
    if (!fs.existsSync(QUOTA_STORE_PATH)) {
      return { users: {}, creditLedger: [] };
    }
    const raw = fs.readFileSync(QUOTA_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<QuotaStorePayload>;
    return {
      users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
      creditLedger: Array.isArray(parsed.creditLedger) ? parsed.creditLedger : [],
    };
  } catch {
    return { users: {}, creditLedger: [] };
  }
}

function saveStoreToDisk(): void {
  try {
    const tmpPath = `${QUOTA_STORE_PATH}.tmp`;
    if (store.creditLedger.length > MAX_LEDGER_ENTRIES) {
      store.creditLedger = store.creditLedger.slice(-MAX_LEDGER_ENTRIES);
    }
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, QUOTA_STORE_PATH);
  } catch (err) {
    console.warn('[quotaService] Unable to persist quota store:', err instanceof Error ? err.message : err);
  }
}

function ensureUserRecord(uid: string, email: string): UserQuotaRecord {
  const today = getTodayUtc();
  const existing = store.users[uid];
  if (existing) {
    if (existing.lastDate !== today) {
      existing.lastDate = today;
      existing.requestsToday = 0;
    }
    if (email && !existing.email) {
      existing.email = email;
    }
    if (!existing.toolCounts || typeof existing.toolCounts !== 'object') {
      existing.toolCounts = {};
    }
    return existing;
  }

  const fresh: UserQuotaRecord = {
    uid,
    email,
    lastDate: today,
    requestsToday: 0,
    totalRequests: 0,
    creditsBalance: 0,
    toolCounts: {},
    updatedAt: new Date().toISOString(),
  };
  store.users[uid] = fresh;
  return fresh;
}

export async function getUserQuotaSnapshot(user: AuthenticatedUser, rawIdToken?: string) {
  let plan: QuotaPlanTier = 'free';
  let role: 'user' | 'admin' = 'user';
  try {
    const ent = await getStudioEntitlements(user, rawIdToken);
    if (ent.role === 'admin') role = 'admin';
    if (ent.plan === 'basic' || ent.plan === 'pro' || ent.plan === 'enterprise') {
      plan = ent.plan;
    }
  } catch {
    if (user.email.toLowerCase() === 'mikkysingh991793@gmail.com') {
      role = 'admin';
    }
  }

  const rec = ensureUserRecord(user.uid, user.email);
  const dailyLimit = role === 'admin' ? 50_000 : SERVER_PLAN_DAILY_LIMITS[plan];
  const remainingToday = Math.max(0, dailyLimit - rec.requestsToday);
  const recentTransactions = store.creditLedger
    .filter((tx) => tx.uid === user.uid)
    .slice(-20)
    .reverse();

  return {
    plan,
    role,
    date: rec.lastDate,
    dailyLimit,
    requestsToday: rec.requestsToday,
    remainingToday,
    totalRequests: rec.totalRequests,
    creditsBalance: rec.creditsBalance,
    toolCounts: rec.toolCounts,
    recentCreditTransactions: recentTransactions,
  };
}

export async function consumeAiQuota(params: {
  user: AuthenticatedUser;
  rawIdToken?: string;
  toolId: string;
  costUnits?: number;
}): Promise<
  | {
      allowed: true;
      usedCredit: boolean;
      requestsToday: number;
      dailyLimit: number;
      remainingToday: number;
      creditsBalance: number;
      plan: QuotaPlanTier;
    }
  | {
      allowed: false;
      reason: string;
      requestsToday: number;
      dailyLimit: number;
      creditsBalance: number;
      plan: QuotaPlanTier;
    }
> {
  const units = Math.max(1, Math.min(25, Math.floor(params.costUnits ?? 1)));
  let plan: QuotaPlanTier = 'free';
  let role: 'user' | 'admin' = 'user';

  try {
    const ent = await getStudioEntitlements(params.user, params.rawIdToken);
    if (ent.role === 'admin') role = 'admin';
    if (ent.plan === 'basic' || ent.plan === 'pro' || ent.plan === 'enterprise') {
      plan = ent.plan;
    }
  } catch {
    if (params.user.email.toLowerCase() === 'mikkysingh991793@gmail.com') {
      role = 'admin';
    }
  }

  const rec = ensureUserRecord(params.user.uid, params.user.email);
  const dailyLimit = role === 'admin' ? 50_000 : SERVER_PLAN_DAILY_LIMITS[plan];
  const nowIso = new Date().toISOString();

  // Admins or users with daily plan headroom consume daily allowance first
  if (role === 'admin' || rec.requestsToday + units <= dailyLimit) {
    rec.requestsToday += units;
    rec.totalRequests += units;
    rec.lastToolId = params.toolId;
    rec.toolCounts[params.toolId] = (rec.toolCounts[params.toolId] || 0) + units;
    rec.updatedAt = nowIso;
    saveStoreToDisk();
    return {
      allowed: true,
      usedCredit: false,
      requestsToday: rec.requestsToday,
      dailyLimit,
      remainingToday: Math.max(0, dailyLimit - rec.requestsToday),
      creditsBalance: rec.creditsBalance,
      plan,
    };
  }

  // Fallback to prepaid AI Credit Wallet when daily allowance is exhausted
  if (rec.creditsBalance >= units) {
    rec.creditsBalance -= units;
    rec.totalRequests += units;
    rec.lastToolId = params.toolId;
    rec.toolCounts[params.toolId] = (rec.toolCounts[params.toolId] || 0) + units;
    rec.updatedAt = nowIso;
    store.creditLedger.push({
      id: crypto.randomUUID(),
      uid: params.user.uid,
      delta: -units,
      reason: `AI request (${params.toolId})`,
      createdAt: nowIso,
    });
    saveStoreToDisk();
    return {
      allowed: true,
      usedCredit: true,
      requestsToday: rec.requestsToday,
      dailyLimit,
      remainingToday: 0,
      creditsBalance: rec.creditsBalance,
      plan,
    };
  }

  return {
    allowed: false,
    reason: `Daily limit of ${dailyLimit.toLocaleString()} AI requests reached for the ${plan.toUpperCase()} plan and your credit wallet is empty. Upgrade your plan or top up AI credits to continue.`,
    requestsToday: rec.requestsToday,
    dailyLimit,
    creditsBalance: rec.creditsBalance,
    plan,
  };
}

export function grantAiCredits(params: {
  uid: string;
  email?: string;
  credits: number;
  reason: string;
  referenceId?: string;
}): UserQuotaRecord {
  const safeCredits = Math.max(0, Math.floor(params.credits));
  if (params.referenceId) {
    const alreadyGranted = store.creditLedger.find(
      (tx) => tx.referenceId === params.referenceId && tx.delta > 0
    );
    if (alreadyGranted) {
      return ensureUserRecord(params.uid, params.email || '');
    }
  }
  const rec = ensureUserRecord(params.uid, params.email || '');
  rec.creditsBalance += safeCredits;
  rec.updatedAt = new Date().toISOString();
  store.creditLedger.push({
    id: crypto.randomUUID(),
    uid: params.uid,
    delta: safeCredits,
    reason: params.reason,
    referenceId: params.referenceId,
    createdAt: rec.updatedAt,
  });
  saveStoreToDisk();
  return rec;
}

export function getAdminUsageAnalytics() {
  const today = getTodayUtc();
  const allUsers = Object.values(store.users);
  const requestsTodayTotal = allUsers.reduce(
    (sum, u) => sum + (u.lastDate === today ? u.requestsToday : 0),
    0
  );
  const requestsAllTimeTotal = allUsers.reduce((sum, u) => sum + u.totalRequests, 0);
  const totalCreditsCirculating = allUsers.reduce((sum, u) => sum + u.creditsBalance, 0);
  const toolTotals: Record<string, number> = {};
  for (const u of allUsers) {
    for (const [toolId, count] of Object.entries(u.toolCounts || {})) {
      toolTotals[toolId] = (toolTotals[toolId] || 0) + count;
    }
  }
  const topTools = Object.entries(toolTotals)
    .map(([toolId, requests]) => ({ toolId, requests }))
    .sort((a, b) => b.requests - a.requests)
    .slice(0, 10);
  const topUsers = allUsers
    .map((u) => ({
      uid: u.uid,
      email: u.email || 'unknown',
      requestsToday: u.lastDate === today ? u.requestsToday : 0,
      totalRequests: u.totalRequests,
      creditsBalance: u.creditsBalance,
      lastToolId: u.lastToolId || '',
    }))
    .sort((a, b) => b.totalRequests - a.totalRequests)
    .slice(0, 15);

  return {
    activeTrackedUsers: allUsers.length,
    requestsTodayTotal,
    requestsAllTimeTotal,
    totalCreditsCirculating,
    topTools,
    topUsers,
  };
}
