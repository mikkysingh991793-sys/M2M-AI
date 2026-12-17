import { useCallback, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  ListTodo,
  LogOut,
  Mail,
  MapPin,
  Presentation,
  ShieldCheck,
  Table2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { DriveTab } from '../components/workspace/DriveTab';
import { SheetsTab } from '../components/workspace/SheetsTab';
import { SlidesTab } from '../components/workspace/SlidesTab';
import { TasksTab } from '../components/workspace/TasksTab';
import { ContactsTab } from '../components/workspace/ContactsTab';
import { GmailTab } from '../components/workspace/GmailTab';
import { GoogleMapsTab } from '../components/workspace/GoogleMapsTab';
import {
  GoogleSignInButton,
  WorkspaceConfirmModal,
  type WorkspaceConfirmRequest,
} from '../components/workspace/WorkspaceConfirmModal';

type WorkspaceAppTab = 'drive' | 'sheets' | 'slides' | 'tasks' | 'contacts' | 'gmail' | 'maps';

const WORKSPACE_TABS: Array<{
  id: WorkspaceAppTab;
  label: string;
  icon: typeof FolderOpen;
}> = [
  { id: 'drive', label: 'Google Drive', icon: FolderOpen },
  { id: 'sheets', label: 'Google Sheets', icon: Table2 },
  { id: 'slides', label: 'Google Slides', icon: Presentation },
  { id: 'tasks', label: 'Google Tasks', icon: ListTodo },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'gmail', label: 'Gmail', icon: Mail },
  { id: 'maps', label: 'Google Maps', icon: MapPin },
];

export function GoogleWorkspacePage() {
  const {
    firebaseUser,
    isVerified,
    workspaceToken,
    workspaceEmail,
    connectGoogleWorkspace,
    disconnectGoogleWorkspace,
    getIdToken,
  } = useAuth();

  const { isDark } = useTheme();
  const [activeTab, setActiveTab] = useState<WorkspaceAppTab>('drive');
  const [connecting, setConnecting] = useState(false);
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' } | null>(
    null
  );
  const [confirmRequest, setConfirmRequest] = useState<WorkspaceConfirmRequest | null>(
    null
  );
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [draftEmailTo, setDraftEmailTo] = useState<string | undefined>(undefined);

  const notify = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
  }, []);

  const handleConnect = async () => {
    setConnecting(true);
    setToast(null);
    try {
      await connectGoogleWorkspace();
      notify('Connected your Google Workspace account cleanly.');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to connect Google Workspace.';
      if (msg.includes('popup-closed-by-user')) {
        notify('Google authorization popup was closed before completing.', 'error');
      } else {
        notify(msg, 'error');
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleUnauthorized = useCallback(() => {
    disconnectGoogleWorkspace();
    notify('Your Google access token expired. Click Sign in with Google to reconnect.', 'error');
  }, [disconnectGoogleWorkspace, notify]);

  const handleConfirmProceed = async () => {
    if (!confirmRequest) return;
    setConfirmBusy(true);
    try {
      await confirmRequest.onConfirm();
      setConfirmRequest(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Workspace operation failed.', 'error');
      setConfirmRequest(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const runAiHelper =
    firebaseUser && isVerified
      ? async (promptText: string): Promise<string | null> => {
          try {
            const idToken = await getIdToken();
            const res = await fetch('/api/ai/generate', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                toolId: 'chat',
                prompt: promptText,
                history: [],
                options: {},
              }),
            });
            const data = (await res.json()) as { text?: string; error?: string };
            if (!res.ok) {
              notify(data.error || 'AI helper is temporarily unavailable.', 'error');
              return null;
            }
            return data.text || null;
          } catch (err) {
            notify(
              err instanceof Error ? err.message : 'Unable to reach M2M AI helper.',
              'error'
            );
            return null;
          }
        }
      : undefined;

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#101629]/10 dark:border-white/10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
            Connected Workspace Bridge
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#101629] dark:text-white">
            Google Workspace Hub
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#525E7A] dark:text-[#A4ADC2]">
            Access Google Drive, Sheets, Slides, Tasks, Contacts, Gmail, and Google Maps directly inside M2M AI with explicit confirmation before every change.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {workspaceToken ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{workspaceEmail || firebaseUser?.email || 'Google Connected'}</span>
              </span>
              <button
                type="button"
                onClick={handleConnect}
                disabled={connecting}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Switch Account
              </button>
              <button
                type="button"
                onClick={() => {
                  disconnectGoogleWorkspace();
                  notify('Disconnected Google Workspace access for this session.');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            </>
          ) : (
            <GoogleSignInButton onClick={handleConnect} loading={connecting} />
          )}
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {toast && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
            toast.type === 'error'
              ? 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200'
              : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Segmented App Selector */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-[#172038] border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto no-scrollbar">
        {WORKSPACE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-white dark:bg-[#202B42] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Google Maps Tab (Uses Maps JS SDK directly without requiring Workspace OAuth) */}
      {activeTab === 'maps' ? (
        <div className="h-[520px] sm:h-[700px] min-h-[440px] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
          <GoogleMapsTab isDark={isDark} />
        </div>
      ) : !workspaceToken ? (
        /* Connect Prompt when No OAuth Token in Memory for Drive/Sheets/Slides/Tasks/Contacts/Gmail */
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172038] p-8 sm:p-10">
          <div className="max-w-2xl space-y-5">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Connect your Google Account
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Sign in with Google to browse files, edit spreadsheets, inspect slide decks, manage tasks, search contacts, and read or send Gmail messages. Google Maps above works anytime without Workspace OAuth.
            </p>

            <div className="grid sm:grid-cols-3 gap-3 pt-1">
              {WORKSPACE_TABS.map((app) => {
                const Icon = app.icon;
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => {
                      if (app.id === 'maps') setActiveTab('maps');
                    }}
                    className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#101629] flex items-center gap-2.5 text-left hover:border-[#8055F7]/40 transition-colors"
                  >
                    <Icon className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF] shrink-0" />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {app.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pt-2">
              <GoogleSignInButton
                onClick={handleConnect}
                loading={connecting}
                label="Sign in with Google"
              />
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Active Google Workspace App Panel */}
          {activeTab === 'drive' && (
            <DriveTab
              accessToken={workspaceToken}
              onUnauthorized={handleUnauthorized}
              requestConfirm={setConfirmRequest}
              onNotify={notify}
            />
          )}

          {activeTab === 'sheets' && (
            <SheetsTab
              accessToken={workspaceToken}
              onUnauthorized={handleUnauthorized}
              requestConfirm={setConfirmRequest}
              onNotify={notify}
              onRunAiSummary={runAiHelper}
            />
          )}

          {activeTab === 'slides' && (
            <SlidesTab
              accessToken={workspaceToken}
              onUnauthorized={handleUnauthorized}
              requestConfirm={setConfirmRequest}
              onNotify={notify}
              onRunAiSummary={runAiHelper}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksTab
              accessToken={workspaceToken}
              onUnauthorized={handleUnauthorized}
              requestConfirm={setConfirmRequest}
              onNotify={notify}
            />
          )}

          {activeTab === 'contacts' && (
            <ContactsTab
              accessToken={workspaceToken}
              onUnauthorized={handleUnauthorized}
              requestConfirm={setConfirmRequest}
              onNotify={notify}
              onComposeEmail={(recipientEmail) => {
                setDraftEmailTo(recipientEmail);
                setActiveTab('gmail');
              }}
            />
          )}

          {activeTab === 'gmail' && (
            <GmailTab
              accessToken={workspaceToken}
              onUnauthorized={handleUnauthorized}
              requestConfirm={setConfirmRequest}
              onNotify={notify}
              initialDraftTo={draftEmailTo}
              onClearInitialDraftTo={() => setDraftEmailTo(undefined)}
              onRunAiHelper={runAiHelper}
            />
          )}
        </>
      )}

      {/* Mandatory Confirmation Dialog for Every Mutating Workspace Call */}
      <WorkspaceConfirmModal
        request={confirmRequest}
        busy={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) setConfirmRequest(null);
        }}
        onProceed={() => void handleConfirmProceed()}
      />
    </div>
  );
}
