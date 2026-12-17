import express from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import {
  issueGameSessionToken,
  scanUploadedGameBundle,
  verifyGameScoreSubmission,
} from '../services/gamesSecurityService.ts';
import { getMultiplayerStats } from '../services/multiplayerGameServer.ts';

export function createGamesRouter(): express.Router {
  const router = express.Router();

  const gamesLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 60,
    prefix: 'games_hub',
  });

  router.get('/health', (_req, res) => {
    const mp = getMultiplayerStats();
    res.json({
      ok: true,
      multiplayer: mp,
      adsenseConfigured: Boolean(process.env.VITE_ADSENSE_PUBLISHER_ID),
      admobConfigured: Boolean(
        process.env.VITE_ADMOB_ANDROID_APP_ID || process.env.VITE_ADMOB_IOS_APP_ID
      ),
      appCheckConfigured: Boolean(process.env.VITE_FIREBASE_APPCHECK_KEY),
      compliance: {
        noRealMoneyGaming: true,
        noGamblingOrBetting: true,
        indianGamingCompliant: true,
      },
    });
  });

  // Issue time-bounded HMAC game session token to guard score submissions against instant-cheat payloads
  router.post('/session', gamesLimiter, (req, res) => {
    const body = (req.body || {}) as { gameId?: unknown; uid?: unknown };
    const gameId =
      typeof body.gameId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(body.gameId.trim())
        ? body.gameId.trim()
        : '';
    const uid =
      typeof body.uid === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(body.uid.trim())
        ? body.uid.trim()
        : 'guest';

    if (!gameId) {
      res.status(400).json({ error: 'Valid gameId is required.' });
      return;
    }

    const issued = issueGameSessionToken({ gameId, uid });
    res.json(issued);
  });

  // Verify game score submission against signed session token & timing plausibility
  router.post('/verify-score', requireAuth, gamesLimiter, (req: AuthenticatedRequest, res) => {
    const body = (req.body || {}) as {
      token?: unknown;
      gameId?: unknown;
      score?: unknown;
      levelReached?: unknown;
    };
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const gameId = typeof body.gameId === 'string' ? body.gameId.trim() : '';
    const score = Number(body.score);
    const levelReached = Math.max(1, Math.min(10000, Math.trunc(Number(body.levelReached) || 1)));

    if (!token || !/^[a-zA-Z0-9_-]{1,128}$/.test(gameId)) {
      res.status(400).json({ error: 'Valid session token and gameId are required.' });
      return;
    }

    const check = verifyGameScoreSubmission({
      token,
      gameId,
      uid: req.user!.uid,
      score,
      levelReached,
    });

    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }

    res.json({
      verified: true,
      gameId,
      uid: req.user!.uid,
      score: check.normalizedScore,
      levelReached,
      elapsedMs: check.elapsedMs,
    });
  });

  // Automated security, anti-malware, and anti-gambling compliance scan for third-party game uploads
  router.post('/scan-package', requireAuth, gamesLimiter, (req: AuthenticatedRequest, res) => {
    const body = (req.body || {}) as {
      fileName?: unknown;
      sizeBytes?: unknown;
      title?: unknown;
      description?: unknown;
      packageUrl?: unknown;
      contentSample?: unknown;
    };

    const fileName = typeof body.fileName === 'string' ? body.fileName : '';
    const sizeBytes = Number(body.sizeBytes) || 0;
    const title = typeof body.title === 'string' ? body.title.slice(0, 120) : '';
    const description = typeof body.description === 'string' ? body.description.slice(0, 4000) : '';
    const packageUrl = typeof body.packageUrl === 'string' ? body.packageUrl.slice(0, 500) : undefined;
    const contentSample =
      typeof body.contentSample === 'string' ? body.contentSample.slice(0, 80000) : '';

    if (!fileName.trim()) {
      res.status(400).json({ error: 'Package file name is required for security scanning.' });
      return;
    }

    const result = scanUploadedGameBundle({
      fileName,
      sizeBytes,
      title,
      description,
      packageUrl,
      contentSample,
    });

    res.json(result);
  });

  return router;
}
