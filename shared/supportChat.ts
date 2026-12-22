export interface SupportServiceSpec {
  id:
    | 'onboarding_demo'
    | 'technical_support'
    | 'enterprise_review'
    | 'accountant_setup'
    | 'studio_walkthrough';
  name: string;
  durationMinutes: number;
  priceLabel: string;
  summary: string;
  recommendedFor: string;
  defaultToolId?: string;
}

export const SUPPORT_SERVICES: SupportServiceSpec[] = [
  {
    id: 'onboarding_demo',
    name: '1-on-1 Onboarding Demo',
    durationMinutes: 30,
    priceLabel: 'Free',
    summary: 'Guided live tour across M2M AI tools, workflows, and workspace tips.',
    recommendedFor: 'New users and teams exploring M2M AI',
    defaultToolId: 'chat',
  },
  {
    id: 'technical_support',
    name: 'Technical Support Session',
    durationMinutes: 30,
    priceLabel: 'Free',
    summary: 'Live troubleshooting for app features, billing, mobile setup, or integrations.',
    recommendedFor: 'Resolving bugs, setup questions, or account issues',
  },
  {
    id: 'enterprise_review',
    name: 'Enterprise Architecture Review',
    durationMinutes: 45,
    priceLabel: 'Free Consultation',
    summary: 'Plan team quotas, role governance, SLAs, and custom invoice billing.',
    recommendedFor: 'Businesses and scaling teams',
  },
  {
    id: 'accountant_setup',
    name: 'AI Accountant & GST Setup',
    durationMinutes: 45,
    priceLabel: 'Free Consultation',
    summary: 'Configure company books, GST/VAT rules, OCR scanning, and financial reports.',
    recommendedFor: 'Business owners, CAs, and finance teams',
    defaultToolId: 'accountant',
  },
  {
    id: 'studio_walkthrough',
    name: 'Creative & Music Studio Session',
    durationMinutes: 30,
    priceLabel: 'Free',
    summary: 'Hands-on walkthrough of M2M Studio, Fashion, Architecture, or Music DAW.',
    recommendedFor: 'Creators, producers, and designers',
    defaultToolId: 'studio',
  },
];

export const DEFAULT_TIME_SLOTS = [
  '09:30',
  '10:30',
  '11:30',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
] as const;

export interface BookingDraft {
  serviceId?: SupportServiceSpec['id'];
  preferredDate?: string; // YYYY-MM-DD
  preferredTime?: string; // HH:mm
  timezone?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  attendees?: number;
  notes?: string;
}

export interface ConfirmedBooking {
  id: string;
  confirmationCode: string;
  serviceId: SupportServiceSpec['id'];
  serviceName: string;
  durationMinutes: number;
  preferredDate: string;
  preferredTime: string;
  timezone: string;
  fullName: string;
  email: string;
  phone?: string;
  attendees: number;
  notes?: string;
  status: 'confirmed' | 'cancelled';
  createdAt: string;
  cancelledAt?: string;
}

export interface SupportAppContext {
  routeView: string;
  activeToolId?: string;
  activeToolName?: string;
  surfaceMode?: 'app' | 'website';
  timezone?: string;
  locale?: string;
  userPlan?: string;
  userName?: string;
  userEmail?: string;
}

export interface SuggestedRouteAction {
  label: string;
  view:
    | 'home'
    | 'tool'
    | 'games'
    | 'store'
    | 'developer'
    | 'workspace'
    | 'dashboard'
    | 'billing'
    | 'browser_portal';
  toolId?: string;
  initialTab?: 'apps' | 'games';
}

export interface ChatActionBadge {
  name: string;
  summary: string;
}

export interface SupportChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  actions?: ChatActionBadge[];
  suggestedRoute?: SuggestedRouteAction;
  confirmedBooking?: ConfirmedBooking;
  quickReplies?: string[];
  error?: boolean;
}

export function getServiceById(id: string | undefined): SupportServiceSpec | undefined {
  if (!id) return undefined;
  return SUPPORT_SERVICES.find((s) => s.id === id);
}

export function getMissingBookingFields(draft: BookingDraft | null | undefined): string[] {
  const d = draft || {};
  const missing: string[] = [];
  if (!d.serviceId) missing.push('service');
  if (!d.preferredDate) missing.push('date');
  if (!d.preferredTime) missing.push('time');
  if (!d.fullName || d.fullName.trim().length < 2) missing.push('full name');
  if (!d.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())) missing.push('email');
  return missing;
}

export function formatTimeSlotLabel(slot: string): string {
  const match = slot.match(/^(\d{2}):(\d{2})$/);
  if (!match) return slot;
  const hour24 = Number(match[1]);
  const minute = match[2];
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minute} ${period}`;
}

export function formatBookingDateLabel(dateStr: string): string {
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function buildBookingIcsContent(booking: ConfirmedBooking): string {
  const dateCompact = booking.preferredDate.replace(/-/g, '');
  const [hStr, mStr] = booking.preferredTime.split(':');
  const startH = Number(hStr || 10);
  const startM = Number(mStr || 0);
  const totalEndMin = startH * 60 + startM + booking.durationMinutes;
  const endH = Math.floor(totalEndMin / 60) % 24;
  const endM = totalEndMin % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const dtStart = `${dateCompact}T${pad(startH)}${pad(startM)}00`;
  const dtEnd = `${dateCompact}T${pad(endH)}${pad(endM)}00`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const escapeIcs = (value: string) =>
    value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//M2M AI//Support Concierge//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${booking.confirmationCode}@m2mai.app`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcs(`M2M AI: ${booking.serviceName}`)}`,
    `DESCRIPTION:${escapeIcs(
      [
        `Confirmation Code: ${booking.confirmationCode}`,
        `Attendee: ${booking.fullName} (${booking.email})`,
        `Timezone: ${booking.timezone}`,
        `Attendees: ${booking.attendees}`,
        booking.notes ? `Notes: ${booking.notes}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    )}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}
