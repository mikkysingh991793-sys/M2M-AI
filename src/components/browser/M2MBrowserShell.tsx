import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  ChevronDown,
  Clock,
  Columns2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  FolderPlus,
  Globe,
  History,
  Home,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  PanelLeft,
  PictureInPicture2,
  Pin,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  UserCheck,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  clearCloudBrowserHistory,
  deleteBrowserBookmark,
  deleteBrowserReadingNote,
  fetchBrowserBookmarks,
  fetchBrowserPreferences,
  fetchBrowserReadingNotes,
  fetchBrowserWorkspaces,
  recordBrowserHistoryEntry,
  saveBrowserBookmark,
  saveBrowserPreferences,
  saveBrowserWorkspace,
  type BrowserBookmarkRecord,
  type BrowserReadingNoteRecord,
} from '../../lib/firestoreService';
import { MarkdownMessage } from '../MarkdownMessage';
import { BrowserAiDrawer } from './BrowserAiDrawer';
import { BrowserArchitectureModal } from './BrowserArchitectureModal';
import { BrowserHomepage } from './BrowserHomepage';
import { BrowserInternalPages } from './BrowserInternalPages';
import { BrowserQrScannerModal } from './BrowserQrScannerModal';
import { BrowserYouTubeView, isYouTubeHostUrl } from './BrowserYouTubeView';
import {
  DEFAULT_BROWSER_SETTINGS,
  DEFAULT_SPEED_DIALS,
  SEARCH_ENGINES,
  TAB_GROUP_COLORS,
  THEME_PRESETS,
  createInternalTab,
  getHostnameLabel,
  interpretOmniboxInput,
  isRiskyDownloadUrl,
  makeTabId,
  sanitizePublicNavigationUrl,
  type AutofillProfile,
  type BrowserInternalKind,
  type BrowserSettingsState,
  type ClosedTabRecord,
  type DownloadEntry,
  type LocalHistoryEntry,
  type M2MBrowserTab,
  type ReaderPageData,
  type SearchResultPayload,
  type SpeedDialShortcut,
  type TabGroup,
} from './types';

export interface WebBrowserWorkspaceProps {
  userLabel?: string;
  onOpenAuth?: (mode: 'login' | 'signup') => void;
  onOpenBilling?: () => void;
  onOpenTool?: (toolId: string) => void;
}

const STORAGE_SETTINGS_KEY = 'm2m_browser_v2_settings';
const STORAGE_DIALS_KEY = 'm2m_browser_v2_speed_dials';
const STORAGE_HISTORY_KEY = 'm2m_browser_v2_history';
const STORAGE_DOWNLOADS_KEY = 'm2m_browser_v2_downloads';
const STORAGE_AUTOFILL_KEY = 'm2m_browser_v2_autofill';
const STORAGE_GROUPS_KEY = 'm2m_browser_v2_tab_groups';
const STORAGE_CLOSED_KEY = 'm2m_browser_v2_closed_tabs';
const STORAGE_BOOKMARKS_LOCAL_KEY = 'm2m_browser_v2_local_bookmarks';

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function M2MBrowserShell({
  onOpenAuth,
  onOpenBilling,
}: WebBrowserWorkspaceProps) {
  const { firebaseUser } = useAuth();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const omniboxRef = useRef<HTMLInputElement | null>(null);

  const [tabs, setTabs] = useState<M2MBrowserTab[]>(() => [createInternalTab('newtab', false)]);
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [splitTabId, setSplitTabId] = useState<string | null>(null);
  const [splitRatio, setSplitRatio] = useState<'50-50' | '65-35' | '35-65'>('50-50');

  const [settings, setSettings] = useState<BrowserSettingsState>(() => ({
    ...DEFAULT_BROWSER_SETTINGS,
    ...readJsonStorage<Partial<BrowserSettingsState>>(STORAGE_SETTINGS_KEY, {}),
  }));
  const [shortcuts, setShortcuts] = useState<SpeedDialShortcut[]>(() =>
    readJsonStorage(STORAGE_DIALS_KEY, DEFAULT_SPEED_DIALS)
  );
  const [localHistory, setLocalHistory] = useState<LocalHistoryEntry[]>(() =>
    readJsonStorage(STORAGE_HISTORY_KEY, [])
  );
  const [downloads, setDownloads] = useState<DownloadEntry[]>(() =>
    readJsonStorage(STORAGE_DOWNLOADS_KEY, [])
  );
  const [autofillProfiles, setAutofillProfiles] = useState<AutofillProfile[]>(() =>
    readJsonStorage(STORAGE_AUTOFILL_KEY, [])
  );
  const [tabGroups, setTabGroups] = useState<TabGroup[]>(() =>
    readJsonStorage(STORAGE_GROUPS_KEY, [])
  );
  const [closedTabs, setClosedTabs] = useState<ClosedTabRecord[]>(() =>
    readJsonStorage(STORAGE_CLOSED_KEY, [])
  );
  const [bookmarks, setBookmarks] = useState<BrowserBookmarkRecord[]>(() =>
    readJsonStorage(STORAGE_BOOKMARKS_LOCAL_KEY, [])
  );
  const [readingNotes, setReadingNotes] = useState<BrowserReadingNoteRecord[]>([]);

  // Per-tab dynamic data caches
  const [searchResultsMap, setSearchResultsMap] = useState<Record<string, SearchResultPayload>>({});
  const [searchTabMode, setSearchTabMode] = useState<'web' | 'news' | 'images' | 'videos'>('web');
  const [searchLoadingMap, setSearchLoadingMap] = useState<Record<string, boolean>>({});
  const [readerDataMap, setReaderDataMap] = useState<Record<string, ReaderPageData>>({});
  const [proxySession, setProxySession] = useState<{ sessionId: string; sig: string } | null>(null);
  const [incognitoProxySession, setIncognitoProxySession] = useState<{ sessionId: string; sig: string } | null>(null);
  const incognitoSessionRef = useRef<{ sessionId: string; sig: string } | null>(null);
  const [rawYouTubeTabs, setRawYouTubeTabs] = useState<Record<string, boolean>>({});
  const [forceProxyTabs, setForceProxyTabs] = useState<Record<string, boolean>>({});
  const [trackersBlockedCount, setTrackersBlockedCount] = useState<number>(0);

  // UI chrome state
  const [omniboxValue, setOmniboxValue] = useState('');
  const [omniboxSuggestions, setOmniboxSuggestions] = useState<string[]>([]);
  const [showOmniboxSug, setShowOmniboxSug] = useState(false);
  const [showAiDrawer, setShowAiDrawer] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrTab, setQrTab] = useState<'scan' | 'share'>('scan');
  const [showArchModal, setShowArchModal] = useState(false);
  const [showClosedMenu, setShowClosedMenu] = useState(false);
  const [showGroupCreator, setShowGroupCreator] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupColor, setNewGroupColor] = useState<TabGroup['color']>('violet');
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );

  const splitTab = useMemo(
    () => (splitTabId ? tabs.find((t) => t.id === splitTabId) || null : null),
    [tabs, splitTabId]
  );

  const theme = useMemo(
    () => THEME_PRESETS.find((t) => t.id === settings.themePreset) || THEME_PRESETS[0],
    [settings.themePreset]
  );
  const isLight = Boolean(theme.isLight);

  // Keep activeTabId initialized
  useEffect(() => {
    if (!activeTabId && tabs[0]) {
      setActiveTabId(tabs[0].id);
    }
  }, [activeTabId, tabs]);

  // Sync omnibox display when active tab changes
  useEffect(() => {
    if (!activeTab) return;
    if (activeTab.kind === 'search') {
      setOmniboxValue(activeTab.query || '');
    } else if (activeTab.kind === 'newtab') {
      setOmniboxValue('');
    } else {
      setOmniboxValue(activeTab.url);
    }
  }, [activeTab?.id, activeTab?.url, activeTab?.kind, activeTab?.query]);

  // Persist local preferences & state
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore quota
    }
  }, [settings]);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DIALS_KEY, JSON.stringify(shortcuts));
    } catch {
      // ignore
    }
  }, [shortcuts]);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(localHistory.slice(0, 120)));
    } catch {
      // ignore
    }
  }, [localHistory]);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DOWNLOADS_KEY, JSON.stringify(downloads.slice(0, 60)));
    } catch {
      // ignore
    }
  }, [downloads]);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_AUTOFILL_KEY, JSON.stringify(autofillProfiles));
    } catch {
      // ignore
    }
  }, [autofillProfiles]);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_GROUPS_KEY, JSON.stringify(tabGroups));
    } catch {
      // ignore
    }
  }, [tabGroups]);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CLOSED_KEY, JSON.stringify(closedTabs.slice(0, 20)));
    } catch {
      // ignore
    }
  }, [closedTabs]);
  useEffect(() => {
    if (!firebaseUser) {
      try {
        localStorage.setItem(STORAGE_BOOKMARKS_LOCAL_KEY, JSON.stringify(bookmarks.slice(0, 120)));
      } catch {
        // ignore
      }
    }
  }, [bookmarks, firebaseUser]);

  // Initialize isolated backend proxy session (regular vs ephemeral incognito)
  const createOrRenewProxySession = useCallback(
    async (uaMode: 'desktop' | 'mobile' = 'desktop', isIncognito = false) => {
      try {
        const resp = await fetch('/api/browser/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isIncognito, uaMode, safeMode: settings.trackerShield }),
        });
        if (!resp.ok) return null;
        const data = (await resp.json()) as { sessionId?: string; sig?: string } | null;
        if (data?.sessionId && data?.sig) {
          const next = { sessionId: data.sessionId, sig: data.sig };
          if (isIncognito) {
            incognitoSessionRef.current = next;
            setIncognitoProxySession(next);
          } else {
            setProxySession(next);
          }
          return next;
        }
      } catch {
        // proxy optional fallback to reader mode
      }
      return null;
    },
    [settings.trackerShield]
  );

  const destroyIncognitoProxySession = useCallback(async () => {
    const current = incognitoSessionRef.current;
    if (!current) return;
    incognitoSessionRef.current = null;
    setIncognitoProxySession(null);
    try {
      await fetch(
        `/api/browser/session?ctx=${encodeURIComponent(current.sessionId)}&sig=${encodeURIComponent(current.sig)}`,
        { method: 'DELETE' }
      );
    } catch {
      // session also expires automatically server-side
    }
  }, []);

  useEffect(() => {
    void createOrRenewProxySession('desktop', false);
    return () => {
      if (incognitoSessionRef.current) {
        const s = incognitoSessionRef.current;
        void fetch(
          `/api/browser/session?ctx=${encodeURIComponent(s.sessionId)}&sig=${encodeURIComponent(s.sig)}`,
          { method: 'DELETE', keepalive: true }
        ).catch(() => {});
      }
    };
  }, [createOrRenewProxySession]);

  // Sync real server-measured tracker block counts from active proxy sessions
  useEffect(() => {
    const sessions = [proxySession, incognitoProxySession].filter(Boolean) as Array<{
      sessionId: string;
      sig: string;
    }>;
    if (sessions.length === 0) return;
    let cancelled = false;
    const syncCounts = async () => {
      let total = 0;
      await Promise.all(
        sessions.map(async (s) => {
          try {
            const resp = await fetch(
              `/api/browser/session/data?ctx=${encodeURIComponent(s.sessionId)}&sig=${encodeURIComponent(s.sig)}`
            );
            if (!resp.ok) return;
            const data = (await resp.json()) as { blockedTrackerCount?: number };
            total += Number(data.blockedTrackerCount) || 0;
          } catch {
            // ignore transient network errors
          }
        })
      );
      if (!cancelled) setTrackersBlockedCount(total);
    };
    void syncCounts();
    const timer = window.setInterval(() => void syncCounts(), 15000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [proxySession, incognitoProxySession, activeTab?.url]);

  // Optional DNS prefetch hints for top bookmarked/speed-dial origins when user enables it
  useEffect(() => {
    const selector = 'link[data-m2m-dns-prefetch="1"]';
    document.head.querySelectorAll(selector).forEach((el) => el.remove());
    if (!settings.dnsPrefetch) return;
    const origins = new Set<string>();
    for (const s of shortcuts.slice(0, 8)) {
      try {
        const u = new URL(s.url);
        if (u.protocol === 'https:') origins.add(u.origin);
      } catch {
        // skip invalid
      }
    }
    origins.forEach((origin) => {
      const link = document.createElement('link');
      link.rel = 'dns-prefetch';
      link.href = origin;
      link.setAttribute('data-m2m-dns-prefetch', '1');
      document.head.appendChild(link);
    });
    return () => {
      document.head.querySelectorAll(selector).forEach((el) => el.remove());
    };
  }, [settings.dnsPrefetch, shortcuts]);

  // Listen to M2M Browser proxy iframe bridge messages (nav, title, loaded, open_tab, download_file, session_expired)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const payload = event.data as {
        __m2mBrowser?: boolean;
        type?: string;
        url?: string;
        title?: string;
        filename?: string;
      } | null;
      if (!payload || payload.__m2mBrowser !== true) return;

      const msgType = payload.type;
      const msgUrl = typeof payload.url === 'string' ? sanitizePublicNavigationUrl(payload.url) : null;
      const msgTitle = typeof payload.title === 'string' ? payload.title.trim().slice(0, 140) : '';

      if ((msgType === 'loaded' || msgType === 'nav' || msgType === 'title') && activeTabId) {
        setTabs((prev) =>
          prev.map((t) => {
            if (t.id !== activeTabId || t.kind !== 'web') return t;
            const nextUrl = msgUrl || t.url;
            const nextTitle = msgTitle || (msgUrl ? getHostnameLabel(msgUrl) : t.title);
            return {
              ...t,
              url: nextUrl,
              title: nextTitle,
              lastActiveAt: Date.now(),
            };
          })
        );
      } else if (msgType === 'open_tab' && msgUrl) {
        const fresh = createInternalTab('web', false);
        fresh.url = msgUrl;
        fresh.title = getHostnameLabel(msgUrl);
        fresh.history = [msgUrl];
        fresh.historyIndex = 0;
        setTabs((prev) => [...prev, fresh]);
        setActiveTabId(fresh.id);
      } else if (msgType === 'download_file' && msgUrl) {
        const check = isRiskyDownloadUrl(msgUrl);
        const derivedName = (payload.filename || msgUrl.split('/').pop()?.split('?')[0] || 'download').slice(0, 120);
        setDownloads((prev) => [
          {
            id: `dl_${Date.now().toString(36)}`,
            filename: derivedName,
            url: msgUrl,
            status: check.risky ? 'blocked_warning' : 'queued',
            riskReason: check.reason,
            addedAt: Date.now(),
          },
          ...prev,
        ]);
      } else if (msgType === 'session_expired') {
        void createOrRenewProxySession('desktop');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeTabId, createOrRenewProxySession]);

  // Load cloud sync records when signed in
  const refreshCloudData = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const [cloudBm, cloudNotes, cloudPrefs, cloudWs] = await Promise.all([
        fetchBrowserBookmarks(firebaseUser.uid),
        fetchBrowserReadingNotes(firebaseUser.uid),
        fetchBrowserPreferences(firebaseUser.uid),
        fetchBrowserWorkspaces(firebaseUser.uid),
      ]);
      setBookmarks(cloudBm);
      setReadingNotes(cloudNotes);
      if (cloudPrefs) {
        setSettings((prev) => ({
          ...prev,
          defaultEngine: cloudPrefs.defaultEngine || prev.defaultEngine,
          trackerShield: cloudPrefs.adBlockEnabled ?? prev.trackerShield,
          syncHistoryConsent: cloudPrefs.syncHistoryEnabled ?? prev.syncHistoryConsent,
          safeBrowsing: cloudPrefs.safeBrowsingEnabled ?? prev.safeBrowsing,
        }));
      }
      if (cloudWs.length > 0 && tabGroups.length === 0) {
        setTabGroups(
          cloudWs.slice(0, 10).map((ws) => ({
            id: ws.id,
            name: ws.name,
            color: ws.color,
            collapsed: false,
          }))
        );
      }
    } catch {
      // keep local copy if offline
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (firebaseUser) {
      void refreshCloudData();
    }
  }, [firebaseUser, refreshCloudData]);

  // Tab auto-suspend RAM saver
  useEffect(() => {
    if (!settings.autoSuspendMinutes || settings.autoSuspendMinutes <= 0) return;
    const thresholdMs = settings.autoSuspendMinutes * 60 * 1000;
    const interval = setInterval(() => {
      const now = Date.now();
      setTabs((prev) =>
        prev.map((t) => {
          if (
            t.id !== activeTabId &&
            t.id !== splitTabId &&
            !t.pinned &&
            !t.suspended &&
            t.kind === 'web' &&
            now - t.lastActiveAt > thresholdMs
          ) {
            return { ...t, suspended: true };
          }
          return t;
        })
      );
    }, 30_000);
    return () => clearInterval(interval);
  }, [settings.autoSuspendMinutes, activeTabId, splitTabId]);

  // Live omnibox suggestions
  useEffect(() => {
    const trimmed = omniboxValue.trim();
    if (trimmed.length < 2 || /^https?:\/\//i.test(trimmed) || /^m2m:\/\//i.test(trimmed)) {
      setOmniboxSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/browser/suggestions?q=${encodeURIComponent(trimmed)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { suggestions?: string[] } | null) => {
          if (data && Array.isArray(data.suggestions)) {
            setOmniboxSuggestions(data.suggestions.slice(0, 6));
          }
        })
        .catch(() => setOmniboxSuggestions([]));
    }, 220);
    return () => clearTimeout(timer);
  }, [omniboxValue]);

  const updateTab = useCallback((tabId: string, patch: Partial<M2MBrowserTab>) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, ...patch } : t)));
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<BrowserSettingsState>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        if (firebaseUser && next.syncSettings) {
          void saveBrowserPreferences({
            userId: firebaseUser.uid,
            theme: next.themePreset === 'light' ? 'light' : next.themePreset === 'midnight' ? 'midnight' : 'cosmic',
            defaultEngine: next.defaultEngine,
            adBlockEnabled: next.trackerShield,
            syncHistoryEnabled: next.syncHistoryConsent,
            safeBrowsingEnabled: next.safeBrowsing,
          }).catch(() => {});
        }
        return next;
      });
    },
    [firebaseUser]
  );

  const recordVisit = useCallback(
    (title: string, url: string, engine: string, incognito?: boolean) => {
      if (incognito || url.startsWith('m2m://')) return;
      const entry: LocalHistoryEntry = {
        id: `h_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        title: title || getHostnameLabel(url),
        url,
        engine,
        visitedAt: Date.now(),
      };
      setLocalHistory((prev) => [entry, ...prev.filter((x) => x.url !== url)].slice(0, 120));
      if (firebaseUser && settings.syncHistoryConsent) {
        void recordBrowserHistoryEntry({
          userId: firebaseUser.uid,
          title: entry.title,
          url: entry.url,
          engine,
        }).catch(() => {});
      }
    },
    [firebaseUser, settings.syncHistoryConsent]
  );

  const loadSafetyCheck = useCallback(
    (tabId: string, url: string) => {
      if (!settings.safeBrowsing) return;
      updateTab(tabId, { safetyStatus: 'checking' });
      fetch(`/api/browser/safety-check?url=${encodeURIComponent(url)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { riskLevel?: string; warnings?: string[] } | null) => {
          if (!data) {
            updateTab(tabId, { safetyStatus: 'safe', safetyWarnings: [] });
            return;
          }
          const mapped =
            data.riskLevel === 'warning'
              ? 'unsafe'
              : data.riskLevel === 'caution'
                ? 'caution'
                : 'safe';
          updateTab(tabId, {
            safetyStatus: mapped,
            safetyWarnings: Array.isArray(data.warnings) ? data.warnings : [],
          });
        })
        .catch(() => updateTab(tabId, { safetyStatus: 'safe' }));
    },
    [settings.safeBrowsing, updateTab]
  );

  const loadReaderContent = useCallback(
    (tabId: string, url: string) => {
      fetch(`/api/browser/inspect?url=${encodeURIComponent(url)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: ReaderPageData | null) => {
          if (data) {
            setReaderDataMap((prev) => ({ ...prev, [tabId]: data }));
            if (data.title) {
              updateTab(tabId, { title: data.title });
            }
          }
        })
        .catch(() => {});
    },
    [updateTab]
  );

  const runSearch = useCallback(
    async (tabId: string, query: string, aiMode = false) => {
      const eng = settings.defaultEngine;
      setSearchLoadingMap((prev) => ({ ...prev, [tabId]: true }));
      updateTab(tabId, {
        kind: 'search',
        title: `${query} — Search`,
        query,
        engine: eng,
        aiMode,
        url: `m2m://search?q=${encodeURIComponent(query)}`,
        suspended: false,
        hasCrashError: false,
        lastActiveAt: Date.now(),
      });
      try {
        const resp = await fetch(
          `/api/browser/search?q=${encodeURIComponent(query)}&engine=${encodeURIComponent(eng)}&ai=${aiMode ? '1' : '0'}`
        );
        const data = (await resp.json()) as SearchResultPayload;
        if (!resp.ok) throw new Error('Search unavailable');
        setSearchResultsMap((prev) => ({ ...prev, [tabId]: data }));
      } catch {
        setSearchResultsMap((prev) => ({
          ...prev,
          [tabId]: {
            query,
            engine: eng,
            results: [],
            fallbackUrl: (SEARCH_ENGINES.find((e) => e.id === eng) || SEARCH_ENGINES[0]).buildUrl(query),
          },
        }));
      } finally {
        setSearchLoadingMap((prev) => ({ ...prev, [tabId]: false }));
      }
    },
    [settings.defaultEngine, updateTab]
  );

  const navigateTabToUrl = useCallback(
    (tabId: string, rawUrl: string) => {
      const safe = sanitizePublicNavigationUrl(rawUrl);
      if (!safe) return;
      const targetTab = tabs.find((t) => t.id === tabId);
      const nextHist = targetTab
        ? [...targetTab.history.slice(0, targetTab.historyIndex + 1), safe]
        : [safe];
      updateTab(tabId, {
        kind: 'web',
        url: safe,
        title: getHostnameLabel(safe),
        history: nextHist,
        historyIndex: nextHist.length - 1,
        desktopMode: targetTab?.desktopMode !== false,
        suspended: false,
        proxyFailed: false,
        hasCrashError: false,
        readerMode: settings.lowDataMode,
        lastActiveAt: Date.now(),
      });
      recordVisit(getHostnameLabel(safe), safe, settings.defaultEngine, targetTab?.incognito);
      loadSafetyCheck(tabId, safe);
      loadReaderContent(tabId, safe);
    },
    [tabs, settings.lowDataMode, settings.defaultEngine, updateTab, recordVisit, loadSafetyCheck, loadReaderContent]
  );

  useEffect(() => {
    if (!activeTabId) return;
    let pending: string | null = null;
    try {
      pending = sessionStorage.getItem('m2m_browser_pending_url');
      if (pending) {
        sessionStorage.removeItem('m2m_browser_pending_url');
      }
    } catch {
      return;
    }
    if (pending && /^https?:\/\//i.test(pending.trim())) {
      navigateTabToUrl(activeTabId, pending.trim());
    }
  }, [activeTabId, navigateTabToUrl]);

  const navigateInternal = useCallback(
    (tabId: string, kind: BrowserInternalKind) => {
      const fresh = createInternalTab(kind);
      updateTab(tabId, {
        kind,
        url: fresh.url,
        title: fresh.title,
        suspended: false,
        hasCrashError: false,
        lastActiveAt: Date.now(),
      });
    },
    [updateTab]
  );

  const handleOmniboxSubmit = useCallback(
    (rawInput: string, aiMode = false) => {
      if (!activeTab) return;
      setShowOmniboxSug(false);
      const parsed = interpretOmniboxInput(rawInput, settings.httpsFirst);
      if (parsed.type === 'internal') {
        navigateInternal(activeTab.id, parsed.kind);
      } else if (parsed.type === 'url') {
        navigateTabToUrl(activeTab.id, parsed.url);
      } else {
        void runSearch(activeTab.id, parsed.query, aiMode);
      }
    },
    [activeTab, settings.httpsFirst, navigateInternal, navigateTabToUrl, runSearch]
  );

  const handleOpenNewTab = useCallback(
    (kind: BrowserInternalKind = 'newtab', incognito = false) => {
      if (incognito && !incognitoSessionRef.current) {
        void createOrRenewProxySession('desktop', true);
      }
      const fresh = createInternalTab(kind, incognito);
      setTabs((prev) => [...prev, fresh]);
      setActiveTabId(fresh.id);
      return fresh.id;
    },
    [createOrRenewProxySession]
  );

  const handleOpenUrlInActiveOrNew = useCallback(
    (url: string) => {
      if (!activeTab) return;
      navigateTabToUrl(activeTab.id, url);
    },
    [activeTab, navigateTabToUrl]
  );

  const handleCloseTab = useCallback(
    (tabId: string) => {
      setTabs((prev) => {
        const target = prev.find((t) => t.id === tabId);
        if (target && !target.incognito) {
          setClosedTabs((c) =>
            [{ title: target.title, url: target.url, kind: target.kind, closedAt: Date.now() }, ...c].slice(0, 20)
          );
        }
        const remaining = prev.filter((t) => t.id !== tabId);
        if (target?.incognito && !remaining.some((t) => t.incognito)) {
          void destroyIncognitoProxySession();
        }
        if (remaining.length === 0) {
          const fresh = createInternalTab('newtab');
          setActiveTabId(fresh.id);
          return [fresh];
        }
        if (activeTabId === tabId) {
          setActiveTabId(remaining[remaining.length - 1].id);
        }
        if (splitTabId === tabId) {
          setSplitTabId(null);
        }
        return remaining;
      });
    },
    [activeTabId, splitTabId, destroyIncognitoProxySession]
  );

  const handleReopenClosedTab = useCallback(() => {
    const first = closedTabs[0];
    if (!first) return;
    setClosedTabs((prev) => prev.slice(1));
    const newId = handleOpenNewTab(first.kind);
    if (first.kind === 'web' && /^https?:\/\//i.test(first.url)) {
      navigateTabToUrl(newId, first.url);
    }
  }, [closedTabs, handleOpenNewTab, navigateTabToUrl]);

  const handleDuplicateTab = useCallback((tab: M2MBrowserTab) => {
    const copy: M2MBrowserTab = {
      ...tab,
      id: makeTabId(),
      pinned: false,
      lastActiveAt: Date.now(),
    };
    setTabs((prev) => [...prev, copy]);
    setActiveTabId(copy.id);
  }, []);

  const handleCreateTabGroup = async () => {
    if (!newGroupName.trim()) return;
    const grp: TabGroup = {
      id: `grp_${Date.now().toString(36)}`,
      name: newGroupName.trim().slice(0, 40),
      color: newGroupColor,
      collapsed: false,
    };
    setTabGroups((prev) => [...prev, grp]);
    if (activeTab) updateTab(activeTab.id, { groupId: grp.id });
    if (firebaseUser && settings.syncTabGroups) {
      await saveBrowserWorkspace({
        userId: firebaseUser.uid,
        id: grp.id,
        name: grp.name,
        color: grp.color,
        tabsJson: JSON.stringify([{ title: activeTab?.title || 'Tab', url: activeTab?.url || 'm2m://newtab' }]),
        activeTabId: activeTab?.id || 'default',
      }).catch(() => {});
    }
    setNewGroupName('');
    setShowGroupCreator(false);
  };

  // Bookmarks CRUD
  const isCurrentBookmarked = useMemo(
    () => Boolean(activeTab && bookmarks.some((b) => b.url === activeTab.url)),
    [activeTab, bookmarks]
  );

  const handleAddBookmark = async (title: string, url: string, folder = 'General') => {
    if (firebaseUser && settings.syncBookmarks) {
      const id = await saveBrowserBookmark({
        userId: firebaseUser.uid,
        title,
        url,
        folder,
      });
      if (id) await refreshCloudData();
      return;
    }
    const localItem: BrowserBookmarkRecord = {
      id: `lbm_${Date.now().toString(36)}`,
      userId: 'local',
      title,
      url,
      folder,
      faviconUrl: '',
      pinned: false,
    };
    setBookmarks((prev) => [localItem, ...prev.filter((b) => b.url !== url)]);
  };

  const handleDeleteBookmark = async (id: string) => {
    if (firebaseUser && settings.syncBookmarks) {
      await deleteBrowserBookmark(firebaseUser.uid, id);
      await refreshCloudData();
      return;
    }
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  };

  const handleTogglePinBookmark = async (bm: BrowserBookmarkRecord) => {
    if (firebaseUser && settings.syncBookmarks) {
      await saveBrowserBookmark({
        userId: firebaseUser.uid,
        id: bm.id,
        title: bm.title,
        url: bm.url,
        folder: bm.folder,
        pinned: !bm.pinned,
      });
      await refreshCloudData();
      return;
    }
    setBookmarks((prev) =>
      prev.map((x) => (x.id === bm.id ? { ...x, pinned: !x.pinned } : x))
    );
  };

  const handleToggleStarCurrent = async () => {
    if (!activeTab || !/^https?:\/\//i.test(activeTab.url)) return;
    const existing = bookmarks.find((b) => b.url === activeTab.url);
    if (existing) {
      await handleDeleteBookmark(existing.id);
    } else {
      await handleAddBookmark(activeTab.title, activeTab.url, 'General');
    }
  };

  const handleAddDownload = (url: string, filename?: string) => {
    const check = isRiskyDownloadUrl(url);
    const derivedName = filename || url.split('/').pop()?.split('?')[0] || 'download';
    const item: DownloadEntry = {
      id: `dl_${Date.now().toString(36)}`,
      filename: derivedName.slice(0, 120),
      url,
      status: check.risky ? 'blocked_warning' : 'queued',
      riskReason: check.reason,
      addedAt: Date.now(),
    };
    setDownloads((prev) => [item, ...prev]);
  };

  const handleToggleFullscreen = () => {
    if (!rootRef.current) return;
    if (!document.fullscreenElement) {
      void rootRef.current.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      void document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const handleToggleSplitScreen = useCallback(() => {
    if (splitTabId) {
      setSplitTabId(null);
      return;
    }
    const other = tabs.find((t) => t.id !== activeTabId);
    if (other) {
      setSplitTabId(other.id);
    } else {
      const fresh = createInternalTab('newtab');
      setTabs((prev) => [...prev, fresh]);
      setSplitTabId(fresh.id);
    }
  }, [splitTabId, tabs, activeTabId]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 't' && !e.shiftKey) {
        e.preventDefault();
        handleOpenNewTab('newtab', false);
      } else if (k === 't' && e.shiftKey) {
        e.preventDefault();
        handleReopenClosedTab();
      } else if (k === 'w' && activeTabId) {
        e.preventDefault();
        handleCloseTab(activeTabId);
      } else if (k === 'l') {
        e.preventDefault();
        omniboxRef.current?.focus();
        omniboxRef.current?.select();
      } else if (k === 'n' && e.shiftKey) {
        e.preventDefault();
        handleOpenNewTab('newtab', true);
      } else if (k === 'h' && activeTab) {
        e.preventDefault();
        navigateInternal(activeTab.id, 'history');
      } else if (k === 'b' && e.shiftKey && activeTab) {
        e.preventDefault();
        navigateInternal(activeTab.id, 'bookmarks');
      } else if (k === 'j' && activeTab) {
        e.preventDefault();
        navigateInternal(activeTab.id, 'downloads');
      } else if (k === 'f') {
        e.preventDefault();
        setFindOpen((v) => !v);
      } else if (k === '\\') {
        e.preventDefault();
        handleToggleSplitScreen();
      } else if (k === 'a' && e.shiftKey) {
        e.preventDefault();
        setShowAiDrawer((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    activeTabId,
    handleOpenNewTab,
    handleReopenClosedTab,
    handleCloseTab,
    navigateInternal,
    handleToggleSplitScreen,
  ]);

  const renderTabViewport = (tab: M2MBrowserTab) => {
    if (tab.suspended) {
      return (
        <div className="h-full flex items-center justify-center p-6 text-center bg-[#0C1222] text-slate-200">
          <div className="max-w-sm space-y-3 p-6 rounded-2xl border border-white/10 bg-[#131B31]">
            <Zap className="w-8 h-8 mx-auto text-[#16C7DF]" />
            <h3 className="text-sm font-bold">Tab Suspended to Save RAM</h3>
            <p className="text-xs text-slate-400 truncate">{tab.title}</p>
            <button
              type="button"
              onClick={() => updateTab(tab.id, { suspended: false, lastActiveAt: Date.now() })}
              className="px-4 py-2 rounded-lg bg-[#8055F7] text-white text-xs font-semibold"
            >
              Restore Tab
            </button>
          </div>
        </div>
      );
    }

    if (tab.hasCrashError) {
      return (
        <div className="h-full flex items-center justify-center p-6 text-center bg-[#0C1222] text-slate-200">
          <div className="max-w-md space-y-3 p-6 rounded-2xl border border-rose-500/40 bg-[#171222]">
            <AlertTriangle className="w-8 h-8 mx-auto text-rose-400" />
            <h3 className="text-sm font-bold">Tab Recovery Needed</h3>
            <p className="text-xs text-slate-300">
              {tab.errorMessage || 'This tab encountered an unexpected loading error.'}
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() =>
                  tab.url.startsWith('http')
                    ? navigateTabToUrl(tab.id, tab.url)
                    : navigateInternal(tab.id, 'newtab')
                }
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Reload Tab
              </button>
              <button
                type="button"
                onClick={() => navigateInternal(tab.id, 'newtab')}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs font-semibold"
              >
                Go Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (tab.kind === 'newtab') {
      return (
        <BrowserHomepage
          isLight={isLight}
          incognito={tab.incognito}
          settings={settings}
          shortcuts={shortcuts}
          recentHistory={localHistory}
          tabGroups={tabGroups}
          readingNotes={readingNotes}
          trackersBlockedCount={trackersBlockedCount}
          onSubmitOmnibox={handleOmniboxSubmit}
          onOpenInternal={(kind) => navigateInternal(tab.id, kind)}
          onOpenUrl={(url) => navigateTabToUrl(tab.id, url)}
          onAddShortcut={(title, url) =>
            setShortcuts((prev) => [...prev, { id: `sd_${Date.now().toString(36)}`, title, url, category: 'Custom' }])
          }
          onRemoveShortcut={(id) => setShortcuts((prev) => prev.filter((x) => x.id !== id))}
          onOpenQrScanner={() => {
            setQrTab('scan');
            setShowQrModal(true);
          }}
          onOpenAiSidebar={() => setShowAiDrawer(true)}
        />
      );
    }

    if (
      tab.kind === 'bookmarks' ||
      tab.kind === 'history' ||
      tab.kind === 'downloads' ||
      tab.kind === 'settings' ||
      tab.kind === 'privacy' ||
      tab.kind === 'profile' ||
      tab.kind === 'pdf'
    ) {
      return (
        <BrowserInternalPages
          tab={tab}
          isLight={isLight}
          settings={settings}
          onUpdateSettings={updateSettings}
          bookmarks={bookmarks}
          localHistory={localHistory}
          downloads={downloads}
          readingNotes={readingNotes}
          autofillProfiles={autofillProfiles}
          trackersBlockedCount={trackersBlockedCount}
          onOpenUrl={(url) => navigateTabToUrl(tab.id, url)}
          onAddBookmark={handleAddBookmark}
          onDeleteBookmark={handleDeleteBookmark}
          onTogglePinBookmark={handleTogglePinBookmark}
          onDeleteHistoryItem={(id) => setLocalHistory((prev) => prev.filter((x) => x.id !== id))}
          onClearAllHistory={async () => {
            setLocalHistory([]);
            if (firebaseUser && settings.syncHistoryConsent) {
              await clearCloudBrowserHistory(firebaseUser.uid).catch(() => {});
            }
          }}
          onAddDownload={handleAddDownload}
          onClearDownloads={() => setDownloads([])}
          onSaveAutofillProfiles={setAutofillProfiles}
          onRefreshCloudData={refreshCloudData}
          onDeleteReadingNote={async (id) => {
            if (firebaseUser) {
              await deleteBrowserReadingNote(firebaseUser.uid, id);
              await refreshCloudData();
            }
          }}
          onOpenAuth={onOpenAuth}
          onOpenBilling={onOpenBilling}
          onOpenAiWithPdf={(fileName, excerpt) => {
            updateTab(tab.id, { pdfName: fileName, pdfText: excerpt });
            setShowAiDrawer(true);
          }}
          onUpdateTab={updateTab}
          onClearCookiesAndCache={async () => {
            const sessions = [proxySession, incognitoProxySession].filter(Boolean) as Array<{
              sessionId: string;
              sig: string;
            }>;
            await Promise.allSettled([
              ...sessions.map((s) =>
                fetch(
                  `/api/browser/session/data?ctx=${encodeURIComponent(s.sessionId)}&sig=${encodeURIComponent(
                    s.sig
                  )}&cookies=1&storage=1`,
                  { method: 'DELETE' }
                )
              ),
              fetch('/api/browser/doh/cache/clear', { method: 'POST' }),
            ]);
            setTrackersBlockedCount(0);
          }}
        />
      );
    }

    if (tab.kind === 'search') {
      const payload = searchResultsMap[tab.id];
      const loading = Boolean(searchLoadingMap[tab.id]);
      const wiki = payload?.wikipedia;
      const directUrl = payload?.directEngineUrl || payload?.fallbackUrl;
      const webList = payload?.webResults || payload?.results || [];
      const newsList = payload?.newsResults || [];
      const imageList = payload?.images || [];
      const videoList = payload?.videos || [];
      const items =
        searchTabMode === 'news'
          ? newsList
          : searchTabMode === 'images'
            ? imageList
            : searchTabMode === 'videos'
              ? videoList
              : webList;

      return (
        <div className={`h-full overflow-y-auto p-5 sm:p-8 ${isLight ? 'bg-[#F4F6FA] text-slate-900' : 'bg-[#0C1222] text-slate-100'}`}>
          <div className="max-w-4xl mx-auto space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                {(['web', 'news', 'images', 'videos'] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setSearchTabMode(sub)}
                    className={`px-3 py-1.5 rounded-lg capitalize ${
                      searchTabMode === sub ? 'bg-[#8055F7] text-white' : 'hover:bg-white/10 text-slate-400'
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowAiDrawer(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8055F7]/20 border border-[#8055F7]/40 text-[#c4b5fd] text-xs font-semibold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Ask AI About Results</span>
              </button>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-slate-400">Searching across the web...</div>
            ) : (
              <>
                {payload?.aiOverview && (
                  <div className={`p-4 rounded-xl border ${isLight ? 'bg-white border-violet-200' : 'bg-[#151D38] border-[#8055F7]/40'} space-y-2`}>
                    <p className="text-xs font-bold text-[#16C7DF] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>M2M AI Search Overview</span>
                    </p>
                    <div className="text-xs leading-relaxed">
                      <MarkdownMessage content={payload.aiOverview} />
                    </div>
                  </div>
                )}

                {wiki && searchTabMode === 'web' && (
                  <div className={`p-4 rounded-xl border ${isLight ? 'bg-white border-slate-200' : 'bg-[#131B31] border-white/10'} flex items-start gap-4`}>
                    {wiki.thumbnailUrl && (
                      <img
                        src={wiki.thumbnailUrl}
                        alt={wiki.title}
                        className="w-20 h-20 object-cover rounded-lg border border-white/10 shrink-0"
                      />
                    )}
                    <div className="space-y-1.5 min-w-0">
                      <h3 className="text-sm font-bold">{wiki.title}</h3>
                      <p className="text-xs text-slate-400 leading-relaxed">{wiki.extract}</p>
                      <button
                        type="button"
                        onClick={() => navigateTabToUrl(tab.id, wiki.url)}
                        className="text-xs text-[#16C7DF] hover:underline"
                      >
                        Open on Wikipedia →
                      </button>
                    </div>
                  </div>
                )}

                {items.length === 0 ? (
                  <div className="p-8 rounded-xl border border-white/10 text-center space-y-3 text-xs text-slate-400">
                    <p>No live {searchTabMode} results returned for &ldquo;{tab.query}&rdquo;.</p>
                    {directUrl && (
                      <a
                        href={directUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Search Directly on {settings.defaultEngine.toUpperCase()}</span>
                      </a>
                    )}
                  </div>
                ) : searchTabMode === 'images' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {items.map((img, i) => {
                      const targetUrl = img.sourceUrl || img.url || img.imageUrl || '';
                      return (
                        <button
                          key={`${targetUrl}-${i}`}
                          type="button"
                          onClick={() => targetUrl && navigateTabToUrl(tab.id, targetUrl)}
                          className={`rounded-xl border overflow-hidden text-left ${isLight ? 'bg-white border-slate-200' : 'bg-[#131B31] border-white/10'}`}
                        >
                          {img.imageUrl && (
                            <img src={img.imageUrl} alt={img.title} className="w-full h-36 object-cover" />
                          )}
                          <div className="p-2.5">
                            <p className="text-xs font-semibold truncate">{img.title}</p>
                            <p className="text-[10px] text-slate-400 truncate">{img.sourceName || ''}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : searchTabMode === 'videos' ? (
                  <div className="grid sm:grid-cols-2 gap-3">
                    {items.map((vid, i) => {
                      const targetUrl = vid.canonicalUrl || vid.url || '';
                      return (
                        <button
                          key={`${targetUrl}-${i}`}
                          type="button"
                          onClick={() => targetUrl && navigateTabToUrl(tab.id, targetUrl)}
                          className={`rounded-xl border overflow-hidden text-left flex flex-col ${isLight ? 'bg-white border-slate-200' : 'bg-[#131B31] border-white/10'}`}
                        >
                          {vid.thumbnailUrl && (
                            <img src={vid.thumbnailUrl} alt={vid.title} className="w-full h-36 object-cover" />
                          )}
                          <div className="p-3 space-y-1">
                            <p className="text-xs font-bold line-clamp-2">{vid.title}</p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {vid.channelName} {vid.durationText ? `· ${vid.durationText}` : ''} {vid.viewCountText ? `· ${vid.viewCountText}` : ''}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {items.map((r, i) => (
                      <div
                        key={`${r.url}-${i}`}
                        className={`p-4 rounded-xl border ${isLight ? 'bg-white border-slate-200' : 'bg-[#131B31] border-white/10'} space-y-1`}
                      >
                        <p className="text-[11px] font-mono text-emerald-400 truncate">
                          {r.displayHost || r.displayUrl || getHostnameLabel(r.url)}
                        </p>
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => navigateTabToUrl(tab.id, r.url)}
                            className="text-sm font-bold text-[#60a5fa] hover:underline text-left"
                          >
                            {r.title}
                          </button>
                          <a
                            href={r.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1 text-slate-400 hover:text-white shrink-0"
                            title="Open in new system tab"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                        {r.snippet && (
                          <p className="text-xs text-slate-400 leading-relaxed">{r.snippet}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      );
    }

    // YOUTUBE LIVE IN-BROWSER VIEW (fixes broken grey Polymer skeleton screen in proxy iframes)
    if (isYouTubeHostUrl(tab.url) && !rawYouTubeTabs[tab.id] && !tab.readerMode) {
      return (
        <BrowserYouTubeView
          initialUrl={tab.url}
          isLight={isLight}
          onSelectVideoUrl={(videoUrl, title) => {
            updateTab(tab.id, { url: videoUrl, title, lastActiveAt: Date.now() });
            recordVisit(title, videoUrl, 'youtube', tab.incognito);
          }}
          onOpenAiSummary={(videoUrl, title) => {
            updateTab(tab.id, { url: videoUrl, title });
            setShowAiDrawer(true);
          }}
          onSwitchToRawProxy={() =>
            setRawYouTubeTabs((prev) => ({ ...prev, [tab.id]: true }))
          }
        />
      );
    }

    // WEB VIEW (Isolated Proxy iframe — separate ephemeral jar for Incognito, Official Video Embed, OR Reader Mode)
    const reader = readerDataMap[tab.id];
    const isDesktop = tab.desktopMode !== false;
    const effectiveSession = tab.incognito ? incognitoProxySession : proxySession;
    const proxyUrl = effectiveSession
      ? `/api/browser/p?ctx=${encodeURIComponent(effectiveSession.sessionId)}&sig=${encodeURIComponent(effectiveSession.sig)}&u=${encodeURIComponent(tab.url)}`
      : null;

    let directEmbedUrl: string | null = null;
    let isDrmOrStrictAuth = false;
    let isDrmStreamingHost = false;
    let displayHost = '';
    try {
      const parsed = new URL(tab.url);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
      displayHost = host;
      const fullPath = `${host}${parsed.pathname.toLowerCase()}`;
      isDrmStreamingHost =
        /(netflix\.com|primevideo\.com|mxplayer\.in|hotstar\.com|jiocinema\.com|disneyplus\.com|sonyliv\.com|zee5\.com|open\.spotify\.com|hulu\.com|max\.com|crunchyroll\.com|tv\.apple\.com)/i.test(
          host
        ) || /amazon\.[a-z.]+\/gp\/video/i.test(fullPath);
      isDrmOrStrictAuth =
        isDrmStreamingHost ||
        /(accounts\.google\.com|login\.microsoftonline\.com|paypal\.com|hdfcbank\.com|icicibank\.com|onlinesbi\.sbi|chase\.com|bankofamerica\.com|netbanking|reddit\.com|meesho\.com)/i.test(
          host
        );
      if (host === 'youtu.be') {
        const vid = parsed.pathname.split('/').filter(Boolean)[0] || '';
        if (/^[a-zA-Z0-9_-]{11}$/.test(vid)) {
          directEmbedUrl = `https://www.youtube.com/embed/${vid}?autoplay=0&rel=0&playsinline=1`;
        }
      } else if (host.endsWith('youtube.com')) {
        const vid =
          parsed.searchParams.get('v') ||
          parsed.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/)?.[1] ||
          '';
        if (/^[a-zA-Z0-9_-]{11}$/.test(vid)) {
          directEmbedUrl = `https://www.youtube.com/embed/${vid}?autoplay=0&rel=0&playsinline=1`;
        }
      } else if (host.endsWith('instagram.com')) {
        const m = parsed.pathname.match(/^\/(p|reel|reels|tv)\/([a-zA-Z0-9_-]{5,40})/);
        if (m) {
          directEmbedUrl = `https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/embed`;
        }
      }
    } catch {
      directEmbedUrl = null;
    }

    const activeFrameUrl = directEmbedUrl && !tab.readerMode ? directEmbedUrl : proxyUrl;
    const nativeDeepLink = `m2mbrowser://open?url=${encodeURIComponent(tab.url)}`;
    const showCompatibilityCard = isDrmOrStrictAuth && !tab.readerMode && !directEmbedUrl && !forceProxyTabs[tab.id];

    return (
      <div className="h-full flex flex-col bg-[#0C1222]">
        {/* Clean Page Controls Bar */}
        <div
          className={`px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 text-[11px] ${
            tab.incognito
              ? 'bg-[#1D1233] border-violet-500/35 text-violet-100'
              : 'bg-[#12192E] border-white/10 text-slate-300'
          }`}
        >
          <span className="truncate min-w-0 flex-1">
            {tab.incognito
              ? 'Incognito tab — local cookies & storage clear when closed (not a VPN).'
              : tab.readerMode
                ? 'Reader Mode'
                : directEmbedUrl
                  ? 'Embedded Player'
                  : displayHost || 'Web View'}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {isYouTubeHostUrl(tab.url) && rawYouTubeTabs[tab.id] && (
              <button
                type="button"
                onClick={() => setRawYouTubeTabs((prev) => ({ ...prev, [tab.id]: false }))}
                className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-semibold whitespace-nowrap"
              >
                Live YouTube View
              </button>
            )}
            {tab.incognito && (
              <button
                type="button"
                onClick={() => void destroyIncognitoProxySession().then(() => createOrRenewProxySession('desktop', true))}
                className="px-2 py-0.5 rounded border border-violet-400/50 hover:bg-violet-500/20 text-[10px] font-semibold whitespace-nowrap"
              >
                Wipe Jar Now
              </button>
            )}
            <button
              type="button"
              onClick={() => updateTab(tab.id, { readerMode: !tab.readerMode })}
              className="px-2 py-0.5 rounded border border-white/15 hover:bg-white/10 text-[10px] font-semibold whitespace-nowrap"
            >
              {tab.readerMode ? 'Web View' : 'Reader Mode'}
            </button>
            <button
              type="button"
              onClick={() => navigateTabToUrl(tab.id, tab.url)}
              className="px-2 py-0.5 rounded border border-white/15 hover:bg-white/10 text-[10px] font-semibold whitespace-nowrap"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setShowAiDrawer(true)}
              className="px-2 py-0.5 rounded bg-[#8055F7] text-white text-[10px] font-semibold whitespace-nowrap"
            >
              AI Summary
            </button>
            {isDrmOrStrictAuth && (
              <a
                href={nativeDeepLink}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-semibold whitespace-nowrap"
              >
                <Cpu className="w-3 h-3" />
                <span>M2M Native</span>
              </a>
            )}
            <a
              href={tab.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] font-semibold whitespace-nowrap"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Open Directly</span>
            </a>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden relative">
          {tab.readerMode ? (
            <div className={`h-full overflow-y-auto p-6 sm:p-10 ${isLight ? 'bg-white text-slate-900' : 'bg-[#0F1629] text-slate-100'}`}>
              <article className="max-w-3xl mx-auto space-y-4">
                <h1 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
                  {reader?.title || tab.title}
                </h1>
                <p className="text-xs font-mono text-slate-400 break-all">{tab.url}</p>
                {reader?.description && (
                  <p className="text-sm font-medium text-[#16C7DF]">{reader.description}</p>
                )}
                <div className="space-y-3 text-sm leading-relaxed">
                  {reader?.paragraphs?.length ? (
                    reader.paragraphs.map((p, i) => <p key={i}>{p}</p>)
                  ) : (
                    <p className="text-slate-400">
                      Extracting readable article content... If this site blocks automated text extraction, click <strong>Open Directly</strong> above or switch back to <strong>Web View</strong>.
                    </p>
                  )}
                </div>
              </article>
            </div>
          ) : showCompatibilityCard ? (
            <div className="h-full flex items-center justify-center p-6 bg-[#0C1222]">
              <div className="max-w-lg w-full rounded-2xl border border-white/12 bg-[#141D33] p-6 sm:p-8 text-center space-y-4">
                <h2 className="font-display text-xl font-bold text-white">
                  Open {displayHost || 'Site'} Directly
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {isDrmStreamingHost
                    ? `${displayHost} uses DRM-protected video playback that cannot run inside a proxied web frame (which causes playback errors like "Something went wrong on our side"). Open it directly in your browser for full HD playback and sign-in.`
                    : `${displayHost} enforces strict browser verification or secure login checks that block proxied web frames. Open it directly for full functionality.`}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <a
                    href={tab.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8055F7] to-[#16C7DF] text-white text-xs sm:text-sm font-bold whitespace-nowrap"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open {displayHost || 'Site'} in Browser</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setForceProxyTabs((prev) => ({ ...prev, [tab.id]: true }))}
                    className="px-4 py-2.5 rounded-xl border border-white/15 hover:bg-white/10 text-slate-200 text-xs font-semibold whitespace-nowrap"
                  >
                    Try Web Frame Anyway
                  </button>
                </div>
                <p className="text-[11px] font-mono text-slate-500 break-all">{tab.url}</p>
              </div>
            </div>
          ) : !activeFrameUrl ? (
            <div className="h-full flex items-center justify-center p-6 text-center text-xs text-slate-400">
              {tab.incognito
                ? 'Creating isolated ephemeral Incognito session...'
                : 'Starting secure M2M browser session...'}
            </div>
          ) : (
            <div className="h-full w-full flex justify-center bg-slate-950">
              <iframe
                key={`${tab.id}-${tab.url}-${isDesktop ? 'desk' : 'mob'}-${directEmbedUrl ? 'emb' : effectiveSession?.sessionId || 'p'}`}
                src={activeFrameUrl}
                title={tab.title}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals allow-presentation"
                allow="accelerometer; autoplay; camera; clipboard-read; clipboard-write; encrypted-media; fullscreen; geolocation; gyroscope; microphone; picture-in-picture; web-share"
                referrerPolicy="no-referrer-when-downgrade"
                className={`h-full bg-white border-0 transition-all ${
                  isDesktop ? 'w-full' : 'w-[412px] max-w-full border-x border-white/15'
                }`}
              />
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderTabPill = (tab: M2MBrowserTab, vertical = false) => {
    const active = tab.id === activeTab?.id;
    const grp = tabGroups.find((g) => g.id === tab.groupId);
    const grpDot = TAB_GROUP_COLORS.find((c) => c.id === grp?.color)?.dot || '';
    return (
      <div
        key={tab.id}
        onClick={() => {
          setActiveTabId(tab.id);
          updateTab(tab.id, { lastActiveAt: Date.now() });
        }}
        className={`group flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors shrink-0 ${
          vertical ? 'w-full' : 'max-w-[190px] min-w-[110px]'
        } ${
          active
            ? isLight
              ? 'bg-white text-slate-900 shadow-xs border border-slate-300'
              : 'bg-[#1D2847] text-white border border-[#8055F7]/50'
            : isLight
              ? 'text-slate-600 hover:bg-slate-200/70 border border-transparent'
              : 'text-slate-400 hover:bg-white/5 border border-transparent'
        }`}
      >
        {grpDot && <span className={`w-2 h-2 rounded-full shrink-0 ${grpDot}`} />}
        {tab.pinned && <Pin className="w-3 h-3 text-amber-400 shrink-0" />}
        {tab.incognito && <ShieldCheck className="w-3 h-3 text-violet-400 shrink-0" />}
        {tab.suspended && <Zap className="w-3 h-3 text-cyan-400 shrink-0" />}
        <span className="truncate flex-1 font-medium">{tab.title}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            updateTab(tab.id, { pinned: !tab.pinned });
          }}
          className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white/15 shrink-0"
          title={tab.pinned ? 'Unpin tab' : 'Pin tab'}
        >
          <Pin className="w-2.5 h-2.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleDuplicateTab(tab);
          }}
          className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white/15 shrink-0"
          title="Duplicate tab"
        >
          <Copy className="w-2.5 h-2.5" />
        </button>
        {!tab.pinned && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleCloseTab(tab.id);
            }}
            className="p-0.5 rounded hover:bg-rose-500/30 hover:text-rose-300 shrink-0"
            aria-label="Close tab"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
    );
  };

  const activeSafety = activeTab?.safetyStatus;
  const activeEngineObj =
    SEARCH_ENGINES.find((e) => e.id === settings.defaultEngine) || SEARCH_ENGINES[0];
  const shellChrome = isLight
    ? 'bg-slate-100 border-slate-200 text-slate-900'
    : `${theme.chromeBg} border-white/10 text-slate-100`;

  return (
    <div
      ref={rootRef}
      className={`h-[calc(100vh-4rem)] min-h-[600px] w-full flex flex-col overflow-hidden border rounded-2xl ${
        isLight ? 'border-slate-300 bg-[#F4F6FA] text-slate-900' : 'border-white/10 bg-[#0C1222] text-slate-100'
      }`}
    >
      {/* Top Tab Bar (Horizontal mode) */}
      {!settings.verticalTabs && (
        <div className={`px-2 py-1.5 border-b flex items-center gap-1.5 overflow-x-auto ${shellChrome}`}>
          <button
            type="button"
            onClick={() => updateSettings({ verticalTabs: true })}
            title="Switch to vertical tab rail"
            className="p-1.5 rounded-lg hover:bg-white/10 shrink-0"
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>
          <div className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto">
            {tabs.map((t) => renderTabPill(t, false))}
          </div>
          <button
            type="button"
            onClick={() => handleOpenNewTab('newtab', false)}
            title="New Tab (Ctrl+T)"
            className="p-1.5 rounded-lg hover:bg-white/10 shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowGroupCreator((v) => !v)}
            title="Create Tab Group"
            className="p-1.5 rounded-lg hover:bg-white/10 shrink-0"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowClosedMenu((v) => !v)}
              title="Recently closed tabs"
              className="p-1.5 rounded-lg hover:bg-white/10"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            {showClosedMenu && (
              <div className="absolute right-0 top-full mt-1 w-64 rounded-xl border border-white/15 bg-[#131B31] text-slate-100 shadow-2xl p-2 z-40 space-y-1 text-xs">
                <p className="px-2 py-1 text-[10px] font-bold uppercase text-slate-400">Recently Closed</p>
                {closedTabs.length === 0 ? (
                  <p className="px-2 py-1 text-[11px] text-slate-500">No closed tabs yet.</p>
                ) : (
                  closedTabs.slice(0, 6).map((c, idx) => (
                    <button
                      key={`${c.closedAt}-${idx}`}
                      type="button"
                      onClick={() => {
                        setShowClosedMenu(false);
                        const id = handleOpenNewTab(c.kind);
                        if (c.kind === 'web' && /^https?:\/\//i.test(c.url)) {
                          navigateTabToUrl(id, c.url);
                        }
                      }}
                      className="w-full text-left px-2 py-1.5 rounded hover:bg-white/10 truncate"
                    >
                      {c.title}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => handleOpenNewTab('newtab', true)}
            title="New Incognito Tab (Ctrl+Shift+N)"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-600/20 border border-violet-500/40 text-violet-300 text-[10px] font-semibold whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-3 h-3" />
            <span>Incognito</span>
          </button>
        </div>
      )}

      {/* Optional inline Tab Group Creator */}
      {showGroupCreator && (
        <div className="px-3 py-2 bg-[#161F38] border-b border-white/10 flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="Group name (e.g. Research)"
            className="px-2.5 py-1 rounded-lg border border-white/15 bg-[#0C1222] text-white"
          />
          <div className="flex gap-1">
            {TAB_GROUP_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setNewGroupColor(c.id)}
                className={`w-5 h-5 rounded-full ${c.dot} ${newGroupColor === c.id ? 'ring-2 ring-white' : ''}`}
                title={c.label}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => void handleCreateTabGroup()}
            className="px-3 py-1 rounded-lg bg-[#8055F7] text-white font-semibold"
          >
            Create Group
          </button>
          <button
            type="button"
            onClick={() => setShowGroupCreator(false)}
            className="p-1 text-slate-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Smart Address Bar / Navigation Toolbar */}
      <div className={`px-2 py-1.5 border-b flex items-center gap-1.5 ${shellChrome}`}>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!activeTab || activeTab.historyIndex <= 0) return;
              const idx = activeTab.historyIndex - 1;
              const prevUrl = activeTab.history[idx];
              if (prevUrl && /^https?:\/\//i.test(prevUrl)) {
                updateTab(activeTab.id, { url: prevUrl, historyIndex: idx, kind: 'web' });
              }
            }}
            className="p-1.5 rounded-lg hover:bg-white/10"
            aria-label="Back"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!activeTab || activeTab.historyIndex >= activeTab.history.length - 1) return;
              const idx = activeTab.historyIndex + 1;
              const nextUrl = activeTab.history[idx];
              if (nextUrl && /^https?:\/\//i.test(nextUrl)) {
                updateTab(activeTab.id, { url: nextUrl, historyIndex: idx, kind: 'web' });
              }
            }}
            className="p-1.5 rounded-lg hover:bg-white/10"
            aria-label="Forward"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              activeTab?.kind === 'web'
                ? navigateTabToUrl(activeTab.id, activeTab.url)
                : activeTab?.kind === 'search' && activeTab.query
                  ? void runSearch(activeTab.id, activeTab.query, activeTab.aiMode)
                  : undefined
            }
            className="p-1.5 rounded-lg hover:bg-white/10"
            aria-label="Reload"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => activeTab && navigateInternal(activeTab.id, 'newtab')}
            className="p-1.5 rounded-lg hover:bg-white/10"
            aria-label="Home"
          >
            <Home className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Omnibox Input */}
        <div className="relative flex-1 min-w-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleOmniboxSubmit(omniboxValue, false);
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs ${
              isLight
                ? 'bg-white border-slate-300 focus-within:border-blue-500'
                : 'bg-[#0A1020] border-white/15 focus-within:border-[#8055F7]'
            }`}
          >
            <span className="shrink-0" title={activeSafety === 'unsafe' ? 'Security warning' : 'Connection status'}>
              {activeSafety === 'unsafe' ? (
                <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
              ) : activeSafety === 'caution' ? (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
              ) : activeTab?.url?.startsWith('https://') ? (
                <Lock className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Globe className="w-3.5 h-3.5 text-[#16C7DF]" />
              )}
            </span>

            <select
              aria-label="Default search engine"
              value={settings.defaultEngine}
              onChange={(e) =>
                updateSettings({ defaultEngine: e.target.value as BrowserSettingsState['defaultEngine'] })
              }
              className="bg-transparent text-[10px] font-bold text-[#16C7DF] focus:outline-none cursor-pointer shrink-0"
            >
              {SEARCH_ENGINES.map((e) => (
                <option key={e.id} value={e.id} className="bg-[#0C1222] text-white">
                  {e.shortLabel}
                </option>
              ))}
            </select>

            <input
              ref={omniboxRef}
              type="text"
              value={omniboxValue}
              onFocus={() => setShowOmniboxSug(true)}
              onBlur={() => setTimeout(() => setShowOmniboxSug(false), 160)}
              onChange={(e) => setOmniboxValue(e.target.value)}
              placeholder={`Search ${activeEngineObj.shortLabel} or enter website URL...`}
              className="flex-1 min-w-0 bg-transparent text-xs focus:outline-none"
            />

            <button
              type="button"
              onClick={() => void handleToggleStarCurrent()}
              title="Bookmark current page"
              className="p-0.5 rounded hover:bg-white/10 shrink-0"
            >
              <Star
                className={`w-3.5 h-3.5 ${isCurrentBookmarked ? 'fill-amber-400 text-amber-400' : 'text-slate-400'}`}
              />
            </button>
            <button
              type="button"
              onClick={() => {
                setQrTab('share');
                setShowQrModal(true);
              }}
              title="QR Code Scanner & Share"
              className="p-0.5 rounded hover:bg-white/10 shrink-0 text-slate-400"
            >
              <QrCode className="w-3.5 h-3.5" />
            </button>
            {activeTab?.kind === 'web' && (
              <>
                <button
                  type="button"
                  onClick={() => updateTab(activeTab.id, { readerMode: !activeTab.readerMode })}
                  title="Reader Mode"
                  className={`p-0.5 rounded shrink-0 ${activeTab.readerMode ? 'text-[#16C7DF]' : 'text-slate-400 hover:bg-white/10'}`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextDesktop = activeTab.desktopMode === false;
                    updateTab(activeTab.id, { desktopMode: nextDesktop });
                    const targetSess = activeTab.incognito ? incognitoProxySession : proxySession;
                    if (targetSess) {
                      void fetch('/api/browser/session', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          sessionId: targetSess.sessionId,
                          sig: targetSess.sig,
                          uaMode: nextDesktop ? 'desktop' : 'mobile',
                        }),
                      }).catch(() => {});
                    }
                  }}
                  title={activeTab.desktopMode !== false ? 'Switch to Mobile view' : 'Switch to Desktop view'}
                  className="p-0.5 rounded text-slate-400 hover:bg-white/10 shrink-0"
                >
                  {activeTab.desktopMode !== false ? <Monitor className="w-3.5 h-3.5 text-[#16C7DF]" /> : <Smartphone className="w-3.5 h-3.5 text-amber-400" />}
                </button>
              </>
            )}
          </form>

          {showOmniboxSug && omniboxSuggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 rounded-xl border border-white/15 bg-[#131B31] text-slate-100 shadow-2xl overflow-hidden z-40">
              {omniboxSuggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onMouseDown={() => handleOmniboxSubmit(s, false)}
                  className="w-full px-3 py-2 text-xs text-left hover:bg-white/10 flex items-center gap-2"
                >
                  <Search className="w-3.5 h-3.5 text-[#16C7DF] shrink-0" />
                  <span className="truncate">{s}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Toolbar Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleToggleSplitScreen}
            title="Split Screen (Ctrl+\)"
            className={`p-1.5 rounded-lg ${splitTab ? 'bg-[#8055F7] text-white' : 'hover:bg-white/10'}`}
          >
            <Columns2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeTab) {
                updateTab(activeTab.id, { muted: !activeTab.muted });
              }
            }}
            title="Toggle tab mute"
            className="p-1.5 rounded-lg hover:bg-white/10 hidden sm:inline-flex"
          >
            {activeTab?.muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            title="Fullscreen browsing"
            className="p-1.5 rounded-lg hover:bg-white/10 hidden sm:inline-flex"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setShowArchModal(true)}
            title="Native browser engine architecture"
            className="p-1.5 rounded-lg hover:bg-white/10 hidden md:inline-flex"
          >
            <Cpu className="w-3.5 h-3.5 text-[#16C7DF]" />
          </button>
          <button
            type="button"
            onClick={() => activeTab && navigateInternal(activeTab.id, 'profile')}
            title="Profile, Cloud Sync & Vault"
            className="p-1.5 rounded-lg hover:bg-white/10"
          >
            <UserCheck className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowAiDrawer(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-[#8055F7] to-[#2563EB] text-white text-xs font-bold whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI</span>
          </button>
        </div>
      </div>

      {/* Quick Internal Pages Bar */}
      <div className={`px-2 py-1 border-b flex items-center gap-1 overflow-x-auto text-[11px] ${shellChrome}`}>
        {(
          [
            { kind: 'bookmarks', label: 'Bookmarks', icon: Bookmark },
            { kind: 'history', label: 'History', icon: History },
            { kind: 'downloads', label: `Downloads${downloads.length ? ` (${downloads.length})` : ''}`, icon: Download },
            { kind: 'pdf', label: 'PDF', icon: FileText },
            { kind: 'privacy', label: 'Privacy', icon: ShieldCheck },
            { kind: 'settings', label: 'Settings', icon: Settings },
            { kind: 'profile', label: 'Sync & Vault', icon: Lock },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab?.kind === item.kind;
          return (
            <button
              key={item.kind}
              type="button"
              onClick={() => activeTab && navigateInternal(activeTab.id, item.kind)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md whitespace-nowrap shrink-0 transition-colors ${
                active ? 'bg-[#8055F7]/25 text-[#c4b5fd] font-semibold' : 'hover:bg-white/10 opacity-80'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{item.label}</span>
            </button>
          );
        })}
        {splitTab && (
          <div className="ml-auto flex items-center gap-1 shrink-0">
            <select
              value={splitRatio}
              onChange={(e) => setSplitRatio(e.target.value as '50-50' | '65-35' | '35-65')}
              className="bg-transparent border border-white/15 rounded px-1.5 py-0.5 text-[10px]"
            >
              <option value="50-50" className="bg-[#0C1222]">50 / 50</option>
              <option value="65-35" className="bg-[#0C1222]">65 / 35</option>
              <option value="35-65" className="bg-[#0C1222]">35 / 65</option>
            </select>
          </div>
        )}
      </div>

      {/* Find-on-Page Bar */}
      {findOpen && (
        <div className="px-3 py-1.5 bg-[#151D38] border-b border-white/10 flex items-center gap-2 text-xs">
          <Search className="w-3.5 h-3.5 text-[#16C7DF]" />
          <input
            autoFocus
            type="text"
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="Find text on page (use browser Ctrl+F for cross-origin iframes)..."
            className="flex-1 bg-transparent focus:outline-none"
          />
          <button type="button" onClick={() => setFindOpen(false)} className="p-1 hover:bg-white/10 rounded">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Content Area (+ optional Vertical Tab Sidebar) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {settings.verticalTabs && (
          <aside className={`w-56 border-r flex flex-col p-2 gap-1.5 overflow-y-auto shrink-0 ${shellChrome}`}>
            <div className="flex items-center justify-between px-1 pb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Tabs ({tabs.length})</span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => handleOpenNewTab('newtab', false)}
                  className="p-1 rounded hover:bg-white/10"
                  title="New Tab"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ verticalTabs: false })}
                  className="p-1 rounded hover:bg-white/10"
                  title="Horizontal tabs"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {tabs.map((t) => renderTabPill(t, true))}
          </aside>
        )}

        {/* Active Viewport (+ optional Split-Screen pane) */}
        <div className="flex-1 min-w-0 min-h-0 flex overflow-hidden">
          <div
            className={`min-w-0 min-h-0 overflow-hidden ${
              splitTab
                ? splitRatio === '65-35'
                  ? 'w-[65%] border-r border-white/15'
                  : splitRatio === '35-65'
                    ? 'w-[35%] border-r border-white/15'
                    : 'w-1/2 border-r border-white/15'
                : 'w-full'
            }`}
          >
            {activeTab && renderTabViewport(activeTab)}
          </div>
          {splitTab && (
            <div
              className={`min-w-0 min-h-0 overflow-hidden ${
                splitRatio === '65-35' ? 'w-[35%]' : splitRatio === '35-65' ? 'w-[65%]' : 'w-1/2'
              }`}
            >
              {renderTabViewport(splitTab)}
            </div>
          )}
        </div>
      </div>

      {/* Modals & Sidebars */}
      <BrowserAiDrawer
        isOpen={showAiDrawer}
        onClose={() => setShowAiDrawer(false)}
        pageTitle={activeTab?.title || 'M2M Browser'}
        pageUrl={activeTab?.url || ''}
        pageText={
          activeTab?.kind === 'pdf'
            ? activeTab.pdfText || ''
            : activeTab
              ? (readerDataMap[activeTab.id]?.paragraphs || []).join('\n\n')
              : ''
        }
        openTabs={tabs
          .filter((t) => /^https?:\/\//i.test(t.url))
          .map((t) => ({
            id: t.id,
            title: t.title,
            url: t.url,
            excerpt: (readerDataMap[t.id]?.paragraphs || []).slice(0, 6).join(' '),
          }))}
        onOpenAuth={onOpenAuth}
        onOpenBilling={onOpenBilling}
        onNoteSaved={() => void refreshCloudData()}
      />

      <BrowserQrScannerModal
        isOpen={showQrModal}
        initialTab={qrTab}
        activeUrl={activeTab?.url || ''}
        activeTitle={activeTab?.title || ''}
        onClose={() => setShowQrModal(false)}
        onOpenUrl={handleOpenUrlInActiveOrNew}
      />

      <BrowserArchitectureModal
        isOpen={showArchModal}
        onClose={() => setShowArchModal(false)}
      />

      {/* Keep PictureInPicture2 / Clock references clean if needed via tooltip accessibility */}
      <span className="sr-only">
        <PictureInPicture2 />
        <Clock />
      </span>
    </div>
  );
}
