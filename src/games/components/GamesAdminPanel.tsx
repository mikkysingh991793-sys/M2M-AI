import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Flag,
  Gamepad2,
  Loader2,
  Lock,
  Megaphone,
  RefreshCw,
  ScrollText,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  adminApproveAndPublishSubmission,
  adminListAllGamesCatalog,
  adminListDevelopers,
  adminListGameReports,
  adminListGameSubmissions,
  adminListGamesAuditLogs,
  adminRejectSubmission,
  adminSaveGamesPlatformConfig,
  adminUpdateDeveloperStatus,
  adminUpdateGameCatalogStatus,
  adminUpdateGameReportStatus,
  DEFAULT_GAMES_PLATFORM_CONFIG,
  type ApprovedFirestoreGameRecord,
  type DeveloperProfileRecord,
  type GameReportRecord,
  type GameSubmissionRecord,
  type GamesAuditLogRecord,
  type GamesPlatformConfig,
} from '../../lib/gamesFirestoreService';

interface GamesAdminPanelProps {
  onCatalogUpdated: () => void;
  onConfigUpdated: (next: GamesPlatformConfig) => void;
}

type AdminTab = 'approvals' | 'catalog' | 'developers' | 'reports' | 'ads' | 'security';

export function GamesAdminPanel({
  onCatalogUpdated,
  onConfigUpdated,
}: GamesAdminPanelProps) {
  const { firebaseUser, isAdmin } = useAuth();
  const [tab, setTab] = useState<AdminTab>('approvals');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [submissions, setSubmissions] = useState<GameSubmissionRecord[]>([]);
  const [catalog, setCatalog] = useState<ApprovedFirestoreGameRecord[]>([]);
  const [developers, setDevelopers] = useState<DeveloperProfileRecord[]>([]);
  const [reports, setReports] = useState<GameReportRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<GamesAuditLogRecord[]>([]);
  const [healthInfo, setHealthInfo] = useState<Record<string, unknown> | null>(null);
  const [adConfig, setAdConfig] = useState<Omit<GamesPlatformConfig, 'updatedAt'>>({
    ...DEFAULT_GAMES_PLATFORM_CONFIG,
  });
  const [rejectNotesMap, setRejectNotesMap] = useState<Record<string, string>>({});

  const loadAllAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [subs, games, devs, reps, logs, healthRes] = await Promise.all([
        adminListGameSubmissions(),
        adminListAllGamesCatalog(),
        adminListDevelopers(),
        adminListGameReports(),
        adminListGamesAuditLogs(),
        fetch('/api/games/health').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      setSubmissions(subs);
      setCatalog(games);
      setDevelopers(devs);
      setReports(reps);
      setAuditLogs(logs);
      if (healthRes) setHealthInfo(healthRes as Record<string, unknown>);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to fetch admin moderation records.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadAllAdminData();
  }, [loadAllAdminData]);

  if (!isAdmin || !firebaseUser) {
    return (
      <div className="p-8 rounded-2xl border border-rose-500/30 bg-white dark:bg-[#172038] text-center space-y-2">
        <Lock className="w-6 h-6 text-rose-500 mx-auto" />
        <p className="text-sm font-bold text-[#101629] dark:text-white">
          Administrator Authorization Required
        </p>
        <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
          Only authorized M2M platform administrators can review submissions, moderate reports, or alter ad compliance settings.
        </p>
      </div>
    );
  }

  const actorUid = firebaseUser.uid;
  const actorEmail = firebaseUser.email || 'admin@m2mai.app';

  const handleApprove = async (sub: GameSubmissionRecord) => {
    setBusyId(sub.id);
    setNotice(null);
    try {
      const gameId = await adminApproveAndPublishSubmission({
        submission: sub,
        actorUid,
        actorEmail,
      });
      setNotice(`Approved & published "${sub.title}" as ${gameId}.`);
      await loadAllAdminData();
      onCatalogUpdated();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to approve game.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (sub: GameSubmissionRecord) => {
    setBusyId(sub.id);
    setNotice(null);
    try {
      await adminRejectSubmission({
        submission: sub,
        actorUid,
        actorEmail,
        reviewerNotes: rejectNotesMap[sub.id] || 'Does not meet security or content compliance policy.',
      });
      setNotice(`Rejected "${sub.title}".`);
      await loadAllAdminData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to reject submission.');
    } finally {
      setBusyId(null);
    }
  };

  const tabs: { id: AdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    {
      id: 'approvals',
      label: 'Approvals',
      icon: <Gamepad2 className="w-3.5 h-3.5" />,
      badge: submissions.filter((s) => s.status === 'pending_review').length,
    },
    { id: 'catalog', label: 'Catalog', icon: <Activity className="w-3.5 h-3.5" />, badge: catalog.length },
    { id: 'developers', label: 'Developers', icon: <Users className="w-3.5 h-3.5" />, badge: developers.length },
    {
      id: 'reports',
      label: 'Reports',
      icon: <Flag className="w-3.5 h-3.5" />,
      badge: reports.filter((r) => r.status === 'open').length,
    },
    { id: 'ads', label: 'AdSense / AdMob', icon: <Megaphone className="w-3.5 h-3.5" /> },
    { id: 'security', label: 'Security & Audit', icon: <ScrollText className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#16C7DF]" />
          <h3 className="font-display text-lg font-bold text-[#101629] dark:text-white">
            M2M Games Hub Admin Console
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void loadAllAdminData()}
          className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Live Data</span>
        </button>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-[#16C7DF]/12 border border-[#16C7DF]/35 text-xs font-semibold text-[#101629] dark:text-white">
          {notice}
        </div>
      )}

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-[#E8ECF5] dark:bg-[#101629] border border-[#101629]/10 dark:border-white/10">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              tab === t.id
                ? 'm2m-gradient-primary text-white'
                : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
            {typeof t.badge === 'number' && t.badge > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-black/20 text-[10px] font-mono">{t.badge}</span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-10 flex items-center justify-center gap-2 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
          <Loader2 className="w-4 h-4 animate-spin text-[#16C7DF]" />
          <span>Loading Firestore admin collections...</span>
        </div>
      ) : (
        <>
          {tab === 'approvals' && (
            <div className="space-y-3">
              {submissions.length === 0 ? (
                <p className="p-6 rounded-2xl bg-white dark:bg-[#172038] text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                  No third-party game submissions in queue.
                </p>
              ) : (
                submissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-4 rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-sm text-[#101629] dark:text-white">{sub.title}</h4>
                        <p className="text-[#525E7A] dark:text-[#A4ADC2]">
                          {sub.developerName} · {sub.category} · {sub.engine} · Rated {sub.ageRating} · {sub.platforms}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-[#F6F8FC] dark:bg-[#101629] font-mono font-bold uppercase text-[10px]">
                        {sub.status} · Scan: {sub.scanStatus}
                      </span>
                    </div>

                    <p className="text-[#525E7A] dark:text-[#A4ADC2]">{sub.description}</p>
                    <p className="font-mono text-[11px] text-[#8055F7] dark:text-[#16C7DF]">
                      Scan: {sub.scanSummary} (SHA-256: {sub.packageSha256?.slice(0, 18)}...)
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={rejectNotesMap[sub.id] || ''}
                        onChange={(e) =>
                          setRejectNotesMap((prev) => ({ ...prev, [sub.id]: e.target.value }))
                        }
                        placeholder="Reviewer notes (optional for approve, recommended for reject)"
                        className="flex-1 min-w-[200px] min-h-[38px] px-3 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-xs"
                      />
                      <button
                        type="button"
                        disabled={busyId === sub.id}
                        onClick={() => void handleApprove(sub)}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve &amp; Publish</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === sub.id}
                        onClick={() => void handleReject(sub)}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'catalog' && (
            <div className="space-y-2.5">
              {catalog.length === 0 ? (
                <p className="p-6 rounded-2xl bg-white dark:bg-[#172038] text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                  No community Firestore-published games yet (10 official built-in titles run directly from catalog).
                </p>
              ) : (
                catalog.map((g) => (
                  <div
                    key={g.id}
                    className="p-4 rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#101629] dark:text-white">{g.title}</p>
                      <p className="text-[#525E7A] dark:text-[#A4ADC2]">
                        {g.developerName} · {g.engine} · Status: <strong>{g.status}</strong> · Featured:{' '}
                        <strong>{g.isFeatured ? 'Yes' : 'No'}</strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void adminUpdateGameCatalogStatus({
                            gameId: g.id,
                            title: g.title,
                            status: g.status,
                            isFeatured: !g.isFeatured,
                            actorUid,
                            actorEmail,
                          }).then(() => {
                            void loadAllAdminData();
                            onCatalogUpdated();
                          })
                        }
                        className="px-3 py-1.5 rounded-lg border border-[#16C7DF]/40 text-[#0B8294] dark:text-[#16C7DF] font-semibold"
                      >
                        {g.isFeatured ? 'Unfeature' : 'Feature'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void adminUpdateGameCatalogStatus({
                            gameId: g.id,
                            title: g.title,
                            status: g.status === 'approved' ? 'suspended' : 'approved',
                            isFeatured: g.isFeatured,
                            actorUid,
                            actorEmail,
                          }).then(() => {
                            void loadAllAdminData();
                            onCatalogUpdated();
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#8055F7]/15 text-[#8055F7] dark:text-[#C5B0FF] font-semibold"
                      >
                        {g.status === 'approved' ? 'Suspend' : 'Restore'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void adminUpdateGameCatalogStatus({
                            gameId: g.id,
                            title: g.title,
                            status: 'removed',
                            isFeatured: false,
                            actorUid,
                            actorEmail,
                          }).then(() => {
                            void loadAllAdminData();
                            onCatalogUpdated();
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 font-semibold"
                      >
                        Remove Content
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'developers' && (
            <div className="space-y-2.5">
              {developers.map((dev) => (
                <div
                  key={dev.uid}
                  className="p-4 rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#101629] dark:text-white">{dev.studioName}</p>
                    <p className="text-[#525E7A] dark:text-[#A4ADC2]">
                      {dev.contactEmail} · Status: <strong className="uppercase">{dev.status}</strong>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void adminUpdateDeveloperStatus({
                          uid: dev.uid,
                          studioName: dev.studioName,
                          status: 'verified',
                          actorUid,
                          actorEmail,
                        }).then(() => loadAllAdminData())
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void adminUpdateDeveloperStatus({
                          uid: dev.uid,
                          studioName: dev.studioName,
                          status: 'suspended',
                          actorUid,
                          actorEmail,
                        }).then(() => loadAllAdminData())
                      }
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold"
                    >
                      Suspend
                    </button>
                  </div>
                </div>
              ))}
              {developers.length === 0 && (
                <p className="p-6 rounded-2xl bg-white dark:bg-[#172038] text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                  No registered third-party studios yet.
                </p>
              )}
            </div>
          )}

          {tab === 'reports' && (
            <div className="space-y-2.5">
              {reports.map((rep) => (
                <div
                  key={rep.id}
                  className="p-4 rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#101629] dark:text-white">
                      {rep.gameTitle} · <span className="uppercase text-rose-500">{rep.reason}</span>
                    </p>
                    <p className="text-[#525E7A] dark:text-[#A4ADC2]">
                      {rep.details} ({rep.reporterEmail})
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void adminUpdateGameReportStatus({
                          reportId: rep.id,
                          status: 'resolved',
                          resolutionNotes: 'Reviewed and resolved by Admin.',
                          actorUid,
                          actorEmail,
                        }).then(() => loadAllAdminData())
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void adminUpdateGameReportStatus({
                          reportId: rep.id,
                          status: 'dismissed',
                          resolutionNotes: 'Reviewed — no policy violation found.',
                          actorUid,
                          actorEmail,
                        }).then(() => loadAllAdminData())
                      }
                      className="px-3 py-1.5 rounded-lg border border-[#101629]/15 dark:border-white/15 font-semibold"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
              {reports.length === 0 && (
                <p className="p-6 rounded-2xl bg-white dark:bg-[#172038] text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                  Zero open moderation reports or grievance tickets.
                </p>
              )}
            </div>
          )}

          {tab === 'ads' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void adminSaveGamesPlatformConfig({
                  config: adConfig,
                  actorUid,
                  actorEmail,
                }).then(() => {
                  onConfigUpdated(adConfig);
                  setNotice('Games Hub Advertising & Legal Compliance settings saved.');
                  void loadAllAdminData();
                });
              }}
              className="p-5 rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] grid sm:grid-cols-2 gap-4 text-xs"
            >
              <label className="sm:col-span-2 flex items-center gap-2 font-semibold text-[#101629] dark:text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={adConfig.adsEnabled}
                  onChange={(e) => setAdConfig((c) => ({ ...c, adsEnabled: e.target.checked }))}
                />
                <span>Enable Live AdSense / AdMob Inventory Slots (Requires valid Publisher ID)</span>
              </label>

              <label className="sm:col-span-2 flex items-center gap-2 font-semibold text-emerald-600 dark:text-emerald-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adConfig.kidsModeStrictNonPersonalized}
                  onChange={(e) =>
                    setAdConfig((c) => ({ ...c, kidsModeStrictNonPersonalized: e.target.checked }))
                  }
                />
                <span>Enforce Strict Non-Personalized Ads Globally / Child-Safe Protection</span>
              </label>

              <div className="space-y-1">
                <label className="font-semibold">AdSense Publisher ID (ca-pub-...)</label>
                <input
                  type="text"
                  value={adConfig.adsensePublisherId}
                  onChange={(e) => setAdConfig((c) => ({ ...c, adsensePublisherId: e.target.value }))}
                  placeholder="ca-pub-xxxxxxxxxxxxxxxx"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold">AdSense Banner Slot ID</label>
                <input
                  type="text"
                  value={adConfig.adsenseSlotBanner}
                  onChange={(e) => setAdConfig((c) => ({ ...c, adsenseSlotBanner: e.target.value }))}
                  placeholder="1234567890"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold">AdMob Android App ID</label>
                <input
                  type="text"
                  value={adConfig.admobAndroidAppId}
                  onChange={(e) => setAdConfig((c) => ({ ...c, admobAndroidAppId: e.target.value }))}
                  placeholder="ca-app-pub-xxxxxxxxxxxxxxxx~yyyyyyyyyy"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold">AdMob iOS App ID</label>
                <input
                  type="text"
                  value={adConfig.admobIosAppId}
                  onChange={(e) => setAdConfig((c) => ({ ...c, admobIosAppId: e.target.value }))}
                  placeholder="ca-app-pub-xxxxxxxxxxxxxxxx~zzzzzzzzzz"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold">Grievance Officer Name</label>
                <input
                  type="text"
                  value={adConfig.grievanceOfficerName}
                  onChange={(e) => setAdConfig((c) => ({ ...c, grievanceOfficerName: e.target.value }))}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold">Grievance Officer Email</label>
                <input
                  type="email"
                  value={adConfig.grievanceOfficerEmail}
                  onChange={(e) => setAdConfig((c) => ({ ...c, grievanceOfficerEmail: e.target.value }))}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629]"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 rounded-xl m2m-gradient-primary text-white font-bold"
                >
                  Save Advertising &amp; Legal Settings
                </button>
              </div>
            </form>
          )}

          {tab === 'security' && (
            <div className="space-y-4">
              {healthInfo && (
                <div className="p-4 rounded-2xl border border-[#16C7DF]/30 bg-[#101629] text-white text-xs space-y-2 font-mono">
                  <p className="font-bold text-[#16C7DF]">Live Backend Security &amp; Multiplayer Status</p>
                  <pre className="overflow-x-auto text-[11px] text-[#E8ECF5]">
                    {JSON.stringify(healthInfo, null, 2)}
                  </pre>
                </div>
              )}

              <div className="rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-4 space-y-2">
                <h4 className="text-sm font-bold text-[#101629] dark:text-white">
                  Immutable Moderation Audit Trail ({auditLogs.length})
                </h4>
                <div className="space-y-1.5 max-h-[340px] overflow-y-auto text-xs">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-2.5 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-mono font-bold text-[#8055F7] dark:text-[#16C7DF] mr-2">
                          {log.action}
                        </span>
                        <span className="text-[#101629] dark:text-white">{log.summary}</span>
                      </div>
                      <span className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">{log.actorEmail}</span>
                    </div>
                  ))}
                  {auditLogs.length === 0 && (
                    <p className="text-[#525E7A] dark:text-[#A4ADC2]">No admin audit entries recorded yet.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
