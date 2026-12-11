import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Captions,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  History,
  Home,
  ListChecks,
  Loader2,
  LogIn,
  Maximize2,
  MessageSquare,
  Minimize2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  ThumbsUp,
  Trash2,
  UserPlus,
  Volume2,
  X,
  Youtube,
} from 'lucide-react';
import {
  extractTimestampsFromMarkdown,
  extractYouTubeLinksFromText,
  formatSecondsTimestamp,
  parseYouTubeInput,
  parseYouTubeTimeParam,
} from '../../shared/youtubeUtils';
import { useAuth } from '../context/AuthContext';
import {
  clearYoutubeSearchHistory,
  clearYoutubeWatchHistory,
  deleteYoutubeSearchHistoryItem,
  deleteYoutubeWatchHistoryItem,
  fetchYoutubeSearchHistory,
  fetchYoutubeWatchHistory,
  recordYoutubeSearchHistory,
  type YoutubeSearchHistoryItem,
  type YoutubeWatchHistoryItem,
} from '../lib/firestoreService';
import {
  useBackgroundPlayer,
  type YouTubeChapterItem,
  type YouTubeCommentItem,
  type YouTubeSearchVideoItem,
  type YouTubeVideoMetadata,
} from '../context/BackgroundPlayerContext';

export type {
  YouTubeChapterItem,
  YouTubeCommentItem,
  YouTubeSearchVideoItem,
  YouTubeVideoMetadata,
};

interface YouTubeVideoPlayerPanelProps {
  isPanelVisible?: boolean;
  latestAnalysisMarkdown: string;
  allChatTextForLinks: string;
  activeLanguage: string;
  isGenerating: boolean;
  hasAssistantMessage: boolean;
  isSpeakingLatest: boolean;
  isLoadingAudio: boolean;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onSpeakLatest: () => void;
  onAnalyzeVideo: (mode: string, promptText: string, explicitVideoUrl?: string) => void;
}

const HOME_CATEGORIES = [
  { id: 'home', label: 'Home' },
  { id: 'music', label: 'Music' },
  { id: 'tech', label: 'Tech & AI' },
  { id: 'education', label: 'Education' },
  { id: 'movies', label: 'Movies & Trailers' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'news', label: 'News & Podcasts' },
  { id: 'science', label: 'Science & Space' },
] as const;

type LibrarySectionTab = 'home' | 'watch_history' | 'search_history';

function formatRelativeTime(ms: number | undefined): string {
  if (!ms) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString();
}

export function YouTubeVideoPlayerPanel({
  isPanelVisible = true,
  latestAnalysisMarkdown,
  allChatTextForLinks,
  activeLanguage,
  isGenerating,
  hasAssistantMessage,
  isSpeakingLatest,
  isLoadingAudio,
  onOpenAuth,
  onSpeakLatest,
  onAnalyzeVideo,
}: YouTubeVideoPlayerPanelProps) {
  const { firebaseUser, userProfile, isVerified, resendVerificationEmail } = useAuth();
  const {
    activeVideoUrl,
    parsedVideo: parsedActive,
    embedUrl,
    privacyEmbed,
    metadata,
    loadingMeta,
    metaError,
    dockModeOverride,
    watchHistoryVersion,
    playVideo,
    jumpToTime,
    togglePrivacyEmbed,
    reloadPlayer,
    closePlayer,
    setMiniMode,
    setDockModeOverride,
    reportSlotRect,
  } = useBackgroundPlayer();

  const [urlOrQuery, setUrlOrQuery] = useState(activeVideoUrl);
  const [jumpInput, setJumpInput] = useState('');
  const [activeDataTab, setActiveDataTab] = useState<
    'none' | 'chapters' | 'description' | 'comments' | 'captions' | 'related'
  >('none');

  // Home Videos + Search Results state
  const [libraryTab, setLibraryTab] = useState<LibrarySectionTab>('home');
  const [activeCategory, setActiveCategory] = useState<string>('home');
  const [searchResults, setSearchResults] = useState<YouTubeSearchVideoItem[]>([]);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lastSearchLabel, setLastSearchLabel] = useState<string>('Home');
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [verificationSent, setVerificationSent] = useState(false);

  // YouTube Search History & Watch History state (persisted in Firestore per signed-in user)
  const [searchHistory, setSearchHistory] = useState<YoutubeSearchHistoryItem[]>([]);
  const [watchHistory, setWatchHistory] = useState<YoutubeWatchHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [confirmClearWatch, setConfirmClearWatch] = useState(false);
  const [confirmClearSearch, setConfirmClearSearch] = useState(false);

  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const playerSlotRef = useRef<HTMLDivElement | null>(null);
  const initialHomeLoadedRef = useRef(false);

  const isSignedInVerified = Boolean(firebaseUser?.uid && isVerified && userProfile);

  const detectedTimestamps = useMemo(
    () => extractTimestampsFromMarkdown(latestAnalysisMarkdown),
    [latestAnalysisMarkdown]
  );

  const discoveredLinks = useMemo(
    () => extractYouTubeLinksFromText(allChatTextForLinks),
    [allChatTextForLinks]
  );

  useEffect(() => {
    if (activeVideoUrl) {
      setUrlOrQuery(activeVideoUrl);
    }
  }, [activeVideoUrl]);

  const loadUserYouTubeHistory = useCallback(async () => {
    if (!firebaseUser?.uid || !isVerified || !userProfile) {
      setSearchHistory([]);
      setWatchHistory([]);
      return;
    }
    setLoadingHistory(true);
    try {
      const [searches, watched] = await Promise.all([
        fetchYoutubeSearchHistory(firebaseUser.uid),
        fetchYoutubeWatchHistory(firebaseUser.uid),
      ]);
      setSearchHistory(searches);
      setWatchHistory(watched);
    } catch (err) {
      console.error('Failed to load YouTube history:', err);
    } finally {
      setLoadingHistory(false);
    }
  }, [firebaseUser?.uid, isVerified, userProfile]);

  useEffect(() => {
    void loadUserYouTubeHistory();
  }, [loadUserYouTubeHistory, watchHistoryVersion]);

  const loadYouTubeHomeCategory = useCallback(async (categoryId: string, labelText?: string) => {
    setLoadingSearch(true);
    setSearchError(null);
    setActiveCategory(categoryId);
    if (labelText) setLastSearchLabel(labelText);

    try {
      const resp = await fetch(`/api/youtube/home?category=${encodeURIComponent(categoryId)}`);
      const data = (await resp.json()) as {
        error?: string;
        videos?: YouTubeSearchVideoItem[];
        category?: { id: string; label: string };
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Unable to load YouTube home videos.');
      }
      setSearchResults(Array.isArray(data.videos) ? data.videos : []);
      if (data.category?.label && !labelText) {
        setLastSearchLabel(data.category.label);
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to load YouTube home videos.');
    } finally {
      setLoadingSearch(false);
    }
  }, []);

  const runLiveYouTubeSearch = useCallback(
    async (queryText: string, labelText?: string, saveToHistory = true) => {
      const cleaned = queryText.trim();
      if (!cleaned) return;
      setLoadingSearch(true);
      setSearchError(null);
      setActiveCategory('custom');
      setLibraryTab('home');
      setLastSearchLabel(labelText || `"${cleaned}"`);

      try {
        const resp = await fetch(`/api/youtube/search?q=${encodeURIComponent(cleaned)}`);
        const data = (await resp.json()) as {
          error?: string;
          videos?: YouTubeSearchVideoItem[];
        };
        if (!resp.ok) {
          throw new Error(data.error || 'Unable to search YouTube right now.');
        }
        const videos = Array.isArray(data.videos) ? data.videos : [];
        setSearchResults(videos);

        if (saveToHistory && firebaseUser?.uid && isVerified && userProfile) {
          void recordYoutubeSearchHistory({
            userId: firebaseUser.uid,
            query: cleaned,
            category: 'search',
            resultCount: videos.length,
          })
            .then(() => fetchYoutubeSearchHistory(firebaseUser.uid))
            .then((updated) => setSearchHistory(updated))
            .catch((err) => {
              console.error('Failed to save YouTube search history:', err);
            });
        }
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Unable to search YouTube.');
      } finally {
        setLoadingSearch(false);
      }
    },
    [firebaseUser?.uid, isVerified, userProfile]
  );

  // Load YouTube Home Screen videos immediately on opening the YouTube section
  useEffect(() => {
    if (!initialHomeLoadedRef.current) {
      initialHomeLoadedRef.current = true;
      void loadYouTubeHomeCategory('home', 'Home');
    }
  }, [loadYouTubeHomeCategory]);

  useEffect(() => {
    if (!metadata) {
      setActiveDataTab('none');
      return;
    }
    if (metadata.chapters && metadata.chapters.length > 0) {
      setActiveDataTab('chapters');
    } else if (metadata.description) {
      setActiveDataTab('description');
    } else if (metadata.relatedVideos && metadata.relatedVideos.length > 0) {
      setActiveDataTab('related');
    } else {
      setActiveDataTab('none');
    }
  }, [metadata]);

  const handlePlaySelectedVideo = (videoUrl: string, startSec = 0) => {
    setUrlOrQuery(videoUrl);
    playVideo(videoUrl, startSec);
  };

  const handleLoadOrSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlOrQuery.trim();
    if (!trimmed) return;

    const parsed = parseYouTubeInput(trimmed);
    if (parsed.videoId && parsed.canonicalWatchUrl) {
      handlePlaySelectedVideo(parsed.canonicalWatchUrl, parsed.startSeconds);
      return;
    }

    if (parsed.playlistId) {
      handlePlaySelectedVideo(trimmed, 0);
      return;
    }

    void runLiveYouTubeSearch(trimmed, `"${trimmed}"`, true);
  };

  const handleDeleteSearchHistoryItem = async (searchId: string) => {
    if (!firebaseUser?.uid) return;
    setSearchHistory((prev) => prev.filter((item) => item.id !== searchId));
    try {
      await deleteYoutubeSearchHistoryItem(firebaseUser.uid, searchId);
    } catch (err) {
      console.error('Failed to delete search history item:', err);
      void loadUserYouTubeHistory();
    }
  };

  const handleClearSearchHistory = async () => {
    if (!firebaseUser?.uid) return;
    setSearchHistory([]);
    setConfirmClearSearch(false);
    try {
      await clearYoutubeSearchHistory(firebaseUser.uid);
    } catch (err) {
      console.error('Failed to clear search history:', err);
      void loadUserYouTubeHistory();
    }
  };

  const handleDeleteWatchHistoryItem = async (videoId: string) => {
    if (!firebaseUser?.uid) return;
    setWatchHistory((prev) => prev.filter((item) => item.videoId !== videoId));
    try {
      await deleteYoutubeWatchHistoryItem(firebaseUser.uid, videoId);
    } catch (err) {
      console.error('Failed to delete watch history item:', err);
      void loadUserYouTubeHistory();
    }
  };

  const handleClearWatchHistory = async () => {
    if (!firebaseUser?.uid) return;
    setWatchHistory([]);
    setConfirmClearWatch(false);
    try {
      await clearYoutubeWatchHistory(firebaseUser.uid);
    } catch (err) {
      console.error('Failed to clear watch history:', err);
      void loadUserYouTubeHistory();
    }
  };

  const handleJumpToTime = (secs: number) => {
    jumpToTime(secs);
  };

  const handleJumpFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const secs = parseYouTubeTimeParam(jumpInput);
    handleJumpToTime(secs);
  };

  const isUnavailable = Boolean(metadata && metadata.isAvailable === false);
  const isEmbedDisabled = Boolean(
    metadata && metadata.isAvailable !== false && metadata.playableInEmbed === false
  );

  // Measure slot bounds so PersistentYouTubeStage docks cleanly over this slot when visible
  // and floats smoothly into the bottom-right mini-player when scrolled out of view or minimized.
  useEffect(() => {
    if (!isPanelVisible || !embedUrl || isUnavailable || dockModeOverride === 'mini') {
      reportSlotRect(null);
      return;
    }

    const updateRect = () => {
      const slotEl = playerSlotRef.current;
      const scrollEl = scrollAreaRef.current;
      if (!slotEl || !scrollEl) {
        reportSlotRect(null);
        return;
      }

      const rect = slotEl.getBoundingClientRect();
      const containerRect = scrollEl.getBoundingClientRect();

      if (rect.width < 120 || rect.height < 70) {
        reportSlotRect(null);
        return;
      }

      const topBound = Math.max(containerRect.top, 0);
      const bottomBound = Math.min(containerRect.bottom, window.innerHeight);
      const visibleHeight = Math.min(rect.bottom, bottomBound) - Math.max(rect.top, topBound);

      if (visibleHeight < rect.height * 0.55 || rect.top < topBound - 12) {
        reportSlotRect(null);
        return;
      }

      reportSlotRect({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      });
    };

    let rafId = 0;
    const scheduleUpdate = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateRect);
    };

    scheduleUpdate();

    const ro = new ResizeObserver(scheduleUpdate);
    if (playerSlotRef.current) ro.observe(playerSlotRef.current);
    if (scrollAreaRef.current) ro.observe(scrollAreaRef.current);

    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('scroll', scheduleUpdate, true);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('scroll', scheduleUpdate, true);
    };
  }, [isPanelVisible, embedUrl, isUnavailable, dockModeOverride, reportSlotRect]);

  useEffect(() => {
    return () => {
      reportSlotRect(null);
    };
  }, [reportSlotRect]);

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-950 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 min-w-0">
      {/* Top YouTube Account Banner + Search Bar + Quick Search History */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
        {/* Built-in YouTube Sign Up / Profile Status Bar */}
        {!isSignedInVerified ? (
          firebaseUser && !isVerified ? (
            <div className="px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-amber-900 dark:text-amber-200 font-medium">
                Verify {firebaseUser.email} to sync Watch &amp; Search History.
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    await resendVerificationEmail();
                    setVerificationSent(true);
                  }}
                  className="px-2.5 py-1 rounded-md bg-amber-700 hover:bg-amber-800 text-white font-semibold"
                >
                  {verificationSent ? 'Email Sent' : 'Resend'}
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-700 font-semibold text-amber-900 dark:text-amber-200"
                >
                  I Verified
                </button>
              </div>
            </div>
          ) : (
            <div className="px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  Sign up to save YouTube Watch &amp; Search History
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Sync watched videos, past searches, and AI summaries across devices.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Sign Up</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0 text-slate-700 dark:text-slate-300">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="font-semibold truncate">
                {userProfile?.displayName || firebaseUser?.email}
              </span>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                {watchHistory.length} watched · {searchHistory.length} searches
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLibraryTab('watch_history')}
                className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium whitespace-nowrap"
              >
                Watch History
              </button>
              <button
                type="button"
                onClick={() => setLibraryTab('search_history')}
                className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium whitespace-nowrap"
              >
                Search History
              </button>
            </div>
          </div>
        )}

        {/* Search Input Form */}
        <form onSubmit={handleLoadOrSearch} className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Youtube className="w-4 h-4 text-red-600 dark:text-red-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={urlOrQuery}
              onChange={(e) => setUrlOrQuery(e.target.value)}
              placeholder="Paste YouTube URL / Video ID or search any YouTube topic..."
              aria-label="YouTube URL or search query"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="submit"
            disabled={!urlOrQuery.trim() || loadingSearch}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loadingSearch ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : parseYouTubeInput(urlOrQuery).videoId || parseYouTubeInput(urlOrQuery).playlistId ? (
              <Play className="w-3.5 h-3.5" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            <span>
              {parseYouTubeInput(urlOrQuery).videoId || parseYouTubeInput(urlOrQuery).playlistId
                ? 'Play Video'
                : 'Search YouTube'}
            </span>
          </button>
        </form>

        {/* Quick Search History Strip */}
        {isSignedInVerified && searchHistory.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              <History className="w-3 h-3" />
              <span>Recent:</span>
            </span>
            {searchHistory.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    setUrlOrQuery(item.query);
                    void runLiveYouTubeSearch(item.query, `"${item.query}"`, true);
                  }}
                  className="px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 max-w-[160px] truncate"
                >
                  {item.query}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteSearchHistoryItem(item.id)}
                  title="Remove from search history"
                  aria-label={`Remove search "${item.query}"`}
                  className="pr-1.5 pl-0.5 py-0.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Discovered videos from AI chat responses */}
        {discoveredLinks.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              In chat:
            </span>
            {discoveredLinks.map((item, idx) => {
              const isCurrent = parsedActive.videoId === item.videoId;
              return (
                <button
                  key={`${item.videoId}-${idx}`}
                  type="button"
                  onClick={() => handlePlaySelectedVideo(item.url, 0)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    isCurrent
                      ? 'bg-blue-700 border-blue-700 text-white'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Play className="w-3 h-3" />
                  <span className="font-mono tabular-nums">
                    Video {idx + 1} ({item.videoId})
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Player + Video Data + YouTube Home Screen / Watch History / Search History */}
      <div ref={scrollAreaRef} className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
        {embedUrl && (
          <>
            {/* Playability Warning if YouTube marked this video unavailable or embed-restricted */}
            {(isUnavailable || isEmbedDisabled) && metadata && (
              <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 space-y-2">
                <div className="flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200">
                  <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">
                      {isUnavailable
                        ? `Video "${parsedActive.videoId}" is unavailable on YouTube`
                        : 'Embedded playback is disabled by this creator'}
                    </p>
                    <p className="text-amber-900 dark:text-amber-300">
                      {metadata.playabilityReason}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  {metadata.canonicalUrl && (
                    <a
                      href={metadata.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open on YouTube</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const fallbackFirst = searchResults.find(
                        (v) => v.videoId !== parsedActive.videoId
                      );
                      if (fallbackFirst) {
                        handlePlaySelectedVideo(fallbackFirst.canonicalUrl, 0);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg border border-amber-400 dark:border-amber-700 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 whitespace-nowrap"
                  >
                    Play Next Ready Video Below
                  </button>
                </div>
              </div>
            )}

            {/* Embedded YouTube Player Slot */}
            {!isUnavailable && (
              <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 shadow-xs">
                <div
                  ref={playerSlotRef}
                  className="aspect-video w-full flex flex-col items-center justify-center gap-2 text-center p-4"
                >
                  <Youtube className="w-8 h-8 text-red-500/80" />
                  <p className="text-xs font-medium text-slate-300">
                    {dockModeOverride === 'mini'
                      ? 'Playing in floating background player'
                      : 'Active video continues playing seamlessly in background when you switch AI tools'}
                  </p>
                  {dockModeOverride === 'mini' && (
                    <button
                      type="button"
                      onClick={() => {
                        setDockModeOverride('auto');
                        setMiniMode('expanded');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Dock Player Back Here</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Playback Controls, Player Mode Switch & Jump Timestamp */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <form onSubmit={handleJumpFormSubmit} className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <input
                  type="text"
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  placeholder="Jump mm:ss"
                  aria-label="Jump to video timestamp"
                  className="w-24 px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Go
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (dockModeOverride === 'mini') {
                      setDockModeOverride('auto');
                      setMiniMode('expanded');
                    } else {
                      setDockModeOverride('mini');
                      setMiniMode('expanded');
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap ${
                    dockModeOverride === 'mini'
                      ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {dockModeOverride === 'mini' ? (
                    <>
                      <Maximize2 className="w-3 h-3" />
                      <span>Dock Player</span>
                    </>
                  ) : (
                    <>
                      <Minimize2 className="w-3 h-3" />
                      <span>Float Mini-Player</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={togglePrivacyEmbed}
                  title="Switch between Standard YouTube Embed and Privacy-Enhanced Embed"
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap ${
                    privacyEmbed
                      ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3" />
                  <span>{privacyEmbed ? 'Privacy Embed' : 'Standard Embed'}</span>
                </button>
                <button
                  type="button"
                  onClick={reloadPlayer}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Reload</span>
                </button>
                <button
                  type="button"
                  onClick={closePlayer}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Square className="w-3 h-3" />
                  <span>Stop</span>
                </button>
                {metadata?.canonicalUrl && (
                  <a
                    href={metadata.canonicalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open YouTube</span>
                  </a>
                )}
              </div>
            </div>

            {/* Video Metadata & AI Data Extractors */}
            {loadingMeta ? (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading YouTube video metadata &amp; captions...</span>
              </div>
            ) : metaError ? (
              <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{metaError}</span>
              </div>
            ) : (
              metadata &&
              !isUnavailable && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                      {metadata.title}
                    </h3>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {metadata.authorName}
                        {metadata.subscriberCount ? ` (${metadata.subscriberCount})` : ''}
                      </span>
                      {(metadata.durationSeconds || metadata.durationText) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {metadata.durationText ||
                              (metadata.durationSeconds
                                ? formatSecondsTimestamp(metadata.durationSeconds)
                                : '')}
                          </span>
                        </>
                      )}
                      {metadata.viewCount && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{metadata.viewCount} views</span>
                        </>
                      )}
                      {metadata.likeCount && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <ThumbsUp className="w-3 h-3" />
                            <span>{metadata.likeCount}</span>
                          </span>
                        </>
                      )}
                      {metadata.commentCount && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <MessageSquare className="w-3 h-3" />
                            <span>{metadata.commentCount}</span>
                          </span>
                        </>
                      )}
                      {metadata.publishDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{metadata.publishDate}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* One-click AI All-Data Analysis Actions */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Analyze this video with AI ({activeLanguage})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() =>
                          onAnalyzeVideo(
                            'All Video Data & Full Breakdown',
                            `Watch and analyze all data from ${metadata.canonicalUrl} ("${metadata.title}"). Give me a complete overview, executive summary, timestamped chapters [MM:SS], key facts/quotes, and conclusion in ${activeLanguage}.`,
                            metadata.canonicalUrl
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Extract All Video Data</span>
                      </button>

                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() =>
                          onAnalyzeVideo(
                            'Timestamps & Chapters',
                            `Extract exact timestamped chapters ([MM:SS] format) and topic timeline for ${metadata.canonicalUrl} in ${activeLanguage}.`,
                            metadata.canonicalUrl
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Chapters</span>
                      </button>

                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() =>
                          onAnalyzeVideo(
                            'Transcript & Spoken Notes',
                            `Provide detailed spoken notes, key quotes, and a clean readable breakdown of what is said in ${metadata.canonicalUrl} in ${activeLanguage}.`,
                            metadata.canonicalUrl
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
                      >
                        <Captions className="w-3.5 h-3.5" />
                        <span>Spoken Notes</span>
                      </button>

                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() =>
                          onAnalyzeVideo(
                            'Study Notes, Q&A & MCQs',
                            `Turn ${metadata.canonicalUrl} into structured study notes, 5 important Q&As, 5 MCQs with answers, and exam conclusion in ${activeLanguage}.`,
                            metadata.canonicalUrl
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Study Notes &amp; MCQs</span>
                      </button>

                      {hasAssistantMessage && (
                        <button
                          type="button"
                          disabled={isLoadingAudio}
                          onClick={onSpeakLatest}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 disabled:opacity-60 whitespace-nowrap"
                        >
                          {isLoadingAudio ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isSpeakingLatest ? (
                            <Square className="w-3.5 h-3.5" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                          <span>{isSpeakingLatest ? 'Stop Audio' : `Listen (${activeLanguage})`}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Clickable AI-Detected Chapter Timestamps */}
                  {detectedTimestamps.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Jump to AI chapter timestamps
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {detectedTimestamps.map((ts, idx) => (
                          <button
                            key={`${ts.seconds}-${idx}`}
                            type="button"
                            onClick={() => handleJumpToTime(ts.seconds)}
                            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-blue-600/60 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300 transition-colors"
                          >
                            {ts.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* All Video Data Contents Tabs */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
                    {metadata.chapters && metadata.chapters.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveDataTab((p) => (p === 'chapters' ? 'none' : 'chapters'))
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                          activeDataTab === 'chapters'
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Chapters ({metadata.chapters.length})</span>
                      </button>
                    )}

                    {metadata.description && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveDataTab((p) => (p === 'description' ? 'none' : 'description'))
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                          activeDataTab === 'description'
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <ListChecks className="w-3.5 h-3.5" />
                        <span>Description &amp; Tags</span>
                      </button>
                    )}

                    {metadata.topComments && metadata.topComments.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveDataTab((p) => (p === 'comments' ? 'none' : 'comments'))
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                          activeDataTab === 'comments'
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>
                          Top Comments ({metadata.commentCount || metadata.topComments.length})
                        </span>
                      </button>
                    )}

                    {metadata.transcriptSnippet && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveDataTab((p) => (p === 'captions' ? 'none' : 'captions'))
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                          activeDataTab === 'captions'
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Captions className="w-3.5 h-3.5" />
                        <span>Captions ({metadata.transcriptLanguage || 'Text'})</span>
                      </button>
                    )}

                    {metadata.relatedVideos && metadata.relatedVideos.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveDataTab((p) => (p === 'related' ? 'none' : 'related'))
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                          activeDataTab === 'related'
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Up Next ({metadata.relatedVideos.length})</span>
                      </button>
                    )}
                  </div>

                  {activeDataTab === 'chapters' &&
                    metadata.chapters &&
                    metadata.chapters.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 max-h-56 overflow-y-auto space-y-1">
                        {metadata.chapters.map((ch, idx) => (
                          <button
                            key={`${ch.startSeconds}-${idx}`}
                            type="button"
                            onClick={() => handleJumpToTime(ch.startSeconds)}
                            className="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-white dark:hover:bg-slate-900 flex items-center gap-2.5 text-xs transition-colors"
                          >
                            <span className="font-mono tabular-nums text-[11px] font-semibold text-blue-700 dark:text-blue-400 shrink-0">
                              {ch.timeText}
                            </span>
                            <span className="text-slate-800 dark:text-slate-200 truncate">
                              {ch.title}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                  {activeDataTab === 'description' && metadata.description && (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto">
                        {metadata.description}
                      </p>
                      {metadata.keywords.length > 0 && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Tags: {metadata.keywords.join(' · ')}
                        </p>
                      )}
                    </div>
                  )}

                  {activeDataTab === 'comments' &&
                    metadata.topComments &&
                    metadata.topComments.length > 0 && (
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 max-h-60 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                        {metadata.topComments.map((c, idx) => (
                          <div
                            key={`${c.author}-${idx}`}
                            className="py-2 first:pt-0 last:pb-0 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {c.author}
                              </span>
                              <span className="font-mono tabular-nums">
                                {c.likes !== '0' ? `${c.likes} likes` : ''}
                                {c.likes !== '0' && c.publishedTime ? ' · ' : ''}
                                {c.publishedTime}
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                              {c.text}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                  {activeDataTab === 'captions' && metadata.transcriptSnippet && (
                    <pre className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto">
                      {metadata.transcriptSnippet}
                    </pre>
                  )}

                  {activeDataTab === 'related' &&
                    metadata.relatedVideos &&
                    metadata.relatedVideos.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 max-h-64 overflow-y-auto space-y-2">
                        {metadata.relatedVideos.map((rel, idx) => (
                          <button
                            key={`${rel.videoId}-${idx}`}
                            type="button"
                            onClick={() => handlePlaySelectedVideo(rel.canonicalUrl, 0)}
                            className="w-full text-left p-2 rounded-lg hover:bg-white dark:hover:bg-slate-900 border border-transparent hover:border-slate-200 dark:hover:border-slate-800 flex items-center gap-3 transition-colors"
                          >
                            <img
                              src={rel.thumbnailUrl}
                              alt={rel.title}
                              referrerPolicy="no-referrer"
                              className="w-24 aspect-video rounded object-cover shrink-0 bg-slate-800"
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                                {rel.title}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {rel.channelName} · {rel.durationText}
                                {rel.viewCountText ? ` · ${rel.viewCountText}` : ''}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              )
            )}
          </>
        )}

        {/* YouTube Library Navigation Tabs: Home Screen Videos | Watch History | Search History */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLibraryTab('home')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  libraryTab === 'home'
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Home className="w-3.5 h-3.5" />
                <span>Home Videos</span>
              </button>

              <button
                type="button"
                onClick={() => setLibraryTab('watch_history')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  libraryTab === 'watch_history'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Watch History ({watchHistory.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setLibraryTab('search_history')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  libraryTab === 'search_history'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search History ({searchHistory.length})</span>
              </button>
            </div>

            {libraryTab === 'home' && (
              <button
                type="button"
                disabled={loadingSearch}
                onClick={() => {
                  if (activeCategory === 'custom' && urlOrQuery.trim()) {
                    void runLiveYouTubeSearch(urlOrQuery.trim(), lastSearchLabel, false);
                  } else {
                    const cat =
                      HOME_CATEGORIES.find((c) => c.id === activeCategory) || HOME_CATEGORIES[0];
                    void loadYouTubeHomeCategory(cat.id, cat.label);
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3 h-3 ${loadingSearch ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            )}
          </div>

          {/* HOME SCREEN VIDEOS VIEW */}
          {libraryTab === 'home' && (
            <div className="space-y-3">
              {/* Continue Watching Strip when signed in & watch history exists */}
              {isSignedInVerified && watchHistory.length > 0 && activeCategory === 'home' && (
                <div className="space-y-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Continue Watching
                    </span>
                    <button
                      type="button"
                      onClick={() => setLibraryTab('watch_history')}
                      className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      View all ({watchHistory.length})
                    </button>
                  </div>
                  <div className="flex gap-2.5 overflow-x-auto pb-1">
                    {watchHistory.slice(0, 6).map((item, idx) => (
                      <button
                        key={`${item.videoId}-cw-${idx}`}
                        type="button"
                        onClick={() =>
                          handlePlaySelectedVideo(
                            item.canonicalUrl,
                            item.lastPositionSeconds || 0
                          )
                        }
                        className="w-40 shrink-0 text-left rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden hover:border-blue-600/60 transition-colors"
                      >
                        <div className="relative aspect-video bg-slate-900">
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          {item.durationText && (
                            <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-white font-mono tabular-nums text-[9px]">
                              {item.durationText}
                            </span>
                          )}
                        </div>
                        <div className="p-2">
                          <p className="text-[11px] font-semibold text-slate-900 dark:text-white line-clamp-1">
                            {item.title}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {item.channelName}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Home Screen Category Tabs */}
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    YouTube Home · {lastSearchLabel}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Browse live YouTube videos directly on your home screen or click to play &amp; analyze
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {HOME_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      void loadYouTubeHomeCategory(cat.id, cat.label);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      activeCategory === cat.id
                        ? 'bg-blue-700 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {loadingSearch ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading YouTube home screen videos...</span>
                </div>
              ) : searchError ? (
                <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                  {searchError}
                </div>
              ) : searchResults.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No YouTube videos matched that search. Try another topic or paste a direct YouTube URL above.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {searchResults.map((vid, idx) => {
                    const isPlayingThis = parsedActive.videoId === vid.videoId;
                    return (
                      <div
                        key={`${vid.videoId}-${idx}`}
                        className={`rounded-xl border overflow-hidden flex flex-col transition-colors ${
                          isPlayingThis
                            ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handlePlaySelectedVideo(vid.canonicalUrl, 0)}
                          className="text-left group focus:outline-none"
                        >
                          <div className="relative aspect-video w-full bg-slate-900 overflow-hidden">
                            {!brokenThumbs[vid.videoId] ? (
                              <img
                                src={vid.thumbnailUrl}
                                alt={vid.title}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setBrokenThumbs((prev) => ({ ...prev, [vid.videoId]: true }))
                                }
                                className="w-full h-full object-cover group-hover:opacity-90 transition-opacity"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center bg-slate-800 text-slate-300">
                                <Youtube className="w-8 h-8" />
                              </div>
                            )}
                            <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-white font-mono tabular-nums text-[10px] font-semibold">
                              {vid.durationText}
                            </span>
                          </div>

                          <div className="p-3 space-y-1">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                              {vid.title}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="truncate max-w-[140px]">{vid.channelName}</span>
                              {vid.viewCountText && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {vid.viewCountText}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </button>

                        <div className="px-3 pb-3 pt-1 mt-auto flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handlePlaySelectedVideo(vid.canonicalUrl, 0)}
                            className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                              isPlayingThis
                                ? 'bg-blue-700 text-white'
                                : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90'
                            }`}
                          >
                            <Play className="w-3 h-3" />
                            <span>{isPlayingThis ? 'Playing Now' : 'Play Video'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() =>
                              onAnalyzeVideo(
                                'All Video Data & Full Breakdown',
                                `Watch and analyze all data from ${vid.canonicalUrl} ("${vid.title}"). Provide summary, timestamped [MM:SS] chapters, key insights, and conclusion in ${activeLanguage}.`,
                                vid.canonicalUrl
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                          >
                            All Data
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* WATCH HISTORY VIEW */}
          {libraryTab === 'watch_history' && (
            <div className="space-y-3">
              {!isSignedInVerified ? (
                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-center space-y-3">
                  <History className="w-7 h-7 text-red-600 dark:text-red-400 mx-auto" />
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Save Your YouTube Watch History
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                      Create a free M2M AI account to automatically record every video you watch and resume anytime across devices.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('signup')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Sign Up Free</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Sign In</span>
                    </button>
                  </div>
                </div>
              ) : loadingHistory ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading Watch History...</span>
                </div>
              ) : watchHistory.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Your YouTube Watch History is empty. Play any video from Home Videos or Search to record it automatically.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Recently Watched Videos ({watchHistory.length})
                    </p>
                    {confirmClearWatch ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-red-600 dark:text-red-400 font-medium">
                          Clear all?
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleClearWatchHistory()}
                          className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold"
                        >
                          Yes, Clear
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearWatch(false)}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClearWatch(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear Watch History</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {watchHistory.map((item, idx) => {
                      const isPlayingThis = parsedActive.videoId === item.videoId;
                      return (
                        <div
                          key={`${item.videoId}-${idx}`}
                          className={`p-2.5 rounded-xl border flex flex-col sm:flex-row gap-3 ${
                            isPlayingThis
                              ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              handlePlaySelectedVideo(
                                item.canonicalUrl,
                                item.lastPositionSeconds || 0
                              )
                            }
                            className="sm:w-36 aspect-video rounded-lg overflow-hidden bg-slate-900 relative shrink-0"
                          >
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            {item.durationText && (
                              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-white font-mono tabular-nums text-[10px]">
                                {item.durationText}
                              </span>
                            )}
                          </button>

                          <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                                {item.title}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <span className="truncate">{item.channelName}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  Watched {item.watchCount}x
                                </span>
                                {item.watchedAt && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{formatRelativeTime(item.watchedAt.toMillis())}</span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handlePlaySelectedVideo(
                                    item.canonicalUrl,
                                    item.lastPositionSeconds || 0
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold"
                              >
                                <Play className="w-3 h-3" />
                                <span>{isPlayingThis ? 'Playing' : 'Watch Again'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isGenerating}
                                onClick={() =>
                                  onAnalyzeVideo(
                                    'All Video Data & Full Breakdown',
                                    `Watch and analyze all data from ${item.canonicalUrl} ("${item.title}"). Provide summary, timestamped [MM:SS] chapters, key insights, and conclusion in ${activeLanguage}.`,
                                    item.canonicalUrl
                                  )
                                }
                                className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                              >
                                All Data
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteWatchHistoryItem(item.videoId)}
                                title="Remove from watch history"
                                className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Remove</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* SEARCH HISTORY VIEW */}
          {libraryTab === 'search_history' && (
            <div className="space-y-3">
              {!isSignedInVerified ? (
                <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-center space-y-3">
                  <Search className="w-7 h-7 text-blue-700 dark:text-blue-400 mx-auto" />
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Save Your YouTube Search History
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                      Sign up for free to keep your YouTube searches organized and re-run them anytime with one click.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('signup')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Sign Up Free</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Sign In</span>
                    </button>
                  </div>
                </div>
              ) : loadingHistory ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading Search History...</span>
                </div>
              ) : searchHistory.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No YouTube searches saved yet. Type any topic in the search bar above to see your history here.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Saved Searches ({searchHistory.length})
                    </p>
                    {confirmClearSearch ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-red-600 dark:text-red-400 font-medium">
                          Clear all?
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleClearSearchHistory()}
                          className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold"
                        >
                          Yes, Clear
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearSearch(false)}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClearSearch(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear Search History</span>
                      </button>
                    )}
                  </div>

                  <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden">
                    {searchHistory.map((item, idx) => (
                      <div
                        key={`${item.id}-${idx}`}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-white dark:hover:bg-slate-900 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setUrlOrQuery(item.query);
                            void runLiveYouTubeSearch(item.query, `"${item.query}"`, true);
                          }}
                          className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                        >
                          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {item.query}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                              {item.resultCount} results
                              {item.searchedAt
                                ? ` · ${formatRelativeTime(item.searchedAt.toMillis())}`
                                : ''}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setUrlOrQuery(item.query);
                              void runLiveYouTubeSearch(item.query, `"${item.query}"`, true);
                            }}
                            className="px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold"
                          >
                            Search
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSearchHistoryItem(item.id)}
                            title="Delete search history entry"
                            aria-label={`Delete "${item.query}"`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
