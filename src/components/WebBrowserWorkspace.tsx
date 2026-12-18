import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Bot,
  Camera,
  ChevronDown,
  Cloud,
  Columns2,
  Cookie,
  Cpu,
  Database,
  Download,
  ExternalLink,
  EyeOff,
  FileDown,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Gamepad2,
  Globe,
  History,
  Home,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LayoutGrid,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Maximize2,
  Menu,
  Mic,
  Minimize2,
  Monitor,
  Moon,
  MoreVertical,
  Newspaper,
  Palette,
  PanelLeft,
  Pencil,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  StickyNote,
  Sun,
  Trash2,
  Tv,
  User,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useAuth } from '../context/AuthContext';
import {
  IntegratedVideoPlayer,
  type IntegratedMediaItem,
} from './IntegratedVideoPlayer';
import { buildYouTubeEmbedUrl } from '../../shared/youtubeUtils';
import {
  getLocationPermissionState,
  requestLocationAccess,
  type LocationPermissionState,
} from '../lib/locationPermission';
import {
  clearCloudBrowserHistory,
  deleteBrowserBookmark,
  fetchBrowserBookmarks,
  fetchBrowserHistory,
  fetchBrowserPreferences,
  recordBrowserHistoryEntry,
  saveBrowserBookmark,
  saveBrowserPreferences,
} from '../lib/firestoreService';
import { BrowserAiDrawer } from './browser/BrowserAiDrawer';
import { BrowserBookmarksModal } from './browser/BrowserBookmarksModal';
import {
  BrowserPermissionsModal,
  type SitePermissionsState,
} from './browser/BrowserPermissionsModal';
import { BrowserArchitectureModal } from './browser/BrowserArchitectureModal';
import {
  BrowserProductivityModal,
  type ClosedTabEntry,
  type ProductivityModalTab,
} from './browser/BrowserProductivityModals';

export type SearchEngineId =
  | 'google'
  | 'bing'
  | 'duckduckgo'
  | 'baidu'
  | 'yahoo'
  | 'yandex'
  | 'naver';
type BrowserThemeId = 'cosmic' | 'midnight' | 'light';
type SplitRatioPreset = '50-50' | '65-35' | '35-65';

interface SearchEngineOption {
  id: SearchEngineId;
  name: string;
  shortLabel: string;
  badgeText: string;
  badgeClass: string;
  homeUrl: string;
  placeholder: string;
}

const SEARCH_ENGINES: SearchEngineOption[] = [
  {
    id: 'google',
    name: 'Google',
    shortLabel: 'Google',
    badgeText: 'G',
    badgeClass: 'bg-white text-blue-600 border border-slate-200',
    homeUrl: 'https://www.google.com',
    placeholder: 'Ask Google or type a URL (instagram.com, facebook.com...)',
  },
  {
    id: 'bing',
    name: 'Microsoft Bing',
    shortLabel: 'Bing',
    badgeText: 'b',
    badgeClass: 'bg-sky-600 text-white',
    homeUrl: 'https://www.bing.com',
    placeholder: 'Search Microsoft Bing or enter a website URL...',
  },
  {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    shortLabel: 'DuckDuckGo',
    badgeText: 'D',
    badgeClass: 'bg-orange-600 text-white',
    homeUrl: 'https://duckduckgo.com',
    placeholder: 'Private search with DuckDuckGo or enter a website URL...',
  },
  {
    id: 'baidu',
    name: 'Baidu',
    shortLabel: 'Baidu',
    badgeText: '度',
    badgeClass: 'bg-blue-700 text-white',
    homeUrl: 'https://www.baidu.com',
    placeholder: 'Search Baidu (百度) or enter a website URL...',
  },
  {
    id: 'yahoo',
    name: 'Yahoo',
    shortLabel: 'Yahoo!',
    badgeText: 'Y!',
    badgeClass: 'bg-violet-700 text-white',
    homeUrl: 'https://search.yahoo.com',
    placeholder: 'Search Yahoo! or enter a website URL...',
  },
  {
    id: 'yandex',
    name: 'Yandex',
    shortLabel: 'Yandex',
    badgeText: 'Я',
    badgeClass: 'bg-red-600 text-white',
    homeUrl: 'https://yandex.com',
    placeholder: 'Search Yandex or enter a website URL...',
  },
  {
    id: 'naver',
    name: 'Naver',
    shortLabel: 'NAVER',
    badgeText: 'N',
    badgeClass: 'bg-emerald-600 text-white',
    homeUrl: 'https://www.naver.com',
    placeholder: 'Search Naver or enter a website URL...',
  },
];

interface SearchWebResultItem {
  title: string;
  url: string;
  displayHost: string;
  snippet: string;
  publishedAt?: string;
}

interface WikipediaKnowledgePayload {
  title: string;
  description: string;
  extract: string;
  fullExtract: string;
  url: string;
  thumbnailUrl?: string;
  relatedArticles: Array<{
    title: string;
    snippet: string;
    url: string;
  }>;
}

interface SearchResponsePayload {
  query: string;
  engine: SearchEngineId;
  engineName: string;
  directEngineUrl: string;
  aiOverview: {
    summary: string;
    headlineHighlight?: string;
    secondaryHeading?: string;
    secondaryPoints?: string[];
    expandedDetails?: string;
    sources: Array<{ title: string; uri: string }>;
    sourceCards?: Array<{
      title: string;
      host: string;
      url: string;
      snippet: string;
      imageUrl?: string;
    }>;
    modeLabel?: string;
  } | null;
  wikipedia?: WikipediaKnowledgePayload | null;
  webResults: SearchWebResultItem[];
  newsResults: SearchWebResultItem[];
  images: Array<{
    title: string;
    imageUrl: string;
    sourceUrl: string;
    sourceName: string;
  }>;
  videos: Array<{
    videoId: string;
    title: string;
    channelName: string;
    thumbnailUrl: string;
    canonicalUrl: string;
  }>;
  fetchedAt: string;
}

interface YouTubeFeedVideo {
  videoId: string;
  title: string;
  channelName: string;
  durationText: string;
  viewCountText: string;
  publishedTimeText: string;
  thumbnailUrl: string;
  canonicalUrl: string;
}

interface YouTubeVideoDetailPayload {
  videoId: string;
  canonicalUrl: string;
  embedUrl: string;
  title: string;
  authorName: string;
  viewCount: string | null;
  likeCount: string | null;
  publishDate: string | null;
  description: string;
  relatedVideos: YouTubeFeedVideo[];
  playableInEmbed: boolean;
  playabilityReason: string | null;
}

interface VideoEmbedSuggestion {
  platform:
    | 'youtube'
    | 'tiktok'
    | 'instagram'
    | 'facebook'
    | 'vimeo'
    | 'dailymotion'
    | 'direct_video'
    | 'direct_audio';
  embedUrl: string;
  playableInHtmlVideo: boolean;
  label: string;
}

interface InspectedWebPage {
  requestedUrl: string;
  finalUrl: string;
  hostname: string;
  title: string;
  description: string;
  siteName: string;
  faviconUrl: string;
  previewImageUrl: string;
  contentType: string;
  frameAllowedHint: boolean;
  frameBlockedReason: string | null;
  embedSuggestion: VideoEmbedSuggestion | null;
  detectedVideoUrls: string[];
  paragraphs: string[];
  links: Array<{ text: string; url: string }>;
  fetchedAt: string;
  canonicalUrl?: string;
  robotsMeta?: string;
  h1Text?: string;
  wordCount?: number;
  responseTimeMs?: number;
}

type TabKind =
  | 'newtab'
  | 'web'
  | 'search'
  | 'youtube'
  | 'player'
  | 'history'
  | 'bookmarks'
  | 'discover';
type WebViewMode = 'proxy' | 'live' | 'reader';
type SearchCategoryTab = 'all' | 'ai' | 'wikipedia' | 'images' | 'videos' | 'news';

interface ProxySessionInfo {
  sessionId: string;
  sig: string;
  isIncognito: boolean;
  uaMode: 'mobile' | 'desktop';
}

interface YouTubeTabState {
  category: string;
  searchDraft: string;
  videos: YouTubeFeedVideo[];
  loading: boolean;
  activeVideo: YouTubeVideoDetailPayload | null;
  error: string | null;
  privacyEmbed: boolean;
  embedNonce: number;
  theaterMode?: boolean;
}

interface BrowserTab {
  id: string;
  title: string;
  kind: TabKind;
  url: string;
  faviconUrl?: string;
  searchQuery: string;
  searchEngine: SearchEngineId;
  searchAiMode: boolean;
  searchTab: SearchCategoryTab;
  searchData: SearchResponsePayload | null;
  discoverTopic: string;
  historyStack: string[];
  historyIndex: number;
  loading: boolean;
  error: string | null;
  inspected: InspectedWebPage | null;
  viewMode: WebViewMode;
  reloadNonce: number;
  playerMediaId: string | null;
  ytState: YouTubeTabState;
  suspended?: boolean;
  lastActiveAt?: number;
  responseTimeMs?: number;
}

interface BrowserWindowState {
  id: string;
  title: string;
  isIncognito: boolean;
  tabs: BrowserTab[];
  activeTabId: string;
  preferredEngine: SearchEngineId;
  viewportMode: 'desktop' | 'mobile';
  zoomPct: 90 | 100 | 115;
  aiModeDefault: boolean;
}

interface BrowserHistoryEntry {
  id: string;
  url: string;
  title: string;
  visitedAt: number;
}

interface BrowserBookmarkItem {
  id: string;
  url: string;
  title: string;
  folder: string;
  faviconUrl?: string;
  pinned?: boolean;
  createdAt: number;
}

interface CustomShortcutItem {
  id: string;
  name: string;
  url: string;
  badge: string;
  badgeBg: string;
}

interface BrowserDownloadItem {
  id: string;
  url: string;
  filename: string;
  downloadUrl: string;
  mimeType: string;
  host: string;
  startedAt: number;
  status: 'downloaded' | 'queued';
}

interface SessionCookieSummary {
  key: string;
  name: string;
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  valuePreview: string;
  expiresAt: number | null;
}

interface SessionStorageOriginSummary {
  origin: string;
  localKeys: string[];
  sessionKeys: string[];
  localCount: number;
  sessionCount: number;
}

interface SessionDataPayload {
  isIncognito: boolean;
  uaMode: 'mobile' | 'desktop';
  safeMode: boolean;
  blockedTrackerCount?: number;
  cookies: SessionCookieSummary[];
  storage: SessionStorageOriginSummary[];
}

interface WebBrowserWorkspaceProps {
  userLabel?: string;
  onOpenTool?: (toolId: string) => void;
  onOpenAuth?: (mode: 'login' | 'signup') => void;
  onOpenBilling?: () => void;
}

const HISTORY_STORAGE_KEY = 'm2m_browser_history_v1';
const BOOKMARKS_STORAGE_KEY = 'm2m_browser_bookmarks_v1';
const SHORTCUTS_STORAGE_KEY = 'm2m_browser_shortcuts_v1';
const DOWNLOADS_STORAGE_KEY = 'm2m_browser_downloads_v1';

const GMAIL_INBOX_URL = 'https://mail.google.com/mail/';
const GMAIL_LOGIN_URL =
  'https://accounts.google.com/ServiceLogin?service=mail&continue=https%3A%2F%2Fmail.google.com%2Fmail%2F';
const GMAIL_SIGNUP_URL = 'https://accounts.google.com/SignUp?service=mail';

const COPILOT_URL = 'https://copilot.microsoft.com/';
const MICROSOFT_365_URL = 'https://www.microsoft365.com/';
const OUTLOOK_URL = 'https://outlook.live.com/';
const ONEDRIVE_URL = 'https://onedrive.live.com/';
const TEAMS_URL = 'https://teams.microsoft.com/';

const MICROSOFT_SUITE_APPS = [
  {
    id: 'ms_copilot',
    name: 'Microsoft Copilot',
    subtitle: 'AI Companion & Chat',
    url: COPILOT_URL,
    badge: 'CP',
    badgeClass: 'bg-gradient-to-tr from-sky-500 via-blue-600 to-teal-400 text-white',
  },
  {
    id: 'ms_m365',
    name: 'Microsoft 365',
    subtitle: 'Word, Excel & PowerPoint',
    url: MICROSOFT_365_URL,
    badge: 'M3',
    badgeClass: 'bg-gradient-to-tr from-blue-600 to-indigo-600 text-white',
  },
  {
    id: 'ms_outlook',
    name: 'Outlook',
    subtitle: 'Email & Calendar',
    url: OUTLOOK_URL,
    badge: 'OL',
    badgeClass: 'bg-sky-600 text-white',
  },
  {
    id: 'ms_onedrive',
    name: 'OneDrive',
    subtitle: 'Cloud Files & Docs',
    url: ONEDRIVE_URL,
    badge: 'OD',
    badgeClass: 'bg-blue-700 text-white',
  },
  {
    id: 'ms_teams',
    name: 'Microsoft Teams',
    subtitle: 'Meetings & Workspace',
    url: TEAMS_URL,
    badge: 'TM',
    badgeClass: 'bg-indigo-600 text-white',
  },
];

const DEFAULT_SHORTCUTS: CustomShortcutItem[] = [
  {
    id: 'sc_copilot',
    name: 'Copilot',
    url: COPILOT_URL,
    badge: 'CP',
    badgeBg: 'bg-gradient-to-tr from-sky-500 via-blue-600 to-teal-400 text-white',
  },
  {
    id: 'sc_m365',
    name: 'MS 365',
    url: MICROSOFT_365_URL,
    badge: 'M3',
    badgeBg: 'bg-blue-700 text-white',
  },
  {
    id: 'sc_gmail',
    name: 'Gmail',
    url: GMAIL_INBOX_URL,
    badge: 'M',
    badgeBg: 'bg-red-600 text-white',
  },
  {
    id: 'sc_yt',
    name: 'YouTube',
    url: 'https://www.youtube.com',
    badge: '▶',
    badgeBg: 'bg-red-600 text-white',
  },
  {
    id: 'sc_ig_login',
    name: 'Instagram',
    url: 'https://www.instagram.com/accounts/login/',
    badge: 'IG',
    badgeBg: 'bg-gradient-to-tr from-amber-500 via-pink-600 to-violet-600 text-white',
  },
  {
    id: 'sc_fb',
    name: 'Facebook',
    url: 'https://www.facebook.com/login/',
    badge: 'f',
    badgeBg: 'bg-blue-600 text-white',
  },
  {
    id: 'sc_flipkart',
    name: 'Flipkart',
    url: 'https://www.flipkart.com/',
    badge: 'FK',
    badgeBg: 'bg-blue-600 text-amber-300',
  },
  {
    id: 'sc_amazon',
    name: 'Amazon',
    url: 'https://www.amazon.in/',
    badge: 'a',
    badgeBg: 'bg-slate-900 text-amber-400 border border-amber-500/40',
  },
  {
    id: 'sc_wiki',
    name: 'Wikipedia',
    url: 'https://en.wikipedia.org/wiki/Main_Page',
    badge: 'W',
    badgeBg: 'bg-slate-200 text-slate-900',
  },
];

const DEFAULT_BOOKMARKS: BrowserBookmarkItem[] = [
  { id: 'bm_copilot', url: COPILOT_URL, title: 'Microsoft Copilot', folder: 'AI & Microsoft', pinned: true, createdAt: 1700000000010 },
  { id: 'bm_m365', url: MICROSOFT_365_URL, title: 'Microsoft 365', folder: 'AI & Microsoft', pinned: true, createdAt: 1700000000011 },
  { id: 'bm_outlook', url: OUTLOOK_URL, title: 'Outlook Mail', folder: 'AI & Microsoft', createdAt: 1700000000012 },
  { id: 'bm_onedrive', url: ONEDRIVE_URL, title: 'OneDrive', folder: 'AI & Microsoft', createdAt: 1700000000013 },
  { id: 'bm_teams', url: TEAMS_URL, title: 'Microsoft Teams', folder: 'AI & Microsoft', createdAt: 1700000000014 },
  { id: 'bm_gmail', url: GMAIL_INBOX_URL, title: 'Gmail', folder: 'Saved Websites', createdAt: 1699999999998 },
  { id: 'bm_gmail_login', url: GMAIL_LOGIN_URL, title: 'Gmail Login', folder: 'Saved Websites', createdAt: 1699999999999 },
  { id: 'bm_yt', url: 'https://www.youtube.com', title: 'YouTube', folder: 'Saved Websites', createdAt: 1700000000000 },
  { id: 'bm_ig', url: 'https://www.instagram.com/accounts/login/', title: 'Instagram', folder: 'Social & Shopping', createdAt: 1700000000001 },
  { id: 'bm_fb', url: 'https://www.facebook.com/login/', title: 'Facebook', folder: 'Social & Shopping', createdAt: 1700000000002 },
  { id: 'bm_flipkart', url: 'https://www.flipkart.com/', title: 'Flipkart', folder: 'Social & Shopping', createdAt: 1700000000003 },
  { id: 'bm_amazon', url: 'https://www.amazon.in/', title: 'Amazon', folder: 'Social & Shopping', createdAt: 1700000000004 },
  { id: 'bm_tt', url: 'https://www.tiktok.com/', title: 'TikTok', folder: 'Social & Shopping', createdAt: 1700000000005 },
  { id: 'bm_wiki', url: 'https://en.wikipedia.org/wiki/Main_Page', title: 'Wikipedia', folder: 'General', createdAt: 1700000000006 },
  { id: 'bm_arch', url: 'https://archive.org', title: 'Archive.org', folder: 'General', createdAt: 1700000000007 },
];

const DISCOVER_TOPICS = [
  { id: 'For You', query: 'today trending news and technology breakthroughs' },
  { id: 'Video', query: 'trending viral videos and tutorials 2026' },
  { id: 'Cricket', query: 'live cricket match scores schedule highlights' },
  { id: 'Top news', query: 'world top breaking news headlines today' },
  { id: 'Entertainment', query: 'movies box office music entertainment news' },
];

function makeUid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function getFaviconForUrl(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(parsed.hostname)}`;
  } catch {
    return '';
  }
}

function isSafeHttpUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function looksLikeDomainOrUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return isSafeHttpUrl(trimmed) ? trimmed : null;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return null;
  }
  if (!/\s/.test(trimmed) && /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}([/:?#].*)?$/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

function extractGoogleSearchUrlQuery(rawUrl: string, depth = 0): string | null {
  if (depth > 2) return null;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const isGoogleDomain = /(?:^|\.)google\.[a-z]{2,6}(?:\.[a-z]{2,3})?$/i.test(host);
    if (!isGoogleDomain) return null;
    const sub = host.split('.')[0];
    if (
      [
        'mail',
        'accounts',
        'drive',
        'docs',
        'sheets',
        'slides',
        'calendar',
        'meet',
        'maps',
        'play',
        'photos',
        'contacts',
        'keep',
        'tasks',
        'gemini',
        'aistudio',
        'console',
        'cloud',
        'developers',
        'support',
        'policies',
        'myaccount',
        'pay',
      ].includes(sub)
    ) {
      return null;
    }

    const path = parsed.pathname.toLowerCase();
    if (
      path.startsWith('/search') ||
      path.startsWith('/httpservice/retry/enablejs') ||
      path.startsWith('/sorry') ||
      path === '/'
    ) {
      const q = parsed.searchParams.get('q') || parsed.searchParams.get('as_q');
      if (q && q.trim() && !/^https?:\/\//i.test(q.trim())) {
        return q.trim();
      }
      for (const nestedKey of ['continue', 'url', 'q']) {
        const nested = parsed.searchParams.get(nestedKey);
        if (nested && /^https?:\/\//i.test(nested)) {
          const found = extractGoogleSearchUrlQuery(nested, depth + 1);
          if (found) return found;
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

function clientResolveMedia(rawUrl: string): VideoEmbedSuggestion | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname;

    if (/\.(mp4|webm|ogg|mov|m4v)(\?.*)?$/i.test(path)) {
      return {
        platform: 'direct_video',
        embedUrl: parsed.toString(),
        playableInHtmlVideo: true,
        label: 'Direct Video Stream',
      };
    }
    if (/\.(mp3|wav|m4a|aac|flac)(\?.*)?$/i.test(path)) {
      return {
        platform: 'direct_audio',
        embedUrl: parsed.toString(),
        playableInHtmlVideo: true,
        label: 'Direct Audio Stream',
      };
    }
    if (
      host === 'youtu.be' ||
      host.endsWith('youtube.com') ||
      host.endsWith('youtube-nocookie.com')
    ) {
      let id = '';
      if (host === 'youtu.be') {
        id = path.split('/').filter(Boolean)[0] || '';
      } else if (path === '/watch') {
        id = parsed.searchParams.get('v') || '';
      } else {
        const m = path.match(/^\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
        if (m) id = m[1];
      }
      if (/^[a-zA-Z0-9_-]{11}$/.test(id)) {
        return {
          platform: 'youtube',
          embedUrl:
            buildYouTubeEmbedUrl(id, { autoplay: true, privacyMode: false }) ||
            `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&playsinline=1&enablejsapi=1`,
          playableInHtmlVideo: false,
          label: 'YouTube Video Player',
        };
      }
    }
    if (host.endsWith('tiktok.com')) {
      const m = path.match(/\/video\/(\d{8,24})/);
      if (m) {
        return {
          platform: 'tiktok',
          embedUrl: `https://www.tiktok.com/embed/v2/${m[1]}`,
          playableInHtmlVideo: false,
          label: 'TikTok Video Player',
        };
      }
    }
    if (host.endsWith('instagram.com')) {
      const m = path.match(/^\/(p|reel|reels|tv)\/([a-zA-Z0-9_-]{5,40})/);
      if (m) {
        const kind = m[1] === 'reels' ? 'reel' : m[1];
        return {
          platform: 'instagram',
          embedUrl: `https://www.instagram.com/${kind}/${m[2]}/embed`,
          playableInHtmlVideo: false,
          label: 'Instagram Post / Reel Player',
        };
      }
    }
    if (host.endsWith('facebook.com') || host === 'fb.watch') {
      if (
        path.includes('/videos/') ||
        path.includes('/reel/') ||
        path.includes('/watch') ||
        path.includes('/share/v/') ||
        path.includes('/share/r/') ||
        (path === '/video.php' && parsed.searchParams.has('v')) ||
        host === 'fb.watch'
      ) {
        return {
          platform: 'facebook',
          embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
            parsed.toString()
          )}&show_text=false&width=720`,
          playableInHtmlVideo: false,
          label: 'Facebook Video Player',
        };
      }
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const m = path.match(/\/(?:video\/)?(\d{5,14})/);
      if (m) {
        return {
          platform: 'vimeo',
          embedUrl: `https://player.vimeo.com/video/${m[1]}?autoplay=1`,
          playableInHtmlVideo: false,
          label: 'Vimeo Player',
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

function createDefaultYouTubeState(): YouTubeTabState {
  return {
    category: 'home',
    searchDraft: '',
    videos: [],
    loading: false,
    activeVideo: null,
    error: null,
    privacyEmbed: false,
    embedNonce: 0,
    theaterMode: false,
  };
}

function tabHasActivePlayback(tab: BrowserTab): boolean {
  if (tab.kind === 'youtube' && Boolean(tab.ytState.activeVideo)) return true;
  if (tab.kind === 'player' && Boolean(tab.playerMediaId)) return true;
  if (tab.kind === 'web' && Boolean(tab.url && clientResolveMedia(tab.url))) return true;
  return false;
}

function createTab(
  kind: TabKind = 'newtab',
  url = '',
  title?: string,
  engine: SearchEngineId = 'google'
): BrowserTab {
  const defaultTitle =
    kind === 'player'
      ? 'My Videos & Player'
      : kind === 'history'
        ? 'History'
        : kind === 'bookmarks'
          ? 'Bookmarks'
          : kind === 'discover'
            ? 'News & Discover'
            : kind === 'search'
              ? title || 'Web Search'
              : title || 'New Tab';
  return {
    id: makeUid('tab'),
    title: defaultTitle,
    kind,
    url,
    faviconUrl: url ? getFaviconForUrl(url) : '',
    searchQuery: '',
    searchEngine: engine,
    searchAiMode: false,
    searchTab: 'all',
    searchData: null,
    discoverTopic: 'For You',
    historyStack: url ? [url] : [],
    historyIndex: url ? 0 : -1,
    loading: false,
    error: null,
    inspected: null,
    viewMode: 'proxy',
    reloadNonce: 0,
    playerMediaId: null,
    ytState: createDefaultYouTubeState(),
    suspended: false,
    lastActiveAt: Date.now(),
  };
}

function createWindow(
  isIncognito: boolean,
  indexNum: number,
  engine: SearchEngineId = 'google'
): BrowserWindowState {
  const firstTab = createTab(
    'newtab',
    '',
    isIncognito ? 'Incognito Tab' : 'New Tab',
    engine
  );
  return {
    id: makeUid('win'),
    title: isIncognito ? `Incognito ${indexNum}` : `Window ${indexNum}`,
    isIncognito,
    tabs: [firstTab],
    activeTabId: firstTab.id,
    preferredEngine: engine,
    viewportMode: 'desktop',
    zoomPct: 100,
    aiModeDefault: false,
  };
}

function renderEngineWordmark(engine: SearchEngineId, isLightBg: boolean) {
  switch (engine) {
    case 'google':
      return (
        <span className="text-5xl sm:text-7xl font-bold tracking-tight select-none">
          <span className={isLightBg ? 'text-blue-600' : 'text-white'}>G</span>
          <span className={isLightBg ? 'text-red-500' : 'text-white'}>o</span>
          <span className={isLightBg ? 'text-amber-400' : 'text-white'}>o</span>
          <span className={isLightBg ? 'text-blue-600' : 'text-white'}>g</span>
          <span className={isLightBg ? 'text-emerald-600' : 'text-white'}>l</span>
          <span className={isLightBg ? 'text-red-500' : 'text-white'}>e</span>
        </span>
      );
    case 'bing':
      return (
        <span
          className={`text-4xl sm:text-6xl font-bold tracking-tight select-none ${
            isLightBg ? 'text-sky-700' : 'text-white'
          }`}
        >
          Microsoft <span className="text-sky-400">Bing</span>
        </span>
      );
    case 'duckduckgo':
      return (
        <span
          className={`text-4xl sm:text-6xl font-bold tracking-tight select-none ${
            isLightBg ? 'text-orange-600' : 'text-white'
          }`}
        >
          Duck<span className="text-orange-500">Duck</span>Go
        </span>
      );
    case 'baidu':
      return (
        <span
          className={`text-4xl sm:text-6xl font-bold tracking-tight select-none ${
            isLightBg ? 'text-blue-700' : 'text-white'
          }`}
        >
          Bai<span className="text-red-500">du</span> 百度
        </span>
      );
    case 'yahoo':
      return (
        <span
          className={`text-5xl sm:text-7xl font-extrabold italic tracking-tight select-none ${
            isLightBg ? 'text-violet-700' : 'text-violet-300'
          }`}
        >
          yahoo!
        </span>
      );
    case 'yandex':
      return (
        <span
          className={`text-5xl sm:text-7xl font-bold tracking-tight select-none ${
            isLightBg ? 'text-slate-900' : 'text-white'
          }`}
        >
          <span className="text-red-500">Y</span>andex
        </span>
      );
    case 'naver':
      return (
        <span className="text-5xl sm:text-7xl font-black tracking-tight text-emerald-500 select-none">
          NAVER
        </span>
      );
  }
}

export function WebBrowserWorkspace({
  userLabel = 'M2M User',
  onOpenTool,
  onOpenAuth,
  onOpenBilling,
}: WebBrowserWorkspaceProps) {
  const { firebaseUser, signInWithGoogle, signOut } = useAuth();
  const [selectedEngine, setSelectedEngine] = useState<SearchEngineId>('google');
  const [enginePickerWinId, setEnginePickerWinId] = useState<string | null>(null);
  const [theme, setTheme] = useState<BrowserThemeId>('cosmic');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [textModeOnly, setTextModeOnly] = useState(false);

  const [windows, setWindows] = useState<BrowserWindowState[]>(() => [
    createWindow(false, 1, 'google'),
  ]);
  const [primaryWindowId, setPrimaryWindowId] = useState<string>('');
  const [focusedWindowId, setFocusedWindowId] = useState<string>('');
  const [splitWindowId, setSplitWindowId] = useState<string | null>(null);
  const [showBookmarksBar, setShowBookmarksBar] = useState(true);
  const [uaMode, setUaMode] = useState<'mobile' | 'desktop'>('mobile');

  // Mobile-inspired overlays (Tab Switcher Grid + 3-Dot Menu Drawer + Add Shortcut Modal + Gmail Hub)
  const [tabGridOpen, setTabGridOpen] = useState(false);
  const [tabGridFilter, setTabGridFilter] = useState<'regular' | 'incognito'>('regular');
  const [menuDrawerOpen, setMenuDrawerOpen] = useState(false);
  const [gmailHubOpen, setGmailHubOpen] = useState(false);
  const [googleAuthBusy, setGoogleAuthBusy] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);
  const [addShortcutOpen, setAddShortcutOpen] = useState(false);
  const [newShortcutName, setNewShortcutName] = useState('');
  const [newShortcutUrl, setNewShortcutUrl] = useState('');
  const [safeBrowsing, setSafeBrowsing] = useState(true);
  const [locationPermState, setLocationPermState] = useState<LocationPermissionState>('prompt');
  const [locationHint, setLocationHint] = useState<string | null>(null);
  const [downloadsDrawerOpen, setDownloadsDrawerOpen] = useState(false);
  const [mobileWebToolsOpen, setMobileWebToolsOpen] = useState(false);
  const [dismissedHelperTabs, setDismissedHelperTabs] = useState<Record<string, boolean>>({});
  const [splitRatio, setSplitRatio] = useState<SplitRatioPreset>('50-50');
  const [voiceLang, setVoiceLang] = useState<'en-US' | 'hi-IN'>('en-US');
  const [adBlockEnabled, setAdBlockEnabled] = useState(true);
  const [blockedTrackerCount, setBlockedTrackerCount] = useState(0);
  const [syncHistoryEnabled, setSyncHistoryEnabled] = useState(false);
  const [permissions, setPermissions] = useState<SitePermissionsState>({
    camera: false,
    microphone: true,
    location: true,
    notifications: false,
    popups: true,
  });
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [bookmarksModalOpen, setBookmarksModalOpen] = useState(false);
  const [permissionsModalOpen, setPermissionsModalOpen] = useState(false);
  const [architectureModalOpen, setArchitectureModalOpen] = useState(false);
  const [productivityOpen, setProductivityOpen] = useState(false);
  const [productivityTab, setProductivityTab] = useState<ProductivityModalTab>('workspaces');
  const [closedTabs, setClosedTabs] = useState<ClosedTabEntry[]>([]);
  const [verticalTabs, setVerticalTabs] = useState(false);
  const [autoSuspendMinutes, setAutoSuspendMinutes] = useState(0);
  const [lowDataMode, setLowDataMode] = useState(false);
  const [dohEnabled, setDohEnabled] = useState(true);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [urlSafetyInfo, setUrlSafetyInfo] = useState<{
    status: 'safe' | 'caution' | 'unsafe';
    warnings: string[];
    protocol: string;
  } | null>(null);
  const [omniboxSuggestions, setOmniboxSuggestions] = useState<string[]>([]);
  const [omniboxFocusedWinId, setOmniboxFocusedWinId] = useState<string | null>(null);
  const [homeSuggestions, setHomeSuggestions] = useState<string[]>([]);
  const [homeFocusedTabId, setHomeFocusedTabId] = useState<string | null>(null);

  const handleM2mGoogleSignIn = async () => {
    setGoogleAuthError(null);
    setGoogleAuthBusy(true);
    try {
      await signInWithGoogle();
      setGmailHubOpen(false);
    } catch (err) {
      setGoogleAuthError(
        err instanceof Error ? err.message : 'Unable to complete Google sign-in right now.'
      );
    } finally {
      setGoogleAuthBusy(false);
    }
  };

  useEffect(() => {
    void getLocationPermissionState().then(setLocationPermState);
  }, []);

  const handleOpenBrowserLocation = async () => {
    const res = await requestLocationAccess();
    const state = await getLocationPermissionState();
    if (res.ok) {
      setLocationPermState('granted');
      setLocationHint(
        res.coords ? `GPS: ${res.coords.latitude}, ${res.coords.longitude}` : 'Location open'
      );
    } else {
      setLocationPermState(state === 'granted' ? 'granted' : 'denied');
      setLocationHint(res.error || 'Enable location in browser settings');
    }
  };
  const [siteDataOpen, setSiteDataOpen] = useState(false);
  const [manualDownloadUrl, setManualDownloadUrl] = useState('');
  const [downloadsList, setDownloadsList] = useState<BrowserDownloadItem[]>(() => {
    try {
      const raw = localStorage.getItem(DOWNLOADS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, 60) : [];
    } catch {
      return [];
    }
  });
  const [siteDataLoading, setSiteDataLoading] = useState(false);
  const [siteDataError, setSiteDataError] = useState<string | null>(null);
  const [siteDataPayload, setSiteDataPayload] = useState<SessionDataPayload | null>(null);
  const [siteDataTargetIncognito, setSiteDataTargetIncognito] = useState(false);

  // Isolated proxy sessions for Regular vs Incognito browsing
  const [regularProxySession, setRegularProxySession] = useState<ProxySessionInfo | null>(null);
  const [incognitoProxySession, setIncognitoProxySession] = useState<ProxySessionInfo | null>(null);
  const regularSessionPromiseRef = useRef<Promise<ProxySessionInfo> | null>(null);
  const incognitoSessionPromiseRef = useRef<Promise<ProxySessionInfo> | null>(null);
  const iframeSrcCacheRef = useRef<Record<string, string>>({});
  const iframeRefs = useRef<Record<string, HTMLIFrameElement | null>>({});
  const rootContainerRef = useRef<HTMLDivElement | null>(null);

  // History, Bookmarks, and Custom Shortcuts
  const [browsingHistory, setBrowsingHistory] = useState<BrowserHistoryEntry[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, 120) : [];
    } catch {
      return [];
    }
  });
  const [bookmarks, setBookmarks] = useState<BrowserBookmarkItem[]>(() => {
    try {
      const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
      if (!raw) return DEFAULT_BOOKMARKS;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_BOOKMARKS;
      const merged: BrowserBookmarkItem[] = parsed
        .filter((bm: BrowserBookmarkItem) => bm.id !== 'bm_maps' && bm.url !== 'm2m://maps')
        .map((bm: BrowserBookmarkItem) => ({
          ...bm,
          folder: bm.folder || 'Saved Websites',
          url: bm.id === 'bm_fb' && bm.url === 'https://m.facebook.com/' ? 'https://www.facebook.com/login/' : bm.url,
        }));
      for (const reqId of ['bm_copilot', 'bm_m365', 'bm_flipkart', 'bm_amazon']) {
        if (!merged.some((bm) => bm.id === reqId)) {
          const defItem = DEFAULT_BOOKMARKS.find((d) => d.id === reqId);
          if (defItem) merged.unshift(defItem);
        }
      }
      return merged;
    } catch {
      return DEFAULT_BOOKMARKS;
    }
  });
  const [shortcuts, setShortcuts] = useState<CustomShortcutItem[]>(() => {
    try {
      const raw = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
      if (!raw) return DEFAULT_SHORTCUTS;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_SHORTCUTS;
      const merged: CustomShortcutItem[] = parsed
        .filter((sc: CustomShortcutItem) => sc.id !== 'sc_maps' && sc.url !== 'm2m://maps')
        .map((sc: CustomShortcutItem) =>
          sc.id === 'sc_fb' && sc.url === 'https://m.facebook.com/'
            ? { ...sc, url: 'https://www.facebook.com/login/' }
            : sc
        );
      for (const reqId of ['sc_copilot', 'sc_m365', 'sc_flipkart', 'sc_amazon']) {
        if (!merged.some((sc) => sc.id === reqId)) {
          const defItem = DEFAULT_SHORTCUTS.find((d) => d.id === reqId);
          if (defItem) merged.unshift(defItem);
        }
      }
      return merged;
    } catch {
      return DEFAULT_SHORTCUTS;
    }
  });

  // Integrated Video Player shared queue (per-tab playerMediaId controls what plays in each tab/window)
  const [mediaQueue, setMediaQueue] = useState<IntegratedMediaItem[]>([]);
  const blobUrlsRef = useRef<string[]>([]);

  // Address bar, home search, and history filter drafts per window/tab
  const [addressDrafts, setAddressDrafts] = useState<Record<string, string>>({});
  const [homeSearchDrafts, setHomeSearchDrafts] = useState<Record<string, string>>({});
  const [historyFilters, setHistoryFilters] = useState<Record<string, string>>({});
  const [listeningMic, setListeningMic] = useState(false);
  const [expandedOverviewTabs, setExpandedOverviewTabs] = useState<Record<string, boolean>>({});
  const [speakingOverviewTabId, setSpeakingOverviewTabId] = useState<string | null>(null);
  const prefsHydratedUidRef = useRef<string | null>(null);

  const handleToggleSpeakOverview = useCallback((tabId: string, textToRead: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      if (speakingOverviewTabId === tabId) {
        setSpeakingOverviewTabId(null);
        return;
      }
      const clean = textToRead.replace(/[#*_`[\]]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!clean) return;
      const utter = new SpeechSynthesisUtterance(clean.slice(0, 1400));
      utter.rate = 1;
      utter.onend = () => setSpeakingOverviewTabId((cur) => (cur === tabId ? null : cur));
      utter.onerror = () => setSpeakingOverviewTabId((cur) => (cur === tabId ? null : cur));
      setSpeakingOverviewTabId(tabId);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeakingOverviewTabId(null);
    }
  }, [speakingOverviewTabId]);

  const resolvedPrimaryWindowId = useMemo(() => {
    if (windows.some((w) => w.id === primaryWindowId)) return primaryWindowId;
    return windows[0]?.id || '';
  }, [windows, primaryWindowId]);

  const resolvedFocusedWindowId = useMemo(() => {
    if (windows.some((w) => w.id === focusedWindowId)) return focusedWindowId;
    return resolvedPrimaryWindowId;
  }, [windows, focusedWindowId, resolvedPrimaryWindowId]);

  const activeEngineMeta = useMemo(
    () => SEARCH_ENGINES.find((e) => e.id === selectedEngine) || SEARCH_ENGINES[0],
    [selectedEngine]
  );

  const ensureProxySession = useCallback(
    async (isIncognito: boolean, forceRefresh = false): Promise<ProxySessionInfo> => {
      const currentSession = isIncognito ? incognitoProxySession : regularProxySession;
      const existingRef = isIncognito ? incognitoSessionPromiseRef : regularSessionPromiseRef;
      if (!forceRefresh && existingRef.current) return existingRef.current;

      const promise = (async () => {
        if (!forceRefresh && currentSession) {
          try {
            const checkResp = await fetch(
              `/api/browser/session/check?ctx=${encodeURIComponent(
                currentSession.sessionId
              )}&sig=${encodeURIComponent(currentSession.sig)}`
            );
            if (checkResp.ok) {
              const checkData = (await checkResp.json()) as { valid?: boolean };
              if (checkData.valid) {
                return currentSession;
              }
            }
          } catch {
            // Fall through to fresh session creation
          }
        }

        const resp = await fetch('/api/browser/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isIncognito, uaMode, safeMode: safeBrowsing }),
        });
        const data = (await resp.json()) as ProxySessionInfo & { error?: string };
        if (!resp.ok || !data.sessionId || !data.sig) {
          throw new Error(data.error || 'Unable to initialize browser session.');
        }
        if (isIncognito) {
          setIncognitoProxySession(data);
        } else {
          setRegularProxySession(data);
        }
        return data;
      })();

      existingRef.current = promise;
      try {
        return await promise;
      } finally {
        if (existingRef.current === promise) {
          existingRef.current = null;
        }
      }
    },
    [incognitoProxySession, regularProxySession, uaMode, safeBrowsing]
  );

  useEffect(() => {
    void ensureProxySession(false).catch(() => {});
  }, [ensureProxySession]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(browsingHistory.slice(0, 120)));
    } catch {
      // Ignore storage quota issues
    }
  }, [browsingHistory]);

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks.slice(0, 80)));
    } catch {
      // Ignore storage quota issues
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(shortcuts.slice(0, 16)));
    } catch {
      // Ignore storage quota issues
    }
  }, [shortcuts]);

  useEffect(() => {
    try {
      localStorage.setItem(DOWNLOADS_STORAGE_KEY, JSON.stringify(downloadsList.slice(0, 60)));
    } catch {
      // Ignore storage quota issues
    }
  }, [downloadsList]);

  useEffect(() => {
    const uid = firebaseUser?.uid;
    if (!uid) {
      prefsHydratedUidRef.current = null;
      return;
    }
    if (prefsHydratedUidRef.current === uid) return;
    prefsHydratedUidRef.current = uid;

    let cancelled = false;
    void (async () => {
      try {
        const [prefs, cloudBookmarks] = await Promise.all([
          fetchBrowserPreferences(uid),
          fetchBrowserBookmarks(uid),
        ]);
        if (cancelled) return;

        if (prefs) {
          setTheme(prefs.theme);
          setSelectedEngine(prefs.defaultEngine);
          setAdBlockEnabled(prefs.adBlockEnabled);
          setSafeBrowsing(prefs.safeBrowsingEnabled);
          setSyncHistoryEnabled(prefs.syncHistoryEnabled);
          if (prefs.syncHistoryEnabled) {
            const cloudHistory = await fetchBrowserHistory(uid).catch(() => []);
            if (!cancelled && cloudHistory.length > 0) {
              setBrowsingHistory((prev) => {
                const existingUrls = new Set(prev.map((h) => h.url));
                const merged = [...prev];
                for (const item of cloudHistory) {
                  if (!existingUrls.has(item.url)) {
                    merged.push({
                      id: item.id,
                      url: item.url,
                      title: item.title,
                      visitedAt: item.visitedAt?.toMillis() || Date.now(),
                    });
                  }
                }
                return merged.slice(0, 120);
              });
            }
          }
        }

        if (cloudBookmarks.length > 0) {
          setBookmarks((prev) => {
            const byUrl = new Map<string, BrowserBookmarkItem>();
            for (const bm of prev) {
              byUrl.set(bm.url, bm);
            }
            for (const cbm of cloudBookmarks) {
              if (cbm.url === 'm2m://maps') continue;
              byUrl.set(cbm.url, {
                id: cbm.id,
                url: cbm.url,
                title: cbm.title,
                folder: cbm.folder || 'Saved Websites',
                faviconUrl: cbm.faviconUrl || getFaviconForUrl(cbm.url),
                pinned: cbm.pinned,
                createdAt: cbm.createdAt?.toMillis() || Date.now(),
              });
            }
            return Array.from(byUrl.values()).slice(0, 120);
          });
        }
      } catch {
        // Offline / rules fallback keeps local state functional
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [firebaseUser?.uid]);

  useEffect(() => {
    const uid = firebaseUser?.uid;
    if (!uid || prefsHydratedUidRef.current !== uid) return;
    const timer = window.setTimeout(() => {
      void saveBrowserPreferences({
        userId: uid,
        theme,
        defaultEngine: selectedEngine,
        adBlockEnabled,
        syncHistoryEnabled,
        safeBrowsingEnabled: safeBrowsing,
      }).catch(() => {});
    }, 600);
    return () => window.clearTimeout(timer);
  }, [firebaseUser?.uid, theme, selectedEngine, adBlockEnabled, syncHistoryEnabled, safeBrowsing]);

  useEffect(() => {
    return () => {
      blobUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const toggleFullscreen = async () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    try {
      if (next && rootContainerRef.current?.requestFullscreen) {
        await rootContainerRef.current.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback fixed-inset fullscreen works reliably inside iFrames even when native Fullscreen API is blocked
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        // Keep fixed-inset state synced only if user exited native fullscreen via Escape
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const updateWindowState = useCallback(
    (windowId: string, updater: (win: BrowserWindowState) => BrowserWindowState) => {
      setWindows((prev) => prev.map((w) => (w.id === windowId ? updater(w) : w)));
    },
    []
  );

  const updateTabInWindow = useCallback(
    (windowId: string, tabId: string, updater: (tab: BrowserTab) => BrowserTab) => {
      setWindows((prev) =>
        prev.map((w) => {
          if (w.id !== windowId) return w;
          return {
            ...w,
            tabs: w.tabs.map((t) => (t.id === tabId ? updater(t) : t)),
          };
        })
      );
    },
    []
  );

  const enqueueAndPlayMedia = useCallback(
    (
      item: Omit<IntegratedMediaItem, 'id' | 'addedAt'>,
      targetWindowId?: string,
      targetTabId?: string
    ) => {
      const newItem: IntegratedMediaItem = {
        ...item,
        id: makeUid('media'),
        addedAt: Date.now(),
      };
      setMediaQueue((prev) => {
        const filtered = prev.filter((m) => m.playableUrl !== newItem.playableUrl);
        return [newItem, ...filtered].slice(0, 40);
      });

      if (targetWindowId && targetTabId) {
        updateTabInWindow(targetWindowId, targetTabId, (t) => ({
          ...t,
          playerMediaId: newItem.id,
        }));
      } else if (targetWindowId) {
        setWindows((prev) =>
          prev.map((win) => {
            if (win.id !== targetWindowId) return win;
            const existingPlayerTab = win.tabs.find((t) => t.kind === 'player');
            if (existingPlayerTab) {
              return {
                ...win,
                activeTabId: existingPlayerTab.id,
                tabs: win.tabs.map((t) =>
                  t.id === existingPlayerTab.id ? { ...t, playerMediaId: newItem.id } : t
                ),
              };
            }
            const nextTab: BrowserTab = {
              ...createTab('player', '', 'Video Player', win.preferredEngine),
              playerMediaId: newItem.id,
            };
            return {
              ...win,
              tabs: [...win.tabs, nextTab],
              activeTabId: nextTab.id,
            };
          })
        );
      }
    },
    [updateTabInWindow]
  );

  const handleAddMediaUrl = useCallback(
    async (
      rawUrl: string,
      targetWindowId?: string,
      titleOverride?: string,
      targetTabId?: string
    ) => {
      const urlCandidate = looksLikeDomainOrUrl(rawUrl) || rawUrl.trim();
      if (!isSafeHttpUrl(urlCandidate)) return;
      let resolved = clientResolveMedia(urlCandidate);
      let resolvedTitle = titleOverride || '';

      if (
        !resolved &&
        !/\.(mp4|webm|ogg|mov|m4v|m3u8|mp3|wav|m4a|aac|flac)(\?.*)?$/i.test(urlCandidate)
      ) {
        try {
          const resp = await fetch(`/api/browser/inspect?url=${encodeURIComponent(urlCandidate)}`);
          if (resp.ok) {
            const inspected = (await resp.json()) as InspectedWebPage;
            if (!resolvedTitle && inspected.title) {
              resolvedTitle = inspected.title;
            }
            if (inspected.embedSuggestion) {
              resolved = inspected.embedSuggestion;
            } else if (inspected.detectedVideoUrls?.[0]) {
              const firstVid = inspected.detectedVideoUrls[0];
              resolved = clientResolveMedia(firstVid) || {
                platform: 'direct_video',
                embedUrl: firstVid,
                playableInHtmlVideo: true,
                label: 'Detected Page Video',
              };
            }
          }
        } catch {
          // Fall back to direct URL below
        }
      }

      if (resolved) {
        enqueueAndPlayMedia(
          {
            title:
              resolvedTitle ||
              (resolved.platform === 'direct_video' || resolved.platform === 'direct_audio'
                ? urlCandidate.split('/').pop()?.split('?')[0] || 'Media Stream'
                : resolved.label),
            sourceUrl: urlCandidate,
            playableUrl: resolved.embedUrl,
            kind:
              resolved.platform === 'direct_video'
                ? 'html_video'
                : resolved.platform === 'direct_audio'
                  ? 'html_audio'
                  : 'embed',
            platformLabel: resolved.label,
          },
          targetWindowId,
          targetTabId
        );
      } else {
        enqueueAndPlayMedia(
          {
            title: resolvedTitle || urlCandidate.split('/').pop()?.split('?')[0] || urlCandidate,
            sourceUrl: urlCandidate,
            playableUrl: urlCandidate,
            kind: 'html_video',
            platformLabel: 'Video URL',
          },
          targetWindowId,
          targetTabId
        );
      }
    },
    [enqueueAndPlayMedia]
  );

  const handleAddLocalMediaFiles = useCallback(
    (files: FileList, targetWindowId?: string, targetTabId?: string) => {
      const list = Array.from(files).slice(0, 10);
      let firstItemId: string | null = null;
      const addedItems: IntegratedMediaItem[] = list.map((file, idx) => {
        const blobUrl = URL.createObjectURL(file);
        blobUrlsRef.current.push(blobUrl);
        const isAudio = file.type.startsWith('audio/');
        const item: IntegratedMediaItem = {
          id: makeUid('local'),
          title: file.name,
          sourceUrl: file.name,
          playableUrl: blobUrl,
          kind: isAudio ? 'html_audio' : 'html_video',
          platformLabel: isAudio ? 'Local Audio File' : 'Local Video File',
          addedAt: Date.now() + idx,
        };
        if (idx === 0) firstItemId = item.id;
        return item;
      });
      if (addedItems.length === 0) return;
      setMediaQueue((prev) => [...addedItems.reverse(), ...prev].slice(0, 40));
      if (firstItemId && targetWindowId && targetTabId) {
        updateTabInWindow(targetWindowId, targetTabId, (t) => ({
          ...t,
          playerMediaId: firstItemId,
        }));
      }
    },
    [updateTabInWindow]
  );

  const inspectTabReaderData = useCallback(
    async (windowId: string, tabId: string, url: string) => {
      updateTabInWindow(windowId, tabId, (t) => ({ ...t, loading: true, error: null }));
      try {
        const resp = await fetch(`/api/browser/inspect?url=${encodeURIComponent(url)}`);
        const data = (await resp.json()) as InspectedWebPage & { error?: string };
        if (!resp.ok) {
          throw new Error(data.error || 'Unable to inspect webpage.');
        }
        updateTabInWindow(windowId, tabId, (t) => {
          if (t.url !== url) return t;
          return {
            ...t,
            loading: false,
            title: data.title || t.title,
            inspected: data,
            error: null,
          };
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to inspect website.';
        updateTabInWindow(windowId, tabId, (t) =>
          t.url === url ? { ...t, loading: false, error: msg } : t
        );
      }
    },
    [updateTabInWindow]
  );

  const loadYouTubeHomeOrSearch = useCallback(
    async (windowId: string, tabId: string, categoryId = 'home', queryText = '') => {
      updateTabInWindow(windowId, tabId, (t) => ({
        ...t,
        ytState: {
          ...t.ytState,
          category: queryText.trim() ? t.ytState.category : categoryId,
          searchDraft: queryText,
          loading: true,
          error: null,
          activeVideo: null,
        },
      }));
      try {
        if (queryText.trim()) {
          const resp = await fetch(`/api/youtube/search?q=${encodeURIComponent(queryText.trim())}`);
          const data = (await resp.json()) as { videos?: YouTubeFeedVideo[]; error?: string };
          if (!resp.ok) throw new Error(data.error || 'Unable to search YouTube.');
          updateTabInWindow(windowId, tabId, (t) => ({
            ...t,
            title: `YouTube: ${queryText.trim()}`,
            ytState: {
              ...t.ytState,
              loading: false,
              videos: data.videos || [],
            },
          }));
        } else {
          const resp = await fetch(`/api/youtube/home?category=${encodeURIComponent(categoryId)}`);
          const data = (await resp.json()) as { videos?: YouTubeFeedVideo[]; error?: string };
          if (!resp.ok) throw new Error(data.error || 'Unable to load YouTube feed.');
          updateTabInWindow(windowId, tabId, (t) => ({
            ...t,
            title: 'YouTube',
            ytState: {
              ...t.ytState,
              loading: false,
              category: categoryId,
              videos: data.videos || [],
            },
          }));
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load YouTube.';
        updateTabInWindow(windowId, tabId, (t) => ({
          ...t,
          ytState: {
            ...t.ytState,
            loading: false,
            error: msg,
          },
        }));
      }
    },
    [updateTabInWindow]
  );

  const openYouTubeVideoInBrowser = useCallback(
    async (windowId: string, tabId: string, videoUrlOrId: string) => {
      updateTabInWindow(windowId, tabId, (t) => ({
        ...t,
        ytState: {
          ...t.ytState,
          loading: true,
          error: null,
        },
      }));
      try {
        const resp = await fetch(
          `/api/youtube/metadata?videoId=${encodeURIComponent(videoUrlOrId)}`
        );
        const data = (await resp.json()) as YouTubeVideoDetailPayload & { error?: string };
        if (!resp.ok) throw new Error(data.error || 'Unable to load video.');
        updateTabInWindow(windowId, tabId, (t) => ({
          ...t,
          title: data.title ? `${data.title} - YouTube` : t.title,
          url: data.canonicalUrl || t.url,
          ytState: {
            ...t.ytState,
            loading: false,
            activeVideo: data,
            videos: data.relatedVideos?.length ? data.relatedVideos : t.ytState.videos,
          },
        }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to play video.';
        updateTabInWindow(windowId, tabId, (t) => ({
          ...t,
          ytState: {
            ...t.ytState,
            loading: false,
            error: msg,
          },
        }));
      }
    },
    [updateTabInWindow]
  );

  const runSearchInTab = useCallback(
    async (
      windowId: string,
      tabId: string,
      query: string,
      engineOverride?: SearchEngineId,
      aiModeOverride?: boolean,
      targetKind: 'search' | 'discover' = 'search',
      discoverTopic?: string,
      targetSubTab?: SearchCategoryTab
    ) => {
      const cleanQuery = query.trim();
      if (!cleanQuery) return;
      const targetWin = windows.find((w) => w.id === windowId);
      const engineToUse = engineOverride || targetWin?.preferredEngine || selectedEngine;
      const useAi = aiModeOverride ?? true;

      setAddressDrafts((prev) => ({ ...prev, [windowId]: cleanQuery }));

      updateTabInWindow(windowId, tabId, (t) => ({
        ...t,
        kind: targetKind,
        title: discoverTopic ? `${discoverTopic} · News` : `${cleanQuery} - ${engineToUse}`,
        url: '',
        searchQuery: cleanQuery,
        searchEngine: engineToUse,
        searchAiMode: useAi,
        searchTab: targetSubTab || (aiModeOverride ? 'ai' : t.searchTab || 'all'),
        discoverTopic: discoverTopic || t.discoverTopic,
        loading: true,
        error: null,
        playerMediaId: null,
        ytState: { ...t.ytState, activeVideo: null },
      }));

      try {
        const resp = await fetch(
          `/api/browser/search?q=${encodeURIComponent(cleanQuery)}&engine=${encodeURIComponent(
            engineToUse
          )}&ai=${useAi ? '1' : '0'}`
        );
        const data = (await resp.json()) as SearchResponsePayload & { error?: string };
        if (!resp.ok) {
          throw new Error(data.error || 'Web search failed.');
        }

        updateTabInWindow(windowId, tabId, (t) => ({
          ...t,
          loading: false,
          searchData: data,
          error: null,
        }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to complete web search.';
        updateTabInWindow(windowId, tabId, (t) => ({
          ...t,
          loading: false,
          error: msg,
        }));
      }
    },
    [windows, selectedEngine, updateTabInWindow]
  );

  const navigateTabToUrl = useCallback(
    async (
      windowId: string,
      tabId: string,
      rawInput: string,
      options?: {
        pushHistory?: boolean;
        targetHistoryIndex?: number;
        engineOverride?: SearchEngineId;
        aiModeOverride?: boolean;
        forceWebProxy?: boolean;
      }
    ) => {
      let trimmed = rawInput.trim();
      if (!trimmed) return;
      const proxyPathIdx = trimmed.indexOf('/api/browser/p?');
      if (proxyPathIdx !== -1) {
        try {
          const parsedProxy = new URL(trimmed.slice(proxyPathIdx), 'https://proxy.local');
          const innerTarget =
            parsedProxy.searchParams.get('u') ||
            parsedProxy.searchParams.get('__m2m_u') ||
            '';
          if (innerTarget.trim()) {
            trimmed = innerTarget.trim();
          }
        } catch {
          // Keep original trimmed input
        }
      }
      setOmniboxFocusedWinId(null);
      setHomeFocusedTabId(null);

      // Reject dangerous non-http protocols explicitly
      if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
        updateTabInWindow(windowId, tabId, (t) => ({
          ...t,
          error: 'Only valid http://, https://, and search terms are supported.',
        }));
        return;
      }

      const directUrl = looksLikeDomainOrUrl(trimmed);
      if (!directUrl) {
        await runSearchInTab(
          windowId,
          tabId,
          trimmed,
          options?.engineOverride,
          options?.aiModeOverride
        );
        return;
      }

      // Route Google Search / retry / sorry URLs through M2M live web search to avoid anti-bot JS challenges
      if (!options?.forceWebProxy) {
        const googleSearchQuery = extractGoogleSearchUrlQuery(directUrl);
        if (googleSearchQuery) {
          await runSearchInTab(
            windowId,
            tabId,
            googleSearchQuery,
            'google',
            options?.aiModeOverride ?? false
          );
          return;
        }
      }

      // Detect YouTube domain navigation & render interactive playable YouTube Browser Mode inside app
      if (!options?.forceWebProxy) {
        try {
          const parsedYt = new URL(directUrl);
          const ytHost = parsedYt.hostname.toLowerCase().replace(/^www\./, '');
          if (
            ytHost === 'youtube.com' ||
            ytHost === 'm.youtube.com' ||
            ytHost === 'music.youtube.com' ||
            ytHost === 'youtu.be'
          ) {
            setAddressDrafts((prev) => ({ ...prev, [windowId]: directUrl }));
            const resolvedYtEmbed = clientResolveMedia(directUrl);
            const qParam = parsedYt.searchParams.get('search_query') || '';
            const ytTitle = qParam ? `YouTube: ${qParam}` : 'YouTube';
            const targetWinYt = windows.find((w) => w.id === windowId);
            const isIncognitoYt = Boolean(targetWinYt?.isIncognito);

            updateTabInWindow(windowId, tabId, (t) => {
              const nextStack =
                options?.pushHistory === false
                  ? t.historyStack
                  : [...t.historyStack.slice(0, t.historyIndex + 1), directUrl];
              const nextIdx =
                typeof options?.targetHistoryIndex === 'number'
                  ? options.targetHistoryIndex
                  : nextStack.length - 1;
              return {
                ...t,
                kind: 'youtube',
                url: directUrl,
                title: ytTitle,
                faviconUrl: getFaviconForUrl(directUrl),
                historyStack: nextStack,
                historyIndex: nextIdx,
                loading: false,
                error: null,
                playerMediaId: null,
              };
            });

            if (!isIncognitoYt) {
              setBrowsingHistory((prev) => {
                const nextEntry: BrowserHistoryEntry = {
                  id: makeUid('hist'),
                  url: directUrl,
                  title: ytTitle,
                  visitedAt: Date.now(),
                };
                const deduped = prev.filter(
                  (item) => !(item.url === nextEntry.url && Date.now() - item.visitedAt < 60_000)
                );
                return [nextEntry, ...deduped].slice(0, 120);
              });
              if (syncHistoryEnabled && firebaseUser?.uid) {
                void recordBrowserHistoryEntry({
                  userId: firebaseUser.uid,
                  title: ytTitle,
                  url: directUrl,
                  engine: selectedEngine,
                }).catch(() => {});
              }
            }

            if (resolvedYtEmbed?.platform === 'youtube') {
              await openYouTubeVideoInBrowser(windowId, tabId, directUrl);
            } else if (qParam) {
              await loadYouTubeHomeOrSearch(windowId, tabId, 'home', qParam);
            } else {
              await loadYouTubeHomeOrSearch(windowId, tabId, 'home', '');
            }
            return;
          }
        } catch {
          // continue standard navigation
        }
      }

      const targetWin = windows.find((w) => w.id === windowId);
      const isIncognito = Boolean(targetWin?.isIncognito);
      const existingTab = targetWin?.tabs.find((t) => t.id === tabId);
      const currentMode: WebViewMode = textModeOnly ? 'reader' : existingTab?.viewMode || 'proxy';

      setAddressDrafts((prev) => ({ ...prev, [windowId]: directUrl }));

      let safeHost = directUrl;
      try {
        safeHost = new URL(directUrl).hostname.replace(/^www\./, '');
      } catch {
        // keep directUrl
      }

      updateTabInWindow(windowId, tabId, (t) => {
        const nextStack =
          options?.pushHistory === false
            ? t.historyStack
            : [...t.historyStack.slice(0, t.historyIndex + 1), directUrl];
        const nextIdx =
          typeof options?.targetHistoryIndex === 'number'
            ? options.targetHistoryIndex
            : nextStack.length - 1;
        return {
          ...t,
          kind: 'web',
          url: directUrl,
          title: safeHost,
          faviconUrl: getFaviconForUrl(directUrl),
          viewMode: currentMode,
          historyStack: nextStack,
          historyIndex: nextIdx,
          loading: true,
          error: null,
          playerMediaId: null,
          ytState: { ...t.ytState, activeVideo: null },
        };
      });

      try {
        await ensureProxySession(isIncognito);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to start browser session.';
        updateTabInWindow(windowId, tabId, (t) => ({
          ...t,
          loading: false,
          error: msg,
        }));
        return;
      }

      updateTabInWindow(windowId, tabId, (t) =>
        t.url === directUrl ? { ...t, reloadNonce: t.reloadNonce + 1 } : t
      );

      if (!isIncognito) {
        setBrowsingHistory((prev) => {
          const nextEntry: BrowserHistoryEntry = {
            id: makeUid('hist'),
            url: directUrl,
            title: safeHost,
            visitedAt: Date.now(),
          };
          const deduped = prev.filter(
            (item) => !(item.url === nextEntry.url && Date.now() - item.visitedAt < 60_000)
          );
          return [nextEntry, ...deduped].slice(0, 120);
        });
        if (syncHistoryEnabled && firebaseUser?.uid) {
          void recordBrowserHistoryEntry({
            userId: firebaseUser.uid,
            title: safeHost,
            url: directUrl,
            engine: selectedEngine,
          }).catch(() => {});
        }
      }

      if (currentMode === 'reader') {
        await inspectTabReaderData(windowId, tabId, directUrl);
      }
    },
    [
      windows,
      textModeOnly,
      syncHistoryEnabled,
      firebaseUser?.uid,
      selectedEngine,
      updateTabInWindow,
      runSearchInTab,
      openYouTubeVideoInBrowser,
      loadYouTubeHomeOrSearch,
      ensureProxySession,
      inspectTabReaderData,
    ]
  );

  const handleOpenNewTab = useCallback(
    (windowId: string, kind: TabKind = 'newtab', initialUrl?: string) => {
      const targetWin = windows.find((w) => w.id === windowId);
      const winEngine = targetWin?.preferredEngine || selectedEngine;
      const tab = createTab(kind, initialUrl || '', undefined, winEngine);
      setWindows((prev) =>
        prev.map((w) =>
          w.id === windowId
            ? { ...w, tabs: [...w.tabs, tab], activeTabId: tab.id }
            : w
        )
      );
      setFocusedWindowId(windowId);
      setAddressDrafts((prev) => ({ ...prev, [windowId]: initialUrl || '' }));
      setTabGridOpen(false);
      setMenuDrawerOpen(false);

      if (initialUrl) {
        setTimeout(() => {
          void navigateTabToUrl(windowId, tab.id, initialUrl);
        }, 0);
      } else if (kind === 'discover') {
        setTimeout(() => {
          void runSearchInTab(
            windowId,
            tab.id,
            DISCOVER_TOPICS[0].query,
            winEngine,
            false,
            'discover',
            'For You'
          );
        }, 0);
      }
    },
    [windows, selectedEngine, navigateTabToUrl, runSearchInTab]
  );

  // Sync URL, title, downloads, session recovery, and window.open events from proxied pages inside the sandboxed iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        __m2mBrowser?: boolean;
        type?:
          | 'loaded'
          | 'nav'
          | 'title'
          | 'open_tab'
          | 'session_refreshed'
          | 'session_expired'
          | 'download_file';
        url?: string;
        title?: string;
        filename?: string;
        mimeType?: string;
        sessionId?: string;
        sig?: string;
      } | null;
      if (!data || data.__m2mBrowser !== true) return;

      let matchedTabId = '';
      for (const [tId, el] of Object.entries(iframeRefs.current)) {
        if (el && el.contentWindow === event.source) {
          matchedTabId = tId;
          break;
        }
      }
      if (!matchedTabId) return;

      const ownerWin = windows.find((w) => w.tabs.some((t) => t.id === matchedTabId));
      if (!ownerWin) return;

      if (
        data.type === 'session_refreshed' &&
        typeof data.sessionId === 'string' &&
        typeof data.sig === 'string'
      ) {
        const nextInfo: ProxySessionInfo = {
          sessionId: data.sessionId,
          sig: data.sig,
          isIncognito: ownerWin.isIncognito,
          uaMode,
        };
        if (ownerWin.isIncognito) {
          setIncognitoProxySession(nextInfo);
        } else {
          setRegularProxySession(nextInfo);
        }
        return;
      }

      if (data.type === 'session_expired') {
        void (async () => {
          try {
            await ensureProxySession(ownerWin.isIncognito, true);
            updateTabInWindow(ownerWin.id, matchedTabId, (t) => ({
              ...t,
              reloadNonce: t.reloadNonce + 1,
              loading: true,
              error: null,
            }));
          } catch {
            // ignore
          }
        })();
        return;
      }

      const safeTitle =
        typeof data.title === 'string' && data.title.trim()
          ? data.title.trim().slice(0, 80)
          : '';
      const nextUrl =
        typeof data.url === 'string' && isSafeHttpUrl(data.url) ? data.url : '';

      if (data.type === 'download_file' && nextUrl) {
        const activeSess = ownerWin.isIncognito ? incognitoProxySession : regularProxySession;
        const fname =
          typeof data.filename === 'string' && data.filename.trim()
            ? data.filename.trim().slice(0, 120)
            : nextUrl.split('/').pop()?.split('?')[0] || 'download';
        const dlHref = `/api/browser/download?${
          activeSess
            ? `ctx=${encodeURIComponent(activeSess.sessionId)}&sig=${encodeURIComponent(activeSess.sig)}&`
            : ''
        }u=${encodeURIComponent(nextUrl)}&filename=${encodeURIComponent(fname)}`;
        let host = 'web';
        try {
          host = new URL(nextUrl).hostname;
        } catch {
          // ignore
        }
        setDownloadsList((prev) => [
          {
            id: makeUid('dl'),
            url: nextUrl,
            filename: fname,
            downloadUrl: dlHref,
            mimeType: typeof data.mimeType === 'string' ? data.mimeType : 'file',
            host,
            startedAt: Date.now(),
            status: 'downloaded',
          },
          ...prev.filter((d) => d.url !== nextUrl).slice(0, 59),
        ]);
        try {
          const a = document.createElement('a');
          a.href = dlHref;
          a.download = fname;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        } catch {
          // fallback available in Downloads Drawer
        }
        return;
      }

      if (data.type === 'open_tab' && nextUrl) {
        handleOpenNewTab(ownerWin.id, 'web', nextUrl);
        return;
      }

      if (data.type === 'title' && safeTitle) {
        updateTabInWindow(ownerWin.id, matchedTabId, (t) => ({
          ...t,
          title: safeTitle,
        }));
        return;
      }

      if ((data.type === 'loaded' || data.type === 'nav') && nextUrl) {
        updateTabInWindow(ownerWin.id, matchedTabId, (t) => {
          const urlChanged = t.url !== nextUrl;
          const nextStack = urlChanged
            ? [...t.historyStack.slice(0, t.historyIndex + 1), nextUrl]
            : t.historyStack;
          const nextIdx = urlChanged ? nextStack.length - 1 : t.historyIndex;
          return {
            ...t,
            loading: false,
            url: nextUrl,
            title: safeTitle || t.title,
            historyStack: nextStack,
            historyIndex: nextIdx,
          };
        });

        if (ownerWin.activeTabId === matchedTabId) {
          setAddressDrafts((prev) => ({ ...prev, [ownerWin.id]: nextUrl }));
        }

        if (!ownerWin.isIncognito && data.type === 'nav') {
          setBrowsingHistory((prev) => {
            const entry: BrowserHistoryEntry = {
              id: makeUid('hist'),
              url: nextUrl,
              title: safeTitle || nextUrl,
              visitedAt: Date.now(),
            };
            const deduped = prev.filter(
              (item) => !(item.url === entry.url && Date.now() - item.visitedAt < 60_000)
            );
            return [entry, ...deduped].slice(0, 120);
          });
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [
    windows,
    uaMode,
    regularProxySession,
    incognitoProxySession,
    ensureProxySession,
    updateTabInWindow,
    handleOpenNewTab,
  ]);

  const handleCloseTab = (windowId: string, tabId: string) => {
    delete iframeRefs.current[tabId];
    for (const k of Object.keys(iframeSrcCacheRef.current)) {
      if (k.startsWith(`${tabId}:`)) delete iframeSrcCacheRef.current[k];
    }
    const targetWin = windows.find((w) => w.id === windowId);
    const closingTab = targetWin?.tabs.find((t) => t.id === tabId);
    if (targetWin && !targetWin.isIncognito && closingTab && closingTab.url) {
      setClosedTabs((prev) =>
        [
          {
            id: closingTab.id,
            title: closingTab.title || closingTab.url,
            url: closingTab.url,
            closedAt: new Date().toISOString(),
          },
          ...prev.filter((c) => c.url !== closingTab.url),
        ].slice(0, 20)
      );
    }
    setWindows((prev) =>
      prev.map((w) => {
        if (w.id !== windowId) return w;
        if (w.tabs.length <= 1) {
          const fresh = createTab(
            'newtab',
            '',
            w.isIncognito ? 'Incognito Tab' : 'New Tab',
            w.preferredEngine
          );
          return { ...w, tabs: [fresh], activeTabId: fresh.id };
        }
        const idx = w.tabs.findIndex((t) => t.id === tabId);
        const remaining = w.tabs.filter((t) => t.id !== tabId);
        const nextActive =
          w.activeTabId === tabId
            ? remaining[Math.max(0, idx - 1)]?.id || remaining[0].id
            : w.activeTabId;
        return {
          ...w,
          tabs: remaining.map((t) =>
            t.id === nextActive ? { ...t, suspended: false, lastActiveAt: Date.now() } : t
          ),
          activeTabId: nextActive,
        };
      })
    );
  };

  const handleCreateWindow = (isIncognito: boolean) => {
    const countOfType = windows.filter((w) => w.isIncognito === isIncognito).length + 1;
    const nextWin = createWindow(isIncognito, countOfType, selectedEngine);
    setWindows((prev) => [...prev, nextWin]);
    setPrimaryWindowId(nextWin.id);
    setFocusedWindowId(nextWin.id);
    setAddressDrafts((prev) => ({ ...prev, [nextWin.id]: '' }));
    setTabGridFilter(isIncognito ? 'incognito' : 'regular');
    setTabGridOpen(false);
    setMenuDrawerOpen(false);
    void ensureProxySession(isIncognito).catch(() => {});
  };

  const handleToggleSplitView = (sourceWindowId: string) => {
    if (splitWindowId) {
      setSplitWindowId(null);
      return;
    }
    const existingOther = windows.find((w) => w.id !== sourceWindowId);
    if (existingOther) {
      setPrimaryWindowId(sourceWindowId);
      setSplitWindowId(existingOther.id);
      setFocusedWindowId(sourceWindowId);
      return;
    }
    const sourceWin = windows.find((w) => w.id === sourceWindowId);
    const countOfRegular = windows.filter((w) => !w.isIncognito).length + 1;
    const nextWin = createWindow(
      false,
      countOfRegular,
      sourceWin?.preferredEngine || selectedEngine
    );
    setWindows((prev) => [...prev, nextWin]);
    setPrimaryWindowId(sourceWindowId);
    setSplitWindowId(nextWin.id);
    setFocusedWindowId(sourceWindowId);
    setAddressDrafts((prev) => ({ ...prev, [nextWin.id]: '' }));
  };

  const wipeIncognitoProxySession = useCallback(() => {
    if (incognitoProxySession) {
      const { sessionId, sig } = incognitoProxySession;
      setIncognitoProxySession(null);
      void fetch(
        `/api/browser/session?ctx=${encodeURIComponent(sessionId)}&sig=${encodeURIComponent(sig)}`,
        { method: 'DELETE' }
      ).catch(() => {});
    }
  }, [incognitoProxySession]);

  const handleCloseWindow = (windowId: string) => {
    setWindows((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((w) => w.id !== windowId);
      if (splitWindowId === windowId) setSplitWindowId(null);
      if (primaryWindowId === windowId && next[0]) {
        setPrimaryWindowId(next[0].id);
      }
      if (focusedWindowId === windowId && next[0]) {
        setFocusedWindowId(next[0].id);
      }
      if (!next.some((w) => w.isIncognito)) {
        wipeIncognitoProxySession();
      }
      return next;
    });
  };

  const handleCloseAllIncognito = () => {
    wipeIncognitoProxySession();
    setWindows((prev) => {
      const regular = prev.filter((w) => !w.isIncognito);
      if (regular.length === 0) {
        const fresh = createWindow(false, 1, selectedEngine);
        setPrimaryWindowId(fresh.id);
        setFocusedWindowId(fresh.id);
        setSplitWindowId(null);
        return [fresh];
      }
      if (splitWindowId && prev.find((w) => w.id === splitWindowId)?.isIncognito) {
        setSplitWindowId(null);
      }
      if (!regular.some((w) => w.id === resolvedPrimaryWindowId)) {
        setPrimaryWindowId(regular[0].id);
      }
      if (!regular.some((w) => w.id === resolvedFocusedWindowId)) {
        setFocusedWindowId(regular[0].id);
      }
      return regular;
    });
    setTabGridFilter('regular');
  };

  const reloadWebTabWithValidSession = useCallback(
    async (win: BrowserWindowState, tab: BrowserTab) => {
      updateTabInWindow(win.id, tab.id, (t) => ({
        ...t,
        loading: tab.viewMode === 'proxy' || tab.viewMode === 'live',
        error: null,
      }));
      try {
        await ensureProxySession(win.isIncognito);
      } catch {
        // ignore; iframe GET also auto-recovers
      }
      updateTabInWindow(win.id, tab.id, (t) => ({
        ...t,
        reloadNonce: t.reloadNonce + 1,
        loading: t.viewMode === 'proxy' || t.viewMode === 'live',
      }));
      if (tab.viewMode === 'reader') {
        void inspectTabReaderData(win.id, tab.id, tab.url);
      }
    },
    [ensureProxySession, inspectTabReaderData, updateTabInWindow]
  );

  const handleToggleUaMode = async (windowId: string, nextUa: 'mobile' | 'desktop') => {
    setUaMode(nextUa);
    const targetWin = windows.find((w) => w.id === windowId);
    updateWindowState(windowId, (w) => ({
      ...w,
      viewportMode: nextUa === 'mobile' ? 'mobile' : 'desktop',
    }));
    const targets = [regularProxySession, incognitoProxySession].filter(
      (s): s is ProxySessionInfo => Boolean(s)
    );
    let needsRefresh = targets.length === 0;
    await Promise.all(
      targets.map(async (s) => {
        try {
          const resp = await fetch('/api/browser/session', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: s.sessionId, sig: s.sig, uaMode: nextUa }),
          });
          if (!resp.ok) needsRefresh = true;
        } catch {
          needsRefresh = true;
        }
      })
    );
    if (needsRefresh && targetWin) {
      await ensureProxySession(targetWin.isIncognito, true).catch(() => {});
    }
    setWindows((prev) =>
      prev.map((w) =>
        w.id !== windowId
          ? w
          : {
              ...w,
              tabs: w.tabs.map((t) =>
                t.id === w.activeTabId && t.kind === 'web'
                  ? { ...t, reloadNonce: t.reloadNonce + 1, loading: true }
                  : t
              ),
            }
      )
    );
  };

  const handleToggleSafeBrowsing = async () => {
    const nextSafe = !safeBrowsing;
    setSafeBrowsing(nextSafe);
    const targets = [regularProxySession, incognitoProxySession].filter(
      (s): s is ProxySessionInfo => Boolean(s)
    );
    await Promise.all(
      targets.map((s) =>
        fetch('/api/browser/session', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: s.sessionId,
            sig: s.sig,
            uaMode: s.uaMode,
            safeMode: nextSafe,
          }),
        }).catch(() => {})
      )
    );
  };

  const triggerUniversalDownload = useCallback(
    (rawUrl: string, isIncognito = false, filenameOverride?: string) => {
      const normalized = looksLikeDomainOrUrl(rawUrl) || rawUrl.trim();
      if (!isSafeHttpUrl(normalized)) return;
      const activeSess = isIncognito ? incognitoProxySession : regularProxySession;
      let fallbackName = 'm2m_download';
      let host = 'web';
      try {
        const parsed = new URL(normalized);
        host = parsed.hostname;
        fallbackName =
          decodeURIComponent(parsed.pathname.split('/').pop()?.split('?')[0] || '') ||
          `${parsed.hostname.replace(/\./g, '_')}.html`;
      } catch {
        // ignore
      }
      const fname = (filenameOverride || fallbackName).slice(0, 120);
      const dlHref = `/api/browser/download?${
        activeSess
          ? `ctx=${encodeURIComponent(activeSess.sessionId)}&sig=${encodeURIComponent(activeSess.sig)}&`
          : ''
      }u=${encodeURIComponent(normalized)}&filename=${encodeURIComponent(fname)}`;
      setDownloadsList((prev) => [
        {
          id: makeUid('dl'),
          url: normalized,
          filename: fname,
          downloadUrl: dlHref,
          mimeType: 'download',
          host,
          startedAt: Date.now(),
          status: 'downloaded',
        },
        ...prev.filter((d) => d.url !== normalized).slice(0, 59),
      ]);
      try {
        const a = document.createElement('a');
        a.href = dlHref;
        a.download = fname;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch {
        // user can click directly inside drawer
      }
    },
    [incognitoProxySession, regularProxySession]
  );

  const loadSiteDataForSession = useCallback(
    async (isIncognito: boolean) => {
      setSiteDataTargetIncognito(isIncognito);
      setSiteDataLoading(true);
      setSiteDataError(null);
      try {
        const sess = await ensureProxySession(isIncognito);
        const resp = await fetch(
          `/api/browser/session/data?ctx=${encodeURIComponent(sess.sessionId)}&sig=${encodeURIComponent(sess.sig)}`
        );
        const data = (await resp.json()) as SessionDataPayload & { error?: string };
        if (!resp.ok) {
          throw new Error(data.error || 'Unable to inspect site data.');
        }
        setSiteDataPayload(data);
        if (typeof data.blockedTrackerCount === 'number') {
          setBlockedTrackerCount(data.blockedTrackerCount);
        }
      } catch (err) {
        setSiteDataError(err instanceof Error ? err.message : 'Unable to load cookies and site data.');
      } finally {
        setSiteDataLoading(false);
      }
    },
    [ensureProxySession]
  );

  const clearSiteDataEntry = async (params: {
    domain?: string;
    origin?: string;
    clearCookies?: boolean;
    clearStorage?: boolean;
  }) => {
    const sess = siteDataTargetIncognito ? incognitoProxySession : regularProxySession;
    if (!sess) return;
    setSiteDataLoading(true);
    try {
      const qs = new URLSearchParams({
        ctx: sess.sessionId,
        sig: sess.sig,
        cookies: params.clearCookies === false ? '0' : '1',
        storage: params.clearStorage === false ? '0' : '1',
      });
      if (params.domain) qs.set('domain', params.domain);
      if (params.origin) qs.set('origin', params.origin);
      await fetch(`/api/browser/session/data?${qs.toString()}`, { method: 'DELETE' });
      await loadSiteDataForSession(siteDataTargetIncognito);
    } finally {
      setSiteDataLoading(false);
    }
  };

  const handleSaveBookmarkWithFolder = useCallback(
    (entry: { url: string; title: string; folder?: string; pinned?: boolean }) => {
      const cleanUrl = entry.url.trim();
      if (!isSafeHttpUrl(cleanUrl)) return;
      const folder = entry.folder?.trim() || 'Saved Websites';
      const title = entry.title.trim() || cleanUrl;
      const faviconUrl = getFaviconForUrl(cleanUrl);
      const id = makeUid('bm');
      setBookmarks((prev) => [
        {
          id,
          url: cleanUrl,
          title,
          folder,
          faviconUrl,
          pinned: entry.pinned,
          createdAt: Date.now(),
        },
        ...prev.filter((b) => b.url !== cleanUrl),
      ]);
      if (firebaseUser?.uid) {
        void saveBrowserBookmark({
          userId: firebaseUser.uid,
          title,
          url: cleanUrl,
          folder,
          faviconUrl,
          pinned: entry.pinned,
        }).catch(() => {});
      }
    },
    [firebaseUser?.uid]
  );

  const handleDeleteBookmarkById = useCallback(
    (bookmarkId: string) => {
      setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
      if (firebaseUser?.uid) {
        void deleteBrowserBookmark(firebaseUser.uid, bookmarkId).catch(() => {});
      }
    },
    [firebaseUser?.uid]
  );

  const toggleBookmark = (url: string, title: string) => {
    if (!isSafeHttpUrl(url)) return;
    const existing = bookmarks.find((b) => b.url === url);
    if (existing) {
      handleDeleteBookmarkById(existing.id);
    } else {
      handleSaveBookmarkWithFolder({ url, title: title || url, folder: 'Saved Websites' });
    }
  };

  const handleSwapSplitWindows = () => {
    if (!primaryWin || !splitWin) return;
    setPrimaryWindowId(splitWin.id);
    setSplitWindowId(primaryWin.id);
  };

  const handleApplySplitPreset = (preset: 'browser_video') => {
    const leftWin = primaryWin || windows[0];
    if (!leftWin) return;
    let rightWin = windows.find((w) => w.id !== leftWin.id) || null;
    if (!rightWin) {
      const nextWin = createWindow(
        false,
        windows.filter((w) => !w.isIncognito).length + 1,
        leftWin.preferredEngine
      );
      setWindows((prev) => [...prev, nextWin]);
      rightWin = nextWin;
    }

    setPrimaryWindowId(leftWin.id);
    setSplitWindowId(rightWin.id);
    setFocusedWindowId(leftWin.id);

    if (preset === 'browser_video') {
      const playerTab = createTab('player', '', 'Video Player', rightWin.preferredEngine);
      setWindows((prev) =>
        prev.map((w) =>
          w.id === rightWin.id
            ? { ...w, tabs: [...w.tabs, playerTab], activeTabId: playerTab.id }
            : w
        )
      );
    }
  };

  const handleVoiceSearch = (onTranscript: (text: string) => void) => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;
    if (!SpeechRec) return;
    try {
      const rec = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
      };
      rec.lang = voiceLang;
      rec.interimResults = false;
      setListeningMic(true);
      rec.onresult = (ev) => {
        const spoken = ev.results?.[0]?.[0]?.transcript?.trim() || '';
        if (spoken) onTranscript(spoken);
      };
      rec.onend = () => setListeningMic(false);
      rec.onerror = () => setListeningMic(false);
      rec.start();
    } catch {
      setListeningMic(false);
    }
  };

  // Debounced live Search Suggestions for active Omnibox / NewTab Search
  useEffect(() => {
    const activeOmniboxQuery = omniboxFocusedWinId ? (addressDrafts[omniboxFocusedWinId] || '').trim() : '';
    const activeHomeQuery = homeFocusedTabId ? (homeSearchDrafts[homeFocusedTabId] || '').trim() : '';
    const q = activeOmniboxQuery || activeHomeQuery;
    if (!q || q.length < 2 || /^https?:\/\//i.test(q) || /^m2m:\/\//i.test(q)) {
      if (omniboxSuggestions.length > 0) setOmniboxSuggestions([]);
      if (homeSuggestions.length > 0) setHomeSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const resp = await fetch(`/api/browser/suggestions?q=${encodeURIComponent(q)}`);
          if (!resp.ok || cancelled) return;
          const data = (await resp.json()) as { suggestions?: string[] };
          if (cancelled) return;
          const items = Array.isArray(data.suggestions) ? data.suggestions.slice(0, 6) : [];
          if (activeOmniboxQuery) setOmniboxSuggestions(items);
          if (activeHomeQuery) setHomeSuggestions(items);
        } catch {
          // ignore network errors on live suggestions
        }
      })();
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    omniboxFocusedWinId,
    homeFocusedTabId,
    addressDrafts,
    homeSearchDrafts,
    omniboxSuggestions.length,
    homeSuggestions.length,
  ]);

  const primaryWin =
    windows.find((w) => w.id === resolvedPrimaryWindowId) || windows[0];
  const splitWin =
    splitWindowId && splitWindowId !== primaryWin?.id
      ? windows.find((w) => w.id === splitWindowId) || null
      : null;
  const focusedWin =
    windows.find((w) => w.id === resolvedFocusedWindowId) || primaryWin;

  const focusedActiveTab =
    focusedWin?.tabs.find((t) => t.id === focusedWin.activeTabId) || focusedWin?.tabs[0];
  const focusedActiveUrl = focusedActiveTab?.url || '';

  // Auto-suspend background tabs when enabled
  useEffect(() => {
    if (autoSuspendMinutes <= 0) return;
    const interval = window.setInterval(() => {
      const cutoff = Date.now() - autoSuspendMinutes * 60_000;
      setWindows((prev) =>
        prev.map((w) => ({
          ...w,
          tabs: w.tabs.map((t) => {
            if (t.id === w.activeTabId || tabHasActivePlayback(t) || t.suspended) return t;
            if ((t.lastActiveAt || Date.now()) < cutoff && t.kind === 'web') {
              return { ...t, suspended: true };
            }
            return t;
          }),
        }))
      );
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [autoSuspendMinutes]);

  // Safety check for active URL
  useEffect(() => {
    if (!focusedActiveUrl || !/^https?:\/\//i.test(focusedActiveUrl)) {
      setUrlSafetyInfo(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/browser/safety-check?url=${encodeURIComponent(focusedActiveUrl)}`
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) {
          const level =
            data.riskLevel === 'warning'
              ? 'unsafe'
              : data.riskLevel === 'caution'
                ? 'caution'
                : 'safe';
          setUrlSafetyInfo({
            status: level,
            warnings: Array.isArray(data.warnings) ? data.warnings : [],
            protocol: data.protocol || 'https:',
          });
        }
      } catch {
        // ignore background safety errors
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [focusedActiveUrl]);

  // Generate QR code when QR modal opens
  useEffect(() => {
    if (!qrModalOpen) return;
    const targetUrl = focusedActiveUrl || 'https://m2mai.online';
    void QRCode.toDataURL(targetUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [qrModalOpen, focusedActiveUrl]);

  // Browser Keyboard Shortcuts (New Tab, Close Tab, Reopen Closed Tab, Find on Page, Split Toggle, History Back/Fwd, Incognito)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!focusedWin) return;
      const activeTab =
        focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) || focusedWin.tabs[0];
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 't' && !e.shiftKey) {
          e.preventDefault();
          handleOpenNewTab(focusedWin.id, 'newtab');
          return;
        }
        if (key === 't' && e.shiftKey && closedTabs.length > 0) {
          e.preventDefault();
          const latest = closedTabs[0];
          setClosedTabs((prev) => prev.slice(1));
          handleOpenNewTab(focusedWin.id, 'web', latest.url);
          return;
        }
        if (key === 'f' && !e.shiftKey) {
          e.preventDefault();
          setFindOpen((prev) => !prev);
          return;
        }
        if (key === 'w' && !e.shiftKey && activeTab) {
          e.preventDefault();
          handleCloseTab(focusedWin.id, activeTab.id);
          return;
        }
        if (key === 'n' && e.shiftKey) {
          e.preventDefault();
          handleCreateWindow(true);
          return;
        }
        if (key === '\\') {
          e.preventDefault();
          handleToggleSplitView(focusedWin.id);
          return;
        }
      }
      if (e.altKey && activeTab) {
        if (e.key === 'ArrowLeft' && activeTab.historyIndex > 0) {
          e.preventDefault();
          const prevIdx = activeTab.historyIndex - 1;
          const prevUrl = activeTab.historyStack[prevIdx];
          if (prevUrl) {
            void navigateTabToUrl(focusedWin.id, activeTab.id, prevUrl, {
              pushHistory: false,
              targetHistoryIndex: prevIdx,
            });
          }
          return;
        }
        if (e.key === 'ArrowRight' && activeTab.historyIndex < activeTab.historyStack.length - 1) {
          e.preventDefault();
          const nextIdx = activeTab.historyIndex + 1;
          const nextUrl = activeTab.historyStack[nextIdx];
          if (nextUrl) {
            void navigateTabToUrl(focusedWin.id, activeTab.id, nextUrl, {
              pushHistory: false,
              targetHistoryIndex: nextIdx,
            });
          }
          return;
        }
      }
      if (e.key === 'F11') {
        e.preventDefault();
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Theme tokens (no inline CSS)
  const isLightTheme = theme === 'light';
  const getWindowChromeClasses = (win: BrowserWindowState) => ({
    chromeTopBg: win.isIncognito
      ? 'bg-slate-950 text-slate-100 border-slate-800'
      : theme === 'cosmic'
        ? 'bg-[#20103a] text-slate-100 border-[#392163]'
        : theme === 'midnight'
          ? 'bg-slate-950 text-slate-100 border-slate-800'
          : 'bg-slate-200 text-slate-900 border-slate-300',
    chromeBarBg: win.isIncognito
      ? 'bg-slate-900 text-slate-100 border-slate-800'
      : theme === 'cosmic'
        ? 'bg-[#2c1750] text-slate-100 border-[#3d236b]'
        : theme === 'midnight'
          ? 'bg-slate-900 text-slate-100 border-slate-800'
          : 'bg-white text-slate-900 border-slate-200',
    omniboxBg: win.isIncognito
      ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500'
      : theme === 'cosmic'
        ? 'bg-[#180a2e] border-[#4b2d83] text-white placeholder:text-violet-300/60'
        : theme === 'midnight'
          ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500'
          : 'bg-slate-100 border-slate-300 text-slate-900 placeholder:text-slate-500',
  });
  const chromeTopBg = focusedWin
    ? getWindowChromeClasses(focusedWin).chromeTopBg
    : 'bg-slate-950 text-slate-100 border-slate-800';

  const renderSearchOrDiscoverPage = (
    win: BrowserWindowState,
    activeTab: BrowserTab,
    isDiscover: boolean
  ) => {
    const payload = activeTab.searchData;
    const activeSubTab = activeTab.searchTab;
    const tabEngineMeta =
      SEARCH_ENGINES.find((e) => e.id === activeTab.searchEngine) || activeEngineMeta;

    return (
      <div
        className={`flex-1 overflow-y-auto ${
          isLightTheme && !win.isIncognito
            ? 'bg-white text-slate-900'
            : 'bg-[#121318] text-slate-100'
        }`}
      >
        {/* Top Search & Engine Category Strip */}
        <div
          className={`sticky top-0 z-10 px-4 sm:px-6 pt-3 pb-2 border-b ${
            isLightTheme && !win.isIncognito
              ? 'bg-white border-slate-200'
              : 'bg-[#171921] border-slate-800'
          }`}
        >
          {isDiscover ? (
            <div className="flex items-center gap-4 overflow-x-auto pb-1">
              {DISCOVER_TOPICS.map((topic) => {
                const selected = activeTab.discoverTopic === topic.id;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() =>
                      void runSearchInTab(
                        win.id,
                        activeTab.id,
                        topic.query,
                        win.preferredEngine,
                        false,
                        'discover',
                        topic.id
                      )
                    }
                    className={`pb-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${
                      selected
                        ? 'border-blue-500 text-blue-500'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {topic.id}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="max-w-5xl mx-auto space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {SEARCH_ENGINES.map((eng) => {
                    const active = activeTab.searchEngine === eng.id;
                    return (
                      <button
                        key={eng.id}
                        type="button"
                        onClick={() => {
                          setSelectedEngine(eng.id);
                          updateWindowState(win.id, (w) => ({
                            ...w,
                            preferredEngine: eng.id,
                          }));
                          void runSearchInTab(
                            win.id,
                            activeTab.id,
                            activeTab.searchQuery,
                            eng.id,
                            activeTab.searchAiMode
                          );
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-blue-600 text-white'
                            : isLightTheme && !win.isIncognito
                              ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center ${eng.badgeClass}`}
                        >
                          {eng.badgeText}
                        </span>
                        <span>{eng.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {payload?.directEngineUrl &&
                  (activeTab.searchEngine === 'google' ? (
                    <a
                      href={payload.directEngineUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-600/40 text-[11px] font-medium hover:bg-slate-800/40 whitespace-nowrap"
                    >
                      <span>Open Google Tab</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        void navigateTabToUrl(win.id, activeTab.id, payload.directEngineUrl)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-600/40 text-[11px] font-medium hover:bg-slate-800/40 whitespace-nowrap"
                    >
                      <span>Open {tabEngineMeta.shortLabel} Live</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  ))}
              </div>

              <div className="flex items-center gap-4 overflow-x-auto text-xs font-semibold">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'ai', label: 'AI Mode' },
                    { id: 'wikipedia', label: 'Wikipedia' },
                    { id: 'images', label: 'Images' },
                    { id: 'videos', label: 'Videos' },
                    { id: 'news', label: 'News' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      if (
                        t.id === 'ai' &&
                        !activeTab.searchData?.aiOverview?.summary &&
                        activeTab.searchQuery
                      ) {
                        void runSearchInTab(
                          win.id,
                          activeTab.id,
                          activeTab.searchQuery,
                          activeTab.searchEngine,
                          true,
                          'search',
                          undefined,
                          'ai'
                        );
                        return;
                      }
                      updateTabInWindow(win.id, activeTab.id, (prev) => ({
                        ...prev,
                        searchTab: t.id,
                      }));
                    }}
                    className={`pb-1.5 border-b-2 whitespace-nowrap transition-colors ${
                      activeSubTab === t.id
                        ? 'border-blue-500 text-blue-500'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Search / Discover Results Body */}
        <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
          {activeTab.loading ? (
            <div className="space-y-3">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`p-4 rounded-xl border animate-pulse space-y-2 ${
                    isLightTheme && !win.isIncognito
                      ? 'bg-slate-50 border-slate-200'
                      : 'bg-slate-900/70 border-slate-800'
                  }`}
                >
                  <div className="h-3 w-32 bg-slate-700/40 rounded" />
                  <div className="h-4 w-3/4 bg-slate-700/60 rounded" />
                  <div className="h-3 w-full bg-slate-700/30 rounded" />
                </div>
              ))}
            </div>
          ) : activeTab.error ? (
            <div className="p-4 rounded-xl border border-red-800 bg-red-950/40 text-xs text-red-200 flex items-center justify-between gap-3">
              <span>{activeTab.error}</span>
              <button
                type="button"
                onClick={() =>
                  void runSearchInTab(
                    win.id,
                    activeTab.id,
                    activeTab.searchQuery,
                    activeTab.searchEngine,
                    activeTab.searchAiMode,
                    isDiscover ? 'discover' : 'search'
                  )
                }
                className="px-3 py-1 rounded-lg bg-red-700 text-white font-semibold"
              >
                Retry
              </button>
            </div>
          ) : payload ? (
            <>
              {/* Google-Style AI Overview Box (2026–2027 Live Grounded) */}
              {(activeSubTab === 'all' || activeSubTab === 'ai') &&
                (payload.aiOverview?.summary ? (
                  <div
                    className={`p-4 sm:p-6 rounded-2xl border ${
                      isLightTheme && !win.isIncognito
                        ? 'bg-gradient-to-br from-blue-50/80 via-white to-indigo-50/70 border-blue-200/80 text-slate-900'
                        : 'bg-gradient-to-b from-[#1a1d26] to-[#141720] border-slate-700/70 text-slate-100'
                    }`}
                  >
                    {/* Header Row: Sparkle + AI Overview + Listen Speaker */}
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                          <Sparkles className="w-4 h-4 text-blue-400" />
                          <span>AI Overview</span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleSpeakOverview(
                              activeTab.id,
                              [
                                payload.aiOverview?.summary,
                                payload.aiOverview?.secondaryHeading,
                                ...(payload.aiOverview?.secondaryPoints || []),
                              ]
                                .filter(Boolean)
                                .join('. ')
                            )
                          }
                          aria-label={speakingOverviewTabId === activeTab.id ? 'Stop audio overview' : 'Listen to AI Overview'}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                            speakingOverviewTabId === activeTab.id
                              ? 'bg-blue-600 text-white'
                              : isLightTheme && !win.isIncognito
                                ? 'bg-slate-200/80 hover:bg-slate-300 text-slate-700'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                          }`}
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>{speakingOverviewTabId === activeTab.id ? 'Stop' : 'Listen'}</span>
                        </button>
                      </div>
                      <span className="text-[11px] font-medium text-slate-400">
                        {payload.aiOverview.modeLabel || 'Live Google Grounded · 2026–2027'}
                      </span>
                    </div>

                    {/* Two-Column Content: Overview Left + Source Cards Right */}
                    <div className="grid lg:grid-cols-[1.45fr_0.95fr] gap-5 items-start">
                      <div className="space-y-4 min-w-0">
                        <div className="flex flex-col sm:flex-row gap-4 items-start">
                          <div className="flex-1 min-w-0 space-y-2.5 text-sm leading-relaxed">
                            {payload.aiOverview.headlineHighlight && (
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-md font-bold text-sm ${
                                    isLightTheme && !win.isIncognito
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-[#1a4b99] text-blue-100'
                                  }`}
                                >
                                  {payload.aiOverview.headlineHighlight}
                                </span>
                              </div>
                            )}
                            <p className="whitespace-pre-wrap text-[13px] sm:text-sm leading-relaxed">
                              {payload.aiOverview.summary.replace(/\*\*/g, '')}
                            </p>
                            {payload.aiOverview.sources.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                {payload.aiOverview.sources.slice(0, 4).map((src, idx) => (
                                  <button
                                    key={`${src.uri}-${idx}`}
                                    type="button"
                                    onClick={() => void navigateTabToUrl(win.id, activeTab.id, src.uri)}
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-medium transition-colors ${
                                      isLightTheme && !win.isIncognito
                                        ? 'bg-white border-slate-300 text-slate-700 hover:border-blue-500'
                                        : 'bg-[#252936] border-slate-700/80 text-slate-200 hover:border-blue-400'
                                    }`}
                                  >
                                    <Globe className="w-3 h-3 text-blue-400 shrink-0" />
                                    <span className="max-w-[160px] truncate">{src.title}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          {(payload.wikipedia?.thumbnailUrl || payload.images[0]?.imageUrl) && (
                            <button
                              type="button"
                              onClick={() =>
                                void navigateTabToUrl(
                                  win.id,
                                  activeTab.id,
                                  payload.wikipedia?.url || payload.images[0]?.sourceUrl || payload.directEngineUrl
                                )
                              }
                              className="w-28 h-28 sm:w-32 sm:h-28 rounded-2xl overflow-hidden border border-slate-700/60 shrink-0 bg-slate-900 group"
                            >
                              <img
                                src={payload.wikipedia?.thumbnailUrl || payload.images[0]?.imageUrl}
                                alt={payload.aiOverview.headlineHighlight || payload.query}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            </button>
                          )}
                        </div>

                        {payload.aiOverview.secondaryPoints && payload.aiOverview.secondaryPoints.length > 0 && (
                          <div className="pt-2 border-t border-slate-700/40 space-y-2.5">
                            {payload.aiOverview.secondaryHeading && (
                              <h4 className="text-sm font-bold">
                                {payload.aiOverview.secondaryHeading}
                              </h4>
                            )}
                            <div className="flex items-start gap-3">
                              {payload.images[1]?.imageUrl && (
                                <img
                                  src={payload.images[1].imageUrl}
                                  alt={payload.aiOverview.secondaryHeading || payload.query}
                                  referrerPolicy="no-referrer"
                                  className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-700/60"
                                />
                              )}
                              <ul className="space-y-1.5 text-xs sm:text-[13px] opacity-90 min-w-0 flex-1">
                                {payload.aiOverview.secondaryPoints.map((pt, idx) => (
                                  <li key={`sec-pt-${idx}`} className="leading-relaxed">
                                    • {pt.replace(/\*\*/g, '')}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        )}

                        {expandedOverviewTabs[activeTab.id] && payload.aiOverview.expandedDetails && (
                          <div
                            className={`p-3.5 rounded-xl border text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap ${
                              isLightTheme && !win.isIncognito
                                ? 'bg-white/90 border-slate-200 text-slate-700'
                                : 'bg-[#10131b] border-slate-700/70 text-slate-300'
                            }`}
                          >
                            {payload.aiOverview.expandedDetails.replace(/\*\*/g, '')}
                          </div>
                        )}

                        {(payload.aiOverview.expandedDetails || payload.aiOverview.sources.length > 0) && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedOverviewTabs((prev) => ({
                                ...prev,
                                [activeTab.id]: !prev[activeTab.id],
                              }))
                            }
                            className={`w-full py-2.5 rounded-full border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                              isLightTheme && !win.isIncognito
                                ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                                : 'bg-[#202430] hover:bg-[#282d3b] border-slate-700/80 text-slate-100'
                            }`}
                          >
                            <span>
                              {expandedOverviewTabs[activeTab.id] ? 'Show less' : 'Show more'}
                            </span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform ${
                                expandedOverviewTabs[activeTab.id] ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                        )}
                      </div>

                      {/* Right Column: Rich Grounded Source Cards */}
                      {(payload.aiOverview.sourceCards?.length || 0) > 0 && (
                        <div className="space-y-2.5">
                          {payload.aiOverview.sourceCards!.slice(0, 3).map((card, idx) => (
                            <button
                              key={`src-card-${card.url}-${idx}`}
                              type="button"
                              onClick={() => void navigateTabToUrl(win.id, activeTab.id, card.url)}
                              className={`w-full text-left p-3.5 rounded-2xl border flex items-start justify-between gap-3 transition-colors ${
                                isLightTheme && !win.isIncognito
                                  ? 'bg-white hover:border-blue-400 border-slate-200'
                                  : 'bg-[#1e222d] hover:border-blue-500/70 border-slate-700/70'
                              }`}
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                                  <span className="w-4 h-4 rounded-full bg-slate-700/70 text-[9px] font-bold flex items-center justify-center uppercase text-slate-200 shrink-0">
                                    {card.host.charAt(0)}
                                  </span>
                                  <span className="truncate">{card.host}</span>
                                </div>
                                <p className="text-xs sm:text-[13px] font-bold line-clamp-2 leading-snug">
                                  {card.title}
                                </p>
                                {card.snippet && (
                                  <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                                    {card.snippet}
                                  </p>
                                )}
                              </div>
                              {card.imageUrl && (
                                <img
                                  src={card.imageUrl}
                                  alt={card.title}
                                  referrerPolicy="no-referrer"
                                  className="w-14 h-14 rounded-xl object-cover shrink-0 border border-slate-700/50"
                                />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : activeSubTab === 'ai' ? (
                  <div className="p-5 rounded-2xl border border-violet-700/40 bg-[#171824] flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-violet-300">
                        Generate AI Mode Overview for &ldquo;{payload.query}&rdquo;
                      </p>
                      <p className="text-xs text-slate-400">
                        Synthesizes live web search, news, and Wikipedia facts through 2027.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void runSearchInTab(
                          win.id,
                          activeTab.id,
                          activeTab.searchQuery,
                          activeTab.searchEngine,
                          true,
                          'search',
                          undefined,
                          'ai'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Load Live AI Answer</span>
                    </button>
                  </div>
                ) : null)}

              {/* Wikipedia Knowledge Card (shown in All, AI Mode, and dedicated Wikipedia tab) */}
              {(activeSubTab === 'wikipedia' ||
                ((activeSubTab === 'all' || activeSubTab === 'ai') && !isDiscover)) &&
                (payload.wikipedia ? (
                  <div
                    className={`p-4 sm:p-5 rounded-2xl border space-y-3 ${
                      isLightTheme && !win.isIncognito
                        ? 'bg-slate-50 border-slate-200'
                        : 'bg-[#171a23] border-slate-700/80'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {payload.wikipedia.thumbnailUrl ? (
                          <img
                            src={payload.wikipedia.thumbnailUrl}
                            alt={payload.wikipedia.title}
                            referrerPolicy="no-referrer"
                            className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover shrink-0 border border-slate-700/60"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-lg font-serif font-bold shrink-0">
                            W
                          </div>
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-400">
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>Wikipedia Encyclopedia</span>
                          </div>
                          <h3 className="text-base sm:text-lg font-bold leading-snug">
                            {payload.wikipedia.title}
                          </h3>
                          {payload.wikipedia.description && (
                            <p className="text-xs text-slate-400">
                              {payload.wikipedia.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          void navigateTabToUrl(win.id, activeTab.id, payload.wikipedia!.url)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-semibold shrink-0"
                      >
                        <span>Read Wikipedia Page</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>

                    <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-line opacity-90">
                      {activeSubTab === 'wikipedia'
                        ? payload.wikipedia.fullExtract
                        : payload.wikipedia.extract}
                    </p>

                    {payload.wikipedia.relatedArticles.length > 0 && (
                      <div className="pt-2 border-t border-slate-700/50 space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Related Wikipedia Topics
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {payload.wikipedia.relatedArticles.map((rel, idx) => (
                            <button
                              key={`${rel.url}-${idx}`}
                              type="button"
                              onClick={() =>
                                void navigateTabToUrl(win.id, activeTab.id, rel.url)
                              }
                              className="px-2.5 py-1 rounded-full border border-slate-700 hover:border-sky-500 text-xs text-sky-300"
                            >
                              {rel.title}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : activeSubTab === 'wikipedia' ? (
                  <div className="p-6 rounded-xl border border-slate-800 bg-slate-900/60 text-center space-y-2">
                    <p className="text-sm font-semibold">
                      No direct Wikipedia article matched &ldquo;{payload.query}&rdquo;
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void navigateTabToUrl(
                          win.id,
                          activeTab.id,
                          `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(payload.query)}`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-700 text-white text-xs font-semibold"
                    >
                      <span>Search on Wikipedia.org</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : null)}

              {/* Images Grid */}
              {(activeSubTab === 'images' || (activeSubTab === 'all' && payload.images.length > 0)) && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Images
                  </h3>
                  <div
                    className={`grid gap-3 ${
                      activeSubTab === 'images'
                        ? 'grid-cols-2 sm:grid-cols-4'
                        : 'grid-cols-2 sm:grid-cols-4'
                    }`}
                  >
                    {(activeSubTab === 'images' ? payload.images : payload.images.slice(0, 4)).map(
                      (img, i) => (
                        <button
                          key={`${img.imageUrl}-${i}`}
                          type="button"
                          onClick={() =>
                            void navigateTabToUrl(win.id, activeTab.id, img.sourceUrl || img.imageUrl)
                          }
                          className={`group text-left rounded-xl overflow-hidden border ${
                            isLightTheme && !win.isIncognito
                              ? 'border-slate-200 bg-slate-50'
                              : 'border-slate-800 bg-slate-900'
                          }`}
                        >
                          <div className="aspect-4/3 bg-slate-800 overflow-hidden">
                            <img
                              src={img.imageUrl}
                              alt={img.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                          </div>
                          <div className="p-2">
                            <p className="text-[11px] font-semibold truncate">{img.title}</p>
                            <p className="text-[10px] text-slate-400 truncate">{img.sourceName}</p>
                          </div>
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}

              {/* Playable Videos Section */}
              {(activeSubTab === 'videos' || (activeSubTab === 'all' && payload.videos.length > 0)) && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Videos (Play Inside Integrated Video Player)
                  </h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {(activeSubTab === 'videos' ? payload.videos : payload.videos.slice(0, 3)).map(
                      (vid, idx) => (
                        <div
                          key={`${vid.videoId}-${idx}`}
                          className={`rounded-xl overflow-hidden border flex flex-col ${
                            isLightTheme && !win.isIncognito
                              ? 'border-slate-200 bg-slate-50'
                              : 'border-slate-800 bg-slate-900'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              handleAddMediaUrl(vid.canonicalUrl, win.id, vid.title)
                            }
                            className="relative aspect-video bg-black group overflow-hidden"
                          >
                            <img
                              src={vid.thumbnailUrl}
                              alt={vid.title}
                              loading="lazy"
                              className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform"
                            />
                            <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                              <span className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-lg">
                                <Play className="w-4 h-4 ml-0.5" />
                              </span>
                            </span>
                          </button>
                          <div className="p-2.5 flex-1 flex flex-col justify-between gap-1">
                            <p className="text-xs font-semibold line-clamp-2">{vid.title}</p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {vid.channelName}
                            </p>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}

              {/* News Results */}
              {(activeSubTab === 'news' || isDiscover) && payload.newsResults.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Latest Stories
                  </h3>
                  {payload.newsResults.map((item, idx) => (
                    <div
                      key={`${item.url}-${idx}`}
                      className={`p-4 rounded-xl border transition-colors ${
                        isLightTheme && !win.isIncognito
                          ? 'border-slate-200 bg-white hover:border-blue-400'
                          : 'border-slate-800 bg-[#181b24] hover:border-blue-500/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span className="font-medium text-emerald-400">{item.displayHost}</span>
                        {item.publishedAt && <span>{item.publishedAt.slice(0, 16)}</span>}
                      </div>
                      <button
                        type="button"
                        onClick={() => void navigateTabToUrl(win.id, activeTab.id, item.url)}
                        className="mt-1 text-left text-sm sm:text-base font-semibold text-blue-400 hover:underline block"
                      >
                        {item.title}
                      </button>
                      {item.snippet && (
                        <p className="mt-1 text-xs text-slate-400 leading-relaxed line-clamp-2">
                          {item.snippet}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Standard Web Results */}
              {activeSubTab === 'all' && !isDiscover && (
                <div className="space-y-3">
                  {payload.webResults.length === 0 ? (
                    <div className="p-6 rounded-xl border border-slate-800 bg-slate-900/60 text-center space-y-2">
                      <p className="text-sm font-semibold">
                        No direct index snippets matched &ldquo;{payload.query}&rdquo;
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          void navigateTabToUrl(win.id, activeTab.id, payload.directEngineUrl)
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                      >
                        <span>Open Live on {payload.engineName}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    payload.webResults.map((resItem, idx) => (
                      <div
                        key={`${resItem.url}-${idx}`}
                        className={`p-4 rounded-xl border flex flex-col gap-1 transition-colors ${
                          isLightTheme && !win.isIncognito
                            ? 'border-slate-200 bg-white hover:border-blue-500/50'
                            : 'border-slate-800 bg-[#181b24] hover:border-blue-500/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-slate-400 truncate">
                            {resItem.displayHost}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenNewTab(win.id, 'web', resItem.url)
                              }
                              className="px-2 py-0.5 rounded border border-slate-700 text-[10px] hover:bg-slate-800"
                            >
                              + New Tab
                            </button>
                            <a
                              href={resItem.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open ${resItem.title} externally`}
                              className="p-1 rounded hover:bg-slate-800 text-slate-400"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void navigateTabToUrl(win.id, activeTab.id, resItem.url)}
                          className="text-left text-sm sm:text-base font-semibold text-blue-400 hover:underline"
                        >
                          {resItem.title}
                        </button>
                        {resItem.snippet && (
                          <p className="text-xs text-slate-400 leading-relaxed line-clamp-3">
                            {resItem.snippet}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    );
  };

  const renderTabBody = (win: BrowserWindowState, tab: BrowserTab) => {
    const winEngineMeta =
      SEARCH_ENGINES.find((e) => e.id === win.preferredEngine) || activeEngineMeta;
    const homeDraft = homeSearchDrafts[tab.id] || '';
    const histFilter = historyFilters[tab.id] || '';
    const yt = tab.ytState;
    const tabMediaItem = mediaQueue.find((m) => m.id === tab.playerMediaId) || null;
    const localMediaCandidate =
      tab.inspected?.embedSuggestion ||
      (tab.url ? clientResolveMedia(tab.url) : null);
    const activeProxySession = win.isIncognito ? incognitoProxySession : regularProxySession;
    const uaQueryParam = win.viewportMode === 'desktop' ? 'desktop' : 'mobile';
    const safeQueryParam = safeBrowsing ? '1' : '0';
    const srcCacheKey = `${tab.id}:${tab.reloadNonce}:${activeProxySession?.sessionId || 'none'}:${tab.url}:${uaQueryParam}:${safeQueryParam}`;
    if (activeProxySession && isSafeHttpUrl(tab.url) && !iframeSrcCacheRef.current[srcCacheKey]) {
      const cacheKeys = Object.keys(iframeSrcCacheRef.current);
      if (cacheKeys.length > 40) {
        delete iframeSrcCacheRef.current[cacheKeys[0]];
      }
      iframeSrcCacheRef.current[srcCacheKey] = `/api/browser/p?ctx=${encodeURIComponent(
        activeProxySession.sessionId
      )}&sig=${encodeURIComponent(activeProxySession.sig)}&ua=${uaQueryParam}&safe=${safeQueryParam}&u=${encodeURIComponent(
        tab.url
      )}`;
    }
    const proxiedSrc = isSafeHttpUrl(tab.url) ? iframeSrcCacheRef.current[srcCacheKey] || '' : '';

    if (tab.kind === 'newtab') {
      return (
        /* COSMIC / ENGINE START PAGE */
        <div
          className={`flex-1 overflow-y-auto relative flex flex-col ${
            win.isIncognito
              ? 'bg-slate-950 text-slate-100'
              : theme === 'cosmic'
                ? 'bg-[#05060b] text-white'
                : theme === 'midnight'
                  ? 'bg-[#0b0f17] text-slate-100'
                  : 'bg-slate-50 text-slate-900'
          }`}
        >
          {/* Pure SVG Cosmic Space + Earth Horizon Background when Cosmic theme is active */}
          {theme === 'cosmic' && !win.isIncognito && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <svg
                viewBox="0 0 1440 900"
                preserveAspectRatio="xMidYMid slice"
                className="w-full h-full opacity-95"
              >
                <defs>
                  <radialGradient id={`earthGlow-${tab.id}`} cx="50%" cy="100%" r="75%">
                    <stop offset="0%" stopColor="#1e3a8a" stopOpacity="0.65" />
                    <stop offset="45%" stopColor="#ea580c" stopOpacity="0.55" />
                    <stop offset="75%" stopColor="#1d0b3b" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#05060b" stopOpacity="1" />
                  </radialGradient>
                  <radialGradient id={`sunFlare-${tab.id}`} cx="54%" cy="38%" r="22%">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0.7" />
                    <stop offset="30%" stopColor="#a5b4fc" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#05060b" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <rect width="1440" height="900" fill="#04050a" />
                <rect width="1440" height="900" fill={`url(#sunFlare-${tab.id})`} />
                <circle cx="140" cy="110" r="1.2" fill="#e2e8f0" opacity="0.7" />
                <circle cx="320" cy="210" r="1" fill="#ffffff" opacity="0.55" />
                <circle cx="540" cy="95" r="1.4" fill="#cbd5e1" opacity="0.6" />
                <circle cx="880" cy="140" r="1.1" fill="#ffffff" opacity="0.65" />
                <circle cx="1140" cy="190" r="1.5" fill="#e0e7ff" opacity="0.7" />
                <circle cx="1290" cy="90" r="1" fill="#ffffff" opacity="0.5" />
                <circle cx="240" cy="430" r="1.2" fill="#ffffff" opacity="0.5" />
                <circle cx="1180" cy="420" r="1.3" fill="#ffffff" opacity="0.55" />
                <ellipse cx="720" cy="1260" rx="1150" ry="520" fill={`url(#earthGlow-${tab.id})`} />
                <path
                  d="M -100 845 Q 720 675 1540 845"
                  fill="none"
                  stroke="#fb923c"
                  strokeWidth="3"
                  opacity="0.7"
                />
              </svg>
            </div>
          )}

          {/* Top Right Quick Links inside New Tab */}
          <div className="relative z-10 px-4 sm:px-6 pt-3 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              {win.isIncognito && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-900/60 border border-violet-600/40 text-violet-200 font-semibold">
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Incognito Private Tab</span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2.5 sm:gap-4">
              <button
                type="button"
                onClick={() => void navigateTabToUrl(win.id, tab.id, GMAIL_INBOX_URL)}
                className="inline-flex items-center gap-1 hover:underline opacity-90 whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5 text-red-400" />
                <span>Gmail</span>
              </button>
              <button
                type="button"
                onClick={() => void navigateTabToUrl(win.id, tab.id, GMAIL_LOGIN_URL)}
                className="hover:underline opacity-85 whitespace-nowrap"
              >
                Gmail Login
              </button>
              <button
                type="button"
                onClick={() => void navigateTabToUrl(win.id, tab.id, GMAIL_SIGNUP_URL)}
                className="hover:underline opacity-85 whitespace-nowrap"
              >
                Create Gmail ID
              </button>
              <button
                type="button"
                onClick={() => handleOpenNewTab(win.id, 'discover')}
                className="hover:underline opacity-85 whitespace-nowrap"
              >
                News
              </button>
              <button
                type="button"
                onClick={() => handleOpenNewTab(win.id, 'player')}
                className="hover:underline opacity-85 whitespace-nowrap"
              >
                My Videos
              </button>
              <button
                type="button"
                onClick={() => {
                  setFocusedWindowId(win.id);
                  setMenuDrawerOpen(true);
                }}
                aria-label="Open menu"
                className="p-1 rounded-full hover:bg-white/10"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setFocusedWindowId(win.id);
                  setGmailHubOpen(true);
                }}
                title={firebaseUser?.email ? `Gmail / Google Account: ${firebaseUser.email}` : 'Gmail ID Login & Sign Up'}
                className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 transition-colors shrink-0"
              >
                <span className="w-6 h-6 rounded-full bg-gradient-to-tr from-blue-600 to-violet-600 text-white text-[11px] font-bold flex items-center justify-center uppercase shrink-0">
                  {(firebaseUser?.email || userLabel).slice(0, 1)}
                </span>
                <span className="text-[11px] font-semibold max-w-[115px] truncate hidden sm:inline">
                  {firebaseUser?.email ? firebaseUser.email : 'Gmail Sign In'}
                </span>
              </button>
            </div>
          </div>

          {/* Centered Search Engine Hero */}
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-8 sm:py-12 max-w-2xl mx-auto w-full space-y-6">
            {/* Active Search Engine Wordmark + Quick Engine Pills */}
            <div className="text-center space-y-3">
              <div>{renderEngineWordmark(win.preferredEngine, isLightTheme && !win.isIncognito)}</div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {SEARCH_ENGINES.map((eng) => (
                  <button
                    key={eng.id}
                    type="button"
                    onClick={() => {
                      updateWindowState(win.id, (w) => ({ ...w, preferredEngine: eng.id }));
                      setSelectedEngine(eng.id);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      win.preferredEngine === eng.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : isLightTheme && !win.isIncognito
                          ? 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center ${eng.badgeClass}`}
                    >
                      {eng.badgeText}
                    </span>
                    <span>{eng.shortLabel}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Centered White Pill Search Box + Suggestions + EN/HI Voice */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!homeDraft.trim()) return;
                void navigateTabToUrl(win.id, tab.id, homeDraft);
                setHomeSearchDrafts((prev) => ({ ...prev, [tab.id]: '' }));
                setHomeFocusedTabId(null);
              }}
              className="w-full relative"
            >
              <div className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-white text-slate-900 shadow-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => handleOpenNewTab(win.id, 'player')}
                  title="Open Media / Local Files"
                  className="p-1.5 rounded-full hover:bg-slate-100 text-slate-600 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <input
                  type="text"
                  value={homeDraft}
                  onFocus={() => setHomeFocusedTabId(tab.id)}
                  onBlur={() => {
                    window.setTimeout(() => {
                      setHomeFocusedTabId((cur) => (cur === tab.id ? null : cur));
                    }, 180);
                  }}
                  onChange={(e) => {
                    setHomeFocusedTabId(tab.id);
                    setHomeSearchDrafts((prev) => ({ ...prev, [tab.id]: e.target.value }));
                  }}
                  placeholder={`Ask ${winEngineMeta.name} or enter URL (copilot.microsoft.com, youtube.com...)`}
                  className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none px-1"
                />
                <button
                  type="button"
                  onClick={() => setVoiceLang((l) => (l === 'en-US' ? 'hi-IN' : 'en-US'))}
                  title="Switch Voice Language (English / Hindi)"
                  className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold shrink-0"
                >
                  {voiceLang === 'hi-IN' ? 'HI' : 'EN'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleVoiceSearch((spoken) => {
                      setHomeSearchDrafts((prev) => ({ ...prev, [tab.id]: spoken }));
                      void navigateTabToUrl(win.id, tab.id, spoken);
                    })
                  }
                  title={`Voice Search (${voiceLang === 'hi-IN' ? 'Hindi' : 'English'})`}
                  className={`p-1.5 rounded-full hover:bg-slate-100 shrink-0 ${
                    listeningMic ? 'text-red-600 animate-pulse' : 'text-slate-600'
                  }`}
                >
                  <Mic className="w-4 h-4" />
                </button>
                {onOpenTool && (
                  <button
                    type="button"
                    onClick={() => onOpenTool('image')}
                    title="Visual Search / Image Studio"
                    className="p-1.5 rounded-full hover:bg-slate-100 text-slate-600 shrink-0"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    updateWindowState(win.id, (w) => ({ ...w, aiModeDefault: true }));
                    if (homeDraft.trim()) {
                      void navigateTabToUrl(win.id, tab.id, homeDraft, {
                        aiModeOverride: true,
                      });
                      setHomeSearchDrafts((prev) => ({ ...prev, [tab.id]: '' }));
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-violet-100 text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0 border border-slate-200"
                >
                  <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                  <span>AI Mode</span>
                </button>
              </div>

              {homeFocusedTabId === tab.id && homeSuggestions.length > 0 && (
                <div className="absolute left-2 right-2 top-13 z-40 rounded-2xl border border-slate-700 bg-[#151822] text-slate-100 shadow-2xl overflow-hidden divide-y divide-slate-800">
                  {homeSuggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setHomeSearchDrafts((prev) => ({ ...prev, [tab.id]: '' }));
                        setHomeFocusedTabId(null);
                        void navigateTabToUrl(win.id, tab.id, sug);
                      }}
                      className="w-full px-4 py-2.5 text-left text-xs flex items-center gap-2.5 hover:bg-slate-800/80"
                    >
                      <Search className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      <span className="truncate">{sug}</span>
                    </button>
                  ))}
                </div>
              )}
            </form>

            {/* Two Purple Action Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-lg">
              <button
                type="button"
                onClick={() => {
                  updateWindowState(win.id, (w) => ({ ...w, aiModeDefault: true }));
                  if (homeDraft.trim()) {
                    void navigateTabToUrl(win.id, tab.id, homeDraft, {
                      aiModeOverride: true,
                    });
                  } else if (onOpenTool) {
                    onOpenTool('chat');
                  }
                }}
                className="text-left p-3.5 rounded-2xl bg-[#4f3b8c]/85 hover:bg-[#5c45a3] border border-violet-300/20 text-white flex items-center gap-3 backdrop-blur-md transition-colors"
              >
                <span className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-violet-200" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">Do more with AI Mode</p>
                  <p className="text-[11px] text-violet-200/85 truncate">
                    Create, summarize, plan
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (onOpenTool) onOpenTool('image');
                }}
                className="text-left p-3.5 rounded-2xl bg-[#4f3b8c]/85 hover:bg-[#5c45a3] border border-violet-300/20 text-white flex items-center gap-3 backdrop-blur-md transition-colors"
              >
                <span className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                  <ImageIcon className="w-4 h-4 text-violet-200" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">Create images</p>
                  <p className="text-[11px] text-violet-200/85 truncate">
                    Reimagine, illustrate, edit
                  </p>
                </div>
              </button>
            </div>

            {/* Gmail ID Login & Sign Up Quick Strip */}
            <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-white/10 backdrop-blur-md p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-full bg-red-600 text-white flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">
                    {firebaseUser?.email ? `Signed in: ${firebaseUser.email}` : 'Gmail ID Login & Sign Up'}
                  </p>
                  <p className="text-[11px] opacity-80 truncate">
                    Open Gmail inbox, sign in to your Google account, or create a new Gmail ID
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void navigateTabToUrl(win.id, tab.id, GMAIL_LOGIN_URL)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold whitespace-nowrap"
                >
                  <LogIn className="w-3 h-3" />
                  <span>Gmail Login</span>
                </button>
                <button
                  type="button"
                  onClick={() => void navigateTabToUrl(win.id, tab.id, GMAIL_SIGNUP_URL)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-[11px] font-semibold whitespace-nowrap"
                >
                  <UserPlus className="w-3 h-3" />
                  <span>Sign Up</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFocusedWindowId(win.id);
                    setGmailHubOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white text-slate-900 hover:bg-slate-100 text-[11px] font-bold whitespace-nowrap"
                >
                  <span>Google ID Hub</span>
                </button>
              </div>
            </div>

            {/* Circular Shortcuts Row */}
            <div className="flex flex-wrap items-start justify-center gap-4 sm:gap-5 pt-2">
              {shortcuts.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => void navigateTabToUrl(win.id, tab.id, sc.url)}
                  className="group flex flex-col items-center gap-1.5 w-16"
                >
                  <span
                    className={`w-12 h-12 rounded-full flex items-center justify-center text-base font-bold shadow-md group-hover:scale-105 transition-transform ${sc.badgeBg}`}
                  >
                    {sc.badge}
                  </span>
                  <span className="text-[11px] truncate w-full text-center opacity-90">
                    {sc.name}
                  </span>
                </button>
              ))}

              <button
                type="button"
                onClick={() => setAddShortcutOpen(true)}
                className="group flex flex-col items-center gap-1.5 w-16"
              >
                <span className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center">
                  <Plus className="w-5 h-5" />
                </span>
                <span className="text-[11px] truncate w-full text-center opacity-90">
                  Add shortcut
                </span>
              </button>
            </div>

            {/* Microsoft Copilot & Microsoft 365 Apps Hub */}
            <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-white/10 backdrop-blur-md p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bot className="w-4 h-4 text-sky-400" />
                  <h4 className="text-xs font-bold tracking-tight">
                    Microsoft Copilot &amp; Microsoft 365 Apps
                  </h4>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {MICROSOFT_SUITE_APPS.map((app) => (
                  <div
                    key={app.id}
                    className="rounded-xl border border-white/15 bg-black/25 hover:bg-black/40 p-2.5 flex items-center justify-between gap-2 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => void navigateTabToUrl(win.id, tab.id, app.url)}
                      className="flex-1 min-w-0 flex items-center gap-2 text-left"
                    >
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-extrabold shrink-0 ${app.badgeClass}`}
                      >
                        {app.badge}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{app.name}</p>
                        <p className="text-[10px] opacity-75 truncate">{app.subtitle}</p>
                      </div>
                    </button>
                    {app.url.startsWith('http') && (
                      <a
                        href={app.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Open ${app.name} in New Tab`}
                        className="p-1.5 rounded-lg hover:bg-white/15 opacity-75 hover:opacity-100 shrink-0"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Recently Visited Websites Strip (Never shown in Incognito) */}
            {!win.isIncognito && browsingHistory.length > 0 && (
              <div className="w-full max-w-2xl space-y-2">
                <div className="flex items-center justify-between text-[11px] opacity-80 px-1">
                  <span className="font-semibold flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" />
                    <span>Recently Visited Websites</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpenNewTab(win.id, 'history')}
                    className="hover:underline"
                  >
                    View all
                  </button>
                </div>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {browsingHistory.slice(0, 8).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void navigateTabToUrl(win.id, tab.id, item.url)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/15 bg-white/10 hover:bg-white/20 text-[11px] font-medium max-w-[180px] shrink-0"
                    >
                      <Globe className="w-3 h-3 text-blue-400 shrink-0" />
                      <span className="truncate">{item.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Customize / Theme Switcher Button */}
          <div className="relative z-10 px-4 pb-3 flex items-center justify-between text-[11px] opacity-80">
            <span>
              {win.isIncognito
                ? 'Private session active — cookies & history never synced or saved'
                : `Active Engine: ${winEngineMeta.name} · Ad Shield: ${adBlockEnabled ? 'ON' : 'OFF'}`}
            </span>
            <button
              type="button"
              onClick={() =>
                setTheme((t) =>
                  t === 'cosmic' ? 'midnight' : t === 'midnight' ? 'light' : 'cosmic'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-sm whitespace-nowrap shrink-0"
            >
              <Pencil className="w-3 h-3" />
              <span>Theme: {theme}</span>
            </button>
          </div>
        </div>
      );
    }

    if (tab.kind === 'search' || tab.kind === 'discover') {
      return renderSearchOrDiscoverPage(win, tab, tab.kind === 'discover');
    }

    if (tab.kind === 'youtube') {
      if (yt.activeVideo && yt.theaterMode) {
        return (
          /* FULL-PANE EDGE-TO-EDGE YOUTUBE HALF/FULL SCREEN PLAYER */
          <div className="flex-1 min-h-0 flex flex-col bg-black text-slate-100 overflow-hidden">
            <div className="shrink-0 bg-[#11131a] border-b border-slate-800 px-3 py-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold shrink-0">
                  <Play className="w-3 h-3 fill-current" />
                  <span>YouTube</span>
                </span>
                <span className="text-xs font-semibold truncate">{yt.activeVideo.title}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    updateTabInWindow(win.id, tab.id, (t) => ({
                      ...t,
                      ytState: {
                        ...t.ytState,
                        privacyEmbed: !t.ytState.privacyEmbed,
                        embedNonce: t.ytState.embedNonce + 1,
                      },
                    }))
                  }
                  className={`px-2 py-1 rounded border text-[10px] font-medium whitespace-nowrap ${
                    yt.privacyEmbed
                      ? 'border-blue-500 bg-blue-950/60 text-blue-300'
                      : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {yt.privacyEmbed ? 'Privacy' : 'Standard'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateTabInWindow(win.id, tab.id, (t) => ({
                      ...t,
                      ytState: { ...t.ytState, theaterMode: false },
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-white whitespace-nowrap"
                >
                  <Minimize2 className="w-3 h-3" />
                  <span>Exit Full Pane</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateTabInWindow(win.id, tab.id, (t) => ({
                      ...t,
                      ytState: { ...t.ytState, activeVideo: null, theaterMode: false },
                    }))
                  }
                  aria-label="Close video"
                  className="p-1 rounded border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 w-full bg-black">
              <iframe
                key={`${yt.activeVideo.videoId}-${yt.privacyEmbed ? 'nc' : 'std'}-${yt.embedNonce}`}
                src={
                  buildYouTubeEmbedUrl(yt.activeVideo.videoId, {
                    autoplay: true,
                    privacyMode: yt.privacyEmbed,
                  }) || yt.activeVideo.embedUrl
                }
                title={yt.activeVideo.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="w-full h-full border-0"
              />
            </div>
          </div>
        );
      }

      return (
        /* NATIVE IN-APP YOUTUBE BROWSER (Isolated Per-Tab & Per-Window) */
        <div className="flex-1 overflow-y-auto bg-[#0f0f12] text-slate-100">
          {/* YouTube Top Search & Category Bar */}
          <div className="sticky top-0 z-10 bg-[#15161c] border-b border-slate-800 px-4 py-3 space-y-2.5">
            <div className="max-w-5xl mx-auto flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-bold shrink-0 whitespace-nowrap">
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>YouTube</span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadYouTubeHomeOrSearch(win.id, tab.id, 'home', yt.searchDraft);
                }}
                className="flex-1 min-w-[180px] flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={yt.searchDraft}
                  onChange={(e) =>
                    updateTabInWindow(win.id, tab.id, (t) => ({
                      ...t,
                      ytState: { ...t.ytState, searchDraft: e.target.value },
                    }))
                  }
                  placeholder="Search YouTube videos, music, movies..."
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-full bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-red-500"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-full bg-slate-800 hover:bg-slate-700 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Search
                </button>
              </form>

              <a
                href={tab.url || 'https://www.youtube.com'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 text-[11px] hover:bg-slate-800 shrink-0 whitespace-nowrap"
              >
                <span>Open External</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="max-w-5xl mx-auto flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {[
                { id: 'home', label: 'Trending Home' },
                { id: 'music', label: 'Music' },
                { id: 'tech', label: 'Tech & AI' },
                { id: 'education', label: 'Education' },
                { id: 'movies', label: 'Movies & Trailers' },
                { id: 'gaming', label: 'Gaming' },
                { id: 'news', label: 'News' },
                { id: 'science', label: 'Science' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    void loadYouTubeHomeOrSearch(win.id, tab.id, cat.id, '');
                  }}
                  className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 ${
                    yt.category === cat.id && !yt.searchDraft && !yt.activeVideo
                      ? 'bg-white text-slate-950 font-semibold'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-w-5xl mx-auto p-4 sm:p-5 space-y-5">
            {yt.error && (
              <div className="p-3 rounded-xl border border-red-800 bg-red-950/40 text-xs text-red-200 flex items-center justify-between gap-2">
                <span>{yt.error}</span>
                <button
                  type="button"
                  onClick={() =>
                    void loadYouTubeHomeOrSearch(win.id, tab.id, yt.category, yt.searchDraft)
                  }
                  className="px-3 py-1 rounded-lg bg-red-700 text-white font-semibold whitespace-nowrap shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {yt.activeVideo && (
              <div className="rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 space-y-3 pb-4">
                {yt.activeVideo.playableInEmbed === false && (
                  <div className="mx-4 mt-4 p-3 rounded-xl border border-amber-700/60 bg-amber-950/40 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        {yt.activeVideo.playabilityReason ||
                          'This creator/rights holder may restrict external iframe playback. Try Watch via In-App Browser or Open on YouTube.'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void navigateTabToUrl(
                          win.id,
                          tab.id,
                          yt.activeVideo!.canonicalUrl,
                          { forceWebProxy: true }
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold whitespace-nowrap shrink-0"
                    >
                      Watch via In-App Browser
                    </button>
                  </div>
                )}

                <div className="aspect-video w-full bg-black">
                  <iframe
                    key={`${yt.activeVideo.videoId}-${yt.privacyEmbed ? 'nc' : 'std'}-${yt.embedNonce}`}
                    src={
                      buildYouTubeEmbedUrl(yt.activeVideo.videoId, {
                        autoplay: true,
                        privacyMode: yt.privacyEmbed,
                      }) || yt.activeVideo.embedUrl
                    }
                    title={yt.activeVideo.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="w-full h-full border-0"
                  />
                </div>
                <div className="px-4 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-sm sm:text-base font-bold flex-1 min-w-[200px]">
                      {yt.activeVideo.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          updateTabInWindow(win.id, tab.id, (t) => ({
                            ...t,
                            ytState: {
                              ...t.ytState,
                              privacyEmbed: !t.ytState.privacyEmbed,
                              embedNonce: t.ytState.embedNonce + 1,
                            },
                          }))
                        }
                        title="Switch between Standard YouTube Embed and Privacy-Enhanced Embed"
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium whitespace-nowrap ${
                          yt.privacyEmbed
                            ? 'border-blue-500 bg-blue-950/60 text-blue-300'
                            : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span>{yt.privacyEmbed ? 'Privacy Embed' : 'Standard Embed'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateTabInWindow(win.id, tab.id, (t) => ({
                            ...t,
                            ytState: {
                              ...t.ytState,
                              embedNonce: t.ytState.embedNonce + 1,
                            },
                          }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Reload</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void navigateTabToUrl(
                            win.id,
                            tab.id,
                            yt.activeVideo!.canonicalUrl,
                            { forceWebProxy: true }
                          )
                        }
                        className="px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                      >
                        Web View
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateTabInWindow(win.id, tab.id, (t) => ({
                            ...t,
                            ytState: { ...t.ytState, theaterMode: true },
                          }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold whitespace-nowrap"
                      >
                        <Maximize2 className="w-3 h-3" />
                        <span>{splitWin ? 'Full Half-Screen' : 'Full Pane'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const vidUrl = yt.activeVideo!.canonicalUrl;
                          const vidTitle = yt.activeVideo!.title;
                          // Stop playback inside this YouTube tab when handing off to Video Player tab
                          updateTabInWindow(win.id, tab.id, (t) => ({
                            ...t,
                            ytState: { ...t.ytState, activeVideo: null, theaterMode: false },
                          }));
                          void handleAddMediaUrl(vidUrl, win.id, vidTitle);
                        }}
                        className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold whitespace-nowrap"
                      >
                        Pop Out to Video Player
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateTabInWindow(win.id, tab.id, (t) => ({
                            ...t,
                            ytState: { ...t.ytState, activeVideo: null, theaterMode: false },
                          }))
                        }
                        aria-label="Hide video player"
                        className="p-1 rounded-lg border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-400">
                    {yt.activeVideo.authorName}
                    {yt.activeVideo.viewCount ? ` · ${yt.activeVideo.viewCount} views` : ''}
                    {yt.activeVideo.publishDate ? ` · ${yt.activeVideo.publishDate}` : ''}
                  </p>
                  {yt.activeVideo.description && (
                    <p className="text-xs text-slate-400 line-clamp-3">
                      {yt.activeVideo.description}
                    </p>
                  )}
                </div>
              </div>
            )}

            {yt.loading ? (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[0, 1, 2, 3, 4, 5].map((n) => (
                  <div
                    key={n}
                    className="rounded-xl overflow-hidden border border-slate-800 bg-slate-900 animate-pulse"
                  >
                    <div className="aspect-video bg-slate-800" />
                    <div className="p-3 space-y-2">
                      <div className="h-3.5 w-4/5 bg-slate-800 rounded" />
                      <div className="h-3 w-1/2 bg-slate-800 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {yt.videos.map((vid, idx) => (
                  <button
                    key={`${vid.videoId}-${idx}`}
                    type="button"
                    onClick={() => void openYouTubeVideoInBrowser(win.id, tab.id, vid.videoId)}
                    className="group text-left rounded-xl overflow-hidden border border-slate-800 bg-[#171922] hover:border-red-500/70 transition-colors flex flex-col"
                  >
                    <div className="relative aspect-video bg-black overflow-hidden">
                      <img
                        src={vid.thumbnailUrl}
                        alt={vid.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono">
                        {vid.durationText}
                      </span>
                      <span className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity">
                        <span className="w-11 h-11 rounded-full bg-red-600 text-white flex items-center justify-center shadow-lg">
                          <Play className="w-5 h-5 ml-0.5 fill-current" />
                        </span>
                      </span>
                    </div>
                    <div className="p-3 space-y-1 flex-1">
                      <p className="text-xs sm:text-sm font-semibold line-clamp-2">
                        {vid.title}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {vid.channelName}
                        {vid.viewCountText ? ` · ${vid.viewCountText}` : ''}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    if (tab.kind === 'player') {
      return (
        <IntegratedVideoPlayer
          activeItem={tabMediaItem}
          queue={mediaQueue}
          onSelectItem={(item) =>
            updateTabInWindow(win.id, tab.id, (t) => ({
              ...t,
              playerMediaId: item.id,
              title: `${item.title} · Player`,
            }))
          }
          onAddUrl={(url) => void handleAddMediaUrl(url, win.id, undefined, tab.id)}
          onAddLocalFiles={(files) => handleAddLocalMediaFiles(files, win.id, tab.id)}
          onRemoveItem={(id) => {
            setMediaQueue((prev) => {
              const target = prev.find((item) => item.id === id);
              if (target?.playableUrl.startsWith('blob:')) {
                URL.revokeObjectURL(target.playableUrl);
                blobUrlsRef.current = blobUrlsRef.current.filter(
                  (u) => u !== target.playableUrl
                );
              }
              const next = prev.filter((item) => item.id !== id);
              setWindows((wins) =>
                wins.map((w) => ({
                  ...w,
                  tabs: w.tabs.map((t) =>
                    t.playerMediaId === id
                      ? { ...t, playerMediaId: next[0]?.id || null }
                      : t
                  ),
                }))
              );
              return next;
            });
          }}
          onClearQueue={() => {
            blobUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
            blobUrlsRef.current = [];
            setMediaQueue([]);
            setWindows((wins) =>
              wins.map((w) => ({
                ...w,
                tabs: w.tabs.map((t) =>
                  t.playerMediaId ? { ...t, playerMediaId: null } : t
                ),
              }))
            );
          }}
        />
      );
    }

    if (tab.kind === 'history') {
      return (
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
          <div className="max-w-3xl mx-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold">Browsing History</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {win.isIncognito
                    ? 'Incognito mode is active — visits in this window are never recorded.'
                    : `${browsingHistory.length} saved pages`}
                </p>
              </div>
              {browsingHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBrowsingHistory([])}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-900 text-xs font-semibold text-red-700 dark:text-red-400 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear History</span>
                </button>
              )}
            </div>

            <input
              type="text"
              value={histFilter}
              onChange={(e) =>
                setHistoryFilters((prev) => ({ ...prev, [tab.id]: e.target.value }))
              }
              placeholder="Search history by title or URL..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />

            {browsingHistory.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500 border border-slate-200 dark:border-slate-800 rounded-xl">
                No regular browsing history recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
                {browsingHistory
                  .filter(
                    (h) =>
                      !histFilter.trim() ||
                      h.title.toLowerCase().includes(histFilter.toLowerCase()) ||
                      h.url.toLowerCase().includes(histFilter.toLowerCase())
                  )
                  .map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <button
                        type="button"
                        onClick={() => void navigateTabToUrl(win.id, tab.id, item.url)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <p className="text-xs font-semibold truncate">{item.title}</p>
                        <p className="text-[11px] text-slate-500 truncate font-mono">
                          {item.url}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setBrowsingHistory((prev) => prev.filter((x) => x.id !== item.id))
                        }
                        aria-label={`Delete ${item.title}`}
                        className="p-1 rounded text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    if (tab.kind === 'bookmarks') {
      return (
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
          <div className="max-w-3xl mx-auto space-y-4">
            <h3 className="text-base font-bold">Saved Bookmarks ({bookmarks.length})</h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
              {bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <button
                    type="button"
                    onClick={() => void navigateTabToUrl(win.id, tab.id, bm.url)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-xs font-semibold truncate">{bm.title}</p>
                    <p className="text-[11px] text-slate-500 truncate font-mono">{bm.url}</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleBookmark(bm.url, bm.title)}
                    aria-label={`Remove ${bm.title}`}
                    className="p-1 rounded text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    return (
      /* ACTIVE WEBSITE / MEDIA RENDERING VIEWPORT */
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-slate-100 dark:bg-slate-950">
        {/* Compact Page Mode Sub-Bar (1 sleek row on mobile, collapsible extra tools) */}
        <div className="shrink-0 px-2 sm:px-3 py-1 sm:py-1.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 flex flex-col gap-1.5 text-xs">
          <div className="flex items-center justify-between gap-1.5 min-w-0">
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0">
              {(
                [
                  { id: 'proxy', label: 'Browser', fullLabel: 'In-App Browser' },
                  { id: 'live', label: 'Direct', fullLabel: 'Direct Frame' },
                  { id: 'reader', label: 'Text', fullLabel: 'Text Mode' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    updateTabInWindow(win.id, tab.id, (t) => ({
                      ...t,
                      viewMode: mode.id,
                    }));
                    if (mode.id === 'reader' && tab.url) {
                      void inspectTabReaderData(win.id, tab.id, tab.url);
                    }
                  }}
                  className={`px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    tab.viewMode === mode.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <span className="sm:hidden">{mode.label}</span>
                  <span className="hidden sm:inline">{mode.fullLabel}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <div className="flex items-center gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-[10px] sm:text-[11px]">
                <button
                  type="button"
                  onClick={() => void handleToggleUaMode(win.id, 'mobile')}
                  className={`px-1.5 sm:px-2 py-0.5 rounded font-medium ${
                    uaMode === 'mobile' ? 'bg-blue-700 text-white' : ''
                  }`}
                >
                  Mob
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleUaMode(win.id, 'desktop')}
                  className={`px-1.5 sm:px-2 py-0.5 rounded font-medium ${
                    uaMode === 'desktop' ? 'bg-blue-700 text-white' : ''
                  }`}
                >
                  Desk
                </button>
              </div>

              {isSafeHttpUrl(tab.url) && (
                <a
                  href={tab.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open External in Browser Tab"
                  className="md:hidden inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[10px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <span>Tab</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}

              <button
                type="button"
                onClick={() => setMobileWebToolsOpen((p) => !p)}
                aria-label="Toggle webpage tools"
                className={`md:hidden inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-semibold whitespace-nowrap ${
                  mobileWebToolsOpen
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Settings className="w-3 h-3" />
                <span>Tools</span>
              </button>
            </div>
          </div>

          <div
            className={`${
              mobileWebToolsOpen ? 'flex' : 'hidden md:flex'
            } flex-wrap items-center gap-1.5 pt-1 md:pt-0 border-t md:border-t-0 border-slate-200 dark:border-slate-800`}
          >
            {localMediaCandidate && (
              <button
                type="button"
                onClick={() => handleAddMediaUrl(tab.url, win.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold whitespace-nowrap shrink-0"
              >
                <Play className="w-3 h-3" />
                <span>Play in Video Player</span>
              </button>
            )}

            <div className="hidden md:flex items-center gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() =>
                  updateWindowState(win.id, (w) => ({ ...w, viewportMode: 'desktop' }))
                }
                aria-label="Full width frame"
                className={`p-1 rounded ${
                  win.viewportMode === 'desktop' ? 'bg-slate-200 dark:bg-slate-800' : ''
                }`}
              >
                <Monitor className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() =>
                  updateWindowState(win.id, (w) => ({ ...w, viewportMode: 'mobile' }))
                }
                aria-label="Phone width frame"
                className={`p-1 rounded ${
                  win.viewportMode === 'mobile' ? 'bg-slate-200 dark:bg-slate-800' : ''
                }`}
              >
                <Smartphone className="w-3 h-3" />
              </button>
            </div>

            <select
              value={win.zoomPct}
              onChange={(e) =>
                updateWindowState(win.id, (w) => ({
                  ...w,
                  zoomPct: Number(e.target.value) as 90 | 100 | 115,
                }))
              }
              aria-label="Page zoom"
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono tabular-nums"
            >
              <option value={90}>90%</option>
              <option value={100}>100%</option>
              <option value={115}>115%</option>
            </select>

            <button
              type="button"
              onClick={() => void handleToggleSafeBrowsing()}
              title={safeBrowsing ? 'Fast & Safe Browsing Enabled' : 'Fast & Safe Browsing Paused'}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap transition-colors ${
                safeBrowsing
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
              }`}
            >
              <ShieldCheck className="w-3 h-3" />
              <span>{safeBrowsing ? 'Safe & Fast' : 'Shield Off'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleOpenBrowserLocation()}
              title={
                locationHint ||
                (locationPermState === 'granted'
                  ? 'Location Permission Open for Browser & Websites'
                  : 'Open Location Permission for Websites')
              }
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap transition-colors ${
                locationPermState === 'granted'
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <MapPin className="w-3 h-3" />
              <span>{locationPermState === 'granted' ? 'Location On' : 'Location'}</span>
            </button>

            {isSafeHttpUrl(tab.url) && (
              <button
                type="button"
                onClick={() => {
                  triggerUniversalDownload(tab.url, win.isIncognito);
                  setDownloadsDrawerOpen(true);
                }}
                title="Download current file or webpage"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold whitespace-nowrap"
              >
                <Download className="w-3 h-3" />
                <span>Download</span>
              </button>
            )}

            {isSafeHttpUrl(tab.url) && (
              <a
                href={tab.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <span>Open External</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}

            <button
              type="button"
              onClick={() => {
                setFocusedWindowId(win.id);
                setAiDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-[11px] font-semibold whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3" />
              <span>Page AI</span>
            </button>
          </div>
        </div>

        {tab.error && (
          <div className="mx-3 mt-2 p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
            <span className="truncate">{tab.error}</span>
            {isSafeHttpUrl(tab.url) && (
              <a
                href={tab.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline whitespace-nowrap shrink-0"
              >
                Open External
              </a>
            )}
          </div>
        )}

        {/* Slim Dismissible Quick Actions for Microsoft, Google Login, Shopping & Social sites */}
        {tab.url &&
          !dismissedHelperTabs[tab.id] &&
          /(?:microsoft\.com|microsoft365\.com|outlook\.live\.com|onedrive\.live\.com|microsoftonline\.com|instagram\.com|facebook\.com|fb\.com|tiktok\.com|flipkart\.com|amazon\.|accounts\.google\.com|mail\.google\.com|gmail\.com)/i.test(
            tab.url
          ) && (
            <div className="shrink-0 px-2.5 py-1 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
                <span className="font-semibold shrink-0 hidden sm:inline">
                  {/(?:microsoft|outlook\.live\.com|onedrive\.live\.com)/i.test(tab.url)
                    ? 'Microsoft Security Notice: Use Open in New Tab if login blocks embedding →'
                    : /(?:accounts\.google\.com|mail\.google\.com|gmail\.com)/i.test(tab.url)
                      ? 'Google Sign-In:'
                      : 'Login & View Helpers:'}
                </span>
                {/(?:accounts\.google\.com|mail\.google\.com|gmail\.com)/i.test(tab.url) && (
                  <>
                    <button
                      type="button"
                      onClick={() => void navigateTabToUrl(win.id, tab.id, GMAIL_LOGIN_URL)}
                      className="px-2 py-0.5 rounded bg-blue-700 text-white font-semibold whitespace-nowrap shrink-0"
                    >
                      Gmail Login
                    </button>
                    <button
                      type="button"
                      onClick={() => void navigateTabToUrl(win.id, tab.id, GMAIL_SIGNUP_URL)}
                      className="px-2 py-0.5 rounded bg-emerald-700 text-white font-semibold whitespace-nowrap shrink-0"
                    >
                      Create Gmail ID
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedWindowId(win.id);
                        setGmailHubOpen(true);
                      }}
                      className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      Google Sync
                    </button>
                  </>
                )}
                {tab.url.includes('facebook.com') &&
                  !tab.url.includes('www.facebook.com/login') && (
                    <button
                      type="button"
                      onClick={() =>
                        void navigateTabToUrl(
                          win.id,
                          tab.id,
                          'https://www.facebook.com/login/',
                          { forceWebProxy: true }
                        )
                      }
                      className="px-2 py-0.5 rounded bg-blue-700 text-white font-semibold whitespace-nowrap shrink-0"
                    >
                      FB Web Login
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() =>
                    void handleToggleUaMode(win.id, uaMode === 'mobile' ? 'desktop' : 'mobile')
                  }
                  className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {uaMode === 'mobile' ? 'Switch Desktop View' : 'Switch Mobile View'}
                </button>
                {isSafeHttpUrl(tab.url) && (
                  <a
                    href={tab.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <span>Open Tab</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  setDismissedHelperTabs((prev) => ({ ...prev, [tab.id]: true }))
                }
                aria-label="Hide helper bar"
                className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

        <div
          className={`flex-1 min-h-0 w-full flex justify-center ${
            tab.viewMode === 'reader' ? 'overflow-y-auto' : 'overflow-hidden'
          }`}
        >
          <div
            className={`${
              win.viewportMode === 'mobile'
                ? 'w-full md:w-[410px] md:max-w-full md:my-2 md:rounded-xl md:overflow-hidden md:border md:border-slate-700 md:shadow-xl'
                : 'w-full'
            } flex-1 min-h-0 h-full flex flex-col`}
          >
            {localMediaCandidate &&
            tab.viewMode === 'proxy' &&
            (localMediaCandidate.playableInHtmlVideo ||
              localMediaCandidate.platform === 'youtube' ||
              localMediaCandidate.platform === 'vimeo' ||
              localMediaCandidate.platform === 'dailymotion') ? (
              <div className="flex-1 min-h-[380px] h-full bg-black flex flex-col">
                {localMediaCandidate.playableInHtmlVideo ? (
                  <video
                    src={localMediaCandidate.embedUrl}
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <iframe
                    key={`${tab.id}-${tab.reloadNonce}`}
                    src={localMediaCandidate.embedUrl}
                    title={tab.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="w-full h-full border-0"
                  />
                )}
              </div>
            ) : tab.viewMode === 'proxy' ? (
              <div className="flex-1 min-h-[55dvh] md:min-h-[420px] h-full w-full bg-white relative flex flex-col">
                {proxiedSrc ? (
                  <iframe
                    ref={(el) => {
                      iframeRefs.current[tab.id] = el;
                    }}
                    key={`${tab.id}-${tab.reloadNonce}-${win.viewportMode}`}
                    src={proxiedSrc}
                    title={tab.title}
                    onLoad={() =>
                      updateTabInWindow(win.id, tab.id, (t) => ({
                        ...t,
                        loading: false,
                      }))
                    }
                    allow="geolocation; autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write"
                    allowFullScreen
                    sandbox="allow-scripts allow-forms allow-popups allow-modals allow-presentation"
                    referrerPolicy="strict-origin-when-cross-origin"
                    className={`border-0 bg-white origin-top-left ${
                      win.zoomPct === 90
                        ? 'w-[111.11%] h-[111.11%] scale-90'
                        : win.zoomPct === 115
                          ? 'w-[86.96%] h-[86.96%] scale-[1.15]'
                          : 'w-full h-full flex-1'
                    }`}
                  />
                ) : (
                  <div className="flex-1 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Starting isolated in-app browser...</span>
                  </div>
                )}
              </div>
            ) : tab.viewMode === 'live' ? (
              <div className="flex-1 min-h-[55dvh] md:min-h-[420px] h-full w-full bg-white flex flex-col">
                <iframe
                  key={`${tab.id}-${tab.reloadNonce}-${tab.url}`}
                  src={tab.url}
                  title={tab.title}
                  onLoad={() =>
                    updateTabInWindow(win.id, tab.id, (t) => ({
                      ...t,
                      loading: false,
                    }))
                  }
                  allow="geolocation; accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                  allowFullScreen
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
                  referrerPolicy="strict-origin-when-cross-origin"
                  className={`border-0 bg-white origin-top-left ${
                    win.zoomPct === 90
                      ? 'w-[111.11%] h-[111.11%] scale-90'
                      : win.zoomPct === 115
                        ? 'w-[86.96%] h-[86.96%] scale-[1.15]'
                        : 'w-full h-full flex-1'
                  }`}
                />
              </div>
            ) : (
              /* Clean Text Mode / Reader & Media Inspector */
              <div className="p-4 space-y-4 pb-10 text-slate-900 dark:text-slate-100">
                {tab.inspected?.frameBlockedReason && (
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                      <p className="leading-relaxed">
                        {tab.inspected.frameBlockedReason}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateTabInWindow(win.id, tab.id, (t) => ({
                          ...t,
                          viewMode: 'proxy',
                        }))
                      }
                      className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold whitespace-nowrap"
                    >
                      Open in In-App Browser
                    </button>
                  </div>
                )}

                {tab.loading ? (
                  <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading page text &amp; media...</span>
                  </div>
                ) : tab.inspected ? (
                  <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="text-base font-bold">{tab.inspected.title}</h3>
                      {typeof tab.inspected.responseTimeMs === 'number' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-300 text-[11px] font-mono font-semibold">
                          {tab.inspected.responseTimeMs}ms Live Load
                        </span>
                      )}
                    </div>
                    {tab.inspected.description && (
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                        {tab.inspected.description}
                      </p>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-[11px]">
                      <div>
                        <p className="text-slate-400 font-semibold uppercase tracking-wide text-[10px]">
                          Indexability
                        </p>
                        <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {tab.inspected.robotsMeta || 'index, follow'}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400 font-semibold uppercase tracking-wide text-[10px]">
                          Word Count
                        </p>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {typeof tab.inspected.wordCount === 'number'
                            ? `${tab.inspected.wordCount.toLocaleString()} words`
                            : `${tab.inspected.paragraphs.length} sections`}
                        </p>
                      </div>
                      <div className="col-span-2 min-w-0">
                        <p className="text-slate-400 font-semibold uppercase tracking-wide text-[10px]">
                          Canonical SEO URL
                        </p>
                        <p className="font-mono text-[11px] text-blue-600 dark:text-cyan-400 truncate">
                          {tab.inspected.canonicalUrl || tab.inspected.finalUrl}
                        </p>
                      </div>
                      {tab.inspected.h1Text && (
                        <div className="col-span-2 sm:col-span-4 min-w-0 pt-1 border-t border-slate-200 dark:border-slate-800">
                          <span className="text-slate-400 font-semibold mr-1.5">H1:</span>
                          <span className="text-slate-700 dark:text-slate-300 font-medium">
                            {tab.inspected.h1Text}
                          </span>
                        </div>
                      )}
                    </div>
                    {tab.inspected.detectedVideoUrls.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {tab.inspected.detectedVideoUrls.map((vidUrl, i) => (
                          <button
                            key={`${vidUrl}-${i}`}
                            type="button"
                            onClick={() => handleAddMediaUrl(vidUrl, win.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold"
                          >
                            <Play className="w-3 h-3" />
                            <span>Play Video {i + 1}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {tab.inspected.paragraphs.map((para, idx) => (
                      <p
                        key={`${idx}-${para.slice(0, 12)}`}
                        className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                      >
                        {para}
                      </p>
                    ))}
                    {tab.inspected.links.length > 0 && (
                      <div className="grid sm:grid-cols-2 gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        {tab.inspected.links.map((lnk, idx) => (
                          <button
                            key={`${lnk.url}-${idx}`}
                            type="button"
                            onClick={() =>
                              void navigateTabToUrl(win.id, tab.id, lnk.url)
                            }
                            className="text-left px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 text-xs text-blue-600 dark:text-blue-400 hover:underline truncate"
                          >
                            {lnk.text}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderBrowserWindow = (win: BrowserWindowState, isSecondarySplit = false) => {
    const activeTab = win.tabs.find((t) => t.id === win.activeTabId) || win.tabs[0];
    const {
      chromeTopBg: winChromeTopBg,
      chromeBarBg: winChromeBarBg,
      omniboxBg: winOmniboxBg,
    } = getWindowChromeClasses(win);
    const winEngineMeta =
      SEARCH_ENGINES.find((e) => e.id === win.preferredEngine) || activeEngineMeta;
    const isWinFocused = Boolean(splitWin) && win.id === focusedWin?.id;
    const addressValue =
      addressDrafts[win.id] !== undefined
        ? addressDrafts[win.id]
        : activeTab.kind === 'search'
          ? activeTab.searchQuery
          : activeTab.url || '';
    const canGoBack = activeTab.historyIndex > 0;
    const canGoForward = activeTab.historyIndex < activeTab.historyStack.length - 1;
    const isBookmarked = Boolean(
      activeTab.url && bookmarks.some((b) => b.url === activeTab.url)
    );
    const backgroundPlayingTabs = win.tabs.filter(
      (t) => t.id !== activeTab.id && tabHasActivePlayback(t)
    );
    const isFullHalfScreen =
      activeTab.kind === 'youtube' &&
      Boolean(activeTab.ytState.activeVideo && activeTab.ytState.theaterMode);

    return (
      <section
        key={win.id}
        onMouseDown={() => setFocusedWindowId(win.id)}
        className={`flex-1 min-w-0 min-h-0 flex flex-col relative ${
          isSecondarySplit ? 'border-l border-slate-700' : ''
        } ${isWinFocused ? 'ring-1 ring-inset ring-blue-500/50' : ''}`}
      >
        {/* DESKTOP CHROME TAB STRIP (Also visible on small screens when split mode is active; hidden during Full Half-Screen player) */}
        {!isFullHalfScreen && (
        <div
          className={`${
            splitWin ? 'flex' : 'hidden md:flex'
          } items-center gap-1 px-2 pt-1.5 border-b overflow-x-auto ${winChromeTopBg}`}
        >
          {win.isIncognito && (
            <span className="inline-flex items-center gap-1 px-2 py-1 mr-1 rounded-md bg-violet-950/70 text-[11px] font-semibold text-violet-300 whitespace-nowrap shrink-0">
              <EyeOff className="w-3.5 h-3.5" />
              <span>Incognito</span>
            </span>
          )}

          {win.tabs.map((tab) => {
            const isTabActive = tab.id === activeTab.id;
            const isPlaying = tabHasActivePlayback(tab);
            return (
              <div
                key={tab.id}
                title={
                  isPlaying && !isTabActive
                    ? `${tab.title} (Playing in background — click to switch)`
                    : tab.title
                }
                className={`group flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-t-xl text-xs max-w-[195px] min-w-[96px] shrink-0 transition-colors ${
                  isTabActive
                    ? `${winChromeBarBg} font-semibold shadow-sm`
                    : 'opacity-80 hover:opacity-100 hover:bg-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setFocusedWindowId(win.id);
                    setWindows((prev) =>
                      prev.map((w) =>
                        w.id === win.id
                          ? {
                              ...w,
                              activeTabId: tab.id,
                              tabs: w.tabs.map((t) =>
                                t.id === tab.id
                                  ? { ...t, suspended: false, lastActiveAt: Date.now() }
                                  : t
                              ),
                            }
                          : w
                      )
                    );
                    setAddressDrafts((prev) => ({
                      ...prev,
                      [win.id]: tab.kind === 'search' ? tab.searchQuery : tab.url || '',
                    }));
                  }}
                  className="flex-1 min-w-0 flex items-center gap-1.5 text-left"
                >
                  {tab.loading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-blue-400" />
                  ) : isPlaying ? (
                    <Volume2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                  ) : tab.faviconUrl ? (
                    <img
                      src={tab.faviconUrl}
                      alt=""
                      className="w-3.5 h-3.5 rounded-sm object-contain shrink-0"
                    />
                  ) : tab.kind === 'player' ? (
                    <Film className="w-3.5 h-3.5 shrink-0 text-blue-400" />
                  ) : tab.kind === 'youtube' ? (
                    <Play className="w-3.5 h-3.5 shrink-0 text-red-500" />
                  ) : tab.kind === 'search' ? (
                    <Search className="w-3.5 h-3.5 shrink-0 text-violet-300" />
                  ) : tab.kind === 'discover' ? (
                    <Newspaper className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                  ) : (
                    <Globe className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  )}
                  <span className={`truncate ${tab.suspended ? 'opacity-50 italic' : ''}`}>
                    {tab.suspended ? `💤 ${tab.title}` : tab.title}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCloseTab(win.id, tab.id)}
                  aria-label={`Close tab ${tab.title}`}
                  className="p-0.5 rounded-full hover:bg-white/15 opacity-75 hover:opacity-100 shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => handleOpenNewTab(win.id, 'newtab')}
            aria-label="New tab"
            className="p-1.5 rounded-full hover:bg-white/10 shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>

          {/* Right Chrome Window Controls: Page AI, Suite, Vertical Tabs, + Window, Split View, Full Screen */}
          <div className="ml-auto flex items-center gap-1.5 pb-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setFocusedWindowId(win.id);
                setAiDrawerOpen(true);
              }}
              title="M2M Browser AI (Summarize, Explain, Translate, Q&A)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-indigo-600/85 to-violet-600/85 hover:from-indigo-500 hover:to-violet-500 text-white text-[11px] font-semibold whitespace-nowrap border border-violet-400/30 shrink-0"
            >
              <Sparkles className="w-3 h-3" />
              <span>Page AI</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFocusedWindowId(win.id);
                setProductivityTab('workspaces');
                setProductivityOpen(true);
              }}
              title="Workspaces, Reading List, Encrypted Vault & Performance"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-600/20 hover:bg-blue-600/35 text-blue-200 text-[11px] font-semibold whitespace-nowrap border border-blue-500/30 shrink-0"
            >
              <Layers className="w-3.5 h-3.5 text-sky-400" />
              <span>Suite</span>
            </button>

            <button
              type="button"
              onClick={() => setVerticalTabs((v) => !v)}
              title={verticalTabs ? 'Switch to Top Tabs' : 'Enable Vertical Sidebar Tabs'}
              className={`p-1.5 rounded-md shrink-0 ${
                verticalTabs ? 'bg-blue-600/30 text-sky-300' : 'hover:bg-white/10'
              }`}
            >
              <PanelLeft className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => handleCreateWindow(false)}
              title="New Window"
              className="px-2 py-1 rounded-md hover:bg-white/10 text-[11px] font-medium whitespace-nowrap shrink-0"
            >
              + Window
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleSplitView(win.id);
              }}
              title={
                splitWin
                  ? isSecondarySplit
                    ? 'Close Split Window'
                    : 'Exit Split Windows'
                  : 'Open Split Windows'
              }
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                splitWin
                  ? 'bg-blue-600/25 text-blue-300 border border-blue-500/40 hover:bg-blue-600/35'
                  : 'hover:bg-white/10'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>{splitWin ? (isSecondarySplit ? 'Close Split' : 'Unsplit') : 'Split'}</span>
            </button>

            {!isSecondarySplit && (
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                title={isFullscreen ? 'Exit Full Screen' : 'Full Screen Browser'}
                aria-label="Toggle full screen"
                className="p-1.5 rounded-md hover:bg-white/10 shrink-0"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
        </div>
        )}

        {/* NAVIGATION & OMNIBOX BAR (Desktop + Mobile unified responsive bar; hidden in Full Half-Screen) */}
        {!isFullHalfScreen && (
        <div className={`px-2 sm:px-3 py-1.5 sm:py-2 border-b flex items-center gap-1 sm:gap-1.5 ${winChromeBarBg}`}>
          {/* Mobile quick Back & Home buttons */}
          <div className="flex sm:hidden items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={!canGoBack}
              onClick={() => {
                if (!canGoBack) return;
                const nextIdx = activeTab.historyIndex - 1;
                const targetUrl = activeTab.historyStack[nextIdx];
                if (targetUrl) {
                  void navigateTabToUrl(win.id, activeTab.id, targetUrl, {
                    pushHistory: false,
                    targetHistoryIndex: nextIdx,
                  });
                }
              }}
              aria-label="Back"
              className="p-1.5 rounded-full hover:bg-white/10 disabled:opacity-30"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>
          {/* Back / Forward / Reload / Home on Desktop */}
          <div className="hidden sm:flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={!canGoBack}
              onClick={() => {
                if (!canGoBack) return;
                const nextIdx = activeTab.historyIndex - 1;
                const targetUrl = activeTab.historyStack[nextIdx];
                if (targetUrl) {
                  void navigateTabToUrl(win.id, activeTab.id, targetUrl, {
                    pushHistory: false,
                    targetHistoryIndex: nextIdx,
                  });
                }
              }}
              aria-label="Back"
              className="p-1.5 rounded-full hover:bg-white/10 disabled:opacity-35"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canGoForward}
              onClick={() => {
                if (!canGoForward) return;
                const nextIdx = activeTab.historyIndex + 1;
                const targetUrl = activeTab.historyStack[nextIdx];
                if (targetUrl) {
                  void navigateTabToUrl(win.id, activeTab.id, targetUrl, {
                    pushHistory: false,
                    targetHistoryIndex: nextIdx,
                  });
                }
              }}
              aria-label="Forward"
              className="p-1.5 rounded-full hover:bg-white/10 disabled:opacity-35"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (activeTab.kind === 'web' && activeTab.url) {
                  void reloadWebTabWithValidSession(win, activeTab);
                } else if (activeTab.kind === 'youtube') {
                  if (activeTab.ytState.activeVideo) {
                    updateTabInWindow(win.id, activeTab.id, (t) => ({
                      ...t,
                      ytState: {
                        ...t.ytState,
                        embedNonce: t.ytState.embedNonce + 1,
                      },
                    }));
                  } else {
                    void loadYouTubeHomeOrSearch(
                      win.id,
                      activeTab.id,
                      activeTab.ytState.category,
                      activeTab.ytState.searchDraft
                    );
                  }
                } else if (
                  (activeTab.kind === 'search' || activeTab.kind === 'discover') &&
                  activeTab.searchQuery
                ) {
                  void runSearchInTab(
                    win.id,
                    activeTab.id,
                    activeTab.searchQuery,
                    activeTab.searchEngine,
                    activeTab.searchAiMode,
                    activeTab.kind === 'discover' ? 'discover' : 'search'
                  );
                }
              }}
              aria-label="Reload"
              className="p-1.5 rounded-full hover:bg-white/10"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  activeTab.loading || (activeTab.kind === 'youtube' && activeTab.ytState.loading)
                    ? 'animate-spin'
                    : ''
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => {
                updateTabInWindow(win.id, activeTab.id, (t) => ({
                  ...t,
                  kind: 'newtab',
                  url: '',
                  title: win.isIncognito ? 'Incognito Tab' : 'New Tab',
                  error: null,
                  playerMediaId: null,
                  ytState: { ...t.ytState, activeVideo: null },
                }));
                setAddressDrafts((prev) => ({ ...prev, [win.id]: '' }));
              }}
              aria-label="Home"
              className="p-1.5 rounded-full hover:bg-white/10"
            >
              <Home className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Rounded Pill Omnibox with Per-Window Search Engine Switcher + Voice + AI Mode */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!addressValue.trim()) return;
              void navigateTabToUrl(win.id, activeTab.id, addressValue);
            }}
            className="flex-1 min-w-0 flex items-center"
          >
            <div
              className={`relative flex-1 flex items-center rounded-full border px-1.5 py-1 transition-shadow focus-within:ring-2 focus-within:ring-blue-500 ${winOmniboxBg}`}
            >
              {/* Search Engine Selector Trigger */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setEnginePickerWinId((prev) => (prev === win.id ? null : win.id))
                  }
                  title={`Search Engine: ${winEngineMeta.name}`}
                  className="inline-flex items-center gap-1 pl-1 pr-1.5 py-0.5 rounded-full hover:bg-white/10 shrink-0"
                >
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center ${winEngineMeta.badgeClass}`}
                  >
                    {win.isIncognito ? (
                      <EyeOff className="w-3 h-3 text-violet-600" />
                    ) : (
                      winEngineMeta.badgeText
                    )}
                  </span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>

                {enginePickerWinId === win.id && (
                  <div className="absolute left-0 top-9 z-40 w-52 rounded-xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl p-1.5 space-y-0.5">
                    <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Choose Search Engine
                    </p>
                    {SEARCH_ENGINES.map((eng) => (
                      <button
                        key={eng.id}
                        type="button"
                        onClick={() => {
                          updateWindowState(win.id, (w) => ({
                            ...w,
                            preferredEngine: eng.id,
                          }));
                          setSelectedEngine(eng.id);
                          setEnginePickerWinId(null);
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs ${
                          win.preferredEngine === eng.id
                            ? 'bg-blue-600 text-white font-semibold'
                            : 'hover:bg-slate-800'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ${eng.badgeClass}`}
                          >
                            {eng.badgeText}
                          </span>
                          <span>{eng.name}</span>
                        </span>
                        {win.preferredEngine === eng.id && (
                          <Lock className="w-3 h-3 opacity-75" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <input
                type="text"
                value={addressValue}
                onFocus={() => setOmniboxFocusedWinId(win.id)}
                onBlur={() => {
                  window.setTimeout(() => {
                    setOmniboxFocusedWinId((cur) => (cur === win.id ? null : cur));
                  }, 180);
                }}
                onChange={(e) => {
                  setOmniboxFocusedWinId(win.id);
                  setAddressDrafts((prev) => ({ ...prev, [win.id]: e.target.value }));
                }}
                placeholder={winEngineMeta.placeholder}
                aria-label="Search or enter website URL"
                className="flex-1 min-w-0 bg-transparent px-2 text-xs sm:text-sm focus:outline-none"
              />

              {omniboxFocusedWinId === win.id && omniboxSuggestions.length > 0 && (
                <div className="absolute left-2 right-2 top-10 z-40 rounded-2xl border border-slate-700 bg-[#151822] text-slate-100 shadow-2xl overflow-hidden divide-y divide-slate-800">
                  {omniboxSuggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setOmniboxFocusedWinId(null);
                        void navigateTabToUrl(win.id, activeTab.id, sug);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs flex items-center gap-2 hover:bg-slate-800/80"
                    >
                      <Search className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      <span className="truncate">{sug}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Reload button inside Omnibox on mobile */}
              {activeTab.kind !== 'newtab' && (
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab.kind === 'web' && activeTab.url) {
                      void reloadWebTabWithValidSession(win, activeTab);
                    } else if (activeTab.kind === 'youtube') {
                      if (activeTab.ytState.activeVideo) {
                        updateTabInWindow(win.id, activeTab.id, (t) => ({
                          ...t,
                          ytState: { ...t.ytState, embedNonce: t.ytState.embedNonce + 1 },
                        }));
                      } else {
                        void loadYouTubeHomeOrSearch(
                          win.id,
                          activeTab.id,
                          activeTab.ytState.category,
                          activeTab.ytState.searchDraft
                        );
                      }
                    } else if (activeTab.searchQuery) {
                      void runSearchInTab(
                        win.id,
                        activeTab.id,
                        activeTab.searchQuery,
                        activeTab.searchEngine,
                        activeTab.searchAiMode,
                        activeTab.kind === 'discover' ? 'discover' : 'search'
                      );
                    }
                  }}
                  aria-label="Reload page"
                  className="sm:hidden p-1.5 rounded-full hover:bg-white/10 shrink-0 opacity-85"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      activeTab.loading || (activeTab.kind === 'youtube' && activeTab.ytState.loading)
                        ? 'animate-spin'
                        : ''
                    }`}
                  />
                </button>
              )}

              {/* Voice Language Toggle + Mic */}
              <button
                type="button"
                onClick={() => setVoiceLang((l) => (l === 'en-US' ? 'hi-IN' : 'en-US'))}
                title="Voice Language: English or Hindi"
                className="hidden md:inline-flex px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold shrink-0"
              >
                {voiceLang === 'hi-IN' ? 'HI' : 'EN'}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleVoiceSearch((spoken) => {
                    setAddressDrafts((prev) => ({ ...prev, [win.id]: spoken }));
                    void navigateTabToUrl(win.id, activeTab.id, spoken);
                  })
                }
                title={`Voice Search (${voiceLang === 'hi-IN' ? 'Hindi' : 'English'})`}
                aria-label="Voice Search"
                className={`p-1.5 rounded-full hover:bg-white/10 shrink-0 ${
                  listeningMic ? 'text-red-400 animate-pulse' : 'opacity-80'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
              </button>

              {/* Bookmark star */}
              {activeTab.url && (
                <button
                  type="button"
                  onClick={() => toggleBookmark(activeTab.url, activeTab.title)}
                  title={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
                  className="hidden sm:inline-flex p-1.5 rounded-full hover:bg-white/10 shrink-0"
                >
                  {isBookmarked ? (
                    <BookmarkCheck className="w-3.5 h-3.5 text-blue-400" />
                  ) : (
                    <Star className="w-3.5 h-3.5 opacity-70" />
                  )}
                </button>
              )}

              {/* QR Share / Open Button */}
              {activeTab.url && (
                <button
                  type="button"
                  onClick={() => {
                    setFocusedWindowId(win.id);
                    setQrModalOpen(true);
                  }}
                  title="Open Website QR Code"
                  aria-label="QR Code for page"
                  className="hidden lg:inline-flex p-1.5 rounded-full hover:bg-white/10 shrink-0"
                >
                  <QrCode className="w-3.5 h-3.5 opacity-75" />
                </button>
              )}

              {/* AI Mode Pill inside Omnibox */}
              <button
                type="button"
                onClick={() => {
                  const nextAi = !win.aiModeDefault;
                  updateWindowState(win.id, (w) => ({ ...w, aiModeDefault: nextAi }));
                  if (addressValue.trim()) {
                    void navigateTabToUrl(win.id, activeTab.id, addressValue, {
                      aiModeOverride: nextAi,
                    });
                  }
                }}
                className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  win.aiModeDefault || activeTab.searchAiMode
                    ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white'
                    : 'bg-white/10 hover:bg-white/20'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>AI Mode</span>
              </button>
            </div>
          </form>

          {/* Right Chrome Icons (Safety Shield, Vault, Incognito, Tab Counter Grid [N], Downloads, Cookies, Video Player, 3-Dot Menu) */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setFocusedWindowId(win.id);
                setProductivityTab('safety');
                setProductivityOpen(true);
              }}
              title={
                urlSafetyInfo?.status === 'unsafe'
                  ? 'Unsafe URL Warning — Inspect Safety Shield'
                  : urlSafetyInfo?.status === 'caution'
                    ? 'Caution Notice — Click to inspect'
                    : `Privacy, Safety Shield & DoH (${blockedTrackerCount} blocked)`
              }
              aria-label="Safety Shield and DoH"
              className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold hover:bg-white/10 ${
                urlSafetyInfo?.status === 'unsafe'
                  ? 'text-red-400'
                  : urlSafetyInfo?.status === 'caution'
                    ? 'text-amber-400'
                    : adBlockEnabled
                      ? 'text-emerald-400'
                      : 'text-slate-400'
              }`}
            >
              {urlSafetyInfo?.status === 'unsafe' ? (
                <ShieldAlert className="w-3.5 h-3.5" />
              ) : (
                <Shield className="w-3.5 h-3.5" />
              )}
              {blockedTrackerCount > 0 && <span>{blockedTrackerCount}</span>}
            </button>

            <button
              type="button"
              onClick={() => {
                setFocusedWindowId(win.id);
                setProductivityTab('vault');
                setProductivityOpen(true);
              }}
              title="Encrypted Password & Passkey Vault (AES-256-GCM)"
              aria-label="Encrypted Vault"
              className="hidden md:inline-flex p-1.5 rounded-full hover:bg-white/10 text-sky-300"
            >
              <KeyRound className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => handleCreateWindow(true)}
              title="New Incognito Window"
              aria-label="New Incognito Window"
              className={`hidden sm:inline-flex p-1.5 rounded-full hover:bg-white/10 ${
                win.isIncognito ? 'text-violet-400' : ''
              }`}
            >
              <EyeOff className="w-4 h-4" />
            </button>

            {/* Tab Grid Switcher Badge [ N ] */}
            <button
              type="button"
              onClick={() => {
                setFocusedWindowId(win.id);
                setTabGridFilter(win.isIncognito ? 'incognito' : 'regular');
                setTabGridOpen(true);
              }}
              title="Switch Tabs & Windows"
              aria-label="Tab switcher"
              className="w-7 h-7 rounded-lg border border-current/40 text-[11px] font-bold tabular-nums flex items-center justify-center hover:bg-white/10"
            >
              {win.tabs.length}
            </button>

            <button
              type="button"
              onClick={() => {
                setFocusedWindowId(win.id);
                setDownloadsDrawerOpen(true);
              }}
              title="Downloads Manager"
              aria-label="Downloads Manager"
              className="hidden sm:inline-flex relative p-1.5 rounded-full hover:bg-white/10"
            >
              <Download className="w-4 h-4" />
              {downloadsList.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-blue-500 text-white text-[9px] font-bold tabular-nums flex items-center justify-center">
                  {downloadsList.length > 9 ? '9+' : downloadsList.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setFocusedWindowId(win.id);
                setSiteDataOpen(true);
                void loadSiteDataForSession(win.isIncognito);
              }}
              title="Cookies & Site Data"
              aria-label="Cookies & Site Data"
              className="hidden sm:inline-flex p-1.5 rounded-full hover:bg-white/10"
            >
              <Cookie className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => handleOpenNewTab(win.id, 'player')}
              title="Integrated Video Player"
              aria-label="Integrated Video Player"
              className="hidden sm:inline-flex p-1.5 rounded-full hover:bg-white/10"
            >
              <Film className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setFocusedWindowId(win.id);
                setGmailHubOpen(true);
              }}
              title={firebaseUser?.email ? `Gmail Account: ${firebaseUser.email}` : 'Gmail ID Login & Sign Up'}
              aria-label="Gmail ID Login and Sign Up"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-[11px] font-semibold text-red-200 shrink-0"
            >
              <Mail className="w-3.5 h-3.5 text-red-400" />
              <span className="hidden lg:inline">
                {firebaseUser?.email ? 'Gmail ID' : 'Gmail Login'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              title={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
              aria-label="Full screen browser"
              className="hidden sm:inline-flex md:hidden p-1.5 rounded-full hover:bg-white/10"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setFocusedWindowId(win.id);
                setMenuDrawerOpen((p) => !p);
              }}
              title="Browser Menu"
              aria-label="Browser menu"
              className="p-1.5 rounded-full hover:bg-white/10"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        </div>
        )}
        {(activeTab.loading || (activeTab.kind === 'youtube' && activeTab.ytState.loading)) && (
          <div className="h-0.5 w-full bg-slate-800/80 overflow-hidden shrink-0">
            <div className="h-full w-2/3 bg-gradient-to-r from-sky-400 via-blue-500 to-violet-500 animate-pulse" />
          </div>
        )}

        {/* MOBILE BACKGROUND PLAYING / QUICK TAB BAR (only shown on < md when not split and >1 tab open) */}
        {!isFullHalfScreen && !splitWin && win.tabs.length > 1 && (
          <div
            className={`md:hidden flex items-center gap-1.5 px-2.5 py-1.5 border-b overflow-x-auto text-[11px] ${winChromeTopBg}`}
          >
            {win.tabs.map((tab) => {
              const isTabActive = tab.id === activeTab.id;
              const isPlaying = tabHasActivePlayback(tab);
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFocusedWindowId(win.id);
                    setWindows((prev) =>
                      prev.map((w) => (w.id === win.id ? { ...w, activeTabId: tab.id } : w))
                    );
                    setAddressDrafts((prev) => ({
                      ...prev,
                      [win.id]: tab.kind === 'search' ? tab.searchQuery : tab.url || '',
                    }));
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full max-w-[155px] whitespace-nowrap shrink-0 ${
                    isTabActive
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'bg-white/10 text-slate-200'
                  }`}
                >
                  {isPlaying && <Volume2 className="w-3 h-3 text-emerald-400 shrink-0" />}
                  <span className="truncate">{tab.title}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleOpenNewTab(win.id, 'newtab')}
              aria-label="Open new tab"
              className="p-1 rounded-full bg-white/10 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* DESKTOP BOOKMARKS BAR */}
        {!isFullHalfScreen && showBookmarksBar && (
          <div
            className={`hidden md:flex items-center gap-1 px-3 py-1 border-b overflow-x-auto text-[11px] ${winChromeTopBg}`}
          >
            <button
              type="button"
              onClick={() =>
                updateTabInWindow(win.id, activeTab.id, (t) => ({
                  ...t,
                  kind: 'newtab',
                  url: '',
                  title: 'New Tab',
                  playerMediaId: null,
                  ytState: { ...t.ytState, activeVideo: null },
                }))
              }
              className="p-1 rounded hover:bg-white/10 shrink-0"
              title="Apps & Speed Dial"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void navigateTabToUrl(win.id, activeTab.id, COPILOT_URL)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-white/10 whitespace-nowrap shrink-0"
            >
              <Bot className="w-3 h-3 text-sky-400" />
              <span>Copilot</span>
            </button>
            <button
              type="button"
              onClick={() => void navigateTabToUrl(win.id, activeTab.id, GMAIL_INBOX_URL)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-white/10 whitespace-nowrap shrink-0"
            >
              <Mail className="w-3 h-3 text-red-400" />
              <span>Gmail</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenNewTab(win.id, 'discover')}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-white/10 whitespace-nowrap shrink-0"
            >
              <Newspaper className="w-3 h-3 text-sky-400" />
              <span>News</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenNewTab(win.id, 'player')}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-white/10 whitespace-nowrap shrink-0"
            >
              <Film className="w-3 h-3 text-rose-400" />
              <span>Video Player</span>
            </button>
            {bookmarks.slice(0, 7).map((bm) => (
              <button
                key={bm.id}
                type="button"
                onClick={() => void navigateTabToUrl(win.id, activeTab.id, bm.url)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                <Globe className="w-3 h-3 opacity-70" />
                <span className="max-w-[110px] truncate">{bm.title}</span>
              </button>
            ))}
            {backgroundPlayingTabs.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const target = backgroundPlayingTabs[0];
                  setWindows((prev) =>
                    prev.map((w) => (w.id === win.id ? { ...w, activeTabId: target.id } : w))
                  );
                }}
                className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-semibold whitespace-nowrap shrink-0"
              >
                <Volume2 className="w-3 h-3" />
                <span className="max-w-[130px] truncate">{backgroundPlayingTabs[0].title}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setFocusedWindowId(win.id);
                setBookmarksModalOpen(true);
              }}
              className={`${backgroundPlayingTabs.length > 0 ? '' : 'ml-auto'} inline-flex items-center gap-1 text-[11px] opacity-85 hover:underline whitespace-nowrap shrink-0`}
            >
              <Folder className="w-3 h-3" />
              <span>Bookmark Folders</span>
            </button>
          </div>
        )}

        {/* FIND IN PAGE BAR (Ctrl+F) */}
        {findOpen && isWinFocused && (
          <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-700 flex items-center gap-2 text-xs text-slate-100 shrink-0">
            <Search className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <input
              type="text"
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder="Find text on current page / reader / AI summary..."
              autoFocus
              className="flex-1 bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1 text-xs focus:outline-none focus:border-blue-500"
            />
            {findQuery.trim() && (
              <span className="text-[11px] font-mono tabular-nums text-sky-300 shrink-0">
                {(() => {
                  const hay = [
                    activeTab.title,
                    activeTab.inspected?.description || '',
                    ...(activeTab.inspected?.paragraphs || []),
                    activeTab.searchData?.aiOverview?.summary || '',
                  ]
                    .join(' ')
                    .toLowerCase();
                  const needle = findQuery.trim().toLowerCase();
                  if (!needle) return '0 matches';
                  let count = 0;
                  let idx = hay.indexOf(needle);
                  while (idx !== -1 && count < 99) {
                    count++;
                    idx = hay.indexOf(needle, idx + needle.length);
                  }
                  return `${count}${count >= 99 ? '+' : ''} matches`;
                })()}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setFindOpen(false);
                setFindQuery('');
              }}
              className="p-1 rounded hover:bg-slate-800 text-slate-400"
              aria-label="Close find bar"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* TAB VIEWPORT CONTENT WITH OPTIONAL VERTICAL TABS SIDEBAR */}
        <div className="flex-1 min-h-0 flex overflow-hidden relative">
          {verticalTabs && !isFullHalfScreen && (
            <aside className="hidden md:flex w-52 shrink-0 flex-col border-r border-slate-800 bg-[#0c1120] text-slate-200 overflow-y-auto p-2 gap-1">
              <div className="flex items-center justify-between px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <span>Vertical Tabs ({win.tabs.length})</span>
                <button
                  type="button"
                  onClick={() => handleOpenNewTab(win.id, 'newtab')}
                  className="p-0.5 rounded hover:bg-slate-800 text-sky-400"
                  title="New Tab"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {win.tabs.map((tab) => {
                const isTabActive = tab.id === activeTab.id;
                return (
                  <div
                    key={tab.id}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs cursor-pointer ${
                      isTabActive
                        ? 'bg-blue-600/25 text-white border border-blue-500/40 font-semibold'
                        : 'hover:bg-slate-800/70 text-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedWindowId(win.id);
                        setWindows((prev) =>
                          prev.map((w) =>
                            w.id === win.id
                              ? {
                                  ...w,
                                  activeTabId: tab.id,
                                  tabs: w.tabs.map((t) =>
                                    t.id === tab.id
                                      ? { ...t, suspended: false, lastActiveAt: Date.now() }
                                      : t
                                  ),
                                }
                              : w
                          )
                        );
                      }}
                      className="flex-1 min-w-0 text-left truncate"
                    >
                      {tab.suspended ? `💤 ${tab.title}` : tab.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCloseTab(win.id, tab.id)}
                      className="p-0.5 rounded hover:bg-slate-700 opacity-70 hover:opacity-100"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
              {closedTabs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const latest = closedTabs[0];
                    setClosedTabs((prev) => prev.slice(1));
                    handleOpenNewTab(win.id, 'web', latest.url);
                  }}
                  className="mt-auto inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-700 text-[11px] text-sky-300"
                >
                  <RotateCcw className="w-3 h-3 shrink-0" />
                  <span className="truncate">Reopen {closedTabs[0].title}</span>
                </button>
              )}
            </aside>
          )}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden relative">
          {win.tabs.map((tab) => {
            const isTabActive = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                aria-hidden={!isTabActive}
                className={
                  isTabActive
                    ? 'flex-1 min-h-0 flex flex-col overflow-hidden relative'
                    : 'pointer-events-none opacity-0 fixed -left-[9999px] top-0 w-[960px] h-[540px] overflow-hidden'
                }
              >
                {renderTabBody(win, tab)}
              </div>
            );
          })}

          {/* FLOATING RELOAD FAB ON MOBILE (hidden on live web pages so site buttons are never covered) */}
          {!isFullHalfScreen &&
            (activeTab.kind === 'youtube' ||
              activeTab.kind === 'search' ||
              activeTab.kind === 'discover') && (
            <button
              type="button"
              onClick={() => {
                if (activeTab.kind === 'youtube') {
                  if (activeTab.ytState.activeVideo) {
                    updateTabInWindow(win.id, activeTab.id, (t) => ({
                      ...t,
                      ytState: { ...t.ytState, embedNonce: t.ytState.embedNonce + 1 },
                    }));
                  } else {
                    void loadYouTubeHomeOrSearch(
                      win.id,
                      activeTab.id,
                      activeTab.ytState.category,
                      activeTab.ytState.searchDraft
                    );
                  }
                } else if (activeTab.searchQuery) {
                  void runSearchInTab(
                    win.id,
                    activeTab.id,
                    activeTab.searchQuery,
                    activeTab.searchEngine,
                    activeTab.searchAiMode,
                    activeTab.kind === 'discover' ? 'discover' : 'search'
                  );
                }
              }}
              aria-label="Reload current view"
              className="md:hidden absolute bottom-4 right-4 z-20 w-11 h-11 rounded-full bg-slate-800/90 border border-slate-600 text-white shadow-lg flex items-center justify-center"
            >
              <RefreshCw
                className={`w-4 h-4 ${
                  activeTab.loading || (activeTab.kind === 'youtube' && activeTab.ytState.loading)
                    ? 'animate-spin'
                    : ''
                }`}
              />
            </button>
          )}
          </div>
        </div>

        {/* MOBILE BOTTOM NAVIGATION BAR (hidden during active webpage browsing so phone screen opens full-height) */}
        {!isFullHalfScreen && activeTab.kind !== 'web' && (
        <div
          className={`md:hidden border-t px-2 py-1.5 grid grid-cols-5 gap-1 text-[10px] font-medium shrink-0 ${winChromeTopBg}`}
        >
          <button
            type="button"
            onClick={() => handleOpenNewTab(win.id, 'discover')}
            className={`flex flex-col items-center gap-0.5 py-1 rounded-lg ${
              activeTab.kind === 'discover' ? 'text-blue-400' : 'opacity-80'
            }`}
          >
            <Newspaper className="w-4 h-4" />
            <span>News</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void runSearchInTab(
                win.id,
                activeTab.id,
                'free online browser games html5 poki',
                win.preferredEngine
              )
            }
            className="flex flex-col items-center gap-0.5 py-1 rounded-lg opacity-80"
          >
            <Gamepad2 className="w-4 h-4" />
            <span>Games</span>
          </button>
          <button
            type="button"
            onClick={() =>
              updateTabInWindow(win.id, activeTab.id, (t) => ({
                ...t,
                kind: 'newtab',
                url: '',
                playerMediaId: null,
                ytState: { ...t.ytState, activeVideo: null },
              }))
            }
            className={`flex flex-col items-center gap-0.5 py-1 rounded-lg ${
              activeTab.kind === 'search' ? 'text-blue-400' : 'opacity-80'
            }`}
          >
            <Search className="w-4 h-4" />
            <span>Search</span>
          </button>
          <button
            type="button"
            onClick={() => {
              updateTabInWindow(win.id, activeTab.id, (t) => ({
                ...t,
                kind: 'newtab',
                url: '',
                title: win.isIncognito ? 'Incognito Tab' : 'New Tab',
                playerMediaId: null,
                ytState: { ...t.ytState, activeVideo: null },
              }));
              setAddressDrafts((prev) => ({ ...prev, [win.id]: '' }));
            }}
            className={`flex flex-col items-center gap-0.5 py-1 rounded-lg ${
              activeTab.kind === 'newtab' ? 'text-blue-400' : 'opacity-80'
            }`}
          >
            <Home className="w-4 h-4" />
            <span>Home</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenNewTab(win.id, 'player')}
            className={`flex flex-col items-center gap-0.5 py-1 rounded-lg ${
              activeTab.kind === 'player' ? 'text-blue-400' : 'opacity-80'
            }`}
          >
            <FolderOpen className="w-4 h-4" />
            <span>Files</span>
          </button>
        </div>
        )}
      </section>
    );
  };

  const tabGridWindows = windows.filter((w) =>
    tabGridFilter === 'incognito' ? w.isIncognito : !w.isIncognito
  );

  return (
    <div
      ref={rootContainerRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col bg-[#0b0d14] overflow-hidden'
          : 'flex-1 min-h-0 w-full flex flex-col bg-[#0b0d14] overflow-hidden relative'
      }
    >
      {/* Split-Screen Windows Quick Control Bar */}
      {splitWin && (
        <div className="shrink-0 px-3 py-1.5 border-b border-slate-800 bg-[#121622] text-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-bold text-blue-400">
              <Columns2 className="w-3.5 h-3.5" />
              <span>Split Windows</span>
            </span>
            {(
              [
                { id: '50-50', label: '50 / 50' },
                { id: '65-35', label: '65 / 35' },
                { id: '35-65', label: '35 / 65' },
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSplitRatio(r.id)}
                className={`px-2 py-0.5 rounded font-semibold ${
                  splitRatio === r.id ? 'bg-blue-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                }`}
              >
                {r.label}
              </button>
            ))}
            <button
              type="button"
              onClick={handleSwapSplitWindows}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium"
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span>Swap</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleApplySplitPreset('browser_video')}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
            >
              <Film className="w-3 h-3 text-rose-400" />
              <span>Browser + Video</span>
            </button>
            <button
              type="button"
              onClick={() => setSplitWindowId(null)}
              className="px-2 py-0.5 rounded border border-slate-700 hover:bg-slate-800 text-slate-300"
            >
              Close Split
            </button>
          </div>
        </div>
      )}

      {/* Active Window(s): Powerful Resizable Split-Screen Windows */}
      <div
        className={
          splitWin
            ? splitRatio === '65-35'
              ? 'flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1.85fr_1fr] overflow-hidden'
              : splitRatio === '35-65'
                ? 'flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1fr_1.85fr] overflow-hidden'
                : 'flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 overflow-hidden'
            : 'flex-1 min-h-0 flex flex-col overflow-hidden'
        }
      >
        {primaryWin && renderBrowserWindow(primaryWin, false)}
        {splitWin && renderBrowserWindow(splitWin, true)}
      </div>

      {/* 3-DOT OVERFLOW MENU DRAWER */}
      {menuDrawerOpen && focusedWin && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
          <div
            className="flex-1"
            onClick={() => setMenuDrawerOpen(false)}
          />
          <aside className="w-72 max-w-[85vw] h-full bg-[#1a1d26] text-slate-100 border-l border-slate-800 flex flex-col overflow-y-auto shadow-2xl">
            {/* User & Gmail Account Header */}
            <div className="px-4 py-4 border-b border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                    <User className="w-4 h-4 text-slate-300" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{userLabel}</p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {firebaseUser?.email || 'Not signed in with Gmail'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuDrawerOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    const targetTab = focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) || focusedWin.tabs[0];
                    setMenuDrawerOpen(false);
                    if (targetTab) void navigateTabToUrl(focusedWin.id, targetTab.id, GMAIL_LOGIN_URL);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold inline-flex items-center justify-center gap-1"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Gmail Login</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetTab = focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) || focusedWin.tabs[0];
                    setMenuDrawerOpen(false);
                    if (targetTab) void navigateTabToUrl(focusedWin.id, targetTab.id, GMAIL_SIGNUP_URL);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 font-semibold inline-flex items-center justify-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Gmail Sign Up</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  setGmailHubOpen(true);
                }}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 text-center"
              >
                Manage Gmail &amp; M2M Google Account
              </button>
            </div>

            <div className="p-2 space-y-1 text-xs">
              <button
                type="button"
                onClick={() => handleOpenNewTab(focusedWin.id, 'newtab')}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <Plus className="w-4 h-4 text-slate-400" />
                <span>New tab</span>
              </button>
              <button
                type="button"
                onClick={() => handleCreateWindow(true)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <EyeOff className="w-4 h-4 text-violet-400" />
                <span>Open new incognito tab</span>
              </button>
              <button
                type="button"
                onClick={() => handleCreateWindow(false)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <Globe className="w-4 h-4 text-blue-400" />
                <span>New window</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleToggleSplitView(focusedWin.id);
                  setMenuDrawerOpen(false);
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <span className="flex items-center gap-3">
                  <Columns2 className="w-4 h-4 text-sky-400" />
                  <span>{splitWin ? 'Exit split windows' : 'Split screen windows'}</span>
                </span>
                {splitWin && <span className="text-[10px] font-semibold text-blue-400">ON</span>}
              </button>

              <div className="my-1 border-t border-slate-800" />

              <button
                type="button"
                onClick={() => {
                  const activeTab =
                    focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) ||
                    focusedWin.tabs[0];
                  setMenuDrawerOpen(false);
                  if (activeTab) void navigateTabToUrl(focusedWin.id, activeTab.id, COPILOT_URL);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <Bot className="w-4 h-4 text-sky-400" />
                <span>Microsoft Copilot</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleApplySplitPreset('browser_video');
                  setMenuDrawerOpen(false);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <Film className="w-4 h-4 text-rose-400" />
                <span>Split: Browser + Video Player</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  setAiDrawerOpen(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <Sparkles className="w-4 h-4 text-violet-400" />
                <span>M2M Browser AI (Summarize / Translate)</span>
              </button>

              <div className="my-1 border-t border-slate-800" />

              <button
                type="button"
                onClick={() => handleOpenNewTab(focusedWin.id, 'history')}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <History className="w-4 h-4 text-slate-400" />
                <span>History</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  setBookmarksModalOpen(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <Folder className="w-4 h-4 text-blue-400" />
                <span>Bookmark Folders &amp; Saved Sites</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  setDownloadsDrawerOpen(true);
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <span className="flex items-center gap-3">
                  <Download className="w-4 h-4 text-blue-400" />
                  <span>Downloads Manager</span>
                </span>
                {downloadsList.length > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-blue-400">
                    {downloadsList.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  setProductivityTab('workspaces');
                  setProductivityOpen(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <Layers className="w-4 h-4 text-sky-400" />
                <span>Workspaces, Reading &amp; Performance</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  setProductivityTab('vault');
                  setProductivityOpen(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <KeyRound className="w-4 h-4 text-blue-400" />
                <span>Encrypted Password &amp; Passkey Vault</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  setFindOpen(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <Search className="w-4 h-4 text-slate-300" />
                <span>Find text on page (Ctrl+F)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  setQrModalOpen(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <QrCode className="w-4 h-4 text-sky-400" />
                <span>QR Code Website Share</span>
              </button>
              {closedTabs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const latest = closedTabs[0];
                    setClosedTabs((prev) => prev.slice(1));
                    setMenuDrawerOpen(false);
                    handleOpenNewTab(focusedWin.id, 'web', latest.url);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
                >
                  <RotateCcw className="w-4 h-4 text-emerald-400" />
                  <span>Reopen closed tab ({closedTabs.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  setPermissionsModalOpen(true);
                  void loadSiteDataForSession(focusedWin.isIncognito);
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <span className="flex items-center gap-3">
                  <Shield className="w-4 h-4 text-emerald-400" />
                  <span>Permissions, Ad Shield &amp; Sync</span>
                </span>
                {blockedTrackerCount > 0 && (
                  <span className="text-[11px] font-mono text-emerald-400">{blockedTrackerCount}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  setArchitectureModalOpen(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <Cpu className="w-4 h-4 text-sky-400" />
                <span>Browser Engine &amp; Native Architecture</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  setSiteDataOpen(true);
                  void loadSiteDataForSession(focusedWin.isIncognito);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <Cookie className="w-4 h-4 text-amber-400" />
                <span>Cookies &amp; Site Data</span>
              </button>
              <button
                type="button"
                onClick={() => void handleToggleSafeBrowsing()}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <span className="flex items-center gap-3">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Fast &amp; Safe Browsing</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    safeBrowsing ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {safeBrowsing ? 'ON' : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleOpenBrowserLocation()}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <span className="flex items-center gap-3">
                  <MapPin className="w-4 h-4 text-blue-400" />
                  <span>Location Permission</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    locationPermState === 'granted'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {locationPermState === 'granted' ? 'OPEN' : 'ALLOW'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenNewTab(focusedWin.id, 'player')}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <FolderOpen className="w-4 h-4 text-slate-400" />
                <span>Files &amp; Media Queue</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenNewTab(focusedWin.id, 'player')}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800 text-left"
              >
                <Tv className="w-4 h-4 text-slate-400" />
                <span>My videos</span>
              </button>

              <div className="my-1 border-t border-slate-800" />

              <button
                type="button"
                onClick={() =>
                  setTheme((t) => (t === 'light' ? 'cosmic' : 'light'))
                }
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-800"
              >
                <span className="flex items-center gap-3">
                  {theme === 'light' ? (
                    <Sun className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Moon className="w-4 h-4 text-slate-400" />
                  )}
                  <span>Dark mode</span>
                </span>
                <span className="text-[11px] font-semibold text-blue-400">
                  {theme === 'light' ? 'Off' : 'On'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTextModeOnly((p) => !p)}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-800"
              >
                <span className="flex items-center gap-3">
                  <FileText className="w-4 h-4 text-slate-400" />
                  <span>Text mode</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    textModeOnly ? 'bg-blue-600 text-white' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {textModeOnly ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setTheme((t) =>
                    t === 'cosmic' ? 'midnight' : t === 'midnight' ? 'light' : 'cosmic'
                  )
                }
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-800"
              >
                <span className="flex items-center gap-3">
                  <Palette className="w-4 h-4 text-slate-400" />
                  <span>Themes</span>
                </span>
                <span className="text-[11px] capitalize text-slate-400">{theme}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  void toggleFullscreen();
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-800"
              >
                <span className="flex items-center gap-3">
                  <Settings className="w-4 h-4 text-slate-400" />
                  <span>Full screen view</span>
                </span>
                <span className="text-[11px] text-blue-400">
                  {isFullscreen ? 'Exit' : 'Enter'}
                </span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* TAB SWITCHER GRID OVERLAY */}
      {tabGridOpen && focusedWin && (
        <div className="fixed inset-0 z-50 bg-black text-slate-100 flex flex-col">
          {/* Top Regular vs Incognito Switcher Pill */}
          <div className="px-4 py-4 flex items-center justify-between">
            <div className="w-8" />
            <div className="inline-flex items-center gap-1 p-1 rounded-full bg-slate-900 border border-slate-700">
              <button
                type="button"
                onClick={() => setTabGridFilter('regular')}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-bold ${
                  tabGridFilter === 'regular' ? 'bg-slate-700 text-white' : 'text-slate-400'
                }`}
              >
                <span className="w-5 h-5 rounded border border-current flex items-center justify-center text-[10px]">
                  {windows
                    .filter((w) => !w.isIncognito)
                    .reduce((acc, w) => acc + w.tabs.length, 0)}
                </span>
                <span>Tabs</span>
              </button>
              <button
                type="button"
                onClick={() => setTabGridFilter('incognito')}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-bold ${
                  tabGridFilter === 'incognito' ? 'bg-violet-700 text-white' : 'text-slate-400'
                }`}
              >
                <EyeOff className="w-4 h-4" />
                <span>Incognito</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setMenuDrawerOpen(true)}
              className="p-2 rounded-full hover:bg-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>

          {/* 2-Column Visual Tab Preview Grid */}
          <div className="flex-1 overflow-y-auto px-4 pb-6">
            {tabGridWindows.length === 0 ? (
              <div className="max-w-sm mx-auto mt-16 p-6 rounded-2xl border border-slate-800 bg-slate-900/60 text-center space-y-3">
                <EyeOff className="w-8 h-8 text-violet-400 mx-auto" />
                <p className="text-sm font-semibold">No Incognito Windows Open</p>
                <button
                  type="button"
                  onClick={() => handleCreateWindow(true)}
                  className="px-4 py-2 rounded-full bg-violet-700 text-white text-xs font-semibold"
                >
                  Open Incognito Window
                </button>
              </div>
            ) : (
              <div className="max-w-4xl mx-auto grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {tabGridWindows.flatMap((w) =>
                  w.tabs.map((tab) => {
                    const isCurrent = w.id === focusedWin.id && tab.id === w.activeTabId;
                    const isPlaying = tabHasActivePlayback(tab);
                    const selectGridTab = () => {
                      setFocusedWindowId(w.id);
                      if (!splitWin || (w.id !== primaryWin?.id && w.id !== splitWin?.id)) {
                        setPrimaryWindowId(w.id);
                      }
                      setWindows((prev) =>
                        prev.map((winItem) =>
                          winItem.id === w.id
                            ? { ...winItem, activeTabId: tab.id }
                            : winItem
                        )
                      );
                      setTabGridOpen(false);
                    };
                    return (
                      <div
                        key={tab.id}
                        className={`rounded-2xl overflow-hidden border-2 bg-slate-900 flex flex-col transition-all ${
                          isCurrent ? 'border-blue-500 shadow-lg shadow-blue-900/30' : 'border-slate-800'
                        }`}
                      >
                        <div className="px-3 py-2 bg-slate-800/80 flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={selectGridTab}
                            className="flex-1 min-w-0 flex items-center gap-1.5 text-left"
                          >
                            {isPlaying ? (
                              <Volume2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                            ) : (
                              <Home className="w-3.5 h-3.5 shrink-0 opacity-80" />
                            )}
                            <span className="truncate font-semibold">{tab.title}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCloseTab(w.id, tab.id)}
                            aria-label="Close tab"
                            className="p-0.5 rounded hover:bg-slate-700"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={selectGridTab}
                          className="h-36 p-3 text-left flex flex-col justify-between bg-[#141720] hover:bg-[#1b1f2b]"
                        >
                          <span className="text-[11px] font-mono text-slate-400 truncate">
                            {tab.url || tab.searchQuery || (w.isIncognito ? 'Incognito' : 'Start Page')}
                          </span>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-blue-400 font-semibold truncate">
                              {w.title}
                            </span>
                            {isPlaying && (
                              <span className="text-[10px] font-semibold text-emerald-400 shrink-0">
                                Playing
                              </span>
                            )}
                          </div>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Bottom Tab Grid Bar */}
          <div className="px-6 py-4 border-t border-slate-900 flex items-center justify-between max-w-md mx-auto w-full">
            <button
              type="button"
              onClick={() => setTabGridOpen(false)}
              aria-label="Close tab switcher"
              className="p-2.5 rounded-full hover:bg-slate-900"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (tabGridFilter === 'incognito') {
                  handleCreateWindow(true);
                } else {
                  handleOpenNewTab(focusedWin.id, 'newtab');
                }
              }}
              aria-label="New tab"
              className="w-12 h-12 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shadow-lg"
            >
              <Plus className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (tabGridFilter === 'incognito') {
                  handleCloseAllIncognito();
                } else if (windows.length > 1) {
                  handleCloseWindow(focusedWin.id);
                }
              }}
              aria-label="Close window or wipe incognito"
              className="p-2.5 rounded-full hover:bg-slate-900 text-slate-400 hover:text-red-400"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* ADD SHORTCUT MODAL */}
      {addShortcutOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleanUrl = looksLikeDomainOrUrl(newShortcutUrl);
              if (!cleanUrl || !newShortcutName.trim()) return;
              setShortcuts((prev) => [
                ...prev,
                {
                  id: makeUid('sc'),
                  name: newShortcutName.trim().slice(0, 20),
                  url: cleanUrl,
                  badge: newShortcutName.trim().slice(0, 2).toUpperCase(),
                  badgeBg: 'bg-blue-600 text-white',
                },
              ]);
              setNewShortcutName('');
              setNewShortcutUrl('');
              setAddShortcutOpen(false);
            }}
            className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Add Shortcut</h3>
              <button
                type="button"
                onClick={() => setAddShortcutOpen(false)}
                className="p-1 rounded hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-300">Name</span>
              <input
                type="text"
                required
                value={newShortcutName}
                onChange={(e) => setNewShortcutName(e.target.value)}
                placeholder="e.g. X, Reddit, Hotstar"
                className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-white"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-300">Website URL</span>
              <input
                type="text"
                required
                value={newShortcutUrl}
                onChange={(e) => setNewShortcutUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-white"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddShortcutOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Save Shortcut
              </button>
            </div>
          </form>
        </div>
      )}
      {/* DOWNLOADS MANAGER DRAWER */}
      {downloadsDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
          <div className="flex-1" onClick={() => setDownloadsDrawerOpen(false)} />
          <aside className="w-96 max-w-[92vw] h-full bg-[#141720] text-slate-100 border-l border-slate-800 flex flex-col shadow-2xl">
            <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-blue-400" />
                <h3 className="text-sm font-bold">Downloads</h3>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  ({downloadsList.length})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {downloadsList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDownloadsList([])}
                    className="px-2 py-1 rounded-lg border border-slate-700 hover:bg-slate-800 text-[11px] text-slate-300"
                  >
                    Clear List
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDownloadsDrawerOpen(false)}
                  aria-label="Close downloads"
                  className="p-1.5 rounded-lg hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualDownloadUrl.trim()) return;
                triggerUniversalDownload(manualDownloadUrl, Boolean(focusedWin?.isIncognito));
                setManualDownloadUrl('');
              }}
              className="p-3 border-b border-slate-800 space-y-2 bg-slate-900/50"
            >
              <label className="block text-[11px] font-semibold text-slate-300">
                Download Any File / PDF / APK / Video / Audio URL
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="url"
                  value={manualDownloadUrl}
                  onChange={(e) => setManualDownloadUrl(e.target.value)}
                  placeholder="https://example.com/file.pdf"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Save
                </button>
              </div>
            </form>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {downloadsList.length === 0 ? (
                <div className="py-12 text-center space-y-2 text-xs text-slate-400">
                  <FileDown className="w-8 h-8 mx-auto text-slate-600" />
                  <p className="font-semibold text-slate-300">No browser downloads yet</p>
                  <p>
                    Click any download link on a webpage, tap Download in the toolbar, or paste a direct file URL above.
                  </p>
                </div>
              ) : (
                downloadsList.map((dl) => (
                  <div
                    key={dl.id}
                    className="p-3 rounded-xl border border-slate-800 bg-slate-900/70 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{dl.filename}</p>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {dl.host} · {new Date(dl.startedAt).toLocaleTimeString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDownloadsList((prev) => prev.filter((item) => item.id !== dl.id))
                        }
                        aria-label="Remove download record"
                        className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-red-400 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={dl.downloadUrl}
                        download={dl.filename}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold whitespace-nowrap"
                      >
                        <Download className="w-3 h-3" />
                        <span>Download Again</span>
                      </a>
                      {focusedWin && (
                        <button
                          type="button"
                          onClick={() => {
                            const activeTab =
                              focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) ||
                              focusedWin.tabs[0];
                            if (activeTab) {
                              void handleAddMediaUrl(dl.url, focusedWin.id, dl.filename);
                              setDownloadsDrawerOpen(false);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-[11px] font-medium text-slate-200 whitespace-nowrap"
                        >
                          Open in Player
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* COOKIES & SITE DATA MANAGER MODAL */}
      {siteDataOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] rounded-2xl border border-slate-700 bg-[#141720] text-slate-100 flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Cookie className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-bold">Cookies &amp; Site Data</h3>
                  <p className="text-[11px] text-slate-400">
                    Inspect and clear isolated browser cookies, localStorage, and sessionStorage
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadSiteDataForSession(false)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                    !siteDataTargetIncognito
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-700 text-slate-300'
                  }`}
                >
                  Regular
                </button>
                <button
                  type="button"
                  onClick={() => void loadSiteDataForSession(true)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                    siteDataTargetIncognito
                      ? 'bg-violet-600 text-white'
                      : 'border border-slate-700 text-slate-300'
                  }`}
                >
                  Incognito
                </button>
                <button
                  type="button"
                  onClick={() => setSiteDataOpen(false)}
                  aria-label="Close site data modal"
                  className="p-1.5 rounded-lg hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {siteDataError && (
                <div className="p-3 rounded-lg border border-red-800 bg-red-950/50 text-xs text-red-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{siteDataError}</span>
                </div>
              )}

              {siteDataLoading && !siteDataPayload ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading stored cookies and origin storage...</span>
                </div>
              ) : siteDataPayload ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-800 bg-slate-900/60">
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <span className="font-mono tabular-nums">
                        <strong className="text-white">{siteDataPayload.cookies.length}</strong> Cookies
                      </span>
                      <span className="font-mono tabular-nums">
                        <strong className="text-white">{siteDataPayload.storage.length}</strong> Site Origins
                      </span>
                      <span className="font-mono tabular-nums">
                        <strong className="text-white">{browsingHistory.length}</strong> History Items
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={siteDataLoading}
                        onClick={() =>
                          void clearSiteDataEntry({ clearCookies: true, clearStorage: true })
                        }
                        className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-600 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                      >
                        Clear All Cookies &amp; Storage
                      </button>
                      <button
                        type="button"
                        onClick={() => setBrowsingHistory([])}
                        className="px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
                      >
                        Clear History
                      </button>
                    </div>
                  </div>

                  {/* Site Storage Origins */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5" />
                      <span>Site Storage (localStorage &amp; sessionStorage)</span>
                    </h4>
                    {siteDataPayload.storage.length === 0 ? (
                      <p className="text-xs text-slate-400 p-3 rounded-lg border border-slate-800 bg-slate-900/40">
                        No persistent site storage recorded in this session yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {siteDataPayload.storage.map((st) => (
                          <div
                            key={st.origin}
                            className="p-3 rounded-xl border border-slate-800 bg-slate-900/60 flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-white truncate">{st.origin}</p>
                              <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                                {st.localCount} local keys · {st.sessionCount} session keys
                              </p>
                              {st.localKeys.length > 0 && (
                                <p className="text-[11px] text-slate-400 truncate mt-1">
                                  Keys: {st.localKeys.slice(0, 6).join(', ')}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void clearSiteDataEntry({
                                  origin: st.origin,
                                  clearCookies: false,
                                  clearStorage: true,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg border border-slate-700 hover:bg-red-950/60 hover:text-red-300 text-[11px] shrink-0"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Cookies List */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <Cookie className="w-3.5 h-3.5" />
                      <span>Stored Cookies</span>
                    </h4>
                    {siteDataPayload.cookies.length === 0 ? (
                      <p className="text-xs text-slate-400 p-3 rounded-lg border border-slate-800 bg-slate-900/40">
                        No cookies stored in this session yet. Visit any website to inspect its cookies here.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {siteDataPayload.cookies.map((ck) => (
                          <div
                            key={ck.key}
                            className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/50 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-white">{ck.name}</span>
                                <span className="text-[11px] font-mono text-blue-400">
                                  {ck.domain}
                                </span>
                                {ck.httpOnly && (
                                  <span className="text-[10px] font-mono text-amber-400">
                                    HttpOnly
                                  </span>
                                )}
                                {ck.secure && (
                                  <span className="text-[10px] font-mono text-emerald-400">
                                    Secure
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                                {ck.valuePreview || '(empty)'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void clearSiteDataEntry({
                                  domain: ck.domain,
                                  clearCookies: true,
                                  clearStorage: false,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg border border-slate-700 hover:bg-red-950/60 hover:text-red-300 text-[11px] whitespace-nowrap shrink-0"
                            >
                              Clear Domain
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* GMAIL ID LOGIN & GOOGLE SIGN UP HUB MODAL */}
      {gmailHubOpen && focusedWin && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#141720] text-slate-100 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-red-600 text-white flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold">Gmail ID Login &amp; Sign Up</h3>
                  <p className="text-[11px] text-slate-400">
                    Sign in to Gmail, create a new Gmail ID, or sync your M2M Google account
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGmailHubOpen(false)}
                aria-label="Close Gmail account hub"
                className="p-1.5 rounded-lg hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {googleAuthError && (
              <div className="p-3 rounded-xl border border-red-800 bg-red-950/50 text-xs text-red-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{googleAuthError}</span>
              </div>
            )}

            {/* M2M App Google Account Section */}
            <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/70 space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                M2M App Account (Google ID)
              </p>
              {firebaseUser ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      {firebaseUser.displayName || 'M2M User'}
                    </p>
                    <p className="text-[11px] text-emerald-400 truncate">{firebaseUser.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs text-slate-200 shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={googleAuthBusy}
                    onClick={() => void handleM2mGoogleSignIn()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 text-xs font-bold disabled:opacity-60"
                  >
                    {googleAuthBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                        G
                      </span>
                    )}
                    <span>Continue with Google (Gmail ID Login)</span>
                  </button>
                  {onOpenAuth && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setGmailHubOpen(false);
                          onOpenAuth('login');
                        }}
                        className="px-3 py-2 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-semibold"
                      >
                        Email Login
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGmailHubOpen(false);
                          onOpenAuth('signup');
                        }}
                        className="px-3 py-2 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-semibold"
                      >
                        M2M Sign Up
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Web Browser Gmail Actions */}
            <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/70 space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Web Browser Gmail &amp; Google Account
              </p>
              <div className="grid grid-cols-1 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    const activeTab =
                      focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) ||
                      focusedWin.tabs[0];
                    setGmailHubOpen(false);
                    if (activeTab) {
                      void navigateTabToUrl(focusedWin.id, activeTab.id, GMAIL_LOGIN_URL);
                    }
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold"
                >
                  <span className="inline-flex items-center gap-2">
                    <LogIn className="w-4 h-4" />
                    <span>Sign In to Gmail (In Browser)</span>
                  </span>
                  <span className="text-[10px] opacity-85">accounts.google.com</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const activeTab =
                      focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) ||
                      focusedWin.tabs[0];
                    setGmailHubOpen(false);
                    if (activeTab) {
                      void navigateTabToUrl(focusedWin.id, activeTab.id, GMAIL_SIGNUP_URL);
                    }
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-semibold"
                >
                  <span className="inline-flex items-center gap-2">
                    <UserPlus className="w-4 h-4" />
                    <span>Create New Gmail ID (Sign Up)</span>
                  </span>
                  <span className="text-[10px] opacity-85">Free Google ID</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const activeTab =
                      focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) ||
                      focusedWin.tabs[0];
                    setGmailHubOpen(false);
                    if (activeTab) {
                      void navigateTabToUrl(focusedWin.id, activeTab.id, GMAIL_INBOX_URL);
                    }
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-700 hover:bg-slate-800 font-semibold"
                >
                  <span className="inline-flex items-center gap-2">
                    <Mail className="w-4 h-4 text-red-400" />
                    <span>Open Gmail Inbox</span>
                  </span>
                  <span className="text-[10px] text-slate-400">mail.google.com</span>
                </button>
              </div>

              <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>If Google security blocks embedded frame:</span>
                <div className="flex items-center gap-2">
                  <a
                    href={GMAIL_LOGIN_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-400 hover:underline font-semibold"
                  >
                    <span>Login in Tab</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={GMAIL_SIGNUP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-400 hover:underline font-semibold"
                  >
                    <span>Sign Up in Tab</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* M2M BROWSER AI SIDE DRAWER */}
      {focusedWin && (
        <BrowserAiDrawer
          isOpen={aiDrawerOpen}
          onClose={() => setAiDrawerOpen(false)}
          pageTitle={
            (focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) || focusedWin.tabs[0])
              ?.title || 'M2M Browser'
          }
          pageUrl={
            (focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) || focusedWin.tabs[0])
              ?.url || ''
          }
          pageText={(() => {
            const tab =
              focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) ||
              focusedWin.tabs[0];
            if (!tab) return '';
            if (tab.inspected) {
              return [tab.inspected.description, ...tab.inspected.paragraphs].join('\n\n');
            }
            if (tab.searchData?.aiOverview?.summary) {
              return tab.searchData.aiOverview.summary;
            }
            return '';
          })()}
          openTabs={focusedWin.tabs
            .filter((t) => t.url || t.inspected || t.searchData?.aiOverview?.summary)
            .map((t) => ({
              id: t.id,
              title: t.title,
              url: t.url || '',
              excerpt: t.inspected
                ? [t.inspected.description, ...t.inspected.paragraphs.slice(0, 2)].join(' ')
                : t.searchData?.aiOverview?.summary || '',
            }))}
          onOpenAuth={onOpenAuth}
          onOpenBilling={onOpenBilling}
        />
      )}

      {/* BOOKMARK FOLDERS & SAVED WEBSITES MODAL */}
      {focusedWin && (
        <BrowserBookmarksModal
          isOpen={bookmarksModalOpen}
          onClose={() => setBookmarksModalOpen(false)}
          bookmarks={bookmarks.map((b) => ({
            ...b,
            folder: b.folder || 'Saved Websites',
          }))}
          cloudSynced={Boolean(firebaseUser)}
          activeTabUrl={
            (focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) || focusedWin.tabs[0])
              ?.url || ''
          }
          activeTabTitle={
            (focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) || focusedWin.tabs[0])
              ?.title || ''
          }
          onOpenBookmark={(url) => {
            const tab =
              focusedWin.tabs.find((t) => t.id === focusedWin.activeTabId) ||
              focusedWin.tabs[0];
            if (tab) void navigateTabToUrl(focusedWin.id, tab.id, url);
          }}
          onSaveBookmark={(entry) => handleSaveBookmarkWithFolder(entry)}
          onDeleteBookmark={(id) => handleDeleteBookmarkById(id)}
        />
      )}

      {/* WEBSITE PERMISSIONS, AD SHIELD & CLOUD SYNC MODAL */}
      {focusedWin && (
        <BrowserPermissionsModal
          isOpen={permissionsModalOpen}
          onClose={() => setPermissionsModalOpen(false)}
          permissions={permissions}
          onTogglePermission={(key) =>
            setPermissions((prev) => ({ ...prev, [key]: !prev[key] }))
          }
          locationPermState={locationPermState}
          onRequestBrowserLocation={() => void handleOpenBrowserLocation()}
          adBlockEnabled={adBlockEnabled}
          onToggleAdBlock={() => {
            setAdBlockEnabled((prev) => !prev);
            void handleToggleSafeBrowsing();
          }}
          blockedTrackerCount={blockedTrackerCount}
          syncHistoryEnabled={syncHistoryEnabled}
          onToggleSyncHistory={() => setSyncHistoryEnabled((prev) => !prev)}
          isSignedIn={Boolean(firebaseUser)}
          isIncognitoFocused={focusedWin.isIncognito}
          onClearLocalHistory={() => setBrowsingHistory([])}
          onClearCloudHistory={() => {
            if (firebaseUser?.uid) {
              void clearCloudBrowserHistory(firebaseUser.uid).catch(() => {});
            }
          }}
          onClearCookiesAndStorage={() => {
            void clearSiteDataEntry({ clearCookies: true, clearStorage: true });
          }}
          onClearDownloads={() => setDownloadsList([])}
        />
      )}

      {/* PRODUCTIVITY SUITE, VAULT, READING/PDF, PERFORMANCE & SAFETY MODAL */}
      {focusedWin && (
        <BrowserProductivityModal
          isOpen={productivityOpen}
          initialTab={productivityTab}
          onClose={() => setProductivityOpen(false)}
          activeUrl={focusedActiveUrl}
          activeTitle={focusedActiveTab?.title || 'M2M Browser'}
          activeTextExcerpt={
            focusedActiveTab?.inspected
              ? [focusedActiveTab.inspected.description, ...focusedActiveTab.inspected.paragraphs].join('\n\n')
              : focusedActiveTab?.searchData?.aiOverview?.summary || ''
          }
          openTabs={focusedWin.tabs.map((t) => ({
            id: t.id,
            title: t.title,
            url: t.url || '',
            suspended: t.suspended,
            responseTimeMs: t.responseTimeMs,
          }))}
          closedTabs={closedTabs}
          verticalTabs={verticalTabs}
          onToggleVerticalTabs={() => setVerticalTabs((v) => !v)}
          autoSuspendMinutes={autoSuspendMinutes}
          onChangeAutoSuspendMinutes={setAutoSuspendMinutes}
          lowDataMode={lowDataMode}
          onToggleLowDataMode={() => {
            setLowDataMode((prev) => {
              const next = !prev;
              setTextModeOnly(next);
              return next;
            });
          }}
          blockedTrackerCount={blockedTrackerCount}
          dohEnabled={dohEnabled}
          onToggleDoh={() => setDohEnabled((d) => !d)}
          bookmarksForExport={bookmarks.map((b) => ({
            title: b.title,
            url: b.url,
            folder: b.folder || 'Saved Websites',
          }))}
          onRestoreClosedTab={(entry) => {
            setClosedTabs((prev) => prev.filter((c) => c.id !== entry.id));
            handleOpenNewTab(focusedWin.id, 'web', entry.url);
          }}
          onLoadWorkspaceTabs={(tabs) => {
            tabs.forEach((t, idx) => {
              if (idx === 0 && focusedActiveTab && !focusedActiveTab.url) {
                void navigateTabToUrl(focusedWin.id, focusedActiveTab.id, t.url);
              } else {
                handleOpenNewTab(focusedWin.id, 'web', t.url);
              }
            });
          }}
          onImportBookmarks={async (items) => {
            items.slice(0, 60).forEach((item) => {
              handleSaveBookmarkWithFolder(item);
            });
          }}
          onClearLocalAndSessionData={async () => {
            setBrowsingHistory([]);
            setDownloadsList([]);
            setClosedTabs([]);
            if (firebaseUser?.uid) {
              await clearCloudBrowserHistory(firebaseUser.uid).catch(() => {});
            }
            await clearSiteDataEntry({ clearCookies: true, clearStorage: true });
          }}
          onOpenUrlInTab={(url) => handleOpenNewTab(focusedWin.id, 'web', url)}
        />
      )}

      {/* QR CODE WEBSITE OPENER MODAL */}
      {qrModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-2xl border border-slate-700 bg-[#0b1020] text-slate-100 p-5 text-center space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <QrCode className="w-4 h-4 text-sky-400" />
                <span>Open on Phone / Tablet</span>
              </h3>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="p-1 rounded hover:bg-slate-800 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {qrDataUrl && (
              <div className="bg-white p-3 rounded-xl inline-block mx-auto">
                <img src={qrDataUrl} alt="Website QR Code" className="w-44 h-44" />
              </div>
            )}
            <p className="text-[11px] text-slate-400 break-all line-clamp-2">
              {focusedActiveUrl || 'https://m2mai.online'}
            </p>
          </div>
        </div>
      )}

      {/* BROWSER ENGINE & NATIVE ARCHITECTURE MODAL */}
      <BrowserArchitectureModal
        isOpen={architectureModalOpen}
        onClose={() => setArchitectureModalOpen(false)}
      />
    </div>
  );
}
