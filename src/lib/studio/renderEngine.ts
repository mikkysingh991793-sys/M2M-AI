import type {
  ExportResolutionId,
  StudioExportPreset,
  StudioProjectDocument,
} from '../../../shared/studioProject';
import {
  applyStudioPixelPipeline,
  parseCubeLutFile,
  type ParsedCubeLut,
} from './colorPipeline';

export interface RenderQueueJob {
  id: string;
  projectName: string;
  preset: StudioExportPreset;
  status: 'queued' | 'rendering' | 'encoding' | 'completed' | 'failed' | 'canceled';
  progressPct: number;
  stageLabel: string;
  estimatedBytes: number;
  outputBytes?: number;
  outputUrl?: string;
  outputFilename?: string;
  engineNotes?: string;
  error?: string;
  createdAtIso: string;
}

export const RESOLUTION_HEIGHT_MAP: Record<ExportResolutionId, number> = {
  '480p': 480,
  '720p': 720,
  '1080p': 1080,
  '1440p': 1440,
  '4k': 2160,
};

export function computeExportDimensions(
  aspectWidth: number,
  aspectHeight: number,
  resolution: ExportResolutionId,
  maxAllowedHeight: number
): { width: number; height: number; clampedToPlanLimit: boolean } {
  const requestedH = RESOLUTION_HEIGHT_MAP[resolution] || 1080;
  const clamped = requestedH > maxAllowedHeight;
  const targetH = Math.min(requestedH, maxAllowedHeight);
  const ratio = aspectWidth / Math.max(1, aspectHeight);
  let targetW = Math.round((targetH * ratio) / 2) * 2;
  let safeH = Math.round(targetH / 2) * 2;
  targetW = Math.max(320, targetW);
  safeH = Math.max(240, safeH);
  return { width: targetW, height: safeH, clampedToPlanLimit: clamped };
}

export function estimateExportSizeBytes(
  project: StudioProjectDocument,
  preset: StudioExportPreset,
  maxAllowedHeight: number
): number {
  const dims = computeExportDimensions(
    project.canvasWidth,
    project.canvasHeight,
    preset.resolution,
    maxAllowedHeight
  );
  if (preset.format === 'png' || preset.format === 'jpeg' || preset.format === 'webp') {
    const px = dims.width * dims.height;
    const bpp = preset.format === 'png' ? 1.4 : preset.quality === 'master' ? 0.48 : 0.25;
    return Math.round(px * bpp);
  }
  const dur = Math.max(2, project.durationSec);
  if (preset.format === 'wav') {
    return Math.round(dur * 48000 * 2 * 2);
  }
  const qualityScale =
    preset.quality === 'draft'
      ? 0.55
      : preset.quality === 'standard'
        ? 0.85
        : preset.quality === 'high'
          ? 1.25
          : 2.1;
  const videoMbps = ((dims.width * dims.height) / (1920 * 1080)) * 5.2 * (preset.fps / 30) * qualityScale;
  const audioMbps = preset.audioBitrateKbps / 1000;
  return Math.round(((videoMbps + audioMbps) * 1_000_000 * dur) / 8);
}

export function detectHardwareRenderSupport() {
  const hasWebCodecs = typeof window !== 'undefined' && 'VideoEncoder' in window;
  const hasMediaRecorder = typeof window !== 'undefined' && 'MediaRecorder' in window;
  const hasWorker = typeof window !== 'undefined' && 'Worker' in window;
  const hasAudioWork = typeof window !== 'undefined' && 'OfflineAudioContext' in window;
  const hasCanvas = typeof document !== 'undefined';
  return { hasWebCodecs, hasMediaRecorder, hasWorker, hasAudioWork, hasCanvas };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load layer image asset.'));
    img.src = src;
  });
}

export async function renderStillProjectCanvas(
  project: StudioProjectDocument,
  targetW: number,
  targetH: number,
  options?: { transparentBg?: boolean; activeEffectId?: string; cubeLutText?: string }
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D Canvas context unavailable.');

  const scaleX = targetW / Math.max(1, project.canvasWidth);
  const scaleY = targetH / Math.max(1, project.canvasHeight);

  if (!options?.transparentBg && project.backgroundColor && project.backgroundColor !== 'transparent') {
    ctx.fillStyle = project.backgroundColor;
    ctx.fillRect(0, 0, targetW, targetH);
  }

  for (const layer of project.layers) {
    if (!layer.visible) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
    ctx.globalCompositeOperation = (layer.blendMode || 'source-over') as GlobalCompositeOperation;

    const lx = layer.x * scaleX;
    const ly = layer.y * scaleY;
    const lw = layer.width * scaleX;
    const lh = layer.height * scaleY;

    if (layer.rotation) {
      ctx.translate(lx + lw / 2, ly + lh / 2);
      ctx.rotate((layer.rotation * Math.PI) / 180);
      ctx.translate(-(lx + lw / 2), -(ly + lh / 2));
    }

    if (layer.kind === 'image' && layer.src && !layer.src.startsWith('asset://')) {
      try {
        const img = await loadImageElement(layer.src);
        ctx.drawImage(img, lx, ly, lw, lh);
      } catch {
        // Skip broken image gracefully
      }
    } else if (layer.kind === 'shape') {
      ctx.fillStyle = layer.fill || '#38bdf8';
      if (layer.stroke) {
        ctx.strokeStyle = layer.stroke;
        ctx.lineWidth = (layer.strokeWidth || 2) * scaleX;
      }
      if (layer.shapeType === 'circle') {
        ctx.beginPath();
        ctx.ellipse(lx, ly, lw / 2, lh / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        if (layer.stroke) ctx.stroke();
      } else if (layer.shapeType === 'polygon') {
        const sides = 6;
        const r = Math.min(lw, lh) / 2;
        ctx.beginPath();
        for (let i = 0; i < sides; i++) {
          const ang = (i * 2 * Math.PI) / sides - Math.PI / 2;
          const px = lx + r * Math.cos(ang);
          const py = ly + r * Math.sin(ang);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        if (layer.stroke) ctx.stroke();
      } else {
        const rad = (layer.cornerRadius || 0) * scaleX;
        ctx.beginPath();
        ctx.roundRect(lx, ly, lw, lh, rad);
        ctx.fill();
        if (layer.stroke) ctx.stroke();
      }
    } else if (layer.kind === 'text' && layer.text) {
      const fSize = (layer.fontSize || 48) * scaleX;
      const weight = layer.fontStyle?.includes('bold') ? 'bold ' : '';
      const italic = layer.fontStyle?.includes('italic') ? 'italic ' : '';
      ctx.font = `${italic}${weight}${fSize}px ${layer.fontFamily || 'Inter, system-ui, sans-serif'}`;
      ctx.fillStyle = layer.fill || '#ffffff';
      if (layer.shadowColor) {
        ctx.shadowColor = layer.shadowColor;
        ctx.shadowBlur = (layer.shadowBlur || 0) * scaleX;
      }
      const lines = layer.text.split('\n');
      const align = layer.align || 'left';
      ctx.textAlign = align;
      const drawX = align === 'center' ? lx + lw / 2 : align === 'right' ? lx + lw : lx;
      lines.forEach((line, idx) => {
        const drawY = ly + fSize * (idx + 0.9);
        if (layer.stroke && layer.strokeWidth) {
          ctx.strokeStyle = layer.stroke;
          ctx.lineWidth = layer.strokeWidth * scaleX;
          ctx.strokeText(line, drawX, drawY);
        }
        ctx.fillText(line, drawX, drawY);
      });
    }
    ctx.restore();
  }

  // Draw freehand brush / clone / healing / eraser strokes
  for (const stroke of project.brushStrokes) {
    if (stroke.points.length < 4) continue;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke.size * scaleX;
    ctx.globalAlpha = stroke.opacity;
    if (stroke.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = '#000000';
    } else {
      ctx.strokeStyle = stroke.color;
    }
    ctx.beginPath();
    ctx.moveTo(stroke.points[0] * scaleX, stroke.points[1] * scaleY);
    for (let i = 2; i < stroke.points.length; i += 2) {
      ctx.lineTo(stroke.points[i] * scaleX, stroke.points[i + 1] * scaleY);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Apply non-destructive pixel pipeline (color grading, curves, LUT, vignette, sharpen)
  let cubeLut: ParsedCubeLut | null = null;
  if (options?.cubeLutText) {
    try {
      cubeLut = parseCubeLutFile(options.cubeLutText);
    } catch {
      cubeLut = null;
    }
  }
  const hasPixelEdits =
    Object.entries(project.photoAdjustments).some(([k, v]) =>
      k === 'lutPresetId' ? v !== 'none' : k === 'lutIntensity' ? false : Number(v) !== 0
    ) ||
    Boolean(cubeLut) ||
    Boolean(options?.activeEffectId && options.activeEffectId !== 'none');

  if (hasPixelEdits) {
    const imgData = ctx.getImageData(0, 0, targetW, targetH);
    const processed = applyStudioPixelPipeline(imgData, project.photoAdjustments, project.colorGrading, {
      cubeLut,
      effectId: options?.activeEffectId || project.photoAdjustments.lutPresetId,
      effectIntensityPct: project.photoAdjustments.lutIntensity,
    });
    ctx.putImageData(processed, 0, 0);
  }

  return canvas;
}

function encodeWavFromAudioBuffer(buffer: AudioBuffer): Blob {
  const numCh = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const dataSize = length * numCh * 2;
  const wavBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(wavBuffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([wavBuffer], { type: 'audio/wav' });
}

export async function renderAudioMixToWavBlob(project: StudioProjectDocument): Promise<Blob> {
  const durationSec = Math.max(2, Math.min(120, project.durationSec));
  const sampleRate = 48000;
  const offline = new OfflineAudioContext(2, Math.round(durationSec * sampleRate), sampleRate);

  const audioClips = project.clips.filter((c) => c.kind === 'audio' && c.src && !c.muted);
  let decodedAny = false;

  for (const clip of audioClips) {
    const track = project.tracks.find((t) => t.id === clip.trackId);
    if (track?.muted) continue;
    try {
      const resp = await fetch(clip.src!);
      const arr = await resp.arrayBuffer();
      const decoded = await offline.decodeAudioData(arr);
      const srcNode = offline.createBufferSource();
      srcNode.buffer = decoded;
      srcNode.playbackRate.value = Math.max(0.25, Math.min(4, clip.speed || 1));

      const gainNode = offline.createGain();
      gainNode.gain.value = (clip.volume ?? 1) * (track?.gain ?? 1);

      srcNode.connect(gainNode);
      gainNode.connect(offline.destination);
      srcNode.start(Math.max(0, clip.startTimeSec), Math.max(0, clip.trimInSec), Math.max(0.1, clip.durationSec));
      decodedAny = true;
    } catch {
      // Skip unreadable audio URL
    }
  }

  // If project has no audio files yet, render subtle clean studio reference tone/ambience markers so WAV export is valid
  if (!decodedAny) {
    const osc = offline.createOscillator();
    const gain = offline.createGain();
    osc.type = 'sine';
    osc.frequency.value = 220;
    gain.gain.setValueAtTime(0.0001, 0);
    osc.connect(gain);
    gain.connect(offline.destination);
    osc.start(0);
    osc.stop(Math.min(1, durationSec));
  }

  const rendered = await offline.startRendering();
  return encodeWavFromAudioBuffer(rendered);
}

export async function runStudioRenderJob(params: {
  jobId: string;
  project: StudioProjectDocument;
  preset: StudioExportPreset;
  maxAllowedHeight: number;
  cubeLutText?: string;
  signal: AbortSignal;
  onProgress: (pct: number, stage: string) => void;
}): Promise<{ blob: Blob; filename: string; engineNotes: string }> {
  const { project, preset, maxAllowedHeight, onProgress, signal, jobId } = params;
  const dims = computeExportDimensions(
    project.canvasWidth,
    project.canvasHeight,
    preset.resolution,
    maxAllowedHeight
  );
  const safeBaseName =
    project.name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) ||
    'm2m_studio_export';

  if (preset.format === 'png' || preset.format === 'jpeg' || preset.format === 'webp') {
    onProgress(35, `Compositing ${dims.width}x${dims.height} layers...`);
    const canvas = await renderStillProjectCanvas(project, dims.width, dims.height, {
      transparentBg: preset.format === 'png' && project.backgroundColor === 'transparent',
      cubeLutText: params.cubeLutText,
    });
    if (signal.aborted) throw new Error('Render canceled.');
    onProgress(85, `Encoding ${preset.format.toUpperCase()}...`);
    const mime =
      preset.format === 'png'
        ? 'image/png'
        : preset.format === 'webp'
          ? 'image/webp'
          : 'image/jpeg';
    const qualityNum = preset.quality === 'draft' ? 0.72 : preset.quality === 'standard' ? 0.85 : 0.94;
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Image encoding returned empty blob.'))),
        mime,
        qualityNum
      );
    });
    onProgress(100, 'Export ready');
    return {
      blob,
      filename: `${safeBaseName}_${dims.height}p.${preset.format}`,
      engineNotes: `Local Canvas 2D (${dims.width}x${dims.height})`,
    };
  }

  if (preset.format === 'wav') {
    onProgress(40, 'Mixing multitrack audio @ 48 kHz PCM...');
    const wavBlob = await renderAudioMixToWavBlob(project);
    if (signal.aborted) throw new Error('Render canceled.');
    onProgress(100, 'WAV audio master ready');
    return {
      blob: wavBlob,
      filename: `${safeBaseName}_master.wav`,
      engineNotes: 'OfflineAudioContext 48kHz 16-bit PCM',
    };
  }

  // Video render (WebM compositor -> optional FFmpeg.wasm MP4 worker transcode)
  onProgress(12, `Preparing ${dims.width}x${dims.height} timeline compositor...`);
  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D Canvas unavailable for video export.');

  // Pre-render base still layers
  const basePlate = await renderStillProjectCanvas(project, dims.width, dims.height, {
    cubeLutText: params.cubeLutText,
  });

  // Preload image clip bitmaps
  const imageMap = new Map<string, HTMLImageElement>();
  for (const clip of project.clips) {
    if ((clip.kind === 'image' || clip.kind === 'video') && clip.src && !clip.src.startsWith('asset://')) {
      try {
        imageMap.set(clip.id, await loadImageElement(clip.src));
      } catch {
        // Ignore broken image clip
      }
    }
  }

  const stream = canvas.captureStream(preset.fps);
  const mimeCandidate = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const bpsMap: Record<string, number> = {
    draft: 1_800_000,
    standard: 3_500_000,
    high: 6_500_000,
    master: 12_000_000,
  };
  const recorder = new MediaRecorder(stream, {
    mimeType: mimeCandidate,
    videoBitsPerSecond: bpsMap[preset.quality] || 5_000_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const durationMs = Math.max(2000, Math.min(45000, project.durationSec * 1000));
  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    recorder.onerror = () => reject(new Error('MediaRecorder encoding failed.'));
  });

  recorder.start(250);
  const startPerf = performance.now();

  await new Promise<void>((resolve, reject) => {
    const tick = () => {
      if (signal.aborted) {
        try {
          recorder.stop();
        } catch {
          // Ignore
        }
        reject(new Error('Render canceled.'));
        return;
      }
      const elapsedMs = performance.now() - startPerf;
      const tSec = elapsedMs / 1000;
      const pct = Math.min(68, 15 + Math.round((elapsedMs / durationMs) * 53));
      onProgress(pct, `Compositing timeline ${tSec.toFixed(1)}s / ${(durationMs / 1000).toFixed(1)}s`);

      ctx.clearRect(0, 0, dims.width, dims.height);
      ctx.drawImage(basePlate, 0, 0);

      // Draw active timeline clips at time tSec
      for (const clip of project.clips) {
        if (tSec < clip.startTimeSec || tSec > clip.startTimeSec + clip.durationSec) continue;
        const track = project.tracks.find((tr) => tr.id === clip.trackId);
        if (track?.muted) continue;

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, clip.opacity));
        const img = imageMap.get(clip.id);
        if (img) {
          const sx = (dims.width / Math.max(1, project.canvasWidth)) * (clip.scale || 1);
          const drawW = dims.width * 0.65 * (clip.scale || 1);
          const drawH = (img.height / Math.max(1, img.width)) * drawW;
          const drawX = (clip.x / Math.max(1, project.canvasWidth)) * dims.width - drawW / 2;
          const drawY = (clip.y / Math.max(1, project.canvasHeight)) * dims.height - drawH / 2;
          void sx;
          ctx.drawImage(img, drawX, drawY, drawW, drawH);
        }

        if ((clip.kind === 'text' || clip.kind === 'subtitle') && clip.text) {
          const textToDraw = clip.subtitleTranslatedText || clip.text;
          const fontSize = Math.round(dims.height * 0.044);
          ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          const textWidth = Math.min(dims.width * 0.86, ctx.measureText(textToDraw).width + 40);
          const boxX = (dims.width - textWidth) / 2;
          const boxY = dims.height * 0.82;
          ctx.fillStyle = clip.textBgColor || 'rgba(15,23,42,0.78)';
          ctx.beginPath();
          ctx.roundRect(boxX, boxY, textWidth, fontSize * 1.8, 10);
          ctx.fill();
          ctx.fillStyle = clip.textColor || '#ffffff';
          ctx.fillText(textToDraw, dims.width / 2, boxY + fontSize * 1.2, dims.width * 0.82);
        }
        ctx.restore();
      }

      if (elapsedMs >= durationMs) {
        recorder.stop();
        resolve();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const webmBlob = await stopPromise;

  if (preset.format === 'webm' || !preset.preferWorkerFfmpeg) {
    onProgress(100, 'WebM video export ready');
    return {
      blob: webmBlob,
      filename: `${safeBaseName}_${dims.height}p.webm`,
      engineNotes: `Hardware Canvas + MediaRecorder (${dims.width}x${dims.height} @ ${preset.fps}fps)`,
    };
  }

  // Transcode WebM -> MP4 inside dedicated Web Worker via @ffmpeg/ffmpeg
  try {
    const worker = new Worker(new URL('../../workers/ffmpegRenderWorker.ts', import.meta.url), {
      type: 'module',
    });
    const inputBytes = new Uint8Array(await webmBlob.arrayBuffer());

    const mp4Blob = await new Promise<Blob>((resolve, reject) => {
      const onAbort = () => {
        worker.postMessage({ type: 'cancel' });
        worker.terminate();
        reject(new Error('Render canceled.'));
      };
      signal.addEventListener('abort', onAbort, { once: true });

      worker.onmessage = (ev: MessageEvent<{
        type: 'status' | 'progress' | 'done' | 'error';
        stage?: string;
        progress?: number;
        bytes?: Uint8Array;
        mimeType?: string;
        error?: string;
      }>) => {
        const msg = ev.data;
        if (msg.type === 'status') {
          onProgress(Math.max(70, Math.min(96, 70 + Math.round((msg.progress || 0) * 0.28))), msg.stage || 'FFmpeg worker encoding...');
        } else if (msg.type === 'progress') {
          onProgress(Math.max(72, Math.min(98, 72 + Math.round((msg.progress || 0) * 0.26))), `FFmpeg MP4 encoding (${msg.progress || 0}%)...`);
        } else if (msg.type === 'done' && msg.bytes) {
          signal.removeEventListener('abort', onAbort);
          worker.terminate();
          const copyBuffer = new Uint8Array(msg.bytes).buffer;
          resolve(new Blob([copyBuffer], { type: msg.mimeType || 'video/mp4' }));
        } else if (msg.type === 'error') {
          signal.removeEventListener('abort', onAbort);
          worker.terminate();
          reject(new Error(msg.error || 'FFmpeg MP4 transcode error.'));
        }
      };

      worker.onerror = (err) => {
        signal.removeEventListener('abort', onAbort);
        worker.terminate();
        reject(new Error(err.message || 'FFmpeg Web Worker failed to start.'));
      };

      worker.postMessage({
        type: 'transcode',
        jobId,
        inputBytes,
        inputExt: 'webm',
        outputFormat: 'mp4',
        width: dims.width,
        height: dims.height,
        fps: preset.fps,
        quality: preset.quality,
        audioBitrateKbps: preset.audioBitrateKbps,
      });
    });

    onProgress(100, 'MP4 video export ready');
    return {
      blob: mp4Blob,
      filename: `${safeBaseName}_${dims.height}p.mp4`,
      engineNotes: `FFmpeg.wasm Web Worker H.264 MP4 (${dims.width}x${dims.height} @ ${preset.fps}fps)`,
    };
  } catch (ffmpegErr) {
    if (signal.aborted) throw ffmpegErr;
    // Honest graceful fallback to crisp recorded WebM if FFmpeg CDN core is blocked/offline
    onProgress(100, 'Export ready (WebM fallback)');
    return {
      blob: webmBlob,
      filename: `${safeBaseName}_${dims.height}p.webm`,
      engineNotes: `WebM fallback (${
        ffmpegErr instanceof Error ? ffmpegErr.message : 'FFmpeg CDN unavailable'
      })`,
    };
  }
}
