import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';

export type UserRole = 'user' | 'admin';
export type PlanTier = 'free' | 'basic' | 'pro' | 'enterprise';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  plan: PlanTier;
  dailyLimit: number;
  requestsToday: number;
  totalRequests: number;
  lastRequestDate: string;
  activeSubscriptionId?: string;
  hasUsedFirstTimeCoupon?: boolean;
  referralCount?: number;
  referralBonusCredits?: number;
  referralRewardClaimed?: boolean;
  referredBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ConversationRecord {
  id: string;
  userId: string;
  toolId: string;
  title: string;
  messageCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChatMessageRecord {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  model: string;
  createdAt?: Timestamp;
}

export interface UsageLogRecord {
  id: string;
  userId: string;
  toolId: string;
  model: string;
  status: 'success' | 'rate_limited' | 'error' | 'pending_integration';
  promptChars: number;
  responseChars: number;
  createdAt?: Timestamp;
}

export type SubscriptionStatus = 'active' | 'pending_payment' | 'payment_submitted' | 'canceled';
export type SubscriptionProvider =
  | 'free_tier'
  | 'stripe_pending'
  | 'paypal'
  | 'wise'
  | 'payoneer'
  | 'upi'
  | 'phonepe'
  | 'gpay'
  | 'amazon_pay'
  | 'bank_transfer'
  | 'admin_granted';

export type AutopayStatus = 'active' | 'paused' | 'canceled' | 'manual';

export interface SubscriptionRecord {
  id: string;
  userId: string;
  plan: PlanTier;
  billingCycle: 'monthly' | 'annual';
  countryCode?: string;
  currency?: string;
  amount?: number;
  paymentMethod?: string;
  paymentReference?: string;
  status: SubscriptionStatus;
  provider: SubscriptionProvider;
  autopayEnabled?: boolean;
  autopayStatus?: AutopayStatus;
  autopayMandateRef?: string;
  nextBillingDate?: string;
  couponCode?: string;
  discountAmount?: number;
  regularAmount?: number;
  isTrial29?: boolean;
  trialDays?: number;
  renewalAmount?: number;
  nonRefundableAccepted?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt?: Timestamp;
}

export interface YoutubeSearchHistoryItem {
  id: string;
  userId: string;
  query: string;
  category: string;
  resultCount: number;
  searchedAt?: Timestamp;
  createdAt?: Timestamp;
}

export interface YoutubeWatchHistoryItem {
  videoId: string;
  userId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  canonicalUrl: string;
  durationText: string;
  lastPositionSeconds: number;
  watchCount: number;
  watchedAt?: Timestamp;
  createdAt?: Timestamp;
}

export interface MerchantSettings {
  merchantName: string;
  upiId: string;
  paypalLink: string;
  wiseLink: string;
  payoneerHandle: string;
  amazonPayId: string;
  bankDetails: string;
  customQrUrl: string;
  autoActivatePayments: boolean;
  receivingCardHolder?: string;
  receivingCardBank?: string;
  receivingCardType?: 'debit' | 'credit' | 'both' | '';
  receivingCardNetwork?: 'Visa' | 'Mastercard' | 'RuPay' | 'Amex' | 'Other' | '';
  receivingCardLast4?: string;
  receivingCardExpiry?: string;
  receivingCardSettlementAlias?: string;
  updatedAt?: Timestamp;
}

export const DEFAULT_MERCHANT_SETTINGS: MerchantSettings = {
  merchantName: 'M2M AI',
  upiId: '',
  paypalLink: '',
  wiseLink: '',
  payoneerHandle: '',
  amazonPayId: '',
  bankDetails: '',
  customQrUrl: '',
  autoActivatePayments: false,
  receivingCardHolder: '',
  receivingCardBank: '',
  receivingCardType: '',
  receivingCardNetwork: '',
  receivingCardLast4: '',
  receivingCardExpiry: '',
  receivingCardSettlementAlias: '',
};

export const BOOTSTRAP_ADMIN_EMAIL = 'mikkysingh991793@gmail.com';

export function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function computeDefaultNextBillingDate(
  billingCycle: 'monthly' | 'annual',
  useTrial29 = false
): string {
  const days = useTrial29 ? 30 : billingCycle === 'annual' ? 365 : 30;
  const dt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return dt.toISOString().slice(0, 10);
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

export async function ensureUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  try {
    const ref = doc(db, 'users', params.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const resolvedEmail =
      params.email.trim().slice(0, 200) || `${params.uid.slice(0, 24)}@user.m2m.local`;

    const isBootstrapAdmin =
      resolvedEmail.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    const today = getTodayUtcDate();

    let safeReferredBy = '';
    try {
      const storedRef = window.localStorage.getItem('m2m_referred_by') || '';
      if (/^[a-zA-Z0-9_-]{4,128}$/.test(storedRef) && storedRef !== params.uid) {
        safeReferredBy = storedRef;
      }
    } catch {
      // Ignore storage access failures
    }

    const payload = {
      uid: params.uid,
      email: resolvedEmail,
      displayName: (params.displayName || resolvedEmail.split('@')[0] || 'M2M User').slice(0, 120),
      role: (isBootstrapAdmin ? 'admin' : 'user') as UserRole,
      plan: (isBootstrapAdmin ? 'enterprise' : 'free') as PlanTier,
      dailyLimit: isBootstrapAdmin ? 100000 : 25,
      requestsToday: 0,
      totalRequests: 0,
      lastRequestDate: today,
      referralCount: 0,
      referralBonusCredits: 0,
      referralRewardClaimed: false,
      ...(safeReferredBy ? { referredBy: safeReferredBy } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, payload);
    const createdSnap = await getDoc(ref);
    return createdSnap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snapshot) => {
      onData(snapshot.exists() ? (snapshot.data() as UserProfile) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function updateDisplayName(uid: string, displayName: string): Promise<void> {
  const path = `users/${uid}`;
  const clean = displayName.trim().slice(0, 120);
  if (!clean) throw new Error('Display name cannot be empty.');
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementReferralShareCount(uid: string): Promise<number> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const nextCount = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('User profile not initialized.');
      }
      const data = snap.data() as Partial<UserProfile>;
      const current =
        typeof data.referralCount === 'number' && Number.isFinite(data.referralCount) && data.referralCount >= 0
          ? Math.trunc(data.referralCount)
          : 0;
      if (current >= 100) return current;
      const updated = current + 1;
      tx.update(ref, {
        referralCount: updated,
        updatedAt: serverTimestamp(),
      });
      return updated;
    });
    return nextCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function claimFiveReferralDailyCredits(uid: string): Promise<number> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const nextLimit = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('User profile not found.');
      }
      const data = snap.data() as Partial<UserProfile>;
      const count =
        typeof data.referralCount === 'number' && Number.isFinite(data.referralCount)
          ? Math.trunc(data.referralCount)
          : 0;
      if (count < 5) {
        throw new Error(`Share & refer ${5 - count} more people to unlock +5 free daily task credits.`);
      }
      if (data.referralRewardClaimed) {
        return typeof data.dailyLimit === 'number' ? Math.trunc(data.dailyLimit) : 25;
      }
      const baseLimit =
        typeof data.dailyLimit === 'number' && Number.isFinite(data.dailyLimit)
          ? Math.trunc(data.dailyLimit)
          : 25;
      const upgradedLimit = Math.min(100000, baseLimit + 5);
      tx.update(ref, {
        referralRewardClaimed: true,
        referralBonusCredits: 5,
        dailyLimit: upgradedLimit,
        updatedAt: serverTimestamp(),
      });
      return upgradedLimit;
    });
    return nextLimit;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Share & refer') || error.message.includes('User profile not found'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

class QuotaLimitReachedError extends Error {
  constructor(message = 'Daily usage limit reached for your current plan.') {
    super(message);
    this.name = 'QuotaLimitReachedError';
  }
}

export async function recordUserUsageIncrement(profile: UserProfile): Promise<void> {
  const path = `users/${profile.uid}`;
  const ref = doc(db, 'users', profile.uid);
  const today = getTodayUtcDate();

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new QuotaLimitReachedError('User profile not initialized yet.');
      }
      const data = snap.data() as Partial<UserProfile>;
      const dailyLimit =
        typeof data.dailyLimit === 'number' && Number.isFinite(data.dailyLimit) && data.dailyLimit >= 1
          ? Math.trunc(data.dailyLimit)
          : Math.max(1, Math.trunc(profile.dailyLimit || 25));
      const currentTotal =
        typeof data.totalRequests === 'number' && Number.isFinite(data.totalRequests) && data.totalRequests >= 0
          ? Math.trunc(data.totalRequests)
          : 0;
      const currentToday =
        typeof data.requestsToday === 'number' && Number.isFinite(data.requestsToday) && data.requestsToday >= 0
          ? Math.trunc(data.requestsToday)
          : 0;
      const lastDate = typeof data.lastRequestDate === 'string' ? data.lastRequestDate : '';
      const nextRequestsToday = lastDate === today ? currentToday + 1 : 1;

      if (nextRequestsToday > dailyLimit) {
        throw new QuotaLimitReachedError('Daily usage limit reached for your current plan.');
      }

      tx.update(ref, {
        requestsToday: nextRequestsToday,
        totalRequests: Math.min(10000000, currentTotal + 1),
        lastRequestDate: today,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof QuotaLimitReachedError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createConversation(params: {
  userId: string;
  toolId: string;
  title: string;
}): Promise<string> {
  const id = generateSafeId('conv');
  const path = `conversations/${id}`;
  try {
    await setDoc(doc(db, 'conversations', id), {
      id,
      userId: params.userId,
      toolId: params.toolId,
      title: params.title.trim().slice(0, 160) || 'New Session',
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function appendMessageToConversation(params: {
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  model: string;
  nextMessageCount: number;
  updatedTitle?: string;
}): Promise<string> {
  const msgId = generateSafeId('msg');
  const msgPath = `conversations/${params.conversationId}/messages/${msgId}`;
  const convPath = `conversations/${params.conversationId}`;
  const truncatedContent = params.content.slice(0, 32000);

  try {
    await setDoc(doc(db, 'conversations', params.conversationId, 'messages', msgId), {
      id: msgId,
      userId: params.userId,
      role: params.role,
      content: truncatedContent,
      model: params.model.slice(0, 80),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, msgPath);
  }

  try {
    const updatePayload: Record<string, unknown> = {
      messageCount: params.nextMessageCount,
      updatedAt: serverTimestamp(),
    };
    if (params.updatedTitle) {
      updatePayload.title = params.updatedTitle.trim().slice(0, 160);
    }
    await updateDoc(doc(db, 'conversations', params.conversationId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, convPath);
  }

  return msgId;
}

export function subscribeToUserConversations(
  userId: string,
  toolId: string | null,
  onData: (items: ConversationRecord[]) => void
): Unsubscribe {
  const path = 'conversations';
  const baseQuery = toolId
    ? query(
        collection(db, 'conversations'),
        where('userId', '==', userId),
        where('toolId', '==', toolId),
        orderBy('updatedAt', 'desc'),
        limit(30)
      )
    : query(
        collection(db, 'conversations'),
        where('userId', '==', userId),
        orderBy('updatedAt', 'desc'),
        limit(40)
      );

  return onSnapshot(
    baseQuery,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as ConversationRecord));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToConversationMessages(
  conversationId: string,
  userId: string,
  onData: (messages: ChatMessageRecord[]) => void
): Unsubscribe {
  const path = `conversations/${conversationId}/messages`;
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    where('userId', '==', userId),
    orderBy('createdAt', 'asc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as ChatMessageRecord));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function clearConversationMessages(
  conversationId: string,
  userId: string
): Promise<void> {
  const path = `conversations/${conversationId}/messages`;
  try {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      where('userId', '==', userId)
    );
    const snap = await getDocs(q);
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
    await deleteDoc(doc(db, 'conversations', conversationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteMessagesByIds(
  conversationId: string,
  messageIds: string[]
): Promise<void> {
  if (messageIds.length === 0) return;
  const path = `conversations/${conversationId}/messages`;
  try {
    await Promise.all(
      messageIds.map((id) => deleteDoc(doc(db, 'conversations', conversationId, 'messages', id)))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const VALID_USAGE_TOOL_IDS = new Set([
  'chat',
  'writing',
  'image',
  'video',
  'music',
  'business',
  'excel',
  'study',
  'translation',
  'social',
  'voice',
  'ultron',
  'browser',
  'pdf',
  'm2mtube',
  'studio',
]);

const VALID_USAGE_STATUSES = new Set([
  'success',
  'rate_limited',
  'error',
  'pending_integration',
]);

export async function createUsageLog(params: {
  userId: string;
  toolId: string;
  model: string;
  status: 'success' | 'rate_limited' | 'error' | 'pending_integration';
  promptChars: number;
  responseChars: number;
}): Promise<void> {
  if (!params.userId) return;
  const id = generateSafeId('log');
  const path = `usageLogs/${id}`;
  const safeToolId = VALID_USAGE_TOOL_IDS.has(params.toolId) ? params.toolId : 'chat';
  const safeModel =
    (params.model || 'gemini-4-hydrogen').replace(/\s+/g, ' ').trim().slice(0, 80) ||
    'gemini-4-hydrogen';
  const safeStatus = VALID_USAGE_STATUSES.has(params.status) ? params.status : 'error';
  const safePromptChars = Math.max(
    0,
    Math.min(100000, Math.trunc(Number(params.promptChars) || 0))
  );
  const safeResponseChars = Math.max(
    0,
    Math.min(100000, Math.trunc(Number(params.responseChars) || 0))
  );

  try {
    await setDoc(doc(db, 'usageLogs', id), {
      userId: params.userId,
      toolId: safeToolId,
      model: safeModel,
      status: safeStatus,
      promptChars: safePromptChars,
      responseChars: safeResponseChars,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToUserUsageLogs(
  userId: string,
  onData: (logs: UsageLogRecord[]) => void
): Unsubscribe {
  const path = 'usageLogs';
  const q = query(
    collection(db, 'usageLogs'),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc'),
    limit(25)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<UsageLogRecord, 'id'>),
        }))
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createSubscriptionIntent(params: {
  userId: string;
  plan: PlanTier;
  billingCycle: 'monthly' | 'annual';
  countryCode?: string;
  currency?: string;
  amount?: number;
  paymentMethod?:
    | 'free_tier'
    | 'stripe_card'
    | 'paypal'
    | 'wise'
    | 'payoneer'
    | 'upi'
    | 'phonepe'
    | 'gpay'
    | 'amazon_pay'
    | 'bank_transfer';
  paymentReference?: string;
  status?: SubscriptionStatus;
  provider?: SubscriptionProvider;
  autopayEnabled?: boolean;
  autopayStatus?: AutopayStatus;
  autopayMandateRef?: string;
  nextBillingDate?: string;
  couponCode?: string;
  discountAmount?: number;
  regularAmount?: number;
  isTrial29?: boolean;
  trialDays?: number;
  renewalAmount?: number;
  nonRefundableAccepted?: boolean;
}): Promise<string> {
  const id = generateSafeId('sub');
  const path = `subscriptions/${id}`;
  const isFree = params.plan === 'free';
  const cleanCountry = (params.countryCode || 'IN')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 10) || 'IN';
  const cleanCurrency = (params.currency || 'INR')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 5) || 'INR';
  const safeAmount = isFree
    ? 0
    : Math.max(0.01, Math.min(10000000, Number(params.amount) || 0));
  const cleanRef = isFree
    ? ''
    : (params.paymentReference || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
  const resolvedMethod = isFree ? 'free_tier' : params.paymentMethod || 'upi';
  const resolvedProvider: SubscriptionProvider = isFree
    ? 'free_tier'
    : params.provider ||
      (resolvedMethod === 'stripe_card' ? 'stripe_pending' : resolvedMethod);
  const resolvedStatus: SubscriptionStatus = isFree
    ? 'active'
    : params.status || (cleanRef.length >= 3 ? 'payment_submitted' : 'pending_payment');
  const isTrial29 = !isFree && Boolean(params.isTrial29);
  const resolvedAutopayEnabled = !isFree && (isTrial29 || params.autopayEnabled !== false);
  const resolvedAutopayStatus: AutopayStatus = isFree
    ? 'manual'
    : params.autopayStatus || (resolvedAutopayEnabled ? 'active' : 'manual');
  const cleanMandateRef = isFree
    ? ''
    : (params.autopayMandateRef || cleanRef).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
  const resolvedNextBillingDate =
    params.nextBillingDate && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(params.nextBillingDate)
      ? params.nextBillingDate
      : computeDefaultNextBillingDate(params.billingCycle, isTrial29);
  const cleanCoupon = isFree || isTrial29
    ? ''
    : (params.couponCode || '').replace(/[^a-zA-Z0-9_-]/g, '').trim().toUpperCase().slice(0, 32);

  try {
    await setDoc(doc(db, 'subscriptions', id), {
      userId: params.userId,
      plan: params.plan,
      billingCycle: params.billingCycle,
      countryCode: cleanCountry.length >= 2 ? cleanCountry : 'IN',
      currency: cleanCurrency.length >= 3 ? cleanCurrency : 'INR',
      amount: safeAmount,
      paymentMethod: resolvedMethod,
      paymentReference: cleanRef,
      status: resolvedStatus,
      provider: resolvedProvider,
      autopayEnabled: resolvedAutopayEnabled,
      autopayStatus: resolvedAutopayStatus,
      autopayMandateRef: cleanMandateRef,
      nextBillingDate: resolvedNextBillingDate,
      ...(cleanCoupon
        ? {
            couponCode: cleanCoupon,
            discountAmount: Math.max(0, Number(params.discountAmount) || 0),
            regularAmount: Math.max(0, Number(params.regularAmount) || safeAmount),
          }
        : {}),
      ...(isTrial29
        ? {
            isTrial29: true,
            trialDays: Math.max(1, Math.min(365, Math.trunc(Number(params.trialDays) || 30))),
            renewalAmount: Math.max(0, Number(params.renewalAmount) || safeAmount),
            nonRefundableAccepted: Boolean(params.nonRefundableAccepted),
          }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToUserSubscriptions(
  userId: string,
  onData: (subs: SubscriptionRecord[]) => void
): Unsubscribe {
  const path = 'subscriptions';
  const q = query(
    collection(db, 'subscriptions'),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc'),
    limit(15)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SubscriptionRecord, 'id'>),
        }))
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function getMerchantSettings(): Promise<MerchantSettings> {
  try {
    const snap = await getDoc(doc(db, 'merchantSettings', 'public'));
    if (!snap.exists()) {
      return { ...DEFAULT_MERCHANT_SETTINGS };
    }
    return {
      ...DEFAULT_MERCHANT_SETTINGS,
      ...(snap.data() as Partial<MerchantSettings>),
    };
  } catch {
    return { ...DEFAULT_MERCHANT_SETTINGS };
  }
}

export function subscribeToMerchantSettings(
  onData: (settings: MerchantSettings, configured: boolean) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'merchantSettings', 'public'),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData({ ...DEFAULT_MERCHANT_SETTINGS }, false);
        return;
      }
      onData(
        {
          ...DEFAULT_MERCHANT_SETTINGS,
          ...(snapshot.data() as Partial<MerchantSettings>),
        },
        true
      );
    },
    () => {
      onData({ ...DEFAULT_MERCHANT_SETTINGS }, false);
    }
  );
}

const VALID_RECEIVING_CARD_TYPES = new Set(['debit', 'credit', 'both', '']);
const VALID_RECEIVING_CARD_NETWORKS = new Set(['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other', '']);

export async function adminSaveMerchantSettings(
  input: Omit<MerchantSettings, 'updatedAt'>
): Promise<void> {
  const path = 'merchantSettings/public';
  const rawLast4Digits = (input.receivingCardLast4 || '').replace(/\D/g, '');
  const cleanLast4 = rawLast4Digits.length >= 4 ? rawLast4Digits.slice(-4) : '';
  const cleanCardType = VALID_RECEIVING_CARD_TYPES.has(input.receivingCardType || '')
    ? input.receivingCardType || ''
    : '';
  const cleanNetwork = VALID_RECEIVING_CARD_NETWORKS.has(input.receivingCardNetwork || '')
    ? input.receivingCardNetwork || ''
    : '';
  const cleanExpiryDigits = (input.receivingCardExpiry || '').replace(/\D/g, '').slice(0, 4);
  const cleanExpiry =
    cleanExpiryDigits.length === 4
      ? `${cleanExpiryDigits.slice(0, 2)}/${cleanExpiryDigits.slice(2)}`
      : (input.receivingCardExpiry || '').trim().slice(0, 5);

  const payload = {
    merchantName: input.merchantName.trim().slice(0, 120) || 'M2M AI',
    upiId: input.upiId.trim().slice(0, 120),
    paypalLink: input.paypalLink.trim().slice(0, 300),
    wiseLink: input.wiseLink.trim().slice(0, 300),
    payoneerHandle: input.payoneerHandle.trim().slice(0, 200),
    amazonPayId: input.amazonPayId.trim().slice(0, 200),
    bankDetails: input.bankDetails.trim().slice(0, 1000),
    customQrUrl: input.customQrUrl.trim().slice(0, 500),
    autoActivatePayments: Boolean(input.autoActivatePayments),
    receivingCardHolder: (input.receivingCardHolder || '').trim().slice(0, 120),
    receivingCardBank: (input.receivingCardBank || '').trim().slice(0, 120),
    receivingCardType: cleanCardType,
    receivingCardNetwork: cleanNetwork,
    receivingCardLast4: cleanLast4,
    receivingCardExpiry: cleanExpiry,
    receivingCardSettlementAlias: (input.receivingCardSettlementAlias || '').trim().slice(0, 200),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'merchantSettings', 'public'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function activatePaidSubscriptionWithBatch(params: {
  uid: string;
  userRole: UserRole;
  currentDailyLimit: number;
  plan: 'basic' | 'pro' | 'enterprise';
  billingCycle: 'monthly' | 'annual';
  countryCode: string;
  currency: string;
  amount: number;
  paymentMethod:
    | 'stripe_card'
    | 'paypal'
    | 'wise'
    | 'payoneer'
    | 'upi'
    | 'phonepe'
    | 'gpay'
    | 'amazon_pay'
    | 'bank_transfer';
  paymentReference: string;
  provider?: SubscriptionProvider;
  autopayEnabled?: boolean;
  autopayMandateRef?: string;
  nextBillingDate?: string;
  couponCode?: string;
  discountAmount?: number;
  regularAmount?: number;
  isTrial29?: boolean;
  trialDays?: number;
  renewalAmount?: number;
  nonRefundableAccepted?: boolean;
}): Promise<{ subscriptionId: string; dailyLimit: number }> {
  const subId = generateSafeId('sub');
  const cleanCountry =
    params.countryCode.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 10) || 'IN';
  const cleanCurrency =
    params.currency.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || 'INR';
  const safeAmount = Math.max(0.01, Math.min(10000000, Number(params.amount) || 0));
  const cleanRef = params.paymentReference.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);

  if (cleanRef.length < 6) {
    throw new Error('Transaction / UTR reference must be at least 6 characters for instant activation.');
  }

  const isTrial29 = Boolean(params.isTrial29);
  if (isTrial29 && !params.nonRefundableAccepted) {
    throw new Error('Please confirm that the ₹29 starter fee is non-refundable and Autopay starts after 30 days.');
  }

  const resolvedProvider: SubscriptionProvider =
    params.provider ||
    (params.paymentMethod === 'stripe_card' ? 'stripe_pending' : params.paymentMethod);

  const resolvedAutopayEnabled = isTrial29 || params.autopayEnabled !== false;
  const resolvedAutopayStatus: AutopayStatus = resolvedAutopayEnabled ? 'active' : 'manual';
  const cleanMandateRef = (params.autopayMandateRef || cleanRef)
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 120);
  const resolvedNextBillingDate =
    params.nextBillingDate && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(params.nextBillingDate)
      ? params.nextBillingDate
      : computeDefaultNextBillingDate(params.billingCycle, isTrial29);
  const cleanCoupon = isTrial29
    ? ''
    : (params.couponCode || '').replace(/[^a-zA-Z0-9_-]/g, '').trim().toUpperCase().slice(0, 32);

  const userSnap = await getDoc(doc(db, 'users', params.uid));
  const existingBonus = userSnap.exists()
    ? Math.max(0, Math.min(5, Math.trunc(Number((userSnap.data() as Partial<UserProfile>).referralBonusCredits) || 0)))
    : 0;
  const planLimit = PLAN_DAILY_LIMIT_MAP[params.plan] + existingBonus;
  const nextDailyLimit =
    params.userRole === 'admin' ? Math.max(params.currentDailyLimit, planLimit) : planLimit;

  const batch = writeBatch(db);
  batch.set(doc(db, 'subscriptions', subId), {
    userId: params.uid,
    plan: params.plan,
    billingCycle: params.billingCycle,
    countryCode: cleanCountry.length >= 2 ? cleanCountry : 'IN',
    currency: cleanCurrency.length >= 3 ? cleanCurrency : 'INR',
    amount: safeAmount,
    paymentMethod: params.paymentMethod,
    paymentReference: cleanRef,
    status: 'active' as SubscriptionStatus,
    provider: resolvedProvider,
    autopayEnabled: resolvedAutopayEnabled,
    autopayStatus: resolvedAutopayStatus,
    autopayMandateRef: cleanMandateRef,
    nextBillingDate: resolvedNextBillingDate,
    ...(cleanCoupon
      ? {
          couponCode: cleanCoupon,
          discountAmount: Math.max(0, Number(params.discountAmount) || 0),
          regularAmount: Math.max(0, Number(params.regularAmount) || safeAmount),
        }
      : {}),
    ...(isTrial29
      ? {
          isTrial29: true,
          trialDays: Math.max(1, Math.min(365, Math.trunc(Number(params.trialDays) || 30))),
          renewalAmount: Math.max(0, Number(params.renewalAmount) || safeAmount),
          nonRefundableAccepted: true,
        }
      : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', params.uid), {
    plan: params.plan,
    dailyLimit: nextDailyLimit,
    activeSubscriptionId: subId,
    ...(cleanCoupon === 'M2MFAMILY99' ? { hasUsedFirstTimeCoupon: true } : {}),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { subscriptionId: subId, dailyLimit: nextDailyLimit };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function toggleSubscriptionAutopay(params: {
  subscriptionId: string;
  autopayEnabled: boolean;
}): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(params.subscriptionId)) {
    throw new Error('Invalid subscription ID.');
  }
  const path = `subscriptions/${params.subscriptionId}`;
  try {
    await updateDoc(doc(db, 'subscriptions', params.subscriptionId), {
      autopayEnabled: params.autopayEnabled,
      autopayStatus: (params.autopayEnabled ? 'active' : 'paused') as AutopayStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelUserSubscriptionAnytime(params: {
  uid: string;
  userRole: UserRole;
  currentDailyLimit: number;
  subscriptionIdsToCancel: string[];
  revertUserPlan: boolean;
}): Promise<void> {
  const batch = writeBatch(db);

  for (const subId of params.subscriptionIdsToCancel) {
    if (subId && /^[a-zA-Z0-9_-]{1,128}$/.test(subId)) {
      batch.update(doc(db, 'subscriptions', subId), {
        status: 'canceled' as SubscriptionStatus,
        autopayEnabled: false,
        autopayStatus: 'canceled' as AutopayStatus,
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (params.revertUserPlan) {
    const userSnap = await getDoc(doc(db, 'users', params.uid));
    const existingBonus = userSnap.exists()
      ? Math.max(0, Math.min(5, Math.trunc(Number((userSnap.data() as Partial<UserProfile>).referralBonusCredits) || 0)))
      : 0;
    batch.update(doc(db, 'users', params.uid), {
      plan: 'free' as PlanTier,
      dailyLimit: params.userRole === 'admin' ? params.currentDailyLimit : 25 + existingBonus,
      activeSubscriptionId: '',
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${params.uid}`);
  }
}

export async function submitContactMessage(params: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  const id = generateSafeId('contact');
  const path = `contactMessages/${id}`;
  try {
    await setDoc(doc(db, 'contactMessages', id), {
      name: params.name.trim().slice(0, 120),
      email: params.email.trim().slice(0, 200),
      subject: params.subject.trim().slice(0, 200),
      message: params.message.trim().slice(0, 4000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// --- Admin Queries & Mutations ---

export async function adminListAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateUserPlanAndRole(params: {
  targetUid: string;
  plan: PlanTier;
  role: UserRole;
  dailyLimit: number;
}): Promise<void> {
  const path = `users/${params.targetUid}`;
  try {
    await updateDoc(doc(db, 'users', params.targetUid), {
      plan: params.plan,
      role: params.role,
      dailyLimit: params.dailyLimit,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminListRecentUsageLogs(): Promise<UsageLogRecord[]> {
  const path = 'usageLogs';
  try {
    const q = query(collection(db, 'usageLogs'), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<UsageLogRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListSubscriptions(): Promise<SubscriptionRecord[]> {
  const path = 'subscriptions';
  try {
    const q = query(collection(db, 'subscriptions'), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SubscriptionRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

const PLAN_DAILY_LIMIT_MAP: Record<PlanTier, number> = {
  free: 25,
  basic: 150,
  pro: 500,
  enterprise: 5000,
};

export async function adminUpdateSubscriptionStatus(params: {
  subscription: SubscriptionRecord;
  status: SubscriptionStatus;
  provider?: SubscriptionProvider;
  upgradeUserAccount?: boolean;
}): Promise<{ upgradedLimit?: number }> {
  const sub = params.subscription;
  const path = `subscriptions/${sub.id}`;
  const resolvedProvider: SubscriptionProvider =
    params.provider ||
    (sub.provider === 'stripe_pending' ? 'admin_granted' : sub.provider || 'admin_granted');

  try {
    await updateDoc(doc(db, 'subscriptions', sub.id), {
      countryCode: (sub.countryCode || 'IN').toUpperCase(),
      currency: (sub.currency || 'INR').toUpperCase(),
      amount: typeof sub.amount === 'number' ? sub.amount : 0,
      paymentMethod: sub.paymentMethod || 'upi',
      paymentReference: (sub.paymentReference || '').slice(0, 120),
      status: params.status,
      provider: resolvedProvider,
      autopayEnabled: params.status === 'canceled' ? false : sub.autopayEnabled ?? true,
      autopayStatus: params.status === 'canceled' ? 'canceled' : sub.autopayStatus || 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  if (params.upgradeUserAccount && params.status === 'active') {
    const userPath = `users/${sub.userId}`;
    try {
      const userSnap = await getDoc(doc(db, 'users', sub.userId));
      if (userSnap.exists()) {
        const userData = userSnap.data() as UserProfile;
        const existingBonus = Math.max(0, Math.min(5, Math.trunc(Number(userData.referralBonusCredits) || 0)));
        const targetLimit =
          userData.role === 'admin'
            ? Math.max(userData.dailyLimit, PLAN_DAILY_LIMIT_MAP[sub.plan] + existingBonus)
            : PLAN_DAILY_LIMIT_MAP[sub.plan] + existingBonus;
        await updateDoc(doc(db, 'users', sub.userId), {
          plan: sub.plan,
          role: userData.role,
          dailyLimit: targetLimit,
          activeSubscriptionId: sub.id,
          updatedAt: serverTimestamp(),
        });
        return { upgradedLimit: targetLimit };
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  } else if (params.status === 'canceled' && sub.status === 'active') {
    const userPath = `users/${sub.userId}`;
    try {
      const userSnap = await getDoc(doc(db, 'users', sub.userId));
      if (userSnap.exists()) {
        const userData = userSnap.data() as UserProfile;
        const existingBonus = Math.max(0, Math.min(5, Math.trunc(Number(userData.referralBonusCredits) || 0)));
        if (userData.activeSubscriptionId === sub.id || userData.plan === sub.plan) {
          await updateDoc(doc(db, 'users', sub.userId), {
            plan: 'free',
            dailyLimit: userData.role === 'admin' ? userData.dailyLimit : 25 + existingBonus,
            activeSubscriptionId: '',
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }

  return {};
}

export async function adminListContactMessages(): Promise<ContactMessageRecord[]> {
  const path = 'contactMessages';
  try {
    const q = query(collection(db, 'contactMessages'), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ContactMessageRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// --- YouTube Search History & Watch History ---

function buildYoutubeSearchId(rawQuery: string): string {
  const normalized = rawQuery.replace(/\s+/g, ' ').trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hexHash = (hash >>> 0).toString(36);
  const slug = normalized
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `q_${slug || 'search'}_${hexHash}`.slice(0, 96);
}

export async function recordYoutubeSearchHistory(params: {
  userId: string;
  query: string;
  category?: string;
  resultCount?: number;
}): Promise<void> {
  const cleanQuery = params.query.replace(/\s+/g, ' ').trim().slice(0, 140);
  if (!cleanQuery || !params.userId) return;

  const searchId = buildYoutubeSearchId(cleanQuery);
  const cleanCategory = (params.category || 'custom').trim().slice(0, 40);
  const safeResultCount = Math.max(0, Math.min(50, Math.trunc(params.resultCount ?? 0)));
  const path = `users/${params.userId}/youtubeSearchHistory/${searchId}`;
  const ref = doc(db, 'users', params.userId, 'youtubeSearchHistory', searchId);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        query: cleanQuery,
        category: cleanCategory,
        resultCount: safeResultCount,
        searchedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: searchId,
        userId: params.userId,
        query: cleanQuery,
        category: cleanCategory,
        resultCount: safeResultCount,
        searchedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchYoutubeSearchHistory(
  userId: string
): Promise<YoutubeSearchHistoryItem[]> {
  if (!userId) return [];
  const path = `users/${userId}/youtubeSearchHistory`;
  try {
    const q = query(
      collection(db, 'users', userId, 'youtubeSearchHistory'),
      where('userId', '==', userId),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as YoutubeSearchHistoryItem)
      .sort((a, b) => (b.searchedAt?.toMillis() ?? 0) - (a.searchedAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteYoutubeSearchHistoryItem(
  userId: string,
  searchId: string
): Promise<void> {
  if (!userId || !/^[a-zA-Z0-9_-]{1,128}$/.test(searchId)) return;
  const path = `users/${userId}/youtubeSearchHistory/${searchId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'youtubeSearchHistory', searchId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearYoutubeSearchHistory(userId: string): Promise<void> {
  if (!userId) return;
  const path = `users/${userId}/youtubeSearchHistory`;
  try {
    const q = query(
      collection(db, 'users', userId, 'youtubeSearchHistory'),
      where('userId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordYoutubeWatchHistory(params: {
  userId: string;
  videoId: string;
  title: string;
  channelName?: string;
  thumbnailUrl?: string;
  canonicalUrl?: string;
  durationText?: string;
  lastPositionSeconds?: number;
}): Promise<void> {
  const cleanVideoId = params.videoId.trim();
  if (!params.userId || !/^[a-zA-Z0-9_-]{1,32}$/.test(cleanVideoId)) return;

  const cleanTitle =
    params.title.replace(/\s+/g, ' ').trim().slice(0, 200) || `YouTube Video (${cleanVideoId})`;
  const cleanChannel =
    (params.channelName || '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'YouTube';
  const cleanThumbnail =
    (params.thumbnailUrl || `https://i.ytimg.com/vi/${cleanVideoId}/hqdefault.jpg`)
      .trim()
      .slice(0, 400);
  const cleanCanonical =
    (params.canonicalUrl || `https://www.youtube.com/watch?v=${cleanVideoId}`)
      .trim()
      .slice(0, 200);
  const cleanDuration = (params.durationText || '').trim().slice(0, 32);
  const safePos = Math.max(0, Math.min(86400, Math.trunc(params.lastPositionSeconds ?? 0)));

  const path = `users/${params.userId}/youtubeWatchHistory/${cleanVideoId}`;
  const ref = doc(db, 'users', params.userId, 'youtubeWatchHistory', cleanVideoId);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Partial<YoutubeWatchHistoryItem>;
      const prevCount =
        typeof existingData.watchCount === 'number' && existingData.watchCount >= 1
          ? Math.trunc(existingData.watchCount)
          : 1;
      const nextCount = Math.min(100000, prevCount + 1);
      await updateDoc(ref, {
        title: cleanTitle,
        channelName: cleanChannel,
        thumbnailUrl: cleanThumbnail,
        canonicalUrl: cleanCanonical,
        durationText: cleanDuration,
        lastPositionSeconds: safePos,
        watchCount: nextCount,
        watchedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        videoId: cleanVideoId,
        userId: params.userId,
        title: cleanTitle,
        channelName: cleanChannel,
        thumbnailUrl: cleanThumbnail,
        canonicalUrl: cleanCanonical,
        durationText: cleanDuration,
        lastPositionSeconds: safePos,
        watchCount: 1,
        watchedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchYoutubeWatchHistory(
  userId: string
): Promise<YoutubeWatchHistoryItem[]> {
  if (!userId) return [];
  const path = `users/${userId}/youtubeWatchHistory`;
  try {
    const q = query(
      collection(db, 'users', userId, 'youtubeWatchHistory'),
      where('userId', '==', userId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as YoutubeWatchHistoryItem)
      .sort((a, b) => (b.watchedAt?.toMillis() ?? 0) - (a.watchedAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteYoutubeWatchHistoryItem(
  userId: string,
  videoId: string
): Promise<void> {
  if (!userId || !/^[a-zA-Z0-9_-]{1,32}$/.test(videoId)) return;
  const path = `users/${userId}/youtubeWatchHistory/${videoId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'youtubeWatchHistory', videoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearYoutubeWatchHistory(userId: string): Promise<void> {
  if (!userId) return;
  const path = `users/${userId}/youtubeWatchHistory`;
  try {
    const q = query(
      collection(db, 'users', userId, 'youtubeWatchHistory'),
      where('userId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- M2M Browser Bookmarks, Opt-In History, & Preferences Sync ---

export type BrowserThemePref = 'cosmic' | 'midnight' | 'light';
export type BrowserEnginePref =
  | 'google'
  | 'bing'
  | 'duckduckgo'
  | 'baidu'
  | 'yahoo'
  | 'yandex'
  | 'naver';

export interface BrowserBookmarkRecord {
  id: string;
  userId: string;
  title: string;
  url: string;
  folder: string;
  faviconUrl: string;
  pinned: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BrowserHistoryRecord {
  id: string;
  userId: string;
  title: string;
  url: string;
  engine: string;
  visitedAt?: Timestamp;
  createdAt?: Timestamp;
}

export interface BrowserPreferencesRecord {
  id: string;
  userId: string;
  theme: BrowserThemePref;
  defaultEngine: BrowserEnginePref;
  adBlockEnabled: boolean;
  syncHistoryEnabled: boolean;
  safeBrowsingEnabled: boolean;
  updatedAt?: Timestamp;
}

const VALID_BROWSER_THEMES = new Set<BrowserThemePref>(['cosmic', 'midnight', 'light']);
const VALID_BROWSER_ENGINES = new Set<BrowserEnginePref>([
  'google',
  'bing',
  'duckduckgo',
  'baidu',
  'yahoo',
  'yandex',
  'naver',
]);

function normalizeSyncBrowserUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().slice(0, 1000);
  if (/^(https?:\/\/|m2m:\/\/).+$/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function buildBrowserHashId(prefix: string, seed: string): string {
  const normalized = seed.replace(/\s+/g, ' ').trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hexHash = (hash >>> 0).toString(36);
  const slug = normalized
    .replace(/^https?:\/\//i, '')
    .replace(/^m2m:\/\//i, 'm2m_')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `${prefix}_${slug || 'site'}_${hexHash}`.slice(0, 96);
}

export async function fetchBrowserBookmarks(
  userId: string
): Promise<BrowserBookmarkRecord[]> {
  if (!userId) return [];
  const path = `users/${userId}/browserBookmarks`;
  try {
    const q = query(
      collection(db, 'users', userId, 'browserBookmarks'),
      where('userId', '==', userId),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as BrowserBookmarkRecord)
      .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveBrowserBookmark(params: {
  userId: string;
  id?: string;
  title: string;
  url: string;
  folder?: string;
  faviconUrl?: string;
  pinned?: boolean;
}): Promise<string | null> {
  const safeUrl = normalizeSyncBrowserUrl(params.url);
  if (!params.userId || !safeUrl) return null;

  const bookmarkId =
    params.id && /^[a-zA-Z0-9_-]{1,128}$/.test(params.id)
      ? params.id
      : buildBrowserHashId('bm', safeUrl);
  const cleanTitle = params.title.replace(/\s+/g, ' ').trim().slice(0, 200) || safeUrl.slice(0, 200);
  const cleanFolder = (params.folder || 'General').replace(/\s+/g, ' ').trim().slice(0, 60) || 'General';
  const cleanFavicon = (params.faviconUrl || '').trim().slice(0, 400);
  const isPinned = Boolean(params.pinned);

  const path = `users/${params.userId}/browserBookmarks/${bookmarkId}`;
  const ref = doc(db, 'users', params.userId, 'browserBookmarks', bookmarkId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: cleanTitle,
        url: safeUrl,
        folder: cleanFolder,
        faviconUrl: cleanFavicon,
        pinned: isPinned,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: bookmarkId,
        userId: params.userId,
        title: cleanTitle,
        url: safeUrl,
        folder: cleanFolder,
        faviconUrl: cleanFavicon,
        pinned: isPinned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return bookmarkId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteBrowserBookmark(
  userId: string,
  bookmarkId: string
): Promise<void> {
  if (!userId || !/^[a-zA-Z0-9_-]{1,128}$/.test(bookmarkId)) return;
  const path = `users/${userId}/browserBookmarks/${bookmarkId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'browserBookmarks', bookmarkId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchBrowserHistory(
  userId: string
): Promise<BrowserHistoryRecord[]> {
  if (!userId) return [];
  const path = `users/${userId}/browserHistory`;
  try {
    const q = query(
      collection(db, 'users', userId, 'browserHistory'),
      where('userId', '==', userId),
      limit(80)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as BrowserHistoryRecord)
      .sort((a, b) => (b.visitedAt?.toMillis() ?? 0) - (a.visitedAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function recordBrowserHistoryEntry(params: {
  userId: string;
  title: string;
  url: string;
  engine?: string;
}): Promise<void> {
  const safeUrl = normalizeSyncBrowserUrl(params.url);
  if (!params.userId || !safeUrl) return;

  const entryId = buildBrowserHashId('bh', safeUrl);
  const cleanTitle = params.title.replace(/\s+/g, ' ').trim().slice(0, 200) || safeUrl.slice(0, 200);
  const cleanEngine = (params.engine || 'google').trim().slice(0, 40);
  const path = `users/${params.userId}/browserHistory/${entryId}`;
  const ref = doc(db, 'users', params.userId, 'browserHistory', entryId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: cleanTitle,
        url: safeUrl,
        engine: cleanEngine,
        visitedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: entryId,
        userId: params.userId,
        title: cleanTitle,
        url: safeUrl,
        engine: cleanEngine,
        visitedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearCloudBrowserHistory(userId: string): Promise<void> {
  if (!userId) return;
  const path = `users/${userId}/browserHistory`;
  try {
    const q = query(
      collection(db, 'users', userId, 'browserHistory'),
      where('userId', '==', userId),
      limit(120)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchBrowserPreferences(
  userId: string
): Promise<BrowserPreferencesRecord | null> {
  if (!userId) return null;
  const path = `users/${userId}/browserPrefs/default`;
  try {
    const snap = await getDoc(doc(db, 'users', userId, 'browserPrefs', 'default'));
    return snap.exists() ? (snap.data() as BrowserPreferencesRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveBrowserPreferences(params: {
  userId: string;
  theme: BrowserThemePref;
  defaultEngine: BrowserEnginePref;
  adBlockEnabled: boolean;
  syncHistoryEnabled: boolean;
  safeBrowsingEnabled: boolean;
}): Promise<void> {
  if (!params.userId) return;
  const safeTheme: BrowserThemePref = VALID_BROWSER_THEMES.has(params.theme) ? params.theme : 'cosmic';
  const safeEngine: BrowserEnginePref = VALID_BROWSER_ENGINES.has(params.defaultEngine)
    ? params.defaultEngine
    : 'google';
  const path = `users/${params.userId}/browserPrefs/default`;
  const ref = doc(db, 'users', params.userId, 'browserPrefs', 'default');

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        theme: safeTheme,
        defaultEngine: safeEngine,
        adBlockEnabled: Boolean(params.adBlockEnabled),
        syncHistoryEnabled: Boolean(params.syncHistoryEnabled),
        safeBrowsingEnabled: Boolean(params.safeBrowsingEnabled),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: 'default',
        userId: params.userId,
        theme: safeTheme,
        defaultEngine: safeEngine,
        adBlockEnabled: Boolean(params.adBlockEnabled),
        syncHistoryEnabled: Boolean(params.syncHistoryEnabled),
        safeBrowsingEnabled: Boolean(params.safeBrowsingEnabled),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- M2M Studio Optional Cloud Project Sync & Version Snapshots ---

export interface CloudStudioProjectRecord {
  id: string;
  userId: string;
  name: string;
  activeWorkspace: string;
  aspectRatio: string;
  canvasWidth: number;
  canvasHeight: number;
  durationSec: number;
  layerCount: number;
  clipCount: number;
  schemaVersion: number;
  snapshotJson: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CloudStudioVersionRecord {
  id: string;
  projectId: string;
  userId: string;
  label: string;
  snapshotJson: string;
  createdAt?: Timestamp;
}

function sanitizeStudioId(raw: string, fallbackPrefix: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean.length >= 1 ? clean : generateSafeId(fallbackPrefix);
}

const VALID_STUDIO_WORKSPACES_SET = new Set([
  'photo_editor',
  'video_editor',
  'ai_photo_editor',
  'ai_video_creator',
  'color_grading',
  'thumbnail_maker',
  'logo_designer',
  'social_design',
  'audio_studio',
  'render_export',
  'my_projects',
  'marketplace',
]);

export async function fetchCloudStudioProjects(
  userId: string
): Promise<CloudStudioProjectRecord[]> {
  if (!userId) return [];
  const path = `users/${userId}/studioProjects`;
  try {
    const q = query(
      collection(db, 'users', userId, 'studioProjects'),
      where('userId', '==', userId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as CloudStudioProjectRecord)
      .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudStudioProject(params: {
  userId: string;
  projectId: string;
  name: string;
  activeWorkspace: string;
  aspectRatio: string;
  canvasWidth: number;
  canvasHeight: number;
  durationSec: number;
  layerCount: number;
  clipCount: number;
  schemaVersion: number;
  snapshotJson: string;
}): Promise<string> {
  if (!params.userId) {
    throw new Error('Sign in to sync M2M Studio projects to the cloud.');
  }
  const safeId = sanitizeStudioId(params.projectId, 'm2mst');
  const safeSnapshot = params.snapshotJson.slice(0, 178000);
  if (params.snapshotJson.length > 178000) {
    throw new Error(
      'Project metadata exceeds cloud sync limit (178 KB). Export full project as .m2mst file or keep local media in browser IndexedDB.'
    );
  }

  const safeWorkspace = VALID_STUDIO_WORKSPACES_SET.has(params.activeWorkspace)
    ? params.activeWorkspace
    : 'photo_editor';
  const payloadFields = {
    name: params.name.trim().slice(0, 160) || 'Untitled M2M Studio Project',
    activeWorkspace: safeWorkspace,
    aspectRatio: (params.aspectRatio || '16:9').trim().slice(0, 20),
    canvasWidth: Math.max(64, Math.min(7680, Math.trunc(params.canvasWidth || 1280))),
    canvasHeight: Math.max(64, Math.min(7680, Math.trunc(params.canvasHeight || 720))),
    durationSec: Math.max(0, Math.min(36000, Number(params.durationSec) || 0)),
    layerCount: Math.max(0, Math.min(500, Math.trunc(params.layerCount || 0))),
    clipCount: Math.max(0, Math.min(1000, Math.trunc(params.clipCount || 0))),
    schemaVersion: Math.max(1, Math.min(20, Math.trunc(params.schemaVersion || 1))),
    snapshotJson: safeSnapshot,
  };

  const path = `users/${params.userId}/studioProjects/${safeId}`;
  const ref = doc(db, 'users', params.userId, 'studioProjects', safeId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...payloadFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: safeId,
        userId: params.userId,
        ...payloadFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudStudioProject(
  userId: string,
  projectId: string
): Promise<void> {
  if (!userId || !/^[a-zA-Z0-9_-]{1,128}$/.test(projectId)) return;
  const path = `users/${userId}/studioProjects/${projectId}`;
  try {
    const versionsSnap = await getDocs(
      query(
        collection(db, 'users', userId, 'studioProjects', projectId, 'versions'),
        where('userId', '==', userId),
        limit(50)
      )
    );
    if (!versionsSnap.empty) {
      const batch = writeBatch(db);
      versionsSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', userId, 'studioProjects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createCloudStudioVersion(params: {
  userId: string;
  projectId: string;
  label: string;
  snapshotJson: string;
}): Promise<string> {
  if (!params.userId || !/^[a-zA-Z0-9_-]{1,128}$/.test(params.projectId)) {
    throw new Error('Invalid project identifier.');
  }
  if (params.snapshotJson.length > 178000) {
    throw new Error('Version snapshot exceeds 178 KB limit.');
  }
  const versionId = generateSafeId('ver');
  const path = `users/${params.userId}/studioProjects/${params.projectId}/versions/${versionId}`;
  try {
    await setDoc(
      doc(db, 'users', params.userId, 'studioProjects', params.projectId, 'versions', versionId),
      {
        id: versionId,
        projectId: params.projectId,
        userId: params.userId,
        label: params.label.trim().slice(0, 120) || 'Snapshot',
        snapshotJson: params.snapshotJson,
        createdAt: serverTimestamp(),
      }
    );
    return versionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchCloudStudioVersions(
  userId: string,
  projectId: string
): Promise<CloudStudioVersionRecord[]> {
  if (!userId || !/^[a-zA-Z0-9_-]{1,128}$/.test(projectId)) return [];
  const path = `users/${userId}/studioProjects/${projectId}/versions`;
  try {
    const q = query(
      collection(db, 'users', userId, 'studioProjects', projectId, 'versions'),
      where('userId', '==', userId),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as CloudStudioVersionRecord)
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// --- M2M Browser Workspaces, Reading List, Encrypted Vault & Admin Telemetry ---

export type BrowserWorkspaceColor = 'blue' | 'violet' | 'emerald' | 'amber' | 'rose' | 'slate';

export interface BrowserWorkspaceRecord {
  id: string;
  userId: string;
  name: string;
  color: BrowserWorkspaceColor;
  tabsJson: string;
  activeTabId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type BrowserReadingNoteKind = 'reading_list' | 'page_note' | 'encrypted_vault';

export interface BrowserReadingNoteRecord {
  id: string;
  userId: string;
  kind: BrowserReadingNoteKind;
  title: string;
  url: string;
  tagsCsv: string;
  contentPayload: string;
  isEncrypted: boolean;
  isRead: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BrowserPlatformConfigRecord {
  id: string;
  latestVersion: string;
  minSupportedVersion: string;
  blockedDomainsCsv: string;
  dohEndpoint: string;
  aiSidebarEnabled: boolean;
  crashReportingEnabled: boolean;
  gdprConsentRequired: boolean;
  maintenanceNotice: string;
  updatedAt?: Timestamp;
}

export interface BrowserTelemetryLogRecord {
  id: string;
  userId: string;
  kind: 'crash' | 'error' | 'security_alert' | 'feedback';
  platform: 'web' | 'windows' | 'macos' | 'linux' | 'android' | 'ios';
  appVersion: string;
  summary: string;
  createdAt?: Timestamp;
}

export const DEFAULT_BROWSER_PLATFORM_CONFIG: BrowserPlatformConfigRecord = {
  id: 'public',
  latestVersion: '2.4.0',
  minSupportedVersion: '2.0.0',
  blockedDomainsCsv: '',
  dohEndpoint: 'https://cloudflare-dns.com/dns-query',
  aiSidebarEnabled: true,
  crashReportingEnabled: true,
  gdprConsentRequired: true,
  maintenanceNotice: '',
};

const VALID_WS_COLORS = new Set<BrowserWorkspaceColor>([
  'blue',
  'violet',
  'emerald',
  'amber',
  'rose',
  'slate',
]);

export async function fetchBrowserWorkspaces(
  userId: string
): Promise<BrowserWorkspaceRecord[]> {
  if (!userId) return [];
  const path = `users/${userId}/browserWorkspaces`;
  try {
    const q = query(
      collection(db, 'users', userId, 'browserWorkspaces'),
      where('userId', '==', userId),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as BrowserWorkspaceRecord)
      .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveBrowserWorkspace(params: {
  userId: string;
  id?: string;
  name: string;
  color: BrowserWorkspaceColor;
  tabsJson: string;
  activeTabId: string;
}): Promise<string> {
  if (!params.userId) throw new Error('Sign in required.');
  if (params.tabsJson.length < 2 || params.tabsJson.length > 31500) {
    throw new Error('Workspace tab snapshot exceeds 31 KB limit.');
  }
  const wsId =
    params.id && /^[a-zA-Z0-9_-]{1,128}$/.test(params.id)
      ? params.id
      : generateSafeId('bws');
  const safeColor: BrowserWorkspaceColor = VALID_WS_COLORS.has(params.color)
    ? params.color
    : 'blue';
  const safeName = params.name.replace(/\s+/g, ' ').trim().slice(0, 80) || 'Workspace';
  const safeActiveId = params.activeTabId.trim().slice(0, 128);
  const path = `users/${params.userId}/browserWorkspaces/${wsId}`;
  const ref = doc(db, 'users', params.userId, 'browserWorkspaces', wsId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: safeName,
        color: safeColor,
        tabsJson: params.tabsJson,
        activeTabId: safeActiveId,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: wsId,
        userId: params.userId,
        name: safeName,
        color: safeColor,
        tabsJson: params.tabsJson,
        activeTabId: safeActiveId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return wsId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteBrowserWorkspace(
  userId: string,
  workspaceId: string
): Promise<void> {
  if (!userId || !/^[a-zA-Z0-9_-]{1,128}$/.test(workspaceId)) return;
  const path = `users/${userId}/browserWorkspaces/${workspaceId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'browserWorkspaces', workspaceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchBrowserReadingNotes(
  userId: string
): Promise<BrowserReadingNoteRecord[]> {
  if (!userId) return [];
  const path = `users/${userId}/browserReadingNotes`;
  try {
    const q = query(
      collection(db, 'users', userId, 'browserReadingNotes'),
      where('userId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as BrowserReadingNoteRecord)
      .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveBrowserReadingNote(params: {
  userId: string;
  id?: string;
  kind: BrowserReadingNoteKind;
  title: string;
  url: string;
  tagsCsv?: string;
  contentPayload: string;
  isEncrypted: boolean;
  isRead?: boolean;
}): Promise<string | null> {
  const safeUrl = normalizeSyncBrowserUrl(params.url) || 'https://m2mai.online/';
  if (!params.userId) return null;
  if (params.contentPayload.length > 15800) {
    throw new Error('Note or encrypted vault payload exceeds 15.8 KB limit.');
  }
  const itemId =
    params.id && /^[a-zA-Z0-9_-]{1,128}$/.test(params.id)
      ? params.id
      : generateSafeId('brn');
  const safeTitle = params.title.replace(/\s+/g, ' ').trim().slice(0, 200) || safeUrl.slice(0, 200);
  const safeTags = (params.tagsCsv || '').trim().slice(0, 200);
  const path = `users/${params.userId}/browserReadingNotes/${itemId}`;
  const ref = doc(db, 'users', params.userId, 'browserReadingNotes', itemId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: safeTitle,
        url: safeUrl,
        tagsCsv: safeTags,
        contentPayload: params.contentPayload.slice(0, 15800),
        isEncrypted: Boolean(params.isEncrypted),
        isRead: Boolean(params.isRead),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: itemId,
        userId: params.userId,
        kind: params.kind,
        title: safeTitle,
        url: safeUrl,
        tagsCsv: safeTags,
        contentPayload: params.contentPayload.slice(0, 15800),
        isEncrypted: Boolean(params.isEncrypted),
        isRead: Boolean(params.isRead),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteBrowserReadingNote(
  userId: string,
  itemId: string
): Promise<void> {
  if (!userId || !/^[a-zA-Z0-9_-]{1,128}$/.test(itemId)) return;
  const path = `users/${userId}/browserReadingNotes/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'browserReadingNotes', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchBrowserPlatformConfig(): Promise<BrowserPlatformConfigRecord> {
  const path = 'browserConfig/public';
  try {
    const snap = await getDoc(doc(db, 'browserConfig', 'public'));
    if (!snap.exists()) return DEFAULT_BROWSER_PLATFORM_CONFIG;
    return {
      ...DEFAULT_BROWSER_PLATFORM_CONFIG,
      ...(snap.data() as Partial<BrowserPlatformConfigRecord>),
    };
  } catch {
    return DEFAULT_BROWSER_PLATFORM_CONFIG;
  }
}

export async function adminSaveBrowserPlatformConfig(
  config: Omit<BrowserPlatformConfigRecord, 'id' | 'updatedAt'>
): Promise<void> {
  const path = 'browserConfig/public';
  const ref = doc(db, 'browserConfig', 'public');
  try {
    await setDoc(ref, {
      id: 'public',
      latestVersion: config.latestVersion.trim().slice(0, 32) || '2.4.0',
      minSupportedVersion: config.minSupportedVersion.trim().slice(0, 32) || '2.0.0',
      blockedDomainsCsv: config.blockedDomainsCsv.trim().slice(0, 8000),
      dohEndpoint: config.dohEndpoint.trim().slice(0, 300),
      aiSidebarEnabled: Boolean(config.aiSidebarEnabled),
      crashReportingEnabled: Boolean(config.crashReportingEnabled),
      gdprConsentRequired: Boolean(config.gdprConsentRequired),
      maintenanceNotice: config.maintenanceNotice.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordBrowserTelemetryLog(params: {
  userId: string;
  kind: BrowserTelemetryLogRecord['kind'];
  platform: BrowserTelemetryLogRecord['platform'];
  appVersion: string;
  summary: string;
}): Promise<void> {
  if (!params.userId || !params.summary.trim()) return;
  const logId = generateSafeId('btl');
  const path = `browserTelemetry/${logId}`;
  try {
    await setDoc(doc(db, 'browserTelemetry', logId), {
      id: logId,
      userId: params.userId,
      kind: params.kind,
      platform: params.platform,
      appVersion: params.appVersion.trim().slice(0, 32) || '2.4.0',
      summary: params.summary.trim().slice(0, 1200),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminListBrowserTelemetryLogs(): Promise<BrowserTelemetryLogRecord[]> {
  const path = 'browserTelemetry';
  try {
    const q = query(
      collection(db, 'browserTelemetry'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as BrowserTelemetryLogRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminDeleteBrowserTelemetryLog(logId: string): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(logId)) return;
  const path = `browserTelemetry/${logId}`;
  try {
    await deleteDoc(doc(db, 'browserTelemetry', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


