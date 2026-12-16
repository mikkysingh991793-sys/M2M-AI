import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cloud,
  CloudOff,
  Cpu,
  Download,
  Film,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_COLOR_GRADING,
  STUDIO_EFFECTS_CATALOG,
  STUDIO_EFFECT_CATEGORIES,
  STUDIO_TEMPLATES,
  createDefaultStudioProject,
  type ExportFormatId,
  type ExportResolutionId,
  type StudioEntitlements,
  type StudioLayer,
  type StudioProjectDocument,
  type StudioWorkspaceId,
} from '../../../shared/studioProject';
import {
  fetchCloudStudioProjects,
  saveCloudStudioProject,
  deleteCloudStudioProject,
  createCloudStudioVersion,
  fetchCloudStudioVersions,
  type CloudStudioProjectRecord,
  type CloudStudioVersionRecord,
} from '../../lib/firestoreService';
import {
  applyStudioPixelPipeline,
  parseCubeLutFile,
  type ParsedCubeLut,
} from '../../lib/studio/colorPipeline';
import {
  clearAllLocalStudioData,
  deleteLocalStudioAsset,
  deleteLocalStudioProject,
  exportProjectToM2mstBlob,
  listLocalStudioAssets,
  listLocalStudioProjects,
  listLocalVersionSnapshots,
  parseImportedM2mstJson,
  saveLocalStudioProject,
  saveLocalVersionSnapshot,
  serializeProjectForCloudSync,
  type StudioLocalAsset,
  type StudioLocalVersion,
} from '../../lib/studio/localStore';
import {
  computeExportDimensions,
  detectHardwareRenderSupport,
  estimateExportSizeBytes,
  runStudioRenderJob,
  type RenderQueueJob,
} from '../../lib/studio/renderEngine';
import type { StudioCapabilitiesStatus } from '../../../server/services/studioService';

/* -------------------------------------------------------------------------- */
/* 1. AI PHOTO EDITOR PANEL                                                   */
/* -------------------------------------------------------------------------- */
export function StudioAiPhotoPanel({
  project,
  capabilities,
  onChangeProject,
  onJumpToWorkspace,
  getAuthToken,
  onOpenAuth,
  onNotify,
}: {
  project: StudioProjectDocument;
  capabilities: StudioCapabilitiesStatus | null;
  onChangeProject: (updater: (prev: StudioProjectDocument) => StudioProjectDocument) => void;
  onJumpToWorkspace: (ws: StudioWorkspaceId) => void;
  getAuthToken: () => Promise<string | null>;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onNotify: (msg: string) => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('Photorealistic Cinema');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '4:3' | '1:1' | '3:4' | '9:16'>('16:9');
  const [sourceImageDataUrl, setSourceImageDataUrl] = useState<string | null>(null);
  const [resultImageUrl, setResultImageUrl] = useState<string | null>(null);
  const [resultText, setResultText] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const runAction = async (
    action: 'bg_remove' | 'object_remove' | 'photo_enhance' | 'image_gen' | 'image_edit' | 'thumbnail'
  ) => {
    const token = await getAuthToken();
    if (!token) {
      onOpenAuth('login');
      return;
    }
    setErrorMsg(null);
    setBusyAction(action);
    try {
      let imageBase64: string | undefined;
      let imageMimeType: string | undefined;
      if (sourceImageDataUrl && sourceImageDataUrl.includes(',')) {
        const [hdr, b64] = sourceImageDataUrl.split(',');
        const mimeMatch = hdr.match(/data:([^;]+);base64/);
        imageMimeType = mimeMatch?.[1] || 'image/png';
        imageBase64 = b64;
      }

      const resp = await fetch('/api/studio/ai-assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action,
          prompt: prompt.trim() || `${action.replace('_', ' ')} for ${project.name}`,
          style,
          aspectRatio,
          imageBase64,
          imageMimeType,
        }),
      });
      const json = (await resp.json()) as {
        error?: string;
        result?: {
          ok?: boolean;
          imageDataUrl?: string;
          svgMarkup?: string;
          message?: string;
        };
      };
      if (!resp.ok) throw new Error(json.error || 'AI Photo request failed.');
      const res = json.result;
      if (res?.imageDataUrl) {
        setResultImageUrl(res.imageDataUrl);
      } else if (res?.svgMarkup) {
        const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(res.svgMarkup)}`;
        setResultImageUrl(svgUrl);
      }
      if (res?.message) setResultText(res.message);
      onNotify('AI Photo generation completed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI Photo error.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-[#090d16] text-slate-100 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Wand2 className="w-5 h-5 text-violet-400" />
            <span>AI Photo Editor (Gemini Secure Backend)</span>
          </h2>
          <p className="text-xs text-slate-400">
            Background removal, object cleanup, portrait enhancement, AI image generation &amp; image-to-image editing.
          </p>
        </div>
        <span
          className={`px-2.5 py-1 rounded border text-[11px] font-semibold ${
            capabilities?.aiImageReady
              ? 'border-emerald-700 bg-emerald-950/40 text-emerald-300'
              : 'border-amber-700 bg-amber-950/40 text-amber-300'
          }`}
        >
          {capabilities?.aiImageReady ? 'Gemini / Free Vector Ready' : 'Local Vector Fallback'}
        </span>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 p-4 rounded-xl border border-slate-800 bg-slate-950 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-200">
              1. Optional Source Photo (for BG Remove / Object Remove / Edit)
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-sky-500 text-xs font-medium"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{sourceImageDataUrl ? 'Replace Source Image' : 'Upload Reference Image'}</span>
              </button>
              {sourceImageDataUrl && (
                <button
                  type="button"
                  onClick={() => setSourceImageDataUrl(null)}
                  className="text-xs text-red-400 hover:underline"
                >
                  Clear
                </button>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') setSourceImageDataUrl(reader.result);
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </div>
            {sourceImageDataUrl && (
              <img
                src={sourceImageDataUrl}
                alt="Source reference"
                className="mt-2 max-h-36 rounded-lg border border-slate-800 object-contain"
              />
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-200">
              2. Prompt / Mask Cleanup Instructions
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Studio portrait with dramatic rim light, OR Remove background tourist cleanly..."
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <select
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-200"
            >
              {[
                'Photorealistic Cinema',
                'Editorial Illustration',
                'Watercolor & Ink Wash',
                'Minimalist Poster',
                '3D Isometric Art',
              ].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as typeof aspectRatio)}
              className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-200"
            >
              {(['16:9', '1:1', '9:16', '4:3', '3:4'] as const).map((ar) => (
                <option key={ar} value={ar}>
                  {ar} Aspect
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['image_gen', 'AI Image Generate'],
                ['image_edit', 'Image-to-Image Edit'],
                ['bg_remove', 'AI Background Remove'],
                ['object_remove', 'AI Object Remove'],
                ['photo_enhance', 'AI Photo Enhance'],
                ['thumbnail', 'AI Thumbnail Art'],
              ] as const
            ).map(([act, label]) => (
              <button
                key={act}
                type="button"
                disabled={busyAction !== null}
                onClick={() => void runAction(act)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-violet-700/80 hover:bg-violet-600 text-xs font-semibold text-white disabled:opacity-50"
              >
                {busyAction === act ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{label}</span>
              </button>
            ))}
          </div>

          {errorMsg && (
            <p className="p-2.5 rounded-lg bg-red-950/60 border border-red-800 text-xs text-red-300">
              {errorMsg}
            </p>
          )}
        </div>

        <div className="lg:col-span-7 p-4 rounded-xl border border-slate-800 bg-slate-950 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200">Generated AI Result</span>
            {resultImageUrl && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const layer: StudioLayer = {
                      id: `lyr_ai_${Date.now().toString(36)}`,
                      name: 'AI Generated Asset',
                      kind: 'image',
                      visible: true,
                      locked: false,
                      opacity: 1,
                      blendMode: 'source-over',
                      x: 80,
                      y: 60,
                      width: Math.round(project.canvasWidth * 0.8),
                      height: Math.round(project.canvasHeight * 0.8),
                      rotation: 0,
                      skewX: 0,
                      skewY: 0,
                      src: resultImageUrl,
                    };
                    onChangeProject((p) => ({ ...p, layers: [...p.layers, layer] }));
                    onJumpToWorkspace('photo_editor');
                    onNotify('Added AI result as an editable layer in Photo Editor.');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Send to Photo Editor</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 min-h-[280px] rounded-lg border border-slate-800 bg-[#05080f] flex items-center justify-center p-4">
            {resultImageUrl ? (
              <img
                src={resultImageUrl}
                alt="AI photo output"
                className="max-h-96 rounded-lg object-contain"
              />
            ) : (
              <div className="text-center text-xs text-slate-500 space-y-1.5">
                <ImageIcon className="w-8 h-8 mx-auto text-slate-600" />
                <p>Run any AI Photo tool to preview and send directly into your Photo Layers.</p>
              </div>
            )}
          </div>

          {resultText && (
            <p className="text-xs text-slate-300 bg-slate-900 p-2.5 rounded-lg border border-slate-800">
              {resultText}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. AI VIDEO CREATOR PANEL                                                  */
/* -------------------------------------------------------------------------- */
export function StudioAiVideoPanel({
  project,
  entitlements,
  capabilities,
  onChangeProject,
  onJumpToWorkspace,
  getAuthToken,
  onOpenAuth,
  onNotify,
}: {
  project: StudioProjectDocument;
  entitlements: StudioEntitlements;
  capabilities: StudioCapabilitiesStatus | null;
  onChangeProject: (updater: (prev: StudioProjectDocument) => StudioProjectDocument) => void;
  onJumpToWorkspace: (ws: StudioWorkspaceId) => void;
  getAuthToken: () => Promise<string | null>;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onNotify: (msg: string) => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [duration, setDuration] = useState<'8s' | '10s' | '12s' | '15s'>('10s');
  const [videoEngine, setVideoEngine] = useState<'free_motion' | 'gemini_omni'>('free_motion');
  const [busy, setBusy] = useState(false);
  const [scriptOutput, setScriptOutput] = useState<string | null>(null);
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);
  const [omniNote, setOmniNote] = useState<string | null>(null);

  const runStudioTextOrTts = async (
    action: 'script' | 'captions' | 'voiceover_tts' | 'editing_suggestions' | 'ai_video'
  ) => {
    const token = await getAuthToken();
    if (!token) {
      onOpenAuth('login');
      return;
    }
    setBusy(true);
    setOmniNote(null);
    try {
      const resp = await fetch('/api/studio/ai-assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action,
          prompt:
            prompt.trim() ||
            `Create engaging ${duration} video assets for M2M Studio project "${project.name}"`,
          videoDuration: duration,
          videoEngine,
          aspectRatio: project.aspectRatio === '9:16' ? '9:16' : '16:9',
          projectSummary: `${project.name}: ${project.layers.length} layers, ${project.clips.length} clips, ${project.durationSec}s`,
        }),
      });
      const json = (await resp.json()) as {
        error?: string;
        text?: string;
        audioBase64?: string;
        mimeType?: string;
        result?: { ok?: boolean; message?: string; refinedPrompt?: string; videoDataUrl?: string };
      };
      if (!resp.ok) throw new Error(json.error || 'AI Video action failed.');

      if (action === 'voiceover_tts' && json.audioBase64) {
        const url = `data:${json.mimeType || 'audio/wav'};base64,${json.audioBase64}`;
        setTtsAudioUrl(url);
        onChangeProject((p) => ({
          ...p,
          clips: [
            ...p.clips,
            {
              id: `clip_tts_${Date.now().toString(36)}`,
              trackId: 'trk_a1',
              kind: 'audio',
              name: 'AI Voiceover Narration',
              src: url,
              startTimeSec: 0,
              durationSec: 6,
              trimInSec: 0,
              trimOutSec: 6,
              speed: 1,
              reversed: false,
              opacity: 1,
              volume: 1,
              muted: false,
              x: 0,
              y: 0,
              scale: 1,
              rotation: 0,
            },
          ],
        }));
        onNotify('Generated AI Voiceover audio and added it to Timeline Track A1.');
      } else if (action === 'ai_video' && json.result) {
        setOmniNote(json.result.message || 'Video scene request processed.');
        if (json.result.refinedPrompt) setScriptOutput(json.result.refinedPrompt);
      } else if (json.text) {
        setScriptOutput(json.text);
      }
    } catch (err) {
      setOmniNote(err instanceof Error ? err.message : 'AI Video assist error.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-[#090d16] text-slate-100 space-y-5">
      <div className="pb-4 border-b border-slate-800 space-y-2">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <Film className="w-5 h-5 text-sky-400" />
          <span>AI Video Creator &amp; Production Assistant</span>
        </h2>
        {capabilities?.honestNotes && capabilities.honestNotes.length > 0 && (
          <div className="p-3 rounded-lg border border-amber-800/70 bg-amber-950/30 text-xs text-amber-200 space-y-1">
            {capabilities.honestNotes.map((note, idx) => (
              <p key={idx} className="flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                <span>{note}</span>
              </p>
            ))}
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 p-4 rounded-xl border border-slate-800 bg-slate-950 space-y-4">
          <textarea
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe your video topic, narration script, or scene storyboard..."
            className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
          />

          <div className="grid grid-cols-2 gap-2 text-xs">
            <select
              value={duration}
              onChange={(e) => setDuration(e.target.value as typeof duration)}
              className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800"
            >
              {(['8s', '10s', '12s', '15s'] as const).map((d) => (
                <option key={d} value={d}>
                  {d} Clip Duration
                </option>
              ))}
            </select>
            <select
              value={videoEngine}
              onChange={(e) => setVideoEngine(e.target.value as typeof videoEngine)}
              className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800"
            >
              <option value="free_motion">Free Motion Engine (Active)</option>
              <option value="gemini_omni">
                Gemini Omni 1.2 Flash{' '}
                {!capabilities?.aiVideoOmniConfigured
                  ? '(Requires Configured Key)'
                  : entitlements.tier !== 'pro'
                    ? '(Pro Plan)'
                    : ''}
              </option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runStudioTextOrTts('script')}
              className="px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 text-xs font-semibold text-white disabled:opacity-50"
            >
              AI Script &amp; Storyboard
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runStudioTextOrTts('captions')}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white disabled:opacity-50"
            >
              AI Captions &amp; Tags
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runStudioTextOrTts('voiceover_tts')}
              className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white disabled:opacity-50"
            >
              AI Voiceover (TTS)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runStudioTextOrTts('editing_suggestions')}
              className="px-3 py-2 rounded-lg bg-violet-700 hover:bg-violet-600 text-xs font-semibold text-white disabled:opacity-50"
            >
              AI Editing Critique
            </button>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void runStudioTextOrTts('ai_video')}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-sky-500/70 bg-sky-950/40 hover:bg-sky-900/50 text-xs font-bold text-sky-300 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>Generate Scene Plan / Check Video Model</span>
          </button>

          {omniNote && (
            <p className="p-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-amber-200">
              {omniNote}
            </p>
          )}
        </div>

        <div className="lg:col-span-7 p-4 rounded-xl border border-slate-800 bg-slate-950 space-y-3 flex flex-col">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200">Script, Voiceover &amp; Suggestions</span>
            <button
              type="button"
              onClick={() => onJumpToWorkspace('video_editor')}
              className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-sky-300"
            >
              Open NLE Timeline
            </button>
          </div>

          {ttsAudioUrl && (
            <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-800 space-y-1.5">
              <p className="text-xs font-semibold text-emerald-300">
                AI Voiceover Added to Audio Track A1
              </p>
              <audio controls src={ttsAudioUrl} className="w-full h-9" />
            </div>
          )}

          <div className="flex-1 min-h-[240px] p-3.5 rounded-lg bg-[#05080f] border border-slate-800 text-xs text-slate-300 whitespace-pre-wrap overflow-y-auto leading-relaxed">
            {scriptOutput ||
              'Generate a production script, AI captions, voiceover narration, or editing critique using the Gemini backend tools on the left.'}
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. COLOR GRADING STUDIO PANEL                                              */
/* -------------------------------------------------------------------------- */
export function StudioColorGradingPanel({
  project,
  entitlements,
  onChangeProject,
  onNotify,
}: {
  project: StudioProjectDocument;
  entitlements: StudioEntitlements;
  onChangeProject: (updater: (prev: StudioProjectDocument) => StudioProjectDocument) => void;
  onNotify: (msg: string) => void;
}) {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lutFileRef = useRef<HTMLInputElement | null>(null);
  const [splitComparePct, setSplitComparePct] = useState(100);
  const [parsedLut, setParsedLut] = useState<ParsedCubeLut | null>(() => {
    try {
      const cached = window.sessionStorage.getItem('m2m_studio_active_cube_lut');
      return cached ? parseCubeLutFile(cached) : null;
    } catch {
      return null;
    }
  });

  // Render live split before/after graded preview canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const w = 640;
    const h = 360;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Paint rich reference test gradient / loaded layer image
    const imgLayer = project.layers.find((l) => l.kind === 'image' && l.src && !l.src.startsWith('asset://'));
    const drawScene = (img?: HTMLImageElement) => {
      ctx.clearRect(0, 0, w, h);
      if (img) {
        ctx.drawImage(img, 0, 0, w, h);
      } else {
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(0.4, '#1d4ed8');
        grad.addColorStop(0.75, '#ea580c');
        grad.addColorStop(1, '#fbbf24');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = 'bold 28px Inter, sans-serif';
        ctx.fillText(project.name, 32, 68);
        // Skin-tone & greyscale calibration chips
        const chips = ['#f5d0b5', '#d99b78', '#8d5524', '#ffffff', '#808080', '#111111'];
        chips.forEach((c, i) => {
          ctx.fillStyle = c;
          ctx.fillRect(32 + i * 92, 240, 80, 60);
        });
      }

      const original = ctx.getImageData(0, 0, w, h);
      const graded = applyStudioPixelPipeline(
        original,
        project.photoAdjustments,
        project.colorGrading,
        {
          cubeLut: parsedLut,
          effectId: project.photoAdjustments.lutPresetId,
          effectIntensityPct: project.photoAdjustments.lutIntensity,
        }
      );

      // Composite split comparison
      const splitX = Math.round((w * splitComparePct) / 100);
      ctx.putImageData(original, 0, 0);
      if (splitX > 0) {
        ctx.putImageData(graded, 0, 0, 0, 0, splitX, h);
      }
      if (splitComparePct < 100) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(splitX, 0);
        ctx.lineTo(splitX, h);
        ctx.stroke();
      }
    };

    if (imgLayer?.src) {
      const img = new Image();
      img.onload = () => drawScene(img);
      img.onerror = () => drawScene();
      img.src = imgLayer.src;
    } else {
      drawScene();
    }
  }, [project.layers, project.name, project.photoAdjustments, project.colorGrading, parsedLut, splitComparePct]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-[#090d16] text-slate-100 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Palette className="w-5 h-5 text-amber-400" />
            <span>Color Grading Studio (Wheels, HSL &amp; 3D .cube LUTs)</span>
          </h2>
          <p className="text-xs text-slate-400">
            DaVinci-style Lift / Gamma / Gain primary color wheels, HSL balance &amp; split-screen before/after monitor.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => lutFileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{parsedLut ? `LUT: ${parsedLut.title}` : 'Import .cube LUT'}</span>
          </button>
          <input
            ref={lutFileRef}
            type="file"
            accept=".cube"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (!entitlements.proLutsUnlocked) {
                onNotify('Custom .cube LUT import requires M2M Pro/Enterprise.');
                return;
              }
              try {
                const txt = await f.text();
                const parsed = parseCubeLutFile(txt, f.name);
                setParsedLut(parsed);
                window.sessionStorage.setItem('m2m_studio_active_cube_lut', txt);
                onChangeProject((p) => ({
                  ...p,
                  colorGrading: { ...p.colorGrading, customCubeLutName: parsed.title },
                }));
                onNotify(`Loaded ${parsed.size}×${parsed.size}×${parsed.size} 3D LUT "${parsed.title}".`);
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Invalid .cube file.');
              }
            }}
          />
          <button
            type="button"
            onClick={() =>
              onChangeProject((p) => ({
                ...p,
                colorGrading: { ...DEFAULT_COLOR_GRADING },
              }))
            }
            className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            Reset Grade
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 p-4 rounded-xl border border-slate-800 bg-slate-950 space-y-3">
          <canvas
            ref={previewCanvasRef}
            className="w-full aspect-video rounded-lg border border-slate-800 bg-black"
          />
          <label className="block space-y-1 text-xs">
            <div className="flex justify-between text-slate-300">
              <span>Split Comparison Wipe (Graded vs Original)</span>
              <span className="font-mono tabular-nums text-sky-400">{splitComparePct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={splitComparePct}
              onChange={(e) => setSplitComparePct(Number(e.target.value))}
              className="w-full accent-sky-500"
            />
          </label>
        </div>

        <div className="lg:col-span-6 grid sm:grid-cols-3 gap-3">
          {(
            [
              { key: 'lift', label: 'Lift (Shadows)', min: -0.35, max: 0.35, step: 0.01 },
              { key: 'gamma', label: 'Gamma (Midtones)', min: 0.5, max: 1.5, step: 0.02 },
              { key: 'gain', label: 'Gain (Highlights)', min: 0.5, max: 1.5, step: 0.02 },
            ] as const
          ).map((wheel) => (
            <div
              key={wheel.key}
              className="p-3.5 rounded-xl border border-slate-800 bg-slate-950 space-y-2.5"
            >
              <p className="text-xs font-bold text-white">{wheel.label}</p>
              {(['Red', 'Green', 'Blue'] as const).map((chName, idx) => (
                <label key={chName} className="block space-y-1 text-[11px]">
                  <div className="flex justify-between text-slate-400">
                    <span>{chName}</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {project.colorGrading[wheel.key][idx].toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={wheel.min}
                    max={wheel.max}
                    step={wheel.step}
                    value={project.colorGrading[wheel.key][idx]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onChangeProject((p) => {
                        const nextTuple = [...p.colorGrading[wheel.key]] as [number, number, number];
                        nextTuple[idx] = val;
                        return {
                          ...p,
                          colorGrading: {
                            ...p.colorGrading,
                            [wheel.key]: nextTuple,
                          },
                        };
                      });
                    }}
                    className="w-full accent-amber-500"
                  />
                </label>
              ))}
            </div>
          ))}

          {/* HSL Master Sliders */}
          <div className="sm:col-span-3 p-4 rounded-xl border border-slate-800 bg-slate-950 grid sm:grid-cols-3 gap-4">
            {(
              [
                ['hslHue', 'HSL Hue', -180, 180],
                ['hslSat', 'HSL Saturation', -100, 100],
                ['hslLight', 'HSL Lightness', -100, 100],
              ] as const
            ).map(([k, label, min, max]) => (
              <label key={k} className="block space-y-1 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span>{label}</span>
                  <span className="font-mono tabular-nums text-sky-400">
                    {project.colorGrading[k]}
                  </span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  value={project.colorGrading[k]}
                  onChange={(e) =>
                    onChangeProject((p) => ({
                      ...p,
                      colorGrading: { ...p.colorGrading, [k]: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-sky-500"
                />
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. RENDERING & EXPORT CENTER PANEL                                         */
/* -------------------------------------------------------------------------- */
export function StudioRenderCenterPanel({
  project,
  entitlements,
  onChangeProject,
  onNotify,
}: {
  project: StudioProjectDocument;
  entitlements: StudioEntitlements;
  onChangeProject: (updater: (prev: StudioProjectDocument) => StudioProjectDocument) => void;
  onNotify: (msg: string) => void;
}) {
  const [queue, setQueue] = useState<RenderQueueJob[]>([]);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const hw = useMemo(() => detectHardwareRenderSupport(), []);

  const estBytes = useMemo(
    () => estimateExportSizeBytes(project, project.exportPreset, entitlements.maxExportHeight),
    [project, entitlements.maxExportHeight]
  );

  const resolvedDims = useMemo(
    () =>
      computeExportDimensions(
        project.canvasWidth,
        project.canvasHeight,
        project.exportPreset.resolution,
        entitlements.maxExportHeight
      ),
    [project.canvasWidth, project.canvasHeight, project.exportPreset.resolution, entitlements.maxExportHeight]
  );

  const enqueueAndStart = async (retryJob?: RenderQueueJob) => {
    const jobId = retryJob?.id || `rnd_${Date.now().toString(36)}`;
    const presetSnapshot = retryJob ? retryJob.preset : { ...project.exportPreset };
    const ac = new AbortController();
    abortControllersRef.current.set(jobId, ac);

    const newJob: RenderQueueJob = {
      id: jobId,
      projectName: project.name,
      preset: presetSnapshot,
      status: 'rendering',
      progressPct: 4,
      stageLabel: 'Initializing local render worker...',
      estimatedBytes: estBytes,
      createdAtIso: new Date().toISOString(),
    };

    setQueue((prev) =>
      retryJob ? prev.map((j) => (j.id === jobId ? newJob : j)) : [newJob, ...prev]
    );

    try {
      const cubeLutText = window.sessionStorage.getItem('m2m_studio_active_cube_lut') || undefined;
      const out = await runStudioRenderJob({
        jobId,
        project,
        preset: presetSnapshot,
        maxAllowedHeight: entitlements.maxExportHeight,
        cubeLutText,
        signal: ac.signal,
        onProgress: (pct, stage) => {
          setQueue((prev) =>
            prev.map((j) =>
              j.id === jobId
                ? {
                    ...j,
                    status: pct >= 70 ? 'encoding' : 'rendering',
                    progressPct: pct,
                    stageLabel: stage,
                  }
                : j
            )
          );
        },
      });
      const url = URL.createObjectURL(out.blob);
      setQueue((prev) =>
        prev.map((j) =>
          j.id === jobId
            ? {
                ...j,
                status: 'completed',
                progressPct: 100,
                stageLabel: 'Completed',
                outputUrl: url,
                outputFilename: out.filename,
                outputBytes: out.blob.size,
                engineNotes: out.engineNotes,
              }
            : j
        )
      );
      onNotify(`Render ready: ${out.filename}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Render failed.';
      const wasCanceled = msg.toLowerCase().includes('cancel');
      setQueue((prev) =>
        prev.map((j) =>
          j.id === jobId
            ? {
                ...j,
                status: wasCanceled ? 'canceled' : 'failed',
                stageLabel: msg,
                error: msg,
              }
            : j
        )
      );
    } finally {
      abortControllersRef.current.delete(jobId);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-[#090d16] text-slate-100 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Cpu className="w-5 h-5 text-emerald-400" />
            <span>Rendering &amp; Export Center (FFmpeg.wasm Worker + Local Compositor)</span>
          </h2>
          <p className="text-xs text-slate-400">
            WebCodecs: {hw.hasWebCodecs ? 'Supported' : 'Canvas Fallback'} · MediaRecorder:{' '}
            {hw.hasMediaRecorder ? 'Ready' : 'Unavailable'} · Plan Limit: up to{' '}
            {entitlements.maxExportHeight}p
          </p>
        </div>
        <button
          type="button"
          onClick={() => void enqueueAndStart()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-bold text-white"
        >
          <Play className="w-4 h-4" />
          <span>Start Local Render</span>
        </button>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 p-4 rounded-xl border border-slate-800 bg-slate-950 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-slate-400">Format</span>
              <select
                value={project.exportPreset.format}
                onChange={(e) =>
                  onChangeProject((p) => ({
                    ...p,
                    exportPreset: { ...p.exportPreset, format: e.target.value as ExportFormatId },
                  }))
                }
                className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800"
              >
                <option value="mp4">MP4 Video (FFmpeg H.264)</option>
                <option value="webm">WebM Video (Hardware VP9)</option>
                <option value="png">PNG Photo (Lossless)</option>
                <option value="jpeg">JPEG Photo</option>
                <option value="webp">WebP Photo</option>
                <option value="wav">WAV Audio Master (48kHz)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">Resolution</span>
              <select
                value={project.exportPreset.resolution}
                onChange={(e) => {
                  const res = e.target.value as ExportResolutionId;
                  if ((res === '1440p' || res === '4k') && !entitlements.canExport4K) {
                    onNotify('1440p & 4K ultra-HD exports require M2M Pro/Enterprise. Server plan clamp active.');
                  }
                  onChangeProject((p) => ({
                    ...p,
                    exportPreset: { ...p.exportPreset, resolution: res },
                  }));
                }}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800"
              >
                <option value="480p">480p SD</option>
                <option value="720p">720p HD</option>
                <option value="1080p">1080p Full HD</option>
                <option value="1440p">1440p QHD {!entitlements.canExport4K ? '(Pro)' : ''}</option>
                <option value="4k">4K UHD 2160p {!entitlements.canExport4K ? '(Pro)' : ''}</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">Frame Rate</span>
              <select
                value={project.exportPreset.fps}
                onChange={(e) =>
                  onChangeProject((p) => ({
                    ...p,
                    exportPreset: { ...p.exportPreset, fps: Number(e.target.value) as 24 | 30 | 60 },
                  }))
                }
                className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800"
              >
                <option value={24}>24 fps (Cinema)</option>
                <option value={30}>30 fps (Standard)</option>
                <option value={60}>60 fps (Smooth)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">Quality Profile</span>
              <select
                value={project.exportPreset.quality}
                onChange={(e) =>
                  onChangeProject((p) => ({
                    ...p,
                    exportPreset: {
                      ...p.exportPreset,
                      quality: e.target.value as StudioProjectDocument['exportPreset']['quality'],
                    },
                  }))
                }
                className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800"
              >
                <option value="draft">Draft (Fast)</option>
                <option value="standard">Standard</option>
                <option value="high">High Bitrate</option>
                <option value="master">Master Archival</option>
              </select>
            </label>
          </div>

          <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-1 font-mono tabular-nums text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-400">Output Dimensions</span>
              <span className="text-white">
                {resolvedDims.width} × {resolvedDims.height}
                {resolvedDims.clampedToPlanLimit ? ' (Plan Clamp)' : ''}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Estimated Size</span>
              <span className="text-sky-400">{(estBytes / (1024 * 1024)).toFixed(2)} MB</span>
            </div>
          </div>

          <label className="flex items-center justify-between pt-1">
            <span className="text-slate-300">Use FFmpeg.wasm Web Worker for MP4</span>
            <input
              type="checkbox"
              checked={project.exportPreset.preferWorkerFfmpeg}
              onChange={(e) =>
                onChangeProject((p) => ({
                  ...p,
                  exportPreset: { ...p.exportPreset, preferWorkerFfmpeg: e.target.checked },
                }))
              }
            />
          </label>
        </div>

        <div className="lg:col-span-7 p-4 rounded-xl border border-slate-800 bg-slate-950 space-y-3">
          <h3 className="text-xs font-bold text-slate-200">Render Queue ({queue.length})</h3>
          {queue.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Click "Start Local Render" to compile your photo, video, audio, and LUT pipeline locally on your device.
            </p>
          ) : (
            <div className="space-y-2.5">
              {queue.map((job) => (
                <div
                  key={job.id}
                  className="p-3 rounded-lg border border-slate-800 bg-slate-900/70 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      {job.projectName} · {job.preset.format.toUpperCase()} ({job.preset.resolution})
                    </span>
                    <div className="flex items-center gap-2">
                      {(job.status === 'rendering' || job.status === 'encoding') && (
                        <button
                          type="button"
                          onClick={() => abortControllersRef.current.get(job.id)?.abort()}
                          className="inline-flex items-center gap-1 text-red-400 hover:underline"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Cancel</span>
                        </button>
                      )}
                      {(job.status === 'failed' || job.status === 'canceled') && (
                        <button
                          type="button"
                          onClick={() => void enqueueAndStart(job)}
                          className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Retry</span>
                        </button>
                      )}
                      {job.status === 'completed' && job.outputUrl && (
                        <a
                          href={job.outputUrl}
                          download={job.outputFilename}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-semibold"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        job.status === 'failed'
                          ? 'bg-red-500'
                          : job.status === 'completed'
                            ? 'bg-emerald-500'
                            : 'bg-sky-500'
                      }`}
                      style={{ width: `${job.progressPct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                    <span>{job.engineNotes || job.stageLabel}</span>
                    <span>{job.progressPct}%</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. MY PROJECTS & MARKETPLACE PANELS                                        */
/* -------------------------------------------------------------------------- */
export function StudioProjectsPanel({
  project,
  userId,
  entitlements,
  onLoadProject,
  onOpenAuth,
  onNotify,
}: {
  project: StudioProjectDocument;
  userId: string | null;
  entitlements: StudioEntitlements;
  onLoadProject: (doc: StudioProjectDocument) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onNotify: (msg: string) => void;
}) {
  const [localProjects, setLocalProjects] = useState<StudioProjectDocument[]>([]);
  const [localAssets, setLocalAssets] = useState<StudioLocalAsset[]>([]);
  const [localVersions, setLocalVersions] = useState<StudioLocalVersion[]>([]);
  const [cloudProjects, setCloudProjects] = useState<CloudStudioProjectRecord[]>([]);
  const [cloudVersions, setCloudVersions] = useState<CloudStudioVersionRecord[]>([]);
  const [syncBusy, setSyncBusy] = useState(false);
  const importRef = useRef<HTMLInputElement | null>(null);

  const refreshLists = async () => {
    const [lp, la, lv] = await Promise.all([
      listLocalStudioProjects(),
      listLocalStudioAssets(),
      listLocalVersionSnapshots(project.id),
    ]);
    setLocalProjects(lp);
    setLocalAssets(la);
    setLocalVersions(lv);

    if (userId) {
      try {
        const [cp, cv] = await Promise.all([
          fetchCloudStudioProjects(userId),
          fetchCloudStudioVersions(userId, project.id),
        ]);
        setCloudProjects(cp);
        setCloudVersions(cv);
      } catch {
        // Cloud list optional
      }
    }
  };

  useEffect(() => {
    void refreshLists();
  }, [project.id, userId]);

  const handleCloudSync = async () => {
    if (!userId) {
      onOpenAuth('login');
      return;
    }
    setSyncBusy(true);
    try {
      const snapshotJson = serializeProjectForCloudSync(project);
      await saveCloudStudioProject({
        userId,
        projectId: project.id,
        name: project.name,
        activeWorkspace: project.activeWorkspace,
        aspectRatio: project.aspectRatio,
        canvasWidth: project.canvasWidth,
        canvasHeight: project.canvasHeight,
        durationSec: project.durationSec,
        layerCount: project.layers.length,
        clipCount: project.clips.length,
        schemaVersion: project.schemaVersion,
        snapshotJson,
      });
      await createCloudStudioVersion({
        userId,
        projectId: project.id,
        label: `Cloud Save ${new Date().toLocaleTimeString()}`,
        snapshotJson,
      });
      await refreshLists();
      onNotify('Synced project metadata & version snapshot to Firebase Cloud.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Cloud sync failed.');
    } finally {
      setSyncBusy(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-[#090d16] text-slate-100 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <FolderOpen className="w-5 h-5 text-sky-400" />
            <span>My Projects, Assets &amp; Cross-Platform .m2mst Library</span>
          </h2>
          <p className="text-xs text-slate-400">
            Local-first IndexedDB storage + optional Firebase Cloud Sync (Plan limit: {entitlements.maxCloudProjects} cloud projects).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const fresh = createDefaultStudioProject(`Project ${localProjects.length + 1}`);
              onLoadProject(fresh);
              onNotify('Created new Studio project.');
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-xs font-semibold text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Project</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const blob = exportProjectToM2mstBlob(project);
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${project.name.replace(/[^a-z0-9_-]+/gi, '_')}.m2mst`;
              a.click();
              URL.revokeObjectURL(url);
              onNotify('Exported portable .m2mst project file for Web, Windows & Android.');
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .m2mst</span>
          </button>
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-semibold"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Open .m2mst</span>
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".m2mst,.json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const doc = parseImportedM2mstJson(await f.text());
                await saveLocalStudioProject(doc);
                onLoadProject(doc);
                await refreshLists();
                onNotify(`Opened "${doc.name}" (.m2mst).`);
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Invalid .m2mst file.');
              }
            }}
          />
          <button
            type="button"
            disabled={syncBusy}
            onClick={() => void handleCloudSync()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white disabled:opacity-50"
          >
            {syncBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cloud className="w-3.5 h-3.5" />}
            <span>{userId ? 'Sync to Cloud' : 'Sign In for Cloud Sync'}</span>
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        {/* Local Projects */}
        <div className="p-4 rounded-xl border border-slate-800 bg-slate-950 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
              <HardDrive className="w-4 h-4 text-sky-400" />
              <span>Local Projects ({localProjects.length})</span>
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await saveLocalVersionSnapshot(project, `Manual Snapshot ${new Date().toLocaleTimeString()}`);
                  await refreshLists();
                  onNotify('Saved local version snapshot.');
                }}
                className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:underline"
              >
                <Save className="w-3 h-3" />
                <span>Save Snapshot</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await clearAllLocalStudioData();
                  await refreshLists();
                  onNotify('Cleared all local IndexedDB & localStorage Studio records.');
                }}
                className="text-[11px] text-red-400 hover:underline"
              >
                Clear Local Data
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto">
            {localProjects.map((lp) => (
              <div
                key={lp.id}
                className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                  lp.id === project.id
                    ? 'border-sky-500 bg-sky-950/30'
                    : 'border-slate-800 bg-slate-900/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onLoadProject(lp);
                    onNotify(`Loaded "${lp.name}".`);
                  }}
                  className="text-left flex-1 min-w-0"
                >
                  <p className="font-semibold text-white truncate">{lp.name}</p>
                  <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {lp.canvasWidth}×{lp.canvasHeight} · {lp.layers.length} layers · {lp.clips.length} clips
                  </p>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteLocalStudioProject(lp.id);
                    await refreshLists();
                  }}
                  className="p-1.5 rounded bg-slate-800 hover:bg-red-900/60 text-red-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {localVersions.length > 0 && (
            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-400">
                Snapshots for Current Project ({localVersions.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {localVersions.slice(0, 6).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      const restored = JSON.parse(v.snapshotJson) as StudioProjectDocument;
                      onLoadProject(restored);
                      onNotify(`Restored snapshot "${v.label}".`);
                    }}
                    className="px-2 py-1 rounded bg-slate-900 border border-slate-700 hover:border-sky-500 text-[11px] text-slate-300"
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Cloud Projects & Assets */}
        <div className="p-4 rounded-xl border border-slate-800 bg-slate-950 space-y-3">
          <h3 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
            {userId ? <Cloud className="w-4 h-4 text-emerald-400" /> : <CloudOff className="w-4 h-4 text-slate-500" />}
            <span>Firebase Cloud Sync ({cloudProjects.length})</span>
          </h3>
          {!userId ? (
            <p className="text-xs text-slate-500">
              Sign in to back up project files and version history to Firebase Cloud across devices.
            </p>
          ) : cloudProjects.length === 0 ? (
            <p className="text-xs text-slate-500">
              No projects synced yet. Click "Sync to Cloud" above to store a portable snapshot.
            </p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {cloudProjects.map((cp) => (
                <div
                  key={cp.id}
                  className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/50 flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const doc = parseImportedM2mstJson(cp.snapshotJson);
                      onLoadProject(doc);
                      onNotify(`Loaded cloud project "${cp.name}".`);
                    }}
                    className="text-left flex-1 min-w-0"
                  >
                    <p className="font-semibold text-white truncate">{cp.name}</p>
                    <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                      {cp.canvasWidth}×{cp.canvasHeight} · {cp.layerCount}L · {cp.clipCount}C
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteCloudStudioProject(userId, cp.id);
                      await refreshLists();
                      onNotify('Deleted cloud project copy.');
                    }}
                    className="p-1.5 rounded bg-slate-800 hover:bg-red-900/60 text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {cloudVersions.length > 0 && (
            <p className="text-[11px] text-emerald-400">
              {cloudVersions.length} cloud version snapshots saved for this project.
            </p>
          )}

          <div className="pt-2 border-t border-slate-800 space-y-2">
            <p className="text-[11px] font-semibold text-slate-400">
              Local Media Assets ({localAssets.length})
            </p>
            <div className="space-y-1 max-h-32 overflow-y-auto">
              {localAssets.map((a) => (
                <div
                  key={a.id}
                  className="px-2.5 py-1.5 rounded bg-slate-900/60 border border-slate-800 flex items-center justify-between text-[11px]"
                >
                  <span className="truncate text-slate-300">
                    [{a.kind.toUpperCase()}] {a.name} ({Math.round(a.sizeBytes / 1024)} KB)
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteLocalStudioAsset(a.id);
                      await refreshLists();
                    }}
                    className="text-red-400 hover:underline ml-2"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function StudioMarketplacePanel({
  project,
  entitlements,
  onChangeProject,
  onJumpToWorkspace,
  onNotify,
}: {
  project: StudioProjectDocument;
  entitlements: StudioEntitlements;
  onChangeProject: (updater: (prev: StudioProjectDocument) => StudioProjectDocument) => void;
  onJumpToWorkspace: (ws: StudioWorkspaceId) => void;
  onNotify: (msg: string) => void;
}) {
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [intensity, setIntensity] = useState<number>(project.photoAdjustments.lutIntensity || 85);

  const visibleEffects = useMemo(
    () =>
      selectedCat === 'all'
        ? STUDIO_EFFECTS_CATALOG
        : STUDIO_EFFECTS_CATALOG.filter((fx) => fx.category === selectedCat),
    [selectedCat]
  );

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-[#090d16] text-slate-100 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-sky-400" />
            <span>Templates &amp; Effects Marketplace (17 Categories)</span>
          </h2>
          <p className="text-xs text-slate-400">
            Adjust live intensity and apply any preset directly to your Photo &amp; Video workspace.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-950 text-xs">
          <span className="text-slate-300">Preview Intensity</span>
          <input
            type="range"
            min={10}
            max={100}
            value={intensity}
            onChange={(e) => setIntensity(Number(e.target.value))}
            className="w-28 accent-sky-500"
          />
          <span className="font-mono tabular-nums text-sky-400 w-9">{intensity}%</span>
        </label>
      </div>

      {/* Category Filter Strip (All 17 Categories) */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedCat('all')}
          className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
            selectedCat === 'all'
              ? 'border-sky-500 bg-sky-950/60 text-white'
              : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
          }`}
        >
          All Categories ({STUDIO_EFFECTS_CATALOG.length})
        </button>
        {STUDIO_EFFECT_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setSelectedCat(cat.id)}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
              selectedCat === cat.id
                ? 'border-sky-500 bg-sky-950/60 text-white'
                : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Effects Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {visibleEffects.map((fx) => {
          const active = project.photoAdjustments.lutPresetId === fx.id;
          const locked = fx.tier === 'pro' && !entitlements.proEffectsUnlocked;
          const swatchFilter =
            fx.cssFilterTemplate === 'none'
              ? 'none'
              : fx.cssFilterTemplate.replace(/\{I\}/g, (intensity / 100).toFixed(2));
          return (
            <div
              key={fx.id}
              className={`p-3 rounded-xl border bg-slate-950 flex flex-col justify-between space-y-2.5 ${
                active ? 'border-sky-500' : 'border-slate-800'
              }`}
            >
              <div
                className="h-24 rounded-lg border border-slate-800 relative overflow-hidden flex items-end p-2"
                style={{
                  background: 'linear-gradient(135deg, #1d4ed8, #f97316, #facc15)',
                  filter: swatchFilter,
                }}
              >
                {fx.overlayGradient && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{ background: fx.overlayGradient }}
                  />
                )}
                <span className="relative z-10 px-2 py-0.5 rounded bg-black/70 text-[10px] font-semibold text-white">
                  {fx.categoryLabel}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white truncate">{fx.name}</span>
                  <span className="text-[10px] font-mono text-amber-400 uppercase shrink-0">
                    {locked ? <Lock className="w-3 h-3 inline" /> : fx.tier}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{fx.description}</p>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (locked) {
                    onNotify(`"${fx.name}" requires M2M Pro/Enterprise.`);
                    return;
                  }
                  onChangeProject((p) => ({
                    ...p,
                    photoAdjustments: {
                      ...p.photoAdjustments,
                      lutPresetId: fx.id,
                      lutIntensity: intensity,
                    },
                  }));
                  onNotify(`Applied "${fx.name}" @ ${intensity}% intensity.`);
                }}
                className={`w-full py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-800 hover:bg-blue-700 text-slate-200 hover:text-white'
                }`}
              >
                {active && <Check className="w-3.5 h-3.5" />}
                <span>{active ? 'Active on Project' : locked ? 'Pro Effect' : 'Apply Effect'}</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Starter Templates */}
      <div className="pt-4 border-t border-slate-800 space-y-3">
        <h3 className="text-sm font-bold text-white">Ready-to-Edit Design Templates</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {STUDIO_TEMPLATES.map((tpl) => {
            const locked = tpl.tier === 'pro' && !entitlements.proEffectsUnlocked;
            return (
              <div
                key={tpl.id}
                className="p-3.5 rounded-xl border border-slate-800 bg-slate-950 space-y-2.5"
              >
                <div
                  className="h-20 rounded-lg border border-slate-800 flex items-center justify-center text-xs font-bold text-white"
                  style={{
                    backgroundColor: tpl.backgroundColor === 'transparent' ? '#0f172a' : tpl.backgroundColor,
                    borderColor: tpl.previewAccent,
                  }}
                >
                  {tpl.aspectRatio} · {tpl.width}×{tpl.height}
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white truncate">{tpl.title}</span>
                  <span className="text-[10px] font-mono text-amber-400 uppercase">{tpl.tier}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (locked) {
                      onNotify(`"${tpl.title}" requires M2M Pro/Enterprise.`);
                      return;
                    }
                    onChangeProject((prev) => ({
                      ...prev,
                      canvasWidth: tpl.width,
                      canvasHeight: tpl.height,
                      aspectRatio: tpl.aspectRatio,
                      backgroundColor: tpl.backgroundColor,
                      layers: tpl.layers.map((l, idx) => ({
                        ...l,
                        id: `lyr_mkt_${Date.now().toString(36)}_${idx}`,
                      })),
                    }));
                    onJumpToWorkspace(tpl.workspace);
                    onNotify(`Loaded template "${tpl.title}".`);
                  }}
                  className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-blue-700 text-xs font-semibold text-white"
                >
                  {locked ? 'Pro Template' : 'Use Template'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
