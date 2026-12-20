import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Loader2,
  Play,
  Search,
  Sparkles,
  Youtube,
} from 'lucide-react';

interface YouTubeFeedVideo {
  videoId: string;
  title: string;
  channelName: string;
  durationText?: string;
  viewCountText?: string;
  publishedTimeText?: string;
  thumbnailUrl: string;
  canonicalUrl: string;
}

interface YouTubeCategory {
  id: string;
  label: string;
  query: string;
}

interface BrowserYouTubeViewProps {
  initialUrl: string;
  isLight: boolean;
  onSelectVideoUrl: (canonicalUrl: string, title: string) => void;
  onOpenAiSummary: (videoUrl: string, title: string) => void;
  onSwitchToRawProxy: () => void;
}

function parseYouTubeUrlState(rawUrl: string): {
  videoId: string | null;
  searchQuery: string;
} {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const vid = parsed.pathname.split('/').filter(Boolean)[0] || '';
      if (/^[a-zA-Z0-9_-]{11}$/.test(vid)) {
        return { videoId: vid, searchQuery: '' };
      }
    }
    const q = parsed.searchParams.get('search_query') || '';
    const v =
      parsed.searchParams.get('v') ||
      parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/)?.[1] ||
      '';
    return {
      videoId: /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : null,
      searchQuery: q.trim(),
    };
  } catch {
    return { videoId: null, searchQuery: '' };
  }
}

export function isYouTubeHostUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    return (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtu.be' ||
      host === 'youtube-nocookie.com'
    );
  } catch {
    return false;
  }
}

export function BrowserYouTubeView({
  initialUrl,
  isLight,
  onSelectVideoUrl,
  onOpenAiSummary,
  onSwitchToRawProxy,
}: BrowserYouTubeViewProps) {
  const initialState = parseYouTubeUrlState(initialUrl);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(initialState.videoId);
  const [activeVideoMeta, setActiveVideoMeta] = useState<YouTubeFeedVideo | null>(null);
  const [searchInput, setSearchInput] = useState(initialState.searchQuery);
  const [activeCategory, setActiveCategory] = useState<string>('home');
  const [categories, setCategories] = useState<YouTubeCategory[]>([
    { id: 'home', label: 'Home', query: '' },
    { id: 'music', label: 'Music', query: '' },
    { id: 'tech', label: 'Tech & AI', query: '' },
    { id: 'education', label: 'Education', query: '' },
    { id: 'movies', label: 'Movies & Trailers', query: '' },
    { id: 'gaming', label: 'Gaming', query: '' },
    { id: 'news', label: 'News & Podcasts', query: '' },
    { id: 'science', label: 'Science & Space', query: '' },
  ]);
  const [videos, setVideos] = useState<YouTubeFeedVideo[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Sync URL prop changes (e.g., back/forward or omnibox navigation)
  useEffect(() => {
    const next = parseYouTubeUrlState(initialUrl);
    if (next.videoId) {
      setActiveVideoId(next.videoId);
    } else if (next.searchQuery) {
      setActiveVideoId(null);
      setSearchInput(next.searchQuery);
    } else {
      setActiveVideoId(null);
    }
  }, [initialUrl]);

  const loadHomeFeed = useCallback(async (categoryId: string) => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/youtube/home?category=${encodeURIComponent(categoryId)}`);
      const data = (await resp.json()) as {
        categories?: YouTubeCategory[];
        videos?: YouTubeFeedVideo[];
        error?: string;
      };
      if (!resp.ok) throw new Error(data.error || 'Could not load YouTube feed.');
      if (Array.isArray(data.categories) && data.categories.length > 0) {
        setCategories(data.categories);
      }
      setVideos(Array.isArray(data.videos) ? data.videos : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load YouTube feed.');
    } finally {
      setLoading(false);
    }
  }, []);

  const runYouTubeSearch = useCallback(async (query: string) => {
    const clean = query.trim();
    if (!clean) {
      void loadHomeFeed('home');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/youtube/search?q=${encodeURIComponent(clean)}`);
      const data = (await resp.json()) as { videos?: YouTubeFeedVideo[]; error?: string };
      if (!resp.ok) throw new Error(data.error || 'YouTube search failed.');
      setVideos(Array.isArray(data.videos) ? data.videos : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to search YouTube right now.');
    } finally {
      setLoading(false);
    }
  }, [loadHomeFeed]);

  // Initial load
  useEffect(() => {
    if (initialState.searchQuery) {
      void runYouTubeSearch(initialState.searchQuery);
    } else {
      void loadHomeFeed('home');
    }
  }, []);

  // Fetch metadata when opening direct video ID without feed card
  useEffect(() => {
    if (!activeVideoId) {
      setActiveVideoMeta(null);
      return;
    }
    const found = videos.find((v) => v.videoId === activeVideoId);
    if (found) {
      setActiveVideoMeta(found);
      return;
    }
    fetch(`/api/youtube/metadata?videoId=${encodeURIComponent(activeVideoId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { title?: string; authorName?: string; thumbnailUrl?: string } | null) => {
        if (data?.title) {
          setActiveVideoMeta({
            videoId: activeVideoId,
            title: data.title,
            channelName: data.authorName || 'YouTube',
            thumbnailUrl: data.thumbnailUrl || `https://i.ytimg.com/vi/${activeVideoId}/hqdefault.jpg`,
            canonicalUrl: `https://www.youtube.com/watch?v=${activeVideoId}`,
          });
        }
      })
      .catch(() => {});
  }, [activeVideoId, videos]);

  const handlePlayVideo = (video: YouTubeFeedVideo) => {
    setActiveVideoId(video.videoId);
    setActiveVideoMeta(video);
    onSelectVideoUrl(video.canonicalUrl, video.title);
  };

  const bgCls = isLight ? 'bg-[#F8F9FA] text-slate-900' : 'bg-[#0F0F0F] text-white';
  const cardCls = isLight
    ? 'bg-white border-slate-200 hover:bg-slate-50'
    : 'bg-[#181818] border-white/10 hover:bg-[#222222]';
  const mutedCls = isLight ? 'text-slate-600' : 'text-zinc-400';

  return (
    <div className={`h-full flex flex-col overflow-hidden ${bgCls}`}>
      {/* YouTube Top Search Bar */}
      <div
        className={`px-4 py-2.5 border-b flex flex-wrap items-center gap-3 shrink-0 ${
          isLight ? 'bg-white border-slate-200' : 'bg-[#0F0F0F] border-white/10'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            setActiveVideoId(null);
            setSearchInput('');
            setActiveCategory('home');
            void loadHomeFeed('home');
          }}
          className="inline-flex items-center gap-1.5 font-display font-extrabold text-sm whitespace-nowrap shrink-0"
        >
          <Youtube className="w-5 h-5 text-red-500" />
          <span>YouTube</span>
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setActiveVideoId(null);
            void runYouTubeSearch(searchInput);
          }}
          className="flex-1 min-w-[200px] max-w-xl flex items-center"
        >
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search YouTube videos, music, tutorials..."
            className={`flex-1 min-w-0 px-3.5 py-1.5 rounded-l-full border text-xs focus:outline-none ${
              isLight
                ? 'bg-slate-50 border-slate-300 text-slate-900 focus:border-blue-500'
                : 'bg-[#121212] border-zinc-700 text-white focus:border-blue-500'
            }`}
          />
          <button
            type="submit"
            className={`px-4 py-1.5 rounded-r-full border border-l-0 flex items-center justify-center ${
              isLight
                ? 'bg-slate-100 border-slate-300 hover:bg-slate-200'
                : 'bg-[#222222] border-zinc-700 hover:bg-[#303030]'
            }`}
            aria-label="Search YouTube"
          >
            <Search className="w-4 h-4" />
          </button>
        </form>

        <div className="flex items-center gap-1.5 ml-auto shrink-0">
          <button
            type="button"
            onClick={onSwitchToRawProxy}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap ${
              isLight ? 'border-slate-300 hover:bg-slate-100' : 'border-white/15 hover:bg-white/10'
            }`}
          >
            Raw Proxy
          </button>
          <a
            href={activeVideoId ? `https://www.youtube.com/watch?v=${activeVideoId}` : initialUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold whitespace-nowrap"
          >
            <ExternalLink className="w-3 h-3" />
            <span>Open on YouTube</span>
          </a>
        </div>
      </div>

      {/* Category Chips */}
      {!activeVideoId && (
        <div
          className={`px-4 py-2 border-b flex items-center gap-2 overflow-x-auto shrink-0 ${
            isLight ? 'bg-white border-slate-200' : 'bg-[#0F0F0F] border-white/10'
          }`}
        >
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setActiveCategory(cat.id);
                setSearchInput('');
                void loadHomeFeed(cat.id);
              }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeCategory === cat.id
                  ? isLight
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-black'
                  : isLight
                    ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    : 'bg-[#272727] text-zinc-200 hover:bg-[#3A3A3A]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      )}

      {/* Main Content: Video Player + Sidebar OR Video Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
        {activeVideoId ? (
          <div className="max-w-7xl mx-auto grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 space-y-3">
              <button
                type="button"
                onClick={() => setActiveVideoId(null)}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ${mutedCls}`}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Feed</span>
              </button>
              <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-white/10">
                <iframe
                  key={activeVideoId}
                  src={`https://www.youtube.com/embed/${activeVideoId}?autoplay=1&rel=0&playsinline=1`}
                  title={activeVideoMeta?.title || 'YouTube Video Player'}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
              <div className="flex flex-wrap items-start justify-between gap-3 pt-1">
                <div className="space-y-1 min-w-0">
                  <h1 className="text-base sm:text-lg font-bold leading-snug">
                    {activeVideoMeta?.title || 'YouTube Video'}
                  </h1>
                  <p className={`text-xs ${mutedCls}`}>
                    {activeVideoMeta?.channelName || 'YouTube'}
                    {activeVideoMeta?.viewCountText ? ` · ${activeVideoMeta.viewCountText} views` : ''}
                    {activeVideoMeta?.publishedTimeText ? ` · ${activeVideoMeta.publishedTimeText}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onOpenAiSummary(
                      `https://www.youtube.com/watch?v=${activeVideoId}`,
                      activeVideoMeta?.title || 'YouTube Video'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-[#8055F7] to-[#2563EB] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Summary</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-4 space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Up Next / Related
              </h2>
              {videos
                .filter((v) => v.videoId !== activeVideoId)
                .slice(0, 10)
                .map((vid) => (
                  <button
                    key={vid.videoId}
                    type="button"
                    onClick={() => handlePlayVideo(vid)}
                    className={`w-full p-2 rounded-xl border flex gap-2.5 text-left transition-colors ${cardCls}`}
                  >
                    <div className="relative w-32 aspect-video rounded-lg overflow-hidden bg-black shrink-0">
                      <img
                        src={vid.thumbnailUrl}
                        alt={vid.title}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                      {vid.durationText && (
                        <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono tabular-nums">
                          {vid.durationText}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold line-clamp-2 leading-snug">{vid.title}</p>
                      <p className={`text-[11px] truncate ${mutedCls}`}>{vid.channelName}</p>
                      <p className={`text-[10px] ${mutedCls}`}>
                        {vid.viewCountText || ''} {vid.publishedTimeText ? `· ${vid.publishedTimeText}` : ''}
                      </p>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        ) : loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2 text-xs text-zinc-400">
            <Loader2 className="w-6 h-6 animate-spin text-red-500" />
            <span>Loading live YouTube videos...</span>
          </div>
        ) : error ? (
          <div className="max-w-md mx-auto py-16 text-center space-y-3 text-xs">
            <p className="text-rose-400 font-semibold">{error}</p>
            <button
              type="button"
              onClick={() => void loadHomeFeed(activeCategory)}
              className="px-4 py-2 rounded-lg bg-red-600 text-white font-semibold"
            >
              Retry Feed
            </button>
          </div>
        ) : (
          <div className="max-w-7xl mx-auto grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {videos.map((vid) => (
              <button
                key={vid.videoId}
                type="button"
                onClick={() => handlePlayVideo(vid)}
                className={`group rounded-xl border overflow-hidden text-left flex flex-col transition-colors ${cardCls}`}
              >
                <div className="relative aspect-video w-full bg-black overflow-hidden">
                  <img
                    src={vid.thumbnailUrl}
                    alt={vid.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    loading="lazy"
                  />
                  <span className="opacity-0 group-hover:opacity-100 absolute inset-0 bg-black/30 flex items-center justify-center transition-opacity">
                    <span className="w-11 h-11 rounded-full bg-red-600 text-white flex items-center justify-center shadow-lg">
                      <Play className="w-5 h-5 fill-white ml-0.5" />
                    </span>
                  </span>
                  {vid.durationText && (
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/85 text-white text-[10px] font-mono tabular-nums">
                      {vid.durationText}
                    </span>
                  )}
                </div>
                <div className="p-3 space-y-1 flex-1">
                  <h3 className="text-xs sm:text-[13px] font-bold line-clamp-2 leading-snug">
                    {vid.title}
                  </h3>
                  <p className={`text-[11px] truncate ${mutedCls}`}>{vid.channelName}</p>
                  <p className={`text-[11px] ${mutedCls}`}>
                    {vid.viewCountText ? `${vid.viewCountText} views` : ''}
                    {vid.publishedTimeText ? ` · ${vid.publishedTimeText}` : ''}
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
