import { useEffect, useState } from 'react';
import {
  Bookmark,
  Clock,
  Download,
  FileText,
  FolderKanban,
  Globe,
  Mic,
  MicOff,
  NotebookPen,
  Plus,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { BrowserReadingNoteRecord } from '../../lib/firestoreService';
import {
  SEARCH_ENGINES,
  getHostnameLabel,
  type BrowserInternalKind,
  type BrowserSettingsState,
  type LocalHistoryEntry,
  type SpeedDialShortcut,
  type TabGroup,
} from './types';

interface BrowserHomepageProps {
  isLight: boolean;
  incognito?: boolean;
  settings: BrowserSettingsState;
  shortcuts: SpeedDialShortcut[];
  recentHistory: LocalHistoryEntry[];
  tabGroups: TabGroup[];
  readingNotes: BrowserReadingNoteRecord[];
  trackersBlockedCount: number;
  onSubmitOmnibox: (value: string, aiMode?: boolean) => void;
  onOpenInternal: (kind: BrowserInternalKind) => void;
  onOpenUrl: (url: string) => void;
  onAddShortcut: (title: string, url: string) => void;
  onRemoveShortcut: (id: string) => void;
  onOpenQrScanner: () => void;
  onOpenAiSidebar: () => void;
}

export function BrowserHomepage({
  isLight,
  incognito = false,
  settings,
  shortcuts,
  recentHistory,
  tabGroups,
  readingNotes,
  trackersBlockedCount,
  onSubmitOmnibox,
  onOpenInternal,
  onOpenUrl,
  onAddShortcut,
  onRemoveShortcut,
  onOpenQrScanner,
  onOpenAiSidebar,
}: BrowserHomepageProps) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [listening, setListening] = useState(false);
  const [showAddDial, setShowAddDial] = useState(false);
  const [dialTitle, setDialTitle] = useState('');
  const [dialUrl, setDialUrl] = useState('');

  const activeEngine =
    SEARCH_ENGINES.find((e) => e.id === settings.defaultEngine) || SEARCH_ENGINES[0];

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || /^https?:\/\//i.test(trimmed) || trimmed.includes('.')) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/browser/suggestions?q=${encodeURIComponent(trimmed)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { suggestions?: string[] } | null) => {
          if (data && Array.isArray(data.suggestions)) {
            setSuggestions(data.suggestions.slice(0, 6));
          }
        })
        .catch(() => setSuggestions([]));
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  const handleVoiceSearch = () => {
    if (typeof window === 'undefined') return;
    const SpeechRec =
      (window as unknown as {
        SpeechRecognition?: new () => unknown;
        webkitSpeechRecognition?: new () => unknown;
      }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;
    if (!SpeechRec) return;

    try {
      const rec = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.onresult = (ev) => {
        const text = ev.results?.[0]?.[0]?.transcript?.trim() || '';
        if (text) {
          setQuery(text);
          onSubmitOmnibox(text, false);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleSaveDial = () => {
    if (!dialUrl.trim()) return;
    const normalized = /^https?:\/\//i.test(dialUrl.trim())
      ? dialUrl.trim()
      : `https://${dialUrl.trim()}`;
    onAddShortcut(dialTitle.trim() || getHostnameLabel(normalized), normalized);
    setDialTitle('');
    setDialUrl('');
    setShowAddDial(false);
  };

  const cardCls = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-[#131B31] border-white/10 text-slate-100';
  const mutedCls = isLight ? 'text-slate-500' : 'text-slate-400';

  const visibleNotes = readingNotes.filter((n) => n.kind !== 'encrypted_vault').slice(0, 4);

  return (
    <div
      className={`h-full overflow-y-auto px-4 sm:px-8 py-8 sm:py-12 ${
        incognito
          ? 'bg-[#141021] text-slate-100'
          : isLight
            ? 'bg-[#F4F6FA] text-slate-900'
            : 'bg-[#0C1222] text-slate-100'
      }`}
    >
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Brand Hero & Smart Omnibox */}
        <div className="text-center space-y-4 pt-2">
          <div className="space-y-1.5">
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
              {incognito ? 'M2M Incognito' : 'M2M Browser'}
            </h1>
            <p className={`text-xs sm:text-sm ${mutedCls}`}>
              {incognito
                ? 'Local history and cookies clear when this tab closes. Incognito does not hide your IP address from websites or your ISP.'
                : 'Browse Beyond Limits — Smart Search, Tab Groups, AI Research & Encrypted Vault.'}
            </p>
          </div>

          {/* Search Omnibox */}
          <div className="relative max-w-2xl mx-auto">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (query.trim()) {
                  setShowSuggestions(false);
                  onSubmitOmnibox(query.trim(), false);
                }
              }}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-2xl border shadow-lg transition-colors ${
                isLight
                  ? 'bg-white border-slate-300 focus-within:border-blue-500'
                  : 'bg-[#131B31] border-white/15 focus-within:border-[#8055F7]'
              }`}
            >
              <Search className={`w-4 h-4 shrink-0 ${mutedCls}`} />
              <input
                type="text"
                value={query}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search with ${activeEngine.shortLabel} or enter any website URL...`}
                className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={handleVoiceSearch}
                title="Voice search"
                className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                  listening
                    ? 'bg-rose-600 text-white'
                    : isLight
                      ? 'hover:bg-slate-100 text-slate-600'
                      : 'hover:bg-white/10 text-slate-300'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onOpenQrScanner}
                title="Scan QR code to open website"
                className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                  isLight ? 'hover:bg-slate-100 text-slate-600' : 'hover:bg-white/10 text-slate-300'
                }`}
              >
                <QrCode className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (query.trim()) {
                    onSubmitOmnibox(query.trim(), true);
                  } else {
                    onOpenAiSidebar();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#8055F7] to-[#2563EB] text-white text-xs font-semibold hover:opacity-95 whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Search</span>
              </button>
            </form>

            {showSuggestions && suggestions.length > 0 && (
              <div
                className={`absolute left-0 right-0 top-full mt-1.5 rounded-xl border shadow-2xl overflow-hidden z-20 text-left ${cardCls}`}
              >
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onMouseDown={() => {
                      setQuery(s);
                      setShowSuggestions(false);
                      onSubmitOmnibox(s, false);
                    }}
                    className={`w-full px-4 py-2 text-xs flex items-center gap-2.5 transition-colors ${
                      isLight ? 'hover:bg-slate-100' : 'hover:bg-white/10'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5 text-[#16C7DF] shrink-0" />
                    <span className="truncate">{s}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Internal Page Quick Bar */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {(
              [
                { kind: 'bookmarks', label: 'Bookmarks', icon: Bookmark },
                { kind: 'history', label: 'History', icon: Clock },
                { kind: 'downloads', label: 'Downloads', icon: Download },
                { kind: 'pdf', label: 'PDF Viewer', icon: FileText },
                { kind: 'privacy', label: 'Privacy Shield', icon: ShieldCheck },
                { kind: 'settings', label: 'Settings', icon: Settings },
                { kind: 'profile', label: 'Sync & Vault', icon: UserCheck },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => onOpenInternal(item.kind)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isLight
                      ? 'bg-white border-slate-200 hover:bg-slate-100 text-slate-700'
                      : 'bg-[#131B31] border-white/10 hover:bg-white/10 text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 text-[#16C7DF]" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Speed Dial Shortcuts */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#16C7DF]">
              Pinned Speed Dial
            </h2>
            <button
              type="button"
              onClick={() => setShowAddDial((v) => !v)}
              className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border whitespace-nowrap shrink-0 ${
                isLight
                  ? 'border-slate-300 hover:bg-slate-100 text-slate-700'
                  : 'border-white/15 hover:bg-white/10 text-slate-200'
              }`}
            >
              {showAddDial ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{showAddDial ? 'Cancel' : 'Add Shortcut'}</span>
            </button>
          </div>

          {showAddDial && (
            <div className={`p-3 rounded-xl border flex flex-wrap gap-2 items-center ${cardCls}`}>
              <input
                type="text"
                value={dialTitle}
                onChange={(e) => setDialTitle(e.target.value)}
                placeholder="Shortcut name (e.g. MDN)"
                className={`flex-1 min-w-[140px] px-3 py-1.5 rounded-lg border text-xs bg-transparent ${
                  isLight ? 'border-slate-300' : 'border-white/15'
                }`}
              />
              <input
                type="text"
                value={dialUrl}
                onChange={(e) => setDialUrl(e.target.value)}
                placeholder="https://developer.mozilla.org"
                className={`flex-[2] min-w-[200px] px-3 py-1.5 rounded-lg border text-xs bg-transparent ${
                  isLight ? 'border-slate-300' : 'border-white/15'
                }`}
              />
              <button
                type="button"
                onClick={handleSaveDial}
                className="px-4 py-1.5 rounded-lg bg-[#8055F7] text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Save Shortcut
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {shortcuts.map((s) => {
              const host = getHostnameLabel(s.url);
              return (
                <div
                  key={s.id}
                  className={`group relative rounded-xl border p-3.5 flex items-center gap-3 transition-colors cursor-pointer ${cardCls} ${
                    isLight ? 'hover:border-blue-400' : 'hover:border-[#8055F7]/60'
                  }`}
                  onClick={() => onOpenUrl(s.url)}
                >
                  <span className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#2563EB]/20 to-[#8055F7]/25 border border-white/10 flex items-center justify-center shrink-0">
                    <Globe className="w-4 h-4 text-[#16C7DF]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate">{s.title}</p>
                    <p className={`text-[11px] truncate ${mutedCls}`}>{host}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${s.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveShortcut(s.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-500/20 text-rose-400 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Customizable Widgets Grid */}
        <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {settings.widgets.showPrivacyShield && (
            <div className={`p-4 rounded-xl border space-y-2 ${cardCls}`}>
              <div className="flex items-center gap-2 text-xs font-bold">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Privacy Shield</span>
              </div>
              <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-400">
                {trackersBlockedCount}
              </p>
              <p className={`text-[11px] ${mutedCls}`}>
                HTTPS-First {settings.httpsFirst ? 'On' : 'Off'} · DoH ({settings.dohProvider})
              </p>
            </div>
          )}

          {settings.widgets.showTabGroups && (
            <div className={`p-4 rounded-xl border space-y-2 ${cardCls}`}>
              <div className="flex items-center gap-2 text-xs font-bold">
                <FolderKanban className="w-4 h-4 text-[#8055F7]" />
                <span>Tab Groups</span>
              </div>
              <p className="text-2xl font-extrabold font-mono tabular-nums">
                {tabGroups.length}
              </p>
              <p className={`text-[11px] truncate ${mutedCls}`}>
                {tabGroups.length > 0
                  ? tabGroups.map((g) => g.name).join(', ')
                  : 'Organize open tabs by project'}
              </p>
            </div>
          )}

          {settings.widgets.showRecentTabs && (
            <div className={`p-4 rounded-xl border space-y-2 ${cardCls}`}>
              <div className="flex items-center gap-2 text-xs font-bold">
                <Clock className="w-4 h-4 text-[#16C7DF]" />
                <span>Recent Sites</span>
              </div>
              {recentHistory.length === 0 ? (
                <p className={`text-[11px] ${mutedCls}`}>No recent visits recorded yet.</p>
              ) : (
                <ul className="space-y-1">
                  {recentHistory.slice(0, 3).map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onOpenUrl(item.url)}
                        className="text-[11px] text-[#16C7DF] hover:underline truncate block max-w-full text-left"
                      >
                        {item.title || getHostnameLabel(item.url)}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {settings.widgets.showReadingNotes && (
            <div className={`p-4 rounded-xl border space-y-2 ${cardCls}`}>
              <div className="flex items-center gap-2 text-xs font-bold">
                <NotebookPen className="w-4 h-4 text-amber-400" />
                <span>Saved AI Notes</span>
              </div>
              {visibleNotes.length === 0 ? (
                <p className={`text-[11px] ${mutedCls}`}>
                  Use AI Sidebar → Notes to save research excerpts here.
                </p>
              ) : (
                <ul className="space-y-1">
                  {visibleNotes.slice(0, 3).map((note) => (
                    <li key={note.id} className="text-[11px] truncate">
                      {note.title}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
