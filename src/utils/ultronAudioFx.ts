export type UltronVoiceTimbre = 'ultron_metallic' | 'deep_commander' | 'clean_butler';

export interface ActiveUltronPlayback {
  stop: () => void;
}

function makeSoftHarmonicCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const k = Math.max(1, drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

let sharedPlaybackCtx: AudioContext | null = null;

function getPlaybackContext(): AudioContext {
  if (!sharedPlaybackCtx || sharedPlaybackCtx.state === 'closed') {
    sharedPlaybackCtx = new AudioContext();
  }
  if (sharedPlaybackCtx.state === 'suspended') {
    void sharedPlaybackCtx.resume();
  }
  return sharedPlaybackCtx;
}

export async function playUltronProcessedAudio(params: {
  audioBase64: string;
  timbre: UltronVoiceTimbre;
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<ActiveUltronPlayback> {
  const ctx = getPlaybackContext();
  const arrayBuffer = base64ToArrayBuffer(params.audioBase64);
  const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));

  const source = ctx.createBufferSource();
  source.buffer = decoded;
  source.playbackRate.value =
    params.timbre === 'deep_commander'
      ? 0.85
      : params.timbre === 'ultron_metallic'
        ? 0.89
        : 1.0;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 18;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.14;

  const masterGain = ctx.createGain();
  masterGain.gain.value = 1.05;

  if (params.timbre === 'clean_butler') {
    source.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);
  } else {
    // Deep authoritative chest EQ + metallic consonant sheen
    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 135;
    lowShelf.gain.value = params.timbre === 'deep_commander' ? 9.5 : 7.5;

    const midScoop = ctx.createBiquadFilter();
    midScoop.type = 'peaking';
    midScoop.frequency.value = 460;
    midScoop.Q.value = 1.1;
    midScoop.gain.value = -2.5;

    const metallicPresence = ctx.createBiquadFilter();
    metallicPresence.type = 'highshelf';
    metallicPresence.frequency.value = 3400;
    metallicPresence.gain.value = params.timbre === 'ultron_metallic' ? 3.8 : 2.0;

    // Mild harmonic saturation for synthetic metallic edge
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeSoftHarmonicCurve(params.timbre === 'ultron_metallic' ? 8 : 5);
    shaper.oversample = '2x';

    // Dual short metallic comb resonator delays (9.5ms and 14.5ms)
    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.88;

    const delayA = ctx.createDelay(0.1);
    delayA.delayTime.value = 0.0095;
    const delayB = ctx.createDelay(0.1);
    delayB.delayTime.value = 0.0145;

    const resonatorBand = ctx.createBiquadFilter();
    resonatorBand.type = 'bandpass';
    resonatorBand.frequency.value = 980;
    resonatorBand.Q.value = 0.85;

    const wetGain = ctx.createGain();
    wetGain.gain.value = params.timbre === 'ultron_metallic' ? 0.2 : 0.1;

    source.connect(lowShelf);
    lowShelf.connect(midScoop);
    midScoop.connect(metallicPresence);

    metallicPresence.connect(dryGain);
    dryGain.connect(compressor);

    metallicPresence.connect(shaper);
    shaper.connect(delayA);
    shaper.connect(delayB);
    delayA.connect(resonatorBand);
    delayB.connect(resonatorBand);
    resonatorBand.connect(wetGain);
    wetGain.connect(compressor);

    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);
  }

  let stopped = false;
  const finish = () => {
    if (stopped) return;
    stopped = true;
    params.onEnd?.();
  };

  source.onended = finish;
  params.onStart?.();
  source.start(0);

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        source.stop();
        source.disconnect();
      } catch {
        // Already stopped
      }
      params.onEnd?.();
    },
  };
}

export function speakWithBrowserFallback(params: {
  text: string;
  timbre: UltronVoiceTimbre;
  preferredLangCode?: string;
  onStart?: () => void;
  onEnd?: () => void;
}): ActiveUltronPlayback | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    params.onEnd?.();
    return null;
  }

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(params.text);
    utter.rate = params.timbre === 'clean_butler' ? 1.0 : 0.9;
    utter.pitch = params.timbre === 'clean_butler' ? 0.92 : 0.55;

    if (params.preferredLangCode && params.preferredLangCode !== 'auto') {
      utter.lang = params.preferredLangCode;
    }

    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      const targetPrefix = (params.preferredLangCode || '').split('-')[0].toLowerCase();
      const matchingLang = targetPrefix && targetPrefix !== 'auto'
        ? voices.filter((v) => v.lang.toLowerCase().startsWith(targetPrefix))
        : voices;
      const pool = matchingLang.length > 0 ? matchingLang : voices;
      const preferredMale =
        pool.find((v) => /david|mark|daniel|george|ravi|hemant|male|fenrir|google uk english male/i.test(v.name)) ||
        pool[0];
      if (preferredMale) {
        utter.voice = preferredMale;
      }
    }

    utter.onstart = () => params.onStart?.();
    utter.onend = () => params.onEnd?.();
    utter.onerror = () => params.onEnd?.();
    window.speechSynthesis.speak(utter);

    return {
      stop: () => {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
        params.onEnd?.();
      },
    };
  } catch {
    params.onEnd?.();
    return null;
  }
}
