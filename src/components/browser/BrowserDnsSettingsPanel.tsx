import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Globe,
  Info,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_BROWSER_SETTINGS,
  type BrowserSettingsState,
  type DohAutoPolicyOption,
  type DohModeOption,
  type DohProviderOption,
} from './types';

interface DohProviderSnapshot {
  id: 'cloudflare' | 'google' | 'quad9';
  name: string;
  endpoint: string;
  filtering: boolean;
  filteringLabel: string;
  status: 'healthy' | 'degraded' | 'unreachable' | 'untested';
  lastLatencyMs: number | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  dnssecValidated?: boolean;
  rcodeLabel?: string | null;
  recordCount?: number;
}

interface DohCacheInfo {
  entries: number;
  maxEntries: number;
  hits: number;
  misses: number;
}

interface DohLookupResult {
  hostname: string;
  recordType: 'A' | 'AAAA';
  providerId: string;
  providerName: string;
  endpoint: string;
  encrypted: boolean;
  filtering: boolean;
  dnssecValidated: boolean;
  rcodeLabel: string;
  latencyMs: number;
  fromCache: boolean;
  fallbackUsed: boolean;
  fallbackReason?: string;
  strictMode: boolean;
  records: Array<{ type: string; data: string; ttl: number }>;
  cacheStats: DohCacheInfo;
  resolvedAt: string;
}

interface BrowserDnsSettingsPanelProps {
  settings: BrowserSettingsState;
  isLight: boolean;
  onUpdateSettings: (patch: Partial<BrowserSettingsState>) => void;
  onNotify?: (message: string) => void;
  compact?: boolean;
}

const PROVIDER_META: Record<
  'cloudflare' | 'google' | 'quad9',
  { name: string; endpoint: string; filtering: boolean; note: string }
> = {
  cloudflare: {
    name: 'Cloudflare (1.1.1.1)',
    endpoint: 'https://cloudflare-dns.com/dns-query',
    filtering: false,
    note: 'Non-filtering · DNSSEC-aware',
  },
  google: {
    name: 'Google Public DNS',
    endpoint: 'https://dns.google/dns-query',
    filtering: false,
    note: 'Non-filtering · DNSSEC-aware',
  },
  quad9: {
    name: 'Quad9 (9.9.9.9)',
    endpoint: 'https://dns.quad9.net/dns-query',
    filtering: true,
    note: 'Security-filtering · Malware blocking · DNSSEC',
  },
};

export function BrowserDnsSettingsPanel({
  settings,
  isLight,
  onUpdateSettings,
  onNotify,
  compact = false,
}: BrowserDnsSettingsPanelProps) {
  const [providers, setProviders] = useState<DohProviderSnapshot[]>([
    {
      id: 'cloudflare',
      name: PROVIDER_META.cloudflare.name,
      endpoint: PROVIDER_META.cloudflare.endpoint,
      filtering: false,
      filteringLabel: 'Non-filtering',
      status: 'untested',
      lastLatencyMs: null,
      lastCheckedAt: null,
      lastError: null,
    },
    {
      id: 'google',
      name: PROVIDER_META.google.name,
      endpoint: PROVIDER_META.google.endpoint,
      filtering: false,
      filteringLabel: 'Non-filtering',
      status: 'untested',
      lastLatencyMs: null,
      lastCheckedAt: null,
      lastError: null,
    },
    {
      id: 'quad9',
      name: PROVIDER_META.quad9.name,
      endpoint: PROVIDER_META.quad9.endpoint,
      filtering: true,
      filteringLabel: 'Security-filtering',
      status: 'untested',
      lastLatencyMs: null,
      lastCheckedAt: null,
      lastError: null,
    },
  ]);
  const [cacheInfo, setCacheInfo] = useState<DohCacheInfo>({
    entries: 0,
    maxEntries: 500,
    hits: 0,
    misses: 0,
  });
  const [testHost, setTestHost] = useState('example.com');
  const [recordType, setRecordType] = useState<'A' | 'AAAA'>('A');
  const [testingOne, setTestingOne] = useState(false);
  const [testingAll, setTestingAll] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [lastResult, setLastResult] = useState<DohLookupResult | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [recommendedStandard, setRecommendedStandard] = useState<'cloudflare' | 'google' | null>(null);
  const [customDraft, setCustomDraft] = useState(settings.dohCustomEndpoint || '');
  const [fallbackPolicyNote, setFallbackPolicyNote] = useState(
    'Security-filtering (Quad9) and non-filtering resolvers (Cloudflare, Google) are isolated and never combined as uncontrolled fallbacks.'
  );

  const surfaceCls = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-[#131B31] border-white/10 text-slate-100';
  const subSurfaceCls = isLight
    ? 'bg-slate-50 border-slate-200 text-slate-900'
    : 'bg-[#0A1020] border-white/10 text-slate-100';
  const inputCls = isLight
    ? 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
    : 'bg-[#0A1020] border-white/15 text-white placeholder:text-slate-500';
  const mutedCls = isLight ? 'text-slate-500' : 'text-slate-400';

  const activeProviderLabel = !settings.dohEnabled
    ? 'Disabled (OS DNS)'
    : settings.dohMode === 'auto'
      ? settings.dohAutoPolicy === 'security_filtered'
        ? 'Auto · Quad9 (Security-filtered)'
        : recommendedStandard === 'google'
          ? 'Auto · Google Public DNS'
          : 'Auto · Cloudflare / Google'
      : settings.dohProvider === 'custom'
        ? settings.dohCustomEndpoint
          ? `Custom · ${settings.dohCustomEndpoint.replace(/^https:\/\//i, '').split('/')[0]}`
          : 'Custom (not set)'
        : PROVIDER_META[settings.dohProvider].name;

  const loadOverview = useCallback(async () => {
    try {
      const resp = await fetch('/api/browser/doh/providers');
      if (!resp.ok) return;
      const data = await resp.json();
      if (Array.isArray(data.providers)) {
        setProviders(data.providers);
      }
      if (data.cache) {
        setCacheInfo(data.cache);
      }
      if (typeof data.fallbackPolicyNote === 'string') {
        setFallbackPolicyNote(data.fallbackPolicyNote);
      }
    } catch {
      // Keep UI responsive when offline
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    setCustomDraft(settings.dohCustomEndpoint || '');
  }, [settings.dohCustomEndpoint]);

  const handleTestDns = async () => {
    setTestingOne(true);
    setLastError(null);
    try {
      const host = testHost.trim() || 'example.com';
      const qs = new URLSearchParams({
        host,
        type: recordType,
        enabled: settings.dohEnabled ? '1' : '0',
        mode: settings.dohMode,
        provider: settings.dohProvider,
        strict: settings.dohStrictMode ? '1' : '0',
        policy: settings.dohAutoPolicy,
        bypassCache: '1',
      });
      if (settings.dohProvider === 'custom' && settings.dohCustomEndpoint.trim()) {
        qs.set('customEndpoint', settings.dohCustomEndpoint.trim());
      }
      const resp = await fetch(`/api/browser/doh?${qs.toString()}`);
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'DNS lookup failed.');
      }
      setLastResult(data as DohLookupResult);
      if (data.cacheStats) setCacheInfo(data.cacheStats);
      await loadOverview();
      onNotify?.(`DNS resolved ${data.hostname} in ${data.latencyMs} ms via ${data.providerName}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to resolve DNS.';
      setLastError(msg);
      onNotify?.(msg);
    } finally {
      setTestingOne(false);
    }
  };

  const handleTestAllProviders = async () => {
    setTestingAll(true);
    setLastError(null);
    try {
      const resp = await fetch('/api/browser/doh/test-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host: testHost.trim() || 'example.com' }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Resolver connectivity check failed.');
      }
      if (Array.isArray(data.results)) {
        setProviders(
          data.results.map((r: DohProviderSnapshot & { error?: string | null }) => ({
            ...r,
            lastLatencyMs: r.lastLatencyMs ?? (r as unknown as { latencyMs?: number | null }).latencyMs ?? null,
            lastCheckedAt: r.lastCheckedAt ?? (r as unknown as { checkedAt?: string | null }).checkedAt ?? null,
            lastError: r.lastError ?? r.error ?? null,
          }))
        );
      }
      if (data.cache) setCacheInfo(data.cache);
      setRecommendedStandard(data.recommendedStandardProvider || null);
      onNotify?.('Live DoH resolver connectivity and response latency measured.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to probe DoH providers.';
      setLastError(msg);
    } finally {
      setTestingAll(false);
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      const resp = await fetch('/api/browser/doh/cache/clear', { method: 'POST' });
      const data = await resp.json();
      if (resp.ok && data.cache) {
        setCacheInfo(data.cache);
        onNotify?.('Server DoH cache cleared.');
      }
    } finally {
      setClearingCache(false);
    }
  };

  const handleSaveCustomEndpoint = () => {
    const trimmed = customDraft.trim();
    if (!trimmed) {
      setLastError('Enter an HTTPS DoH URL such as https://dns.quad9.net/dns-query.');
      return;
    }
    if (!/^https:\/\//i.test(trimmed)) {
      setLastError('Custom DoH endpoints must start with https://.');
      return;
    }
    setLastError(null);
    onUpdateSettings({
      dohEnabled: true,
      dohMode: 'manual',
      dohProvider: 'custom',
      dohCustomEndpoint: trimmed,
    });
    onNotify?.('Custom HTTPS DoH endpoint saved.');
  };

  const handleResetDns = () => {
    onUpdateSettings({
      dohEnabled: DEFAULT_BROWSER_SETTINGS.dohEnabled,
      dohMode: DEFAULT_BROWSER_SETTINGS.dohMode,
      dohProvider: DEFAULT_BROWSER_SETTINGS.dohProvider,
      dohCustomEndpoint: DEFAULT_BROWSER_SETTINGS.dohCustomEndpoint,
      dohStrictMode: DEFAULT_BROWSER_SETTINGS.dohStrictMode,
      dohAutoPolicy: DEFAULT_BROWSER_SETTINGS.dohAutoPolicy,
      dnsPrefetch: DEFAULT_BROWSER_SETTINGS.dnsPrefetch,
    });
    setCustomDraft('');
    setLastError(null);
    setLastResult(null);
    onNotify?.('DNS settings reset to Automatic Encrypted DoH.');
  };

  const renderStatusText = (status: DohProviderSnapshot['status']) => {
    if (status === 'healthy') {
      return (
        <span className="inline-flex items-center gap-1 text-emerald-500 font-semibold">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Healthy
        </span>
      );
    }
    if (status === 'degraded') {
      return (
        <span className="inline-flex items-center gap-1 text-amber-500 font-semibold">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Degraded
        </span>
      );
    }
    if (status === 'unreachable') {
      return (
        <span className="inline-flex items-center gap-1 text-rose-500 font-semibold">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Unreachable
        </span>
      );
    }
    return <span className={mutedCls}>Untested</span>;
  };

  const activeProviderHealth =
    settings.dohProvider !== 'custom'
      ? providers.find((p) => p.id === settings.dohProvider)
      : undefined;

  return (
    <section className={`p-5 rounded-xl border space-y-5 ${surfaceCls}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#16C7DF]" />
            <span>Free DNS-over-HTTPS (DoH) Manager</span>
          </h2>
          <p className={`text-xs ${mutedCls}`}>
            Zero-cost encrypted DNS resolution via Cloudflare, Google Public DNS, Quad9, or a validated HTTPS endpoint.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={testingAll}
            onClick={() => void handleTestAllProviders()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8055F7] hover:bg-[#7044ee] text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Activity className={`w-3.5 h-3.5 ${testingAll ? 'animate-pulse' : ''}`} />
            <span>{testingAll ? 'Testing...' : 'Test All Resolvers'}</span>
          </button>
          <button
            type="button"
            onClick={handleResetDns}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${
              isLight ? 'border-slate-300 hover:bg-slate-100' : 'border-white/15 hover:bg-white/10'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset DNS</span>
          </button>
        </div>
      </div>

      {/* Live Summary Row (actual measured data only) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className={`p-3 rounded-lg border space-y-1 ${subSurfaceCls}`}>
          <p className={`text-[11px] ${mutedCls}`}>Current Resolver</p>
          <p className="font-semibold truncate" title={activeProviderLabel}>
            {activeProviderLabel}
          </p>
          <p className={`text-[11px] ${mutedCls}`}>
            {settings.dohEnabled ? 'DoH enabled' : 'DoH disabled'} · {settings.dohMode === 'auto' ? 'Automatic' : 'Manual'}
          </p>
        </div>
        <div className={`p-3 rounded-lg border space-y-1 ${subSurfaceCls}`}>
          <p className={`text-[11px] ${mutedCls}`}>Last Measured Lookup</p>
          <p className="font-mono font-bold text-base tabular-nums text-[#16C7DF]">
            {lastResult
              ? `${lastResult.latencyMs} ms`
              : activeProviderHealth?.lastLatencyMs != null
                ? `${activeProviderHealth.lastLatencyMs} ms`
                : 'Not tested'}
          </p>
          <p className={`text-[11px] ${mutedCls}`}>
            {lastResult
              ? lastResult.fromCache
                ? 'Served from cache'
                : lastResult.dnssecValidated
                  ? 'DNSSEC authenticated'
                  : 'Response received'
              : 'Click Test DNS to measure'}
          </p>
        </div>
        <div className={`p-3 rounded-lg border space-y-1 ${subSurfaceCls}`}>
          <p className={`text-[11px] ${mutedCls}`}>Resolver Health</p>
          <div className="pt-0.5">
            {activeProviderHealth
              ? renderStatusText(activeProviderHealth.status)
              : settings.dohProvider === 'custom'
                ? <span className={mutedCls}>Custom endpoint</span>
                : <span className={mutedCls}>Not tested</span>}
          </div>
          <p className={`text-[11px] ${mutedCls}`}>
            {settings.dohStrictMode ? 'Strict encrypted mode' : 'OS fallback allowed'}
          </p>
        </div>
        <div className={`p-3 rounded-lg border space-y-1 ${subSurfaceCls}`}>
          <p className={`text-[11px] ${mutedCls}`}>DNS Cache</p>
          <p className="font-mono font-bold text-base tabular-nums">
            {cacheInfo.entries} / {cacheInfo.maxEntries}
          </p>
          <p className={`text-[11px] font-mono tabular-nums ${mutedCls}`}>
            {cacheInfo.hits} hits · {cacheInfo.misses} misses
          </p>
        </div>
      </div>

      {/* Controls Grid */}
      <div className="grid md:grid-cols-2 gap-4 text-xs">
        <div className="space-y-2.5">
          <label className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border cursor-pointer ${subSurfaceCls}`}>
            <span>Enable DNS-over-HTTPS (DoH)</span>
            <input
              type="checkbox"
              checked={settings.dohEnabled}
              onChange={(e) => onUpdateSettings({ dohEnabled: e.target.checked })}
              className="accent-[#16C7DF] w-4 h-4"
            />
          </label>
          <label className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border cursor-pointer ${subSurfaceCls}`}>
            <span>Strict DoH (never downgrade to unencrypted DNS)</span>
            <input
              type="checkbox"
              checked={settings.dohStrictMode}
              onChange={(e) => onUpdateSettings({ dohStrictMode: e.target.checked })}
              className="accent-[#8055F7] w-4 h-4"
            />
          </label>
          <label className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border cursor-pointer ${subSurfaceCls}`}>
            <span>Enable DNS Prefetch Hints</span>
            <input
              type="checkbox"
              checked={settings.dnsPrefetch}
              onChange={(e) => onUpdateSettings({ dnsPrefetch: e.target.checked })}
              className="accent-[#16C7DF] w-4 h-4"
            />
          </label>
        </div>

        <div className="space-y-2.5">
          <div className="space-y-1">
            <span className="font-semibold">Selection Mode</span>
            <div className={`grid grid-cols-2 gap-1 p-1 rounded-lg border ${subSurfaceCls}`}>
              {(
                [
                  { id: 'auto', label: 'Automatic' },
                  { id: 'manual', label: 'Manual' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateSettings({ dohMode: m.id as DohModeOption })}
                  className={`py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    settings.dohMode === m.id
                      ? 'bg-[#8055F7] text-white'
                      : `${mutedCls} hover:text-current`
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {settings.dohMode === 'auto' ? (
            <label className="block space-y-1">
              <span className="font-semibold">Automatic Fallback Group</span>
              <select
                value={settings.dohAutoPolicy}
                onChange={(e) =>
                  onUpdateSettings({ dohAutoPolicy: e.target.value as DohAutoPolicyOption })
                }
                className={`w-full px-3 py-2 rounded-lg border text-xs ${inputCls}`}
              >
                <option value="standard">Standard non-filtering (Cloudflare ↔ Google)</option>
                <option value="security_filtered">Security-filtering only (Quad9)</option>
              </select>
            </label>
          ) : (
            <label className="block space-y-1">
              <span className="font-semibold">Manual DoH Provider</span>
              <select
                value={settings.dohProvider}
                onChange={(e) =>
                  onUpdateSettings({ dohProvider: e.target.value as DohProviderOption })
                }
                className={`w-full px-3 py-2 rounded-lg border text-xs ${inputCls}`}
              >
                <option value="cloudflare">Cloudflare (https://cloudflare-dns.com/dns-query)</option>
                <option value="google">Google Public DNS (https://dns.google/dns-query)</option>
                <option value="quad9">Quad9 Security (https://dns.quad9.net/dns-query)</option>
                <option value="custom">Custom HTTPS DoH Endpoint</option>
              </select>
            </label>
          )}
        </div>
      </div>

      {/* Custom DoH Endpoint Input */}
      {settings.dohMode === 'manual' && settings.dohProvider === 'custom' && (
        <div className={`p-3.5 rounded-lg border space-y-2 text-xs ${subSurfaceCls}`}>
          <label className="block font-semibold">Custom HTTPS DoH Endpoint (RFC 8484)</label>
          <div className="flex flex-wrap gap-2">
            <input
              type="url"
              value={customDraft}
              onChange={(e) => setCustomDraft(e.target.value)}
              placeholder="https://dns.example.org/dns-query"
              className={`flex-1 min-w-[220px] px-3 py-2 rounded-lg border text-xs font-mono ${inputCls}`}
            />
            <button
              type="button"
              onClick={handleSaveCustomEndpoint}
              className="px-4 py-2 rounded-lg bg-[#16C7DF] text-[#0C1222] font-semibold whitespace-nowrap shrink-0"
            >
              Save Endpoint
            </button>
          </div>
          <p className={`text-[11px] ${mutedCls}`}>
            Only public HTTPS URLs are accepted. Private, loopback, and metadata addresses are blocked.
          </p>
        </div>
      )}

      {/* Official Provider Health Table */}
      {!compact && (
        <div className="overflow-x-auto border rounded-lg border-white/10">
          <table className="w-full text-left text-xs">
            <thead className={isLight ? 'bg-slate-50 text-slate-600' : 'bg-[#0A1020] text-slate-400'}>
              <tr className="border-b border-white/10">
                <th className="py-2.5 px-3 font-semibold">Provider</th>
                <th className="py-2.5 px-3 font-semibold">Policy</th>
                <th className="py-2.5 px-3 font-semibold">Health</th>
                <th className="py-2.5 px-3 font-semibold text-right">Latency</th>
                <th className="py-2.5 px-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {providers.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 px-3">
                    <p className="font-semibold">{p.name}</p>
                    <p className={`font-mono text-[11px] ${mutedCls}`}>{p.endpoint}</p>
                  </td>
                  <td className={`py-2.5 px-3 text-[11px] ${mutedCls}`}>
                    {p.filtering ? 'Security-filtering' : 'Non-filtering'}
                  </td>
                  <td className="py-2.5 px-3 text-[11px]">
                    {renderStatusText(p.status)}
                    {p.lastError && (
                      <p className="text-[10px] text-rose-400 truncate max-w-[180px]" title={p.lastError}>
                        {p.lastError}
                      </p>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {p.lastLatencyMs != null ? `${p.lastLatencyMs} ms` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          dohEnabled: true,
                          dohMode: 'manual',
                          dohProvider: p.id,
                        })
                      }
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border whitespace-nowrap ${
                        settings.dohMode === 'manual' && settings.dohProvider === p.id
                          ? 'bg-[#8055F7] border-[#8055F7] text-white'
                          : isLight
                            ? 'border-slate-300 hover:bg-slate-100'
                            : 'border-white/15 hover:bg-white/10'
                      }`}
                    >
                      {settings.dohMode === 'manual' && settings.dohProvider === p.id ? 'Selected' : 'Use'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Live Single-Domain DNS Lookup Tester */}
      <div className={`p-3.5 rounded-lg border space-y-3 text-xs ${subSurfaceCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[#16C7DF]" />
            Live DNS-over-HTTPS Lookup Tester
          </span>
          <button
            type="button"
            disabled={clearingCache}
            onClick={() => void handleClearCache()}
            className={`inline-flex items-center gap-1 text-[11px] font-semibold hover:text-rose-400 ${mutedCls}`}
          >
            <Trash2 className="w-3 h-3" />
            <span>{clearingCache ? 'Clearing...' : 'Clear DNS Cache'}</span>
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={testHost}
            onChange={(e) => setTestHost(e.target.value)}
            placeholder="example.com"
            className={`flex-1 min-w-[180px] px-3 py-2 rounded-lg border text-xs font-mono ${inputCls}`}
          />
          <select
            value={recordType}
            onChange={(e) => setRecordType(e.target.value as 'A' | 'AAAA')}
            aria-label="DNS record type"
            className={`px-3 py-2 rounded-lg border text-xs font-mono ${inputCls}`}
          >
            <option value="A">A (IPv4)</option>
            <option value="AAAA">AAAA (IPv6)</option>
          </select>
          <button
            type="button"
            disabled={testingOne}
            onClick={() => void handleTestDns()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8055F7] hover:bg-[#7044ee] text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${testingOne ? 'animate-spin' : ''}`} />
            <span>{testingOne ? 'Resolving...' : 'Test DNS'}</span>
          </button>
        </div>

        {lastError && (
          <div className="p-2.5 rounded-md border border-rose-500/40 bg-rose-950/30 text-rose-300 text-[11px] flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{lastError}</span>
          </div>
        )}

        {lastResult && (
          <div className="pt-2 border-t border-white/10 space-y-2 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold flex items-center gap-1.5 text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                {lastResult.providerName} · {lastResult.encrypted ? 'HTTPS Encrypted' : 'Unencrypted'}
              </span>
              <span className={`font-mono tabular-nums ${mutedCls}`}>
                {lastResult.rcodeLabel} · {lastResult.latencyMs} ms ·{' '}
                {lastResult.dnssecValidated ? 'DNSSEC AD=1' : 'DNSSEC AD=0'}
              </span>
            </div>
            {lastResult.fallbackUsed && lastResult.fallbackReason && (
              <p className="text-amber-300">Fallback used: {lastResult.fallbackReason}</p>
            )}
            {lastResult.records.length === 0 ? (
              <p className={mutedCls}>No {lastResult.recordType} records returned for {lastResult.hostname}.</p>
            ) : (
              <div className="space-y-1 font-mono tabular-nums">
                {lastResult.records.map((r, idx) => (
                  <div key={`${r.data}-${idx}`} className="flex justify-between gap-2">
                    <span>
                      {r.type} → {r.data}
                    </span>
                    <span className={mutedCls}>TTL {r.ttl}s</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Honest Scope & Policy Disclosures */}
      <div className={`p-3 rounded-lg border flex items-start gap-2.5 text-[11px] leading-relaxed ${subSurfaceCls} ${mutedCls}`}>
        <Info className="w-4 h-4 text-[#16C7DF] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p>{fallbackPolicyNote}</p>
          <p>
            <Database className="w-3 h-3 inline mr-1 -mt-0.5" />
            DNS lookup latency only measures domain resolution time — it does not predict full webpage loading speed. In a web browser tab, JavaScript cannot globally override your device&apos;s OS DNS; full system-level DoH runs inside native Desktop (Chromium/WebView2) and Android Private DNS / DoH builds, and DoH does not bypass geo-restrictions, paywalls, DRM, or authentication.
          </p>
        </div>
      </div>
    </section>
  );
}
