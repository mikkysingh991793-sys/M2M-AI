import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Mic,
  PencilLine,
  RefreshCw,
  Search,
  Sparkles,
  Sticker,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  createUsageLog,
  getTodayUtcDate,
  recordUserUsageIncrement,
} from '../lib/firestoreService';
import { MarkdownMessage } from './MarkdownMessage';
import {
  AttachmentPreviewBar,
  MultimodalActionBar,
  type AttachmentItem,
  type PluginId,
} from './MultimodalControls';
import type { AiToolDefinition } from '../data/tools';
import { extractRateLimitWaitSeconds } from '../lib/aiRetryHelper';

export type ImageStudioMode = 'image' | 'sticker' | 'write_edit';
export type ImageEngineChoice = 'auto' | 'gemini_hd' | 'xai_grok' | 'svg_free';

export interface GeneratedArtworkItem {
  id: string;
  mode: ImageStudioMode;
  engineUsed?: string;
  prompt: string;
  title: string;
  refinedPrompt: string;
  writtenContent?: string;
  palette: string[];
  svgMarkup?: string;
  imageDataUri?: string;
  aspectRatio: string;
  style: string;
  width: number;
  height: number;
  createdAt: number;
}

interface VisualSearchResult {
  query: string;
  images: Array<{
    title: string;
    imageUrl: string;
    sourceUrl: string;
    sourceName: string;
  }>;
  videos: Array<{
    videoId: string;
    title: string;
    channelName: string;
    thumbnailUrl: string;
    canonicalUrl: string;
  }>;
}

interface ImageStudioPanelProps {
  tool: AiToolDefinition;
  selectedOptions: Record<string, string>;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onStartVoiceChat?: () => void;
  onReportGenerating?: (isGenerating: boolean) => void;
}

const STICKER_STARTERS = [
  'Cute cybernetic astronaut cat holding a glowing coffee cup, glossy die-cut sticker',
  'Neon retro lightning bolt badge saying "POWER ON" in bold cartoon lettering, sticker',
  'Smiling terracotta planter with tiny monstera leaves and sparkles, kawaii sticker',
];

const WRITE_EDIT_STARTERS = [
  'Change the lighting to dramatic sunset magenta-gold and add glowing floating embers',
  'Turn the attached photo or active artwork into a clean minimalist poster with bold headline copy',
  'Write 5 punchy Instagram captions and a creative art direction brief for this visual',
];

function getAspectBoxClass(ratio: string): string {
  switch (ratio) {
    case '1:1':
      return 'aspect-square max-w-xl mx-auto';
    case '4:3':
      return 'aspect-4/3 max-w-2xl mx-auto';
    case '3:4':
      return 'aspect-3/4 max-w-md mx-auto';
    case '9:16':
      return 'aspect-9/16 max-w-sm mx-auto';
    default:
      return 'aspect-video w-full';
  }
}

export function ImageStudioPanel({
  tool,
  selectedOptions,
  onOpenAuth,
  onStartVoiceChat,
  onReportGenerating,
}: ImageStudioPanelProps) {
  const { firebaseUser, userProfile, isVerified, getIdToken } = useAuth();

  const [studioMode, setStudioMode] = useState<ImageStudioMode>('image');
  const [imageEngine, setImageEngine] = useState<ImageEngineChoice>('auto');
  const [writeCopyOnly, setWriteCopyOnly] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchingVisuals, setSearchingVisuals] = useState(false);
  const [searchResults, setSearchResults] = useState<VisualSearchResult | null>(null);

  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [preservePhoto, setPreservePhoto] = useState(true);
  const [plugins, setPlugins] = useState<PluginId[]>(['sticker_studio']);
  const [thinkHarder, setThinkHarder] = useState(false);
  const [loadingRefPhoto, setLoadingRefPhoto] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRetryState, setAutoRetryState] = useState<{
    secondsLeft: number;
    refineOnly: boolean;
    explicitMode?: ImageStudioMode;
    explicitCopyOnly?: boolean;
  } | null>(null);
  const [gallery, setGallery] = useState<GeneratedArtworkItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [blueprintResult, setBlueprintResult] = useState<string | null>(null);
  const [writtenOutput, setWrittenOutput] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [exportingPng, setExportingPng] = useState(false);
  const inFlightRef = useRef(false);

  const aspectRatio =
    studioMode === 'sticker' && !selectedOptions.aspectRatio
      ? '1:1'
      : selectedOptions.aspectRatio || (studioMode === 'sticker' ? '1:1' : '16:9');
  const style =
    studioMode === 'sticker'
      ? 'Die-Cut Glossy Sticker'
      : selectedOptions.style || 'Photorealistic Vector';

  const effectiveRequestsToday = userProfile
    ? userProfile.lastRequestDate === getTodayUtcDate()
      ? userProfile.requestsToday
      : 0
    : 0;
  const isQuotaExhausted = Boolean(
    userProfile && effectiveRequestsToday >= userProfile.dailyLimit
  );

  const activeArtwork =
    gallery.find((item) => item.id === selectedId) || gallery[0] || null;

  const activeStarters =
    studioMode === 'sticker'
      ? STICKER_STARTERS
      : studioMode === 'write_edit'
        ? WRITE_EDIT_STARTERS
        : [
            'Two superheroes climbing the exterior glass facade of a dark skyscraper beneath a bright full moon and blue night clouds, ultra-detailed photorealistic cinema wallpaper',
            'Futuristic neon-lit cyberpunk rooftop overlooking rain-slicked metropolis skyscrapers with holographic billboards, ultra-detailed cinema wallpaper',
            ...tool.starterPrompts,
          ];

  const handleLoadReferenceWallpaper = async () => {
    setLoadingRefPhoto(true);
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
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      const base64 = dataUrl.split(',')[1] || '';
      setAttachments((prev) => [
        {
          id: `ref_${Date.now()}`,
          name: 'spiderman-night-skyscraper.jpg',
          kind: 'photo',
          mimeType: 'image/jpeg',
          sizeBytes: Math.round((base64.length * 3) / 4),
          dataBase64: base64,
          previewUrl: dataUrl,
        },
        ...prev.slice(0, 3),
      ]);
      setPreservePhoto(true);
      if (!prompt.trim()) {
        setPrompt(
          'Re-imagine this moonlit skyscraper hero scene in ultra-cinematic 4K lighting with dramatic blue moonbeams and electric rain reflections'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach reference photo.');
    } finally {
      setLoadingRefPhoto(false);
    }
  };

  const handleVisualSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearchingVisuals(true);
    setError(null);
    try {
      const resp = await fetch(`/api/ai/visual-search?q=${encodeURIComponent(q)}`);
      const data = (await resp.json()) as VisualSearchResult & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Visual search failed.');
      }
      setSearchResults(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to search visual references.');
    } finally {
      setSearchingVisuals(false);
    }
  };

  const togglePlugin = (id: PluginId) => {
    setPlugins((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const runGeneration = async (
    refineOnly: boolean,
    explicitMode?: ImageStudioMode,
    explicitCopyOnly?: boolean,
    isAutoRetry = false
  ) => {
    if (!firebaseUser || !userProfile || !isVerified) {
      onOpenAuth('login');
      return;
    }

    const trimmed = prompt.trim();
    if (!trimmed) {
      setError(
        studioMode === 'sticker'
          ? 'Please describe the sticker you want to create.'
          : studioMode === 'write_edit'
            ? 'Please enter what you want to write or how to edit the visual.'
            : 'Please describe the image or scene you want to generate.'
      );
      return;
    }
    if (isQuotaExhausted) {
      setError(
        `Daily request limit (${userProfile.dailyLimit}) reached on the ${userProfile.plan} plan.`
      );
      return;
    }

    const effectiveMode = explicitMode || studioMode;
    const isCopyOnly =
      explicitCopyOnly !== undefined
        ? explicitCopyOnly
        : effectiveMode === 'write_edit' && writeCopyOnly;

    if (inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    setAutoRetryState(null);
    setError(null);
    setIsGenerating(true);
    onReportGenerating?.(true);

    try {
      const token = await getIdToken();
      const resp = await fetch('/api/ai/image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          prompt: trimmed,
          mode: refineOnly ? 'blueprint' : effectiveMode,
          engine: effectiveMode === 'sticker' ? 'svg_free' : imageEngine,
          aspectRatio: effectiveMode === 'sticker' ? '1:1' : aspectRatio,
          style,
          refinePromptOnly: refineOnly,
          writeCopyOnly: isCopyOnly,
          thinkHarder,
          preservePhoto,
          sourceSvg:
            effectiveMode === 'write_edit' && !isCopyOnly && activeArtwork?.svgMarkup
              ? activeArtwork.svgMarkup
              : undefined,
          attachments: attachments.map((att) => ({
            name: att.name,
            kind: att.kind,
            mimeType: att.mimeType,
            dataBase64: att.dataBase64,
            textContent: att.textContent,
          })),
          plugins,
        }),
      });

      const data = (await resp.json()) as {
        error?: string;
        mode?: ImageStudioMode | 'blueprint';
        engineUsed?: string;
        targetModel?: string;
        title?: string;
        refinedPrompt?: string;
        writtenContent?: string;
        palette?: string[];
        svgMarkup?: string;
        imageDataUri?: string;
        aspectRatio?: string;
        style?: string;
        width?: number;
        height?: number;
      };

      if (!resp.ok) {
        throw new Error(data.error || 'Unable to generate image.');
      }

      if (refineOnly) {
        setBlueprintResult(data.refinedPrompt || '');
      } else if (isCopyOnly || (!data.svgMarkup && !data.imageDataUri)) {
        setWrittenOutput(data.writtenContent || data.refinedPrompt || '');
      } else if (data.imageDataUri || data.svgMarkup) {
        const nextItem: GeneratedArtworkItem = {
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          mode: effectiveMode,
          engineUsed: data.engineUsed || data.targetModel,
          prompt: trimmed,
          title: data.title || trimmed.slice(0, 48),
          refinedPrompt: data.refinedPrompt || trimmed,
          writtenContent: data.writtenContent,
          palette: Array.isArray(data.palette) ? data.palette : [],
          svgMarkup: data.svgMarkup,
          imageDataUri: data.imageDataUri,
          aspectRatio: data.aspectRatio || aspectRatio,
          style: data.style || style,
          width: data.width || 1024,
          height: data.height || 1024,
          createdAt: Date.now(),
        };
        setGallery((prev) => [nextItem, ...prev]);
        setSelectedId(nextItem.id);
        if (data.writtenContent) {
          setWrittenOutput(data.writtenContent);
        }
      }

      await recordUserUsageIncrement(userProfile).catch(() => {});
      await createUsageLog({
        userId: firebaseUser.uid,
        toolId: 'image',
        model: data.targetModel || 'gemini-3.1-flash-lite-image',
        status: 'success',
        promptChars: trimmed.length,
        responseChars: (
          data.imageDataUri ||
          data.svgMarkup ||
          data.writtenContent ||
          data.refinedPrompt ||
          ''
        ).length,
      }).catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process image studio request.';
      setError(msg);
      const waitSecs = !isAutoRetry && !isQuotaExhausted ? extractRateLimitWaitSeconds(msg) : null;
      if (waitSecs !== null) {
        setAutoRetryState({
          secondsLeft: waitSecs,
          refineOnly,
          explicitMode,
          explicitCopyOnly,
        });
      }
    } finally {
      inFlightRef.current = false;
      setIsGenerating(false);
      onReportGenerating?.(false);
    }
  };

  useEffect(() => {
    if (!autoRetryState || isGenerating) return;
    if (autoRetryState.secondsLeft <= 0) {
      const pending = autoRetryState;
      setAutoRetryState(null);
      void runGeneration(
        pending.refineOnly,
        pending.explicitMode,
        pending.explicitCopyOnly,
        true
      );
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoRetryState((prev) =>
        prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : null
      );
    }, 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRetryState, isGenerating]);

  const handleDownloadSvg = (item: GeneratedArtworkItem) => {
    if (!item.svgMarkup) return;
    const blob = new Blob([item.svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'm2m-artwork'}${item.mode === 'sticker' ? '-sticker' : ''}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPng = async (item: GeneratedArtworkItem) => {
    setExportingPng(true);
    try {
      if (item.imageDataUri) {
        const a = document.createElement('a');
        a.href = item.imageDataUri;
        a.download = `${item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'm2m-photo'}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }

      if (!item.svgMarkup) {
        throw new Error('No image data available to download.');
      }

      const svgBlob = new Blob([item.svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);

      await new Promise<void>((resolve, reject) => {
        const img = new window.Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = item.width;
          canvas.height = item.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(svgUrl);
            reject(new Error('Canvas context unavailable'));
            return;
          }
          // Preserve alpha transparency for die-cut stickers
          ctx.clearRect(0, 0, item.width, item.height);
          ctx.drawImage(img, 0, 0, item.width, item.height);
          URL.revokeObjectURL(svgUrl);

          canvas.toBlob((pngBlob) => {
            if (!pngBlob) {
              reject(new Error('PNG export failed'));
              return;
            }
            const pngUrl = URL.createObjectURL(pngBlob);
            const a = document.createElement('a');
            a.href = pngUrl;
            a.download = `${item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'm2m-image'}${item.mode === 'sticker' ? '-sticker' : ''}.png`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(pngUrl);
            resolve();
          }, 'image/png');
        };
        img.onerror = () => {
          URL.revokeObjectURL(svgUrl);
          reject(new Error('Unable to render PNG from generated artwork.'));
        };
        img.src = svgUrl;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export PNG.');
    } finally {
      setExportingPng(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const [activeBlobUrl, setActiveBlobUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!activeArtwork?.svgMarkup) {
      setActiveBlobUrl(null);
      return;
    }
    const blob = new Blob([activeArtwork.svgMarkup], {
      type: 'image/svg+xml;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    setActiveBlobUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [activeArtwork]);

  const displayArtworkUri = activeArtwork?.imageDataUri || activeBlobUrl;

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Launch Notice: Free Photo/Vector Mode vs Upcoming Paid Gemini Rendering Model */}
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 flex items-start gap-3">
          <Sparkles className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-1">
            <p className="text-xs sm:text-sm font-bold text-amber-950 dark:text-amber-200">
              Important Launch Note: Free AI Photo &amp; Vector Studio Active · Upcoming Paid Gemini Rendering Model
            </p>
            <p className="text-xs text-amber-900 dark:text-amber-300 leading-relaxed">
              Our Free AI Photo, Illustration &amp; Die-Cut Sticker Engine is active right now at zero cost. Because M2M AI is a brand-new public launch, paid-tier Gemini HD Photo Rendering Models are scheduled as an upcoming upgrade and will be switched ON once public subscription plans and community usage scale up.
            </p>
          </div>
        </div>

        {/* Quick Assistant Action Cards: Create Image / Sticker, Write or Edit, Start Voice Chat */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setStudioMode('image')}
            className={`text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
              studioMode === 'image'
                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/50'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 dark:hover:border-slate-600'
            }`}
          >
            <span className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <ImageIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Create an image
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Full scenes, posters &amp; art
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStudioMode('sticker')}
            className={`text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
              studioMode === 'sticker'
                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/50'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 dark:hover:border-slate-600'
            }`}
          >
            <span className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Sticker className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Create a sticker
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Die-cut transparent PNGs
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStudioMode('write_edit')}
            className={`text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
              studioMode === 'write_edit'
                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/50'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 dark:hover:border-slate-600'
            }`}
          >
            <span className="w-9 h-9 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
              <PencilLine className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Write or edit
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Edit images, photos &amp; copy
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onStartVoiceChat?.()}
            className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-500 dark:hover:border-emerald-500 transition-colors flex items-start gap-3"
          >
            <span className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Mic className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Start a voice chat
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Talk live in any language
              </p>
            </div>
          </button>
        </div>

        {/* Search Box for Live Visual References & Ideas */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <form onSubmit={handleVisualSearch} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search box: find real visual references, sticker themes, architecture, portraits..."
                maxLength={140}
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={searchingVisuals || !searchQuery.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {searchingVisuals ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              <span>Search References</span>
            </button>
            {searchResults && (
              <button
                type="button"
                onClick={() => setSearchResults(null)}
                aria-label="Clear visual search results"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          {searchResults && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  Visual results for &ldquo;{searchResults.query}&rdquo; — click any card to load into your prompt
                </span>
              </div>
              {searchResults.images.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                  {searchResults.images.map((img, i) => (
                    <button
                      key={`${img.imageUrl}-${i}`}
                      type="button"
                      onClick={() =>
                        setPrompt(
                          studioMode === 'sticker'
                            ? `Die-cut sticker inspired by ${img.title} (${searchResults.query}), bold outlines, vibrant colors`
                            : `Detailed ${style} illustration of ${img.title} (${searchResults.query}) with atmospheric lighting`
                        )
                      }
                      className="group text-left rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950 hover:border-blue-500 transition-colors"
                    >
                      <div className="aspect-4/3 bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <img
                          src={img.imageUrl}
                          alt={img.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      </div>
                      <p className="p-1.5 text-[10px] font-medium text-slate-700 dark:text-slate-300 truncate">
                        {img.title}
                      </p>
                    </button>
                  ))}
                </div>
              )}
              {searchResults.videos.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {searchResults.videos.slice(0, 3).map((vid, idx) => (
                    <a
                      key={`${vid.videoId}-${idx}`}
                      href={vid.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span className="max-w-[200px] truncate">{vid.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Main Studio Prompt + Multimodal Action Tray */}
        <div className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {studioMode === 'sticker'
                  ? 'Free Die-Cut Sticker Studio'
                  : studioMode === 'write_edit'
                    ? 'Write Copy or Edit Artwork'
                    : 'Free AI Image Studio'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {studioMode === 'sticker'
                  ? 'Generates transparent die-cut stickers with crisp white borders ready for PNG/SVG export.'
                  : studioMode === 'write_edit'
                    ? activeArtwork
                      ? `Editing "${activeArtwork.title}" or attached photos/files — describe your changes or captions.`
                      : 'Attach a camera snapshot/photo to transform it, or write creative captions and visual copy.'
                    : `Create free illustrations, posters, scenes & icons (${aspectRatio} · ${style}).`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {studioMode === 'write_edit' && (
                <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setWriteCopyOnly(false)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                      !writeCopyOnly
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Edit Visual
                  </button>
                  <button
                    type="button"
                    onClick={() => setWriteCopyOnly(true)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                      writeCopyOnly
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Write Copy Only
                  </button>
                </div>
              )}
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Daily: {effectiveRequestsToday}/{userProfile?.dailyLimit || 25}
              </span>
            </div>
          </div>

          {/* Engine Selector + Cinematic Reference Photo Card */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">
                Image Engine:
              </span>
              {(
                [
                  { id: 'auto', label: 'Auto (HD + Free)' },
                  { id: 'gemini_hd', label: 'Gemini HD Photo' },
                  { id: 'xai_grok', label: 'xAI Grok Image' },
                  { id: 'svg_free', label: 'Free Vector / Sticker' },
                ] as Array<{ id: ImageEngineChoice; label: string }>
              ).map((eng) => (
                <button
                  key={eng.id}
                  type="button"
                  onClick={() => setImageEngine(eng.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    imageEngine === eng.id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {eng.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <img
                src="/assets/aistudio/marvels-spider-man-4096x1738-13276_0b24d4e3.jpeg"
                alt="Cinematic superhero reference"
                className="w-16 h-8 object-cover rounded border border-slate-300 dark:border-slate-700 shrink-0"
              />
              <button
                type="button"
                disabled={loadingRefPhoto}
                onClick={() => void handleLoadReferenceWallpaper()}
                className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-50"
              >
                {loadingRefPhoto ? 'Loading...' : 'Use Hero Reference Photo'}
              </button>
            </div>
          </div>

          <AttachmentPreviewBar
            attachments={attachments}
            onRemove={(id) =>
              setAttachments((prev) => prev.filter((item) => item.id !== id))
            }
          />

          {attachments.some((a) => a.mimeType.startsWith('image/')) && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 text-xs">
              <span className="text-slate-700 dark:text-slate-200 font-medium">
                Photo attached — choose how M2M AI generates your output:
              </span>
              <div className="flex items-center gap-1 p-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setPreservePhoto(true)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                    preservePhoto
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Edit &amp; Keep My Photo
                </button>
                <button
                  type="button"
                  onClick={() => setPreservePhoto(false)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                    !preservePhoto
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Re-Illustrate Vector Art
                </button>
              </div>
            </div>
          )}

          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              studioMode === 'sticker'
                ? 'Describe your die-cut sticker idea (e.g. cute space cat, neon gaming badge, flower jar)...'
                : studioMode === 'write_edit'
                  ? 'Describe edits to apply to your active artwork/photo, or write headlines, captions & descriptions...'
                  : tool.placeholder
            }
            maxLength={4000}
            className="w-full px-4 py-3 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          {/* Camera, Photos, Files, Plugins, Think Harder, Voice Dictate */}
          <MultimodalActionBar
            attachments={attachments}
            onAddAttachments={(items) =>
              setAttachments((prev) => [...prev, ...items].slice(0, 5))
            }
            onAttachmentError={(msg) => setError(msg)}
            plugins={plugins}
            onTogglePlugin={togglePlugin}
            thinkHarder={thinkHarder}
            onToggleThinkHarder={() => setThinkHarder((prev) => !prev)}
            onDictatePrompt={(transcript) =>
              setPrompt((prev) => (prev ? `${prev.trim()} ${transcript}` : transcript))
            }
            disabled={isGenerating}
          />

          <div className="flex flex-wrap gap-2">
            {activeStarters.map((starter, idx) => (
              <button
                key={`img-starter-${idx}`}
                type="button"
                onClick={() => setPrompt(starter)}
                className="text-left text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
              >
                {starter}
              </button>
            ))}
          </div>

          {error && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {autoRetryState
                    ? `Busy right now — automatically retrying in ${autoRetryState.secondsLeft}s... (${error})`
                    : error}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {autoRetryState && (
                  <button
                    type="button"
                    onClick={() => setAutoRetryState(null)}
                    className="font-medium underline opacity-80 hover:opacity-100"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => {
                    setAutoRetryState(null);
                    void runGeneration(false);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-red-700 hover:bg-red-800 text-white text-[11px] font-semibold shrink-0 disabled:opacity-50"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry Now</span>
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => void runGeneration(false)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : studioMode === 'sticker' ? (
                <Sticker className="w-4 h-4" />
              ) : studioMode === 'write_edit' ? (
                <PencilLine className="w-4 h-4" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {studioMode === 'sticker'
                  ? 'Generate Sticker (Free)'
                  : studioMode === 'write_edit'
                    ? writeCopyOnly
                      ? 'Write Copy & Text'
                      : 'Apply Visual Edit'
                    : 'Generate Image (Free)'}
              </span>
            </button>

            <button
              type="button"
              disabled={isGenerating}
              onClick={() => void runGeneration(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
            >
              <ImageIcon className="w-4 h-4" />
              <span>Draft Prompt Blueprint</span>
            </button>
          </div>
        </div>

        {/* Written Copy / Edit Notes Result */}
        {writtenOutput && (
          <div className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Written Copy &amp; Edit Summary
              </span>
              <button
                type="button"
                onClick={() => void handleCopy('written', writtenOutput)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
              >
                {copiedKey === 'written' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'written' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <MarkdownMessage content={writtenOutput} />
          </div>
        )}

        {/* Active Generated Artwork / Sticker Canvas + Exports */}
        {activeArtwork && displayArtworkUri && (
          <div className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {activeArtwork.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeArtwork.mode === 'sticker' ? 'Transparent Die-Cut Sticker · ' : ''}
                  {activeArtwork.engineUsed ? `${activeArtwork.engineUsed} · ` : ''}
                  {activeArtwork.aspectRatio} · {activeArtwork.width}x{activeArtwork.height}px · {activeArtwork.style}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={exportingPng}
                  onClick={() => void handleDownloadPng(activeArtwork)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {exportingPng ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {activeArtwork.mode === 'sticker' ? 'Download Transparent PNG' : 'Download PNG'}
                  </span>
                </button>
                {activeArtwork.svgMarkup && (
                  <button
                    type="button"
                    onClick={() => handleDownloadSvg(activeArtwork)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>SVG</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setStudioMode('write_edit');
                    setWriteCopyOnly(false);
                    setPrompt('Edit this artwork: ');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <PencilLine className="w-3.5 h-3.5" />
                  <span>Edit This</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPrompt(activeArtwork.prompt);
                    void runGeneration(false, activeArtwork.mode, false);
                  }}
                  disabled={isGenerating}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Variation</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setGallery((prev) => prev.filter((item) => item.id !== activeArtwork.id))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div
              className={`rounded-xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 ${
                activeArtwork.mode === 'sticker'
                  ? 'bg-slate-100 dark:bg-slate-800 bg-[radial-gradient(#94a3b8_1px,transparent_1px)] bg-[length:16px_16px]'
                  : 'bg-slate-950'
              }`}
            >
              <div
                className={`${getAspectBoxClass(
                  activeArtwork.aspectRatio
                )} rounded-lg overflow-hidden ${
                  activeArtwork.mode === 'sticker' ? 'bg-transparent' : 'bg-slate-900'
                } flex items-center justify-center`}
              >
                <img
                  src={displayArtworkUri}
                  alt={activeArtwork.title}
                  className="w-full h-full object-contain"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              {activeArtwork.palette.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Palette:
                  </span>
                  {activeArtwork.palette.map((hex, i) => (
                    <span
                      key={`${hex}-${i}`}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-700 dark:text-slate-300"
                    >
                      <span
                        className="w-3 h-3 rounded-xs border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                      <span>{hex}</span>
                    </span>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleCopy('refined', activeArtwork.refinedPrompt)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline self-start sm:self-auto"
              >
                {copiedKey === 'refined' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'refined' ? 'Prompt Copied' : 'Copy Visual Prompt'}</span>
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {activeArtwork.refinedPrompt}
            </p>
          </div>
        )}

        {/* Session Gallery Thumbnails */}
        {gallery.length > 1 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Generated Session Gallery ({gallery.length})
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {gallery.map((item) => {
                const thumbUri =
                  item.imageDataUri ||
                  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(item.svgMarkup || '')}`;
                const isSelected = activeArtwork?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`rounded-xl border overflow-hidden text-left transition-colors ${
                      isSelected
                        ? 'border-blue-600 ring-2 ring-blue-600/30'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    <div
                      className={`aspect-video ${
                        item.mode === 'sticker'
                          ? 'bg-slate-200 dark:bg-slate-800 p-2'
                          : 'bg-slate-900'
                      }`}
                    >
                      <img
                        src={thumbUri}
                        alt={item.title}
                        className={`w-full h-full ${
                          item.mode === 'sticker' ? 'object-contain' : 'object-cover'
                        }`}
                      />
                    </div>
                    <p className="p-2 text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate bg-white dark:bg-slate-900">
                      {item.title}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Prompt Blueprint Output */}
        {blueprintResult && (
          <div className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Refined Production Prompt Blueprint
              </span>
              <button
                type="button"
                onClick={() => void handleCopy('blueprint', blueprintResult)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
              >
                {copiedKey === 'blueprint' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'blueprint' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <MarkdownMessage content={blueprintResult} />
          </div>
        )}
      </div>
    </div>
  );
}
