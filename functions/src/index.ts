import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

initializeApp();
const db = getFirestore('ai-studio-caf00d3c-1dc6-4033-b0b3-1f4ac40cc295');

const BOOTSTRAP_ADMIN_EMAIL = 'mikkysingh991793@gmail.com';
const FORBIDDEN_GAMBLING_REGEX = /\b(real money|real-money|cash prize|cash reward|withdraw money|gambling|betting|wager|wagering|slot machine|casino|poker chips|rummy cash)\b/i;

async function assertCallerIsAdmin(uid: string, email?: string): Promise<void> {
  if (email && email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) return;
  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists || userSnap.data()?.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Administrator privileges required.');
  }
}

/**
 * Trigger: Runs automatically on every third-party game submission to enforce
 * Indian Gaming Law compliance (zero real-money/gambling) before admin review.
 */
export const onGameSubmissionCreated = onDocumentCreated(
  {
    document: 'gameSubmissions/{submissionId}',
    database: 'ai-studio-caf00d3c-1dc6-4033-b0b3-1f4ac40cc295',
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const data = snap.data() as Record<string, unknown>;
    const combinedText = `${String(data.title || '')}\n${String(data.tagline || '')}\n${String(data.description || '')}`;

    if (FORBIDDEN_GAMBLING_REGEX.test(combinedText)) {
      await snap.ref.update({
        scanStatus: 'flagged',
        status: 'rejected',
        scanSummary: 'Blocked by Cloud Function: prohibited real-money / gambling terminology.',
        reviewerNotes: 'Rejected automatically under Zero Real-Money Gaming policy.',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  }
);

/**
 * Callable: Server-side verified leaderboard & progress updater with App Check enforcement.
 */
export const verifyAndRecordGameScore = onCall(
  { enforceAppCheck: true },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Authentication required.');
    }
    const uid = request.auth.uid;
    const { gameId, score, levelReached, displayName } = (request.data || {}) as {
      gameId?: string;
      score?: number;
      levelReached?: number;
      displayName?: string;
    };

    if (!gameId || !/^[a-zA-Z0-9_-]{1,128}$/.test(gameId)) {
      throw new HttpsError('invalid-argument', 'Valid gameId is required.');
    }

    const cleanScore = Math.max(0, Math.min(100_000_000, Math.trunc(Number(score) || 0)));
    const cleanLevel = Math.max(1, Math.min(10000, Math.trunc(Number(levelReached) || 1)));
    const cleanName = (displayName || request.auth.token.name || 'Player').slice(0, 120);

    const lbRef = db.collection('games').doc(gameId).collection('leaderboard').doc(uid);
    await db.runTransaction(async (tx) => {
      const existing = await tx.get(lbRef);
      const prevScore = existing.exists ? Number(existing.data()?.score || 0) : 0;
      const bestScore = Math.max(prevScore, cleanScore);
      tx.set(
        lbRef,
        {
          uid,
          gameId,
          displayName: cleanName,
          score: bestScore,
          levelReached: cleanLevel,
          mode: 'single',
          updatedAt: FieldValue.serverTimestamp(),
          ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
        },
        { merge: true }
      );
    });

    return { ok: true, score: cleanScore };
  }
);

/**
 * Callable: Admin-only approval & atomic publishing into public `games` catalog + immutable audit log.
 */
export const approveGameSubmission = onCall(
  { enforceAppCheck: true },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Authentication required.');
    }
    await assertCallerIsAdmin(request.auth.uid, request.auth.token.email);

    const { submissionId, reviewerNotes } = (request.data || {}) as {
      submissionId?: string;
      reviewerNotes?: string;
    };
    if (!submissionId) {
      throw new HttpsError('invalid-argument', 'submissionId is required.');
    }

    const subRef = db.collection('gameSubmissions').doc(submissionId);
    const subSnap = await subRef.get();
    if (!subSnap.exists) {
      throw new HttpsError('not-found', 'Game submission not found.');
    }

    const sub = subSnap.data() as Record<string, unknown>;
    const gameId = `game_${submissionId.slice(-10)}`;
    const batch = db.batch();

    batch.set(db.collection('games').doc(gameId), {
      id: gameId,
      slug: String(sub.title || gameId).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60),
      title: sub.title,
      tagline: sub.tagline,
      description: sub.description,
      category: sub.category,
      engine: sub.engine,
      ageRating: sub.ageRating,
      platforms: sub.platforms,
      developerUid: sub.developerUid,
      developerName: sub.developerName,
      thumbnailUrl: sub.thumbnailUrl,
      ...(sub.packageUrl ? { launchUrl: sub.packageUrl } : {}),
      status: 'approved',
      isFeatured: false,
      isKidsSafe: sub.category === 'kids' || sub.ageRating === '3+',
      noRealMoneyCertified: true,
      playCount: 0,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    batch.update(subRef, {
      status: 'approved',
      publishedGameId: gameId,
      reviewerNotes: (reviewerNotes || 'Approved via Admin Cloud Function').slice(0, 1000),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const auditRef = db.collection('gamesAuditLogs').doc();
    batch.set(auditRef, {
      id: auditRef.id,
      actorUid: request.auth.uid,
      actorEmail: request.auth.token.email || BOOTSTRAP_ADMIN_EMAIL,
      action: 'CLOUD_APPROVE_GAME',
      targetType: 'gameSubmission',
      targetId: submissionId,
      summary: `Cloud Function approved "${String(sub.title)}" -> ${gameId}`,
      createdAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();
    return { ok: true, gameId };
  }
);
