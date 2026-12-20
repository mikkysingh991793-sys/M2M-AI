import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Clock,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  Globe,
  KeyRound,
  Keyboard,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import {
  decryptVaultPayload,
  encryptVaultPayload,
  exportBookmarksAsNetscapeHtml,
  generateStrongPassword,
  parseImportedBookmarksFile,
  type VaultCredentialItem,
} from '../../lib/browserVault';
import {
  saveBrowserReadingNote,
  type BrowserBookmarkRecord,
  type BrowserReadingNoteRecord,
} from '../../lib/firestoreService';
import { useAuth } from '../../context/AuthContext';
import {
  KEYBOARD_SHORTCUTS_REF,
  SEARCH_ENGINES,
  THEME_PRESETS,
  getHostnameLabel,
  isRiskyDownloadUrl,
  sanitizePublicNavigationUrl,
  type AutofillProfile,
  type BrowserPermissionState,
  type BrowserSettingsState,
  type BrowserThemePreset,
  type DownloadEntry,
  type LocalHistoryEntry,
  type M2MBrowserTab,
  type SitePermissionConfig,
} from './types';

interface BrowserInternalPagesProps {
  tab: M2MBrowserTab;
  isLight: boolean;
  settings: BrowserSettingsState;
  onUpdateSettings: (patch: Partial<BrowserSettingsState>) => void;
  bookmarks: BrowserBookmarkRecord[];
  localHistory: LocalHistoryEntry[];
  downloads: DownloadEntry[];
  readingNotes: BrowserReadingNoteRecord[];
  autofillProfiles: AutofillProfile[];
  trackersBlockedCount: number;
  onOpenUrl: (url: string) => void;
  onAddBookmark: (title: string, url: string, folder: string) => Promise<void>;
  onDeleteBookmark: (id: string) => Promise<void>;
  onTogglePinBookmark: (bm: BrowserBookmarkRecord) => Promise<void>;
  onDeleteHistoryItem: (id: string) => void;
  onClearAllHistory: () => Promise<void>;
  onAddDownload: (url: string, filename?: string) => void;
  onClearDownloads: () => void;
  onSaveAutofillProfiles: (profiles: AutofillProfile[]) => void;
  onRefreshCloudData: () => Promise<void>;
  onDeleteReadingNote: (id: string) => Promise<void>;
  onOpenAuth?: (mode: 'login' | 'signup') => void;
  onOpenBilling?: () => void;
  onOpenAiWithPdf: (fileName: string, excerpt: string) => void;
  onUpdateTab: (tabId: string, patch: Partial<M2MBrowserTab>) => void;
}

export function BrowserInternalPages({
  tab,
  isLight,
  settings,
  onUpdateSettings,
  bookmarks,
  localHistory,
  downloads,
  readingNotes,
  autofillProfiles,
  trackersBlockedCount,
  onOpenUrl,
  onAddBookmark,
  onDeleteBookmark,
  onTogglePinBookmark,
  onDeleteHistoryItem,
  onClearAllHistory,
  onAddDownload,
  onClearDownloads,
  onSaveAutofillProfiles,
  onRefreshCloudData,
  onDeleteReadingNote,
  onOpenAuth,
  onOpenBilling,
  onOpenAiWithPdf,
  onUpdateTab,
}: BrowserInternalPagesProps) {
  const { firebaseUser, userProfile, isAdmin } = useAuth();

  // Shared styling tokens
  const pageBg = isLight ? 'bg-[#F4F6FA] text-slate-900' : 'bg-[#0C1222] text-slate-100';
  const cardCls = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-[#131B31] border-white/10 text-slate-100';
  const inputCls = isLight
    ? 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
    : 'bg-[#0A1020] border-white/15 text-white placeholder:text-slate-500';
  const mutedCls = isLight ? 'text-slate-500' : 'text-slate-400';

  // Bookmarks state
  const [bmSearch, setBmSearch] = useState('');
  const [bmFolder, setBmFolder] = useState('All');
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');
  const [newBmFolder, setNewBmFolder] = useState('General');
  const [bmStatus, setBmStatus] = useState<string | null>(null);

  // History state
  const [histSearch, setHistSearch] = useState('');

  // Downloads state
  const [dlUrl, setDlUrl] = useState('');
  const [dlError, setDlError] = useState<string | null>(null);

  // Privacy live scanners state
  const [scanUrl, setScanUrl] = useState('https://example.com');
  const [scanResult, setScanResult] = useState<{
    url: string;
    riskLevel: string;
    isHttps: boolean;
    warnings: string[];
  } | null>(null);
  const [scanLoading, setScanLoading] = useState(false);

  const [dohHost, setDohHost] = useState('example.com');
  const [dohResult, setDohResult] = useState<{
    provider: string;
    encrypted: boolean;
    records: Array<{ type: string; data: string; ttl: number }>;
  } | null>(null);
  const [dohLoading, setDohLoading] = useState(false);
  const [privacyNotice, setPrivacyNotice] = useState<string | null>(null);

  // Encrypted Vault state
  const [vaultPassphrase, setVaultPassphrase] = useState('');
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [vaultItems, setVaultItems] = useState<VaultCredentialItem[]>([]);
  const [vaultDocId, setVaultDocId] = useState<string | undefined>(undefined);
  const [vaultStatus, setVaultStatus] = useState<string | null>(null);
  const [showVaultPass, setShowVaultPass] = useState(false);
  const [credTitle, setCredTitle] = useState('');
  const [credUrl, setCredUrl] = useState('');
  const [credUser, setCredUser] = useState('');
  const [credPassword, setCredPassword] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Autofill state
  const [afLabel, setAfLabel] = useState('');
  const [afName, setAfName] = useState('');
  const [afEmail, setAfEmail] = useState('');
  const [afPhone, setAfPhone] = useState('');
  const [afAddress, setAfAddress] = useState('');

  const folders = useMemo(() => {
    const set = new Set<string>(['All']);
    bookmarks.forEach((b) => set.add(b.folder || 'General'));
    return Array.from(set);
  }, [bookmarks]);

  const filteredBookmarks = useMemo(() => {
    const q = bmSearch.trim().toLowerCase();
    return bookmarks.filter((b) => {
      if (bmFolder !== 'All' && (b.folder || 'General') !== bmFolder) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.url.toLowerCase().includes(q) ||
        (b.folder || '').toLowerCase().includes(q)
      );
    });
  }, [bookmarks, bmFolder, bmSearch]);

  const groupedHistory = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    const filtered = localHistory.filter(
      (h) => !q || h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)
    );
    const groups: Record<string, LocalHistoryEntry[]> = {};
    filtered.forEach((entry) => {
      const label = new Date(entry.visitedAt).toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      if (!groups[label]) groups[label] = [];
      groups[label].push(entry);
    });
    return Object.entries(groups);
  }, [localHistory, histSearch]);

  const handleExportBookmarks = () => {
    const html = exportBookmarksAsNetscapeHtml(bookmarks);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'm2m-browser-bookmarks.html';
    a.click();
    URL.revokeObjectURL(url);
    setBmStatus(`Exported ${bookmarks.length} bookmarks as Netscape HTML.`);
  };

  const handleImportBookmarks = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedBookmarksFile(text);
      for (const item of parsed.slice(0, 40)) {
        await onAddBookmark(item.title, item.url, item.folder);
      }
      setBmStatus(`Imported ${Math.min(parsed.length, 40)} valid bookmarks.`);
    } catch {
      setBmStatus('Could not parse bookmark file.');
    }
  };

  const handleRunSafetyScan = async () => {
    setScanLoading(true);
    setPrivacyNotice(null);
    try {
      const safe = scanUrl.trim().startsWith('http') ? scanUrl.trim() : `https://${scanUrl.trim()}`;
      const resp = await fetch(`/api/browser/safety-check?url=${encodeURIComponent(safe)}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Safety check failed.');
      setScanResult({
        url: data.url,
        riskLevel: data.riskLevel || 'safe',
        isHttps: Boolean(data.isHttps),
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
      });
    } catch (err) {
      setPrivacyNotice(err instanceof Error ? err.message : 'Unable to scan URL.');
    } finally {
      setScanLoading(false);
    }
  };

  const handleRunDohLookup = async () => {
    setDohLoading(true);
    setPrivacyNotice(null);
    try {
      const resp = await fetch(`/api/browser/doh?host=${encodeURIComponent(dohHost.trim())}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'DoH query failed.');
      setDohResult({
        provider: data.provider || 'Cloudflare DoH',
        encrypted: Boolean(data.encrypted),
        records: Array.isArray(data.records) ? data.records : [],
      });
    } catch (err) {
      setPrivacyNotice(err instanceof Error ? err.message : 'Unable to query DoH.');
    } finally {
      setDohLoading(false);
    }
  };

  const handleUnlockVault = async () => {
    if (!vaultPassphrase || vaultPassphrase.length < 6) {
      setVaultStatus('Enter a master passphrase of at least 6 characters.');
      return;
    }
    setVaultStatus(null);
    const existing = readingNotes.find((n) => n.kind === 'encrypted_vault');
    if (existing) {
      try {
        const plain = await decryptVaultPayload(existing.contentPayload, vaultPassphrase);
        const parsed = JSON.parse(plain) as VaultCredentialItem[];
        setVaultItems(Array.isArray(parsed) ? parsed : []);
        setVaultDocId(existing.id);
        setVaultUnlocked(true);
        setVaultStatus('AES-256-GCM vault decrypted locally in browser memory.');
      } catch {
        setVaultStatus('Incorrect master passphrase — decryption failed.');
      }
      return;
    }
    setVaultItems([]);
    setVaultUnlocked(true);
    setVaultStatus('New AES-256-GCM vault initialized. Add credentials and click Encrypt & Save.');
  };

  const handleSaveVault = async (nextItems: VaultCredentialItem[]) => {
    if (!firebaseUser) {
      setVaultStatus('Sign in to store your encrypted vault ciphertext in cloud sync.');
      return;
    }
    try {
      const cipher = await encryptVaultPayload(JSON.stringify(nextItems), vaultPassphrase);
      const id = await saveBrowserReadingNote({
        userId: firebaseUser.uid,
        id: vaultDocId,
        kind: 'encrypted_vault',
        title: 'M2M Encrypted Credential Vault',
        url: 'https://m2mai.online/m2m-browser',
        tagsCsv: 'vault,aes-256-gcm',
        contentPayload: cipher,
        isEncrypted: true,
      });
      if (id) setVaultDocId(id);
      setVaultItems(nextItems);
      setVaultStatus('Vault encrypted (AES-256-GCM / PBKDF2-SHA256) and synced safely.');
      await onRefreshCloudData();
    } catch (err) {
      setVaultStatus(err instanceof Error ? err.message : 'Unable to encrypt vault.');
    }
  };

  const handleAddCredential = async () => {
    if (!credTitle.trim() || !credPassword.trim()) {
      setVaultStatus('Title and password are required.');
      return;
    }
    const item: VaultCredentialItem = {
      id: `vc_${Date.now().toString(36)}`,
      siteTitle: credTitle.trim(),
      siteUrl: credUrl.trim() || 'https://example.com',
      username: credUser.trim(),
      password: credPassword,
      updatedAt: new Date().toISOString(),
    };
    const next = [item, ...vaultItems];
    setCredTitle('');
    setCredUrl('');
    setCredUser('');
    setCredPassword('');
    await handleSaveVault(next);
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (tab.pdfUrl) {
      URL.revokeObjectURL(tab.pdfUrl);
    }
    const blobUrl = URL.createObjectURL(file);
    let extracted = '';
    try {
      const buf = await file.arrayBuffer();
      const rawLatin = new TextDecoder('latin1').decode(new Uint8Array(buf));
      const matches = rawLatin.match(/[A-Za-z0-9.,;:!?'"()\-\s]{18,}/g) || [];
      extracted = matches
        .filter((c) => !/^(endobj|stream|endstream|xref|trailer|Type|Font)/i.test(c.trim()))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 11000);
    } catch {
      extracted = '';
    }
    onUpdateTab(tab.id, {
      title: file.name,
      pdfUrl: blobUrl,
      pdfName: file.name,
      pdfText: extracted,
    });
  };

  // --- BOOKMARKS VIEW ---
  if (tab.kind === 'bookmarks') {
    return (
      <div className={`h-full overflow-y-auto p-5 sm:p-8 ${pageBg}`}>
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Bookmark className="w-5 h-5 text-[#16C7DF]" />
              <div>
                <h1 className="text-xl font-bold">Bookmark Manager</h1>
                <p className={`text-xs ${mutedCls}`}>
                  {bookmarks.length} saved sites · Netscape HTML / JSON compatible
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${cardCls}`}>
                <Upload className="w-3.5 h-3.5 text-[#16C7DF]" />
                <span>Import</span>
                <input type="file" accept=".html,.htm,.json" onChange={(e) => void handleImportBookmarks(e)} className="hidden" />
              </label>
              <button
                type="button"
                onClick={handleExportBookmarks}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${cardCls}`}
              >
                <Download className="w-3.5 h-3.5 text-[#16C7DF]" />
                <span>Export HTML</span>
              </button>
              <button
                type="button"
                onClick={() => void onRefreshCloudData()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8055F7] text-white text-xs font-semibold"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sync</span>
              </button>
            </div>
          </div>

          {bmStatus && (
            <p className="px-3.5 py-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 text-emerald-300 text-xs">
              {bmStatus}
            </p>
          )}

          {/* Add Bookmark Form */}
          <div className={`p-4 rounded-xl border grid sm:grid-cols-12 gap-2.5 items-center ${cardCls}`}>
            <input
              type="text"
              value={newBmTitle}
              onChange={(e) => setNewBmTitle(e.target.value)}
              placeholder="Site title"
              className={`sm:col-span-3 px-3 py-2 rounded-lg border text-xs ${inputCls}`}
            />
            <input
              type="text"
              value={newBmUrl}
              onChange={(e) => setNewBmUrl(e.target.value)}
              placeholder="https://example.com"
              className={`sm:col-span-5 px-3 py-2 rounded-lg border text-xs ${inputCls}`}
            />
            <input
              type="text"
              value={newBmFolder}
              onChange={(e) => setNewBmFolder(e.target.value)}
              placeholder="Folder"
              className={`sm:col-span-2 px-3 py-2 rounded-lg border text-xs ${inputCls}`}
            />
            <button
              type="button"
              onClick={async () => {
                const safe = sanitizePublicNavigationUrl(
                  /^https?:\/\//i.test(newBmUrl.trim()) ? newBmUrl.trim() : `https://${newBmUrl.trim()}`
                );
                if (!safe) {
                  setBmStatus('Enter a valid http/https website URL.');
                  return;
                }
                await onAddBookmark(newBmTitle.trim() || getHostnameLabel(safe), safe, newBmFolder.trim() || 'General');
                setNewBmTitle('');
                setNewBmUrl('');
                setBmStatus('Bookmark saved.');
              }}
              className="sm:col-span-2 py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>

          {/* Search & Folder Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${mutedCls}`} />
              <input
                type="text"
                value={bmSearch}
                onChange={(e) => setBmSearch(e.target.value)}
                placeholder="Search bookmarks..."
                className={`w-full pl-9 pr-3 py-2 rounded-lg border text-xs ${inputCls}`}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {folders.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setBmFolder(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 ${
                    bmFolder === f ? 'bg-[#8055F7] border-[#8055F7] text-white' : cardCls
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {/* Bookmark Grid */}
          {filteredBookmarks.length === 0 ? (
            <div className={`p-10 rounded-xl border text-center text-xs ${cardCls} ${mutedCls}`}>
              No bookmarks match your filter. Add a site above or click the Star icon in the address bar.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredBookmarks.map((bm) => (
                <div key={bm.id} className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 ${cardCls}`}>
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenUrl(bm.url)}
                        className="text-xs font-bold hover:text-[#16C7DF] text-left truncate"
                      >
                        {bm.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onTogglePinBookmark(bm)}
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                          bm.pinned ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {bm.pinned ? 'Pinned' : 'Pin'}
                      </button>
                    </div>
                    <p className={`text-[11px] font-mono truncate ${mutedCls}`}>{bm.url}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/5 text-[11px]">
                    <span className={`inline-flex items-center gap-1 ${mutedCls}`}>
                      <FolderOpen className="w-3 h-3" />
                      {bm.folder || 'General'}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenUrl(bm.url)}
                        className="px-2 py-1 rounded hover:bg-white/10 text-[#16C7DF] font-semibold"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteBookmark(bm.id)}
                        className="p-1 rounded hover:bg-rose-500/20 text-rose-400"
                        aria-label="Delete bookmark"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- HISTORY VIEW ---
  if (tab.kind === 'history') {
    return (
      <div className={`h-full overflow-y-auto p-5 sm:p-8 ${pageBg}`}>
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Clock className="w-5 h-5 text-[#16C7DF]" />
              <div>
                <h1 className="text-xl font-bold">Browsing History</h1>
                <p className={`text-xs ${mutedCls}`}>
                  Cloud history sync is{' '}
                  <strong>{settings.syncHistoryConsent ? 'enabled (opt-in)' : 'off (local device only)'}</strong>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onClearAllHistory()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-400 hover:bg-rose-500/10 text-xs font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All History</span>
            </button>
          </div>

          <div className="relative">
            <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${mutedCls}`} />
            <input
              type="text"
              value={histSearch}
              onChange={(e) => setHistSearch(e.target.value)}
              placeholder="Search visited sites or queries..."
              className={`w-full pl-9 pr-3 py-2 rounded-lg border text-xs ${inputCls}`}
            />
          </div>

          {groupedHistory.length === 0 ? (
            <div className={`p-10 rounded-xl border text-center text-xs ${cardCls} ${mutedCls}`}>
              No browsing history entries yet.
            </div>
          ) : (
            groupedHistory.map(([dateLabel, items]) => (
              <div key={dateLabel} className="space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#16C7DF]">{dateLabel}</h2>
                <div className={`rounded-xl border divide-y divide-white/5 overflow-hidden ${cardCls}`}>
                  {items.map((item) => (
                    <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => onOpenUrl(item.url)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left hover:text-[#16C7DF]"
                      >
                        <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{item.title || getHostnameLabel(item.url)}</p>
                          <p className={`text-[11px] font-mono truncate ${mutedCls}`}>{item.url}</p>
                        </div>
                      </button>
                      <span className={`text-[10px] font-mono whitespace-nowrap shrink-0 tabular-nums ${mutedCls}`}>
                        {new Date(item.visitedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteHistoryItem(item.id)}
                        className="p-1 rounded hover:bg-rose-500/20 text-rose-400 shrink-0"
                        aria-label="Remove entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // --- DOWNLOADS VIEW ---
  if (tab.kind === 'downloads') {
    return (
      <div className={`h-full overflow-y-auto p-5 sm:p-8 ${pageBg}`}>
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Download className="w-5 h-5 text-[#16C7DF]" />
              <div>
                <h1 className="text-xl font-bold">Download Manager</h1>
                <p className={`text-xs ${mutedCls}`}>
                  Risky executable &amp; unencrypted HTTP links trigger automatic pre-download warnings.
                </p>
              </div>
            </div>
            {downloads.length > 0 && (
              <button
                type="button"
                onClick={onClearDownloads}
                className="px-3 py-1.5 rounded-lg border border-white/15 text-xs font-semibold hover:bg-white/10"
              >
                Clear List
              </button>
            )}
          </div>

          <div className={`p-4 rounded-xl border space-y-2.5 ${cardCls}`}>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={dlUrl}
                onChange={(e) => setDlUrl(e.target.value)}
                placeholder="Paste direct file URL (https://.../report.pdf)"
                className={`flex-1 min-w-[220px] px-3 py-2 rounded-lg border text-xs ${inputCls}`}
              />
              <button
                type="button"
                onClick={() => {
                  const safe = sanitizePublicNavigationUrl(dlUrl.trim());
                  if (!safe) {
                    setDlError('Enter a valid http/https download link.');
                    return;
                  }
                  setDlError(null);
                  onAddDownload(safe);
                  setDlUrl('');
                }}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Queue Download</span>
              </button>
            </div>
            {dlError && <p className="text-[11px] text-rose-400">{dlError}</p>}
          </div>

          {downloads.length === 0 ? (
            <div className={`p-10 rounded-xl border text-center text-xs ${cardCls} ${mutedCls}`}>
              No downloads yet. Note: Background pause/resume downloads are powered by native Windows/Android/iOS builds.
            </div>
          ) : (
            <div className="space-y-2.5">
              {downloads.map((d) => {
                const check = isRiskyDownloadUrl(d.url);
                return (
                  <div key={d.id} className={`p-4 rounded-xl border space-y-2 ${cardCls}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">{d.filename}</p>
                        <p className={`text-[11px] font-mono truncate ${mutedCls}`}>{d.url}</p>
                      </div>
                      <a
                        href={`/api/browser/download?url=${encodeURIComponent(d.url)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#8055F7] text-white text-[11px] font-semibold whitespace-nowrap shrink-0"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Download</span>
                      </a>
                    </div>
                    {(d.status === 'blocked_warning' || check.risky) && (
                      <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-950/30 text-[11px] text-amber-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>{d.riskReason || check.reason}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- PRIVACY DASHBOARD VIEW ---
  if (tab.kind === 'privacy') {
    return (
      <div className={`h-full overflow-y-auto p-5 sm:p-8 ${pageBg}`}>
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <div>
              <h1 className="text-xl font-bold">Privacy &amp; Security Dashboard</h1>
              <p className={`text-xs ${mutedCls}`}>
                Real-time phishing URL inspector, DNS-over-HTTPS verification, and transparent Incognito scope.
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className={`p-4 rounded-xl border space-y-1 ${cardCls}`}>
              <p className={`text-[11px] font-semibold ${mutedCls}`}>Trackers &amp; Ads Shielded</p>
              <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-400">
                {trackersBlockedCount}
              </p>
              <p className={`text-[11px] ${mutedCls}`}>
                {settings.trackerShield ? 'Active on proxied pages' : 'Paused in Settings'}
              </p>
            </div>
            <div className={`p-4 rounded-xl border space-y-1 ${cardCls}`}>
              <p className={`text-[11px] font-semibold ${mutedCls}`}>HTTPS-First Protection</p>
              <p className="text-2xl font-extrabold">{settings.httpsFirst ? 'Enabled' : 'Disabled'}</p>
              <p className={`text-[11px] ${mutedCls}`}>Auto-upgrades bare domains to HTTPS</p>
            </div>
            <div className={`p-4 rounded-xl border space-y-1 ${cardCls}`}>
              <p className={`text-[11px] font-semibold ${mutedCls}`}>Encrypted DNS (DoH)</p>
              <p className="text-2xl font-extrabold capitalize">{settings.dohProvider}</p>
              <p className={`text-[11px] ${mutedCls}`}>Verified server-side over HTTPS</p>
            </div>
          </div>

          {privacyNotice && (
            <p className="p-3 rounded-lg border border-amber-500/40 bg-amber-950/30 text-amber-200 text-xs">
              {privacyNotice}
            </p>
          )}

          {/* Live Phishing / URL Safety Scanner */}
          <div className={`p-5 rounded-xl border space-y-3 ${cardCls}`}>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#16C7DF]" />
              <span>Live URL Safety &amp; Phishing Inspector</span>
            </h2>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={scanUrl}
                onChange={(e) => setScanUrl(e.target.value)}
                placeholder="https://example.com"
                className={`flex-1 min-w-[220px] px-3 py-2 rounded-lg border text-xs ${inputCls}`}
              />
              <button
                type="button"
                disabled={scanLoading}
                onClick={() => void handleRunSafetyScan()}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-60"
              >
                {scanLoading ? 'Checking...' : 'Inspect URL'}
              </button>
            </div>
            {scanResult && (
              <div className="p-3 rounded-lg border border-white/10 bg-black/20 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono truncate">{scanResult.url}</span>
                  <span
                    className={`font-bold uppercase text-[10px] px-2 py-0.5 rounded ${
                      scanResult.riskLevel === 'safe'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : scanResult.riskLevel === 'caution'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {scanResult.riskLevel}
                  </span>
                </div>
                {scanResult.warnings.length === 0 ? (
                  <p className="text-emerald-300 text-[11px]">No phishing, homograph, or HTTP downgrade signals detected.</p>
                ) : (
                  <ul className="list-disc pl-4 text-amber-200 text-[11px] space-y-0.5">
                    {scanResult.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Live DoH Lookup Tester */}
          <div className={`p-5 rounded-xl border space-y-3 ${cardCls}`}>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#8055F7]" />
              <span>DNS-over-HTTPS (DoH) Resolver Test</span>
            </h2>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={dohHost}
                onChange={(e) => setDohHost(e.target.value)}
                placeholder="example.com"
                className={`flex-1 min-w-[200px] px-3 py-2 rounded-lg border text-xs ${inputCls}`}
              />
              <button
                type="button"
                disabled={dohLoading}
                onClick={() => void handleRunDohLookup()}
                className="px-4 py-2 rounded-lg bg-[#8055F7] hover:bg-[#7044ee] text-white text-xs font-semibold disabled:opacity-60"
              >
                {dohLoading ? 'Resolving...' : 'Test Encrypted DNS'}
              </button>
            </div>
            {dohResult && (
              <div className="p-3 rounded-lg border border-white/10 bg-black/20 space-y-1.5 text-xs">
                <p className="text-emerald-300 text-[11px] font-semibold">
                  Resolved via {dohResult.provider} ({dohResult.encrypted ? 'HTTPS Encrypted' : 'Plain'})
                </p>
                {dohResult.records.length === 0 ? (
                  <p className={mutedCls}>No A/CNAME records returned.</p>
                ) : (
                  <div className="space-y-1 font-mono text-[11px]">
                    {dohResult.records.map((r, i) => (
                      <div key={`${r.data}-${i}`} className="flex justify-between gap-2">
                        <span>{r.type} → {r.data}</span>
                        <span className={mutedCls}>TTL {r.ttl}s</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-950/20 flex items-start justify-between gap-4 text-xs">
            <div className="space-y-1">
              <p className="font-bold text-amber-300">Honest Incognito Disclosure</p>
              <p className="text-slate-300 leading-relaxed">
                Incognito mode clears local tabs, cookies, and session history when closed, but does <strong>not</strong> hide your IP address from websites, employers, or your ISP. For network-level anonymity, use a trusted VPN.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await onClearAllHistory();
                onClearDownloads();
                setPrivacyNotice('Local history and download queue cleared.');
              }}
              className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Clear Data
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- SETTINGS VIEW ---
  if (tab.kind === 'settings') {
    const updatePerm = (key: keyof SitePermissionConfig, val: BrowserPermissionState) => {
      onUpdateSettings({
        permissions: {
          ...settings.permissions,
          [key]: val,
        },
      });
    };

    return (
      <div className={`h-full overflow-y-auto p-5 sm:p-8 ${pageBg}`}>
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex items-center gap-2.5">
            <Settings className="w-5 h-5 text-[#16C7DF]" />
            <div>
              <h1 className="text-xl font-bold">M2M Browser Settings</h1>
              <p className={`text-xs ${mutedCls}`}>
                Customize search engine, theme, privacy shields, tab memory saver, and site permissions.
              </p>
            </div>
          </div>

          {/* Search Engine & Theme */}
          <div className={`p-5 rounded-xl border space-y-4 ${cardCls}`}>
            <h2 className="text-sm font-bold">Search Engine &amp; Appearance</h2>
            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <label className="space-y-1.5">
                <span className="font-semibold">Default Search Engine</span>
                <select
                  value={settings.defaultEngine}
                  onChange={(e) =>
                    onUpdateSettings({ defaultEngine: e.target.value as BrowserSettingsState['defaultEngine'] })
                  }
                  className={`w-full px-3 py-2 rounded-lg border text-xs ${inputCls}`}
                >
                  {SEARCH_ENGINES.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="font-semibold">Tab Auto-Suspend Timer (RAM Saver)</span>
                <select
                  value={settings.autoSuspendMinutes}
                  onChange={(e) =>
                    onUpdateSettings({
                      autoSuspendMinutes: Number(e.target.value) as BrowserSettingsState['autoSuspendMinutes'],
                    })
                  }
                  className={`w-full px-3 py-2 rounded-lg border text-xs ${inputCls}`}
                >
                  <option value={0}>Off (Keep all tabs active)</option>
                  <option value={5}>Suspend after 5 minutes</option>
                  <option value={15}>Suspend after 15 minutes</option>
                  <option value={30}>Suspend after 30 minutes</option>
                  <option value={60}>Suspend after 60 minutes</option>
                </select>
              </label>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold">Custom Browser Theme</span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateSettings({ themePreset: preset.id as BrowserThemePreset })}
                    className={`p-2.5 rounded-xl border text-left text-[11px] font-semibold space-y-1.5 ${
                      settings.themePreset === preset.id ? 'border-[#8055F7] ring-1 ring-[#8055F7]' : 'border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/20"
                        style={{ backgroundColor: preset.accentHex }}
                      />
                      <span className="truncate">{preset.label}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Privacy & Performance Toggles */}
          <div className={`p-5 rounded-xl border space-y-3 ${cardCls}`}>
            <h2 className="text-sm font-bold">Privacy, Shields &amp; Performance</h2>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              {(
                [
                  ['verticalTabs', 'Vertical Tab Rail Layout'],
                  ['httpsFirst', 'HTTPS-First Automatic Upgrades'],
                  ['safeBrowsing', 'Safe Browsing Phishing Checks'],
                  ['trackerShield', 'Tracker & Ad Shield (Proxy Mode)'],
                  ['blockThirdPartyCookies', 'Block Third-Party Tracking Cookies'],
                  ['lowDataMode', 'Low-Data Reader Mode Preference'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-white/10 cursor-pointer">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings[key])}
                    onChange={(e) => onUpdateSettings({ [key]: e.target.checked })}
                    className="accent-[#8055F7] w-4 h-4"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Homepage Widgets */}
          <div className={`p-5 rounded-xl border space-y-3 ${cardCls}`}>
            <h2 className="text-sm font-bold">Homepage Dashboard Widgets</h2>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              {(
                [
                  ['showPrivacyShield', 'Privacy Shield Counter'],
                  ['showTabGroups', 'Active Tab Groups Summary'],
                  ['showRecentTabs', 'Recent Visited Websites'],
                  ['showReadingNotes', 'Saved AI Reading Notes'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-white/10 cursor-pointer">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={settings.widgets[key]}
                    onChange={(e) =>
                      onUpdateSettings({
                        widgets: { ...settings.widgets, [key]: e.target.checked },
                      })
                    }
                    className="accent-[#8055F7] w-4 h-4"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Site Permissions */}
          <div className={`p-5 rounded-xl border space-y-3 ${cardCls}`}>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#16C7DF]" />
              <span>Default Website Permissions</span>
            </h2>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              {(
                [
                  ['camera', 'Camera Access'],
                  ['microphone', 'Microphone Access'],
                  ['location', 'Location Services'],
                  ['notifications', 'Web Notifications'],
                  ['popups', 'Pop-ups & Redirects'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-white/10">
                  <span>{label}</span>
                  <select
                    value={settings.permissions[key]}
                    onChange={(e) => updatePerm(key, e.target.value as BrowserPermissionState)}
                    className={`px-2 py-1 rounded border text-[11px] ${inputCls}`}
                  >
                    <option value="allow">Allow</option>
                    <option value="ask">Ask</option>
                    <option value="block">Block</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Keyboard Shortcuts Reference */}
          <div className={`p-5 rounded-xl border space-y-3 ${cardCls}`}>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-[#8055F7]" />
              <span>Keyboard Shortcuts</span>
            </h2>
            <div className="grid sm:grid-cols-2 gap-2 text-xs">
              {KEYBOARD_SHORTCUTS_REF.map((sc) => (
                <div key={sc.keys} className="flex items-center justify-between gap-2 py-1.5 border-b border-white/5">
                  <span className={mutedCls}>{sc.action}</span>
                  <kbd className="px-2 py-0.5 rounded bg-black/30 border border-white/10 font-mono text-[10px]">
                    {sc.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- PROFILE, CLOUD SYNC & ENCRYPTED VAULT VIEW ---
  if (tab.kind === 'profile') {
    const planName = isAdmin
      ? 'Admin'
      : userProfile?.plan === 'enterprise'
        ? 'M2M Ultimate'
        : userProfile?.plan === 'pro'
          ? 'M2M Pro'
          : userProfile?.plan === 'basic'
            ? 'M2M Basic'
            : 'Free';
    const visibleNotes = readingNotes.filter((n) => n.kind !== 'encrypted_vault');

    return (
      <div className={`h-full overflow-y-auto p-5 sm:p-8 ${pageBg}`}>
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <UserCheck className="w-5 h-5 text-[#16C7DF]" />
              <div>
                <h1 className="text-xl font-bold">Profile, Cloud Sync &amp; Password Vault</h1>
                <p className={`text-xs ${mutedCls}`}>
                  {firebaseUser
                    ? `${userProfile?.displayName || firebaseUser.email} · ${planName} plan (${userProfile?.requestsToday ?? 0}/${userProfile?.dailyLimit ?? 25} AI requests today)`
                    : 'Signed out — browsing locally. Sign in to enable optional cloud sync.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {!firebaseUser && onOpenAuth && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-4 py-2 rounded-lg bg-[#8055F7] text-white text-xs font-semibold"
                >
                  Sign In / Sign Up
                </button>
              )}
              {firebaseUser && onOpenBilling && (
                <button
                  type="button"
                  onClick={onOpenBilling}
                  className="px-4 py-2 rounded-lg border border-[#8055F7]/50 text-[#8055F7] dark:text-[#16C7DF] text-xs font-semibold"
                >
                  Manage Plan
                </button>
              )}
            </div>
          </div>

          {/* Cloud Sync Opt-In Toggles */}
          <div className={`p-5 rounded-xl border space-y-3 ${cardCls}`}>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[#16C7DF]" />
              <span>Optional Cloud Sync Preferences</span>
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {(
                [
                  ['syncBookmarks', 'Sync Bookmarks'],
                  ['syncSettings', 'Sync Browser Settings'],
                  ['syncTabGroups', 'Sync Tab Groups'],
                  ['syncReadingList', 'Sync Saved AI Notes'],
                  ['syncHistoryConsent', 'Sync History (Explicit Opt-In)'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-white/10 cursor-pointer">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    onChange={(e) => onUpdateSettings({ [key]: e.target.checked })}
                    className="accent-[#8055F7] w-4 h-4"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* AES-256-GCM Encrypted Password & Passkey Vault */}
          <div className={`p-5 rounded-xl border space-y-4 ${cardCls}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-amber-400" />
                  <span>Zero-Plaintext Encrypted Password Vault</span>
                </h2>
                <p className={`text-[11px] ${mutedCls}`}>
                  Encrypted client-side using PBKDF2-SHA256 (150k rounds) + AES-256-GCM before leaving your device.
                </p>
              </div>
              {vaultUnlocked && (
                <button
                  type="button"
                  onClick={() => {
                    setVaultUnlocked(false);
                    setVaultItems([]);
                    setVaultPassphrase('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-white/15 text-xs font-semibold"
                >
                  Lock Vault
                </button>
              )}
            </div>

            {vaultStatus && (
              <p className="p-2.5 rounded-lg border border-[#16C7DF]/40 bg-[#16C7DF]/10 text-[11px] text-[#16C7DF]">
                {vaultStatus}
              </p>
            )}

            {!vaultUnlocked ? (
              <div className="flex flex-wrap gap-2">
                <input
                  type={showVaultPass ? 'text' : 'password'}
                  value={vaultPassphrase}
                  onChange={(e) => setVaultPassphrase(e.target.value)}
                  placeholder="Enter master passphrase (min 6 chars)"
                  className={`flex-1 min-w-[220px] px-3 py-2 rounded-lg border text-xs ${inputCls}`}
                />
                <button
                  type="button"
                  onClick={() => setShowVaultPass((v) => !v)}
                  className={`p-2 rounded-lg border ${cardCls}`}
                >
                  {showVaultPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleUnlockVault()}
                  className="px-4 py-2 rounded-lg bg-[#8055F7] text-white text-xs font-semibold"
                >
                  Unlock / Create Vault
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={credTitle}
                    onChange={(e) => setCredTitle(e.target.value)}
                    placeholder="Site name"
                    className={`sm:col-span-3 px-3 py-2 rounded-lg border text-xs ${inputCls}`}
                  />
                  <input
                    type="text"
                    value={credUser}
                    onChange={(e) => setCredUser(e.target.value)}
                    placeholder="Username / Email"
                    className={`sm:col-span-3 px-3 py-2 rounded-lg border text-xs ${inputCls}`}
                  />
                  <input
                    type="text"
                    value={credPassword}
                    onChange={(e) => setCredPassword(e.target.value)}
                    placeholder="Password"
                    className={`sm:col-span-3 px-3 py-2 rounded-lg border text-xs ${inputCls}`}
                  />
                  <button
                    type="button"
                    onClick={() => setCredPassword(generateStrongPassword(18))}
                    className="sm:col-span-1 py-2 rounded-lg border border-white/15 text-[11px] font-semibold"
                    title="Generate strong password"
                  >
                    Gen
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAddCredential()}
                    className="sm:col-span-2 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                  >
                    Encrypt &amp; Save
                  </button>
                </div>

                {vaultItems.length === 0 ? (
                  <p className={`text-xs ${mutedCls}`}>Vault is empty. Add your first encrypted login above.</p>
                ) : (
                  <div className="divide-y divide-white/5 border border-white/10 rounded-xl overflow-hidden">
                    {vaultItems.map((vc) => (
                      <div key={vc.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold truncate">{vc.siteTitle}</p>
                          <p className={`text-[11px] truncate ${mutedCls}`}>{vc.username}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(vc.password);
                              setCopiedId(vc.id);
                              setTimeout(() => setCopiedId(null), 1600);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/15 text-[11px]"
                          >
                            {copiedId === vc.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedId === vc.id ? 'Copied' : 'Copy Pw'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveVault(vaultItems.filter((x) => x.id !== vc.id))}
                            className="p-1 rounded hover:bg-rose-500/20 text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Autofill Profiles Manager */}
          <div className={`p-5 rounded-xl border space-y-3 ${cardCls}`}>
            <h2 className="text-sm font-bold">Autofill &amp; Form Profiles (Local Device)</h2>
            <div className="grid sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={afLabel}
                onChange={(e) => setAfLabel(e.target.value)}
                placeholder="Label (Personal / Work)"
                className={`sm:col-span-2 px-3 py-2 rounded-lg border text-xs ${inputCls}`}
              />
              <input
                type="text"
                value={afName}
                onChange={(e) => setAfName(e.target.value)}
                placeholder="Full name"
                className={`sm:col-span-3 px-3 py-2 rounded-lg border text-xs ${inputCls}`}
              />
              <input
                type="text"
                value={afEmail}
                onChange={(e) => setAfEmail(e.target.value)}
                placeholder="Email"
                className={`sm:col-span-3 px-3 py-2 rounded-lg border text-xs ${inputCls}`}
              />
              <input
                type="text"
                value={afPhone}
                onChange={(e) => setAfPhone(e.target.value)}
                placeholder="Phone"
                className={`sm:col-span-2 px-3 py-2 rounded-lg border text-xs ${inputCls}`}
              />
              <button
                type="button"
                onClick={() => {
                  if (!afName.trim()) return;
                  onSaveAutofillProfiles([
                    {
                      id: `af_${Date.now().toString(36)}`,
                      label: afLabel.trim() || 'Profile',
                      fullName: afName.trim(),
                      email: afEmail.trim(),
                      phone: afPhone.trim(),
                      address: afAddress.trim(),
                      city: '',
                      postalCode: '',
                      country: '',
                    },
                    ...autofillProfiles,
                  ]);
                  setAfLabel('');
                  setAfName('');
                  setAfEmail('');
                  setAfPhone('');
                  setAfAddress('');
                }}
                className="sm:col-span-2 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Add Profile
              </button>
            </div>
            {autofillProfiles.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-2">
                {autofillProfiles.map((p) => (
                  <div key={p.id} className="p-3 rounded-lg border border-white/10 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold truncate">{p.label} — {p.fullName}</p>
                      <p className={`text-[11px] truncate ${mutedCls}`}>{p.email} · {p.phone}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSaveAutofillProfiles(autofillProfiles.filter((x) => x.id !== p.id))}
                      className="p-1 text-rose-400 hover:bg-rose-500/20 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Saved AI Notes & Reading List */}
          <div className={`p-5 rounded-xl border space-y-3 ${cardCls}`}>
            <h2 className="text-sm font-bold">Saved Reading List &amp; AI Notes ({visibleNotes.length})</h2>
            {visibleNotes.length === 0 ? (
              <p className={`text-xs ${mutedCls}`}>
                Click <strong>Save Note</strong> inside the M2M Browser AI Sidebar to archive page notes here.
              </p>
            ) : (
              <div className="space-y-2">
                {visibleNotes.map((n) => (
                  <div key={n.id} className="p-3 rounded-lg border border-white/10 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0 space-y-1">
                      <p className="font-bold truncate">{n.title}</p>
                      <p className={`text-[11px] line-clamp-2 ${mutedCls}`}>{n.contentPayload}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteReadingNote(n.id)}
                      className="p-1 text-rose-400 hover:bg-rose-500/20 rounded shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Device / Session Info */}
          <div className={`p-4 rounded-xl border text-[11px] font-mono ${cardCls} ${mutedCls}`}>
            Device Agent: {typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 120) : 'Web Runtime'}
          </div>
        </div>
      </div>
    );
  }

  // --- BUILT-IN PDF VIEWER ---
  return (
    <div className={`h-full flex flex-col ${pageBg}`}>
      <div className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${cardCls}`}>
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-[#16C7DF] shrink-0" />
          <span className="text-xs font-bold truncate">
            {tab.pdfName || 'Built-in M2M PDF Viewer'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0">
            <Upload className="w-3.5 h-3.5" />
            <span>Open Local PDF</span>
            <input type="file" accept=".pdf,application/pdf" onChange={(e) => void handlePdfUpload(e)} className="hidden" />
          </label>
          {tab.pdfName && (
            <button
              type="button"
              onClick={() => onOpenAiWithPdf(tab.pdfName || 'document.pdf', tab.pdfText || '')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8055F7] text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Summarize PDF</span>
            </button>
          )}
        </div>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center p-4">
        {tab.pdfUrl ? (
          <object
            data={tab.pdfUrl}
            type="application/pdf"
            className="w-full h-full rounded-xl border border-white/10 bg-white"
          >
            <iframe
              src={tab.pdfUrl}
              title={tab.pdfName || 'PDF Preview'}
              className="w-full h-full rounded-xl"
            />
          </object>
        ) : (
          <div className={`max-w-md p-8 rounded-2xl border text-center space-y-3 ${cardCls}`}>
            <FileText className="w-10 h-10 mx-auto text-[#16C7DF]" />
            <h2 className="text-sm font-bold">Open &amp; Analyze Any PDF Locally</h2>
            <p className={`text-xs leading-relaxed ${mutedCls}`}>
              Files open locally inside your browser without uploading raw PDFs to storage. Use <strong>AI Summarize PDF</strong> to ask questions about key clauses or study notes.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
