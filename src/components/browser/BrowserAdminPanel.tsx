import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Globe,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_BROWSER_PLATFORM_CONFIG,
  adminDeleteBrowserTelemetryLog,
  adminListBrowserTelemetryLogs,
  adminSaveBrowserPlatformConfig,
  fetchBrowserPlatformConfig,
  type BrowserPlatformConfigRecord,
  type BrowserTelemetryLogRecord,
} from '../../lib/firestoreService';

export function BrowserAdminPanel() {
  const [config, setConfig] = useState<Omit<BrowserPlatformConfigRecord, 'id' | 'updatedAt'>>({
    latestVersion: DEFAULT_BROWSER_PLATFORM_CONFIG.latestVersion,
    minSupportedVersion: DEFAULT_BROWSER_PLATFORM_CONFIG.minSupportedVersion,
    blockedDomainsCsv: DEFAULT_BROWSER_PLATFORM_CONFIG.blockedDomainsCsv,
    dohEndpoint: DEFAULT_BROWSER_PLATFORM_CONFIG.dohEndpoint,
    aiSidebarEnabled: DEFAULT_BROWSER_PLATFORM_CONFIG.aiSidebarEnabled,
    crashReportingEnabled: DEFAULT_BROWSER_PLATFORM_CONFIG.crashReportingEnabled,
    gdprConsentRequired: DEFAULT_BROWSER_PLATFORM_CONFIG.gdprConsentRequired,
    maintenanceNotice: DEFAULT_BROWSER_PLATFORM_CONFIG.maintenanceNotice,
  });
  const [telemetry, setTelemetry] = useState<BrowserTelemetryLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfg, logs] = await Promise.all([
        fetchBrowserPlatformConfig(),
        adminListBrowserTelemetryLogs(),
      ]);
      setConfig({
        latestVersion: cfg.latestVersion,
        minSupportedVersion: cfg.minSupportedVersion,
        blockedDomainsCsv: cfg.blockedDomainsCsv,
        dohEndpoint: cfg.dohEndpoint,
        aiSidebarEnabled: cfg.aiSidebarEnabled,
        crashReportingEnabled: cfg.crashReportingEnabled,
        gdprConsentRequired: cfg.gdprConsentRequired,
        maintenanceNotice: cfg.maintenanceNotice,
      });
      setTelemetry(logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load M2M Browser settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await adminSaveBrowserPlatformConfig(config);
      setNotice('M2M Browser platform configuration saved to Cloud Firestore.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save browser configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLog = async (id: string) => {
    try {
      await adminDeleteBrowserTelemetryLog(id);
      setTelemetry((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete telemetry log.');
    }
  };

  if (loading) {
    return (
      <div className="p-10 flex items-center justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Globe className="w-4 h-4 text-sky-500" />
            <span>M2M Browser Governance &amp; Telemetry</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage native version rollouts, blocked phishing domains, DoH resolver defaults, and diagnostic reports.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Reload</span>
        </button>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleSave(e)} className="grid md:grid-cols-2 gap-4 text-xs">
        <label className="space-y-1">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Latest Release Version</span>
          <input
            type="text"
            value={config.latestVersion}
            onChange={(e) => setConfig((c) => ({ ...c, latestVersion: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Minimum Supported Version</span>
          <input
            type="text"
            value={config.minSupportedVersion}
            onChange={(e) => setConfig((c) => ({ ...c, minSupportedVersion: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </label>
        <label className="space-y-1 md:col-span-2">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Default DNS-over-HTTPS (DoH) Endpoint</span>
          <input
            type="url"
            value={config.dohEndpoint}
            onChange={(e) => setConfig((c) => ({ ...c, dohEndpoint: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
          />
        </label>
        <label className="space-y-1 md:col-span-2">
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            Blocked Phishing / Malicious Domains (comma-separated)
          </span>
          <textarea
            rows={2}
            value={config.blockedDomainsCsv}
            onChange={(e) => setConfig((c) => ({ ...c, blockedDomainsCsv: e.target.value }))}
            placeholder="phish.example.com, malware-drop.invalid"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
          />
        </label>
        <label className="space-y-1 md:col-span-2">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Maintenance / Rollout Banner</span>
          <input
            type="text"
            value={config.maintenanceNotice}
            onChange={(e) => setConfig((c) => ({ ...c, maintenanceNotice: e.target.value }))}
            placeholder="Optional notice displayed to desktop/mobile clients"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </label>

        <div className="md:col-span-2 flex flex-wrap gap-4 pt-1">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.aiSidebarEnabled}
              onChange={(e) => setConfig((c) => ({ ...c, aiSidebarEnabled: e.target.checked }))}
            />
            <span>Enable Supersmart AI Sidebar</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.crashReportingEnabled}
              onChange={(e) => setConfig((c) => ({ ...c, crashReportingEnabled: e.target.checked }))}
            />
            <span>Allow Opt-In Diagnostic Reports</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.gdprConsentRequired}
              onChange={(e) => setConfig((c) => ({ ...c, gdprConsentRequired: e.target.checked }))}
            />
            <span>Require DPDP/GDPR Consent Notice</span>
          </label>
        </div>

        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Browser Configuration</span>
          </button>
        </div>
      </form>

      {/* Telemetry & Crash Reports */}
      <div className="pt-2 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Browser Crash, Security &amp; Diagnostic Feedback ({telemetry.length})
        </h3>
        {telemetry.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No browser diagnostic reports logged yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {telemetry.map((item) => (
              <div
                key={item.id}
                className="p-3.5 flex items-start justify-between gap-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold uppercase text-[10px]">
                      {item.kind}
                    </span>
                    <span className="text-slate-500 font-mono">
                      {item.platform} v{item.appVersion}
                    </span>
                    <span className="text-slate-400 font-mono truncate max-w-[160px]">
                      {item.userId}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">{item.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteLog(item.id)}
                  className="p-1.5 rounded-lg hover:bg-red-500/10 text-red-500 shrink-0"
                  title="Delete report"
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
