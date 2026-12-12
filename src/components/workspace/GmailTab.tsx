import React, { useCallback, useEffect, useState } from 'react';
import {
  Loader2,
  Mail,
  MailOpen,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  listGmailMessages,
  sendGmailMessage,
  toggleGmailUnread,
  trashGmailMessage,
  type GmailMessageDetail,
} from '../../lib/googleWorkspaceApi';
import type { WorkspaceConfirmRequest } from './WorkspaceConfirmModal';

interface GmailTabProps {
  accessToken: string;
  onUnauthorized: () => void;
  requestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  initialDraftTo?: string;
  onClearInitialDraftTo?: () => void;
  onRunAiHelper?: (promptText: string) => Promise<string | null>;
}

const GMAIL_FOLDERS = [
  { id: 'INBOX', label: 'Inbox' },
  { id: 'SENT', label: 'Sent' },
  { id: 'STARRED', label: 'Starred' },
  { id: 'ALL', label: 'All Mail' },
];

export function GmailTab({
  accessToken,
  onUnauthorized,
  requestConfirm,
  onNotify,
  initialDraftTo,
  onClearInitialDraftTo,
  onRunAiHelper,
}: GmailTabProps) {
  const [messages, setMessages] = useState<GmailMessageDetail[]>([]);
  const [loading, setLoading] = useState(false);
  const [labelId, setLabelId] = useState('INBOX');
  const [searchInput, setSearchInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [selectedMsg, setSelectedMsg] = useState<GmailMessageDetail | null>(null);
  const [viewMode, setViewMode] = useState<'plain' | 'sandbox_html'>('plain');

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');

  const [aiBusy, setAiBusy] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);

  const onUnauthorizedRef = React.useRef(onUnauthorized);
  const onNotifyRef = React.useRef(onNotify);
  const loadingInFlightRef = React.useRef(false);

  useEffect(() => {
    onUnauthorizedRef.current = onUnauthorized;
    onNotifyRef.current = onNotify;
  }, [onUnauthorized, onNotify]);

  useEffect(() => {
    if (initialDraftTo) {
      setComposeTo(initialDraftTo);
      setComposeOpen(true);
      onClearInitialDraftTo?.();
    }
  }, [initialDraftTo, onClearInitialDraftTo]);

  const loadMessages = useCallback(
    async (explicitQuery?: string) => {
      if (!accessToken || loadingInFlightRef.current) return;
      loadingInFlightRef.current = true;
      setLoading(true);
      try {
        const activeQuery = explicitQuery !== undefined ? explicitQuery : submittedQuery;
        const list = await listGmailMessages(
          accessToken,
          { labelId, query: activeQuery, maxResults: 10 },
          () => onUnauthorizedRef.current()
        );
        setMessages(list);
        setSelectedMsg((prev) => {
          if (list.length === 0) return null;
          if (prev && list.some((m) => m.id === prev.id)) {
            return list.find((m) => m.id === prev.id) || list[0];
          }
          return list[0];
        });
      } catch (err) {
        onNotifyRef.current(
          err instanceof Error ? err.message : 'Unable to load Gmail messages.',
          'error'
        );
      } finally {
        loadingInFlightRef.current = false;
        setLoading(false);
      }
    },
    [accessToken, labelId, submittedQuery]
  );

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  const handleSendEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTo.trim() || !composeSubject.trim() || !composeBody.trim()) return;

    requestConfirm({
      title: 'Send Email via Gmail',
      description: 'This will send an email from your connected Gmail account.',
      targetLabel: `To: ${composeTo.trim()} | Subject: ${composeSubject.trim()}`,
      confirmLabel: 'Send Email',
      onConfirm: async () => {
        await sendGmailMessage(
          accessToken,
          { to: composeTo, subject: composeSubject, body: composeBody },
          onUnauthorized
        );
        setComposeOpen(false);
        setComposeTo('');
        setComposeSubject('');
        setComposeBody('');
        onNotify('Email sent via Gmail.');
        await loadMessages();
      },
    });
  };

  const handleToggleUnread = (msg: GmailMessageDetail) => {
    const nextUnread = !msg.isUnread;
    requestConfirm({
      title: nextUnread ? 'Mark Message as Unread' : 'Mark Message as Read',
      description: `Update Gmail read status for "${msg.subject}".`,
      targetLabel: msg.from,
      confirmLabel: nextUnread ? 'Mark Unread' : 'Mark Read',
      onConfirm: async () => {
        await toggleGmailUnread(accessToken, msg.id, nextUnread, onUnauthorized);
        onNotify(nextUnread ? 'Marked as unread.' : 'Marked as read.');
        await loadMessages();
      },
    });
  };

  const handleTrashMessage = (msg: GmailMessageDetail) => {
    requestConfirm({
      title: 'Move Email to Gmail Trash',
      description: 'This message will be moved to your Gmail Trash.',
      targetLabel: `${msg.subject} (${msg.from})`,
      confirmLabel: 'Move to Trash',
      destructive: true,
      onConfirm: async () => {
        await trashGmailMessage(accessToken, msg.id, onUnauthorized);
        setSelectedMsg(null);
        onNotify('Moved message to Gmail Trash.');
        await loadMessages();
      },
    });
  };

  const handleReplySetup = (msg: GmailMessageDetail) => {
    const emailMatch = msg.from.match(/<([^>]+)>/);
    setComposeTo(emailMatch ? emailMatch[1] : msg.from);
    setComposeSubject(
      msg.subject.toLowerCase().startsWith('re:') ? msg.subject : `Re: ${msg.subject}`
    );
    setComposeBody('');
    setComposeOpen(true);
  };

  const handleAiSummarizeEmail = async () => {
    if (!onRunAiHelper || !selectedMsg) return;
    setAiBusy(true);
    try {
      const result = await onRunAiHelper(
        `Summarize this email concisely with key action items:\nFrom: ${selectedMsg.from}\nSubject: ${selectedMsg.subject}\n\n${selectedMsg.plainBody.slice(0, 6000)}`
      );
      if (result) setAiSummary(result);
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiDraftBody = async () => {
    if (!onRunAiHelper) return;
    setAiBusy(true);
    try {
      const context = selectedMsg
        ? `Reply context — From: ${selectedMsg.from}, Subject: ${selectedMsg.subject}, Body: ${selectedMsg.plainBody.slice(0, 2000)}`
        : '';
      const result = await onRunAiHelper(
        `Write a clear, polite email body for Subject "${composeSubject || 'Follow up'}" to "${composeTo || 'recipient'}". ${context} Output only the email body text.`
      );
      if (result) setComposeBody(result);
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {GMAIL_FOLDERS.map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => setLabelId(folder.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  labelId === folder.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {folder.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const nextQ = searchInput.trim();
              if (nextQ === submittedQuery) {
                void loadMessages(nextQ);
              } else {
                setSubmittedQuery(nextQ);
              }
            }}
            className="flex items-center gap-1.5"
          >
            <div className="relative min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchInput(val);
                  if (!val.trim() && submittedQuery) {
                    setSubmittedQuery('');
                  }
                }}
                placeholder="Search Gmail (press Enter)..."
                aria-label="Search Gmail messages"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Find
            </button>
          </form>

          <button
            type="button"
            onClick={() => void loadMessages(submittedQuery)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setComposeOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold self-start"
        >
          <PenSquare className="w-3.5 h-3.5" />
          <span>Compose Email</span>
        </button>
      </div>

      {/* Compose Panel */}
      {composeOpen && (
        <form
          onSubmit={handleSendEmail}
          className="p-4 rounded-xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-900 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">New Email</h3>
            {onRunAiHelper && (
              <button
                type="button"
                onClick={() => void handleAiDraftBody()}
                disabled={aiBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-semibold disabled:opacity-50"
              >
                {aiBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Draft with M2M AI</span>
              </button>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="email"
              value={composeTo}
              onChange={(e) => setComposeTo(e.target.value)}
              placeholder="Recipient email (to@domain.com)"
              required
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <input
              type="text"
              value={composeSubject}
              onChange={(e) => setComposeSubject(e.target.value)}
              placeholder="Subject"
              required
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>

          <textarea
            rows={5}
            value={composeBody}
            onChange={(e) => setComposeBody(e.target.value)}
            placeholder="Write your email message..."
            required
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setComposeOpen(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Discard
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Review &amp; Send</span>
            </button>
          </div>
        </form>
      )}

      {/* Split Inbox & Reader */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 max-h-[560px] overflow-y-auto">
          {loading && messages.length === 0 ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading Gmail messages...</span>
            </div>
          ) : messages.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">
              No Gmail messages matched this filter.
            </p>
          ) : (
            messages.map((msg) => {
              const active = selectedMsg?.id === msg.id;
              return (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => {
                    setSelectedMsg(msg);
                    setAiSummary(null);
                  }}
                  className={`w-full text-left px-4 py-3 transition-colors ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/60'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs truncate ${
                        msg.isUnread
                          ? 'font-bold text-slate-900 dark:text-white'
                          : 'font-medium text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {msg.from.replace(/<[^>]+>/, '').trim() || msg.from}
                    </span>
                    {msg.isUnread && (
                      <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                    )}
                  </div>
                  <p
                    className={`mt-0.5 text-xs truncate ${
                      msg.isUnread
                        ? 'font-semibold text-slate-900 dark:text-white'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {msg.subject}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {msg.snippet}
                  </p>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between min-h-[420px]">
          {!selectedMsg ? (
            <div className="flex-1 flex flex-col items-center justify-center text-xs text-slate-500 gap-2">
              <Mail className="w-6 h-6 text-slate-400" />
              <span>Select an email to read its contents.</span>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white break-words">
                    {selectedMsg.subject}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 break-all">
                    From: {selectedMsg.from}
                  </p>
                  {selectedMsg.to && (
                    <p className="text-[11px] text-slate-500 break-all">
                      To: {selectedMsg.to}
                    </p>
                  )}
                  <p className="mt-0.5 text-[11px] font-mono text-slate-400">
                    {selectedMsg.date}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleReplySetup(selectedMsg)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Reply className="w-3.5 h-3.5" />
                    <span>Reply</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleUnread(selectedMsg)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {selectedMsg.isUnread ? (
                      <>
                        <MailOpen className="w-3.5 h-3.5" />
                        <span>Mark Read</span>
                      </>
                    ) : (
                      <>
                        <Mail className="w-3.5 h-3.5" />
                        <span>Mark Unread</span>
                      </>
                    )}
                  </button>
                  {onRunAiHelper && (
                    <button
                      type="button"
                      onClick={() => void handleAiSummarizeEmail()}
                      disabled={aiBusy}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-semibold disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Summarize</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleTrashMessage(selectedMsg)}
                    aria-label="Move email to trash"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {aiSummary && (
                <div className="p-3.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                  <p className="font-bold text-blue-800 dark:text-blue-300 mb-1">
                    M2M AI Email Summary
                  </p>
                  {aiSummary}
                </div>
              )}

              {selectedMsg.htmlBody && (
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start w-fit">
                  <button
                    type="button"
                    onClick={() => setViewMode('plain')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                      viewMode === 'plain'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Plain Text
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('sandbox_html')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                      viewMode === 'sandbox_html'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Sandboxed HTML
                  </button>
                </div>
              )}

              {viewMode === 'sandbox_html' && selectedMsg.htmlBody ? (
                <iframe
                  title="Sandboxed Gmail message preview"
                  sandbox=""
                  srcDoc={selectedMsg.htmlBody}
                  className="w-full h-[360px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white"
                />
              ) : (
                <div className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-h-[380px] overflow-y-auto">
                  {selectedMsg.plainBody}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
