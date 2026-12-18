import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Disc3,
  Download,
  Gauge,
  Headphones,
  Infinity as InfinityIcon,
  Layers,
  Loader2,
  Mic,
  Music,
  Play,
  Plus,
  Radio,
  Scissors,
  ShieldCheck,
  Shuffle,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Wand2,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  createUsageLog,
  recordUserUsageIncrement,
} from '../lib/firestoreService';
import { extractRateLimitWaitSeconds } from '../lib/aiRetryHelper';
import { acquireMicrophoneStream, describeMicrophoneError } from '../lib/microphonePermission';
import {
  ALL_STUDIO_TRACKS,
  ArrangementSection,
  BEAT_FUSION_GENRE_CHIPS,
  BEAT_INSTRUMENT_FOCUS_TAGS,
  BeatProject,
  buildFullArrangementSections,
  buildProceduralBeatFromPrompt,
  buildScaleMidiNotes,
  computeTotalArrangementSeconds,
  DJ_COMPANION_LOOPS,
  DRUM_KIT_MODELS,
  DRUM_TRACK_IDS,
  DrumKitModel,
  DrumTrackId,
  DurationPresetMode,
  formatTimeClock,
  midiToLabel,
  MIX_CHANNEL_LIST,
  MixTrackId,
  parseBeatFromAiText,
  PRESET_PROJECTS,
  secondsPerBar,
  StudioTrackId,
} from '../data/musicStudioPresets';
import {
  buildMasterChain,
  createDriveCurve,
  DjFxType,
  MasterChain,
  renderProjectToWav,
  triggerAcousticGuitar,
  triggerBassNote,
  triggerBrassSection,
  triggerChoirPad,
  triggerChordNotes,
  triggerDjTransitionFx,
  triggerDrumSound,
  triggerGrandPiano,
  triggerLeadOrArp,
  triggerStringsEnsemble,
} from '../lib/musicAudioEngine';
import { MusicStreamPlayerPanel } from './MusicStreamPlayerPanel';
import { MusicStemSplitterPanel } from './MusicStemSplitterPanel';
import { DdjControllerPanel } from './DdjControllerPanel';
import { VocalAutoTuneStudioPanel } from './VocalAutoTuneStudioPanel';
import type { DdjDeckTrack, StyleSuggestion } from './MusicStreamTypes';
import { decodeAudioSourceToBuffer } from '../lib/musicStemSplitter';

interface MusicStudioWorkspaceProps {
  selectedOptions: Record<string, string>;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onReportStatus?: (status: { isGenerating: boolean; hasAudio: boolean }) => void;
}

type StudioDeckTab = 'sequencer' | 'stream' | 'stems' | 'timeline' | 'dj' | 'mastering' | 'vocal';
type TrackFilterGroup = 'all' | 'drum' | 'synth' | 'orchestral';

const DURATION_CHOICES: Array<{ id: DurationPresetMode; label: string }> = [
  { id: 'loop', label: 'Loop' },
  { id: '3min', label: '3:30 Song' },
  { id: '5min', label: '5:00 Club' },
  { id: '10min', label: '10:00 Epic' },
  { id: 'infinite', label: '∞ Infinite' },
];

export function MusicStudioWorkspace({
  selectedOptions,
  onOpenAuth,
  onReportStatus,
}: MusicStudioWorkspaceProps) {
  const { firebaseUser, userProfile, isAdmin, getIdToken } = useAuth();

  const [project, setProject] = useState<BeatProject>(() => PRESET_PROJECTS[0]);
  const [promptInput, setPromptInput] = useState('');
  const [showFusionBuilder, setShowFusionBuilder] = useState(true);
  const [primaryGenreId, setPrimaryGenreId] = useState<string>('trap');
  const [fusionGenreId, setFusionGenreId] = useState<string>('desi');
  const [selectedInstruments, setSelectedInstruments] = useState<string[]>([
    'Heavy 808 Bass',
    'Desi Dhol & Perc',
  ]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [aiNotes, setAiNotes] = useState<string>('');

  const [activeTab, setActiveTab] = useState<StudioDeckTab>('stream');
  const [trackFilter, setTrackFilter] = useState<TrackFilterGroup>('all');
  const [dawSpeed, setDawSpeed] = useState<number>(1.0);
  const [ddjExternalLoad, setDdjExternalLoad] = useState<{
    deck: 1 | 2;
    track: DdjDeckTrack;
    nonce: number;
  } | null>(null);
  const [stemDemoRequest, setStemDemoRequest] = useState<{
    key: 'badshah' | 'arijit' | 'edm';
    label: string;
    nonce: number;
  } | null>(null);

  // Playback & Arrangement State
  const [isPlaying, setIsPlaying] = useState(false);
  const [arrangementPlayMode, setArrangementPlayMode] = useState<'song' | 'loop'>('song');
  const [currentStep, setCurrentStep] = useState<number>(-1);
  const [currentSectionIdx, setCurrentSectionIdx] = useState<number>(0);
  const [currentBarInSection, setCurrentBarInSection] = useState<number>(1);
  const [elapsedPlaySeconds, setElapsedPlaySeconds] = useState<number>(0);

  // Track Mute / Solo
  const [mutedTracks, setMutedTracks] = useState<Record<string, boolean>>({});
  const [soloTracks, setSoloTracks] = useState<Record<string, boolean>>({});

  // Dual-Deck DJ Mixer State
  const [djDeckBEnabled, setDjDeckBEnabled] = useState<boolean>(false);
  const [djDeckBLoopId, setDjDeckBLoopId] = useState<string>(DJ_COMPANION_LOOPS[0].id);
  const [djCrossfader, setDjCrossfader] = useState<number>(0); // -1 Deck A .. 0 Blend .. +1 Deck B
  const [djPitchOffsetPct, setDjPitchOffsetPct] = useState<number>(0); // -8% .. +8%
  const [djDeckBFilterHz, setDjDeckBFilterHz] = useState<number>(9000);

  // Mic Vocal & AutoTuner State
  const [isRecordingVocal, setIsRecordingVocal] = useState(false);
  const [vocalTakeUrl, setVocalTakeUrl] = useState<string | null>(null);
  const [activeVocalUrl, setActiveVocalUrl] = useState<string | null>(null);
  const [vocalTakeSeconds, setVocalTakeSeconds] = useState(0);
  const [vocalError, setVocalError] = useState<string | null>(null);

  // WAV Export State
  const [isExportingWav, setIsExportingWav] = useState(false);
  const [exportProgressPct, setExportProgressPct] = useState(0);

  // Refs for real-time low-jitter Web Audio scheduler
  const projectRef = useRef<BeatProject>(project);
  projectRef.current = project;
  const mutedRef = useRef(mutedTracks);
  mutedRef.current = mutedTracks;
  const soloRef = useRef(soloTracks);
  soloRef.current = soloTracks;
  const arrangementModeRef = useRef(arrangementPlayMode);
  arrangementModeRef.current = arrangementPlayMode;
  const dawSpeedRef = useRef(dawSpeed);
  dawSpeedRef.current = dawSpeed;
  const djStateRef = useRef({
    deckBEnabled: djDeckBEnabled,
    deckBLoopId: djDeckBLoopId,
    crossfader: djCrossfader,
    pitchOffsetPct: djPitchOffsetPct,
    deckBFilterHz: djDeckBFilterHz,
  });
  djStateRef.current = {
    deckBEnabled: djDeckBEnabled,
    deckBLoopId: djDeckBLoopId,
    crossfader: djCrossfader,
    pitchOffsetPct: djPitchOffsetPct,
    deckBFilterHz: djDeckBFilterHz,
  };

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterChainRef = useRef<MasterChain | null>(null);
  const schedulerRef = useRef<number | null>(null);
  const nextNoteTimeRef = useRef<number>(0);
  const stepCounterRef = useRef<number>(0);
  const sectionIdxRef = useRef<number>(0);
  const barInSectionRef = useRef<number>(0);
  const elapsedTimerRef = useRef<number | null>(null);

  const spectrumCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const spectrumRafRef = useRef<number | null>(null);

  const vocalRecorderRef = useRef<MediaRecorder | null>(null);
  const vocalStreamRef = useRef<MediaStream | null>(null);
  const vocalTimerRef = useRef<number | null>(null);
  const vocalAudioElemRef = useRef<HTMLAudioElement | null>(null);

  // Background Audio Bridge for Android/iOS Chrome MediaSession & App-Minimize Keep-Alive
  const bgBridgeDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const bgBridgeAudioRef = useRef<HTMLAudioElement | null>(null);
  const isPlayingRef = useRef(false);
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    onReportStatus?.({
      isGenerating,
      hasAudio: isPlaying || Boolean(activeVocalUrl || vocalTakeUrl),
    });
  }, [isGenerating, isPlaying, activeVocalUrl, vocalTakeUrl, onReportStatus]);

  // Sync top-bar tool options when changed by user
  useEffect(() => {
    setProject((prev) => {
      const nextBpm = Number(selectedOptions.bpm) || prev.bpm;
      const nextStyle = selectedOptions.style || prev.style;
      const nextKey = selectedOptions.key || prev.musicalKey;
      let nextDurationMode = prev.durationMode;
      const durOpt = selectedOptions.duration || '';
      if (/infinite/i.test(durOpt)) nextDurationMode = 'infinite';
      else if (/10:00/i.test(durOpt)) nextDurationMode = '10min';
      else if (/05:00/i.test(durOpt)) nextDurationMode = '5min';
      else if (/03:30/i.test(durOpt)) nextDurationMode = '3min';

      if (
        nextBpm === prev.bpm &&
        nextStyle === prev.style &&
        nextKey === prev.musicalKey &&
        nextDurationMode === prev.durationMode
      ) {
        return prev;
      }

      const activeTracks = ALL_STUDIO_TRACKS.map((t) => t.id);
      return {
        ...prev,
        bpm: nextBpm,
        style: nextStyle,
        musicalKey: nextKey,
        durationMode: nextDurationMode,
        arrangement: buildFullArrangementSections(nextBpm, nextDurationMode, activeTracks),
      };
    });
  }, [selectedOptions.bpm, selectedOptions.style, selectedOptions.key, selectedOptions.duration]);

  const ensureAudioChain = useCallback((): { ctx: AudioContext; chain: MasterChain } => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    if (!masterChainRef.current) {
      masterChainRef.current = buildMasterChain(ctx, projectRef.current.mastering, projectRef.current.fx);
      try {
        if (typeof ctx.createMediaStreamDestination === 'function') {
          const bridgeDest = ctx.createMediaStreamDestination();
          const bridgeGain = ctx.createGain();
          bridgeGain.gain.value = 0.002;
          masterChainRef.current.limiter.connect(bridgeGain);
          bridgeGain.connect(bridgeDest);
          bgBridgeDestRef.current = bridgeDest;
          const el = bgBridgeAudioRef.current;
          if (el) {
            el.srcObject = bridgeDest.stream;
            el.volume = 1;
            void el.play().catch(() => {});
          }
        }
      } catch {
        // Ignore on browsers without MediaStreamAudioDestinationNode
      }
    }
    return { ctx, chain: masterChainRef.current };
  }, []);

  // Real-time update of Master EQ, Filter, Drive, Reverb, Delay, Compressor & Limiter
  useEffect(() => {
    const chain = masterChainRef.current;
    const ctx = audioCtxRef.current;
    if (!chain || !ctx) return;

    const now = ctx.currentTime;
    const { fx, mastering } = project;
    const curSec = project.arrangement[currentSectionIdx];
    const secFilterScale = curSec?.filterOpenPct ? curSec.filterOpenPct / 100 : 1;
    const activeCutoff =
      djDeckBEnabled && djCrossfader > 0
        ? Math.min(fx.cutoffHz * secFilterScale, djDeckBFilterHz)
        : fx.cutoffHz * secFilterScale;

    chain.eqLow.gain.setTargetAtTime(mastering.eqLowDb, now, 0.04);
    chain.eqMid.gain.setTargetAtTime(mastering.eqMidDb, now, 0.04);
    chain.eqHigh.gain.setTargetAtTime(mastering.eqHighDb, now, 0.04);
    chain.filter.frequency.setTargetAtTime(
      Math.max(400, activeCutoff),
      now,
      0.04
    );
    chain.shaper.curve = createDriveCurve(mastering.drive);
    chain.compressor.threshold.setTargetAtTime(mastering.compThreshold, now, 0.04);
    chain.limiter.threshold.setTargetAtTime(mastering.limiterCeiling, now, 0.04);
    chain.masterGain.gain.setTargetAtTime(mastering.masterGain, now, 0.04);
    chain.reverbSend.gain.setTargetAtTime(fx.reverbMix * 0.52, now, 0.04);
    chain.delaySend.gain.setTargetAtTime(fx.delayMix * 0.42, now, 0.04);
  }, [project, currentSectionIdx, djDeckBEnabled, djCrossfader, djDeckBFilterHz]);

  // Live Stereo Spectrum Visualizer Loop
  useEffect(() => {
    const draw = () => {
      const canvas = spectrumCanvasRef.current;
      const chain = masterChainRef.current;
      if (canvas && chain) {
        const g = canvas.getContext('2d');
        if (g) {
          const width = canvas.width;
          const height = canvas.height;
          const bins = new Uint8Array(chain.analyser.frequencyBinCount);
          chain.analyser.getByteFrequencyData(bins);
          g.clearRect(0, 0, width, height);

          const barCount = 48;
          const gap = 2;
          const barW = (width - gap * (barCount - 1)) / barCount;
          for (let i = 0; i < barCount; i++) {
            const val = bins[i] || 0;
            const norm = isPlaying ? val / 255 : 0.03;
            const barH = Math.max(2, norm * (height - 4));
            const hue = 205 + (i / barCount) * 75;
            g.fillStyle = `hsl(${hue} 85% 58%)`;
            g.fillRect(i * (barW + gap), height - barH, barW, barH);
          }
        }
      }
      spectrumRafRef.current = window.requestAnimationFrame(draw);
    };

    spectrumRafRef.current = window.requestAnimationFrame(draw);
    return () => {
      if (spectrumRafRef.current) {
        window.cancelAnimationFrame(spectrumRafRef.current);
      }
    };
  }, [isPlaying]);

  const stopPlayback = useCallback(() => {
    if (schedulerRef.current !== null) {
      window.clearInterval(schedulerRef.current);
      schedulerRef.current = null;
    }
    if (elapsedTimerRef.current !== null) {
      window.clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
    if (vocalAudioElemRef.current) {
      vocalAudioElemRef.current.pause();
      vocalAudioElemRef.current.currentTime = 0;
    }
    if (bgBridgeAudioRef.current) {
      bgBridgeAudioRef.current.pause();
    }
    setIsPlaying(false);
    setCurrentStep(-1);
  }, []);

  const scheduleStepAudio = useCallback(
    (stepIdx: number, secIdx: number, time: number) => {
      const { ctx, chain } = ensureAudioChain();
      const proj = projectRef.current;
      const dj = djStateRef.current;
      const muted = mutedRef.current;
      const solo = soloRef.current;
      const hasAnySolo = Object.values(solo).some(Boolean);

      const activeSection = proj.arrangement[secIdx];
      const useSectionMask = arrangementModeRef.current === 'song' && Boolean(activeSection);
      const sectionSet = useSectionMask ? new Set(activeSection.activeTracks) : null;
      const sectionIntensity = useSectionMask ? activeSection.intensity : 1.0;

      // Crossfader curve (-1 = Deck A full, 0 = both full, +1 = Deck B full)
      const deckAGain = dj.deckBEnabled ? Math.min(1, 1 - Math.max(0, dj.crossfader)) : 1;
      const deckBGain = dj.deckBEnabled ? Math.min(1, 1 + Math.min(0, dj.crossfader)) : 0;

      const isTrackPlayable = (id: StudioTrackId): boolean => {
        if (muted[id]) return false;
        if (hasAnySolo && !solo[id]) return false;
        if (sectionSet && !sectionSet.has(id)) return false;
        return deckAGain > 0.02;
      };

      const effectiveBpm = proj.bpm * dawSpeedRef.current * (1 + dj.pitchOffsetPct / 100);
      const stepSec = 60 / Math.max(40, effectiveBpm) / 4;
      const swingOffset = stepIdx % 2 === 1 ? (proj.swing / 100) * stepSec * 0.55 : 0;
      const t = time + swingOffset;

      // Deck A Drums (808, 909, Acoustic, Lo-Fi, Desi, Timpani)
      DRUM_TRACK_IDS.forEach((drumId) => {
        if (proj.drums[drumId][stepIdx] && isTrackPlayable(drumId)) {
          triggerDrumSound(
            ctx,
            chain.input,
            drumId,
            t,
            (proj.mix[drumId] ?? 0.78) * sectionIntensity * deckAGain,
            proj.drumKit
          );
        }
      });

      // Deck A Synthesizers
      if (isTrackPlayable('bass')) {
        triggerBassNote(ctx, chain.input, proj.bass[stepIdx], t, stepSec, proj.mix.bass * sectionIntensity * deckAGain);
      }
      if (isTrackPlayable('chords')) {
        proj.chords.forEach((ch) => {
          if (ch.step === stepIdx) {
            triggerChordNotes(
              ctx,
              chain.input,
              ch.notes,
              t,
              stepSec * ch.durationSteps,
              proj.mix.chords * sectionIntensity * deckAGain
            );
          }
        });
      }
      if (isTrackPlayable('lead')) {
        triggerLeadOrArp(ctx, chain.input, proj.lead[stepIdx], t, stepSec, proj.mix.lead * sectionIntensity * deckAGain, false);
      }
      if (isTrackPlayable('arp')) {
        triggerLeadOrArp(ctx, chain.input, proj.arp[stepIdx], t, stepSec, proj.mix.arp * sectionIntensity * deckAGain, true);
      }

      // Deck A Orchestral & Acoustic Instruments
      if (isTrackPlayable('strings')) {
        triggerStringsEnsemble(ctx, chain.input, proj.strings[stepIdx], t, stepSec, proj.mix.strings * sectionIntensity * deckAGain);
      }
      if (isTrackPlayable('brass')) {
        triggerBrassSection(ctx, chain.input, proj.brass[stepIdx], t, stepSec, proj.mix.brass * sectionIntensity * deckAGain);
      }
      if (isTrackPlayable('piano')) {
        triggerGrandPiano(ctx, chain.input, proj.piano[stepIdx], t, stepSec, proj.mix.piano * sectionIntensity * deckAGain);
      }
      if (isTrackPlayable('guitar')) {
        triggerAcousticGuitar(ctx, chain.input, proj.guitar[stepIdx], t, stepSec, proj.mix.guitar * sectionIntensity * deckAGain);
      }
      if (isTrackPlayable('choir')) {
        triggerChoirPad(ctx, chain.input, proj.choir[stepIdx], t, stepSec, proj.mix.choir * sectionIntensity * deckAGain);
      }

      // Deck B DJ Companion Stem Mix
      if (dj.deckBEnabled && deckBGain > 0.02 && !muted.deckB) {
        const companion =
          DJ_COMPANION_LOOPS.find((c) => c.id === dj.deckBLoopId) || DJ_COMPANION_LOOPS[0];
        const bStep = stepIdx % 16;
        const bMix = (proj.mix.deckB ?? 0.68) * deckBGain;
        (Object.keys(companion.drums) as DrumTrackId[]).forEach((dId) => {
          const arr = companion.drums[dId];
          if (arr && arr[bStep]) {
            triggerDrumSound(ctx, chain.input, dId, t, bMix * 0.85, '909 Club');
          }
        });
        if (companion.bass && companion.bass[bStep]) {
          triggerBassNote(ctx, chain.input, companion.bass[bStep], t, stepSec, bMix * 0.72);
        }
        if (companion.arp && companion.arp[bStep]) {
          triggerLeadOrArp(ctx, chain.input, companion.arp[bStep], t, stepSec, bMix * 0.55, true);
        }
      }
    },
    [ensureAudioChain]
  );

  const startPlayback = useCallback(
    (startSection = currentSectionIdx) => {
      const { ctx } = ensureAudioChain();
      stopPlayback();

      stepCounterRef.current = 0;
      sectionIdxRef.current = Math.max(0, Math.min(startSection, projectRef.current.arrangement.length - 1));
      barInSectionRef.current = 0;
      setCurrentSectionIdx(sectionIdxRef.current);
      setCurrentBarInSection(1);
      if (startSection === 0) {
        setElapsedPlaySeconds(0);
      }
      nextNoteTimeRef.current = ctx.currentTime + 0.06;
      setIsPlaying(true);

      const vocalPlaybackSrc = activeVocalUrl || vocalTakeUrl;
      if (vocalPlaybackSrc && !mutedRef.current.vocal) {
        if (!vocalAudioElemRef.current || vocalAudioElemRef.current.src !== vocalPlaybackSrc) {
          vocalAudioElemRef.current = new Audio(vocalPlaybackSrc);
        }
        vocalAudioElemRef.current.volume = projectRef.current.mix.vocal ?? 0.9;
        vocalAudioElemRef.current.loop = true;
        void vocalAudioElemRef.current.play().catch(() => {});
      }

      if (bgBridgeDestRef.current && bgBridgeAudioRef.current) {
        if (bgBridgeAudioRef.current.srcObject !== bgBridgeDestRef.current.stream) {
          bgBridgeAudioRef.current.srcObject = bgBridgeDestRef.current.stream;
        }
        bgBridgeAudioRef.current.volume = 1;
        void bgBridgeAudioRef.current.play().catch(() => {});
      }

      elapsedTimerRef.current = window.setInterval(() => {
        setElapsedPlaySeconds((s) => s + 1);
      }, 1000);

      schedulerRef.current = window.setInterval(() => {
        const audio = audioCtxRef.current;
        if (!audio) return;
        const proj = projectRef.current;
        const dj = djStateRef.current;
        const effectiveBpm = proj.bpm * dawSpeedRef.current * (1 + dj.pitchOffsetPct / 100);
        const stepSec = 60 / Math.max(40, effectiveBpm) / 4;

        while (nextNoteTimeRef.current < audio.currentTime + 0.14) {
          const step = stepCounterRef.current % proj.steps;
          const secIdx = sectionIdxRef.current;

          scheduleStepAudio(step, secIdx, nextNoteTimeRef.current);

          const uiStep = step;
          const uiSec = secIdx;
          const uiBar = barInSectionRef.current + 1;
          window.setTimeout(() => {
            setCurrentStep(uiStep);
            setCurrentSectionIdx(uiSec);
            setCurrentBarInSection(uiBar);
          }, Math.max(0, (nextNoteTimeRef.current - audio.currentTime) * 1000));

          nextNoteTimeRef.current += stepSec;
          stepCounterRef.current += 1;

          // Advance section / loop
          if (stepCounterRef.current % proj.steps === 0) {
            barInSectionRef.current += 1;
            const curSection = proj.arrangement[sectionIdxRef.current];
            const sectionBars = curSection ? curSection.bars : 4;
            if (
              arrangementModeRef.current === 'song' &&
              proj.arrangement.length > 0 &&
              barInSectionRef.current >= sectionBars
            ) {
              barInSectionRef.current = 0;
              const nextSec = sectionIdxRef.current + 1;
              if (nextSec >= proj.arrangement.length) {
                if (proj.durationMode === 'infinite' || proj.durationMode === 'loop') {
                  sectionIdxRef.current = 0;
                } else {
                  // Seamless loop back for continuous creative listening or stop cleanly if desired; loop indefinitely so song never dies mid-jam
                  sectionIdxRef.current = 0;
                }
              } else {
                sectionIdxRef.current = nextSec;
              }
            }
          }
        }
      }, 25);
    },
    [activeVocalUrl, currentSectionIdx, ensureAudioChain, scheduleStepAudio, stopPlayback, vocalTakeUrl]
  );

  // Keep Music Studio WebAudio & Android MediaSession alive across app minimize / tab switches
  useEffect(() => {
    const handleVisibility = () => {
      if (!isPlayingRef.current) return;
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      if (bgBridgeAudioRef.current && bgBridgeAudioRef.current.paused) {
        void bgBridgeAudioRef.current.play().catch(() => {});
      }
      if (vocalAudioElemRef.current && vocalAudioElemRef.current.paused && !mutedRef.current.vocal) {
        void vocalAudioElemRef.current.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: project.title || 'M2M Studio Beat',
        artist: `${project.style} · ${project.bpm} BPM`,
        album: 'M2M AI Music Studio',
        artwork: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
      navigator.mediaSession.playbackState = 'playing';
      navigator.mediaSession.setActionHandler('play', () => startPlayback(currentSectionIdx));
      navigator.mediaSession.setActionHandler('pause', () => stopPlayback());
      navigator.mediaSession.setActionHandler('stop', () => stopPlayback());
    } catch {
      // Ignore MediaSession errors
    }
  }, [isPlaying, project.title, project.style, project.bpm, currentSectionIdx, startPlayback, stopPlayback]);

  useEffect(() => {
    if (isPlaying || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = 'paused';
    } catch {
      // Ignore
    }
  }, [isPlaying]);

  useEffect(() => {
    return () => {
      stopPlayback();
      if (vocalStreamRef.current) {
        vocalStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (vocalTakeUrl) {
        URL.revokeObjectURL(vocalTakeUrl);
      }
    };
  }, [stopPlayback, vocalTakeUrl]);

  const totalArrangementSec = useMemo(
    () => computeTotalArrangementSeconds(project.arrangement, project.bpm),
    [project.arrangement, project.bpm]
  );

  const activeSection = project.arrangement[currentSectionIdx] || project.arrangement[0];
  const scaleNotes = useMemo(
    () => buildScaleMidiNotes(project.musicalKey, 48),
    [project.musicalKey]
  );

  const toggleDrumStep = (track: DrumTrackId, stepIdx: number) => {
    setProject((prev) => {
      const next = [...prev.drums[track]];
      next[stepIdx] = next[stepIdx] ? 0 : 1;
      return {
        ...prev,
        drums: { ...prev.drums, [track]: next },
      };
    });
  };

  const cycleMelodicStep = (
    track: 'bass' | 'lead' | 'arp' | 'strings' | 'brass' | 'piano' | 'guitar' | 'choir',
    stepIdx: number
  ) => {
    setProject((prev) => {
      const octaveShift =
        track === 'bass'
          ? -12
          : track === 'brass'
            ? 0
            : track === 'lead' || track === 'arp'
              ? 12
              : 12;
      const palette = scaleNotes.map((n) => n + octaveShift);
      const arr = [...prev[track]];
      const cur = arr[stepIdx];
      if (!cur) {
        arr[stepIdx] = palette[0];
      } else {
        const idx = palette.indexOf(cur);
        arr[stepIdx] = idx >= 0 && idx < palette.length - 1 ? palette[idx + 1] : 0;
      }
      return { ...prev, [track]: arr };
    });
  };

  const triggerLiveInstrumentNote = (track: StudioTrackId, midi: number) => {
    const { ctx, chain } = ensureAudioChain();
    const now = ctx.currentTime + 0.01;
    if ((DRUM_TRACK_IDS as string[]).includes(track)) {
      triggerDrumSound(ctx, chain.input, track as DrumTrackId, now, 0.9, project.drumKit);
      return;
    }
    switch (track) {
      case 'bass':
        triggerBassNote(ctx, chain.input, midi - 12, now, 0.25, 0.9);
        break;
      case 'lead':
        triggerLeadOrArp(ctx, chain.input, midi + 12, now, 0.28, 0.85, false);
        break;
      case 'arp':
        triggerLeadOrArp(ctx, chain.input, midi + 12, now, 0.22, 0.85, true);
        break;
      case 'strings':
        triggerStringsEnsemble(ctx, chain.input, midi + 12, now, 0.3, 0.88);
        break;
      case 'brass':
        triggerBrassSection(ctx, chain.input, midi, now, 0.28, 0.9);
        break;
      case 'piano':
        triggerGrandPiano(ctx, chain.input, midi + 12, now, 0.3, 0.9);
        break;
      case 'guitar':
        triggerAcousticGuitar(ctx, chain.input, midi + 12, now, 0.26, 0.88);
        break;
      case 'choir':
        triggerChoirPad(ctx, chain.input, midi + 12, now, 0.32, 0.85);
        break;
      case 'chords':
        triggerChordNotes(ctx, chain.input, [midi + 12, midi + 15, midi + 19], now, 0.8, 0.85);
        break;
    }
  };

  const handleFireDjFx = (fxType: DjFxType) => {
    const { ctx, chain } = ensureAudioChain();
    triggerDjTransitionFx(ctx, chain.input, fxType);
  };

  const handleApplyDurationPreset = (mode: DurationPresetMode) => {
    setProject((prev) => ({
      ...prev,
      durationMode: mode,
      arrangement: buildFullArrangementSections(
        prev.bpm,
        mode,
        ALL_STUDIO_TRACKS.map((t) => t.id)
      ),
    }));
    setCurrentSectionIdx(0);
    setCurrentBarInSection(1);
    setElapsedPlaySeconds(0);
  };

  const handleRandomizeGroove = () => {
    const bassScale = buildScaleMidiNotes(project.musicalKey, 36);
    const melodyScale = buildScaleMidiNotes(project.musicalKey, 60);
    setProject((prev) => {
      const len = prev.steps;
      const randBool = (prob: number, forceFirst = false) =>
        Array.from({ length: len }, (_, i) =>
          forceFirst && i === 0 ? 1 : Math.random() < prob ? 1 : 0
        );
      return {
        ...prev,
        drums: {
          kick: randBool(0.28, true),
          snare: Array.from({ length: len }, (_, i) => (i % 8 === 4 ? 1 : 0)),
          clap: Array.from({ length: len }, (_, i) => (i % 8 === 4 ? 1 : Math.random() < 0.12 ? 1 : 0)),
          hihat: randBool(0.68, true),
          openhat: randBool(0.15, false),
          perc: randBool(0.24, false),
          timpani: Array.from({ length: len }, (_, i) => (i % 8 === 0 ? 1 : 0)),
        },
        bass: Array.from({ length: len }, (_, i) =>
          i % 4 === 0 || Math.random() < 0.3
            ? bassScale[Math.floor(Math.random() * 5)]
            : 0
        ),
        lead: Array.from({ length: len }, () =>
          Math.random() < 0.45 ? melodyScale[Math.floor(Math.random() * melodyScale.length)] : 0
        ),
        piano: Array.from({ length: len }, (_, i) =>
          i % 2 === 0 ? melodyScale[Math.floor(Math.random() * 5)] : 0
        ),
      };
    });
    setStatusNotice('Generated a fresh musical variation in key.');
  };

  const handleClearTrack = (track: StudioTrackId) => {
    setProject((prev) => {
      if ((DRUM_TRACK_IDS as string[]).includes(track)) {
        return {
          ...prev,
          drums: { ...prev.drums, [track]: new Array(prev.steps).fill(0) },
        };
      }
      if (track === 'chords') {
        return { ...prev, chords: [] };
      }
      return { ...prev, [track]: new Array(prev.steps).fill(0) };
    });
  };

  const applyAiTextResult = useCallback((rawText: string, prompt: string) => {
    const parsed = parseBeatFromAiText(rawText, projectRef.current);
    if (parsed.beat) {
      setProject(parsed.beat);
      setAiNotes(parsed.notes);
      setCurrentSectionIdx(0);
      setCurrentBarInSection(1);
      setStatusNotice(`Loaded "${parsed.beat.title}" (${parsed.beat.bpm} BPM · ${parsed.beat.musicalKey})`);
      return true;
    } else {
      const procedural = buildProceduralBeatFromPrompt(
        prompt,
        selectedOptions,
        projectRef.current
      );
      setProject(procedural);
      setAiNotes(rawText.trim());
      setStatusNotice(`Composed "${procedural.title}" (${procedural.bpm} BPM) with AI studio notes.`);
      return true;
    }
  }, [selectedOptions]);

  const hasPaidMusicAccess = Boolean(
    isAdmin ||
      (userProfile &&
        (userProfile.role === 'admin' ||
          userProfile.plan === 'basic' ||
          userProfile.plan === 'pro' ||
          userProfile.plan === 'enterprise'))
  );

  const syncPromptFromFusionBuilder = (
    nextPrimary: string,
    nextFusion: string,
    nextInstruments: string[]
  ) => {
    const p1 = BEAT_FUSION_GENRE_CHIPS.find((g) => g.id === nextPrimary);
    const p2 = nextFusion !== 'none' ? BEAT_FUSION_GENRE_CHIPS.find((g) => g.id === nextFusion) : null;
    if (!p1) return;
    const bpmTarget = p2 ? Math.round((p1.suggestedBpm + p2.suggestedBpm) / 2) : p1.suggestedBpm;
    const instClause = nextInstruments.length ? ` featuring ${nextInstruments.join(', ')}` : '';
    const builtPrompt = p2 && p2.id !== p1.id
      ? `Create a 100% original zero-copyright Fusion Beat blending ${p1.label} x ${p2.label}${instClause} at ${bpmTarget} BPM in ${project.musicalKey}`
      : `Create a 100% original zero-copyright ${p1.label} beat (${p1.promptHint})${instClause} at ${bpmTarget} BPM in ${project.musicalKey}`;
    setPromptInput(builtPrompt);
  };

  const handleGenerateAiBeat = async (overridePrompt?: string) => {
    const prompt = (overridePrompt ?? promptInput).trim();
    if (!prompt) {
      setErrorBanner('Tell AI what kind of beat or fusion beat to create first.');
      return;
    }

    if (!firebaseUser) {
      onOpenAuth('login');
      return;
    }
    if (!hasPaidMusicAccess) {
      setErrorBanner(
        'AI Music & Beats Assistant is reserved exclusively for paid subscription plan members (Basic, Pro, or Enterprise).'
      );
      return;
    }

    setErrorBanner(null);
    setStatusNotice(null);
    setIsGenerating(true);

    try {
      const token = await getIdToken();
      const bodyPayload = JSON.stringify({
        toolId: 'music',
        prompt,
        history: [],
        options: selectedOptions,
        researchMode: 'standard',
      });

      let rawGeneratedText = '';

      // Primary: SSE /api/ai/stream (fast first chunk & immune to idle proxy timeouts)
      try {
        const streamResp = await fetch('/api/ai/stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: bodyPayload,
        });

        const ct = (streamResp.headers.get('content-type') || '').toLowerCase();
        if (streamResp.ok && ct.includes('text/event-stream') && streamResp.body) {
          const reader = streamResp.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let fullText = '';

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const events = buffer.split('\n\n');
            buffer = events.pop() || '';
            for (const block of events) {
              const dataLine = block
                .split('\n')
                .find((l) => l.startsWith('data: '));
              if (!dataLine) continue;
              const payloadStr = dataLine.slice(6).trim();
              if (!payloadStr) continue;
              try {
                const evt = JSON.parse(payloadStr) as {
                  type?: string;
                  text?: string;
                  error?: string;
                };
                if (evt.type === 'chunk' && evt.text) {
                  fullText += evt.text;
                } else if (evt.type === 'done' && evt.text) {
                  fullText = evt.text;
                } else if (evt.type === 'error' && evt.error) {
                  throw new Error(evt.error);
                }
              } catch (innerErr) {
                if (innerErr instanceof Error && innerErr.message && !innerErr.message.includes('JSON')) {
                  throw innerErr;
                }
              }
            }
          }
          rawGeneratedText = fullText.trim();
        } else if (!streamResp.ok && ct.includes('application/json')) {
          const errJson = (await streamResp.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `AI request failed (${streamResp.status}).`);
        }
      } catch (streamErr) {
        // Only abort fallback if it's an explicit auth/quota message; otherwise fall through to /api/ai/generate
        const msg = streamErr instanceof Error ? streamErr.message : '';
        if (/sign in|quota|credit|upgrade|429/i.test(msg)) {
          throw streamErr;
        }
      }

      // Secondary fallback: /api/ai/generate
      if (!rawGeneratedText) {
        const resp = await fetch('/api/ai/generate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: bodyPayload,
        });

        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        const rawBody = await resp.text();
        let parsedJson: { text?: string; error?: string; model?: string } | null = null;
        if (contentType.includes('application/json') || rawBody.trim().startsWith('{')) {
          try {
            parsedJson = JSON.parse(rawBody) as { text?: string; error?: string; model?: string };
          } catch {
            parsedJson = null;
          }
        }

        if (!resp.ok) {
          throw new Error(parsedJson?.error || `Beat generation failed (${resp.status}).`);
        }
        if (!parsedJson?.text) {
          // Graceful non-JSON 200 or empty proxy payload recovery -> instant local composer!
          const fallbackBeat = buildProceduralBeatFromPrompt(prompt, selectedOptions, project);
          setProject(fallbackBeat);
          setAiNotes('');
          setStatusNotice(
            `Composed "${fallbackBeat.title}" via Instant Studio Engine (${fallbackBeat.bpm} BPM · ${fallbackBeat.musicalKey}).`
          );
          return;
        }
        rawGeneratedText = parsedJson.text;
      }

      applyAiTextResult(rawGeneratedText, prompt);

      if (userProfile) {
        void recordUserUsageIncrement(userProfile).catch(() => {});
      }
      void createUsageLog({
        userId: firebaseUser.uid,
        toolId: 'music',
        model: 'gemini-4-hydrogen',
        status: 'success',
        promptChars: prompt.length,
        responseChars: rawGeneratedText.length,
      }).catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate beat.';
      const wait = extractRateLimitWaitSeconds(msg);

      // Even if Gemini hits rate limit or temporary outage, build custom beat immediately so music creation never blocks!
      const instantFallback = buildProceduralBeatFromPrompt(prompt, selectedOptions, project);
      setProject(instantFallback);
      setCurrentSectionIdx(0);
      setStatusNotice(
        wait
          ? `AI cloud busy (~${wait}s), so Instant Studio Engine composed "${instantFallback.title}" locally right away.`
          : `Instant Studio Engine composed "${instantFallback.title}" locally (${instantFallback.bpm} BPM · ${instantFallback.musicalKey}).`
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleToggleVocalRecord = async (syncBeatWhileRecording = false) => {
    setVocalError(null);
    if (isRecordingVocal && vocalRecorderRef.current) {
      vocalRecorderRef.current.stop();
      if (isPlaying) {
        stopPlayback();
      }
      return;
    }

    try {
      const stream = await acquireMicrophoneStream();
      vocalStreamRef.current = stream;

      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream);
      vocalRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        if (vocalTimerRef.current !== null) {
          window.clearInterval(vocalTimerRef.current);
          vocalTimerRef.current = null;
        }
        stream.getTracks().forEach((t: MediaStreamTrack) => t.stop());
        vocalStreamRef.current = null;
        setIsRecordingVocal(false);
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (vocalTakeUrl) URL.revokeObjectURL(vocalTakeUrl);
        const nextUrl = URL.createObjectURL(blob);
        setVocalTakeUrl(nextUrl);
        setActiveVocalUrl(nextUrl);
      };

      setVocalTakeSeconds(0);
      setIsRecordingVocal(true);
      recorder.start();
      if (syncBeatWhileRecording && !isPlaying) {
        startPlayback(0);
      }
      vocalTimerRef.current = window.setInterval(() => {
        setVocalTakeSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setVocalError(describeMicrophoneError(err));
      setIsRecordingVocal(false);
    }
  };

  const handleExportWav = async (mode: 'loop' | 'full') => {
    setIsExportingWav(true);
    setExportProgressPct(5);
    try {
      const wavBlob = await renderProjectToWav(
        project,
        mutedTracks,
        soloTracks,
        mode,
        (pct) => setExportProgressPct(pct)
      );
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
      a.download = `${slug || 'm2m-track'}-${mode === 'full' ? 'master-song' : 'loop'}-${project.bpm}bpm.wav`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatusNotice(
        mode === 'full'
          ? `Exported mastered song WAV (${formatTimeClock(totalArrangementSec)} · ${project.bpm} BPM).`
          : `Exported pattern loop WAV (${project.bpm} BPM).`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to export WAV audio.');
    } finally {
      setIsExportingWav(false);
      setExportProgressPct(0);
    }
  };

  const handleExportProjectForOffline = async () => {
    try {
      const wavBlob = await renderProjectToWav(project, mutedTracks, soloTracks, 'loop');
      const url = URL.createObjectURL(wavBlob);
      setStatusNotice(`Saved "${project.title}" WAV to your Offline Stream Library.`);
      return {
        title: project.title,
        url,
        bpm: project.bpm,
        key: project.musicalKey,
        style: project.style,
      };
    } catch {
      return null;
    }
  };

  const handleRenderProjectBufferForSplitter = async () => {
    try {
      const wavBlob = await renderProjectToWav(project, mutedTracks, soloTracks, 'loop');
      const buffer = await decodeAudioSourceToBuffer(wavBlob);
      return { buffer, title: project.title };
    } catch {
      return null;
    }
  };

  const handleLoadStreamStyleIntoDaw = (suggestion: StyleSuggestion) => {
    const customBeat = buildProceduralBeatFromPrompt(
      `${suggestion.title} ${suggestion.style} at ${suggestion.bpm} BPM in ${suggestion.musicalKey}`,
      {
        ...selectedOptions,
        style: suggestion.style,
        bpm: String(suggestion.bpm),
        key: suggestion.musicalKey,
      },
      project
    );
    customBeat.title = suggestion.title;
    customBeat.bpm = suggestion.bpm;
    customBeat.musicalKey = suggestion.musicalKey;
    setProject(customBeat);
    setCurrentSectionIdx(0);
    setActiveTab('sequencer');
    setStatusNotice(`Loaded remix beat for "${suggestion.title}" (${suggestion.bpm} BPM · ${suggestion.musicalKey}).`);
  };

  const handleAddArrangementSection = () => {
    setProject((prev) => {
      const nextIdx = prev.arrangement.length + 1;
      const newSec: ArrangementSection = {
        id: `custom_sec_${Date.now()}`,
        name: `Custom Section ${nextIdx}`,
        bars: 8,
        intensity: 0.9,
        filterOpenPct: 95,
        activeTracks: ALL_STUDIO_TRACKS.map((t) => t.id),
      };
      return {
        ...prev,
        arrangement: [...prev.arrangement, newSec],
      };
    });
  };

  const visibleTracks = useMemo(() => {
    if (trackFilter === 'all') return ALL_STUDIO_TRACKS;
    return ALL_STUDIO_TRACKS.filter((t) => t.category === trackFilter);
  }, [trackFilter]);

  return (
    <div className="flex flex-col h-full min-h-0 bg-white dark:bg-slate-900 overflow-y-auto">
      {/* Top AI Beat & Fusion Prompt Composer + Studio Transport Bar */}
      <div className="shrink-0 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 py-3 space-y-2.5 bg-slate-50/90 dark:bg-slate-950/90">
        {/* Paid Access + Zero Copyright License Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>
              Unlimited All-Genre &amp; Fusion Beats · 100% Original &amp; Zero-Copyright Commercial Safe
            </span>
          </div>
          <span className="px-2 py-0.5 rounded bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 font-bold uppercase tracking-wider text-[10px]">
            {isAdmin
              ? 'Admin Studio Access'
              : `${(userProfile?.plan || 'paid').toUpperCase()} Paid Plan Active`}
          </span>
        </div>

        <div className="flex flex-col xl:flex-row gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isGenerating) {
                  void handleGenerateAiBeat();
                }
              }}
              placeholder="Tell AI what kind of beat or fusion beat to make (e.g. 'Punjabi Dhol x UK Drill 140 BPM in F minor' or 'Strings x Trap 808')..."
              className="w-full h-10 pl-3.5 pr-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => void handleGenerateAiBeat()}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-60"
            >
              {isGenerating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{isGenerating ? 'Composing...' : 'AI Compose Beat / Fusion'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowFusionBuilder((v) => !v)}
              className={`inline-flex items-center justify-center h-10 px-3 rounded-lg border text-xs font-semibold ${
                showFusionBuilder
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {showFusionBuilder ? 'Hide Fusion Builder' : 'Fusion Prompt Builder'}
            </button>

            <button
              type="button"
              onClick={handleRandomizeGroove}
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Generate fresh unlimited musical variation"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Vary Groove</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('vocal')}
              className={`inline-flex items-center gap-1.5 h-10 px-3 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'vocal'
                  ? 'bg-violet-600 text-white'
                  : 'border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/50'
              }`}
              title="Open AutoTuner & AutoBeats for Singers, Rappers & Musicians"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>AutoTuner &amp; AutoBeats</span>
            </button>

            <button
              type="button"
              disabled={isExportingWav}
              onClick={() => void handleExportWav('loop')}
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Loop WAV</span>
            </button>

            <button
              type="button"
              disabled={isExportingWav}
              onClick={() => void handleExportWav('full')}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-60"
            >
              {isExportingWav ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {isExportingWav
                  ? `Rendering ${exportProgressPct}%`
                  : `Export Full Song (${project.durationMode === 'infinite' ? '10:00' : formatTimeClock(totalArrangementSec)})`}
              </span>
            </button>
          </div>
        </div>

        {/* Interactive Beat & Fusion Prompt Designer */}
        {showFusionBuilder && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <label className="sm:col-span-4 space-y-1 text-[11px]">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  1. Primary Beat Style (All Genres)
                </span>
                <select
                  value={primaryGenreId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPrimaryGenreId(next);
                    syncPromptFromFusionBuilder(next, fusionGenreId, selectedInstruments);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                >
                  {BEAT_FUSION_GENRE_CHIPS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label} ({g.suggestedBpm} BPM)
                    </option>
                  ))}
                </select>
              </label>

              <label className="sm:col-span-4 space-y-1 text-[11px]">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  2. Fusion Mix-In Genre (Unlimited Hybrids)
                </span>
                <select
                  value={fusionGenreId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setFusionGenreId(next);
                    syncPromptFromFusionBuilder(primaryGenreId, next, selectedInstruments);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                >
                  <option value="none">Pure Single Genre (No Fusion)</option>
                  {BEAT_FUSION_GENRE_CHIPS.map((g) => (
                    <option key={`fus-${g.id}`} value={g.id}>
                      + Fuse With {g.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="sm:col-span-4 flex items-center gap-2">
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => {
                    const p1 = BEAT_FUSION_GENRE_CHIPS.find((g) => g.id === primaryGenreId);
                    const p2 = fusionGenreId !== 'none' ? BEAT_FUSION_GENRE_CHIPS.find((g) => g.id === fusionGenreId) : null;
                    const bpmTarget = p2 && p1 ? Math.round((p1.suggestedBpm + p2.suggestedBpm) / 2) : p1?.suggestedBpm || project.bpm;
                    const instClause = selectedInstruments.length ? ` featuring ${selectedInstruments.join(', ')}` : '';
                    const finalPrompt = promptInput.trim() || (p2 && p1
                      ? `Create a 100% original zero-copyright Fusion Beat blending ${p1.label} x ${p2.label}${instClause} at ${bpmTarget} BPM in ${project.musicalKey}`
                      : `Create a 100% original zero-copyright ${p1?.label || 'Trap'} beat${instClause} at ${bpmTarget} BPM in ${project.musicalKey}`);
                    setPromptInput(finalPrompt);
                    setActiveTab('sequencer');
                    void handleGenerateAiBeat(finalPrompt);
                  }}
                  className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate Custom / Fusion Beat</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500 mr-1">
                Instruments:
              </span>
              {BEAT_INSTRUMENT_FOCUS_TAGS.map((tag) => {
                const active = selectedInstruments.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      const next = active
                        ? selectedInstruments.filter((t) => t !== tag)
                        : [...selectedInstruments, tag];
                      setSelectedInstruments(next);
                      syncPromptFromFusionBuilder(primaryGenreId, fusionGenreId, next);
                    }}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors ${
                      active
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {active ? `✓ ${tag}` : `+ ${tag}`}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Transport Controls + Clock + Genre Presets + Drum Kit + Spectrum */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => (isPlaying ? stopPlayback() : startPlayback(currentSectionIdx))}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold ${
                isPlaying
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90'
              }`}
            >
              {isPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Stop' : 'Play'}</span>
            </button>

            {/* Song vs Loop toggle */}
            <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setArrangementPlayMode('song')}
                className={`px-2 py-1 rounded ${
                  arrangementPlayMode === 'song'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Full Song
              </button>
              <button
                type="button"
                onClick={() => setArrangementPlayMode('loop')}
                className={`px-2 py-1 rounded ${
                  arrangementPlayMode === 'loop'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Pattern Loop
              </button>
            </div>

            {/* Live Song Timer & Section Indicator */}
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950 text-emerald-400 border border-slate-800 text-[11px] font-mono tabular-nums">
              <span>{formatTimeClock(elapsedPlaySeconds)}</span>
              <span className="text-slate-500">/</span>
              <span>
                {project.durationMode === 'infinite' ? (
                  <span className="inline-flex items-center gap-1">
                    <InfinityIcon className="w-3 h-3" /> Endless
                  </span>
                ) : (
                  formatTimeClock(totalArrangementSec)
                )}
              </span>
              {arrangementPlayMode === 'song' && activeSection && (
                <span className="hidden sm:inline text-sky-300 border-l border-slate-800 pl-2">
                  {activeSection.name} · Bar {currentBarInSection}/{activeSection.bars}
                </span>
              )}
            </div>

            {/* BPM */}
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs">
              <span className="text-slate-500 font-medium">BPM</span>
              <input
                type="number"
                min={60}
                max={200}
                value={project.bpm}
                onChange={(e) =>
                  setProject((p) => ({
                    ...p,
                    bpm: Math.min(200, Math.max(60, Number(e.target.value) || 120)),
                  }))
                }
                className="w-12 bg-transparent font-mono font-bold tabular-nums focus:outline-none"
              />
            </div>

            {/* Global Speed Controller (0.50x - 2.00x) */}
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs">
              <Gauge className="w-3.5 h-3.5 text-emerald-600" />
              <span className="text-slate-500 font-medium">Speed</span>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={dawSpeed}
                onChange={(e) => setDawSpeed(Number(e.target.value))}
                aria-label="Global Studio Speed Control"
                className="w-16 sm:w-20 accent-emerald-600 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setDawSpeed(1.0)}
                className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400 hover:underline"
                title="Reset speed to 1.00x"
              >
                {dawSpeed.toFixed(2)}x
              </button>
            </div>

            {/* Drum Kit Selector */}
            <select
              value={project.drumKit}
              onChange={(e) =>
                setProject((p) => ({ ...p, drumKit: e.target.value as DrumKitModel }))
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium"
              aria-label="Drum machine kit model"
            >
              {DRUM_KIT_MODELS.map((kit) => (
                <option key={kit} value={kit}>
                  Kit: {kit}
                </option>
              ))}
            </select>

            {/* Preset Suite Selector */}
            <select
              value={project.title}
              onChange={(e) => {
                const chosen = PRESET_PROJECTS.find((p) => p.title === e.target.value);
                if (chosen) {
                  setProject(chosen);
                  setCurrentSectionIdx(0);
                  setCurrentBarInSection(1);
                  setElapsedPlaySeconds(0);
                  setAiNotes('');
                }
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium max-w-[200px]"
              aria-label="Royalty-free preset suites"
            >
              {PRESET_PROJECTS.map((p) => (
                <option key={p.title} value={p.title}>
                  {p.title}
                </option>
              ))}
              {!PRESET_PROJECTS.some((p) => p.title === project.title) && (
                <option value={project.title}>{project.title}</option>
              )}
            </select>

            {/* Duration Length Selector */}
            <select
              value={project.durationMode}
              onChange={(e) => handleApplyDurationPreset(e.target.value as DurationPresetMode)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium"
              aria-label="Song duration length"
            >
              {DURATION_CHOICES.map((d) => (
                <option key={d.id} value={d.id}>
                  Length: {d.label}
                </option>
              ))}
            </select>
          </div>

          <canvas
            ref={spectrumCanvasRef}
            width={210}
            height={32}
            className="rounded-lg bg-slate-950 border border-slate-800 shrink-0"
          />
        </div>

        {(errorBanner || statusNotice) && (
          <div
            className={`flex items-start justify-between gap-2 px-3 py-2 rounded-lg text-xs border ${
              errorBanner
                ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                : 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {errorBanner ? <AlertCircle className="w-3.5 h-3.5 shrink-0" /> : <Music className="w-3.5 h-3.5 shrink-0" />}
              <span>{errorBanner || statusNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setErrorBanner(null);
                setStatusNotice(null);
              }}
              className="font-semibold hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Studio Mode Deck Navigation Bar */}
      <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 py-2 bg-white dark:bg-slate-900">
        {(
          [
            { id: 'stream', label: 'Stream, Library & Speed', icon: Headphones },
            { id: 'dj', label: 'DDJ-FLX4 Controller', icon: Disc3 },
            { id: 'sequencer', label: 'Sequencer & Orchestra', icon: Layers },
            { id: 'stems', label: 'AI Stem Splitter & Beat Remover', icon: Scissors },
            { id: 'timeline', label: '10-Min / ∞ Timeline', icon: InfinityIcon },
            { id: 'mastering', label: 'Mix & Mastering Rack', icon: Sliders },
            { id: 'vocal', label: 'AutoTuner & AutoBeats (Vocals & Lyrics)', icon: Wand2 },
          ] as Array<{ id: StudioDeckTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main DAW Body */}
      <div className="flex-1 min-h-0 p-3 sm:p-5 space-y-4">
        {/* TAB 1: MULTI-TRACK SEQUENCER & LIVE ORCHESTRAL PADS */}
        {activeTab === 'sequencer' && (
          <div className="space-y-4">
            {/* Instrument Category Filter + Live Playable Pads */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `All Instruments (${ALL_STUDIO_TRACKS.length})` },
                    { id: 'drum', label: 'Drum Machine (7)' },
                    { id: 'synth', label: 'Synthesizers (4)' },
                    { id: 'orchestral', label: 'Orchestra & Acoustic (5)' },
                  ] as Array<{ id: TrackFilterGroup; label: string }>
                ).map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => setTrackFilter(grp.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                      trackFilter === grp.id
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {grp.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>Key: {project.musicalKey}</span>
                <span>·</span>
                <span>Style: {project.style}</span>
              </div>
            </div>

            {/* Live Touch / Click Audition Instrument Pads */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Live Performance Pads (Tap to Audition Drums, Orchestra &amp; Synths in {project.musicalKey})
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-9 gap-1.5">
                {[
                  { id: 'kick' as StudioTrackId, label: '808 Kick', note: 36 },
                  { id: 'snare' as StudioTrackId, label: 'Snare', note: 38 },
                  { id: 'timpani' as StudioTrackId, label: 'Timpani', note: 48 },
                  { id: 'strings' as StudioTrackId, label: 'Strings', note: scaleNotes[0] },
                  { id: 'brass' as StudioTrackId, label: 'Brass Hit', note: scaleNotes[2] },
                  { id: 'piano' as StudioTrackId, label: 'Grand Piano', note: scaleNotes[4] },
                  { id: 'guitar' as StudioTrackId, label: 'Guitar', note: scaleNotes[2] },
                  { id: 'choir' as StudioTrackId, label: 'Choir Swell', note: scaleNotes[0] },
                  { id: 'chords' as StudioTrackId, label: 'Orch Chord', note: scaleNotes[0] },
                ].map((pad) => (
                  <button
                    key={pad.id}
                    type="button"
                    onClick={() => triggerLiveInstrumentNote(pad.id, pad.note)}
                    className="px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-600 active:scale-95 text-[11px] font-semibold text-slate-800 dark:text-slate-100 transition-transform"
                  >
                    {pad.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Step Sequencer Rack */}
            <div className="overflow-x-auto pb-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3">
              <div className="min-w-[660px] space-y-2">
                {visibleTracks.map((trk) => {
                  const isMuted = Boolean(mutedTracks[trk.id]);
                  const isSolo = Boolean(soloTracks[trk.id]);
                  const isChordRow = trk.id === 'chords';
                  const sectionMuteNotice =
                    arrangementPlayMode === 'song' &&
                    activeSection &&
                    !activeSection.activeTracks.includes(trk.id);

                  return (
                    <div
                      key={trk.id}
                      className={`flex items-center gap-2 ${
                        sectionMuteNotice ? 'opacity-55' : ''
                      }`}
                    >
                      <div className="w-40 shrink-0 flex items-center justify-between gap-1 px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => triggerLiveInstrumentNote(trk.id, scaleNotes[0])}
                          className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate text-left hover:text-blue-600"
                          title={`Audition ${trk.label}`}
                        >
                          {trk.label}
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setMutedTracks((m) => ({ ...m, [trk.id]: !m[trk.id] }))
                            }
                            className={`w-5 h-5 rounded text-[10px] font-bold ${
                              isMuted
                                ? 'bg-rose-600 text-white'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            }`}
                            title="Mute"
                          >
                            M
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSoloTracks((s) => ({ ...s, [trk.id]: !s[trk.id] }))
                            }
                            className={`w-5 h-5 rounded text-[10px] font-bold ${
                              isSolo
                                ? 'bg-amber-500 text-white'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            }`}
                            title="Solo"
                          >
                            S
                          </button>
                          <button
                            type="button"
                            onClick={() => handleClearTrack(trk.id)}
                            className="w-5 h-5 rounded text-slate-400 hover:text-rose-600 inline-flex items-center justify-center"
                            title="Clear pattern"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {isChordRow ? (
                        <div className="flex-1 grid grid-cols-4 gap-1.5">
                          {Array.from({ length: 4 }, (_, idx) => {
                            const targetStep = idx * (project.steps / 4);
                            const chord = project.chords.find((c) => c.step === targetStep);
                            const isBeatActive =
                              currentStep >= targetStep &&
                              currentStep < targetStep + project.steps / 4;
                            return (
                              <div
                                key={idx}
                                className={`h-8 px-2.5 rounded border text-xs font-semibold flex items-center justify-between ${
                                  isBeatActive
                                    ? 'border-amber-400 bg-fuchsia-600 text-white'
                                    : chord
                                      ? 'border-fuchsia-400/50 bg-fuchsia-50 dark:bg-fuchsia-950/30 text-fuchsia-900 dark:text-fuchsia-200'
                                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-400'
                                }`}
                              >
                                <span>{chord?.label || `Chord ${idx + 1}`}</span>
                                <span className="font-mono text-[10px] opacity-80">
                                  {chord ? chord.notes.map(midiToLabel).join('-') : 'Rest'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div
                          className="flex-1 grid gap-1"
                          style={{
                            gridTemplateColumns: `repeat(${project.steps}, minmax(0, 1fr))`,
                          }}
                        >
                          {((DRUM_TRACK_IDS as string[]).includes(trk.id)
                            ? project.drums[trk.id as DrumTrackId]
                            : project[
                                trk.id as
                                  | 'bass'
                                  | 'lead'
                                  | 'arp'
                                  | 'strings'
                                  | 'brass'
                                  | 'piano'
                                  | 'guitar'
                                  | 'choir'
                              ]
                          ).map((val, stepIdx) => {
                            const isActive = val > 0;
                            const isPlayhead = currentStep === stepIdx;
                            const isQuarter = stepIdx % 4 === 0;
                            return (
                              <button
                                key={stepIdx}
                                type="button"
                                onClick={() =>
                                  (DRUM_TRACK_IDS as string[]).includes(trk.id)
                                    ? toggleDrumStep(trk.id as DrumTrackId, stepIdx)
                                    : cycleMelodicStep(
                                        trk.id as
                                          | 'bass'
                                          | 'lead'
                                          | 'arp'
                                          | 'strings'
                                          | 'brass'
                                          | 'piano'
                                          | 'guitar'
                                          | 'choir',
                                        stepIdx
                                      )
                                }
                                className={`h-8 rounded text-[9px] font-mono font-bold tabular-nums transition-all border ${
                                  isActive
                                    ? `${trk.accent} text-white border-transparent`
                                    : isQuarter
                                      ? 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400'
                                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400'
                                } ${isPlayhead ? 'ring-2 ring-amber-400 scale-[1.04]' : ''}`}
                              >
                                {trk.isMelodic ? (val > 0 ? midiToLabel(val) : '·') : isActive ? '●' : ''}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: 10-MINUTE / INFINITE SONG ARRANGEMENT TIMELINE */}
        {activeTab === 'timeline' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Full-Length &amp; Infinite Song Arranger ({project.arrangement.length} Sections ·{' '}
                  {project.durationMode === 'infinite'
                    ? 'Continuous ∞ Playback'
                    : formatTimeClock(totalArrangementSec)}
                  )
                </h3>
                <p className="text-xs text-slate-500">
                  Click any section to jump directly there live. Configure bars, energy intensity, or extend up to 10+ minutes.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {DURATION_CHOICES.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => handleApplyDurationPreset(choice.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                      project.durationMode === choice.id
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {choice.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleAddArrangementSection}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Section</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {project.arrangement.map((sec, idx) => {
                const isCurrent = arrangementPlayMode === 'song' && currentSectionIdx === idx;
                const secDuration = sec.bars * secondsPerBar(project.bpm);
                return (
                  <div
                    key={sec.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                      isCurrent
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setArrangementPlayMode('song');
                          startPlayback(idx);
                        }}
                        className="inline-flex items-center gap-1.5 text-left font-bold text-xs text-slate-900 dark:text-white hover:text-blue-600"
                      >
                        <Play className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {idx + 1}. {sec.name}
                        </span>
                      </button>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">
                        {sec.bars} bars · {formatTimeClock(secDuration)}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-[11px]">
                      <label className="flex items-center gap-1.5">
                        <span className="text-slate-500">Bars</span>
                        <input
                          type="number"
                          min={2}
                          max={32}
                          value={sec.bars}
                          onChange={(e) => {
                            const val = Math.min(32, Math.max(2, Number(e.target.value) || 8));
                            setProject((p) => ({
                              ...p,
                              arrangement: p.arrangement.map((s, sIdx) =>
                                sIdx === idx ? { ...s, bars: val } : s
                              ),
                            }));
                          }}
                          className="w-12 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                        />
                      </label>
                      <label className="flex-1 flex items-center gap-1.5">
                        <span className="text-slate-500">Energy</span>
                        <input
                          type="range"
                          min={0.3}
                          max={1}
                          step={0.05}
                          value={sec.intensity}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setProject((p) => ({
                              ...p,
                              arrangement: p.arrangement.map((s, sIdx) =>
                                sIdx === idx ? { ...s, intensity: val } : s
                              ),
                            }));
                          }}
                          className="flex-1 accent-blue-600"
                        />
                        <span className="font-mono tabular-nums w-8 text-right">
                          {Math.round(sec.intensity * 100)}%
                        </span>
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {ALL_STUDIO_TRACKS.map((trk) => {
                        const enabled = sec.activeTracks.includes(trk.id);
                        return (
                          <button
                            key={trk.id}
                            type="button"
                            onClick={() => {
                              setProject((p) => ({
                                ...p,
                                arrangement: p.arrangement.map((s, sIdx) => {
                                  if (sIdx !== idx) return s;
                                  const exists = s.activeTracks.includes(trk.id);
                                  const nextTracks = exists
                                    ? s.activeTracks.filter((id) => id !== trk.id)
                                    : [...s.activeTracks, trk.id];
                                  return {
                                    ...s,
                                    activeTracks: nextTracks.length ? nextTracks : [trk.id],
                                  };
                                }),
                              }));
                            }}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                              enabled
                                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                                : 'bg-slate-100 dark:bg-slate-900 text-slate-400 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            {trk.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: PIONEER DDJ-FLX4 DUAL-DECK CONTROLLER + DAW COMPANION */}
        {activeTab === 'dj' && (
          <div className="space-y-4">
            <DdjControllerPanel
              externalDeckLoad={ddjExternalLoad}
              activeDawTitle={project.title}
              onExportDawToDeck={async () => {
                const rendered = await handleExportProjectForOffline();
                if (!rendered) return null;
                return {
                  id: `daw-ddj-${Date.now()}`,
                  title: rendered.title,
                  artist: 'M2M Studio Original WAV',
                  bpm: rendered.bpm,
                  musicalKey: rendered.key,
                  sourceType: 'audio-url',
                  audioUrl: rendered.url,
                };
              }}
            />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Deck A Summary */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Disc3 className={`w-5 h-5 text-blue-600 ${isPlaying ? 'animate-spin' : ''}`} />
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    DECK A · Master Track
                  </span>
                </div>
                <span className="font-mono text-xs font-bold tabular-nums text-blue-600">
                  {(project.bpm * (1 + djPitchOffsetPct / 100)).toFixed(1)} BPM
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">{project.title}</p>

              <label className="block space-y-1 text-xs">
                <div className="flex justify-between">
                  <span>Tempo Pitch Bend</span>
                  <span className="font-mono tabular-nums">
                    {djPitchOffsetPct > 0 ? `+${djPitchOffsetPct}%` : `${djPitchOffsetPct}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-8}
                  max={8}
                  step={0.5}
                  value={djPitchOffsetPct}
                  onChange={(e) => setDjPitchOffsetPct(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </label>

              <button
                type="button"
                onClick={() => setDjPitchOffsetPct(0)}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                Reset Pitch Sync (0%)
              </button>
            </div>

            {/* Center Crossfader + Live DJ Transition FX */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Dual-Deck Crossfader
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {djCrossfader < -0.2
                    ? 'Deck A Focus'
                    : djCrossfader > 0.2
                      ? 'Deck B Focus'
                      : '50 / 50 Blend'}
                </span>
              </div>

              <div className="space-y-1">
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={djCrossfader}
                  onChange={(e) => setDjCrossfader(Number(e.target.value))}
                  className="w-full accent-blue-600 h-3"
                />
                <div className="flex justify-between text-[11px] font-bold text-slate-500">
                  <span>DECK A</span>
                  <button
                    type="button"
                    onClick={() => setDjCrossfader(0)}
                    className="text-blue-600 hover:underline"
                  >
                    Center Blend
                  </button>
                  <span>DECK B</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  <span>Live DJ Transition &amp; Drop FX Pads</span>
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleFireDjFx('riser')}
                    className="py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                  >
                    Riser Sweep
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFireDjFx('drop')}
                    className="py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                  >
                    Sub Bass Drop
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFireDjFx('brass_hit')}
                    className="py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                  >
                    Orch Brass Hit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFireDjFx('reverse_cymbal')}
                    className="py-2 px-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                  >
                    Reverse Cymbal
                  </button>
                </div>
              </div>
            </div>

            {/* Deck B Companion Loop */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Radio className="w-5 h-5 text-emerald-600" />
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    DECK B · Live Stem Loop
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !djDeckBEnabled;
                    setDjDeckBEnabled(next);
                    if (next && !isPlaying) startPlayback(currentSectionIdx);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-bold ${
                    djDeckBEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {djDeckBEnabled ? 'Deck B ON' : 'Enable Deck B'}
                </button>
              </div>

              <select
                value={djDeckBLoopId}
                onChange={(e) => setDjDeckBLoopId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium"
              >
                {DJ_COMPANION_LOOPS.map((loop) => (
                  <option key={loop.id} value={loop.id}>
                    {loop.name} ({loop.genre})
                  </option>
                ))}
              </select>

              <label className="block space-y-1 text-xs">
                <div className="flex justify-between">
                  <span>Deck B Mix Gain</span>
                  <span className="font-mono tabular-nums">
                    {Math.round((project.mix.deckB ?? 0.68) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={project.mix.deckB ?? 0.68}
                  onChange={(e) =>
                    setProject((p) => ({
                      ...p,
                      mix: { ...p.mix, deckB: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-emerald-600"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <div className="flex justify-between">
                  <span>DJ Filter Cutoff</span>
                  <span className="font-mono tabular-nums">{djDeckBFilterHz} Hz</span>
                </div>
                <input
                  type="range"
                  min={600}
                  max={12000}
                  step={100}
                  value={djDeckBFilterHz}
                  onChange={(e) => setDjDeckBFilterHz(Number(e.target.value))}
                  className="w-full accent-emerald-600"
                />
              </label>
            </div>
            </div>
          </div>
        )}

        {/* TAB 4: PRO MIXING & MASTERING CONSOLE */}
        {activeTab === 'mastering' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Master Bus EQ + Dynamics + Effects */}
            <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Master Bus EQ, Compressor &amp; Limiter
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setProject((p) => ({
                      ...p,
                      mastering: {
                        eqLowDb: 1.2,
                        eqMidDb: 0,
                        eqHighDb: 1.5,
                        drive: 0.16,
                        stereoWidth: 0.72,
                        compThreshold: -14,
                        limiterCeiling: -0.8,
                        masterGain: 0.95,
                      },
                    }))
                  }
                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  Reset Master Chain
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Low EQ (110 Hz)</span>
                    <span className="font-mono tabular-nums">{project.mastering.eqLowDb.toFixed(1)} dB</span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={project.mastering.eqLowDb}
                    onChange={(e) =>
                      setProject((p) => ({
                        ...p,
                        mastering: { ...p.mastering, eqLowDb: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Mid EQ (1.1 kHz)</span>
                    <span className="font-mono tabular-nums">{project.mastering.eqMidDb.toFixed(1)} dB</span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={project.mastering.eqMidDb}
                    onChange={(e) =>
                      setProject((p) => ({
                        ...p,
                        mastering: { ...p.mastering, eqMidDb: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Air High EQ (7.2 kHz)</span>
                    <span className="font-mono tabular-nums">{project.mastering.eqHighDb.toFixed(1)} dB</span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={project.mastering.eqHighDb}
                    onChange={(e) =>
                      setProject((p) => ({
                        ...p,
                        mastering: { ...p.mastering, eqHighDb: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Tape Saturation</span>
                    <span className="font-mono tabular-nums">{Math.round(project.mastering.drive * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={project.mastering.drive}
                    onChange={(e) =>
                      setProject((p) => ({
                        ...p,
                        mastering: { ...p.mastering, drive: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Comp Threshold</span>
                    <span className="font-mono tabular-nums">{project.mastering.compThreshold} dB</span>
                  </div>
                  <input
                    type="range"
                    min={-32}
                    max={0}
                    step={1}
                    value={project.mastering.compThreshold}
                    onChange={(e) =>
                      setProject((p) => ({
                        ...p,
                        mastering: { ...p.mastering, compThreshold: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Limiter Ceiling</span>
                    <span className="font-mono tabular-nums">{project.mastering.limiterCeiling.toFixed(1)} dB</span>
                  </div>
                  <input
                    type="range"
                    min={-6}
                    max={-0.1}
                    step={0.1}
                    value={project.mastering.limiterCeiling}
                    onChange={(e) =>
                      setProject((p) => ({
                        ...p,
                        mastering: { ...p.mastering, limiterCeiling: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Master LPF Sweep</span>
                    <span className="font-mono tabular-nums">{project.fx.cutoffHz} Hz</span>
                  </div>
                  <input
                    type="range"
                    min={500}
                    max={14000}
                    step={100}
                    value={project.fx.cutoffHz}
                    onChange={(e) =>
                      setProject((p) => ({
                        ...p,
                        fx: { ...p.fx, cutoffHz: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Hall Reverb</span>
                    <span className="font-mono tabular-nums">{Math.round(project.fx.reverbMix * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.8}
                    step={0.02}
                    value={project.fx.reverbMix}
                    onChange={(e) =>
                      setProject((p) => ({
                        ...p,
                        fx: { ...p.fx, reverbMix: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Stereo Delay</span>
                    <span className="font-mono tabular-nums">{Math.round(project.fx.delayMix * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.7}
                    step={0.02}
                    value={project.fx.delayMix}
                    onChange={(e) =>
                      setProject((p) => ({
                        ...p,
                        fx: { ...p.fx, delayMix: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Swing Feel</span>
                    <span className="font-mono tabular-nums">{project.swing}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={45}
                    value={project.swing}
                    onChange={(e) =>
                      setProject((p) => ({ ...p, swing: Number(e.target.value) }))
                    }
                    className="w-full accent-blue-600"
                  />
                </label>
              </div>
            </div>

            {/* 18-Channel Instrument Mixer Console */}
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                18-Channel Mix Console (Drums · Synths · Orchestra · DJ · Vocal)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                {MIX_CHANNEL_LIST.map((ch) => (
                  <label
                    key={ch.id}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold truncate">{ch.label}</span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500">
                        {Math.round((project.mix[ch.id] ?? 0.75) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={project.mix[ch.id] ?? 0.75}
                      onChange={(e) =>
                        setProject((p) => ({
                          ...p,
                          mix: { ...p.mix, [ch.id as MixTrackId]: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-blue-600"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: AUTOTUNER, VOCAL RECORDING, AUTOBEATS & LYRICS BOOTH */}
        {activeTab === 'vocal' && (
          <VocalAutoTuneStudioPanel
            project={project}
            setProject={setProject}
            isPlaying={isPlaying}
            startPlayback={startPlayback}
            stopPlayback={stopPlayback}
            isRecordingVocal={isRecordingVocal}
            vocalTakeSeconds={vocalTakeSeconds}
            rawVocalUrl={vocalTakeUrl}
            activePlaybackVocalUrl={activeVocalUrl}
            vocalError={vocalError}
            mutedVocal={Boolean(mutedTracks.vocal)}
            mutedTracks={mutedTracks}
            soloTracks={soloTracks}
            aiNotes={aiNotes}
            onToggleVocalRecord={handleToggleVocalRecord}
            onUploadRecordedAudio={(url) => {
              if (vocalTakeUrl) URL.revokeObjectURL(vocalTakeUrl);
              setVocalTakeUrl(url);
              setActiveVocalUrl(url);
              setVocalTakeSeconds(0);
              setVocalError(null);
            }}
            onSetActiveVocalUrl={(url) => {
              setActiveVocalUrl(url);
            }}
            onClearVocalTake={() => {
              if (vocalTakeUrl) URL.revokeObjectURL(vocalTakeUrl);
              setVocalTakeUrl(null);
              setActiveVocalUrl(null);
              setVocalTakeSeconds(0);
            }}
            onToggleMuteVocal={() =>
              setMutedTracks((m) => ({ ...m, vocal: !m.vocal }))
            }
            onStatusNotice={setStatusNotice}
            onErrorBanner={setErrorBanner}
          />
        )}

        {/* TAB 6: MUSIC STREAM PLAYER & FAMOUS ARTISTS */}
        {activeTab === 'stream' && (
          <MusicStreamPlayerPanel
            activeProjectTitle={project.title}
            onExportCurrentProjectToOffline={handleExportProjectForOffline}
            onLoadTrackIntoDaw={handleLoadStreamStyleIntoDaw}
            onSendToStemSplitter={(demoKey, label) => {
              stopPlayback();
              setStemDemoRequest({ key: demoKey, label, nonce: Date.now() });
              setActiveTab('stems');
            }}
            onLoadTrackToExternalDdj={(deck, track) => {
              setDdjExternalLoad({ deck, track, nonce: Date.now() });
            }}
          />
        )}

        {/* TAB 7: AI STEM SPLITTER & BEAT REMOVER */}
        {activeTab === 'stems' && (
          <MusicStemSplitterPanel
            externalDemoRequest={stemDemoRequest}
            onRenderCurrentDawBuffer={handleRenderProjectBufferForSplitter}
          />
        )}
      </div>
      {/* Hidden background audio bridge element for Android/iOS OS lockscreen playback */}
      <audio ref={bgBridgeAudioRef} playsInline className="hidden" />
    </div>
  );
}
