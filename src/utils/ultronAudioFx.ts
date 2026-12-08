export type UltronVoiceTimbre =
  | 'ultron_metallic'
  | 'hindi_native_deep'
  | 'deep_commander'
  | 'clean_butler';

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
  // Tuned playback rates so Hindi & tonal multilingual consonants remain crisp while retaining deep chest authority
  source.playbackRate.value =
    params.timbre === 'deep_commander'
      ? 0.91
      : params.timbre === 'ultron_metallic'
        ? 0.94
        : params.timbre === 'hindi_native_deep'
          ? 0.95
          : 1.0;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 18;
  compressor.ratio.value = 3.5;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.14;

  const masterGain = ctx.createGain();
  masterGain.gain.value = 1.06;

  if (params.timbre === 'clean_butler') {
    source.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);
  } else {
    // Deep cinematic chest resonance + intelligible vocal presence for Hindi & all world languages
    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 122;
    lowShelf.gain.value =
      params.timbre === 'deep_commander'
        ? 5.8
        : params.timbre === 'hindi_native_deep'
          ? 5.2
          : 4.8;

    const midScoop = ctx.createBiquadFilter();
    midScoop.type = 'peaking';
    midScoop.frequency.value = 390;
    midScoop.Q.value = 1.1;
    midScoop.gain.value = -2.4;

    const vocalClarity = ctx.createBiquadFilter();
    vocalClarity.type = 'peaking';
    vocalClarity.frequency.value = 2500;
    vocalClarity.Q.value = 1.0;
    vocalClarity.gain.value = params.timbre === 'hindi_native_deep' ? 3.2 : 2.6;

    const metallicPresence = ctx.createBiquadFilter();
    metallicPresence.type = 'highshelf';
    metallicPresence.frequency.value = 3600;
    metallicPresence.gain.value = params.timbre === 'ultron_metallic' ? 2.6 : 1.6;

    // Gentle warm harmonic edge so consonants never sound harsh
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeSoftHarmonicCurve(params.timbre === 'ultron_metallic' ? 4.8 : 3.2);
    shaper.oversample = '2x';

    // Tight subtle metallic comb resonator (8ms and 12ms) preserving full speech intelligibility
    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.92;

    const delayA = ctx.createDelay(0.1);
    delayA.delayTime.value = 0.008;
    const delayB = ctx.createDelay(0.1);
    delayB.delayTime.value = 0.0125;

    const resonatorBand = ctx.createBiquadFilter();
    resonatorBand.type = 'bandpass';
    resonatorBand.frequency.value = 1150;
    resonatorBand.Q.value = 0.9;

    const wetGain = ctx.createGain();
    wetGain.gain.value =
      params.timbre === 'ultron_metallic'
        ? 0.12
        : params.timbre === 'hindi_native_deep'
          ? 0.07
          : 0.06;

    source.connect(lowShelf);
    lowShelf.connect(midScoop);
    midScoop.connect(vocalClarity);
    vocalClarity.connect(metallicPresence);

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

function detectLanguageCodeForText(text: string, preferredLangCode?: string): string {
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (/[\u0A00-\u0A7F]/.test(text)) return 'pa-IN';
  if (/[\u0980-\u09FF]/.test(text)) return 'bn-IN';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta-IN';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te-IN';
  if (/[\u0600-\u06FF]/.test(text)) return 'ar-SA';
  if (/[\u3040-\u30FF\u4E00-\u9FAF]/.test(text)) return 'ja-JP';
  if (preferredLangCode && preferredLangCode !== 'auto') return preferredLangCode;
  return 'en-IN';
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

  let finished = false;
  let canceled = false;
  let waitTimer: number | null = null;
  let onVoicesHandler: (() => void) | null = null;

  const finishOnce = () => {
    if (finished) return;
    finished = true;
    if (waitTimer !== null) {
      window.clearTimeout(waitTimer);
      waitTimer = null;
    }
    if (onVoicesHandler) {
      try {
        window.speechSynthesis.removeEventListener('voiceschanged', onVoicesHandler);
      } catch {
        // ignore
      }
      onVoicesHandler = null;
    }
    params.onEnd?.();
  };

  try {
    window.speechSynthesis.cancel();
    const detectedLang = detectLanguageCodeForText(params.text, params.preferredLangCode);

    const pickVoice = (voices: SpeechSynthesisVoice[]) => {
      if (!voices || voices.length === 0) return null;
      const targetPrefix = detectedLang.split('-')[0].toLowerCase();
      const exactLocale = voices.filter((v) => v.lang.toLowerCase() === detectedLang.toLowerCase());
      const matchingLang =
        exactLocale.length > 0
          ? exactLocale
          : voices.filter((v) => v.lang.toLowerCase().startsWith(targetPrefix));
      const pool = matchingLang.length > 0 ? matchingLang : voices;
      return (
        pool.find((v) =>
          /madhur|hemant|prabhat|rishi|ravi|david|mark|daniel|george|male|fenrir|google हिन्दी|google uk english male/i.test(
            v.name
          )
        ) || pool[0]
      );
    };

    const startSpeech = () => {
      if (canceled || finished) return;
      const utter = new SpeechSynthesisUtterance(params.text);
      utter.rate =
        params.timbre === 'clean_butler'
          ? 1.0
          : params.timbre === 'deep_commander'
            ? 0.9
            : 0.94;
      utter.pitch =
        params.timbre === 'clean_butler'
          ? 0.92
          : params.timbre === 'deep_commander'
            ? 0.68
            : 0.72;
      utter.lang = detectedLang;

      const selectedVoice = pickVoice(window.speechSynthesis.getVoices());
      if (selectedVoice) {
        utter.voice = selectedVoice;
      }

      utter.onstart = () => params.onStart?.();
      utter.onend = finishOnce;
      utter.onerror = finishOnce;
      window.speechSynthesis.speak(utter);
    };

    const initialVoices = window.speechSynthesis.getVoices();
    if (initialVoices.length > 0) {
      startSpeech();
    } else {
      let dispatched = false;
      const dispatchOnce = () => {
        if (dispatched || canceled) return;
        dispatched = true;
        if (waitTimer !== null) {
          window.clearTimeout(waitTimer);
          waitTimer = null;
        }
        if (onVoicesHandler) {
          try {
            window.speechSynthesis.removeEventListener('voiceschanged', onVoicesHandler);
          } catch {
            // ignore
          }
          onVoicesHandler = null;
        }
        startSpeech();
      };
      onVoicesHandler = dispatchOnce;
      try {
        window.speechSynthesis.addEventListener('voiceschanged', onVoicesHandler);
      } catch {
        // ignore browsers without SpeechSynthesis EventTarget
      }
      waitTimer = window.setTimeout(dispatchOnce, 250);
    }

    return {
      stop: () => {
        canceled = true;
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
        finishOnce();
      },
    };
  } catch {
    finishOnce();
    return null;
  }
}
