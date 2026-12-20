import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Headphones,
  Loader2,
  Mic2,
  Music,
  Pause,
  Play,
  RefreshCw,
  Sliders,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  AMBIENT_AND_SFX_LIBRARY,
  GEMINI_VOICE_PRESETS,
  STORY_ENGINES,
  getLanguageSpec,
  type GeneratedEpisodeScript,
  type StoryAudioJobSnapshot,
  type VoiceCastAssignment,
} from '../../../shared/storyverseCatalog';
import {
  decodeAudioPeaks,
  drawWaveformCanvas,
  mixAudiobookWithMusicAndSfx,
  previewAmbientCue,
  triggerBlobDownload,
} from '../../lib/storyverseAudioEngine';

interface StoryVerseAudioStudioProps {
  script: GeneratedEpisodeScript;
  job: StoryAudioJobSnapshot | null;
  voiceCast: VoiceCastAssignment[];
  authToken: () => Promise<string>;
  onChangeVoiceCast: (next: VoiceCastAssignment[]) => void;
  onStartSynthesis: (options: {
    ttsModel: 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts';
    narrationSpeed: number;
    voiceCast: VoiceCastAssignment[];
    selectedSceneNumbers?: number[];
  }) => Promise<void>;
  onRetryScenes: (sceneNumbers?: number[]) => Promise<void>;
  busy?: boolean;
}

export const StoryVerseAudioStudio: React.FC<StoryVerseAudioStudioProps> = ({
  script,
  job,
  voiceCast,
  authToken,
  onChangeVoiceCast,
  onStartSynthesis,
  onRetryScenes,
  busy,
}) => {
  const [ttsModel, setTtsModel] = useState<'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts'>(
    'gemini-3.8-flash-tts'
  );
  const [musicCueId, setMusicCueId] = useState(
    script.scenes[0]?.musicCue || 'romantic_piano'
  );
  const [musicVolume, setMusicVolume] = useState(0.2);
  const [sfxCueId, setSfxCueId] = useState('soft_rain');
  const [sfxVolume, setSfxVolume] = useState(0.14);
  const [voiceGain, setVoiceGain] = useState(1.0);
  const [playbackSpeed, setPlaybackSpeed] = useState(script.narrationSpeed || 1.0);
  const [customMusicFile, setCustomMusicFile] = useState<File | null>(null);

  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [activeBlob, setActiveBlob] = useState<Blob | null>(null);
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mixing, setMixing] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engine = STORY_ENGINES[script.versionKey];
  const langSpec = getLanguageSpec(script.languageCode);

  const speakers = useMemo(() => {
    const list = new Set<string>(['NARRATOR']);
    script.scenes.forEach((sc) =>
      sc.beats.forEach((b) => {
        if (b.type === 'dialogue' && b.speaker) list.add(b.speaker);
      })
    );
    return Array.from(list);
  }, [script]);

  // Automatically select full audiobook once ready
  useEffect(() => {
    if (job?.fullAssetId && !selectedAssetId) {
      setSelectedAssetId(job.fullAssetId);
    }
  }, [job?.fullAssetId, selectedAssetId]);

  // Fetch protected audio bytes via Authorization: Bearer -> Blob URL (zero tokens in URLs)
  useEffect(() => {
    if (!selectedAssetId) return;
    let cancelled = false;
    let createdUrl: string | null = null;

    const load = async () => {
      setLoadingAudio(true);
      setAudioError(null);
      try {
        const token = await authToken();
        const res = await fetch(`/api/storyverse/audio-asset/${encodeURIComponent(selectedAssetId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || 'Could not fetch generated audio.');
        }
        const blob = await res.blob();
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setActiveBlob(blob);
        setActiveUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return createdUrl;
        });
        setCurrentTime(0);
        setIsPlaying(false);
        const decoded = await decodeAudioPeaks(blob, 130);
        if (!cancelled) {
          setPeaks(decoded.peaks);
          setDuration(decoded.durationSec);
        }
      } catch (err) {
        if (!cancelled) {
          setAudioError(err instanceof Error ? err.message : 'Audio load error.');
        }
      } finally {
        if (!cancelled) setLoadingAudio(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (createdUrl) {
        // ActiveUrl cleanup handled on next change/unmount
      }
    };
  }, [selectedAssetId, authToken]);

  useEffect(() => {
    if (!canvasRef.current) return;
    const ratio = duration > 0 ? currentTime / duration : 0;
    drawWaveformCanvas(canvasRef.current, peaks, ratio, engine.accentHex, '#16C7DF');
  }, [peaks, currentTime, duration, engine.accentHex]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
      audioRef.current.volume = Math.max(0, Math.min(1, voiceGain));
    }
  }, [playbackSpeed, voiceGain]);

  const getCast = (speaker: string): VoiceCastAssignment => {
    return (
      voiceCast.find((v) => v.speaker.toLowerCase() === speaker.toLowerCase()) || {
        speaker,
        voiceName: speaker === 'NARRATOR' ? 'Charon' : 'Kore',
        styleHint: speaker === 'NARRATOR' ? 'Cinematic audiobook narrator' : 'Expressive character voice',
        speed: 1.0,
        pitchSemitones: 0,
        volume: 1.0,
      }
    );
  };

  const updateCast = (speaker: string, patch: Partial<VoiceCastAssignment>) => {
    const existing = voiceCast.find((v) => v.speaker.toLowerCase() === speaker.toLowerCase());
    if (existing) {
      onChangeVoiceCast(
        voiceCast.map((v) =>
          v.speaker.toLowerCase() === speaker.toLowerCase() ? { ...v, ...patch } : v
        )
      );
    } else {
      onChangeVoiceCast([...voiceCast, { ...getCast(speaker), ...patch }]);
    }
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !activeUrl) return;
    if (el.paused) {
      void el.play();
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleSeekCanvas = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const el = audioRef.current;
    if (!el || !duration || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    el.currentTime = ratio * duration;
    setCurrentTime(el.currentTime);
  };

  const handleExportMixedWav = async () => {
    if (!activeBlob) return;
    setMixing(true);
    setAudioError(null);
    try {
      const mixed = await mixAudiobookWithMusicAndSfx({
        dialogueBlob: activeBlob,
        musicCueId,
        musicVolume,
        sfxCueId,
        sfxVolume,
        customMusicFile,
        voiceGain,
        playbackRate: playbackSpeed,
      });
      triggerBlobDownload(
        mixed,
        `${script.title.replace(/[^\w\-]+/g, '_')}_${script.versionKey}_mixed.wav`
      );
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Mixdown failed.');
    } finally {
      setMixing(false);
    }
  };

  const handleDownloadRawWav = async (assetId: string, label: string) => {
    try {
      const token = await authToken();
      const res = await fetch(
        `/api/storyverse/audio-asset/${encodeURIComponent(assetId)}?download=1`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) throw new Error('Download failed or asset expired.');
      const blob = await res.blob();
      triggerBlobDownload(blob, `${script.title.replace(/[^\w\-]+/g, '_')}_${label}.wav`);
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Could not download audio.');
    }
  };

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-4">
      {/* Voice Availability Warning for Honest Compatibility */}
      {langSpec.ttsSupport !== 'verified' && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
            langSpec.ttsSupport === 'text_only'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>{langSpec.label} Voice Compatibility:</strong> {langSpec.ttsNote}
          </div>
        </div>
      )}

      {/* Waveform Deck */}
      <div className="rounded-2xl border border-white/10 bg-[#11182C]/90 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Headphones className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-bold text-white">
                {engine.shortLabel} — Audiobook Studio
              </h3>
              <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300">
                {langSpec.label}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              {selectedAssetId === job?.fullAssetId && job?.fullAssetId
                ? 'Full Combined Audiobook WAV'
                : selectedAssetId
                ? 'Selected Scene WAV Track'
                : 'Synthesize real multi-speaker Gemini 3.8 WAV narration below.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={ttsModel}
              onChange={(e) =>
                setTtsModel(
                  e.target.value as 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts'
                )
              }
              className="rounded-xl border border-white/15 bg-[#0B1020] px-2.5 py-2 text-xs text-slate-200 outline-none"
            >
              <option value="gemini-3.8-flash-tts">Gemini 3.8 Flash TTS (Multi-Speaker Cinema)</option>
              <option value="gemini-3.8-flash-lite-tts">Gemini 3.8 Flash-Lite TTS (Fast Draft)</option>
            </select>
            <button
              type="button"
              onClick={() =>
                void onStartSynthesis({
                  ttsModel,
                  narrationSpeed: playbackSpeed,
                  voiceCast,
                })
              }
              disabled={busy || langSpec.ttsSupport === 'text_only' || job?.status === 'running'}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-900/30 hover:brightness-110 disabled:opacity-50"
            >
              {busy || job?.status === 'running' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Mic2 className="h-3.5 w-3.5" />
              )}
              {job?.status === 'running' ? 'Synthesizing...' : 'Generate Full Audiobook'}
            </button>
          </div>
        </div>

        {/* Job Progress Bar */}
        {job && (
          <div className="mt-4 rounded-xl border border-white/10 bg-[#0B1020]/80 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                {job.status === 'completed' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : job.status === 'running' || job.status === 'queued' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-amber-400" />
                )}
                <span className="font-semibold text-white capitalize">{job.status}</span>
                <span className="text-slate-400">
                  {job.completedScenes}/{job.totalScenes} scenes ready
                  {job.failedScenes > 0 ? ` · ${job.failedScenes} failed` : ''}
                  {job.currentSceneNumber ? ` · Synthesizing Scene ${job.currentSceneNumber}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span>Est. API: ${job.estimatedCostUsd.toFixed(4)}</span>
                {job.failedScenes > 0 && job.status !== 'running' && (
                  <button
                    type="button"
                    onClick={() => void onRetryScenes()}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    <RefreshCw className="h-3 w-3" /> Retry Failed
                  </button>
                )}
              </div>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all"
                style={{ width: `${job.progressPercent}%` }}
              />
            </div>
            {job.error && <p className="mt-2 text-[11px] text-amber-300">{job.error}</p>}
          </div>
        )}

        {/* Waveform Canvas */}
        <div className="mt-4 rounded-xl border border-white/10 bg-[#070B16] p-3">
          {loadingAudio ? (
            <div className="flex h-20 items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400" /> Decoding waveform...
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              onClick={handleSeekCanvas}
              className="h-20 w-full cursor-pointer"
            />
          )}

          {activeUrl && (
            <audio
              ref={audioRef}
              src={activeUrl}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              onEnded={() => setIsPlaying(false)}
            />
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={togglePlay}
                disabled={!activeUrl}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-violet-600 text-white hover:bg-violet-500 disabled:opacity-40"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-0.5" />}
              </button>
              <span className="font-mono text-xs text-slate-300">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {job?.fullAssetId && (
                <>
                  <button
                    type="button"
                    onClick={() => setSelectedAssetId(job.fullAssetId!)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                      selectedAssetId === job.fullAssetId
                        ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                        : 'border-white/10 bg-white/5 text-slate-300'
                    }`}
                  >
                    Load Full Episode
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadRawWav(job.fullAssetId!, 'full')}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/10"
                  >
                    <Download className="h-3 w-3" /> Raw Voice WAV
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => void handleExportMixedWav()}
                disabled={!activeBlob || mixing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 px-3 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-40"
              >
                {mixing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                Mix & Export WAV (Music + SFX)
              </button>
            </div>
          </div>
          {audioError && <p className="mt-2 text-xs text-rose-300">{audioError}</p>}
        </div>
      </div>

      {/* Bottom 2-Column Studio: Scene Tracks + Cast & Music Mixer */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Scene Timeline Tracks */}
        <div className="rounded-2xl border border-white/10 bg-[#11182C]/90 p-4">
          <h4 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
            <Volume2 className="h-4 w-4 text-violet-400" /> Scene Audio Timeline
          </h4>
          <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
            {script.scenes.map((sc) => {
              const sceneAsset = job?.scenes.find((s) => s.sceneNumber === sc.sceneNumber);
              const isSelected = Boolean(sceneAsset?.assetId && selectedAssetId === sceneAsset.assetId);
              return (
                <div
                  key={sc.sceneNumber}
                  className={`rounded-xl border p-3 ${
                    isSelected
                      ? 'border-cyan-500/50 bg-cyan-500/10'
                      : 'border-white/10 bg-[#0B1020]/75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-bold text-cyan-300">SC {sc.sceneNumber}</span>
                        <span className="truncate font-semibold text-white">{sc.heading}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {sc.beats.length} beats · Music: {sc.musicCue}
                        {sceneAsset?.durationSec ? ` · ${sceneAsset.durationSec}s` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {sceneAsset?.status === 'completed' && sceneAsset.assetId && (
                        <>
                          <button
                            type="button"
                            onClick={() => setSelectedAssetId(sceneAsset.assetId!)}
                            className="rounded-lg bg-violet-600/30 p-1.5 text-violet-200 hover:bg-violet-600/50"
                            title="Play scene"
                          >
                            <Play className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleDownloadRawWav(
                                sceneAsset.assetId!,
                                `scene_${sc.sceneNumber}`
                              )
                            }
                            className="rounded-lg bg-white/5 p-1.5 text-slate-300 hover:bg-white/15"
                            title="Download scene WAV"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          job
                            ? void onRetryScenes([sc.sceneNumber])
                            : void onStartSynthesis({
                                ttsModel,
                                narrationSpeed: playbackSpeed,
                                voiceCast,
                                selectedSceneNumbers: [sc.sceneNumber],
                              })
                        }
                        disabled={busy || job?.status === 'running' || langSpec.ttsSupport === 'text_only'}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/15 disabled:opacity-40"
                        title="Regenerate this scene audio"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {sceneAsset?.status === 'failed' && sceneAsset.error && (
                    <p className="mt-1.5 text-[11px] text-rose-300">{sceneAsset.error}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Cast Voices & Music/SFX Mixer */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#11182C]/90 p-4">
            <h4 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
              <Mic2 className="h-4 w-4 text-rose-400" /> Character Voice Cast
            </h4>
            <div className="max-h-[190px] space-y-2 overflow-y-auto pr-1">
              {speakers.map((spk) => {
                const cast = getCast(spk);
                return (
                  <div
                    key={spk}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B1020]/75 px-3 py-2"
                  >
                    <span className="text-xs font-semibold text-white">{spk}</span>
                    <select
                      value={cast.voiceName}
                      onChange={(e) =>
                        updateCast(spk, {
                          voiceName: e.target.value as VoiceCastAssignment['voiceName'],
                        })
                      }
                      className="rounded-lg border border-white/15 bg-[#11182C] px-2 py-1 text-xs text-cyan-200 outline-none"
                    >
                      {GEMINI_VOICE_PRESETS.map((p) => (
                        <option key={p.id} value={p.voiceName}>
                          {p.displayName} ({p.gender})
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#11182C]/90 p-4 space-y-3">
            <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
              <Sliders className="h-4 w-4 text-amber-400" /> Background Music & SFX Mixer
            </h4>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                  <Music className="h-3 w-3" /> Music Bed
                </label>
                <div className="mt-1 flex gap-1.5">
                  <select
                    value={musicCueId}
                    onChange={(e) => setMusicCueId(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0B1020] px-2 py-1.5 text-xs text-slate-200"
                  >
                    {AMBIENT_AND_SFX_LIBRARY.filter((a) => a.kind === 'music').map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void previewAmbientCue(musicCueId, musicVolume)}
                    className="rounded-lg border border-white/15 bg-white/5 px-2 text-xs text-slate-200 hover:bg-white/10"
                    title="Preview bed"
                  >
                    <Play className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-slate-400">
                  SFX Cue Overlay
                </label>
                <div className="mt-1 flex gap-1.5">
                  <select
                    value={sfxCueId}
                    onChange={(e) => setSfxCueId(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0B1020] px-2 py-1.5 text-xs text-slate-200"
                  >
                    <option value="none">None</option>
                    {AMBIENT_AND_SFX_LIBRARY.filter((a) => a.kind === 'sfx').map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void previewAmbientCue(sfxCueId, sfxVolume)}
                    className="rounded-lg border border-white/15 bg-white/5 px-2 text-xs text-slate-200 hover:bg-white/10"
                    title="Preview SFX"
                  >
                    <Play className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-[11px] text-slate-300">
              <label>
                Music Vol: {Math.round(musicVolume * 100)}%
                <input
                  type="range"
                  min={0}
                  max={0.5}
                  step={0.02}
                  value={musicVolume}
                  onChange={(e) => setMusicVolume(Number(e.target.value))}
                  className="mt-1 w-full accent-violet-500"
                />
              </label>
              <label>
                SFX Vol: {Math.round(sfxVolume * 100)}%
                <input
                  type="range"
                  min={0}
                  max={0.5}
                  step={0.02}
                  value={sfxVolume}
                  onChange={(e) => setSfxVolume(Number(e.target.value))}
                  className="mt-1 w-full accent-amber-500"
                />
              </label>
              <label>
                Voice Speed: {playbackSpeed.toFixed(2)}x
                <input
                  type="range"
                  min={0.75}
                  max={1.4}
                  step={0.05}
                  value={playbackSpeed}
                  onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                  className="mt-1 w-full accent-cyan-400"
                />
              </label>
              <label>
                Voice Gain: {Math.round(voiceGain * 100)}%
                <input
                  type="range"
                  min={0.4}
                  max={1.4}
                  step={0.05}
                  value={voiceGain}
                  onChange={(e) => setVoiceGain(Number(e.target.value))}
                  className="mt-1 w-full accent-rose-400"
                />
              </label>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-white/15 bg-[#0B1020]/60 px-3 py-2 text-[11px] text-slate-300 hover:border-violet-400/50">
              <span className="flex items-center gap-2 truncate">
                <Upload className="h-3.5 w-3.5 text-cyan-400" />
                {customMusicFile ? `Custom Bed: ${customMusicFile.name}` : 'Optional: Upload licensed MP3/WAV music bed'}
              </span>
              <input
                type="file"
                accept="audio/mpeg,audio/wav,audio/mp4,.mp3,.wav,.m4a"
                className="hidden"
                onChange={(e) => setCustomMusicFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
