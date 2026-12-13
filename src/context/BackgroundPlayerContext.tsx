import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeftRight,
  Maximize2,
  Minus,
  Video,
  X,
  Youtube,
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { recordYoutubeWatchHistory } from '../lib/firestoreService';
import {
  buildYouTubeEmbedUrl,
  formatSecondsTimestamp,
  parseYouTubeInput,
  type ParsedYouTubeInput,
} from '../../shared/youtubeUtils';

export interface YouTubeChapterItem {
  title: string;
  timeText: string;
  startSeconds: number;
}

export interface YouTubeCommentItem {
  author: string;
  text: string;
  likes: string;
  publishedTime: string;
}

export interface YouTubeSearchVideoItem {
  videoId: string;
  title: string;
  channelName: string;
  durationText: string;
  viewCountText: string;
  publishedTimeText: string;
  thumbnailUrl: string;
  canonicalUrl: string;
}

export interface YouTubeVideoMetadata {
  videoId: string;
  canonicalUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
  title: string;
  authorName: string;
  authorUrl: string;
  subscriberCount?: string | null;
  durationSeconds: number | null;
  durationText?: string | null;
  viewCount: string | null;
  likeCount?: string | null;
  commentCount?: string | null;
  publishDate: string | null;
  description: string;
  keywords: string[];
  chapters?: YouTubeChapterItem[];
  topComments?: YouTubeCommentItem[];
  relatedVideos?: YouTubeSearchVideoItem[];
  transcriptLanguage: string | null;
  transcriptSnippet: string;
  isAvailable?: boolean;
  playableInEmbed?: boolean;
  playabilityReason?: string | null;
}

export interface PlayerSlotRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface ToolBackgroundStatus {
  isGenerating: boolean;
  hasAudio: boolean;
}

interface BackgroundPlayerContextValue {
  activeVideoUrl: string;
  parsedVideo: ParsedYouTubeInput;
  embedUrl: string;
  startSeconds: number;
  autoplay: boolean;
  privacyEmbed: boolean;
  playerNonce: number;
  metadata: YouTubeVideoMetadata | null;
  loadingMeta: boolean;
  metaError: string | null;
  miniMode: 'expanded' | 'audio_bar';
  dockModeOverride: 'auto' | 'mini';
  miniCorner: 'bottom-right' | 'bottom-left';
  slotRect: PlayerSlotRect | null;
  hasPlayableVideo: boolean;
  watchHistoryVersion: number;
  toolStatuses: Record<string, ToolBackgroundStatus>;
  playVideo: (videoUrl: string, startSec?: number) => void;
  setPassiveVideoUrl: (videoUrl: string) => void;
  jumpToTime: (secs: number) => void;
  togglePrivacyEmbed: () => void;
  reloadPlayer: () => void;
  closePlayer: () => void;
  setMiniMode: (mode: 'expanded' | 'audio_bar') => void;
  setDockModeOverride: (mode: 'auto' | 'mini') => void;
  toggleMiniCorner: () => void;
  reportSlotRect: (rect: PlayerSlotRect | null) => void;
  reportToolStatus: (toolId: string, status: ToolBackgroundStatus) => void;
}

const BackgroundPlayerContext = createContext<BackgroundPlayerContextValue | null>(null);

export function BackgroundPlayerProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser, userProfile, isVerified } = useAuth();

  const [activeVideoUrl, setActiveVideoUrl] = useState<string>('');
  const [startSeconds, setStartSeconds] = useState(0);
  const [autoplay, setAutoplay] = useState(false);
  const [privacyEmbed, setPrivacyEmbed] = useState(false);
  const [playerNonce, setPlayerNonce] = useState(0);

  const [metadata, setMetadata] = useState<YouTubeVideoMetadata | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [miniMode, setMiniMode] = useState<'expanded' | 'audio_bar'>('expanded');
  const [dockModeOverride, setDockModeOverride] = useState<'auto' | 'mini'>('auto');
  const [miniCorner, setMiniCorner] = useState<'bottom-right' | 'bottom-left'>('bottom-right');
  const [slotRect, setSlotRect] = useState<PlayerSlotRect | null>(null);
  const [toolStatuses, setToolStatuses] = useState<Record<string, ToolBackgroundStatus>>({});
  const [watchHistoryVersion, setWatchHistoryVersion] = useState(0);
  const pendingWatchNonceRef = useRef<number>(0);
  const recordedWatchKeyRef = useRef<string>('');

  const parsedVideo = useMemo(() => parseYouTubeInput(activeVideoUrl), [activeVideoUrl]);

  const embedUrl = useMemo(
    () =>
      buildYouTubeEmbedUrl(parsedVideo.videoId, {
        startSeconds,
        autoplay,
        playlistId: parsedVideo.playlistId,
        privacyMode: privacyEmbed,
      }) || '',
    [parsedVideo.videoId, parsedVideo.playlistId, startSeconds, autoplay, privacyEmbed]
  );

  // Sync metadata whenever the active YouTube videoId changes (works signed in or public)
  useEffect(() => {
    const vid = parsedVideo.videoId;
    if (!vid) {
      setMetadata(null);
      setMetaError(null);
      setLoadingMeta(false);
      return;
    }

    let cancelled = false;
    setLoadingMeta(true);
    setMetaError(null);

    (async () => {
      try {
        const resp = await fetch(`/api/youtube/metadata?videoId=${encodeURIComponent(vid)}`);
        const data = (await resp.json()) as YouTubeVideoMetadata & { error?: string };
        if (!resp.ok) {
          throw new Error(data.error || 'Unable to load video metadata.');
        }
        if (!cancelled) {
          setMetadata(data);
        }
      } catch (err) {
        if (!cancelled) {
          setMetaError(err instanceof Error ? err.message : 'Unable to fetch metadata.');
        }
      } finally {
        if (!cancelled) {
          setLoadingMeta(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [parsedVideo.videoId]);

  // Persist YouTube Watch History once per explicit video play when user is signed in & verified
  useEffect(() => {
    const vid = parsedVideo.videoId;
    const playNonce = pendingWatchNonceRef.current;
    if (!vid || !autoplay || playNonce === 0) return;
    if (!firebaseUser?.uid || !isVerified || !userProfile) return;
    if (loadingMeta && (!metadata || metadata.videoId !== vid)) return;

    const dedupeKey = `${firebaseUser.uid}:${vid}:${playNonce}`;
    if (recordedWatchKeyRef.current === dedupeKey) return;
    recordedWatchKeyRef.current = dedupeKey;

    const resolvedMeta = metadata && metadata.videoId === vid ? metadata : null;
    if (resolvedMeta && resolvedMeta.isAvailable === false) return;

    const durationText =
      resolvedMeta?.durationText ||
      (resolvedMeta?.durationSeconds ? formatSecondsTimestamp(resolvedMeta.durationSeconds) : '');

    void recordYoutubeWatchHistory({
      userId: firebaseUser.uid,
      videoId: vid,
      title: resolvedMeta?.title || `YouTube Video (${vid})`,
      channelName: resolvedMeta?.authorName || 'YouTube',
      thumbnailUrl:
        resolvedMeta?.thumbnailUrl || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      canonicalUrl:
        resolvedMeta?.canonicalUrl || `https://www.youtube.com/watch?v=${vid}`,
      durationText,
      lastPositionSeconds: startSeconds,
    })
      .then(() => {
        setWatchHistoryVersion((v) => v + 1);
      })
      .catch((err) => {
        console.error('Failed to record YouTube watch history:', err);
      });
  }, [
    parsedVideo.videoId,
    autoplay,
    playerNonce,
    loadingMeta,
    metadata,
    firebaseUser?.uid,
    isVerified,
    userProfile,
    startSeconds,
  ]);

  // Register Android / iOS Lockscreen MediaSession controls when background YouTube video is active
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (!parsedVideo.videoId || !autoplay) return;
    try {
      const artworkUrl =
        metadata?.thumbnailUrl ||
        `https://i.ytimg.com/vi/${parsedVideo.videoId}/hqdefault.jpg`;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: metadata?.title || `YouTube Video (${parsedVideo.videoId})`,
        artist: metadata?.authorName || 'M2M AI Video Player',
        album: 'M2M AI Background Media',
        artwork: [
          { src: artworkUrl, sizes: '480x360', type: 'image/jpeg' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
      navigator.mediaSession.playbackState = 'playing';
    } catch {
      // Ignore MediaSession errors on unsupported runtimes
    }
  }, [parsedVideo.videoId, autoplay, metadata]);

  const playVideo = useCallback((videoUrl: string, startSec = 0) => {
    const parsed = parseYouTubeInput(videoUrl);
    const resolvedStart = startSec > 0 ? startSec : parsed.startSeconds;
    setActiveVideoUrl(parsed.canonicalWatchUrl || videoUrl);
    setStartSeconds(Math.max(0, resolvedStart));
    setAutoplay(true);
    setDockModeOverride('auto');
    setPlayerNonce((n) => {
      const next = n + 1;
      pendingWatchNonceRef.current = next;
      return next;
    });
  }, []);

  const setPassiveVideoUrl = useCallback(
    (videoUrl: string) => {
      const nextParsed = parseYouTubeInput(videoUrl);
      if (!nextParsed.videoId && !nextParsed.playlistId) return;
      if (nextParsed.videoId && nextParsed.videoId === parsedVideo.videoId) return;
      setActiveVideoUrl(nextParsed.canonicalWatchUrl || videoUrl);
      setStartSeconds(Math.max(0, nextParsed.startSeconds));
      setAutoplay(false);
    },
    [parsedVideo.videoId]
  );

  const jumpToTime = useCallback((secs: number) => {
    setStartSeconds(Math.max(0, secs));
    setAutoplay(true);
    setPlayerNonce((n) => n + 1);
  }, []);

  const togglePrivacyEmbed = useCallback(() => {
    setPrivacyEmbed((prev) => !prev);
    setPlayerNonce((n) => n + 1);
  }, []);

  const reloadPlayer = useCallback(() => {
    setAutoplay(true);
    setPlayerNonce((n) => n + 1);
  }, []);

  const closePlayer = useCallback(() => {
    setActiveVideoUrl('');
    setStartSeconds(0);
    setAutoplay(false);
    setMetadata(null);
    setMetaError(null);
    setDockModeOverride('auto');
    setSlotRect(null);
  }, []);

  const toggleMiniCorner = useCallback(() => {
    setMiniCorner((prev) => (prev === 'bottom-right' ? 'bottom-left' : 'bottom-right'));
  }, []);

  const reportSlotRect = useCallback((rect: PlayerSlotRect | null) => {
    setSlotRect((prev) => {
      if (!rect && !prev) return prev;
      if (
        rect &&
        prev &&
        Math.abs(rect.top - prev.top) < 1 &&
        Math.abs(rect.left - prev.left) < 1 &&
        Math.abs(rect.width - prev.width) < 1 &&
        Math.abs(rect.height - prev.height) < 1
      ) {
        return prev;
      }
      return rect;
    });
  }, []);

  const reportToolStatus = useCallback((toolId: string, status: ToolBackgroundStatus) => {
    setToolStatuses((prev) => {
      const existing = prev[toolId];
      if (
        existing &&
        existing.isGenerating === status.isGenerating &&
        existing.hasAudio === status.hasAudio
      ) {
        return prev;
      }
      return {
        ...prev,
        [toolId]: status,
      };
    });
  }, []);

  const isUnavailable = Boolean(metadata && metadata.isAvailable === false);
  const hasPlayableVideo = Boolean(embedUrl && !isUnavailable);

  const value = useMemo<BackgroundPlayerContextValue>(
    () => ({
      activeVideoUrl,
      parsedVideo,
      embedUrl,
      startSeconds,
      autoplay,
      privacyEmbed,
      playerNonce,
      metadata,
      loadingMeta,
      metaError,
      miniMode,
      dockModeOverride,
      miniCorner,
      slotRect,
      hasPlayableVideo,
      watchHistoryVersion,
      toolStatuses,
      playVideo,
      setPassiveVideoUrl,
      jumpToTime,
      togglePrivacyEmbed,
      reloadPlayer,
      closePlayer,
      setMiniMode,
      setDockModeOverride,
      toggleMiniCorner,
      reportSlotRect,
      reportToolStatus,
    }),
    [
      activeVideoUrl,
      parsedVideo,
      embedUrl,
      startSeconds,
      autoplay,
      privacyEmbed,
      playerNonce,
      metadata,
      loadingMeta,
      metaError,
      miniMode,
      dockModeOverride,
      miniCorner,
      slotRect,
      hasPlayableVideo,
      watchHistoryVersion,
      toolStatuses,
      playVideo,
      setPassiveVideoUrl,
      jumpToTime,
      togglePrivacyEmbed,
      reloadPlayer,
      closePlayer,
      toggleMiniCorner,
      reportSlotRect,
      reportToolStatus,
    ]
  );

  return (
    <BackgroundPlayerContext.Provider value={value}>
      {children}
    </BackgroundPlayerContext.Provider>
  );
}

export function useBackgroundPlayer() {
  const ctx = useContext(BackgroundPlayerContext);
  if (!ctx) {
    throw new Error('useBackgroundPlayer must be used within BackgroundPlayerProvider');
  }
  return ctx;
}

export function useOptionalBackgroundPlayer() {
  return useContext(BackgroundPlayerContext);
}

interface PersistentYouTubeStageProps {
  isOnVideoTool: boolean;
  onOpenVideoTool: () => void;
}

/**
 * Renders ONE single persistent <iframe> container at the application root.
 * Switching tools, navigating routes, or minimizing to audio-bar updates only CSS positioning
 * without unmounting or reparenting the <iframe>, keeping YouTube video & audio uninterrupted.
 */
export function PersistentYouTubeStage({
  isOnVideoTool,
  onOpenVideoTool,
}: PersistentYouTubeStageProps) {
  const {
    embedUrl,
    playerNonce,
    metadata,
    hasPlayableVideo,
    miniMode,
    dockModeOverride,
    miniCorner,
    slotRect,
    setMiniMode,
    setDockModeOverride,
    toggleMiniCorner,
    closePlayer,
  } = useBackgroundPlayer();

  if (!hasPlayableVideo) {
    return null;
  }

  const isDockedInSlot = Boolean(
    isOnVideoTool &&
      dockModeOverride === 'auto' &&
      slotRect &&
      slotRect.width >= 120 &&
      slotRect.height >= 70
  );

  const isAudioBar = !isDockedInSlot && miniMode === 'audio_bar';

  const outerStyle: React.CSSProperties = isDockedInSlot && slotRect
    ? {
        position: 'fixed',
        top: slotRect.top,
        left: slotRect.left,
        width: slotRect.width,
        height: slotRect.height,
        zIndex: 20,
      }
    : {
        position: 'fixed',
        bottom: 16,
        ...(miniCorner === 'bottom-left' ? { left: 16 } : { right: 16 }),
        width: isAudioBar
          ? 'min(320px, calc(100vw - 24px))'
          : 'min(360px, calc(100vw - 24px))',
        zIndex: 40,
      };

  const outerClass = isDockedInSlot
    ? 'rounded-xl overflow-hidden bg-black'
    : 'rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl';

  const iframeWrapperStyle: React.CSSProperties = isAudioBar
    ? {
        position: 'absolute',
        width: 1,
        height: 1,
        opacity: 0.001,
        pointerEvents: 'none',
        overflow: 'hidden',
      }
    : isDockedInSlot
      ? { width: '100%', height: '100%' }
      : {};

  const iframeWrapperClass = isAudioBar
    ? ''
    : isDockedInSlot
      ? 'w-full h-full bg-black'
      : 'w-full aspect-video bg-black';

  const displayTitle = metadata?.title || 'YouTube Playing in Background';

  return (
    <div style={outerStyle} className={outerClass}>
      {/* Floating Mini Header (when not docked in main Video panel) */}
      <div
        className={
          isDockedInSlot || isAudioBar
            ? 'hidden'
            : 'px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-white dark:bg-slate-900'
        }
      >
        <div className="flex items-center gap-2 min-w-0">
          <Youtube className="w-4 h-4 text-red-600 dark:text-red-500 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {displayTitle}
            </p>
            <p className="text-[10px] text-blue-600 dark:text-blue-400 font-medium truncate">
              Background Player Active
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={toggleMiniCorner}
            title="Move mini-player corner"
            aria-label="Move mini-player corner"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMiniMode('audio_bar')}
            title="Minimize to background audio bar"
            aria-label="Minimize to background audio bar"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setDockModeOverride('auto');
              onOpenVideoTool();
            }}
            title="Return to AI Video & YouTube Player"
            aria-label="Return to AI Video & YouTube Player"
            className="p-1.5 rounded-md text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={closePlayer}
            title="Stop & close background video"
            aria-label="Stop & close background video"
            className="p-1.5 rounded-md text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Compact Audio Bar (keeps YouTube audio playing while screen stays clear) */}
      <div
        className={
          isAudioBar
            ? 'p-2.5 flex items-center justify-between gap-2.5 bg-white dark:bg-slate-900'
            : 'hidden'
        }
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {metadata?.thumbnailUrl ? (
            <img
              src={metadata.thumbnailUrl}
              alt={displayTitle}
              referrerPolicy="no-referrer"
              className="w-11 h-7 rounded object-cover shrink-0 bg-slate-900"
            />
          ) : (
            <span className="w-9 h-7 rounded bg-red-50 dark:bg-red-950/40 flex items-center justify-center shrink-0">
              <Youtube className="w-4 h-4 text-red-600 dark:text-red-400" />
            </span>
          )}
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {displayTitle}
            </p>
            <p className="text-[10px] font-medium text-blue-600 dark:text-blue-400 truncate">
              Playing in background
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMiniMode('expanded')}
            title="Show mini video"
            aria-label="Show mini video"
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Video className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setMiniMode('expanded');
              setDockModeOverride('auto');
              onOpenVideoTool();
            }}
            title="Open AI Video Player"
            aria-label="Open AI Video Player"
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={closePlayer}
            title="Close background player"
            aria-label="Close background player"
            className="p-1.5 rounded-md text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Persistent Single <iframe> Slot — NEVER reparented or unmounted across routes */}
      <div style={iframeWrapperStyle} className={iframeWrapperClass}>
        <iframe
          key={`${embedUrl}-${playerNonce}`}
          title={metadata?.title || 'M2M AI YouTube Video Player'}
          src={embedUrl}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          className="w-full h-full border-0"
        />
      </div>
    </div>
  );
}
