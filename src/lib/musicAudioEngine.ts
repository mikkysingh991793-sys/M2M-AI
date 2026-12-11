import {
  ArrangementSection,
  BeatProject,
  DrumKitModel,
  DrumTrackId,
  MasteringSettings,
  midiToFreq,
} from '../data/musicStudioPresets';

export interface MasterChain {
  input: GainNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  filter: BiquadFilterNode;
  shaper: WaveShaperNode;
  compressor: DynamicsCompressorNode;
  limiter: DynamicsCompressorNode;
  masterGain: GainNode;
  reverbSend: GainNode;
  reverbNode: ConvolverNode;
  delaySend: GainNode;
  delayNode: DelayNode;
  delayFeedback: GainNode;
  analyser: AnalyserNode;
}

export function createDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const k = Math.max(0, Math.min(1, amount)) * 36;
  const samples = 1024;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    if (k < 0.2) {
      curve[i] = x;
    } else {
      curve[i] = ((1 + k * 0.08) * x) / (1 + k * 0.08 * Math.abs(x));
    }
  }
  return curve;
}

export function createReverbImpulse(ctx: BaseAudioContext, durationSec = 2.0): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const decay = Math.pow(1 - i / length, 2.6);
      data[i] = (Math.random() * 2 - 1) * decay * 0.72;
    }
  }
  return impulse;
}

export function buildMasterChain(
  ctx: BaseAudioContext,
  mastering: MasteringSettings,
  fx: BeatProject['fx']
): MasterChain {
  const input = ctx.createGain();

  const eqLow = ctx.createBiquadFilter();
  eqLow.type = 'lowshelf';
  eqLow.frequency.value = 110;
  eqLow.gain.value = mastering.eqLowDb;

  const eqMid = ctx.createBiquadFilter();
  eqMid.type = 'peaking';
  eqMid.frequency.value = 1100;
  eqMid.Q.value = 0.85;
  eqMid.gain.value = mastering.eqMidDb;

  const eqHigh = ctx.createBiquadFilter();
  eqHigh.type = 'highshelf';
  eqHigh.frequency.value = 7200;
  eqHigh.gain.value = mastering.eqHighDb;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = fx.cutoffHz;
  filter.Q.value = 0.85;

  const shaper = ctx.createWaveShaper();
  shaper.curve = createDriveCurve(mastering.drive);
  shaper.oversample = '2x';

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = mastering.compThreshold;
  compressor.knee.value = 12;
  compressor.ratio.value = 3.6;
  compressor.attack.value = 0.008;
  compressor.release.value = 0.16;

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = mastering.limiterCeiling;
  limiter.knee.value = 1;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.06;

  const masterGain = ctx.createGain();
  masterGain.gain.value = mastering.masterGain;

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.82;

  const reverbSend = ctx.createGain();
  reverbSend.gain.value = fx.reverbMix * 0.52;
  const reverbNode = ctx.createConvolver();
  reverbNode.buffer = createReverbImpulse(ctx, 2.2);

  const delaySend = ctx.createGain();
  delaySend.gain.value = fx.delayMix * 0.42;
  const delayNode = ctx.createDelay(1.0);
  delayNode.delayTime.value = 0.28;
  const delayFeedback = ctx.createGain();
  delayFeedback.gain.value = 0.34;

  input.connect(eqLow);
  eqLow.connect(eqMid);
  eqMid.connect(eqHigh);
  eqHigh.connect(filter);
  filter.connect(shaper);
  shaper.connect(compressor);
  compressor.connect(limiter);
  limiter.connect(masterGain);

  shaper.connect(reverbSend);
  reverbSend.connect(reverbNode);
  reverbNode.connect(limiter);

  shaper.connect(delaySend);
  delaySend.connect(delayNode);
  delayNode.connect(delayFeedback);
  delayFeedback.connect(delayNode);
  delayNode.connect(limiter);

  masterGain.connect(analyser);
  analyser.connect(ctx.destination);

  return {
    input,
    eqLow,
    eqMid,
    eqHigh,
    filter,
    shaper,
    compressor,
    limiter,
    masterGain,
    reverbSend,
    reverbNode,
    delaySend,
    delayNode,
    delayFeedback,
    analyser,
  };
}

let cachedNoiseBuffer: { rate: number; buf: AudioBuffer } | null = null;
function getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.rate === ctx.sampleRate) {
    return cachedNoiseBuffer.buf;
  }
  const len = Math.floor(ctx.sampleRate * 0.8);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer = { rate: ctx.sampleRate, buf };
  return buf;
}

export function triggerDrumSound(
  ctx: BaseAudioContext,
  dest: AudioNode,
  track: DrumTrackId,
  time: number,
  gainVal: number,
  kit: DrumKitModel = '808 Trap'
) {
  if (gainVal <= 0.005) return;

  if (track === 'kick') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = kit === '909 Club' ? 'triangle' : 'sine';
    const startFreq = kit === '808 Trap' ? 142 : kit === '909 Club' ? 168 : 124;
    const endFreq = kit === '808 Trap' ? 36 : kit === 'Lo-Fi Crispy' ? 48 : 42;
    const decay = kit === '808 Trap' ? 0.36 : kit === '909 Club' ? 0.25 : 0.22;

    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + 0.075);
    g.gain.setValueAtTime(0.95 * gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + decay);
    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + decay + 0.03);
    return;
  }

  if (track === 'timpani') {
    // Deep Orchestral Timpani with warm membrane resonant thump
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    overtone.type = 'triangle';
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(65.4, time + 0.14); // Low C2
    overtone.frequency.setValueAtTime(178, time);
    overtone.frequency.exponentialRampToValueAtTime(98.1, time + 0.12);

    const overGain = ctx.createGain();
    overGain.gain.setValueAtTime(0.22, time);

    g.gain.setValueAtTime(0.92 * gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.85);

    osc.connect(g);
    overtone.connect(overGain);
    overGain.connect(g);
    g.connect(dest);
    osc.start(time);
    overtone.start(time);
    osc.stop(time + 0.9);
    overtone.stop(time + 0.5);
    return;
  }

  if (track === 'snare') {
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = kit === 'Lo-Fi Crispy' ? 'bandpass' : 'highpass';
    hp.frequency.value = kit === 'Lo-Fi Crispy' ? 1400 : 950;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.54 * gainVal, time);
    ng.gain.exponentialRampToValueAtTime(0.001, time + 0.19);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(dest);
    noise.start(time);
    noise.stop(time + 0.21);

    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(195, time);
    body.frequency.exponentialRampToValueAtTime(95, time + 0.08);
    bg.gain.setValueAtTime(0.45 * gainVal, time);
    bg.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
    body.connect(bg);
    bg.connect(dest);
    body.start(time);
    body.stop(time + 0.13);
    return;
  }

  if (track === 'clap') {
    const offsets = [0, 0.011, 0.023];
    offsets.forEach((off) => {
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1450;
      bp.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.38 * gainVal, time + off);
      g.gain.exponentialRampToValueAtTime(0.001, time + off + 0.13);
      noise.connect(bp);
      bp.connect(g);
      g.connect(dest);
      noise.start(time + off);
      noise.stop(time + off + 0.15);
    });
    return;
  }

  if (track === 'hihat' || track === 'openhat') {
    const dur = track === 'openhat' ? 0.28 : 0.055;
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = kit === 'Lo-Fi Crispy' ? 5200 : 6800;
    const g = ctx.createGain();
    g.gain.setValueAtTime((track === 'openhat' ? 0.3 : 0.25) * gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    noise.connect(hp);
    hp.connect(g);
    g.connect(dest);
    noise.start(time);
    noise.stop(time + dur + 0.02);
    return;
  }

  // perc / Dholak / Conga
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  const startF = kit === 'Desi & Afro' ? 320 : 280;
  const endF = kit === 'Desi & Afro' ? 145 : 130;
  osc.frequency.setValueAtTime(startF, time);
  osc.frequency.exponentialRampToValueAtTime(endF, time + 0.09);
  g.gain.setValueAtTime(0.55 * gainVal, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
  osc.connect(g);
  g.connect(dest);
  osc.start(time);
  osc.stop(time + 0.16);
}

export function triggerBassNote(
  ctx: BaseAudioContext,
  dest: AudioNode,
  midi: number,
  time: number,
  stepSec: number,
  gainVal: number
) {
  if (!midi || gainVal <= 0.005) return;
  const freq = midiToFreq(midi);
  const dur = Math.max(0.16, stepSec * 1.45);
  const osc = ctx.createOscillator();
  const sub = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const g = ctx.createGain();
  osc.type = 'sawtooth';
  sub.type = 'sine';
  osc.frequency.setValueAtTime(freq, time);
  sub.frequency.setValueAtTime(freq, time);

  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(480, time);
  lp.frequency.exponentialRampToValueAtTime(160, time + dur);

  g.gain.setValueAtTime(0.001, time);
  g.gain.linearRampToValueAtTime(0.42 * gainVal, time + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, time + dur);

  osc.connect(lp);
  sub.connect(lp);
  lp.connect(g);
  g.connect(dest);
  osc.start(time);
  sub.start(time);
  osc.stop(time + dur + 0.03);
  sub.stop(time + dur + 0.03);
}

export function triggerChordNotes(
  ctx: BaseAudioContext,
  dest: AudioNode,
  notes: number[],
  time: number,
  durationSec: number,
  gainVal: number
) {
  if (!notes.length || gainVal <= 0.005) return;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(2400, time);

  const g = ctx.createGain();
  const peak = (0.28 * gainVal) / Math.sqrt(notes.length);
  g.gain.setValueAtTime(0.001, time);
  g.gain.linearRampToValueAtTime(peak, time + 0.03);
  g.gain.exponentialRampToValueAtTime(0.001, time + durationSec);

  lp.connect(g);
  g.connect(dest);

  notes.forEach((m) => {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToFreq(m), time);
    osc.connect(lp);
    osc.start(time);
    osc.stop(time + durationSec + 0.04);
  });
}

export function triggerLeadOrArp(
  ctx: BaseAudioContext,
  dest: AudioNode,
  midi: number,
  time: number,
  stepSec: number,
  gainVal: number,
  isArp = false
) {
  if (!midi || gainVal <= 0.005) return;
  const dur = isArp ? Math.max(0.1, stepSec * 0.9) : Math.max(0.14, stepSec * 1.15);
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = isArp ? 'triangle' : 'sawtooth';
  osc2.type = 'square';
  const freq = midiToFreq(midi);
  osc1.frequency.setValueAtTime(freq, time);
  osc2.frequency.setValueAtTime(freq * 1.004, time);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(isArp ? 3800 : 3200, time);
  lp.frequency.exponentialRampToValueAtTime(isArp ? 1200 : 950, time + dur);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, time);
  g.gain.linearRampToValueAtTime((isArp ? 0.16 : 0.2) * gainVal, time + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, time + dur);

  osc1.connect(lp);
  osc2.connect(lp);
  lp.connect(g);
  g.connect(dest);
  osc1.start(time);
  osc2.start(time);
  osc1.stop(time + dur + 0.02);
  osc2.stop(time + dur + 0.02);
}

// ORCHESTRAL & ACOUSTIC INSTRUMENTS
export function triggerStringsEnsemble(
  ctx: BaseAudioContext,
  dest: AudioNode,
  midi: number,
  time: number,
  stepSec: number,
  gainVal: number
) {
  if (!midi || gainVal <= 0.005) return;
  const dur = Math.max(0.55, stepSec * 4.2);
  const freq = midiToFreq(midi);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(3600, time);
  lp.frequency.linearRampToValueAtTime(4800, time + dur * 0.4);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, time);
  g.gain.linearRampToValueAtTime(0.24 * gainVal, time + dur * 0.28); // Smooth orchestral bow swell
  g.gain.exponentialRampToValueAtTime(0.001, time + dur);

  lp.connect(g);
  g.connect(dest);

  [-7, 0, 7].forEach((cents) => {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    osc.detune.setValueAtTime(cents, time);
    osc.connect(lp);
    osc.start(time);
    osc.stop(time + dur + 0.04);
  });
}

export function triggerBrassSection(
  ctx: BaseAudioContext,
  dest: AudioNode,
  midi: number,
  time: number,
  stepSec: number,
  gainVal: number
) {
  if (!midi || gainVal <= 0.005) return;
  const dur = Math.max(0.4, stepSec * 3.0);
  const freq = midiToFreq(midi);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  // Formant brass filter punch opening cleanly
  lp.frequency.setValueAtTime(320, time);
  lp.frequency.exponentialRampToValueAtTime(2800, time + 0.09);
  lp.frequency.exponentialRampToValueAtTime(1100, time + dur);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, time);
  g.gain.linearRampToValueAtTime(0.32 * gainVal, time + 0.045);
  g.gain.exponentialRampToValueAtTime(0.001, time + dur);

  lp.connect(g);
  g.connect(dest);

  [-4, 4].forEach((cents) => {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    osc.detune.setValueAtTime(cents, time);
    osc.connect(lp);
    osc.start(time);
    osc.stop(time + dur + 0.04);
  });
}

export function triggerGrandPiano(
  ctx: BaseAudioContext,
  dest: AudioNode,
  midi: number,
  time: number,
  stepSec: number,
  gainVal: number
) {
  if (!midi || gainVal <= 0.005) return;
  const dur = Math.max(0.32, stepSec * 2.2);
  const freq = midiToFreq(midi);

  const oscFund = ctx.createOscillator();
  const oscHarm = ctx.createOscillator();
  oscFund.type = 'triangle';
  oscHarm.type = 'sine';
  oscFund.frequency.setValueAtTime(freq, time);
  oscHarm.frequency.setValueAtTime(freq * 2, time);

  const harmGain = ctx.createGain();
  harmGain.gain.setValueAtTime(0.28, time);
  harmGain.gain.exponentialRampToValueAtTime(0.02, time + dur * 0.6);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, time);
  g.gain.linearRampToValueAtTime(0.34 * gainVal, time + 0.006); // Hammer strike
  g.gain.exponentialRampToValueAtTime(0.001, time + dur);

  oscFund.connect(g);
  oscHarm.connect(harmGain);
  harmGain.connect(g);
  g.connect(dest);

  oscFund.start(time);
  oscHarm.start(time);
  oscFund.stop(time + dur + 0.03);
  oscHarm.stop(time + dur + 0.03);
}

export function triggerAcousticGuitar(
  ctx: BaseAudioContext,
  dest: AudioNode,
  midi: number,
  time: number,
  stepSec: number,
  gainVal: number
) {
  if (!midi || gainVal <= 0.005) return;
  const dur = Math.max(0.25, stepSec * 1.8);
  const freq = midiToFreq(midi);

  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(freq, time);

  const bp = ctx.createBiquadFilter();
  bp.type = 'lowpass';
  bp.frequency.setValueAtTime(4200, time);
  bp.frequency.exponentialRampToValueAtTime(650, time + dur);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, time);
  g.gain.linearRampToValueAtTime(0.26 * gainVal, time + 0.004);
  g.gain.exponentialRampToValueAtTime(0.001, time + dur);

  osc.connect(bp);
  bp.connect(g);
  g.connect(dest);
  osc.start(time);
  osc.stop(time + dur + 0.02);
}

export function triggerChoirPad(
  ctx: BaseAudioContext,
  dest: AudioNode,
  midi: number,
  time: number,
  stepSec: number,
  gainVal: number
) {
  if (!midi || gainVal <= 0.005) return;
  const dur = Math.max(0.75, stepSec * 6.0);
  const freq = midiToFreq(midi);

  const formant = ctx.createBiquadFilter();
  formant.type = 'bandpass';
  formant.frequency.setValueAtTime(900, time); // Vocal "Ah" formant
  formant.Q.value = 1.4;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, time);
  g.gain.linearRampToValueAtTime(0.22 * gainVal, time + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.001, time + dur);

  formant.connect(g);
  g.connect(dest);

  [-6, 0, 6].forEach((cents) => {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    osc.detune.setValueAtTime(cents, time);
    osc.connect(formant);
    osc.start(time);
    osc.stop(time + dur + 0.05);
  });
}

export type DjFxType = 'riser' | 'drop' | 'brass_hit' | 'reverse_cymbal';

export function triggerDjTransitionFx(
  ctx: AudioContext,
  dest: AudioNode,
  fxType: DjFxType
) {
  const now = ctx.currentTime + 0.01;
  if (fxType === 'riser' || fxType === 'reverse_cymbal') {
    const dur = fxType === 'riser' ? 1.6 : 0.9;
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = fxType === 'riser' ? 2.5 : 1.2;
    filter.frequency.setValueAtTime(300, now);
    filter.frequency.exponentialRampToValueAtTime(6400, now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.45, now + dur * 0.94);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.05);

    noise.connect(filter);
    filter.connect(g);
    g.connect(dest);
    noise.start(now);
    noise.stop(now + dur + 0.08);
    return;
  }

  if (fxType === 'drop') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.95);
    g.gain.setValueAtTime(0.95, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 1.2);
    return;
  }

  // brass_hit
  [48, 55, 60].forEach((m) => triggerBrassSection(ctx, dest, m, now, 0.28, 0.9));
  triggerDrumSound(ctx, dest, 'timpani', now, 0.95, '808 Trap');
}

export function encodeWavFromAudioBuffer(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const samples = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = samples * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const left = buffer.getChannelData(0);
  const right = numChannels > 1 ? buffer.getChannelData(1) : left;
  let offset = 44;
  for (let i = 0; i < samples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const r = Math.max(-1, Math.min(1, right[i]));
      view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export async function renderProjectToWav(
  project: BeatProject,
  mutedTracks: Record<string, boolean>,
  soloTracks: Record<string, boolean>,
  mode: 'loop' | 'full',
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const stepSec = 60 / project.bpm / 4;
  const hasAnySolo = Object.values(soloTracks).some(Boolean);
  const trackEnabled = (id: string, activeSet?: Set<string>): boolean => {
    if (mutedTracks[id]) return false;
    if (hasAnySolo && !soloTracks[id]) return false;
    if (activeSet && !activeSet.has(id)) return false;
    return true;
  };

  let sectionsToRender: ArrangementSection[];
  if (mode === 'loop' || project.arrangement.length === 0) {
    sectionsToRender = [
      {
        id: 'loop_bounce',
        name: 'Loop Bounce',
        bars: 2,
        intensity: 1,
        activeTracks: [
          'kick', 'snare', 'clap', 'hihat', 'openhat', 'perc', 'timpani',
          'bass', 'chords', 'lead', 'arp', 'strings', 'brass', 'piano', 'guitar', 'choir',
        ],
      },
    ];
  } else {
    sectionsToRender = project.arrangement;
  }

  const stepsPerBar = project.steps === 32 ? 32 : 16;
  const totalSteps = sectionsToRender.reduce((sum, s) => sum + s.bars * stepsPerBar, 0);
  const totalSec = Math.min(660, totalSteps * stepSec + 1.0); // Cap safe browser render at 11m
  const sampleRate = totalSec > 180 ? 24000 : 44100;

  onProgress?.(10);
  const offline = new OfflineAudioContext(2, Math.ceil(sampleRate * totalSec), sampleRate);
  const chain = buildMasterChain(offline, project.mastering, project.fx);

  let currentStepOffset = 0;
  for (let sIdx = 0; sIdx < sectionsToRender.length; sIdx++) {
    const section = sectionsToRender[sIdx];
    const activeSet = new Set<string>(section.activeTracks);
    const sectionSteps = section.bars * stepsPerBar;

    for (let k = 0; k < sectionSteps; k++) {
      const globalStep = currentStepOffset + k;
      const t = globalStep * stepSec;
      if (t >= totalSec - 0.35) break;

      const patStep = k % project.steps;
      const swingSec = patStep % 2 === 1 ? (project.swing / 100) * stepSec * 0.55 : 0;
      const time = t + swingSec;
      const scaleGain = section.intensity;

      (['kick', 'snare', 'clap', 'hihat', 'openhat', 'perc', 'timpani'] as DrumTrackId[]).forEach(
        (drumId) => {
          if (project.drums[drumId][patStep] && trackEnabled(drumId, activeSet)) {
            triggerDrumSound(
              offline,
              chain.input,
              drumId,
              time,
              (project.mix[drumId] ?? 0.75) * scaleGain,
              project.drumKit
            );
          }
        }
      );

      if (trackEnabled('bass', activeSet)) {
        triggerBassNote(
          offline,
          chain.input,
          project.bass[patStep],
          time,
          stepSec,
          project.mix.bass * scaleGain
        );
      }

      if (trackEnabled('chords', activeSet)) {
        project.chords.forEach((ch) => {
          if (ch.step === patStep) {
            triggerChordNotes(
              offline,
              chain.input,
              ch.notes,
              time,
              stepSec * ch.durationSteps,
              project.mix.chords * scaleGain
            );
          }
        });
      }

      if (trackEnabled('lead', activeSet)) {
        triggerLeadOrArp(
          offline,
          chain.input,
          project.lead[patStep],
          time,
          stepSec,
          project.mix.lead * scaleGain,
          false
        );
      }

      if (trackEnabled('arp', activeSet)) {
        triggerLeadOrArp(
          offline,
          chain.input,
          project.arp[patStep],
          time,
          stepSec,
          project.mix.arp * scaleGain,
          true
        );
      }

      if (trackEnabled('strings', activeSet)) {
        triggerStringsEnsemble(
          offline,
          chain.input,
          project.strings[patStep],
          time,
          stepSec,
          project.mix.strings * scaleGain
        );
      }

      if (trackEnabled('brass', activeSet)) {
        triggerBrassSection(
          offline,
          chain.input,
          project.brass[patStep],
          time,
          stepSec,
          project.mix.brass * scaleGain
        );
      }

      if (trackEnabled('piano', activeSet)) {
        triggerGrandPiano(
          offline,
          chain.input,
          project.piano[patStep],
          time,
          stepSec,
          project.mix.piano * scaleGain
        );
      }

      if (trackEnabled('guitar', activeSet)) {
        triggerAcousticGuitar(
          offline,
          chain.input,
          project.guitar[patStep],
          time,
          stepSec,
          project.mix.guitar * scaleGain
        );
      }

      if (trackEnabled('choir', activeSet)) {
        triggerChoirPad(
          offline,
          chain.input,
          project.choir[patStep],
          time,
          stepSec,
          project.mix.choir * scaleGain
        );
      }
    }

    currentStepOffset += sectionSteps;
  }

  onProgress?.(55);
  const rendered = await offline.startRendering();
  onProgress?.(90);
  const wavBlob = encodeWavFromAudioBuffer(rendered);
  onProgress?.(100);
  return wavBlob;
}
