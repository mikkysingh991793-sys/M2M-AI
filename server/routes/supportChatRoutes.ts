import express from 'express';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import {
  SUPPORT_SERVICES,
  type BookingDraft,
  type SupportAppContext,
} from '../../shared/supportChat.ts';
import {
  cancelBookingForOwner,
  createConfirmedBookingFromDraft,
  getAvailableSlotsSummary,
  getSupportChatState,
  issueGuestSessionToken,
  listBookingsForOwner,
  resetSupportChatSession,
  resolveSupportChatIdentity,
  runSupportChatTurn,
  updateDraftDirectly,
} from '../services/supportChatService.ts';
import { isGeminiConfigured } from '../services/geminiService.ts';

function sanitizeContext(raw: unknown): SupportAppContext {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const str = (key: string, max: number) =>
    typeof input[key] === 'string' ? (input[key] as string).trim().slice(0, max) : undefined;
  const surfaceMode = input.surfaceMode === 'app' || input.surfaceMode === 'website' ? input.surfaceMode : undefined;
  return {
    routeView: str('routeView', 40) || 'home',
    activeToolId: str('activeToolId', 40),
    activeToolName: str('activeToolName', 80),
    surfaceMode,
    timezone: str('timezone', 64),
    locale: str('locale', 20),
    userPlan: str('userPlan', 24),
    userName: str('userName', 100),
    userEmail: str('userEmail', 160),
  };
}

function sendSseEvent(res: express.Response, event: string, data: unknown): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function getErrorStatus(err: unknown): number {
  if (err && typeof err === 'object' && 'statusCode' in err) {
    const code = Number((err as { statusCode?: number }).statusCode);
    if (Number.isInteger(code) && code >= 400 && code < 600) return code;
  }
  return 500;
}

export function createSupportChatRouter() {
  const router = express.Router();

  const chatLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 25,
    prefix: 'support_chat',
  });

  // Public metadata & catalog
  router.get('/catalog', (req, res) => {
    const serviceId = typeof req.query.serviceId === 'string' ? req.query.serviceId : undefined;
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    res.json({
      geminiConfigured: isGeminiConfigured(),
      services: SUPPORT_SERVICES,
      availability: getAvailableSlotsSummary(serviceId, date),
    });
  });

  // Issue opaque signed guest session token for iframe-safe session isolation
  router.post('/session', async (req, res) => {
    try {
      const identity = await resolveSupportChatIdentity(req);
      const state = getSupportChatState(identity.ownerKey);
      res.json({
        sessionToken: identity.issuedSessionToken || (!identity.isAuthenticated ? req.headers['x-m2m-chat-session'] || issueGuestSessionToken() : undefined),
        isAuthenticated: identity.isAuthenticated,
        ...state,
      });
    } catch {
      res.status(500).json({ error: 'Unable to initialize support chat session.' });
    }
  });

  // Get current draft, bookings & recent history
  router.get('/state', async (req, res) => {
    try {
      const identity = await resolveSupportChatIdentity(req);
      const state = getSupportChatState(identity.ownerKey);
      res.json({
        sessionToken: identity.issuedSessionToken,
        isAuthenticated: identity.isAuthenticated,
        ...state,
      });
    } catch {
      res.status(500).json({ error: 'Unable to load support chat state.' });
    }
  });

  // Start a new conversation (preserves confirmed bookings)
  router.post('/reset', async (req, res) => {
    try {
      const identity = await resolveSupportChatIdentity(req);
      const state = resetSupportChatSession(identity.ownerKey);
      res.json({
        sessionToken: identity.issuedSessionToken,
        ok: true,
        ...state,
      });
    } catch {
      res.status(500).json({ error: 'Unable to reset support chat session.' });
    }
  });

  // Direct booking draft patch from quick-select UI chips
  router.patch('/draft', async (req, res) => {
    try {
      const identity = await resolveSupportChatIdentity(req);
      const patch = req.body && typeof req.body === 'object' ? (req.body as Partial<BookingDraft>) : {};
      const updated = updateDraftDirectly(identity.ownerKey, patch);
      res.json({
        sessionToken: identity.issuedSessionToken,
        ...updated,
      });
    } catch {
      res.status(500).json({ error: 'Unable to update booking draft.' });
    }
  });

  // Confirm booking directly from interactive booking summary card
  router.post('/bookings/confirm', chatLimiter, async (req, res) => {
    try {
      const identity = await resolveSupportChatIdentity(req);
      const overrides = req.body && typeof req.body === 'object' ? (req.body as Partial<BookingDraft>) : undefined;
      const result = createConfirmedBookingFromDraft(identity.ownerKey, overrides);
      if (!result.ok) {
        res.status(400).json({ error: result.error, missingFields: result.missingFields });
        return;
      }
      res.json({
        sessionToken: identity.issuedSessionToken,
        booking: result.booking,
        bookings: listBookingsForOwner(identity.ownerKey),
      });
    } catch {
      res.status(500).json({ error: 'Unable to confirm booking.' });
    }
  });

  // Cancel a booking owned by this session/user
  router.post('/bookings/:code/cancel', chatLimiter, async (req, res) => {
    try {
      const identity = await resolveSupportChatIdentity(req);
      const code = String(req.params.code || '').trim();
      if (!code || code.length > 80) {
        res.status(400).json({ error: 'Invalid booking code.' });
        return;
      }
      const result = cancelBookingForOwner(identity.ownerKey, code);
      if (!result.ok) {
        res.status(404).json({ error: result.error });
        return;
      }
      res.json({
        booking: result.booking,
        bookings: listBookingsForOwner(identity.ownerKey),
      });
    } catch {
      res.status(500).json({ error: 'Unable to cancel booking.' });
    }
  });

  // Streaming SSE endpoint for live action/progress badges and Gemini replies
  router.post('/stream', chatLimiter, async (req, res) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message || message.length > 2000) {
      res.status(400).json({ error: 'Message must be between 1 and 2,000 characters.' });
      return;
    }

    const identity = await resolveSupportChatIdentity(req);
    const context = sanitizeContext(req.body?.context);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    if (identity.issuedSessionToken) {
      sendSseEvent(res, 'session', { sessionToken: identity.issuedSessionToken });
    }

    let closed = false;
    req.on('close', () => {
      closed = true;
    });

    try {
      const result = await runSupportChatTurn({
        identity,
        message,
        context,
        hooks: {
          onStatus: (label) => {
            if (!closed) sendSseEvent(res, 'status', { label });
          },
          onAction: (action) => {
            if (!closed) sendSseEvent(res, 'action', action);
          },
          onState: (state) => {
            if (!closed) sendSseEvent(res, 'state', state);
          },
        },
      });

      if (closed) return;

      // Stream text cleanly in small word chunks for responsive rendering
      const words = result.text.split(/(\s+)/);
      const chunkSize = Math.max(2, Math.ceil(words.length / 24));
      for (let i = 0; i < words.length; i += chunkSize) {
        if (closed) break;
        sendSseEvent(res, 'delta', { text: words.slice(i, i + chunkSize).join('') });
      }

      if (!closed) {
        sendSseEvent(res, 'done', result);
      }
    } catch (err) {
      if (!closed) {
        const errorMessage = err instanceof Error ? err.message : 'Unable to complete Gemini response.';
        sendSseEvent(res, 'error', { error: errorMessage, statusCode: getErrorStatus(err) });
      }
    } finally {
      if (!closed) res.end();
    }
  });

  // Non-streaming JSON fallback endpoint
  router.post('/message', chatLimiter, async (req, res) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message || message.length > 2000) {
      res.status(400).json({ error: 'Message must be between 1 and 2,000 characters.' });
      return;
    }

    try {
      const identity = await resolveSupportChatIdentity(req);
      const context = sanitizeContext(req.body?.context);
      const result = await runSupportChatTurn({ identity, message, context });
      res.json({
        sessionToken: identity.issuedSessionToken,
        ...result,
      });
    } catch (err) {
      const status = getErrorStatus(err);
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Unable to reach Gemini right now.',
      });
    }
  });

  return router;
}
