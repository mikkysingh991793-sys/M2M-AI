import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  FolderOpen,
  ListVideo,
  Maximize,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { buildYouTubeEmbedUrl, parseYouTubeInput } from '../../shared/youtubeUtils';

export interface IntegratedMediaItem {
  id: string;
  title: string;
  sourceUrl: string;
  playableUrl: string;
  kind: 'html_video' | 'html_audio' | 'embed';
  platformLabel: string;
  addedAt: number;
}

interface IntegratedVideoPlayerProps {
  activeItem: IntegratedMediaItem | null;
  queue: IntegratedMediaItem[];
  onSelectItem: (item: IntegratedMediaItem) => void;
  onAddUrl: (rawUrl: string) => void;
  onAddLocalFiles: (files: FileList) => void;
  onRemoveItem: (id: string) => void;
  onClearQueue: () => void;
}

function formatMediaTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function IntegratedVideoPlayer({
  activeItem,
  queue,
  onSelectItem,
  onAddUrl,
  onAddLocalFiles,
  onRemoveItem,
  onClearQueue,
}: IntegratedVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);

  const [urlInput, setUrlInput] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isLooping, setIsLooping] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [privacyYouTubeEmbed, setPrivacyYouTubeEmbed] = useState(false);
  const [embedReloadNonce, setEmbedReloadNonce] = useState(0);

  const parsedYouTubeSource = useMemo(() => {
    if (!activeItem || activeItem.kind !== 'embed') return null;
    const fromSource = parseYouTubeInput(activeItem.sourceUrl);
    if (fromSource.videoId || fromSource.playlistId) return fromSource;
    const fromPlayable = parseYouTubeInput(activeItem.playableUrl);
    if (fromPlayable.videoId || fromPlayable.playlistId) return fromPlayable;
    return null;
  }, [activeItem]);

  const resolvedEmbedSrc = useMemo(() => {
    if (!activeItem || activeItem.kind !== 'embed') return '';
    if (parsedYouTubeSource) {
      return (
        buildYouTubeEmbedUrl(parsedYouTubeSource.videoId, {
          autoplay: true,
          startSeconds: parsedYouTubeSource.startSeconds,
          playlistId: parsedYouTubeSource.playlistId,
          privacyMode: privacyYouTubeEmbed,
        }) || activeItem.playableUrl
      );
    }
    return activeItem.playableUrl;
  }, [activeItem, parsedYouTubeSource, privacyYouTubeEmbed]);

  useEffect(() => {
    setMediaError(null);
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
  }, [activeItem?.id, activeItem?.playableUrl]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = isMuted ? 0 : volume;
    v.muted = isMuted;
    v.playbackRate = playbackRate;
    v.loop = isLooping;
  }, [volume, isMuted, playbackRate, isLooping, activeItem?.id]);

  const togglePlayPause = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => {
        setMediaError('Browser blocked playback start. Click the video controls to play.');
      });
    } else {
      v.pause();
    }
  };

  const skipBy = (deltaSeconds: number) => {
    const v = videoRef.current;
    if (!v) return;
    const maxDur = Number.isFinite(v.duration) ? v.duration : 0;
    v.currentTime = Math.max(0, Math.min(maxDur || v.currentTime + deltaSeconds, v.currentTime + deltaSeconds));
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = videoRef.current;
    const next = Number(e.target.value);
    if (!v || !Number.isFinite(next)) return;
    v.currentTime = next;
    setCurrentTime(next);
  };

  const handlePictureInPicture = async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await v.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP rejections if browser disallows it for current source
    }
  };

  const handleFullscreen = async () => {
    const el = stageContainerRef.current || videoRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denials inside constrained iframes
    }
  };

  const activeQueueIndex = activeItem ? queue.findIndex((item) => item.id === activeItem.id) : -1;
  const hasPrevInQueue = activeQueueIndex > 0;
  const hasNextInQueue = activeQueueIndex >= 0 && activeQueueIndex + 1 < queue.length;

  const handlePlayPrevInQueue = () => {
    if (hasPrevInQueue) {
      onSelectItem(queue[activeQueueIndex - 1]);
    }
  };

  const handlePlayNextInQueue = () => {
    if (hasNextInQueue) {
      onSelectItem(queue[activeQueueIndex + 1]);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    onAddUrl(urlInput.trim());
    setUrlInput('');
  };

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Player Input & Local Video Picker Bar */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center gap-2">
        <form onSubmit={handleUrlSubmit} className="flex-1 min-w-[220px] flex items-center gap-2">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste video URL (.mp4, .webm, YouTube, TikTok video, Instagram Reel, Facebook video)..."
            aria-label="Video or media URL"
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={!urlInput.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Play URL</span>
          </button>
        </form>

        <button
          type="button"
          onClick={() => localFileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span>Open Local Video</span>
        </button>
        <input
          ref={localFileInputRef}
          type="file"
          accept="video/*,audio/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onAddLocalFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />
      </div>

      {/* Main Stage + Playlist Split */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Video Stage */}
        <div className="flex-1 min-w-0 flex flex-col overflow-y-auto p-4 space-y-3">
          {activeItem ? (
            <>
              <div
                ref={stageContainerRef}
                className="relative w-full aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center"
              >
                {activeItem.kind === 'html_video' ? (
                  <video
                    ref={videoRef}
                    key={activeItem.playableUrl}
                    src={activeItem.playableUrl}
                    autoPlay
                    playsInline
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                    onLoadedMetadata={(e) => {
                      setDuration(e.currentTarget.duration || 0);
                      setMediaError(null);
                    }}
                    onEnded={() => {
                      setIsPlaying(false);
                      if (!isLooping) handlePlayNextInQueue();
                    }}
                    onError={() =>
                      setMediaError(
                        'Unable to play this video stream directly in HTML5 video (format or host restriction).'
                      )
                    }
                    className="w-full h-full object-contain bg-black"
                  />
                ) : activeItem.kind === 'html_audio' ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-4 p-6 text-slate-100">
                    <Film className="w-10 h-10 text-blue-400" />
                    <p className="text-sm font-semibold text-center max-w-md truncate">
                      {activeItem.title}
                    </p>
                    <audio
                      key={activeItem.playableUrl}
                      src={activeItem.playableUrl}
                      controls
                      autoPlay
                      onEnded={() => handlePlayNextInQueue()}
                      className="w-full max-w-md"
                    />
                  </div>
                ) : (
                  <iframe
                    key={`${resolvedEmbedSrc}-${embedReloadNonce}`}
                    src={resolvedEmbedSrc}
                    title={activeItem.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="w-full h-full border-0 bg-black"
                  />
                )}
              </div>

              {mediaError && (
                <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-3">
                  <span>{mediaError}</span>
                  {activeItem.sourceUrl.startsWith('http') && (
                    <a
                      href={activeItem.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline whitespace-nowrap shrink-0"
                    >
                      <span>Open Source</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}

              {/* Custom HTML5 Video Controls HUD */}
              {activeItem.kind === 'html_video' && (
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
                  <div className="flex items-center gap-3">
                    <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatMediaTime(currentTime)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={duration > 0 ? duration : 100}
                      step={0.1}
                      value={Math.min(currentTime, duration || 100)}
                      onChange={handleSeek}
                      aria-label="Seek video timeline"
                      className="flex-1 accent-blue-600 cursor-pointer"
                    />
                    <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatMediaTime(duration)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={togglePlayPause}
                        aria-label={isPlaying ? 'Pause video' : 'Play video'}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{isPlaying ? 'Pause' : 'Play'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => skipBy(-10)}
                        title="Rewind 10s"
                        aria-label="Rewind 10 seconds"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>10s</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => skipBy(10)}
                        title="Forward 10s"
                        aria-label="Forward 10 seconds"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>10s</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsMuted((prev) => !prev)}
                        aria-label={isMuted ? 'Unmute' : 'Mute'}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {isMuted || volume === 0 ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={isMuted ? 0 : volume}
                        onChange={(e) => {
                          const nextVol = Number(e.target.value);
                          setVolume(nextVol);
                          if (nextVol > 0 && isMuted) setIsMuted(false);
                        }}
                        aria-label="Volume"
                        className="hidden sm:block w-20 accent-blue-600 cursor-pointer"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={playbackRate}
                        onChange={(e) => setPlaybackRate(Number(e.target.value))}
                        aria-label="Playback speed"
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200"
                      >
                        {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                          <option key={r} value={r}>
                            {r}x
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => setIsLooping((prev) => !prev)}
                        aria-pressed={isLooping}
                        title="Loop video"
                        className={`p-1.5 rounded-lg border transition-colors ${
                          isLooping
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Repeat className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handlePictureInPicture()}
                        title="Picture in Picture"
                        aria-label="Picture in Picture"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <PictureInPicture2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleFullscreen()}
                        title="Fullscreen"
                        aria-label="Toggle fullscreen"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Maximize className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Active Media Summary & Queue / Embed Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {activeItem.title}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeItem.platformLabel} · Integrated Media Engine
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {queue.length > 1 && (
                    <>
                      <button
                        type="button"
                        disabled={!hasPrevInQueue}
                        onClick={handlePlayPrevInQueue}
                        title="Previous in queue"
                        aria-label="Previous in queue"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!hasNextInQueue}
                        onClick={handlePlayNextInQueue}
                        title="Next in queue"
                        aria-label="Next in queue"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {activeItem.kind === 'embed' && parsedYouTubeSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setPrivacyYouTubeEmbed((p) => !p);
                        setEmbedReloadNonce((n) => n + 1);
                      }}
                      title="Switch between Standard YouTube Embed and Privacy-Enhanced Embed"
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap ${
                        privacyYouTubeEmbed
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{privacyYouTubeEmbed ? 'Privacy Embed' : 'Standard Embed'}</span>
                    </button>
                  )}
                  {activeItem.kind === 'embed' && (
                    <button
                      type="button"
                      onClick={() => setEmbedReloadNonce((n) => n + 1)}
                      title="Reload player"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reload</span>
                    </button>
                  )}
                  {activeItem.sourceUrl.startsWith('http') && (
                    <a
                      href={activeItem.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Original</span>
                    </a>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="max-w-md w-full p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-4">
                <Film className="w-8 h-8 mx-auto text-blue-600 dark:text-blue-400" />
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Integrated Video &amp; Social Media Player
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Play local video files from your device, direct MP4/WebM streams, or paste YouTube, TikTok, Instagram Reel, Facebook Video, and Vimeo links to watch directly inside the workspace.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => localFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Open Local Video</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Up Next Playlist Sidebar */}
        <aside className="lg:w-72 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col shrink-0 max-h-60 lg:max-h-none">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <ListVideo className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Play Queue ({queue.length})</span>
            </span>
            {queue.length > 0 && (
              <button
                type="button"
                onClick={onClearQueue}
                className="text-[11px] font-medium text-slate-500 hover:text-red-600 dark:hover:text-red-400"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {queue.length === 0 ? (
              <p className="p-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Videos you open from browser tabs, social links, or local device files appear here.
              </p>
            ) : (
              queue.map((item) => {
                const isActive = activeItem?.id === item.id;
                return (
                  <div
                    key={item.id}
                    className={`group flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                      isActive
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectItem(item)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <p className="truncate">{item.title}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.platformLabel}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Remove ${item.title}`}
                      className="p-1 rounded opacity-70 hover:opacity-100 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
