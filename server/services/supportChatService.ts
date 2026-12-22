import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';
import { getClient, isGeminiConfigured } from './geminiService.ts';
import { verifyFirebaseToken, type AuthenticatedUser } from '../middleware/auth.ts';
import {
  DEFAULT_TIME_SLOTS,
  SUPPORT_SERVICES,
  formatTimeSlotLabel,
  getMissingBookingFields,
  getServiceById,
  type BookingDraft,
  type ChatActionBadge,
  type ConfirmedBooking,
  type SuggestedRouteAction,
  type SupportAppContext,
  type SupportServiceSpec,
} from '../../shared/supportChat.ts';

const CHAT_MODEL = 'gemini-helium';
const MAX_TOOL_ROUNDS = 4;
const MAX_HISTORY_TURNS = 24;
const MAX_SESSIONS = 2000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const BOOKINGS_STORE_PATH = path.resolve(process.cwd(), '.m2m-support-bookings.json');

const SESSION_SIGNING_SECRET =
  process.env.SUPPORT_CHAT_SESSION_SECRET ||
  process.env.DEV_STORE_SIGNING_SECRET ||
  crypto.randomBytes(32).toString('hex');

const VALID_TOOL_IDS = new Set([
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
  'fashion',
  'architecture',
  'storyverse',
  'accountant',
]);

const VALID_ROUTE_VIEWS = new Set([
  'home',
  'tool',
  'games',
  'store',
  'developer',
  'workspace',
  'dashboard',
  'billing',
  'browser_portal',
]);

const VALID_SERVICE_IDS = new Set<SupportServiceSpec['id']>(
  SUPPORT_SERVICES.map((s) => s.id)
);

interface StoredBookingRecord extends ConfirmedBooking {
  ownerKey: string;
}

interface TurnHistoryItem {
  role: 'user' | 'model';
  text: string;
}

interface ChatSessionState {
  ownerKey: string;
  previousInteractionId?: string;
  draft: BookingDraft;
  history: TurnHistoryItem[];
  updatedAt: number;
}

export interface SupportChatIdentity {
  ownerKey: string;
  isAuthenticated: boolean;
  user?: AuthenticatedUser;
  issuedSessionToken?: string;
}

export interface SupportTurnResult {
  messageId: string;
  text: string;
  draft: BookingDraft;
  missingFields: string[];
  confirmedBooking?: ConfirmedBooking;
  bookings: ConfirmedBooking[];
  suggestedRoute?: SuggestedRouteAction;
  actions: ChatActionBadge[];
  quickReplies: string[];
  model: string;
}

const sessions = new Map<string, ChatSessionState>();
let persistedBookings: StoredBookingRecord[] = loadBookingsFromDisk();

function loadBookingsFromDisk(): StoredBookingRecord[] {
  try {
    if (!fs.existsSync(BOOKINGS_STORE_PATH)) return [];
    const raw = fs.readFileSync(BOOKINGS_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredBookingRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.ownerKey === 'string' &&
        typeof item.confirmationCode === 'string' &&
        typeof item.serviceId === 'string'
    );
  } catch {
    return [];
  }
}

function saveBookingsToDisk(): void {
  try {
    const tmpPath = `${BOOKINGS_STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(persistedBookings.slice(-500), null, 2), 'utf8');
    fs.renameSync(tmpPath, BOOKINGS_STORE_PATH);
  } catch (err) {
    console.warn('[supportChat] Failed to persist bookings:', err instanceof Error ? err.message : err);
  }
}

function stripOwnerKey(record: StoredBookingRecord): ConfirmedBooking {
  const { ownerKey: _ownerKey, ...publicRecord } = record;
  return publicRecord;
}

function signGuestSessionId(sessionId: string): string {
  const mac = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(sessionId)
    .digest('base64url');
  return `${sessionId}.${mac}`;
}

function verifyGuestSessionToken(token: string | undefined): string | null {
  if (!token || typeof token !== 'string' || token.length > 200) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [sessionId, sig] = parts;
  if (!/^[a-f0-9]{24,64}$/.test(sessionId) || !sig) return null;
  const expected = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(sessionId)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return sessionId;
}

export function issueGuestSessionToken(): string {
  const sessionId = crypto.randomBytes(16).toString('hex');
  return signGuestSessionId(sessionId);
}

export async function resolveSupportChatIdentity(req: Request): Promise<SupportChatIdentity> {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const rawToken = authHeader.slice(7).trim();
    if (rawToken && rawToken.length <= 8192) {
      try {
        const user = await verifyFirebaseToken(rawToken);
        if (user.uid) {
          return {
            ownerKey: `user:${user.uid}`,
            isAuthenticated: true,
            user,
          };
        }
      } catch {
        // Fall through to guest session cleanly for support concierge access
      }
    }
  }

  const headerSession = req.headers['x-m2m-chat-session'];
  const token = typeof headerSession === 'string' ? headerSession.trim() : undefined;
  const verifiedGuestId = verifyGuestSessionToken(token);
  if (verifiedGuestId) {
    return {
      ownerKey: `guest:${verifiedGuestId}`,
      isAuthenticated: false,
    };
  }

  const newToken = issueGuestSessionToken();
  const newGuestId = verifyGuestSessionToken(newToken)!;
  return {
    ownerKey: `guest:${newGuestId}`,
    isAuthenticated: false,
    issuedSessionToken: newToken,
  };
}

function getOrCreateSession(ownerKey: string): ChatSessionState {
  const now = Date.now();
  const existing = sessions.get(ownerKey);
  if (existing && now - existing.updatedAt < SESSION_TTL_MS) {
    existing.updatedAt = now;
    return existing;
  }

  if (sessions.size >= MAX_SESSIONS) {
    for (const [key, sess] of sessions.entries()) {
      if (now - sess.updatedAt >= SESSION_TTL_MS) {
        sessions.delete(key);
      }
    }
    if (sessions.size >= MAX_SESSIONS) {
      const oldestKey = sessions.keys().next().value;
      if (oldestKey) sessions.delete(oldestKey);
    }
  }

  const fresh: ChatSessionState = {
    ownerKey,
    draft: {},
    history: [],
    updatedAt: now,
  };
  sessions.set(ownerKey, fresh);
  return fresh;
}

export function getSupportChatState(ownerKey: string): {
  draft: BookingDraft;
  missingFields: string[];
  bookings: ConfirmedBooking[];
  history: TurnHistoryItem[];
} {
  const session = getOrCreateSession(ownerKey);
  const bookings = listBookingsForOwner(ownerKey);
  return {
    draft: { ...session.draft },
    missingFields: getMissingBookingFields(session.draft),
    bookings,
    history: session.history.slice(-MAX_HISTORY_TURNS),
  };
}

export function resetSupportChatSession(ownerKey: string): {
  draft: BookingDraft;
  missingFields: string[];
  bookings: ConfirmedBooking[];
} {
  const session = getOrCreateSession(ownerKey);
  session.previousInteractionId = undefined;
  session.draft = {};
  session.history = [];
  session.updatedAt = Date.now();
  return {
    draft: {},
    missingFields: getMissingBookingFields({}),
    bookings: listBookingsForOwner(ownerKey),
  };
}

export function updateDraftDirectly(
  ownerKey: string,
  patch: Partial<BookingDraft>
): { draft: BookingDraft; missingFields: string[] } {
  const session = getOrCreateSession(ownerKey);
  applySafeDraftPatch(session.draft, patch);
  session.updatedAt = Date.now();
  return {
    draft: { ...session.draft },
    missingFields: getMissingBookingFields(session.draft),
  };
}

export function listBookingsForOwner(ownerKey: string): ConfirmedBooking[] {
  return persistedBookings
    .filter((b) => b.ownerKey === ownerKey)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(stripOwnerKey);
}

function getUpcomingDatesIso(daysCount = 10): string[] {
  const dates: string[] = [];
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  for (let i = 1; i <= daysCount; i += 1) {
    const dt = new Date(start.getTime() + i * 86_400_000);
    dates.push(dt.toISOString().slice(0, 10));
  }
  return dates;
}

function getOpenSlotsForDate(serviceId: string, dateStr: string): string[] {
  const taken = new Set(
    persistedBookings
      .filter(
        (b) =>
          b.status === 'confirmed' &&
          b.serviceId === serviceId &&
          b.preferredDate === dateStr
      )
      .map((b) => b.preferredTime)
  );
  return DEFAULT_TIME_SLOTS.filter((slot) => !taken.has(slot));
}

function normalizeDateInput(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return undefined;
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return trimmed;
}

function normalizeTimeInput(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (/^\d{2}:\d{2}$/.test(trimmed)) {
    const [h, m] = trimmed.split(':').map(Number);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return trimmed;
  }
  const match = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (match) {
    let h = Number(match[1]);
    const m = Number(match[2] || '0');
    const ampm = match[3].toLowerCase();
    if (h < 1 || h > 12 || m < 0 || m > 59) return undefined;
    if (ampm === 'pm' && h !== 12) h += 12;
    if (ampm === 'am' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  return undefined;
}

function applySafeDraftPatch(target: BookingDraft, patch: Record<string, unknown>): string[] {
  const updatedFields: string[] = [];

  if (typeof patch.serviceId === 'string' && VALID_SERVICE_IDS.has(patch.serviceId as SupportServiceSpec['id'])) {
    target.serviceId = patch.serviceId as SupportServiceSpec['id'];
    updatedFields.push('service');
  }
  if (patch.preferredDate !== undefined) {
    const normalized = normalizeDateInput(patch.preferredDate);
    if (normalized) {
      target.preferredDate = normalized;
      updatedFields.push('date');
    }
  }
  if (patch.preferredTime !== undefined) {
    const normalized = normalizeTimeInput(patch.preferredTime);
    if (normalized) {
      target.preferredTime = normalized;
      updatedFields.push('time');
    }
  }
  if (typeof patch.timezone === 'string' && patch.timezone.trim().length >= 2 && patch.timezone.trim().length <= 64) {
    target.timezone = patch.timezone.trim();
    updatedFields.push('timezone');
  }
  if (typeof patch.fullName === 'string' && patch.fullName.trim().length >= 2 && patch.fullName.trim().length <= 100) {
    target.fullName = patch.fullName.trim();
    updatedFields.push('full name');
  }
  if (typeof patch.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.email.trim()) && patch.email.trim().length <= 160) {
    target.email = patch.email.trim().toLowerCase();
    updatedFields.push('email');
  }
  if (typeof patch.phone === 'string' && patch.phone.trim().length <= 32) {
    const cleanPhone = patch.phone.trim();
    if (cleanPhone) {
      target.phone = cleanPhone;
      updatedFields.push('phone');
    }
  }
  if (patch.attendees !== undefined) {
    const count = Number(patch.attendees);
    if (Number.isInteger(count) && count >= 1 && count <= 50) {
      target.attendees = count;
      updatedFields.push('attendees');
    }
  }
  if (typeof patch.notes === 'string' && patch.notes.trim().length <= 500) {
    target.notes = patch.notes.trim();
    updatedFields.push('notes');
  }

  return updatedFields;
}

function generateConfirmationCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(5);
  let suffix = '';
  for (let i = 0; i < 5; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `M2M-BK-${suffix}`;
}

export function createConfirmedBookingFromDraft(
  ownerKey: string,
  explicitOverrides?: Partial<BookingDraft>
): { ok: true; booking: ConfirmedBooking } | { ok: false; error: string; missingFields?: string[] } {
  const session = getOrCreateSession(ownerKey);
  if (explicitOverrides) {
    applySafeDraftPatch(session.draft, explicitOverrides as Record<string, unknown>);
  }
  const missingFields = getMissingBookingFields(session.draft);
  if (missingFields.length > 0) {
    return {
      ok: false,
      error: `Missing required booking details: ${missingFields.join(', ')}.`,
      missingFields,
    };
  }

  const service = getServiceById(session.draft.serviceId);
  if (!service) {
    return { ok: false, error: 'Selected service was not found.' };
  }

  const dateStr = session.draft.preferredDate!;
  const timeStr = session.draft.preferredTime!;

  const conflict = persistedBookings.find(
    (b) =>
      b.status === 'confirmed' &&
      b.serviceId === service.id &&
      b.preferredDate === dateStr &&
      b.preferredTime === timeStr
  );
  if (conflict) {
    const open = getOpenSlotsForDate(service.id, dateStr);
    return {
      ok: false,
      error: `That slot (${dateStr} at ${formatTimeSlotLabel(timeStr)}) is already booked. Open times that day: ${
        open.length > 0 ? open.map(formatTimeSlotLabel).join(', ') : 'none left'
      }.`,
    };
  }

  const record: StoredBookingRecord = {
    id: crypto.randomUUID(),
    ownerKey,
    confirmationCode: generateConfirmationCode(),
    serviceId: service.id,
    serviceName: service.name,
    durationMinutes: service.durationMinutes,
    preferredDate: dateStr,
    preferredTime: timeStr,
    timezone: session.draft.timezone || 'UTC',
    fullName: session.draft.fullName!,
    email: session.draft.email!,
    phone: session.draft.phone,
    attendees: session.draft.attendees || 1,
    notes: session.draft.notes,
    status: 'confirmed',
    createdAt: new Date().toISOString(),
  };

  persistedBookings.push(record);
  saveBookingsToDisk();
  session.draft = {};
  session.updatedAt = Date.now();

  return { ok: true, booking: stripOwnerKey(record) };
}

export function cancelBookingForOwner(
  ownerKey: string,
  identifier: string
): { ok: true; booking: ConfirmedBooking } | { ok: false; error: string } {
  const needle = identifier.trim().toLowerCase();
  const target = persistedBookings.find(
    (b) =>
      b.ownerKey === ownerKey &&
      (b.id.toLowerCase() === needle || b.confirmationCode.toLowerCase() === needle)
  );
  if (!target) {
    return { ok: false, error: 'Booking not found for this account/session.' };
  }
  if (target.status === 'cancelled') {
    return { ok: true, booking: stripOwnerKey(target) };
  }
  target.status = 'cancelled';
  target.cancelledAt = new Date().toISOString();
  saveBookingsToDisk();
  return { ok: true, booking: stripOwnerKey(target) };
}

export function getAvailableSlotsSummary(serviceId?: string, dateStr?: string) {
  const normalizedServiceId =
    serviceId && VALID_SERVICE_IDS.has(serviceId as SupportServiceSpec['id'])
      ? (serviceId as SupportServiceSpec['id'])
      : SUPPORT_SERVICES[0].id;
  const upcomingDates = getUpcomingDatesIso(10);
  const datesToInspect = dateStr && normalizeDateInput(dateStr) ? [normalizeDateInput(dateStr)!] : upcomingDates.slice(0, 5);
  return {
    serviceId: normalizedServiceId,
    dates: datesToInspect.map((d) => ({
      date: d,
      openSlots: getOpenSlotsForDate(normalizedServiceId, d),
    })),
  };
}

const SUPPORT_TOOLS = [
  {
    type: 'function' as const,
    name: 'get_service_catalog',
    description:
      'Returns all bookable M2M AI support, onboarding, enterprise, accountant, and studio consultation services along with upcoming open date/time slots.',
    parameters: {
      type: 'object',
      properties: {
        serviceId: {
          type: 'string',
          description:
            'Optional service ID to check slots for: onboarding_demo, technical_support, enterprise_review, accountant_setup, studio_walkthrough.',
        },
        date: {
          type: 'string',
          description: 'Optional YYYY-MM-DD date to inspect open slots for.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'check_slot_availability',
    description: 'Check if a specific service, date (YYYY-MM-DD), and time (HH:mm) slot is available.',
    parameters: {
      type: 'object',
      properties: {
        serviceId: {
          type: 'string',
          description: 'One of onboarding_demo, technical_support, enterprise_review, accountant_setup, studio_walkthrough.',
        },
        date: {
          type: 'string',
          description: 'Date in YYYY-MM-DD format.',
        },
        time: {
          type: 'string',
          description: 'Time in 24-hour HH:mm format (e.g. 14:00) or 12-hour format (e.g. 2:00 PM).',
        },
      },
      required: ['serviceId', 'date', 'time'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_booking_draft',
    description:
      'Save or update any booking fields provided by the user so the multi-step booking state is remembered across turns. Call this whenever the user shares a service, date, time, name, email, phone, attendee count, timezone, or notes.',
    parameters: {
      type: 'object',
      properties: {
        serviceId: {
          type: 'string',
          description: 'onboarding_demo, technical_support, enterprise_review, accountant_setup, or studio_walkthrough.',
        },
        preferredDate: {
          type: 'string',
          description: 'Date in YYYY-MM-DD format.',
        },
        preferredTime: {
          type: 'string',
          description: 'Time in HH:mm (24-hour) format.',
        },
        timezone: {
          type: 'string',
          description: 'IANA timezone (e.g. America/Los_Angeles, Asia/Kolkata, UTC).',
        },
        fullName: {
          type: 'string',
          description: 'Full name of the person booking.',
        },
        email: {
          type: 'string',
          description: 'Email address for the booking confirmation.',
        },
        phone: {
          type: 'string',
          description: 'Optional phone number.',
        },
        attendees: {
          type: 'integer',
          description: 'Number of attendees (1 to 50).',
        },
        notes: {
          type: 'string',
          description: 'Optional agenda or topic notes.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'confirm_booking',
    description:
      'Finalize and create a confirmed booking from the saved draft. ONLY call this AFTER the user has explicitly confirmed the complete summary (service, date, time, name, and email).',
    parameters: {
      type: 'object',
      properties: {
        confirmedByUser: {
          type: 'boolean',
          description: 'Must be true only when the user explicitly agreed to book/confirm.',
        },
      },
      required: ['confirmedByUser'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_my_bookings',
    description: 'List all confirmed and cancelled bookings belonging to the current user/session.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'cancel_booking',
    description: 'Cancel an existing booking by its confirmation code (e.g. M2M-BK-XXXXX) or booking ID.',
    parameters: {
      type: 'object',
      properties: {
        confirmationCodeOrId: {
          type: 'string',
          description: 'The confirmation code (e.g. M2M-BK-XXXXX) or booking ID to cancel.',
        },
      },
      required: ['confirmationCodeOrId'],
    },
  },
  {
    type: 'function' as const,
    name: 'suggest_app_navigation',
    description:
      'Provide a clickable button inside the chat so the user can jump directly to an M2M AI page or tool.',
    parameters: {
      type: 'object',
      properties: {
        label: {
          type: 'string',
          description: 'Short button label (e.g. Open AI Accountant, View Plans & Billing).',
        },
        view: {
          type: 'string',
          description: 'One of home, tool, games, store, developer, workspace, dashboard, billing, browser_portal.',
        },
        toolId: {
          type: 'string',
          description: 'Required when view is "tool". E.g. accountant, chat, music, studio, pdf, ultron, video, image, study.',
        },
        initialTab: {
          type: 'string',
          description: 'Optional when view is "store": apps or games.',
        },
      },
      required: ['label', 'view'],
    },
  },
];

function buildSystemInstruction(
  context: SupportAppContext,
  session: ChatSessionState,
  identity: SupportChatIdentity
): string {
  const todayIso = new Date().toISOString().slice(0, 10);
  const serviceSummary = SUPPORT_SERVICES.map(
    (s) => `- ${s.id}: ${s.name} (${s.durationMinutes} min, ${s.priceLabel}) — ${s.summary}`
  ).join('\n');
  const missing = getMissingBookingFields(session.draft);
  const userLine = identity.isAuthenticated
    ? `Signed-in user: ${identity.user?.name || context.userName || 'M2M User'} (${identity.user?.email || context.userEmail || 'verified'}), plan: ${context.userPlan || 'free'}.`
    : 'Visitor is currently a guest (not signed in).';

  return `You are the M2M AI Support & Booking Concierge, a warm, concise, context-aware AI assistant embedded across the M2M AI platform.

Current Context:
- Today's UTC date: ${todayIso}
- User timezone: ${context.timezone || session.draft.timezone || 'UTC'}
- Current screen: ${context.routeView}${context.activeToolName ? ` (${context.activeToolName} — toolId: ${context.activeToolId})` : ''}
- Surface mode: ${context.surfaceMode || 'website'}
- ${userLine}

Bookable M2M AI Services:
${serviceSummary}

Pricing Snapshot (verified M2M AI plans):
- Free Starter: $0 (25 AI requests/day, core tools, web browser, YouTube AI, ULTRON)
- M2M Basic: ₹199/mo or $3/mo (150 requests/day + Music Studio; first-time coupon M2Mfamily99 gives Month 1 at ₹99; ₹29 30-day starter eligible)
- M2M Pro: ₹299/mo or ₹2,999/yr ($19/mo) (500 requests/day, full tools & Music DAW)
- M2M Enterprise: ₹999/mo or ₹9,999/yr ($79/mo) (5,000 requests/day, governance, audit logs, SLA)

Current Active Booking Draft (remembered across turns):
${JSON.stringify(session.draft)}
Missing required fields to complete booking: ${missing.length > 0 ? missing.join(', ') : 'NONE — ready to confirm once user says yes!'}

Rules & Behavior:
1. Remember everything the user tells you across turns. Never re-ask for information already saved in the active booking draft unless the user wants to change it.
2. When the user wants to book a session, guide them smoothly step-by-step:
   - Service selection -> Preferred Date & Time (call get_service_catalog or check_slot_availability to show real open slots) -> Full Name & Email (plus optional phone/attendees/notes).
   - Every time the user provides ANY booking field (even multiple at once!), immediately call update_booking_draft to persist it.
   - Once all required fields are collected, present a clear, compact summary and ask for explicit confirmation.
   - ONLY call confirm_booking(confirmedByUser: true) AFTER the user explicitly confirms.
3. For general M2M AI questions (about the 20 tools like AI Accountant, StoryVerse AI, M2M Studio, Fashion, Architecture, PDF Studio, Music & Beats, M2M Browser, ULTRON, Plans/Billing, App Store, Games Store), answer accurately and concisely. Use suggest_app_navigation when linking them straight to a tool or billing page would help.
4. Never invent confirmed booking codes, fake tool states, or unverified features. Always rely on tool outputs for booking codes and availability.
5. Keep responses concise, friendly, and scannable (use short bullet points when listing options or summaries).`;
}

function deriveQuickReplies(
  draft: BookingDraft,
  confirmedBooking: ConfirmedBooking | undefined,
  context: SupportAppContext
): string[] {
  if (confirmedBooking) {
    return ['Show my bookings', 'Book another session', 'What can I ask you?'];
  }
  const missing = getMissingBookingFields(draft);
  if (Object.keys(draft).length > 0) {
    if (missing.includes('service')) {
      return ['1-on-1 Onboarding Demo', 'Technical Support Session', 'AI Accountant & GST Setup'];
    }
    if (missing.includes('date')) {
      const dates = getUpcomingDatesIso(3);
      return dates.map((d) => `Book for ${d}`);
    }
    if (missing.includes('time')) {
      const open = draft.serviceId && draft.preferredDate
        ? getOpenSlotsForDate(draft.serviceId, draft.preferredDate).slice(0, 3)
        : ['10:30', '14:00', '16:00'];
      return open.map((s) => formatTimeSlotLabel(s));
    }
    if (missing.length === 0) {
      return ['Yes, confirm my booking', 'Change the time', 'Cancel draft'];
    }
    return [];
  }

  if (context.activeToolId === 'accountant') {
    return ['Book AI Accountant setup call', 'Show open slots tomorrow', 'How do GST reports work?'];
  }
  if (context.activeToolId === 'studio' || context.activeToolId === 'music') {
    return ['Book a Studio walkthrough', 'Compare Pro vs Enterprise', 'Show my bookings'];
  }
  return ['Book a 1-on-1 demo', 'Talk to technical support', 'Compare M2M AI plans'];
}

function isExpiredInteractionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return (
    (status === 400 || status === 404) &&
    /previous_interaction_id|interaction.*not found|expired|invalid interaction/i.test(msg)
  );
}

function extractReadableGeminiError(err: unknown): { statusCode: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const status = Number((err as { status?: number; statusCode?: number })?.status ?? (err as { statusCode?: number })?.statusCode ?? 0);
  if (/PERMISSION_DENIED|API_KEY_INVALID|invalid api key/i.test(raw) || status === 403) {
    return {
      statusCode: 503,
      message: 'The Gemini API key could not be verified. Please check your key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|quota|rate limit/i.test(raw) || status === 429) {
    return {
      statusCode: 429,
      message: 'Gemini quota or rate limit reached right now. Please wait a moment and try again.',
    };
  }
  if (/NOT_FOUND/i.test(raw) || status === 404) {
    return {
      statusCode: 502,
      message: 'The configured Gemini model was not found. Please retry shortly.',
    };
  }
  return {
    statusCode: 502,
    message: raw.length > 220 ? 'Unable to reach Gemini right now. Please try again.' : raw,
  };
}

interface TurnHooks {
  onStatus?: (label: string) => void;
  onAction?: (action: ChatActionBadge) => void;
  onState?: (state: {
    draft: BookingDraft;
    missingFields: string[];
    bookings: ConfirmedBooking[];
    suggestedRoute?: SuggestedRouteAction;
  }) => void;
}

export async function runSupportChatTurn(params: {
  identity: SupportChatIdentity;
  message: string;
  context: SupportAppContext;
  hooks?: TurnHooks;
}): Promise<SupportTurnResult> {
  if (!isGeminiConfigured()) {
    const err = new Error('Gemini API is not configured on the server. Please check Settings > Secrets.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const ai = getClient();
  const session = getOrCreateSession(params.identity.ownerKey);
  if (params.context.timezone && !session.draft.timezone) {
    session.draft.timezone = params.context.timezone.slice(0, 64);
  }
  if (params.identity.isAuthenticated && params.identity.user) {
    if (!session.draft.email && params.identity.user.email) {
      session.draft.email = params.identity.user.email.toLowerCase();
    }
    if (!session.draft.fullName && params.identity.user.name) {
      session.draft.fullName = params.identity.user.name.slice(0, 100);
    }
  }

  const systemInstruction = buildSystemInstruction(params.context, session, params.identity);
  const actions: ChatActionBadge[] = [];
  let suggestedRoute: SuggestedRouteAction | undefined;
  let confirmedBooking: ConfirmedBooking | undefined;

  const contextualPrompt = `[Current view: ${params.context.routeView}${
    params.context.activeToolId ? ` | tool: ${params.context.activeToolId}` : ''
  } | tz: ${params.context.timezone || session.draft.timezone || 'UTC'}]\n${params.message}`;

  const executeToolCall = (name: string, args: Record<string, unknown>): Record<string, unknown> => {
    switch (name) {
      case 'get_service_catalog': {
        const serviceId = typeof args.serviceId === 'string' ? args.serviceId : undefined;
        const dateStr = typeof args.date === 'string' ? args.date : undefined;
        const slots = getAvailableSlotsSummary(serviceId, dateStr);
        const action = { name: 'get_service_catalog', summary: 'Checked open booking slots' };
        actions.push(action);
        params.hooks?.onAction?.(action);
        return {
          services: SUPPORT_SERVICES,
          availability: slots,
        };
      }
      case 'check_slot_availability': {
        const serviceId = typeof args.serviceId === 'string' ? args.serviceId : '';
        const dateStr = normalizeDateInput(args.date);
        const timeStr = normalizeTimeInput(args.time);
        if (!VALID_SERVICE_IDS.has(serviceId as SupportServiceSpec['id']) || !dateStr || !timeStr) {
          return {
            available: false,
            error: 'Please provide a valid serviceId, date (YYYY-MM-DD), and time (HH:mm).',
          };
        }
        const openSlots = getOpenSlotsForDate(serviceId, dateStr);
        const isOpen = openSlots.includes(timeStr);
        const action = {
          name: 'check_slot_availability',
          summary: `${dateStr} ${formatTimeSlotLabel(timeStr)} — ${isOpen ? 'Available' : 'Booked'}`,
        };
        actions.push(action);
        params.hooks?.onAction?.(action);
        return {
          serviceId,
          date: dateStr,
          time: timeStr,
          available: isOpen,
          openSlotsOnDate: openSlots.map((slot) => ({ value: slot, label: formatTimeSlotLabel(slot) })),
        };
      }
      case 'update_booking_draft': {
        const updated = applySafeDraftPatch(session.draft, args);
        const missing = getMissingBookingFields(session.draft);
        const action = {
          name: 'update_booking_draft',
          summary: updated.length > 0 ? `Saved ${updated.join(', ')}` : 'Reviewed booking details',
        };
        actions.push(action);
        params.hooks?.onAction?.(action);
        params.hooks?.onState?.({
          draft: { ...session.draft },
          missingFields: missing,
          bookings: listBookingsForOwner(params.identity.ownerKey),
          suggestedRoute,
        });
        return {
          ok: true,
          updatedFields: updated,
          draft: session.draft,
          missingFields: missing,
          readyToConfirm: missing.length === 0,
        };
      }
      case 'confirm_booking': {
        if (args.confirmedByUser !== true) {
          return {
            ok: false,
            error: 'Ask the user for explicit confirmation before finalizing the booking.',
          };
        }
        const result = createConfirmedBookingFromDraft(params.identity.ownerKey);
        if (!result.ok) {
          return { ok: false, error: result.error, missingFields: result.missingFields };
        }
        confirmedBooking = result.booking;
        const action = {
          name: 'confirm_booking',
          summary: `Confirmed ${result.booking.confirmationCode}`,
        };
        actions.push(action);
        params.hooks?.onAction?.(action);
        params.hooks?.onState?.({
          draft: {},
          missingFields: getMissingBookingFields({}),
          bookings: listBookingsForOwner(params.identity.ownerKey),
          suggestedRoute,
        });
        return { ok: true, booking: result.booking };
      }
      case 'list_my_bookings': {
        const bookings = listBookingsForOwner(params.identity.ownerKey);
        const action = {
          name: 'list_my_bookings',
          summary: `Loaded ${bookings.length} booking${bookings.length === 1 ? '' : 's'}`,
        };
        actions.push(action);
        params.hooks?.onAction?.(action);
        return { bookings };
      }
      case 'cancel_booking': {
        const codeOrId = typeof args.confirmationCodeOrId === 'string' ? args.confirmationCodeOrId : '';
        const res = cancelBookingForOwner(params.identity.ownerKey, codeOrId);
        if (!res.ok) {
          return { ok: false, error: res.error };
        }
        const action = {
          name: 'cancel_booking',
          summary: `Cancelled ${res.booking.confirmationCode}`,
        };
        actions.push(action);
        params.hooks?.onAction?.(action);
        params.hooks?.onState?.({
          draft: { ...session.draft },
          missingFields: getMissingBookingFields(session.draft),
          bookings: listBookingsForOwner(params.identity.ownerKey),
          suggestedRoute,
        });
        return { ok: true, booking: res.booking };
      }
      case 'suggest_app_navigation': {
        const view = typeof args.view === 'string' ? args.view : '';
        const label = typeof args.label === 'string' ? args.label.trim().slice(0, 60) : '';
        const toolId = typeof args.toolId === 'string' ? args.toolId.trim() : undefined;
        const initialTab =
          args.initialTab === 'games' || args.initialTab === 'apps' ? args.initialTab : undefined;
        if (!label || !VALID_ROUTE_VIEWS.has(view)) {
          return { ok: false, error: 'Invalid navigation target.' };
        }
        if (view === 'tool' && (!toolId || !VALID_TOOL_IDS.has(toolId))) {
          return { ok: false, error: 'Invalid toolId for tool navigation.' };
        }
        suggestedRoute = {
          label,
          view: view as SuggestedRouteAction['view'],
          ...(toolId ? { toolId } : {}),
          ...(initialTab ? { initialTab } : {}),
        };
        params.hooks?.onState?.({
          draft: { ...session.draft },
          missingFields: getMissingBookingFields(session.draft),
          bookings: listBookingsForOwner(params.identity.ownerKey),
          suggestedRoute,
        });
        return { ok: true, attachedAction: suggestedRoute };
      }
      default:
        return { ok: false, error: `Unknown tool: ${name}` };
    }
  };

  try {
    params.hooks?.onStatus?.('Thinking with Gemini...');
    let interaction;
    try {
      interaction = await ai.interactions.create({
        model: CHAT_MODEL,
        input: contextualPrompt,
        ...(session.previousInteractionId
          ? { previous_interaction_id: session.previousInteractionId }
          : {}),
        system_instruction: systemInstruction,
        tools: SUPPORT_TOOLS,
        generation_config: { thinking_level: 'low' },
      });
    } catch (firstErr) {
      // Transparently recover if a free-tier previous_interaction_id expired after 1 day
      if (session.previousInteractionId && isExpiredInteractionError(firstErr)) {
        session.previousInteractionId = undefined;
        const replaySteps: Array<
          | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
          | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
        > = [
          ...session.history.slice(-12).map((turn) =>
            turn.role === 'user'
              ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: turn.text }] }
              : { type: 'model_output' as const, content: [{ type: 'text' as const, text: turn.text }] }
          ),
          { type: 'user_input' as const, content: [{ type: 'text' as const, text: contextualPrompt }] },
        ];
        interaction = await ai.interactions.create({
          model: CHAT_MODEL,
          input: replaySteps,
          system_instruction: systemInstruction,
          tools: SUPPORT_TOOLS,
          generation_config: { thinking_level: 'low' },
        });
      } else {
        throw firstErr;
      }
    }

    let latestInteraction = interaction;
    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
      const pendingCalls = (latestInteraction.steps ?? []).filter(
        (step): step is Extract<typeof step, { type: 'function_call' }> =>
          step.type === 'function_call'
      );
      if (pendingCalls.length === 0) break;

      params.hooks?.onStatus?.('Updating booking details...');
      const resultSteps = pendingCalls.map((call) => {
        const parsedArgs =
          call.arguments && typeof call.arguments === 'object'
            ? (call.arguments as Record<string, unknown>)
            : {};
        const output = executeToolCall(call.name, parsedArgs);
        return {
          type: 'function_result' as const,
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(output),
        };
      });

      const freshInstruction = buildSystemInstruction(params.context, session, params.identity);
      latestInteraction = await ai.interactions.create({
        model: CHAT_MODEL,
        previous_interaction_id: latestInteraction.id,
        input: resultSteps,
        system_instruction: freshInstruction,
        tools: SUPPORT_TOOLS,
        generation_config: { thinking_level: 'low' },
      });
    }

    const replyText =
      (latestInteraction.output_text || '').trim() ||
      (confirmedBooking
        ? `Your booking for **${confirmedBooking.serviceName}** is confirmed!\n\n- **Confirmation Code:** \`${confirmedBooking.confirmationCode}\`\n- **Date & Time:** ${confirmedBooking.preferredDate} at ${formatTimeSlotLabel(confirmedBooking.preferredTime)} (${confirmedBooking.timezone})`
        : 'I updated your request. How would you like to proceed?');

    session.previousInteractionId = latestInteraction.id;
    session.history.push({ role: 'user', text: params.message });
    session.history.push({ role: 'model', text: replyText });
    if (session.history.length > MAX_HISTORY_TURNS) {
      session.history = session.history.slice(-MAX_HISTORY_TURNS);
    }
    session.updatedAt = Date.now();

    const bookings = listBookingsForOwner(params.identity.ownerKey);
    const missingFields = getMissingBookingFields(session.draft);
    const quickReplies = deriveQuickReplies(session.draft, confirmedBooking, params.context);

    return {
      messageId: crypto.randomUUID(),
      text: replyText,
      draft: { ...session.draft },
      missingFields,
      confirmedBooking,
      bookings,
      suggestedRoute,
      actions,
      quickReplies,
      model: CHAT_MODEL,
    };
  } catch (err) {
    const mapped = extractReadableGeminiError(err);
    const wrapped = new Error(mapped.message) as Error & { statusCode?: number };
    wrapped.statusCode = mapped.statusCode;
    throw wrapped;
  }
}
