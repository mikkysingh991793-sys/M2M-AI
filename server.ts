import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import { getOpenAiStatus } from './server/services/openaiService.ts';
import path from 'node:path';
import fs from 'node:fs';
import {
  requireAiAccess,
  requireAuth,
  type AuthenticatedRequest,
} from './server/middleware/auth.ts';
import { createRateLimiter } from './server/middleware/rateLimit.ts';
import {
  generateSpeechAudio,
  generateTextResponse,
  streamTextResponse,
  transcribeAudioWithGemini,
} from './server/services/geminiService.ts';
import {
  getEngineMode,
  getSelfSystemCapabilities,
  isGeminiConfigured,
  isXaiConfigured,
  setEngineMode,
  shouldUseCloudAi,
} from './server/services/m2mSelfEngine.ts';
import { fetchTopicVisualMedia } from './server/services/mediaSearchService.ts';
import { createVoiceUpgradeHandler } from './server/services/liveVoiceService.ts';
import {
  createUltronBridgeHandler,
  issueUltronPairingCode,
} from './server/services/ultronBridgeService.ts';
import {
  handleImageIntegrationRequest,
  handleVideoIntegrationRequest,
} from './server/services/mediaIntegrations.ts';
import {
  createCheckoutSession,
  getPaymentGatewayStatus,
  verifyStripeCheckoutSession,
  verifyStripeWebhookSignature,
} from './server/services/paymentService.ts';
import {
  fetchYouTubeHomeFeed,
  fetchYouTubePublicData,
  searchYouTubeVideos,
} from './server/services/youtubeService.ts';
import { inspectWebPage } from './server/services/webBrowserService.ts';
import {
  checkBrowserProxySession,
  clearBrowserProxySessionData,
  createBrowserProxySession,
  destroyBrowserProxySession,
  getBrowserProxySessionData,
  handleBrowserDownloadRequest,
  handleBrowserProxyRequest,
  syncBrowserProxyClientCookies,
  syncBrowserProxyOriginStorage,
  updateBrowserProxySessionUa,
} from './server/services/browserProxyService.ts';
import {
  checkBrowserUrlSafety,
  normalizeBrowserAssistAction,
  runBrowserAiAssist,
} from './server/services/browserAiService.ts';
import {
  clearDohCache,
  getDohProvidersOverview,
  probeAllOfficialDohProviders,
  resolveDohWithOptions,
  type DohFilteringPolicy,
  type DohMode,
  type DohProviderId,
} from './server/services/dohService.ts';
import {
  handleM2MtubeDownloadRequest,
  handleM2MtubeStreamRequest,
  resolveM2MtubeUrl,
  resolvePlayableStreamsForVideoId,
  searchM2MtubeMusicTracks,
} from './server/services/m2mtubeService.ts';
import {
  getBackgroundAiJobForUser,
  listBackgroundAiJobsForUser,
  startBackgroundAiJob,
  subscribeToBackgroundJob,
} from './server/services/backgroundJobService.ts';
import {
  fetchBrowserSearchSuggestions,
  runAdvancedBrowserSearch,
} from './server/services/browserSearchService.ts';
import {
  getStudioCapabilities,
  getStudioEntitlements,
  runStudioAiAssist,
} from './server/services/studioService.ts';
import { createGamesRouter } from './server/routes/gamesRoutes.ts';
import { createDeveloperStoreRouter } from './server/routes/developerStoreRoutes.ts';
import { createStoryverseRouter } from './server/routes/storyverseRoutes.ts';
import { createAccountantRouter } from './server/routes/accountantRoutes.ts';
import { createSupportChatRouter } from './server/routes/supportChatRoutes.ts';
import { createRazorpayRouter } from './server/routes/razorpayRoutes.ts';
import { createOpenAiRouter } from './server/routes/openAiRoutes.ts';
import {
  processRazorpayWebhookEvent,
  verifyRazorpayWebhookSignature,
} from './server/services/razorpayService.ts';
import { consumeAiQuota, getUserQuotaSnapshot } from './server/services/quotaService.ts';
import { recordVerifiedDeveloperWebhookSession } from './server/services/developerStoreService.ts';
import { createMultiplayerGamesHandler } from './server/services/multiplayerGameServer.ts';
import {
  validateAiRequest,
  validateAttachmentsInput,
  validateCheckoutRequest,
  validatePluginsInput,
  validateStripeSessionVerificationRequest,
  validateStudioAiRequest,
  validateTranscribeRequest,
  validateTtsRequest,
} from './server/validation.ts';

const isProd = process.env.NODE_ENV === 'production';

function resolveServerPort(): number {
  const portFlagIdx = process.argv.findIndex((arg) => arg === '--port' || arg === '-p');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number(process.argv[portFlagIdx + 1]);
    if (Number.isInteger(cliPort) && cliPort > 0 && cliPort < 65536) {
      return cliPort;
    }
  }
  const envPort = Number(process.env.PORT);
  // In AI Studio dev preview, nginx already occupies port 8080 while control-plane expects 3000.
  if (!isProd && envPort === 8080) {
    return 3000;
  }
  if (Number.isInteger(envPort) && envPort > 0 && envPort < 65536) {
    return envPort;
  }
  return 3000;
}

const PORT = resolveServerPort();

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled promise rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[server] Uncaught exception:', err);
});

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security & hardware permission headers (preserving iframe & standalone PWA capabilities)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'microphone=*, camera=*, geolocation=*, autoplay=*, picture-in-picture=*, fullscreen=*'
    );
    next();
  });

  // Stripe Webhook route requires raw body verification before JSON parsing
  app.post(
    '/api/payments/webhook',
    express.raw({ type: 'application/json', limit: '64kb' }),
    (req, res) => {
      const sig = req.headers['stripe-signature'];
      const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
      if (!verifyStripeWebhookSignature(rawBody, typeof sig === 'string' ? sig : undefined)) {
        res.status(400).json({ error: 'Invalid or unconfigured webhook signature.' });
        return;
      }
      try {
        const event = JSON.parse(rawBody) as {
          type?: string;
          data?: {
            object?: {
              id?: string;
              payment_status?: string;
              amount_total?: number;
              currency?: string;
              client_reference_id?: string;
              metadata?: Record<string, string>;
            };
          };
        };
        if (
          event.type === 'checkout.session.completed' &&
          event.data?.object?.id &&
          event.data.object.metadata?.type === 'developer_registration' &&
          event.data.object.payment_status === 'paid'
        ) {
          const obj = event.data.object;
          const uid = obj.metadata?.uid || obj.client_reference_id || '';
          if (uid) {
            recordVerifiedDeveloperWebhookSession({
              sessionId: obj.id!,
              uid,
              email: obj.metadata?.email || '',
              countryCode: obj.metadata?.countryCode || 'IN',
              currency: (obj.metadata?.currency || obj.currency || 'INR').toUpperCase(),
              amount: Number(obj.metadata?.amount || 0),
            });
          }
        }
      } catch {
        // Already signature-verified; ignore malformed optional fields
      }
      res.json({ received: true });
    }
  );

  // Razorpay Webhook route requires raw body HMAC-SHA256 verification before JSON parsing
  app.post(
    '/api/razorpay/webhook',
    express.raw({ type: 'application/json', limit: '64kb' }),
    (req, res) => {
      const sig = req.headers['x-razorpay-signature'];
      const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
      if (!verifyRazorpayWebhookSignature(rawBody, typeof sig === 'string' ? sig : undefined)) {
        res.status(400).json({ error: 'Invalid or unconfigured Razorpay webhook signature.' });
        return;
      }
      try {
        const result = processRazorpayWebhookEvent(rawBody);
        res.json({ received: true, ...result });
      } catch {
        res.status(400).json({ error: 'Malformed Razorpay webhook payload.' });
      }
    }
  );

  // In-App Browser Proxy route must receive raw unparsed request bodies before express.json()
  const browserProxyRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 2500,
    prefix: 'browser_proxy',
  });
  app.all(
    '/api/browser/p',
    browserProxyRateLimiter,
    express.raw({ type: '*/*', limit: '5mb' }),
    (req, res) => {
      void handleBrowserProxyRequest(req, res);
    }
  );
  app.get('/api/browser/download', browserProxyRateLimiter, (req, res) => {
    void handleBrowserDownloadRequest(req, res);
  });

  // JSON body limit allowing high-res compressed camera/photo/PDF uploads while staying bounded
  app.use(express.json({ limit: '25mb' }));

  const aiRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 35,
    prefix: 'ai',
  });

  const paymentRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 10,
    prefix: 'payments',
  });

  // Public health & Self-Based Software status endpoint
  app.get('/api/health', (_req, res) => {
    const openAi = getOpenAiStatus();
    res.json({
      ok: true,
      service: 'M2M AI',
      engineMode: getEngineMode(),
      cloudAiActive: shouldUseCloudAi(),
      selfEngineReady: true,
      geminiConfigured: isGeminiConfigured(),
      openaiConfigured: openAi.configured,
      openaiModel: openAi.model,
      xaiImageConfigured: isXaiConfigured(),
      subsystems: getSelfSystemCapabilities(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/system/engine-mode', (_req, res) => {
    const openAi = getOpenAiStatus();
    res.json({
      mode: getEngineMode(),
      cloudAiActive: shouldUseCloudAi(),
      selfEngineReady: true,
      geminiConfigured: isGeminiConfigured(),
      openaiConfigured: openAi.configured,
      openaiModel: openAi.model,
      xaiImageConfigured: isXaiConfigured(),
      subsystems: getSelfSystemCapabilities(),
    });
  });

  app.post('/api/system/engine-mode', requireAuth, (req: AuthenticatedRequest, res) => {
    const adminEmail = (req.user?.email || '').toLowerCase();
    if (adminEmail !== 'mikkysingh991793@gmail.com') {
      res.status(403).json({ error: 'Only the primary M2M AI administrator can switch system engine mode.' });
      return;
    }
    const rawMode = (req.body as { mode?: unknown } | undefined)?.mode;
    if (rawMode !== 'hybrid' && rawMode !== 'self_only') {
      res.status(400).json({ error: 'Mode must be either "hybrid" or "self_only".' });
      return;
    }
    const mode = setEngineMode(rawMode, adminEmail);
    res.json({
      mode,
      cloudAiActive: shouldUseCloudAi(),
      selfEngineReady: true,
      geminiConfigured: isGeminiConfigured(),
      xaiImageConfigured: isXaiConfigured(),
      subsystems: getSelfSystemCapabilities(),
    });
  });

  // Authoritative server-side quota & AI credit wallet status
  app.get('/api/account/quota', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const snapshot = await getUserQuotaSnapshot(req.user!, req.rawIdToken);
      res.json(snapshot);
    } catch {
      res.status(500).json({ error: 'Unable to load account quota status.' });
    }
  });

  // Text AI standard completion endpoint
  app.post('/api/ai/generate', requireAiAccess, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const validation = validateAiRequest(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const { toolId, prompt, history, options, researchMode, plugins, attachments } =
      validation.data;
    if (toolId === 'image') {
      res.status(400).json({
        error: `Please use the dedicated /api/ai/${toolId} endpoint for ${toolId} workflows.`,
      });
      return;
    }

    if (toolId === 'music') {
      const ent = await getStudioEntitlements(req.user!, req.rawIdToken);
      const hasPaidPlan =
        ent.role === 'admin' ||
        ent.plan === 'basic' ||
        ent.plan === 'pro' ||
        ent.plan === 'enterprise';
      if (!hasPaidPlan) {
        res.status(403).json({
          error:
            'AI Music & Beats Assistant is restricted to paid M2M AI subscription plans (Basic, Pro, or Ultimate). Please upgrade your plan to compose beats.',
        });
        return;
      }
    }

    const quota = await consumeAiQuota({
      user: req.user!,
      rawIdToken: req.rawIdToken,
      toolId,
      costUnits: 1,
    });
    if (!quota.allowed) {
      res.status(429).json({
        error: quota.reason,
        quotaExceeded: true,
        requestsToday: quota.requestsToday,
        dailyLimit: quota.dailyLimit,
        creditsBalance: quota.creditsBalance,
      });
      return;
    }

    try {
      const [result, media] = await Promise.all([
        generateTextResponse({
          toolId,
          prompt,
          history,
          options,
          researchMode,
          plugins,
          attachments,
        }),
        toolId === 'music'
          ? Promise.resolve({ images: [], videos: [] })
          : fetchTopicVisualMedia({
              toolId,
              prompt,
              forceEnrich: plugins.includes('youtube_media'),
            }).catch(() => ({ images: [], videos: [] })),
      ]);
      res.json({
        text: result.text,
        model: result.model,
        toolId,
        sources: result.sources,
        media,
      });
    } catch (error) {
      const statusCode =
        typeof (error as { statusCode?: unknown })?.statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : 500;
      const message = error instanceof Error ? error.message : 'Unable to generate AI response.';
      res.status(statusCode).json({ error: message });
    }
  });

  // Text AI SSE streaming endpoint
  app.post('/api/ai/stream', requireAiAccess, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const validation = validateAiRequest(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const { toolId, prompt, history, options, researchMode, plugins, attachments } =
      validation.data;
    if (toolId === 'image') {
      res.status(400).json({
        error: `Streaming text endpoint does not run ${toolId} generation.`,
      });
      return;
    }

    if (toolId === 'music') {
      const ent = await getStudioEntitlements(req.user!, req.rawIdToken);
      const hasPaidPlan =
        ent.role === 'admin' ||
        ent.plan === 'basic' ||
        ent.plan === 'pro' ||
        ent.plan === 'enterprise';
      if (!hasPaidPlan) {
        res.status(403).json({
          error:
            'AI Music & Beats Assistant is restricted to paid M2M AI subscription plans (Basic, Pro, or Ultimate). Please upgrade your plan to compose beats.',
        });
        return;
      }
    }

    const streamQuota = await consumeAiQuota({
      user: req.user!,
      rawIdToken: req.rawIdToken,
      toolId,
      costUnits: 1,
    });
    if (!streamQuota.allowed) {
      res.status(429).json({
        error: streamQuota.reason,
        quotaExceeded: true,
        requestsToday: streamQuota.requestsToday,
        dailyLimit: streamQuota.dailyLimit,
        creditsBalance: streamQuota.creditsBalance,
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const abortController = new AbortController();
    const handleResponseClose = () => {
      if (!res.writableFinished) {
        abortController.abort();
      }
    };
    res.on('close', handleResponseClose);

    try {
      const mediaPromise =
        toolId === 'music'
          ? Promise.resolve({ images: [], videos: [] })
          : fetchTopicVisualMedia({
              toolId,
              prompt,
              forceEnrich: plugins.includes('youtube_media'),
            }).catch(() => ({
              images: [],
              videos: [],
            }));

      const result = await streamTextResponse({
        toolId,
        prompt,
        history,
        options,
        researchMode,
        plugins,
        attachments,
        abortSignal: abortController.signal,
        onChunk: (chunk) => {
          if (!abortController.signal.aborted && !res.writableEnded && !res.destroyed) {
            res.write(`data: ${JSON.stringify({ type: 'chunk', text: chunk })}\n\n`);
          }
        },
      });

      if (abortController.signal.aborted || res.writableEnded || res.destroyed) {
        return;
      }

      const media = await Promise.race([
        mediaPromise,
        new Promise<{ images: never[]; videos: never[] }>((resolve) =>
          setTimeout(() => resolve({ images: [], videos: [] }), 1800)
        ),
      ]);

      if (!abortController.signal.aborted && !res.writableEnded && !res.destroyed) {
        res.write(
          `data: ${JSON.stringify({
            type: 'done',
            model: result.model,
            text: result.fullText,
            sources: result.sources,
            media,
          })}\n\n`
        );
        res.end();
      }
    } catch (error) {
      if (abortController.signal.aborted || res.writableEnded || res.destroyed) {
        return;
      }
      const statusCode =
        typeof (error as { statusCode?: unknown })?.statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : 500;
      const message = error instanceof Error ? error.message : 'Streaming request failed.';
      res.write(`data: ${JSON.stringify({ type: 'error', error: message, statusCode })}\n\n`);
      res.end();
    } finally {
      res.off('close', handleResponseClose);
    }
  });

  // Detached Background AI Job Runner — keeps AI tools completing even when user leaves app/website
  app.post('/api/ai/jobs', requireAiAccess, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const validation = validateAiRequest(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const { toolId } = validation.data;
    if (toolId === 'image') {
      res.status(400).json({ error: 'Use /api/ai/image for image generation.' });
      return;
    }
    if (toolId === 'music') {
      const ent = await getStudioEntitlements(req.user!, req.rawIdToken);
      const hasPaidPlan =
        ent.role === 'admin' ||
        ent.plan === 'basic' ||
        ent.plan === 'pro' ||
        ent.plan === 'enterprise';
      if (!hasPaidPlan) {
        res.status(403).json({
          error:
            'AI Music & Beats Assistant is restricted to paid M2M AI subscription plans (Basic, Pro, or Enterprise). Please upgrade your plan to compose beats.',
        });
        return;
      }
    }
    const rawConvId =
      req.body && typeof (req.body as { convId?: unknown }).convId === 'string'
        ? (req.body as { convId: string }).convId.trim().slice(0, 128)
        : undefined;

    const job = startBackgroundAiJob({
      userId: req.user!.uid,
      convId: rawConvId,
      request: validation.data,
    });
    res.status(202).json({
      jobId: job.id,
      status: job.status,
      toolId: job.toolId,
      createdAt: job.createdAt,
    });
  });

  app.get('/api/ai/jobs', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ jobs: listBackgroundAiJobsForUser(req.user!.uid) });
  });

  app.get('/api/ai/jobs/:jobId', requireAuth, (req: AuthenticatedRequest, res) => {
    const jobId = typeof req.params.jobId === 'string' ? req.params.jobId.trim() : '';
    const job = getBackgroundAiJobForUser(jobId, req.user!.uid);
    if (!job) {
      res.status(404).json({ error: 'Background task not found or expired.' });
      return;
    }
    res.json(job);
  });

  app.get('/api/ai/jobs/:jobId/stream', requireAuth, (req: AuthenticatedRequest, res) => {
    const jobId = typeof req.params.jobId === 'string' ? req.params.jobId.trim() : '';
    const job = getBackgroundAiJobForUser(jobId, req.user!.uid);
    if (!job) {
      res.status(404).json({ error: 'Background task not found or expired.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    // Immediately replay already-generated text so minimized/reconnected tabs catch up cleanly
    if (job.text) {
      res.write(`data: ${JSON.stringify({ type: 'snapshot', text: job.text })}\n\n`);
    }
    if (job.status === 'completed') {
      res.write(
        `data: ${JSON.stringify({
          type: 'done',
          model: job.model,
          text: job.text,
          sources: job.sources,
          media: job.media,
        })}\n\n`
      );
      res.end();
      return;
    }
    if (job.status === 'failed') {
      res.write(`data: ${JSON.stringify({ type: 'error', error: job.error || 'Task failed.' })}\n\n`);
      res.end();
      return;
    }

    const unsubscribe = subscribeToBackgroundJob(job.id, (evt) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`data: ${JSON.stringify(evt)}\n\n`);
      if (evt.type === 'done' || evt.type === 'error') {
        unsubscribe();
        res.end();
      }
    });

    req.on('close', () => {
      unsubscribe();
    });
  });

  // Text-to-Speech endpoint (for listening to AI messages in any language)
  app.post('/api/ai/tts', requireAiAccess, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const validation = validateTtsRequest(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      const result = await generateSpeechAudio({
        text: validation.text,
        voiceName: validation.voiceName,
        style: validation.style,
      });
      res.json(result);
    } catch (error) {
      const statusCode =
        typeof (error as { statusCode?: unknown })?.statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : 500;
      const message = error instanceof Error ? error.message : 'Unable to generate speech audio.';
      res.status(statusCode).json({ error: message });
    }
  });

  // Audio Transcription endpoint powered by Gemini 3.5 Transcribe
  app.post('/api/ai/transcribe', requireAiAccess, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const validation = validateTranscribeRequest(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      const result = await transcribeAudioWithGemini({
        audioBase64: validation.audioBase64,
        mimeType: validation.mimeType,
        languageHint: validation.languageHint,
        mode: validation.mode,
      });
      res.json(result);
    } catch (error) {
      const statusCode =
        typeof (error as { statusCode?: unknown })?.statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : 500;
      const message = error instanceof Error ? error.message : 'Unable to transcribe audio recording.';
      res.status(statusCode).json({ error: message });
    }
  });

  // Visual Reference Search for AI Image Studio Search Box
  app.get('/api/ai/visual-search', aiRateLimiter, async (req, res) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQuery || rawQuery.length > 140) {
      res.status(400).json({ error: 'Please provide a search query (1 to 140 characters).' });
      return;
    }
    try {
      const media = await fetchTopicVisualMedia({
        toolId: 'image',
        prompt: rawQuery,
        forceEnrich: true,
      });
      res.json({ query: rawQuery, ...media });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to search visual references.';
      res.status(500).json({ error: message });
    }
  });

  // Separate Image, Sticker & Visual Edit Studio route
  app.post('/api/ai/image', requireAiAccess, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const body = req.body as {
      prompt?: unknown;
      mode?: unknown;
      engine?: unknown;
      aspectRatio?: unknown;
      style?: unknown;
      refinePromptOnly?: unknown;
      writeCopyOnly?: unknown;
      thinkHarder?: unknown;
      preservePhoto?: unknown;
      sourceSvg?: unknown;
      attachments?: unknown;
      plugins?: unknown;
    };
    if (typeof body?.prompt !== 'string' || body.prompt.trim().length === 0 || body.prompt.length > 4000) {
      res.status(400).json({ error: 'Please provide an image or sticker prompt (1 to 4,000 characters).' });
      return;
    }

    const attachResult = validateAttachmentsInput(body.attachments);
    if (!attachResult.ok) {
      res.status(400).json({ error: attachResult.error });
      return;
    }

    const imageQuota = await consumeAiQuota({
      user: req.user!,
      rawIdToken: req.rawIdToken,
      toolId: 'image',
      costUnits: 1,
    });
    if (!imageQuota.allowed) {
      res.status(429).json({
        error: imageQuota.reason,
        quotaExceeded: true,
        creditsBalance: imageQuota.creditsBalance,
      });
      return;
    }
    const plugins = validatePluginsInput(body.plugins);
    const mode =
      body.mode === 'sticker' ||
      body.mode === 'write_edit' ||
      body.mode === 'blueprint' ||
      body.mode === 'image'
        ? body.mode
        : 'image';
    const engine =
      body.engine === 'gemini_hd' ||
      body.engine === 'xai_grok' ||
      body.engine === 'svg_free' ||
      body.engine === 'auto'
        ? body.engine
        : 'auto';

    try {
      const status = await handleImageIntegrationRequest({
        prompt: body.prompt.trim(),
        mode,
        engine,
        aspectRatio: typeof body.aspectRatio === 'string' ? body.aspectRatio : undefined,
        style: typeof body.style === 'string' ? body.style : undefined,
        refinePromptOnly: Boolean(body.refinePromptOnly),
        writeCopyOnly: Boolean(body.writeCopyOnly),
        thinkHarder: Boolean(body.thinkHarder),
        preservePhoto: body.preservePhoto !== false,
        sourceSvg: typeof body.sourceSvg === 'string' ? body.sourceSvg : undefined,
        attachments: attachResult.attachments,
        plugins,
      });
      res.json(status);
    } catch (error) {
      const statusCode =
        typeof (error as { statusCode?: unknown })?.statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : 500;
      const message = error instanceof Error ? error.message : 'Image workflow error.';
      res.status(statusCode).json({ error: message });
    }
  });

  // Dedicated AI Video Generation route (Free AI Motion Video + optional gemini-omni-1.2-flash)
  app.post('/api/ai/video', requireAiAccess, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const body = req.body as {
      prompt?: unknown;
      duration?: unknown;
      aspectRatio?: unknown;
      resolution?: unknown;
      engine?: unknown;
      generateStoryboardOnly?: unknown;
      attachments?: unknown;
    };
    if (typeof body?.prompt !== 'string' || body.prompt.trim().length === 0 || body.prompt.length > 2000) {
      res.status(400).json({ error: 'Please provide a video concept (1 to 2,000 characters).' });
      return;
    }

    const attachResult = validateAttachmentsInput(body.attachments);
    if (!attachResult.ok) {
      res.status(400).json({ error: attachResult.error });
      return;
    }

    const videoQuota = await consumeAiQuota({
      user: req.user!,
      rawIdToken: req.rawIdToken,
      toolId: 'video',
      costUnits: 2,
    });
    if (!videoQuota.allowed) {
      res.status(429).json({
        error: videoQuota.reason,
        quotaExceeded: true,
        creditsBalance: videoQuota.creditsBalance,
      });
      return;
    }

    const engine =
      body.engine === 'free_motion' || body.engine === 'gemini_omni' || body.engine === 'auto'
        ? body.engine
        : 'auto';

    try {
      const status = await handleVideoIntegrationRequest({
        prompt: body.prompt.trim(),
        duration: typeof body.duration === 'string' ? body.duration : '10s',
        aspectRatio: typeof body.aspectRatio === 'string' ? body.aspectRatio : '16:9',
        resolution: typeof body.resolution === 'string' ? body.resolution : '720p',
        engine,
        generateStoryboardOnly: Boolean(body.generateStoryboardOnly),
        attachments: attachResult.attachments,
      });
      res.json(status);
    } catch (error) {
      const statusCode =
        typeof (error as { statusCode?: unknown })?.statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : 500;
      const message = error instanceof Error ? error.message : 'Video workflow error.';
      res.status(statusCode).json({ error: message });
    }
  });

  // Public YouTube Home Screen Feed (shows trending/category videos immediately in AI YouTube section)
  app.get('/api/youtube/home', aiRateLimiter, async (req, res) => {
    const rawCategory = typeof req.query.category === 'string' ? req.query.category.trim() : 'home';
    try {
      const feed = await fetchYouTubeHomeFeed(rawCategory);
      res.json(feed);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load YouTube home feed.';
      res.status(500).json({ error: message });
    }
  });

  // Public YouTube video metadata & caption lookup (SSRF-safe allowlisted ID lookup)
  app.get('/api/youtube/metadata', aiRateLimiter, async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const rawId = typeof req.query.videoId === 'string' ? req.query.videoId : '';
    const candidate = rawUrl.trim() || rawId.trim();
    if (!candidate) {
      res.status(400).json({ error: 'Please provide a valid YouTube URL or 11-character video ID.' });
      return;
    }

    try {
      const data = await fetchYouTubePublicData(candidate);
      if (!data) {
        res.status(400).json({ error: 'Invalid YouTube URL or video ID.' });
        return;
      }
      res.json(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load YouTube video metadata.';
      res.status(500).json({ error: message });
    }
  });

  // Live YouTube Video Search for in-app ready-to-play video selection
  app.get('/api/youtube/search', aiRateLimiter, async (req, res) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQuery || rawQuery.length > 140) {
      res.status(400).json({ error: 'Please provide a search query (1 to 140 characters).' });
      return;
    }

    try {
      const videos = await searchYouTubeVideos(rawQuery);
      res.json({ query: rawQuery, videos });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to search YouTube videos.';
      res.status(500).json({ error: message });
    }
  });

  // SSRF-hardened Web Page & Video Embed Inspector for Integrated Browser
  app.get('/api/browser/inspect', aiRateLimiter, async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2000) {
      res.status(400).json({ error: 'Please provide a valid http:// or https:// web URL.' });
      return;
    }

    try {
      const inspected = await inspectWebPage(rawUrl);
      res.json(inspected);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to inspect web page.';
      res.status(400).json({ error: message });
    }
  });

  // In-App Browser isolated Cookie Jar session management (Regular vs Incognito + Fast/Safe Browsing)
  app.post('/api/browser/session', aiRateLimiter, (req, res) => {
    const body = (req.body || {}) as { isIncognito?: unknown; uaMode?: unknown; safeMode?: unknown };
    const isIncognito = Boolean(body.isIncognito);
    const uaMode = body.uaMode === 'mobile' ? 'mobile' : 'desktop';
    const safeMode = body.safeMode === false ? false : true;
    res.json(createBrowserProxySession(isIncognito, uaMode, safeMode));
  });

  app.patch('/api/browser/session', aiRateLimiter, (req, res) => {
    const body = (req.body || {}) as {
      sessionId?: unknown;
      sig?: unknown;
      uaMode?: unknown;
      safeMode?: unknown;
    };
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
    const sig = typeof body.sig === 'string' ? body.sig : '';
    const uaMode = body.uaMode === 'desktop' ? 'desktop' : 'mobile';
    const safeMode = typeof body.safeMode === 'boolean' ? body.safeMode : undefined;
    const ok = updateBrowserProxySessionUa(sessionId, sig, uaMode, safeMode);
    if (!ok) {
      res.status(404).json({ error: 'Browser session not found.' });
      return;
    }
    res.json({ ok: true, uaMode, safeMode });
  });

  app.delete('/api/browser/session', (req, res) => {
    const sessionId = typeof req.query.ctx === 'string' ? req.query.ctx : '';
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';
    const removed = destroyBrowserProxySession(sessionId, sig);
    res.json({ ok: removed });
  });

  app.get('/api/browser/session/check', (req, res) => {
    const sessionId = typeof req.query.ctx === 'string' ? req.query.ctx.trim() : '';
    const sig = typeof req.query.sig === 'string' ? req.query.sig.trim() : '';
    res.json({ valid: checkBrowserProxySession(sessionId, sig) });
  });

  app.get('/api/browser/session/data', (req, res) => {
    const sessionId = typeof req.query.ctx === 'string' ? req.query.ctx.trim() : '';
    const sig = typeof req.query.sig === 'string' ? req.query.sig.trim() : '';
    const data = getBrowserProxySessionData(sessionId, sig);
    if (!data) {
      res.status(404).json({ error: 'Browser session not found or expired.' });
      return;
    }
    res.json(data);
  });

  app.delete('/api/browser/session/data', (req, res) => {
    const sessionId = typeof req.query.ctx === 'string' ? req.query.ctx.trim() : '';
    const sig = typeof req.query.sig === 'string' ? req.query.sig.trim() : '';
    const domain = typeof req.query.domain === 'string' ? req.query.domain.trim() : undefined;
    const origin = typeof req.query.origin === 'string' ? req.query.origin.trim() : undefined;
    const clearCookies = req.query.cookies !== '0';
    const clearStorage = req.query.storage !== '0';
    const result = clearBrowserProxySessionData(sessionId, sig, {
      domain,
      origin,
      clearCookies,
      clearStorage,
    });
    if (!result) {
      res.status(404).json({ error: 'Browser session not found or expired.' });
      return;
    }
    res.json({ ok: true, ...result });
  });

  // M2Mtube Universal Media & Link Resolver (SSRF-hardened)
  app.post('/api/m2mtube/resolve', aiRateLimiter, async (req, res) => {
    const body = (req.body || {}) as { url?: unknown };
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2000) {
      res.status(400).json({ error: 'Please paste a valid http:// or https:// media or file URL.' });
      return;
    }
    try {
      const resolved = await resolveM2MtubeUrl(rawUrl);
      res.json(resolved);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to resolve media link.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/m2mtube/music-search', aiRateLimiter, async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > 140) {
      res.status(400).json({ error: 'Please enter a song or artist query.' });
      return;
    }
    try {
      const tracks = await searchM2MtubeMusicTracks(q);
      res.json({ query: q, tracks });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to search music tracks.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/m2mtube/playable', aiRateLimiter, async (req, res) => {
    const videoId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
    const titleHint = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    if (!videoId) {
      res.status(400).json({ error: 'Missing videoId.' });
      return;
    }
    try {
      const streams = await resolvePlayableStreamsForVideoId(videoId, titleHint);
      res.json(streams);
    } catch {
      res.json({ audioUrl: null, videoUrl: null });
    }
  });

  app.get('/api/m2mtube/stream', browserProxyRateLimiter, (req, res) => {
    void handleM2MtubeStreamRequest(req, res);
  });

  app.get('/api/m2mtube/download', browserProxyRateLimiter, (req, res) => {
    void handleM2MtubeDownloadRequest(req, res);
  });

  const applyProxySyncCors = (req: express.Request, res: express.Response) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
    if (origin && host) {
      try {
        const parsed = new URL(origin);
        if (parsed.host === host || parsed.hostname.endsWith('.run.app') || parsed.hostname === 'm2mai.online') {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
        }
      } catch {
        // Omit CORS header for malformed origin
      }
    }
  };

  app.options(['/api/browser/session/cookies', '/api/browser/session/storage'], (req, res) => {
    applyProxySyncCors(req, res);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.status(204).end();
  });

  app.post('/api/browser/session/cookies', browserProxyRateLimiter, (req, res) => {
    applyProxySyncCors(req, res);
    const body = (req.body || {}) as {
      ctx?: unknown;
      sig?: unknown;
      url?: unknown;
      cookies?: unknown;
    };
    const ctx = typeof body.ctx === 'string' ? body.ctx.trim() : '';
    const sig = typeof body.sig === 'string' ? body.sig.trim() : '';
    const url = typeof body.url === 'string' ? body.url.trim() : '';
    const cookies = Array.isArray(body.cookies) ? body.cookies : [];
    const ok = syncBrowserProxyClientCookies(ctx, sig, url, cookies);
    if (!ok) {
      res.status(401).json({ ok: false, expired: true });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/browser/session/storage', browserProxyRateLimiter, (req, res) => {
    applyProxySyncCors(req, res);
    const body = (req.body || {}) as {
      ctx?: unknown;
      sig?: unknown;
      url?: unknown;
      type?: unknown;
      data?: unknown;
    };
    const ctx = typeof body.ctx === 'string' ? body.ctx.trim() : '';
    const sig = typeof body.sig === 'string' ? body.sig.trim() : '';
    const url = typeof body.url === 'string' ? body.url.trim() : '';
    const storageType = body.type === 'session' ? 'session' : 'local';
    const data =
      body.data && typeof body.data === 'object' && !Array.isArray(body.data)
        ? (body.data as Record<string, unknown>)
        : {};
    const ok = syncBrowserProxyOriginStorage(ctx, sig, url, storageType, data);
    if (!ok) {
      res.status(401).json({ ok: false, expired: true });
      return;
    }
    res.json({ ok: true });
  });

  // Multi-Engine Live Web Search (Google, Bing, DuckDuckGo, Baidu, Yahoo, Yandex, Naver + AI Mode)
  app.get('/api/browser/search', aiRateLimiter, async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const engine = typeof req.query.engine === 'string' ? req.query.engine.trim() : 'google';
    const aiMode = req.query.ai === '1' || req.query.ai === 'true';
    if (!q || q.length > 200) {
      res.status(400).json({ error: 'Please provide a search query (1 to 200 characters).' });
      return;
    }
    try {
      const results = await runAdvancedBrowserSearch({ query: q, engine, aiMode });
      res.json(results);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to perform web search.';
      res.status(500).json({ error: message });
    }
  });

  // Live Omnibox Search Suggestions
  app.get('/api/browser/suggestions', aiRateLimiter, async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > 120) {
      res.json({ query: q, suggestions: [] });
      return;
    }
    try {
      const suggestions = await fetchBrowserSearchSuggestions(q);
      res.json({ query: q, suggestions });
    } catch {
      res.json({ query: q, suggestions: [] });
    }
  });

  // M2M Browser Supersmart AI Sidebar (Prompt-Injection Sandboxed, Hindi/English, Multi-Tab, PDF, Study/Shop/Code)
  app.post('/api/browser/ai-assist', requireAiAccess, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const body = (req.body || {}) as {
      action?: unknown;
      url?: unknown;
      pageTitle?: unknown;
      pageText?: unknown;
      selectedText?: unknown;
      question?: unknown;
      targetLanguage?: unknown;
      responseLanguage?: unknown;
      pdfFileName?: unknown;
      tabs?: unknown;
    };

    const action = normalizeBrowserAssistAction(body.action);
    const url = typeof body.url === 'string' ? body.url.trim().slice(0, 2000) : '';
    const pageTitle = typeof body.pageTitle === 'string' ? body.pageTitle.trim().slice(0, 200) : '';
    const pageText = typeof body.pageText === 'string' ? body.pageText.trim().slice(0, 12000) : '';
    const selectedText = typeof body.selectedText === 'string' ? body.selectedText.trim().slice(0, 4000) : '';
    const question = typeof body.question === 'string' ? body.question.trim().slice(0, 1000) : '';
    const targetLanguage =
      typeof body.targetLanguage === 'string' && body.targetLanguage.trim()
        ? body.targetLanguage.trim().slice(0, 40)
        : 'Hindi';
    const responseLanguage =
      typeof body.responseLanguage === 'string' && body.responseLanguage.trim()
        ? body.responseLanguage.trim().slice(0, 40)
        : 'English';
    const pdfFileName = typeof body.pdfFileName === 'string' ? body.pdfFileName.trim().slice(0, 140) : undefined;
    const tabs = Array.isArray(body.tabs)
      ? body.tabs
          .filter((t): t is { title?: unknown; url?: unknown; excerpt?: unknown } => Boolean(t && typeof t === 'object'))
          .slice(0, 5)
          .map((t) => ({
            title: typeof t.title === 'string' ? t.title.slice(0, 160) : '',
            url: typeof t.url === 'string' ? t.url.slice(0, 1000) : '',
            excerpt: typeof t.excerpt === 'string' ? t.excerpt.slice(0, 2600) : '',
          }))
      : undefined;

    try {
      const entitlements = await getStudioEntitlements(req.user!, req.rawIdToken);
      const output = await runBrowserAiAssist({
        action,
        url,
        pageTitle,
        pageText,
        selectedText,
        question,
        targetLanguage,
        responseLanguage,
        tabs,
        pdfFileName,
        entitlements,
      });
      res.json(output);
    } catch (error) {
      const statusCode =
        typeof (error as { statusCode?: unknown })?.statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : 500;
      const message = error instanceof Error ? error.message : 'Unable to process page with AI.';
      res.status(statusCode).json({ error: message });
    }
  });

  // M2M Browser Phishing, Homograph & URL Security Inspector
  app.get('/api/browser/safety-check', aiRateLimiter, async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const extraBlocked = typeof req.query.blocked === 'string' ? req.query.blocked.slice(0, 4000) : '';
    if (!rawUrl || rawUrl.length > 2000) {
      res.status(400).json({ error: 'Provide a valid http:// or https:// URL to verify.' });
      return;
    }
    try {
      const report = await checkBrowserUrlSafety(rawUrl, extraBlocked);
      res.json(report);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Unable to evaluate URL safety.',
      });
    }
  });

  // M2M Browser Free DNS-over-HTTPS (DoH) Encrypted Host Resolver (Cloudflare / Google / Quad9 / Custom)
  app.get('/api/browser/doh', aiRateLimiter, async (req, res) => {
    const host = typeof req.query.host === 'string' ? req.query.host.trim() : '';
    if (!host) {
      res.status(400).json({ error: 'Missing host parameter.' });
      return;
    }
    const rawProvider = typeof req.query.provider === 'string' ? req.query.provider.trim().toLowerCase() : 'cloudflare';
    const provider: DohProviderId =
      rawProvider === 'google' || rawProvider === 'quad9' || rawProvider === 'custom'
        ? rawProvider
        : 'cloudflare';
    const mode: DohMode = req.query.mode === 'manual' ? 'manual' : 'auto';
    const enabled = req.query.enabled !== '0' && req.query.enabled !== 'false';
    const strictMode = req.query.strict !== '0' && req.query.strict !== 'false';
    const autoFilteringPolicy: DohFilteringPolicy =
      req.query.policy === 'security_filtered' ? 'security_filtered' : 'standard';
    const recordType = req.query.type === 'AAAA' ? 'AAAA' : 'A';
    const customEndpoint =
      typeof req.query.customEndpoint === 'string' ? req.query.customEndpoint.trim().slice(0, 400) : '';
    const bypassCache = req.query.bypassCache === '1' || req.query.bypassCache === 'true';

    try {
      const resolution = await resolveDohWithOptions({
        hostname: host,
        recordType,
        enabled,
        mode,
        provider,
        customEndpoint,
        strictMode,
        autoFilteringPolicy,
        bypassCache,
      });
      res.json({
        ...resolution,
        provider: resolution.providerName,
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'DNS-over-HTTPS lookup failed.',
      });
    }
  });

  app.get('/api/browser/doh/providers', aiRateLimiter, (_req, res) => {
    res.json(getDohProvidersOverview());
  });

  app.post('/api/browser/doh/test-all', aiRateLimiter, async (req, res) => {
    const testHost =
      typeof req.body?.host === 'string' && req.body.host.trim()
        ? req.body.host.trim().slice(0, 253)
        : 'example.com';
    try {
      const report = await probeAllOfficialDohProviders(testHost);
      res.json(report);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Unable to probe DoH providers.',
      });
    }
  });

  app.post('/api/browser/doh/cache/clear', aiRateLimiter, (_req, res) => {
    res.json({ ok: true, cache: clearDohCache() });
  });

  // M2M Studio — Honest capability detection, authoritative plan entitlements & server-side Gemini AI tools
  app.get('/api/studio/capabilities', (_req, res) => {
    res.json(getStudioCapabilities());
  });

  app.get('/api/studio/entitlements', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const entitlements = await getStudioEntitlements(req.user!, req.rawIdToken);
      res.json(entitlements);
    } catch {
      res.status(500).json({ error: 'Unable to verify Studio plan entitlements.' });
    }
  });

  app.post('/api/studio/ai-assist', requireAiAccess, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const validation = validateStudioAiRequest(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }
    try {
      const entitlements = await getStudioEntitlements(req.user!, req.rawIdToken);
      const output = await runStudioAiAssist({
        request: validation.data,
        entitlements,
      });
      res.json({
        ...output,
        entitlements,
      });
    } catch (error) {
      const statusCode =
        typeof (error as { statusCode?: unknown })?.statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : 500;
      const message = error instanceof Error ? error.message : 'Studio AI assist failed.';
      res.status(statusCode).json({ error: message });
    }
  });

  // Issue authenticated pairing code for connecting Python Desktop + ADB Phone Agent or mobile devices
  app.post('/api/ultron/pairing-code', requireAuth, aiRateLimiter, (req: AuthenticatedRequest, res) => {
    const forceNew = Boolean(
      req.body && typeof req.body === 'object' && (req.body as { fresh?: unknown }).fresh === true
    );
    const issued = issueUltronPairingCode(req.user!.uid, req.user!.email, forceNew);
    res.json(issued);
  });

  // Payment Gateway Configuration Status
  app.get('/api/payments/config', (_req, res) => {
    res.json(getPaymentGatewayStatus());
  });

  // Secure Checkout Session Creation
  app.post(
    '/api/payments/create-checkout-session',
    requireAuth,
    paymentRateLimiter,
    async (req: AuthenticatedRequest, res) => {
      const validation = validateCheckoutRequest(req.body);
      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const appUrl =
        process.env.APP_URL ||
        `${req.protocol}://${req.get('host')}`;

      try {
        const {
          planId,
          billingCycle,
          countryCode,
          paymentMethod,
          paymentReceivedConfirmed,
          paymentReference,
          autopayEnabled,
          autopayMandateRef,
          couponCode,
          isFirstTimeUser,
          useTrial29,
          nonRefundableAccepted,
        } = validation.data;
        const result = await createCheckoutSession({
          uid: req.user!.uid,
          email: req.user!.email,
          planId,
          billingCycle,
          countryCode,
          paymentMethod,
          paymentReceivedConfirmed,
          paymentReference,
          autopayEnabled,
          autopayMandateRef,
          couponCode,
          isFirstTimeUser,
          useTrial29,
          nonRefundableAccepted,
          appUrl,
        });
        res.json(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to start checkout.';
        const status =
          message.includes('M2Mfamily99') || message.includes('Coupon') || message.includes('₹29')
            ? 400
            : 500;
        res.status(status).json({ error: message });
      }
    }
  );

  // Verify live Stripe Checkout return session
  app.post(
    '/api/payments/verify-stripe-session',
    requireAuth,
    paymentRateLimiter,
    async (req: AuthenticatedRequest, res) => {
      const validation = validateStripeSessionVerificationRequest(req.body);
      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }

      try {
        const result = await verifyStripeCheckoutSession(validation.sessionId, req.user!.uid);
        res.json(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to verify Stripe session.';
        res.status(400).json({ error: message });
      }
    }
  );

  // M2M Games Hub REST API (session verification, anti-cheat scoring, package security scanner)
  app.use('/api/games', createGamesRouter());

  // M2M Developer Console + App Store + Games Store REST API
  app.use('/api/dev-store', createDeveloperStoreRouter());

  // M2M StoryVerse AI (Stories, Screenplays, Continuity, Translation & Multilingual Audiobooks)
  app.use('/api/storyverse', createStoryverseRouter());

  // M2M AI Accountant (OCR Scanner, Bank Statement Parser, Grounded AI CFO, Board Reports)
  app.use('/api/accountant', createAccountantRouter());

  // M2M AI Context-Aware Gemini Support & Multi-Step Booking Chatbot
  app.use('/api/support-chat', createSupportChatRouter());

  // M2M AI Razorpay Subscriptions, Credit Packs, GST Invoices, Refunds & Revenue Analytics
  app.use('/api/razorpay', createRazorpayRouter());

  // M2M AI Ultimate Zero-API-Key Open-Source Inference Gateway & Self-Hosted Workers
  app.use('/api/open-ai', createOpenAiRouter());

  // Ensure unmatched /api/* endpoints always return JSON 404 instead of falling through to SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve Vite dev middleware in dev, or built static dist/ in production
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      plugins: [
        {
          name: 'disable-hmr-client-websocket',
          transform(code, id) {
            if (id.includes('vite/dist/client/client')) {
              return code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled in preview */'
                )
                .replace('console.debug("[vite] connecting...");', '');
            }
            return null;
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const httpServer = http.createServer(app);
  const handleVoiceUpgrade = createVoiceUpgradeHandler();
  const handleUltronBridgeUpgrade = createUltronBridgeHandler();
  const handleGamesMultiplayerUpgrade = createMultiplayerGamesHandler();

  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = (request.url || '').split('?')[0];
    if (pathname === '/ws/voice') {
      handleVoiceUpgrade(request, socket, head);
      return;
    }
    if (pathname === '/ws/ultron-bridge') {
      handleUltronBridgeUpgrade(request, socket, head);
      return;
    }
    if (pathname === '/ws/games') {
      handleGamesMultiplayerUpgrade(request, socket, head);
      return;
    }
    socket.destroy();
  });

  let activePort = PORT;
  let retriedFallbackPort = false;

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && !retriedFallbackPort && activePort !== 3000) {
      retriedFallbackPort = true;
      console.warn(
        `[server] Port ${activePort} is already in use; falling back to port 3000.`
      );
      activePort = 3000;
      httpServer.listen(activePort, '0.0.0.0');
      return;
    }
    console.error('HTTP server error:', err);
    process.exit(1);
  });

  httpServer.listen(activePort, '0.0.0.0', () => {
    console.log(`M2M AI server running on http://0.0.0.0:${activePort}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start M2M AI server:', err);
  process.exit(1);
});
