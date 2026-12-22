import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Loader2,
  MessageSquareText,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AI_TOOLS } from '../data/tools';
import type { AppRoute } from './Navbar';
import { MarkdownMessage } from './MarkdownMessage';
import {
  SUPPORT_SERVICES,
  buildBookingIcsContent,
  formatBookingDateLabel,
  formatTimeSlotLabel,
  getMissingBookingFields,
  getServiceById,
  type BookingDraft,
  type ChatActionBadge,
  type ConfirmedBooking,
  type SuggestedRouteAction,
  type SupportAppContext,
  type SupportChatMessage,
} from '../../shared/supportChat';

interface SupportChatbotWidgetProps {
  currentRoute: AppRoute;
  surfaceMode: 'app' | 'website';
  onNavigate: (route: AppRoute) => void;
}

const SESSION_TOKEN_KEY = 'm2m_support_chat_session_token';
const HISTORY_PREFIX = 'm2m_support_chat_history_v1:';

function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function getRouteDisplayLabel(route: AppRoute): { label: string; toolId?: string; toolName?: string } {
  if (route.view === 'tool') {
    const tool = AI_TOOLS.find((t) => t.id === route.toolId);
    return {
      label: tool?.shortName || tool?.name || 'AI Workspace',
      toolId: route.toolId,
      toolName: tool?.name,
    };
  }
  switch (route.view) {
    case 'billing':
      return { label: 'Plans & Billing' };
    case 'dashboard':
      return { label: 'User Dashboard' };
    case 'store':
      return { label: route.initialTab === 'games' ? 'Games Store' : 'App Store' };
    case 'games':
      return { label: 'Games Hub' };
    case 'developer':
      return { label: 'Developer Console' };
    case 'workspace':
      return { label: 'Google Workspace' };
    case 'admin':
      return { label: 'Admin Console' };
    case 'browser_portal':
      return { label: 'M2M Browser Portal' };
    case 'privacy':
      return { label: 'Privacy Policy' };
    case 'terms':
      return { label: 'Terms of Service' };
    case 'publish':
      return { label: 'Publish App' };
    default:
      return { label: 'Home' };
  }
}

function makeWelcomeMessage(routeLabel: string): SupportChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    timestamp: new Date().toISOString(),
    text: `Hi! I'm your **M2M AI Support & Booking Concierge**.\n\nI can help with anything on **${routeLabel}**, remember our full conversation across steps, and book a live demo, support session, Accountant setup call, or Studio walkthrough with real open time slots.`,
    quickReplies: [
      'Book a 1-on-1 demo',
      'Talk to technical support',
      'Compare M2M AI plans',
    ],
  };
}

function parseSseBuffer(buffer: string): { events: Array<{ event: string; data: string }>; rest: string } {
  const events: Array<{ event: string; data: string }> = [];
  const blocks = buffer.split('\n\n');
  const rest = blocks.pop() || '';
  for (const block of blocks) {
    if (!block.trim()) continue;
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) {
        event = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length > 0) {
      events.push({ event, data: dataLines.join('\n') });
    }
  }
  return { events, rest };
}

function downloadBookingIcs(booking: ConfirmedBooking): void {
  const content = buildBookingIcsContent(booking);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${booking.confirmationCode.toLowerCase()}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function SupportChatbotWidget({
  currentRoute,
  surfaceMode,
  onNavigate,
}: SupportChatbotWidgetProps) {
  const { firebaseUser, userProfile, isVerified, getIdToken } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'bookings'>('chat');
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string>('');
  const [draft, setDraft] = useState<BookingDraft>({});
  const [bookings, setBookings] = useState<ConfirmedBooking[]>([]);
  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [confirmCancelCode, setConfirmCancelCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [isConfirmingDirect, setIsConfirmingDirect] = useState(false);
  const [bookingBannerError, setBookingBannerError] = useState<string | null>(null);
  const [hasInitializedServer, setHasInitializedServer] = useState(false);

  const sessionTokenRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const routeInfo = useMemo(() => getRouteDisplayLabel(currentRoute), [currentRoute]);
  const storageScopeKey = `${HISTORY_PREFIX}${isVerified && firebaseUser?.uid ? firebaseUser.uid : 'guest'}`;

  const appContext = useMemo<SupportAppContext>(
    () => ({
      routeView: currentRoute.view,
      activeToolId: routeInfo.toolId,
      activeToolName: routeInfo.toolName,
      surfaceMode,
      timezone: getBrowserTimezone(),
      locale: typeof navigator !== 'undefined' ? navigator.language : 'en-US',
      userPlan: userProfile?.plan || undefined,
      userName: userProfile?.displayName || firebaseUser?.displayName || undefined,
      userEmail: firebaseUser?.email || undefined,
    }),
    [currentRoute.view, routeInfo.toolId, routeInfo.toolName, surfaceMode, userProfile, firebaseUser]
  );

  // Load saved guest session token once
  useEffect(() => {
    try {
      sessionTokenRef.current = window.localStorage.getItem(SESSION_TOKEN_KEY);
    } catch {
      sessionTokenRef.current = null;
    }
  }, []);

  // Load local message history scoped to signed-in user or guest
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageScopeKey);
      if (raw) {
        const parsed = JSON.parse(raw) as SupportChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed.slice(-40));
          return;
        }
      }
    } catch {
      // Ignore storage errors
    }
    setMessages([makeWelcomeMessage(routeInfo.label)]);
  }, [storageScopeKey]);

  // Persist messages locally whenever they change
  useEffect(() => {
    if (messages.length === 0) return;
    try {
      window.localStorage.setItem(storageScopeKey, JSON.stringify(messages.slice(-40)));
    } catch {
      // Ignore quota errors
    }
  }, [messages, storageScopeKey]);

  const buildHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (isVerified && firebaseUser) {
      try {
        const idToken = await getIdToken();
        if (idToken) {
          headers.Authorization = `Bearer ${idToken}`;
        }
      } catch {
        // Fallback to guest header if token refresh fails
      }
    }
    if (!headers.Authorization && sessionTokenRef.current) {
      headers['X-M2M-Chat-Session'] = sessionTokenRef.current;
    }
    return headers;
  }, [isVerified, firebaseUser, getIdToken]);

  const saveGuestSessionToken = (token: unknown) => {
    if (typeof token === 'string' && token.includes('.')) {
      sessionTokenRef.current = token;
      try {
        window.localStorage.setItem(SESSION_TOKEN_KEY, token);
      } catch {
        // Ignore storage errors
      }
    }
  };

  // Sync draft & bookings with server when opened (and re-sync on auth change)
  useEffect(() => {
    if (!isOpen && hasInitializedServer) return;
    let cancelled = false;
    (async () => {
      try {
        const headers = await buildHeaders();
        const resp = await fetch('/api/support-chat/session', {
          method: 'POST',
          headers,
          body: JSON.stringify({}),
        });
        if (!resp.ok || cancelled) return;
        const data = (await resp.json()) as {
          sessionToken?: string;
          draft?: BookingDraft;
          bookings?: ConfirmedBooking[];
        };
        if (cancelled) return;
        if (data.sessionToken) saveGuestSessionToken(data.sessionToken);
        if (data.draft) setDraft(data.draft);
        if (Array.isArray(data.bookings)) setBookings(data.bookings);
        setHasInitializedServer(true);
      } catch {
        // Silent retry on next open
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, isVerified, firebaseUser?.uid, buildHeaders, hasInitializedServer]);

  // Smooth auto-scroll on new messages or streaming deltas
  useEffect(() => {
    if (!isOpen || activeTab !== 'chat') return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isSending, isOpen, activeTab]);

  // Focus composer & support Escape key when open
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    if (activeTab === 'chat') {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.clearTimeout(timer);
      };
    }
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, activeTab]);

  const missingFields = useMemo(() => getMissingBookingFields(draft), [draft]);
  const hasDraftProgress = useMemo(() => Object.keys(draft).some((k) => {
    const val = draft[k as keyof BookingDraft];
    return val !== undefined && val !== '';
  }) && (Boolean(draft.serviceId) || Boolean(draft.preferredDate) || Boolean(draft.preferredTime) || Boolean(draft.notes)), [draft]);
  const activeBookingsCount = useMemo(
    () => bookings.filter((b) => b.status === 'confirmed').length,
    [bookings]
  );

  const handleRouteAction = (action: SuggestedRouteAction) => {
    if (action.view === 'tool' && action.toolId) {
      onNavigate({ view: 'tool', toolId: action.toolId });
    } else if (action.view === 'store') {
      onNavigate({ view: 'store', initialTab: action.initialTab });
    } else {
      onNavigate({ view: action.view } as AppRoute);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleResetChat = async () => {
    abortRef.current?.abort();
    setBookingBannerError(null);
    setMessages([makeWelcomeMessage(routeInfo.label)]);
    setDraft({});
    try {
      const headers = await buildHeaders();
      const resp = await fetch('/api/support-chat/reset', {
        method: 'POST',
        headers,
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          sessionToken?: string;
          bookings?: ConfirmedBooking[];
        };
        if (data.sessionToken) saveGuestSessionToken(data.sessionToken);
        if (Array.isArray(data.bookings)) setBookings(data.bookings);
      }
    } catch {
      // Local reset already applied
    }
  };

  const handleDirectConfirmDraft = async () => {
    if (isConfirmingDirect) return;
    setBookingBannerError(null);
    setIsConfirmingDirect(true);
    try {
      const headers = await buildHeaders();
      const resp = await fetch('/api/support-chat/bookings/confirm', {
        method: 'POST',
        headers,
        body: JSON.stringify(draft),
      });
      const data = (await resp.json()) as {
        error?: string;
        sessionToken?: string;
        booking?: ConfirmedBooking;
        bookings?: ConfirmedBooking[];
      };
      if (!resp.ok || !data.booking) {
        setBookingBannerError(data.error || 'Could not confirm booking. Please review the details.');
        return;
      }
      if (data.sessionToken) saveGuestSessionToken(data.sessionToken);
      setDraft({});
      if (Array.isArray(data.bookings)) setBookings(data.bookings);
      setMessages((prev) => [
        ...prev,
        {
          id: `confirm-${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          text: `Your **${data.booking!.serviceName}** is confirmed for **${formatBookingDateLabel(data.booking!.preferredDate)}** at **${formatTimeSlotLabel(data.booking!.preferredTime)}** (${data.booking!.timezone}).`,
          confirmedBooking: data.booking,
          actions: [{ name: 'confirm_booking', summary: `Confirmed ${data.booking!.confirmationCode}` }],
          quickReplies: ['Show my bookings', 'Book another session'],
        },
      ]);
    } catch {
      setBookingBannerError('Network error while confirming booking. Please try again.');
    } finally {
      setIsConfirmingDirect(false);
    }
  };

  const handleCancelBooking = async (code: string) => {
    setBookingBannerError(null);
    try {
      const headers = await buildHeaders();
      const resp = await fetch(`/api/support-chat/bookings/${encodeURIComponent(code)}/cancel`, {
        method: 'POST',
        headers,
      });
      const data = (await resp.json()) as {
        error?: string;
        bookings?: ConfirmedBooking[];
      };
      if (!resp.ok) {
        setBookingBannerError(data.error || 'Unable to cancel booking.');
        return;
      }
      if (Array.isArray(data.bookings)) setBookings(data.bookings);
      setConfirmCancelCode(null);
    } catch {
      setBookingBannerError('Unable to reach server to cancel booking.');
    }
  };

  const handleSendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || isSending) return;

    setBookingBannerError(null);
    setActiveTab('chat');
    if (!overrideText) setInput('');

    const userMsg: SupportChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toISOString(),
    };
    const assistantMsgId = `a-${Date.now() + 1}`;
    const placeholderMsg: SupportChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      text: '',
      timestamp: new Date().toISOString(),
      actions: [],
    };

    setMessages((prev) => [...prev, userMsg, placeholderMsg]);
    setIsSending(true);
    setStatusLabel('Connecting to Gemini...');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const headers = await buildHeaders();
      const resp = await fetch('/api/support-chat/stream', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: text,
          context: appContext,
        }),
        signal: controller.signal,
      });

      if (!resp.ok || !resp.body) {
        const errPayload = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || 'Unable to reach Gemini right now.');
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamedText = '';
      const collectedActions: ChatActionBadge[] = [];
      let receivedDone = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseSseBuffer(buffer);
        buffer = parsed.rest;

        for (const evt of parsed.events) {
          let payload: Record<string, unknown> = {};
          try {
            payload = JSON.parse(evt.data) as Record<string, unknown>;
          } catch {
            continue;
          }

          if (evt.event === 'session' && payload.sessionToken) {
            saveGuestSessionToken(payload.sessionToken);
          } else if (evt.event === 'status' && typeof payload.label === 'string') {
            setStatusLabel(payload.label);
          } else if (evt.event === 'action' && typeof payload.summary === 'string') {
            collectedActions.push({
              name: String(payload.name || 'action'),
              summary: payload.summary,
            });
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, actions: [...collectedActions] } : m
              )
            );
          } else if (evt.event === 'state') {
            if (payload.draft && typeof payload.draft === 'object') {
              setDraft(payload.draft as BookingDraft);
            }
            if (Array.isArray(payload.bookings)) {
              setBookings(payload.bookings as ConfirmedBooking[]);
            }
            if (payload.suggestedRoute && typeof payload.suggestedRoute === 'object') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, suggestedRoute: payload.suggestedRoute as SuggestedRouteAction }
                    : m
                )
              );
            }
          } else if (evt.event === 'delta' && typeof payload.text === 'string') {
            setStatusLabel('');
            streamedText += payload.text;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, text: streamedText } : m))
            );
          } else if (evt.event === 'done') {
            receivedDone = true;
            setStatusLabel('');
            if (payload.draft && typeof payload.draft === 'object') {
              setDraft(payload.draft as BookingDraft);
            }
            if (Array.isArray(payload.bookings)) {
              setBookings(payload.bookings as ConfirmedBooking[]);
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      text: typeof payload.text === 'string' ? payload.text : streamedText,
                      actions: Array.isArray(payload.actions)
                        ? (payload.actions as ChatActionBadge[])
                        : collectedActions,
                      suggestedRoute: payload.suggestedRoute as SuggestedRouteAction | undefined,
                      confirmedBooking: payload.confirmedBooking as ConfirmedBooking | undefined,
                      quickReplies: Array.isArray(payload.quickReplies)
                        ? (payload.quickReplies as string[])
                        : [],
                    }
                  : m
              )
            );
          } else if (evt.event === 'error') {
            throw new Error(
              typeof payload.error === 'string'
                ? payload.error
                : 'Gemini encountered an error. Please try again.'
            );
          }
        }
      }

      if (!receivedDone && !streamedText) {
        throw new Error('The response stream ended early. Please try again.');
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Unable to send message right now.';
      setStatusLabel('');
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                text: msg,
                error: true,
                quickReplies: ['Try again', 'Show my bookings'],
              }
            : m
        )
      );
    } finally {
      setIsSending(false);
      setStatusLabel('');
      abortRef.current = null;
    }
  };

  const draftService = getServiceById(draft.serviceId);
  const lastAssistantMsg = [...messages].reverse().find((m) => m.role === 'assistant');

  return (
    <>
      {/* Floating launcher button — positioned clear of mobile bottom nav and bottom-corner HUDs */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open M2M AI Support & Booking Chat"
          className="fixed bottom-24 right-4 lg:bottom-20 lg:right-5 z-[42] group flex items-center gap-2.5 pl-3.5 pr-4 py-2.5 rounded-full bg-gradient-to-r from-[#8055F7] to-[#16C7DF] text-white shadow-[0_12px_32px_rgba(128,85,247,0.42)] hover:shadow-[0_16px_38px_rgba(22,199,223,0.48)] hover:scale-[1.03] active:scale-[0.98] transition-all cursor-pointer"
        >
          <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-white/20">
            <Sparkles className="w-3.5 h-3.5" />
          </span>
          <span className="text-xs sm:text-sm font-semibold tracking-tight whitespace-nowrap">
            Support &amp; Booking
          </span>
          {(activeBookingsCount > 0 || hasDraftProgress) && (
            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#101629] text-[#16C7DF] text-[10px] font-bold font-mono tabular-nums flex items-center justify-center">
              {hasDraftProgress ? '!' : activeBookingsCount}
            </span>
          )}
        </button>
      )}

      {/* Docked floating support & booking concierge panel */}
      {isOpen && (
        <section
          role="dialog"
          aria-label="M2M AI Gemini Support and Booking Assistant"
          className="fixed bottom-3 right-3 sm:bottom-5 sm:right-5 z-[55] w-[calc(100vw-24px)] sm:w-[412px] h-[min(650px,calc(100dvh-28px))] sm:h-[min(640px,calc(100dvh-64px))] rounded-2xl border border-[#101629]/12 dark:border-white/15 bg-white dark:bg-[#101629] shadow-[0_24px_70px_rgba(16,22,41,0.34)] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <header className="shrink-0 bg-gradient-to-r from-[#101629] via-[#1B2242] to-[#13294B] text-white px-4 py-3 border-b border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8055F7] to-[#16C7DF] flex items-center justify-center shrink-0 shadow-md">
                  <Sparkles className="w-4 h-4 text-white" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display font-bold text-sm leading-tight truncate">
                    M2M Support Concierge
                  </h2>
                  <p className="text-[11px] text-[#A4ADC2] truncate mt-0.5">
                    Viewing: <span className="text-[#16C7DF] font-medium">{routeInfo.label}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleResetChat}
                  title="Start a new conversation"
                  className="p-1.5 rounded-lg text-[#A4ADC2] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close support chat"
                  className="p-1.5 rounded-lg text-[#A4ADC2] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="mt-3 grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/10">
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'chat'
                    ? 'bg-white text-[#101629] shadow-sm'
                    : 'text-[#E8ECF5] hover:bg-white/10'
                }`}
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                <span>Chat</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('bookings')}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'bookings'
                    ? 'bg-white text-[#101629] shadow-sm'
                    : 'text-[#E8ECF5] hover:bg-white/10'
                }`}
              >
                <CalendarCheck2 className="w-3.5 h-3.5" />
                <span>Bookings</span>
                {activeBookingsCount > 0 && (
                  <span
                    className={`min-w-[16px] h-[16px] px-1 rounded-full text-[10px] font-mono tabular-nums flex items-center justify-center ${
                      activeTab === 'bookings'
                        ? 'bg-[#8055F7] text-white'
                        : 'bg-[#16C7DF]/25 text-[#16C7DF]'
                    }`}
                  >
                    {activeBookingsCount}
                  </span>
                )}
              </button>
            </div>
          </header>

          {bookingBannerError && (
            <div className="shrink-0 px-3.5 py-2 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
              <span>{bookingBannerError}</span>
              <button
                type="button"
                onClick={() => setBookingBannerError(null)}
                className="text-rose-600 dark:text-rose-300 hover:underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* CHAT TAB */}
          {activeTab === 'chat' && (
            <>
              {/* Live multi-step booking draft progress bar */}
              {hasDraftProgress && (
                <div className="shrink-0 px-3.5 py-2.5 bg-[#F6F8FC] dark:bg-[#172038] border-b border-[#101629]/10 dark:border-white/10 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#8055F7] dark:text-[#16C7DF] uppercase tracking-wider">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Active Booking Draft</span>
                    </div>
                    <span className="text-[11px] font-medium text-[#525E7A] dark:text-[#A4ADC2]">
                      {missingFields.length === 0
                        ? 'Ready to confirm'
                        : `${5 - missingFields.length}/5 details saved`}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-[#101629] dark:text-[#E8ECF5]">
                    {draftService && (
                      <div className="truncate col-span-2">
                        <span className="text-[#525E7A] dark:text-[#A4ADC2]">Service: </span>
                        <span className="font-semibold">{draftService.name}</span>
                      </div>
                    )}
                    {draft.preferredDate && (
                      <div className="truncate">
                        <span className="text-[#525E7A] dark:text-[#A4ADC2]">Date: </span>
                        <span className="font-medium">{formatBookingDateLabel(draft.preferredDate)}</span>
                      </div>
                    )}
                    {draft.preferredTime && (
                      <div className="truncate">
                        <span className="text-[#525E7A] dark:text-[#A4ADC2]">Time: </span>
                        <span className="font-medium">{formatTimeSlotLabel(draft.preferredTime)}</span>
                      </div>
                    )}
                    {draft.fullName && (
                      <div className="truncate">
                        <span className="text-[#525E7A] dark:text-[#A4ADC2]">Name: </span>
                        <span className="font-medium">{draft.fullName}</span>
                      </div>
                    )}
                    {draft.email && (
                      <div className="truncate">
                        <span className="text-[#525E7A] dark:text-[#A4ADC2]">Email: </span>
                        <span className="font-medium">{draft.email}</span>
                      </div>
                    )}
                  </div>

                  {missingFields.length === 0 ? (
                    <button
                      type="button"
                      disabled={isConfirmingDirect}
                      onClick={handleDirectConfirmDraft}
                      className="w-full py-1.5 px-3 rounded-lg bg-gradient-to-r from-[#8055F7] to-[#16C7DF] text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
                    >
                      {isConfirmingDirect ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>Confirm Booking Now</span>
                    </button>
                  ) : (
                    <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">
                      Still needed: <span className="font-medium text-[#101629] dark:text-white">{missingFields.join(', ')}</span>
                    </p>
                  )}
                </div>
              )}

              {/* Messages scroll area */}
              <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-4 space-y-3.5 bg-[#F6F8FC]/60 dark:bg-[#0B1020]">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                        msg.role === 'user'
                          ? 'bg-gradient-to-br from-[#8055F7] to-[#6B3FE8] text-white rounded-br-md'
                          : msg.error
                            ? 'bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-bl-md'
                            : 'bg-white dark:bg-[#172038] border border-[#101629]/8 dark:border-white/10 text-[#101629] dark:text-[#E8ECF5] rounded-bl-md'
                      }`}
                    >
                      {msg.role === 'assistant' && msg.actions && msg.actions.length > 0 && (
                        <div className="flex flex-wrap gap-1 mb-2">
                          {msg.actions.map((act, idx) => (
                            <span
                              key={`${act.name}-${idx}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#8055F7]/10 dark:bg-[#16C7DF]/15 text-[#8055F7] dark:text-[#16C7DF] text-[10px] font-semibold"
                            >
                              <Check className="w-2.5 h-2.5" />
                              <span>{act.summary}</span>
                            </span>
                          ))}
                        </div>
                      )}

                      {msg.role === 'user' ? (
                        <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>
                      ) : msg.text ? (
                        <div className="text-[13px] leading-relaxed">
                          <MarkdownMessage content={msg.text} />
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-xs text-[#525E7A] dark:text-[#A4ADC2] py-0.5">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8055F7] dark:text-[#16C7DF]" />
                          <span>{statusLabel || 'Thinking...'}</span>
                        </div>
                      )}

                      {/* Confirmed booking receipt card */}
                      {msg.confirmedBooking && (
                        <div className="mt-2.5 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/35 space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Booking Confirmed</span>
                            </span>
                            <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                              {msg.confirmedBooking.confirmationCode}
                            </span>
                          </div>
                          <div className="text-[11px] text-emerald-950 dark:text-emerald-100 space-y-0.5">
                            <p className="font-semibold">{msg.confirmedBooking.serviceName}</p>
                            <p>
                              {formatBookingDateLabel(msg.confirmedBooking.preferredDate)} ·{' '}
                              {formatTimeSlotLabel(msg.confirmedBooking.preferredTime)} ({msg.confirmedBooking.timezone})
                            </p>
                            <p className="text-emerald-800 dark:text-emerald-300">
                              {msg.confirmedBooking.fullName} · {msg.confirmedBooking.email}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleCopyCode(msg.confirmedBooking!.confirmationCode)}
                              className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-white dark:bg-[#101629] border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-semibold hover:bg-emerald-100/60 dark:hover:bg-emerald-900/40 cursor-pointer"
                            >
                              {copiedCode === msg.confirmedBooking.confirmationCode ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>
                                {copiedCode === msg.confirmedBooking.confirmationCode ? 'Copied' : 'Copy Code'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadBookingIcs(msg.confirmedBooking!)}
                              className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              <span>Add to Calendar</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Navigation action button */}
                      {msg.suggestedRoute && (
                        <button
                          type="button"
                          onClick={() => handleRouteAction(msg.suggestedRoute!)}
                          className="mt-2.5 w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#101629] dark:bg-white text-white dark:text-[#101629] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                        >
                          <span>{msg.suggestedRoute.label}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {/* Quick-reply chips below the latest assistant message */}
                {!isSending &&
                  lastAssistantMsg?.quickReplies &&
                  lastAssistantMsg.quickReplies.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {lastAssistantMsg.quickReplies.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() =>
                            chip === 'Try again'
                              ? handleSendMessage(
                                  [...messages].reverse().find((m) => m.role === 'user')?.text ||
                                    'Help me get started'
                                )
                              : handleSendMessage(chip)
                          }
                          className="px-3 py-1.5 rounded-full text-xs font-medium border border-[#8055F7]/30 dark:border-[#16C7DF]/35 bg-white dark:bg-[#172038] text-[#8055F7] dark:text-[#16C7DF] hover:bg-[#8055F7]/8 dark:hover:bg-[#16C7DF]/15 transition-colors cursor-pointer"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}

                <div ref={messagesEndRef} />
              </div>

              {/* Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendMessage();
                }}
                className="shrink-0 p-3 border-t border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#101629]"
              >
                <div className="flex items-end gap-2 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#172038] px-3 py-2 focus-within:border-[#8055F7] dark:focus-within:border-[#16C7DF] transition-colors">
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    placeholder="Ask anything or book a session..."
                    className="flex-1 resize-none max-h-24 bg-transparent text-sm text-[#101629] dark:text-white placeholder:text-[#525E7A]/80 dark:placeholder:text-[#A4ADC2]/70 focus:outline-none leading-snug"
                  />
                  <button
                    type="submit"
                    disabled={isSending || !input.trim()}
                    aria-label="Send message"
                    className="shrink-0 w-8 h-8 rounded-lg bg-gradient-to-br from-[#8055F7] to-[#16C7DF] text-white flex items-center justify-center hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
                  >
                    {isSending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <p className="mt-1.5 px-1 flex items-center justify-between text-[10px] text-[#525E7A] dark:text-[#A4ADC2]">
                  <span>Remembers your conversation for multi-step bookings</span>
                  <span className="font-mono">Enter ↵</span>
                </p>
              </form>
            </>
          )}

          {/* BOOKINGS TAB */}
          {activeTab === 'bookings' && (
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 bg-[#F6F8FC]/60 dark:bg-[#0B1020]">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('chat');
                  void handleSendMessage('I would like to book a session');
                }}
                className="w-full py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-[#8055F7] to-[#16C7DF] text-white text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-95 transition-opacity cursor-pointer shadow-sm"
              >
                <Calendar className="w-4 h-4" />
                <span>Book a New Session with AI Concierge</span>
              </button>

              {bookings.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#172038] p-5 text-center space-y-3">
                  <CalendarCheck2 className="w-8 h-8 mx-auto text-[#8055F7] dark:text-[#16C7DF]" />
                  <div>
                    <p className="text-sm font-semibold text-[#101629] dark:text-white">
                      No bookings yet
                    </p>
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] mt-1">
                      Tell the chat which session, date, and time you prefer—it will check open slots and save every step automatically.
                    </p>
                  </div>
                  <div className="text-left space-y-1.5 pt-1">
                    {SUPPORT_SERVICES.slice(0, 3).map((srv) => (
                      <button
                        key={srv.id}
                        type="button"
                        onClick={() => {
                          setActiveTab('chat');
                          void handleSendMessage(`Book a ${srv.name}`);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl border border-[#101629]/10 dark:border-white/10 hover:border-[#8055F7] dark:hover:border-[#16C7DF] bg-[#F6F8FC] dark:bg-[#101629] transition-colors cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-[#101629] dark:text-white">
                          {srv.name}
                        </p>
                        <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">
                          {srv.durationMinutes} min · {srv.priceLabel}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                bookings.map((bk) => {
                  const isCancelled = bk.status === 'cancelled';
                  return (
                    <div
                      key={bk.id}
                      className={`rounded-2xl border p-3.5 space-y-2.5 bg-white dark:bg-[#172038] ${
                        isCancelled
                          ? 'border-slate-200 dark:border-slate-800 opacity-70'
                          : 'border-[#101629]/10 dark:border-white/12'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-[#101629] dark:text-white truncate">
                            {bk.serviceName}
                          </h3>
                          <span className="inline-block mt-0.5 font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#8055F7]/10 dark:bg-[#16C7DF]/15 text-[#8055F7] dark:text-[#16C7DF]">
                            {bk.confirmationCode}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                            isCancelled
                              ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                              : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {bk.status}
                        </span>
                      </div>

                      <div className="space-y-1 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {formatBookingDateLabel(bk.preferredDate)} at{' '}
                            {formatTimeSlotLabel(bk.preferredTime)} ({bk.timezone})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {bk.fullName} · {bk.email}
                            {bk.attendees > 1 ? ` · ${bk.attendees} attendees` : ''}
                          </span>
                        </div>
                        {bk.notes && (
                          <p className="text-[11px] italic text-[#525E7A] dark:text-[#A4ADC2] pt-0.5">
                            &ldquo;{bk.notes}&rdquo;
                          </p>
                        )}
                      </div>

                      {!isCancelled && (
                        <div className="flex items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => downloadBookingIcs(bk)}
                            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#101629]/12 dark:border-white/15 text-[#101629] dark:text-white text-xs font-semibold hover:bg-[#F6F8FC] dark:hover:bg-white/10 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>.ICS Invite</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(bk.confirmationCode)}
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#101629]/12 dark:border-white/15 text-[#101629] dark:text-white text-xs font-semibold hover:bg-[#F6F8FC] dark:hover:bg-white/10 cursor-pointer"
                          >
                            {copiedCode === bk.confirmationCode ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {confirmCancelCode === bk.confirmationCode ? (
                            <button
                              type="button"
                              onClick={() => handleCancelBooking(bk.confirmationCode)}
                              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
                            >
                              Confirm Cancel
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelCode(bk.confirmationCode)}
                              title="Cancel booking"
                              className="inline-flex items-center justify-center p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>
      )}
    </>
  );
}
