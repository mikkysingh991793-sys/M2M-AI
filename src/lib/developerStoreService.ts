import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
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
import { generateSafeId } from './firestoreService';
import type {
  StoreListingItem,
  StorePlatformTarget,
} from '../store/marketplaceCatalog';
import type { DevProductClass } from '../../server/services/developerStoreService';

export interface StoreDeveloperProfile {
  uid: string;
  developerId: string;
  studioName: string;
  contactEmail: string;
  countryCode: string;
  websiteUrl?: string;
  bio?: string;
  registrationPaid: boolean;
  registrationPaymentId?: string;
  registrationReceiptNo?: string;
  status: 'pending' | 'verified' | 'suspended';
  totalApps: number;
  totalGames: number;
  totalDownloads: number;
  activeUsers: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DeveloperPaymentRecord {
  id: string;
  uid: string;
  developerId: string;
  email: string;
  countryCode: string;
  currency: string;
  amount: number;
  paymentMethod: string;
  paymentReference: string;
  receiptNumber: string;
  status: 'pending' | 'payment_submitted' | 'verified' | 'rejected';
  verifiedByServer: boolean;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoreApplicationRecord {
  id: string;
  kind: 'app' | 'game';
  slug: string;
  title: string;
  tagline: string;
  description: string;
  category: string;
  developerId: string;
  developerUid: string;
  developerName: string;
  version: string;
  ageRating: '3+' | '7+' | '12+' | '16+' | '18+';
  platformsCsv: string;
  productClass: DevProductClass;
  iconUrl: string;
  screenshotsCsv?: string;
  packageUrl?: string;
  playStoreUrl?: string;
  appStoreUrl?: string;
  packageFormatLabel?: string;
  packageSizeBytes?: number;
  packageSha256?: string;
  status: 'approved' | 'suspended' | 'removed';
  isFeatured: boolean;
  isTrending?: boolean;
  downloadsCount: number;
  ratingAvg: number;
  ratingCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoreSubmissionRecord {
  id: string;
  kind: 'app' | 'game';
  submissionType: 'new' | 'update';
  targetListingId?: string;
  developerId: string;
  developerUid: string;
  developerName: string;
  productClass: DevProductClass;
  title: string;
  tagline: string;
  description: string;
  category: string;
  version: string;
  changelog?: string;
  ageRating: '3+' | '7+' | '12+' | '16+' | '18+';
  platformsCsv: string;
  compatibilityNote?: string;
  iconUrl: string;
  screenshotsCsv?: string;
  packageUrl?: string;
  packageFileName: string;
  packageSizeBytes: number;
  packageSha256?: string;
  scanStatus: 'pending' | 'passed' | 'flagged';
  scanSummary: string;
  ipOwnershipDeclared: boolean;
  noRealMoneyDeclared: boolean;
  status: 'pending_review' | 'approved' | 'rejected' | 'changes_requested';
  reviewerNotes?: string;
  publishedListingId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoreVersionRecord {
  id: string;
  listingId: string;
  developerUid: string;
  version: string;
  changelog: string;
  packageFileName: string;
  packageSizeBytes: number;
  packageSha256?: string;
  packageUrl?: string;
  scanStatus: 'pending' | 'passed' | 'flagged';
  status: 'pending_review' | 'approved' | 'rejected';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoreReviewRecord {
  id: string;
  listingId: string;
  userId: string;
  displayName: string;
  rating: number;
  comment: string;
  version?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoreReportRecord {
  id: string;
  listingId: string;
  listingTitle: string;
  kind: 'app' | 'game';
  reporterUid: string;
  reporterEmail: string;
  reason: 'copyright_ip' | 'malware_security' | 'inappropriate_content' | 'gambling_violation' | 'broken_package' | 'other';
  details: string;
  status: 'open' | 'investigating' | 'resolved' | 'takedown_executed' | 'dismissed';
  resolutionNotes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoreSupportTicket {
  id: string;
  uid: string;
  email: string;
  subject: string;
  category: 'payment_verification' | 'submission_review' | 'copyright_appeal' | 'technical' | 'general';
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminReply?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoreAuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt?: Timestamp;
}

export interface StoreAnnouncementRecord {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'release' | 'policy';
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export function deterministicClientDevId(uid: string): string {
  let acc = 0;
  for (let i = 0; i < uid.length; i += 1) {
    acc = (acc * 31 + uid.charCodeAt(i)) >>> 0;
  }
  const suffix = acc.toString(16).toUpperCase().padStart(6, '0').slice(0, 8);
  return `M2MDEV-${suffix}`;
}

export function mapStoreApplicationToListing(app: StoreApplicationRecord): StoreListingItem {
  const platforms = app.platformsCsv
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter((p): p is StorePlatformTarget =>
      p === 'android' || p === 'ios' || p === 'web' || p === 'windows' || p === 'macos' || p === 'linux'
    );
  const screenshots = (app.screenshotsCsv || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    id: app.id,
    kind: app.kind,
    slug: app.slug,
    title: app.title,
    tagline: app.tagline,
    description: app.description,
    category: app.category,
    secondaryCategories: [
      ...(app.isFeatured ? ['featured'] : []),
      ...(app.isTrending ? ['trending'] : []),
      'new_releases',
    ],
    developerId: app.developerId,
    developerUid: app.developerUid,
    developerName: app.developerName,
    version: app.version,
    ageRating: app.ageRating,
    platforms: platforms.length > 0 ? platforms : ['web'],
    sourceOrigin: 'm2m_developer',
    playStoreUrl: app.playStoreUrl || undefined,
    appStoreUrl: app.appStoreUrl || undefined,
    webLaunchUrl: app.productClass === 'web' || app.kind === 'game' ? app.packageUrl : undefined,
    directPackageUrl: app.packageUrl || undefined,
    packageFormatLabel: app.packageFormatLabel || `${app.productClass.toUpperCase()} Package`,
    packageSizeLabel: app.packageSizeBytes
      ? `${Math.max(0.1, Math.round((app.packageSizeBytes / (1024 * 1024)) * 10) / 10)} MB`
      : 'Verified Build',
    sha256Preview: app.packageSha256,
    iconUrl: app.iconUrl,
    screenshots: screenshots.length > 0 ? screenshots : [app.iconUrl],
    ratingAvg: app.ratingAvg || 0,
    ratingCount: app.ratingCount || 0,
    downloadsCount: app.downloadsCount || 0,
    activeUsersCount: Math.round((app.downloadsCount || 0) * 0.45),
    isFeatured: app.isFeatured,
    isTrending: Boolean(app.isTrending),
    isNewRelease: true,
    isPopular: (app.downloadsCount || 0) >= 50,
    releaseNotes: `Version ${app.version} verified & published via M2M Developer Console.`,
    compatibilityNote: `Supported: ${app.platformsCsv}`,
    engineOrStack: app.productClass.toUpperCase(),
    status: app.status,
  };
}

// --- Public M2M Store Queries ---

export async function fetchApprovedStoreApplications(): Promise<StoreListingItem[]> {
  const path = 'applications';
  try {
    const q = query(
      collection(db, path),
      where('status', '==', 'approved'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapStoreApplicationToListing(d.data() as StoreApplicationRecord));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeApprovedStoreApplications(
  onUpdate: (items: StoreListingItem[], newlyAddedCount: number) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'applications';
  const q = query(
    collection(db, path),
    where('status', '==', 'approved'),
    limit(150)
  );
  let hasInitialized = false;
  const knownIds = new Set<string>();
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) =>
        mapStoreApplicationToListing(d.data() as StoreApplicationRecord)
      );
      let newlyAddedCount = 0;
      for (const item of items) {
        if (hasInitialized && !knownIds.has(item.id)) {
          newlyAddedCount += 1;
        }
        knownIds.add(item.id);
      }
      hasInitialized = true;
      onUpdate(items, newlyAddedCount);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function fetchActiveAnnouncements(): Promise<StoreAnnouncementRecord[]> {
  const path = 'storeAnnouncements';
  try {
    const q = query(
      collection(db, path),
      where('active', '==', true),
      limit(10)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StoreAnnouncementRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeActiveAnnouncements(
  onUpdate: (items: StoreAnnouncementRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'storeAnnouncements';
  const q = query(
    collection(db, path),
    where('active', '==', true),
    limit(10)
  );
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(snap.docs.map((d) => d.data() as StoreAnnouncementRecord));
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function fetchReviewsForListing(
  kind: 'app' | 'game',
  listingId: string
): Promise<StoreReviewRecord[]> {
  const path = kind === 'game' ? 'gameReviews' : 'appReviews';
  try {
    const q = query(
      collection(db, path),
      where('listingId', '==', listingId),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as StoreReviewRecord)
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchVersionsForListing(
  kind: 'app' | 'game',
  listingId: string
): Promise<StoreVersionRecord[]> {
  const path = kind === 'game' ? 'gameVersions' : 'appVersions';
  try {
    const q = query(
      collection(db, path),
      where('listingId', '==', listingId),
      where('status', '==', 'approved'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as StoreVersionRecord)
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function submitListingReview(params: {
  kind: 'app' | 'game';
  listingId: string;
  userId: string;
  displayName: string;
  rating: number;
  comment: string;
  version?: string;
}): Promise<void> {
  const path = params.kind === 'game' ? 'gameReviews' : 'appReviews';
  const reviewId = `rev_${params.userId.slice(0, 12)}_${params.listingId.slice(0, 24)}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  try {
    const ref = doc(db, path, reviewId);
    const snap = await getDoc(ref);
    const cleanRating = Math.min(5, Math.max(1, Math.round(params.rating)));
    const payload = {
      id: reviewId,
      listingId: params.listingId,
      userId: params.userId,
      displayName: params.displayName.trim().slice(0, 120) || 'M2M User',
      rating: cleanRating,
      comment: params.comment.trim().slice(0, 1200),
      ...(params.version ? { version: params.version.slice(0, 40) } : {}),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, {
        rating: cleanRating,
        comment: payload.comment,
        ...(params.version ? { version: payload.version } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${reviewId}`);
  }
}

export async function recordStoreDownloadEvent(params: {
  listingId: string;
  kind: 'app' | 'game';
  platform: string;
  userId: string;
}): Promise<void> {
  const id = generateSafeId('dl');
  const path = `downloads/${id}`;
  try {
    await setDoc(doc(db, 'downloads', id), {
      id,
      listingId: params.listingId.slice(0, 128),
      kind: params.kind,
      platform: params.platform.slice(0, 32),
      userId: params.userId,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function submitStoreReport(params: {
  listingId: string;
  listingTitle: string;
  kind: 'app' | 'game';
  reporterUid: string;
  reporterEmail: string;
  reason: StoreReportRecord['reason'];
  details: string;
}): Promise<string> {
  const id = generateSafeId('rep');
  try {
    await setDoc(doc(db, 'reports', id), {
      id,
      listingId: params.listingId.slice(0, 128),
      listingTitle: params.listingTitle.slice(0, 140),
      kind: params.kind,
      reporterUid: params.reporterUid,
      reporterEmail: params.reporterEmail.slice(0, 200),
      reason: params.reason,
      details: params.details.trim().slice(0, 4000),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${id}`);
  }
}

// --- Developer Console Queries & Writes ---

export async function fetchStoreDeveloperProfile(
  uid: string
): Promise<StoreDeveloperProfile | null> {
  const path = `developerProfiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'developerProfiles', uid));
    return snap.exists() ? (snap.data() as StoreDeveloperProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchMyDeveloperPayments(uid: string): Promise<DeveloperPaymentRecord[]> {
  const path = 'developerPayments';
  try {
    const q = query(
      collection(db, path),
      where('uid', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DeveloperPaymentRecord)
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchMySubmissions(uid: string): Promise<StoreSubmissionRecord[]> {
  const path = 'submissions';
  try {
    const q = query(
      collection(db, path),
      where('developerUid', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as StoreSubmissionRecord)
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchMyPublishedApplications(uid: string): Promise<StoreApplicationRecord[]> {
  const path = 'applications';
  try {
    const q = query(
      collection(db, path),
      where('developerUid', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as StoreApplicationRecord)
      .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchMySupportTickets(uid: string): Promise<StoreSupportTicket[]> {
  const path = 'supportTickets';
  try {
    const q = query(
      collection(db, path),
      where('uid', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as StoreSupportTicket)
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveDeveloperProfileDraft(params: {
  uid: string;
  developerId: string;
  studioName: string;
  contactEmail: string;
  countryCode: string;
  websiteUrl?: string;
  bio?: string;
  isAdminCaller?: boolean;
}): Promise<void> {
  const path = `developerProfiles/${params.uid}`;
  try {
    const ref = doc(db, 'developerProfiles', params.uid);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        studioName: params.studioName.trim().slice(0, 120),
        contactEmail: params.contactEmail.trim().slice(0, 200),
        countryCode: params.countryCode.trim().toUpperCase().slice(0, 10),
        websiteUrl: (params.websiteUrl || '').trim().slice(0, 300),
        bio: (params.bio || '').trim().slice(0, 600),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: params.uid,
        developerId: params.developerId,
        studioName: params.studioName.trim().slice(0, 120),
        contactEmail: params.contactEmail.trim().slice(0, 200),
        countryCode: params.countryCode.trim().toUpperCase().slice(0, 10),
        websiteUrl: (params.websiteUrl || '').trim().slice(0, 300),
        bio: (params.bio || '').trim().slice(0, 600),
        registrationPaid: params.isAdminCaller ? true : false,
        status: params.isAdminCaller ? 'verified' : 'pending',
        totalApps: 0,
        totalGames: 0,
        totalDownloads: 0,
        activeUsers: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function recordDeveloperPaymentSubmission(params: {
  uid: string;
  developerId: string;
  email: string;
  countryCode: string;
  currency: string;
  amount: number;
  paymentMethod: string;
  paymentReference: string;
  receiptNumber: string;
  serverVerifiedStripe?: boolean;
  isAdminCaller?: boolean;
}): Promise<string> {
  const paymentId = generateSafeId('devpay');
  const path = `developerPayments/${paymentId}`;
  try {
    const canActivateDirectly = Boolean(params.isAdminCaller);
    await setDoc(doc(db, 'developerPayments', paymentId), {
      id: paymentId,
      uid: params.uid,
      developerId: params.developerId,
      email: params.email.trim().slice(0, 200),
      countryCode: params.countryCode.trim().toUpperCase().slice(0, 10),
      currency: params.currency.trim().toUpperCase().slice(0, 5),
      amount: params.amount,
      paymentMethod: params.paymentMethod.slice(0, 40),
      paymentReference: params.paymentReference.trim().slice(0, 120),
      receiptNumber: params.receiptNumber.trim().slice(0, 64),
      status: canActivateDirectly ? 'verified' : 'payment_submitted',
      verifiedByServer: canActivateDirectly ? Boolean(params.serverVerifiedStripe || true) : false,
      notes: params.serverVerifiedStripe
        ? 'Stripe one-time registration session verified server-side.'
        : 'Regional / transfer reference submitted for verification.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return paymentId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function createUnifiedStoreSubmission(params: {
  kind: 'app' | 'game';
  submissionType: 'new' | 'update';
  targetListingId?: string;
  developerId: string;
  developerUid: string;
  developerName: string;
  productClass: DevProductClass;
  title: string;
  tagline: string;
  description: string;
  category: string;
  version: string;
  changelog?: string;
  ageRating: '3+' | '7+' | '12+' | '16+' | '18+';
  platformsCsv: string;
  compatibilityNote?: string;
  iconUrl: string;
  screenshotsCsv?: string;
  packageUrl?: string;
  packageFileName: string;
  packageSizeBytes: number;
  packageSha256?: string;
  scanStatus: 'pending' | 'passed' | 'flagged';
  scanSummary: string;
}): Promise<string> {
  const id = generateSafeId('sub');
  try {
    await setDoc(doc(db, 'submissions', id), {
      id,
      kind: params.kind,
      submissionType: params.submissionType,
      ...(params.targetListingId ? { targetListingId: params.targetListingId } : {}),
      developerId: params.developerId,
      developerUid: params.developerUid,
      developerName: params.developerName.trim().slice(0, 120),
      productClass: params.productClass,
      title: params.title.trim().slice(0, 120),
      tagline: params.tagline.trim().slice(0, 200),
      description: params.description.trim().slice(0, 4000),
      category: params.category.trim().slice(0, 60),
      version: params.version.trim().slice(0, 40),
      ...(params.changelog ? { changelog: params.changelog.trim().slice(0, 1000) } : {}),
      ageRating: params.ageRating,
      platformsCsv: params.platformsCsv.trim().slice(0, 200),
      ...(params.compatibilityNote ? { compatibilityNote: params.compatibilityNote.trim().slice(0, 300) } : {}),
      iconUrl: params.iconUrl.trim().slice(0, 500),
      ...(params.screenshotsCsv ? { screenshotsCsv: params.screenshotsCsv.trim().slice(0, 2000) } : {}),
      ...(params.packageUrl ? { packageUrl: params.packageUrl.trim().slice(0, 500) } : {}),
      packageFileName: params.packageFileName.trim().slice(0, 180),
      packageSizeBytes: Math.max(0, Math.trunc(params.packageSizeBytes)),
      ...(params.packageSha256 ? { packageSha256: params.packageSha256.slice(0, 128) } : {}),
      scanStatus: params.scanStatus,
      scanSummary: params.scanSummary.slice(0, 1000),
      ipOwnershipDeclared: true,
      noRealMoneyDeclared: true,
      status: 'pending_review',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `submissions/${id}`);
  }
}

export async function createSupportTicket(params: {
  uid: string;
  email: string;
  subject: string;
  category: StoreSupportTicket['category'];
  message: string;
}): Promise<string> {
  const id = generateSafeId('tkt');
  try {
    await setDoc(doc(db, 'supportTickets', id), {
      id,
      uid: params.uid,
      email: params.email.trim().slice(0, 200),
      subject: params.subject.trim().slice(0, 180),
      category: params.category,
      message: params.message.trim().slice(0, 4000),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `supportTickets/${id}`);
  }
}

// --- Admin Console Operations ---

export async function adminListAllDeveloperProfiles(): Promise<StoreDeveloperProfile[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'developerProfiles'), orderBy('updatedAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => d.data() as StoreDeveloperProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'developerProfiles');
  }
}

export async function adminListAllDeveloperPayments(): Promise<DeveloperPaymentRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'developerPayments'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => d.data() as DeveloperPaymentRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'developerPayments');
  }
}

export async function adminListAllSubmissions(): Promise<StoreSubmissionRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'submissions'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => d.data() as StoreSubmissionRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'submissions');
  }
}

export async function adminListAllApplications(): Promise<StoreApplicationRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'applications'), orderBy('updatedAt', 'desc'), limit(120))
    );
    return snap.docs.map((d) => d.data() as StoreApplicationRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'applications');
  }
}

export async function adminListAllStoreReports(): Promise<StoreReportRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => d.data() as StoreReportRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'reports');
  }
}

export async function adminListAllSupportTickets(): Promise<StoreSupportTicket[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'supportTickets'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => d.data() as StoreSupportTicket);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'supportTickets');
  }
}

export async function adminListStoreAuditLogs(): Promise<StoreAuditLogRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(120))
    );
    return snap.docs.map((d) => d.data() as StoreAuditLogRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auditLogs');
  }
}

export async function adminVerifyPaymentAndActivateDeveloper(params: {
  payment: DeveloperPaymentRecord;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  try {
    const profileRef = doc(db, 'developerProfiles', params.payment.uid);
    const existingProfile = await getDoc(profileRef);
    const batch = writeBatch(db);
    batch.update(doc(db, 'developerPayments', params.payment.id), {
      status: 'verified',
      verifiedByServer: true,
      notes: 'Verified and activated by administrator.',
      updatedAt: serverTimestamp(),
    });

    if (existingProfile.exists()) {
      batch.update(profileRef, {
        registrationPaid: true,
        registrationPaymentId: params.payment.id,
        registrationReceiptNo: params.payment.receiptNumber,
        status: 'verified',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(profileRef, {
        uid: params.payment.uid,
        developerId: params.payment.developerId,
        studioName: params.payment.email.split('@')[0] || 'Verified Studio',
        contactEmail: params.payment.email,
        countryCode: params.payment.countryCode,
        registrationPaid: true,
        registrationPaymentId: params.payment.id,
        registrationReceiptNo: params.payment.receiptNumber,
        status: 'verified',
        totalApps: 0,
        totalGames: 0,
        totalDownloads: 0,
        activeUsers: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const logId = generateSafeId('aud');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'VERIFY_DEV_PAYMENT',
      targetType: 'developerPayment',
      targetId: params.payment.id,
      summary: `Verified ${params.payment.currency} ${params.payment.amount} fee & activated ${params.payment.developerId}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `developerPayments/${params.payment.id}`);
  }
}

export async function adminSetDeveloperProfileStatus(params: {
  uid: string;
  status: 'pending' | 'verified' | 'suspended';
  registrationPaid?: boolean;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'developerProfiles', params.uid), {
      status: params.status,
      ...(typeof params.registrationPaid === 'boolean'
        ? { registrationPaid: params.registrationPaid }
        : {}),
      updatedAt: serverTimestamp(),
    });
    const logId = generateSafeId('aud');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: `DEV_STATUS_${params.status.toUpperCase()}`,
      targetType: 'developerProfile',
      targetId: params.uid,
      summary: `Set developer ${params.uid} status to ${params.status}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `developerProfiles/${params.uid}`);
  }
}

export async function adminApproveAndPublishStoreSubmission(params: {
  submission: StoreSubmissionRecord;
  actorUid: string;
  actorEmail: string;
  isFeatured?: boolean;
}): Promise<string> {
  const isUpdate = Boolean(
    params.submission.submissionType === 'update' && params.submission.targetListingId
  );
  const listingId = isUpdate
    ? (params.submission.targetListingId as string)
    : `${params.submission.kind}_${params.submission.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const slug =
    params.submission.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80) || listingId;

  const versionId = generateSafeId('ver');
  const versionCollection = params.submission.kind === 'game' ? 'gameVersions' : 'appVersions';

  try {
    const appRef = doc(db, 'applications', listingId);
    const existingAppSnap = isUpdate ? await getDoc(appRef) : null;
    const devProfileRef = doc(db, 'developerProfiles', params.submission.developerUid);
    const devProfileSnap = await getDoc(devProfileRef);

    const batch = writeBatch(db);
    const sharedFields = {
      id: listingId,
      kind: params.submission.kind,
      slug,
      title: params.submission.title,
      tagline: params.submission.tagline,
      description: params.submission.description,
      category: params.submission.category,
      developerId: params.submission.developerId,
      developerUid: params.submission.developerUid,
      developerName: params.submission.developerName,
      version: params.submission.version,
      ageRating: params.submission.ageRating,
      platformsCsv: params.submission.platformsCsv,
      productClass: params.submission.productClass,
      iconUrl: params.submission.iconUrl,
      ...(params.submission.screenshotsCsv ? { screenshotsCsv: params.submission.screenshotsCsv } : {}),
      ...(params.submission.packageUrl ? { packageUrl: params.submission.packageUrl } : {}),
      packageFormatLabel: `${params.submission.productClass.toUpperCase()} (${params.submission.packageFileName})`,
      packageSizeBytes: params.submission.packageSizeBytes,
      ...(params.submission.packageSha256 ? { packageSha256: params.submission.packageSha256 } : {}),
      status: 'approved' as const,
      ...(typeof params.isFeatured === 'boolean' ? { isFeatured: params.isFeatured } : {}),
      isTrending: true,
      updatedAt: serverTimestamp(),
    };

    if (isUpdate && existingAppSnap?.exists()) {
      batch.update(appRef, sharedFields);
    } else {
      batch.set(appRef, {
        ...sharedFields,
        isFeatured: Boolean(params.isFeatured),
        downloadsCount: 0,
        ratingAvg: 5,
        ratingCount: 0,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, versionCollection, versionId), {
      id: versionId,
      listingId,
      developerUid: params.submission.developerUid,
      version: params.submission.version,
      changelog: params.submission.changelog || `Published version ${params.submission.version}`,
      packageFileName: params.submission.packageFileName,
      packageSizeBytes: params.submission.packageSizeBytes,
      ...(params.submission.packageSha256 ? { packageSha256: params.submission.packageSha256 } : {}),
      ...(params.submission.packageUrl ? { packageUrl: params.submission.packageUrl } : {}),
      scanStatus: 'passed',
      status: 'approved',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'submissions', params.submission.id), {
      status: 'approved',
      publishedListingId: listingId,
      reviewerNotes: `Approved & published to M2M Store as ${listingId}`,
      updatedAt: serverTimestamp(),
    });

    if (!isUpdate && devProfileSnap.exists()) {
      batch.update(devProfileRef, {
        ...(params.submission.kind === 'app'
          ? { totalApps: increment(1) }
          : { totalGames: increment(1) }),
        updatedAt: serverTimestamp(),
      });
    }

    const logId = generateSafeId('aud');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: isUpdate ? 'APPROVE_UPDATE' : 'APPROVE_SUBMISSION',
      targetType: 'submission',
      targetId: params.submission.id,
      summary: `Approved ${params.submission.kind} "${params.submission.title}" v${params.submission.version} -> ${listingId}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return listingId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `submissions/${params.submission.id}`);
  }
}

export async function adminRejectStoreSubmission(params: {
  submission: StoreSubmissionRecord;
  notes: string;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'submissions', params.submission.id), {
      status: 'rejected',
      reviewerNotes: params.notes.trim().slice(0, 1000) || 'Rejected for security or policy violation.',
      updatedAt: serverTimestamp(),
    });
    const logId = generateSafeId('aud');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'REJECT_SUBMISSION',
      targetType: 'submission',
      targetId: params.submission.id,
      summary: `Rejected "${params.submission.title}": ${params.notes.slice(0, 200)}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `submissions/${params.submission.id}`);
  }
}

export async function adminUpdateApplicationListing(params: {
  listingId: string;
  status?: 'approved' | 'suspended' | 'removed';
  isFeatured?: boolean;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (params.status) patch.status = params.status;
    if (typeof params.isFeatured === 'boolean') patch.isFeatured = params.isFeatured;
    batch.update(doc(db, 'applications', params.listingId), patch);

    const logId = generateSafeId('aud');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'UPDATE_STORE_LISTING',
      targetType: 'application',
      targetId: params.listingId,
      summary: `Updated ${params.listingId} (${params.status || ''} featured=${String(params.isFeatured)})`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `applications/${params.listingId}`);
  }
}

export async function adminResolveStoreReport(params: {
  reportId: string;
  status: StoreReportRecord['status'];
  resolutionNotes: string;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'reports', params.reportId), {
      status: params.status,
      resolutionNotes: params.resolutionNotes.trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
    const logId = generateSafeId('aud');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'RESOLVE_REPORT',
      targetType: 'report',
      targetId: params.reportId,
      summary: `Marked report ${params.reportId} as ${params.status}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reports/${params.reportId}`);
  }
}

export async function adminReplySupportTicket(params: {
  ticketId: string;
  status: StoreSupportTicket['status'];
  adminReply: string;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'supportTickets', params.ticketId), {
      status: params.status,
      adminReply: params.adminReply.trim().slice(0, 2000),
      updatedAt: serverTimestamp(),
    });
    const logId = generateSafeId('aud');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'REPLY_SUPPORT_TICKET',
      targetType: 'supportTicket',
      targetId: params.ticketId,
      summary: `Updated ticket ${params.ticketId} -> ${params.status}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `supportTickets/${params.ticketId}`);
  }
}

export async function adminCreateAnnouncement(params: {
  title: string;
  body: string;
  severity: StoreAnnouncementRecord['severity'];
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  const id = generateSafeId('ann');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'storeAnnouncements', id), {
      id,
      title: params.title.trim().slice(0, 160),
      body: params.body.trim().slice(0, 1200),
      severity: params.severity,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const logId = generateSafeId('aud');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'PUBLISH_ANNOUNCEMENT',
      targetType: 'storeAnnouncement',
      targetId: id,
      summary: `Published announcement: ${params.title.slice(0, 120)}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `storeAnnouncements/${id}`);
  }
}
