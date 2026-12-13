import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { AI_TOOLS } from '../data/tools';
import { useAuth } from '../context/AuthContext';
import {
  getTodayUtcDate,
  subscribeToUserConversations,
  subscribeToUserUsageLogs,
  updateDisplayName,
  type ConversationRecord,
  type UsageLogRecord,
} from '../lib/firestoreService';
import type { AppRoute } from '../components/Navbar';

interface UserDashboardPageProps {
  onNavigate: (route: AppRoute, conversationId?: string) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

export function UserDashboardPage({ onNavigate, onOpenAuth }: UserDashboardPageProps) {
  const { firebaseUser, userProfile, isVerified } = useAuth();
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [usageLogs, setUsageLogs] = useState<UsageLogRecord[]>([]);
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    if (userProfile) {
      setDisplayNameInput(userProfile.displayName || '');
    }
  }, [userProfile]);

  const dashboardUid = firebaseUser?.uid || '';

  useEffect(() => {
    if (!dashboardUid || !isVerified) return;
    const unsubConv = subscribeToUserConversations(dashboardUid, null, setConversations);
    const unsubLogs = subscribeToUserUsageLogs(dashboardUid, setUsageLogs);
    return () => {
      unsubConv();
      unsubLogs();
    };
  }, [dashboardUid, isVerified]);

  if (!firebaseUser || !isVerified || !userProfile) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            User Dashboard
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Sign in with a verified account to view your usage limits, saved AI conversations, and subscription status.
          </p>
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('signup')}
              className="px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold"
            >
              Create Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const today = getTodayUtcDate();
  const usedToday = userProfile.lastRequestDate === today ? userProfile.requestsToday : 0;
  const remaining = Math.max(0, userProfile.dailyLimit - usedToday);
  const quotaPct = Math.min(100, Math.round((usedToday / Math.max(1, userProfile.dailyLimit)) * 100));

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayNameInput.trim()) {
      setProfileError('Display name cannot be empty.');
      return;
    }
    setSavingProfile(true);
    setProfileSaved(false);
    setProfileError(null);
    try {
      await updateDisplayName(userProfile.uid, displayNameInput);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 2500);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-4">
          <img
            src={firebaseUser.photoURL || '/src/assets/images/avatar_executive_user_1796385210733.jpg'}
            alt={userProfile.displayName}
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700"
          />
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {userProfile.displayName}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {userProfile.email} · {userProfile.plan.toUpperCase()} Plan · Role: {userProfile.role}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'workspace' })}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Google Workspace
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'billing' })}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Manage Plan
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'tool', toolId: 'chat' })}
            className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
          >
            Open AI Chat
          </button>
        </div>
      </div>

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Daily Requests Used</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {usedToday} / {userProfile.dailyLimit}
          </p>
          <div className="mt-3 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-blue-700 dark:bg-blue-500" style={{ width: `${quotaPct}%` }} />
          </div>
          {userProfile.referralBonusCredits ? (
            <p className="mt-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              Includes +{userProfile.referralBonusCredits} Referral Bonus Credits
            </p>
          ) : null}
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Remaining Today</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {remaining}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Resets daily at 00:00 UTC · Referrals: {Math.min(5, userProfile.referralCount ?? 0)}/5
          </p>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Requests</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {userProfile.totalRequests}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Lifetime AI runs</p>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Saved Conversations</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {conversations.length}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Private to your account</p>
        </div>
      </div>

      {/* Profile Settings & Recent Threads */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Account Profile
          </h2>
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                maxLength={120}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Account Email
              </label>
              <input
                type="email"
                value={userProfile.email}
                disabled
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950/60 text-slate-500"
              />
            </div>

            {profileError && (
              <p className="text-xs text-red-600 dark:text-red-400">{profileError}</p>
            )}

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
              >
                {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Profile</span>
              </button>
              {profileSaved && (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Saved</span>
                </span>
              )}
            </div>
          </form>
        </div>

        <div className="lg:col-span-7 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Recent AI Conversations
          </h2>
          {conversations.length === 0 ? (
            <div className="mt-4 py-4 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                You have not started any AI conversations yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'tool', toolId: 'chat' })}
                className="mt-3 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold"
              >
                Start First Chat
              </button>
            </div>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {conversations.slice(0, 6).map((conv) => {
                const toolMeta = AI_TOOLS.find((t) => t.id === conv.toolId);
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() =>
                      onNavigate({ view: 'tool', toolId: conv.toolId }, conv.id)
                    }
                    className="w-full py-2.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 px-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {conv.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {toolMeta?.name || conv.toolId} · {conv.messageCount} messages
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Usage Audit Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Recent Usage Activity
          </h2>
        </div>

        {usageLogs.length === 0 ? (
          <p className="p-6 text-sm text-slate-500 dark:text-slate-400">
            No usage records recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold">Tool</th>
                  <th className="py-3 px-4 font-semibold">Model</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Prompt Chars</th>
                  <th className="py-3 px-4 font-semibold text-right">Output Chars</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {usageLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 capitalize">
                      {log.toolId}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">
                      {log.model}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          log.status === 'success'
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : log.status === 'pending_integration'
                              ? 'text-amber-700 dark:text-amber-400 font-medium'
                              : 'text-red-700 dark:text-red-400 font-medium'
                        }
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {log.promptChars}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {log.responseChars}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

