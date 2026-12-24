import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import {
  createAndDispatchOpenJob,
  deleteAllUserData,
  deleteUserJob,
  getAdminOverview,
  getAllWorkersStatus,
  getPublicModelsState,
  getUserCreditsBalance,
  listUserJobs,
  proxyComfyOutput,
  refreshJobStatusFromWorker,
  setModelEnabledAdmin,
  setUserCreditOverrideAdmin,
} from '../services/openInferenceService.ts';

const ADMIN_EMAIL = 'mikkysingh991793@gmail.com';

const ASPECT_DIMS: Record<string, { w: number; h: number }> = {
  '1:1': { w: 1024, h: 1024 },
  '16:9': { w: 1280, h: 720 },
  '9:16': { w: 720, h: 1280 },
  '4:3': { w: 1024, h: 768 },
  '3:4': { w: 768, h: 1024 },
};

function isAdminUser(req: AuthenticatedRequest): boolean {
  return (req.user?.email || '').toLowerCase() === ADMIN_EMAIL && req.user?.emailVerified === true;
}

export function createOpenAiRouter() {
  const router = Router();
  const limiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 45,
    prefix: 'open_ai',
  });

  // Public catalog of open-source models, licenses, hardware specs & transparent credit plans
  router.get('/catalog', async (_req, res) => {
    const workers = await getAllWorkersStatus();
    res.json({
      ...getPublicModelsState(),
      workers,
    });
  });

  // Public worker reachability summary (no secrets or URLs exposed!)
  router.get('/workers/status', async (_req, res) => {
    const workers = await getAllWorkersStatus();
    res.json({ workers });
  });

  // Current user's job queue & credit balance
  router.get('/jobs', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.user!.uid;
    res.json({
      jobs: listUserJobs(uid, 50),
      remainingCredits: getUserCreditsBalance(uid, 40),
    });
  });

  // Create & dispatch a real zero-API-key generation job
  router.post('/jobs', requireAuth, limiter, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const modelId = typeof body.modelId === 'string' ? body.modelId.trim() : '';
      const workflow = typeof body.workflow === 'string' ? body.workflow.trim().slice(0, 64) : 'text_to_image';
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      const negativePrompt = typeof body.negativePrompt === 'string' ? body.negativePrompt.trim() : undefined;
      const aspectRatio = typeof body.aspectRatio === 'string' && ASPECT_DIMS[body.aspectRatio] ? body.aspectRatio : '1:1';
      const dims = ASPECT_DIMS[aspectRatio];
      const steps = typeof body.steps === 'number' && Number.isFinite(body.steps) ? Math.min(Math.max(Math.round(body.steps), 1), 50) : undefined;
      const seed = typeof body.seed === 'number' && Number.isFinite(body.seed) ? Math.max(0, Math.floor(body.seed)) : undefined;
      const durationSec = typeof body.durationSec === 'number' && Number.isFinite(body.durationSec) ? Math.min(Math.max(Math.round(body.durationSec), 2), 60) : undefined;
      const voiceId = typeof body.voiceId === 'string' ? body.voiceId.trim().slice(0, 64) : undefined;
      const language = typeof body.language === 'string' ? body.language.trim().slice(0, 48) : undefined;
      const consentAccepted = body.consentAccepted === true;
      const consentStatement = typeof body.consentStatement === 'string' ? body.consentStatement.trim().slice(0, 200) : undefined;

      if (!modelId || !prompt) {
        res.status(400).json({ error: 'modelId and prompt are required.' });
        return;
      }
      if (prompt.length > 2000) {
        res.status(400).json({ error: 'Prompt exceeds 2000 characters.' });
        return;
      }

      const job = await createAndDispatchOpenJob({
        uid: req.user!.uid,
        email: req.user!.email,
        modelId,
        workflow,
        prompt,
        negativePrompt,
        aspectRatio,
        width: dims.w,
        height: dims.h,
        steps,
        seed,
        durationSec,
        voiceId,
        language,
        consentAccepted,
        consentStatement,
        clientIp: req.ip || '',
      });

      res.status(job.status === 'worker_offline' ? 202 : 200).json({ job });
    } catch (err) {
      const status =
        typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Unable to submit open-source inference job.',
      });
    }
  });

  // Poll a single job (owned by user)
  router.get('/jobs/:jobId', requireAuth, async (req: AuthenticatedRequest, res) => {
    const job = await refreshJobStatusFromWorker(req.user!.uid, req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    res.json({ job });
  });

  // Delete a single job record
  router.delete('/jobs/:jobId', requireAuth, (req: AuthenticatedRequest, res) => {
    const deleted = deleteUserJob(req.user!.uid, req.params.jobId);
    res.json({ ok: deleted });
  });

  // GDPR / Privacy right to delete all user inference history & consents
  router.delete('/my-data', requireAuth, (req: AuthenticatedRequest, res) => {
    const result = deleteAllUserData(req.user!.uid);
    res.json({ ok: true, ...result });
  });

  // Secure authenticated proxy for ComfyUI generated output files (no raw internal URLs leaked)
  router.get('/comfy-output', requireAuth, async (req: AuthenticatedRequest, res) => {
    const filename = typeof req.query.filename === 'string' ? req.query.filename : '';
    const subfolder = typeof req.query.subfolder === 'string' ? req.query.subfolder : '';
    const type = typeof req.query.type === 'string' ? req.query.type : 'output';
    const result = await proxyComfyOutput({ filename, subfolder, type });
    if (!result) {
      res.status(404).json({ error: 'Output file not found or worker offline.' });
      return;
    }
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(result.buffer);
  });

  // Admin: GPU workers, model toggles, abuse flags, credit overrides & job telemetry
  router.get('/admin/overview', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!isAdminUser(req)) {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    const overview = await getAdminOverview();
    res.json(overview);
  });

  router.post('/admin/models/toggle', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!isAdminUser(req)) {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    try {
      const body = (req.body || {}) as { modelId?: string; enabled?: boolean };
      if (typeof body.modelId !== 'string' || typeof body.enabled !== 'boolean') {
        res.status(400).json({ error: 'modelId and enabled boolean are required.' });
        return;
      }
      const disabledModelIds = setModelEnabledAdmin(body.modelId, body.enabled);
      res.json({ ok: true, disabledModelIds });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update model.' });
    }
  });

  router.post('/admin/credits', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!isAdminUser(req)) {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    try {
      const body = (req.body || {}) as { uid?: string; credits?: number };
      if (typeof body.uid !== 'string' || typeof body.credits !== 'number') {
        res.status(400).json({ error: 'uid and numeric credits are required.' });
        return;
      }
      const result = setUserCreditOverrideAdmin(body.uid, body.credits);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update credits.' });
    }
  });

  return router;
}
