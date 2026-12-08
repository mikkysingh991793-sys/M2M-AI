import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from './Navbar';
import {
  getTodayUtcDate,
  revokeApiKeyMetadata,
  saveApiKeyMetadata,
  subscribeToUserApiKeys,
  subscribeToUserSubscriptions,
  type ApiKeyRecord,
  type SubscriptionRecord,
} from '../lib/firestoreService';

interface DeveloperApiKeysSectionProps {
  subscriptions?: SubscriptionRecord[];
  onNavigate?: (route: AppRoute) => void;
  onOpenAuth?: (mode: 'login' | 'signup') => void;
}

export function DeveloperApiKeysSection({
  subscriptions,
  onNavigate,
  onOpenAuth,
}: DeveloperApiKeysSectionProps) {
  const { firebaseUser, userProfile, isVerified, getIdToken } = useAuth();
  const [internalSubs, setInternalSubs] = useState<SubscriptionRecord[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>([]);
  const [keyName, setKeyName] = useState('M2M App Builder Key');
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [newlyMintedSecret, setNewlyMintedSecret] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Live API Key Test Console
  const [testApiKey, setTestApiKey] = useState('');
  const [testPrompt, setTestPrompt] = useState(
    'Create a clean 1-line greeting function in TypeScript and explain it.'
  );
  const [testingStatus, setTestingStatus] = useState(false);
  const [testingGenerate, setTestingGenerate] = useState(false);
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const uid = firebaseUser?.uid || '';
  const hasExternalSubscriptions = subscriptions !== undefined;

  useEffect(() => {
    if (!uid || !isVerified) return;
    const unsubKeys = subscribeToUserApiKeys(uid, setApiKeys);
    if (hasExternalSubscriptions) {
      return () => unsubKeys();
    }
    const unsubSubs = subscribeToUserSubscriptions(uid, setInternalSubs);
    return () => {
      unsubKeys();
      unsubSubs();
    };
  }, [uid, isVerified, hasExternalSubscriptions]);

  const resolvedSubs = subscriptions ?? internalSubs;

  const activePaidSubscription = useMemo(
    () => resolvedSubs.find((s) => s.plan !== 'free' && s.status === 'active') || null,
    [resolvedSubs]
  );

  const autopayConnected = Boolean(
    activePaidSubscription &&
      activePaidSubscription.autopayEnabled !== false &&
      activePaidSubscription.autopayStatus !== 'paused'
  );

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified || !userProfile) {
      onOpenAuth?.('login');
      return;
    }

    setCreating(true);
    setError(null);
    setNotice(null);

    try {
      const token = await getIdToken();
      const resp = await fetch('/api/keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: keyName.trim() || 'M2M App Builder Key',
          autopayConnected,
        }),
      });
      const data = (await resp.json()) as {
        error?: string;
        keyId?: string;
        name?: string;
        apiKey?: string;
        keyPrefix?: string;
        keyHash?: string;
        plan?: 'free' | 'pro' | 'enterprise';
        dailyLimit?: number;
        autopayConnected?: boolean;
      };

      if (!resp.ok || !data.keyId || !data.apiKey || !data.keyPrefix || !data.keyHash) {
        throw new Error(data.error || 'Unable to create API key.');
      }

      await saveApiKeyMetadata({
        id: data.keyId,
        userId: firebaseUser.uid,
        name: data.name || keyName.trim() || 'M2M App Builder Key',
        keyPrefix: data.keyPrefix,
        keyHash: data.keyHash,
        plan: data.plan || userProfile.plan,
        dailyLimit: data.dailyLimit || userProfile.dailyLimit,
        autopayConnected: Boolean(data.autopayConnected),
      });

      setNewlyMintedSecret(data.apiKey);
      setTestApiKey(data.apiKey);
      setNotice(
        `API key created and linked to your ${(data.plan || userProfile.plan).toUpperCase()} plan (${(
          data.dailyLimit || userProfile.dailyLimit
        ).toLocaleString()} requests/day).`
      );
      setKeyName('M2M App Builder Key');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate API key.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevokeKey = async (key: ApiKeyRecord) => {
    if (!firebaseUser || !isVerified) return;
    setRevokingId(key.id);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      await fetch('/api/keys/revoke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ keyId: key.id }),
      });
      await revokeApiKeyMetadata(key.id);
      if (newlyMintedSecret && testApiKey === newlyMintedSecret) {
        setNewlyMintedSecret(null);
      }
      setNotice(`API key "${key.name}" has been revoked.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke API key.');
    } finally {
      setRevokingId(null);
    }
  };

  const handleCheckKeyStatus = async () => {
    const cleanKey = testApiKey.trim();
    if (!cleanKey) {
      setTestError('Paste an m2m_live_... API key first or create one above.');
      return;
    }
    setTestingStatus(true);
    setTestError(null);
    setTestOutput(null);
    try {
      const resp = await fetch('/api/v1/status', {
        method: 'GET',
        headers: {
          'x-api-key': cleanKey,
        },
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(
          typeof data?.error === 'string' ? data.error : `Status check failed (${resp.status}).`
        );
      }
      setTestOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Unable to verify API key status.');
    } finally {
      setTestingStatus(false);
    }
  };

  const handleTestGenerate = async () => {
    const cleanKey = testApiKey.trim();
    if (!cleanKey) {
      setTestError('Paste an m2m_live_... API key first or create one above.');
      return;
    }
    if (!testPrompt.trim()) {
      setTestError('Enter a test prompt.');
      return;
    }
    setTestingGenerate(true);
    setTestError(null);
    setTestOutput(null);
    try {
      const resp = await fetch('/api/v1/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': cleanKey,
        },
        body: JSON.stringify({
          toolId: 'coding',
          prompt: testPrompt.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(
          typeof data?.error === 'string' ? data.error : `Request failed (${resp.status}).`
        );
      }
      setTestOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'API key request failed.');
    } finally {
      setTestingGenerate(false);
    }
  };

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://your-app-url';

  const curlExample = `curl -X POST "${origin}/api/v1/generate" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${newlyMintedSecret || 'm2m_live_YOUR_API_KEY'}" \\
  -d '{"toolId":"coding","prompt":"Build a responsive SaaS pricing card in HTML and CSS"}'`;

  const today = getTodayUtcDate();
  const usedToday =
    userProfile && userProfile.lastRequestDate === today ? userProfile.requestsToday : 0;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Developer API Keys &amp; Connected Billing Quota
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Create API keys bound to your active subscription plan, daily quota, and Autopay billing option for external apps and websites.
            </p>
          </div>
        </div>

        {!firebaseUser || !isVerified || !userProfile ? (
          <button
            type="button"
            onClick={() => onOpenAuth?.('login')}
            className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Sign In to Create API Key
          </button>
        ) : (
          userProfile.plan === 'free' &&
          onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate({ view: 'billing', preselectPlan: 'pro' })}
              className="px-4 py-2 rounded-lg border border-blue-600/60 dark:border-blue-500/60 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Upgrade to ₹299/mo Pro (500/day)
            </button>
          )
        )}
      </div>

      {firebaseUser && isVerified && userProfile ? (
        <div className="p-6 space-y-6">
          {/* Plan + Autopay + Quota Connection Strip */}
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <p className="text-xs text-slate-500 dark:text-slate-400">Connected Plan Tier</p>
              <p className="mt-1 text-base font-bold text-slate-900 dark:text-white capitalize">
                {userProfile.plan} Plan
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Synced automatically to new API keys
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <p className="text-xs text-slate-500 dark:text-slate-400">API Daily Usage Access</p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                {usedToday.toLocaleString()} / {userProfile.dailyLimit.toLocaleString()} / day
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Includes /api/v1/generate &amp; workspace AI
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <p className="text-xs text-slate-500 dark:text-slate-400">Autopay Billing Status</p>
              <div className="mt-1 flex items-center gap-1.5">
                {autopayConnected ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      Autopay Active
                    </span>
                  </>
                ) : activePaidSubscription ? (
                  <span className="text-sm font-bold text-amber-700 dark:text-amber-400">
                    Autopay {activePaidSubscription.autopayStatus === 'paused' ? 'Paused' : 'Manual'}
                  </span>
                ) : (
                  <span className="text-sm font-bold text-slate-700 dark:text-slate-300">
                    Free Tier (No Card Required)
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {activePaidSubscription?.nextBillingDate
                  ? `Next renewal: ${activePaidSubscription.nextBillingDate}`
                  : 'Starts automatically on Pro (₹299/mo or ₹2,999/yr)'}
              </p>
            </div>
          </div>

          {/* Create New API Key Form */}
          <form onSubmit={(e) => void handleCreateKey(e)} className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <label htmlFor="new-api-key-name" className="sr-only">
                API Key Name
              </label>
              <input
                id="new-api-key-name"
                type="text"
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                maxLength={80}
                placeholder="Key name (e.g. Portfolio Website, Mobile App)"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>{creating ? 'Generating Key...' : 'Create API Key'}</span>
            </button>
          </form>

          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {/* One-Time Newly Minted Secret Key Reveal */}
          {newlyMintedSecret && (
            <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 space-y-2.5">
              <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Copy and save this secret API key now. For security, only a SHA-256 hash and prefix are stored in your account and the full secret cannot be displayed again after you leave this page.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <code className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-amber-200 dark:border-amber-900 font-mono text-xs text-slate-900 dark:text-slate-100 break-all">
                  {newlyMintedSecret}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopy('new_secret', newlyMintedSecret)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-700"
                >
                  {copiedId === 'new_secret' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'new_secret' ? 'Copied' : 'Copy Secret'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Existing API Keys Table */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
              Your API Keys ({apiKeys.length})
            </h3>
            {apiKeys.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center">
                No API keys generated yet. Click &quot;Create API Key&quot; above to generate your first live M2M AI key.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Key Name</th>
                      <th className="py-2.5 px-4 font-semibold">Prefix</th>
                      <th className="py-2.5 px-4 font-semibold">Plan / Limit</th>
                      <th className="py-2.5 px-4 font-semibold">Autopay Link</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {apiKeys.map((k) => (
                      <tr key={k.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                          {k.name}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                          {k.keyPrefix}
                        </td>
                        <td className="py-2.5 px-4 capitalize text-slate-700 dark:text-slate-300">
                          {k.plan} · {k.dailyLimit.toLocaleString()}/day
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                          {k.autopayConnected ? 'Connected' : 'Standard'}
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`font-semibold capitalize ${
                              k.status === 'active'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {k.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {k.status === 'active' ? (
                            <button
                              type="button"
                              disabled={revokingId === k.id}
                              onClick={() => void handleRevokeKey(k)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-[11px] font-semibold disabled:opacity-60"
                            >
                              {revokingId === k.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Trash2 className="w-3 h-3" />
                              )}
                              <span>Revoke</span>
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Interactive Test Console + cURL Quickstart */}
          <div className="grid lg:grid-cols-2 gap-5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Activity className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Test API Key Live</span>
              </div>
              <input
                type="password"
                value={testApiKey}
                onChange={(e) => setTestApiKey(e.target.value)}
                placeholder="Paste your m2m_live_... API key"
                aria-label="API Key to Test"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              <textarea
                rows={2}
                value={testPrompt}
                onChange={(e) => setTestPrompt(e.target.value)}
                aria-label="Test Prompt"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={testingStatus}
                  onClick={() => void handleCheckKeyStatus()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
                >
                  {testingStatus ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Check Quota Status</span>
                </button>
                <button
                  type="button"
                  disabled={testingGenerate}
                  onClick={() => void handleTestGenerate()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {testingGenerate ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>Run Live Request</span>
                </button>
              </div>
              {testError && (
                <p className="text-xs text-red-600 dark:text-red-400">{testError}</p>
              )}
              {testOutput && (
                <pre className="p-3 rounded-lg bg-slate-950 text-emerald-300 text-[11px] font-mono overflow-x-auto max-h-48">
                  {testOutput}
                </pre>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Quickstart Endpoint (POST /api/v1/generate)
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy('curl_snippet', curlExample)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  {copiedId === 'curl_snippet' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'curl_snippet' ? 'Copied' : 'Copy cURL'}</span>
                </button>
              </div>
              <pre className="p-3.5 rounded-xl bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto leading-relaxed">
                {curlExample}
              </pre>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-6 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
          Sign in with your verified M2M AI account to generate developer API keys linked to your plan and Autopay billing quota.
        </div>
      )}
    </div>
  );
}
