import type { BrowserEnginePref, BrowserWorkspaceColor } from '../../lib/firestoreService';

export type BrowserInternalKind =
  | 'newtab'
  | 'search'
  | 'web'
  | 'bookmarks'
  | 'history'
  | 'downloads'
  | 'settings'
  | 'privacy'
  | 'profile'
  | 'pdf';

export type BrowserThemePreset = 'midnight' | 'horizon' | 'carbon' | 'aurora' | 'light';

export type BrowserPermissionState = 'allow' | 'ask' | 'block';

export interface SitePermissionConfig {
  camera: BrowserPermissionState;
  microphone: BrowserPermissionState;
  location: BrowserPermissionState;
  notifications: BrowserPermissionState;
  popups: BrowserPermissionState;
}

export interface BrowserHomepageWidgets {
  showPrivacyShield: boolean;
  showTabGroups: boolean;
  showRecentTabs: boolean;
  showReadingNotes: boolean;
}

export type DohProviderOption = 'cloudflare' | 'google' | 'quad9' | 'custom';
export type DohModeOption = 'auto' | 'manual';
export type DohAutoPolicyOption = 'standard' | 'security_filtered';

export interface BrowserSettingsState {
  defaultEngine: BrowserEnginePref;
  themePreset: BrowserThemePreset;
  verticalTabs: boolean;
  httpsFirst: boolean;
  safeBrowsing: boolean;
  trackerShield: boolean;
  blockThirdPartyCookies: boolean;
  lowDataMode: boolean;
  autoSuspendMinutes: 0 | 5 | 15 | 30 | 60;
  dohEnabled: boolean;
  dohMode: DohModeOption;
  dohProvider: DohProviderOption;
  dohCustomEndpoint: string;
  dohStrictMode: boolean;
  dohAutoPolicy: DohAutoPolicyOption;
  dnsPrefetch: boolean;
  syncBookmarks: boolean;
  syncSettings: boolean;
  syncTabGroups: boolean;
  syncReadingList: boolean;
  syncHistoryConsent: boolean;
  widgets: BrowserHomepageWidgets;
  permissions: SitePermissionConfig;
}

export interface SpeedDialShortcut {
  id: string;
  title: string;
  url: string;
  category: string;
}

export interface TabGroup {
  id: string;
  name: string;
  color: BrowserWorkspaceColor;
  collapsed: boolean;
}

export interface M2MBrowserTab {
  id: string;
  kind: BrowserInternalKind;
  title: string;
  url: string;
  query?: string;
  engine?: BrowserEnginePref;
  aiMode?: boolean;
  history: string[];
  historyIndex: number;
  pinned?: boolean;
  muted?: boolean;
  suspended?: boolean;
  desktopMode?: boolean;
  readerMode?: boolean;
  incognito?: boolean;
  groupId?: string | null;
  safetyStatus?: 'safe' | 'caution' | 'unsafe' | 'checking';
  safetyWarnings?: string[];
  hasCrashError?: boolean;
  errorMessage?: string;
  proxyFailed?: boolean;
  lastActiveAt: number;
  pdfUrl?: string;
  pdfName?: string;
  pdfText?: string;
}

export interface ClosedTabRecord {
  title: string;
  url: string;
  kind: BrowserInternalKind;
  closedAt: number;
}

export interface LocalHistoryEntry {
  id: string;
  title: string;
  url: string;
  engine: string;
  visitedAt: number;
}

export interface DownloadEntry {
  id: string;
  filename: string;
  url: string;
  status: 'queued' | 'completed' | 'blocked_warning';
  riskReason?: string;
  sizeLabel?: string;
  addedAt: number;
}

export interface AutofillProfile {
  id: string;
  label: string;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  country: string;
}

export interface SearchResultItem {
  title: string;
  url: string;
  snippet?: string;
  source?: string;
  displayHost?: string;
  displayUrl?: string;
  publishedAt?: string;
  thumbnailUrl?: string;
  imageUrl?: string;
  sourceUrl?: string;
  sourceName?: string;
  canonicalUrl?: string;
  channelName?: string;
  durationText?: string;
  viewCountText?: string;
}

export interface SearchResultPayload {
  query: string;
  engine: string;
  engineName?: string;
  aiOverview?: string | null;
  wikipedia?: {
    title: string;
    description?: string;
    extract: string;
    url: string;
    thumbnailUrl?: string;
  } | null;
  webResults?: SearchResultItem[];
  newsResults?: SearchResultItem[];
  images?: SearchResultItem[];
  videos?: SearchResultItem[];
  results?: SearchResultItem[];
  directEngineUrl?: string;
  fallbackUrl?: string;
}

export interface ReaderPageData {
  url: string;
  title: string;
  description: string;
  paragraphs: string[];
  detectedVideoUrls?: string[];
  embedSuggestion?: string;
}

export interface SearchEngineOption {
  id: BrowserEnginePref;
  label: string;
  shortLabel: string;
  buildUrl: (query: string) => string;
}

export const SEARCH_ENGINES: SearchEngineOption[] = [
  {
    id: 'google',
    label: 'Google Search',
    shortLabel: 'Google',
    buildUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'bing',
    label: 'Microsoft Bing',
    shortLabel: 'Bing',
    buildUrl: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'duckduckgo',
    label: 'DuckDuckGo (Private)',
    shortLabel: 'DDG',
    buildUrl: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'yahoo',
    label: 'Yahoo Search',
    shortLabel: 'Yahoo',
    buildUrl: (q) => `https://search.yahoo.com/search?p=${encodeURIComponent(q)}`,
  },
  {
    id: 'yandex',
    label: 'Yandex',
    shortLabel: 'Yandex',
    buildUrl: (q) => `https://yandex.com/search/?text=${encodeURIComponent(q)}`,
  },
  {
    id: 'baidu',
    label: 'Baidu',
    shortLabel: 'Baidu',
    buildUrl: (q) => `https://www.baidu.com/s?wd=${encodeURIComponent(q)}`,
  },
  {
    id: 'naver',
    label: 'Naver',
    shortLabel: 'Naver',
    buildUrl: (q) => `https://search.naver.com/search.naver?query=${encodeURIComponent(q)}`,
  },
];

export const THEME_PRESETS: Array<{
  id: BrowserThemePreset;
  label: string;
  shellBg: string;
  chromeBg: string;
  accentHex: string;
  isLight?: boolean;
}> = [
  { id: 'midnight', label: 'Midnight Navy', shellBg: 'bg-[#0C1222]', chromeBg: 'bg-[#121A30]', accentHex: '#8055F7' },
  { id: 'horizon', label: 'Cyan Horizon', shellBg: 'bg-[#081521]', chromeBg: 'bg-[#0E2133]', accentHex: '#16C7DF' },
  { id: 'carbon', label: 'Carbon Slate', shellBg: 'bg-[#0F1115]', chromeBg: 'bg-[#171A21]', accentHex: '#3B82F6' },
  { id: 'aurora', label: 'Deep Aurora', shellBg: 'bg-[#110E24]', chromeBg: 'bg-[#191533]', accentHex: '#A855F7' },
  { id: 'light', label: 'Clean Daylight', shellBg: 'bg-[#F4F6FA]', chromeBg: 'bg-white', accentHex: '#2563EB', isLight: true },
];

export const TAB_GROUP_COLORS: Array<{ id: BrowserWorkspaceColor; label: string; dot: string; ring: string }> = [
  { id: 'blue', label: 'Blue', dot: 'bg-blue-500', ring: 'border-blue-500/60 text-blue-300' },
  { id: 'violet', label: 'Violet', dot: 'bg-violet-500', ring: 'border-violet-500/60 text-violet-300' },
  { id: 'emerald', label: 'Emerald', dot: 'bg-emerald-500', ring: 'border-emerald-500/60 text-emerald-300' },
  { id: 'amber', label: 'Amber', dot: 'bg-amber-500', ring: 'border-amber-500/60 text-amber-300' },
  { id: 'rose', label: 'Rose', dot: 'bg-rose-500', ring: 'border-rose-500/60 text-rose-300' },
  { id: 'slate', label: 'Slate', dot: 'bg-slate-400', ring: 'border-slate-500/60 text-slate-300' },
];

export const DEFAULT_SPEED_DIALS: SpeedDialShortcut[] = [
  { id: 'sd-google', title: 'Google', url: 'https://www.google.com', category: 'Search' },
  { id: 'sd-wiki', title: 'Wikipedia', url: 'https://en.wikipedia.org', category: 'Knowledge' },
  { id: 'sd-github', title: 'GitHub', url: 'https://github.com', category: 'Developer' },
  { id: 'sd-yt', title: 'YouTube', url: 'https://www.youtube.com', category: 'Media' },
  { id: 'sd-news', title: 'BBC News', url: 'https://www.bbc.com/news', category: 'News' },
  { id: 'sd-mdn', title: 'MDN Docs', url: 'https://developer.mozilla.org', category: 'Developer' },
  { id: 'sd-amazon', title: 'Amazon India', url: 'https://www.amazon.in', category: 'Shopping' },
  { id: 'sd-stackoverflow', title: 'Stack Overflow', url: 'https://stackoverflow.com', category: 'Developer' },
];

export const DEFAULT_BROWSER_SETTINGS: BrowserSettingsState = {
  defaultEngine: 'google',
  themePreset: 'midnight',
  verticalTabs: false,
  httpsFirst: true,
  safeBrowsing: true,
  trackerShield: true,
  blockThirdPartyCookies: true,
  lowDataMode: false,
  autoSuspendMinutes: 15,
  dohEnabled: true,
  dohMode: 'auto',
  dohProvider: 'cloudflare',
  dohCustomEndpoint: '',
  dohStrictMode: true,
  dohAutoPolicy: 'standard',
  dnsPrefetch: true,
  syncBookmarks: true,
  syncSettings: true,
  syncTabGroups: true,
  syncReadingList: true,
  syncHistoryConsent: false,
  widgets: {
    showPrivacyShield: true,
    showTabGroups: true,
    showRecentTabs: true,
    showReadingNotes: true,
  },
  permissions: {
    camera: 'ask',
    microphone: 'ask',
    location: 'block',
    notifications: 'ask',
    popups: 'block',
  },
};

export const KEYBOARD_SHORTCUTS_REF = [
  { keys: 'Ctrl / Cmd + T', action: 'Open new tab' },
  { keys: 'Ctrl / Cmd + W', action: 'Close active tab' },
  { keys: 'Ctrl / Cmd + Shift + T', action: 'Reopen last closed tab' },
  { keys: 'Ctrl / Cmd + L', action: 'Focus smart address bar' },
  { keys: 'Ctrl / Cmd + Shift + N', action: 'Open Incognito tab' },
  { keys: 'Ctrl / Cmd + H', action: 'Open History manager' },
  { keys: 'Ctrl / Cmd + Shift + B', action: 'Open Bookmark Manager' },
  { keys: 'Ctrl / Cmd + J', action: 'Open Downloads manager' },
  { keys: 'Ctrl / Cmd + F', action: 'Find text on current page' },
  { keys: 'Ctrl / Cmd + \\', action: 'Toggle Split-Screen mode' },
  { keys: 'Ctrl / Cmd + Shift + A', action: 'Toggle AI Assistant Sidebar' },
];

const RISKY_EXT_REGEX = /\.(exe|msi|bat|cmd|ps1|scr|vbs|jar|apk|aab|dmg|pkg|sh|iso)(\?.*)?$/i;

export function isRiskyDownloadUrl(url: string): { risky: boolean; reason?: string } {
  if (RISKY_EXT_REGEX.test(url)) {
    return {
      risky: true,
      reason: 'Executable or installer package. Verify publisher signature and scan with OS antivirus before running.',
    };
  }
  if (/^http:\/\//i.test(url)) {
    return {
      risky: true,
      reason: 'Unencrypted HTTP download link. File integrity could be modified in transit.',
    };
  }
  return { risky: false };
}

export function sanitizePublicNavigationUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file|blob):/i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function interpretOmniboxInput(
  rawInput: string,
  httpsFirst: boolean
): { type: 'internal'; kind: BrowserInternalKind; url: string } | { type: 'url'; url: string } | { type: 'search'; query: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) return { type: 'internal', kind: 'newtab', url: 'm2m://newtab' };

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('m2m://')) {
    const page = lower.slice(6).split('/')[0] as BrowserInternalKind;
    const allowed: BrowserInternalKind[] = [
      'newtab',
      'bookmarks',
      'history',
      'downloads',
      'settings',
      'privacy',
      'profile',
      'pdf',
    ];
    if (allowed.includes(page)) {
      return { type: 'internal', kind: page, url: `m2m://${page}` };
    }
  }

  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return { type: 'search', query: trimmed.replace(/^[a-z]+:/i, '').trim() || 'web safety' };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    const safe = sanitizePublicNavigationUrl(trimmed);
    if (safe) return { type: 'url', url: safe };
  }

  const looksLikeDomain =
    !/\s/.test(trimmed) &&
    /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed);
  if (looksLikeDomain) {
    const scheme = httpsFirst ? 'https://' : 'http://';
    const safe = sanitizePublicNavigationUrl(`${scheme}${trimmed}`);
    if (safe) return { type: 'url', url: safe };
  }

  return { type: 'search', query: trimmed };
}

export function makeTabId(): string {
  return `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getHostnameLabel(url: string): string {
  if (url.startsWith('m2m://')) {
    const slug = url.slice(6);
    return `M2M ${slug.charAt(0).toUpperCase()}${slug.slice(1)}`;
  }
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

export function createInternalTab(kind: BrowserInternalKind, incognito = false): M2MBrowserTab {
  const titleMap: Record<BrowserInternalKind, string> = {
    newtab: incognito ? 'Incognito Tab' : 'New Tab',
    search: 'Search Results',
    web: 'Webpage',
    bookmarks: 'Bookmarks',
    history: 'History',
    downloads: 'Downloads',
    settings: 'Browser Settings',
    privacy: 'Privacy Dashboard',
    profile: 'Profile, Sync & Vault',
    pdf: 'PDF Viewer',
  };
  const url = kind === 'web' || kind === 'search' ? 'm2m://newtab' : `m2m://${kind}`;
  return {
    id: makeTabId(),
    kind,
    title: titleMap[kind],
    url,
    history: [url],
    historyIndex: 0,
    desktopMode: true,
    incognito,
    lastActiveAt: Date.now(),
  };
}
