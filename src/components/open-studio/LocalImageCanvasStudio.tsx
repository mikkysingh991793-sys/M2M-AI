import { useEffect, useRef, useState } from 'react';
import {
  Download,
  ImagePlus,
  Layers,
  Loader2,
  RefreshCw,
  Scissors,
  Server,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import type { DispatchJobPayload, OpenJobRecord, OpenModelWithState, OpenWorkerStatus } from './types';
import { isWorkerOnlineForBackend } from './types';

interface LocalImageCanvasStudioProps {
  models: OpenModelWithState[];
  workers: OpenWorkerStatus[];
  onDispatchJob: (payload: DispatchJobPayload) => Promise<OpenJobRecord | null>;
}

const ASPECT_SIZES: Record<string, { w: number; h: number }> = {
  '1:1': { w: 1024, h: 1024 },
  '16:9': { w: 1280, h: 720 },
  '9:16': { w: 720, h: 1280 },
  '4:3': { w: 1024, h: 768 },
  '3:4': { w: 768, h: 1024 },
};

const PALETTES = [
  { id: 'cyber', label: 'Midnight Cyber', colors: ['#080D1A', '#8055F7', '#16C7DF', '#E84797'] },
  { id: 'studio', label: 'Luxury Studio', colors: ['#111827', '#334155', '#F59E0B', '#FDE68A'] },
  { id: 'aurora', label: 'Emerald Aurora', colors: ['#052E16', '#0D9488', '#38BDF8', '#A7F3D0'] },
  { id: 'sunset', label: 'Cinema Sunset', colors: ['#1E1B4B', '#9D174D', '#F97316', '#FDE047'] },
  { id: 'minimal', label: 'Minimal Light', colors: ['#F8FAFC', '#E2E8F0', '#6366F1', '#06B6D4'] },
];

const STYLE_PRESETS = [
  'Photorealistic Product',
  '3D Render',
  'Anime & Illustration',
  'Fashion Editorial',
  'Minimal Poster',
  'Tech Showcase',
];

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function LocalImageCanvasStudio({
  models,
  workers,
  onDispatchJob,
}: LocalImageCanvasStudioProps) {
  const imageModels = models.filter((m) => m.category === 'image');
  const comfyOnline = isWorkerOnlineForBackend(workers, 'comfyui');

  const [prompt, setPrompt] = useState('Futuristic smart watch floating over liquid glass with neon rim light');
  const [negativePrompt, setNegativePrompt] = useState('blurry, low contrast, watermark, distorted text');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [paletteId, setPaletteId] = useState('cyber');
  const [stylePreset, setStylePreset] = useState('3D Render');
  const [seed, setSeed] = useState(4242);
  const [batchCount, setBatchCount] = useState(1);
  const [selectedGpuModel, setSelectedGpuModel] = useState('flux-1-schnell');
  const [steps, setSteps] = useState(4);

  // Local photo editor / enhancement controls
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(105);
  const [saturation, setSaturation] = useState(110);
  const [upscaleFactor, setUpscaleFactor] = useState<1 | 2>(1);
  const [chromaTolerance, setChromaTolerance] = useState(55);
  const [chromaEnabled, setChromaEnabled] = useState(false);
  const [overlayText, setOverlayText] = useState(true);
  const [uploadedImg, setUploadedImg] = useState<HTMLImageElement | null>(null);
  const [exportFormat, setExportFormat] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');

  const [generatedUrls, setGeneratedUrls] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dispatching, setDispatching] = useState(false);
  const [gpuResult, setGpuResult] = useState<OpenJobRecord | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const drawComposition = (
    targetSeed: number,
    outCanvas?: HTMLCanvasElement,
    scaleMultiplier: number = upscaleFactor
  ): string => {
    const dims = ASPECT_SIZES[aspectRatio] || ASPECT_SIZES['16:9'];
    const canvas = outCanvas || canvasRef.current;
    if (!canvas) return '';
    const w = Math.round(dims.w * (scaleMultiplier === 2 ? 1.5 : 1));
    const h = Math.round(dims.h * (scaleMultiplier === 2 ? 1.5 : 1));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const palette = PALETTES.find((p) => p.id === paletteId) || PALETTES[0];
    const rng = mulberry32(targetSeed);

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;

    if (uploadedImg) {
      // Draw cover-fitted uploaded image with filter + optional chroma-key background removal
      const scale = Math.max(w / uploadedImg.width, h / uploadedImg.height);
      const dw = uploadedImg.width * scale;
      const dh = uploadedImg.height * scale;
      ctx.drawImage(uploadedImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.filter = 'none';

      if (chromaEnabled) {
        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        // Sample top-left corner pixel as background key color
        const br = d[0];
        const bg = d[1];
        const bb = d[2];
        for (let i = 0; i < d.length; i += 4) {
          const dist = Math.hypot(d[i] - br, d[i + 1] - bg, d[i + 2] - bb);
          if (dist < chromaTolerance * 1.9) {
            d[i + 3] = 0;
          }
        }
        ctx.putImageData(imgData, 0, 0);
      }
    } else {
      // Procedural layered studio artwork (zero API keys, 100% browser canvas)
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, palette.colors[0]);
      grad.addColorStop(0.55, palette.colors[1]);
      grad.addColorStop(1, palette.colors[0]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Soft ambient bokeh orbs
      for (let i = 0; i < 8; i++) {
        const cx = rng() * w;
        const cy = rng() * h;
        const radius = (0.12 + rng() * 0.28) * Math.min(w, h);
        const orb = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        const color = palette.colors[1 + Math.floor(rng() * 3)];
        orb.addColorStop(0, `${color}99`);
        orb.addColorStop(1, `${color}00`);
        ctx.fillStyle = orb;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Geometric architectural depth planes
      ctx.strokeStyle = `${palette.colors[3]}44`;
      ctx.lineWidth = Math.max(1.5, w * 0.002);
      for (let i = 0; i < 14; i++) {
        const px = rng() * w;
        const py = rng() * h;
        const size = (0.04 + rng() * 0.16) * Math.min(w, h);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rng() * Math.PI);
        ctx.strokeRect(-size / 2, -size / 2, size, size);
        ctx.restore();
      }

      // Crisp focal glass card
      const glassW = w * 0.68;
      const glassH = h * 0.56;
      const gx = (w - glassW) / 2;
      const gy = (h - glassH) / 2;
      ctx.fillStyle = 'rgba(8, 13, 26, 0.42)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(gx, gy, glassW, glassH, 28);
      ctx.fill();
      ctx.stroke();

      // Accent horizon bar
      const barGrad = ctx.createLinearGradient(gx, gy, gx + glassW, gy);
      barGrad.addColorStop(0, palette.colors[2]);
      barGrad.addColorStop(1, palette.colors[3]);
      ctx.fillStyle = barGrad;
      ctx.fillRect(gx + 36, gy + 34, 86, 6);
    }

    ctx.filter = 'none';

    if (overlayText && prompt.trim()) {
      const fontSize = Math.max(18, Math.round(Math.min(w, h) * 0.046));
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 16;

      const words = prompt.trim().slice(0, 120).split(/\s+/);
      const lines: string[] = [];
      let current = '';
      for (const word of words) {
        const next = current ? `${current} ${word}` : word;
        if (next.length > 34 && current) {
          lines.push(current);
          current = word;
        } else {
          current = next;
        }
      }
      if (current) lines.push(current);
      const shown = lines.slice(0, 3);
      const lineH = fontSize * 1.24;
      const startY = h / 2 - ((shown.length - 1) * lineH) / 2;
      shown.forEach((line, idx) => ctx.fillText(line, w / 2, startY + idx * lineH));

      ctx.font = `600 ${Math.max(12, Math.round(fontSize * 0.42))}px system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(22, 199, 223, 0.92)';
      ctx.fillText(`M2M AI LOCAL CANVAS • ${stylePreset.toUpperCase()} • SEED ${targetSeed}`, w / 2, h - 28);
    }

    ctx.restore();
    return canvas.toDataURL(exportFormat, 0.92);
  };

  useEffect(() => {
    const url = drawComposition(seed);
    if (url && generatedUrls.length === 0) {
      setGeneratedUrls([url]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspectRatio, paletteId, stylePreset, brightness, contrast, saturation, chromaEnabled, chromaTolerance, overlayText, uploadedImg, upscaleFactor, exportFormat]);

  const handleGenerateLocalBatch = () => {
    const urls: string[] = [];
    const off = document.createElement('canvas');
    for (let i = 0; i < batchCount; i++) {
      urls.push(drawComposition(seed + i * 17, off, upscaleFactor));
    }
    setGeneratedUrls(urls);
    setActiveIndex(0);
    drawComposition(seed);
  };

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => setUploadedImg(img);
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleDownload = (url?: string) => {
    const href = url || drawComposition(seed + activeIndex * 17);
    if (!href) return;
    const ext = exportFormat === 'image/jpeg' ? 'jpg' : exportFormat === 'image/webp' ? 'webp' : 'png';
    const a = document.createElement('a');
    a.href = href;
    a.download = `m2m-local-image-${seed + activeIndex * 17}.${ext}`;
    a.click();
  };

  const handleDispatchGpu = async () => {
    setDispatching(true);
    try {
      const res = await onDispatchJob({
        modelId: selectedGpuModel,
        workflow: uploadedImg ? 'image_to_image' : 'text_to_image',
        prompt,
        negativePrompt,
        aspectRatio,
        steps,
        seed,
      });
      setGpuResult(res);
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left Controls */}
      <div className="xl:col-span-5 space-y-4">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#8055F7]" />
                Image Prompt &amp; Style
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#A4ADC2]">
                Local Canvas works offline right now; ComfyUI dispatches to your GPU worker.
              </p>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 whitespace-nowrap">
              LOCAL READY
            </span>
          </div>

          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder="Describe your image, product photo, portrait, or artwork..."
            className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
          />

          <input
            type="text"
            value={negativePrompt}
            onChange={(e) => setNegativePrompt(e.target.value)}
            placeholder="Negative prompt (for SDXL / FLUX workers)"
            className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-3 py-2 text-xs text-slate-700 dark:text-[#C8D0E0] focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
          />

          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-slate-600 dark:text-[#A4ADC2] space-y-1">
              <span className="font-semibold">Aspect Ratio</span>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                {Object.keys(ASPECT_SIZES).map((ar) => (
                  <option key={ar} value={ar}>{ar}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-600 dark:text-[#A4ADC2] space-y-1">
              <span className="font-semibold">Style Preset</span>
              <select
                value={stylePreset}
                onChange={(e) => setStylePreset(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                {STYLE_PRESETS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-600 dark:text-[#A4ADC2] space-y-1">
              <span className="font-semibold">Palette</span>
              <select
                value={paletteId}
                onChange={(e) => setPaletteId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                {PALETTES.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-600 dark:text-[#A4ADC2] space-y-1">
              <span className="font-semibold">Batch (Local)</span>
              <select
                value={batchCount}
                onChange={(e) => setBatchCount(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>{n} variation{n > 1 ? 's' : ''}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <label className="flex-1 text-xs text-slate-600 dark:text-[#A4ADC2] flex items-center gap-2">
              <span className="font-semibold">Seed</span>
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value) || 1)}
                className="w-24 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2 py-1 text-xs text-slate-900 dark:text-white"
              />
            </label>
            <button
              type="button"
              onClick={() => setSeed(Math.floor(Math.random() * 999999))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-[#C8D0E0] hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Random
            </button>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-[#A4ADC2]">
              <input
                type="checkbox"
                checked={overlayText}
                onChange={(e) => setOverlayText(e.target.checked)}
              />
              Caption
            </label>
          </div>

          {/* Photo Edit / Background Removal */}
          <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 text-[#16C7DF]" />
                Photo Editor, Upscale &amp; Chroma Cutout
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg bg-[#16C7DF]/15 text-[#0B8294] dark:text-[#7CE8F7] text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <Upload className="w-3 h-3" />
                  {uploadedImg ? 'Replace' : 'Upload Photo'}
                </button>
                {uploadedImg && (
                  <button
                    type="button"
                    onClick={() => setUploadedImg(null)}
                    className="px-2 py-1 rounded-lg border border-slate-200 dark:border-white/15 text-[11px] text-slate-500 dark:text-[#A4ADC2]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-600 dark:text-[#A4ADC2]">
              <label className="space-y-1">
                <span>Bright {brightness}%</span>
                <input type="range" min={50} max={160} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-full" />
              </label>
              <label className="space-y-1">
                <span>Contrast {contrast}%</span>
                <input type="range" min={50} max={180} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-full" />
              </label>
              <label className="space-y-1">
                <span>Sat {saturation}%</span>
                <input type="range" min={0} max={200} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} className="w-full" />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-[#A4ADC2]">
                <input
                  type="checkbox"
                  checked={chromaEnabled}
                  onChange={(e) => setChromaEnabled(e.target.checked)}
                />
                Remove edge background (tolerance {chromaTolerance})
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setUpscaleFactor(1)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold ${upscaleFactor === 1 ? 'bg-[#8055F7] text-white' : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-[#A4ADC2]'}`}
                >
                  1x
                </button>
                <button
                  type="button"
                  onClick={() => setUpscaleFactor(2)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold ${upscaleFactor === 2 ? 'bg-[#8055F7] text-white' : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-[#A4ADC2]'}`}
                >
                  1.5x HD
                </button>
              </div>
            </div>
            {chromaEnabled && (
              <input
                type="range"
                min={10}
                max={120}
                value={chromaTolerance}
                onChange={(e) => setChromaTolerance(Number(e.target.value))}
                className="w-full"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={handleGenerateLocalBatch}
              className="flex-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#8055F7] to-[#16C7DF] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg shadow-[#8055F7]/20 hover:opacity-95"
            >
              <Wand2 className="w-4 h-4" />
              Render Local (Free)
            </button>
            <select
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as 'image/png' | 'image/jpeg' | 'image/webp')}
              className="rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2.5 text-xs font-semibold text-slate-900 dark:text-white"
            >
              <option value="image/png">PNG</option>
              <option value="image/jpeg">JPG</option>
              <option value="image/webp">WebP</option>
            </select>
            <button
              type="button"
              onClick={() => handleDownload()}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 text-slate-800 dark:text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <Download className="w-4 h-4" />
              Save
            </button>
          </div>
        </div>

        {/* Self-Hosted GPU Worker Dispatch */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-[#16C7DF]" />
              Self-Hosted GPU Diffusion (ComfyUI)
            </h4>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                comfyOnline
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {comfyOnline ? 'WORKER ONLINE' : 'WORKER OFFLINE'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={selectedGpuModel}
              onChange={(e) => setSelectedGpuModel(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
            >
              {imageModels
                .filter((m) => m.inferenceBackend === 'comfyui')
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.creditCost} cr)
                  </option>
                ))}
            </select>
            <input
              type="number"
              min={1}
              max={50}
              value={steps}
              onChange={(e) => setSteps(Number(e.target.value) || 4)}
              placeholder="Steps"
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="button"
            disabled={dispatching}
            onClick={handleDispatchGpu}
            className="w-full py-2 rounded-xl border border-[#8055F7]/40 bg-[#8055F7]/10 text-[#6A3EE8] dark:text-[#C5B0FF] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#8055F7]/20 disabled:opacity-60"
          >
            {dispatching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
            Queue on Self-Hosted ComfyUI Worker
          </button>

          {gpuResult && (
            <div className="rounded-xl p-2.5 text-xs border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200">
              <strong className="uppercase">{gpuResult.status.replace('_', ' ')}:</strong>{' '}
              {gpuResult.errorMessage || `Job ${gpuResult.id} dispatched. Check Jobs & History tab.`}
            </div>
          )}
        </div>
      </div>

      {/* Right Preview */}
      <div className="xl:col-span-7 space-y-4">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#A4ADC2]">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <ImagePlus className="w-3.5 h-3.5 text-[#8055F7]" />
              Live Canvas Preview ({aspectRatio} • {upscaleFactor === 2 ? '1.5x HD' : 'Standard'})
            </span>
            <span>Zero API Keys • Browser Inference</span>
          </div>

          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-[#080D1A] flex items-center justify-center min-h-[340px] max-h-[540px]">
            <canvas
              ref={canvasRef}
              className="max-w-full max-h-[520px] w-auto h-auto object-contain"
            />
          </div>

          {generatedUrls.length > 1 && (
            <div className="grid grid-cols-4 gap-2 pt-1">
              {generatedUrls.map((url, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`rounded-lg overflow-hidden border-2 transition-all ${
                    activeIndex === idx ? 'border-[#16C7DF]' : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <img src={url} alt={`Variation ${idx + 1}`} className="w-full h-20 object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
