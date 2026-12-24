import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Film,
  HardDrive,
  History,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Loader2,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCircle2,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from './Navbar';
import { AiVideoGeneratorPanel } from './AiVideoGeneratorPanel';
import { LocalImageCanvasStudio } from './open-studio/LocalImageCanvasStudio';
import { LocalAvatarStudio } from './open-studio/LocalAvatarStudio';
import { LocalVoiceAudioStudio } from './open-studio/LocalVoiceAudioStudio';
import {
  isWorkerOnlineForBackend,
  type DispatchJobPayload,
  type OpenAdminOverview,
  type OpenCatalogResponse,
  type OpenJobRecord,
} from './open-studio/types';

type StudioTab =
  | 'overview'
  | 'image'
  | 'video'
  | 'avatar'
  | 'voice'
  | 'editors'
  | 'models'
  | 'jobs'
  | 'admin';

interface OpenCreationStudioProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

export function OpenCreationStudio({ onNavigate, onOpenAuth }: OpenCreationStudioProps) {
  const { firebaseUser, isAdmin, getIdToken } = useAuth();
  const [activeTab, setActiveTab] = useState<StudioTab>('overview');
  const [catalog, setCatalog] = useState<OpenCatalogResponse | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [jobs, setJobs] = useState<OpenJobRecord[]>([]);
  const [remainingCredits, setRemainingCredits] = useState<number>(40);
  const [loadingJobs, setLoadingJobs] = useState(false);

  const [adminOverview, setAdminOverview] = useState<OpenAdminOverview | null>(null);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [creditUid, setCreditUid] = useState('');
  const [creditValue, setCreditValue] = useState('250');

  // Video tab ComfyUI worker dispatch
  const [videoGpuModel, setVideoGpuModel] = useState('wan-2.2-ti2v');
  const [videoPrompt, setVideoPrompt] = useState('Slow cinematic dolly shot across a sunlit modern tech studio');
  const [videoDuration, setVideoDuration] = useState(5);
  const [videoAspect, setVideoAspect] = useState('16:9');
  const [videoDispatching, setVideoDispatching] = useState(false);
  const [videoJobResult, setVideoJobResult] = useState<OpenJobRecord | null>(null);

  // Model library search/filter
  const [modelSearch, setModelSearch] = useState('');
  const [modelCategory, setModelCategory] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [toast, setToast] = useState<{ kind: 'info' | 'error' | 'ok'; text: string } | null>(null);

  const showToast = (kind: 'info' | 'error' | 'ok', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 4500);
  };

  const fetchCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const resp = await fetch('/api/open-ai/catalog');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as OpenCatalogResponse;
      setCatalog(data);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Unable to reach /api/open-ai/catalog');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  const fetchJobs = useCallback(async () => {
    if (!firebaseUser) {
      setJobs([]);
      return;
    }
    setLoadingJobs(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/open-ai/jobs', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as { jobs: OpenJobRecord[]; remainingCredits: number };
      setJobs(data.jobs || []);
      if (typeof data.remainingCredits === 'number') setRemainingCredits(data.remainingCredits);
    } finally {
      setLoadingJobs(false);
    }
  }, [firebaseUser, getIdToken]);

  const fetchAdminOverview = useCallback(async () => {
    if (!firebaseUser || !isAdmin) return;
    setLoadingAdmin(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/open-ai/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as OpenAdminOverview;
      setAdminOverview(data);
    } finally {
      setLoadingAdmin(false);
    }
  }, [firebaseUser, isAdmin, getIdToken]);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    if (firebaseUser) fetchJobs();
  }, [firebaseUser, fetchJobs]);

  useEffect(() => {
    if (activeTab === 'admin' && isAdmin) fetchAdminOverview();
  }, [activeTab, isAdmin, fetchAdminOverview]);

  const handleDispatchJob = async (payload: DispatchJobPayload): Promise<OpenJobRecord | null> => {
    if (!firebaseUser) {
      showToast('info', 'Please sign in to queue self-hosted GPU worker jobs.');
      onOpenAuth('login');
      return null;
    }
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/open-ai/jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json()) as { job?: OpenJobRecord; error?: string };
      if (!resp.ok && resp.status !== 202) {
        showToast('error', data.error || `Request failed (${resp.status})`);
        return null;
      }
      const job = data.job || null;
      if (job) {
        setJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
        if (job.status === 'worker_offline') {
          showToast('info', 'Worker offline — recorded honestly without faking output. Use Local Browser tools or start /self-hosted/ GPU workers.');
        } else {
          showToast('ok', `Job queued (${job.status}).`);
        }
      }
      return job;
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to submit job.');
      return null;
    }
  };

  const handlePollJob = async (jobId: string) => {
    if (!firebaseUser) return;
    const token = await getIdToken();
    const resp = await fetch(`/api/open-ai/jobs/${encodeURIComponent(jobId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) return;
    const data = (await resp.json()) as { job: OpenJobRecord };
    setJobs((prev) => prev.map((j) => (j.id === jobId ? data.job : j)));
  };

  const handleDeleteJob = async (jobId: string) => {
    if (!firebaseUser) return;
    const token = await getIdToken();
    const resp = await fetch(`/api/open-ai/jobs/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (resp.ok) {
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
      showToast('ok', 'Job removed.');
    }
  };

  const handleDeleteAllMyData = async () => {
    if (!firebaseUser) return;
    const token = await getIdToken();
    const resp = await fetch('/api/open-ai/my-data', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (resp.ok) {
      setJobs([]);
      showToast('ok', 'All your open-inference jobs and consent records were deleted.');
    }
  };

  const handleToggleModelAdmin = async (modelId: string, enabled: boolean) => {
    const token = await getIdToken();
    const resp = await fetch('/api/open-ai/admin/models/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ modelId, enabled }),
    });
    if (resp.ok) {
      showToast('ok', `${modelId} ${enabled ? 'enabled' : 'disabled'}.`);
      fetchAdminOverview();
      fetchCatalog();
    }
  };

  const handleSetCreditsAdmin = async () => {
    if (!creditUid.trim()) return;
    const token = await getIdToken();
    const resp = await fetch('/api/open-ai/admin/credits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ uid: creditUid.trim(), credits: Number(creditValue) || 0 }),
    });
    if (resp.ok) {
      showToast('ok', 'User credit override saved.');
      setCreditUid('');
      fetchAdminOverview();
    } else {
      const d = (await resp.json().catch(() => ({}))) as { error?: string };
      showToast('error', d.error || 'Failed to update credits.');
    }
  };

  const copyCommand = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const models = catalog?.models || [];
  const workers = catalog?.workers || [];
  const plans = catalog?.plans || [];
  const onlineWorkersCount = workers.filter((w) => w.online).length;
  const localModelsCount = models.filter((m) => m.inferenceBackend === 'browser_canvas').length;
  const comfyOnline = isWorkerOnlineForBackend(workers, 'comfyui');

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return models.filter((m) => {
      if (modelCategory !== 'all' && m.category !== modelCategory) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.license.toLowerCase().includes(q) ||
        m.family.toLowerCase().includes(q) ||
        m.supportsWorkflows.some((w) => w.toLowerCase().includes(q))
      );
    });
  }, [models, modelCategory, modelSearch]);

  const tabs: Array<{ id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'image', label: 'Image Studio', icon: ImageIcon },
    { id: 'video', label: 'Video Studio', icon: Film },
    { id: 'avatar', label: 'Avatar Studio', icon: UserCircle2 },
    { id: 'voice', label: 'Voice & Audio', icon: Volume2 },
    { id: 'editors', label: 'Photo & Video Editors', icon: Layers },
    { id: 'models', label: 'Model Library', icon: Database },
    { id: 'jobs', label: 'Jobs & History', icon: History },
    ...(isAdmin ? [{ id: 'admin' as StudioTab, label: 'Admin Workers', icon: Shield }] : []),
  ];

  const handleDispatchVideoGpu = async () => {
    setVideoDispatching(true);
    try {
      const job = await handleDispatchJob({
        modelId: videoGpuModel,
        workflow: 'text_to_video',
        prompt: videoPrompt,
        aspectRatio: videoAspect,
        durationSec: videoDuration,
      });
      setVideoJobResult(job);
    } finally {
      setVideoDispatching(false);
    }
  };

  return (
    <div className="min-h-full w-full bg-slate-50 dark:bg-[#080D1A] text-slate-900 dark:text-white px-4 sm:px-6 py-5 space-y-5">
      {/* Header Banner */}
      <div className="rounded-3xl border border-[#8055F7]/25 bg-gradient-to-br from-[#080D1A] via-[#131B35] to-[#1E1338] text-white p-5 sm:p-6 shadow-xl relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-[#16C7DF]/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-20 -bottom-24 w-72 h-72 rounded-full bg-[#8055F7]/25 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex flex-wrap items-center gap-2 text-[11px] font-bold tracking-wide">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                ZERO PAID AI API KEYS
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#16C7DF]/20 text-[#7CE8F7] border border-[#16C7DF]/30">
                LOCAL BROWSER + SELF-HOSTED GPU
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              M2M AI Ultimate — Open Creation Studio
            </h1>
            <p className="text-sm text-[#C8D0E0] max-w-3xl">
              Generate images, animate videos, preview talking avatars, synthesize multilingual speech, and edit media with zero OpenAI, Gemini, Runway, Kling, Sora, or ElevenLabs API keys.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={fetchCatalog}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingCatalog ? 'animate-spin' : ''}`} />
              Refresh Workers
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'tool', toolId: 'studio' })}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#8055F7] to-[#16C7DF] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg shadow-[#8055F7]/25"
            >
              Open Full Editor Suite
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Inline Toast */}
      {toast && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-medium border flex items-center justify-between gap-2 ${
            toast.kind === 'error'
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-200'
              : toast.kind === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="text-[11px] opacity-75 hover:opacity-100">
            Dismiss
          </button>
        </div>
      )}

      {/* Horizontal Tab Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all border ${
                active
                  ? 'bg-gradient-to-r from-[#8055F7] to-[#16C7DF] text-white border-transparent shadow-md shadow-[#8055F7]/20'
                  : 'bg-white dark:bg-[#0D1426] text-slate-600 dark:text-[#A4ADC2] border-slate-200 dark:border-white/10 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {catalogError && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          Unable to load backend catalog ({catalogError}). Local browser tools still work offline.
        </div>
      )}

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Status KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4">
              <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-[#A4ADC2]">Local Browser Engines</div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-300">{localModelsCount} Ready</div>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#A4ADC2]">Canvas, Motion Video, Avatar &amp; Web Speech work offline.</p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4">
              <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-[#A4ADC2]">Self-Hosted GPU Workers</div>
              <div className={`mt-1 text-2xl font-extrabold ${onlineWorkersCount > 0 ? 'text-[#16C7DF]' : 'text-amber-600 dark:text-amber-300'}`}>
                {onlineWorkersCount} / {workers.length || 5} Online
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#A4ADC2]">
                {onlineWorkersCount > 0 ? 'Connected directly with zero API keys.' : 'Connect workers via /self-hosted/docker-compose.yml.'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4">
              <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-[#A4ADC2]">Open Model Catalog</div>
              <div className="mt-1 text-2xl font-extrabold text-[#8055F7]">{models.length || 16} Models</div>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#A4ADC2]">FLUX, SDXL, Wan 2.2, LTX, Hunyuan, MuseTalk, Kokoro.</p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4">
              <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-[#A4ADC2]">Monthly GPU Credit Balance</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">{firebaseUser ? `${remainingCredits} cr` : 'Sign In'}</div>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#A4ADC2]">Local browser studios always cost 0 credits.</p>
            </div>
          </div>

          {/* Honest Infrastructure Notice */}
          <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/5 dark:bg-[#16C7DF]/10 p-4 flex items-start gap-3">
            <Server className="w-5 h-5 text-[#16C7DF] shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed text-slate-700 dark:text-[#C8D0E0] space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">
                Transparent Architecture — Local Browser vs Self-Hosted GPU Inference
              </p>
              <p>
                Cloud web previews do not include GPUs for FLUX, SDXL, Wan 2.2, or MuseTalk weights. M2M AI never fakes AI output: GPU-only models clearly show <strong>WORKER OFFLINE</strong> until you attach your own NVIDIA GPU host using the included <code>/self-hosted/</code> deployment kit. Meanwhile, every <strong>Local Browser (Free)</strong> studio runs right now at zero cost.
              </p>
            </div>
          </div>

          {/* Studio Launch Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[
              {
                tab: 'image' as StudioTab,
                title: 'Image Generation & Photo Edit',
                badge: 'LOCAL FREE + COMFYUI',
                desc: 'Procedural studio canvas, photo filters, chroma background cutout, 1.5x HD upscale, batch 1–4, PNG/JPG/WebP export, plus SDXL/FLUX worker dispatch.',
                icon: ImageIcon,
                accent: 'from-[#8055F7] to-indigo-500',
              },
              {
                tab: 'video' as StudioTab,
                title: 'Video Generation Studio',
                badge: 'LOCAL FREE + WAN 2.2 / LTX',
                desc: 'Animate text prompts or product photos into video ads using the Free Motion Canvas + WebAudio renderer, plus Wan 2.2 / LTX-Video / HunyuanVideo worker dispatch.',
                icon: Film,
                accent: 'from-[#16C7DF] to-blue-500',
              },
              {
                tab: 'avatar' as StudioTab,
                title: 'Talking Avatar Studio',
                badge: 'LOCAL FREE + MUSETALK',
                desc: 'Upload a portrait or use the studio presenter with live speech-synced animation and WebM export, plus consent-gated MuseTalk 1.5 / LivePortrait worker jobs.',
                icon: UserCircle2,
                accent: 'from-fuchsia-500 to-[#8055F7]',
              },
              {
                tab: 'voice' as StudioTab,
                title: 'Voice, TTS & Subtitles',
                badge: 'LOCAL FREE + KOKORO / WHISPER',
                desc: 'Multilingual browser Web Speech synthesizer (English, Hindi & global voices), live microphone recorder, SRT subtitle export, and Kokoro/Piper/Whisper dispatch.',
                icon: Volume2,
                accent: 'from-emerald-500 to-[#16C7DF]',
              },
              {
                tab: 'editors' as StudioTab,
                title: 'Photo & Video Editor Suite',
                badge: 'FULL M2M STUDIO',
                desc: 'Launch M2M AI’s existing layer photo editor, multi-track video timeline, color grading, audio mixer, and export center directly.',
                icon: Layers,
                accent: 'from-amber-500 to-rose-500',
              },
              {
                tab: 'models' as StudioTab,
                title: 'Open-Source Model Library',
                badge: 'LICENSES & VRAM',
                desc: 'Browse all 16 models with commercial-use badges, minimum VRAM/disk specs, estimated GPU costs, and copyable Hugging Face download commands.',
                icon: Database,
                accent: 'from-slate-600 to-slate-800',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.tab}
                  type="button"
                  onClick={() => setActiveTab(card.tab)}
                  className="text-left rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-5 hover:border-[#8055F7]/50 transition-all group space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${card.accent} flex items-center justify-center text-white shadow-md`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-[#C8D0E0]">
                      {card.badge}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-[#8055F7] dark:group-hover:text-[#16C7DF] transition-colors">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-[#A4ADC2] leading-relaxed">
                      {card.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Transparent Plan Allowances */}
          {plans.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Transparent Credit Plans (Zero Misleading “Unlimited GPU” Claims)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#A4ADC2]">
                    Calibrated to self-hosted GPU unit costs for sustainable Free, Basic, Pro, and Ultimate tiers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'billing' })}
                  className="text-xs font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:underline inline-flex items-center gap-1"
                >
                  Manage Subscription <ExternalLink className="w-3 h-3" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {plans.map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080D1A] p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold tracking-wide text-[#8055F7] dark:text-[#16C7DF]">{p.name}</span>
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        ₹{p.monthlyInr}/mo
                      </span>
                    </div>
                    <div className="text-lg font-extrabold text-slate-900 dark:text-white">{p.monthlyCredits} credits/mo</div>
                    <div className="text-[11px] text-slate-500 dark:text-[#A4ADC2]">
                      Up to {p.maxResolution} • {p.maxVideoSeconds}s clip • {p.queuePriority} queue
                    </div>
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-300">
                      Est. max GPU cost: ${p.estimatedMaxGpuCostUsdPerMonth.toFixed(2)}/mo
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* IMAGE STUDIO TAB */}
      {activeTab === 'image' && (
        <LocalImageCanvasStudio
          models={models}
          workers={workers}
          onDispatchJob={handleDispatchJob}
        />
      )}

      {/* VIDEO STUDIO TAB */}
      {activeTab === 'video' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Server className="w-4 h-4 text-[#16C7DF]" />
                  Self-Hosted Open Video Workers (Wan 2.2 / LTX-Video / HunyuanVideo)
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#A4ADC2]">
                  Dispatches directly to your ComfyUI video worker when online; honestly marks jobs offline otherwise.
                </p>
              </div>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${comfyOnline ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'}`}>
                {comfyOnline ? 'WORKER ONLINE' : 'WORKER OFFLINE'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="text"
                value={videoPrompt}
                onChange={(e) => setVideoPrompt(e.target.value)}
                placeholder="Describe motion, camera pan, lighting, and subject..."
                className="md:col-span-5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <select
                value={videoGpuModel}
                onChange={(e) => setVideoGpuModel(e.target.value)}
                className="md:col-span-3 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                {models
                  .filter((m) => m.category === 'video' && m.inferenceBackend === 'comfyui')
                  .map((m) => (
                    <option key={m.id} value={m.id}>{m.name} ({m.creditCost} cr)</option>
                  ))}
              </select>
              <select
                value={videoAspect}
                onChange={(e) => setVideoAspect(e.target.value)}
                className="md:col-span-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
                <option value="1:1">1:1</option>
              </select>
              <input
                type="number"
                min={2}
                max={30}
                value={videoDuration}
                onChange={(e) => setVideoDuration(Number(e.target.value) || 5)}
                className="md:col-span-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2 py-2 text-xs text-slate-900 dark:text-white"
                title="Duration in seconds"
              />
              <button
                type="button"
                disabled={videoDispatching}
                onClick={handleDispatchVideoGpu}
                className="md:col-span-2 rounded-xl bg-gradient-to-r from-[#8055F7] to-[#16C7DF] text-white text-xs font-semibold px-3 py-2 inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                {videoDispatching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
                Queue GPU
              </button>
            </div>

            {videoJobResult && (
              <div className="rounded-xl p-2.5 text-xs border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200">
                <strong className="uppercase">{videoJobResult.status.replace('_', ' ')}:</strong>{' '}
                {videoJobResult.errorMessage || `Video job ${videoJobResult.id} dispatched.`}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Built-in Free Motion Canvas + WebAudio Renderer (Works Right Now)
              </span>
              <span className="text-[11px] text-slate-500 dark:text-[#A4ADC2]">Zero API Keys</span>
            </div>
            <AiVideoGeneratorPanel onOpenAuth={onOpenAuth} />
          </div>
        </div>
      )}

      {/* AVATAR STUDIO TAB */}
      {activeTab === 'avatar' && (
        <LocalAvatarStudio
          models={models}
          workers={workers}
          onDispatchJob={handleDispatchJob}
        />
      )}

      {/* VOICE & AUDIO TAB */}
      {activeTab === 'voice' && (
        <LocalVoiceAudioStudio
          models={models}
          workers={workers}
          onDispatchJob={handleDispatchJob}
        />
      )}

      {/* PHOTO & VIDEO EDITORS TAB */}
      {activeTab === 'editors' && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                M2M Full Photo, Video, Color &amp; Audio Editor Suite
              </h2>
              <p className="text-sm text-slate-500 dark:text-[#A4ADC2] max-w-2xl">
                Inspired by CapCut, DaVinci Resolve, and Adobe Firefly workflows — already built inside M2M AI Studio with local canvas rendering and zero paid third-party APIs required.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'tool', toolId: 'studio' })}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-[#8055F7] to-[#16C7DF] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 shadow-lg shadow-[#8055F7]/20"
            >
              Launch M2M Studio Workspace
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { title: 'Layer Photo Editor', desc: 'Non-destructive canvas layers, retouch, filters, text & PNG/JPG/WebP export.' },
              { title: 'Multi-Track Video Editor', desc: 'Clip timeline, trims, transitions, speed controls & social aspect presets.' },
              { title: 'Color Grading Lab', desc: 'Exposure, contrast, highlights, shadows, LUT-style tone curves & scopes.' },
              { title: 'Audio DAW & Export', desc: 'Track levels, fades, EQ shaping, voiceover sync & WebM/MP4 export.' },
            ].map((item) => (
              <div key={item.title} className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080D1A] p-4 space-y-1">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">{item.title}</h3>
                <p className="text-xs text-slate-500 dark:text-[#A4ADC2]">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODEL LIBRARY TAB */}
      {activeTab === 'models' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder="Search models, licenses (Apache-2.0, MIT), or workflows..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] text-xs text-slate-900 dark:text-white"
              />
            </div>
            <select
              value={modelCategory}
              onChange={(e) => setModelCategory(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] px-3 py-2.5 text-xs text-slate-900 dark:text-white"
            >
              <option value="all">All Categories</option>
              <option value="image">Image</option>
              <option value="video">Video</option>
              <option value="avatar">Avatar &amp; Lip-Sync</option>
              <option value="voice_tts">Voice TTS</option>
              <option value="voice_stt">Speech-to-Text</option>
              <option value="llm">Creative LLM</option>
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredModels.map((m) => {
              const online = isWorkerOnlineForBackend(workers, m.inferenceBackend);
              const isLocal = m.inferenceBackend === 'browser_canvas';
              return (
                <div
                  key={m.id}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{m.name}</h3>
                      <p className="text-[11px] text-slate-500 dark:text-[#A4ADC2]">
                        {m.family} • v{m.version} • {m.license}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isLocal
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : online
                              ? 'bg-[#16C7DF]/15 text-[#0B8294] dark:text-[#7CE8F7]'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {isLocal ? 'LOCAL BROWSER (FREE)' : online ? 'SELF-HOSTED ONLINE' : 'WORKER OFFLINE'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          m.commercialSafe
                            ? 'bg-blue-500/10 text-blue-600 dark:text-blue-300'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                        }`}
                      >
                        {m.commercialSafe ? 'Commercial OK' : 'Non-Commercial / Verify'}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-[#C8D0E0]">{m.licenseNote}</p>

                  <div className="flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-[#A4ADC2]">
                    <span className="inline-flex items-center gap-1"><Cpu className="w-3.5 h-3.5" /> {m.vramGbMin}–{m.vramGbRecommended} GB VRAM</span>
                    <span className="inline-flex items-center gap-1"><HardDrive className="w-3.5 h-3.5" /> {m.diskGb} GB disk</span>
                    <span>{m.creditCost === 0 ? '0 credits' : `${m.creditCost} credits/run (~$${m.estimatedGpuCostUsdPerRun})`}</span>
                  </div>

                  <div className="rounded-xl bg-slate-950 text-slate-200 p-2.5 text-[11px] font-mono flex items-start justify-between gap-2">
                    <span className="break-all">{m.downloadCommand}</span>
                    <button
                      type="button"
                      onClick={() => copyCommand(m.id, m.downloadCommand)}
                      className="shrink-0 p-1 rounded hover:bg-white/10"
                      title="Copy command"
                    >
                      {copiedId === m.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* JOBS & HISTORY TAB */}
      {activeTab === 'jobs' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Inference Queue &amp; Generation History</h2>
              <p className="text-xs text-slate-500 dark:text-[#A4ADC2]">
                Remaining monthly credits: <strong>{remainingCredits}</strong>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchJobs}
                disabled={!firebaseUser || loadingJobs}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingJobs ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {firebaseUser && (
                <button
                  type="button"
                  onClick={handleDeleteAllMyData}
                  className="px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete All My Data
                </button>
              )}
            </div>
          </div>

          {!firebaseUser ? (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-8 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-[#A4ADC2]">
                Sign in to view your queued GPU worker jobs, credit usage, and privacy controls.
              </p>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#8055F7] to-[#16C7DF] text-white text-xs font-bold"
              >
                Sign In
              </button>
            </div>
          ) : jobs.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-8 text-center text-xs text-slate-500 dark:text-[#A4ADC2]">
              No self-hosted inference jobs submitted yet.
            </div>
          ) : (
            <div className="space-y-3">
              {jobs.map((job) => (
                <div
                  key={job.id}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">{job.modelName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          job.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : job.status === 'worker_offline'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : job.status === 'failed'
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                                : 'bg-[#16C7DF]/15 text-[#0B8294] dark:text-[#7CE8F7]'
                        }`}
                      >
                        {job.status.replace('_', ' ')}
                      </span>
                      <span className="text-[10px] text-slate-400">{new Date(job.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-[#C8D0E0] truncate">{job.prompt}</p>
                    {job.errorMessage && <p className="text-[11px] text-amber-700 dark:text-amber-300">{job.errorMessage}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {job.status === 'processing' && (
                      <button
                        type="button"
                        onClick={() => handlePollJob(job.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-[11px] font-semibold"
                      >
                        Check Status
                      </button>
                    )}
                    {job.outputUrl && job.status === 'completed' && (
                      <a
                        href={job.outputUrl}
                        download={`m2m-${job.id}`}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteJob(job.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                      title="Delete job"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ADMIN WORKERS TAB */}
      {activeTab === 'admin' && isAdmin && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#8055F7]" />
              Admin GPU Workers, Model Controls &amp; Safety Flags
            </h2>
            <button
              type="button"
              onClick={fetchAdminOverview}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAdmin ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {/* Worker Health Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(adminOverview?.workers || workers).map((w) => (
              <div key={w.id} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">{w.label}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${w.online ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'}`}>
                    {w.online ? 'ONLINE' : w.configured ? 'UNREACHABLE' : 'UNCONFIGURED'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-[#A4ADC2] font-mono">{w.envVar}</p>
                <p className="text-[11px] text-slate-600 dark:text-[#C8D0E0]">{w.detail}</p>
                <div className="flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-[#A4ADC2] pt-1">
                  {w.latencyMs !== null && <span>Latency: {w.latencyMs}ms</span>}
                  {w.vramFreeGb != null && w.vramTotalGb != null && (
                    <span>VRAM: {w.vramFreeGb}/{w.vramTotalGb} GB free</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {adminOverview && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-3">
                  <div className="text-[10px] uppercase text-slate-500">Total Jobs</div>
                  <div className="text-xl font-extrabold">{adminOverview.stats.totalJobs}</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-3">
                  <div className="text-[10px] uppercase text-slate-500">Completed / Offline</div>
                  <div className="text-xl font-extrabold">{adminOverview.stats.completedJobs} / {adminOverview.stats.offlineJobs}</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-3">
                  <div className="text-[10px] uppercase text-slate-500">Est. GPU Spend</div>
                  <div className="text-xl font-extrabold">${adminOverview.stats.estimatedGpuSpendUsd.toFixed(3)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-3">
                  <div className="text-[10px] uppercase text-slate-500">Safety Flags</div>
                  <div className="text-xl font-extrabold text-amber-500">{adminOverview.stats.abuseFlagsCount}</div>
                </div>
              </div>

              {/* Admin Credit Override */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 flex flex-col sm:flex-row gap-2 items-end">
                <label className="flex-1 w-full text-xs space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-[#A4ADC2]">User UID</span>
                  <input
                    type="text"
                    value={creditUid}
                    onChange={(e) => setCreditUid(e.target.value)}
                    placeholder="Firebase user UID"
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-3 py-2 text-xs"
                  />
                </label>
                <label className="w-full sm:w-36 text-xs space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-[#A4ADC2]">Credits Override</span>
                  <input
                    type="number"
                    value={creditValue}
                    onChange={(e) => setCreditValue(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-3 py-2 text-xs"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleSetCreditsAdmin}
                  className="px-4 py-2 rounded-lg bg-[#8055F7] text-white text-xs font-semibold shrink-0"
                >
                  Apply Credits
                </button>
              </div>

              {/* Model Enable / Disable Toggles */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-[#A4ADC2]">
                  Model Availability Toggles
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {models.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleToggleModelAdmin(m.id, !m.enabledByAdmin)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs flex items-center justify-between gap-2 ${
                        m.enabledByAdmin
                          ? 'border-emerald-500/25 bg-emerald-500/5'
                          : 'border-rose-500/30 bg-rose-500/5 opacity-75'
                      }`}
                    >
                      <span className="truncate font-semibold">{m.name}</span>
                      <span className={`inline-flex items-center gap-1 text-[10px] font-bold shrink-0 ${m.enabledByAdmin ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'}`}>
                        {m.enabledByAdmin ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                        {m.enabledByAdmin ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
