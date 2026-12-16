import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Captions,
  Film,
  ImagePlus,
  KeyRound,
  Languages,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  Plus,
  Scissors,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  STUDIO_EFFECTS_CATALOG,
  type ClipTransitionKind,
  type StudioProjectDocument,
  type StudioTimelineClip,
  type StudioWorkspaceId,
} from '../../../shared/studioProject';
import { buildRealtimeCssFilter } from '../../lib/studio/colorPipeline';
import { saveLocalStudioAsset } from '../../lib/studio/localStore';

interface StudioVideoEditorProps {
  project: StudioProjectDocument;
  onChangeProject: (updater: (prev: StudioProjectDocument) => StudioProjectDocument) => void;
  onJumpToWorkspace: (ws: StudioWorkspaceId) => void;
  getAuthToken: () => Promise<string | null>;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onNotify: (msg: string) => void;
}

const TRANSITIONS: Array<{ id: ClipTransitionKind; label: string }> = [
  { id: 'none', label: 'Cut (None)' },
  { id: 'cross_dissolve', label: 'Cross Dissolve' },
  { id: 'slide_left', label: 'Slide Left' },
  { id: 'zoom_push', label: 'Zoom Push' },
  { id: 'wipe', label: 'Wipe' },
  { id: 'glitch_cut', label: 'Glitch Cut' },
  { id: 'flash', label: 'White Flash' },
];

export function StudioVideoEditor({
  project,
  onChangeProject,
  onJumpToWorkspace,
  getAuthToken,
  onOpenAuth,
  onNotify,
}: StudioVideoEditorProps) {
  const [playheadSec, setPlayheadSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(project.clips[0]?.id || null);
  const [isRecordingVo, setIsRecordingVo] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [subtitleLang, setSubtitleLang] = useState('Hindi');

  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  const selectedClip = useMemo(
    () => project.clips.find((c) => c.id === selectedClipId) || null,
    [project.clips, selectedClipId]
  );

  // Playback RAF timer + Audio sync
  useEffect(() => {
    if (!isPlaying) {
      previewVideoRef.current?.pause();
      audioElsRef.current.forEach((a) => a.pause());
      return;
    }

    let last = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setPlayheadSec((prev) => {
        const next = prev + dt;
        if (next >= project.durationSec) {
          setIsPlaying(false);
          return 0;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, project.durationSec]);

  // Active clips at current playhead
  const activeVideoClip = useMemo(() => {
    return (
      project.clips.find(
        (c) =>
          (c.kind === 'video' || c.kind === 'image') &&
          playheadSec >= c.startTimeSec &&
          playheadSec <= c.startTimeSec + c.durationSec
      ) || null
    );
  }, [project.clips, playheadSec]);

  const activePipClips = useMemo(() => {
    return project.clips.filter(
      (c) =>
        c.id !== activeVideoClip?.id &&
        (c.kind === 'video' || c.kind === 'image') &&
        playheadSec >= c.startTimeSec &&
        playheadSec <= c.startTimeSec + c.durationSec
    );
  }, [project.clips, playheadSec, activeVideoClip]);

  const activeSubtitleClips = useMemo(() => {
    return project.clips.filter(
      (c) =>
        (c.kind === 'subtitle' || c.kind === 'text') &&
        playheadSec >= c.startTimeSec &&
        playheadSec <= c.startTimeSec + c.durationSec
    );
  }, [project.clips, playheadSec]);

  // Sync HTMLVideoElement playback speed & time
  useEffect(() => {
    const vid = previewVideoRef.current;
    if (!vid || !activeVideoClip || activeVideoClip.kind !== 'video') return;
    vid.playbackRate = Math.max(0.25, Math.min(4, activeVideoClip.speed || 1));
    vid.muted = Boolean(activeVideoClip.muted);
    const localTime = Math.max(
      0,
      (playheadSec - activeVideoClip.startTimeSec) * (activeVideoClip.speed || 1) +
        (activeVideoClip.trimInSec || 0)
    );
    if (Math.abs(vid.currentTime - localTime) > 0.35) {
      try {
        vid.currentTime = localTime;
      } catch {
        // Ignore seek while loading
      }
    }
    if (isPlaying && vid.paused) {
      void vid.play().catch(() => undefined);
    }
  }, [activeVideoClip, playheadSec, isPlaying]);

  // Sync Audio track playback during timeline play
  useEffect(() => {
    const audioClips = project.clips.filter((c) => c.kind === 'audio' && c.src && !c.muted);
    for (const clip of audioClips) {
      let el = audioElsRef.current.get(clip.id);
      if (!el && clip.src) {
        el = new Audio(clip.src);
        audioElsRef.current.set(clip.id, el);
      }
      if (!el) continue;
      const track = project.tracks.find((t) => t.id === clip.trackId);
      const inRange =
        isPlaying &&
        !track?.muted &&
        playheadSec >= clip.startTimeSec &&
        playheadSec <= clip.startTimeSec + clip.durationSec;

      if (inRange) {
        el.volume = Math.max(0, Math.min(1, (clip.volume ?? 1) * (track?.gain ?? 1)));
        el.playbackRate = Math.max(0.25, Math.min(4, clip.speed || 1));
        const target = (playheadSec - clip.startTimeSec) + (clip.trimInSec || 0);
        if (Math.abs(el.currentTime - target) > 0.45) {
          el.currentTime = Math.max(0, target);
        }
        if (el.paused) {
          void el.play().catch(() => undefined);
        }
      } else if (!el.paused) {
        el.pause();
      }
    }
  }, [isPlaying, playheadSec, project.clips, project.tracks]);

  const previewFilter = useMemo(
    () =>
      buildRealtimeCssFilter(
        project.photoAdjustments,
        project.colorGrading,
        activeVideoClip?.effectId || project.photoAdjustments.lutPresetId,
        activeVideoClip?.effectIntensity ?? project.photoAdjustments.lutIntensity
      ),
    [project.photoAdjustments, project.colorGrading, activeVideoClip]
  );

  const handleImportMedia = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;

    const isVideo = file.type.startsWith('video/');
    const isAudio = file.type.startsWith('audio/');
    const kind: StudioTimelineClip['kind'] = isVideo ? 'video' : isAudio ? 'audio' : 'image';
    const trackId = isVideo ? 'trk_v1' : isAudio ? 'trk_a1' : 'trk_o1';
    const objectUrl = URL.createObjectURL(file);

    // Save small assets persistently in IndexedDB
    if (file.size <= 14_000_000) {
      const reader = new FileReader();
      reader.onload = async () => {
        if (typeof reader.result === 'string') {
          await saveLocalStudioAsset({
            id: `ast_${Date.now().toString(36)}`,
            name: file.name,
            mimeType: file.type || 'application/octet-stream',
            kind: isVideo ? 'video' : isAudio ? 'audio' : 'image',
            sizeBytes: file.size,
            dataUrl: reader.result,
            createdAtIso: new Date().toISOString(),
          });
        }
      };
      reader.readAsDataURL(file);
    }

    let detectedDuration = 5;
    if (isVideo || isAudio) {
      detectedDuration = await new Promise<number>((resolve) => {
        const probe = document.createElement(isVideo ? 'video' : 'audio');
        probe.preload = 'metadata';
        probe.onloadedmetadata = () => {
          resolve(Number.isFinite(probe.duration) && probe.duration > 0.5 ? Math.min(180, probe.duration) : 6);
        };
        probe.onerror = () => resolve(6);
        probe.src = objectUrl;
      });
    }

    const newClip: StudioTimelineClip = {
      id: `clip_${Date.now().toString(36)}`,
      trackId,
      kind,
      name: file.name.slice(0, 42),
      src: objectUrl,
      startTimeSec: Number(playheadSec.toFixed(2)),
      durationSec: Number(detectedDuration.toFixed(2)),
      trimInSec: 0,
      trimOutSec: Number(detectedDuration.toFixed(2)),
      speed: 1,
      reversed: false,
      opacity: 1,
      volume: 1,
      muted: false,
      x: Math.round(project.canvasWidth / 2),
      y: Math.round(project.canvasHeight / 2),
      scale: trackId === 'trk_o1' ? 0.5 : 1,
      rotation: 0,
      transitionIn: 'cross_dissolve',
      transitionOut: 'none',
      transitionDurationSec: 0.4,
    };

    onChangeProject((prev) => ({
      ...prev,
      durationSec: Math.max(prev.durationSec, Math.ceil(newClip.startTimeSec + newClip.durationSec + 1)),
      clips: [...prev.clips, newClip],
    }));
    setSelectedClipId(newClip.id);
    onNotify(`Added "${file.name}" to timeline (${trackId}).`);
  };

  const handleToggleVoiceoverRecord = async () => {
    if (isRecordingVo && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecordingVo(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunksRef.current = [];
      const rec = new MediaRecorder(stream);
      recorderRef.current = rec;
      const startAt = playheadSec;
      const startedPerf = performance.now();

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        const dur = Math.max(1, Number(((performance.now() - startedPerf) / 1000).toFixed(2)));
        const voClip: StudioTimelineClip = {
          id: `clip_vo_${Date.now().toString(36)}`,
          trackId: 'trk_a1',
          kind: 'audio',
          name: `Voiceover @ ${startAt.toFixed(1)}s`,
          src: url,
          startTimeSec: Number(startAt.toFixed(2)),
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
        onChangeProject((prev) => ({
          ...prev,
          durationSec: Math.max(prev.durationSec, Math.ceil(startAt + dur + 1)),
          clips: [...prev.clips, voClip],
        }));
        setSelectedClipId(voClip.id);
        onNotify(`Recorded ${dur}s voiceover directly onto Audio Track A1.`);
      };
      rec.start();
      setIsRecordingVo(true);
    } catch {
      onNotify('Microphone permission denied or unavailable.');
    }
  };

  const handleSplitSelectedClip = () => {
    if (!selectedClip) return;
    if (
      playheadSec <= selectedClip.startTimeSec + 0.15 ||
      playheadSec >= selectedClip.startTimeSec + selectedClip.durationSec - 0.15
    ) {
      onNotify('Move the playhead inside the selected clip to split it.');
      return;
    }
    const splitOffset = playheadSec - selectedClip.startTimeSec;
    const leftClip: StudioTimelineClip = {
      ...selectedClip,
      durationSec: Number(splitOffset.toFixed(2)),
      trimOutSec: Number((selectedClip.trimInSec + splitOffset).toFixed(2)),
    };
    const rightClip: StudioTimelineClip = {
      ...selectedClip,
      id: `clip_sp_${Date.now().toString(36)}`,
      name: `${selectedClip.name} (Part 2)`,
      startTimeSec: Number(playheadSec.toFixed(2)),
      durationSec: Number((selectedClip.durationSec - splitOffset).toFixed(2)),
      trimInSec: Number((selectedClip.trimInSec + splitOffset).toFixed(2)),
    };
    onChangeProject((prev) => ({
      ...prev,
      clips: prev.clips.flatMap((c) => (c.id === selectedClip.id ? [leftClip, rightClip] : [c])),
    }));
    setSelectedClipId(rightClip.id);
    onNotify('Split clip at playhead.');
  };

  const handleAiSubtitleOrTranslate = async (mode: 'subtitles' | 'translate_subtitles') => {
    const token = await getAuthToken();
    if (!token) {
      onOpenAuth('login');
      return;
    }
    setAiBusy(true);
    try {
      const existingSubs = project.clips
        .filter((c) => c.kind === 'subtitle' || c.kind === 'text')
        .map((c) => `[${c.startTimeSec.toFixed(1)}s] ${c.text || ''}`)
        .join('\n');

      const resp = await fetch('/api/studio/ai-assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: mode,
          prompt:
            mode === 'translate_subtitles'
              ? existingSubs || `Translate intro captions for "${project.name}"`
              : `Generate 4 crisp timed video captions for project "${project.name}" (${project.durationSec}s)`,
          targetLanguage: subtitleLang,
        }),
      });
      const json = (await resp.json()) as { text?: string; error?: string };
      if (!resp.ok) throw new Error(json.error || 'AI subtitle generation failed.');
      const lines = (json.text || '')
        .split('\n')
        .map((l) => l.replace(/^[-*\d.]+\s*/, '').trim())
        .filter((l) => l.length > 3)
        .slice(0, 6);

      if (mode === 'translate_subtitles') {
        const subClips = project.clips.filter((c) => c.kind === 'subtitle' || c.kind === 'text');
        onChangeProject((prev) => ({
          ...prev,
          clips: prev.clips.map((c) => {
            const idx = subClips.findIndex((sc) => sc.id === c.id);
            if (idx === -1) return c;
            return {
              ...c,
              subtitleTranslatedText: lines[idx] || lines[0] || c.text,
            };
          }),
        }));
        onNotify(`Translated subtitles into ${subtitleLang}.`);
      } else {
        const newSubs: StudioTimelineClip[] = lines.map((line, i) => ({
          id: `clip_sub_${Date.now().toString(36)}_${i}`,
          trackId: 'trk_t1',
          kind: 'subtitle',
          name: `Auto Subtitle #${i + 1}`,
          startTimeSec: Number((i * 3.2).toFixed(2)),
          durationSec: 3.0,
          trimInSec: 0,
          trimOutSec: 3.0,
          speed: 1,
          reversed: false,
          opacity: 1,
          volume: 1,
          muted: false,
          x: Math.round(project.canvasWidth / 2),
          y: Math.round(project.canvasHeight * 0.85),
          scale: 1,
          rotation: 0,
          text: line.replace(/\[[^\]]+\]/g, '').trim(),
          textColor: '#ffffff',
          textBgColor: 'rgba(15,23,42,0.82)',
          textAnimation: 'pop_in',
        }));
        if (newSubs.length > 0) {
          onChangeProject((prev) => ({ ...prev, clips: [...prev.clips, ...newSubs] }));
          onNotify(`Added ${newSubs.length} AI subtitle cues to track T1.`);
        }
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Subtitle AI error.');
    } finally {
      setAiBusy(false);
    }
  };

  const updateSelectedClip = (patch: Partial<StudioTimelineClip>) => {
    if (!selectedClipId) return;
    onChangeProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => (c.id === selectedClipId ? { ...c, ...patch } : c)),
    }));
  };

  const timelinePxPerSec = 42;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#090d16] text-slate-100 overflow-hidden">
      {/* Top NLE Action Bar */}
      <div className="px-3 py-2 border-b border-slate-800 bg-slate-950 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => mediaInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-700 hover:bg-blue-600 text-xs font-semibold text-white"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Import Video / Image / Audio</span>
          </button>
          <input
            ref={mediaInputRef}
            type="file"
            accept="video/*,image/*,audio/*"
            className="hidden"
            onChange={(e) => void handleImportMedia(e.target.files)}
          />

          <button
            type="button"
            onClick={() => {
              const txtClip: StudioTimelineClip = {
                id: `clip_txt_${Date.now().toString(36)}`,
                trackId: 'trk_t1',
                kind: 'subtitle',
                name: 'Title Overlay',
                startTimeSec: Number(playheadSec.toFixed(2)),
                durationSec: 4,
                trimInSec: 0,
                trimOutSec: 4,
                speed: 1,
                reversed: false,
                opacity: 1,
                volume: 1,
                muted: false,
                x: Math.round(project.canvasWidth / 2),
                y: Math.round(project.canvasHeight * 0.84),
                scale: 1,
                rotation: 0,
                text: 'Kinetic Motion Title',
                textColor: '#ffffff',
                textBgColor: 'rgba(15,23,42,0.78)',
                textAnimation: 'pop_in',
              };
              onChangeProject((prev) => ({ ...prev, clips: [...prev.clips, txtClip] }));
              setSelectedClipId(txtClip.id);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 hover:border-sky-500 text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Title / Subtitle</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleVoiceoverRecord()}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-xs font-semibold ${
              isRecordingVo
                ? 'border-red-500 bg-red-950/70 text-red-300 animate-pulse'
                : 'border-slate-700 bg-slate-900 hover:border-rose-500 text-slate-200'
            }`}
          >
            {isRecordingVo ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-rose-400" />}
            <span>{isRecordingVo ? 'Stop Voiceover' : 'Record Voiceover'}</span>
          </button>

          <button
            type="button"
            disabled={aiBusy}
            onClick={() => void handleAiSubtitleOrTranslate('subtitles')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-violet-700/80 hover:bg-violet-600 text-xs font-semibold text-white disabled:opacity-50"
          >
            {aiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Captions className="w-3.5 h-3.5" />}
            <span>Auto Subtitles</span>
          </button>

          <div className="flex items-center gap-1">
            <select
              aria-label="Subtitle target language"
              value={subtitleLang}
              onChange={(e) => setSubtitleLang(e.target.value)}
              className="px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-200"
            >
              {['Hindi', 'Spanish', 'French', 'German', 'Arabic', 'Japanese', 'English'].map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => void handleAiSubtitleOrTranslate('translate_subtitles')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>Translate</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onJumpToWorkspace('render_export')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white"
        >
          <Film className="w-3.5 h-3.5" />
          <span>Render MP4 / WebM</span>
        </button>
      </div>

      {/* Upper Section: Monitor + Clip Inspector */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Program Video Monitor */}
        <div className="flex-1 min-w-0 min-h-[220px] bg-[#05080f] flex flex-col items-center justify-center p-4 overflow-hidden">
          <div
            className="relative w-full max-w-2xl aspect-video rounded-lg border border-slate-800 bg-slate-950 overflow-hidden shadow-2xl flex items-center justify-center"
            style={{ filter: previewFilter }}
          >
            {activeVideoClip?.kind === 'video' && activeVideoClip.src ? (
              <video
                ref={previewVideoRef}
                src={activeVideoClip.src}
                playsInline
                className="w-full h-full object-contain"
                style={{
                  opacity: activeVideoClip.opacity,
                  transform: `scale(${activeVideoClip.scale || 1}) rotate(${activeVideoClip.rotation || 0}deg)`,
                  borderRadius:
                    activeVideoClip.maskShape === 'circle'
                      ? '9999px'
                      : activeVideoClip.maskShape === 'rounded'
                        ? '24px'
                        : undefined,
                }}
              />
            ) : activeVideoClip?.kind === 'image' && activeVideoClip.src ? (
              <img
                src={activeVideoClip.src}
                alt={activeVideoClip.name}
                className="w-full h-full object-contain"
                style={{ opacity: activeVideoClip.opacity }}
              />
            ) : (
              <div className="text-center px-6 space-y-1.5">
                <Film className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-xs font-semibold text-slate-300">{project.name}</p>
                <p className="text-[11px] text-slate-500">
                  Import Video, Image, Audio or record Voiceover to preview multitrack composition.
                </p>
              </div>
            )}

            {/* PiP / Overlay Clips */}
            {activePipClips.map((pip) =>
              pip.src ? (
                <img
                  key={pip.id}
                  src={pip.src}
                  alt={pip.name}
                  className="absolute right-4 top-4 w-1/4 aspect-video object-cover rounded-lg border border-sky-400/70 shadow-lg"
                  style={{ opacity: pip.opacity }}
                />
              ) : null
            )}

            {/* Subtitles & Kinetic Titles Overlay */}
            {activeSubtitleClips.map((sub) => (
              <div
                key={sub.id}
                className="absolute bottom-5 left-1/2 -translate-x-1/2 max-w-[86%] px-3.5 py-1.5 rounded-md text-center text-sm font-semibold shadow-lg"
                style={{
                  color: sub.textColor || '#ffffff',
                  backgroundColor: sub.textBgColor || 'rgba(15,23,42,0.82)',
                }}
              >
                {sub.subtitleTranslatedText || sub.text}
              </div>
            ))}
          </div>

          {/* Transport Scrub Bar */}
          <div className="mt-3 w-full max-w-2xl flex items-center gap-3 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="w-8 h-8 rounded bg-blue-700 hover:bg-blue-600 text-white flex items-center justify-center shrink-0"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={project.durationSec}
              step={0.05}
              value={playheadSec}
              onChange={(e) => setPlayheadSec(Number(e.target.value))}
              className="flex-1 accent-sky-500"
            />
            <span className="text-xs font-mono tabular-nums text-sky-400 shrink-0">
              {playheadSec.toFixed(1)}s / {project.durationSec.toFixed(1)}s
            </span>
          </div>
        </div>

        {/* Clip Inspector Sidebar */}
        <aside className="lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-950 p-3 overflow-y-auto space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-sky-400" />
              <span>Clip Inspector</span>
            </span>
            {selectedClip && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Split clip at playhead"
                  onClick={handleSplitSelectedClip}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-medium"
                >
                  <Scissors className="w-3 h-3" />
                  <span>Split</span>
                </button>
                <button
                  type="button"
                  title="Delete selected clip"
                  onClick={() => {
                    onChangeProject((p) => ({
                      ...p,
                      clips: p.clips.filter((c) => c.id !== selectedClip.id),
                    }));
                    setSelectedClipId(null);
                  }}
                  className="p-1 rounded bg-slate-800 hover:bg-red-900/60 text-red-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {!selectedClip ? (
            <p className="text-xs text-slate-500 py-4">
              Click any clip on the multitrack timeline below to edit trim, speed ramp, chroma key, keyframes, and transitions.
            </p>
          ) : (
            <div className="space-y-2.5 text-xs">
              <input
                type="text"
                value={selectedClip.name}
                onChange={(e) => updateSelectedClip({ name: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 font-semibold text-white"
              />

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px]">
                  <span className="text-slate-400">Start (sec)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    value={selectedClip.startTimeSec}
                    onChange={(e) =>
                      updateSelectedClip({ startTimeSec: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-800 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1 text-[11px]">
                  <span className="text-slate-400">Duration (sec)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0.2}
                    value={selectedClip.durationSec}
                    onChange={(e) =>
                      updateSelectedClip({ durationSec: Math.max(0.2, Number(e.target.value) || 0.5) })
                    }
                    className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-800 font-mono tabular-nums"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-[11px]">
                <div className="flex justify-between text-slate-300">
                  <span>Speed Ramp / Slow-Mo</span>
                  <span className="font-mono tabular-nums text-sky-400">{selectedClip.speed}x</span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={4}
                  step={0.25}
                  value={selectedClip.speed}
                  onChange={(e) => updateSelectedClip({ speed: Number(e.target.value) })}
                  className="w-full accent-sky-500"
                />
              </label>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <label className="space-y-1">
                  <span className="text-slate-400">Transition In</span>
                  <select
                    value={selectedClip.transitionIn || 'none'}
                    onChange={(e) =>
                      updateSelectedClip({ transitionIn: e.target.value as ClipTransitionKind })
                    }
                    className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-800"
                  >
                    {TRANSITIONS.map((tr) => (
                      <option key={tr.id} value={tr.id}>
                        {tr.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Mask Shape</span>
                  <select
                    value={selectedClip.maskShape || 'none'}
                    onChange={(e) =>
                      updateSelectedClip({
                        maskShape: e.target.value as StudioTimelineClip['maskShape'],
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-800"
                  >
                    <option value="none">Rectangle</option>
                    <option value="rounded">Rounded PiP</option>
                    <option value="circle">Circle Mask</option>
                    <option value="split_half">Split Screen</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1 text-[11px]">
                <span className="text-slate-400">Clip Visual Effect</span>
                <select
                  value={selectedClip.effectId || 'none'}
                  onChange={(e) => updateSelectedClip({ effectId: e.target.value })}
                  className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-800"
                >
                  {STUDIO_EFFECTS_CATALOG.map((fx) => (
                    <option key={fx.id} value={fx.id}>
                      {fx.name}
                    </option>
                  ))}
                </select>
              </label>

              {(selectedClip.kind === 'video' || selectedClip.kind === 'image') && (
                <div className="p-2 rounded bg-slate-900/70 border border-slate-800 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-emerald-400">Chroma Key (Green Screen)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedClip.chromaKeyEnabled)}
                      onChange={(e) => updateSelectedClip({ chromaKeyEnabled: e.target.checked })}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedClip.reversed)}
                        onChange={(e) => updateSelectedClip({ reversed: e.target.checked })}
                      />
                      <span>Reverse</span>
                    </label>
                    <label className="inline-flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedClip.stabilizeEnabled)}
                        onChange={(e) => updateSelectedClip({ stabilizeEnabled: e.target.checked })}
                      />
                      <span>Stabilize</span>
                    </label>
                    <label className="inline-flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedClip.denoiseEnabled)}
                        onChange={(e) => updateSelectedClip({ denoiseEnabled: e.target.checked })}
                      />
                      <span>Denoise</span>
                    </label>
                  </div>
                </div>
              )}

              {(selectedClip.kind === 'subtitle' || selectedClip.kind === 'text') && (
                <div className="space-y-1.5 pt-1 border-t border-slate-800">
                  <textarea
                    rows={2}
                    value={selectedClip.text || ''}
                    onChange={(e) => updateSelectedClip({ text: e.target.value })}
                    className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-800 text-xs"
                  />
                  {selectedClip.subtitleTranslatedText && (
                    <p className="text-[11px] text-emerald-300 bg-emerald-950/40 p-1.5 rounded">
                      Translated: {selectedClip.subtitleTranslatedText}
                    </p>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const kf = {
                    timeOffsetSec: Number(Math.max(0, playheadSec - selectedClip.startTimeSec).toFixed(2)),
                    scale: selectedClip.scale,
                    opacity: selectedClip.opacity,
                    rotation: selectedClip.rotation,
                  };
                  updateSelectedClip({ keyframes: [...(selectedClip.keyframes || []), kf] });
                  onNotify(`Added keyframe at ${kf.timeOffsetSec}s (${(selectedClip.keyframes?.length || 0) + 1} total).`);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 hover:border-amber-500 text-xs font-medium"
              >
                <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                <span>+ Add Keyframe ({selectedClip.keyframes?.length || 0})</span>
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* Bottom Multitrack Timeline */}
      <div className="h-56 shrink-0 border-t border-slate-800 bg-slate-950 flex flex-col overflow-hidden">
        <div className="px-3 py-1.5 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-slate-200">Multitrack Timeline</span>
            <span className="font-mono tabular-nums">{project.clips.length} clips · {project.fps} FPS</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onJumpToWorkspace('audio_studio')}
              className="inline-flex items-center gap-1 text-sky-400 hover:underline"
            >
              <Music className="w-3 h-3" />
              <span>Open Audio Mixer</span>
            </button>
            <button
              type="button"
              onClick={() => onJumpToWorkspace('color_grading')}
              className="inline-flex items-center gap-1 text-violet-400 hover:underline"
            >
              <Sparkles className="w-3 h-3" />
              <span>Color Grading</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto relative">
          <div style={{ minWidth: Math.max(760, project.durationSec * timelinePxPerSec + 180) }}>
            {/* Playhead indicator line */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-rose-500 z-20 pointer-events-none"
              style={{ left: 160 + playheadSec * timelinePxPerSec }}
            />

            {project.tracks.map((track) => {
              const trackClips = project.clips.filter((c) => c.trackId === track.id);
              return (
                <div key={track.id} className="flex border-b border-slate-800/80 h-11">
                  <div className="w-40 shrink-0 px-2.5 border-r border-slate-800 bg-slate-900/90 flex items-center justify-between text-[11px]">
                    <span className="truncate font-semibold text-slate-200">{track.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeProject((prev) => ({
                          ...prev,
                          tracks: prev.tracks.map((t) =>
                            t.id === track.id ? { ...t, muted: !t.muted } : t
                          ),
                        }))
                      }
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        track.muted ? 'bg-red-900/70 text-red-300' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      M
                    </button>
                  </div>

                  <div className="flex-1 relative bg-[#080c15]">
                    {trackClips.map((clip) => {
                      const active = clip.id === selectedClipId;
                      const bgClass =
                        clip.kind === 'video'
                          ? 'bg-blue-800/70 border-blue-500/80'
                          : clip.kind === 'audio'
                            ? 'bg-emerald-800/70 border-emerald-500/80'
                            : clip.kind === 'subtitle' || clip.kind === 'text'
                              ? 'bg-violet-800/70 border-violet-500/80'
                              : 'bg-amber-800/70 border-amber-500/80';
                      return (
                        <button
                          key={clip.id}
                          type="button"
                          onClick={() => setSelectedClipId(clip.id)}
                          style={{
                            left: clip.startTimeSec * timelinePxPerSec,
                            width: Math.max(44, clip.durationSec * timelinePxPerSec),
                          }}
                          className={`absolute top-1 bottom-1 rounded border px-2 text-left text-[11px] font-medium text-white truncate transition-all ${bgClass} ${
                            active ? 'ring-2 ring-white z-10' : 'opacity-90 hover:opacity-100'
                          }`}
                        >
                          {clip.text || clip.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
