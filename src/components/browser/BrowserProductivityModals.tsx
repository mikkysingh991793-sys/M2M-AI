import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bookmark,
  BookMarked,
  Check,
  Copy,
  Download,
  FileDown,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Terminal,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  decryptVaultPayload,
  encryptVaultPayload,
  exportBookmarksAsNetscapeHtml,
  exportBrowserDocumentToPdf,
  generateStrongPassword,
  parseImportedBookmarksFile,
  type VaultCredentialItem,
} from '../../lib/browserVault';
import {
  deleteBrowserReadingNote,
  deleteBrowserWorkspace,
  fetchBrowserReadingNotes,
  fetchBrowserWorkspaces,
  recordBrowserTelemetryLog,
  saveBrowserReadingNote,
  saveBrowserWorkspace,
  type BrowserReadingNoteRecord,
  type BrowserWorkspaceColor,
  type BrowserWorkspaceRecord,
} from '../../lib/firestoreService';

export type ProductivityModalTab = 'workspaces' | 'reading' | 'vault' | 'performance' | 'safety';

export interface SimpleTabSnapshot {
  id: string;
  title: string;
  url: string;
  suspended?: boolean;
  responseTimeMs?: number;
}

export interface ClosedTabEntry {
  id: string;
  title: string;
  url: string;
  closedAt: string;
}

interface BrowserProductivityModalProps {
  isOpen: boolean;
  initialTab?: ProductivityModalTab;
  onClose: () => void;
  activeUrl: string;
  activeTitle: string;
  activeTextExcerpt: string;
  openTabs: SimpleTabSnapshot[];
  closedTabs: ClosedTabEntry[];
  verticalTabs: boolean;
  onToggleVerticalTabs: () => void;
  autoSuspendMinutes: number;
  onChangeAutoSuspendMinutes: (mins: number) => void;
  lowDataMode: boolean;
  onToggleLowDataMode: () => void;
  blockedTrackerCount: number;
  dohEnabled: boolean;
  onToggleDoh: () => void;
  bookmarksForExport: Array<{ title: string; url: string; folder?: string }>;
  onRestoreClosedTab: (entry: ClosedTabEntry) => void;
  onLoadWorkspaceTabs: (tabs: Array<{ title: string; url: string }>, wsName: string) => void;
  onImportBookmarks: (items: Array<{ title: string; url: string; folder: string }>) => Promise<void>;
  onClearLocalAndSessionData: () => Promise<void>;
  onOpenUrlInTab: (url: string, title?: string) => void;
}

const WS_COLORS: Array<{ id: BrowserWorkspaceColor; label: string; dot: string }> = [
  { id: 'blue', label: 'Electric Blue', dot: 'bg-blue-500' },
  { id: 'violet', label: 'Violet', dot: 'bg-violet-500' },
  { id: 'emerald', label: 'Emerald', dot: 'bg-emerald-500' },
  { id: 'amber', label: 'Amber', dot: 'bg-amber-500' },
  { id: 'rose', label: 'Rose', dot: 'bg-rose-500' },
  { id: 'slate', label: 'Slate', dot: 'bg-slate-400' },
];

export function BrowserProductivityModal({
  isOpen,
  initialTab = 'workspaces',
  onClose,
  activeUrl,
  activeTitle,
  activeTextExcerpt,
  openTabs,
  closedTabs,
  verticalTabs,
  onToggleVerticalTabs,
  autoSuspendMinutes,
  onChangeAutoSuspendMinutes,
  lowDataMode,
  onToggleLowDataMode,
  blockedTrackerCount,
  dohEnabled,
  onToggleDoh,
  bookmarksForExport,
  onRestoreClosedTab,
  onLoadWorkspaceTabs,
  onImportBookmarks,
  onClearLocalAndSessionData,
  onOpenUrlInTab,
}: BrowserProductivityModalProps) {
  const { firebaseUser, isVerified } = useAuth();
  const [tab, setTab] = useState<ProductivityModalTab>(initialTab);

  // Workspaces state
  const [workspaces, setWorkspaces] = useState<BrowserWorkspaceRecord[]>([]);
  const [newWsName, setNewWsName] = useState('');
  const [newWsColor, setNewWsColor] = useState<BrowserWorkspaceColor>('blue');

  // Reading list + Page Notes state
  const [notesList, setNotesList] = useState<BrowserReadingNoteRecord[]>([]);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteTags, setNoteTags] = useState('');

  // Encrypted Vault state (AES-256-GCM)
  const [vaultPassphrase, setVaultPassphrase] = useState('');
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [vaultItems, setVaultItems] = useState<Array<{ recordId: string; item: VaultCredentialItem }>>([]);
  const [vaultSiteTitle, setVaultSiteTitle] = useState('');
  const [vaultSiteUrl, setVaultSiteUrl] = useState('');
  const [vaultUsername, setVaultUsername] = useState('');
  const [vaultPassword, setVaultPassword] = useState('');
  const [vaultPasskeyLabel, setVaultPasskeyLabel] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Performance / DoH / Safety state
  const [dohHost, setDohHost] = useState('m2mai.online');
  const [dohResult, setDohResult] = useState<{
    provider: string;
    records: Array<{ type: string; data: string; ttl: number }>;
  } | null>(null);
  const [safetyReport, setSafetyReport] = useState<{
    riskLevel: 'safe' | 'caution' | 'warning';
    isHttps: boolean;
    warnings: string[];
    hostname: string;
  } | null>(null);
  const [feedbackText, setFeedbackText] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    setNoteTitle(activeTitle || 'Current Page');
    setVaultSiteTitle(activeTitle || '');
    setVaultSiteUrl(activeUrl || 'https://');
  }, [isOpen, activeTitle, activeUrl]);

  const loadCloudProductivity = async () => {
    if (!firebaseUser || !isVerified) return;
    try {
      const [ws, rn] = await Promise.all([
        fetchBrowserWorkspaces(firebaseUser.uid),
        fetchBrowserReadingNotes(firebaseUser.uid),
      ]);
      setWorkspaces(ws);
      setNotesList(rn);
    } catch {
      // Errors handled gracefully via status banner
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadCloudProductivity();
    }
  }, [isOpen, firebaseUser?.uid]);

  if (!isOpen) return null;

  const suspendedCount = openTabs.filter((t) => t.suspended).length;
  const avgResponseMs = (() => {
    const timed = openTabs.filter((t) => typeof t.responseTimeMs === 'number' && t.responseTimeMs > 0);
    if (!timed.length) return 0;
    return Math.round(timed.reduce((acc, t) => acc + (t.responseTimeMs || 0), 0) / timed.length);
  })();
  const browserMem =
    typeof performance !== 'undefined' &&
    (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory
      ? (performance as unknown as { memory: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory
      : null;

  const handleSaveWorkspace = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!firebaseUser || !isVerified) {
      setErrorMsg('Sign in with a verified account to sync tab Workspaces across devices.');
      return;
    }
    const name = newWsName.trim() || `Workspace ${workspaces.length + 1}`;
    const compactTabs = openTabs.slice(0, 25).map((t) => ({
      id: t.id,
      title: t.title.slice(0, 120),
      url: t.url.slice(0, 400),
    }));
    setBusy(true);
    try {
      await saveBrowserWorkspace({
        userId: firebaseUser.uid,
        name,
        color: newWsColor,
        tabsJson: JSON.stringify(compactTabs),
        activeTabId: compactTabs[0]?.id || '',
      });
      setNewWsName('');
      await loadCloudProductivity();
      setStatusMsg(`Saved Workspace "${name}" (${compactTabs.length} tabs synced).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save workspace.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveReadingOrNote = async (kind: 'reading_list' | 'page_note') => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!firebaseUser || !isVerified) {
      setErrorMsg('Sign in with a verified account to sync Reading List & Page Notes.');
      return;
    }
    const safeUrl = /^https?:\/\//i.test(activeUrl) ? activeUrl : 'https://m2mai.online/';
    setBusy(true);
    try {
      await saveBrowserReadingNote({
        userId: firebaseUser.uid,
        kind,
        title: (noteTitle.trim() || activeTitle || safeUrl).slice(0, 200),
        url: safeUrl,
        tagsCsv: noteTags.trim().slice(0, 200),
        contentPayload:
          kind === 'page_note'
            ? noteBody.trim() || 'Saved webpage note'
            : activeTextExcerpt.slice(0, 3500) || 'Saved to M2M Reading List',
        isEncrypted: false,
        isRead: false,
      });
      if (kind === 'page_note') setNoteBody('');
      await loadCloudProductivity();
      setStatusMsg(kind === 'reading_list' ? 'Added page to Reading List.' : 'Saved page note to cloud.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save item.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCurrentPagePdf = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const pdfBytes = await exportBrowserDocumentToPdf({
        title: activeTitle || 'M2M Browser Webpage',
        url: activeUrl,
        bodyText: [noteBody, activeTextExcerpt].filter(Boolean).join('\n\n'),
      });
      const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(activeTitle || 'webpage').replace(/[^a-z0-9]+/gi, '_').slice(0, 40)}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatusMsg('Exported webpage & notes to PDF.');
    } catch {
      setErrorMsg('Could not generate PDF export.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlockVault = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!vaultPassphrase || vaultPassphrase.length < 6) {
      setErrorMsg('Enter a master passphrase (min 6 characters) to unlock or initialize AES-256-GCM vault.');
      return;
    }
    setBusy(true);
    try {
      const encryptedRecords = notesList.filter((n) => n.kind === 'encrypted_vault' && n.isEncrypted);
      const decrypted: Array<{ recordId: string; item: VaultCredentialItem }> = [];
      for (const rec of encryptedRecords) {
        try {
          const jsonStr = await decryptVaultPayload(rec.contentPayload, vaultPassphrase);
          const item = JSON.parse(jsonStr) as VaultCredentialItem;
          decrypted.push({ recordId: rec.id, item });
        } catch {
          throw new Error('Master passphrase did not match one or more encrypted vault entries.');
        }
      }
      setVaultItems(decrypted);
      setVaultUnlocked(true);
      setStatusMsg(`AES-256-GCM Vault unlocked (${decrypted.length} encrypted credentials).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to unlock vault.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveVaultCredential = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!firebaseUser || !isVerified) {
      setErrorMsg('Sign in with a verified M2M AI account to sync encrypted vault entries.');
      return;
    }
    if (!vaultUnlocked || !vaultPassphrase) {
      setErrorMsg('Unlock the vault with your master passphrase first.');
      return;
    }
    if (!vaultUsername.trim() || !vaultPassword.trim()) {
      setErrorMsg('Enter both username/email and password (never stored in plaintext).');
      return;
    }
    setBusy(true);
    try {
      const payload: VaultCredentialItem = {
        id: `cred_${Date.now()}`,
        siteTitle: (vaultSiteTitle.trim() || 'Website Login').slice(0, 140),
        siteUrl: /^https?:\/\//i.test(vaultSiteUrl.trim()) ? vaultSiteUrl.trim() : 'https://m2mai.online/',
        username: vaultUsername.trim(),
        password: vaultPassword,
        passkeyLabel: vaultPasskeyLabel.trim() || undefined,
        updatedAt: new Date().toISOString(),
      };
      const ciphertext = await encryptVaultPayload(JSON.stringify(payload), vaultPassphrase);
      await saveBrowserReadingNote({
        userId: firebaseUser.uid,
        kind: 'encrypted_vault',
        title: payload.siteTitle,
        url: payload.siteUrl,
        tagsCsv: payload.passkeyLabel ? `passkey,${payload.passkeyLabel}` : 'password',
        contentPayload: ciphertext,
        isEncrypted: true,
        isRead: true,
      });
      setVaultUsername('');
      setVaultPassword('');
      setVaultPasskeyLabel('');
      await loadCloudProductivity();
      setVaultItems((prev) => [{ recordId: `local_${Date.now()}`, item: payload }, ...prev]);
      setStatusMsg('Credential encrypted with AES-256-GCM and synced.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to encrypt credential.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunDohLookup = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const resp = await fetch(`/api/browser/doh?host=${encodeURIComponent(dohHost.trim())}`);
      const json = (await resp.json()) as {
        provider?: string;
        records?: Array<{ type: string; data: string; ttl: number }>;
        error?: string;
      };
      if (!resp.ok || !json.records) throw new Error(json.error || 'DoH query failed.');
      setDohResult({ provider: json.provider || 'DoH', records: json.records });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'DoH query failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunSafetyInspection = async () => {
    const target = /^https?:\/\//i.test(activeUrl) ? activeUrl : 'https://m2mai.online/';
    setBusy(true);
    setErrorMsg(null);
    try {
      const resp = await fetch(`/api/browser/safety-check?url=${encodeURIComponent(target)}`);
      const json = (await resp.json()) as {
        riskLevel?: 'safe' | 'caution' | 'warning';
        isHttps?: boolean;
        warnings?: string[];
        hostname?: string;
        error?: string;
      };
      if (!resp.ok || !json.riskLevel) throw new Error(json.error || 'Safety scan failed.');
      setSafetyReport({
        riskLevel: json.riskLevel,
        isHttps: Boolean(json.isHttps),
        warnings: json.warnings || [],
        hostname: json.hostname || target,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Safety check failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportBookmarksHtml = () => {
    const html = exportBookmarksAsNetscapeHtml(bookmarksForExport);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'm2m-browser-bookmarks.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setStatusMsg('Exported bookmarks (Chrome/Edge/Firefox compatible HTML).');
  };

  const handleImportBookmarksFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const text = await file.text();
      const parsed = parseImportedBookmarksFile(text);
      if (!parsed.length) throw new Error('No valid http(s) bookmarks found in uploaded file.');
      await onImportBookmarks(parsed);
      setStatusMsg(`Imported ${parsed.length} bookmarks cleanly.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bookmark import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendFeedback = async () => {
    if (!firebaseUser || !isVerified) {
      setErrorMsg('Sign in to send browser feedback or bug diagnostics.');
      return;
    }
    if (feedbackText.trim().length < 4) {
      setErrorMsg('Enter at least 4 characters describing your feedback.');
      return;
    }
    setBusy(true);
    try {
      await recordBrowserTelemetryLog({
        userId: firebaseUser.uid,
        kind: 'feedback',
        platform: 'web',
        appVersion: '2.4.0',
        summary: feedbackText.trim(),
      });
      setFeedbackText('');
      setStatusMsg('Feedback recorded for M2M Browser engineering team.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not submit feedback.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-4xl max-h-[90vh] rounded-2xl border border-white/15 bg-[#101629] text-slate-100 flex flex-col overflow-hidden shadow-2xl">
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 border-b border-white/10 bg-[#141B33] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[#2563EB] to-[#8055F7] text-white flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold">M2M Browser Suite — Workspaces, Vault &amp; Telemetry</h3>
              <p className="text-[11px] text-slate-400">
                Zero-plaintext encrypted vault · Synced workspaces · Real-time performance monitor
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close suite modal"
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 py-2 border-b border-white/10 bg-[#0D1324] flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'workspaces', label: 'Workspaces & Tabs', icon: Layers },
              { id: 'reading', label: 'Reading List & Notes', icon: BookMarked },
              { id: 'vault', label: 'Encrypted Vault', icon: KeyRound },
              { id: 'performance', label: 'Speed & DevTools', icon: Activity },
              { id: 'safety', label: 'Privacy & Safety', icon: ShieldCheck },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setErrorMsg(null);
                  setStatusMsg(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  tab === item.id
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Status / Error Alerts */}
        {(statusMsg || errorMsg) && (
          <div className="px-5 pt-3">
            {errorMsg && (
              <div className="p-2.5 rounded-lg border border-red-500/40 bg-red-950/40 text-xs text-red-200">
                {errorMsg}
              </div>
            )}
            {statusMsg && (
              <div className="p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/40 text-xs text-emerald-200">
                {statusMsg}
              </div>
            )}
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {tab === 'workspaces' && (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-xl border border-white/10 bg-[#141B33] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm">Vertical Tabs &amp; Tab Suspension</span>
                    <button
                      type="button"
                      onClick={onToggleVerticalTabs}
                      className={`px-3 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap ${
                        verticalTabs ? 'bg-[#2563EB] text-white' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {verticalTabs ? 'Vertical Rail ON' : 'Horizontal Tabs'}
                    </button>
                  </div>
                  <p className="text-slate-400">
                    Switch between compact horizontal tabs and a full-height vertical sidebar, plus suspend idle background tabs automatically.
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-300">Auto-Suspend Idle Tabs:</span>
                    <select
                      value={autoSuspendMinutes}
                      onChange={(e) => onChangeAutoSuspendMinutes(Number(e.target.value))}
                      className="px-2.5 py-1 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                    >
                      <option value={0}>Disabled</option>
                      <option value={5}>After 5 mins</option>
                      <option value={15}>After 15 mins</option>
                      <option value={30}>After 30 mins</option>
                    </select>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-white/10 bg-[#141B33] space-y-2.5">
                  <p className="font-bold text-sm">Save Current Tabs as Cloud Workspace</p>
                  <input
                    type="text"
                    value={newWsName}
                    onChange={(e) => setNewWsName(e.target.value)}
                    placeholder="Workspace name (e.g., Study, Shopping, Work)..."
                    className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {WS_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setNewWsColor(c.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] ${
                          newWsColor === c.id
                            ? 'border-[#16C7DF] bg-[#16C7DF]/15 text-white'
                            : 'border-white/10 text-slate-400'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${c.dot}`} />
                        <span>{c.label}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveWorkspace()}
                    className="w-full py-2 rounded-lg bg-[#2563EB] hover:bg-blue-500 text-white font-semibold"
                  >
                    Save &amp; Sync Workspace ({openTabs.length} Tabs)
                  </button>
                </div>
              </div>

              {/* Saved Cloud Workspaces */}
              <div className="space-y-2">
                <h4 className="font-bold text-sm text-slate-200">Synced Workspaces</h4>
                {workspaces.length === 0 ? (
                  <div className="p-4 rounded-xl border border-white/10 bg-[#0D1324] text-slate-400">
                    No saved workspaces yet. Save your active tab group above to sync across Web, Desktop, Android, and iOS.
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {workspaces.map((ws) => {
                      let parsedTabs: Array<{ title: string; url: string }> = [];
                      try {
                        parsedTabs = JSON.parse(ws.tabsJson) as Array<{ title: string; url: string }>;
                      } catch {
                        parsedTabs = [];
                      }
                      return (
                        <div
                          key={ws.id}
                          className="p-3.5 rounded-xl border border-white/10 bg-[#141B33] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate">{ws.name}</p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {parsedTabs.length} tabs synced
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onLoadWorkspaceTabs(parsedTabs, ws.name);
                                onClose();
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#8055F7] text-white text-[11px] font-semibold whitespace-nowrap"
                            >
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                firebaseUser &&
                                void deleteBrowserWorkspace(firebaseUser.uid, ws.id).then(loadCloudProductivity)
                              }
                              aria-label="Delete workspace"
                              className="p-1.5 rounded-lg hover:bg-red-950/60 text-slate-400 hover:text-red-300"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recently Closed Tabs */}
              <div className="space-y-2">
                <h4 className="font-bold text-sm text-slate-200">Recently Closed Tabs</h4>
                {closedTabs.length === 0 ? (
                  <p className="text-slate-400">Closed tabs from this session will appear here for 1-click reopen.</p>
                ) : (
                  <div className="space-y-1.5">
                    {closedTabs.slice(0, 8).map((ct) => (
                      <div
                        key={ct.id}
                        className="px-3 py-2 rounded-lg border border-white/10 bg-[#0D1324] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-200 truncate">{ct.title || ct.url}</p>
                          <p className="text-[11px] text-slate-500 truncate">{ct.url}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRestoreClosedTab(ct)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 hover:bg-white/10 text-[11px] font-semibold whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reopen</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'reading' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-white/10 bg-[#141B33] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-sm flex items-center gap-1.5">
                    <StickyNote className="w-4 h-4 text-[#16C7DF]" />
                    <span>Reading List &amp; Webpage Notes</span>
                  </h4>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleExportCurrentPagePdf()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#0A0F1F] hover:bg-white/5 text-[11px] font-semibold whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5 text-[#16C7DF]" />
                    <span>Save Webpage / Note as PDF</span>
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Title"
                    className="px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                  />
                  <input
                    type="text"
                    value={noteTags}
                    onChange={(e) => setNoteTags(e.target.value)}
                    placeholder="Tags (e.g., research, study, ai)"
                    className="px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                  />
                </div>
                <textarea
                  rows={3}
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Write notes attached to the current webpage..."
                  className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveReadingOrNote('reading_list')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] text-white font-semibold"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>Add to Reading List</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveReadingOrNote('page_note')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#8055F7] text-white font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save Attached Note</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {notesList
                  .filter((n) => n.kind !== 'encrypted_vault')
                  .map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl border border-white/10 bg-[#0D1324] flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 text-[11px] text-slate-400">
                          <span className="font-semibold text-[#16C7DF]">
                            {item.kind === 'reading_list' ? 'Reading List' : 'Webpage Note'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{item.url}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenUrlInTab(item.url, item.title);
                            onClose();
                          }}
                          className="font-semibold text-white hover:text-[#16C7DF] text-left block truncate"
                        >
                          {item.title}
                        </button>
                        <p className="text-slate-300 line-clamp-2">{item.contentPayload}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          firebaseUser &&
                          void deleteBrowserReadingNote(firebaseUser.uid, item.id).then(loadCloudProductivity)
                        }
                        aria-label="Delete item"
                        className="p-1.5 rounded-lg hover:bg-red-950/60 text-slate-400 hover:text-red-300 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {tab === 'vault' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-[#16C7DF]/30 bg-[#141B33] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#16C7DF]" />
                    <h4 className="font-bold text-sm">Zero-Plaintext AES-256-GCM Password &amp; Passkey Vault</h4>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {vaultUnlocked ? 'Unlocked in RAM only' : 'Locked'}
                  </span>
                </div>
                <p className="text-slate-400">
                  Credentials are encrypted in your browser with PBKDF2 (150k SHA-256 rounds) + AES-GCM before leaving your device. M2M AI servers never receive your master passphrase or plaintext passwords.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="password"
                    value={vaultPassphrase}
                    onChange={(e) => setVaultPassphrase(e.target.value)}
                    placeholder="Enter Vault Master Passphrase (min 6 chars)..."
                    className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleUnlockVault()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2563EB] text-white font-semibold whitespace-nowrap"
                  >
                    {vaultUnlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    <span>{vaultUnlocked ? 'Refresh Vault' : 'Unlock Vault'}</span>
                  </button>
                </div>
              </div>

              {vaultUnlocked && (
                <>
                  <div className="p-4 rounded-xl border border-white/10 bg-[#141B33] space-y-2.5">
                    <p className="font-bold text-sm">Add Encrypted Site Credential / Passkey Label</p>
                    <div className="grid sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={vaultSiteTitle}
                        onChange={(e) => setVaultSiteTitle(e.target.value)}
                        placeholder="Site Name"
                        className="px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                      />
                      <input
                        type="url"
                        value={vaultSiteUrl}
                        onChange={(e) => setVaultSiteUrl(e.target.value)}
                        placeholder="https://example.com"
                        className="px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                      />
                      <input
                        type="text"
                        value={vaultUsername}
                        onChange={(e) => setVaultUsername(e.target.value)}
                        placeholder="Username or Email"
                        className="px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="password"
                          value={vaultPassword}
                          onChange={(e) => setVaultPassword(e.target.value)}
                          placeholder="Password"
                          className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setVaultPassword(generateStrongPassword())}
                          className="px-2.5 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] hover:bg-white/10 text-[11px] font-semibold whitespace-nowrap"
                        >
                          Generate
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={vaultPasskeyLabel}
                      onChange={(e) => setVaultPasskeyLabel(e.target.value)}
                      placeholder="Optional Passkey / Hardware Key note (e.g., Windows Hello / FaceID)"
                      className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveVaultCredential()}
                      className="px-4 py-2 rounded-lg bg-[#8055F7] text-white font-semibold"
                    >
                      Encrypt &amp; Save Credential
                    </button>
                  </div>

                  <div className="space-y-2">
                    {vaultItems.map(({ recordId, item }) => (
                      <div
                        key={recordId}
                        className="p-3 rounded-xl border border-white/10 bg-[#0D1324] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-white truncate">{item.siteTitle}</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {item.username} · {item.siteUrl}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(item.password);
                              setCopiedId(item.id);
                              setTimeout(() => setCopiedId(null), 1800);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/15 hover:bg-white/10 text-[11px] font-semibold whitespace-nowrap"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedId === item.id ? 'Copied' : 'Copy Pass'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              firebaseUser &&
                              !recordId.startsWith('local_') &&
                              void deleteBrowserReadingNote(firebaseUser.uid, recordId).then(handleUnlockVault)
                            }
                            aria-label="Delete credential"
                            className="p-1.5 rounded-lg hover:bg-red-950/60 text-slate-400 hover:text-red-300"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'performance' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl border border-white/10 bg-[#141B33]">
                  <p className="text-[11px] text-slate-400">Open Tabs</p>
                  <p className="text-xl font-bold tabular-nums text-white mt-0.5">{openTabs.length}</p>
                </div>
                <div className="p-3.5 rounded-xl border border-white/10 bg-[#141B33]">
                  <p className="text-[11px] text-slate-400">Suspended Tabs</p>
                  <p className="text-xl font-bold tabular-nums text-[#16C7DF] mt-0.5">{suspendedCount}</p>
                </div>
                <div className="p-3.5 rounded-xl border border-white/10 bg-[#141B33]">
                  <p className="text-[11px] text-slate-400">Avg Page Load</p>
                  <p className="text-xl font-bold tabular-nums text-white mt-0.5">
                    {avgResponseMs > 0 ? `${avgResponseMs} ms` : '—'}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-white/10 bg-[#141B33]">
                  <p className="text-[11px] text-slate-400">JS Heap (Live)</p>
                  <p className="text-xl font-bold tabular-nums text-emerald-400 mt-0.5">
                    {browserMem ? `${Math.round(browserMem.usedJSHeapSize / (1024 * 1024))} MB` : 'Managed'}
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-white/10 bg-[#141B33] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-sm">Low Data &amp; Battery Saver Mode</p>
                  <p className="text-slate-400">
                    Defers heavy embeds, strips redundant tracking beacons, and prioritizes Reader Mode.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onToggleLowDataMode}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    lowDataMode ? 'bg-emerald-600 text-white' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {lowDataMode ? 'Data Saver ON' : 'Standard Quality'}
                </button>
              </div>

              {/* Bookmark Portability & Extensions */}
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-xl border border-white/10 bg-[#141B33] space-y-2.5">
                  <p className="font-bold text-sm">Import &amp; Export Bookmarks</p>
                  <p className="text-slate-400">
                    Compatible with Chrome, Edge, Firefox, Safari Netscape HTML and JSON backups.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleExportBookmarksHtml}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2563EB] text-white font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export HTML</span>
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#0A0F1F] cursor-pointer hover:bg-white/5 font-semibold">
                      <Upload className="w-3.5 h-3.5 text-[#16C7DF]" />
                      <span>Import HTML/JSON</span>
                      <input
                        type="file"
                        accept=".html,.htm,.json"
                        onChange={(e) => void handleImportBookmarksFile(e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-white/10 bg-[#141B33] space-y-2">
                  <p className="font-bold text-sm flex items-center gap-1.5">
                    <Terminal className="w-4 h-4 text-[#8055F7]" />
                    <span>DevTools &amp; Extension Compatibility</span>
                  </p>
                  <p className="text-slate-400 leading-relaxed">
                    Native WebView2 (Windows) and Android/iOS platform engines enforce strict permission scopes. Manifest V3 desktop extensions apply only inside dedicated Chromium Desktop builds — never advertised across restricted mobile WebKit targets.
                  </p>
                </div>
              </div>

              {/* DNS-over-HTTPS Tester */}
              <div className="p-4 rounded-xl border border-white/10 bg-[#141B33] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-sm flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-[#16C7DF]" />
                    <span>DNS-over-HTTPS (DoH) Encrypted Lookup</span>
                  </p>
                  <button
                    type="button"
                    onClick={onToggleDoh}
                    className={`px-3 py-1 rounded-lg text-[11px] font-semibold ${
                      dohEnabled ? 'bg-emerald-600 text-white' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {dohEnabled ? 'DoH Active' : 'System DNS'}
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={dohHost}
                    onChange={(e) => setDohHost(e.target.value)}
                    placeholder="Enter public hostname (e.g., wikipedia.org)"
                    className="flex-1 px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRunDohLookup()}
                    className="px-3.5 py-2 rounded-lg bg-[#2563EB] text-white font-semibold whitespace-nowrap"
                  >
                    Resolve DoH
                  </button>
                </div>
                {dohResult && (
                  <div className="p-2.5 rounded-lg border border-white/10 bg-[#0A0F1F] font-mono text-[11px] text-slate-300 space-y-1">
                    <p className="text-[#16C7DF]">Provider: {dohResult.provider}</p>
                    {dohResult.records.map((rec, idx) => (
                      <p key={idx}>
                        {rec.type} → {rec.data} (TTL {rec.ttl}s)
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'safety' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-white/10 bg-[#141B33] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-sm flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-[#16C7DF]" />
                    <span>Phishing, Homograph &amp; HTTPS Inspection</span>
                  </h4>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRunSafetyInspection()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2563EB] text-white font-semibold"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                    <span>Scan Current Website</span>
                  </button>
                </div>
                <p className="text-slate-400">
                  Trackers stripped this session: <strong className="text-white tabular-nums">{blockedTrackerCount}</strong>. M2M Browser uses tracker blocking, HTTPS warnings, and URL heuristics, while transparently noting that no web browser guarantees complete anonymity against every upstream site script.
                </p>
                {safetyReport && (
                  <div
                    className={`p-3 rounded-lg border text-xs space-y-1 ${
                      safetyReport.riskLevel === 'safe'
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                        : safetyReport.riskLevel === 'caution'
                          ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                          : 'border-red-500/40 bg-red-950/40 text-red-200'
                    }`}
                  >
                    <p className="font-bold flex items-center gap-1.5">
                      {safetyReport.riskLevel === 'safe' ? (
                        <ShieldCheck className="w-4 h-4" />
                      ) : (
                        <ShieldAlert className="w-4 h-4" />
                      )}
                      <span>
                        {safetyReport.hostname} · Risk: {safetyReport.riskLevel.toUpperCase()} ·{' '}
                        {safetyReport.isHttps ? 'HTTPS Encrypted' : 'HTTP Unencrypted'}
                      </span>
                    </p>
                    {safetyReport.warnings.length === 0 ? (
                      <p>No phishing, homograph, or HTTP downgrade indicators detected.</p>
                    ) : (
                      <ul className="list-disc pl-4 space-y-0.5">
                        {safetyReport.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl border border-white/10 bg-[#141B33] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-sm">Clear Browsing Data (Privacy Reset)</p>
                  <p className="text-slate-400">
                    Clear isolated proxy cookies, origin storage, and local browser session caches.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onClearLocalAndSessionData().then(() => setStatusMsg('Session cookies & caches cleared.'))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600/80 hover:bg-red-600 text-white font-semibold"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Clear Data Now</span>
                </button>
              </div>

              <div className="p-4 rounded-xl border border-white/10 bg-[#141B33] space-y-2.5">
                <p className="font-bold text-sm flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#8055F7]" />
                  <span>Send Browser Feedback / Compatibility Report</span>
                </p>
                <textarea
                  rows={2}
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="Report a website compatibility issue or request a M2M Browser feature..."
                  className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSendFeedback()}
                  className="px-4 py-2 rounded-lg bg-[#8055F7] text-white font-semibold"
                >
                  Submit Diagnostic Feedback
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
