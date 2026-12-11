// Real-time Web Audio & Offline DSP 4-Stem Splitter & Beat / Vocal Remover

export type StemId = 'vocals' | 'instrumental' | 'drums' | 'bass';

export interface SeparatedStemsResult {
  title: string;
  durationSeconds: number;
  sampleRate: number;
  buffers: Record<StemId, AudioBuffer>;
  wavUrls: Record<StemId, string>;
}

export interface StreamCatalogTrack {
  id: string;
  title: string;
  artist: string;
  albumOrTag: string;
  youtubeId: string;
  durationLabel: string;
  bpm: number;
  musicalKey: string;
  style: string;
  coverAccent: string;
  demoSplitterKey?: 'badshah' | 'arijit' | 'edm';
}

export const FAMOUS_ARTIST_CATALOG: StreamCatalogTrack[] = [
  {
    id: 'badshah-dj-wale-babu',
    title: 'DJ Wale Babu (feat. Aastha Gill)',
    artist: 'Badshah',
    albumOrTag: 'Desi Hip-Hop · Bollywood Club',
    youtubeId: 'OBgG4H3W-p0',
    durationLabel: '03:18',
    bpm: 102,
    musicalKey: 'C minor',
    style: 'Punjabi / Bollywood & Dhol Pop',
    coverAccent: 'from-fuchsia-600 to-amber-500',
    demoSplitterKey: 'badshah',
  },
  {
    id: 'badshah-jugnu',
    title: 'Jugnu',
    artist: 'Badshah & Nikhita Gandhi',
    albumOrTag: 'Pop Synthwave · Bollywood',
    youtubeId: '4eW3fV0B3J0',
    durationLabel: '03:45',
    bpm: 112,
    musicalKey: 'F minor',
    style: 'Synthwave 1984 Retrowave',
    coverAccent: 'from-indigo-600 to-cyan-500',
    demoSplitterKey: 'edm',
  },
  {
    id: 'diljit-born-to-shine',
    title: 'Born to Shine',
    artist: 'Diljit Dosanjh',
    albumOrTag: 'G.O.A.T · Punjabi Trap',
    youtubeId: 'dCmp56tSSIM',
    durationLabel: '03:33',
    bpm: 96,
    musicalKey: 'D minor',
    style: 'Punjabi / Bollywood & Dhol Pop',
    coverAccent: 'from-amber-600 to-rose-600',
    demoSplitterKey: 'badshah',
  },
  {
    id: 'arijit-kesariya',
    title: 'Kesariya / Soul Orchestral',
    artist: 'Arijit Singh & Pritam',
    albumOrTag: 'Orchestral Ballad',
    youtubeId: 'BddP6PYo2gs',
    durationLabel: '04:28',
    bpm: 94,
    musicalKey: 'C major',
    style: 'Epic Orchestral & Cinematic Score',
    coverAccent: 'from-orange-500 to-pink-600',
    demoSplitterKey: 'arijit',
  },
  {
    id: 'sidhu-295',
    title: '295 (Official Audio)',
    artist: 'Sidhu Moose Wala',
    albumOrTag: 'Moosetape · Hip-Hop',
    youtubeId: 'n_FCrCQ6-bA',
    durationLabel: '04:30',
    bpm: 90,
    musicalKey: 'G minor',
    style: 'Trap / Hip-Hop (Serato 808 Style)',
    coverAccent: 'from-slate-700 to-emerald-600',
    demoSplitterKey: 'badshah',
  },
  {
    id: 'honey-singh-brown-rang',
    title: 'Brown Rang',
    artist: 'Yo Yo Honey Singh',
    albumOrTag: 'International Villager',
    youtubeId: 'PqFMFVcCZgI',
    durationLabel: '02:59',
    bpm: 100,
    musicalKey: 'A minor',
    style: 'Punjabi / Bollywood & Dhol Pop',
    coverAccent: 'from-yellow-500 to-red-600',
    demoSplitterKey: 'badshah',
  },
  {
    id: 'weeknd-blinding-lights',
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    albumOrTag: 'After Hours · Synthwave',
    youtubeId: 'fHI8X4OXluQ',
    durationLabel: '03:20',
    bpm: 171,
    musicalKey: 'F minor',
    style: 'Synthwave 1984 Retrowave',
    coverAccent: 'from-rose-600 to-purple-700',
    demoSplitterKey: 'edm',
  },
  {
    id: 'alan-walker-faded',
    title: 'Faded (Orchestral EDM)',
    artist: 'Alan Walker',
    albumOrTag: 'Electronic House',
    youtubeId: '60ItHLz5WEA',
    durationLabel: '03:32',
    bpm: 90,
    musicalKey: 'E minor',
    style: 'EDM / House / DJ Festival Mix',
    coverAccent: 'from-cyan-600 to-blue-700',
    demoSplitterKey: 'arijit',
  },
];

export async function decodeAudioSourceToBuffer(
  source: File | Blob | ArrayBuffer
): Promise<AudioBuffer> {
  const arrayBuffer =
    source instanceof ArrayBuffer ? source : await source.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    await ctx.close().catch(() => {});
  }
}

export function encodeAudioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const dataBytes = length * numChannels * 2;
  const outBuffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(outBuffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  const ch0 = buffer.getChannelData(0);
  const ch1 = numChannels > 1 ? buffer.getChannelData(1) : ch0;

  let offset = 44;
  for (let i = 0; i < length; i++) {
    const sL = Math.max(-1, Math.min(1, ch0[i] || 0));
    view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const sR = Math.max(-1, Math.min(1, ch1[i] || 0));
      view.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([outBuffer], { type: 'audio/wav' });
}

interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function makeLowPassCoeffs(sampleRate: number, cutoffHz: number, q = 0.707): BiquadCoeffs {
  const w0 = (2 * Math.PI * Math.min(cutoffHz, sampleRate * 0.45)) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return {
    b0: (1 - cosW0) / 2 / a0,
    b1: (1 - cosW0) / a0,
    b2: (1 - cosW0) / 2 / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function makeHighPassCoeffs(sampleRate: number, cutoffHz: number, q = 0.707): BiquadCoeffs {
  const w0 = (2 * Math.PI * Math.min(cutoffHz, sampleRate * 0.45)) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return {
    b0: (1 + cosW0) / 2 / a0,
    b1: -(1 + cosW0) / a0,
    b2: (1 + cosW0) / 2 / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function runBiquad(input: Float32Array, c: BiquadCoeffs): Float32Array {
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

function runBandPass(
  input: Float32Array,
  sampleRate: number,
  lowCutHz: number,
  highCutHz: number
): Float32Array {
  const hp = runBiquad(input, makeHighPassCoeffs(sampleRate, lowCutHz, 0.75));
  return runBiquad(hp, makeLowPassCoeffs(sampleRate, highCutHz, 0.75));
}

function createStereoAudioBuffer(
  sampleRate: number,
  left: Float32Array,
  right: Float32Array
): AudioBuffer {
  const len = Math.min(left.length, right.length);
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  const offline = new OfflineCtx(2, len, sampleRate);
  const buf = offline.createBuffer(2, len, sampleRate);
  buf.getChannelData(0).set(left.subarray(0, len));
  buf.getChannelData(1).set(right.subarray(0, len));
  return buf;
}

/**
 * Separates any stereo or mono AudioBuffer into 4 synchronized stems:
 * - vocals: Center-channel vocal formants (Mid - attenuated Side, 220Hz - 4.8kHz)
 * - instrumental: Karaoke / Beat Only (Stereo Side + preserved sub-kick & hi-hat air minus center vocal band)
 * - drums: Low kick punch (< 130Hz) + snare/hat transients (> 4.2kHz)
 * - bass: Deep sub & bassline (30Hz - 230Hz)
 */
export async function separateAudioBufferToStems(
  source: AudioBuffer,
  title: string
): Promise<SeparatedStemsResult> {
  const sr = source.sampleRate;
  const len = source.length;
  const left = source.getChannelData(0);
  const right = source.numberOfChannels > 1 ? source.getChannelData(1) : left;

  const mid = new Float32Array(len);
  const side = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    mid[i] = 0.5 * (left[i] + right[i]);
    side[i] = 0.5 * (left[i] - right[i]);
  }

  // Extract center vocal band (220Hz - 4600Hz)
  const midVocalRaw = runBandPass(mid, sr, 220, 4600);
  const sideVocalBand = runBandPass(side, sr, 220, 4600);

  // Vocals Stem (suppresses stereo side instruments so center voice shines)
  const vocalsMono = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const mAbs = Math.abs(midVocalRaw[i]);
    const sAbs = Math.abs(sideVocalBand[i]);
    const centerFocus = mAbs / (mAbs + sAbs * 1.15 + 1e-6);
    vocalsMono[i] = Math.max(
      -0.98,
      Math.min(0.98, midVocalRaw[i] * (0.35 + 0.85 * centerFocus))
    );
  }

  // Instrumental / Beat Only (Vocal Remover): Subtract focused center vocal band from L & R, keep sub-bass & highs intact
  const instL = new Float32Array(len);
  const instR = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const subMask = vocalsMono[i] * 0.86;
    // Slight stereo widening of side band compensates mono loss on dual-mono sources
    instL[i] = Math.max(-0.98, Math.min(0.98, left[i] - subMask + side[i] * 0.18));
    instR[i] = Math.max(-0.98, Math.min(0.98, right[i] - subMask - side[i] * 0.18));
  }

  // Drums & Percussion Stem: Kick (< 130Hz) + Snare/Hi-Hat Transients (> 4.2kHz + crisp snap)
  const lowKickL = runBiquad(instL, makeLowPassCoeffs(sr, 130, 0.8));
  const lowKickR = runBiquad(instR, makeLowPassCoeffs(sr, 130, 0.8));
  const highPercL = runBiquad(instL, makeHighPassCoeffs(sr, 3800, 0.75));
  const highPercR = runBiquad(instR, makeHighPassCoeffs(sr, 3800, 0.75));
  const drumsL = new Float32Array(len);
  const drumsR = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    drumsL[i] = Math.max(-0.98, Math.min(0.98, lowKickL[i] * 1.12 + highPercL[i] * 1.25));
    drumsR[i] = Math.max(-0.98, Math.min(0.98, lowKickR[i] * 1.12 + highPercR[i] * 1.25));
  }

  // Bass & Sub Stem: 32Hz - 220Hz low-passed center + stereo warmth
  const bassRaw = runBandPass(mid, sr, 32, 220);
  const bassOut = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    bassOut[i] = Math.max(-0.98, Math.min(0.98, bassRaw[i] * 1.2));
  }

  const buffers: Record<StemId, AudioBuffer> = {
    vocals: createStereoAudioBuffer(sr, vocalsMono, vocalsMono),
    instrumental: createStereoAudioBuffer(sr, instL, instR),
    drums: createStereoAudioBuffer(sr, drumsL, drumsR),
    bass: createStereoAudioBuffer(sr, bassOut, bassOut),
  };

  const wavUrls: Record<StemId, string> = {
    vocals: URL.createObjectURL(encodeAudioBufferToWavBlob(buffers.vocals)),
    instrumental: URL.createObjectURL(encodeAudioBufferToWavBlob(buffers.instrumental)),
    drums: URL.createObjectURL(encodeAudioBufferToWavBlob(buffers.drums)),
    bass: URL.createObjectURL(encodeAudioBufferToWavBlob(buffers.bass)),
  };

  return {
    title,
    durationSeconds: source.duration,
    sampleRate: sr,
    buffers,
    wavUrls,
  };
}

/**
 * Generates an instant high-craft multi-layered stereo demo track with distinct
 * centered vocal lead, stereo synth/brass, punchy kick/snare/hi-hats, and sub bass
 * so users can demonstrate 4-Stem Splitting & Karaoke Vocal Removal in 1 click.
 */
export async function generateDemoSongForSplitter(
  presetKey: 'badshah' | 'arijit' | 'edm'
): Promise<{ buffer: AudioBuffer; title: string }> {
  const sr = 44100;
  const durationSec = 18;
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  const ctx = new OfflineCtx(2, sr * durationSec, sr);

  const bpm = presetKey === 'badshah' ? 102 : presetKey === 'arijit' ? 94 : 124;
  const stepDur = 60 / bpm / 4;
  const totalSteps = Math.floor(durationSec / stepDur);

  const kickBuf = (() => {
    const b = ctx.createBuffer(1, sr * 0.25, sr);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      d[i] = Math.sin(2 * Math.PI * (140 * Math.exp(-t * 28) + 42) * t) * Math.exp(-t * 14);
    }
    return b;
  })();

  const snareNoiseBuf = (() => {
    const b = ctx.createBuffer(1, sr * 0.2, sr);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp((-i / sr) * 22);
    }
    return b;
  })();

  const scale =
    presetKey === 'badshah'
      ? [261.63, 311.13, 349.23, 392.0, 466.16, 523.25] // C minor pentatonic hook
      : presetKey === 'arijit'
        ? [261.63, 293.66, 329.63, 392.0, 440.0, 523.25] // C major warm ballad
        : [349.23, 415.3, 466.16, 523.25, 622.25, 698.46]; // F minor festival EDM

  const title =
    presetKey === 'badshah'
      ? 'DJ Wale Babu Groove (Studio Stem Demo)'
      : presetKey === 'arijit'
        ? 'Arijit Orchestral Ballad (Studio Stem Demo)'
        : 'Festival Club Anthems (Studio Stem Demo)';

  for (let s = 0; s < totalSteps; s++) {
    const t = s * stepDur;
    const stepInBar = s % 16;

    // 1. Drums: Kick (center), Snare/Clap (wide stereo), Hi-hats (panned right)
    const kickHit =
      presetKey === 'edm'
        ? stepInBar % 4 === 0
        : stepInBar === 0 || stepInBar === 6 || stepInBar === 8 || stepInBar === 14;
    if (kickHit) {
      const src = ctx.createBufferSource();
      src.buffer = kickBuf;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.85, t);
      src.connect(g);
      g.connect(ctx.destination);
      src.start(t);
    }

    if (stepInBar === 4 || stepInBar === 12) {
      const src = ctx.createBufferSource();
      src.buffer = snareNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.55, t);
      const pan = ctx.createStereoPanner();
      pan.pan.value = stepInBar === 4 ? -0.35 : 0.35;
      src.connect(bp);
      bp.connect(g);
      g.connect(pan);
      pan.connect(ctx.destination);
      src.start(t);
    }

    if (stepInBar % 2 === 0 || (presetKey === 'badshah' && stepInBar === 15)) {
      const src = ctx.createBufferSource();
      src.buffer = snareNoiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      const pan = ctx.createStereoPanner();
      pan.pan.value = 0.45;
      src.connect(hp);
      hp.connect(g);
      g.connect(pan);
      pan.connect(ctx.destination);
      src.start(t);
    }

    // 2. Sub Bass (Center low frequency)
    if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const baseHz = scale[Math.floor(s / 16) % 3] / 4;
      osc.frequency.setValueAtTime(baseHz, t);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 180;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.52, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 3.5);
      osc.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + stepDur * 3.6);
    }

    // 3. Wide Stereo Chords (L/R detuned spread so Vocal Remover leaves chords 100% rich)
    if (stepInBar === 0 || stepInBar === 8) {
      const root = scale[Math.floor(s / 16) % scale.length] * 0.75;
      [1, 1.2, 1.5].forEach((mult, ci) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(root * mult, t);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 2100;
        const pan = ctx.createStereoPanner();
        pan.pan.value = ci === 0 ? -0.78 : ci === 1 ? 0.78 : -0.55;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.14, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 7);
        osc.connect(lp);
        lp.connect(g);
        g.connect(pan);
        pan.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + stepDur * 7.2);
      });
    }

    // 4. Centered Vocal Lead Formant Melody (panned 0.0 center so Vocals stem & Beat Remover separate cleanly!)
    if (stepInBar % 3 === 0 || stepInBar === 10 || stepInBar === 14) {
      const noteFreq = scale[(s * 3 + Math.floor(s / 8)) % scale.length];
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(noteFreq, t);
      const formant1 = ctx.createBiquadFilter();
      formant1.type = 'bandpass';
      formant1.frequency.value = 950;
      formant1.Q.value = 2.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.01, t);
      g.gain.linearRampToValueAtTime(0.42, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.002, t + stepDur * 2.5);
      osc.connect(formant1);
      formant1.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + stepDur * 2.6);
    }
  }

  const buffer = await ctx.startRendering();
  return { buffer, title };
}
