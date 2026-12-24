import { useState, type DragEvent } from 'react';
import {
  AlertCircle,
  Camera,
  Download,
  Film,
  ImagePlus,
  Loader2,
  Package,
  Sparkles,
  Trash2,
  User,
  Video,
  Volume2,
  VolumeX,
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
  type VideoAnimationMode,
  type VideoAspectRatioOption,
  type VideoAudioStyle,
  type VideoCameraMotionOption,
  type VideoEffectOption,
} from '../lib/freeMotionVideoRenderer';
import { MarkdownMessage } from './MarkdownMessage';

interface AiVideoGeneratorPanelProps {
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

interface GeneratedVideoClip {
  id: string;
  prompt: string;
  videoDataUri: string;
  duration: string;
  aspectRatio: VideoAspectRatioOption;
  resolution: string;
  targetModel: string;
  mode: VideoAnimationMode;
  refPreviewUrl?: string;
  fileExt: 'webm' | 'mp4';
  createdAt: number;
}

const MODE_PRESETS: Array<{
  id: VideoAnimationMode;
  label: string;
  subtitle: string;
  defaultPrompt: string;
  defaultCamera: VideoCameraMotionOption;
  defaultEffect: VideoEffectOption;
  defaultAudio: VideoAudioStyle;
  defaultAspect: VideoAspectRatioOption;
}> = [
  {
    id: 'product_ad',
    label: 'Product Video Ad',
    subtitle: 'Studio sheen, orbit zoom & CTA',
    defaultPrompt:
      'Dynamic studio product showcase with smooth orbit zoom, sweeping specular light highlights, soft floating bokeh, and luxury commercial glow',
    defaultCamera: 'orbit',
    defaultEffect: 'light_sweep',
    defaultAudio: 'upbeat',
    defaultAspect: '1:1',
  },
  {
    id: 'character',
    label: 'Character Animation',
    subtitle: 'Breathing sway, rim light & depth',
    defaultPrompt:
      'Animate this character portrait with gentle breathing motion, slow cinematic dolly-in, warm pulsing rim lighting, and floating atmospheric dust',
    defaultCamera: 'breathing',
    defaultEffect: 'bokeh',
    defaultAudio: 'ambient',
    defaultAspect: '9:16',
  },
  {
    id: 'cinematic',
    label: 'Cinematic Scene',
    subtitle: 'Ken Burns motion & multi-scene story',
    defaultPrompt:
      'Golden hour drone flight gliding through emerald waterfalls in Iceland, rainbow mist rising in sunlight, crisp ultra-HD motion',
    defaultCamera: 'auto',
    defaultEffect: 'auto',
    defaultAudio: 'ambient',
    defaultAspect: '16:9',
  },
];

const QUICK_STARTERS_BY_MODE: Record<VideoAnimationMode, string[]> = {
  product_ad: [
    'Sleek luxury perfume bottle reveal with golden specular light sweep, smooth studio orbit, and subtle sparkle particles',
    'High-energy sneaker launch ad with dynamic zoom-in, moody studio rim lighting, and bold retail presentation',
    'Minimalist skincare serum showcase with crisp white light sweep, soft floating bokeh, and calm upscale vibe',
  ],
  character: [
    'Gentle breathing motion, subtle cinematic dolly-in, moody rain shimmer, and hero rim lighting across the frame',
    'Soft floating bokeh lights, warm golden hour glow, dreamy slow zoom, and gentle portrait parallax sway',
    'Dramatic night atmosphere with drifting mist, glowing embers, and intense slow push-in toward the character',
  ],
  cinematic: [
    'Two superheroes climbing a rain-slicked dark glass skyscraper under a glowing full moon, camera tracking dramatically upward',
    'Golden hour drone flight gliding through emerald waterfalls in Iceland, rainbow mist rising in sunlight',
    'Sleek cyberpunk electric sports car drifting across neon Tokyo rain reflections at night, dynamic tracking shot',
  ],
};

export function AiVideoGeneratorPanel({ onOpenAuth }: AiVideoGeneratorPanelProps) {
  const { firebaseUser, userProfile, isVerified, getIdToken } = useAuth();

  const [animationMode, setAnimationMode] = useState<VideoAnimationMode>('product_ad');
  const [prompt, setPrompt] = useState(MODE_PRESETS[0].defaultPrompt);
  const [duration, setDuration] = useState<'5s' | '8s' | '10s' | '12s' | '15s'>('8s');
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatioOption>('1:1');
  const [resolution, setResolution] = useState<'720p' | '1080p'>('720p');
  const [cameraMotion, setCameraMotion] = useState<VideoCameraMotionOption>('orbit');
  const [effectStyle, setEffectStyle] = useState<VideoEffectOption>('light_sweep');
  const [audioStyle, setAudioStyle] = useState<VideoAudioStyle>('upbeat');
  const [showCaptions, setShowCaptions] = useState(false);
  const [adHeadline, setAdHeadline] = useState('');
  const [adCta, setAdCta] = useState('Shop Now');

  const [refImage, setRefImage] = useState<{
    name: string;
    mimeType: string;
    dataBase64: string;
    previewUrl: string;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [renderProgress, setRenderProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [storyboardMarkdown, setStoryboardMarkdown] = useState<string | null>(null);
  const [videos, setVideos] = useState<GeneratedVideoClip[]>([]);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);

  const activeVideo =
    videos.find((v) => v.id === activeVideoId) || videos[0] || null;

  const applyModePreset = (mode: VideoAnimationMode) => {
    const preset = MODE_PRESETS.find((p) => p.id === mode);
    if (!preset) return;
    setAnimationMode(mode);
    setCameraMotion(preset.defaultCamera);
    setEffectStyle(preset.defaultEffect);
    setAudioStyle(preset.defaultAudio);
    setAspectRatio(preset.defaultAspect);
    setPrompt(preset.defaultPrompt);
    setShowCaptions(mode === 'cinematic');
  };

  const handleUploadFrame = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please upload a PNG, JPG, or WebP image file.');
      return;
    }
    setError(null);
    try {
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
      setError(err instanceof Error ? err.message : 'Unable to attach image.');
    }
  };

  const handleDrop = (ev: DragEvent<HTMLLabelElement>) => {
    ev.preventDefault();
    setIsDragging(false);
    const f = ev.dataTransfer.files?.[0];
    if (f) void handleUploadFrame(f);
  };

  const handleLoadSampleFrame = async () => {
    setError(null);
    try {
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Could not load sample character photo.'));
        img.src = '/assets/aistudio/marvels-spider-man-4096x1738-13276_0b24d4e3.jpeg';
      });
      const targetW = Math.min(1280, img.naturalWidth || 1280);
      const targetH = Math.round(
        (targetW / (img.naturalWidth || 16)) * (img.naturalHeight || 9)
      );
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      setRefImage({
        name: 'hero-character-sample.jpg',
        mimeType: 'image/jpeg',
        dataBase64: dataUrl.split(',')[1] || '',
        previewUrl: dataUrl,
      });
      applyModePreset('character');
      setAspectRatio('16:9');
      setPrompt(
        'Animate this moonlit skyscraper scene: subtle breathing sway, camera push-in, drifting rain mist, and cinematic hero rim lighting'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sample image.');
    }
  };

  const runVideoRequest = async (storyboardOnly: boolean) => {
    if (!firebaseUser || !userProfile || !isVerified) {
      onOpenAuth('login');
      return;
    }
    const trimmed = prompt.trim();
    if (!trimmed) {
      setError('Please describe the motion, lighting, or ad mood for your video.');
      return;
    }

    setError(null);
    setRenderProgress(null);
    setStatusMessage(
      storyboardOnly
        ? 'Drafting shot-by-shot storyboard & script...'
        : refImage
          ? `Planning ${duration} (${aspectRatio} · ${resolution}) image animation & lighting...`
          : `Designing ${duration} (${aspectRatio} · ${resolution}) AI scenes & audio track...`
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
          engine: 'free_motion',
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
        message?: string;
        refinedPrompt?: string;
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
      } else if (data.motionPlan) {
        const secs = Math.max(5, Math.min(15, Number.parseInt(duration, 10) || 8));
        setStatusMessage(
          `Animating ${secs}s ${
            animationMode === 'product_ad'
              ? 'product video ad'
              : animationMode === 'character'
                ? 'character loop'
                : 'cinematic video'
          } (${aspectRatio} · ${resolution})...`
        );
        setRenderProgress(0);
        const rendered = await renderFreeMotionVideo({
          plan: data.motionPlan,
          durationSeconds: secs,
          aspectRatio,
          resolution,
          refImageDataUrl: refImage?.previewUrl,
          animationMode,
          cameraMotionOverride: cameraMotion,
          effectOverride: effectStyle,
          audioStyle,
          showCaptions,
          adHeadline: animationMode === 'product_ad' ? adHeadline : '',
          adCta: animationMode === 'product_ad' ? adCta : '',
          onProgress: (pct) => setRenderProgress(pct),
        });
        const clip: GeneratedVideoClip = {
          id: `vid_${Date.now()}`,
          prompt: trimmed,
          videoDataUri: rendered.blobUrl,
          duration: `${secs}s`,
          aspectRatio,
          resolution,
          targetModel: data.targetModel || 'M2M Free Motion Studio',
          mode: animationMode,
          refPreviewUrl: refImage?.previewUrl,
          fileExt: 'webm',
          createdAt: Date.now(),
        };
        setVideos((prev) => [clip, ...prev]);
        setActiveVideoId(clip.id);
        setRenderProgress(null);
        setStatusMessage(
          `Ready! Your ${clip.duration} (${clip.aspectRatio}) animated video is ready to preview & download.`
        );
      } else {
        throw new Error(data.message || 'No motion plan returned.');
      }

      await recordUserUsageIncrement(userProfile).catch(() => {});
      await createUsageLog({
        userId: firebaseUser.uid,
        toolId: 'video',
        model: data.targetModel || 'm2m-free-motion',
        status: 'success',
        promptChars: trimmed.length,
        responseChars: (data.refinedPrompt || 'motion_video').length,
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
        {/* Studio Card */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-950 via-indigo-950/90 to-slate-900 text-white p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-sky-400" />
                <h2 className="text-sm sm:text-base font-bold">
                  Image-to-Video Animation Studio
                </h2>
              </div>
              <p className="text-xs text-slate-300 mt-1">
                Upload a product photo or character image and animate it into a dynamic video ad or cinematic loop — free in your browser.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-400/30 text-[11px] font-bold text-emerald-200">
              Free Motion Engine Active
            </span>
          </div>

          {/* Animation Mode Presets */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {MODE_PRESETS.map((preset) => {
              const Icon =
                preset.id === 'product_ad'
                  ? Package
                  : preset.id === 'character'
                    ? User
                    : Film;
              const active = animationMode === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyModePreset(preset.id)}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    active
                      ? 'bg-sky-500/20 border-sky-400 text-white'
                      : 'bg-slate-900/70 border-slate-700/80 text-slate-300 hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Icon
                      className={`w-4 h-4 ${active ? 'text-sky-300' : 'text-slate-400'}`}
                    />
                    <span className="text-xs font-bold">{preset.label}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">{preset.subtitle}</p>
                </button>
              );
            })}
          </div>

          {/* Upload Zone + Prompt Side-by-Side */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Drag & Drop Image Upload */}
            <div className="md:col-span-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Source Image
                </span>
                {!refImage && (
                  <button
                    type="button"
                    onClick={() => void handleLoadSampleFrame()}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-amber-200"
                  >
                    <Sparkles className="w-3 h-3" />
                    Try sample
                  </button>
                )}
              </div>

              {refImage ? (
                <div className="relative rounded-xl overflow-hidden border border-sky-400/50 bg-slate-900 h-44 flex items-center justify-center">
                  <img
                    src={refImage.previewUrl}
                    alt={refImage.name}
                    className="w-full h-full object-contain bg-slate-950"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 to-transparent px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-200 truncate">
                      {refImage.name}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <label className="px-2 py-1 rounded bg-white/15 hover:bg-white/25 text-[10px] font-semibold cursor-pointer">
                        Replace
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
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
                        onClick={() => setRefImage(null)}
                        className="p-1 rounded bg-rose-500/20 hover:bg-rose-500/40 text-rose-200"
                        title="Remove image"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`h-44 rounded-xl border-2 border-dashed flex flex-col items-center justify-center text-center px-4 cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-sky-400 bg-sky-500/15'
                      : 'border-slate-700 bg-slate-900/60 hover:border-sky-400/70 hover:bg-slate-900'
                  }`}
                >
                  <ImagePlus className="w-7 h-7 text-sky-400 mb-2" />
                  <p className="text-xs font-semibold text-white">
                    Drop a product photo or character image
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    PNG, JPG, or WebP · Optional (works without an image too)
                  </p>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadFrame(f);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {/* Motion Prompt & Optional Ad Copy */}
            <div className="md:col-span-7 flex flex-col gap-2.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Motion &amp; Mood Prompt
              </label>
              <textarea
                rows={animationMode === 'product_ad' ? 3 : 5}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                maxLength={2000}
                placeholder="Describe camera movement, lighting, particles, and mood..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />

              {animationMode === 'product_ad' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                      Ad Headline (optional)
                    </label>
                    <input
                      type="text"
                      value={adHeadline}
                      onChange={(e) => setAdHeadline(e.target.value)}
                      maxLength={56}
                      placeholder="e.g. Meet Your New Daily Glow"
                      className="w-full px-3 py-2 rounded-lg bg-slate-900/90 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                      CTA Badge (optional)
                    </label>
                    <input
                      type="text"
                      value={adCta}
                      onChange={(e) => setAdCta(e.target.value)}
                      maxLength={24}
                      placeholder="e.g. Shop Now"
                      className="w-full px-3 py-2 rounded-lg bg-slate-900/90 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </div>
              )}

              {/* Quick Starters */}
              <div className="flex flex-wrap gap-1.5">
                {QUICK_STARTERS_BY_MODE[animationMode].map((s, idx) => (
                  <button
                    key={`${animationMode}-starter-${idx}`}
                    type="button"
                    onClick={() => setPrompt(s)}
                    className="text-left text-[11px] px-2.5 py-1 rounded-md bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-300 max-w-full sm:max-w-[240px] truncate"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Controls Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs pt-1">
            <div className="bg-slate-900/80 border border-slate-700 rounded-lg p-2 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Camera className="w-3 h-3" /> Camera Motion
              </span>
              <select
                value={cameraMotion}
                onChange={(e) => setCameraMotion(e.target.value as VideoCameraMotionOption)}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-sky-500"
              >
                <option value="auto">Auto (AI Match)</option>
                <option value="orbit">Studio Orbit</option>
                <option value="breathing">Breathing Sway</option>
                <option value="zoom_in">Slow Zoom In</option>
                <option value="zoom_out">Reveal Zoom Out</option>
                <option value="pan_left">Smooth Pan Left</option>
                <option value="pan_right">Smooth Pan Right</option>
              </select>
            </div>

            <div className="bg-slate-900/80 border border-slate-700 rounded-lg p-2 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> Lighting &amp; Effect
              </span>
              <select
                value={effectStyle}
                onChange={(e) => setEffectStyle(e.target.value as VideoEffectOption)}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-sky-500"
              >
                <option value="auto">Auto (Mode Default)</option>
                <option value="light_sweep">Studio Light Sweep</option>
                <option value="sparkles">Golden Sparkles</option>
                <option value="bokeh">Floating Bokeh</option>
                <option value="mist">Drifting Mist</option>
                <option value="rain">Cinematic Rain</option>
                <option value="embers">Warm Embers</option>
                <option value="snow">Soft Snow</option>
                <option value="none">Clean (No Particles)</option>
              </select>
            </div>

            <div className="bg-slate-900/80 border border-slate-700 rounded-lg p-2 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                {audioStyle === 'none' ? (
                  <VolumeX className="w-3 h-3" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}{' '}
                Soundtrack
              </span>
              <select
                value={audioStyle}
                onChange={(e) => setAudioStyle(e.target.value as VideoAudioStyle)}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-sky-500"
              >
                <option value="upbeat">Upbeat Ad Pulse</option>
                <option value="ambient">Ambient Pad</option>
                <option value="none">Mute (Video Only)</option>
              </select>
            </div>

            <div className="bg-slate-900/80 border border-slate-700 rounded-lg p-2 flex flex-col justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Scene Captions
              </span>
              <button
                type="button"
                onClick={() => setShowCaptions((prev) => !prev)}
                className={`mt-1 w-full px-2 py-1 rounded text-xs font-semibold border transition-colors ${
                  showCaptions
                    ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                    : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {showCaptions ? 'Captions On' : 'Clean Frame (Off)'}
              </button>
            </div>
          </div>

          {/* Length / Ratio / Quality Row */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-lg border border-slate-700">
              <span className="px-2 text-[11px] font-semibold text-slate-400">Length:</span>
              {(['5s', '8s', '10s', '12s', '15s'] as const).map((d) => (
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
              {(['1:1', '9:16', '16:9'] as const).map((r) => (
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

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3">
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
                      ? `Rendering (${renderProgress}%)...`
                      : 'Preparing...'
                    : refImage
                      ? `Animate Image (${duration})`
                      : `Generate ${duration} Video`}
                </span>
              </button>

              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void runVideoRequest(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs sm:text-sm font-semibold disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4" />
                <span>Draft Shot Storyboard</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-400">
              Uses free in-browser motion rendering (paid Gemini Omni Flash is turned off).
            </p>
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
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Animation Error</p>
              <p className="mt-0.5">{error}</p>
            </div>
          </div>
        )}

        {/* Active Video Player */}
        {activeVideo && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                  {activeVideo.prompt}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {activeVideo.mode === 'product_ad'
                    ? 'Product Video Ad'
                    : activeVideo.mode === 'character'
                      ? 'Character Animation'
                      : 'Cinematic Scene'}{' '}
                  · {activeVideo.duration} · {activeVideo.aspectRatio} · {activeVideo.resolution}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={activeVideo.videoDataUri}
                  download={`m2m-${activeVideo.mode}-${activeVideo.duration}-${activeVideo.createdAt}.${activeVideo.fileExt}`}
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
                  title="Delete clip"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {activeVideo.refPreviewUrl && (
                <div className="lg:col-span-3 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Original Image
                  </span>
                  <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950">
                    <img
                      src={activeVideo.refPreviewUrl}
                      alt="Original reference"
                      className="w-full max-h-60 object-contain"
                    />
                  </div>
                </div>
              )}

              <div
                className={
                  activeVideo.refPreviewUrl ? 'lg:col-span-9 space-y-1.5' : 'lg:col-span-12 space-y-1.5'
                }
              >
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Animated Video
                </span>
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
                      : activeVideo.aspectRatio === '1:1'
                        ? 'max-h-[480px] max-w-md mx-auto'
                        : 'aspect-video'
                  }`}
                />
              </div>
            </div>

            {videos.length > 1 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Session Clips ({videos.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {videos.map((clip, i) => (
                    <button
                      key={clip.id}
                      type="button"
                      onClick={() => setActiveVideoId(clip.id)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        clip.id === activeVideo.id
                          ? 'bg-sky-600 border-sky-500 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      Clip {videos.length - i} · {clip.duration} ({clip.aspectRatio})
                    </button>
                  ))}
                </div>
              </div>
            )}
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
