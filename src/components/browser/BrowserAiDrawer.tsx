import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Code2,
  Columns2,
  Copy,
  FileText,
  Globe,
  GraduationCap,
  HelpCircle,
  Languages,
  ListChecks,
  Loader2,
  Mail,
  Mic,
  MicOff,
  NotebookPen,
  PenTool,
  Radar,
  Save,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Upload,
  Volume2,
  X,
  Youtube,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { saveBrowserReadingNote } from '../../lib/firestoreService';
import { MarkdownMessage } from '../MarkdownMessage';

export type BrowserAiAction =
  | 'summarize'
  | 'explain'
  | 'translate'
  | 'qa'
  | 'compare_tabs'
  | 'youtube_summary'
  | 'extract'
  | 'research'
  | 'shopping'
  | 'study'
  | 'writing'
  | 'coding'
  | 'email_doc'
  | 'pdf_qa'
  | 'analyze'
  | 'notes';

export interface OpenTabAiContext {
  id: string;
  title: string;
  url: string;
  excerpt?: string;
}

interface BrowserAiDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  pageTitle: string;
  pageUrl: string;
  pageText?: string;
  openTabs?: OpenTabAiContext[];
  onOpenAuth?: (mode: 'login' | 'signup') => void;
  onOpenBilling?: () => void;
  onNoteSaved?: () => void;
}

const TARGET_LANGUAGES = [
  'Hindi',
  'English',
  'Hinglish',
  'Bengali',
  'Tamil',
  'Telugu',
  'Marathi',
  'Gujarati',
  'Punjabi',
  'Urdu',
  'Spanish',
  'French',
  'German',
  'Arabic',
  'Japanese',
  'Korean',
  'Chinese (Simplified)',
  'Portuguese',
  'Russian',
];

const AI_MODES: Array<{
  id: BrowserAiAction;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  proOnly?: boolean;
}> = [
  { id: 'summarize', label: 'Summarize', icon: BookOpen },
  { id: 'translate', label: 'Translate', icon: Languages },
  { id: 'qa', label: 'Page Q&A', icon: HelpCircle },
  { id: 'explain', label: 'Explain', icon: Sparkles },
  { id: 'compare_tabs', label: 'Compare Tabs', icon: Columns2, proOnly: true },
  { id: 'youtube_summary', label: 'YouTube AI', icon: Youtube },
  { id: 'extract', label: 'Extract', icon: ListChecks },
  { id: 'research', label: 'Research', icon: Search },
  { id: 'shopping', label: 'Shopping', icon: ShoppingBag },
  { id: 'study', label: 'Study', icon: GraduationCap },
  { id: 'writing', label: 'Writing', icon: PenTool },
  { id: 'coding', label: 'Coding', icon: Code2 },
  { id: 'email_doc', label: 'Email / Doc', icon: Mail },
  { id: 'pdf_qa', label: 'PDF Q&A', icon: FileText },
  { id: 'analyze', label: 'Analyze', icon: Radar },
  { id: 'notes', label: 'Notes', icon: NotebookPen },
];

export function BrowserAiDrawer({
  isOpen,
  onClose,
  pageTitle,
  pageUrl,
  pageText = '',
  openTabs = [],
  onOpenAuth,
  onOpenBilling,
  onNoteSaved,
}: BrowserAiDrawerProps) {
  const { firebaseUser, userProfile, isAdmin } = useAuth();
  const [action, setAction] = useState<BrowserAiAction>('summarize');
  const [responseLang, setResponseLang] = useState<'English' | 'Hindi' | 'Hinglish'>('English');
  const [targetLang, setTargetLang] = useState<string>('Hindi');
  const [selectedText, setSelectedText] = useState('');
  const [question, setQuestion] = useState('');
  const [pdfText, setPdfText] = useState('');
  const [pdfFileName, setPdfFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsUpgrade, setNeedsUpgrade] = useState(false);
  const [answer, setAnswer] = useState('');
  const [sources, setSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [injectionNotice, setInjectionNotice] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const hasProOrUltimate = useMemo(() => {
    if (isAdmin) return true;
    const plan = userProfile?.plan || 'free';
    return plan === 'pro' || plan === 'enterprise';
  }, [isAdmin, userProfile?.plan]);

  if (!isOpen) return null;

  const handleUploadPdfOrDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfFileName(file.name);
    setError(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let decoded = '';
      if (file.name.toLowerCase().endsWith('.pdf')) {
        // Extract printable ASCII/UTF-8 text segments safely for AI Q&A
        const rawLatin = new TextDecoder('latin1').decode(bytes);
        const matches = rawLatin.match(/[A-Za-z0-9.,;:!?'"()\-\s]{16,}/g) || [];
        decoded = matches
          .filter((chunk) => !/^(endobj|stream|endstream|xref|trailer|Type|Font)/i.test(chunk.trim()))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 11500);
        if (decoded.length < 40) {
          decoded = `PDF file "${file.name}" (${Math.round(file.size / 1024)} KB) appears image-scanned or compressed. Paste key text excerpts below for precise Q&A.`;
        }
      } else {
        decoded = new TextDecoder().decode(bytes).slice(0, 11500);
      }
      setPdfText(decoded);
      setAction('pdf_qa');
    } catch {
      setError('Could not read the selected document in browser memory.');
    }
  };

  const handleToggleVoiceCommand = () => {
    if (typeof window === 'undefined') return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setError('Voice input requires Chrome, Edge, or Android/iOS native voice keyboard.');
      return;
    }

    try {
      const rec = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      rec.lang = responseLang === 'Hindi' ? 'hi-IN' : 'en-US';
      rec.interimResults = false;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          setQuestion(transcript);
          if (action === 'summarize' || action === 'translate') {
            setAction('qa');
          }
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleRunAiAssist = async (overrideAction?: BrowserAiAction) => {
    const activeAction = overrideAction || action;
    if (overrideAction) setAction(overrideAction);

    setNeedsUpgrade(false);
    setInjectionNotice(false);

    if (!firebaseUser) {
      setError('Please sign in to your M2M AI account to use the Browser AI Sidebar.');
      return;
    }

    if (activeAction === 'explain' && !selectedText.trim() && !pageText.trim() && !pageUrl) {
      setError('Paste selected text or open a webpage first.');
      return;
    }
    if (activeAction === 'qa' && !question.trim() && !pageText.trim() && !pageUrl) {
      setError('Enter a question about this webpage.');
      return;
    }
    if (activeAction === 'pdf_qa' && !pdfText.trim() && !selectedText.trim()) {
      setError('Upload a PDF/text document or paste document excerpts first.');
      return;
    }
    if (activeAction === 'compare_tabs' && openTabs.length < 2) {
      setError('Open at least 2 browser tabs to compare information across tabs.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const idToken = await firebaseUser.getIdToken();
      const effectivePageText =
        activeAction === 'pdf_qa' ? pdfText || selectedText : pageText;
      const resp = await fetch('/api/browser/ai-assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: activeAction,
          url: pageUrl,
          pageTitle,
          pageText: effectivePageText,
          selectedText: selectedText.trim(),
          question: question.trim(),
          targetLanguage: targetLang,
          responseLanguage: responseLang,
          pdfFileName: pdfFileName || undefined,
          tabs:
            activeAction === 'compare_tabs'
              ? openTabs.slice(0, 5).map((t) => ({
                  title: t.title,
                  url: t.url,
                  excerpt: t.excerpt || '',
                }))
              : undefined,
        }),
      });
      const data = (await resp.json()) as {
        text?: string;
        answer?: string;
        error?: string;
        promptInjectionDetected?: boolean;
        sources?: Array<{ title: string; uri: string }>;
      };
      if (!resp.ok) {
        if (resp.status === 403) setNeedsUpgrade(true);
        throw new Error(data.error || 'M2M Browser AI could not process this request.');
      }
      const resolvedText = data.text || data.answer || '';
      if (!resolvedText) {
        throw new Error('Empty response returned from AI service.');
      }
      setAnswer(resolvedText);
      setSources(Array.isArray(data.sources) ? data.sources : []);
      setInjectionNotice(Boolean(data.promptInjectionDetected));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach M2M Browser AI.');
    } finally {
      setLoading(false);
    }
  };

  const handleSpeak = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !answer) return;
    try {
      window.speechSynthesis.cancel();
      if (speaking) {
        setSpeaking(false);
        return;
      }
      const utter = new SpeechSynthesisUtterance(answer.replace(/[#*`]/g, '').slice(0, 2200));
      utter.lang = responseLang === 'Hindi' || targetLang === 'Hindi' ? 'hi-IN' : 'en-US';
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeaking(false);
    }
  };

  const handleCopy = async () => {
    if (!answer) return;
    try {
      await navigator.clipboard.writeText(answer);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSaveAsNote = async () => {
    if (!answer) return;
    if (!firebaseUser) {
      setError('Sign in to save AI notes to your cloud Reading List.');
      return;
    }
    setSavingNote(true);
    setError(null);
    try {
      await saveBrowserReadingNote({
        userId: firebaseUser.uid,
        kind: 'page_note',
        title: `${activeModeObj.label}: ${pageTitle || pageUrl || 'M2M Browser Note'}`.slice(0, 180),
        url: /^https?:\/\//i.test(pageUrl) ? pageUrl : 'https://m2mai.online/m2m-browser',
        tagsCsv: action,
        contentPayload: answer.slice(0, 15500),
        isEncrypted: false,
      });
      setNoteSaved(true);
      onNoteSaved?.();
      setTimeout(() => setNoteSaved(false), 2400);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save note right now.');
    } finally {
      setSavingNote(false);
    }
  };

  const activeModeObj = AI_MODES.find((m) => m.id === action) || AI_MODES[0];
  const planLabel = isAdmin
    ? 'Admin'
    : userProfile?.plan === 'enterprise'
      ? 'Ultimate'
      : userProfile?.plan === 'pro'
        ? 'Pro'
        : userProfile?.plan === 'basic'
          ? 'Basic'
          : 'Free';
  const dailyLimit = userProfile?.dailyLimit ?? 25;
  const dailyUsed = userProfile?.requestsToday ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="flex-1" onClick={onClose} />
      <aside className="w-[460px] max-w-[96vw] h-full bg-[#101629] text-slate-100 border-l border-white/10 flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2 bg-[#141B33]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[#8055F7] to-[#2563EB] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">M2M Browser AI Sidebar</h3>
              <p className="text-[11px] text-slate-400 truncate">
                {pageTitle || pageUrl || 'Ready for live browsing assistance'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI sidebar"
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sandboxed Prompt-Injection Safety Strip */}
        <div className="px-4 py-2 bg-[#0D1324] border-b border-white/10 flex items-center justify-between gap-2 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1.5 truncate">
            <ShieldCheck className="w-3.5 h-3.5 text-[#16C7DF] shrink-0" />
            <span className="truncate">Prompt-injection isolated · {planLabel} plan</span>
          </span>
          <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
            {firebaseUser ? `${dailyUsed}/${dailyLimit}/day` : `${openTabs.length} tabs`}
          </span>
        </div>

        {/* Mode Grid & Controls */}
        <div className="p-3.5 border-b border-white/10 space-y-3 bg-[#121930]">
          <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 text-[11px] font-semibold max-h-40 overflow-y-auto pr-0.5">
            {AI_MODES.map((item) => {
              const Icon = item.icon;
              const isSelected = action === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAction(item.id)}
                  title={item.proOnly && !hasProOrUltimate ? `${item.label} (Pro / Ultimate)` : item.label}
                  className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border transition-colors ${
                    isSelected
                      ? 'bg-[#8055F7]/25 border-[#8055F7] text-white'
                      : 'border-white/10 bg-[#0D1324] text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate max-w-full whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Language Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#16C7DF]" />
              <span>{action === 'translate' ? 'Translate To:' : 'Reply Language:'}</span>
            </span>
            {action === 'translate' ? (
              <select
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs text-white"
              >
                {TARGET_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            ) : (
              <div className="inline-flex rounded-lg border border-white/15 overflow-hidden">
                {(['English', 'Hindi', 'Hinglish'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setResponseLang(lang)}
                    className={`px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                      responseLang === lang ? 'bg-[#2563EB] text-white' : 'bg-[#0A0F1F] text-slate-300'
                    }`}
                  >
                    {lang === 'Hindi' ? 'हिन्दी' : lang}
                  </button>
                ))}
              </div>
            )}
          </div>

          {action === 'pdf_qa' && (
            <div className="space-y-2">
              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-dashed border-[#16C7DF]/50 bg-[#0A0F1F] text-xs cursor-pointer hover:border-[#16C7DF]">
                <span className="inline-flex items-center gap-2 truncate text-slate-200">
                  <Upload className="w-3.5 h-3.5 text-[#16C7DF] shrink-0" />
                  <span className="truncate">{pdfFileName || 'Upload PDF / TXT / Markdown file'}</span>
                </span>
                <span className="text-[11px] font-semibold text-[#16C7DF] whitespace-nowrap shrink-0">Choose File</span>
                <input
                  type="file"
                  accept=".pdf,.txt,.md,.csv,.json"
                  onChange={(e) => void handleUploadPdfOrDoc(e)}
                  className="hidden"
                />
              </label>
              <textarea
                rows={2}
                value={pdfText}
                onChange={(e) => setPdfText(e.target.value)}
                placeholder="Or paste PDF text / clauses to ask questions about..."
                className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8055F7]"
              />
            </div>
          )}

          {(action === 'explain' || action === 'writing' || action === 'coding') && (
            <textarea
              rows={2}
              value={selectedText}
              onChange={(e) => setSelectedText(e.target.value)}
              placeholder={
                action === 'coding'
                  ? 'Optional: paste code snippet, error log, or API docs excerpt...'
                  : 'Optional: paste highlighted webpage text or draft notes...'
              }
              className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8055F7]"
            />
          )}

          {action === 'compare_tabs' && (
            <div className="p-2.5 rounded-lg border border-white/10 bg-[#0A0F1F] text-[11px] text-slate-300 space-y-1">
              <p className="font-semibold text-[#16C7DF]">
                Comparing {Math.min(openTabs.length, 5)} Open Tabs:
              </p>
              <ul className="space-y-0.5 text-slate-400 truncate">
                {openTabs.slice(0, 5).map((t) => (
                  <li key={t.id} className="truncate">
                    · {t.title || t.url}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Voice + Question Input */}
          {(action === 'qa' ||
            action === 'compare_tabs' ||
            action === 'research' ||
            action === 'shopping' ||
            action === 'writing' ||
            action === 'coding' ||
            action === 'email_doc' ||
            action === 'pdf_qa') && (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleRunAiAssist();
                  }
                }}
                placeholder="Ask or speak command (English / Hindi)..."
                className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-white/15 bg-[#0A0F1F] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8055F7]"
              />
              <button
                type="button"
                onClick={handleToggleVoiceCommand}
                title={listening ? 'Stop Voice Input' : 'Voice Command'}
                className={`p-2 rounded-lg border transition-colors shrink-0 ${
                  listening
                    ? 'border-rose-500 bg-rose-600 text-white'
                    : 'border-white/15 bg-[#0A0F1F] text-slate-300 hover:bg-white/10'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRunAiAssist()}
            className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-r from-[#8055F7] to-[#2563EB] hover:opacity-95 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>
              {loading
                ? `Running ${activeModeObj.label}...`
                : action === 'translate'
                  ? `Translate Page to ${targetLang}`
                  : `Run ${activeModeObj.label} (${responseLang})`}
            </span>
          </button>

          {!firebaseUser && onOpenAuth && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth('login');
              }}
              className="w-full py-2 rounded-lg border border-[#16C7DF]/40 bg-[#16C7DF]/10 text-[#16C7DF] text-xs font-semibold hover:bg-[#16C7DF]/20"
            >
              Sign In to Unlock Supersmart AI Sidebar
            </button>
          )}
        </div>

        {/* Output Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {injectionNotice && (
            <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-950/40 text-[11px] text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Suspicious prompt-injection phrasing inside the webpage was isolated and ignored.
              </span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-red-500/40 bg-red-950/40 text-xs text-red-200 space-y-2">
              <p>{error}</p>
              {needsUpgrade && onOpenBilling && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBilling();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#8055F7] text-white text-[11px] font-semibold"
                >
                  Upgrade to Pro / Ultimate
                </button>
              )}
            </div>
          )}

          {answer ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#16C7DF]">
                  {activeModeObj.label} Output
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSpeak}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                      speaking
                        ? 'border-[#16C7DF] bg-[#2563EB] text-white'
                        : 'border-white/15 hover:bg-white/10 text-slate-300'
                    }`}
                  >
                    <Volume2 className="w-3 h-3" />
                    <span>{speaking ? 'Stop' : 'Listen'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingNote}
                    onClick={() => void handleSaveAsNote()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 hover:bg-white/10 text-[11px] font-medium text-slate-300 whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {noteSaved ? <Check className="w-3 h-3 text-emerald-400" /> : <Save className="w-3 h-3" />}
                    <span>{noteSaved ? 'Saved' : savingNote ? 'Saving...' : 'Save Note'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 hover:bg-white/10 text-[11px] font-medium text-slate-300 whitespace-nowrap shrink-0"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
              <div className="p-3.5 rounded-xl border border-white/10 bg-[#141B33] text-xs sm:text-sm leading-relaxed text-slate-100">
                <MarkdownMessage content={answer} />
              </div>

              {sources.length > 0 && (
                <div className="p-3 rounded-xl border border-white/10 bg-[#0D1324] space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-400">Verified Grounding Sources</p>
                  <div className="space-y-1">
                    {sources.slice(0, 5).map((src, idx) => (
                      <a
                        key={`${src.uri}-${idx}`}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-xs text-[#16C7DF] hover:underline truncate"
                      >
                        {src.title || src.uri}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="py-10 text-center space-y-2.5 text-xs text-slate-400">
              <Sparkles className="w-8 h-8 text-[#8055F7] mx-auto" />
              <p className="font-semibold text-slate-200">M2M Browser AI Ready</p>
              <p className="leading-relaxed max-w-xs mx-auto">
                16 modes: Summarize, Translate (19+ languages), Analyze Website, Generate &amp; Save Notes, Multi-Tab Compare, YouTube AI, PDF Q&amp;A, Coding, Writing &amp; Voice.
              </p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
