import React, { useRef, useState } from 'react';
import {
  Download,
  Mic,
  Music,
  Plus,
  Square,
  Trash2,
  Upload,
  Volume2,
  Waves,
} from 'lucide-react';
import type { StudioProjectDocument, StudioTimelineClip } from '../../../shared/studioProject';
import { renderAudioMixToWavBlob } from '../../lib/studio/renderEngine';

interface StudioAudioStudioProps {
  project: StudioProjectDocument;
  onChangeProject: (updater: (prev: StudioProjectDocument) => StudioProjectDocument) => void;
  onNotify: (msg: string) => void;
}

function encodeMonoBufferToWavBlob(buffer: AudioBuffer): Blob {
  const sampleRate = buffer.sampleRate;
  const len = buffer.length;
  const dataSize = len * 2;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);
  const writeStr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  const ch = buffer.getChannelData(0);
  let off = 44;
  for (let i = 0; i < len; i++) {
    const s = Math.max(-1, Math.min(1, ch[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    off += 2;
  }
  return new Blob([ab], { type: 'audio/wav' });
}

export function StudioAudioStudio({
  project,
  onChangeProject,
  onNotify,
}: StudioAudioStudioProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [exportingWav, setExportingWav] = useState(false);
  const [playingClipId, setPlayingClipId] = useState<string | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const audioClips = project.clips.filter((c) => c.kind === 'audio');

  const handleUploadAudio = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const probe = new Audio(url);
    probe.onloadedmetadata = () => {
      const dur = Number.isFinite(probe.duration) && probe.duration > 0 ? Math.min(180, probe.duration) : 6;
      const clip: StudioTimelineClip = {
        id: `clip_aud_${Date.now().toString(36)}`,
        trackId: 'trk_a1',
        kind: 'audio',
        name: file.name.slice(0, 42),
        src: url,
        startTimeSec: 0,
        durationSec: Number(dur.toFixed(2)),
        trimInSec: 0,
        trimOutSec: Number(dur.toFixed(2)),
        speed: 1,
        reversed: false,
        opacity: 1,
        volume: 1,
        muted: false,
        x: 0,
        y: 0,
        scale: 1,
        rotation: 0,
      };
      onChangeProject((prev) => ({
        ...prev,
        durationSec: Math.max(prev.durationSec, Math.ceil(dur)),
        clips: [...prev.clips, clip],
      }));
      onNotify(`Imported audio "${file.name}" onto Track A1.`);
    };
  };

  const handleToggleMic = async () => {
    if (isRecording && recRef.current) {
      recRef.current.stop();
      setIsRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const rec = new MediaRecorder(stream);
      recRef.current = rec;
      const startPerf = performance.now();
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        const dur = Math.max(1, Number(((performance.now() - startPerf) / 1000).toFixed(2)));
        const clip: StudioTimelineClip = {
          id: `clip_mic_${Date.now().toString(36)}`,
          trackId: 'trk_a1',
          kind: 'audio',
          name: `Studio Mic Take (${dur}s)`,
          src: url,
          startTimeSec: 0,
          durationSec: dur,
          trimInSec: 0,
          trimOutSec: dur,
          speed: 1,
          reversed: false,
          opacity: 1,
          volume: 1.2,
          muted: false,
          x: 0,
          y: 0,
          scale: 1,
          rotation: 0,
        };
        onChangeProject((prev) => ({ ...prev, clips: [...prev.clips, clip] }));
        onNotify(`Saved ${dur}s voiceover take to Audio Track A1.`);
      };
      rec.start();
      setIsRecording(true);
    } catch {
      onNotify('Microphone access unavailable or denied.');
    }
  };

  const handleSynthesizeSfx = async (kind: 'whoosh' | 'bass_drop' | 'ambient_pad') => {
    const sampleRate = 48000;
    const durSec = kind === 'ambient_pad' ? 4.0 : 1.5;
    const offline = new OfflineAudioContext(1, Math.round(sampleRate * durSec), sampleRate);

    if (kind === 'whoosh') {
      const noiseBuf = offline.createBuffer(1, sampleRate * durSec, sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = offline.createBufferSource();
      src.buffer = noiseBuf;
      const filter = offline.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 2.4;
      filter.frequency.setValueAtTime(160, 0);
      filter.frequency.exponentialRampToValueAtTime(3200, durSec * 0.55);
      filter.frequency.exponentialRampToValueAtTime(220, durSec);
      const gain = offline.createGain();
      gain.gain.setValueAtTime(0.01, 0);
      gain.gain.linearRampToValueAtTime(0.55, durSec * 0.48);
      gain.gain.exponentialRampToValueAtTime(0.001, durSec);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(offline.destination);
      src.start(0);
    } else if (kind === 'bass_drop') {
      const osc = offline.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(135, 0);
      osc.frequency.exponentialRampToValueAtTime(36, durSec);
      const gain = offline.createGain();
      gain.gain.setValueAtTime(0.8, 0);
      gain.gain.exponentialRampToValueAtTime(0.001, durSec);
      osc.connect(gain);
      gain.connect(offline.destination);
      osc.start(0);
    } else {
      [220, 277.18, 329.63].forEach((freq) => {
        const osc = offline.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        const gain = offline.createGain();
        gain.gain.setValueAtTime(0.01, 0);
        gain.gain.linearRampToValueAtTime(0.16, 0.8);
        gain.gain.linearRampToValueAtTime(0.001, durSec);
        osc.connect(gain);
        gain.connect(offline.destination);
        osc.start(0);
      });
    }

    const rendered = await offline.startRendering();
    const blob = encodeMonoBufferToWavBlob(rendered);
    const url = URL.createObjectURL(blob);
    const labelMap = {
      whoosh: 'Transition Whoosh SFX',
      bass_drop: 'Cinema Sub Bass Drop',
      ambient_pad: 'Ambient Chord Pad',
    };
    const clip: StudioTimelineClip = {
      id: `clip_sfx_${Date.now().toString(36)}`,
      trackId: 'trk_a1',
      kind: 'audio',
      name: labelMap[kind],
      src: url,
      startTimeSec: 0,
      durationSec: durSec,
      trimInSec: 0,
      trimOutSec: durSec,
      speed: 1,
      reversed: false,
      opacity: 1,
      volume: 0.9,
      muted: false,
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
    };
    onChangeProject((prev) => ({ ...prev, clips: [...prev.clips, clip] }));
    onNotify(`Synthesized "${labelMap[kind]}" WAV onto Track A1.`);
  };

  const handleExportMasterWav = async () => {
    setExportingWav(true);
    try {
      const wavBlob = await renderAudioMixToWavBlob(project);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.name.replace(/[^a-z0-9_-]+/gi, '_')}_master.wav`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Exported 48 kHz stereo WAV master mix.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'WAV export failed.');
    } finally {
      setExportingWav(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-[#090d16] text-slate-100 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Waves className="w-5 h-5 text-emerald-400" />
            <span>M2M Audio Studio &amp; Mastering Console</span>
          </h2>
          <p className="text-xs text-slate-400">
            Multitrack Gain, Pan, 3-Band EQ, Noise Gate, Mic Voiceover Booth &amp; 48 kHz WAV Export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => audioInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 text-xs font-semibold text-white"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Music / Audio</span>
          </button>
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => void handleUploadAudio(e.target.files)}
          />

          <button
            type="button"
            onClick={() => void handleToggleMic()}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold ${
              isRecording
                ? 'border-red-500 bg-red-950/70 text-red-300 animate-pulse'
                : 'border-slate-700 bg-slate-900 hover:border-rose-500 text-slate-200'
            }`}
          >
            {isRecording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-rose-400" />}
            <span>{isRecording ? 'Stop Mic Recording' : 'Record Voiceover'}</span>
          </button>

          <button
            type="button"
            disabled={exportingWav}
            onClick={() => void handleExportMasterWav()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingWav ? 'Rendering WAV...' : 'Export 48kHz WAV'}</span>
          </button>
        </div>
      </div>

      {/* Synth / Foley SFX Rack */}
      <div className="p-4 rounded-xl border border-slate-800 bg-slate-950 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-slate-200">Built-in WebAudio SFX &amp; Synth Generator</p>
          <p className="text-[11px] text-slate-400">
            Generate royalty-free studio sound effects directly onto Audio Track A1.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['whoosh', 'Whoosh Transition'],
              ['bass_drop', 'Sub Bass Drop'],
              ['ambient_pad', 'Ambient Pad'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => void handleSynthesizeSfx(id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:border-emerald-500 text-xs font-medium text-slate-200"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-400" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Multitrack Channel Strips */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {project.tracks.map((track) => (
          <div
            key={track.id}
            className="p-4 rounded-xl border border-slate-800 bg-slate-950 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white truncate">{track.name}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onChangeProject((p) => ({
                      ...p,
                      tracks: p.tracks.map((t) =>
                        t.id === track.id ? { ...t, muted: !t.muted } : t
                      ),
                    }))
                  }
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    track.muted ? 'bg-red-900 text-red-200' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  M
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeProject((p) => ({
                      ...p,
                      tracks: p.tracks.map((t) =>
                        t.id === track.id ? { ...t, solo: !t.solo } : t
                      ),
                    }))
                  }
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    track.solo ? 'bg-amber-700 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  S
                </button>
              </div>
            </div>

            <label className="block space-y-1 text-[11px]">
              <div className="flex justify-between text-slate-400">
                <span>Gain</span>
                <span className="font-mono tabular-nums text-emerald-400">
                  {Math.round(track.gain * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                value={Math.round(track.gain * 100)}
                onChange={(e) =>
                  onChangeProject((p) => ({
                    ...p,
                    tracks: p.tracks.map((t) =>
                      t.id === track.id ? { ...t, gain: Number(e.target.value) / 100 } : t
                    ),
                  }))
                }
                className="w-full accent-emerald-500"
              />
            </label>

            <label className="block space-y-1 text-[11px]">
              <div className="flex justify-between text-slate-400">
                <span>Pan (L / R)</span>
                <span className="font-mono tabular-nums text-sky-400">
                  {track.pan === 0 ? 'Center' : track.pan < 0 ? `L ${Math.abs(Math.round(track.pan * 100))}` : `R ${Math.round(track.pan * 100)}`}
                </span>
              </div>
              <input
                type="range"
                min={-100}
                max={100}
                value={Math.round(track.pan * 100)}
                onChange={(e) =>
                  onChangeProject((p) => ({
                    ...p,
                    tracks: p.tracks.map((t) =>
                      t.id === track.id ? { ...t, pan: Number(e.target.value) / 100 } : t
                    ),
                  }))
                }
                className="w-full accent-sky-500"
              />
            </label>

            <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-800 text-[10px] text-center">
              {(
                [
                  ['eqLowDb', 'Low'],
                  ['eqMidDb', 'Mid'],
                  ['eqHighDb', 'High'],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="space-y-1">
                  <span className="text-slate-400 block">{label} EQ</span>
                  <input
                    type="number"
                    min={-12}
                    max={12}
                    value={track[field]}
                    onChange={(e) =>
                      onChangeProject((p) => ({
                        ...p,
                        tracks: p.tracks.map((t) =>
                          t.id === track.id
                            ? { ...t, [field]: Math.max(-12, Math.min(12, Number(e.target.value) || 0)) }
                            : t
                        ),
                      }))
                    }
                    className="w-full px-1 py-1 rounded bg-slate-900 border border-slate-800 text-center font-mono tabular-nums"
                  />
                </label>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                onChangeProject((p) => ({
                  ...p,
                  tracks: p.tracks.map((t) =>
                    t.id === track.id
                      ? { ...t, noiseGateEnabled: !t.noiseGateEnabled }
                      : t
                  ),
                }))
              }
              className={`w-full py-1 rounded border text-[11px] font-medium ${
                track.noiseGateEnabled
                  ? 'border-emerald-600 bg-emerald-950/40 text-emerald-300'
                  : 'border-slate-800 text-slate-400'
              }`}
            >
              Noise Gate: {track.noiseGateEnabled ? 'Active' : 'Off'}
            </button>
          </div>
        ))}
      </div>

      {/* Audio Clips List */}
      <div className="p-4 rounded-xl border border-slate-800 bg-slate-950 space-y-2.5">
        <h3 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
          <Music className="w-4 h-4 text-sky-400" />
          <span>Audio Clips ({audioClips.length})</span>
        </h3>
        {audioClips.length === 0 ? (
          <p className="text-xs text-slate-500">
            No audio clips added yet. Import an MP3/WAV, record from your microphone, or synthesize an SFX above.
          </p>
        ) : (
          <div className="space-y-2">
            {audioClips.map((clip) => (
              <div
                key={clip.id}
                className="px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (!clip.src) return;
                      if (playingClipId === clip.id && previewAudioRef.current) {
                        previewAudioRef.current.pause();
                        setPlayingClipId(null);
                        return;
                      }
                      previewAudioRef.current?.pause();
                      const a = new Audio(clip.src);
                      previewAudioRef.current = a;
                      a.onended = () => setPlayingClipId(null);
                      void a.play();
                      setPlayingClipId(clip.id);
                    }}
                    className="w-7 h-7 rounded bg-emerald-700 hover:bg-emerald-600 text-white flex items-center justify-center shrink-0"
                  >
                    {playingClipId === clip.id ? (
                      <Square className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">{clip.name}</p>
                    <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                      Start {clip.startTimeSec}s · Duration {clip.durationSec}s
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChangeProject((p) => ({
                      ...p,
                      clips: p.clips.filter((c) => c.id !== clip.id),
                    }))
                  }
                  className="p-1.5 rounded bg-slate-800 hover:bg-red-900/60 text-red-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
