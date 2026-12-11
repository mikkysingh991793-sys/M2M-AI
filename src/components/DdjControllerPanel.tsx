import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  Flame,
  Headphones,
  Link2,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Upload,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  DJ_COMPANION_LOOPS,
  DRUM_TRACK_IDS,
  DrumTrackId,
} from '../data/musicStudioPresets';
import {
  FAMOUS_ARTIST_CATALOG,
} from '../lib/musicStemSplitter';
import {
  triggerBassNote,
  triggerBrassSection,
  triggerDjTransitionFx,
  triggerDrumSound,
  triggerLeadOrArp,
} from '../lib/musicAudioEngine';
import type { DdjDeckTrack } from './MusicStreamTypes';

interface DdjControllerPanelProps {
  externalDeckLoad?: { deck: 1 | 2; track: DdjDeckTrack; nonce: number } | null;
  availableTracks?: DdjDeckTrack[];
  activeDawTitle?: string;
  onExportDawToDeck?: (deck: 1 | 2) => Promise<DdjDeckTrack | null>;
}

type PadMode = 'HOT CUE' | 'PAD FX' | 'BEAT JUMP' | 'SAMPLER';
type BeatFxName = 'ECHO' | 'RISER' | 'SUB DROP' | 'BRASS HIT' | 'REV CYMBAL' | 'BACKSPIN';

interface DeckRuntimeState {
  track: DdjDeckTrack;
  isPlaying: boolean;
  speed: number; // 0.50 .. 2.00
  keyLock: boolean;
  trim: number; // 0 .. 1.5
  eqLow: number; // -12 .. +12 dB
  eqMid: number; // -12 .. +12 dB
  eqHigh: number; // -12 .. +12 dB
  cfxFilter: number; // -100 (LPF) .. 0 (Flat) .. +100 (HPF)
  channelVol: number; // 0 .. 1
  cueMonitor: boolean;
  loopActive: boolean;
  loopBeats: number;
  padMode: PadMode;
  hotCuesPct: Array<number | null>; // 8 hot cue markers (0..1)
  cuePointPct: number;
  positionSec: number;
  durationSec: number;
  jogAngleDeg: number;
  scratchBendPct: number; // live bend from dragging jog wheel
  vuLevel: number; // 0..1
}

const DEFAULT_BUILT_IN_DECK_TRACKS: DdjDeckTrack[] = [
  ...DJ_COMPANION_LOOPS.map((loop, idx) => ({
    id: `loop-${loop.id}`,
    title: loop.name,
    artist: loop.genre,
    bpm: idx === 0 ? 128 : idx === 1 ? 140 : idx === 2 ? 108 : idx === 3 ? 116 : 114,
    musicalKey: idx === 2 ? 'D minor' : 'A minor',
    durationLabel: '∞ Loop',
    coverAccent:
      idx % 2 === 0 ? 'from-orange-500 to-amber-600' : 'from-cyan-500 to-blue-600',
    sourceType: 'synth-loop' as const,
    loopPresetId: loop.id,
  })),
  ...FAMOUS_ARTIST_CATALOG.map((item) => ({
    id: `yt-${item.id}`,
    title: item.title,
    artist: item.artist,
    bpm: item.bpm,
    musicalKey: item.musicalKey,
    durationLabel: item.durationLabel,
    artworkUrl: `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`,
    coverAccent: item.coverAccent,
    sourceType: 'youtube' as const,
    youtubeId: item.youtubeId,
  })),
];

function createInitialDeckState(track: DdjDeckTrack): DeckRuntimeState {
  return {
    track,
    isPlaying: false,
    speed: 1.0,
    keyLock: true,
    trim: 1.0,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
    cfxFilter: 0,
    channelVol: 0.9,
    cueMonitor: false,
    loopActive: false,
    loopBeats: 4,
    padMode: 'HOT CUE',
    hotCuesPct: [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875],
    cuePointPct: 0,
    positionSec: 0,
    durationSec: 180,
    jogAngleDeg: 0,
    scratchBendPct: 0,
    vuLevel: 0,
  };
}

interface DeckAudioBus {
  input: GainNode;
  trimGain: GainNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  cfxLpf: BiquadFilterNode;
  cfxHpf: BiquadFilterNode;
  channelGain: GainNode;
  analyser: AnalyserNode;
}

function buildDeckAudioBus(ctx: AudioContext, destination: AudioNode): DeckAudioBus {
  const input = ctx.createGain();
  const trimGain = ctx.createGain();

  const eqLow = ctx.createBiquadFilter();
  eqLow.type = 'lowshelf';
  eqLow.frequency.value = 120;

  const eqMid = ctx.createBiquadFilter();
  eqMid.type = 'peaking';
  eqMid.frequency.value = 1000;
  eqMid.Q.value = 0.9;

  const eqHigh = ctx.createBiquadFilter();
  eqHigh.type = 'highshelf';
  eqHigh.frequency.value = 6500;

  const cfxLpf = ctx.createBiquadFilter();
  cfxLpf.type = 'lowpass';
  cfxLpf.frequency.value = 20000;
  cfxLpf.Q.value = 1.4;

  const cfxHpf = ctx.createBiquadFilter();
  cfxHpf.type = 'highpass';
  cfxHpf.frequency.value = 20;
  cfxHpf.Q.value = 1.4;

  const channelGain = ctx.createGain();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 128;
  analyser.smoothingTimeConstant = 0.78;

  input.connect(trimGain);
  trimGain.connect(eqLow);
  eqLow.connect(eqMid);
  eqMid.connect(eqHigh);
  eqHigh.connect(cfxLpf);
  cfxLpf.connect(cfxHpf);
  cfxHpf.connect(channelGain);
  channelGain.connect(analyser);
  analyser.connect(destination);

  return {
    input,
    trimGain,
    eqLow,
    eqMid,
    eqHigh,
    cfxLpf,
    cfxHpf,
    channelGain,
    analyser,
  };
}

function snapYoutubeSpeed(rate: number): number {
  const choices = [0.5, 0.75, 1, 1.25, 1.5, 2];
  let best = 1;
  let minDiff = Infinity;
  for (const c of choices) {
    const d = Math.abs(rate - c);
    if (d < minDiff) {
      minDiff = d;
      best = c;
    }
  }
  return best;
}

function formatDeckClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function DdjControllerPanel({
  externalDeckLoad,
  availableTracks = [],
  activeDawTitle,
  onExportDawToDeck,
}: DdjControllerPanelProps) {
  const trackPool = useMemo(() => {
    const seen = new Set<string>();
    const combined: DdjDeckTrack[] = [];
    for (const t of [...availableTracks, ...DEFAULT_BUILT_IN_DECK_TRACKS]) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        combined.push(t);
      }
    }
    return combined;
  }, [availableTracks]);

  const [deck1, setDeck1] = useState<DeckRuntimeState>(() =>
    createInitialDeckState(DEFAULT_BUILT_IN_DECK_TRACKS[2]) // Desi Dhol & Bhangra Groove ready to play
  );
  const [deck2, setDeck2] = useState<DeckRuntimeState>(() =>
    createInitialDeckState(DEFAULT_BUILT_IN_DECK_TRACKS[0]) // Techno 909 Rolling Top ready to mix
  );

  const [crossfader, setCrossfader] = useState<number>(0); // -1 Deck 1 .. 0 Blend .. +1 Deck 2
  const [masterVol, setMasterVol] = useState<number>(0.92);
  const [selectedBeatFx, setSelectedBeatFx] = useState<BeatFxName>('ECHO');
  const [beatFxDepth, setBeatFxDepth] = useState<number>(0.45);
  const [beatFxOn, setBeatFxOn] = useState<boolean>(false);
  const [masterDeck, setMasterDeck] = useState<1 | 2>(1);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loadingDawDeck, setLoadingDawDeck] = useState<1 | 2 | null>(null);

  // Refs for low-latency Web Audio scheduling & mixer state
  const deck1Ref = useRef(deck1);
  deck1Ref.current = deck1;
  const deck2Ref = useRef(deck2);
  deck2Ref.current = deck2;
  const crossfaderRef = useRef(crossfader);
  crossfaderRef.current = crossfader;
  const masterVolRef = useRef(masterVol);
  masterVolRef.current = masterVol;
  const beatFxRef = useRef({ on: beatFxOn, fx: selectedBeatFx, depth: beatFxDepth });
  beatFxRef.current = { on: beatFxOn, fx: selectedBeatFx, depth: beatFxDepth };

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const delayNodeRef = useRef<DelayNode | null>(null);
  const delayWetRef = useRef<GainNode | null>(null);
  const bus1Ref = useRef<DeckAudioBus | null>(null);
  const bus2Ref = useRef<DeckAudioBus | null>(null);

  const audioElem1Ref = useRef<HTMLAudioElement | null>(null);
  const audioElem2Ref = useRef<HTMLAudioElement | null>(null);
  const mediaSource1ConnectedRef = useRef<boolean>(false);
  const mediaSource2ConnectedRef = useRef<boolean>(false);

  const ytIframe1Ref = useRef<HTMLIFrameElement | null>(null);
  const ytIframe2Ref = useRef<HTMLIFrameElement | null>(null);
  const fileInput1Ref = useRef<HTMLInputElement | null>(null);
  const fileInput2Ref = useRef<HTMLInputElement | null>(null);
  const lastExternalNonceRef = useRef<number>(0);

  const ensureDdjAudioGraph = useCallback(() => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    if (!audioCtxRef.current) {
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const masterLimiter = ctx.createDynamicsCompressor();
      masterLimiter.threshold.value = -1.5;
      masterLimiter.ratio.value = 16;

      const masterGain = ctx.createGain();
      masterGain.gain.value = masterVolRef.current;

      const delayNode = ctx.createDelay(1.0);
      delayNode.delayTime.value = 0.25;
      const delayFb = ctx.createGain();
      delayFb.gain.value = 0.38;
      const delayWet = ctx.createGain();
      delayWet.gain.value = 0;

      masterGain.connect(masterLimiter);
      masterLimiter.connect(ctx.destination);

      // FX delay send loop off masterGain
      masterGain.connect(delayNode);
      delayNode.connect(delayFb);
      delayFb.connect(delayNode);
      delayNode.connect(delayWet);
      delayWet.connect(masterLimiter);

      bus1Ref.current = buildDeckAudioBus(ctx, masterGain);
      bus2Ref.current = buildDeckAudioBus(ctx, masterGain);

      masterGainRef.current = masterGain;
      delayNodeRef.current = delayNode;
      delayWetRef.current = delayWet;
    }

    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }

    return {
      ctx: audioCtxRef.current,
      bus1: bus1Ref.current!,
      bus2: bus2Ref.current!,
      masterGain: masterGainRef.current!,
    };
  }, []);

  // Connect HTMLAudioElement 1 or 2 into its Web Audio Deck Bus once
  const attachAudioElementToBus = useCallback(
    (deckNum: 1 | 2, url: string) => {
      const { ctx, bus1, bus2 } = ensureDdjAudioGraph();
      const targetRef = deckNum === 1 ? audioElem1Ref : audioElem2Ref;
      const connectedFlag = deckNum === 1 ? mediaSource1ConnectedRef : mediaSource2ConnectedRef;
      const bus = deckNum === 1 ? bus1 : bus2;

      if (!targetRef.current) {
        const audio = new Audio();
        audio.crossOrigin = 'anonymous';
        audio.loop = true;
        targetRef.current = audio;
      }

      const audio = targetRef.current;
      if (!connectedFlag.current) {
        try {
          const srcNode = ctx.createMediaElementSource(audio);
          srcNode.connect(bus.input);
          connectedFlag.current = true;
        } catch {
          // If CORS or re-attach occurs, fallback remains functional via element volume
        }
      }

      if (audio.src !== url) {
        audio.src = url;
        audio.load();
      }
      return audio;
    },
    [ensureDdjAudioGraph]
  );

  // Sync External Load Prop (e.g. "Load to Deck 1/2" from Stream Player or Library)
  useEffect(() => {
    if (!externalDeckLoad || externalDeckLoad.nonce === lastExternalNonceRef.current) return;
    lastExternalNonceRef.current = externalDeckLoad.nonce;
    const { deck, track } = externalDeckLoad;
    const setter = deck === 1 ? setDeck1 : setDeck2;

    if (track.sourceType === 'audio-url' && track.audioUrl) {
      const el = attachAudioElementToBus(deck, track.audioUrl);
      el.pause();
      el.currentTime = 0;
    } else {
      const el = deck === 1 ? audioElem1Ref.current : audioElem2Ref.current;
      if (el) el.pause();
    }

    setter((prev) => ({
      ...prev,
      track,
      isPlaying: false,
      positionSec: 0,
      cuePointPct: 0,
      scratchBendPct: 0,
    }));
    setStatusMsg(`Loaded "${track.title}" onto Deck ${deck}`);
  }, [attachAudioElementToBus, externalDeckLoad]);

  // Apply real-time EQ, Color Filter (LPF/HPF), Channel Volume, Crossfader & Master Gain to Web Audio nodes
  useEffect(() => {
    const ctx = audioCtxRef.current;
    const bus1 = bus1Ref.current;
    const bus2 = bus2Ref.current;
    const masterGain = masterGainRef.current;
    const delayWet = delayWetRef.current;
    if (!ctx || !bus1 || !bus2 || !masterGain) return;

    const now = ctx.currentTime;
    const xf = crossfader; // -1 (Deck 1 full) .. 0 (Equal) .. +1 (Deck 2 full)
    const xfGain1 = Math.min(1, 1 - Math.max(0, xf));
    const xfGain2 = Math.min(1, 1 + Math.min(0, xf));

    const applyBus = (bus: DeckAudioBus, d: DeckRuntimeState, xfGain: number) => {
      bus.trimGain.gain.setTargetAtTime(d.trim, now, 0.03);
      bus.eqLow.gain.setTargetAtTime(d.eqLow, now, 0.03);
      bus.eqMid.gain.setTargetAtTime(d.eqMid, now, 0.03);
      bus.eqHigh.gain.setTargetAtTime(d.eqHigh, now, 0.03);

      // Color Filter: negative sweeps LPF down from 20kHz -> 220Hz; positive sweeps HPF up from 20Hz -> 6200Hz
      if (d.cfxFilter < -2) {
        const norm = Math.abs(d.cfxFilter) / 100;
        const lpfHz = 20000 * Math.pow(220 / 20000, norm);
        bus.cfxLpf.frequency.setTargetAtTime(lpfHz, now, 0.03);
        bus.cfxHpf.frequency.setTargetAtTime(20, now, 0.03);
      } else if (d.cfxFilter > 2) {
        const norm = d.cfxFilter / 100;
        const hpfHz = 20 * Math.pow(5800 / 20, norm);
        bus.cfxHpf.frequency.setTargetAtTime(hpfHz, now, 0.03);
        bus.cfxLpf.frequency.setTargetAtTime(20000, now, 0.03);
      } else {
        bus.cfxLpf.frequency.setTargetAtTime(20000, now, 0.03);
        bus.cfxHpf.frequency.setTargetAtTime(20, now, 0.03);
      }

      bus.channelGain.gain.setTargetAtTime(d.channelVol * xfGain, now, 0.03);
    };

    applyBus(bus1, deck1, xfGain1);
    applyBus(bus2, deck2, xfGain2);
    masterGain.gain.setTargetAtTime(masterVol, now, 0.03);

    if (delayWet) {
      delayWet.gain.setTargetAtTime(
        beatFxOn && selectedBeatFx === 'ECHO' ? beatFxDepth * 0.58 : 0,
        now,
        0.05
      );
    }

    // Sync Audio element playback rates & play state
    const syncHtmlAudio = (el: HTMLAudioElement | null, d: DeckRuntimeState) => {
      if (!el || d.track.sourceType !== 'audio-url') return;
      const effectiveRate = Math.max(0.25, Math.min(3.5, d.speed + d.scratchBendPct / 100));
      el.playbackRate = effectiveRate;
      if ('preservesPitch' in el) {
        (el as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = d.keyLock;
      }
      if (d.isPlaying && el.paused) {
        void el.play().catch(() => {});
      } else if (!d.isPlaying && !el.paused) {
        el.pause();
      }
    };
    syncHtmlAudio(audioElem1Ref.current, deck1);
    syncHtmlAudio(audioElem2Ref.current, deck2);

    // Sync YouTube Iframe Speed & Crossfader Volume via postMessage
    const syncYt = (iframe: HTMLIFrameElement | null, d: DeckRuntimeState, xfGain: number) => {
      if (!iframe?.contentWindow || d.track.sourceType !== 'youtube') return;
      const vol = Math.round(Math.max(0, Math.min(100, d.channelVol * xfGain * masterVol * 100)));
      const rate = snapYoutubeSpeed(d.speed);
      try {
        iframe.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'setVolume', args: [vol] }),
          '*'
        );
        iframe.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [rate] }),
          '*'
        );
      } catch {
        // ignore cross-origin guard
      }
    };
    syncYt(ytIframe1Ref.current, deck1, xfGain1);
    syncYt(ytIframe2Ref.current, deck2, xfGain2);
  }, [deck1, deck2, crossfader, masterVol, beatFxOn, selectedBeatFx, beatFxDepth]);

  // Dual-Deck Synth Loop Scheduler + Jog Wheel Spin + VU Meter loop
  const stepRef1 = useRef(0);
  const stepRef2 = useRef(0);
  const nextTimeRef1 = useRef(0);
  const nextTimeRef2 = useRef(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const d1 = deck1Ref.current;
      const d2 = deck2Ref.current;
      const anyPlaying = d1.isPlaying || d2.isPlaying;
      if (!anyPlaying) return;

      const { ctx, bus1, bus2 } = ensureDdjAudioGraph();

      const scheduleSynthDeck = (
        d: DeckRuntimeState,
        bus: DeckAudioBus,
        stepCounter: React.MutableRefObject<number>,
        nextNoteTime: React.MutableRefObject<number>
      ) => {
        if (!d.isPlaying || d.track.sourceType !== 'synth-loop') return;
        const effectiveBpm = Math.max(
          45,
          Math.min(280, d.track.bpm * (d.speed + d.scratchBendPct / 100))
        );
        const stepSec = 60 / effectiveBpm / 4;
        if (nextNoteTime.current < ctx.currentTime - 0.3 || nextNoteTime.current === 0) {
          nextNoteTime.current = ctx.currentTime + 0.04;
        }

        const companion =
          DJ_COMPANION_LOOPS.find((c) => c.id === d.track.loopPresetId) || DJ_COMPANION_LOOPS[0];

        while (nextNoteTime.current < ctx.currentTime + 0.12) {
          const step = stepCounter.current % 16;
          const t = nextNoteTime.current;
          (Object.keys(companion.drums) as DrumTrackId[]).forEach((drumId) => {
            const pattern = companion.drums[drumId];
            if (pattern && pattern[step]) {
              triggerDrumSound(
                ctx,
                bus.input,
                drumId,
                t,
                drumId === 'kick' ? 0.92 : 0.72,
                d.track.loopPresetId === 'dhol_festival' ? 'Desi & Afro' : '909 Club'
              );
            }
          });
          if (companion.bass && companion.bass[step]) {
            triggerBassNote(ctx, bus.input, companion.bass[step], t, stepSec, 0.78);
          }
          if (companion.arp && companion.arp[step]) {
            triggerLeadOrArp(ctx, bus.input, companion.arp[step], t, stepSec, 0.6, true);
          }

          nextNoteTime.current += stepSec;
          stepCounter.current += 1;
        }
      };

      scheduleSynthDeck(d1, bus1, stepRef1, nextTimeRef1);
      scheduleSynthDeck(d2, bus2, stepRef2, nextTimeRef2);
    }, 25);

    return () => window.clearInterval(timer);
  }, [ensureDdjAudioGraph]);

  // Smooth UI animation loop for Jog Platters, Elapsed Time, and Audio-Driven VU LEDs
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (nowTs: number) => {
      const dt = Math.min(0.1, (nowTs - lastTs) / 1000);
      lastTs = nowTs;

      const sampleVu = (bus: DeckAudioBus | null, isPlay: boolean): number => {
        if (!bus || !isPlay) return 0;
        const arr = new Uint8Array(bus.analyser.frequencyBinCount);
        bus.analyser.getByteFrequencyData(arr);
        let sum = 0;
        for (let i = 0; i < Math.min(20, arr.length); i++) sum += arr[i];
        return Math.min(1, sum / (20 * 190));
      };

      const d1 = deck1Ref.current;
      const d2 = deck2Ref.current;

      if (d1.isPlaying || d1.vuLevel > 0.01) {
        const audioEl = audioElem1Ref.current;
        const nextPos =
          d1.track.sourceType === 'audio-url' && audioEl
            ? audioEl.currentTime
            : d1.positionSec + dt * d1.speed;
        const nextDur =
          d1.track.sourceType === 'audio-url' && audioEl && Number.isFinite(audioEl.duration)
            ? audioEl.duration
            : d1.durationSec;
        const vu1 =
          d1.track.sourceType === 'youtube' && d1.isPlaying
            ? Math.min(1, 0.45 + 0.35 * Math.abs(Math.sin(nowTs * 0.009)) * d1.channelVol)
            : sampleVu(bus1Ref.current, d1.isPlaying);

        setDeck1((prev) => ({
          ...prev,
          jogAngleDeg: prev.isPlaying
            ? (prev.jogAngleDeg + dt * 165 * (prev.speed + prev.scratchBendPct / 100)) % 360
            : prev.jogAngleDeg,
          positionSec: nextPos,
          durationSec: nextDur,
          vuLevel: vu1,
        }));
      }

      if (d2.isPlaying || d2.vuLevel > 0.01) {
        const audioEl = audioElem2Ref.current;
        const nextPos =
          d2.track.sourceType === 'audio-url' && audioEl
            ? audioEl.currentTime
            : d2.positionSec + dt * d2.speed;
        const nextDur =
          d2.track.sourceType === 'audio-url' && audioEl && Number.isFinite(audioEl.duration)
            ? audioEl.duration
            : d2.durationSec;
        const vu2 =
          d2.track.sourceType === 'youtube' && d2.isPlaying
            ? Math.min(1, 0.45 + 0.35 * Math.abs(Math.cos(nowTs * 0.0085)) * d2.channelVol)
            : sampleVu(bus2Ref.current, d2.isPlaying);

        setDeck2((prev) => ({
          ...prev,
          jogAngleDeg: prev.isPlaying
            ? (prev.jogAngleDeg + dt * 165 * (prev.speed + prev.scratchBendPct / 100)) % 360
            : prev.jogAngleDeg,
          positionSec: nextPos,
          durationSec: nextDur,
          vuLevel: vu2,
        }));
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Cleanup audio elements on unmount
  useEffect(() => {
    return () => {
      if (audioElem1Ref.current) audioElem1Ref.current.pause();
      if (audioElem2Ref.current) audioElem2Ref.current.pause();
    };
  }, []);

  const togglePlayDeck = (deckNum: 1 | 2) => {
    const { ctx } = ensureDdjAudioGraph();
    const setter = deckNum === 1 ? setDeck1 : setDeck2;
    const cur = deckNum === 1 ? deck1Ref.current : deck2Ref.current;
    const iframe = deckNum === 1 ? ytIframe1Ref.current : ytIframe2Ref.current;
    const nextPlay = !cur.isPlaying;

    if (deckNum === 1 && nextPlay) nextTimeRef1.current = ctx.currentTime + 0.04;
    if (deckNum === 2 && nextPlay) nextTimeRef2.current = ctx.currentTime + 0.04;

    if (cur.track.sourceType === 'audio-url' && cur.track.audioUrl) {
      const el = attachAudioElementToBus(deckNum, cur.track.audioUrl);
      if (nextPlay) {
        void el.play().catch(() => {});
      } else {
        el.pause();
      }
    }

    if (cur.track.sourceType === 'youtube' && iframe?.contentWindow) {
      try {
        iframe.contentWindow.postMessage(
          JSON.stringify({
            event: 'command',
            func: nextPlay ? 'playVideo' : 'pauseVideo',
            args: [],
          }),
          '*'
        );
      } catch {
        // ignore
      }
    }

    setter((prev) => ({ ...prev, isPlaying: nextPlay }));
  };

  const handleCueDeck = (deckNum: 1 | 2) => {
    const cur = deckNum === 1 ? deck1Ref.current : deck2Ref.current;
    const setter = deckNum === 1 ? setDeck1 : setDeck2;
    const { ctx, bus1, bus2 } = ensureDdjAudioGraph();
    const bus = deckNum === 1 ? bus1 : bus2;

    if (cur.track.sourceType === 'audio-url') {
      const el = deckNum === 1 ? audioElem1Ref.current : audioElem2Ref.current;
      if (el && Number.isFinite(el.duration)) {
        el.currentTime = cur.cuePointPct * el.duration;
        el.pause();
      }
    } else if (cur.track.sourceType === 'synth-loop') {
      if (deckNum === 1) stepRef1.current = 0;
      else stepRef2.current = 0;
      triggerDrumSound(ctx, bus.input, 'kick', ctx.currentTime + 0.01, 0.85, '909 Club');
    }

    setter((prev) => ({
      ...prev,
      isPlaying: false,
      positionSec: prev.cuePointPct * prev.durationSec,
    }));
  };

  const handleBeatSync = (deckNum: 1 | 2) => {
    const source = deckNum === 1 ? deck2Ref.current : deck1Ref.current;
    const target = deckNum === 1 ? deck1Ref.current : deck2Ref.current;
    const setter = deckNum === 1 ? setDeck1 : setDeck2;
    const targetEffectiveBpm = source.track.bpm * source.speed;
    const matchedSpeed = Math.max(
      0.5,
      Math.min(2.0, Number((targetEffectiveBpm / Math.max(40, target.track.bpm)).toFixed(2)))
    );
    setter((prev) => ({ ...prev, speed: matchedSpeed }));
    setMasterDeck(deckNum === 1 ? 2 : 1);
    setStatusMsg(
      `Synced Deck ${deckNum} to ${targetEffectiveBpm.toFixed(1)} BPM (${matchedSpeed.toFixed(2)}x speed)`
    );
  };

  const handleLoadTrackToDeck = (deckNum: 1 | 2, track: DdjDeckTrack) => {
    const setter = deckNum === 1 ? setDeck1 : setDeck2;
    const audioEl = deckNum === 1 ? audioElem1Ref.current : audioElem2Ref.current;
    if (audioEl) audioEl.pause();
    if (track.sourceType === 'audio-url' && track.audioUrl) {
      attachAudioElementToBus(deckNum, track.audioUrl);
    }
    setter((prev) => ({
      ...prev,
      track,
      isPlaying: false,
      positionSec: 0,
      cuePointPct: 0,
    }));
    setStatusMsg(`Loaded "${track.title}" into Deck ${deckNum}`);
  };

  const handleUploadLocalFileToDeck = (deckNum: 1 | 2, file: File) => {
    const url = URL.createObjectURL(file);
    const cleanTitle = file.name.replace(/\.[^.]+$/, '');
    const customTrack: DdjDeckTrack = {
      id: `local-${Date.now()}-${deckNum}`,
      title: cleanTitle,
      artist: 'Local Audio File',
      bpm: 120,
      musicalKey: 'Custom',
      durationLabel: 'Audio File',
      coverAccent: deckNum === 1 ? 'from-orange-500 to-rose-600' : 'from-cyan-500 to-indigo-600',
      sourceType: 'audio-url',
      audioUrl: url,
    };
    const el = attachAudioElementToBus(deckNum, url);
    el.pause();
    const setter = deckNum === 1 ? setDeck1 : setDeck2;
    setter((prev) => ({
      ...prev,
      track: customTrack,
      isPlaying: false,
      positionSec: 0,
    }));
    setStatusMsg(`Loaded local file "${cleanTitle}" on Deck ${deckNum} — ready to scratch & adjust speed!`);
  };

  const handleFirePerformancePad = (deckNum: 1 | 2, padIndex: number) => {
    const { ctx, bus1, bus2 } = ensureDdjAudioGraph();
    const d = deckNum === 1 ? deck1Ref.current : deck2Ref.current;
    const bus = deckNum === 1 ? bus1 : bus2;
    const setter = deckNum === 1 ? setDeck1 : setDeck2;
    const now = ctx.currentTime + 0.01;

    if (d.padMode === 'SAMPLER') {
      const sounds: Array<() => void> = [
        () => triggerDrumSound(ctx, bus.input, 'kick', now, 0.95, '808 Trap'),
        () => triggerDrumSound(ctx, bus.input, 'snare', now, 0.9, '909 Club'),
        () => triggerDrumSound(ctx, bus.input, 'clap', now, 0.9, '909 Club'),
        () => triggerDrumSound(ctx, bus.input, 'perc', now, 0.95, 'Desi & Afro'),
        () => triggerDjTransitionFx(ctx, bus.input, 'riser'),
        () => triggerDjTransitionFx(ctx, bus.input, 'drop'),
        () => triggerDjTransitionFx(ctx, bus.input, 'brass_hit'),
        () => triggerDjTransitionFx(ctx, bus.input, 'reverse_cymbal'),
      ];
      sounds[padIndex]?.();
      return;
    }

    if (d.padMode === 'PAD FX') {
      const fxList: Array<() => void> = [
        () => triggerDjTransitionFx(ctx, bus.input, 'riser'),
        () => triggerDjTransitionFx(ctx, bus.input, 'drop'),
        () => triggerDjTransitionFx(ctx, bus.input, 'brass_hit'),
        () => triggerDjTransitionFx(ctx, bus.input, 'reverse_cymbal'),
        () => setter((p) => ({ ...p, cfxFilter: -55 })),
        () => setter((p) => ({ ...p, cfxFilter: 55 })),
        () => setter((p) => ({ ...p, cfxFilter: 0 })),
        () => triggerDrumSound(ctx, bus.input, 'timpani', now, 0.95, '808 Trap'),
      ];
      fxList[padIndex]?.();
      return;
    }

    if (d.padMode === 'BEAT JUMP') {
      const deltaSec = (padIndex - 3.5) * 4;
      const el = deckNum === 1 ? audioElem1Ref.current : audioElem2Ref.current;
      if (d.track.sourceType === 'audio-url' && el && Number.isFinite(el.duration)) {
        el.currentTime = Math.max(0, Math.min(el.duration - 0.5, el.currentTime + deltaSec));
      } else {
        if (deckNum === 1) stepRef1.current = Math.max(0, stepRef1.current + (padIndex % 4) * 4);
        else stepRef2.current = Math.max(0, stepRef2.current + (padIndex % 4) * 4);
      }
      setter((p) => ({
        ...p,
        positionSec: Math.max(0, p.positionSec + deltaSec),
        jogAngleDeg: (p.jogAngleDeg + deltaSec * 45) % 360,
      }));
      return;
    }

    // HOT CUE
    const cuePct = d.hotCuesPct[padIndex] ?? padIndex * 0.125;
    const el = deckNum === 1 ? audioElem1Ref.current : audioElem2Ref.current;
    if (d.track.sourceType === 'audio-url' && el && Number.isFinite(el.duration)) {
      el.currentTime = cuePct * el.duration;
      if (!d.isPlaying) {
        void el.play().catch(() => {});
        setter((p) => ({ ...p, isPlaying: true, cuePointPct: cuePct }));
      }
    } else if (d.track.sourceType === 'youtube') {
      const iframe = deckNum === 1 ? ytIframe1Ref.current : ytIframe2Ref.current;
      if (iframe?.contentWindow) {
        try {
          iframe.contentWindow.postMessage(
            JSON.stringify({ event: 'command', func: 'seekTo', args: [Math.round(cuePct * 180), true] }),
            '*'
          );
          iframe.contentWindow.postMessage(
            JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
            '*'
          );
        } catch {
          // ignore
        }
      }
      setter((p) => ({ ...p, isPlaying: true, positionSec: cuePct * 180 }));
    } else {
      if (deckNum === 1) stepRef1.current = padIndex * 2;
      else stepRef2.current = padIndex * 2;
      triggerBrassSection(ctx, bus.input, 48 + padIndex * 2, now, 0.22, 0.72);
      if (!d.isPlaying) {
        setter((p) => ({ ...p, isPlaying: true }));
      }
    }
  };

  const handleFireGlobalBeatFx = () => {
    const { ctx, masterGain } = ensureDdjAudioGraph();
    const nextOn = !beatFxOn;
    setBeatFxOn(nextOn);
    if (!nextOn) return;

    if (selectedBeatFx === 'RISER') triggerDjTransitionFx(ctx, masterGain, 'riser');
    else if (selectedBeatFx === 'SUB DROP') triggerDjTransitionFx(ctx, masterGain, 'drop');
    else if (selectedBeatFx === 'BRASS HIT') triggerDjTransitionFx(ctx, masterGain, 'brass_hit');
    else if (selectedBeatFx === 'REV CYMBAL') triggerDjTransitionFx(ctx, masterGain, 'reverse_cymbal');
    else if (selectedBeatFx === 'BACKSPIN') {
      triggerDjTransitionFx(ctx, masterGain, 'reverse_cymbal');
      setDeck1((p) => (p.isPlaying ? { ...p, jogAngleDeg: (p.jogAngleDeg - 240) % 360 } : p));
      setDeck2((p) => (p.isPlaying ? { ...p, jogAngleDeg: (p.jogAngleDeg - 240) % 360 } : p));
    }
  };

  const renderDeckUnit = (deckNum: 1 | 2) => {
    const d = deckNum === 1 ? deck1 : deck2;
    const setter = deckNum === 1 ? setDeck1 : setDeck2;
    const fileRef = deckNum === 1 ? fileInput1Ref : fileInput2Ref;
    const ytRef = deckNum === 1 ? ytIframe1Ref : ytIframe2Ref;
    const effectiveBpm = (d.track.bpm * (d.speed + d.scratchBendPct / 100)).toFixed(1);

    const padLabels: Record<PadMode, string[]> = {
      'HOT CUE': ['CUE 1', 'CUE 2', 'CUE 3', 'CUE 4', 'DROP 1', 'DROP 2', 'BRIDGE', 'OUTRO'],
      'PAD FX': ['RISER', 'SUB DROP', 'BRASS', 'CYMBAL', 'LPF ON', 'HPF ON', 'FX OFF', 'TIMPANI'],
      'BEAT JUMP': ['-16B', '-8B', '-4B', '-1B', '+1B', '+4B', '+8B', '+16B'],
      SAMPLER: ['808 KICK', '909 SNR', 'CLAP', 'DHOL', 'RISER', 'DROP', 'HORN', 'SWEEP'],
    };

    return (
      <div className="rounded-xl bg-[#18191d] border border-white/10 p-3.5 sm:p-4 flex flex-col gap-3.5 shadow-inner">
        {/* Deck Header: Track Selector + Load Audio + BPM/Speed Readout */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded bg-orange-500 text-black text-[11px] font-black tracking-wide shrink-0">
              DECK {deckNum}
            </span>
            <span className="text-xs font-bold text-white truncate max-w-[175px]">
              {d.track.title}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
            <span className="px-2 py-0.5 rounded bg-black/70 border border-white/10 text-orange-400 font-bold">
              {effectiveBpm} BPM
            </span>
            <span className="px-2 py-0.5 rounded bg-black/70 border border-emerald-500/30 text-emerald-400 font-bold">
              {d.speed.toFixed(2)}x
            </span>
          </div>
        </div>

        {/* Track Picker + Upload Local MP3/WAV + Load Active DAW */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={trackPool.some((t) => t.id === d.track.id) ? d.track.id : ''}
            onChange={(e) => {
              const found = trackPool.find((t) => t.id === e.target.value);
              if (found) handleLoadTrackToDeck(deckNum, found);
            }}
            aria-label={`Select track for Deck ${deckNum}`}
            className="flex-1 min-w-[140px] h-9 px-2.5 rounded-lg bg-[#101114] border border-white/15 text-xs text-slate-100 focus:outline-none focus:border-orange-500"
          >
            {!trackPool.some((t) => t.id === d.track.id) && (
              <option value="">{d.track.title}</option>
            )}
            {trackPool.map((item) => (
              <option key={item.id} value={item.id}>
                {item.sourceType === 'synth-loop' ? 'Loop: ' : item.sourceType === 'audio-url' ? 'File: ' : 'Stream: '}
                {item.title} ({item.bpm} BPM)
              </option>
            ))}
          </select>

          <input
            ref={fileRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadLocalFileToDeck(deckNum, f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="h-9 px-2.5 rounded-lg bg-[#23252c] hover:bg-[#2d3039] border border-white/10 text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            title="Load MP3 / WAV / M4A song from your device"
          >
            <Upload className="w-3.5 h-3.5 text-orange-400" />
            <span>Load Audio</span>
          </button>

          {onExportDawToDeck && (
            <button
              type="button"
              disabled={loadingDawDeck === deckNum}
              onClick={async () => {
                setLoadingDawDeck(deckNum);
                try {
                  const track = await onExportDawToDeck(deckNum);
                  if (track) handleLoadTrackToDeck(deckNum, track);
                } finally {
                  setLoadingDawDeck(null);
                }
              }}
              className="h-9 px-2.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/40 text-[11px] font-semibold text-orange-300 whitespace-nowrap shrink-0 disabled:opacity-50"
              title={`Bounce ${activeDawTitle || 'Studio Project'} WAV onto Deck ${deckNum}`}
            >
              {loadingDawDeck === deckNum ? 'Rendering...' : 'Load Studio Mix'}
            </button>
          )}
        </div>

        {/* Hidden/Compact YouTube Monitor when Deck plays a streamed song */}
        {d.track.sourceType === 'youtube' && d.track.youtubeId && (
          <div className="flex items-center gap-2.5 rounded-lg bg-black/70 border border-white/10 p-2">
            <div className="w-24 h-14 rounded overflow-hidden shrink-0 bg-black">
              <iframe
                ref={ytRef}
                title={`Deck ${deckNum} Stream`}
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                  d.track.youtubeId
                )}?enablejsapi=1&rel=0&modestbranding=1${d.isPlaying ? '&autoplay=1' : ''}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                className="w-full h-full border-0"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-white truncate">{d.track.title}</p>
              <p className="text-[10px] text-slate-400 truncate">
                {d.track.artist} · YouTube Stream Sync ({snapYoutubeSpeed(d.speed)}x rate)
              </p>
            </div>
          </div>
        )}

        {/* Top Orange Loop & Sync Row (Pioneer DDJ-FLX4 signature row) */}
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() =>
              setter((p) => ({
                ...p,
                cuePointPct: p.durationSec > 0 ? p.positionSec / p.durationSec : 0,
              }))
            }
            className="h-8 rounded-md bg-orange-500 hover:bg-orange-400 text-black text-[10px] font-black tracking-wide"
          >
            IN
          </button>
          <button
            type="button"
            onClick={() => setter((p) => ({ ...p, loopActive: !p.loopActive }))}
            className={`h-8 rounded-md text-[10px] font-black tracking-wide border ${
              d.loopActive
                ? 'bg-orange-500 text-black border-orange-400'
                : 'bg-orange-500/80 hover:bg-orange-500 text-black border-orange-500/40'
            }`}
          >
            OUT / LOOP
          </button>
          <button
            type="button"
            onClick={() =>
              setter((p) => ({
                ...p,
                loopBeats: p.loopBeats === 4 ? 8 : p.loopBeats === 8 ? 2 : 4,
                loopActive: true,
              }))
            }
            className="h-8 rounded-md bg-[#23252c] hover:bg-[#2f323b] border border-orange-500/40 text-orange-300 text-[10px] font-bold"
          >
            {d.loopBeats} BEAT
          </button>
          <button
            type="button"
            onClick={() => handleBeatSync(deckNum)}
            className={`h-8 rounded-md text-[10px] font-black tracking-wide border inline-flex items-center justify-center gap-1 ${
              masterDeck !== deckNum
                ? 'bg-orange-500/20 border-orange-500 text-orange-300 hover:bg-orange-500 hover:text-black'
                : 'bg-[#23252c] border-white/15 text-slate-300 hover:border-orange-500'
            }`}
            title="Match BPM & Speed to opposite deck"
          >
            <Link2 className="w-3 h-3" />
            <span>SYNC</span>
          </button>
        </div>

        {/* Center Platter Area: Jog Wheel + Tempo/Speed Fader */}
        <div className="flex items-center justify-between gap-3">
          {/* Interactive Tactile Jog Wheel (Drag to Scratch / Pitch Bend) */}
          <div className="flex-1 flex flex-col items-center justify-center gap-2">
            <div
              role="slider"
              aria-label={`Deck ${deckNum} Jog Wheel`}
              aria-valuemin={-25}
              aria-valuemax={25}
              aria-valuenow={Math.round(d.scratchBendPct)}
              tabIndex={0}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                ensureDdjAudioGraph();
              }}
              onPointerMove={(e) => {
                if (e.buttons !== 1 && e.pointerType === 'mouse') return;
                if (Math.abs(e.movementX) + Math.abs(e.movementY) < 1) return;
                const delta = e.movementX * 0.8 - e.movementY * 0.4;
                const audioEl = deckNum === 1 ? audioElem1Ref.current : audioElem2Ref.current;
                if (d.track.sourceType === 'audio-url' && audioEl && Number.isFinite(audioEl.duration)) {
                  audioEl.currentTime = Math.max(
                    0,
                    Math.min(audioEl.duration - 0.1, audioEl.currentTime + delta * 0.04)
                  );
                }
                setter((p) => ({
                  ...p,
                  jogAngleDeg: (p.jogAngleDeg + delta * 3.2) % 360,
                  scratchBendPct: Math.max(-24, Math.min(24, delta * 1.4)),
                }));
              }}
              onPointerUp={() => setter((p) => ({ ...p, scratchBendPct: 0 }))}
              onPointerCancel={() => setter((p) => ({ ...p, scratchBendPct: 0 }))}
              className="relative w-40 h-40 sm:w-44 sm:h-44 rounded-full bg-gradient-to-b from-[#2b2d34] via-[#17181c] to-[#0c0d0f] p-2.5 shadow-[0_12px_30px_rgba(0,0,0,0.85)] border border-white/15 cursor-grab active:cursor-grabbing select-none touch-none"
              title="Drag Jog Wheel to scratch or pitch-bend"
            >
              {/* Outer metallic ribbed bezel */}
              <div
                className="w-full h-full rounded-full border-2 border-[#343740] bg-[radial-gradient(circle_at_center,#22242a_0%,#111216_68%,#090a0c_100%)] relative flex items-center justify-center transition-transform duration-75"
                style={{ transform: `rotate(${d.jogAngleDeg}deg)` }}
              >
                {/* Vinyl concentric grooves */}
                <div className="absolute inset-2 rounded-full border border-white/5" />
                <div className="absolute inset-4 rounded-full border border-white/5" />
                {/* Rotating orange platter indicator */}
                <div className="absolute top-2 left-1/2 -translate-x-1/2 w-2 h-4 rounded-full bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.9)]" />
              </div>

              {/* Center static OLED Jog Display */}
              <div className="absolute inset-0 m-auto w-20 h-20 rounded-full bg-[#0b0c0f]/95 border border-orange-500/40 flex flex-col items-center justify-center text-center pointer-events-none shadow-inner">
                <Disc3
                  className={`w-4 h-4 text-orange-400 mb-0.5 ${
                    d.isPlaying ? 'animate-spin' : ''
                  }`}
                />
                <span className="text-[11px] font-mono font-bold text-white tabular-nums">
                  {formatDeckClock(d.positionSec)}
                </span>
                <span className="text-[9px] font-mono font-semibold text-orange-400 tabular-nums">
                  {d.scratchBendPct !== 0
                    ? `BEND ${d.scratchBendPct > 0 ? '+' : ''}${d.scratchBendPct.toFixed(0)}%`
                    : `${effectiveBpm} BPM`}
                </span>
              </div>
            </div>

            {/* CUE & PLAY/PAUSE Dual Circular Transport */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleCueDeck(deckNum)}
                className="w-12 h-12 rounded-full bg-[#131418] hover:bg-[#1f2128] border-2 border-orange-500 text-orange-400 text-[11px] font-black tracking-wide shadow-md active:scale-95 transition-transform"
                title="Return to Cue Point"
              >
                CUE
              </button>
              <button
                type="button"
                onClick={() => togglePlayDeck(deckNum)}
                className={`w-12 h-12 rounded-full border-2 flex items-center justify-center shadow-md active:scale-95 transition-all ${
                  d.isPlaying
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.4)]'
                    : 'bg-[#131418] border-emerald-500/70 text-emerald-400 hover:bg-emerald-500/10'
                }`}
                aria-label={d.isPlaying ? `Pause Deck ${deckNum}` : `Play Deck ${deckNum}`}
              >
                {d.isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
              </button>
            </div>
          </div>

          {/* Dedicated Vertical Tempo / Speed Controller */}
          <div className="w-24 rounded-xl bg-[#101114] border border-white/10 p-2.5 flex flex-col items-center gap-2 shrink-0">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              SPEED
            </span>
            <span className="text-xs font-mono font-black text-emerald-400 tabular-nums">
              {d.speed.toFixed(2)}x
            </span>

            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.01}
              value={d.speed}
              onChange={(e) => setter((p) => ({ ...p, speed: Number(e.target.value) }))}
              aria-label={`Deck ${deckNum} Speed Control`}
              className="w-full accent-orange-500 cursor-pointer"
            />

            <div className="grid grid-cols-2 gap-1 w-full">
              {[0.75, 1.0, 1.25, 1.5].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setter((p) => ({ ...p, speed: preset }))}
                  className={`py-1 rounded text-[10px] font-mono font-bold border ${
                    Math.abs(d.speed - preset) < 0.02
                      ? 'bg-orange-500 text-black border-orange-400'
                      : 'bg-[#1b1d23] text-slate-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {preset}x
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setter((p) => ({ ...p, keyLock: !p.keyLock }))}
              className={`w-full py-1 rounded text-[9px] font-bold border ${
                d.keyLock
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-[#1b1d23] text-slate-400 border-white/10'
              }`}
              title="Maintain vocal pitch when changing song speed"
            >
              {d.keyLock ? 'KEY LOCK' : 'VINYL PITCH'}
            </button>
          </div>
        </div>

        {/* Performance Pads Mode Selector + 8 Orange-Backlit Pads (2x4) */}
        <div className="space-y-2">
          <div className="grid grid-cols-4 gap-1">
            {(['HOT CUE', 'PAD FX', 'BEAT JUMP', 'SAMPLER'] as PadMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setter((p) => ({ ...p, padMode: mode }))}
                className={`py-1 rounded text-[9px] font-extrabold tracking-wide border transition-colors ${
                  d.padMode === mode
                    ? 'bg-orange-500 text-black border-orange-400'
                    : 'bg-[#101114] text-slate-400 border-white/10 hover:text-white'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {padLabels[d.padMode].map((label, idx) => (
              <button
                key={`${d.padMode}-${idx}`}
                type="button"
                onClick={() => handleFirePerformancePad(deckNum, idx)}
                className="h-11 rounded-md bg-[#131417] hover:bg-orange-500/20 active:bg-orange-500 active:text-black border-2 border-orange-500/80 shadow-[0_0_10px_rgba(249,115,22,0.18)] text-[10px] font-extrabold text-orange-300 transition-all active:scale-95"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderChannelStrip = (deckNum: 1 | 2) => {
    const d = deckNum === 1 ? deck1 : deck2;
    const setter = deckNum === 1 ? setDeck1 : setDeck2;
    const ledCount = 8;
    const activeLeds = Math.round(d.vuLevel * ledCount);

    return (
      <div className="rounded-lg bg-[#111216] border border-white/10 p-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-black text-orange-400">CH {deckNum}</span>
          <button
            type="button"
            onClick={() => setter((p) => ({ ...p, cueMonitor: !p.cueMonitor }))}
            className={`px-2 py-0.5 rounded text-[9px] font-black border ${
              d.cueMonitor
                ? 'bg-orange-500 text-black border-orange-400'
                : 'bg-[#1c1e24] text-slate-400 border-white/10'
            }`}
          >
            CUE
          </button>
        </div>

        {/* TRIM + 3-Band EQ + Color Filter */}
        {(
          [
            {
              label: 'TRIM',
              min: 0,
              max: 1.5,
              step: 0.05,
              val: d.trim,
              display: `${Math.round(d.trim * 100)}%`,
              onChange: (v: number) => setter((p) => ({ ...p, trim: v })),
            },
            {
              label: 'HI',
              min: -12,
              max: 12,
              step: 0.5,
              val: d.eqHigh,
              display: `${d.eqHigh > 0 ? '+' : ''}${d.eqHigh.toFixed(0)}`,
              onChange: (v: number) => setter((p) => ({ ...p, eqHigh: v })),
            },
            {
              label: 'MID',
              min: -12,
              max: 12,
              step: 0.5,
              val: d.eqMid,
              display: `${d.eqMid > 0 ? '+' : ''}${d.eqMid.toFixed(0)}`,
              onChange: (v: number) => setter((p) => ({ ...p, eqMid: v })),
            },
            {
              label: 'LOW',
              min: -12,
              max: 12,
              step: 0.5,
              val: d.eqLow,
              display: `${d.eqLow > 0 ? '+' : ''}${d.eqLow.toFixed(0)}`,
              onChange: (v: number) => setter((p) => ({ ...p, eqLow: v })),
            },
            {
              label: 'CFX',
              min: -100,
              max: 100,
              step: 2,
              val: d.cfxFilter,
              display: d.cfxFilter === 0 ? 'OFF' : d.cfxFilter < 0 ? 'LPF' : 'HPF',
              onChange: (v: number) => setter((p) => ({ ...p, cfxFilter: v })),
            },
          ] as const
        ).map((ctrl) => (
          <label key={ctrl.label} className="block space-y-0.5 text-[10px]">
            <div className="flex justify-between font-mono text-slate-400">
              <span className="font-bold text-slate-300">{ctrl.label}</span>
              <span>{ctrl.display}</span>
            </div>
            <input
              type="range"
              min={ctrl.min}
              max={ctrl.max}
              step={ctrl.step}
              value={ctrl.val}
              onChange={(e) => ctrl.onChange(Number(e.target.value))}
              className="w-full h-1.5 accent-orange-500 cursor-pointer"
            />
          </label>
        ))}

        {/* Live LED VU Meter + Channel Fader */}
        <div className="pt-1 border-t border-white/10 space-y-1.5">
          <div className="flex items-center gap-1 justify-center">
            {Array.from({ length: ledCount }, (_, idx) => {
              const lit = idx < activeLeds;
              const color =
                idx >= 6 ? 'bg-rose-500' : idx >= 4 ? 'bg-amber-400' : 'bg-emerald-400';
              return (
                <span
                  key={idx}
                  className={`h-2 flex-1 rounded-sm ${lit ? color : 'bg-white/10'}`}
                />
              );
            })}
          </div>
          <div className="flex justify-between text-[10px] font-mono text-slate-400">
            <span>VOL</span>
            <span className="text-white font-bold">{Math.round(d.channelVol * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={d.channelVol}
            onChange={(e) => setter((p) => ({ ...p, channelVol: Number(e.target.value) }))}
            className="w-full accent-white cursor-pointer"
          />
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-2xl bg-[#101114] text-white border border-white/15 p-3 sm:p-5 space-y-4 shadow-2xl">
      {/* Top Controller Brand Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-orange-500 to-amber-600 flex items-center justify-center text-black shadow-md">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-extrabold tracking-tight text-white">
              M2M DDJ-FLX4 Pro Dual-Deck Controller
            </h3>
            <p className="text-[11px] text-slate-400">
              Drag jog wheels to scratch, mix 2 decks live with 3-band EQ, LPF/HPF Color Filter, and 0.5x–2.0x Speed faders.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDeck1((p) => ({
                ...p,
                eqLow: 0,
                eqMid: 0,
                eqHigh: 0,
                cfxFilter: 0,
                speed: 1.0,
                trim: 1.0,
                channelVol: 0.9,
              }));
              setDeck2((p) => ({
                ...p,
                eqLow: 0,
                eqMid: 0,
                eqHigh: 0,
                cfxFilter: 0,
                speed: 1.0,
                trim: 1.0,
                channelVol: 0.9,
              }));
              setCrossfader(0);
              setBeatFxOn(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1d1f26] hover:bg-[#272a33] border border-white/15 text-xs font-semibold text-slate-200 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 text-orange-400" />
            <span>Reset Mixer</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-orange-500/10 border border-orange-500/30 text-xs text-orange-200">
          <span className="inline-flex items-center gap-1.5">
            <Headphones className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <span>{statusMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-orange-300 font-semibold hover:underline shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {/* Main 3-Section Controller Deck Layout (Deck 1 | Center Mixer | Deck 2) */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_290px_1fr] gap-4 items-stretch">
        {/* LEFT DECK 1 */}
        {renderDeckUnit(1)}

        {/* CENTER 2-CHANNEL PRO MIXER */}
        <div className="rounded-xl bg-[#16171b] border border-white/10 p-3.5 flex flex-col justify-between gap-3">
          {/* Master Vol */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-300 inline-flex items-center gap-1">
              <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              MASTER OUT
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={masterVol}
              onChange={(e) => setMasterVol(Number(e.target.value))}
              aria-label="Master output volume"
              className="w-28 accent-emerald-400"
            />
            <span className="text-[10px] font-mono font-bold text-emerald-400 w-9 text-right">
              {Math.round(masterVol * 100)}%
            </span>
          </div>

          {/* CH 1 & CH 2 Mixer Strips */}
          <div className="grid grid-cols-2 gap-2">
            {renderChannelStrip(1)}
            {renderChannelStrip(2)}
          </div>

          {/* BEAT FX Rack */}
          <div className="rounded-lg bg-[#101114] border border-white/10 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-400 inline-flex items-center gap-1">
                <Zap className="w-3.5 h-3.5" />
                BEAT FX
              </span>
              <select
                value={selectedBeatFx}
                onChange={(e) => setSelectedBeatFx(e.target.value as BeatFxName)}
                className="px-2 py-1 rounded bg-[#1b1d23] border border-white/10 text-[10px] font-bold text-white"
              >
                {(['ECHO', 'RISER', 'SUB DROP', 'BRASS HIT', 'REV CYMBAL', 'BACKSPIN'] as BeatFxName[]).map(
                  (fx) => (
                    <option key={fx} value={fx}>
                      {fx}
                    </option>
                  )
                )}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={beatFxDepth}
                onChange={(e) => setBeatFxDepth(Number(e.target.value))}
                className="flex-1 accent-orange-500 h-1.5"
                aria-label="Beat FX depth"
              />
              <button
                type="button"
                onClick={handleFireGlobalBeatFx}
                className={`px-3 py-1 rounded text-[10px] font-black border transition-all ${
                  beatFxOn
                    ? 'bg-orange-500 text-black border-orange-400 shadow-[0_0_12px_rgba(249,115,22,0.5)]'
                    : 'bg-[#1c1e24] text-orange-400 border-orange-500/50 hover:bg-orange-500/20'
                }`}
              >
                <span className="inline-flex items-center gap-1">
                  <Flame className="w-3 h-3" />
                  {beatFxOn ? 'FX ON' : 'FIRE FX'}
                </span>
              </button>
            </div>
          </div>

          {/* Horizontal Crossfader */}
          <div className="rounded-lg bg-[#0b0c0f] border border-white/10 p-3 space-y-2">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
              <button
                type="button"
                onClick={() => setCrossfader(-1)}
                className={`hover:text-orange-400 ${crossfader < -0.4 ? 'text-orange-400' : 'text-slate-400'}`}
              >
                DECK 1
              </button>
              <button
                type="button"
                onClick={() => setCrossfader(0)}
                className="text-emerald-400 hover:underline"
              >
                {crossfader === 0
                  ? 'CENTER BLEND'
                  : crossfader < 0
                    ? `D1 ${Math.round(Math.abs(crossfader) * 100)}%`
                    : `D2 ${Math.round(crossfader * 100)}%`}
              </button>
              <button
                type="button"
                onClick={() => setCrossfader(1)}
                className={`hover:text-orange-400 ${crossfader > 0.4 ? 'text-orange-400' : 'text-slate-400'}`}
              >
                DECK 2
              </button>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.02}
              value={crossfader}
              onChange={(e) => setCrossfader(Number(e.target.value))}
              aria-label="DJ Crossfader"
              className="w-full h-3 accent-orange-500 cursor-pointer"
            />
          </div>
        </div>

        {/* RIGHT DECK 2 */}
        {renderDeckUnit(2)}
      </div>
    </div>
  );
}
