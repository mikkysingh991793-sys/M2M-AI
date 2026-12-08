import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import {
  requireAiAccess,
  requireAiAccessReadOnly,
  requireAuth,
  type AuthenticatedRequest,
} from './server/middleware/auth.ts';
import { createRateLimiter } from './server/middleware/rateLimit.ts';
import {
  fetchUserPlanFromFirestoreWithIdToken,
  getApiKeyUsageStatus,
  mintUserApiKey,
  revokeUserApiKey,
} from './server/services/apiKeyService.ts';
import {
  generateSpeechAudio,
  generateTextResponse,
  streamTextResponse,
} from './server/services/geminiService.ts';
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
  createBrowserProxySession,
  destroyBrowserProxySession,
  handleBrowserProxyRequest,
  updateBrowserProxySessionUa,
} from './server/services/browserProxyService.ts';
import { runAdvancedBrowserSearch } from './server/services/browserSearchService.ts';
import {
  validateAiRequest,
  validateAttachmentsInput,
  validateCheckoutRequest,
  validateCreateApiKeyRequest,
  validatePluginsInput,
  validateRevokeApiKeyRequest,
  validateStripeSessionVerificationRequest,
  validateTtsRequest,
} from './server/validation.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers (preserving iframe embedding for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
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
      res.json({ received: true });
    }
  );

  // In-App Browser Proxy route must receive raw unparsed request bodies before express.json()
  const browserProxyRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 400,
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

  // JSON body limit allowing compressed camera/photo/PDF uploads while staying bounded
  app.use(express.json({ limit: '6mb' }));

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

  // Public health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'M2M AI',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      timestamp: new Date().toISOString(),
    });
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
        fetchTopicVisualMedia({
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
      const mediaPromise = fetchTopicVisualMedia({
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
    const plugins = validatePluginsInput(body.plugins);
    const mode =
      body.mode === 'sticker' ||
      body.mode === 'write_edit' ||
      body.mode === 'blueprint' ||
      body.mode === 'image'
        ? body.mode
        : 'image';

    try {
      const status = await handleImageIntegrationRequest({
        prompt: body.prompt.trim(),
        mode,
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

  // Separate Video Generation Integration route
  app.post('/api/ai/video', requireAuth, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const body = req.body as {
      prompt?: unknown;
      duration?: unknown;
      aspectRatio?: unknown;
      generateStoryboardOnly?: unknown;
    };
    if (typeof body?.prompt !== 'string' || body.prompt.trim().length === 0 || body.prompt.length > 2000) {
      res.status(400).json({ error: 'Please provide a video concept (1 to 2,000 characters).' });
      return;
    }

    try {
      const status = await handleVideoIntegrationRequest({
        prompt: body.prompt.trim(),
        duration: typeof body.duration === 'string' ? body.duration : '15s',
        aspectRatio: typeof body.aspectRatio === 'string' ? body.aspectRatio : '16:9',
        generateStoryboardOnly: Boolean(body.generateStoryboardOnly),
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

  // In-App Browser isolated Cookie Jar session management (Regular vs Incognito)
  app.post('/api/browser/session', aiRateLimiter, (req, res) => {
    const body = (req.body || {}) as { isIncognito?: unknown; uaMode?: unknown };
    const isIncognito = Boolean(body.isIncognito);
    const uaMode = body.uaMode === 'desktop' ? 'desktop' : 'mobile';
    res.json(createBrowserProxySession(isIncognito, uaMode));
  });

  app.patch('/api/browser/session', aiRateLimiter, (req, res) => {
    const body = (req.body || {}) as { sessionId?: unknown; sig?: unknown; uaMode?: unknown };
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
    const sig = typeof body.sig === 'string' ? body.sig : '';
    const uaMode = body.uaMode === 'desktop' ? 'desktop' : 'mobile';
    const ok = updateBrowserProxySessionUa(sessionId, sig, uaMode);
    if (!ok) {
      res.status(404).json({ error: 'Browser session not found.' });
      return;
    }
    res.json({ ok: true, uaMode });
  });

  app.delete('/api/browser/session', (req, res) => {
    const sessionId = typeof req.query.ctx === 'string' ? req.query.ctx : '';
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';
    const removed = destroyBrowserProxySession(sessionId, sig);
    res.json({ ok: removed });
  });

  // Multi-Engine Live Web Search (Google, Bing, Baidu, Yahoo, Yandex, Naver + AI Mode)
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

  // Issue authenticated pairing code for connecting Python Desktop + ADB Phone Agent or mobile devices
  app.post('/api/ultron/pairing-code', requireAuth, aiRateLimiter, (req: AuthenticatedRequest, res) => {
    const issued = issueUltronPairingCode(req.user!.uid, req.user!.email);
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
          appUrl,
        });
        res.json(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to start checkout.';
        res.status(500).json({ error: message });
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

  // Create signed M2M API Key connected to the caller's verified plan & billing status
  app.post('/api/keys', requireAuth, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const validation = validateCreateApiKeyRequest(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      const userPlan = await fetchUserPlanFromFirestoreWithIdToken(
        req.rawIdToken || '',
        req.user!.uid
      );
      const minted = mintUserApiKey({
        uid: req.user!.uid,
        plan: userPlan.plan,
        dailyLimit: userPlan.dailyLimit,
      });

      res.json({
        keyId: minted.keyId,
        name: validation.name,
        apiKey: minted.apiKey,
        keyPrefix: minted.keyPrefix,
        keyHash: minted.keyHash,
        plan: minted.plan,
        dailyLimit: minted.dailyLimit,
        autopayConnected:
          validation.autopayConnected ||
          (userPlan.plan !== 'free' && Boolean(userPlan.activeSubscriptionId)),
        issuedAt: minted.issuedAt,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to generate API key.';
      res.status(500).json({ error: message });
    }
  });

  // Revoke an active M2M API Key on server
  app.post('/api/keys/revoke', requireAuth, aiRateLimiter, (req: AuthenticatedRequest, res) => {
    const validation = validateRevokeApiKeyRequest(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }
    revokeUserApiKey(validation.keyId);
    res.json({ ok: true, keyId: validation.keyId });
  });

  // Check API Key plan & quota status without consuming a generation credit
  app.get('/api/v1/status', requireAiAccessReadOnly, (req: AuthenticatedRequest, res) => {
    if (req.user?.authType === 'api_key' && req.user.apiKey) {
      const quota = getApiKeyUsageStatus(req.user.apiKey);
      res.json({
        ok: true,
        authType: 'api_key',
        keyId: req.user.apiKey.keyId,
        uid: req.user.uid,
        plan: req.user.apiKey.plan,
        quota,
      });
      return;
    }

    res.json({
      ok: true,
      authType: 'firebase',
      uid: req.user?.uid || '',
      email: req.user?.email || '',
    });
  });

  // Developer API REST completion endpoint (supports Authorization: Bearer m2m_live_... or x-api-key)
  app.post('/api/v1/generate', requireAiAccess, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const rawBody =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? { toolId: 'coding', ...(req.body as Record<string, unknown>) }
        : req.body;

    const validation = validateAiRequest(rawBody);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const { toolId, prompt, history, options, researchMode, plugins, attachments } =
      validation.data;
    if (toolId === 'image') {
      res.status(400).json({ error: 'Use /api/ai/image for image generation requests.' });
      return;
    }

    try {
      const result = await generateTextResponse({
        toolId,
        prompt,
        history,
        options,
        researchMode,
        plugins,
        attachments,
      });
      res.json({
        ok: true,
        toolId,
        model: result.model,
        text: result.text,
        sources: result.sources,
        plan: req.user?.apiKey?.plan || 'authenticated',
        quota: req.user?.apiKey ? getApiKeyUsageStatus(req.user.apiKey) : undefined,
      });
    } catch (error) {
      const statusCode =
        typeof (error as { statusCode?: unknown })?.statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : 500;
      const message = error instanceof Error ? error.message : 'Unable to generate response.';
      res.status(statusCode).json({ error: message });
    }
  });

  // Serve Vite dev middleware in dev, or built static dist/ in production
  if (!isProd) {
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
    socket.destroy();
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`M2M AI server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start M2M AI server:', err);
  process.exit(1);
});
