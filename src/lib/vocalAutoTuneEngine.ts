import {
  ALL_STUDIO_TRACKS,
  BeatProject,
  buildProceduralBeatFromPrompt,
  DrumKitModel,
  midiToLabel,
} from '../data/musicStudioPresets';
import {
  buildMasterChain,
  createReverbImpulse,
  encodeWavFromAudioBuffer,
  triggerAcousticGuitar,
  triggerBassNote,
  triggerBrassSection,
  triggerChoirPad,
  triggerChordNotes,
  triggerDrumSound,
  triggerGrandPiano,
  triggerLeadOrArp,
  triggerStringsEnsemble,
} from './musicAudioEngine';

export type ArtistVocalMode = 'singer' | 'rapper' | 'musician' | 'choir';

export type AutoTuneScaleMode =
  | 'Major'
  | 'Natural Minor'
  | 'Harmonic Minor'
  | 'Dorian'
  | 'Pentatonic'
  | 'Chromatic';

export type AutoBeatGenreId =
  | 'trap_808'
  | 'desi_hiphop'
  | 'singer_ballad'
  | 'afrobeats'
  | 'boom_bap'
  | 'acoustic_unplugged'
  | 'edm_pop';

export interface AutoTuneSettings {
  artistMode: ArtistVocalMode;
  rootKey: string;
  scale: AutoTuneScaleMode;
  retuneSpeed: number; // 0 (Natural Vibrato) .. 100 (Hard AutoTune Lock)
  humanize: number; // 0 .. 100
  formantShift: number; // -6 .. +6 semitones
  harmonizerMix: number; // 0 .. 0.75
  doublerSpread: number; // 0 .. 1.0
  reverbMix: number; // 0 .. 0.75
  delayMix: number; // 0 .. 0.55
  presenceDb: number; // -4 .. +8 dB
  compression: number; // 0 .. 1.0
  deEsser: number; // 0 .. 1.0
}

export interface PitchContourSample {
  timeSec: number;
  inputHz: number;
  targetHz: number;
  noteLabel: string;
  centsOff: number;
}

export interface VocalAnalysisSummary {
  detectedBpm: number;
  suggestedKey: string;
  dominantNote: string;
  averagePitchHz: number;
  voicedFrames: number;
  pitchConfidence: number;
  durationSec: number;
  peakDb: number;
  frameSamples: PitchContourSample[];
}

export interface AutoTunePresetDefinition {
  id: ArtistVocalMode;
  label: string;
  subtitle: string;
  settings: Omit<AutoTuneSettings, 'rootKey' | 'scale'>;
}

export const ROOT_KEYS = [
  'C',
  'C#',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
] as const;

export const SCALE_PATTERNS: Record<AutoTuneScaleMode, number[]> = {
  Major: [0, 2, 4, 5, 7, 9, 11],
  'Natural Minor': [0, 2, 3, 5, 7, 8, 10],
  'Harmonic Minor': [0, 2, 3, 5, 7, 8, 11],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Pentatonic: [0, 2, 4, 7, 9],
  Chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

export const AUTOTUNE_PRESETS: AutoTunePresetDefinition[] = [
  {
    id: 'singer',
    label: 'Singer · Studio Polish',
    subtitle: 'Smooth pitch lock, warm vibrato, lush plate reverb & presence boost',
    settings: {
      artistMode: 'singer',
      retuneSpeed: 64,
      humanize: 42,
      formantShift: 0,
      harmonizerMix: 0.22,
      doublerSpread: 0.36,
      reverbMix: 0.34,
      delayMix: 0.16,
      presenceDb: 4.0,
      compression: 0.65,
      deEsser: 0.5,
    },
  },
  {
    id: 'rapper',
    label: 'Rapper · Melodic Trap',
    subtitle: 'Hard instant retune snap, punchy compressor, crisp 3.4kHz vocal cut',
    settings: {
      artistMode: 'rapper',
      retuneSpeed: 96,
      humanize: 10,
      formantShift: -1,
      harmonizerMix: 0.18,
      doublerSpread: 0.48,
      reverbMix: 0.24,
      delayMix: 0.22,
      presenceDb: 5.5,
      compression: 0.88,
      deEsser: 0.62,
    },
  },
  {
    id: 'musician',
    label: 'Musician · Acoustic Clean',
    subtitle: 'Transparent pitch gentle-nudge preserving raw phrasing & breath',
    settings: {
      artistMode: 'musician',
      retuneSpeed: 34,
      humanize: 74,
      formantShift: 0,
      harmonizerMix: 0.08,
      doublerSpread: 0.18,
      reverbMix: 0.26,
      delayMix: 0.08,
      presenceDb: 2.5,
      compression: 0.42,
      deEsser: 0.35,
    },
  },
  {
    id: 'choir',
    label: 'Chorus · Wide Harmony',
    subtitle: 'Rich octave/5th harmony stack + stereo choir doubler for hooks',
    settings: {
      artistMode: 'choir',
      retuneSpeed: 80,
      humanize: 28,
      formantShift: 0.5,
      harmonizerMix: 0.58,
      doublerSpread: 0.85,
      reverbMix: 0.52,
      delayMix: 0.24,
      presenceDb: 3.5,
      compression: 0.72,
      deEsser: 0.5,
    },
  },
];

export const AUTOBEAT_GENRE_OPTIONS: Array<{
  id: AutoBeatGenreId;
  label: string;
  defaultBpm: number;
  drumKit: DrumKitModel;
  styleName: string;
}> = [
  {
    id: 'trap_808',
    label: 'Melodic Trap / 808 Rap',
    defaultBpm: 136,
    drumKit: '808 Trap',
    styleName: 'Trap / Hip-Hop (Serato 808 Style)',
  },
  {
    id: 'desi_hiphop',
    label: 'Desi Hip-Hop / Punjabi Pop',
    defaultBpm: 98,
    drumKit: 'Desi & Afro',
    styleName: 'Punjabi / Bollywood & Dhol Pop',
  },
  {
    id: 'singer_ballad',
    label: 'Singer Piano & Strings Ballad',
    defaultBpm: 86,
    drumKit: 'Acoustic Studio',
    styleName: 'Epic Orchestral & Cinematic Score',
  },
  {
    id: 'afrobeats',
    label: 'Afrobeats / Amapiano Groove',
    defaultBpm: 108,
    drumKit: 'Desi & Afro',
    styleName: 'Afrobeats / Amapiano Bounce',
  },
  {
    id: 'boom_bap',
    label: 'Old-School Boom Bap 16 Bars',
    defaultBpm: 92,
    drumKit: 'Lo-Fi Crispy',
    styleName: 'Lo-Fi Study Beats',
  },
  {
    id: 'acoustic_unplugged',
    label: 'Unplugged Guitar & Indie Singer',
    defaultBpm: 102,
    drumKit: 'Acoustic Studio',
    styleName: 'Acoustic Folk & Guitar Ballad',
  },
  {
    id: 'edm_pop',
    label: 'Modern Synth Pop / Club Hook',
    defaultBpm: 124,
    drumKit: '909 Club',
    styleName: 'EDM Festival & Club House',
  },
];

const KEY_TO_SEMITONE: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

export function parseProjectKey(musicalKey: string): {
  rootKey: string;
  scale: AutoTuneScaleMode;
} {
  const match = musicalKey.trim().match(/^([A-G][#b]?)\s*(.*)$/i);
  if (!match) {
    return { rootKey: 'C', scale: 'Natural Minor' };
  }
  const rawRoot = match[1].charAt(0).toUpperCase() + match[1].slice(1);
  const rootKey = ROOT_KEYS.includes(rawRoot as (typeof ROOT_KEYS)[number])
    ? rawRoot
    : rawRoot === 'Db'
      ? 'C#'
      : rawRoot === 'D#'
        ? 'Eb'
        : rawRoot === 'Gb'
          ? 'F#'
          : rawRoot === 'G#'
            ? 'Ab'
            : rawRoot === 'A#'
              ? 'Bb'
              : 'C';
  const suffix = (match[2] || '').toLowerCase();
  const scale: AutoTuneScaleMode = suffix.includes('maj')
    ? 'Major'
    : suffix.includes('harm')
      ? 'Harmonic Minor'
      : suffix.includes('dor')
        ? 'Dorian'
        : suffix.includes('pent')
          ? 'Pentatonic'
          : 'Natural Minor';
  return { rootKey, scale };
}

export function formatProjectKey(rootKey: string, scale: AutoTuneScaleMode): string {
  const suffix = scale === 'Major' ? 'major' : scale === 'Dorian' ? 'dorian' : 'minor';
  return `${rootKey} ${suffix}`;
}

export function quantizeFreqToScale(
  hz: number,
  rootKey: string,
  scale: AutoTuneScaleMode
): {
  targetHz: number;
  targetMidi: number;
  noteLabel: string;
  centsOff: number;
} {
  if (!Number.isFinite(hz) || hz < 55 || hz > 1400) {
    return { targetHz: hz, targetMidi: 60, noteLabel: '--', centsOff: 0 };
  }
  const exactMidi = 69 + 12 * Math.log2(hz / 440);
  const rootSemi = KEY_TO_SEMITONE[rootKey] ?? 0;
  const allowedIntervals = SCALE_PATTERNS[scale] || SCALE_PATTERNS['Natural Minor'];

  let bestMidi = Math.round(exactMidi);
  let bestDist = Infinity;

  const baseNote = Math.floor(exactMidi);
  for (let candidate = baseNote - 3; candidate <= baseNote + 3; candidate++) {
    const pitchClass = ((candidate - rootSemi) % 12 + 12) % 12;
    if (!allowedIntervals.includes(pitchClass)) continue;
    const dist = Math.abs(candidate - exactMidi);
    if (dist < bestDist) {
      bestDist = dist;
      bestMidi = candidate;
    }
  }

  const targetHz = 440 * Math.pow(2, (bestMidi - 69) / 12);
  const centsOff = Math.round((exactMidi - bestMidi) * 100);
  return {
    targetHz,
    targetMidi: bestMidi,
    noteLabel: midiToLabel(bestMidi),
    centsOff,
  };
}

/**
 * Autocorrelation / YIN-inspired fundamental frequency detector for vocals & monophonic instruments.
 */
export function detectPitchHz(
  frame: Float32Array,
  sampleRate: number
): { hz: number; confidence: number } {
  const n = frame.length;
  let mean = 0;
  let energy = 0;
  for (let i = 0; i < n; i++) {
    mean += frame[i];
  }
  mean /= n;

  for (let i = 0; i < n; i++) {
    const v = frame[i] - mean;
    energy += v * v;
  }
  const rms = Math.sqrt(energy / n);
  if (rms < 0.009) {
    return { hz: 0, confidence: 0 };
  }

  const minLag = Math.max(16, Math.floor(sampleRate / 760));
  const maxLag = Math.min(Math.floor(n * 0.65), Math.floor(sampleRate / 72));
  if (maxLag <= minLag + 2) {
    return { hz: 0, confidence: 0 };
  }

  const nsdf = new Float32Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let acf = 0;
    let normA = 0;
    let normB = 0;
    const limit = n - lag;
    for (let i = 0; i < limit; i++) {
      const a = frame[i] - mean;
      const b = frame[i + lag] - mean;
      acf += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = normA + normB;
    nsdf[lag] = denom > 1e-8 ? (2 * acf) / denom : 0;
  }

  let bestLag = -1;
  let bestVal = 0;
  // Pick first strong peak above 0.58 to avoid subharmonic octave errors
  let inPeak = false;
  let peakLag = -1;
  let peakVal = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const val = nsdf[lag];
    if (val > 0.42) {
      if (!inPeak || val > peakVal) {
        inPeak = true;
        peakLag = lag;
        peakVal = val;
      }
    } else if (inPeak) {
      if (peakVal >= 0.58) {
        bestLag = peakLag;
        bestVal = peakVal;
        break;
      }
      if (peakVal > bestVal) {
        bestVal = peakVal;
        bestLag = peakLag;
      }
      inPeak = false;
      peakVal = 0;
    }
  }
  if (bestLag < 0 && peakVal > bestVal) {
    bestLag = peakLag;
    bestVal = peakVal;
  }

  if (bestLag <= minLag || bestLag >= maxLag || bestVal < 0.45) {
    return { hz: 0, confidence: 0 };
  }

  // Parabolic interpolation around bestLag
  const y1 = nsdf[bestLag - 1];
  const y2 = nsdf[bestLag];
  const y3 = nsdf[bestLag + 1];
  const denom = 2 * (y1 - 2 * y2 + y3);
  const shift = Math.abs(denom) > 1e-6 ? (y1 - y3) / denom : 0;
  const refinedLag = bestLag + Math.max(-0.5, Math.min(0.5, shift));

  return {
    hz: sampleRate / refinedLag,
    confidence: Math.min(1, bestVal),
  };
}

function getMonoChannelData(buffer: AudioBuffer): Float32Array {
  const len = buffer.length;
  const mono = new Float32Array(len);
  const chCount = buffer.numberOfChannels;
  for (let c = 0; c < chCount; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < len; i++) {
      mono[i] += data[i] / chCount;
    }
  }
  return mono;
}

export function estimateBpmFromMono(mono: Float32Array, sampleRate: number): number {
  // Envelope sampled at ~100 Hz
  const envRate = 100;
  const hop = Math.max(1, Math.floor(sampleRate / envRate));
  const envLen = Math.floor(mono.length / hop);
  if (envLen < 120) return 110;

  const env = new Float32Array(envLen);
  for (let i = 0; i < envLen; i++) {
    let sum = 0;
    const base = i * hop;
    for (let j = 0; j < hop; j++) {
      const s = mono[base + j] || 0;
      sum += s * s;
    }
    env[i] = Math.sqrt(sum / hop);
  }

  // Onset novelty (half-wave rectified derivative)
  const novelty = new Float32Array(envLen);
  for (let i = 1; i < envLen; i++) {
    const d = env[i] - env[i - 1];
    novelty[i] = d > 0 ? d : 0;
  }

  let bestBpm = 108;
  let bestScore = -1;
  for (let bpm = 72; bpm <= 164; bpm += 2) {
    const lag = Math.round((60 / bpm) * envRate);
    if (lag >= envLen - 10) continue;
    let score = 0;
    for (let i = 0; i < envLen - lag; i++) {
      score += novelty[i] * novelty[i + lag];
    }
    // Gentle bias towards 90..138 BPM pop/rap sweet spot
    const weight = bpm >= 86 && bpm <= 142 ? 1.12 : 0.94;
    const weighted = score * weight;
    if (weighted > bestScore) {
      bestScore = weighted;
      bestBpm = bpm;
    }
  }
  return bestBpm;
}

export function analyzeRecordedVocal(
  buffer: AudioBuffer,
  overrideRootKey?: string,
  overrideScale?: AutoTuneScaleMode
): VocalAnalysisSummary {
  const sampleRate = buffer.sampleRate;
  const mono = getMonoChannelData(buffer);
  const detectedBpm = estimateBpmFromMono(mono, sampleRate);

  let peak = 0.0001;
  for (let i = 0; i < mono.length; i += 2) {
    const a = Math.abs(mono[i]);
    if (a > peak) peak = a;
  }
  const peakDb = Math.round(20 * Math.log10(peak) * 10) / 10;

  const frameSize = 2048;
  const hopSize = Math.floor(sampleRate * 0.045); // ~45ms analysis step
  const pitchClassHistogram = new Array<number>(12).fill(0);
  const noteCounts = new Map<string, number>();

  let voicedFrames = 0;
  let freqSum = 0;
  let confSum = 0;

  const rawSamples: Array<{ timeSec: number; hz: number; midi: number }> = [];

  for (let pos = 0; pos + frameSize < mono.length; pos += hopSize) {
    const slice = mono.subarray(pos, pos + frameSize);
    const { hz, confidence } = detectPitchHz(slice, sampleRate);
    if (hz > 72 && hz < 780 && confidence > 0.48) {
      voicedFrames++;
      freqSum += hz;
      confSum += confidence;
      const midi = Math.round(69 + 12 * Math.log2(hz / 440));
      const pc = ((midi % 12) + 12) % 12;
      pitchClassHistogram[pc] += confidence;
      const lbl = midiToLabel(midi);
      noteCounts.set(lbl, (noteCounts.get(lbl) || 0) + 1);
      rawSamples.push({ timeSec: pos / sampleRate, hz, midi });
    }
  }

  // Determine suggested key from pitch-class histogram
  let bestKeyLabel = 'C minor';
  let bestKeyScore = -1;
  const majorMask = [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1];
  const minorMask = [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0];

  for (let root = 0; root < 12; root++) {
    let majScore = 0;
    let minScore = 0;
    for (let i = 0; i < 12; i++) {
      const pc = (root + i) % 12;
      majScore += pitchClassHistogram[pc] * majorMask[i] + (i === 0 ? pitchClassHistogram[pc] * 0.4 : 0);
      minScore += pitchClassHistogram[pc] * minorMask[i] + (i === 0 ? pitchClassHistogram[pc] * 0.4 : 0);
    }
    const rootName = ROOT_KEYS[root];
    if (majScore > bestKeyScore) {
      bestKeyScore = majScore;
      bestKeyLabel = `${rootName} major`;
    }
    if (minScore > bestKeyScore) {
      bestKeyScore = minScore;
      bestKeyLabel = `${rootName} minor`;
    }
  }

  let dominantNote = '--';
  let maxNoteCount = 0;
  noteCounts.forEach((count, note) => {
    if (count > maxNoteCount) {
      maxNoteCount = count;
      dominantNote = note;
    }
  });

  const parsedSuggested = parseProjectKey(bestKeyLabel);
  const rootKey = overrideRootKey || parsedSuggested.rootKey;
  const scale = overrideScale || parsedSuggested.scale;

  // Downsample up to 64 points for clean SVG/Canvas contour preview
  const stride = Math.max(1, Math.floor(rawSamples.length / 64));
  const frameSamples: PitchContourSample[] = [];
  for (let i = 0; i < rawSamples.length; i += stride) {
    const item = rawSamples[i];
    const q = quantizeFreqToScale(item.hz, rootKey, scale);
    frameSamples.push({
      timeSec: Number(item.timeSec.toFixed(2)),
      inputHz: Math.round(item.hz * 10) / 10,
      targetHz: Math.round(q.targetHz * 10) / 10,
      noteLabel: q.noteLabel,
      centsOff: q.centsOff,
    });
  }

  return {
    detectedBpm,
    suggestedKey: bestKeyLabel,
    dominantNote,
    averagePitchHz: voicedFrames ? Math.round(freqSum / voicedFrames) : 0,
    voicedFrames,
    pitchConfidence: voicedFrames ? Math.round((confSum / voicedFrames) * 100) / 100 : 0,
    durationSec: Math.round(buffer.duration * 10) / 10,
    peakDb,
    frameSamples,
  };
}

/**
 * Overlap-Add Windowed Pitch-Correction Processor + Vocal Mastering Chain.
 * Genuinely corrects pitch to musical scale + applies EQ, Compression, De-Esser, Doubler, Harmony & Reverb.
 */
export async function processVocalWithAutoTune(
  sourceBuffer: AudioBuffer,
  settings: AutoTuneSettings,
  onProgress?: (pct: number) => void
): Promise<{
  processedBuffer: AudioBuffer;
  wavBlob: Blob;
  wavUrl: string;
  analysis: VocalAnalysisSummary;
}> {
  onProgress?.(10);
  const sampleRate = sourceBuffer.sampleRate;
  const monoIn = getMonoChannelData(sourceBuffer);
  const totalLen = monoIn.length;

  const analysis = analyzeRecordedVocal(sourceBuffer, settings.rootKey, settings.scale);
  onProgress?.(25);

  const retuneFactor = Math.max(0, Math.min(1, settings.retuneSpeed / 100));
  const humanizeFactor = Math.max(0, Math.min(1, settings.humanize / 100));
  const formantRatio = Math.pow(2, settings.formantShift / 12);

  // Overlap-add granular pitch shifting (window ~26ms, 75% overlap)
  const winSize = Math.min(2048, Math.max(512, Math.round(sampleRate * 0.026)));
  const hop = Math.floor(winSize / 4);
  const hann = new Float32Array(winSize);
  for (let i = 0; i < winSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winSize - 1)));
  }

  const corrected = new Float32Array(totalLen);
  const normWeights = new Float32Array(totalLen);

  let smoothedRatio = 1.0;
  // Tightness coefficient from retuneSpeed (high speed snaps quickly, low speed glides)
  const smoothingAlpha = 0.14 + retuneFactor * 0.78;
  const analysisWin = Math.min(2048, Math.max(1024, winSize * 2));

  const totalHops = Math.max(1, Math.floor((totalLen - analysisWin) / hop));
  let hopIdx = 0;

  for (let center = 0; center + analysisWin < totalLen; center += hop) {
    hopIdx++;
    if (hopIdx % 80 === 0) {
      onProgress?.(25 + Math.round((hopIdx / totalHops) * 45));
    }

    const slice = monoIn.subarray(center, center + analysisWin);
    const { hz, confidence } = detectPitchHz(slice, sampleRate);

    let frameTargetRatio = 1.0;
    if (hz > 75 && hz < 760 && confidence > 0.5) {
      const q = quantizeFreqToScale(hz, settings.rootKey, settings.scale);
      const rawRatio = q.targetHz / hz;
      // Humanize preserves subtle micro-vibrato within +/-14 cents when retune < 100%
      const centsAbs = Math.abs(q.centsOff);
      const preserveMask =
        centsAbs < 16 && humanizeFactor > 0.2 ? 1 - humanizeFactor * 0.45 : 1;
      const correctionStrength = retuneFactor * preserveMask;
      frameTargetRatio = 1 + (rawRatio - 1) * correctionStrength;
      frameTargetRatio = Math.max(0.72, Math.min(1.42, frameTargetRatio));
    } else {
      // Unvoiced consonants / breaths stay near 1.0 so sibilants sound crisp and natural
      frameTargetRatio = 1.0 + (smoothedRatio - 1.0) * 0.35;
    }

    smoothedRatio = smoothedRatio * (1 - smoothingAlpha) + frameTargetRatio * smoothingAlpha;
    const effectiveRatio = Math.max(0.7, Math.min(1.45, smoothedRatio));

    // Resample window symmetrically around frame center
    const halfW = Math.floor(winSize / 2);
    for (let i = 0; i < winSize; i++) {
      const outPos = center + i;
      if (outPos >= totalLen) break;

      const offsetFromCenter = (i - halfW) * effectiveRatio;
      const srcPos = center + halfW + offsetFromCenter;
      const idx0 = Math.floor(srcPos);
      const frac = srcPos - idx0;

      let sample = 0;
      if (idx0 >= 0 && idx0 + 1 < totalLen) {
        sample = monoIn[idx0] * (1 - frac) + monoIn[idx0 + 1] * frac;
      } else if (idx0 >= 0 && idx0 < totalLen) {
        sample = monoIn[idx0];
      }

      const w = hann[i];
      corrected[outPos] += sample * w;
      normWeights[outPos] += w;
    }
  }

  for (let i = 0; i < totalLen; i++) {
    if (normWeights[i] > 1e-4) {
      corrected[i] /= normWeights[i];
    } else {
      corrected[i] = monoIn[i];
    }
  }

  onProgress?.(74);

  // Offline Web Audio FX Chain: HPF -> De-Esser -> Presence EQ -> Compressor -> Harmony/Doubler -> Delay/Reverb -> Limiter
  const offline = new OfflineAudioContext(2, totalLen + Math.floor(sampleRate * 0.5), sampleRate);

  const vocalBuffer = offline.createBuffer(1, totalLen, sampleRate);
  vocalBuffer.getChannelData(0).set(corrected);

  const drySource = offline.createBufferSource();
  drySource.buffer = vocalBuffer;

  const hpf = offline.createBiquadFilter();
  hpf.type = 'highpass';
  hpf.frequency.value = 84;

  const warmthTilt = offline.createBiquadFilter();
  warmthTilt.type = 'peaking';
  warmthTilt.frequency.value = Math.max(420, Math.min(1800, 780 * formantRatio));
  warmthTilt.Q.value = 0.7;
  warmthTilt.gain.value = settings.formantShift * -0.45;

  const deEsserFilter = offline.createBiquadFilter();
  deEsserFilter.type = 'peaking';
  deEsserFilter.frequency.value = 6700;
  deEsserFilter.Q.value = 2.4;
  deEsserFilter.gain.value = -settings.deEsser * 6.5;

  const presenceFilter = offline.createBiquadFilter();
  presenceFilter.type = 'peaking';
  presenceFilter.frequency.value = 3350;
  presenceFilter.Q.value = 1.1;
  presenceFilter.gain.value = settings.presenceDb;

  const vocalComp = offline.createDynamicsCompressor();
  vocalComp.threshold.value = -10 - settings.compression * 18;
  vocalComp.knee.value = 8;
  vocalComp.ratio.value = 2.2 + settings.compression * 5.2;
  vocalComp.attack.value = 0.004;
  vocalComp.release.value = 0.11;

  const limiter = offline.createDynamicsCompressor();
  limiter.threshold.value = -1.2;
  limiter.knee.value = 0.5;
  limiter.ratio.value = 18;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.05;

  const vocalBusGain = offline.createGain();
  vocalBusGain.gain.value = 1.05 + settings.compression * 0.25;

  drySource.connect(hpf);
  hpf.connect(warmthTilt);
  warmthTilt.connect(deEsserFilter);
  deEsserFilter.connect(presenceFilter);
  presenceFilter.connect(vocalComp);
  vocalComp.connect(vocalBusGain);
  vocalBusGain.connect(limiter);

  // Stereo Vocal Doubler (L/R Haas + micro-detune sheen)
  if (settings.doublerSpread > 0.04) {
    const doubleDelayL = offline.createDelay(0.1);
    doubleDelayL.delayTime.value = 0.015;
    const doubleDelayR = offline.createDelay(0.1);
    doubleDelayR.delayTime.value = 0.024;
    const panL = offline.createStereoPanner();
    panL.pan.value = -0.68;
    const panR = offline.createStereoPanner();
    panR.pan.value = 0.68;
    const doubleGain = offline.createGain();
    doubleGain.gain.value = settings.doublerSpread * 0.36;

    vocalBusGain.connect(doubleGain);
    doubleGain.connect(doubleDelayL);
    doubleGain.connect(doubleDelayR);
    doubleDelayL.connect(panL);
    doubleDelayR.connect(panR);
    panL.connect(limiter);
    panR.connect(limiter);
  }

  // Octave / 5th Vocal Harmonizer Bus (uses gentle pitch playbackRate layer trimmed to vocal duration)
  if (settings.harmonizerMix > 0.03) {
    const fifthLayer = offline.createBufferSource();
    fifthLayer.buffer = vocalBuffer;
    fifthLayer.playbackRate.value = Math.pow(2, 7 / 12); // Perfect 5th harmonic warmth
    const fifthFilter = offline.createBiquadFilter();
    fifthFilter.type = 'bandpass';
    fifthFilter.frequency.value = 1200;
    fifthFilter.Q.value = 0.65;
    const fifthGain = offline.createGain();
    fifthGain.gain.value = settings.harmonizerMix * 0.32;
    fifthLayer.connect(fifthFilter);
    fifthFilter.connect(fifthGain);
    fifthGain.connect(limiter);
    fifthLayer.start(0);
  }

  // Slap / Echo Delay Send
  if (settings.delayMix > 0.02) {
    const delay = offline.createDelay(1.0);
    delay.delayTime.value = 0.27;
    const fb = offline.createGain();
    fb.gain.value = 0.28;
    const delayTone = offline.createBiquadFilter();
    delayTone.type = 'lowpass';
    delayTone.frequency.value = 2600;
    const delaySend = offline.createGain();
    delaySend.gain.value = settings.delayMix * 0.48;

    vocalBusGain.connect(delaySend);
    delaySend.connect(delay);
    delay.connect(delayTone);
    delayTone.connect(fb);
    fb.connect(delay);
    delayTone.connect(limiter);
  }

  // Hall Reverb Send
  if (settings.reverbMix > 0.02) {
    const revSend = offline.createGain();
    revSend.gain.value = settings.reverbMix * 0.56;
    const convolver = offline.createConvolver();
    convolver.buffer = createReverbImpulse(offline, 1.85);
    const revFilter = offline.createBiquadFilter();
    revFilter.type = 'lowpass';
    revFilter.frequency.value = 5200;

    vocalBusGain.connect(revSend);
    revSend.connect(convolver);
    convolver.connect(revFilter);
    revFilter.connect(limiter);
  }

  limiter.connect(offline.destination);
  drySource.start(0);

  const rendered = await offline.startRendering();
  onProgress?.(94);
  const wavBlob = encodeWavFromAudioBuffer(rendered);
  const wavUrl = URL.createObjectURL(wavBlob);
  onProgress?.(100);

  return {
    processedBuffer: rendered,
    wavBlob,
    wavUrl,
    analysis,
  };
}

/**
 * Mixes the AutoTuned vocal buffer cleanly with the active studio beat into one mastered WAV file.
 */
export async function mixBeatAndVocalToWav(
  project: BeatProject,
  mutedTracks: Record<string, boolean>,
  soloTracks: Record<string, boolean>,
  vocalBuffer: AudioBuffer,
  vocalVolume: number,
  beatVolume: number,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const stepSec = 60 / project.bpm / 4;
  const barSec = stepSec * project.steps;
  const targetDurationSec = Math.max(barSec * 2, Math.min(360, vocalBuffer.duration + 1.2));
  const sampleRate = vocalBuffer.sampleRate;

  onProgress?.(15);
  const offline = new OfflineAudioContext(
    2,
    Math.ceil(sampleRate * targetDurationSec),
    sampleRate
  );
  const chain = buildMasterChain(offline, project.mastering, project.fx);

  const beatBus = offline.createGain();
  beatBus.gain.value = Math.max(0.05, Math.min(1.2, beatVolume));
  beatBus.connect(chain.input);

  const hasAnySolo = Object.values(soloTracks).some(Boolean);
  const canPlay = (id: string) => {
    if (mutedTracks[id]) return false;
    if (hasAnySolo && !soloTracks[id]) return false;
    return true;
  };

  const totalSteps = Math.ceil(targetDurationSec / stepSec);
  for (let k = 0; k < totalSteps; k++) {
    const t = k * stepSec;
    if (t >= targetDurationSec - 0.15) break;
    const patStep = k % project.steps;
    const swingSec = patStep % 2 === 1 ? (project.swing / 100) * stepSec * 0.55 : 0;
    const time = t + swingSec;

    (['kick', 'snare', 'clap', 'hihat', 'openhat', 'perc', 'timpani'] as const).forEach(
      (drumId) => {
        if (project.drums[drumId][patStep] && canPlay(drumId)) {
          triggerDrumSound(
            offline,
            beatBus,
            drumId,
            time,
            project.mix[drumId] ?? 0.78,
            project.drumKit
          );
        }
      }
    );

    if (canPlay('bass')) {
      triggerBassNote(offline, beatBus, project.bass[patStep], time, stepSec, project.mix.bass);
    }
    if (canPlay('chords')) {
      project.chords.forEach((ch) => {
        if (ch.step === patStep) {
          triggerChordNotes(
            offline,
            beatBus,
            ch.notes,
            time,
            stepSec * ch.durationSteps,
            project.mix.chords
          );
        }
      });
    }
    if (canPlay('lead')) {
      triggerLeadOrArp(offline, beatBus, project.lead[patStep], time, stepSec, project.mix.lead, false);
    }
    if (canPlay('arp')) {
      triggerLeadOrArp(offline, beatBus, project.arp[patStep], time, stepSec, project.mix.arp, true);
    }
    if (canPlay('strings')) {
      triggerStringsEnsemble(offline, beatBus, project.strings[patStep], time, stepSec, project.mix.strings);
    }
    if (canPlay('brass')) {
      triggerBrassSection(offline, beatBus, project.brass[patStep], time, stepSec, project.mix.brass);
    }
    if (canPlay('piano')) {
      triggerGrandPiano(offline, beatBus, project.piano[patStep], time, stepSec, project.mix.piano);
    }
    if (canPlay('guitar')) {
      triggerAcousticGuitar(offline, beatBus, project.guitar[patStep], time, stepSec, project.mix.guitar);
    }
    if (canPlay('choir')) {
      triggerChoirPad(offline, beatBus, project.choir[patStep], time, stepSec, project.mix.choir);
    }
  }

  // Layer AutoTuned vocal cleanly above beat chain
  if (!mutedTracks.vocal) {
    const vocalSrc = offline.createBufferSource();
    vocalSrc.buffer = vocalBuffer;
    const vGain = offline.createGain();
    vGain.gain.value = Math.max(0.1, Math.min(1.4, vocalVolume));
    vocalSrc.connect(vGain);
    vGain.connect(chain.limiter);
    vocalSrc.start(0);
  }

  onProgress?.(60);
  const rendered = await offline.startRendering();
  onProgress?.(92);
  const blob = encodeWavFromAudioBuffer(rendered);
  onProgress?.(100);
  return blob;
}

export interface LyricCadenceProfile {
  lineCount: number;
  wordCount: number;
  avgWordsPerLine: number;
  suggestedBpm: number;
  suggestedGenre: AutoBeatGenreId;
  flowSummary: string;
}

export function analyzeLyricCadence(
  lyrics: string,
  artistMode: ArtistVocalMode,
  preferredGenre: AutoBeatGenreId,
  detectedVocalBpm?: number
): LyricCadenceProfile {
  const lines = lyrics
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('['));
  const words = lines.join(' ').split(/\s+/).filter(Boolean);
  const avgWordsPerLine = lines.length > 0 ? Math.round((words.length / lines.length) * 10) / 10 : 7;

  const lower = lyrics.toLowerCase();
  let suggestedGenre = preferredGenre;
  if (/dhol|bhangra|desi|punjabi|yaar|dil|ishq|gal|mahfil/.test(lower)) {
    suggestedGenre = 'desi_hiphop';
  } else if (/808|drip|hustle|grind|mic check|16 bars|trap|flex|flow/.test(lower)) {
    suggestedGenre = 'trap_808';
  } else if (/acoustic|campfire|strings|moonlight|memories|tears|forever/.test(lower)) {
    suggestedGenre = artistMode === 'musician' ? 'acoustic_unplugged' : 'singer_ballad';
  } else if (/club|dance|night|lights|party|afro/.test(lower)) {
    suggestedGenre = 'afrobeats';
  }

  const genrePreset =
    AUTOBEAT_GENRE_OPTIONS.find((g) => g.id === suggestedGenre) || AUTOBEAT_GENRE_OPTIONS[0];

  let suggestedBpm = detectedVocalBpm || genrePreset.defaultBpm;
  if (!detectedVocalBpm) {
    if (avgWordsPerLine >= 11 && artistMode === 'rapper') {
      suggestedBpm = Math.min(148, genrePreset.defaultBpm + 8);
    } else if (avgWordsPerLine <= 5 && artistMode === 'singer') {
      suggestedBpm = Math.max(76, genrePreset.defaultBpm - 6);
    }
  }

  const flowSummary =
    artistMode === 'rapper'
      ? `Rap Pocket · ~${avgWordsPerLine} words/bar · Locked ${suggestedBpm} BPM`
      : artistMode === 'musician'
        ? `Acoustic Groove · ${avgWordsPerLine} phrasing density · ${suggestedBpm} BPM`
        : `Melodic Vocal Pocket · ${avgWordsPerLine} words/line · ${suggestedBpm} BPM`;

  return {
    lineCount: lines.length,
    wordCount: words.length,
    avgWordsPerLine,
    suggestedBpm,
    suggestedGenre,
    flowSummary,
  };
}

export function buildAutoBeatForVocalAndLyrics(args: {
  lyrics: string;
  artistMode: ArtistVocalMode;
  genreId: AutoBeatGenreId;
  rootKey: string;
  scale: AutoTuneScaleMode;
  bpm: number;
  baseProject: BeatProject;
}): BeatProject {
  const genreDef =
    AUTOBEAT_GENRE_OPTIONS.find((g) => g.id === args.genreId) || AUTOBEAT_GENRE_OPTIONS[0];
  const musicalKey = formatProjectKey(args.rootKey, args.scale);
  const promptDescriptor = `${genreDef.styleName} ${args.artistMode} beat in ${musicalKey} at ${args.bpm} BPM ${
    args.lyrics.trim().slice(0, 140) || 'studio hook'
  }`;

  const built = buildProceduralBeatFromPrompt(
    promptDescriptor,
    {
      bpm: String(args.bpm),
      key: musicalKey,
      style: genreDef.styleName,
      duration: '3min',
    },
    args.baseProject
  );

  // Fine-tune pockets specifically for Singer / Rapper / Musician backing mixes
  const mix = { ...built.mix };
  if (args.artistMode === 'rapper') {
    mix.kick = 0.94;
    mix.bass = 0.92;
    mix.snare = 0.86;
    mix.hihat = 0.64;
    mix.lead = 0.42; // Carve space in center for rap vocals
    mix.vocal = 0.96;
  } else if (args.artistMode === 'singer') {
    mix.piano = 0.82;
    mix.strings = 0.72;
    mix.chords = 0.68;
    mix.kick = 0.78;
    mix.lead = 0.38;
    mix.vocal = 0.95;
  } else if (args.artistMode === 'musician') {
    mix.guitar = 0.86;
    mix.piano = 0.8;
    mix.perc = 0.65;
    mix.bass = 0.72;
    mix.vocal = 0.92;
  }

  return {
    ...built,
    title: `AutoBeat · ${genreDef.label}`,
    bpm: args.bpm,
    musicalKey,
    drumKit: genreDef.drumKit,
    style: genreDef.styleName,
    lyrics: args.lyrics.trim() ? args.lyrics : built.lyrics,
    mix,
    arrangement: built.arrangement.length
      ? built.arrangement
      : [
          {
            id: 'auto_intro',
            name: 'Verse Entry',
            bars: 4,
            intensity: 0.78,
            activeTracks: ALL_STUDIO_TRACKS.map((t) => t.id),
          },
        ],
  };
}

export function generateStructuredLyricsDraft(
  topic: string,
  artistMode: ArtistVocalMode,
  musicalKey: string,
  bpm: number
): string {
  const cleanTopic = topic.trim() || 'late night city lights & chasing dreams';
  if (artistMode === 'rapper') {
    return `[Intro · ${bpm} BPM · ${musicalKey}]
Yeah, studio mic live, turn the 808s up
M2M AutoTune locked, never backing down now

[Verse 1 · 8 Bars Tight Flow]
Walking through the rain thinking about ${cleanTopic}
Every late night session turning pain into profit
Clock on the wall ticking steady to the beat drop
Hands on the wheel, yeah we headed straight to the top
Keep the snare crisp while I'm spitting out truth
Every syllable clean inside the vocal booth

[Hook · AutoTune Melodic]
Can you hear the bass hit heavy in the night?
Everything we dreamed coming right into sight
No looking back, got the melody tight
${cleanTopic}, shining under neon light`;
  }

  if (artistMode === 'musician') {
    return `[Acoustic Intro · ${bpm} BPM · ${musicalKey}]
Strum soft open chords · hold sustained root note

[Verse 1 · Acoustic Story]
Golden hour fades across the strings in my hand
Humming out a melody about ${cleanTopic}
Quiet footsteps echoing outside of the door
Every chord rings truer than the evening before

[Chorus · Full Band Swell]
Oh, sing it out loud till the horizon turns gold
Hold onto the rhythm while the story unfolds
Every heartbeat keeping steady time with the groove
Nothing left to hide and nothing left to prove`;
  }

  return `[Verse 1 · Smooth Vocal · ${bpm} BPM · ${musicalKey}]
Midnight quiet settles on the windowpane tonight
Thinking back on every word about ${cleanTopic}
Breathing in the melody, letting harmonies glow
Every note stays steady as the tempo starts to flow

[Pre-Chorus · Lift]
Raise the strings up higher till the room feels wide
Nowhere left to run and nothing left to hide

[Chorus · Hook]
We're singing loud in ${musicalKey} tonight
Lost inside the rhythm under silver light
Hold the final note and let the echoes rise
${cleanTopic}, written in the skies`;
}
