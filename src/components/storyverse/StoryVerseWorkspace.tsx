import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpenText,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileAudio,
  FileText,
  Globe2,
  Headphones,
  Loader2,
  Mic2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import {
  STORY_ENGINE_LIST,
  STORY_ENGINES,
  STORY_GENRES,
  STORY_LANGUAGES,
  calculateTargetWordCount,
  getLanguageSpec,
  type ContinuityAnalysis,
  type GeneratedEpisodeScript,
  type QualityControlReport,
  type StoryAudioJobSnapshot,
  type StoryVersionKey,
  type VoiceCastAssignment,
} from '../../../shared/storyverseCatalog';
import { useAuth } from '../../context/AuthContext';
import { auth } from '../../lib/firebase';
import {
  formatScriptAsMarkdown,
  triggerBlobDownload,
} from '../../lib/storyverseAudioEngine';
import {
  deleteCharacterRecord,
  deleteStory,
  listUserCharacters,
  listUserEpisodes,
  listUserScripts,
  listUserStories,
  listUserVoiceProfiles,
  logStoryverseUsageEvent,
  persistAudioJobMeta,
  saveCharacterRecord,
  saveEpisodeAndScript,
  saveStory,
  saveVoiceProfile,
  type CharacterRecord,
  type EpisodeRecord,
  type StoryRecord,
} from '../../lib/storyverseFirestore';
import { StoryVerseAudioStudio } from './StoryVerseAudioStudio';
import { StoryVerseScriptEditor } from './StoryVerseScriptEditor';

type StudioTab =
  | 'hub'
  | 'upload'
  | 'generate'
  | 'script'
  | 'audio'
  | 'characters'
  | 'qc';

interface PendingUploadFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}

const STUDIO_TABS: Array<{ id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'hub', label: 'My Stories', icon: BookOpenText },
  { id: 'upload', label: 'Upload & Continuity', icon: Upload },
  { id: 'generate', label: '3-Engine Studio', icon: Wand2 },
  { id: 'script', label: 'Script Editor', icon: FileText },
  { id: 'audio', label: 'Audio Studio', icon: Headphones },
  { id: 'characters', label: 'Characters & World', icon: Users },
  { id: 'qc', label: 'Quality Control', icon: ClipboardCheck },
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export interface StoryVerseWorkspaceProps {
  onOpenAuth: () => void;
}

export const StoryVerseWorkspace: React.FC<StoryVerseWorkspaceProps> = ({ onOpenAuth }) => {
  const { firebaseUser: user, authReady } = useAuth();
  const openAuthModal = onOpenAuth;
  const [activeTab, setActiveTab] = useState<StudioTab>('generate');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Saved Firestore libraries
  const [stories, setStories] = useState<StoryRecord[]>([]);
  const [episodes, setEpisodes] = useState<EpisodeRecord[]>([]);
  const [savedScripts, setSavedScripts] = useState<GeneratedEpisodeScript[]>([]);
  const [characters, setCharacters] = useState<CharacterRecord[]>([]);
  const [voiceCast, setVoiceCast] = useState<VoiceCastAssignment[]>([]);

  // Active Story Configuration
  const [activeStoryId, setActiveStoryId] = useState<string | undefined>(undefined);
  const [storyTitle, setStoryTitle] = useState('Midnight Vows');
  const [episodeNumber, setEpisodeNumber] = useState(1);
  const [genreId, setGenreId] = useState('billionaire_romance');
  const [languageCode, setLanguageCode] = useState('en');
  const [narrationSpeed, setNarrationSpeed] = useState(1.0);
  const [targetDurationMin, setTargetDurationMin] = useState(24);
  const [matureConfirmed, setMatureConfirmed] = useState(false);
  const [fullLengthMode, setFullLengthMode] = useState(true);
  const [customDirection, setCustomDirection] = useState('');

  // Upload & Continuity state
  const [uploadFiles, setUploadFiles] = useState<PendingUploadFile[]>([]);
  const [outlineNotes, setOutlineNotes] = useState('');
  const [characterNotes, setCharacterNotes] = useState('');
  const [continuity, setContinuity] = useState<ContinuityAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  // Three Independent Version Deliverables
  const [versions, setVersions] = useState<Record<StoryVersionKey, GeneratedEpisodeScript | null>>({
    v1_romantic: null,
    v2_dark: null,
    v3_creative: null,
  });
  const [generatingVersion, setGeneratingVersion] = useState<Record<StoryVersionKey, boolean>>({
    v1_romantic: false,
    v2_dark: false,
    v3_creative: false,
  });
  const [activeVersionKey, setActiveVersionKey] = useState<StoryVersionKey>('v1_romantic');
  const [audioJobsByVersion, setAudioJobsByVersion] = useState<
    Record<StoryVersionKey, StoryAudioJobSnapshot | null>
  >({
    v1_romantic: null,
    v2_dark: null,
    v3_creative: null,
  });

  // Quality Control state
  const [qcReport, setQcReport] = useState<QualityControlReport | null>(null);
  const [qcLoading, setQcLoading] = useState(false);

  // Capabilities snapshot
  const [geminiReady, setGeminiReady] = useState<boolean | null>(null);

  const pollTimerRef = useRef<number | null>(null);

  const getToken = useCallback(async (): Promise<string> => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) {
      openAuthModal();
      throw new Error('Please sign in to use M2M StoryVerse AI.');
    }
    return token;
  }, [openAuthModal]);

  // Fetch non-secret server capabilities
  useEffect(() => {
    fetch('/api/storyverse/capabilities')
      .then((r) => r.json())
      .then((d: { providers?: Array<{ id: string; configured: boolean }> }) => {
        const llm = d.providers?.find((p) => p.id === 'gemini_llm');
        setGeminiReady(Boolean(llm?.configured));
      })
      .catch(() => setGeminiReady(null));
  }, []);

  // Load user library from Firestore
  const refreshLibrary = useCallback(async () => {
    if (!authReady || !user?.uid || !user.emailVerified) return;
    try {
      const [st, ep, sc, ch, vp] = await Promise.all([
        listUserStories(user.uid),
        listUserEpisodes(user.uid),
        listUserScripts(user.uid),
        listUserCharacters(user.uid),
        listUserVoiceProfiles(user.uid),
      ]);
      setStories(st);
      setEpisodes(ep);
      setSavedScripts(sc);
      setCharacters(ch);
      if (vp.length > 0) setVoiceCast(vp);
    } catch {
      setError('Could not load your saved StoryVerse library right now. Please refresh or check your connection.');
    }
  }, [authReady, user?.uid, user?.emailVerified]);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  // Poll active background audiobook synthesis jobs
  useEffect(() => {
    const activeEntries = (Object.entries(audioJobsByVersion) as Array<
      [StoryVersionKey, StoryAudioJobSnapshot | null]
    >).filter(([, j]) => j && (j.status === 'queued' || j.status === 'running'));

    if (activeEntries.length === 0) {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    const poll = async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;
        for (const [vKey, job] of activeEntries) {
          if (!job) continue;
          const res = await fetch(`/api/storyverse/audio-job/${encodeURIComponent(job.id)}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!res.ok) continue;
          const data = (await res.json()) as { job: StoryAudioJobSnapshot };
          setAudioJobsByVersion((prev) => ({ ...prev, [vKey]: data.job }));
          if (user?.uid && data.job.status !== 'running' && data.job.status !== 'queued') {
            void persistAudioJobMeta(user.uid, data.job);
          }
        }
      } catch {
        // Silent retry on next tick
      }
    };

    pollTimerRef.current = window.setInterval(() => void poll(), 2500);
    return () => {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [audioJobsByVersion, user?.uid]);

  const activeScript = versions[activeVersionKey];
  const activeJob = audioJobsByVersion[activeVersionKey];
  const selectedGenre = useMemo(
    () => STORY_GENRES.find((g) => g.id === genreId) || STORY_GENRES[0],
    [genreId]
  );
  const selectedLang = useMemo(() => getLanguageSpec(languageCode), [languageCode]);
  const wordBudget = useMemo(
    () => calculateTargetWordCount(languageCode, targetDurationMin, narrationSpeed),
    [languageCode, targetDurationMin, narrationSpeed]
  );

  const ensureStoryExists = useCallback(async (): Promise<string> => {
    if (!user?.uid) throw new Error('Sign in required.');
    const existing = stories.find((s) => s.id === activeStoryId);
    const saved = await saveStory({
      id: existing?.id,
      ownerId: user.uid,
      title: storyTitle.trim() || 'Untitled Story',
      genre: selectedGenre.label,
      defaultLanguage: languageCode,
      status: existing?.status || 'in_progress',
      matureConfirmed,
      episodeCount: Math.max(existing?.episodeCount || 0, episodeNumber),
      synopsis: existing?.synopsis || continuity?.sourceSummary || '',
      worldNotes: existing?.worldNotes || (continuity?.locations || []).join(', '),
      continuity,
    });
    setActiveStoryId(saved.id);
    setStories((prev) => [saved, ...prev.filter((x) => x.id !== saved.id)]);
    return saved.id;
  }, [
    user?.uid,
    stories,
    activeStoryId,
    storyTitle,
    selectedGenre.label,
    languageCode,
    matureConfirmed,
    episodeNumber,
    continuity,
  ]);

  const handleFileSelection = async (files: FileList | null) => {
    if (!files) return;
    setError(null);
    const next: PendingUploadFile[] = [];
    for (const file of Array.from(files).slice(0, 8)) {
      if (file.size > 16 * 1024 * 1024) {
        setError(`"${file.name}" exceeds the 16 MB inline limit. Compress or split audio first.`);
        continue;
      }
      const b64 = await fileToBase64(file);
      next.push({
        id: `${file.name}_${file.size}_${Date.now()}`,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        dataBase64: b64,
      });
    }
    setUploadFiles((prev) => [...prev, ...next].slice(0, 8));
  };

  const handleAnalyzePrevious = async () => {
    setError(null);
    setNotice(null);
    setAnalyzing(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/storyverse/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          files: uploadFiles.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            dataBase64: f.dataBase64,
          })),
          outlineNotes,
          characterNotes,
          storyTitleHint: storyTitle,
        }),
      });
      const data = (await res.json()) as { analysis?: ContinuityAnalysis; error?: string };
      if (!res.ok || !data.analysis) {
        throw new Error(data.error || 'Analysis failed.');
      }
      setContinuity(data.analysis);
      // Auto-populate voice cast from extracted characters
      const suggestedCast: VoiceCastAssignment[] = data.analysis.characters.map((c) => ({
        speaker: c.name,
        voiceName: c.suggestedVoice,
        styleHint: c.speechPattern || c.personality.slice(0, 80),
        speed: 1.0,
        pitchSemitones: 0,
        volume: 1.0,
      }));
      if (suggestedCast.length > 0) {
        setVoiceCast((prev) => {
          const map = new Map(prev.map((v) => [v.speaker.toLowerCase(), v]));
          for (const item of suggestedCast) {
            if (!map.has(item.speaker.toLowerCase())) map.set(item.speaker.toLowerCase(), item);
          }
          return Array.from(map.values());
        });
      }
      if (user?.uid) {
        await logStoryverseUsageEvent({
          ownerId: user.uid,
          action: 'analyze_previous_episodes',
          languageCode,
          estimatedCostUsd: 0.01,
        });
      }
      setNotice(
        `Extracted ${data.analysis.characters.length} character(s), ${data.analysis.timeline.length} timeline events, and continuity rules.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Previous episode analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const generateSingleVersion = async (vKey: StoryVersionKey) => {
    setError(null);
    if (selectedGenre.adultOnly && !matureConfirmed) {
      setError(
        'Please confirm that all romantic characters are consenting adults (18+) before generating mature romance genres.'
      );
      return;
    }
    setGeneratingVersion((prev) => ({ ...prev, [vKey]: true }));
    try {
      const token = await getToken();
      const res = await fetch('/api/storyverse/generate-version', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          storyId: activeStoryId,
          storyTitle,
          episodeNumber,
          versionKey: vKey,
          genreId,
          languageCode,
          narrationSpeed,
          targetDurationMin,
          matureConfirmed,
          fullLengthMode,
          customDirection,
          continuity,
        }),
      });
      const data = (await res.json()) as {
        script?: GeneratedEpisodeScript;
        estimatedCostUsd?: number;
        error?: string;
      };
      if (!res.ok || !data.script) {
        throw new Error(data.error || `Failed generating ${STORY_ENGINES[vKey].shortLabel}.`);
      }

      setVersions((prev) => ({ ...prev, [vKey]: data.script! }));
      if (user?.uid) {
        const sid = await ensureStoryExists();
        const savedScript = { ...data.script, storyId: sid };
        setVersions((prev) => ({ ...prev, [vKey]: savedScript }));
        await saveEpisodeAndScript({ ownerId: user.uid, storyId: sid, script: savedScript });
        await logStoryverseUsageEvent({
          ownerId: user.uid,
          action: `generate_${vKey}`,
          languageCode,
          estimatedCostUsd: data.estimatedCostUsd || 0.02,
        });
        setSavedScripts((prev) => [savedScript, ...prev.filter((x) => x.id !== savedScript.id)]);
      }
      setNotice(`${STORY_ENGINES[vKey].shortLabel} script generated (${data.script.actualWordCount.toLocaleString()} words).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setGeneratingVersion((prev) => ({ ...prev, [vKey]: false }));
    }
  };

  const generateAllThreeVersions = async () => {
    setError(null);
    setNotice('Generating all 3 independent story engines (Romantic, Dark & Passionate, Creative Twist)...');
    await Promise.all([
      generateSingleVersion('v1_romantic'),
      generateSingleVersion('v2_dark'),
      generateSingleVersion('v3_creative'),
    ]);
  };

  const handleSaveActiveScript = async (script: GeneratedEpisodeScript) => {
    if (!user?.uid) {
      openAuthModal();
      return;
    }
    setBusyAction('save');
    setError(null);
    try {
      const sid = await ensureStoryExists();
      const updated = { ...script, storyId: sid, updatedAt: new Date().toISOString() };
      await saveEpisodeAndScript({
        ownerId: user.uid,
        storyId: sid,
        script: updated,
        audioJobId: activeJob?.id,
      });
      setVersions((prev) => ({ ...prev, [script.versionKey]: updated }));
      setSavedScripts((prev) => [updated, ...prev.filter((x) => x.id !== updated.id)]);
      setNotice('Screenplay saved to your StoryVerse library.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegenerateScene = async (sceneNumber: number, instruction: string) => {
    if (!activeScript) return;
    setBusyAction(`regen_${sceneNumber}`);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/storyverse/regenerate-scene', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          script: activeScript,
          sceneNumber,
          instruction,
        }),
      });
      const data = (await res.json()) as { scene?: GeneratedEpisodeScript['scenes'][0]; error?: string };
      if (!res.ok || !data.scene) throw new Error(data.error || 'Scene rewrite failed.');
      const nextScenes = activeScript.scenes.map((s) =>
        s.sceneNumber === sceneNumber ? data.scene! : s
      );
      const updated: GeneratedEpisodeScript = {
        ...activeScript,
        scenes: nextScenes,
        updatedAt: new Date().toISOString(),
      };
      setVersions((prev) => ({ ...prev, [activeScript.versionKey]: updated }));
      setNotice(`Scene ${sceneNumber} rewritten.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scene regeneration failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTranslateScript = async (targetLanguageCode: string) => {
    if (!activeScript) return;
    setBusyAction('translate');
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/storyverse/translate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          script: activeScript,
          targetLanguageCode,
        }),
      });
      const data = (await res.json()) as { script?: GeneratedEpisodeScript; error?: string };
      if (!res.ok || !data.script) throw new Error(data.error || 'Translation failed.');
      setVersions((prev) => ({ ...prev, [activeScript.versionKey]: data.script! }));
      setLanguageCode(targetLanguageCode);
      if (user?.uid) {
        const sid = await ensureStoryExists();
        await saveEpisodeAndScript({ ownerId: user.uid, storyId: sid, script: data.script });
        setSavedScripts((prev) => [data.script!, ...prev.filter((x) => x.id !== data.script!.id)]);
      }
      setNotice(`Localized episode into ${getLanguageSpec(targetLanguageCode).label}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartAudioJob = async (
    vKey: StoryVersionKey,
    options?: {
      ttsModel?: 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts';
      narrationSpeed?: number;
      voiceCast?: VoiceCastAssignment[];
      selectedSceneNumbers?: number[];
    }
  ) => {
    const script = versions[vKey];
    if (!script) return;
    setError(null);
    setBusyAction(`audio_${vKey}`);
    try {
      const token = await getToken();
      const castToUse = options?.voiceCast || voiceCast;
      const res = await fetch('/api/storyverse/audio-job', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          script,
          voiceCast: castToUse,
          ttsModel: options?.ttsModel || 'gemini-3.8-flash-tts',
          narrationSpeed: options?.narrationSpeed || narrationSpeed,
          selectedSceneNumbers: options?.selectedSceneNumbers,
        }),
      });
      const data = (await res.json()) as { job?: StoryAudioJobSnapshot; error?: string };
      if (!res.ok || !data.job) throw new Error(data.error || 'Could not start synthesis.');
      setAudioJobsByVersion((prev) => ({ ...prev, [vKey]: data.job! }));
      if (user?.uid) {
        void persistAudioJobMeta(user.uid, data.job);
      }
      setNotice(`Started multi-speaker WAV synthesis for ${STORY_ENGINES[vKey].shortLabel}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audio job error.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRetryAudioScenes = async (vKey: StoryVersionKey, sceneNumbers?: number[]) => {
    const job = audioJobsByVersion[vKey];
    if (!job) return;
    try {
      const token = await getToken();
      const res = await fetch(`/api/storyverse/audio-job/${encodeURIComponent(job.id)}/retry`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          sceneNumbers,
          voiceCast,
          script: versions[vKey],
        }),
      });
      const data = (await res.json()) as { job?: StoryAudioJobSnapshot; error?: string };
      if (!res.ok || !data.job) throw new Error(data.error || 'Retry failed.');
      setAudioJobsByVersion((prev) => ({ ...prev, [vKey]: data.job! }));
      setNotice('Retrying failed/selected scenes...');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry failed.');
    }
  };

  const handleRunQc = async (withAiReview: boolean) => {
    if (!activeScript) return;
    setQcLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/storyverse/qc', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          script: activeScript,
          continuity,
          audioJob: activeJob,
          withAiReview,
        }),
      });
      const data = (await res.json()) as { report?: QualityControlReport; error?: string };
      if (!res.ok || !data.report) throw new Error(data.error || 'QC check failed.');
      setQcReport(data.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'QC error.');
    } finally {
      setQcLoading(false);
    }
  };

  const handleUpdateScriptStatus = async (status: GeneratedEpisodeScript['status']) => {
    if (!activeScript) return;
    await handleSaveActiveScript({ ...activeScript, status });
    if (activeStoryId && status === 'published' && user?.uid) {
      await saveStory({
        id: activeStoryId,
        ownerId: user.uid,
        title: storyTitle,
        genre: selectedGenre.label,
        defaultLanguage: languageCode,
        status: 'published',
        matureConfirmed,
        episodeCount: episodeNumber,
        continuity,
      });
      void refreshLibrary();
    }
    setNotice(`Episode marked as ${status}.`);
  };

  const handleQuickDownloadWav = async (assetId: string, name: string) => {
    try {
      const token = await getToken();
      const res = await fetch(
        `/api/storyverse/audio-asset/${encodeURIComponent(assetId)}?download=1`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) throw new Error('Audio expired or unavailable.');
      const blob = await res.blob();
      triggerBlobDownload(blob, `${name}.wav`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const anyGenerating =
    generatingVersion.v1_romantic || generatingVersion.v2_dark || generatingVersion.v3_creative;

  return (
    <div className="min-h-screen bg-[#0B1020] text-slate-100">
      {/* Studio Top Banner */}
      <div className="border-b border-white/10 bg-gradient-to-r from-[#0B1020] via-[#151835] to-[#0B1020] px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 via-fuchsia-500 to-cyan-400 shadow-lg shadow-violet-900/40">
              <BookOpenText className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
                M2M StoryVerse AI
              </h1>
              <p className="text-xs text-slate-400">
                Episodic Storytelling, Screenplay Writer & Multilingual Audiobook Studio
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-slate-300">
              <Globe2 className="h-3.5 w-3.5 text-cyan-400" />
              {STORY_LANGUAGES.length} Languages
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-slate-300">
              <Clock className="h-3.5 w-3.5 text-amber-400" />
              20–30 Min Episodes
            </span>
            {geminiReady === false && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-rose-200">
                <AlertCircle className="h-3.5 w-3.5" /> Server GEMINI_API_KEY missing
              </span>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto mt-4 flex max-w-7xl gap-1.5 overflow-x-auto pb-1">
          {STUDIO_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  active
                    ? 'border-violet-500/60 bg-violet-600/25 text-white shadow-inner'
                    : 'border-white/5 bg-white/[0.03] text-slate-400 hover:bg-white/10 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Container */}
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
        {notice && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" /> {notice}
            </span>
            <button type="button" onClick={() => setNotice(null)} className="text-emerald-300/70 hover:text-white">
              Dismiss
            </button>
          </div>
        )}
        {error && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" /> {error}
            </span>
            <button type="button" onClick={() => setError(null)} className="text-rose-300/70 hover:text-white">
              Dismiss
            </button>
          </div>
        )}

        {/* Active Version Switcher on Editor / Audio / QC */}
        {(activeTab === 'script' || activeTab === 'audio' || activeTab === 'qc') && (
          <div className="flex flex-wrap items-center gap-2">
            {STORY_ENGINE_LIST.map((eng) => {
              const hasScript = Boolean(versions[eng.key]);
              const isSelected = activeVersionKey === eng.key;
              return (
                <button
                  key={eng.key}
                  type="button"
                  onClick={() => setActiveVersionKey(eng.key)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                    isSelected
                      ? `${eng.borderClass} bg-white/10 text-white`
                      : 'border-white/10 bg-[#11182C] text-slate-400 hover:text-white'
                  }`}
                >
                  <span>{eng.shortLabel}</span>
                  {hasScript ? (
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  ) : (
                    <span className="text-[10px] text-slate-500">Empty</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* TAB 1: MY STORIES & DASHBOARD HUB */}
        {activeTab === 'hub' && (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">My Stories</div>
                <div className="mt-1 text-2xl font-bold text-white">{stories.length}</div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">Saved Episodes & Drafts</div>
                <div className="mt-1 text-2xl font-bold text-violet-300">{savedScripts.length}</div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">Published Stories</div>
                <div className="mt-1 text-2xl font-bold text-emerald-300">
                  {stories.filter((s) => s.status === 'published').length}
                </div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">Character Library</div>
                <div className="mt-1 text-2xl font-bold text-cyan-300">{characters.length}</div>
              </div>
            </div>

            {!user && (
              <div className="rounded-2xl border border-violet-500/35 bg-violet-950/20 p-5 text-center">
                <p className="text-sm text-slate-200">
                  Sign in to save your StoryVerse series, continuity memory, character voices, drafts, and translations to Firestore.
                </p>
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="mt-3 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
                >
                  Sign In to Sync Library
                </button>
              </div>
            )}

            <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">Series & Projects</h2>
                <button
                  type="button"
                  onClick={() => {
                    setActiveStoryId(undefined);
                    setStoryTitle('New Story Series');
                    setEpisodeNumber(1);
                    setContinuity(null);
                    setActiveTab('generate');
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> New Story
                </button>
              </div>
              {stories.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No saved series yet. Generate your first episode in the 3-Engine Studio to save it here automatically.
                </p>
              ) : (
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {stories.map((st) => (
                    <div
                      key={st.id}
                      className="rounded-xl border border-white/10 bg-[#0B1020]/80 p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-white">{st.title}</div>
                          <div className="text-[11px] text-slate-400">
                            {st.genre} · {getLanguageSpec(st.defaultLanguage).label} · {st.episodeCount} ep
                          </div>
                        </div>
                        <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] uppercase text-cyan-300">
                          {st.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveStoryId(st.id);
                            setStoryTitle(st.title);
                            setEpisodeNumber(st.episodeCount + 1);
                            setLanguageCode(st.defaultLanguage);
                            setMatureConfirmed(st.matureConfirmed);
                            if (st.continuityJson) {
                              try {
                                setContinuity(JSON.parse(st.continuityJson) as ContinuityAnalysis);
                              } catch {
                                setContinuity(null);
                              }
                            }
                            setActiveTab('generate');
                          }}
                          className="rounded-lg bg-violet-600/25 px-2.5 py-1 text-[11px] font-semibold text-violet-200 hover:bg-violet-600/40"
                        >
                          Continue Next Episode
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteStory(st.id);
                            setStories((prev) => prev.filter((x) => x.id !== st.id));
                          }}
                          className="ml-auto rounded-lg p-1 text-slate-500 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4 space-y-3">
              <h2 className="text-sm font-bold text-white">Saved Scripts, Drafts & Translations ({savedScripts.length})</h2>
              {savedScripts.length === 0 ? (
                <p className="text-xs text-slate-400">Saved episodes and localized scripts will appear here.</p>
              ) : (
                <div className="grid gap-2.5 md:grid-cols-2">
                  {savedScripts.map((sc) => (
                    <div
                      key={sc.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0B1020]/75 p-3"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">{sc.title}</div>
                        <div className="text-[11px] text-slate-400">
                          EP {sc.episodeNumber} · {STORY_ENGINES[sc.versionKey].shortLabel} · {sc.languageLabel} · {sc.actualWordCount.toLocaleString()} words
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setVersions((prev) => ({ ...prev, [sc.versionKey]: sc }));
                          setActiveVersionKey(sc.versionKey);
                          setActiveTab('script');
                        }}
                        className="shrink-0 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200"
                      >
                        Open
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {episodes.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4">
                <h2 className="mb-2 text-sm font-bold text-white">Audiobook & Episode Index</h2>
                <div className="text-xs text-slate-400">
                  {episodes.length} indexed episode record(s) synced across your devices.
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: UPLOAD & CONTINUITY ANALYZER */}
        {activeTab === 'upload' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-[#11182C] p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-white">Upload Previous Episodes & Series Notes</h2>
                <p className="text-xs text-slate-400">
                  Upload MP3, WAV, or M4A audio (auto-transcribed via Gemini 3.5 Transcribe), PDF, DOCX, or TXT scripts, plus outlines and character bios.
                </p>
              </div>

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-violet-500/40 bg-[#0B1020]/70 px-6 py-8 text-center transition hover:border-cyan-400/60">
                <Upload className="h-8 w-8 text-violet-400" />
                <span className="mt-2 text-sm font-semibold text-white">
                  Drop or browse MP3, WAV, M4A, PDF, DOCX, or TXT files
                </span>
                <span className="mt-1 text-xs text-slate-400">
                  Up to 8 files per batch (16 MB per file / 20 MB combined inline limit)
                </span>
                <input
                  type="file"
                  multiple
                  accept=".mp3,.wav,.m4a,.ogg,.webm,.pdf,.docx,.txt,.md,audio/*,application/pdf,text/plain"
                  className="hidden"
                  onChange={(e) => void handleFileSelection(e.target.files)}
                />
              </label>

              {uploadFiles.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {uploadFiles.map((f) => (
                    <div
                      key={f.id}
                      className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200"
                    >
                      <FileAudio className="h-3.5 w-3.5 text-cyan-400" />
                      <span>{f.name}</span>
                      <span className="text-[10px] text-slate-400">
                        {(f.sizeBytes / 1024).toFixed(0)} KB
                      </span>
                      <button
                        type="button"
                        onClick={() => setUploadFiles((prev) => prev.filter((x) => x.id !== f.id))}
                        className="text-slate-400 hover:text-rose-300"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Story Outline / Previous Summary Notes
                  </label>
                  <textarea
                    rows={4}
                    value={outlineNotes}
                    onChange={(e) => setOutlineNotes(e.target.value)}
                    placeholder="Paste previous episode endings, plot arcs, mysteries, or series outline..."
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1020] p-3 text-xs text-slate-100 outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Character Bios & Relationships
                  </label>
                  <textarea
                    rows={4}
                    value={characterNotes}
                    onChange={(e) => setCharacterNotes(e.target.value)}
                    placeholder="Describe lead names, ages (18+ for mature romance), personalities, voices, and conflicts..."
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1020] p-3 text-xs text-slate-100 outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleAnalyzePrevious()}
                disabled={analyzing}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-5 py-2.5 text-xs font-bold text-white shadow-lg hover:brightness-110 disabled:opacity-50"
              >
                {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {analyzing ? 'Transcribing & Analyzing Continuity...' : 'Analyze Previous Episodes'}
              </button>
            </div>

            {continuity && (
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-cyan-500/30 bg-[#11182C] p-4 space-y-3">
                  <h3 className="text-sm font-bold text-cyan-300">Extracted Continuity Memory</h3>
                  <p className="text-xs leading-relaxed text-slate-200">{continuity.sourceSummary}</p>
                  <div className="rounded-xl border border-amber-500/25 bg-amber-950/15 p-3 text-xs">
                    <div className="font-bold text-amber-300">Previous Episode Ending</div>
                    <p className="mt-1 text-slate-200">{continuity.previousEpisodeEnding}</p>
                  </div>
                  <div className="text-xs">
                    <div className="font-semibold text-white">Locations</div>
                    <p className="mt-0.5 text-slate-300">{continuity.locations.join(' · ') || 'None detected'}</p>
                  </div>
                  <div className="text-xs">
                    <div className="font-semibold text-rose-300">Open Mysteries & Unresolved Conflicts</div>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-300">
                      {[...continuity.mysteries, ...continuity.unresolvedConflicts].map((m, idx) => (
                        <li key={idx}>{m}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="rounded-2xl border border-violet-500/30 bg-[#11182C] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-violet-300">
                      Extracted Characters ({continuity.characters.length})
                    </h3>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user?.uid) {
                          openAuthModal();
                          return;
                        }
                        for (const ch of continuity.characters) {
                          const saved = await saveCharacterRecord({
                            ownerId: user.uid,
                            storyId: activeStoryId,
                            character: ch,
                          });
                          setCharacters((prev) => [saved, ...prev.filter((x) => x.id !== saved.id)]);
                        }
                        setNotice('Saved extracted characters to your Character Library.');
                      }}
                      className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-[11px] font-semibold text-violet-200"
                    >
                      Save All to Library
                    </button>
                  </div>
                  <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
                    {continuity.characters.map((ch, idx) => (
                      <div key={idx} className="rounded-xl border border-white/10 bg-[#0B1020]/75 p-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-white">{ch.name}</span>
                          <span className="text-[11px] text-cyan-300">Voice: {ch.suggestedVoice}</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {ch.role} · {ch.ageNote}
                        </div>
                        <p className="mt-1 text-slate-300">{ch.personality}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: 3-ENGINE EPISODE GENERATOR + 6 PRIMARY DELIVERABLES */}
        {activeTab === 'generate' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-white/10 bg-[#11182C]/95 p-5 space-y-4">
              <div className="grid gap-3 md:grid-cols-4">
                <div className="md:col-span-2">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Series Title
                  </label>
                  <input
                    value={storyTitle}
                    onChange={(e) => setStoryTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#0B1020] px-3 py-2 text-sm font-semibold text-white outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Episode #
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={episodeNumber}
                    onChange={(e) => setEpisodeNumber(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#0B1020] px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Target Length
                  </label>
                  <select
                    value={targetDurationMin}
                    onChange={(e) => setTargetDurationMin(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#0B1020] px-3 py-2 text-sm text-white outline-none"
                  >
                    <option value={20}>20 min episode</option>
                    <option value={24}>24 min episode</option>
                    <option value={27}>27 min episode</option>
                    <option value={30}>30 min episode</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Genre
                  </label>
                  <select
                    value={genreId}
                    onChange={(e) => setGenreId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#0B1020] px-3 py-2 text-xs text-white outline-none"
                  >
                    <optgroup label="Mature Romance (18+ Consenting Adults)">
                      {STORY_GENRES.filter((g) => g.group === 'mature_romance').map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Episodic Drama & Thriller">
                      {STORY_GENRES.filter((g) => g.group === 'episodic_drama').map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Original Language
                  </label>
                  <select
                    value={languageCode}
                    onChange={(e) => setLanguageCode(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#0B1020] px-3 py-2 text-xs text-white outline-none"
                  >
                    <optgroup label="Indian Languages">
                      {STORY_LANGUAGES.filter((l) => l.region === 'india').map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label} ({l.nativeName}) · {l.ttsSupport}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="International Languages">
                      {STORY_LANGUAGES.filter((l) => l.region === 'international').map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label} ({l.nativeName}) · {l.ttsSupport}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Narration Speed ({narrationSpeed.toFixed(2)}x) → ~{wordBudget.targetWords.toLocaleString()} words
                  </label>
                  <input
                    type="range"
                    min={0.8}
                    max={1.3}
                    step={0.05}
                    value={narrationSpeed}
                    onChange={(e) => setNarrationSpeed(Number(e.target.value))}
                    className="mt-3 w-full accent-cyan-400"
                  />
                </div>
              </div>

              <div className="text-[11px] text-slate-400">
                <strong className="text-cyan-300">Dynamic Voice Status ({selectedLang.label}):</strong>{' '}
                {selectedLang.ttsNote}
              </div>

              <textarea
                rows={2}
                value={customDirection}
                onChange={(e) => setCustomDirection(e.target.value)}
                placeholder="Optional episode prompt (specific twist, setting, romantic tension cue, character secret to reveal)..."
                className="w-full rounded-xl border border-white/10 bg-[#0B1020] p-3 text-xs text-slate-100 outline-none focus:border-violet-500"
              />

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-3">
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={fullLengthMode}
                      onChange={(e) => setFullLengthMode(e.target.checked)}
                    />
                    Full 3-Act Mode (2,600–3,900+ words target)
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-rose-200">
                    <input
                      type="checkbox"
                      checked={matureConfirmed}
                      onChange={(e) => setMatureConfirmed(e.target.checked)}
                    />
                    <ShieldCheck className="h-3.5 w-3.5 text-rose-400" />
                    All romantic characters are consenting adults (18+) · No graphic pornography
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => void generateAllThreeVersions()}
                  disabled={anyGenerating}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-rose-500 to-cyan-500 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-900/30 hover:brightness-110 disabled:opacity-50"
                >
                  {anyGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                  Generate All 3 Independent Versions
                </button>
              </div>
            </div>

            {/* SIX PRIMARY DELIVERABLES: 3 Scripts + 3 Independent Audiobooks */}
            <div className="grid gap-4 lg:grid-cols-3">
              {STORY_ENGINE_LIST.map((eng) => {
                const script = versions[eng.key];
                const job = audioJobsByVersion[eng.key];
                const isGen = generatingVersion[eng.key];

                return (
                  <div
                    key={eng.key}
                    className={`flex flex-col rounded-2xl border bg-[#11182C]/90 p-4 ${eng.borderClass}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${eng.badgeClass}`}>
                          {eng.shortLabel}
                        </span>
                        <h3 className="mt-1.5 text-sm font-bold text-white">{eng.name}</h3>
                        <p className="mt-0.5 text-[11px] text-slate-400">{eng.tagline}</p>
                      </div>
                    </div>

                    {/* Deliverable A: Script */}
                    <div className="mt-4 rounded-xl border border-white/10 bg-[#0B1020]/80 p-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-white">Deliverable {eng.number}A · Script</span>
                        {script && (
                          <span className="text-emerald-300">
                            {script.actualWordCount.toLocaleString()} words · ~{script.estimatedDurationMin}m
                          </span>
                        )}
                      </div>
                      {script ? (
                        <>
                          <div className="line-clamp-1 text-xs font-semibold text-violet-200">
                            {script.title}
                          </div>
                          <p className="line-clamp-3 text-[11px] text-slate-400">
                            {script.openingHook || script.synopsis}
                          </p>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveVersionKey(eng.key);
                                setActiveTab('script');
                              }}
                              className="rounded-lg bg-violet-600/25 px-2.5 py-1 text-[11px] font-semibold text-violet-200 hover:bg-violet-600/40"
                            >
                              Edit Script
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                triggerBlobDownload(
                                  new Blob([formatScriptAsMarkdown(script)], {
                                    type: 'text/markdown;charset=utf-8',
                                  }),
                                  `${script.title.replace(/[^\w\-]+/g, '_')}_${eng.key}.md`
                                )
                              }
                              className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200"
                            >
                              Download
                            </button>
                          </div>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void generateSingleVersion(eng.key)}
                          disabled={isGen}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50"
                        >
                          {isGen ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                          {isGen ? 'Writing Full Script...' : `Generate V${eng.number} Script`}
                        </button>
                      )}
                    </div>

                    {/* Deliverable B: Audiobook */}
                    <div className="mt-3 rounded-xl border border-white/10 bg-[#0B1020]/80 p-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-white">Deliverable {eng.number}B · Audiobook</span>
                        {job && (
                          <span className="capitalize text-cyan-300">
                            {job.status} ({job.completedScenes}/{job.totalScenes})
                          </span>
                        )}
                      </div>
                      {job?.fullAssetId ? (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveVersionKey(eng.key);
                              setActiveTab('audio');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-200"
                          >
                            <Headphones className="h-3 w-3" /> Open Studio Player
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleQuickDownloadWav(job.fullAssetId!, `${storyTitle}_${eng.key}`)
                            }
                            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200"
                          >
                            Download WAV
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleStartAudioJob(eng.key)}
                          disabled={!script || busyAction === `audio_${eng.key}` || job?.status === 'running'}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-cyan-600/20 border border-cyan-500/35 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-600/30 disabled:opacity-40"
                        >
                          {job?.status === 'running' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Mic2 className="h-3.5 w-3.5" />
                          )}
                          {job?.status === 'running'
                            ? `Synthesizing ${job.progressPercent}%`
                            : `Generate V${eng.number} Audiobook`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 4: SCREENPLAY EDITOR */}
        {activeTab === 'script' &&
          (activeScript ? (
            <StoryVerseScriptEditor
              script={activeScript}
              onChangeScript={(next) =>
                setVersions((prev) => ({ ...prev, [activeVersionKey]: next }))
              }
              onSaveScript={handleSaveActiveScript}
              onRegenerateScene={handleRegenerateScene}
              onTranslateScript={handleTranslateScript}
              onOpenAudioStudio={() => setActiveTab('audio')}
              busyAction={busyAction}
            />
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[#11182C] p-10 text-center">
              <p className="text-sm text-slate-300">
                No script loaded yet for {STORY_ENGINES[activeVersionKey].shortLabel}.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('generate')}
                className="mt-3 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Go to 3-Engine Studio
              </button>
            </div>
          ))}

        {/* TAB 5: AUDIO STUDIO */}
        {activeTab === 'audio' &&
          (activeScript ? (
            <StoryVerseAudioStudio
              script={activeScript}
              job={activeJob}
              voiceCast={voiceCast}
              authToken={getToken}
              onChangeVoiceCast={(next) => {
                setVoiceCast(next);
                if (user?.uid) {
                  next.forEach((v) => void saveVoiceProfile(user.uid, v));
                }
              }}
              onStartSynthesis={(opts) => handleStartAudioJob(activeVersionKey, opts)}
              onRetryScenes={(nums) => handleRetryAudioScenes(activeVersionKey, nums)}
              busy={busyAction === `audio_${activeVersionKey}`}
            />
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[#11182C] p-10 text-center">
              <p className="text-sm text-slate-300">
                Generate or open a screenplay first to produce its multi-speaker audiobook.
              </p>
            </div>
          ))}

        {/* TAB 6: CHARACTERS & WORLD */}
        {activeTab === 'characters' && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4 space-y-3">
              <h3 className="text-sm font-bold text-white">Character Library ({characters.length})</h3>
              {characters.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Analyze a previous episode to extract and save recurring characters with consistent voices.
                </p>
              ) : (
                <div className="space-y-2">
                  {characters.map((ch) => (
                    <div key={ch.id} className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-[#0B1020]/75 p-3 text-xs">
                      <div>
                        <div className="font-bold text-white">
                          {ch.name} <span className="text-cyan-300">({ch.voiceName})</span>
                        </div>
                        <div className="text-slate-400">{ch.role}</div>
                        {ch.personality && <p className="mt-1 text-slate-300">{ch.personality}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCharacterRecord(ch.id);
                          setCharacters((prev) => prev.filter((x) => x.id !== ch.id));
                        }}
                        className="text-slate-500 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4 space-y-3">
              <h3 className="text-sm font-bold text-white">Story World & Timeline</h3>
              {continuity ? (
                <>
                  <div className="text-xs text-slate-300">
                    <strong className="text-violet-300">Locations:</strong>{' '}
                    {continuity.locations.join(', ') || 'None yet'}
                  </div>
                  <div className="space-y-2 pt-2">
                    {continuity.timeline.map((t, i) => (
                      <div key={i} className="rounded-lg border border-white/10 bg-[#0B1020]/70 px-3 py-2 text-xs text-slate-200">
                        <span className="font-bold text-amber-300">#{t.order}</span> {t.event}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-400">
                  Upload previous episodes to build your locked series timeline and world bible.
                </p>
              )}
            </div>
          </div>
        )}

        {/* TAB 7: QUALITY CONTROL */}
        {activeTab === 'qc' && (
          <div className="space-y-4">
            {!activeScript ? (
              <div className="rounded-2xl border border-white/10 bg-[#11182C] p-10 text-center text-sm text-slate-300">
                Select or generate a script version to run Quality Control.
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#11182C] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Quality Control Audit — {STORY_ENGINES[activeVersionKey].shortLabel}
                    </h2>
                    <p className="text-xs text-slate-400">
                      Checks continuity, character names, duplicate lines, transitions, duration target, and audio completeness.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRunQc(true)}
                      disabled={qcLoading}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
                    >
                      {qcLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                      Run Full QC + Editorial Review
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUpdateScriptStatus('approved')}
                      className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUpdateScriptStatus('published')}
                      className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200"
                    >
                      Publish Story
                    </button>
                  </div>
                </div>

                {qcReport && (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-4">
                      <div className="rounded-xl border border-white/10 bg-[#0B1020] p-3">
                        <div className="text-[10px] uppercase text-slate-400">QC Score</div>
                        <div className="text-2xl font-extrabold text-cyan-300">
                          {qcReport.overallScore}/100
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-[#0B1020] p-3">
                        <div className="text-[10px] uppercase text-slate-400">Word Count</div>
                        <div className="text-lg font-bold text-white">
                          {qcReport.metrics.wordCount.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-[#0B1020] p-3">
                        <div className="text-[10px] uppercase text-slate-400">Duration</div>
                        <div className="text-lg font-bold text-amber-300">
                          ~{qcReport.metrics.estimatedDurationMin} min
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-[#0B1020] p-3">
                        <div className="text-[10px] uppercase text-slate-400">Audio Ready</div>
                        <div className="text-lg font-bold text-violet-300">
                          {qcReport.metrics.synthesizedSceneCount}/{qcReport.metrics.totalSceneCount}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {qcReport.issues.map((iss) => (
                        <div
                          key={iss.id}
                          className={`rounded-xl border px-3 py-2 text-xs ${
                            iss.severity === 'pass'
                              ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
                              : iss.severity === 'error'
                              ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                              : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                          }`}
                        >
                          <strong className="uppercase">{iss.category}:</strong> {iss.message}
                        </div>
                      ))}
                    </div>

                    {qcReport.aiContinuityNotes && (
                      <div className="rounded-xl border border-violet-500/30 bg-[#0B1020] p-4">
                        <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-violet-300">
                          Editorial Review Notes
                        </h4>
                        <div className="whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                          {qcReport.aiContinuityNotes}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
