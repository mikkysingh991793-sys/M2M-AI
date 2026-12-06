import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Columns2,
  ExternalLink,
  EyeOff,
  Film,
  Globe,
  History,
  Home,
  LayoutGrid,
  Loader2,
  Lock,
  Monitor,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Smartphone,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  IntegratedVideoPlayer,
  type IntegratedMediaItem,
} from './IntegratedVideoPlayer';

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
}

type TabKind = 'newtab' | 'web' | 'player' | 'history' | 'bookmarks';
type WebViewMode = 'proxy' | 'live' | 'reader';

interface ProxySessionInfo {
  sessionId: string;
  sig: string;
  isIncognito: boolean;
  uaMode: 'mobile' | 'desktop';
}

interface BrowserTab {
  id: string;
  title: string;
  kind: TabKind;
  url: string;
  historyStack: string[];
  historyIndex: number;
  loading: boolean;
  error: string | null;
  inspected: InspectedWebPage | null;
  viewMode: WebViewMode;
  reloadNonce: number;
}

interface BrowserWindowState {
  id: string;
  title: string;
  isIncognito: boolean;
  tabs: BrowserTab[];
  activeTabId: string;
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
  createdAt: number;
}

const HISTORY_STORAGE_KEY = 'm2m_browser_history_v1';
const BOOKMARKS_STORAGE_KEY = 'm2m_browser_bookmarks_v1';

const SPEED_DIAL_SITES: Array<{
  name: string;
  url: string;
  category: string;
  note: string;
}> = [
  {
    name: 'Instagram Login',
    url: 'https://www.instagram.com/accounts/login/',
    category: 'Social',
    note: 'Open & Sign In Inside App',
  },
  {
    name: 'Instagram',
    url: 'https://www.instagram.com/',
    category: 'Social',
    note: 'Explore, Reels & Profiles',
  },
  {
    name: 'Facebook',
    url: 'https://m.facebook.com/',
    category: 'Social',
    note: 'Mobile Web & Login In-App',
  },
  {
    name: 'TikTok',
    url: 'https://www.tiktok.com/',
    category: 'Social Video',
    note: 'Browse & Watch Inside App',
  },
  {
    name: 'Web Search',
    url: 'https://html.duckduckgo.com/html/',
    category: 'Search',
    note: 'Search Websites Live In-App',
  },
  {
    name: 'YouTube',
    url: 'https://www.youtube.com',
    category: 'Video',
    note: 'Videos & Integrated Player',
  },
  {
    name: 'Wikipedia',
    url: 'https://en.wikipedia.org/wiki/Main_Page',
    category: 'Knowledge',
    note: 'Interactive Encyclopedia',
  },
  {
    name: 'Internet Archive',
    url: 'https://archive.org',
    category: 'Media & Web',
    note: 'Videos, Books & Web',
  },
];

const DEFAULT_BOOKMARKS: BrowserBookmarkItem[] = [
  {
    id: 'bm_wiki',
    url: 'https://en.wikipedia.org/wiki/Main_Page',
    title: 'Wikipedia',
    createdAt: 1700000000000,
  },
  {
    id: 'bm_ig',
    url: 'https://www.instagram.com',
    title: 'Instagram',
    createdAt: 1700000000001,
  },
  {
    id: 'bm_fb',
    url: 'https://www.facebook.com',
    title: 'Facebook',
    createdAt: 1700000000002,
  },
  {
    id: 'bm_tiktok',
    url: 'https://www.tiktok.com',
    title: 'TikTok',
    createdAt: 1700000000003,
  },
];

function makeUid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function isSafeHttpUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeOmniboxInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return isSafeHttpUrl(trimmed) ? trimmed : '';
  }
  // Reject non-http protocols like javascript:, data:, file:
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return '';
  }
  // Looks like a domain/hostname (e.g., instagram.com, tiktok.com/@user, localhost blocked server-side)
  if (!/\s/.test(trimmed) && /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}([/:?#].*)?$/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  // Treat plain text as a live DuckDuckGo HTML web search URL
  return `https://html.duckduckgo.com/html/?q=${encodeURIComponent(trimmed)}`;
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
    if (host === 'youtu.be' || host.endsWith('youtube.com')) {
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
          embedUrl: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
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

function createTab(kind: TabKind = 'newtab', url = '', title?: string): BrowserTab {
  const defaultTitle =
    kind === 'player'
      ? 'Video Player'
      : kind === 'history'
        ? 'History'
        : kind === 'bookmarks'
          ? 'Bookmarks'
          : title || 'New Tab';
  return {
    id: makeUid('tab'),
    title: defaultTitle,
    kind,
    url,
    historyStack: url ? [url] : [],
    historyIndex: url ? 0 : -1,
    loading: false,
    error: null,
    inspected: null,
    viewMode: 'proxy',
    reloadNonce: 0,
  };
}

function createWindow(isIncognito: boolean, indexNum: number): BrowserWindowState {
  const firstTab = createTab('newtab', '', isIncognito ? 'Incognito Tab' : 'New Tab');
  return {
    id: makeUid('win'),
    title: isIncognito ? `Incognito ${indexNum}` : `Window ${indexNum}`,
    isIncognito,
    tabs: [firstTab],
    activeTabId: firstTab.id,
  };
}

export function WebBrowserWorkspace() {
  const [windows, setWindows] = useState<BrowserWindowState[]>(() => [
    createWindow(false, 1),
  ]);
  const [activeWindowId, setActiveWindowId] = useState<string>(() => '');
  const [splitWindowId, setSplitWindowId] = useState<string | null>(null);
  const [showBookmarksBar, setShowBookmarksBar] = useState(true);
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [uaMode, setUaMode] = useState<'mobile' | 'desktop'>('mobile');
  const [zoomPct, setZoomPct] = useState<90 | 100 | 115>(100);

  // Isolated proxy sessions for Regular vs Incognito browsing
  const [regularProxySession, setRegularProxySession] = useState<ProxySessionInfo | null>(null);
  const [incognitoProxySession, setIncognitoProxySession] = useState<ProxySessionInfo | null>(null);
  const regularSessionPromiseRef = useRef<Promise<ProxySessionInfo> | null>(null);
  const incognitoSessionPromiseRef = useRef<Promise<ProxySessionInfo> | null>(null);
  const iframeRefs = useRef<Record<string, HTMLIFrameElement | null>>({});

  // Regular browsing history & bookmarks (Incognito windows never write to these)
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
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_BOOKMARKS;
    } catch {
      return DEFAULT_BOOKMARKS;
    }
  });

  // Integrated Video Player shared queue
  const [mediaQueue, setMediaQueue] = useState<IntegratedMediaItem[]>([]);
  const [activeMediaId, setActiveMediaId] = useState<string | null>(null);
  const blobUrlsRef = useRef<string[]>([]);

  // Address bar drafts keyed by windowId
  const [addressDrafts, setAddressDrafts] = useState<Record<string, string>>({});
  const [historyFilter, setHistoryFilter] = useState('');

  // Ensure activeWindowId always points to a valid window
  const resolvedActiveWindowId = useMemo(() => {
    if (windows.some((w) => w.id === activeWindowId)) return activeWindowId;
    return windows[0]?.id || '';
  }, [windows, activeWindowId]);

  const ensureProxySession = useCallback(
    async (isIncognito: boolean): Promise<ProxySessionInfo> => {
      if (isIncognito && incognitoProxySession) return incognitoProxySession;
      if (!isIncognito && regularProxySession) return regularProxySession;

      const existingRef = isIncognito ? incognitoSessionPromiseRef : regularSessionPromiseRef;
      if (existingRef.current) return existingRef.current;

      const promise = (async () => {
        const resp = await fetch('/api/browser/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isIncognito, uaMode }),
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
        existingRef.current = null;
      }
    },
    [incognitoProxySession, regularProxySession, uaMode]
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
    return () => {
      blobUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const activeMediaItem = useMemo(
    () => mediaQueue.find((m) => m.id === activeMediaId) || mediaQueue[0] || null,
    [mediaQueue, activeMediaId]
  );

  const enqueueAndPlayMedia = useCallback(
    (item: Omit<IntegratedMediaItem, 'id' | 'addedAt'>, openPlayerTabInWindowId?: string) => {
      const newItem: IntegratedMediaItem = {
        ...item,
        id: makeUid('media'),
        addedAt: Date.now(),
      };
      setMediaQueue((prev) => {
        const filtered = prev.filter((m) => m.playableUrl !== newItem.playableUrl);
        return [newItem, ...filtered].slice(0, 40);
      });
      setActiveMediaId(newItem.id);

      if (openPlayerTabInWindowId) {
        setWindows((prev) =>
          prev.map((win) => {
            if (win.id !== openPlayerTabInWindowId) return win;
            const existingPlayerTab = win.tabs.find((t) => t.kind === 'player');
            if (existingPlayerTab) {
              return { ...win, activeTabId: existingPlayerTab.id };
            }
            const nextTab = createTab('player', '', 'Video Player');
            return {
              ...win,
              tabs: [...win.tabs, nextTab],
              activeTabId: nextTab.id,
            };
          })
        );
      }
    },
    []
  );

  const handleAddMediaUrl = useCallback(
    (rawUrl: string, targetWindowId?: string) => {
      const normalized = normalizeOmniboxInput(rawUrl);
      if (!normalized) return;
      const resolved = clientResolveMedia(normalized);
      if (resolved) {
        enqueueAndPlayMedia(
          {
            title:
              resolved.platform === 'direct_video' || resolved.platform === 'direct_audio'
                ? normalized.split('/').pop()?.split('?')[0] || 'Media Stream'
                : `${resolved.label}`,
            sourceUrl: normalized,
            playableUrl: resolved.embedUrl,
            kind:
              resolved.platform === 'direct_video'
                ? 'html_video'
                : resolved.platform === 'direct_audio'
                  ? 'html_audio'
                  : 'embed',
            platformLabel: resolved.label,
          },
          targetWindowId
        );
      } else {
        // Attempt direct HTML5 video stream
        enqueueAndPlayMedia(
          {
            title: normalized.split('/').pop()?.split('?')[0] || normalized,
            sourceUrl: normalized,
            playableUrl: normalized,
            kind: 'html_video',
            platformLabel: 'Video URL',
          },
          targetWindowId
        );
      }
    },
    [enqueueAndPlayMedia]
  );

  const handleAddLocalMediaFiles = useCallback(
    (files: FileList) => {
      const list = Array.from(files).slice(0, 10);
      list.forEach((file, idx) => {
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
        setMediaQueue((prev) => [item, ...prev].slice(0, 40));
        if (idx === 0) {
          setActiveMediaId(item.id);
        }
      });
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

  const navigateTabToUrl = useCallback(
    async (
      windowId: string,
      tabId: string,
      rawInput: string,
      options?: { pushHistory?: boolean; targetHistoryIndex?: number }
    ) => {
      const normalized = normalizeOmniboxInput(rawInput);
      if (!normalized) {
        updateTabInWindow(windowId, tabId, (t) => ({
          ...t,
          error: 'Only valid http:// or https:// web addresses and search terms are supported.',
        }));
        return;
      }

      const targetWin = windows.find((w) => w.id === windowId);
      const isIncognito = Boolean(targetWin?.isIncognito);
      const existingTab = targetWin?.tabs.find((t) => t.id === tabId);
      const currentMode: WebViewMode = existingTab?.viewMode || 'proxy';

      setAddressDrafts((prev) => ({ ...prev, [windowId]: normalized }));

      let safeHost = normalized;
      try {
        safeHost = new URL(normalized).hostname.replace(/^www\./, '');
      } catch {
        // keep normalized
      }

      updateTabInWindow(windowId, tabId, (t) => {
        const nextStack =
          options?.pushHistory === false
            ? t.historyStack
            : [...t.historyStack.slice(0, t.historyIndex + 1), normalized];
        const nextIdx =
          typeof options?.targetHistoryIndex === 'number'
            ? options.targetHistoryIndex
            : nextStack.length - 1;
        return {
          ...t,
          kind: 'web',
          url: normalized,
          title: safeHost,
          historyStack: nextStack,
          historyIndex: nextIdx,
          loading: true,
          error: null,
          reloadNonce: t.reloadNonce + 1,
        };
      });

      // Ensure isolated proxy session is ready for In-App Browser rendering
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

      // Record visit to regular History only in non-Incognito windows
      if (!isIncognito) {
        setBrowsingHistory((prev) => {
          const nextEntry: BrowserHistoryEntry = {
            id: makeUid('hist'),
            url: normalized,
            title: safeHost,
            visitedAt: Date.now(),
          };
          const deduped = prev.filter(
            (item) => !(item.url === nextEntry.url && Date.now() - item.visitedAt < 60_000)
          );
          return [nextEntry, ...deduped].slice(0, 120);
        });
      }

      if (currentMode === 'reader') {
        await inspectTabReaderData(windowId, tabId, normalized);
      }
    },
    [windows, updateTabInWindow, ensureProxySession, inspectTabReaderData]
  );

  const handleOpenNewTab = useCallback(
    (windowId: string, kind: TabKind = 'newtab', initialUrl?: string) => {
      const tab = createTab(kind, initialUrl || '');
      setWindows((prev) =>
        prev.map((w) =>
          w.id === windowId
            ? { ...w, tabs: [...w.tabs, tab], activeTabId: tab.id }
            : w
        )
      );
      setAddressDrafts((prev) => ({ ...prev, [windowId]: initialUrl || '' }));
      if (initialUrl) {
        setTimeout(() => {
          void navigateTabToUrl(windowId, tab.id, initialUrl);
        }, 0);
      }
    },
    [navigateTabToUrl]
  );

  // Sync URL, title, and window.open events emitted safely by proxied pages inside the sandboxed iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        __m2mBrowser?: boolean;
        type?: 'loaded' | 'nav' | 'title' | 'open_tab';
        url?: string;
        title?: string;
      } | null;
      if (!data || data.__m2mBrowser !== true) return;

      // Match the exact source iframe element to find windowId + tabId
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

      const safeTitle =
        typeof data.title === 'string' && data.title.trim()
          ? data.title.trim().slice(0, 80)
          : '';
      const nextUrl =
        typeof data.url === 'string' && isSafeHttpUrl(data.url) ? data.url : '';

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
  }, [windows, updateTabInWindow, handleOpenNewTab]);

  const handleCloseTab = (windowId: string, tabId: string) => {
    delete iframeRefs.current[tabId];
    setWindows((prev) =>
      prev.map((w) => {
        if (w.id !== windowId) return w;
        if (w.tabs.length <= 1) {
          const fresh = createTab('newtab', '', w.isIncognito ? 'Incognito Tab' : 'New Tab');
          return { ...w, tabs: [fresh], activeTabId: fresh.id };
        }
        const idx = w.tabs.findIndex((t) => t.id === tabId);
        const remaining = w.tabs.filter((t) => t.id !== tabId);
        const nextActive =
          w.activeTabId === tabId
            ? remaining[Math.max(0, idx - 1)]?.id || remaining[0].id
            : w.activeTabId;
        return { ...w, tabs: remaining, activeTabId: nextActive };
      })
    );
  };

  const handleCreateWindow = (isIncognito: boolean) => {
    const countOfType = windows.filter((w) => w.isIncognito === isIncognito).length + 1;
    const nextWin = createWindow(isIncognito, countOfType);
    setWindows((prev) => [...prev, nextWin]);
    setActiveWindowId(nextWin.id);
    setAddressDrafts((prev) => ({ ...prev, [nextWin.id]: '' }));
    void ensureProxySession(isIncognito).catch(() => {});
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
      if (activeWindowId === windowId && next[0]) {
        setActiveWindowId(next[0].id);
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
        const fresh = createWindow(false, 1);
        setActiveWindowId(fresh.id);
        setSplitWindowId(null);
        return [fresh];
      }
      if (splitWindowId && prev.find((w) => w.id === splitWindowId)?.isIncognito) {
        setSplitWindowId(null);
      }
      if (!regular.some((w) => w.id === resolvedActiveWindowId)) {
        setActiveWindowId(regular[0].id);
      }
      return regular;
    });
  };

  const handleToggleUaMode = async (nextUa: 'mobile' | 'desktop') => {
    setUaMode(nextUa);
    const targets = [regularProxySession, incognitoProxySession].filter(
      (s): s is ProxySessionInfo => Boolean(s)
    );
    await Promise.all(
      targets.map((s) =>
        fetch('/api/browser/session', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: s.sessionId, sig: s.sig, uaMode: nextUa }),
        }).catch(() => {})
      )
    );
    setWindows((prev) =>
      prev.map((w) => ({
        ...w,
        tabs: w.tabs.map((t) =>
          t.id === w.activeTabId && t.kind === 'web'
            ? { ...t, reloadNonce: t.reloadNonce + 1, loading: true }
            : t
        ),
      }))
    );
  };

  const toggleBookmark = (url: string, title: string) => {
    if (!isSafeHttpUrl(url)) return;
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.url === url);
      if (exists) {
        return prev.filter((b) => b.url !== url);
      }
      return [{ id: makeUid('bm'), url, title: title || url, createdAt: Date.now() }, ...prev];
    });
  };

  const renderBrowserWindow = (win: BrowserWindowState, isSecondarySplit = false) => {
    const activeTab = win.tabs.find((t) => t.id === win.activeTabId) || win.tabs[0];
    const addressValue =
      addressDrafts[win.id] !== undefined ? addressDrafts[win.id] : activeTab.url || '';
    const canGoBack = activeTab.historyIndex > 0;
    const canGoForward = activeTab.historyIndex < activeTab.historyStack.length - 1;
    const isBookmarked = Boolean(
      activeTab.url && bookmarks.some((b) => b.url === activeTab.url)
    );
    const localMediaCandidate =
      activeTab.inspected?.embedSuggestion ||
      (activeTab.url ? clientResolveMedia(activeTab.url) : null);
    const activeProxySession = win.isIncognito ? incognitoProxySession : regularProxySession;
    const proxiedSrc =
      activeProxySession && isSafeHttpUrl(activeTab.url)
        ? `/api/browser/p?ctx=${encodeURIComponent(
            activeProxySession.sessionId
          )}&sig=${encodeURIComponent(activeProxySession.sig)}&u=${encodeURIComponent(
            activeTab.url
          )}`
        : '';

    return (
      <section
        key={win.id}
        onClick={() => setActiveWindowId(win.id)}
        className={`flex-1 min-w-0 min-h-0 flex flex-col border-slate-200 dark:border-slate-800 ${
          isSecondarySplit ? 'border-t lg:border-t-0 lg:border-l' : ''
        } ${
          win.isIncognito
            ? 'bg-slate-950 text-slate-100'
            : 'bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100'
        }`}
      >
        {/* Tab Strip */}
        <div
          className={`px-2 pt-2 flex items-center gap-1 border-b overflow-x-auto ${
            win.isIncognito
              ? 'bg-slate-900 border-slate-800'
              : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800'
          }`}
        >
          {win.isIncognito && (
            <span className="inline-flex items-center gap-1 px-2 py-1 mr-1 text-[11px] font-semibold text-violet-300 whitespace-nowrap shrink-0">
              <EyeOff className="w-3.5 h-3.5" />
              <span>Incognito</span>
            </span>
          )}

          {win.tabs.map((tab) => {
            const isTabActive = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                className={`group flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 rounded-t-lg text-xs max-w-[180px] min-w-[96px] border-t border-x transition-colors ${
                  isTabActive
                    ? win.isIncognito
                      ? 'bg-slate-950 border-slate-700 text-white font-semibold'
                      : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold'
                    : win.isIncognito
                      ? 'border-transparent text-slate-400 hover:bg-slate-800/70'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setWindows((prev) =>
                      prev.map((w) => (w.id === win.id ? { ...w, activeTabId: tab.id } : w))
                    );
                    setAddressDrafts((prev) => ({ ...prev, [win.id]: tab.url || '' }));
                  }}
                  className="flex-1 min-w-0 flex items-center gap-1.5 text-left"
                >
                  {tab.loading ? (
                    <Loader2 className="w-3 h-3 animate-spin shrink-0 text-blue-500" />
                  ) : tab.kind === 'player' ? (
                    <Film className="w-3 h-3 shrink-0 text-blue-500" />
                  ) : tab.kind === 'history' ? (
                    <History className="w-3 h-3 shrink-0" />
                  ) : tab.kind === 'bookmarks' ? (
                    <Bookmark className="w-3 h-3 shrink-0" />
                  ) : (
                    <Globe className="w-3 h-3 shrink-0 opacity-75" />
                  )}
                  <span className="truncate">{tab.title}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCloseTab(win.id, tab.id)}
                  aria-label={`Close tab ${tab.title}`}
                  className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 opacity-70 hover:opacity-100 shrink-0"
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
            title="New Tab"
            className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Navigation & Omnibox Row */}
        <div
          className={`px-3 py-2 border-b flex flex-wrap items-center gap-1.5 ${
            win.isIncognito
              ? 'bg-slate-950 border-slate-800'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center gap-0.5">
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
              className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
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
              className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (activeTab.kind === 'web' && activeTab.url) {
                  updateTabInWindow(win.id, activeTab.id, (t) => ({
                    ...t,
                    reloadNonce: t.reloadNonce + 1,
                  }));
                  void navigateTabToUrl(win.id, activeTab.id, activeTab.url, {
                    pushHistory: false,
                    targetHistoryIndex: activeTab.historyIndex,
                  });
                }
              }}
              aria-label="Reload page"
              className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${activeTab.loading ? 'animate-spin' : ''}`} />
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
                }));
                setAddressDrafts((prev) => ({ ...prev, [win.id]: '' }));
              }}
              aria-label="Home / Speed Dial"
              className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Home className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Omnibox URL / Search Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!addressValue.trim()) return;
              void navigateTabToUrl(win.id, activeTab.id, addressValue);
            }}
            className="flex-1 min-w-[200px] flex items-center gap-1.5"
          >
            <div className="relative flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                {win.isIncognito ? (
                  <EyeOff className="w-3.5 h-3.5 text-violet-400" />
                ) : activeTab.url.startsWith('https://') ? (
                  <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
              </span>
              <input
                type="text"
                value={addressValue}
                onChange={(e) =>
                  setAddressDrafts((prev) => ({ ...prev, [win.id]: e.target.value }))
                }
                placeholder={
                  win.isIncognito
                    ? 'Private search or enter URL (instagram.com, tiktok.com, facebook.com)...'
                    : 'Enter website URL (instagram.com, facebook.com, tiktok.com...) or search'
                }
                aria-label="Browser address bar"
                className={`w-full pl-8 pr-8 py-1.5 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                  win.isIncognito
                    ? 'bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                }`}
              />
              {activeTab.url && (
                <button
                  type="button"
                  onClick={() => toggleBookmark(activeTab.url, activeTab.title)}
                  title={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
                  aria-label="Toggle bookmark"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800"
                >
                  {isBookmarked ? (
                    <BookmarkCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <Star className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Go
            </button>
          </form>

          {/* Browser Utility Buttons */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleOpenNewTab(win.id, 'player')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap ${
                activeTab.kind === 'player'
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Video Player</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenNewTab(win.id, 'history')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap ${
                activeTab.kind === 'history'
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span className="hidden md:inline">History</span>
            </button>

            <button
              type="button"
              onClick={() => setShowBookmarksBar((p) => !p)}
              title="Toggle Bookmarks Bar"
              aria-label="Toggle Bookmarks Bar"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Bookmarks Bar */}
        {showBookmarksBar && bookmarks.length > 0 && (
          <div
            className={`px-3 py-1.5 border-b flex items-center gap-1.5 overflow-x-auto text-[11px] ${
              win.isIncognito
                ? 'bg-slate-900/60 border-slate-800 text-slate-300'
                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {bookmarks.slice(0, 10).map((bm) => (
              <button
                key={bm.id}
                type="button"
                onClick={() => void navigateTabToUrl(win.id, activeTab.id, bm.url)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Globe className="w-3 h-3 opacity-60" />
                <span className="max-w-[120px] truncate">{bm.title}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleOpenNewTab(win.id, 'bookmarks')}
              className="ml-auto text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Manage Bookmarks
            </button>
          </div>
        )}

        {/* Tab Viewport */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {activeTab.kind === 'newtab' ? (
            <div className="flex-1 overflow-y-auto p-5 sm:p-8">
              <div className="max-w-4xl mx-auto space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold">
                      {win.isIncognito
                        ? 'Incognito Private Browsing'
                        : 'M2M Web Browser & Integrated Media'}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {win.isIncognito
                        ? 'Pages visited inside Incognito windows are never saved to your History.'
                        : 'Open websites, Instagram, Facebook, TikTok, or paste any video URL to play directly in the Integrated Video Player.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenNewTab(win.id, 'player')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Open Video Player</span>
                  </button>
                </div>

                {/* Speed Dial Tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {SPEED_DIAL_SITES.map((site) => (
                    <button
                      key={site.url}
                      type="button"
                      onClick={() => void navigateTabToUrl(win.id, activeTab.id, site.url)}
                      className={`text-left p-3.5 rounded-xl border transition-colors ${
                        win.isIncognito
                          ? 'border-slate-800 bg-slate-900 hover:border-violet-500/70'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-600/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold truncate">{site.name}</span>
                        <Globe className="w-3.5 h-3.5 opacity-50 shrink-0" />
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {site.category} · {site.note}
                      </p>
                    </button>
                  ))}
                </div>

                {/* Social Post / Video URL Direct Player Card */}
                <div
                  className={`p-4 rounded-xl border space-y-3 ${
                    win.isIncognito
                      ? 'border-slate-800 bg-slate-900'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">
                      Play Social Reel, Video Link, or Local Video
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Instagram Reel · TikTok Video · Facebook Video · YouTube · MP4
                    </span>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const inputEl = e.currentTarget.elements.namedItem('quickMediaUrl') as HTMLInputElement | null;
                      const val = inputEl?.value.trim() || '';
                      if (!val) return;
                      handleAddMediaUrl(val, win.id);
                      if (inputEl) inputEl.value = '';
                    }}
                    className="flex flex-wrap sm:flex-nowrap gap-2"
                  >
                    <input
                      name="quickMediaUrl"
                      type="text"
                      placeholder="Paste Instagram Reel, TikTok video, Facebook video, YouTube, or .mp4 URL..."
                      className={`flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                        win.isIncognito
                          ? 'bg-slate-950 border-slate-700 text-slate-100'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700'
                      }`}
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Play in Integrated Player</span>
                    </button>
                  </form>
                </div>
              </div>
            </div>
          ) : activeTab.kind === 'player' ? (
            <IntegratedVideoPlayer
              activeItem={activeMediaItem}
              queue={mediaQueue}
              onSelectItem={(item) => setActiveMediaId(item.id)}
              onAddUrl={(url) => handleAddMediaUrl(url)}
              onAddLocalFiles={handleAddLocalMediaFiles}
              onRemoveItem={(id) =>
                setMediaQueue((prev) => prev.filter((item) => item.id !== id))
              }
              onClearQueue={() => {
                setMediaQueue([]);
                setActiveMediaId(null);
              }}
            />
          ) : activeTab.kind === 'history' ? (
            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              <div className="max-w-3xl mx-auto space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold">Browsing History</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {win.isIncognito
                        ? 'Incognito mode is active — visits in this window are not recorded here.'
                        : `${browsingHistory.length} saved pages from regular windows`}
                    </p>
                  </div>
                  {browsingHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBrowsingHistory([])}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-900 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear History</span>
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  value={historyFilter}
                  onChange={(e) => setHistoryFilter(e.target.value)}
                  placeholder="Search history by title or URL..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />

                {browsingHistory.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-xl">
                    No regular browsing history recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
                    {browsingHistory
                      .filter(
                        (h) =>
                          !historyFilter.trim() ||
                          h.title.toLowerCase().includes(historyFilter.toLowerCase()) ||
                          h.url.toLowerCase().includes(historyFilter.toLowerCase())
                      )
                      .map((item) => (
                        <div
                          key={item.id}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                        >
                          <button
                            type="button"
                            onClick={() => void navigateTabToUrl(win.id, activeTab.id, item.url)}
                            className="flex-1 min-w-0 text-left"
                          >
                            <p className="text-xs font-semibold truncate">{item.title}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                              {item.url}
                            </p>
                          </button>
                          <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                            {new Date(item.visitedAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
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
          ) : activeTab.kind === 'bookmarks' ? (
            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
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
                        onClick={() => void navigateTabToUrl(win.id, activeTab.id, bm.url)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <p className="text-xs font-semibold truncate">{bm.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                          {bm.url}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenNewTab(win.id, 'web', bm.url)}
                        className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium whitespace-nowrap"
                      >
                        New Tab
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
          ) : (
            /* Active Web Page Tab */
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Page View Controls Sub-bar */}
              <div
                className={`px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
                  win.isIncognito
                    ? 'bg-slate-900 border-slate-800 text-slate-300'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800">
                  {(
                    [
                      { id: 'proxy', label: 'In-App Browser' },
                      { id: 'live', label: 'Direct Frame' },
                      { id: 'reader', label: 'Reader & Media' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        updateTabInWindow(win.id, activeTab.id, (t) => ({
                          ...t,
                          viewMode: mode.id,
                        }));
                        if (mode.id === 'reader' && activeTab.url) {
                          void inspectTabReaderData(win.id, activeTab.id, activeTab.url);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        activeTab.viewMode === mode.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {localMediaCandidate && (
                    <button
                      type="button"
                      onClick={() => handleAddMediaUrl(activeTab.url, win.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold whitespace-nowrap"
                    >
                      <Play className="w-3 h-3" />
                      <span>Play in Video Player</span>
                    </button>
                  )}

                  {/* Mobile / Desktop Site User-Agent Switch */}
                  <div className="flex items-center gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px]">
                    <button
                      type="button"
                      onClick={() => void handleToggleUaMode('mobile')}
                      className={`px-2 py-0.5 rounded font-medium ${
                        uaMode === 'mobile'
                          ? 'bg-blue-700 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Mobile Site
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleUaMode('desktop')}
                      className={`px-2 py-0.5 rounded font-medium ${
                        uaMode === 'desktop'
                          ? 'bg-blue-700 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Desktop Site
                    </button>
                  </div>

                  <div className="hidden sm:flex items-center gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setViewportMode('desktop')}
                      aria-label="Wide frame width"
                      className={`p-1 rounded ${
                        viewportMode === 'desktop' ? 'bg-slate-200 dark:bg-slate-800' : ''
                      }`}
                    >
                      <Monitor className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewportMode('mobile')}
                      aria-label="Phone frame width"
                      className={`p-1 rounded ${
                        viewportMode === 'mobile' ? 'bg-slate-200 dark:bg-slate-800' : ''
                      }`}
                    >
                      <Smartphone className="w-3 h-3" />
                    </button>
                  </div>

                  <select
                    value={zoomPct}
                    onChange={(e) => setZoomPct(Number(e.target.value) as 90 | 100 | 115)}
                    aria-label="Page zoom"
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono tabular-nums"
                  >
                    <option value={90}>90%</option>
                    <option value={100}>100%</option>
                    <option value={115}>115%</option>
                  </select>

                  {isSafeHttpUrl(activeTab.url) && (
                    <a
                      href={activeTab.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <span>Open External</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>

              {activeTab.error && (
                <div className="mx-4 mt-3 p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
                  <span>{activeTab.error}</span>
                  {isSafeHttpUrl(activeTab.url) && (
                    <a
                      href={activeTab.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold underline whitespace-nowrap"
                    >
                      Open in External Tab
                    </a>
                  )}
                </div>
              )}

              {/* Embedded Media / In-App Proxy Browser / Direct Frame / Reader View */}
              <div className="flex-1 min-h-0 overflow-auto p-3 flex justify-center">
                <div
                  className={`${
                    viewportMode === 'mobile' ? 'w-[410px] max-w-full' : 'w-full'
                  } h-full min-h-[380px] flex flex-col`}
                >
                  {localMediaCandidate &&
                  activeTab.viewMode === 'proxy' &&
                  (localMediaCandidate.playableInHtmlVideo ||
                    localMediaCandidate.platform === 'youtube' ||
                    localMediaCandidate.platform === 'vimeo' ||
                    localMediaCandidate.platform === 'dailymotion') ? (
                    <div className="flex-1 min-h-[380px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-black flex flex-col">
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
                          key={`${activeTab.id}-${activeTab.reloadNonce}`}
                          src={localMediaCandidate.embedUrl}
                          title={activeTab.title}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                          allowFullScreen
                          referrerPolicy="no-referrer"
                          className="w-full h-full border-0"
                        />
                      )}
                    </div>
                  ) : activeTab.viewMode === 'proxy' ? (
                    <div className="flex-1 min-h-[440px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white relative flex flex-col">
                      {proxiedSrc ? (
                        <iframe
                          ref={(el) => {
                            iframeRefs.current[activeTab.id] = el;
                          }}
                          key={`${activeTab.id}-${activeTab.reloadNonce}-${activeProxySession?.sessionId || 's'}`}
                          src={proxiedSrc}
                          title={activeTab.title}
                          onLoad={() =>
                            updateTabInWindow(win.id, activeTab.id, (t) => ({
                              ...t,
                              loading: false,
                            }))
                          }
                          sandbox="allow-scripts allow-forms allow-popups allow-modals"
                          referrerPolicy="no-referrer"
                          className={`border-0 bg-white origin-top-left ${
                            zoomPct === 90
                              ? 'w-[111.11%] h-[111.11%] scale-90'
                              : zoomPct === 115
                                ? 'w-[86.96%] h-[86.96%] scale-[1.15]'
                                : 'w-full h-full'
                          }`}
                        />
                      ) : (
                        <div className="flex-1 flex items-center justify-center gap-2 text-xs text-slate-500">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Preparing isolated in-app browser session...</span>
                        </div>
                      )}
                    </div>
                  ) : activeTab.viewMode === 'live' ? (
                    <div className="flex-1 min-h-[440px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white">
                      <iframe
                        key={`${activeTab.id}-${activeTab.reloadNonce}-${activeTab.url}`}
                        src={activeTab.url}
                        title={activeTab.title}
                        onLoad={() =>
                          updateTabInWindow(win.id, activeTab.id, (t) => ({
                            ...t,
                            loading: false,
                          }))
                        }
                        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
                        referrerPolicy="no-referrer"
                        className={`border-0 bg-white origin-top-left ${
                          zoomPct === 90
                            ? 'w-[111.11%] h-[111.11%] scale-90'
                            : zoomPct === 115
                              ? 'w-[86.96%] h-[86.96%] scale-[1.15]'
                              : 'w-full h-full'
                        }`}
                      />
                    </div>
                  ) : (
                    /* Reader & Social Media Inspector View (active automatically when site sends X-Frame-Options/CSP) */
                    <div className="space-y-4 pb-6">
                      {activeTab.inspected?.frameBlockedReason && (
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                              {activeTab.inspected.frameBlockedReason}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                updateTabInWindow(win.id, activeTab.id, (t) => ({
                                  ...t,
                                  viewMode: 'proxy',
                                }))
                              }
                              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              Open in In-App Browser
                            </button>
                            {isSafeHttpUrl(activeTab.url) && (
                              <a
                                href={activeTab.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                              >
                                <span>Open Site</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      )}

                      {activeTab.loading ? (
                        <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center gap-2 text-xs text-slate-500">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Loading webpage &amp; detecting playable media...</span>
                        </div>
                      ) : activeTab.inspected ? (
                        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                          <div className="flex flex-col sm:flex-row gap-4 items-start">
                            {activeTab.inspected.previewImageUrl && (
                              <img
                                src={activeTab.inspected.previewImageUrl}
                                alt={activeTab.inspected.title}
                                referrerPolicy="no-referrer"
                                className="w-full sm:w-44 h-28 object-cover rounded-lg border border-slate-200 dark:border-slate-800 shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {activeTab.inspected.siteName} · {activeTab.inspected.hostname}
                              </p>
                              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                                {activeTab.inspected.title}
                              </h3>
                              {activeTab.inspected.description && (
                                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                                  {activeTab.inspected.description}
                                </p>
                              )}
                            </div>
                          </div>

                          {activeTab.inspected.detectedVideoUrls.length > 0 && (
                            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                              <p className="text-xs font-bold">
                                Detected Videos on Page ({activeTab.inspected.detectedVideoUrls.length})
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {activeTab.inspected.detectedVideoUrls.map((vidUrl, i) => (
                                  <button
                                    key={vidUrl}
                                    type="button"
                                    onClick={() => handleAddMediaUrl(vidUrl, win.id)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                                  >
                                    <Play className="w-3 h-3" />
                                    <span>Play Video {i + 1}</span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {activeTab.inspected.paragraphs.length > 0 && (
                            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                              <p className="text-xs font-bold">Extracted Page Content</p>
                              {activeTab.inspected.paragraphs.map((para, idx) => (
                                <p
                                  key={`${idx}-${para.slice(0, 16)}`}
                                  className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                                >
                                  {para}
                                </p>
                              ))}
                            </div>
                          )}

                          {activeTab.inspected.links.length > 0 && (
                            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                              <p className="text-xs font-bold">
                                Page Links (Open in Current or New Tab)
                              </p>
                              <div className="grid sm:grid-cols-2 gap-1.5">
                                {activeTab.inspected.links.map((lnk) => (
                                  <div
                                    key={lnk.url}
                                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void navigateTabToUrl(win.id, activeTab.id, lnk.url)
                                      }
                                      className="flex-1 min-w-0 text-left font-medium text-blue-700 dark:text-blue-400 hover:underline truncate"
                                    >
                                      {lnk.text}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenNewTab(win.id, 'web', lnk.url)}
                                      title="Open in new tab"
                                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 shrink-0"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    );
  };

  const activeWin =
    windows.find((w) => w.id === resolvedActiveWindowId) || windows[0];
  const splitWin =
    splitWindowId && splitWindowId !== activeWin?.id
      ? windows.find((w) => w.id === splitWindowId) || null
      : null;
  const incognitoCount = windows.filter((w) => w.isIncognito).length;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden">
      {/* Top Multi-Window & Incognito Control Bar */}
      <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
        {/* Open Windows Switcher */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {windows.map((w) => {
            const isActiveWin = w.id === activeWin?.id;
            const isSplit = w.id === splitWin?.id;
            return (
              <div
                key={w.id}
                className={`inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-lg border text-xs whitespace-nowrap shrink-0 transition-colors ${
                  isActiveWin
                    ? w.isIncognito
                      ? 'border-violet-600 bg-slate-900 text-violet-200 font-semibold'
                      : 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                    : isSplit
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-medium'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveWindowId(w.id)}
                  className="inline-flex items-center gap-1.5"
                >
                  {w.isIncognito ? (
                    <EyeOff className="w-3.5 h-3.5 text-violet-400" />
                  ) : (
                    <Globe className="w-3.5 h-3.5" />
                  )}
                  <span>{w.title}</span>
                  <span className="font-mono tabular-nums text-[11px] opacity-70">
                    ({w.tabs.length})
                  </span>
                </button>
                {windows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleCloseWindow(w.id)}
                    aria-label={`Close ${w.title}`}
                    className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* New Window / Incognito / Split View Actions */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleCreateWindow(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Window</span>
          </button>

          <button
            type="button"
            onClick={() => handleCreateWindow(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-violet-700 dark:hover:bg-violet-800 text-white text-xs font-semibold whitespace-nowrap"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>Incognito Window</span>
          </button>

          {windows.length > 1 && (
            <button
              type="button"
              onClick={() => {
                if (splitWin) {
                  setSplitWindowId(null);
                } else {
                  const other = windows.find((w) => w.id !== activeWin?.id);
                  if (other) setSplitWindowId(other.id);
                }
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap ${
                splitWin
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>{splitWin ? 'Single Window' : 'Split Windows'}</span>
            </button>
          )}

          {incognitoCount > 0 && (
            <button
              type="button"
              onClick={handleCloseAllIncognito}
              className="px-2.5 py-1.5 rounded-lg border border-violet-300 dark:border-violet-800 text-xs font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/50 whitespace-nowrap"
            >
              Wipe Incognito
            </button>
          )}
        </div>
      </div>

      {/* Active Window(s) Container */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {activeWin && renderBrowserWindow(activeWin, false)}
        {splitWin && renderBrowserWindow(splitWin, true)}
      </div>
    </div>
  );
}
