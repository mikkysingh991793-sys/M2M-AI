import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { GeneratedEpisodeScript } from '../../shared/storyverseCatalog';

export async function decodeAudioPeaks(
  blob: Blob,
  barCount = 120
): Promise<{ peaks: number[]; durationSec: number }> {
  const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  try {
    const buf = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(buf);
    const channelData = audioBuffer.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(channelData.length / barCount));
    const peaks: number[] = [];
    for (let i = 0; i < barCount; i++) {
      let max = 0;
      const start = i * blockSize;
      const end = Math.min(channelData.length, start + blockSize);
      for (let j = start; j < end; j++) {
        const val = Math.abs(channelData[j]);
        if (val > max) max = val;
      }
      peaks.push(Math.max(0.04, Math.min(1, max)));
    }
    return { peaks, durationSec: audioBuffer.duration };
  } finally {
    await ctx.close().catch(() => {});
  }
}

export function drawWaveformCanvas(
  canvas: HTMLCanvasElement,
  peaks: number[],
  progressRatio: number,
  accentColor = '#8055F7',
  secondaryColor = '#16C7DF'
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 600;
  const height = canvas.clientHeight || 84;
  if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  // Subtle midline
  ctx.fillStyle = 'rgba(148,163,184,0.16)';
  ctx.fillRect(0, height / 2 - 0.5, width, 1);

  const count = Math.max(1, peaks.length);
  const gap = 2;
  const barW = Math.max(1.5, (width - gap * count) / count);
  const midY = height / 2;

  for (let i = 0; i < count; i++) {
    const ratio = i / count;
    const amp = Math.max(0.06, peaks[i] || 0.06);
    const barH = amp * (height * 0.84);
    const x = i * (barW + gap);
    const y = midY - barH / 2;

    if (ratio <= progressRatio) {
      const grad = ctx.createLinearGradient(0, y, 0, y + barH);
      grad.addColorStop(0, secondaryColor);
      grad.addColorStop(1, accentColor);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    }
    ctx.beginPath();
    ctx.roundRect(x, y, barW, barH, 2);
    ctx.fill();
  }

  // Playhead cursor
  const px = Math.max(0, Math.min(width, progressRatio * width));
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(px - 1, 0, 2, height);
}

// ---------------------------------------------------------------------------
// Procedural Copyright-Free Ambient Music & SFX Synthesizer (Web Audio)
// ---------------------------------------------------------------------------

function createNoiseBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    // Soft brown/pink tint
    last = (last + 0.04 * white) / 1.04;
    data[i] = last * 3.1;
  }
  return buffer;
}

function scheduleProceduralBed(
  ctx: BaseAudioContext,
  destination: AudioNode,
  cueId: string,
  durationSec: number,
  gainLevel: number
) {
  if (!cueId || cueId === 'none' || gainLevel <= 0) return;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, 0);
  master.gain.linearRampToValueAtTime(gainLevel, Math.min(1.5, durationSec * 0.2));
  master.gain.setValueAtTime(gainLevel, Math.max(0, durationSec - 1.5));
  master.gain.linearRampToValueAtTime(0.0001, durationSec);
  master.connect(destination);

  if (cueId === 'romantic_piano' || cueId === 'mystic_shimmer') {
    const freqs =
      cueId === 'romantic_piano'
        ? [220, 261.63, 329.63, 392.0] // A minor 7th warm pad
        : [293.66, 440.0, 523.25, 659.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = cueId === 'romantic_piano' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, 0);
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(0.18 + idx * 0.05, 0);
      lfoGain.gain.setValueAtTime(1.5, 0);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18 / freqs.length, 0);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cueId === 'romantic_piano' ? 900 : 1800, 0);

      osc.connect(filter);
      filter.connect(g);
      g.connect(master);
      osc.start(0);
      lfo.start(0);
      osc.stop(durationSec);
      lfo.stop(durationSec);
    });
  } else if (cueId === 'dark_cello_drone') {
    [73.42, 110.0, 146.83].forEach((f) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, 0);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(260, 0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.14, 0);
      osc.connect(filter);
      filter.connect(g);
      g.connect(master);
      osc.start(0);
      osc.stop(durationSec);
    });
  } else if (cueId === 'suspense_pulse' || cueId === 'heartbeat_sfx') {
    const interval = cueId === 'heartbeat_sfx' ? 0.92 : 1.15;
    for (let t = 0.2; t < durationSec - 0.3; t += interval) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(cueId === 'heartbeat_sfx' ? 68 : 82, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.42, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.24);

      if (cueId === 'heartbeat_sfx' && t + 0.24 < durationSec) {
        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(60, t + 0.24);
        osc2.frequency.exponentialRampToValueAtTime(30, t + 0.38);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.001, t + 0.24);
        g2.gain.linearRampToValueAtTime(0.28, t + 0.26);
        g2.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
        osc2.connect(g2);
        g2.connect(master);
        osc2.start(t + 0.24);
        osc2.stop(t + 0.42);
      }
    }
  } else if (cueId === 'soft_rain' || cueId === 'thunder_roll') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, Math.min(20, Math.max(4, durationSec)));
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = cueId === 'soft_rain' ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(cueId === 'soft_rain' ? 1400 : 180, 0);
    src.connect(filter);
    filter.connect(master);
    src.start(0);
    src.stop(durationSec);
  } else if (cueId === 'door_slam') {
    const t = Math.min(0.6, durationSec * 0.25);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.65, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.28);
  } else if (cueId === 'glass_clink') {
    const t = Math.min(0.5, durationSec * 0.25);
    [2480, 3720].forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.95);
    });
  } else if (cueId === 'suspense_riser') {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(90, 0);
    osc.frequency.exponentialRampToValueAtTime(420, durationSec);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240, 0);
    filter.frequency.exponentialRampToValueAtTime(2200, durationSec);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.01, 0);
    g.gain.linearRampToValueAtTime(0.22, durationSec * 0.92);
    g.gain.linearRampToValueAtTime(0.001, durationSec);
    osc.connect(filter);
    filter.connect(g);
    g.connect(master);
    osc.start(0);
    osc.stop(durationSec);
  }
}

export async function previewAmbientCue(cueId: string, volume = 0.35): Promise<void> {
  if (cueId === 'none') return;
  const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  scheduleProceduralBed(ctx, ctx.destination, cueId, 3.2, Math.max(0.05, Math.min(0.6, volume)));
  window.setTimeout(() => {
    void ctx.close().catch(() => {});
  }, 3500);
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const length = buffer.length * numChannels * (bitDepth / 8);
  const arrayBuffer = new ArrayBuffer(44 + length);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, (sampleRate * numChannels * bitDepth) / 8, true);
  view.setUint16(32, (numChannels * bitDepth) / 8, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  view.setUint32(40, length, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) channels.push(buffer.getChannelData(c));

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export async function mixAudiobookWithMusicAndSfx(params: {
  dialogueBlob: Blob;
  musicCueId: string;
  musicVolume: number;
  sfxCueId?: string;
  sfxVolume?: number;
  customMusicFile?: File | null;
  voiceGain?: number;
  playbackRate?: number;
}): Promise<Blob> {
  const decodeCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  try {
    const dialogueArr = await params.dialogueBlob.arrayBuffer();
    const dialogueBuffer = await decodeCtx.decodeAudioData(dialogueArr);
    const rate = Math.max(0.75, Math.min(1.4, params.playbackRate || 1));
    const totalDuration = Math.min(45 * 60, dialogueBuffer.duration / rate + 1.2);
    const sampleRate = 24000;
    const offline = new OfflineAudioContext(1, Math.ceil(totalDuration * sampleRate), sampleRate);

    // Voice track
    const voiceSrc = offline.createBufferSource();
    voiceSrc.buffer = dialogueBuffer;
    voiceSrc.playbackRate.value = rate;
    const voiceGain = offline.createGain();
    voiceGain.gain.value = Math.max(0.2, Math.min(1.5, params.voiceGain ?? 1.0));
    voiceSrc.connect(voiceGain);
    voiceGain.connect(offline.destination);
    voiceSrc.start(0);

    // Custom uploaded music bed OR procedural music bed
    if (params.customMusicFile && params.musicVolume > 0) {
      const musicArr = await params.customMusicFile.arrayBuffer();
      const musicBuf = await decodeCtx.decodeAudioData(musicArr);
      const mSrc = offline.createBufferSource();
      mSrc.buffer = musicBuf;
      mSrc.loop = true;
      const mGain = offline.createGain();
      mGain.gain.value = Math.max(0, Math.min(0.65, params.musicVolume));
      mSrc.connect(mGain);
      mGain.connect(offline.destination);
      mSrc.start(0);
      mSrc.stop(totalDuration);
    } else if (params.musicCueId && params.musicCueId !== 'none' && params.musicVolume > 0) {
      scheduleProceduralBed(
        offline,
        offline.destination,
        params.musicCueId,
        totalDuration,
        Math.max(0, Math.min(0.55, params.musicVolume))
      );
    }

    // Optional SFX cue
    if (params.sfxCueId && params.sfxCueId !== 'none' && (params.sfxVolume || 0) > 0) {
      scheduleProceduralBed(
        offline,
        offline.destination,
        params.sfxCueId,
        Math.min(12, totalDuration),
        Math.max(0, Math.min(0.6, params.sfxVolume || 0.25))
      );
    }

    const rendered = await offline.startRendering();
    return encodeAudioBufferToWav(rendered);
  } finally {
    await decodeCtx.close().catch(() => {});
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function formatScriptAsMarkdown(script: GeneratedEpisodeScript): string {
  const lines: string[] = [
    `# ${script.title}`,
    `**${script.subtitle}** · Episode ${script.episodeNumber} · ${script.languageLabel} · ${script.genre}`,
    `Words: ${script.actualWordCount.toLocaleString()} · Estimated Duration: ~${script.estimatedDurationMin} min`,
    '',
    '## Opening Hook',
    script.openingHook,
    '',
    '## Synopsis',
    script.synopsis,
    '',
  ];

  for (const scene of script.scenes) {
    lines.push(`## Scene ${scene.sceneNumber}: ${scene.heading}`);
    lines.push(`*${scene.location} · ${scene.timeOfDay} | Atmosphere: ${scene.atmosphere}*`);
    lines.push(`*Music Cue: ${scene.musicCue} | SFX: ${scene.sfxCues.join(', ') || 'None'} | Transition: ${scene.transition}*`);
    lines.push('');
    for (const beat of scene.beats) {
      if (beat.type === 'narrator') {
        lines.push(`**NARRATOR** *(${beat.emotion} · ${beat.voiceDirection})*: ${beat.text}`);
      } else if (beat.type === 'dialogue') {
        lines.push(`**${beat.speaker}** *(${beat.emotion} · ${beat.voiceDirection})*: "${beat.text}"`);
      } else if (beat.type === 'sfx') {
        lines.push(`[SFX: ${beat.text}]`);
      }
      lines.push('');
    }
  }

  lines.push('## Ending Cliffhanger');
  lines.push(script.endingCliffhanger);
  return lines.join('\n');
}

function toPdfSafeText(text: string): string {
  // StandardFonts Helvetica uses WinAnsi encoding; replace unsupported non-Latin glyphs cleanly.
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

export async function exportScriptAsPdf(script: GeneratedEpisodeScript): Promise<Blob> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  const drawWrapped = (rawText: string, size: number, bold = false, color = rgb(0.12, 0.14, 0.2)) => {
    const font = bold ? fontBold : fontRegular;
    const words = toPdfSafeText(rawText).split(/\s+/).filter(Boolean);
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(test, size) > maxWidth && line) {
        ensureSpace(size + 5);
        page.drawText(line, { x: margin, y, size, font, color });
        y -= size + 5;
        line = w;
      } else {
        line = test;
      }
    }
    if (line) {
      ensureSpace(size + 5);
      page.drawText(line, { x: margin, y, size, font, color });
      y -= size + 6;
    }
  };

  drawWrapped(script.title, 18, true, rgb(0.28, 0.16, 0.6));
  drawWrapped(
    `Episode ${script.episodeNumber} | ${script.subtitle} | ${script.languageLabel} | ${script.actualWordCount} words (~${script.estimatedDurationMin} min)`,
    10,
    false,
    rgb(0.35, 0.38, 0.48)
  );
  y -= 8;
  drawWrapped('OPENING HOOK', 11, true, rgb(0.65, 0.12, 0.32));
  drawWrapped(script.openingHook, 10, false);
  y -= 8;

  for (const scene of script.scenes) {
    ensureSpace(40);
    drawWrapped(`SCENE ${scene.sceneNumber}: ${scene.heading.toUpperCase()}`, 11, true, rgb(0.15, 0.22, 0.55));
    drawWrapped(
      `${scene.location} (${scene.timeOfDay}) | Music: ${scene.musicCue} | Transition: ${scene.transition}`,
      9,
      false,
      rgb(0.4, 0.44, 0.52)
    );
    for (const beat of scene.beats) {
      const label = beat.type === 'narrator' ? 'NARRATOR' : beat.type === 'sfx' ? 'SFX' : beat.speaker;
      drawWrapped(`${label} [${beat.emotion}]: ${beat.text}`, 9.5, beat.type === 'dialogue');
    }
    y -= 6;
  }

  drawWrapped('ENDING CLIFFHANGER', 11, true, rgb(0.65, 0.12, 0.32));
  drawWrapped(script.endingCliffhanger, 10, false);

  const bytes = await pdfDoc.save();
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
}
