import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Disc3,
  Download,
  ExternalLink,
  Gauge,
  Headphones,
  Home,
  Library,
  Loader2,
  MoreVertical,
  Pause,
  Play,
  Plus,
  Scissors,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  FAMOUS_ARTIST_CATALOG,
  type StreamCatalogTrack,
} from '../lib/musicStemSplitter';
import type { DdjDeckTrack, StyleSuggestion } from './MusicStreamTypes';
import { DdjControllerPanel } from './DdjControllerPanel';

interface YouTubeSearchResultItem {
  videoId: string;
  title: string;
  channelName: string;
  canonicalUrl: string;
  thumbnailUrl: string;
  durationText: string;
  viewCountText: string;
  publishedTimeText?: string;
}

interface SavedOfflineSong {
  id: string;
  title: string;
  artist: string;
  youtubeId?: string;
  audioUrl?: string;
  artworkUrl?: string;
  bpm?: number;
  musicalKey?: string;
  style?: string;
  savedAt: string;
  sourceLabel: string;
}

const OFFLINE_SONGS_KEY = 'm2m_music_offline_library_v1';

interface MusicStreamPlayerPanelProps {
  activeProjectTitle: string;
  onExportCurrentProjectToOffline: () => Promise<{
    title: string;
    url: string;
    bpm: number;
    key: string;
    style: string;
  } | null>;
  onLoadTrackIntoDaw: (suggestion: StyleSuggestion) => void;
  onSendToStemSplitter: (demoKey: 'badshah' | 'arijit' | 'edm', label: string) => void;
  onLoadTrackToExternalDdj?: (deck: 1 | 2, track: DdjDeckTrack) => void;
}

type AppBottomTab = 'home' | 'search' | 'library' | 'ddj';
type HomeFilterPill = 'All' | 'Music' | 'Podcasts' | 'Audiobooks' | 'Desi Hits';

interface ActivePlaybackItem extends StreamCatalogTrack {
  artworkUrl?: string;
  audioUrl?: string;
}

const BROWSE_CATEGORIES: Array<{
  title: string;
  query: string;
  bgClass: string;
  badgeText: string;
}> = [
  {
    title: 'Music',
    query: 'Bollywood Trending Hit Songs 2026',
    bgClass: 'from-[#e9148c] to-[#b50c67]',
    badgeText: 'HITS',
  },
  {
    title: 'Podcasts',
    query: 'Music Producer Podcast Hindi English',
    bgClass: 'from-[#006450] to-[#004436]',
    badgeText: 'SHOWS',
  },
  {
    title: 'Audiobooks',
    query: 'Mindset & Music Story Audiobook',
    bgClass: 'from-[#283ea3] to-[#19286e]',
    badgeText: 'AUDIO',
  },
  {
    title: 'Live Events',
    query: 'Diljit Dosanjh Badshah Live Concert',
    bgClass: 'from-[#8d24e2] to-[#5d129c]',
    badgeText: 'LIVE',
  },
  {
    title: 'Home of I-Pop',
    query: 'I-Pop Punjabi Hip Hop New Releases',
    bgClass: 'from-[#1e3264] to-[#132042]',
    badgeText: 'I-POP',
  },
  {
    title: 'Made For You',
    query: 'Arijit Singh Badshah Yo Yo Honey Singh Mix',
    bgClass: 'from-[#9e86ad] to-[#685376]',
    badgeText: 'MIX',
  },
];

const DISCOVER_GENRES: Array<{
  tag: string;
  query: string;
  gradient: string;
  subtitle: string;
}> = [
  {
    tag: '#haryanvi hip hop',
    query: 'Haryanvi Hip Hop Surender Romio Bass Songs',
    gradient: 'from-amber-600 via-rose-700 to-slate-900',
    subtitle: 'Desi Street & Bass',
  },
  {
    tag: '#bollywood',
    query: 'Bollywood Party & Romantic Songs 2026',
    gradient: 'from-fuchsia-700 via-purple-800 to-slate-950',
    subtitle: 'Cinema Chartbusters',
  },
  {
    tag: '#punjabi',
    query: 'Punjabi Pop Diljit Sidhu Karan Aujla',
    gradient: 'from-emerald-700 via-teal-800 to-slate-950',
    subtitle: 'Bhangra & Trap',
  },
  {
    tag: '#dj club',
    query: 'Electronic DJ Club Remix Dance Bass',
    gradient: 'from-orange-600 via-red-800 to-slate-950',
    subtitle: 'Festival Club Mixes',
  },
];

const SPEED_PRESETS = [
  { label: '0.75x', value: 0.75 },
  { label: '0.85x Slow', value: 0.85 },
  { label: '1.0x', value: 1.0 },
  { label: '1.15x', value: 1.15 },
  { label: '1.25x', value: 1.25 },
  { label: '1.5x', value: 1.5 },
  { label: '2.0x', value: 2.0 },
];

function snapYoutubeSpeed(rate: number): number {
  const choices = [0.5, 0.75, 1, 1.25, 1.5, 2];
  let best = 1;
  let minDiff = Infinity;
  for (const c of choices) {
    const d = Math.abs(rate - c);
    if (d < minDiff) {
      minDiff = d;
      best = c;
    }
  }
  return best;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function parseDurationLabelToSec(label: string): number {
  const parts = label.split(':').map((n) => Number(n));
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return parts[0] * 60 + parts[1];
  }
  return 217;
}

function CoverArt({
  src,
  title,
  accent,
  className = 'w-12 h-12 rounded',
}: {
  src?: string;
  title: string;
  accent?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${className} bg-gradient-to-br ${
          accent || 'from-emerald-600 to-teal-800'
        } flex items-center justify-center text-white font-black select-none shrink-0 overflow-hidden`}
      >
        <span className="text-xs tracking-wider uppercase">{title.slice(0, 2)}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover shrink-0 bg-[#282828]`}
    />
  );
}

export function MusicStreamPlayerPanel({
  activeProjectTitle,
  onExportCurrentProjectToOffline,
  onLoadTrackIntoDaw,
  onSendToStemSplitter,
  onLoadTrackToExternalDdj,
}: MusicStreamPlayerPanelProps) {
  const [activeNav, setActiveNav] = useState<AppBottomTab>('home');
  const [homeFilter, setHomeFilter] = useState<HomeFilterPill>('All');
  const [nowPlayingExpanded, setNowPlayingExpanded] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<YouTubeSearchResultItem[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const catalogWithArt: ActivePlaybackItem[] = useMemo(
    () =>
      FAMOUS_ARTIST_CATALOG.map((item) => ({
        ...item,
        artworkUrl: item.youtubeId
          ? `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`
          : undefined,
      })),
    []
  );

  const [queue, setQueue] = useState<ActivePlaybackItem[]>(catalogWithArt);
  const [currentTrack, setCurrentTrack] = useState<ActivePlaybackItem | null>(
    catalogWithArt[0]
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);

  // Playback Speed & Key Lock
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [keyLock, setKeyLock] = useState<boolean>(true);
  const [showSpeedBar, setShowSpeedBar] = useState<boolean>(false);

  // Scrubber clock state
  const [elapsedSec, setElapsedSec] = useState<number>(23);
  const [durationSec, setDurationSec] = useState<number>(217);

  // Offline / Saved / Uploaded Library
  const [offlineSongs, setOfflineSongs] = useState<SavedOfflineSong[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_SONGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedOfflineSong[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [savingCurrentDaw, setSavingCurrentDaw] = useState(false);
  const [ddjExternalLoad, setDdjExternalLoad] = useState<{
    deck: 1 | 2;
    track: DdjDeckTrack;
    nonce: number;
  } | null>(null);

  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [resolvedStreamMap, setResolvedStreamMap] = useState<Record<string, string>>({});
  const [failedStreamIds, setFailedStreamIds] = useState<Record<string, boolean>>({});
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const effectiveAudioUrl = useMemo(() => {
    if (!currentTrack) return '';
    if (currentTrack.audioUrl) return currentTrack.audioUrl;
    if (currentTrack.youtubeId && resolvedStreamMap[currentTrack.youtubeId]) {
      return resolvedStreamMap[currentTrack.youtubeId];
    }
    return '';
  }, [currentTrack, resolvedStreamMap]);

  const useNativeAudio = Boolean(effectiveAudioUrl);
  const showFallbackIframe = Boolean(
    currentTrack?.youtubeId &&
      !effectiveAudioUrl &&
      failedStreamIds[currentTrack.youtubeId]
  );

  // Resolve YouTube tracks to first-party Range-proxied <audio> streams so playback continues in Android background/lockscreen
  useEffect(() => {
    const vid = currentTrack?.youtubeId;
    if (!vid || currentTrack?.audioUrl) return;
    if (resolvedStreamMap[vid] || failedStreamIds[vid]) return;
    let cancelled = false;
    (async () => {
      try {
        const q = encodeURIComponent(`${currentTrack.title} ${currentTrack.artist}`);
        const resp = await fetch(`/api/m2mtube/playable?videoId=${encodeURIComponent(vid)}&q=${q}`);
        const data = (await resp.json().catch(() => ({}))) as {
          playableAudioUrl?: string | null;
          playableVideoUrl?: string | null;
          audioDurationSec?: number | null;
        };
        if (cancelled) return;
        const stream = data.playableAudioUrl || data.playableVideoUrl || '';
        if (stream) {
          setResolvedStreamMap((prev) => ({ ...prev, [vid]: stream }));
          if (data.audioDurationSec && data.audioDurationSec > 0) {
            setDurationSec(data.audioDurationSec);
          }
        } else {
          setFailedStreamIds((prev) => ({ ...prev, [vid]: true }));
        }
      } catch {
        if (!cancelled) {
          setFailedStreamIds((prev) => ({ ...prev, [vid]: true }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.youtubeId, currentTrack?.audioUrl, currentTrack?.title, currentTrack?.artist, resolvedStreamMap, failedStreamIds]);

  useEffect(() => {
    try {
      const serializable = offlineSongs.map((s) => ({
        ...s,
        audioUrl: s.audioUrl?.startsWith('blob:') ? undefined : s.audioUrl,
      }));
      localStorage.setItem(OFFLINE_SONGS_KEY, JSON.stringify(serializable.slice(0, 35)));
    } catch {
      // ignore quota error
    }
  }, [offlineSongs]);

  // Update duration baseline when currentTrack changes
  useEffect(() => {
    if (!currentTrack) return;
    setElapsedSec(0);
    setDurationSec(parseDurationLabelToSec(currentTrack.durationLabel));
  }, [currentTrack?.id]);

  // Sync HTMLAudioElement playback + Speed + KeyLock (dataset guard prevents relative URL reload loops)
  useEffect(() => {
    const audio = htmlAudioRef.current;
    if (!audio) return;

    if (effectiveAudioUrl) {
      if (audio.dataset.trackSrc !== effectiveAudioUrl) {
        audio.dataset.trackSrc = effectiveAudioUrl;
        audio.src = effectiveAudioUrl;
        audio.load();
      }
      audio.playbackRate = playbackSpeed;
      if ('preservesPitch' in audio) {
        (audio as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = keyLock;
      }
      if (isPlaying) {
        void audio.play().catch(() => {});
      } else {
        audio.pause();
      }
    } else {
      audio.pause();
    }
  }, [effectiveAudioUrl, isPlaying, playbackSpeed, keyLock]);

  // Keep native audio playing when user switches to WhatsApp / locks screen / minimizes browser
  useEffect(() => {
    const onVis = () => {
      const audio = htmlAudioRef.current;
      if (!audio || !isPlayingRef.current || !audio.dataset.trackSrc) return;
      if (audio.paused) {
        void audio.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Stable Android/iOS Lockscreen MediaSession metadata & transport actions (never re-bound per elapsedSec tick)
  useEffect(() => {
    if (!currentTrack || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const art = currentTrack.artworkUrl || '/pwa-512x512.png';
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist || 'M2M Music Studio',
        album: currentTrack.albumOrTag || 'M2M AI Music',
        artwork: [
          { src: art, sizes: '480x360', type: 'image/jpeg' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
      navigator.mediaSession.setActionHandler('play', () => setIsPlaying(true));
      navigator.mediaSession.setActionHandler('pause', () => setIsPlaying(false));
      navigator.mediaSession.setActionHandler('previoustrack', () => handleStepQueue(-1));
      navigator.mediaSession.setActionHandler('nexttrack', () => handleStepQueue(1));
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          handleSeek(details.seekTime);
        }
      });
    } catch {
      // Ignore MediaSession errors
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {
      // Ignore
    }
  }, [isPlaying]);

  useEffect(() => {
    if (!isPlaying || !currentTrack) return;
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const syncPos = () => {
      try {
        const audio = htmlAudioRef.current;
        const pos = useNativeAudio && audio ? audio.currentTime : elapsedSec;
        const dur = useNativeAudio && audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : durationSec;
        if (dur > 0 && 'setPositionState' in navigator.mediaSession) {
          navigator.mediaSession.setPositionState({
            duration: dur,
            playbackRate: playbackSpeed,
            position: Math.min(dur, Math.max(0, pos)),
          });
        }
      } catch {
        // Ignore
      }
    };
    const t = window.setInterval(syncPos, 2000);
    return () => window.clearInterval(t);
  }, [isPlaying, currentTrack, useNativeAudio, playbackSpeed, elapsedSec, durationSec]);

  // Sync YouTube Iframe Speed & Play/Pause via postMessage (only when fallback iframe is active)
  useEffect(() => {
    const iframe = ytIframeRef.current;
    if (!iframe?.contentWindow || !showFallbackIframe) return;
    const rate = snapYoutubeSpeed(playbackSpeed);
    try {
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [rate] }),
        '*'
      );
      iframe.contentWindow.postMessage(
        JSON.stringify({
          event: 'command',
          func: isPlaying ? 'playVideo' : 'pauseVideo',
          args: [],
        }),
        '*'
      );
    } catch {
      // ignore cross-origin guards
    }
  }, [showFallbackIframe, isPlaying, playbackSpeed]);

  // Smooth elapsed clock progress while streaming or playing
  useEffect(() => {
    if (!isPlaying || !currentTrack) return;
    const timer = window.setInterval(() => {
      if (useNativeAudio && htmlAudioRef.current) {
        const el = htmlAudioRef.current;
        setElapsedSec(el.currentTime);
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDurationSec(el.duration);
        }
      } else {
        setElapsedSec((prev) => {
          const next = prev + 0.5 * playbackSpeed;
          return next >= durationSec ? 0 : next;
        });
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [isPlaying, currentTrack, useNativeAudio, playbackSpeed, durationSec]);

  const handleSeek = (nextSec: number) => {
    setElapsedSec(nextSec);
    if (useNativeAudio && htmlAudioRef.current) {
      htmlAudioRef.current.currentTime = nextSec;
    } else if (showFallbackIframe && ytIframeRef.current?.contentWindow) {
      try {
        ytIframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'seekTo', args: [Math.round(nextSec), true] }),
          '*'
        );
      } catch {
        // ignore
      }
    }
  };

  const handleSearchSongs = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? searchQuery).trim();
    if (!q) return;
    setSearchQuery(q);
    setIsSearching(true);
    setSearchError(null);
    setActiveNav('search');
    try {
      const resp = await fetch(`/api/youtube/search?q=${encodeURIComponent(q)}`);
      const data = (await resp.json().catch(() => ({}))) as {
        videos?: YouTubeSearchResultItem[];
        error?: string;
      };
      if (!resp.ok || !Array.isArray(data.videos)) {
        throw new Error(data.error || 'Unable to search music stream catalog right now.');
      }
      setSearchResults(data.videos);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setIsSearching(false);
    }
  };

  const handlePlayTrack = (track: ActivePlaybackItem) => {
    setCurrentTrack(track);
    setIsPlaying(true);
    if (!queue.some((q) => q.id === track.id)) {
      setQueue((prev) => [track, ...prev]);
    }
  };

  const handlePlaySearchItem = (item: YouTubeSearchResultItem) => {
    handlePlayTrack({
      id: item.videoId,
      title: item.title,
      artist: item.channelName || 'Verified Artist',
      albumOrTag: item.viewCountText || 'Music Stream',
      youtubeId: item.videoId,
      artworkUrl: item.thumbnailUrl,
      durationLabel: item.durationText || '03:30',
      bpm: 112,
      musicalKey: 'C minor',
      style: 'Punjabi / Bollywood & Dhol Pop',
      coverAccent: 'from-emerald-600 to-teal-700',
      demoSplitterKey: 'badshah',
    });
  };

  const handleStepQueue = (dir: -1 | 1) => {
    if (queue.length === 0) return;
    if (isShuffle && queue.length > 1) {
      const randIdx = Math.floor(Math.random() * queue.length);
      setCurrentTrack(queue[randIdx]);
      setIsPlaying(true);
      return;
    }
    const idx = currentTrack ? queue.findIndex((q) => q.id === currentTrack.id) : 0;
    const nextIdx = (Math.max(0, idx) + dir + queue.length) % queue.length;
    setCurrentTrack(queue[nextIdx]);
    setIsPlaying(true);
  };

  const handleSaveToOffline = (track: ActivePlaybackItem) => {
    setOfflineSongs((prev) => {
      if (prev.some((s) => s.id === track.id)) return prev;
      return [
        {
          id: track.id,
          title: track.title,
          artist: track.artist,
          youtubeId: track.youtubeId || undefined,
          audioUrl: track.audioUrl,
          artworkUrl: track.artworkUrl,
          bpm: track.bpm,
          musicalKey: track.musicalKey,
          style: track.style,
          savedAt: new Date().toLocaleDateString(),
          sourceLabel: track.audioUrl ? 'Local / Offline Audio' : 'Stream Bookmark · Library',
        },
        ...prev,
      ];
    });
  };

  const handleUploadLocalSongs = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const uploaded: SavedOfflineSong[] = [];
    Array.from(files).forEach((file, idx) => {
      const url = URL.createObjectURL(file);
      const cleanTitle = file.name.replace(/\.[^.]+$/, '');
      uploaded.push({
        id: `upload-${Date.now()}-${idx}`,
        title: cleanTitle,
        artist: 'Device Audio File',
        audioUrl: url,
        bpm: 120,
        musicalKey: 'Custom',
        style: 'Local Track',
        savedAt: 'Just now',
        sourceLabel: 'Uploaded MP3 / WAV (Offline Ready)',
      });
    });
    setOfflineSongs((prev) => [...uploaded, ...prev]);
    if (uploaded[0]) {
      handlePlayTrack({
        id: uploaded[0].id,
        title: uploaded[0].title,
        artist: uploaded[0].artist,
        albumOrTag: 'Offline Audio',
        youtubeId: '',
        audioUrl: uploaded[0].audioUrl,
        durationLabel: '03:30',
        bpm: 120,
        musicalKey: 'Custom',
        style: 'Local Track',
        coverAccent: 'from-emerald-500 to-teal-700',
      });
    }
    setActiveNav('library');
  };

  const handleRenderAndSaveDaw = async () => {
    setSavingCurrentDaw(true);
    try {
      const rendered = await onExportCurrentProjectToOffline();
      if (!rendered) return;
      const newSong: SavedOfflineSong = {
        id: `daw-${Date.now()}`,
        title: rendered.title,
        artist: 'M2M Studio Original WAV',
        audioUrl: rendered.url,
        bpm: rendered.bpm,
        musicalKey: rendered.key,
        style: rendered.style,
        savedAt: new Date().toLocaleTimeString(),
        sourceLabel: 'Offline WAV Studio Render',
      };
      setOfflineSongs((prev) => [newSong, ...prev]);
      handlePlayTrack({
        id: newSong.id,
        title: newSong.title,
        artist: newSong.artist,
        albumOrTag: 'Studio WAV',
        youtubeId: '',
        audioUrl: rendered.url,
        durationLabel: '02:00',
        bpm: rendered.bpm,
        musicalKey: rendered.key,
        style: rendered.style,
        coverAccent: 'from-blue-600 to-emerald-600',
      });
      setActiveNav('library');
    } finally {
      setSavingCurrentDaw(false);
    }
  };

  const mapToDdjTrack = (track: ActivePlaybackItem): DdjDeckTrack => ({
    id: track.id,
    title: track.title,
    artist: track.artist,
    bpm: track.bpm || 115,
    musicalKey: track.musicalKey,
    durationLabel: track.durationLabel,
    artworkUrl: track.artworkUrl,
    coverAccent: track.coverAccent,
    sourceType: track.audioUrl ? 'audio-url' : 'youtube',
    audioUrl: track.audioUrl,
    youtubeId: track.youtubeId || undefined,
  });

  const handleSendToDeck = (deck: 1 | 2, track: ActivePlaybackItem) => {
    const mapped = mapToDdjTrack(track);
    setDdjExternalLoad({ deck, track: mapped, nonce: Date.now() });
    onLoadTrackToExternalDdj?.(deck, mapped);
    setActiveNav('ddj');
    setNowPlayingExpanded(false);
  };

  const availableDdjTracks: DdjDeckTrack[] = useMemo(() => {
    const fromOffline: DdjDeckTrack[] = offlineSongs.map((s) => ({
      id: s.id,
      title: s.title,
      artist: s.artist,
      bpm: s.bpm || 115,
      musicalKey: s.musicalKey,
      artworkUrl: s.artworkUrl,
      sourceType: s.audioUrl ? 'audio-url' : 'youtube',
      audioUrl: s.audioUrl,
      youtubeId: s.youtubeId,
    }));
    const fromSearch: DdjDeckTrack[] = searchResults.map((r) => ({
      id: r.videoId,
      title: r.title,
      artist: r.channelName || 'Artist',
      bpm: 112,
      artworkUrl: r.thumbnailUrl,
      sourceType: 'youtube',
      youtubeId: r.videoId,
    }));
    return [...fromOffline, ...fromSearch, ...catalogWithArt.map(mapToDdjTrack)];
  }, [offlineSongs, searchResults, catalogWithArt]);

  const isCurrentSaved = currentTrack
    ? offlineSongs.some((s) => s.id === currentTrack.id)
    : false;

  const filteredHomeCatalog = useMemo(() => {
    if (homeFilter === 'All' || homeFilter === 'Music') return catalogWithArt;
    if (homeFilter === 'Desi Hits') {
      return catalogWithArt.filter((t) =>
        /badshah|diljit|arijit|sidhu|honey/i.test(t.artist)
      );
    }
    return catalogWithArt.slice(0, 4);
  }, [homeFilter, catalogWithArt]);

  return (
    <div className="rounded-2xl bg-[#121212] text-white border border-white/10 overflow-hidden flex flex-col shadow-2xl relative min-h-[620px]">
      {/* Persistent native audio element for local & Range-proxied streams (plays smoothly in background & lockscreen) */}
      <audio
        ref={htmlAudioRef}
        playsInline
        preload="auto"
        onEnded={() => handleStepQueue(1)}
        onError={() => {
          const vid = currentTrack?.youtubeId;
          if (vid && !currentTrack?.audioUrl) {
            setFailedStreamIds((prev) => ({ ...prev, [vid]: true }));
          }
        }}
        className="hidden"
      />

      {/* Fallback YouTube stream host only when native audio stream resolution failed */}
      {showFallbackIframe && currentTrack?.youtubeId && (
        <div
          className={
            nowPlayingExpanded
              ? 'hidden'
              : activeNav === 'ddj'
                ? 'hidden'
                : 'w-full bg-black border-b border-white/10'
          }
        >
          <div className="max-w-4xl mx-auto px-3 pt-2.5 pb-1 flex items-center justify-between gap-2 text-[11px] text-slate-300">
            <span className="truncate font-semibold">
              Streaming: <span className="text-white">{currentTrack.title}</span> ·{' '}
              {currentTrack.artist}
            </span>
            <span className="px-2 py-0.5 rounded bg-[#1db954]/20 text-[#1db954] font-mono font-bold shrink-0">
              Speed {playbackSpeed.toFixed(2)}x
            </span>
          </div>
          <div className="max-w-4xl mx-auto px-3 pb-2.5">
            <div className="aspect-video max-h-[210px] w-full rounded-xl overflow-hidden bg-black border border-white/10">
              <iframe
                ref={ytIframeRef}
                key={`${currentTrack.youtubeId}`}
                title={currentTrack.title}
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                  currentTrack.youtubeId
                )}?enablejsapi=1&rel=0&modestbranding=1${isPlaying ? '&autoplay=1' : ''}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      )}

      {/* Hidden File Input for Upload MP3 / WAV */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={(e) => {
          handleUploadLocalSongs(e.target.files);
          e.target.value = '';
        }}
      />

      {/* MAIN SCROLLABLE VIEWPORT */}
      <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-6 pb-28">
        {/* ======================== VIEW 1: HOME ======================== */}
        {activeNav === 'home' && (
          <div className="space-y-6">
            {/* Top Bar: M Avatar + Spotify Filter Pills */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <div className="w-8 h-8 rounded-full bg-[#e85d22] text-black font-black text-sm flex items-center justify-center shrink-0">
                  M
                </div>
                {(
                  ['All', 'Music', 'Desi Hits', 'Podcasts', 'Audiobooks'] as HomeFilterPill[]
                ).map((pill) => {
                  const active = homeFilter === pill;
                  return (
                    <button
                      key={pill}
                      type="button"
                      onClick={() => setHomeFilter(pill)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'bg-[#1db954] text-black font-bold'
                          : 'bg-[#2a2a2a] hover:bg-[#363636] text-white'
                      }`}
                    >
                      {pill}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#242424] hover:bg-[#303030] border border-white/10 text-xs font-semibold text-white whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5 text-[#1db954]" />
                  <span>Add MP3 / WAV</span>
                </button>
                <button
                  type="button"
                  disabled={savingCurrentDaw}
                  onClick={() => void handleRenderAndSaveDaw()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-black hover:bg-slate-200 text-xs font-bold whitespace-nowrap disabled:opacity-60"
                >
                  {savingCurrentDaw ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Save &quot;{activeProjectTitle.slice(0, 14)}&quot;</span>
                </button>
              </div>
            </div>

            {/* 2-Column Mobile / 4-Column Desktop Compact Quick-Play Tiles */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {filteredHomeCatalog.map((track) => {
                const isCurrent = currentTrack?.id === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => handlePlayTrack(track)}
                    className={`group flex items-center gap-2.5 rounded-md overflow-hidden text-left transition-colors min-h-[54px] pr-2 ${
                      isCurrent
                        ? 'bg-[#1f3b32] ring-1 ring-[#1db954]'
                        : 'bg-[#242424] hover:bg-[#2f2f2f]'
                    }`}
                  >
                    <CoverArt
                      src={track.artworkUrl}
                      title={track.title}
                      accent={track.coverAccent}
                      className="w-14 h-14 shrink-0"
                    />
                    <div className="min-w-0 flex-1 py-1">
                      <p
                        className={`text-xs font-bold leading-tight line-clamp-2 ${
                          isCurrent ? 'text-[#1db954]' : 'text-white'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-[11px] text-[#b3b3b3] truncate mt-0.5">
                        {track.artist}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Featured Artist Spotlight Card (Listen now + DDJ Deck Launch) */}
            <div className="rounded-xl bg-gradient-to-r from-[#231512] via-[#2c1914] to-[#191919] border border-white/10 overflow-hidden grid grid-cols-1 md:grid-cols-12 items-center">
              <div className="md:col-span-5 h-44 sm:h-52 relative overflow-hidden">
                <CoverArt
                  src={catalogWithArt[0]?.artworkUrl}
                  title="Badshah"
                  accent="from-orange-600 to-rose-700"
                  className="w-full h-full"
                />
                <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-black/70 text-[10px] font-bold uppercase tracking-wider text-slate-200">
                  Featured Mix
                </span>
              </div>
              <div className="md:col-span-7 p-4 sm:p-5 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#1db954]">
                    Desi Club · AI Stems &amp; DDJ Ready
                  </p>
                  <h4 className="text-lg sm:text-xl font-black text-white mt-0.5">
                    Badshah × Diljit × Yo Yo Honey Singh
                  </h4>
                  <p className="text-xs text-[#b3b3b3] mt-1">
                    Stream instantly, change song speed (0.5x–2.0x), split vocals from beats, or scratch live on the dual-deck DDJ-FLX4 controller.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePlayTrack(catalogWithArt[0])}
                    className="px-5 py-2 rounded-full bg-white hover:bg-slate-200 text-black text-xs font-extrabold whitespace-nowrap"
                  >
                    Listen now
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendToDeck(1, catalogWithArt[0])}
                    className="px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-400 text-black text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1.5"
                  >
                    <Disc3 className="w-3.5 h-3.5" />
                    <span>Open on DDJ Deck</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Shelf: Albums & Songs You Like */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                  Albums &amp; songs you like
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveNav('search')}
                  className="text-xs font-bold text-[#b3b3b3] hover:text-white"
                >
                  Explore all
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4 gap-3.5">
                {catalogWithArt.map((track) => (
                  <div
                    key={`card-${track.id}`}
                    className="rounded-xl bg-[#181818] hover:bg-[#242424] border border-white/5 p-3 flex flex-col gap-2.5 transition-colors group"
                  >
                    <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-[#282828]">
                      <CoverArt
                        src={track.artworkUrl}
                        title={track.title}
                        accent={track.coverAccent}
                        className="w-full h-full"
                      />
                      <button
                        type="button"
                        onClick={() => handlePlayTrack(track)}
                        aria-label={`Play ${track.title}`}
                        className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#1db954] hover:scale-105 text-black flex items-center justify-center shadow-lg transition-transform"
                      >
                        {currentTrack?.id === track.id && isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </button>
                    </div>

                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{track.title}</p>
                      <p className="text-[11px] text-[#b3b3b3] truncate">
                        {track.artist} · {track.bpm} BPM
                      </p>
                    </div>

                    <div className="flex items-center gap-1 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleSendToDeck(1, track)}
                        className="flex-1 py-1 rounded bg-[#2a2a2a] hover:bg-orange-500 hover:text-black text-[10px] font-bold text-slate-200 transition-colors"
                      >
                        DDJ D1
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSendToDeck(2, track)}
                        className="flex-1 py-1 rounded bg-[#2a2a2a] hover:bg-orange-500 hover:text-black text-[10px] font-bold text-slate-200 transition-colors"
                      >
                        DDJ D2
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSendToStemSplitter(
                            track.demoSplitterKey || 'badshah',
                            `${track.artist} - ${track.title}`
                          )
                        }
                        className="px-2 py-1 rounded bg-[#2a2a2a] hover:bg-purple-600 text-[10px] font-bold text-slate-200"
                        title="Split Vocals & Beat Stems"
                      >
                        Stems
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ======================== VIEW 2: SEARCH ======================== */}
        {activeNav === 'search' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-[#e85d22] text-black font-black text-sm flex items-center justify-center shrink-0">
                  M
                </div>
                <h3 className="text-xl font-black tracking-tight text-white">Search</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveNav('ddj')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#242424] hover:bg-orange-500 hover:text-black text-xs font-bold text-orange-400 transition-colors"
              >
                <Disc3 className="w-3.5 h-3.5" />
                <span>DDJ Controller</span>
              </button>
            </div>

            {/* Crisp White Spotify-Style Search Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSearchSongs();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-5 h-5 text-[#121212] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="What do you want to listen to?"
                  className="w-full h-12 pl-11 pr-4 rounded-md bg-white text-[#121212] placeholder:text-[#555555] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#1db954]"
                />
              </div>
              <button
                type="submit"
                disabled={isSearching}
                className="h-12 px-5 rounded-md bg-[#1db954] hover:bg-[#1ed760] text-black text-sm font-extrabold inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
              >
                {isSearching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>Search</span>
              </button>
            </form>

            {/* Quick Artist Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                'Badshah DJ Wale Babu',
                'Diljit Dosanjh',
                'Yo Yo Honey Singh',
                'Arijit Singh',
                'Sidhu Moose Wala',
                'The Weeknd',
              ].map((artist) => (
                <button
                  key={artist}
                  type="button"
                  onClick={() => void handleSearchSongs(artist)}
                  className="px-3 py-1.5 rounded-full bg-[#242424] hover:bg-[#323232] text-xs font-semibold text-white transition-colors"
                >
                  {artist}
                </button>
              ))}
            </div>

            {/* Live Search Results (when searched) */}
            {searchError && (
              <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
                {searchError}
              </div>
            )}

            {searchResults.length > 0 && (
              <div className="space-y-3">
                <h4 className="text-base font-extrabold text-white">
                  Songs &amp; Music Results ({searchResults.length})
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {searchResults.map((item) => (
                    <div
                      key={item.videoId}
                      className="flex items-center gap-3 p-2.5 rounded-lg bg-[#1c1c1c] hover:bg-[#262626] border border-white/5 transition-colors"
                    >
                      <CoverArt
                        src={item.thumbnailUrl}
                        title={item.title}
                        className="w-16 h-14 rounded-md"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-white line-clamp-1">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-[#b3b3b3] truncate">
                          {item.channelName} · {item.durationText || 'Audio'}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <button
                            type="button"
                            onClick={() => handlePlaySearchItem(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#1db954] text-black text-[11px] font-bold"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Play</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleSendToDeck(1, {
                                id: item.videoId,
                                title: item.title,
                                artist: item.channelName || 'Artist',
                                albumOrTag: 'Stream',
                                youtubeId: item.videoId,
                                artworkUrl: item.thumbnailUrl,
                                durationLabel: item.durationText || '03:30',
                                bpm: 112,
                                musicalKey: 'C minor',
                                style: 'Stream',
                                coverAccent: 'from-orange-500 to-amber-600',
                              })
                            }
                            className="px-2 py-1 rounded-full bg-orange-500/20 text-orange-300 text-[10px] font-bold"
                          >
                            Deck 1
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleSendToDeck(2, {
                                id: item.videoId,
                                title: item.title,
                                artist: item.channelName || 'Artist',
                                albumOrTag: 'Stream',
                                youtubeId: item.videoId,
                                artworkUrl: item.thumbnailUrl,
                                durationLabel: item.durationText || '03:30',
                                bpm: 112,
                                musicalKey: 'C minor',
                                style: 'Stream',
                                coverAccent: 'from-cyan-500 to-blue-600',
                              })
                            }
                            className="px-2 py-1 rounded-full bg-orange-500/20 text-orange-300 text-[10px] font-bold"
                          >
                            Deck 2
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSendToStemSplitter(
                                'badshah',
                                `${item.title.slice(0, 30)} Groove`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-purple-500/20 text-purple-200 text-[10px] font-bold"
                          >
                            <Scissors className="w-3 h-3" />
                            <span>Stems</span>
                          </button>
                          <a
                            href={item.canonicalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1 text-[#b3b3b3] hover:text-white"
                            title="Open source"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Browse Categories Grid (Matching user's Music / Podcasts / Audiobooks / Live Events / I-Pop / Made For You screenshot) */}
            <div className="space-y-3">
              <h4 className="text-base font-extrabold text-white">Browse all</h4>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {BROWSE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.title}
                    type="button"
                    onClick={() => void handleSearchSongs(cat.query)}
                    className={`relative h-24 rounded-lg bg-gradient-to-br ${cat.bgClass} p-3.5 text-left overflow-hidden hover:brightness-110 transition-all`}
                  >
                    <span className="text-sm sm:text-base font-extrabold text-white relative z-10">
                      {cat.title}
                    </span>
                    <div className="absolute -bottom-2 -right-2 w-14 h-14 rounded-lg bg-black/30 border border-white/20 rotate-[18deg] flex items-center justify-center text-[10px] font-black text-white/90 shadow-lg">
                      {cat.badgeText}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Discover something new portrait cards (#haryanvi hip hop, #bollywood, #punjabi) */}
            <div className="space-y-3">
              <h4 className="text-base font-extrabold text-white">
                Discover something new
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {DISCOVER_GENRES.map((g) => (
                  <button
                    key={g.tag}
                    type="button"
                    onClick={() => void handleSearchSongs(g.query)}
                    className={`relative h-44 rounded-xl bg-gradient-to-b ${g.gradient} p-3 flex flex-col justify-end text-left overflow-hidden border border-white/10 hover:scale-[1.01] transition-transform`}
                  >
                    <span className="text-[11px] text-white/75 font-semibold">
                      {g.subtitle}
                    </span>
                    <span className="text-sm font-black text-white mt-0.5">
                      {g.tag}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ======================== VIEW 3: YOUR LIBRARY ======================== */}
        {activeNav === 'library' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-[#e85d22] text-black font-black text-sm flex items-center justify-center shrink-0">
                  M
                </div>
                <div>
                  <h3 className="text-xl font-black text-white">Your Library</h3>
                  <p className="text-xs text-[#b3b3b3]">
                    Offline audio files, saved tracks &amp; studio WAV bounces — play with 0.5x–2.0x speed or load to DDJ decks.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#1db954] hover:bg-[#1ed760] text-black text-xs font-extrabold"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload MP3 / WAV</span>
                </button>
                <button
                  type="button"
                  disabled={savingCurrentDaw}
                  onClick={() => void handleRenderAndSaveDaw()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#242424] hover:bg-[#323232] border border-white/15 text-xs font-bold text-white"
                >
                  <Download className="w-3.5 h-3.5 text-[#1db954]" />
                  <span>Save DAW WAV</span>
                </button>
              </div>
            </div>

            {offlineSongs.length === 0 ? (
              <div className="p-8 rounded-xl border border-dashed border-white/20 bg-[#181818] text-center space-y-3">
                <Library className="w-8 h-8 text-[#1db954] mx-auto" />
                <p className="text-sm font-bold text-white">Your Library is ready</p>
                <p className="text-xs text-[#b3b3b3] max-w-md mx-auto">
                  Tap the + button on any playing song, upload MP3/WAV songs from your phone or PC, or save your Studio Beat DAW WAV offline.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {offlineSongs.map((song) => (
                  <div
                    key={song.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-white/10 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <CoverArt
                        src={song.artworkUrl}
                        title={song.title}
                        accent="from-emerald-600 to-teal-700"
                        className="w-12 h-12 rounded-md"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-white truncate">{song.title}</p>
                        <p className="text-[11px] text-[#b3b3b3] truncate">
                          {song.artist} · {song.sourceLabel} · {song.savedAt}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          handlePlayTrack({
                            id: song.id,
                            title: song.title,
                            artist: song.artist,
                            albumOrTag: song.sourceLabel,
                            youtubeId: song.youtubeId || '',
                            audioUrl: song.audioUrl,
                            artworkUrl: song.artworkUrl,
                            durationLabel: '03:30',
                            bpm: song.bpm || 115,
                            musicalKey: song.musicalKey || 'C minor',
                            style: song.style || 'Custom',
                            coverAccent: 'from-emerald-600 to-teal-700',
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#1db954] text-black text-[11px] font-extrabold"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Play ({playbackSpeed.toFixed(1)}x)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleSendToDeck(1, {
                            id: song.id,
                            title: song.title,
                            artist: song.artist,
                            albumOrTag: song.sourceLabel,
                            youtubeId: song.youtubeId || '',
                            audioUrl: song.audioUrl,
                            artworkUrl: song.artworkUrl,
                            durationLabel: '03:30',
                            bpm: song.bpm || 115,
                            musicalKey: song.musicalKey || 'C minor',
                            style: song.style || 'Custom',
                            coverAccent: 'from-orange-500 to-amber-600',
                          })
                        }
                        className="px-2.5 py-1.5 rounded-full bg-orange-500/20 text-orange-300 text-[11px] font-bold"
                      >
                        Deck 1
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleSendToDeck(2, {
                            id: song.id,
                            title: song.title,
                            artist: song.artist,
                            albumOrTag: song.sourceLabel,
                            youtubeId: song.youtubeId || '',
                            audioUrl: song.audioUrl,
                            artworkUrl: song.artworkUrl,
                            durationLabel: '03:30',
                            bpm: song.bpm || 115,
                            musicalKey: song.musicalKey || 'C minor',
                            style: song.style || 'Custom',
                            coverAccent: 'from-cyan-500 to-blue-600',
                          })
                        }
                        className="px-2.5 py-1.5 rounded-full bg-orange-500/20 text-orange-300 text-[11px] font-bold"
                      >
                        Deck 2
                      </button>

                      {song.audioUrl && (
                        <a
                          href={song.audioUrl}
                          download={`${song.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.wav`}
                          className="p-1.5 rounded-full bg-[#2a2a2a] text-white hover:bg-[#383838]"
                          title="Download audio"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setOfflineSongs((prev) => prev.filter((item) => item.id !== song.id))
                        }
                        className="p-1.5 rounded-full text-slate-400 hover:text-rose-400"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ======================== VIEW 4: DDJ-FLX4 CONTROLLER ======================== */}
        {activeNav === 'ddj' && (
          <DdjControllerPanel
            externalDeckLoad={ddjExternalLoad}
            availableTracks={availableDdjTracks}
            activeDawTitle={activeProjectTitle}
            onExportDawToDeck={async () => {
              const rendered = await onExportCurrentProjectToOffline();
              if (!rendered) return null;
              return {
                id: `daw-ddj-${Date.now()}`,
                title: rendered.title,
                artist: 'M2M Studio Original WAV',
                bpm: rendered.bpm,
                musicalKey: rendered.key,
                sourceType: 'audio-url',
                audioUrl: rendered.url,
              };
            }}
          />
        )}
      </div>

      {/* EXPANDABLE FULL-SCREEN OCEAN-TEAL NOW PLAYING SHEET */}
      {nowPlayingExpanded && currentTrack && (
        <div className="fixed inset-0 z-50 bg-gradient-to-b from-[#0e5666] via-[#0b3944] to-[#08171c] text-white flex flex-col justify-between p-4 sm:p-6 overflow-y-auto">
          {/* Top Bar */}
          <div className="max-w-xl w-full mx-auto flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setNowPlayingExpanded(false)}
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center"
              aria-label="Minimize Now Playing"
            >
              <ChevronDown className="w-6 h-6" />
            </button>
            <div className="text-center">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/80">
                Recommended for you
              </p>
              <p className="text-xs font-bold text-white truncate max-w-[200px]">
                {currentTrack.albumOrTag}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSpeedBar((v) => !v)}
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center"
              aria-label="Playback Speed & Audio Options"
            >
              <MoreVertical className="w-5 h-5" />
            </button>
          </div>

          {/* Center Large Artwork or Live Stream Video */}
          <div className="max-w-sm w-full mx-auto my-4 space-y-4">
            <div className="aspect-square w-full rounded-xl overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)] bg-[#0b2730] border border-white/10">
              <CoverArt
                src={currentTrack.artworkUrl}
                title={currentTrack.title}
                accent={currentTrack.coverAccent}
                className="w-full h-full"
              />
            </div>

            {showFallbackIframe && currentTrack?.youtubeId && (
              <div className="rounded-xl overflow-hidden border border-white/15 bg-black aspect-video max-h-40 w-full">
                <iframe
                  ref={ytIframeRef}
                  key={`fs-${currentTrack.youtubeId}`}
                  title={currentTrack.title}
                  src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                    currentTrack.youtubeId
                  )}?enablejsapi=1&rel=0&modestbranding=1${isPlaying ? '&autoplay=1' : ''}`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            )}
          </div>

          {/* Bottom Controls: Title, Seekbar, Transport, Speed Controller, DDJ / Stems */}
          <div className="max-w-xl w-full mx-auto space-y-4 pb-2">
            {/* Track Info + Save Icon */}
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-xl font-black text-white truncate">
                  {currentTrack.title}
                </h3>
                <p className="text-sm text-white/75 truncate">{currentTrack.artist}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleStepQueue(1)}
                  className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white/80"
                  title="Skip track"
                >
                  <X className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveToOffline(currentTrack)}
                  className={`w-9 h-9 rounded-full border flex items-center justify-center ${
                    isCurrentSaved
                      ? 'bg-[#1db954] border-[#1db954] text-black'
                      : 'border-white/60 text-white hover:bg-white/10'
                  }`}
                  title="Save to Library"
                >
                  {isCurrentSaved ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    <Plus className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>

            {/* Seek Scrubber Bar */}
            <div className="space-y-1">
              <input
                type="range"
                min={0}
                max={Math.max(10, Math.round(durationSec))}
                value={Math.min(Math.round(durationSec), Math.round(elapsedSec))}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="Seek song position"
                className="w-full h-1.5 accent-white cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-mono text-white/75 tabular-nums">
                <span>{formatClock(elapsedSec)}</span>
                <span>{formatClock(durationSec)}</span>
              </div>
            </div>

            {/* Main Play / Pause / Skip / Shuffle / Speed Row */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsShuffle((s) => !s)}
                className={`p-2 rounded-full ${
                  isShuffle ? 'text-[#1db954]' : 'text-white/75 hover:text-white'
                }`}
                title="Shuffle"
              >
                <Shuffle className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => handleStepQueue(-1)}
                className="p-2 text-white hover:scale-105 transition-transform"
                title="Previous"
              >
                <SkipBack className="w-7 h-7 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="w-16 h-16 rounded-full bg-white text-black hover:scale-105 transition-transform flex items-center justify-center shadow-xl"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <Pause className="w-7 h-7 fill-current" />
                ) : (
                  <Play className="w-7 h-7 fill-current ml-1" />
                )}
              </button>

              <button
                type="button"
                onClick={() => handleStepQueue(1)}
                className="p-2 text-white hover:scale-105 transition-transform"
                title="Next"
              >
                <SkipForward className="w-7 h-7 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => setShowSpeedBar((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-mono font-bold border ${
                  playbackSpeed !== 1
                    ? 'bg-[#1db954] text-black border-[#1db954]'
                    : 'bg-white/10 text-white border-white/25'
                }`}
                title="Song Speed Controller (0.5x to 2.0x)"
              >
                <Gauge className="w-3.5 h-3.5" />
                <span>{playbackSpeed.toFixed(2)}x</span>
              </button>
            </div>

            {/* Dedicated Speed Controller Panel (Always visible or toggleable cleanly) */}
            <div className="rounded-xl bg-black/35 border border-white/15 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-white inline-flex items-center gap-1.5">
                  <Gauge className="w-4 h-4 text-[#1db954]" />
                  <span>Speed Controller (0.50x – 2.00x)</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setKeyLock((k) => !k)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      keyLock
                        ? 'bg-[#1db954]/20 text-[#1db954] border-[#1db954]/40'
                        : 'bg-white/10 text-white/70 border-white/20'
                    }`}
                  >
                    {keyLock ? 'Key Lock ON' : 'Pitch Shift'}
                  </button>
                  <span className="font-mono font-bold text-[#1db954]">
                    {playbackSpeed.toFixed(2)}x
                  </span>
                </div>
              </div>

              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={playbackSpeed}
                onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                className="w-full accent-[#1db954] cursor-pointer"
              />

              <div className="flex flex-wrap items-center gap-1.5">
                {SPEED_PRESETS.map((sp) => (
                  <button
                    key={sp.value}
                    type="button"
                    onClick={() => setPlaybackSpeed(sp.value)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      Math.abs(playbackSpeed - sp.value) < 0.03
                        ? 'bg-white text-black border-white'
                        : 'bg-white/10 text-white border-white/15 hover:bg-white/20'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Bottom Action Bar: DDJ Deck + Split Stems + Remix in DAW */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSendToDeck(1, currentTrack)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-orange-500 text-black text-xs font-extrabold"
                >
                  <Disc3 className="w-3.5 h-3.5" />
                  <span>DDJ Deck 1</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSendToDeck(2, currentTrack)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-orange-500/20 border border-orange-500/50 text-orange-300 text-xs font-bold"
                >
                  <span>Deck 2</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setNowPlayingExpanded(false);
                    onSendToStemSplitter(
                      currentTrack.demoSplitterKey || 'badshah',
                      `${currentTrack.artist} - ${currentTrack.title}`
                    );
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-purple-600/80 text-white text-xs font-bold"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>Split Stems</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNowPlayingExpanded(false);
                    onLoadTrackIntoDaw({
                      title: `${currentTrack.artist} · ${currentTrack.title.slice(0, 20)} Remix`,
                      bpm: currentTrack.bpm,
                      musicalKey: currentTrack.musicalKey,
                      style: currentTrack.style,
                    });
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/15 text-white text-xs font-bold"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Remix DAW</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STICKY PERSISTENT FLOATING MINI-PLAYER + BOTTOM NAVIGATION */}
      <div className="sticky bottom-0 z-20 bg-[#121212]/95 backdrop-blur-md border-t border-white/10">
        {/* Inline Quick Speed Strip (when user taps Speed Pill on Mini Player) */}
        {showSpeedBar && !nowPlayingExpanded && (
          <div className="px-3 py-2 bg-[#0a2d36] border-b border-white/10 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-[#1db954] inline-flex items-center gap-1">
              <Gauge className="w-3.5 h-3.5" />
              Speed: {playbackSpeed.toFixed(2)}x
            </span>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={playbackSpeed}
              onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
              className="flex-1 min-w-[120px] accent-[#1db954]"
            />
            {SPEED_PRESETS.map((sp) => (
              <button
                key={sp.value}
                type="button"
                onClick={() => setPlaybackSpeed(sp.value)}
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  Math.abs(playbackSpeed - sp.value) < 0.03
                    ? 'bg-[#1db954] text-black'
                    : 'bg-white/10 text-white'
                }`}
              >
                {sp.label}
              </button>
            ))}
          </div>
        )}

        {/* Ocean-Teal Persistent Mini-Player Bar */}
        {currentTrack && (
          <div className="mx-2 mt-2 rounded-lg bg-[#0e4d5a] px-2.5 py-2 flex items-center justify-between gap-2.5 shadow-lg">
            <button
              type="button"
              onClick={() => setNowPlayingExpanded(true)}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
            >
              <CoverArt
                src={currentTrack.artworkUrl}
                title={currentTrack.title}
                accent={currentTrack.coverAccent}
                className="w-10 h-10 rounded"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white truncate">
                  {currentTrack.title}
                </p>
                <p className="text-[11px] text-[#cfe8ee] truncate">
                  {currentTrack.artist} · {currentTrack.bpm} BPM
                </p>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowSpeedBar((v) => !v)}
                className="px-2 py-1 rounded bg-black/30 hover:bg-black/45 text-[11px] font-mono font-bold text-[#1db954] border border-white/15"
                title="Adjust Playback Speed (0.5x - 2.0x)"
              >
                {playbackSpeed.toFixed(2)}x
              </button>

              <button
                type="button"
                onClick={() => handleSendToDeck(1, currentTrack)}
                className="p-2 rounded-full text-orange-300 hover:bg-black/25"
                title="Load into DDJ Deck 1"
              >
                <Disc3 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => handleSaveToOffline(currentTrack)}
                className="p-2 rounded-full text-white hover:bg-black/25"
                title="Save to Library"
              >
                {isCurrentSaved ? (
                  <CheckCircle2 className="w-4 h-4 text-[#1db954]" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition-transform"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>
            </div>
          </div>
        )}

        {/* Bottom Navigation Bar (Home | Search | Your Library | DDJ Deck | Upload) */}
        <div className="grid grid-cols-5 items-center py-2 px-1 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setActiveNav('home')}
            className={`flex flex-col items-center justify-center gap-1 py-1 rounded-lg transition-colors ${
              activeNav === 'home' ? 'text-white' : 'text-[#b3b3b3] hover:text-white'
            }`}
          >
            <Home className={`w-5 h-5 ${activeNav === 'home' ? 'text-[#1db954]' : ''}`} />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveNav('search')}
            className={`flex flex-col items-center justify-center gap-1 py-1 rounded-lg transition-colors ${
              activeNav === 'search' ? 'text-white' : 'text-[#b3b3b3] hover:text-white'
            }`}
          >
            <Search className={`w-5 h-5 ${activeNav === 'search' ? 'text-[#1db954]' : ''}`} />
            <span>Search</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveNav('library')}
            className={`flex flex-col items-center justify-center gap-1 py-1 rounded-lg transition-colors ${
              activeNav === 'library' ? 'text-white' : 'text-[#b3b3b3] hover:text-white'
            }`}
          >
            <Library className={`w-5 h-5 ${activeNav === 'library' ? 'text-[#1db954]' : ''}`} />
            <span className="truncate max-w-full">Your Library</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveNav('ddj')}
            className={`flex flex-col items-center justify-center gap-1 py-1 rounded-lg transition-colors ${
              activeNav === 'ddj' ? 'text-orange-400' : 'text-[#b3b3b3] hover:text-orange-400'
            }`}
          >
            <Sliders className={`w-5 h-5 ${activeNav === 'ddj' ? 'text-orange-400' : ''}`} />
            <span className="truncate max-w-full">DDJ Deck</span>
          </button>

          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-1 py-1 rounded-lg text-[#b3b3b3] hover:text-white transition-colors"
          >
            <Headphones className="w-5 h-5" />
            <span>Add Song</span>
          </button>
        </div>
      </div>
    </div>
  );
}
