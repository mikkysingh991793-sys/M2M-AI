import { useState } from 'react';
import {
  AlertCircle,
  Download,
  Film,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  createUsageLog,
  recordUserUsageIncrement,
} from '../lib/firestoreService';
import { compressImageFile } from './MultimodalControls';
import {
  renderFreeMotionVideo,
  type FreeMotionVideoPlan,
} from '../lib/freeMotionVideoRenderer';
import { MarkdownMessage } from './MarkdownMessage';

interface AiVideoGeneratorPanelProps {
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

type VideoEngineChoice = 'free_motion' | 'auto' | 'gemini_omni';

interface GeneratedVideoClip {
  id: string;
  prompt: string;
  videoDataUri: string;
  duration: string;
  aspectRatio: string;
  resolution: string;
  targetModel: string;
  fileExt: 'webm' | 'mp4';
  createdAt: number;
}

const VIDEO_STARTERS = [
  'Two superheroes climbing a rain-slicked dark glass skyscraper under a glowing full moon, camera tracking dramatically upward, lightning shimmer in clouds, cinematic 4K motion',
  'Golden hour drone flight gliding through emerald waterfalls in Iceland, rainbow mist rising in sunlight, crisp ultra-HD motion',
  'Hyper-realistic alpine peaks sunrise with drifting golden mist clouds over a crystal mountain lake',
  'Sleek cyberpunk electric sports car drifting across neon Tokyo rain reflections at night, dynamic tracking shot',
];

export function AiVideoGeneratorPanel({ onOpenAuth }: AiVideoGeneratorPanelProps) {
  const { firebaseUser, userProfile, isVerified, getIdToken } = useAuth();

  const [prompt, setPrompt] = useState(VIDEO_STARTERS[0]);
  const [duration, setDuration] = useState<'8s' | '10s' | '12s' | '15s'>('10s');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [resolution, setResolution] = useState<'720p' | '1080p'>('720p');
  const [videoEngine, setVideoEngine] = useState<VideoEngineChoice>('free_motion');
  const [refImage, setRefImage] = useState<{
    name: string;
    mimeType: string;
    dataBase64: string;
    previewUrl: string;
  } | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [renderProgress, setRenderProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [storyboardMarkdown, setStoryboardMarkdown] = useState<string | null>(null);
  const [videos, setVideos] = useState<GeneratedVideoClip[]>([]);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);

  const activeVideo =
    videos.find((v) => v.id === activeVideoId) || videos[0] || null;

  const handleLoadSpidermanFrame = async () => {
    setError(null);
    try {
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Could not load reference photo.'));
        img.src = '/assets/aistudio/marvels-spider-man-4096x1738-13276_0b24d4e3.jpeg';
      });
      const targetW = Math.min(1280, img.naturalWidth || 1280);
      const targetH = Math.round((targetW / (img.naturalWidth || 16)) * (img.naturalHeight || 9));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      setRefImage({
        name: 'spiderman-start-frame.jpg',
        mimeType: 'image/jpeg',
        dataBase64: dataUrl.split(',')[1] || '',
        previewUrl: dataUrl,
      });
      setPrompt(
        'Animate this moonlit skyscraper scene: subtle camera push-in, drifting blue night clouds, glowing moon rays, rain mist, and cinematic hero motion'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reference image.');
    }
  };

  const handleUploadFrame = async (file: File) => {
    setError(null);
    try {
      // Automatically compress and resize any huge wallpaper/camera photo so it never fails upload size limits
      const compressed = await compressImageFile(file, 'photo');
      if (!compressed.dataBase64 || !compressed.previewUrl) {
        throw new Error('Empty compressed image data.');
      }
      setRefImage({
        name: compressed.name,
        mimeType: compressed.mimeType,
        dataBase64: compressed.dataBase64,
        previewUrl: compressed.previewUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach start frame.');
    }
  };

  const runVideoRequest = async (storyboardOnly: boolean, engineOverride?: VideoEngineChoice) => {
    if (!firebaseUser || !userProfile || !isVerified) {
      onOpenAuth('login');
      return;
    }
    const trimmed = prompt.trim();
    if (!trimmed) {
      setError('Please describe the video scene you want to generate.');
      return;
    }

    const chosenEngine = engineOverride || videoEngine;
    setError(null);
    setRenderProgress(null);
    setStatusMessage(
      storyboardOnly
        ? 'Drafting shot-by-shot storyboard & script...'
        : chosenEngine === 'gemini_omni'
          ? `Requesting ${duration} (${aspectRatio} · ${resolution}) HD video with gemini-omni-1.2-flash...`
          : `Designing ${duration} (${aspectRatio} · ${resolution}) AI scenes & music track...`
    );
    setIsGenerating(true);

    try {
      const token = await getIdToken();
      const resp = await fetch('/api/ai/video', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          prompt: trimmed,
          duration,
          aspectRatio,
          resolution,
          engine: chosenEngine,
          generateStoryboardOnly: storyboardOnly,
          attachments: refImage
            ? [
                {
                  name: refImage.name,
                  kind: 'photo',
                  mimeType: refImage.mimeType,
                  dataBase64: refImage.dataBase64,
                },
              ]
            : [],
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        error?: string;
        targetModel?: string;
        engineUsed?: string;
        message?: string;
        refinedPrompt?: string;
        videoDataUri?: string;
        motionPlan?: FreeMotionVideoPlan;
        duration?: string;
        aspectRatio?: string;
        resolution?: string;
      };

      if (!resp.ok) {
        throw new Error(data.error || `Video request failed (${resp.status}).`);
      }

      if (storyboardOnly) {
        setStoryboardMarkdown(data.refinedPrompt || '');
        setStatusMessage(data.message || 'Storyboard ready.');
      } else if (data.videoDataUri) {
        const clip: GeneratedVideoClip = {
          id: `vid_${Date.now()}`,
          prompt: trimmed,
          videoDataUri: data.videoDataUri,
          duration: data.duration || duration,
          aspectRatio: data.aspectRatio || aspectRatio,
          resolution: data.resolution || resolution,
          targetModel: data.targetModel || 'gemini-omni-1.2-flash',
          fileExt: 'mp4',
          createdAt: Date.now(),
        };
        setVideos((prev) => [clip, ...prev]);
        setActiveVideoId(clip.id);
        setStatusMessage(data.message || `Generated ${clip.duration} AI video clip.`);
      } else if (data.motionPlan) {
        const secs = Math.max(8, Math.min(15, Number.parseInt(duration, 10) || 10));
        setStatusMessage(`Rendering ${secs}s AI Motion Video frames & stereo audio...`);
        setRenderProgress(0);
        const rendered = await renderFreeMotionVideo({
          plan: data.motionPlan,
          durationSeconds: secs,
          aspectRatio,
          resolution,
          refImageDataUrl: refImage?.previewUrl,
          onProgress: (pct) => setRenderProgress(pct),
        });
        const clip: GeneratedVideoClip = {
          id: `vid_${Date.now()}`,
          prompt: trimmed,
          videoDataUri: rendered.blobUrl,
          duration: data.duration || duration,
          aspectRatio: data.aspectRatio || aspectRatio,
          resolution: data.resolution || resolution,
          targetModel: data.targetModel || 'M2M Free AI Motion Studio',
          fileExt: 'webm',
          createdAt: Date.now(),
        };
        setVideos((prev) => [clip, ...prev]);
        setActiveVideoId(clip.id);
        setRenderProgress(null);
        setStatusMessage(`Ready! Generated ${clip.duration} playable AI video with ${clip.targetModel}.`);
      } else {
        throw new Error(data.message || 'No video stream returned.');
      }

      await recordUserUsageIncrement(userProfile).catch(() => {});
      await createUsageLog({
        userId: firebaseUser.uid,
        toolId: 'video',
        model: data.targetModel || 'm2m-free-motion',
        status: 'success',
        promptChars: trimmed.length,
        responseChars: (data.videoDataUri || data.refinedPrompt || 'motion_video').length,
      }).catch(() => {});
    } catch (err) {
      setStatusMessage(null);
      setRenderProgress(null);
      setError(err instanceof Error ? err.message : 'Unable to generate video.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/40 dark:bg-slate-950">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Hero Studio Banner */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-950 via-indigo-950/90 to-slate-900 text-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-sky-400" />
                <h2 className="text-sm sm:text-base font-bold">
                  AI Video Studio · Free Motion Video &amp; HD Clips (8–15s)
                </h2>
              </div>
              <p className="text-xs text-slate-300 mt-1">
                Generate free playable &amp; downloadable 8–15 second Text-to-Video &amp; Image-to-Video clips with AI scene direction, camera motion, lighting &amp; music.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-400/30 text-[11px] font-bold text-emerald-200">
              Free Generator Active
            </span>
          </div>

          {/* Important Launch Notice: Free Motion Active · Paid Gemini Video Rendering Upcoming */}
          <div className="p-3.5 rounded-xl border border-amber-400/40 bg-amber-500/10 flex items-start gap-2.5 text-amber-100">
            <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-bold text-amber-200">
                Important Launch Note: Upcoming Paid Gemini Video Rendering Model
              </p>
              <p className="text-[11px] sm:text-xs text-amber-100/90 leading-relaxed">
                Free AI Motion Video (8–15s) &amp; Shot Storyboard generation are active right now for everyone. As our new app launch tracks public usage and paid subscription plans grow, the paid-tier Gemini Video Rendering API model will be switched ON for subscribers.
              </p>
            </div>
          </div>

          {/* Engine Picker */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">
              Engine:
            </span>
            {(
              [
                { id: 'free_motion', label: 'Free AI Motion Video (No Paid Key)' },
                { id: 'auto', label: 'Auto (Free Fallback)' },
                { id: 'gemini_omni', label: 'Omni 1.2 Flash (Paid Key)' },
              ] as const
            ).map((eng) => (
              <button
                key={eng.id}
                type="button"
                onClick={() => setVideoEngine(eng.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                  videoEngine === eng.id
                    ? 'bg-sky-500 border-sky-400 text-slate-950'
                    : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {eng.label}
              </button>
            ))}
          </div>

          {/* Prompt + Optional Start Frame */}
          <div className="space-y-3">
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              maxLength={2000}
              placeholder="Describe camera movement, subject, lighting, mood, and action for an 8–15s video..."
              className="w-full px-4 py-3 rounded-xl bg-slate-900/90 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-lg border border-slate-700">
                <span className="px-2 text-[11px] font-semibold text-slate-400">Length:</span>
                {(['8s', '10s', '12s', '15s'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDuration(d)}
                    className={`px-2.5 py-1 rounded font-bold text-[11px] ${
                      duration === d
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-lg border border-slate-700">
                <span className="px-2 text-[11px] font-semibold text-slate-400">Ratio:</span>
                {(['16:9', '9:16'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setAspectRatio(r)}
                    className={`px-2.5 py-1 rounded font-bold text-[11px] ${
                      aspectRatio === r
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-lg border border-slate-700">
                <span className="px-2 text-[11px] font-semibold text-slate-400">Quality:</span>
                {(['720p', '1080p'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setResolution(q)}
                    className={`px-2.5 py-1 rounded font-bold text-[11px] ${
                      resolution === q
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Image-to-Video Attachment */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5 text-sky-400" />
                <span>Attach Photo / Start Frame</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadFrame(f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => void handleLoadSpidermanFrame()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Use Hero Reference Photo</span>
              </button>

              {refImage && (
                <div className="inline-flex items-center gap-2 px-2 py-1 rounded-lg bg-slate-800 border border-sky-500/40">
                  <img
                    src={refImage.previewUrl}
                    alt={refImage.name}
                    className="w-9 h-6 object-cover rounded"
                  />
                  <span className="text-[11px] text-slate-200 max-w-[130px] truncate">
                    {refImage.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRefImage(null)}
                    className="text-slate-400 hover:text-rose-400"
                    title="Remove reference frame"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Quick Starters */}
            <div className="flex flex-wrap gap-1.5">
              {VIDEO_STARTERS.map((s, idx) => (
                <button
                  key={`vid-starter-${idx}`}
                  type="button"
                  onClick={() => setPrompt(s)}
                  className="text-left text-[11px] px-2.5 py-1 rounded-md bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-300 max-w-xs truncate"
                >
                  {s}
                </button>
              ))}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void runVideoRequest(false)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs sm:text-sm font-bold disabled:opacity-60"
              >
                {isGenerating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Video className="w-4 h-4" />
                )}
                <span>
                  {isGenerating
                    ? renderProgress !== null
                      ? `Rendering Video (${renderProgress}%)...`
                      : 'Generating Video...'
                    : `Generate ${duration} Free AI Video`}
                </span>
              </button>

              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void runVideoRequest(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs sm:text-sm font-semibold disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4" />
                <span>Draft Shot Storyboard (Free)</span>
              </button>
            </div>
          </div>
        </div>

        {statusMessage && !error && (
          <div className="p-3 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-xs text-sky-900 dark:text-sky-200 space-y-2">
            <div className="flex items-center gap-2">
              {isGenerating && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
              <span>{statusMessage}</span>
            </div>
            {renderProgress !== null && (
              <div className="w-full h-1.5 rounded-full bg-sky-200 dark:bg-sky-900 overflow-hidden">
                <div
                  className="h-full bg-sky-500 transition-all duration-150"
                  style={{ width: `${renderProgress}%` }}
                />
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">AI Video Notice</p>
                <p className="mt-0.5">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setVideoEngine('free_motion');
                void runVideoRequest(false, 'free_motion');
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              Generate with Free Engine
            </button>
          </div>
        )}

        {/* Active Video Player */}
        {activeVideo && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                  {activeVideo.prompt}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {activeVideo.targetModel} · {activeVideo.duration} · {activeVideo.aspectRatio} · {activeVideo.resolution}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={activeVideo.videoDataUri}
                  download={`m2m-video-${activeVideo.duration}-${activeVideo.createdAt}.${activeVideo.fileExt}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download {activeVideo.fileExt.toUpperCase()}</span>
                </a>
                <button
                  type="button"
                  onClick={() =>
                    setVideos((prev) => prev.filter((v) => v.id !== activeVideo.id))
                  }
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <video
              key={activeVideo.id}
              src={activeVideo.videoDataUri}
              controls
              autoPlay
              loop
              playsInline
              className={`w-full rounded-xl bg-black border border-slate-800 ${
                activeVideo.aspectRatio === '9:16'
                  ? 'max-h-[520px] max-w-sm mx-auto'
                  : 'aspect-video'
              }`}
            />
          </div>
        )}

        {/* Storyboard Result */}
        {storyboardMarkdown && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              AI Video Shot-by-Shot Storyboard ({duration} · {aspectRatio})
            </h3>
            <MarkdownMessage content={storyboardMarkdown} />
          </div>
        )}
      </div>
    </div>
  );
}
