import express from 'express';
import {
  AMBIENT_AND_SFX_LIBRARY,
  DEFAULT_STORYVERSE_PLANS,
  GEMINI_VOICE_PRESETS,
  STORY_ENGINES,
  STORY_GENRES,
  STORY_LANGUAGES,
  type ContinuityAnalysis,
  type GeneratedEpisodeScript,
  type StoryAudioJobSnapshot,
  type StoryVersionKey,
  type VoiceCastAssignment,
} from '../../shared/storyverseCatalog.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import {
  analyzePreviousEpisodes,
  generateEpisodeVersion,
  getAudioAssetForUser,
  getAudioJobForUser,
  getStoryverseAdminOverview,
  getStoryverseCapabilities,
  listAudioJobsForUser,
  regenerateSingleScene,
  retryAudioJobScenes,
  runQualityControlAudit,
  startAudiobookJob,
  translateEpisodeScript,
  type UploadFilePayload,
} from '../services/storyverseService.ts';

const ADMIN_EMAIL = 'mikkysingh991793@gmail.com';
const VALID_VERSIONS = new Set<StoryVersionKey>(['v1_romantic', 'v2_dark', 'v3_creative']);
const MAX_SINGLE_FILE_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_UPLOAD_BYTES = 20 * 1024 * 1024;
const ALLOWED_AUDIO_EXT_RE = /\.(mp3|wav|m4a|ogg|webm|aac|flac)$/i;
const ALLOWED_SCRIPT_EXT_RE = /\.(pdf|docx|txt|md)$/i;

function isAdminUser(req: AuthenticatedRequest): boolean {
  return (req.user?.email || '').toLowerCase() === ADMIN_EMAIL;
}

function getErrStatus(err: unknown): number {
  if (err && typeof err === 'object' && 'statusCode' in err) {
    const code = Number((err as { statusCode?: number }).statusCode);
    if (Number.isInteger(code) && code >= 400 && code < 600) return code;
  }
  return 500;
}

function sanitizeUploadKind(
  name: string,
  mimeType: string
): 'audio' | 'pdf' | 'docx' | 'text' | null {
  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.startsWith('audio/') || ALLOWED_AUDIO_EXT_RE.test(name)) {
    return 'audio';
  }
  if (lowerMime === 'application/pdf' || /\.pdf$/i.test(name)) {
    return 'pdf';
  }
  if (
    lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    /\.docx$/i.test(name)
  ) {
    return 'docx';
  }
  if (lowerMime.startsWith('text/') || /\.(txt|md)$/i.test(name)) {
    return 'text';
  }
  if (!ALLOWED_SCRIPT_EXT_RE.test(name)) return null;
  return 'text';
}

function parseVoiceCast(raw: unknown): VoiceCastAssignment[] {
  if (!Array.isArray(raw)) return [];
  const allowedVoices = new Set(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);
  return raw
    .slice(0, 40)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const voiceNameRaw = String(item.voiceName || 'Kore');
      const voiceName = (allowedVoices.has(voiceNameRaw)
        ? voiceNameRaw
        : 'Kore') as VoiceCastAssignment['voiceName'];
      return {
        speaker: String(item.speaker || 'CHARACTER').trim().slice(0, 60),
        voiceName,
        styleHint: String(item.styleHint || '').trim().slice(0, 180),
        speed: Math.max(0.75, Math.min(1.4, Number(item.speed) || 1)),
        pitchSemitones: Math.max(-6, Math.min(6, Number(item.pitchSemitones) || 0)),
        volume: Math.max(0, Math.min(1.5, Number(item.volume) || 1)),
      };
    });
}

function isValidScriptPayload(raw: unknown): raw is GeneratedEpisodeScript {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    typeof s.title === 'string' &&
    typeof s.versionKey === 'string' &&
    VALID_VERSIONS.has(s.versionKey as StoryVersionKey) &&
    Array.isArray(s.scenes)
  );
}

export function createStoryverseRouter(): express.Router {
  const router = express.Router();

  const readLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    prefix: 'storyverse_read',
  });

  const aiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 24,
    prefix: 'storyverse_ai',
  });

  const audioLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 20,
    prefix: 'storyverse_audio',
  });

  // Public non-secret capability discovery (status booleans + static catalogs)
  router.get('/capabilities', readLimiter, (_req, res) => {
    res.json({
      ...getStoryverseCapabilities(),
      engines: STORY_ENGINES,
      genres: STORY_GENRES,
      languages: STORY_LANGUAGES,
      voices: GEMINI_VOICE_PRESETS,
      ambientLibrary: AMBIENT_AND_SFX_LIBRARY,
      defaultPlans: DEFAULT_STORYVERSE_PLANS,
    });
  });

  // Upload & analyze previous episodes (MP3/WAV/M4A audio + PDF/DOCX/TXT scripts + outline notes)
  router.post('/analyze', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const rawFiles = Array.isArray(body.files) ? body.files.slice(0, 8) : [];
      const outlineNotes = typeof body.outlineNotes === 'string' ? body.outlineNotes.slice(0, 60000) : '';
      const characterNotes = typeof body.characterNotes === 'string' ? body.characterNotes.slice(0, 40000) : '';
      const storyTitleHint = typeof body.storyTitleHint === 'string' ? body.storyTitleHint.slice(0, 140) : '';

      const files: UploadFilePayload[] = [];
      let totalBytes = 0;

      for (const item of rawFiles) {
        if (!item || typeof item !== 'object') continue;
        const f = item as Record<string, unknown>;
        const name = String(f.name || 'file').replace(/[^\w.\-\s()]/g, '_').slice(0, 120);
        const mimeType = String(f.mimeType || 'application/octet-stream').slice(0, 120);
        const dataBase64 = typeof f.dataBase64 === 'string' ? f.dataBase64.trim() : '';
        if (!dataBase64) continue;

        const kind = sanitizeUploadKind(name, mimeType);
        if (!kind) {
          res.status(400).json({
            error: `Unsupported file type for "${name}". Allowed: MP3, WAV, M4A, PDF, DOCX, TXT, MD.`,
          });
          return;
        }

        const approxBytes = Math.floor((dataBase64.length * 3) / 4);
        if (approxBytes > MAX_SINGLE_FILE_BYTES) {
          res.status(413).json({
            error: `File "${name}" exceeds the 16 MB per-file inline upload limit. Compress or split long audio clips before uploading.`,
          });
          return;
        }
        totalBytes += approxBytes;
        if (totalBytes > MAX_TOTAL_UPLOAD_BYTES) {
          res.status(413).json({
            error: 'Combined upload size exceeds the 20 MB request limit. Upload fewer episodes per batch.',
          });
          return;
        }

        files.push({ name, mimeType, dataBase64, kind });
      }

      if (files.length === 0 && !outlineNotes.trim() && !characterNotes.trim()) {
        res.status(400).json({
          error: 'Upload at least one previous episode file or enter story outline/character notes.',
        });
        return;
      }

      const result = await analyzePreviousEpisodes({
        userId: req.user!.uid,
        userEmail: req.user!.email || '',
        files,
        outlineNotes,
        characterNotes,
        storyTitleHint,
      });

      res.json(result);
    } catch (err) {
      res.status(getErrStatus(err)).json({
        error: err instanceof Error ? err.message : 'Previous episode analysis failed.',
      });
    }
  });

  // Generate one independent story version (client calls v1_romantic, v2_dark, v3_creative in parallel or individually)
  router.post('/generate-version', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const versionKey = String(body.versionKey || '') as StoryVersionKey;
      if (!VALID_VERSIONS.has(versionKey)) {
        res.status(400).json({ error: 'versionKey must be v1_romantic, v2_dark, or v3_creative.' });
        return;
      }

      const storyTitle = String(body.storyTitle || '').trim().slice(0, 140);
      if (!storyTitle) {
        res.status(400).json({ error: 'Please provide a story title.' });
        return;
      }

      const episodeNumber = Math.max(1, Math.min(999, Math.floor(Number(body.episodeNumber) || 1)));
      const genreId = String(body.genreId || 'billionaire_romance').slice(0, 60);
      const languageCode = String(body.languageCode || 'en').slice(0, 12);
      const narrationSpeed = Math.max(0.75, Math.min(1.4, Number(body.narrationSpeed) || 1));
      const targetDurationMin = Math.max(15, Math.min(35, Math.round(Number(body.targetDurationMin) || 24)));
      const matureConfirmed = Boolean(body.matureConfirmed);
      const fullLengthMode = body.fullLengthMode !== false;
      const customDirection = typeof body.customDirection === 'string' ? body.customDirection.slice(0, 2000) : '';
      const storyId = typeof body.storyId === 'string' ? body.storyId.slice(0, 80) : undefined;
      const continuity =
        body.continuity && typeof body.continuity === 'object'
          ? (body.continuity as ContinuityAnalysis)
          : null;

      const genreSpec = STORY_GENRES.find((g) => g.id === genreId);
      if (genreSpec?.adultOnly && !matureConfirmed) {
        res.status(400).json({
          error: 'Please confirm that all romantic characters are consenting adults (18+) before generating mature romance genres.',
        });
        return;
      }

      const result = await generateEpisodeVersion({
        userId: req.user!.uid,
        userEmail: req.user!.email || '',
        storyId,
        storyTitle,
        episodeNumber,
        versionKey,
        genreId,
        languageCode,
        narrationSpeed,
        targetDurationMin,
        matureConfirmed,
        fullLengthMode,
        customDirection,
        continuity,
      });

      res.json(result);
    } catch (err) {
      res.status(getErrStatus(err)).json({
        error: err instanceof Error ? err.message : 'Episode generation failed.',
      });
    }
  });

  // Regenerate a single screenplay scene preserving neighboring scenes
  router.post('/regenerate-scene', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      if (!isValidScriptPayload(body.script)) {
        res.status(400).json({ error: 'Valid script payload is required.' });
        return;
      }
      const sceneNumber = Math.max(1, Math.floor(Number(body.sceneNumber) || 1));
      const instruction = typeof body.instruction === 'string' ? body.instruction.slice(0, 1000) : '';

      const result = await regenerateSingleScene({
        userId: req.user!.uid,
        userEmail: req.user!.email || '',
        script: body.script,
        sceneNumber,
        instruction,
      });

      res.json(result);
    } catch (err) {
      res.status(getErrStatus(err)).json({
        error: err instanceof Error ? err.message : 'Scene regeneration failed.',
      });
    }
  });

  // Translate & culturally localize a full screenplay
  router.post('/translate', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      if (!isValidScriptPayload(body.script)) {
        res.status(400).json({ error: 'Valid script payload is required.' });
        return;
      }
      const targetLanguageCode = String(body.targetLanguageCode || '').trim().slice(0, 12);
      if (!STORY_LANGUAGES.some((l) => l.code === targetLanguageCode)) {
        res.status(400).json({ error: 'Unsupported target language code.' });
        return;
      }

      const result = await translateEpisodeScript({
        userId: req.user!.uid,
        userEmail: req.user!.email || '',
        script: body.script,
        targetLanguageCode,
      });

      res.json(result);
    } catch (err) {
      res.status(getErrStatus(err)).json({
        error: err instanceof Error ? err.message : 'Script translation failed.',
      });
    }
  });

  // Start background multi-speaker WAV audiobook synthesis job
  router.post('/audio-job', requireAuth, audioLimiter, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      if (!isValidScriptPayload(body.script)) {
        res.status(400).json({ error: 'Valid script payload is required.' });
        return;
      }
      if (body.script.scenes.length > 30) {
        res.status(400).json({ error: 'Maximum 30 scenes per audio job.' });
        return;
      }

      const ttsModel =
        body.ttsModel === 'gemini-3.8-flash-lite-tts'
          ? 'gemini-3.8-flash-lite-tts'
          : 'gemini-3.8-flash-tts';

      const selectedSceneNumbers = Array.isArray(body.selectedSceneNumbers)
        ? body.selectedSceneNumbers
            .map((n) => Math.floor(Number(n)))
            .filter((n) => Number.isInteger(n) && n > 0 && n <= 30)
        : undefined;

      const snapshot = startAudiobookJob({
        userId: req.user!.uid,
        userEmail: req.user!.email || '',
        script: body.script,
        voiceCast: parseVoiceCast(body.voiceCast),
        narrationSpeed: Math.max(0.75, Math.min(1.4, Number(body.narrationSpeed) || 1)),
        ttsModel,
        selectedSceneNumbers,
      });

      res.status(202).json({ job: snapshot });
    } catch (err) {
      res.status(getErrStatus(err)).json({
        error: err instanceof Error ? err.message : 'Could not start audiobook synthesis job.',
      });
    }
  });

  // List current user's recent audio jobs
  router.get('/audio-jobs', requireAuth, readLimiter, (req: AuthenticatedRequest, res) => {
    res.json({ jobs: listAudioJobsForUser(req.user!.uid) });
  });

  // Poll a specific audio job (owner or admin only)
  router.get('/audio-job/:jobId', requireAuth, readLimiter, (req: AuthenticatedRequest, res) => {
    const jobId = String(req.params.jobId || '').slice(0, 64);
    const job = getAudioJobForUser(jobId, req.user!.uid, isAdminUser(req));
    if (!job) {
      res.status(404).json({ error: 'Audio job not found or expired.' });
      return;
    }
    res.json({ job });
  });

  // Retry failed scenes or regenerate selected scenes
  router.post('/audio-job/:jobId/retry', requireAuth, audioLimiter, (req: AuthenticatedRequest, res) => {
    const jobId = String(req.params.jobId || '').slice(0, 64);
    const body = (req.body || {}) as Record<string, unknown>;
    const sceneNumbers = Array.isArray(body.sceneNumbers)
      ? body.sceneNumbers
          .map((n) => Math.floor(Number(n)))
          .filter((n) => Number.isInteger(n) && n > 0 && n <= 30)
      : undefined;
    const updatedVoiceCast = body.voiceCast ? parseVoiceCast(body.voiceCast) : undefined;
    const updatedScript = isValidScriptPayload(body.script) ? body.script : undefined;

    const job = retryAudioJobScenes({
      jobId,
      userId: req.user!.uid,
      isAdmin: isAdminUser(req),
      sceneNumbers,
      updatedVoiceCast,
      updatedScript,
    });

    if (!job) {
      res.status(404).json({ error: 'Audio job not found or no longer in server cache.' });
      return;
    }
    res.status(202).json({ job });
  });

  // Stream or download real WAV audio bytes (protected via Authorization: Bearer header; frontend uses blob fetch)
  router.get('/audio-asset/:assetId', requireAuth, readLimiter, (req: AuthenticatedRequest, res) => {
    const assetId = String(req.params.assetId || '').slice(0, 80);
    const asset = getAudioAssetForUser(assetId, req.user!.uid, isAdminUser(req));
    if (!asset) {
      res.status(404).json({ error: 'Audio file not found or expired from the 6-hour rolling cache.' });
      return;
    }

    const total = asset.buffer.length;
    const isDownload = req.query.download === '1';
    const safeFileName = asset.fileName.replace(/[^\w.\-]/g, '_');

    res.setHeader('Content-Type', asset.mimeType || 'audio/wav');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${safeFileName}"`
    );
    res.setHeader('Cache-Control', 'private, max-age=300');

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (match) {
        const start = Math.min(total - 1, Number(match[1]));
        const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
        if (start <= end) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          res.end(asset.buffer.subarray(start, end + 1));
          return;
        }
      }
    }

    res.setHeader('Content-Length', String(total));
    res.end(asset.buffer);
  });

  // Quality Control audit
  router.post('/qc', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      if (!isValidScriptPayload(body.script)) {
        res.status(400).json({ error: 'Valid script payload is required.' });
        return;
      }
      const continuity =
        body.continuity && typeof body.continuity === 'object'
          ? (body.continuity as ContinuityAnalysis)
          : null;
      const audioJob =
        body.audioJob && typeof body.audioJob === 'object'
          ? (body.audioJob as StoryAudioJobSnapshot)
          : null;
      const withAiReview = Boolean(body.withAiReview);

      const report = await runQualityControlAudit({
        userId: req.user!.uid,
        userEmail: req.user!.email || '',
        script: body.script,
        continuity,
        audioJob,
        withAiReview,
      });

      res.json({ report });
    } catch (err) {
      res.status(getErrStatus(err)).json({
        error: err instanceof Error ? err.message : 'Quality control check failed.',
      });
    }
  });

  // Admin Overview (provider status, job queue, costs, cache storage)
  router.get('/admin/overview', requireAuth, readLimiter, (req: AuthenticatedRequest, res) => {
    if (!isAdminUser(req)) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    res.json(getStoryverseAdminOverview());
  });

  // Admin Retry Failed Audio Job
  router.post('/admin/retry-job/:jobId', requireAuth, audioLimiter, (req: AuthenticatedRequest, res) => {
    if (!isAdminUser(req)) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    const jobId = String(req.params.jobId || '').slice(0, 64);
    const job = retryAudioJobScenes({
      jobId,
      userId: req.user!.uid,
      isAdmin: true,
    });
    if (!job) {
      res.status(404).json({ error: 'Job not found in server cache.' });
      return;
    }
    res.status(202).json({ job });
  });

  return router;
}
