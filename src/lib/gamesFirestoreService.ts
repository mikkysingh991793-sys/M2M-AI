import {
  collection,
  doc,
  getDoc,
  getDocs,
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
import type { AgeRating, GameCategoryId, GameEngineType, GamesHubItem } from '../games/gamesCatalog';

export interface ApprovedFirestoreGameRecord {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  category: GameCategoryId;
  engine: GameEngineType;
  ageRating: AgeRating;
  platforms: string;
  developerUid: string;
  developerName: string;
  thumbnailUrl: string;
  builtInKey?: string;
  launchUrl?: string;
  status: 'approved' | 'suspended' | 'removed';
  isFeatured: boolean;
  isKidsSafe: boolean;
  noRealMoneyCertified: boolean;
  playCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DeveloperProfileRecord {
  uid: string;
  studioName: string;
  contactEmail: string;
  websiteUrl?: string;
  developerAgreementAccepted: boolean;
  noRealMoneyPledgeAccepted: boolean;
  status: 'pending' | 'verified' | 'suspended';
  totalSubmissions: number;
  approvedGamesCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GameSubmissionRecord {
  id: string;
  developerUid: string;
  developerName: string;
  title: string;
  tagline: string;
  description: string;
  category: GameCategoryId;
  engine: GameEngineType;
  ageRating: AgeRating;
  platforms: string;
  thumbnailUrl: string;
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
  publishedGameId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserGameProgressRecord {
  gameId: string;
  userId: string;
  gameTitle: string;
  isFavorite: boolean;
  playCount: number;
  bestScore: number;
  achievementsCsv: string;
  lastPlayedAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GameLeaderboardRecord {
  uid: string;
  gameId: string;
  displayName: string;
  score: number;
  levelReached: number;
  mode: 'single' | 'multiplayer';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GameReportRecord {
  id: string;
  gameId: string;
  gameTitle: string;
  reporterUid: string;
  reporterEmail: string;
  reason: 'bug' | 'inappropriate_content' | 'copyright_ip' | 'child_safety' | 'security_malware' | 'support_feedback';
  details: string;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  resolutionNotes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GamesPlatformConfig {
  adsEnabled: boolean;
  adsensePublisherId: string;
  adsenseSlotBanner: string;
  adsenseSlotInterstitial: string;
  admobAndroidAppId: string;
  admobIosAppId: string;
  kidsModeStrictNonPersonalized: boolean;
  interstitialCooldownSec: number;
  maintenanceMode: boolean;
  grievanceOfficerName: string;
  grievanceOfficerEmail: string;
  updatedAt?: Timestamp;
}

export interface GamesAuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt?: Timestamp;
}

export const DEFAULT_GAMES_PLATFORM_CONFIG: GamesPlatformConfig = {
  adsEnabled: false,
  adsensePublisherId: (import.meta.env.VITE_ADSENSE_PUBLISHER_ID as string | undefined) || '',
  adsenseSlotBanner: (import.meta.env.VITE_ADSENSE_SLOT_BANNER as string | undefined) || '',
  adsenseSlotInterstitial: (import.meta.env.VITE_ADSENSE_SLOT_INTERSTITIAL as string | undefined) || '',
  admobAndroidAppId: (import.meta.env.VITE_ADMOB_ANDROID_APP_ID as string | undefined) || '',
  admobIosAppId: (import.meta.env.VITE_ADMOB_IOS_APP_ID as string | undefined) || '',
  kidsModeStrictNonPersonalized: true,
  interstitialCooldownSec: 90,
  maintenanceMode: false,
  grievanceOfficerName: 'M2M Trust & Compliance Desk',
  grievanceOfficerEmail: 'mikkysingh991793@gmail.com',
};

function sanitizeDocId(raw: string, prefix: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean.length >= 1 ? clean : generateSafeId(prefix);
}

function mapApprovedGameDoc(data: ApprovedFirestoreGameRecord): GamesHubItem {
  return {
    id: data.id,
    slug: data.slug,
    title: data.title,
    tagline: data.tagline,
    description: data.description,
    category: data.category,
    secondaryCategories: [],
    engine: data.engine,
    ageRating: data.ageRating,
    platforms: data.platforms,
    developerUid: data.developerUid,
    developerName: data.developerName,
    thumbnailUrl: data.thumbnailUrl || '/src/assets/images/games_hub_hero_1797509670721.jpg',
    builtInKey: data.builtInKey,
    launchUrl: data.launchUrl,
    status: data.status,
    isFeatured: data.isFeatured,
    isKidsSafe: data.isKidsSafe,
    noRealMoneyCertified: data.noRealMoneyCertified,
    playCount: data.playCount,
    controlsHint: 'Runs inside isolated M2M Sandbox container',
  };
}

export async function fetchApprovedCommunityGames(): Promise<GamesHubItem[]> {
  const path = 'games';
  try {
    const q = query(
      collection(db, 'games'),
      where('status', '==', 'approved'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapApprovedGameDoc(d.data() as ApprovedFirestoreGameRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeApprovedCommunityGames(
  onUpdate: (items: GamesHubItem[], newlyAddedCount: number) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'games'),
    where('status', '==', 'approved'),
    limit(100)
  );
  let hasInitialized = false;
  const knownIds = new Set<string>();
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) =>
        mapApprovedGameDoc(d.data() as ApprovedFirestoreGameRecord)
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

export async function fetchUserGameProgressMap(
  userId: string
): Promise<Record<string, UserGameProgressRecord>> {
  if (!userId) return {};
  const path = `users/${userId}/gameProgress`;
  try {
    const q = query(
      collection(db, 'users', userId, 'gameProgress'),
      where('userId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    const map: Record<string, UserGameProgressRecord> = {};
    snap.docs.forEach((d) => {
      const item = d.data() as UserGameProgressRecord;
      map[item.gameId] = item;
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleUserGameFavorite(params: {
  userId: string;
  gameId: string;
  gameTitle: string;
  nextFavorite: boolean;
}): Promise<void> {
  const cleanGameId = sanitizeDocId(params.gameId, 'game');
  const path = `users/${params.userId}/gameProgress/${cleanGameId}`;
  const ref = doc(db, 'users', params.userId, 'gameProgress', cleanGameId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        gameTitle: params.gameTitle.trim().slice(0, 120) || 'M2M Game',
        isFavorite: Boolean(params.nextFavorite),
        lastPlayedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        gameId: cleanGameId,
        userId: params.userId,
        gameTitle: params.gameTitle.trim().slice(0, 120) || 'M2M Game',
        isFavorite: Boolean(params.nextFavorite),
        playCount: 0,
        bestScore: 0,
        achievementsCsv: '',
        lastPlayedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordUserGameSessionResult(params: {
  userId: string;
  displayName: string;
  gameId: string;
  gameTitle: string;
  score: number;
  levelReached: number;
  mode?: 'single' | 'multiplayer';
}): Promise<{ bestScore: number; achievements: string[] }> {
  const cleanGameId = sanitizeDocId(params.gameId, 'game');
  const cleanScore = Math.max(0, Math.min(100_000_000, Math.trunc(Number(params.score) || 0)));
  const cleanLevel = Math.max(1, Math.min(10000, Math.trunc(Number(params.levelReached) || 1)));
  const progressPath = `users/${params.userId}/gameProgress/${cleanGameId}`;
  const progressRef = doc(db, 'users', params.userId, 'gameProgress', cleanGameId);

  let nextBest = cleanScore;
  let achievementsList: string[] = [];

  try {
    const snap = await getDoc(progressRef);
    const existing = snap.exists() ? (snap.data() as UserGameProgressRecord) : null;
    const prevPlays = existing?.playCount ?? 0;
    const nextPlays = Math.min(1_000_000, prevPlays + 1);
    nextBest = Math.max(existing?.bestScore ?? 0, cleanScore);

    const unlocked = new Set(
      (existing?.achievementsCsv || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
    if (nextPlays >= 1) unlocked.add('first_launch');
    if (nextPlays >= 5) unlocked.add('veteran_5');
    if (nextBest >= 500) unlocked.add('score_500');
    if (nextBest >= 2500) unlocked.add('score_2500');
    if (nextBest >= 5000) unlocked.add('score_5000');

    achievementsList = Array.from(unlocked);
    const achievementsCsv = achievementsList.join(',').slice(0, 500);

    if (existing) {
      await updateDoc(progressRef, {
        gameTitle: params.gameTitle.trim().slice(0, 120) || 'M2M Game',
        playCount: nextPlays,
        bestScore: nextBest,
        achievementsCsv,
        lastPlayedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(progressRef, {
        gameId: cleanGameId,
        userId: params.userId,
        gameTitle: params.gameTitle.trim().slice(0, 120) || 'M2M Game',
        isFavorite: false,
        playCount: nextPlays,
        bestScore: nextBest,
        achievementsCsv,
        lastPlayedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, progressPath);
  }

  // Update high-score leaderboard entry monotonically
  if (cleanScore > 0) {
    const lbPath = `games/${cleanGameId}/leaderboard/${params.userId}`;
    const lbRef = doc(db, 'games', cleanGameId, 'leaderboard', params.userId);
    try {
      const lbSnap = await getDoc(lbRef);
      const cleanName = params.displayName.trim().slice(0, 120) || 'Player';
      if (lbSnap.exists()) {
        const existingLb = lbSnap.data() as GameLeaderboardRecord;
        const bestScore = Math.max(existingLb.score || 0, cleanScore);
        const bestLevel = Math.max(existingLb.levelReached || 1, cleanLevel);
        if (bestScore > (existingLb.score || 0) || bestLevel > (existingLb.levelReached || 1)) {
          await updateDoc(lbRef, {
            displayName: cleanName,
            score: bestScore,
            levelReached: bestLevel,
            mode: params.mode || 'single',
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        await setDoc(lbRef, {
          uid: params.userId,
          gameId: cleanGameId,
          displayName: cleanName,
          score: cleanScore,
          levelReached: cleanLevel,
          mode: params.mode || 'single',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, lbPath);
    }
  }

  return { bestScore: nextBest, achievements: achievementsList };
}

export async function fetchGameLeaderboard(gameId: string): Promise<GameLeaderboardRecord[]> {
  const cleanGameId = sanitizeDocId(gameId, 'game');
  const path = `games/${cleanGameId}/leaderboard`;
  try {
    const q = query(
      collection(db, 'games', cleanGameId, 'leaderboard'),
      orderBy('score', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as GameLeaderboardRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchDeveloperProfile(uid: string): Promise<DeveloperProfileRecord | null> {
  if (!uid) return null;
  const path = `developers/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'developers', uid));
    return snap.exists() ? (snap.data() as DeveloperProfileRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function registerOrUpdateDeveloperProfile(params: {
  uid: string;
  studioName: string;
  contactEmail: string;
  websiteUrl?: string;
}): Promise<DeveloperProfileRecord> {
  const path = `developers/${params.uid}`;
  const ref = doc(db, 'developers', params.uid);
  const cleanStudio = params.studioName.trim().slice(0, 120);
  const cleanEmail = params.contactEmail.trim().slice(0, 200);
  const cleanUrl = (params.websiteUrl || '').trim().slice(0, 300);

  if (cleanStudio.length < 2) throw new Error('Studio name must be at least 2 characters.');
  if (!cleanEmail.includes('@')) throw new Error('Valid contact email is required.');

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        studioName: cleanStudio,
        contactEmail: cleanEmail,
        websiteUrl: cleanUrl,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: params.uid,
        studioName: cleanStudio,
        contactEmail: cleanEmail,
        websiteUrl: cleanUrl,
        developerAgreementAccepted: true,
        noRealMoneyPledgeAccepted: true,
        status: 'pending',
        totalSubmissions: 0,
        approvedGamesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const fresh = await getDoc(ref);
    return fresh.data() as DeveloperProfileRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitGameForAdminReview(params: {
  developerUid: string;
  developerName: string;
  title: string;
  tagline: string;
  description: string;
  category: GameCategoryId;
  engine: GameEngineType;
  ageRating: AgeRating;
  platforms: string;
  thumbnailUrl: string;
  packageUrl?: string;
  packageFileName: string;
  packageSizeBytes: number;
  packageSha256: string;
  scanStatus: 'pending' | 'passed' | 'flagged';
  scanSummary: string;
}): Promise<string> {
  const id = generateSafeId('gsub');
  const path = `gameSubmissions/${id}`;
  try {
    await setDoc(doc(db, 'gameSubmissions', id), {
      id,
      developerUid: params.developerUid,
      developerName: params.developerName.trim().slice(0, 120),
      title: params.title.trim().slice(0, 120),
      tagline: params.tagline.trim().slice(0, 200),
      description: params.description.trim().slice(0, 4000),
      category: params.category,
      engine: params.engine,
      ageRating: params.ageRating,
      platforms: params.platforms.trim().slice(0, 200) || 'Web',
      thumbnailUrl: params.thumbnailUrl.trim().slice(0, 500),
      ...(params.packageUrl ? { packageUrl: params.packageUrl.trim().slice(0, 500) } : {}),
      packageFileName: params.packageFileName.trim().slice(0, 180),
      packageSizeBytes: Math.max(0, Math.min(104_857_600, Math.trunc(params.packageSizeBytes))),
      packageSha256: params.packageSha256.trim().slice(0, 128),
      scanStatus: params.scanStatus,
      scanSummary: params.scanSummary.trim().slice(0, 1000),
      ipOwnershipDeclared: true,
      noRealMoneyDeclared: true,
      status: 'pending_review',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchDeveloperSubmissions(uid: string): Promise<GameSubmissionRecord[]> {
  if (!uid) return [];
  const path = 'gameSubmissions';
  try {
    const q = query(
      collection(db, 'gameSubmissions'),
      where('developerUid', '==', uid),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as GameSubmissionRecord)
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitGameReport(params: {
  gameId: string;
  gameTitle: string;
  reporterUid: string;
  reporterEmail: string;
  reason: GameReportRecord['reason'];
  details: string;
}): Promise<string> {
  const id = generateSafeId('grep');
  const path = `gameReports/${id}`;
  try {
    await setDoc(doc(db, 'gameReports', id), {
      id,
      gameId: params.gameId.trim().slice(0, 128),
      gameTitle: params.gameTitle.trim().slice(0, 120),
      reporterUid: params.reporterUid,
      reporterEmail: params.reporterEmail.trim().slice(0, 200),
      reason: params.reason,
      details: params.details.trim().slice(0, 4000),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchMyGameReports(uid: string): Promise<GameReportRecord[]> {
  if (!uid) return [];
  const path = 'gameReports';
  try {
    const q = query(
      collection(db, 'gameReports'),
      where('reporterUid', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as GameReportRecord)
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchGamesPlatformConfig(): Promise<GamesPlatformConfig> {
  try {
    const snap = await getDoc(doc(db, 'gamesConfig', 'public'));
    if (!snap.exists()) return { ...DEFAULT_GAMES_PLATFORM_CONFIG };
    return {
      ...DEFAULT_GAMES_PLATFORM_CONFIG,
      ...(snap.data() as Partial<GamesPlatformConfig>),
    };
  } catch {
    return { ...DEFAULT_GAMES_PLATFORM_CONFIG };
  }
}

// --- Admin Moderation, Approvals, Ad Settings & Immutable Audit Logs ---

export async function adminAppendGamesAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const id = generateSafeId('gaudit');
  const path = `gamesAuditLogs/${id}`;
  try {
    await setDoc(doc(db, 'gamesAuditLogs', id), {
      id,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail.trim().slice(0, 200),
      action: params.action.trim().slice(0, 80),
      targetType: params.targetType.trim().slice(0, 60),
      targetId: params.targetId.trim().slice(0, 128),
      summary: params.summary.trim().slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminListGameSubmissions(): Promise<GameSubmissionRecord[]> {
  const path = 'gameSubmissions';
  try {
    const q = query(collection(db, 'gameSubmissions'), orderBy('createdAt', 'desc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as GameSubmissionRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListAllGamesCatalog(): Promise<ApprovedFirestoreGameRecord[]> {
  const path = 'games';
  try {
    const q = query(collection(db, 'games'), orderBy('createdAt', 'desc'), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ApprovedFirestoreGameRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListDevelopers(): Promise<DeveloperProfileRecord[]> {
  const path = 'developers';
  try {
    const q = query(collection(db, 'developers'), orderBy('createdAt', 'desc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DeveloperProfileRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListGameReports(): Promise<GameReportRecord[]> {
  const path = 'gameReports';
  try {
    const q = query(collection(db, 'gameReports'), orderBy('createdAt', 'desc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as GameReportRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListGamesAuditLogs(): Promise<GamesAuditLogRecord[]> {
  const path = 'gamesAuditLogs';
  try {
    const q = query(collection(db, 'gamesAuditLogs'), orderBy('createdAt', 'desc'), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as GamesAuditLogRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminApproveAndPublishSubmission(params: {
  submission: GameSubmissionRecord;
  actorUid: string;
  actorEmail: string;
  reviewerNotes?: string;
}): Promise<string> {
  const sub = params.submission;
  const slugBase = sub.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'game';
  const gameId = sub.publishedGameId || sanitizeDocId(`game_${slugBase}_${sub.id.slice(-6)}`, 'game');
  const slug = `${slugBase}-${sub.id.slice(-5).toLowerCase()}`.replace(/[^a-z0-9_-]/g, '-');

  const batch = writeBatch(db);
  batch.set(doc(db, 'games', gameId), {
    id: gameId,
    slug,
    title: sub.title,
    tagline: sub.tagline,
    description: sub.description,
    category: sub.category,
    engine: sub.engine,
    ageRating: sub.ageRating,
    platforms: sub.platforms,
    developerUid: sub.developerUid,
    developerName: sub.developerName,
    thumbnailUrl: sub.thumbnailUrl || '/src/assets/images/games_hub_hero_1797509670721.jpg',
    ...(sub.packageUrl ? { launchUrl: sub.packageUrl } : {}),
    status: 'approved',
    isFeatured: false,
    isKidsSafe: sub.category === 'kids' || sub.ageRating === '3+',
    noRealMoneyCertified: true,
    playCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'gameSubmissions', sub.id), {
    status: 'approved',
    reviewerNotes: (params.reviewerNotes || 'Approved and published to M2M Games Hub catalog.').slice(0, 1000),
    publishedGameId: gameId,
    updatedAt: serverTimestamp(),
  });

  const auditId = generateSafeId('gaudit');
  batch.set(doc(db, 'gamesAuditLogs', auditId), {
    id: auditId,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'APPROVE_AND_PUBLISH_GAME',
    targetType: 'gameSubmission',
    targetId: sub.id,
    summary: `Published "${sub.title}" (${gameId}) by ${sub.developerName}.`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return gameId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `games/${gameId}`);
  }
}

export async function adminRejectSubmission(params: {
  submission: GameSubmissionRecord;
  actorUid: string;
  actorEmail: string;
  reviewerNotes: string;
}): Promise<void> {
  const path = `gameSubmissions/${params.submission.id}`;
  try {
    await updateDoc(doc(db, 'gameSubmissions', params.submission.id), {
      status: 'rejected',
      reviewerNotes: params.reviewerNotes.trim().slice(0, 1000) || 'Rejected during security/compliance review.',
      updatedAt: serverTimestamp(),
    });
    await adminAppendGamesAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'REJECT_SUBMISSION',
      targetType: 'gameSubmission',
      targetId: params.submission.id,
      summary: `Rejected "${params.submission.title}": ${params.reviewerNotes.slice(0, 200)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateGameCatalogStatus(params: {
  gameId: string;
  title: string;
  status: 'approved' | 'suspended' | 'removed';
  isFeatured: boolean;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  const path = `games/${params.gameId}`;
  try {
    await updateDoc(doc(db, 'games', params.gameId), {
      status: params.status,
      isFeatured: Boolean(params.isFeatured),
      updatedAt: serverTimestamp(),
    });
    await adminAppendGamesAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: `SET_GAME_STATUS_${params.status.toUpperCase()}`,
      targetType: 'game',
      targetId: params.gameId,
      summary: `Updated "${params.title}" status=${params.status}, featured=${params.isFeatured}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateDeveloperStatus(params: {
  uid: string;
  studioName: string;
  status: 'pending' | 'verified' | 'suspended';
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  const path = `developers/${params.uid}`;
  try {
    await updateDoc(doc(db, 'developers', params.uid), {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
    await adminAppendGamesAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: `SET_DEVELOPER_STATUS_${params.status.toUpperCase()}`,
      targetType: 'developer',
      targetId: params.uid,
      summary: `Updated developer "${params.studioName}" status to ${params.status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateGameReportStatus(params: {
  reportId: string;
  status: GameReportRecord['status'];
  resolutionNotes: string;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  const path = `gameReports/${params.reportId}`;
  try {
    await updateDoc(doc(db, 'gameReports', params.reportId), {
      status: params.status,
      resolutionNotes: params.resolutionNotes.trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
    await adminAppendGamesAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: `RESOLVE_REPORT_${params.status.toUpperCase()}`,
      targetType: 'gameReport',
      targetId: params.reportId,
      summary: `Report ${params.reportId} -> ${params.status}: ${params.resolutionNotes.slice(0, 200)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSaveGamesPlatformConfig(params: {
  config: Omit<GamesPlatformConfig, 'updatedAt'>;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  const path = 'gamesConfig/public';
  const cfg = params.config;
  try {
    await setDoc(doc(db, 'gamesConfig', 'public'), {
      adsEnabled: Boolean(cfg.adsEnabled),
      adsensePublisherId: cfg.adsensePublisherId.trim().slice(0, 64),
      adsenseSlotBanner: cfg.adsenseSlotBanner.trim().slice(0, 64),
      adsenseSlotInterstitial: cfg.adsenseSlotInterstitial.trim().slice(0, 64),
      admobAndroidAppId: cfg.admobAndroidAppId.trim().slice(0, 80),
      admobIosAppId: cfg.admobIosAppId.trim().slice(0, 80),
      kidsModeStrictNonPersonalized: Boolean(cfg.kidsModeStrictNonPersonalized),
      interstitialCooldownSec: Math.max(15, Math.min(3600, Math.trunc(cfg.interstitialCooldownSec || 90))),
      maintenanceMode: Boolean(cfg.maintenanceMode),
      grievanceOfficerName: cfg.grievanceOfficerName.trim().slice(0, 120) || 'M2M Trust & Compliance Desk',
      grievanceOfficerEmail: cfg.grievanceOfficerEmail.trim().slice(0, 200) || 'mikkysingh991793@gmail.com',
      updatedAt: serverTimestamp(),
    });
    await adminAppendGamesAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'UPDATE_GAMES_PLATFORM_CONFIG',
      targetType: 'gamesConfig',
      targetId: 'public',
      summary: `Updated Games Hub AdSense/AdMob config (adsEnabled=${Boolean(cfg.adsEnabled)}, kidsStrict=${Boolean(cfg.kidsModeStrictNonPersonalized)}).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
