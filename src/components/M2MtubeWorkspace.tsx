import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowLeft,
  Bookmark,
  Check,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Disc3,
  Download,
  ExternalLink,
  FileArchive,
  Film,
  FolderDown,
  FolderOpen,
  Headphones,
  Link2,
  ListMusic,
  Loader2,
  Music,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Repeat,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';

type MainTabId = 'download' | 'play' | 'settings';
type DownloadSubTabId = 'search' | 'youtube' | 'music' | 'more';
type EqPresetId = 'flat' | 'bass' | 'bollywood' | 'pop' | 'classical';
type PlayerMediaMode = 'audio' | 'video';

interface M2MtubeDownloadFormat {
  id: string;
  category: 'music' | 'video' | 'other';
  label: string;
  subtitle?: string;
  badge?: string;
  quality: string;
  mimeType: string;
  ext: string;
  sizeText: string;
  directMediaUrl: string | null;
  downloadProxyUrl: string | null;
  streamableAudioOnly: boolean;
  bitrateKbps?: number;
  resolutionHeight?: number;
}

interface M2MtubeResolvedResult {
  requestedUrl: string;
  finalUrl: string;
  platform: string;
  platformLabel: string;
  title: string;
  artistOrChannel: string;
  durationText: string;
  thumbnailUrl: string;
  youtubeId: string | null;
  playableAudioUrl: string | null;
  playableVideoUrl: string | null;
  formats: M2MtubeDownloadFormat[];
  note: string;
}

interface YouTubeFeedVideo {
  videoId: string;
  title: string;
  channelName: string;
  durationText: string;
  viewCountText?: string;
  thumbnailUrl: string;
  canonicalUrl: string;
}

interface M2MtubeMusicTrackResult {
  id: string;
  title: string;
  artist: string;
  durationText: string;
  durationSeconds: number;
  thumbnailUrl: string;
  audioUrl: string | null;
  youtubeId: string | null;
  canonicalUrl: string;
  sourceLabel: string;
}

interface LarkTrack {
  id: string;
  title: string;
  artist: string;
  durationLabel: string;
  thumbnailUrl: string;
  youtubeId?: string | null;
  audioUrl?: string | null;
  videoUrl?: string | null;
  sourceLabel: string;
  isLocal?: boolean;
}

interface SavedDownloadRecord {
  id: string;
  title: string;
  subtitle: string;
  fileName: string;
  category: 'music' | 'video' | 'other';
  ext: string;
  quality: string;
  downloadProxyUrl: string;
  savedAt: number;
}

const RECENT_SEARCHES_KEY = 'm2m_m2mtube_searches_v1';
const DOWNLOAD_HISTORY_KEY = 'm2m_m2mtube_downloads_v1';
const BOOKMARKS_KEY = 'm2m_m2mtube_bookmarks_v1';
const SETTINGS_KEY = 'm2m_m2mtube_settings_v1';

const EQ_BAND_FREQS = [60, 230, 910, 3600, 14000] as const;
const EQ_BAND_LABELS = ['60Hz', '230Hz', '910Hz', '3.6k', '14k'] as const;

const EQ_PRESETS: Record<EqPresetId, { label: string; gains: [number, number, number, number, number] }> = {
  flat: { label: 'Flat', gains: [0, 0, 0, 0, 0] },
  bass: { label: 'Bass Boost', gains: [7, 5, 1, 0, 2] },
  bollywood: { label: 'Bollywood', gains: [4, 2, 3, 4, 3] },
  pop: { label: 'Pop Live', gains: [3, 1, 2, 4, 5] },
  classical: { label: 'Acoustic', gains: [3, 2, 0, 3, 4] },
};

const CURATED_MUSIC_MIXES: LarkTrack[] = [
  {
    id: 'mix_dj_wale_babu',
    title: 'DJ Wale Babu — Badshah & Aastha Gill',
    artist: 'Badshah · Party Pop Hit',
    durationLabel: '03:18',
    thumbnailUrl: 'https://i.ytimg.com/vi/OulN7vTDq1I/hqdefault.jpg',
    youtubeId: 'OulN7vTDq1I',
    sourceLabel: 'Music Mix',
  },
  {
    id: 'mix_lofi_chill',
    title: 'Late Night Lo-Fi Chill & Focus Beats',
    artist: 'Lofi Girl · Instrumental Radio',
    durationLabel: '12:40',
    thumbnailUrl: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg',
    youtubeId: 'jfKfPfyJRdk',
    sourceLabel: 'Online Audio',
  },
  {
    id: 'mix_kesariya',
    title: 'Kesariya — Arijit Singh & Pritam',
    artist: 'Arijit Singh · Bollywood Uncut',
    durationLabel: '04:28',
    thumbnailUrl: 'https://i.ytimg.com/vi/BddP6PYo2gs/hqdefault.jpg',
    youtubeId: 'BddP6PYo2gs',
    sourceLabel: 'India Hits',
  },
  {
    id: 'mix_brown_rang',
    title: 'Brown Rang — Yo Yo Honey Singh',
    artist: 'Yo Yo Honey Singh · Desi Hip-Hop',
    durationLabel: '03:02',
    thumbnailUrl: 'https://i.ytimg.com/vi/eizmCZv3aKI/hqdefault.jpg',
    youtubeId: 'eizmCZv3aKI',
    sourceLabel: 'Desi Beats',
  },
  {
    id: 'mix_apna_bana_le',
    title: 'Apna Bana Le — Arijit Singh & Sachin-Jigar',
    artist: 'Arijit Singh · Acoustic Mix',
    durationLabel: '04:22',
    thumbnailUrl: 'https://i.ytimg.com/vi/ElZfdU54Cp8/hqdefault.jpg',
    youtubeId: 'ElZfdU54Cp8',
    sourceLabel: 'Top Hits',
  },
  {
    id: 'mix_tauba',
    title: 'Tauba Tauba — Karan Aujla',
    artist: 'Karan Aujla · Punjabi Hitlist',
    durationLabel: '03:35',
    thumbnailUrl: 'https://i.ytimg.com/vi/LK7-_dgAVQE/hqdefault.jpg',
    youtubeId: 'LK7-_dgAVQE',
    sourceLabel: 'Punjabi Hits',
  },
];

const MORE_PLATFORMS: Array<{
  id: string;
  name: string;
  subtitle: string;
  sampleUrl: string;
  accent: string;
}> = [
  {
    id: 'youtube',
    name: 'YouTube',
    subtitle: 'Audio-only Lark stream & video metadata',
    sampleUrl: 'https://www.youtube.com/watch?v=',
    accent: 'text-red-400 border-red-500/30',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    subtitle: 'Reels, music clips & profile links',
    sampleUrl: 'https://www.instagram.com/',
    accent: 'text-pink-400 border-pink-500/30',
  },
  {
    id: 'facebook',
    name: 'Facebook',
    subtitle: 'Public Watch videos & shared posts',
    sampleUrl: 'https://www.facebook.com/',
    accent: 'text-blue-400 border-blue-500/30',
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    subtitle: 'Short clips & audio extraction',
    sampleUrl: 'https://www.tiktok.com/',
    accent: 'text-cyan-400 border-cyan-500/30',
  },
  {
    id: 'twitter',
    name: 'Twitter / X',
    subtitle: 'Post media, GIFs & video threads',
    sampleUrl: 'https://x.com/',
    accent: 'text-slate-200 border-slate-500/30',
  },
  {
    id: 'threads',
    name: 'Threads',
    subtitle: 'Public video & audio posts',
    sampleUrl: 'https://www.threads.net/',
    accent: 'text-zinc-200 border-zinc-500/30',
  },
  {
    id: 'dailymotion',
    name: 'DailyMotion',
    subtitle: 'HD clips & streaming shows',
    sampleUrl: 'https://www.dailymotion.com/',
    accent: 'text-indigo-400 border-indigo-500/30',
  },
  {
    id: 'soundcloud',
    name: 'SoundCloud',
    subtitle: 'Independent songs, mixes & podcasts',
    sampleUrl: 'https://soundcloud.com/',
    accent: 'text-orange-400 border-orange-500/30',
  },
  {
    id: 'direct_other',
    name: 'Direct MP3 / MP4 / APK / PDF',
    subtitle: 'Paste any direct file or document URL',
    sampleUrl: 'https://',
    accent: 'text-amber-400 border-amber-500/30',
  },
];

function parseDurationLabelToSec(label: string): number {
  const parts = label
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 210;
  if (parts.length === 2) return Math.max(15, parts[0] * 60 + parts[1]);
  if (parts.length === 3) return Math.max(15, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  return 210;
}

function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function snapYtRate(speed: number): number {
  const allowed = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
  return allowed.reduce((prev, curr) =>
    Math.abs(curr - speed) < Math.abs(prev - speed) ? curr : prev
  );
}

function looksLikeHttpUrl(input: string): boolean {
  const t = input.trim();
  return /^https?:\/\/[^\s]+$/i.test(t);
}

export function M2MtubeWorkspace() {
  const [mainTab, setMainTab] = useState<MainTabId>('download');
  const [downloadSubTab, setDownloadSubTab] = useState<DownloadSubTabId>('search');

  // Search & URL Resolver State
  const [searchOrUrlInput, setSearchOrUrlInput] = useState('');
  const [copiedLinkDraft, setCopiedLinkDraft] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
      return raw ? (JSON.parse(raw) as string[]) : ['Arijit Singh hits', 'Badshah DJ mix', 'Lo-Fi Chill beats'];
    } catch {
      return ['Arijit Singh hits', 'Badshah DJ mix'];
    }
  });
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<YouTubeFeedVideo[]>([]);
  const [musicSearchResults, setMusicSearchResults] = useState<LarkTrack[]>([]);
  const [ytFeedVideos, setYtFeedVideos] = useState<YouTubeFeedVideo[]>([]);
  const [ytFeedCategory, setYtFeedCategory] = useState('music');
  const [isLoadingFeed, setIsLoadingFeed] = useState(false);
  const [musicGenreQuery, setMusicGenreQuery] = useState('India biggest hits songs');
  const [musicLiveTracks, setMusicLiveTracks] = useState<LarkTrack[]>(CURATED_MUSIC_MIXES);

  // Resolver Sheet State
  const [resolvingUrl, setResolvingUrl] = useState(false);
  const [resolvedModal, setResolvedModal] = useState<M2MtubeResolvedResult | null>(null);
  const [selectedFormatId, setSelectedFormatId] = useState<string>('');
  const [isExportingDownload, setIsExportingDownload] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'error' | 'ok'; text: string } | null>(null);

  // Downloads & Offline Bookmarks
  const [downloadsHistory, setDownloadsHistory] = useState<SavedDownloadRecord[]>(() => {
    try {
      const raw = localStorage.getItem(DOWNLOAD_HISTORY_KEY);
      return raw ? (JSON.parse(raw) as SavedDownloadRecord[]) : [];
    } catch {
      return [];
    }
  });
  const [bookmarks, setBookmarks] = useState<LarkTrack[]>(() => {
    try {
      const raw = localStorage.getItem(BOOKMARKS_KEY);
      return raw ? (JSON.parse(raw) as LarkTrack[]) : CURATED_MUSIC_MIXES.slice(0, 3);
    } catch {
      return CURATED_MUSIC_MIXES.slice(0, 3);
    }
  });

  // Settings (persisted)
  const [settings, setSettings] = useState<{
    audioOnlyDefault: boolean;
    defaultEq: EqPresetId;
    defaultQualityPref: 'music' | 'video' | 'ask';
  }>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      return raw
        ? (JSON.parse(raw) as {
            audioOnlyDefault: boolean;
            defaultEq: EqPresetId;
            defaultQualityPref: 'music' | 'video' | 'ask';
          })
        : { audioOnlyDefault: true, defaultEq: 'bollywood', defaultQualityPref: 'ask' };
    } catch {
      return { audioOnlyDefault: true, defaultEq: 'bollywood', defaultQualityPref: 'ask' };
    }
  });

  // Lark Audio & Background Video Player State
  const [queue, setQueue] = useState<LarkTrack[]>(CURATED_MUSIC_MIXES);
  const [currentTrack, setCurrentTrack] = useState<LarkTrack | null>(CURATED_MUSIC_MIXES[0]);
  const [playerMediaMode, setPlayerMediaMode] = useState<PlayerMediaMode>('audio');
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [shuffleOn, setShuffleOn] = useState(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('all');
  const [eqOpen, setEqOpen] = useState(false);
  const [eqPreset, setEqPreset] = useState<EqPresetId>(settings.defaultEq);
  const [eqGains, setEqGains] = useState<[number, number, number, number, number]>(
    EQ_PRESETS[settings.defaultEq]?.gains || [0, 0, 0, 0, 0]
  );
  const [sleepMinutes, setSleepMinutes] = useState<number>(0);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [durationSec, setDurationSec] = useState(210);
  const [localFiles, setLocalFiles] = useState<LarkTrack[]>([]);

  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const ytAudioIframeRef = useRef<HTMLIFrameElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const eqFiltersRef = useRef<BiquadFilterNode[]>([]);
  const mediaSourceConnectedRef = useRef<HTMLAudioElement | null>(null);
  const keepAliveOscRef = useRef<OscillatorNode | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  // Sync persisted stores
  useEffect(() => {
    try {
      localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(recentSearches.slice(0, 12)));
    } catch {
      // ignore storage quota errors
    }
  }, [recentSearches]);

  useEffect(() => {
    try {
      localStorage.setItem(DOWNLOAD_HISTORY_KEY, JSON.stringify(downloadsHistory.slice(0, 40)));
    } catch {
      // ignore storage quota errors
    }
  }, [downloadsHistory]);

  useEffect(() => {
    try {
      const clean = bookmarks.map((b) => ({
        ...b,
        audioUrl: b.audioUrl?.startsWith('blob:') ? null : b.audioUrl,
      }));
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(clean.slice(0, 40)));
    } catch {
      // ignore storage quota errors
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  // Initial load of YouTube feed for the YouTube sub-tab
  const loadYouTubeFeed = async (category: string) => {
    setYtFeedCategory(category);
    setIsLoadingFeed(true);
    try {
      const resp = await fetch(`/api/youtube/home?category=${encodeURIComponent(category)}`);
      const data = (await resp.json()) as { videos?: YouTubeFeedVideo[]; error?: string };
      if (resp.ok && Array.isArray(data.videos)) {
        setYtFeedVideos(data.videos);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setIsLoadingFeed(false);
    }
  };

  useEffect(() => {
    void loadYouTubeFeed('music');
  }, []);

  // Connect Web Audio 5-Band Equalizer when playing direct/local audio
  const ensureAudioEqPipeline = () => {
    const el = htmlAudioRef.current;
    if (!el || typeof window === 'undefined') return;
    if (mediaSourceConnectedRef.current === el && audioCtxRef.current) {
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      return;
    }
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = audioCtxRef.current || new Ctx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaElementSource(el);
      const filters = EQ_BAND_FREQS.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type =
          idx === 0 ? 'lowshelf' : idx === EQ_BAND_FREQS.length - 1 ? 'highshelf' : 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = 1.1;
        filter.gain.value = eqGains[idx] || 0;
        return filter;
      });
      let prevNode: AudioNode = source;
      for (const f of filters) {
        prevNode.connect(f);
        prevNode = f;
      }
      prevNode.connect(ctx.destination);
      eqFiltersRef.current = filters;
      mediaSourceConnectedRef.current = el;
    } catch {
      // Fallback: direct audio element playback without Web Audio routing if cross-origin restricts capture
    }
  };

  useEffect(() => {
    eqFiltersRef.current.forEach((f, idx) => {
      try {
        f.gain.value = eqGains[idx] || 0;
      } catch {
        // ignore
      }
    });
  }, [eqGains]);

  // Reset clock when track changes
  useEffect(() => {
    if (!currentTrack) return;
    setElapsedSec(0);
    setDurationSec(parseDurationLabelToSec(currentTrack.durationLabel));
  }, [currentTrack?.id]);

  // Keep mobile AudioContext & Screen WakeLock alive so playback persists even after exiting/minimizing the app
  useEffect(() => {
    if (!isPlaying) {
      if (keepAliveOscRef.current) {
        try {
          keepAliveOscRef.current.stop();
          keepAliveOscRef.current.disconnect();
        } catch {
          // ignore
        }
        keepAliveOscRef.current = null;
      }
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      return;
    }

    // Silent ultra-low-gain oscillator keeps mobile WebAudio session active across minimize/screen-off
    if (typeof window !== 'undefined' && !keepAliveOscRef.current) {
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctx) {
          const ctx = audioCtxRef.current || new Ctx();
          audioCtxRef.current = ctx;
          if (ctx.state === 'suspended') {
            void ctx.resume().catch(() => {});
          }
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          gain.gain.value = 0.00001;
          osc.frequency.value = 220;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          keepAliveOscRef.current = osc;
        }
      } catch {
        // ignore WebAudio restrictions
      }
    }

    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock && !wakeLockRef.current) {
      void nav.wakeLock
        .request('screen')
        .then((s) => {
          wakeLockRef.current = s;
        })
        .catch(() => {});
    }
  }, [isPlaying]);

  const elapsedSecRef = useRef(elapsedSec);
  elapsedSecRef.current = elapsedSec;
  const durationSecRef = useRef(durationSec);
  durationSecRef.current = durationSec;
  const bgHandOffActiveRef = useRef(false);

  const normalizePlayableUrl = (raw?: string | null): string | null => {
    if (!raw) return null;
    if (
      raw.startsWith('/') ||
      raw.startsWith('blob:') ||
      raw.startsWith('data:') ||
      raw.includes('discoveryprovider.audius.co')
    ) {
      return raw;
    }
    return `/api/m2mtube/stream?u=${encodeURIComponent(raw)}`;
  };

  // Auto-enter Picture-in-Picture OR seamlessly hand off Video Mode -> Background Audio when user leaves/minimizes app
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      if (!isPlaying) return;
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }

      if (document.visibilityState === 'hidden') {
        if (playerMediaMode === 'video') {
          const vel = htmlVideoRef.current;
          const ael = htmlAudioRef.current;
          const fallbackSrc = normalizePlayableUrl(currentTrack?.audioUrl || currentTrack?.videoUrl);

          // Try Picture-in-Picture first if user didn't disable it; otherwise hand off to <audio> so Android notification player stays alive
          if (
            vel &&
            document.pictureInPictureEnabled &&
            !document.pictureInPictureElement &&
            currentTrack?.videoUrl
          ) {
            void vel.requestPictureInPicture?.().catch(() => {
              if (ael && fallbackSrc) {
                const pos = Number.isFinite(vel.currentTime) ? vel.currentTime : elapsedSecRef.current;
                bgHandOffActiveRef.current = true;
                if (ael.dataset.trackSrc !== fallbackSrc) {
                  ael.dataset.trackSrc = fallbackSrc;
                  ael.src = fallbackSrc;
                  ael.load();
                }
                ael.currentTime = pos;
                ael.playbackRate = playbackSpeed;
                vel.pause();
                ensureAudioEqPipeline();
                void ael.play().catch(() => {});
              }
            });
          } else if (ael && fallbackSrc && !document.pictureInPictureElement) {
            const pos =
              vel && Number.isFinite(vel.currentTime) ? vel.currentTime : elapsedSecRef.current;
            bgHandOffActiveRef.current = true;
            if (ael.dataset.trackSrc !== fallbackSrc) {
              ael.dataset.trackSrc = fallbackSrc;
              ael.src = fallbackSrc;
              ael.load();
            }
            ael.currentTime = pos;
            ael.playbackRate = playbackSpeed;
            vel?.pause();
            ensureAudioEqPipeline();
            void ael.play().catch(() => {});
          }
        }
      } else if (document.visibilityState === 'visible' && bgHandOffActiveRef.current) {
        bgHandOffActiveRef.current = false;
        const vel = htmlVideoRef.current;
        const ael = htmlAudioRef.current;
        if (playerMediaMode === 'video' && currentTrack?.videoUrl && vel && ael) {
          const resumedPos = Number.isFinite(ael.currentTime) ? ael.currentTime : elapsedSecRef.current;
          ael.pause();
          vel.currentTime = resumedPos;
          vel.playbackRate = playbackSpeed;
          if (isPlaying) {
            void vel.play().catch(() => {});
          }
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [isPlaying, playerMediaMode, currentTrack?.audioUrl, currentTrack?.videoUrl, playbackSpeed]);

  // Sync native HTMLAudioElement, HTMLVideoElement, OR YouTube embed engine cleanly without relative-URL reload loops
  useEffect(() => {
    const audio = htmlAudioRef.current;
    const video = htmlVideoRef.current;
    const useVideoElement =
      Boolean(playerMediaMode === 'video' && currentTrack?.videoUrl) && !bgHandOffActiveRef.current;
    const safeVideoSrc = normalizePlayableUrl(currentTrack?.videoUrl);
    const safeAudioSrc = normalizePlayableUrl(currentTrack?.audioUrl || currentTrack?.videoUrl);

    if (video) {
      (video as HTMLVideoElement & { autoPictureInPicture?: boolean }).autoPictureInPicture = true;
      if (useVideoElement && safeVideoSrc) {
        if (video.dataset.trackSrc !== safeVideoSrc) {
          video.dataset.trackSrc = safeVideoSrc;
          video.src = safeVideoSrc;
          video.load();
        }
        video.playbackRate = playbackSpeed;
        if (isPlaying) {
          void video.play().catch(() => {});
        } else {
          video.pause();
        }
      } else if (!bgHandOffActiveRef.current) {
        video.pause();
      }
    }

    if (audio) {
      const shouldPlayAudio =
        (!useVideoElement || bgHandOffActiveRef.current) && Boolean(safeAudioSrc);
      if (shouldPlayAudio && safeAudioSrc) {
        if (audio.dataset.trackSrc !== safeAudioSrc) {
          audio.dataset.trackSrc = safeAudioSrc;
          audio.src = safeAudioSrc;
          audio.load();
        }
        audio.playbackRate = playbackSpeed;
        if (isPlaying) {
          ensureAudioEqPipeline();
          void audio.play().catch(() => {});
        } else {
          audio.pause();
        }
      } else {
        audio.pause();
      }
    }

    const ytIframe = ytAudioIframeRef.current;
    if (
      ytIframe?.contentWindow &&
      currentTrack?.youtubeId &&
      !currentTrack.audioUrl &&
      !(playerMediaMode === 'video' && currentTrack.videoUrl)
    ) {
      const rate = snapYtRate(playbackSpeed);
      try {
        ytIframe.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [rate] }),
          '*'
        );
        ytIframe.contentWindow.postMessage(
          JSON.stringify({
            event: 'command',
            func: isPlaying ? 'playVideo' : 'pauseVideo',
            args: [],
          }),
          '*'
        );
      } catch {
        // ignore cross-origin postMessage restrictions
      }
    }
  }, [currentTrack, isPlaying, playbackSpeed, playerMediaMode]);

  const handleNextTrack = useCallback(() => {
    if (queue.length === 0 || !currentTrack) return;
    if (shuffleOn && queue.length > 1) {
      const others = queue.filter((t) => t.id !== currentTrack.id);
      const pick = others[Math.floor(Math.random() * others.length)];
      if (pick) {
        setCurrentTrack(pick);
        setIsPlaying(true);
      }
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const nextIdx = idx + 1;
    if (nextIdx >= queue.length) {
      if (repeatMode === 'all') {
        setCurrentTrack(queue[0]);
        setIsPlaying(true);
      } else {
        setIsPlaying(false);
      }
    } else {
      setCurrentTrack(queue[nextIdx]);
      setIsPlaying(true);
    }
  }, [queue, currentTrack, shuffleOn, repeatMode]);

  const handlePrevTrack = useCallback(() => {
    if (queue.length === 0 || !currentTrack) return;
    if (elapsedSec > 5) {
      setElapsedSec(0);
      if (htmlAudioRef.current) htmlAudioRef.current.currentTime = 0;
      if (htmlVideoRef.current) htmlVideoRef.current.currentTime = 0;
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const prevIdx = idx <= 0 ? queue.length - 1 : idx - 1;
    setCurrentTrack(queue[prevIdx]);
    setIsPlaying(true);
  }, [queue, currentTrack, elapsedSec]);

  const handleSeek = useCallback(
    (nextSec: number) => {
      const safe = Math.max(0, Math.min(durationSec || 600, nextSec));
      setElapsedSec(safe);
      if (playerMediaMode === 'video' && currentTrack?.videoUrl && htmlVideoRef.current) {
        htmlVideoRef.current.currentTime = safe;
      } else if (currentTrack?.audioUrl && htmlAudioRef.current) {
        htmlAudioRef.current.currentTime = safe;
      } else if (currentTrack?.youtubeId && ytAudioIframeRef.current?.contentWindow) {
        try {
          ytAudioIframeRef.current.contentWindow.postMessage(
            JSON.stringify({ event: 'command', func: 'seekTo', args: [Math.round(safe), true] }),
            '*'
          );
        } catch {
          // ignore
        }
      }
    },
    [currentTrack, durationSec, playerMediaMode]
  );

  // Smooth elapsed scrubber timer & auto-advance
  useEffect(() => {
    if (!isPlaying || !currentTrack) return;
    const timer = window.setInterval(() => {
      if (playerMediaMode === 'video' && currentTrack.videoUrl && htmlVideoRef.current) {
        const vel = htmlVideoRef.current;
        setElapsedSec(vel.currentTime);
        if (Number.isFinite(vel.duration) && vel.duration > 0) {
          setDurationSec(vel.duration);
        }
      } else if (currentTrack.audioUrl && htmlAudioRef.current) {
        const el = htmlAudioRef.current;
        setElapsedSec(el.currentTime);
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDurationSec(el.duration);
        }
      } else {
        setElapsedSec((prev) => {
          const next = prev + 0.5 * playbackSpeed;
          if (next >= durationSec) {
            if (repeatMode === 'one') return 0;
            handleNextTrack();
            return 0;
          }
          return next;
        });
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [isPlaying, currentTrack, playbackSpeed, durationSec, repeatMode, playerMediaMode, handleNextTrack]);

  // Sleep Timer countdown
  useEffect(() => {
    if (sleepMinutes <= 0) {
      setSleepRemainingSec(0);
      return;
    }
    setSleepRemainingSec(sleepMinutes * 60);
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev <= 1) {
          setIsPlaying(false);
          setSleepMinutes(0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepMinutes]);

  const handlePlayLarkTrack = useCallback(
    (track: LarkTrack, openPlayTab = true, preferredMode?: PlayerMediaMode) => {
      const nextMode: PlayerMediaMode =
        preferredMode ?? (track.videoUrl && !settings.audioOnlyDefault ? 'video' : 'audio');
      setPlayerMediaMode(nextMode);
      setQueue((prev) => (prev.some((t) => t.id === track.id) ? prev : [track, ...prev]));
      setCurrentTrack(track);
      setIsPlaying(true);
      setElapsedSec(0);
      if (openPlayTab) {
        setMainTab('play');
      }

      // Silently resolve direct playable stream via same-origin proxy so Android Lockscreen & WhatsApp-switch playback stays alive
      if (track.youtubeId && !track.audioUrl && !track.isLocal) {
        void fetch(
          `/api/m2mtube/playable?videoId=${encodeURIComponent(track.youtubeId)}&q=${encodeURIComponent(track.title)}`
        )
          .then((r) => (r.ok ? r.json() : null))
          .then((resolved: { audioUrl?: string | null; videoUrl?: string | null } | null) => {
            if (!resolved) return;
            if (resolved.audioUrl || resolved.videoUrl) {
              setCurrentTrack((prev) =>
                prev && prev.id === track.id
                  ? {
                      ...prev,
                      audioUrl: prev.audioUrl || resolved.audioUrl || null,
                      videoUrl: prev.videoUrl || resolved.videoUrl || null,
                    }
                  : prev
              );
            }
          })
          .catch(() => {});
      }
    },
    [settings.audioOnlyDefault]
  );

  // Full Android Lockscreen / Notification Shade Media Controls (MediaSession API) — flicker-free!
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) {
      return;
    }
    try {
      const art = currentTrack.thumbnailUrl || `${window.location.origin}/pwa-512x512.png`;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist || 'M2Mtube',
        album: playerMediaMode === 'video' ? 'M2Mtube Video Background' : 'M2Mtube Lark Stream',
        artwork: [
          { src: art, sizes: '480x360', type: 'image/jpeg' },
          { src: `${window.location.origin}/pwa-512x512.png`, sizes: '512x512', type: 'image/png' },
        ],
      });

      navigator.mediaSession.setActionHandler('play', () => setIsPlaying(true));
      navigator.mediaSession.setActionHandler('pause', () => setIsPlaying(false));
      navigator.mediaSession.setActionHandler('previoustrack', () => handlePrevTrack());
      navigator.mediaSession.setActionHandler('nexttrack', () => handleNextTrack());
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        handleSeek(elapsedSecRef.current - (details.seekOffset || 10));
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        handleSeek(elapsedSecRef.current + (details.seekOffset || 10));
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          handleSeek(details.seekTime);
        }
      });
      navigator.mediaSession.setActionHandler('stop', () => setIsPlaying(false));
    } catch {
      // ignore unsupported MediaSession operations
    }
  }, [currentTrack?.id, currentTrack?.title, currentTrack?.artist, currentTrack?.thumbnailUrl, playerMediaMode, handlePrevTrack, handleNextTrack, handleSeek]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {
      // ignore
    }
  }, [isPlaying]);

  const positionTick = Math.floor(elapsedSec / 2);
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) return;
    if (typeof navigator.mediaSession.setPositionState === 'function' && durationSec > 0) {
      try {
        navigator.mediaSession.setPositionState({
          duration: durationSec,
          playbackRate: playbackSpeed,
          position: Math.min(elapsedSecRef.current, durationSec),
        });
      } catch {
        // ignore invalid seek state errors
      }
    }
  }, [currentTrack?.id, positionTick, durationSec, playbackSpeed]);

  const handleTogglePiP = async () => {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return;
      }
      if (htmlVideoRef.current && typeof htmlVideoRef.current.requestPictureInPicture === 'function') {
        await htmlVideoRef.current.requestPictureInPicture();
        setStatusMsg({
          type: 'ok',
          text: 'Picture-in-Picture active! Video stays floating even when minimizing.',
        });
      } else {
        setStatusMsg({
          type: 'ok',
          text: 'Background media notification active — songs & videos continue playing when minimized.',
        });
      }
    } catch {
      setStatusMsg({
        type: 'ok',
        text: 'Background audio lockscreen playback active even if you exit the app.',
      });
    }
  };

  const handleResolveUrl = async (rawUrl: string) => {
    const clean = rawUrl.trim();
    if (!clean) {
      setStatusMsg({ type: 'error', text: 'Paste a YouTube, Instagram, Facebook, TikTok, or direct file URL.' });
      return;
    }
    setResolvingUrl(true);
    setStatusMsg(null);
    try {
      const resp = await fetch('/api/m2mtube/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: clean }),
      });
      const data = (await resp.json().catch(() => ({}))) as M2MtubeResolvedResult & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Could not resolve link.');
      }
      setResolvedModal(data);
      const preferredDefault =
        data.formats.find((f) => f.id === 'music_mp3_320' && f.downloadProxyUrl) ||
        data.formats.find((f) => f.downloadProxyUrl) ||
        data.formats[0];
      setSelectedFormatId(preferredDefault?.id || '');
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to resolve this URL.',
      });
    } finally {
      setResolvingUrl(false);
    }
  };

  const handleSearchOrResolve = async (override?: string) => {
    const q = (override ?? searchOrUrlInput).trim();
    if (!q) return;
    setSearchOrUrlInput(q);
    if (looksLikeHttpUrl(q)) {
      await handleResolveUrl(q);
      return;
    }

    setRecentSearches((prev) => [q, ...prev.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 12));
    setIsSearching(true);
    setStatusMsg(null);
    try {
      const [ytResp, musicResp] = await Promise.all([
        fetch(`/api/youtube/search?q=${encodeURIComponent(q)}`),
        fetch(`/api/m2mtube/music-search?q=${encodeURIComponent(q)}`),
      ]);
      const ytData = (await ytResp.json().catch(() => ({}))) as {
        videos?: YouTubeFeedVideo[];
        error?: string;
      };
      const musicData = (await musicResp.json().catch(() => ({}))) as {
        tracks?: M2MtubeMusicTrackResult[];
      };
      if (ytResp.ok) {
        setSearchResults(ytData.videos || []);
      }
      if (musicResp.ok && Array.isArray(musicData.tracks)) {
        setMusicSearchResults(
          musicData.tracks
            .filter((t) => Boolean(t.audioUrl))
            .map((t) => ({
              id: t.id,
              title: t.title,
              artist: t.artist,
              durationLabel: t.durationText || '03:30',
              thumbnailUrl: t.thumbnailUrl,
              youtubeId: t.youtubeId,
              audioUrl: t.audioUrl,
              sourceLabel: t.sourceLabel,
            }))
        );
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to search media.',
      });
    } finally {
      setIsSearching(false);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setStatusMsg({ type: 'error', text: 'Clipboard is empty. Copy a link and paste it here.' });
        return;
      }
      setCopiedLinkDraft(text.trim());
      if (looksLikeHttpUrl(text.trim())) {
        await handleResolveUrl(text.trim());
      } else {
        setSearchOrUrlInput(text.trim());
        setStatusMsg({ type: 'ok', text: 'Pasted text from clipboard.' });
      }
    } catch {
      setStatusMsg({
        type: 'error',
        text: 'Browser clipboard access requires manual Ctrl+V / Paste into the Link box below.',
      });
    }
  };

  const exportSavedFileToPhoneManager = async (dl: SavedDownloadRecord) => {
    setStatusMsg({
      type: 'ok',
      text: `Preparing "${dl.fileName}" for your Phone File Manager...`,
    });
    try {
      const resp = await fetch(dl.downloadProxyUrl);
      if (!resp.ok) throw new Error('File stream unavailable.');
      const blob = await resp.blob();
      const file = new File([blob], dl.fileName, {
        type: blob.type || (dl.ext === 'mp3' ? 'audio/mpeg' : 'video/mp4'),
      });

      const win = window as unknown as {
        showSaveFilePicker?: (opts?: {
          suggestedName?: string;
        }) => Promise<{
          createWritable: () => Promise<{
            write: (data: Blob) => Promise<void>;
            close: () => Promise<void>;
          }>;
        }>;
      };

      if (typeof win.showSaveFilePicker === 'function') {
        const handle = await win.showSaveFilePicker({ suggestedName: dl.fileName });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        setStatusMsg({
          type: 'ok',
          text: `Exported "${dl.fileName}" into your chosen File Explorer folder!`,
        });
        return;
      }

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: dl.fileName,
          text: 'Save to Phone File Manager / Files',
        });
        setStatusMsg({
          type: 'ok',
          text: `Shared / exported "${dl.fileName}" to your File Manager.`,
        });
        return;
      }

      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = dl.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      setStatusMsg({
        type: 'ok',
        text: `Saved "${dl.fileName}" to Device Downloads folder (File Explorer -> Downloads).`,
      });
    } catch {
      const a = document.createElement('a');
      a.href = dl.downloadProxyUrl;
      a.download = dl.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setStatusMsg({
        type: 'ok',
        text: `Started download "${dl.fileName}" into File Explorer -> Downloads.`,
      });
    }
  };

  const triggerDownloadFormat = async (result: M2MtubeResolvedResult, fmt: M2MtubeDownloadFormat) => {
    if (!fmt.downloadProxyUrl) {
      handlePlayLarkTrack(
        {
          id: `yt_${result.youtubeId || Date.now()}`,
          title: result.title,
          artist: result.artistOrChannel,
          durationLabel: result.durationText || '03:30',
          thumbnailUrl: result.thumbnailUrl,
          youtubeId: result.youtubeId,
          audioUrl: result.playableAudioUrl,
          videoUrl: result.playableVideoUrl,
          sourceLabel: `${result.platformLabel} Stream`,
        },
        true,
        fmt.category === 'video' ? 'video' : 'audio'
      );
      setResolvedModal(null);
      setStatusMsg({
        type: 'ok',
        text: 'Playing in background! For direct MP3 File Explorer downloads, pick any song from the Music Search results.',
      });
      return;
    }

    setIsExportingDownload(true);
    const cleanTitle = result.title.replace(/[/\\<>:"|?*\r\n]+/g, ' ').trim().slice(0, 64) || 'M2M_Media';
    const fileName = `${cleanTitle} (${fmt.quality.replace(/\s+/g, '_')}).${fmt.ext}`;
    const record: SavedDownloadRecord = {
      id: `dl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: result.title,
      subtitle: `${result.artistOrChannel} · ${fmt.label}`,
      fileName,
      category: fmt.category,
      ext: fmt.ext,
      quality: fmt.quality,
      downloadProxyUrl: fmt.downloadProxyUrl,
      savedAt: Date.now(),
    };
    setDownloadsHistory((prev) => [record, ...prev].slice(0, 40));

    // Trigger native HTTP attachment download -> automatically exports to Phone File Explorer / Downloads/
    const a = document.createElement('a');
    a.href = fmt.downloadProxyUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();

    setIsExportingDownload(false);
    setResolvedModal(null);
    setStatusMsg({
      type: 'ok',
      text: `Downloading "${fileName}" directly to your phone File Explorer (Downloads folder)!`,
    });
  };

  const handleImportLocalMedia = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const imported: LarkTrack[] = Array.from(files).map((f) => {
      const isVid = f.type.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/i.test(f.name);
      const blobUrl = URL.createObjectURL(f);
      return {
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: f.name.replace(/\.[^.]+$/, ''),
        artist: 'Local Device Track',
        durationLabel: isVid ? 'Video' : 'Audio',
        thumbnailUrl: '',
        youtubeId: null,
        audioUrl: isVid ? null : blobUrl,
        videoUrl: isVid ? blobUrl : null,
        sourceLabel: 'Device File',
        isLocal: true,
      };
    });
    setLocalFiles((prev) => [...imported, ...prev]);
    if (imported[0]) {
      handlePlayLarkTrack(imported[0], true, imported[0].videoUrl ? 'video' : 'audio');
      setStatusMsg({ type: 'ok', text: `Loaded ${imported.length} device file(s) into M2Mtube Player.` });
    }
  };

  const handleFetchMusicTabGenre = async (query: string) => {
    setMusicGenreQuery(query);
    setIsSearching(true);
    try {
      const resp = await fetch(`/api/m2mtube/music-search?q=${encodeURIComponent(query)}`);
      const data = (await resp.json()) as { tracks?: M2MtubeMusicTrackResult[] };
      if (resp.ok && Array.isArray(data.tracks) && data.tracks.length > 0) {
        setMusicLiveTracks(
          data.tracks.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            durationLabel: t.durationText || '03:30',
            thumbnailUrl: t.thumbnailUrl,
            youtubeId: t.youtubeId,
            audioUrl: t.audioUrl,
            sourceLabel: t.sourceLabel,
          }))
        );
      }
    } catch {
      // Keep existing tracks on error
    } finally {
      setIsSearching(false);
    }
  };

  const isBookmarked = useMemo(
    () => (currentTrack ? bookmarks.some((b) => b.id === currentTrack.id) : false),
    [bookmarks, currentTrack]
  );

  const toggleBookmark = (track: LarkTrack) => {
    setBookmarks((prev) => {
      if (prev.some((b) => b.id === track.id)) {
        return prev.filter((b) => b.id !== track.id);
      }
      return [track, ...prev].slice(0, 40);
    });
  };

  const ytIframeSrc =
    currentTrack?.youtubeId && !currentTrack.audioUrl && !(playerMediaMode === 'video' && currentTrack.videoUrl)
      ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
          currentTrack.youtubeId
        )}?enablejsapi=1&autoplay=${isPlaying ? '1' : '0'}&rel=0&playsinline=1&controls=${
          playerMediaMode === 'video' ? '1' : '0'
        }`
      : '';

  return (
    <div
      className="flex-1 min-h-0 flex flex-col bg-[#0E0F12] text-[#F4F5F7] overflow-hidden relative select-none"
      onContextMenu={(e) => {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
        }
      }}
    >
      {/* Background HTML Audio Element (for direct MP3/M4A & audio-only songs) */}
      <audio
        ref={htmlAudioRef}
        crossOrigin="anonymous"
        playsInline
        onEnded={() => {
          if (repeatMode === 'one' && htmlAudioRef.current) {
            htmlAudioRef.current.currentTime = 0;
            void htmlAudioRef.current.play().catch(() => {});
          } else {
            handleNextTrack();
          }
        }}
        className="hidden"
      />
      {/* Background YouTube iframe when playing in audio mode OR offscreen */}
      {ytIframeSrc && (playerMediaMode === 'audio' || mainTab !== 'play') && (
        <iframe
          ref={ytAudioIframeRef}
          title="M2Mtube Audio Stream Engine"
          src={ytIframeSrc}
          allow="autoplay; encrypted-media; picture-in-picture"
          className="fixed -left-[9999px] top-0 w-px h-px opacity-0 pointer-events-none"
        />
      )}

      {/* Desktop Top Navigation Switcher + Download/Play/Settings */}
      <div className="px-4 sm:px-6 py-2.5 bg-[#13151B] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[#F5B400] text-[#0E0F12] flex items-center justify-center font-extrabold text-sm">
              M2
            </span>
            <div>
              <span className="font-display font-bold text-base tracking-tight text-[#F5B400]">
                M2Mtube
              </span>
              <span className="hidden sm:inline text-[11px] text-slate-400 ml-2">
                Media Downloader &amp; Lark Audio Streamer
              </span>
            </div>
          </div>

          {mainTab === 'download' && (
            <div className="flex items-center gap-1 sm:gap-2 ml-2 sm:ml-6">
              {(
                [
                  { id: 'search', label: 'Search' },
                  { id: 'youtube', label: 'YouTube' },
                  { id: 'music', label: 'Music' },
                  { id: 'more', label: 'More' },
                ] as const
              ).map((sub) => {
                const active = downloadSubTab === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setDownloadSubTab(sub.id)}
                    className={`px-3 py-1.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                      active
                        ? 'text-white border-[#F5B400]'
                        : 'text-slate-400 border-transparent hover:text-slate-200'
                    }`}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Desktop primary tabs */}
        <div className="hidden md:flex items-center gap-1.5 bg-[#1B1E26] p-1 rounded-xl border border-white/10">
          {(
            [
              { id: 'download', label: 'Download', icon: Search },
              { id: 'play', label: 'Play (Lark Audio)', icon: Headphones },
              { id: 'settings', label: 'Settings', icon: Settings },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = mainTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setMainTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#F5B400] text-[#0E0F12]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline Status Toast */}
      {statusMsg && (
        <div
          className={`px-4 py-2 text-xs flex items-center justify-between gap-2 border-b border-white/10 shrink-0 ${
            statusMsg.type === 'error'
              ? 'bg-red-950/60 text-red-200'
              : 'bg-emerald-950/50 text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {statusMsg.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <Check className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{statusMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-white/70 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* MAIN SCROLLABLE CONTENT */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 py-4 space-y-5">
        {/* ==================== DOWNLOAD TAB ==================== */}
        {mainTab === 'download' && (
          <>
            {/* Universal "Link you copied" Paste & Resolve Strip */}
            <div className="rounded-2xl bg-[#16181E] border border-white/10 p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center gap-3">
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="w-9 h-9 rounded-xl bg-[#F5B400]/15 text-[#F5B400] flex items-center justify-center">
                  <Link2 className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-white">Link you copied</p>
                  <p className="text-[11px] text-slate-400">
                    Videos, Songs, Reels &amp; Direct Files (APK/PDF/ZIP)
                  </p>
                </div>
              </div>

              <div className="flex-1 flex flex-wrap sm:flex-nowrap items-center gap-2">
                <input
                  type="url"
                  value={copiedLinkDraft}
                  onChange={(e) => setCopiedLinkDraft(e.target.value)}
                  placeholder="Paste any YouTube, Instagram, Facebook, TikTok, or direct media URL..."
                  className="flex-1 min-w-[200px] px-3.5 py-2.5 rounded-xl bg-[#0E0F12] border border-white/15 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F5B400]"
                />
                <button
                  type="button"
                  onClick={() => void handlePasteFromClipboard()}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#22252F] hover:bg-[#2C303D] text-xs font-semibold text-slate-200 min-h-[40px]"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Paste</span>
                </button>
                <button
                  type="button"
                  disabled={resolvingUrl}
                  onClick={() => void handleResolveUrl(copiedLinkDraft)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F5B400] hover:bg-[#ffc41a] disabled:opacity-60 text-[#0E0F12] text-xs font-bold min-h-[40px] whitespace-nowrap"
                >
                  {resolvingUrl ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowDownToLine className="w-4 h-4" />
                  )}
                  <span>Resolve &amp; Download</span>
                </button>
              </div>
            </div>

            {/* 1A: SEARCH SUB-TAB */}
            {downloadSubTab === 'search' && (
              <div className="space-y-6">
                {/* Snaptube-inspired Centered Hero Search */}
                <div className="max-w-2xl mx-auto pt-3 sm:pt-6 text-center space-y-4">
                  <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#F5B400]">
                    M2Mtube
                  </h1>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSearchOrResolve();
                    }}
                    className="flex items-center gap-2 p-1.5 rounded-full bg-[#1B1E26] border border-white/15 focus-within:border-[#F5B400]"
                  >
                    <Download className="w-4 h-4 text-slate-400 ml-3 shrink-0" />
                    <input
                      type="text"
                      value={searchOrUrlInput}
                      onChange={(e) => setSearchOrUrlInput(e.target.value)}
                      placeholder="Search songs, videos or paste URL to download..."
                      className="flex-1 bg-transparent px-2 py-2 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isSearching || resolvingUrl}
                      className="w-10 h-10 rounded-full bg-[#F5B400] hover:bg-[#ffc41a] text-[#0E0F12] flex items-center justify-center shrink-0"
                      aria-label="Search or resolve link"
                    >
                      {isSearching || resolvingUrl ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Search className="w-4 h-4" />
                      )}
                    </button>
                  </form>

                  {/* Quick / Recent Query Buttons */}
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {recentSearches.slice(0, 6).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void handleSearchOrResolve(q)}
                        className="px-3 py-1.5 rounded-lg bg-[#16181E] hover:bg-[#22252F] border border-white/10 text-xs text-slate-300 transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Direct MP3 Playable & File-Manager Downloadable Music Results */}
                {musicSearchResults.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-[#F5B400]">
                        Instant MP3 Songs (Background + File Manager Ready)
                      </h2>
                      <span className="text-xs text-slate-400 font-mono">
                        {musicSearchResults.length} MP3 streams
                      </span>
                    </div>
                    <div className="rounded-2xl bg-[#16181E] border border-white/10 divide-y divide-white/5">
                      {musicSearchResults.map((track) => (
                        <div
                          key={track.id}
                          className="p-3 sm:px-4 flex items-center justify-between gap-3 hover:bg-white/[0.03]"
                        >
                          <button
                            type="button"
                            onClick={() => handlePlayLarkTrack(track, true, 'audio')}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left"
                          >
                            <div className="w-12 h-12 rounded-lg overflow-hidden bg-black/50 shrink-0">
                              {track.thumbnailUrl ? (
                                <img
                                  src={track.thumbnailUrl}
                                  alt={track.title}
                                  draggable={false}
                                  onContextMenu={(e) => e.preventDefault()}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-[#F5B400]">
                                  <Music className="w-5 h-5" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-semibold text-white truncate">
                                {track.title}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">
                                {track.artist} · {track.durationLabel} · {track.sourceLabel}
                              </p>
                            </div>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handlePlayLarkTrack(track, true, 'audio')}
                              className="px-2.5 py-1.5 rounded-lg bg-[#22252F] hover:bg-[#2E3240] text-xs font-semibold text-white inline-flex items-center gap-1"
                            >
                              <Play className="w-3.5 h-3.5 text-[#F5B400]" />
                              <span>Play</span>
                            </button>
                            {track.audioUrl && (
                              <button
                                type="button"
                                onClick={() => void handleResolveUrl(track.audioUrl!)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#F5B400] hover:bg-[#ffc41a] text-[#0E0F12] text-xs font-bold inline-flex items-center gap-1"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>MP3</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Live Video & YouTube Search Results */}
                {searchResults.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-white">Video &amp; YouTube Results</h2>
                      <span className="text-xs text-slate-400 font-mono">
                        {searchResults.length} found
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                      {searchResults.map((v) => (
                        <div
                          key={v.videoId}
                          className="rounded-xl bg-[#16181E] border border-white/10 overflow-hidden flex flex-col"
                        >
                          <div className="relative aspect-video bg-black/50">
                            <img
                              src={v.thumbnailUrl}
                              alt={v.title}
                              draggable={false}
                              onContextMenu={(e) => e.preventDefault()}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[11px] font-mono tabular-nums text-white">
                              {v.durationText || 'Audio'}
                            </span>
                          </div>
                          <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                            <div>
                              <h3 className="text-xs sm:text-sm font-semibold text-white line-clamp-2">
                                {v.title}
                              </h3>
                              <p className="mt-1 text-[11px] text-slate-400 truncate">
                                {v.channelName}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handlePlayLarkTrack(
                                    {
                                      id: `yt_${v.videoId}`,
                                      title: v.title,
                                      artist: v.channelName,
                                      durationLabel: v.durationText || '03:30',
                                      thumbnailUrl: v.thumbnailUrl,
                                      youtubeId: v.videoId,
                                      sourceLabel: 'Lark Audio',
                                    },
                                    true,
                                    'audio'
                                  )
                                }
                                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-[#22252F] hover:bg-[#2C303D] text-xs font-semibold text-white min-h-[38px]"
                              >
                                <Headphones className="w-3.5 h-3.5 text-[#F5B400]" />
                                <span>Audio</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handlePlayLarkTrack(
                                    {
                                      id: `yt_${v.videoId}`,
                                      title: v.title,
                                      artist: v.channelName,
                                      durationLabel: v.durationText || '03:30',
                                      thumbnailUrl: v.thumbnailUrl,
                                      youtubeId: v.videoId,
                                      sourceLabel: 'Background Video',
                                    },
                                    true,
                                    'video'
                                  )
                                }
                                className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-[#22252F] hover:bg-[#2C303D] text-xs font-semibold text-white min-h-[38px]"
                              >
                                <Film className="w-3.5 h-3.5 text-sky-400" />
                                <span>Video</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleResolveUrl(v.canonicalUrl)}
                                className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[#F5B400] hover:bg-[#ffc41a] text-[#0E0F12] text-xs font-bold min-h-[38px]"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Download</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 1B: YOUTUBE SUB-TAB */}
            {downloadSubTab === 'youtube' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'music', label: 'Music Mixes' },
                        { id: 'trending', label: 'Trending' },
                        { id: 'trending_india', label: 'India Top' },
                        { id: 'podcasts', label: 'Podcasts' },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => void loadYouTubeFeed(cat.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                          ytFeedCategory === cat.id
                            ? 'bg-[#F5B400] text-[#0E0F12]'
                            : 'bg-[#16181E] text-slate-300 border border-white/10'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                {isLoadingFeed ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin text-[#F5B400]" />
                    <span>Loading YouTube feed...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {ytFeedVideos.map((v) => (
                      <div
                        key={v.videoId}
                        className="rounded-xl bg-[#16181E] border border-white/10 overflow-hidden flex flex-col"
                      >
                        <div className="relative aspect-video bg-black">
                          <img
                            src={v.thumbnailUrl}
                            alt={v.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[11px] font-mono tabular-nums">
                            {v.durationText || 'Live'}
                          </span>
                        </div>
                        <div className="p-3.5 flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <h3 className="text-xs sm:text-sm font-semibold text-white line-clamp-2">
                              {v.title}
                            </h3>
                            <p className="mt-1 text-[11px] text-slate-400 truncate">
                              {v.channelName}
                            </p>
                            <div className="mt-2.5 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handlePlayLarkTrack({
                                    id: `yt_${v.videoId}`,
                                    title: v.title,
                                    artist: v.channelName,
                                    durationLabel: v.durationText || '03:30',
                                    thumbnailUrl: v.thumbnailUrl,
                                    youtubeId: v.videoId,
                                    sourceLabel: 'YouTube Audio',
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#22252F] hover:bg-[#2E3240] text-[11px] font-semibold text-white"
                              >
                                <Headphones className="w-3.5 h-3.5 text-[#F5B400]" />
                                <span>Stream Audio (No Video)</span>
                              </button>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleResolveUrl(v.canonicalUrl)}
                            className="w-10 h-10 rounded-xl bg-[#22252F] hover:bg-[#F5B400] hover:text-[#0E0F12] text-[#F5B400] flex items-center justify-center shrink-0 transition-colors"
                            title="Download formats"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 1C: MUSIC SUB-TAB (Audio-only instant streaming + Song mixes) */}
            {downloadSubTab === 'music' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      India&apos;s Biggest Hits &amp; Online Song Mixes
                    </h2>
                    <p className="text-xs text-slate-400">
                      Tap any song to listen audio-only inside Lark Music Player without video playback.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: 'Bollywood Hits', q: 'Bollywood top songs Arijit Singh' },
                      { label: 'Punjabi Pop', q: 'Punjabi top hit songs Diljit Karan Aujla' },
                      { label: 'Party & DJ', q: 'Badshah Honey Singh party hits' },
                      { label: 'Lo-Fi Chill', q: 'Hindi lofi chill beats songs' },
                    ].map((genre) => (
                      <button
                        key={genre.label}
                        type="button"
                        onClick={() => void handleFetchMusicTabGenre(genre.q)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                          musicGenreQuery === genre.q
                            ? 'bg-[#F5B400] text-[#0E0F12]'
                            : 'bg-[#16181E] text-slate-300 border border-white/10 hover:border-white/25'
                        }`}
                      >
                        {genre.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Featured Hit Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {CURATED_MUSIC_MIXES.map((mix) => (
                    <div
                      key={mix.id}
                      className="rounded-xl bg-[#16181E] border border-white/10 overflow-hidden flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => handlePlayLarkTrack(mix, true)}
                        className="relative aspect-square bg-black group text-left"
                      >
                        <img
                          src={mix.thumbnailUrl}
                          alt={mix.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <span className="absolute inset-0 bg-black/35 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <span className="w-10 h-10 rounded-full bg-[#F5B400] text-[#0E0F12] flex items-center justify-center">
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          </span>
                        </span>
                      </button>
                      <div className="p-2.5 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{mix.title}</p>
                          <p className="text-[11px] text-slate-400 truncate">{mix.artist}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            mix.youtubeId &&
                            void handleResolveUrl(`https://www.youtube.com/watch?v=${mix.youtubeId}`)
                          }
                          className="p-1.5 rounded-lg text-slate-300 hover:text-[#F5B400] shrink-0"
                          title="Download / Options"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Song Mixes List */}
                <div className="rounded-2xl bg-[#16181E] border border-white/10 divide-y divide-white/5">
                  {musicLiveTracks.map((track) => {
                    const active = currentTrack?.id === track.id;
                    return (
                      <div
                        key={track.id}
                        className="p-3 sm:px-4 flex items-center justify-between gap-3 hover:bg-white/[0.03]"
                      >
                        <button
                          type="button"
                          onClick={() => handlePlayLarkTrack(track, true)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <div className="w-12 h-12 rounded-lg overflow-hidden bg-black/50 shrink-0 relative">
                            {track.thumbnailUrl ? (
                              <img
                                src={track.thumbnailUrl}
                                alt={track.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[#F5B400]">
                                <Music className="w-5 h-5" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p
                              className={`text-xs sm:text-sm font-semibold truncate ${
                                active ? 'text-[#F5B400]' : 'text-white'
                              }`}
                            >
                              {track.title}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {track.artist} · {track.durationLabel}
                            </p>
                          </div>
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handlePlayLarkTrack(track, true, 'audio')}
                            className="p-2 rounded-lg bg-[#22252F] hover:bg-[#2E3240] text-white"
                            title="Stream Audio"
                          >
                            <Headphones className="w-4 h-4 text-[#F5B400]" />
                          </button>
                          {(track.audioUrl || track.youtubeId) && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleResolveUrl(
                                  track.audioUrl || `https://www.youtube.com/watch?v=${track.youtubeId}`
                                )
                              }
                              className="p-2 rounded-lg bg-[#22252F] hover:bg-[#F5B400] hover:text-[#0E0F12] text-slate-200 transition-colors"
                              title="Download MP3 / Formats"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 1D: MORE PLATFORMS SUB-TAB */}
            {downloadSubTab === 'more' && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-base font-bold text-white">
                    Supported Social &amp; Direct Download Sources
                  </h2>
                  <p className="text-xs text-slate-400">
                    Select any platform to prefill the URL resolver or search public clips &amp; files.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {MORE_PLATFORMS.map((plat) => (
                    <div
                      key={plat.id}
                      className={`rounded-2xl bg-[#16181E] border ${plat.accent} p-4 flex items-center justify-between gap-3`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Download className="w-4 h-4 text-[#F5B400] shrink-0" />
                          <h3 className="text-sm font-bold text-white truncate">{plat.name}</h3>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">{plat.subtitle}</p>
                        <button
                          type="button"
                          onClick={() => {
                            setCopiedLinkDraft(plat.sampleUrl);
                            setStatusMsg({
                              type: 'ok',
                              text: `Paste your ${plat.name} link in the "Link you copied" bar above and tap Resolve & Download.`,
                            });
                          }}
                          className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#F5B400] text-[#0E0F12] text-xs font-bold"
                        >
                          <span>Use {plat.name} Link</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* ==================== PLAY TAB (BACKGROUND AUDIO & VIDEO PLAYER) ==================== */}
        {mainTab === 'play' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Lark Background Audio + Video + Picture-in-Picture Stage */}
            <div className="lg:col-span-6 rounded-2xl bg-gradient-to-b from-[#1A2B36] via-[#12161E] to-[#0E0F12] border border-white/10 p-5 sm:p-6 flex flex-col justify-between space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Disc3 className={`w-4 h-4 text-[#F5B400] ${isPlaying ? 'animate-spin' : ''}`} />
                  <span className="text-[11px] font-bold tracking-wide text-slate-200">
                    {playerMediaMode === 'video' ? 'BACKGROUND VIDEO · PIP READY' : 'BACKGROUND AUDIO · LOCKSCREEN LIVE'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex rounded-lg bg-[#0E0F12] border border-white/10 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPlayerMediaMode('audio')}
                      className={`px-2 py-1 rounded-md font-semibold flex items-center gap-1 ${
                        playerMediaMode === 'audio' ? 'bg-[#F5B400] text-[#0E0F12]' : 'text-slate-300'
                      }`}
                    >
                      <Headphones className="w-3 h-3" />
                      <span>Audio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlayerMediaMode('video')}
                      className={`px-2 py-1 rounded-md font-semibold flex items-center gap-1 ${
                        playerMediaMode === 'video' ? 'bg-[#F5B400] text-[#0E0F12]' : 'text-slate-300'
                      }`}
                    >
                      <Film className="w-3 h-3" />
                      <span>Video</span>
                    </button>
                  </div>
                  {playerMediaMode === 'video' && currentTrack?.videoUrl && (
                    <button
                      type="button"
                      onClick={() => void handleTogglePiP()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white"
                      title="Pop out floating video (Picture-in-Picture)"
                    >
                      <PictureInPicture2 className="w-3.5 h-3.5 text-[#F5B400]" />
                      <span>PiP</span>
                    </button>
                  )}
                  {currentTrack && (
                    <button
                      type="button"
                      onClick={() => toggleBookmark(currentTrack)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                        isBookmarked
                          ? 'border-[#F5B400] text-[#F5B400] bg-[#F5B400]/10'
                          : 'border-white/15 text-slate-300'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>{isBookmarked ? 'Saved' : 'Save'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Cover Art OR Interactive Video Stage */}
              <div className="flex flex-col items-center text-center space-y-4 py-1">
                {playerMediaMode === 'video' && (currentTrack?.videoUrl || currentTrack?.youtubeId) ? (
                  <div className="w-full aspect-video rounded-2xl overflow-hidden bg-black border border-white/15 shadow-2xl relative">
                    {currentTrack.videoUrl ? (
                      <video
                        ref={htmlVideoRef}
                        playsInline
                        crossOrigin="anonymous"
                        controls
                        onEnded={() => {
                          if (repeatMode === 'one' && htmlVideoRef.current) {
                            htmlVideoRef.current.currentTime = 0;
                            void htmlVideoRef.current.play().catch(() => {});
                          } else {
                            handleNextTrack();
                          }
                        }}
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : ytIframeSrc ? (
                      <iframe
                        ref={ytAudioIframeRef}
                        title={currentTrack.title}
                        src={ytIframeSrc}
                        allow="autoplay; encrypted-media; picture-in-picture"
                        allowFullScreen
                        className="w-full h-full border-0"
                      />
                    ) : null}
                  </div>
                ) : (
                  <div className="w-48 h-48 sm:w-56 sm:h-56 rounded-2xl overflow-hidden bg-[#1B1E26] border border-white/15 shadow-2xl relative flex items-center justify-center">
                    {currentTrack?.thumbnailUrl ? (
                      <img
                        src={currentTrack.thumbnailUrl}
                        alt={currentTrack.title}
                        draggable={false}
                        onContextMenu={(e) => e.preventDefault()}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover pointer-events-none"
                      />
                    ) : (
                      <Headphones className="w-16 h-16 text-[#F5B400]" />
                    )}
                    <div className="absolute bottom-2.5 inset-x-0 flex items-end justify-center gap-1 h-6 pointer-events-none">
                      {[12, 20, 15, 22, 14].map((h, i) => (
                        <span
                          key={i}
                          className={`w-1.5 rounded-full bg-[#F5B400] transition-all ${
                            isPlaying ? 'animate-pulse' : 'opacity-40'
                          }`}
                          style={{ height: isPlaying ? `${h}px` : '6px' }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                <div className="max-w-md">
                  <h2 className="text-lg sm:text-xl font-bold text-white line-clamp-1">
                    {currentTrack ? currentTrack.title : 'Choose a Song or Video to Stream'}
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-slate-300 truncate">
                    {currentTrack
                      ? `${currentTrack.artist} · ${currentTrack.sourceLabel}`
                      : 'Search online songs or import local MP3/MP4 files'}
                  </p>
                </div>
              </div>

              {/* Scrubber */}
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={Math.max(10, Math.round(durationSec))}
                  value={Math.min(Math.round(elapsedSec), Math.round(durationSec))}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Audio seek position"
                  className="w-full accent-[#F5B400]"
                />
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                  <span>{formatClock(elapsedSec)}</span>
                  <span>{formatClock(durationSec)}</span>
                </div>
              </div>

              {/* Main Transport Controls */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShuffleOn((s) => !s)}
                  className={`p-2.5 rounded-full ${
                    shuffleOn ? 'text-[#F5B400]' : 'text-slate-400 hover:text-white'
                  }`}
                  title="Shuffle"
                >
                  <Shuffle className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handlePrevTrack}
                  className="p-3 rounded-full text-white hover:bg-white/10"
                  title="Previous track"
                >
                  <SkipBack className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!currentTrack && queue[0]) setCurrentTrack(queue[0]);
                    setIsPlaying((p) => !p);
                  }}
                  className="w-14 h-14 rounded-full bg-[#F5B400] hover:bg-[#ffc41a] text-[#0E0F12] flex items-center justify-center shadow-lg"
                  title={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleNextTrack}
                  className="p-3 rounded-full text-white hover:bg-white/10"
                  title="Next track"
                >
                  <SkipForward className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'))
                  }
                  className={`p-2.5 rounded-full relative ${
                    repeatMode !== 'off' ? 'text-[#F5B400]' : 'text-slate-400 hover:text-white'
                  }`}
                  title={`Repeat: ${repeatMode}`}
                >
                  <Repeat className="w-4 h-4" />
                  {repeatMode === 'one' && (
                    <span className="absolute -top-0.5 -right-0.5 text-[9px] font-bold">1</span>
                  )}
                </button>
              </div>

              {/* Speed, Sleep Timer & Equalizer Strip */}
              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400">Speed:</span>
                  {[0.75, 1.0, 1.25, 1.5].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setPlaybackSpeed(spd)}
                      className={`px-2 py-1 rounded-md font-mono text-[11px] ${
                        playbackSpeed === spd
                          ? 'bg-[#F5B400] text-[#0E0F12] font-bold'
                          : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSleepMinutes((m) => (m === 0 ? 15 : m === 15 ? 30 : m === 30 ? 60 : 0))
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                      sleepMinutes > 0
                        ? 'bg-[#F5B400]/20 text-[#F5B400]'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      {sleepMinutes > 0 ? formatClock(sleepRemainingSec) : 'Sleep Timer'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEqOpen((o) => !o)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                      eqOpen ? 'bg-[#F5B400] text-[#0E0F12]' : 'bg-white/10 text-slate-200'
                    }`}
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>Lark EQ</span>
                  </button>
                </div>
              </div>

              {eqOpen && (
                <div className="p-3.5 rounded-xl bg-[#0E0F12]/90 border border-white/10 space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(EQ_PRESETS) as EqPresetId[]).map((pid) => (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => {
                          setEqPreset(pid);
                          setEqGains([...EQ_PRESETS[pid].gains]);
                        }}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                          eqPreset === pid
                            ? 'bg-[#F5B400] text-[#0E0F12]'
                            : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        {EQ_PRESETS[pid].label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-5 gap-2 text-center">
                    {EQ_BAND_LABELS.map((lbl, idx) => (
                      <div key={lbl} className="space-y-1">
                        <input
                          type="range"
                          min={-10}
                          max={10}
                          value={eqGains[idx]}
                          onChange={(e) => {
                            const next = [...eqGains] as [number, number, number, number, number];
                            next[idx] = Number(e.target.value);
                            setEqGains(next);
                          }}
                          className="w-full accent-[#F5B400]"
                        />
                        <p className="text-[10px] font-mono text-slate-400">
                          {lbl} ({eqGains[idx] > 0 ? `+${eqGains[idx]}` : eqGains[idx]})
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right: Queue, Offline Bookmarks, Device Import & Downloads */}
            <div className="lg:col-span-6 space-y-4">
              {/* Local Device Import + Quick Actions */}
              <div className="rounded-2xl bg-[#16181E] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white">Local Songs &amp; Downloads</h3>
                  <p className="text-xs text-slate-400">
                    Open phone/PC MP3, WAV, M4A, or MP4 files to play audio-only with 5-band EQ.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5B400] hover:bg-[#ffc41a] text-[#0E0F12] text-xs font-bold cursor-pointer">
                  <FolderOpen className="w-4 h-4" />
                  <span>Open Device Audio</span>
                  <input
                    type="file"
                    accept="audio/*,video/*"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      handleImportLocalMedia(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {/* Active Queue & Saved Songs */}
              <div className="rounded-2xl bg-[#16181E] border border-white/10 overflow-hidden">
                <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                    <ListMusic className="w-4 h-4 text-[#F5B400]" />
                    <span>Up Next &amp; Saved Tracks ({localFiles.length + queue.length})</span>
                  </span>
                </div>
                <div className="max-h-[260px] overflow-y-auto divide-y divide-white/5">
                  {[...localFiles, ...queue].map((t) => {
                    const active = currentTrack?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handlePlayLarkTrack(t, false)}
                        className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] ${
                          active ? 'bg-[#F5B400]/10' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <p
                            className={`text-xs font-semibold truncate ${
                              active ? 'text-[#F5B400]' : 'text-white'
                            }`}
                          >
                            {t.title}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {t.artist} · {t.sourceLabel}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0">
                          {active && isPlaying ? 'Playing' : t.durationLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Downloads History */}
              <div className="rounded-2xl bg-[#16181E] border border-white/10 overflow-hidden">
                <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                    <Download className="w-4 h-4 text-[#F5B400]" />
                    <span>M2Mtube Downloads ({downloadsHistory.length})</span>
                  </span>
                </div>
                {downloadsHistory.length === 0 ? (
                  <p className="p-4 text-xs text-slate-400">
                    Resolved Music, Video, APK, and PDF downloads will appear here for quick re-download.
                  </p>
                ) : (
                  <div className="max-h-[200px] overflow-y-auto divide-y divide-white/5">
                    {downloadsHistory.map((dl) => (
                      <div
                        key={dl.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-white truncate">{dl.title}</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {dl.subtitle} · {dl.quality}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void exportSavedFileToPhoneManager(dl)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F5B400] hover:bg-[#ffc41a] text-xs font-bold text-[#0E0F12]"
                            title="Save / Export directly to Phone File Manager or Files"
                          >
                            <FolderDown className="w-3.5 h-3.5" />
                            <span>File Manager</span>
                          </button>
                          <a
                            href={dl.downloadProxyUrl}
                            download={dl.fileName}
                            className="px-2.5 py-1.5 rounded-lg bg-[#22252F] hover:bg-[#2E3240] text-xs font-semibold text-slate-200"
                          >
                            Save
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== SETTINGS TAB ==================== */}
        {mainTab === 'settings' && (
          <div className="max-w-2xl mx-auto space-y-4">
            <div className="rounded-2xl bg-[#16181E] border border-white/10 p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[#F5B400]" />
                <div>
                  <h2 className="text-base font-bold text-white">M2Mtube &amp; Lark Player Settings</h2>
                  <p className="text-xs text-slate-400">
                    Preferences save automatically on your device.
                  </p>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 py-2 border-t border-white/10 cursor-pointer">
                <div>
                  <p className="text-xs sm:text-sm font-semibold text-white">
                    Audio-Only Online Song Streaming
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Stream music online in Lark Player without rendering video frames.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.audioOnlyDefault}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, audioOnlyDefault: e.target.checked }))
                  }
                  className="accent-[#F5B400] w-4 h-4"
                />
              </label>

              <div className="flex items-center justify-between gap-3 py-2 border-t border-white/10">
                <div>
                  <p className="text-xs sm:text-sm font-semibold text-white">
                    Default Lark Equalizer Profile
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Applied when playing local audio &amp; direct audio streams.
                  </p>
                </div>
                <select
                  value={settings.defaultEq}
                  onChange={(e) => {
                    const nextPreset = e.target.value as EqPresetId;
                    setSettings((s) => ({ ...s, defaultEq: nextPreset }));
                    setEqPreset(nextPreset);
                    setEqGains([...EQ_PRESETS[nextPreset].gains]);
                  }}
                  className="px-3 py-2 rounded-lg bg-[#0E0F12] border border-white/15 text-xs font-semibold text-white"
                >
                  {(Object.keys(EQ_PRESETS) as EqPresetId[]).map((pid) => (
                    <option key={pid} value={pid}>
                      {EQ_PRESETS[pid].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 border-t border-white/10 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRecentSearches([]);
                    setStatusMsg({ type: 'ok', text: 'Cleared recent M2Mtube search history.' });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#22252F] hover:bg-[#2D313F] text-xs font-semibold text-slate-200"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Search History</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDownloadsHistory([]);
                    setStatusMsg({ type: 'ok', text: 'Cleared download history list.' });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#22252F] hover:bg-red-950/60 text-xs font-semibold text-red-300"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Download List</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* PERSISTENT MINI-PLAYER BAR (Shown when browsing Download/Settings while music active) */}
      {currentTrack && mainTab !== 'play' && (
        <div className="px-3 sm:px-5 py-2 bg-[#181B22] border-t border-white/10 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMainTab('play')}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
          >
            <div className="w-10 h-10 rounded-lg overflow-hidden bg-black/60 shrink-0 flex items-center justify-center">
              {currentTrack.thumbnailUrl ? (
                <img
                  src={currentTrack.thumbnailUrl}
                  alt={currentTrack.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Volume2 className="w-4 h-4 text-[#F5B400]" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">{currentTrack.title}</p>
              <p className="text-[11px] text-[#F5B400] truncate">
                {isPlaying ? 'Playing audio only · Tap for Lark Player' : 'Paused · Tap to open'}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="w-9 h-9 rounded-full bg-[#F5B400] text-[#0E0F12] flex items-center justify-center"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={handleNextTrack}
              className="w-9 h-9 rounded-full bg-white/10 text-white flex items-center justify-center"
              aria-label="Next track"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* MOBILE BOTTOM NAVIGATION (Download · Play · Settings, compact <= 56px) */}
      <div className="md:hidden h-14 bg-[#13151B] border-t border-white/10 grid grid-cols-3 shrink-0">
        {(
          [
            { id: 'download', label: 'Download', icon: Search },
            { id: 'play', label: 'Play', icon: Headphones },
            { id: 'settings', label: 'Settings', icon: Settings },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = mainTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setMainTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                active ? 'text-[#F5B400]' : 'text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* MORE FORMATS RESOLVER SHEET (Music M4A/MP3 Bitrates + Video 144p–4K + Auto File Explorer Export) */}
      {resolvedModal && (() => {
        const selectedFmt =
          resolvedModal.formats.find((f) => f.id === selectedFormatId) || resolvedModal.formats[0];

        return (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setResolvedModal(null)}
          >
            <div
              className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#18191D] border border-white/10 flex flex-col max-h-[90dvh] overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Sheet Header matching Snaptube / Lark "<- More formats" */}
              <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setResolvedModal(null)}
                    className="p-1.5 rounded-lg text-slate-200 hover:bg-white/10"
                    aria-label="Back"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-white leading-tight">More formats</h3>
                    <p className="text-[11px] text-slate-400 truncate">
                      {resolvedModal.title} · Auto-exports to File Manager
                    </p>
                  </div>
                </div>
                {resolvedModal.thumbnailUrl && (
                  <img
                    src={resolvedModal.thumbnailUrl}
                    alt={resolvedModal.title}
                    draggable={false}
                    onContextMenu={(e) => e.preventDefault()}
                    referrerPolicy="no-referrer"
                    className="w-11 h-8 rounded object-cover shrink-0 bg-black"
                  />
                )}
              </div>

              {/* Scrollable Music / Video / Others Sections */}
              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-5">
                {(['music', 'video', 'other'] as const).map((cat) => {
                  const items = resolvedModal.formats.filter((f) => f.category === cat);
                  if (items.length === 0) return null;
                  const heading =
                    cat === 'music' ? 'Music' : cat === 'video' ? 'Video' : 'Others (Files / Web)';
                  const CatIcon = cat === 'music' ? Music : cat === 'video' ? Film : FileArchive;

                  return (
                    <div key={cat} className="space-y-1.5">
                      <p className="text-xs font-semibold text-slate-400 px-1 pb-1">{heading}</p>
                      <div className="space-y-1">
                        {items.map((fmt) => {
                          const isSelected = selectedFmt?.id === fmt.id;
                          return (
                            <button
                              key={fmt.id}
                              type="button"
                              onClick={() => setSelectedFormatId(fmt.id)}
                              className={`w-full px-2.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors ${
                                isSelected ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'
                              }`}
                            >
                              <div className="flex items-start gap-3 min-w-0 flex-1">
                                <span className="w-8 h-8 rounded-lg bg-[#24262D] text-slate-300 flex items-center justify-center shrink-0 mt-0.5">
                                  <CatIcon className="w-4 h-4" />
                                </span>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-sm font-semibold text-white">
                                      {fmt.label}
                                    </span>
                                    {fmt.badge && (
                                      <span className="px-1.5 py-0.5 rounded bg-white/15 text-[10px] font-bold text-slate-200 leading-none">
                                        {fmt.badge}
                                      </span>
                                    )}
                                  </div>
                                  {fmt.subtitle && (
                                    <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                                      {fmt.subtitle}
                                    </p>
                                  )}
                                  {!fmt.downloadProxyUrl && (
                                    <p className="text-[10px] text-amber-400 mt-0.5">
                                      Background Stream Mode (Use Music Search for MP3 File Download)
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-3 shrink-0">
                                <span className="text-xs font-medium text-slate-300 tabular-nums">
                                  {fmt.sizeText}
                                </span>
                                <span
                                  className={`w-5 h-5 rounded-full flex items-center justify-center border-2 transition-colors ${
                                    isSelected
                                      ? 'bg-[#F5B400] border-[#F5B400] text-[#0E0F12]'
                                      : 'border-slate-500 bg-transparent'
                                  }`}
                                >
                                  {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                <p className="text-[11px] text-slate-400 bg-[#111216] rounded-xl p-3 border border-white/10">
                  {resolvedModal.note}
                </p>
              </div>

              {/* Sticky Bottom Yellow Download CTA + Quick Play Trigger */}
              <div className="px-4 py-3.5 bg-[#18191D] border-t border-white/10 space-y-2.5 shrink-0">
                <button
                  type="button"
                  disabled={!selectedFmt || isExportingDownload}
                  onClick={() => selectedFmt && void triggerDownloadFormat(resolvedModal, selectedFmt)}
                  className="w-full py-3.5 rounded-full bg-[#F5B400] hover:bg-[#ffc41a] disabled:opacity-60 text-[#0E0F12] font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-colors"
                >
                  {isExportingDownload ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {selectedFmt?.downloadProxyUrl
                      ? `Download (${selectedFmt.quality}) -> File Manager`
                      : 'Stream in Background Player'}
                  </span>
                </button>

                <div className="flex items-center justify-between gap-2 text-xs px-1">
                  <button
                    type="button"
                    onClick={() => {
                      handlePlayLarkTrack(
                        {
                          id: `res_${Date.now()}`,
                          title: resolvedModal.title,
                          artist: resolvedModal.artistOrChannel,
                          durationLabel: resolvedModal.durationText || '03:30',
                          thumbnailUrl: resolvedModal.thumbnailUrl,
                          youtubeId: resolvedModal.youtubeId,
                          audioUrl: resolvedModal.playableAudioUrl,
                          videoUrl: resolvedModal.playableVideoUrl,
                          sourceLabel: `${resolvedModal.platformLabel} Stream`,
                        },
                        true,
                        selectedFmt?.category === 'video' ? 'video' : 'audio'
                      );
                      setResolvedModal(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-slate-300 hover:text-[#F5B400] font-semibold"
                  >
                    <Headphones className="w-3.5 h-3.5 text-[#F5B400]" />
                    <span>Play in Background</span>
                  </button>

                  <a
                    href={resolvedModal.finalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-slate-400 hover:text-white"
                  >
                    <span>Source</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
