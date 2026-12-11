import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Download,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  Scissors,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  decodeAudioSourceToBuffer,
  generateDemoSongForSplitter,
  separateAudioBufferToStems,
  type SeparatedStemsResult,
  type StemId,
} from '../lib/musicStemSplitter';

interface MusicStemSplitterPanelProps {
  externalDemoRequest?: { key: 'badshah' | 'arijit' | 'edm'; label: string; nonce: number } | null;
  onRenderCurrentDawBuffer: () => Promise<{ buffer: AudioBuffer; title: string } | null>;
}

const STEM_METADATA: Array<{
  id: StemId;
  label: string;
  subtitle: string;
  accentBar: string;
  badgeClass: string;
}> = [
  {
    id: 'vocals',
    label: 'Vocals Stem (Center Formants)',
    subtitle: 'Isolated singing, rap lead & harmonies',
    accentBar: 'bg-rose-500',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200',
  },
  {
    id: 'instrumental',
    label: 'Instrumental / Beat Only (Vocal Remover)',
    subtitle: 'Karaoke beat with lead vocals stripped out',
    accentBar: 'bg-emerald-500',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
  },
  {
    id: 'drums',
    label: 'Drums & Percussion Stem',
    subtitle: 'Kick punch, snares, claps & hi-hat transients',
    accentBar: 'bg-amber-500',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
  },
  {
    id: 'bass',
    label: 'Bass & Sub-808 Stem',
    subtitle: 'Deep sub basslines & low-end groove',
    accentBar: 'bg-blue-500',
    badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200',
  },
];

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function MusicStemSplitterPanel({
  externalDemoRequest,
  onRenderCurrentDawBuffer,
}: MusicStemSplitterPanelProps) {
  const [stems, setStems] = useState<SeparatedStemsResult | null>(null);
  const [isSplitting, setIsSplitting] = useState(false);
  const [splitError, setSplitError] = useState<string | null>(null);

  const [stemGain, setStemGain] = useState<Record<StemId, number>>({
    vocals: 1,
    instrumental: 1,
    drums: 0.25,
    bass: 0.25,
  });
  const [stemMuted, setStemMuted] = useState<Record<StemId, boolean>>({
    vocals: false,
    instrumental: false,
    drums: true,
    bass: true,
  });
  const [stemSolo, setStemSolo] = useState<Record<StemId, boolean>>({
    vocals: false,
    instrumental: false,
    drums: false,
    bass: false,
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [positionSec, setPositionSec] = useState(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodesRef = useRef<Partial<Record<StemId, GainNode>>>({});
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const playStartWallRef = useRef(0);
  const playStartOffsetRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastHandledNonceRef = useRef<number>(0);

  const stopStemPlayback = useCallback((resetToZero = false) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    sourcesRef.current.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    });
    sourcesRef.current = [];
    gainNodesRef.current = {};
    setIsPlaying(false);
    if (resetToZero) {
      setPositionSec(0);
      playStartOffsetRef.current = 0;
    }
  }, []);

  const syncGainNodes = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const anySolo = (Object.values(stemSolo) as boolean[]).some(Boolean);
    (['vocals', 'instrumental', 'drums', 'bass'] as StemId[]).forEach((id) => {
      const node = gainNodesRef.current[id];
      if (!node) return;
      const audible = anySolo ? Boolean(stemSolo[id]) : !stemMuted[id];
      const target = audible ? stemGain[id] : 0;
      node.gain.setTargetAtTime(target, ctx.currentTime, 0.02);
    });
  }, [stemGain, stemMuted, stemSolo]);

  useEffect(() => {
    syncGainNodes();
  }, [syncGainNodes]);

  useEffect(() => {
    return () => {
      stopStemPlayback(false);
      if (stems?.wavUrls) {
        Object.values(stems.wavUrls).forEach((u) => URL.revokeObjectURL(u));
      }
    };
  }, [stopStemPlayback, stems]);

  const startPlaybackFrom = useCallback(
    async (offsetSeconds: number, resultOverride?: SeparatedStemsResult) => {
      const activeStems = resultOverride || stems;
      if (!activeStems) return;
      stopStemPlayback(false);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const clampedOffset = Math.max(
        0,
        Math.min(Math.max(0, activeStems.durationSeconds - 0.1), offsetSeconds)
      );

      const anySolo = (Object.values(stemSolo) as boolean[]).some(Boolean);
      const createdSources: AudioBufferSourceNode[] = [];
      const createdGains: Partial<Record<StemId, GainNode>> = {};

      (['vocals', 'instrumental', 'drums', 'bass'] as StemId[]).forEach((id) => {
        const src = ctx.createBufferSource();
        src.buffer = activeStems.buffers[id];
        const g = ctx.createGain();
        const audible = anySolo ? Boolean(stemSolo[id]) : !stemMuted[id];
        g.gain.setValueAtTime(audible ? stemGain[id] : 0, ctx.currentTime);
        src.connect(g);
        g.connect(ctx.destination);
        src.start(0, clampedOffset);
        createdSources.push(src);
        createdGains[id] = g;
      });

      sourcesRef.current = createdSources;
      gainNodesRef.current = createdGains;
      playStartWallRef.current = ctx.currentTime;
      playStartOffsetRef.current = clampedOffset;
      setIsPlaying(true);

      const tick = () => {
        const nowElapsed =
          playStartOffsetRef.current + (ctx.currentTime - playStartWallRef.current);
        if (nowElapsed >= activeStems.durationSeconds) {
          stopStemPlayback(true);
          return;
        }
        setPositionSec(nowElapsed);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [stemGain, stemMuted, stemSolo, stems, stopStemPlayback]
  );

  const runSplitOnBuffer = useCallback(
    async (buffer: AudioBuffer, title: string) => {
      stopStemPlayback(true);
      if (stems?.wavUrls) {
        Object.values(stems.wavUrls).forEach((u) => URL.revokeObjectURL(u));
      }
      const separated = await separateAudioBufferToStems(buffer, title);
      setStems(separated);
      // Default to Full Mix (Vocals + Instrumental balanced; isolated drums/bass muted to avoid phase doubling until soloed)
      setStemMuted({ vocals: false, instrumental: false, drums: true, bass: true });
      setStemSolo({ vocals: false, instrumental: false, drums: false, bass: false });
      setStemGain({ vocals: 1, instrumental: 1, drums: 1, bass: 1 });
      return separated;
    },
    [stems, stopStemPlayback]
  );

  const handleFileUpload = async (file: File) => {
    setSplitError(null);
    setIsSplitting(true);
    try {
      const buf = await decodeAudioSourceToBuffer(file);
      const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Uploaded Track';
      await runSplitOnBuffer(buf, cleanName);
    } catch (err) {
      setSplitError(
        err instanceof Error
          ? `Could not decode audio file: ${err.message}`
          : 'Unable to decode this audio file. Try MP3, WAV, M4A, or OGG.'
      );
    } finally {
      setIsSplitting(false);
    }
  };

  const handleLoadDemoSong = useCallback(
    async (presetKey: 'badshah' | 'arijit' | 'edm', customLabel?: string) => {
      setSplitError(null);
      setIsSplitting(true);
      try {
        const demo = await generateDemoSongForSplitter(presetKey);
        const separated = await runSplitOnBuffer(demo.buffer, customLabel || demo.title);
        await startPlaybackFrom(0, separated);
      } catch (err) {
        setSplitError(err instanceof Error ? err.message : 'Unable to split demo track.');
      } finally {
        setIsSplitting(false);
      }
    },
    [runSplitOnBuffer, startPlaybackFrom]
  );

  useEffect(() => {
    if (externalDemoRequest && externalDemoRequest.nonce !== lastHandledNonceRef.current) {
      lastHandledNonceRef.current = externalDemoRequest.nonce;
      void handleLoadDemoSong(externalDemoRequest.key, externalDemoRequest.label);
    }
  }, [externalDemoRequest, handleLoadDemoSong]);

  const handleSplitActiveDaw = async () => {
    setSplitError(null);
    setIsSplitting(true);
    try {
      const rendered = await onRenderCurrentDawBuffer();
      if (!rendered) {
        throw new Error('Could not render active DAW sequence.');
      }
      const separated = await runSplitOnBuffer(rendered.buffer, `${rendered.title} (DAW Mix)`);
      await startPlaybackFrom(0, separated);
    } catch (err) {
      setSplitError(err instanceof Error ? err.message : 'Unable to split DAW mix.');
    } finally {
      setIsSplitting(false);
    }
  };

  const applyQuickListeningMode = (mode: 'full' | 'karaoke' | 'acapella' | 'rhythm') => {
    setStemSolo({ vocals: false, instrumental: false, drums: false, bass: false });
    if (mode === 'full') {
      setStemMuted({ vocals: false, instrumental: false, drums: true, bass: true });
    } else if (mode === 'karaoke') {
      // Vocal Remover: Mute center vocals, play stereo instrumental beat!
      setStemMuted({ vocals: true, instrumental: false, drums: false, bass: false });
    } else if (mode === 'acapella') {
      setStemMuted({ vocals: false, instrumental: true, drums: true, bass: true });
    } else if (mode === 'rhythm') {
      setStemMuted({ vocals: true, instrumental: true, drums: false, bass: false });
    }
  };

  return (
    <div className="space-y-4">
      {/* Header + Upload + Quick Split Launchers */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-950 via-purple-950/70 to-slate-900 text-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Scissors className="w-4 h-4 text-purple-300" />
              <h3 className="text-sm font-bold">
                AI 4-Stem Splitter &amp; Beat / Vocal Remover
              </h3>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Separate any song (.mp3, .wav, .m4a, .ogg) into Vocals, Beat-Only Instrumental (Karaoke), Drums, and Bass stems in seconds with individual WAV downloads.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-md bg-purple-500/20 border border-purple-400/30 text-[11px] font-bold text-purple-200">
            Zero-Wait DSP Engine
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.webm"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFileUpload(f);
              e.target.value = '';
            }}
            className="hidden"
          />
          <button
            type="button"
            disabled={isSplitting}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-purple-500 hover:bg-purple-600 text-white text-xs font-bold disabled:opacity-60"
          >
            {isSplitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>Upload Song (MP3 / WAV / M4A)</span>
          </button>

          <button
            type="button"
            disabled={isSplitting}
            onClick={() =>
              void handleLoadDemoSong('badshah', 'Badshah - DJ Wale Babu Groove (Stem Demo)')
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold disabled:opacity-60"
          >
            <Disc3 className="w-3.5 h-3.5" />
            <span>Demo: DJ Wale Babu (Badshah Groove)</span>
          </button>

          <button
            type="button"
            disabled={isSplitting}
            onClick={() => void handleSplitActiveDaw()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Split Active Beat DAW</span>
          </button>
        </div>

        {splitError && (
          <p className="text-xs text-rose-300 bg-rose-950/50 border border-rose-800 rounded-lg px-3 py-2">
            {splitError}
          </p>
        )}
      </div>

      {/* Stem Playback & Controls */}
      {!stems ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-6 text-center space-y-2">
          <Music className="w-7 h-7 mx-auto text-purple-500" />
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            Ready to Separate Beats, Drums &amp; Vocals
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Upload any song from your phone or laptop above, or click &quot;Demo: DJ Wale Babu (Badshah Groove)&quot; to instantly audition Vocals-Only, Karaoke Beat-Only, Drums, and Bass stems.
          </p>
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4">
          {/* Top Transport + 1-Click Isolation Modes */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  isPlaying
                    ? (() => {
                        if (audioCtxRef.current) {
                          const elapsed =
                            playStartOffsetRef.current +
                            (audioCtxRef.current.currentTime - playStartWallRef.current);
                          setPositionSec(elapsed);
                          playStartOffsetRef.current = elapsed;
                        }
                        stopStemPlayback(false);
                      })()
                    : void startPlaybackFrom(positionSec)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Pause Stems' : 'Play Stems'}</span>
              </button>

              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-[240px]">
                  {stems.title}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-500">
                  {formatClock(positionSec)} / {formatClock(stems.durationSeconds)}
                </p>
              </div>
            </div>

            {/* 1-Click Stem Presets */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => applyQuickListeningMode('full')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-900"
              >
                Full Song
              </button>
              <button
                type="button"
                onClick={() => applyQuickListeningMode('karaoke')}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Beat Only (Remove Vocals)
              </button>
              <button
                type="button"
                onClick={() => applyQuickListeningMode('acapella')}
                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center gap-1"
              >
                <Mic className="w-3 h-3" />
                <span>Vocals Only</span>
              </button>
              <button
                type="button"
                onClick={() => applyQuickListeningMode('rhythm')}
                className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white"
              >
                Drums + Bass
              </button>
            </div>
          </div>

          {/* Synchronized Scrubber */}
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-mono tabular-nums text-slate-500 w-10">
              {formatClock(positionSec)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, stems.durationSeconds)}
              step={0.1}
              value={Math.min(positionSec, stems.durationSeconds)}
              onChange={(e) => {
                const next = Number(e.target.value);
                setPositionSec(next);
                playStartOffsetRef.current = next;
                if (isPlaying) {
                  void startPlaybackFrom(next);
                }
              }}
              className="flex-1 accent-purple-600"
            />
            <span className="text-[11px] font-mono tabular-nums text-slate-500 w-10 text-right">
              {formatClock(stems.durationSeconds)}
            </span>
          </div>

          {/* 4 Individual Stem Mixer Strips + WAV Download */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {STEM_METADATA.map((meta) => {
              const muted = stemMuted[meta.id];
              const solo = stemSolo[meta.id];
              const gain = stemGain[meta.id];
              const anySolo = (Object.values(stemSolo) as boolean[]).some(Boolean);
              const isAudible = anySolo ? solo : !muted;
              const slug = stems.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'track';

              return (
                <div
                  key={meta.id}
                  className={`rounded-xl border p-3.5 space-y-2.5 transition-opacity ${
                    isAudible
                      ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900'
                      : 'border-slate-200/70 dark:border-slate-800/60 bg-slate-50/40 dark:bg-slate-900/40 opacity-65'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${meta.accentBar}`} />
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {meta.label}
                        </h4>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">{meta.subtitle}</p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setStemMuted((m) => ({ ...m, [meta.id]: !m[meta.id] }))
                        }
                        className={`w-6 h-6 rounded text-[11px] font-bold ${
                          muted
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                        title="Mute stem"
                      >
                        M
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setStemSolo((s) => ({ ...s, [meta.id]: !s[meta.id] }))
                        }
                        className={`w-6 h-6 rounded text-[11px] font-bold ${
                          solo
                            ? 'bg-amber-500 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                        title="Solo stem"
                      >
                        S
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {isAudible ? (
                      <Volume2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    )}
                    <input
                      type="range"
                      min={0}
                      max={1.4}
                      step={0.02}
                      value={gain}
                      onChange={(e) =>
                        setStemGain((g) => ({ ...g, [meta.id]: Number(e.target.value) }))
                      }
                      className="flex-1 accent-purple-600"
                    />
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 w-10 text-right">
                      {Math.round(gain * 100)}%
                    </span>
                    <a
                      href={stems.wavUrls[meta.id]}
                      download={`${slug}-${meta.id}.wav`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold ${meta.badgeClass}`}
                    >
                      <Download className="w-3 h-3" />
                      <span>WAV</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
