import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  CheckCircle2,
  Download,
  Loader2,
  Mic,
  MicOff,
  Music2,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import type { BeatProject } from '../data/musicStudioPresets';
import { decodeAudioSourceToBuffer } from '../lib/musicStemSplitter';
import {
  analyzeLyricCadence,
  analyzeRecordedVocal,
  ArtistVocalMode,
  AutoBeatGenreId,
  AUTOBEAT_GENRE_OPTIONS,
  AUTOTUNE_PRESETS,
  AutoTuneScaleMode,
  AutoTuneSettings,
  buildAutoBeatForVocalAndLyrics,
  formatProjectKey,
  generateStructuredLyricsDraft,
  mixBeatAndVocalToWav,
  parseProjectKey,
  processVocalWithAutoTune,
  ROOT_KEYS,
  SCALE_PATTERNS,
  VocalAnalysisSummary,
} from '../lib/vocalAutoTuneEngine';
import { MarkdownMessage } from './MarkdownMessage';
import { useAuth } from '../context/AuthContext';

interface VocalAutoTuneStudioPanelProps {
  project: BeatProject;
  setProject: React.Dispatch<React.SetStateAction<BeatProject>>;
  isPlaying: boolean;
  startPlayback: (startSection?: number) => void;
  stopPlayback: () => void;
  isRecordingVocal: boolean;
  vocalTakeSeconds: number;
  rawVocalUrl: string | null;
  activePlaybackVocalUrl: string | null;
  vocalError: string | null;
  mutedVocal: boolean;
  mutedTracks: Record<string, boolean>;
  soloTracks: Record<string, boolean>;
  aiNotes: string;
  onToggleVocalRecord: (syncBeatWhileRecording: boolean) => Promise<void>;
  onUploadRecordedAudio: (url: string, label: string) => void;
  onSetActiveVocalUrl: (url: string | null) => void;
  onClearVocalTake: () => void;
  onToggleMuteVocal: () => void;
  onStatusNotice: (msg: string | null) => void;
  onErrorBanner: (msg: string | null) => void;
}

export function VocalAutoTuneStudioPanel({
  project,
  setProject,
  isPlaying,
  startPlayback,
  stopPlayback,
  isRecordingVocal,
  vocalTakeSeconds,
  rawVocalUrl,
  activePlaybackVocalUrl,
  vocalError,
  mutedVocal,
  mutedTracks,
  soloTracks,
  aiNotes,
  onToggleVocalRecord,
  onUploadRecordedAudio,
  onSetActiveVocalUrl,
  onClearVocalTake,
  onToggleMuteVocal,
  onStatusNotice,
  onErrorBanner,
}: VocalAutoTuneStudioPanelProps) {
  const { firebaseUser, getIdToken } = useAuth();
  const parsedProjKey = useMemo(() => parseProjectKey(project.musicalKey), [project.musicalKey]);

  const [settings, setSettings] = useState<AutoTuneSettings>(() => ({
    ...AUTOTUNE_PRESETS[0].settings,
    rootKey: parsedProjKey.rootKey,
    scale: parsedProjKey.scale,
  }));

  const [autoBeatGenre, setAutoBeatGenre] = useState<AutoBeatGenreId>('trap_808');
  const [syncBeatOnRec, setSyncBeatOnRec] = useState<boolean>(true);
  const [lyricTopic, setLyricTopic] = useState<string>('');
  const [isWritingLyrics, setIsWritingLyrics] = useState<boolean>(false);

  const [sourceBuffer, setSourceBuffer] = useState<AudioBuffer | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>('Mic Recording');
  const [analysis, setAnalysis] = useState<VocalAnalysisSummary | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);

  const [isTuning, setIsTuning] = useState<boolean>(false);
  const [tuneProgressPct, setTuneProgressPct] = useState<number>(0);
  const [tunedVocalUrl, setTunedVocalUrl] = useState<string | null>(null);
  const [tunedBuffer, setTunedBuffer] = useState<AudioBuffer | null>(null);
  const [abMode, setAbMode] = useState<'tuned' | 'raw'>('tuned');

  const [beatMixBalance, setBeatMixBalance] = useState<number>(0.85);
  const [isMixingSingle, setIsMixingSingle] = useState<boolean>(false);
  const [mixProgressPct, setMixProgressPct] = useState<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const tunedUrlRef = useRef<string | null>(null);
  tunedUrlRef.current = tunedVocalUrl;

  useEffect(() => {
    return () => {
      if (tunedUrlRef.current) {
        URL.revokeObjectURL(tunedUrlRef.current);
      }
    };
  }, []);

  // Decode & analyze raw vocal / uploaded recording whenever rawVocalUrl changes
  useEffect(() => {
    let cancelled = false;
    if (!rawVocalUrl) {
      setSourceBuffer(null);
      setAnalysis(null);
      setTunedBuffer(null);
      if (tunedUrlRef.current) {
        URL.revokeObjectURL(tunedUrlRef.current);
        setTunedVocalUrl(null);
      }
      return;
    }

    setIsAnalyzing(true);
    void (async () => {
      try {
        const resp = await fetch(rawVocalUrl);
        const blob = await resp.blob();
        const decoded = await decodeAudioSourceToBuffer(blob);
        if (cancelled) return;
        setSourceBuffer(decoded);
        const summary = analyzeRecordedVocal(decoded, settings.rootKey, settings.scale);
        if (!cancelled) {
          setAnalysis(summary);
        }
      } catch (err) {
        if (!cancelled) {
          onErrorBanner(
            err instanceof Error ? err.message : 'Unable to decode recorded audio.'
          );
        }
      } finally {
        if (!cancelled) setIsAnalyzing(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [rawVocalUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // Recompute pitch target overlay live when rootKey/scale changes without decoding again
  useEffect(() => {
    if (!sourceBuffer) return;
    const summary = analyzeRecordedVocal(sourceBuffer, settings.rootKey, settings.scale);
    setAnalysis(summary);
  }, [sourceBuffer, settings.rootKey, settings.scale]);

  const cadenceProfile = useMemo(
    () =>
      analyzeLyricCadence(
        project.lyrics,
        settings.artistMode,
        autoBeatGenre,
        analysis?.detectedBpm
      ),
    [project.lyrics, settings.artistMode, autoBeatGenre, analysis?.detectedBpm]
  );

  const handleSelectArtistPreset = (mode: ArtistVocalMode) => {
    const preset = AUTOTUNE_PRESETS.find((p) => p.id === mode);
    if (!preset) return;
    setSettings((prev) => ({
      ...prev,
      ...preset.settings,
    }));
    if (mode === 'rapper') setAutoBeatGenre('trap_808');
    else if (mode === 'singer') setAutoBeatGenre('singer_ballad');
    else if (mode === 'musician') setAutoBeatGenre('acoustic_unplugged');
    else setAutoBeatGenre('edm_pop');
    onStatusNotice(`Loaded "${preset.label}" vocal chain & AutoBeat pocket.`);
  };

  const handleFileSelected = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (tunedVocalUrl) {
      URL.revokeObjectURL(tunedVocalUrl);
      setTunedVocalUrl(null);
      setTunedBuffer(null);
    }
    const objUrl = URL.createObjectURL(file);
    setSourceLabel(file.name);
    onUploadRecordedAudio(objUrl, file.name);
    onStatusNotice(`Loaded "${file.name}" into Vocal AutoTuner & BPM Analyzer.`);
    ev.target.value = '';
  };

  const handleRunAutoTuner = useCallback(async () => {
    if (!sourceBuffer) {
      onErrorBanner('Record your mic vocal or upload an audio file first.');
      return;
    }
    setIsTuning(true);
    setTuneProgressPct(5);
    onErrorBanner(null);

    try {
      const result = await processVocalWithAutoTune(sourceBuffer, settings, (pct) =>
        setTuneProgressPct(pct)
      );
      if (tunedVocalUrl) {
        URL.revokeObjectURL(tunedVocalUrl);
      }
      setTunedVocalUrl(result.wavUrl);
      setTunedBuffer(result.processedBuffer);
      setAnalysis(result.analysis);
      setAbMode('tuned');
      onSetActiveVocalUrl(result.wavUrl);
      onStatusNotice(
        `AutoTuned vocal locked to ${settings.rootKey} ${settings.scale} (${settings.retuneSpeed}% retune speed).`
      );
    } catch (err) {
      onErrorBanner(err instanceof Error ? err.message : 'AutoTune processing failed.');
    } finally {
      setIsTuning(false);
      setTuneProgressPct(0);
    }
  }, [
    sourceBuffer,
    settings,
    tunedVocalUrl,
    onSetActiveVocalUrl,
    onStatusNotice,
    onErrorBanner,
  ]);

  const handleSwitchAb = (target: 'tuned' | 'raw') => {
    setAbMode(target);
    if (target === 'tuned' && tunedVocalUrl) {
      onSetActiveVocalUrl(tunedVocalUrl);
    } else if (rawVocalUrl) {
      onSetActiveVocalUrl(rawVocalUrl);
    }
  };

  const handleApplyAutoBeat = () => {
    const targetBpm = analysis?.detectedBpm || cadenceProfile.suggestedBpm;
    const built = buildAutoBeatForVocalAndLyrics({
      lyrics: project.lyrics,
      artistMode: settings.artistMode,
      genreId: autoBeatGenre,
      rootKey: settings.rootKey,
      scale: settings.scale,
      bpm: targetBpm,
      baseProject: project,
    });
    setProject(built);
    onStatusNotice(
      `AutoBeat generated: "${built.title}" synced to ${built.bpm} BPM in ${built.musicalKey}.`
    );
    if (!isPlaying) {
      startPlayback(0);
    }
  };

  const handleExportMixedSingleWav = async () => {
    const vocalBuf = tunedBuffer || sourceBuffer;
    if (!vocalBuf) {
      onErrorBanner('Record or upload a vocal first to export Beat + Vocal Mix.');
      return;
    }
    setIsMixingSingle(true);
    setMixProgressPct(8);
    try {
      const blob = await mixBeatAndVocalToWav(
        project,
        mutedTracks,
        soloTracks,
        vocalBuf,
        project.mix.vocal ?? 0.95,
        beatMixBalance,
        (pct) => setMixProgressPct(pct)
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28);
      a.download = `${slug || 'm2m-song'}-autotuned-master-${project.bpm}bpm.wav`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onStatusNotice(`Exported Full Mastered Song (Beat + AutoTuned Vocal WAV · ${project.bpm} BPM).`);
    } catch (err) {
      onErrorBanner(err instanceof Error ? err.message : 'Unable to mix beat & vocal.');
    } finally {
      setIsMixingSingle(false);
      setMixProgressPct(0);
    }
  };

  const handleWriteLyricsForBeat = async () => {
    const musicalKey = formatProjectKey(settings.rootKey, settings.scale);
    const topic = lyricTopic.trim() || 'late night city drive & unstoppable dreams';
    setIsWritingLyrics(true);
    onErrorBanner(null);

    const applyInstantLyrics = () => {
      const draft = generateStructuredLyricsDraft(
        topic,
        settings.artistMode,
        musicalKey,
        project.bpm
      );
      setProject((p) => ({ ...p, lyrics: draft }));
      onStatusNotice(`Generated structured ${settings.artistMode} lyrics locked to ${project.bpm} BPM (${musicalKey}).`);
    };

    if (!firebaseUser) {
      applyInstantLyrics();
      setIsWritingLyrics(false);
      return;
    }

    try {
      const token = await getIdToken();
      const prompt = `Write original, catchy song lyrics tailored for a ${settings.artistMode.toUpperCase()} performing at ${project.bpm} BPM in ${musicalKey} (${project.style}). Theme/Vibe: "${topic}". Output cleanly formatted sections [Intro], [Verse 1], [Pre-Chorus], [Hook / Chorus], [Verse 2] with crisp bar cadence matching ${project.bpm} BPM. Only return the lyrics.`;
      const resp = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          toolId: 'music',
          prompt,
          history: [],
          options: { style: project.style, bpm: String(project.bpm), key: musicalKey },
          researchMode: 'standard',
        }),
      });

      if (!resp.ok) {
        applyInstantLyrics();
        return;
      }
      const data = (await resp.json().catch(() => null)) as { text?: string } | null;
      if (data?.text && data.text.trim().length > 24) {
        setProject((p) => ({ ...p, lyrics: data.text!.trim() }));
        onStatusNotice(`AI wrote ${settings.artistMode} lyrics matched to ${project.bpm} BPM (${musicalKey}).`);
      } else {
        applyInstantLyrics();
      }
    } catch {
      applyInstantLyrics();
    } finally {
      setIsWritingLyrics(false);
    }
  };

  const insertSectionTag = (tag: string) => {
    setProject((p) => ({
      ...p,
      lyrics: p.lyrics.trim() ? `${p.lyrics.trimEnd()}\n\n${tag}\n` : `${tag}\n`,
    }));
  };

  return (
    <div className="space-y-4">
      {/* Artist Vocal Chain & Mode Selector */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                AutoTuner &amp; AutoBeats Studio · Singers, Rappers &amp; Musicians
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Real pitch quantization, harmony doubler, recorded-song BPM/Key detection &amp; lyric-synced AutoBeats.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <span className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-mono font-bold tabular-nums">
              {settings.rootKey} {settings.scale}
            </span>
            <span className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200">
              {project.bpm} BPM
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {AUTOTUNE_PRESETS.map((preset) => {
            const active = settings.artistMode === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectArtistPreset(preset.id)}
                className={`text-left p-2.5 rounded-lg border transition-colors ${
                  active
                    ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/35 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                }`}
              >
                <p className="text-xs font-bold truncate">{preset.label}</p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                  {preset.subtitle}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Vocal AutoTuner + AutoBeats & Lyrics Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* LEFT COLUMN (7 cols): VOCAL RECORDER / UPLOAD + PITCH ANALYZER + AUTOTUNER DSP RACK */}
        <section className="xl:col-span-7 space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Mic className="w-4 h-4 text-rose-600" />
              <span>Vocal &amp; Recorded Song Input</span>
            </div>
            {isRecordingVocal && (
              <span className="text-xs font-mono font-bold text-rose-600 tabular-nums animate-pulse">
                ● REC {vocalTakeSeconds}s
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onToggleVocalRecord(syncBeatOnRec)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
                isRecordingVocal
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
              }`}
            >
              {isRecordingVocal ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{isRecordingVocal ? 'Stop Recording' : 'Record Mic Vocal'}</span>
            </button>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncBeatOnRec}
                onChange={(e) => setSyncBeatOnRec(e.target.checked)}
                className="accent-violet-600"
              />
              <span>Play Beat While Recording</span>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleFileSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
            >
              <Upload className="w-3.5 h-3.5 text-blue-600" />
              <span>Upload Recorded Song / Voice</span>
            </button>

            {rawVocalUrl && (
              <button
                type="button"
                onClick={onToggleMuteVocal}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                {mutedVocal ? <VolumeX className="w-3.5 h-3.5 text-rose-500" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-600" />}
                <span>{mutedVocal ? 'Vocal Muted' : 'Vocal Active'}</span>
              </button>
            )}
          </div>

          {vocalError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{vocalError}</p>
          )}

          {/* Recorded Song Analysis + Pitch Curve Preview */}
          {(isAnalyzing || analysis) && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <AudioWaveform className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                  <span className="truncate max-w-[220px]">
                    {isAnalyzing ? 'Analyzing pitch & tempo...' : sourceLabel}
                  </span>
                </div>
                {analysis && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setProject((p) => ({ ...p, bpm: analysis.detectedBpm }));
                        onStatusNotice(`Synced Studio Beat tempo to ${analysis.detectedBpm} BPM.`);
                      }}
                      className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-mono font-semibold hover:opacity-90"
                      title="Click to sync beat BPM to detected vocal tempo"
                    >
                      Detected {analysis.detectedBpm} BPM · Sync
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const parsed = parseProjectKey(analysis.suggestedKey);
                        setSettings((s) => ({
                          ...s,
                          rootKey: parsed.rootKey,
                          scale: parsed.scale,
                        }));
                        setProject((p) => ({ ...p, musicalKey: analysis.suggestedKey }));
                        onStatusNotice(`Locked AutoTune & Beat Key to ${analysis.suggestedKey}.`);
                      }}
                      className="px-2 py-0.5 rounded bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 font-mono font-semibold hover:opacity-90"
                      title="Click to lock AutoTune to detected musical key"
                    >
                      Key {analysis.suggestedKey} · Apply
                    </button>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-slate-600 dark:text-slate-300">
                      Note: {analysis.dominantNote} ({analysis.averagePitchHz || '--'} Hz)
                    </span>
                  </div>
                )}
              </div>

              {analysis && analysis.frameSamples.length > 2 && (
                <div className="space-y-1">
                  <div className="h-20 w-full rounded-lg bg-slate-950 border border-slate-800 p-1.5 flex items-end gap-[2px] overflow-hidden">
                    {analysis.frameSamples.map((pt, idx) => {
                      const normIn = Math.max(8, Math.min(96, ((pt.inputHz - 75) / 420) * 90));
                      const normTarget = Math.max(8, Math.min(96, ((pt.targetHz - 75) / 420) * 90));
                      return (
                        <div
                          key={idx}
                          className="relative flex-1 h-full min-w-[3px]"
                          title={`${pt.timeSec}s · Raw ${pt.inputHz}Hz -> ${pt.noteLabel} (${pt.targetHz}Hz)`}
                        >
                          <div
                            className="absolute bottom-0 inset-x-0 rounded-t bg-slate-600/60"
                            style={{ height: `${normIn}%` }}
                          />
                          <div
                            className="absolute bottom-0 inset-x-0 rounded-t bg-cyan-400/85"
                            style={{ height: `${normTarget}%`, opacity: 0.72 }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>Gray = Raw Pitch Contour · Cyan = AutoTuned Target Scale ({settings.rootKey} {settings.scale})</span>
                    <span>Peak {analysis.peakDb} dB · {analysis.durationSec}s</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* AutoTuner Tuning Rack */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                <Sliders className="w-3.5 h-3.5 text-violet-600" />
                <span>Scale Lock &amp; Vocal FX Chain</span>
              </span>
              <div className="flex items-center gap-1.5">
                <select
                  value={settings.rootKey}
                  onChange={(e) => {
                    const nextRoot = e.target.value;
                    setSettings((s) => ({ ...s, rootKey: nextRoot }));
                    setProject((p) => ({
                      ...p,
                      musicalKey: formatProjectKey(nextRoot, settings.scale),
                    }));
                  }}
                  aria-label="AutoTune Root Key"
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold"
                >
                  {ROOT_KEYS.map((k) => (
                    <option key={k} value={k}>
                      Key: {k}
                    </option>
                  ))}
                </select>
                <select
                  value={settings.scale}
                  onChange={(e) => {
                    const nextScale = e.target.value as AutoTuneScaleMode;
                    setSettings((s) => ({ ...s, scale: nextScale }));
                    setProject((p) => ({
                      ...p,
                      musicalKey: formatProjectKey(settings.rootKey, nextScale),
                    }));
                  }}
                  aria-label="AutoTune Scale"
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold"
                >
                  {(Object.keys(SCALE_PATTERNS) as AutoTuneScaleMode[]).map((sc) => (
                    <option key={sc} value={sc}>
                      {sc}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <div className="flex justify-between">
                  <span>Retune Speed</span>
                  <span className="font-mono tabular-nums font-bold text-violet-600 dark:text-violet-400">
                    {settings.retuneSpeed}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.retuneSpeed}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, retuneSpeed: Number(e.target.value) }))
                  }
                  className="w-full accent-violet-600"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span>Humanize / Vibrato</span>
                  <span className="font-mono tabular-nums">{settings.humanize}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.humanize}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, humanize: Number(e.target.value) }))
                  }
                  className="w-full accent-violet-600"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span>Formant Shift</span>
                  <span className="font-mono tabular-nums">
                    {settings.formantShift > 0 ? `+${settings.formantShift}` : settings.formantShift} st
                  </span>
                </div>
                <input
                  type="range"
                  min={-6}
                  max={6}
                  step={0.5}
                  value={settings.formantShift}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, formantShift: Number(e.target.value) }))
                  }
                  className="w-full accent-violet-600"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span>Presence Air EQ</span>
                  <span className="font-mono tabular-nums">+{settings.presenceDb.toFixed(1)} dB</span>
                </div>
                <input
                  type="range"
                  min={-2}
                  max={8}
                  step={0.5}
                  value={settings.presenceDb}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, presenceDb: Number(e.target.value) }))
                  }
                  className="w-full accent-blue-600"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span>5th Harmonizer</span>
                  <span className="font-mono tabular-nums">{Math.round(settings.harmonizerMix * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.75}
                  step={0.02}
                  value={settings.harmonizerMix}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, harmonizerMix: Number(e.target.value) }))
                  }
                  className="w-full accent-blue-600"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span>Stereo Doubler</span>
                  <span className="font-mono tabular-nums">{Math.round(settings.doublerSpread * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.doublerSpread}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, doublerSpread: Number(e.target.value) }))
                  }
                  className="w-full accent-blue-600"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span>Vocal Compressor</span>
                  <span className="font-mono tabular-nums">{Math.round(settings.compression * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.compression}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, compression: Number(e.target.value) }))
                  }
                  className="w-full accent-emerald-600"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span>Plate Reverb</span>
                  <span className="font-mono tabular-nums">{Math.round(settings.reverbMix * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.75}
                  step={0.02}
                  value={settings.reverbMix}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, reverbMix: Number(e.target.value) }))
                  }
                  className="w-full accent-emerald-600"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span>Echo Delay</span>
                  <span className="font-mono tabular-nums">{Math.round(settings.delayMix * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.55}
                  step={0.02}
                  value={settings.delayMix}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, delayMix: Number(e.target.value) }))
                  }
                  className="w-full accent-emerald-600"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={!sourceBuffer || isTuning}
                onClick={() => void handleRunAutoTuner()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {isTuning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {isTuning
                    ? `AutoTuning Vocal ${tuneProgressPct}%`
                    : tunedVocalUrl
                      ? 'Re-Tune With Current Settings'
                      : 'Apply AutoTune & Lock To Key'}
                </span>
              </button>

              {(tunedVocalUrl || sourceBuffer) && (
                <button
                  type="button"
                  disabled={isMixingSingle}
                  onClick={() => void handleExportMixedSingleWav()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50"
                >
                  {isMixingSingle ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isMixingSingle
                      ? `Mixing Song ${mixProgressPct}%`
                      : 'Export Beat + AutoTuned Song (.wav)'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* A/B Audition Player + Clear */}
          {rawVocalUrl && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    disabled={!tunedVocalUrl}
                    onClick={() => handleSwitchAb('tuned')}
                    className={`px-2.5 py-1 rounded ${
                      abMode === 'tuned' && tunedVocalUrl
                        ? 'bg-violet-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 disabled:opacity-45'
                    }`}
                  >
                    AutoTuned Master
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchAb('raw')}
                    className={`px-2.5 py-1 rounded ${
                      abMode === 'raw' || !tunedVocalUrl
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Raw Vocal
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => (isPlaying ? stopPlayback() : startPlayback(0))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold"
                  >
                    {isPlaying ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    <span>{isPlaying ? 'Stop Beat + Vocal' : 'Play Beat + Vocal Sync'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClearVocalTake}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>

              <audio
                controls
                src={
                  (abMode === 'tuned' && tunedVocalUrl) ||
                  activePlaybackVocalUrl ||
                  rawVocalUrl
                }
                className="w-full h-9"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3">
                  {tunedVocalUrl && (
                    <a
                      href={tunedVocalUrl}
                      download={`m2m-autotuned-${settings.rootKey.toLowerCase()}.wav`}
                      className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-400 font-semibold hover:underline"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Download AutoTuned Vocal (.wav)</span>
                    </a>
                  )}
                  <a
                    href={rawVocalUrl}
                    download="m2m-raw-vocal.webm"
                    className="text-slate-600 dark:text-slate-400 hover:underline"
                  >
                    Download Raw Clip
                  </a>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                  <span>Beat Backing Level</span>
                  <input
                    type="range"
                    min={0.25}
                    max={1.1}
                    step={0.05}
                    value={beatMixBalance}
                    onChange={(e) => setBeatMixBalance(Number(e.target.value))}
                    className="w-20 accent-emerald-600"
                  />
                </label>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN (5 cols): AUTOBEATS COMPOSER + LYRICS BOOTH */}
        <section className="xl:col-span-5 space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
          {/* AutoBeats Designer */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Music2 className="w-4 h-4 text-emerald-600" />
                <span>AutoBeats Engine · Sync To Lyrics &amp; Song</span>
              </div>
              <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                {cadenceProfile.suggestedBpm} BPM Fit
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Select AutoBeat Style For Your Vocals
              </label>
              <select
                value={autoBeatGenre}
                onChange={(e) => setAutoBeatGenre(e.target.value as AutoBeatGenreId)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
              >
                {AUTOBEAT_GENRE_OPTIONS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label} (Base {g.defaultBpm} BPM)
                  </option>
                ))}
              </select>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] space-y-1">
              <div className="flex items-center justify-between font-semibold text-slate-700 dark:text-slate-200">
                <span>Cadence &amp; Pocket Readout</span>
                <span className="font-mono">{cadenceProfile.lineCount} lines · {cadenceProfile.wordCount} words</span>
              </div>
              <p className="text-slate-500 dark:text-slate-400">{cadenceProfile.flowSummary}</p>
            </div>

            <button
              type="button"
              onClick={handleApplyAutoBeat}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Build AutoBeat ({analysis?.detectedBpm || cadenceProfile.suggestedBpm} BPM · {settings.rootKey} {settings.scale}) &amp; Sync
              </span>
            </button>
          </div>

          {/* Lyrics Composer + AI Writer */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Lyrics Booth &amp; Bar Flow Pad
              </p>
              <span className="text-[11px] text-slate-500">
                {project.title}
              </span>
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={lyricTopic}
                onChange={(e) => setLyricTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isWritingLyrics) {
                    void handleWriteLyricsForBeat();
                  }
                }}
                placeholder="Song topic or vibe (e.g. midnight hustle, lost love, club anthem)..."
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
              <button
                type="button"
                disabled={isWritingLyrics}
                onClick={() => void handleWriteLyricsForBeat()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold shrink-0 disabled:opacity-60"
              >
                {isWritingLyrics ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Write Lyrics</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1">
              {['[Intro]', '[Verse 1]', '[Pre-Chorus]', '[Hook / Chorus]', '[Rap 16 Bars]', '[Bridge]'].map(
                (tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => insertSectionTag(tag)}
                    className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-violet-500 text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    + {tag}
                  </button>
                )
              )}
            </div>

            <textarea
              rows={9}
              value={project.lyrics}
              onChange={(e) => setProject((p) => ({ ...p, lyrics: e.target.value }))}
              placeholder="Write or generate verses, hooks, melodic lines, or 16 rap bars — AutoBeats automatically adapts BPM & pocket..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs leading-relaxed font-mono focus:outline-none focus:ring-2 focus:ring-violet-600"
            />

            {aiNotes && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                <MarkdownMessage content={aiNotes} />
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
