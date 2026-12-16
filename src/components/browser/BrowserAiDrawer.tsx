import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Globe,
  HelpCircle,
  Languages,
  Loader2,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export type BrowserAiAction = 'summarize' | 'explain' | 'translate' | 'qa';

interface BrowserAiDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  pageTitle: string;
  pageUrl: string;
  pageText?: string;
  onOpenAuth?: (mode: 'login' | 'signup') => void;
}

const TARGET_LANGUAGES = [
  'Hindi',
  'English',
  'Hinglish',
  'Bengali',
  'Tamil',
  'Telugu',
  'Marathi',
  'Spanish',
  'French',
  'Arabic',
];

export function BrowserAiDrawer({
  isOpen,
  onClose,
  pageTitle,
  pageUrl,
  pageText = '',
  onOpenAuth,
}: BrowserAiDrawerProps) {
  const { firebaseUser } = useAuth();
  const [action, setAction] = useState<BrowserAiAction>('summarize');
  const [responseLang, setResponseLang] = useState<'English' | 'Hindi'>('English');
  const [targetLang, setTargetLang] = useState<string>('Hindi');
  const [selectedText, setSelectedText] = useState('');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  if (!isOpen) return null;

  const handleRunAiAssist = async (overrideAction?: BrowserAiAction) => {
    const activeAction = overrideAction || action;
    if (overrideAction) setAction(overrideAction);

    if (!firebaseUser) {
      setError('Please sign in to your M2M AI account to use Browser AI Assistant.');
      return;
    }

    if (activeAction === 'explain' && !selectedText.trim() && !pageText.trim() && !pageUrl) {
      setError('Paste selected text or open a webpage first.');
      return;
    }
    if (activeAction === 'qa' && !question.trim()) {
      setError('Enter a question about this webpage.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const idToken = await firebaseUser.getIdToken();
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
          pageText,
          selectedText: selectedText.trim(),
          question: question.trim(),
          targetLanguage: targetLang,
          responseLanguage: responseLang,
        }),
      });
      const data = (await resp.json()) as { text?: string; error?: string };
      if (!resp.ok || !data.text) {
        throw new Error(data.error || 'M2M Browser AI could not process this page.');
      }
      setAnswer(data.text);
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
      const utter = new SpeechSynthesisUtterance(answer.slice(0, 1800));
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
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="flex-1" onClick={onClose} />
      <aside className="w-[420px] max-w-[94vw] h-full bg-[#131722] text-slate-100 border-l border-slate-800 flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-full bg-gradient-to-tr from-violet-600 to-indigo-600 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">M2M Browser AI Assistant</h3>
              <p className="text-[11px] text-slate-400 truncate">
                {pageTitle || pageUrl || 'Ready for webpage summary & translation'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI assistant"
            className="p-1.5 rounded-lg hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action Mode Tabs & Language Controls */}
        <div className="p-3.5 border-b border-slate-800 space-y-3 bg-slate-900/50">
          <div className="grid grid-cols-4 gap-1.5 text-[11px] font-semibold">
            {(
              [
                { id: 'summarize', label: 'Summarize', icon: BookOpen },
                { id: 'explain', label: 'Explain', icon: Sparkles },
                { id: 'translate', label: 'Translate', icon: Languages },
                { id: 'qa', label: 'Page Q&A', icon: HelpCircle },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAction(item.id)}
                  className={`flex flex-col items-center gap-1 py-2 px-1 rounded-xl border transition-colors ${
                    action === item.id
                      ? 'bg-violet-600/30 border-violet-500 text-white'
                      : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Language Preference Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 flex items-center gap-1">
              <Globe className="w-3.5 h-3.5" />
              <span>{action === 'translate' ? 'Translate To:' : 'Reply Language:'}</span>
            </span>
            {action === 'translate' ? (
              <select
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-950 text-xs text-white"
              >
                {TARGET_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            ) : (
              <div className="inline-flex rounded-lg border border-slate-700 overflow-hidden">
                {(['English', 'Hindi'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setResponseLang(lang)}
                    className={`px-2.5 py-1 text-[11px] font-semibold ${
                      responseLang === lang ? 'bg-blue-600 text-white' : 'bg-slate-950 text-slate-300'
                    }`}
                  >
                    {lang === 'Hindi' ? 'हिन्दी (Hindi)' : 'English'}
                  </button>
                ))}
              </div>
            )}
          </div>

          {action === 'explain' && (
            <textarea
              rows={3}
              value={selectedText}
              onChange={(e) => setSelectedText(e.target.value)}
              placeholder="Paste or type selected webpage text to explain..."
              className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
            />
          )}

          {action === 'qa' && (
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleRunAiAssist('qa');
                }
              }}
              placeholder="Ask anything about this page (English or Hindi)..."
              className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
            />
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRunAiAssist()}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>
              {loading
                ? 'Analyzing Webpage...'
                : action === 'summarize'
                  ? `Summarize Webpage (${responseLang})`
                  : action === 'explain'
                    ? `Explain Selected Text (${responseLang})`
                    : action === 'translate'
                      ? `Translate Webpage to ${targetLang}`
                      : 'Ask Webpage AI'}
            </span>
          </button>

          {!firebaseUser && onOpenAuth && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth('login');
              }}
              className="w-full py-2 rounded-xl border border-blue-500/40 bg-blue-950/40 text-blue-300 text-xs font-semibold hover:bg-blue-900/50"
            >
              Sign In to Unlock Browser AI
            </button>
          )}
        </div>

        {/* Response Output */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {error && (
            <div className="p-3 rounded-xl border border-red-800 bg-red-950/40 text-xs text-red-200">
              {error}
            </div>
          )}

          {answer ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-violet-400">
                  M2M AI Response
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSpeak}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                      speaking
                        ? 'border-blue-500 bg-blue-600 text-white'
                        : 'border-slate-700 hover:bg-slate-800 text-slate-300'
                    }`}
                  >
                    <Volume2 className="w-3 h-3" />
                    <span>{speaking ? 'Stop' : 'Listen'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-700 hover:bg-slate-800 text-[11px] font-medium text-slate-300"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
              <div className="p-3.5 rounded-2xl border border-slate-800 bg-slate-900/80 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap text-slate-200">
                {answer}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center space-y-2 text-xs text-slate-400">
              <Sparkles className="w-8 h-8 text-violet-500/70 mx-auto" />
              <p className="font-semibold text-slate-300">Page AI Ready</p>
              <p className="leading-relaxed">
                Summarize long articles, explain highlighted concepts, translate pages between Hindi &amp; English, or ask questions about the open website.
              </p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
