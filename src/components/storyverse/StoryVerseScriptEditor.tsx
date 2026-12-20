import React, { useMemo, useState } from 'react';
import {
  Download,
  FileText,
  Globe2,
  Loader2,
  Music,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  AMBIENT_AND_SFX_LIBRARY,
  STORY_ENGINES,
  STORY_LANGUAGES,
  countScriptWords,
  estimateDurationMinutes,
  getLanguageSpec,
  type GeneratedEpisodeScript,
  type ScriptBeat,
  type ScriptScene,
  type VoiceEmotionStyle,
} from '../../../shared/storyverseCatalog';
import {
  exportScriptAsPdf,
  formatScriptAsMarkdown,
  triggerBlobDownload,
} from '../../lib/storyverseAudioEngine';

const EMOTIONS: VoiceEmotionStyle[] = [
  'neutral',
  'romantic',
  'whisper',
  'crying',
  'laughing',
  'angry',
  'suspense',
  'passionate',
  'tender',
  'cold',
  'fearful',
  'triumphant',
];

interface StoryVerseScriptEditorProps {
  script: GeneratedEpisodeScript;
  onChangeScript: (next: GeneratedEpisodeScript) => void;
  onSaveScript: (script: GeneratedEpisodeScript) => Promise<void>;
  onRegenerateScene: (sceneNumber: number, instruction: string) => Promise<void>;
  onTranslateScript: (targetLanguageCode: string) => Promise<void>;
  onOpenAudioStudio: () => void;
  busyAction?: string | null;
}

export const StoryVerseScriptEditor: React.FC<StoryVerseScriptEditorProps> = ({
  script,
  onChangeScript,
  onSaveScript,
  onRegenerateScene,
  onTranslateScript,
  onOpenAudioStudio,
  busyAction,
}) => {
  const [activeSceneNum, setActiveSceneNum] = useState<number>(
    script.scenes[0]?.sceneNumber || 1
  );
  const [sceneInstruction, setSceneInstruction] = useState('');
  const [showTranslateModal, setShowTranslateModal] = useState(false);
  const [translateTarget, setTranslateTarget] = useState(
    script.languageCode === 'hi' ? 'en' : 'hi'
  );
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const engine = STORY_ENGINES[script.versionKey];
  const langSpec = getLanguageSpec(script.languageCode);

  const activeScene = useMemo(
    () =>
      script.scenes.find((s) => s.sceneNumber === activeSceneNum) ||
      script.scenes[0],
    [script.scenes, activeSceneNum]
  );

  const updateDerivedStats = (draft: GeneratedEpisodeScript): GeneratedEpisodeScript => {
    const words = countScriptWords(draft);
    const est = estimateDurationMinutes(words, draft.languageCode, draft.narrationSpeed);
    const speakers = new Set<string>();
    draft.scenes.forEach((sc) =>
      sc.beats.forEach((b) => {
        if (b.type === 'dialogue' && b.speaker && b.speaker !== 'NARRATOR' && b.speaker !== 'SFX') {
          speakers.add(b.speaker);
        }
      })
    );
    return {
      ...draft,
      actualWordCount: words,
      estimatedDurationMin: est,
      charactersUsed: Array.from(speakers),
      updatedAt: new Date().toISOString(),
    };
  };

  const patchScene = (sceneNumber: number, updater: (scene: ScriptScene) => ScriptScene) => {
    const nextScenes = script.scenes.map((s) =>
      s.sceneNumber === sceneNumber ? updater(s) : s
    );
    onChangeScript(updateDerivedStats({ ...script, scenes: nextScenes }));
  };

  const updateBeat = (sceneNumber: number, beatId: string, patch: Partial<ScriptBeat>) => {
    patchScene(sceneNumber, (sc) => ({
      ...sc,
      beats: sc.beats.map((b) => (b.id === beatId ? { ...b, ...patch } : b)),
    }));
  };

  const addBeat = (sceneNumber: number, type: ScriptBeat['type']) => {
    const newBeat: ScriptBeat = {
      id: `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      type,
      speaker: type === 'narrator' ? 'NARRATOR' : type === 'sfx' ? 'SFX' : script.charactersUsed[0] || 'LEAD',
      emotion: type === 'narrator' ? 'suspense' : 'neutral',
      voiceDirection: type === 'narrator' ? 'warm cinematic narration' : 'natural conversational tone',
      text: '',
      pauseAfterMs: 400,
    };
    patchScene(sceneNumber, (sc) => ({ ...sc, beats: [...sc.beats, newBeat] }));
  };

  const removeBeat = (sceneNumber: number, beatId: string) => {
    patchScene(sceneNumber, (sc) => ({
      ...sc,
      beats: sc.beats.filter((b) => b.id !== beatId),
    }));
  };

  const handleExportMd = () => {
    const md = formatScriptAsMarkdown(script);
    triggerBlobDownload(
      new Blob([md], { type: 'text/markdown;charset=utf-8' }),
      `${script.title.replace(/[^\w\-]+/g, '_')}_${script.versionKey}.md`
    );
    setExportStatus('Downloaded Markdown screenplay.');
  };

  const handleExportTxt = () => {
    const txt = formatScriptAsMarkdown(script).replace(/[#*_`]/g, '');
    triggerBlobDownload(
      new Blob([txt], { type: 'text/plain;charset=utf-8' }),
      `${script.title.replace(/[^\w\-]+/g, '_')}_${script.versionKey}.txt`
    );
    setExportStatus('Downloaded plain-text screenplay.');
  };

  const handleExportJson = () => {
    triggerBlobDownload(
      new Blob([JSON.stringify(script, null, 2)], { type: 'application/json' }),
      `${script.title.replace(/[^\w\-]+/g, '_')}_${script.versionKey}.json`
    );
    setExportStatus('Downloaded JSON script package.');
  };

  const handleExportPdf = async () => {
    setExportStatus('Building PDF...');
    const pdfBlob = await exportScriptAsPdf(script);
    triggerBlobDownload(
      pdfBlob,
      `${script.title.replace(/[^\w\-]+/g, '_')}_${script.versionKey}.pdf`
    );
    setExportStatus('Downloaded formatted PDF screenplay.');
  };

  const selectedTargetLang = getLanguageSpec(translateTarget);
  const wordPercent = Math.min(
    100,
    Math.round((script.actualWordCount / Math.max(1, script.targetWordCount)) * 100)
  );

  return (
    <div className="space-y-4">
      {/* Header Control Bar */}
      <div className="rounded-2xl border border-white/10 bg-[#11182C]/90 p-4 backdrop-blur">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${engine.badgeClass}`}>
                {engine.shortLabel}
              </span>
              <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-slate-300">
                EP {script.episodeNumber}
              </span>
              <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-cyan-300">
                {langSpec.label} ({langSpec.nativeName})
              </span>
              <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-amber-300">
                {script.actualWordCount.toLocaleString()} / {script.targetWordCount.toLocaleString()} words ({wordPercent}%)
              </span>
              <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-emerald-300">
                ~{script.estimatedDurationMin} min est.
              </span>
            </div>
            <input
              type="text"
              value={script.title}
              onChange={(e) => onChangeScript(updateDerivedStats({ ...script, title: e.target.value }))}
              className="w-full bg-transparent text-xl font-bold text-white outline-none focus:text-violet-200"
              placeholder="Episode Title"
            />
            <div className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-amber-400 transition-all"
                style={{ width: `${wordPercent}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onSaveScript(script)}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-600/20 px-3 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-600/35 disabled:opacity-50"
            >
              {busyAction === 'save' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => setShowTranslateModal(true)}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <Globe2 className="h-3.5 w-3.5" />
              Translate / Localize
            </button>
            <button
              type="button"
              onClick={onOpenAudioStudio}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-900/30 hover:brightness-110"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Send to Audio Studio
            </button>
          </div>
        </div>

        {/* Export row */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Export Script:</span>
          <button type="button" onClick={handleExportTxt} className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10">
            <Download className="h-3 w-3" /> TXT
          </button>
          <button type="button" onClick={handleExportMd} className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10">
            <FileText className="h-3 w-3" /> Markdown
          </button>
          <button type="button" onClick={handleExportJson} className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10">
            <Download className="h-3 w-3" /> JSON
          </button>
          <button type="button" onClick={() => void handleExportPdf()} className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10">
            <Download className="h-3 w-3" /> PDF
          </button>
          {exportStatus && <span className="text-[11px] text-emerald-300">{exportStatus}</span>}
          {langSpec.code !== 'en' && /[^\x20-\x7E\xA0-\xFF]/.test(script.openingHook || '') && (
            <span className="ml-auto text-[11px] text-amber-300/90">
              Tip: For non-Latin scripts, use Markdown/TXT export to preserve native glyphs perfectly.
            </span>
          )}
        </div>
      </div>

      {/* Opening Hook & Cliffhanger */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-rose-500/25 bg-[#11182C]/80 p-3">
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-rose-300">
            Opening Hook
          </label>
          <textarea
            rows={2}
            value={script.openingHook}
            onChange={(e) => onChangeScript(updateDerivedStats({ ...script, openingHook: e.target.value }))}
            className="w-full resize-none rounded-lg border border-white/10 bg-[#0B1020] p-2 text-xs text-slate-100 outline-none focus:border-rose-400"
          />
        </div>
        <div className="rounded-xl border border-amber-500/25 bg-[#11182C]/80 p-3">
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-amber-300">
            Ending Cliffhanger
          </label>
          <textarea
            rows={2}
            value={script.endingCliffhanger}
            onChange={(e) => onChangeScript(updateDerivedStats({ ...script, endingCliffhanger: e.target.value }))}
            className="w-full resize-none rounded-lg border border-white/10 bg-[#0B1020] p-2 text-xs text-slate-100 outline-none focus:border-amber-400"
          />
        </div>
      </div>

      {/* Main Split: Scene List + Active Scene Editor */}
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <div className="space-y-2 rounded-2xl border border-white/10 bg-[#11182C]/85 p-3">
          <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Scenes ({script.scenes.length})
          </div>
          <div className="max-h-[540px] space-y-1.5 overflow-y-auto pr-1">
            {script.scenes.map((sc) => {
              const active = sc.sceneNumber === activeScene?.sceneNumber;
              return (
                <button
                  key={sc.sceneNumber}
                  type="button"
                  onClick={() => setActiveSceneNum(sc.sceneNumber)}
                  className={`w-full rounded-xl border p-2.5 text-left transition ${
                    active
                      ? 'border-violet-500/60 bg-violet-500/15 text-white'
                      : 'border-white/5 bg-[#0B1020]/70 text-slate-300 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-cyan-300">Scene {sc.sceneNumber}</span>
                    <span className="text-slate-500">{sc.beats.length} beats</span>
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-xs font-semibold">{sc.heading}</div>
                  <div className="mt-0.5 line-clamp-1 text-[10px] text-slate-400">
                    {sc.location} · {sc.timeOfDay}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {activeScene && (
          <div className="space-y-4 rounded-2xl border border-white/10 bg-[#11182C]/90 p-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="text-[10px] uppercase tracking-wider text-slate-400">Scene Heading</label>
                <input
                  value={activeScene.heading}
                  onChange={(e) =>
                    patchScene(activeScene.sceneNumber, (sc) => ({ ...sc, heading: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B1020] px-2.5 py-1.5 text-sm font-semibold text-white outline-none focus:border-violet-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] uppercase tracking-wider text-slate-400">Location</label>
                  <input
                    value={activeScene.location}
                    onChange={(e) =>
                      patchScene(activeScene.sceneNumber, (sc) => ({ ...sc, location: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B1020] px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-wider text-slate-400">Time</label>
                  <input
                    value={activeScene.timeOfDay}
                    onChange={(e) =>
                      patchScene(activeScene.sceneNumber, (sc) => ({ ...sc, timeOfDay: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B1020] px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-violet-500"
                  />
                </div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                  <Music className="h-3 w-3 text-violet-400" /> Music Cue
                </label>
                <select
                  value={activeScene.musicCue}
                  onChange={(e) =>
                    patchScene(activeScene.sceneNumber, (sc) => ({ ...sc, musicCue: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B1020] px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                >
                  {AMBIENT_AND_SFX_LIBRARY.filter((a) => a.kind === 'music').map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-slate-400">Transition</label>
                <input
                  value={activeScene.transition}
                  onChange={(e) =>
                    patchScene(activeScene.sceneNumber, (sc) => ({ ...sc, transition: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B1020] px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-slate-400">SFX Cues (comma)</label>
                <input
                  value={activeScene.sfxCues.join(', ')}
                  onChange={(e) =>
                    patchScene(activeScene.sceneNumber, (sc) => ({
                      ...sc,
                      sfxCues: e.target.value.split(',').map((x) => x.trim()).filter(Boolean),
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B1020] px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                />
              </div>
            </div>

            {/* AI Regenerate Scene bar */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-500/25 bg-[#0B1020]/70 p-2.5">
              <Sparkles className="h-4 w-4 text-violet-400" />
              <input
                value={sceneInstruction}
                onChange={(e) => setSceneInstruction(e.target.value)}
                placeholder="Optional rewrite direction (e.g., deepen romantic tension, add unexpected knock)..."
                className="min-w-[220px] flex-1 bg-transparent text-xs text-slate-200 outline-none placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => void onRegenerateScene(activeScene.sceneNumber, sceneInstruction)}
                disabled={Boolean(busyAction)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
              >
                {busyAction === `regen_${activeScene.sceneNumber}` ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Regenerate Scene {activeScene.sceneNumber}
              </button>
            </div>

            {/* Beats list */}
            <div className="space-y-2.5">
              {activeScene.beats.map((beat) => (
                <div
                  key={beat.id}
                  className={`rounded-xl border p-3 ${
                    beat.type === 'narrator'
                      ? 'border-violet-500/25 bg-violet-950/15'
                      : beat.type === 'sfx'
                      ? 'border-amber-500/25 bg-amber-950/10'
                      : 'border-white/10 bg-[#0B1020]/80'
                  }`}
                >
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <select
                      value={beat.type}
                      onChange={(e) =>
                        updateBeat(activeScene.sceneNumber, beat.id, {
                          type: e.target.value as ScriptBeat['type'],
                        })
                      }
                      className="rounded-md border border-white/10 bg-[#11182C] px-2 py-1 text-[11px] font-semibold uppercase text-cyan-300"
                    >
                      <option value="narrator">Narrator</option>
                      <option value="dialogue">Dialogue</option>
                      <option value="sfx">SFX</option>
                    </select>
                    <input
                      value={beat.speaker}
                      onChange={(e) =>
                        updateBeat(activeScene.sceneNumber, beat.id, { speaker: e.target.value })
                      }
                      className="w-36 rounded-md border border-white/10 bg-[#11182C] px-2 py-1 text-xs font-bold text-white outline-none"
                      placeholder="Speaker"
                    />
                    <select
                      value={beat.emotion}
                      onChange={(e) =>
                        updateBeat(activeScene.sceneNumber, beat.id, {
                          emotion: e.target.value as VoiceEmotionStyle,
                        })
                      }
                      className="rounded-md border border-white/10 bg-[#11182C] px-2 py-1 text-[11px] text-rose-200"
                    >
                      {EMOTIONS.map((em) => (
                        <option key={em} value={em}>
                          {em}
                        </option>
                      ))}
                    </select>
                    <input
                      value={beat.voiceDirection}
                      onChange={(e) =>
                        updateBeat(activeScene.sceneNumber, beat.id, {
                          voiceDirection: e.target.value,
                        })
                      }
                      className="min-w-[140px] flex-1 rounded-md border border-white/10 bg-[#11182C] px-2 py-1 text-[11px] text-slate-300 outline-none"
                      placeholder="Voice direction cue"
                    />
                    <button
                      type="button"
                      onClick={() => removeBeat(activeScene.sceneNumber, beat.id)}
                      className="rounded-md p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                      title="Delete beat"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={beat.text.length > 180 ? 4 : 2}
                    value={beat.text}
                    onChange={(e) =>
                      updateBeat(activeScene.sceneNumber, beat.id, { text: e.target.value })
                    }
                    className="w-full resize-y rounded-lg border border-white/10 bg-[#070B16] p-2 text-sm leading-relaxed text-slate-100 outline-none focus:border-violet-500"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => addBeat(activeScene.sceneNumber, 'dialogue')}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
              >
                <Plus className="h-3.5 w-3.5" /> Add Dialogue
              </button>
              <button
                type="button"
                onClick={() => addBeat(activeScene.sceneNumber, 'narrator')}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
              >
                <Plus className="h-3.5 w-3.5" /> Add Narration
              </button>
              <button
                type="button"
                onClick={() => addBeat(activeScene.sceneNumber, 'sfx')}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
              >
                <Plus className="h-3.5 w-3.5" /> Add SFX Cue
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Translate Modal */}
      {showTranslateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#11182C] p-5 shadow-2xl">
            <h3 className="text-base font-bold text-white">Translate & Culturally Localize Script</h3>
            <p className="mt-1 text-xs text-slate-400">
              Creates a new localized version of this full episode while preserving scenes, speakers, and emotions.
            </p>
            <div className="mt-4">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Target Language
              </label>
              <select
                value={translateTarget}
                onChange={(e) => setTranslateTarget(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#0B1020] px-3 py-2 text-sm text-white outline-none"
              >
                {STORY_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} ({l.nativeName}) —{' '}
                    {l.ttsSupport === 'verified'
                      ? 'TTS Verified'
                      : l.ttsSupport === 'experimental'
                      ? 'Experimental TTS'
                      : 'Script Only'}
                  </option>
                ))}
              </select>
              <p className="mt-2 rounded-lg border border-white/10 bg-[#0B1020] p-2.5 text-[11px] text-slate-300">
                <strong className="text-cyan-300">Voice Note:</strong> {selectedTargetLang.ttsNote}
              </p>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTranslateModal(false)}
                className="rounded-xl border border-white/15 px-3.5 py-2 text-xs text-slate-300 hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowTranslateModal(false);
                  await onTranslateScript(translateTarget);
                }}
                disabled={Boolean(busyAction)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2 text-xs font-semibold text-white"
              >
                <Globe2 className="h-3.5 w-3.5" /> Localize Episode
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
