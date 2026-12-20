import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HardDrive,
  Loader2,
  RefreshCw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import {
  STORY_LANGUAGES,
  type StoryAudioJobSnapshot,
  type StoryPlanTier,
} from '../../../shared/storyverseCatalog';
import { auth } from '../../lib/firebase';
import {
  fetchStoryverseConfig,
  listModerationQueueAdmin,
  saveStoryverseConfigAdmin,
  updateModerationItemAdmin,
  type StoryverseConfigDoc,
  type StoryverseModerationRecord,
} from '../../lib/storyverseFirestore';

interface AdminOverviewResponse {
  capabilities: {
    providers: Array<{
      id: string;
      name: string;
      category: string;
      model: string;
      configured: boolean;
      status: string;
      note: string;
    }>;
    storageNote: string;
  };
  stats: {
    totalAudioJobs: number;
    runningJobs: number;
    completedJobs: number;
    failedOrPartialJobs: number;
    cachedAssetsCount: number;
    cachedStorageMb: number;
    storageCapMb: number;
    recentUsageEvents: number;
    totalEstimatedCostUsd: number;
  };
  providerTotals: Record<string, { requests: number; chars: number; costUsd: number }>;
  jobs: StoryAudioJobSnapshot[];
  usageHistory: Array<{
    id: string;
    userEmail: string;
    action: string;
    provider: string;
    model: string;
    charsProcessed: number;
    estimatedCostUsd: number;
    status: string;
    createdAt: string;
  }>;
}

export const StoryVerseAdminPanel: React.FC = () => {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [config, setConfig] = useState<StoryverseConfigDoc | null>(null);
  const [moderation, setModeration] = useState<StoryverseModerationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Sign in with an admin account to load StoryVerse telemetry.');
      const [ovRes, cfg, mod] = await Promise.all([
        fetch('/api/storyverse/admin/overview', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetchStoryverseConfig(),
        listModerationQueueAdmin(),
      ]);
      if (!ovRes.ok) {
        const body = (await ovRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Could not load StoryVerse admin overview.');
      }
      setOverview((await ovRes.json()) as AdminOverviewResponse);
      setConfig(cfg);
      setModeration(mod);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin load error.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveConfig = async () => {
    if (!config) return;
    setSaving(true);
    setNotice(null);
    try {
      await saveStoryverseConfigAdmin(config);
      setNotice('StoryVerse plan quotas and feature flags saved to Firestore.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save config.');
    } finally {
      setSaving(false);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch(`/api/storyverse/admin/retry-job/${encodeURIComponent(jobId)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Retry failed or job no longer cached.');
      setNotice(`Queued retry for job ${jobId}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Job retry failed.');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-sm text-slate-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-violet-400" />
        Loading M2M StoryVerse Admin Analytics...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">M2M StoryVerse AI — Studio Administration</h2>
          <p className="text-xs text-slate-400">
            Manage subscription quotas, API provider health, audio synthesis jobs, storage cache, language support, and moderation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      {overview && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Audio Jobs</div>
            <div className="mt-1 text-2xl font-bold text-white">{overview.stats.totalAudioJobs}</div>
            <div className="mt-1 text-[11px] text-slate-400">
              {overview.stats.runningJobs} running · {overview.stats.failedOrPartialJobs} partial/failed
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Estimated API Spend</div>
            <div className="mt-1 text-2xl font-bold text-amber-300">
              ${overview.stats.totalEstimatedCostUsd.toFixed(4)}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              {overview.stats.recentUsageEvents} tracked session events
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
              <HardDrive className="h-3.5 w-3.5 text-cyan-400" /> Rolling WAV Cache
            </div>
            <div className="mt-1 text-2xl font-bold text-cyan-300">
              {overview.stats.cachedStorageMb} MB
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Cap: {overview.stats.storageCapMb} MB ({overview.stats.cachedAssetsCount} files)
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Languages</div>
            <div className="mt-1 text-2xl font-bold text-violet-300">{STORY_LANGUAGES.length}</div>
            <div className="mt-1 text-[11px] text-slate-400">
              {STORY_LANGUAGES.filter((l) => l.ttsSupport === 'verified').length} verified TTS ·{' '}
              {STORY_LANGUAGES.filter((l) => l.ttsSupport === 'experimental').length} exp.
            </div>
          </div>
        </div>
      )}

      {/* Provider Status */}
      {overview && (
        <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4">
          <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
            <Cpu className="h-4 w-4 text-violet-400" /> AI & Audio Providers
          </h3>
          <div className="grid gap-2.5 md:grid-cols-2">
            {overview.capabilities.providers.map((p) => (
              <div
                key={p.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-[#0B1020]/70 p-3"
              >
                <div>
                  <div className="text-xs font-semibold text-white">{p.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{p.note}</div>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    p.configured
                      ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                      : 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {p.configured ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                  {p.configured ? 'Active' : 'Optional / Unset'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Editable Plan Limits */}
      {config && (
        <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Subscription Plans & Quotas (Revenue & Cost Control)
              </h3>
              <p className="text-[11px] text-slate-400">
                External AI/TTS generation carries real per-token/per-character API costs; tune monthly limits conservatively.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveConfig()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Plan Config
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {(['free', 'basic', 'pro', 'ultimate'] as StoryPlanTier[]).map((tier) => {
              const p = config.plans[tier];
              return (
                <div key={tier} className="rounded-xl border border-white/10 bg-[#0B1020]/75 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{p.label}</span>
                    <span className="text-amber-300">₹{p.monthlyPriceInr}/mo</span>
                  </div>
                  <label className="block text-[11px] text-slate-400">
                    Episodes / mo
                    <input
                      type="number"
                      value={p.episodesPerMonth}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          plans: {
                            ...config.plans,
                            [tier]: { ...p, episodesPerMonth: Math.max(0, Number(e.target.value) || 0) },
                          },
                        })
                      }
                      className="mt-0.5 w-full rounded-lg border border-white/10 bg-[#11182C] px-2 py-1 text-white"
                    />
                  </label>
                  <label className="block text-[11px] text-slate-400">
                    Audio Scenes / mo
                    <input
                      type="number"
                      value={p.audioScenesPerMonth}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          plans: {
                            ...config.plans,
                            [tier]: { ...p, audioScenesPerMonth: Math.max(0, Number(e.target.value) || 0) },
                          },
                        })
                      }
                      className="mt-0.5 w-full rounded-lg border border-white/10 bg-[#11182C] px-2 py-1 text-white"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={p.multilingualEnabled}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          plans: {
                            ...config.plans,
                            [tier]: { ...p, multilingualEnabled: e.target.checked },
                          },
                        })
                      }
                    />
                    Multilingual Enabled
                  </label>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-6 pt-2 text-xs text-slate-300">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={config.matureRomanceEnabled}
                onChange={(e) => setConfig({ ...config, matureRomanceEnabled: e.target.checked })}
              />
              Allow 18+ Mature Romance Engine
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={config.multilingualEnabled}
                onChange={(e) => setConfig({ ...config, multilingualEnabled: e.target.checked })}
              />
              Global Multilingual Translation Active
            </label>
          </div>
        </div>
      )}

      {/* Audio Jobs Queue */}
      {overview && (
        <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-300">
            Recent Audio Synthesis Jobs ({overview.jobs.length})
          </h3>
          {overview.jobs.length === 0 ? (
            <p className="text-xs text-slate-500">No synthesis jobs recorded in this server session yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Title</th>
                    <th className="py-2 pr-3">Lang</th>
                    <th className="py-2 pr-3">Progress</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Est. Cost</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-200">
                  {overview.jobs.map((j) => (
                    <tr key={j.id}>
                      <td className="py-2 pr-3 font-medium">{j.title}</td>
                      <td className="py-2 pr-3 uppercase">{j.languageCode}</td>
                      <td className="py-2 pr-3">
                        {j.completedScenes}/{j.totalScenes}
                      </td>
                      <td className="py-2 pr-3 capitalize">{j.status}</td>
                      <td className="py-2 pr-3">${j.estimatedCostUsd.toFixed(4)}</td>
                      <td className="py-2">
                        {j.failedScenes > 0 && j.status !== 'running' && (
                          <button
                            type="button"
                            onClick={() => void handleRetryJob(j.id)}
                            className="rounded-lg border border-amber-500/35 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-200"
                          >
                            Retry Failed
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Moderation Queue */}
      <div className="rounded-2xl border border-white/10 bg-[#11182C] p-4">
        <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
          <ShieldAlert className="h-4 w-4 text-rose-400" /> Content Safety Moderation Queue
        </h3>
        {moderation.length === 0 ? (
          <p className="text-xs text-slate-500">Queue is clear — no flagged StoryVerse scripts.</p>
        ) : (
          <div className="space-y-2">
            {moderation.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B1020]/70 p-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-white">Script: {m.scriptId}</div>
                  <div className="text-slate-400">{m.reason}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await updateModerationItemAdmin(m.id, 'approved', 'Reviewed by admin');
                      await loadAll();
                    }}
                    className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateModerationItemAdmin(m.id, 'removed', 'Removed by admin policy');
                      await loadAll();
                    }}
                    className="rounded-lg bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-300"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
