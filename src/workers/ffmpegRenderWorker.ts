import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';

export interface WorkerTranscodeMessage {
  type: 'transcode';
  jobId: string;
  inputBytes: Uint8Array;
  inputExt: string;
  outputFormat: 'mp4' | 'webm' | 'wav';
  width: number;
  height: number;
  fps: number;
  quality: 'draft' | 'standard' | 'high' | 'master';
  audioBitrateKbps: number;
}

export interface WorkerCancelMessage {
  type: 'cancel';
}

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoaded = false;
let activeAbort = false;

async function ensureFfmpegLoaded(jobId: string): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegLoaded) {
    return ffmpegInstance;
  }
  const ff = new FFmpeg();
  ff.on('progress', ({ progress }) => {
    self.postMessage({
      type: 'progress',
      jobId,
      progress: Math.max(0, Math.min(99, Math.round(progress * 100))),
    });
  });

  // Load FFmpeg WASM core lazily on-demand from CDN so production bundle stays minimal (<250MB)
  const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
  const coreURL = await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript');
  const wasmURL = await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm');
  await ff.load({ coreURL, wasmURL });
  ffmpegInstance = ff;
  ffmpegLoaded = true;
  return ff;
}

self.onmessage = async (event: MessageEvent<WorkerTranscodeMessage | WorkerCancelMessage>) => {
  const payload = event.data;
  if (payload.type === 'cancel') {
    activeAbort = true;
    try {
      ffmpegInstance?.terminate();
    } catch {
      // Ignore
    }
    ffmpegInstance = null;
    ffmpegLoaded = false;
    return;
  }

  activeAbort = false;
  const { jobId, inputBytes, inputExt, outputFormat, width, height, fps, quality, audioBitrateKbps } = payload;

  try {
    self.postMessage({ type: 'status', jobId, stage: 'Loading FFmpeg.wasm worker core...', progress: 8 });
    const ff = await ensureFfmpegLoaded(jobId);
    if (activeAbort) {
      throw new Error('Render canceled by user.');
    }

    const inName = `input_${jobId}.${inputExt}`;
    const outName = `output_${jobId}.${outputFormat}`;
    await ff.writeFile(inName, inputBytes);

    const crfMap: Record<string, string> = {
      draft: '28',
      standard: '23',
      high: '18',
      master: '14',
    };
    const crf = crfMap[quality] || '20';

    const args: string[] = ['-i', inName];
    if (outputFormat === 'wav') {
      args.push('-vn', '-acodec', 'pcm_s16le', '-ar', '48000', '-ac', '2', outName);
    } else if (outputFormat === 'webm') {
      args.push(
        '-vf',
        `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`,
        '-r',
        String(fps),
        '-c:v',
        'libvpx',
        '-crf',
        crf,
        '-b:v',
        '0',
        '-c:a',
        'libopus',
        '-b:a',
        `${audioBitrateKbps}k`,
        outName
      );
    } else {
      args.push(
        '-vf',
        `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`,
        '-r',
        String(fps),
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        crf,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        `${audioBitrateKbps}k`,
        '-movflags',
        '+faststart',
        outName
      );
    }

    self.postMessage({ type: 'status', jobId, stage: `Encoding ${outputFormat.toUpperCase()} (${width}x${height} @ ${fps}fps)...`, progress: 22 });
    const exitCode = await ff.exec(args);
    if (exitCode !== 0) {
      throw new Error(`FFmpeg worker exited with code ${exitCode}.`);
    }

    const outData = await ff.readFile(outName);
    try {
      await ff.deleteFile(inName);
      await ff.deleteFile(outName);
    } catch {
      // Non-fatal cleanup
    }

    const bytes = outData instanceof Uint8Array ? outData : new TextEncoder().encode(String(outData));
    self.postMessage({
      type: 'done',
      jobId,
      bytes,
      mimeType:
        outputFormat === 'mp4'
          ? 'video/mp4'
          : outputFormat === 'webm'
            ? 'video/webm'
            : 'audio/wav',
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      jobId,
      error: err instanceof Error ? err.message : 'FFmpeg worker render failed.',
    });
  }
};
