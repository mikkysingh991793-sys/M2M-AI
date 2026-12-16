import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clapperboard,
  Cpu,
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Menu,
  Monitor,
  Palette,
  PenTool,
  Redo2,
  Share2,
  Smartphone,
  Sparkles,
  Store,
  Undo2,
  Wand2,
  Waves,
  X,
} from 'lucide-react';
import {
  STUDIO_WORKSPACES,
  createDefaultStudioProject,
  resolveEntitlementsFromPlan,
  type StudioEntitlements,
  type StudioProjectDocument,
  type StudioWorkspaceId,
} from '../../../shared/studioProject';
import { useAuth } from '../../context/AuthContext';
import type { AppRoute } from '../Navbar';
import {
  getLastActiveStudioProjectId,
  listLocalStudioProjects,
  saveLocalStudioProject,
} from '../../lib/studio/localStore';
import type { StudioCapabilitiesStatus } from '../../../server/services/studioService';
import { StudioPhotoEditor } from './StudioPhotoEditor';
import { StudioVideoEditor } from './StudioVideoEditor';
import { StudioAudioStudio } from './StudioAudioStudio';
import {
  StudioAiPhotoPanel,
  StudioAiVideoPanel,
  StudioColorGradingPanel,
  StudioMarketplacePanel,
  StudioProjectsPanel,
  StudioRenderCenterPanel,
} from './StudioPanels';

interface M2MStudioWorkspaceProps {
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onNavigate: (route: AppRoute) => void;
}

function getWorkspaceIcon(id: StudioWorkspaceId) {
  switch (id) {
    case 'photo_editor':
      return ImageIcon;
    case 'video_editor':
      return Clapperboard;
    case 'ai_photo_editor':
      return Wand2;
    case 'ai_video_creator':
      return Film;
    case 'color_grading':
      return Palette;
    case 'thumbnail_maker':
      return Layers;
    case 'logo_designer':
      return PenTool;
    case 'social_design':
      return Share2;
    case 'audio_studio':
      return Waves;
    case 'render_export':
      return Cpu;
    case 'my_projects':
      return FolderOpen;
    case 'marketplace':
      return Store;
  }
}

export function M2MStudioWorkspace({ onOpenAuth, onNavigate }: M2MStudioWorkspaceProps) {
  const { firebaseUser, userProfile, getIdToken } = useAuth();
  const [project, setProject] = useState<StudioProjectDocument>(() =>
    createDefaultStudioProject('M2M Studio Project', 'photo_editor')
  );
  const [undoStack, setUndoStack] = useState<StudioProjectDocument[]>([]);
  const [redoStack, setRedoStack] = useState<StudioProjectDocument[]>([]);
  const [capabilities, setCapabilities] = useState<StudioCapabilitiesStatus | null>(null);
  const [entitlements, setEntitlements] = useState<StudioEntitlements>(() =>
    resolveEntitlementsFromPlan(userProfile?.plan, userProfile?.role)
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [platformModalOpen, setPlatformModalOpen] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');

  const autosaveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 4200);
  }, []);

  // Load last local IndexedDB project on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      const list = await listLocalStudioProjects();
      if (!mounted || list.length === 0) return;
      const lastId = getLastActiveStudioProjectId();
      const found = (lastId ? list.find((p) => p.id === lastId) : null) || list[0];
      if (found) setProject(found);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Fetch honest AI capabilities + server-verified user entitlements
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const capResp = await fetch('/api/studio/capabilities');
        if (capResp.ok && mounted) {
          setCapabilities((await capResp.json()) as StudioCapabilitiesStatus);
        }
      } catch {
        // Ignore network error
      }

      if (firebaseUser) {
        try {
          const token = await getIdToken();
          if (!token) return;
          const entResp = await fetch('/api/studio/entitlements', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (entResp.ok && mounted) {
            setEntitlements((await entResp.json()) as StudioEntitlements);
          }
        } catch {
          // Safe fallback already set
        }
      } else if (mounted) {
        setEntitlements(resolveEntitlementsFromPlan('free', 'user'));
      }
    })();
    return () => {
      mounted = false;
    };
  }, [firebaseUser, getIdToken]);

  // Debounced >= 1.2s local IndexedDB/localStorage autosave
  useEffect(() => {
    setSaveState('saving');
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      void saveLocalStudioProject(project).then(() => {
        setSaveState('saved');
      });
    }, 1200);
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, [project]);

  const applyProjectChange = useCallback(
    (updater: (prev: StudioProjectDocument) => StudioProjectDocument) => {
      setProject((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        setUndoStack((u) => [...u.slice(-39), prev]);
        setRedoStack([]);
        return next;
      });
    },
    []
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r.slice(-39), project]);
    setProject(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u.slice(-39), project]);
    setProject(next);
  };

  const switchWorkspace = (ws: StudioWorkspaceId) => {
    setProject((prev) => {
      // Automatically apply ergonomic canvas aspect ratios when jumping into specialized design studios
      if (ws === 'thumbnail_maker' && prev.activeWorkspace !== 'thumbnail_maker') {
        return { ...prev, activeWorkspace: ws, canvasWidth: 1280, canvasHeight: 720, aspectRatio: '16:9' };
      }
      if (ws === 'logo_designer' && prev.activeWorkspace !== 'logo_designer') {
        return { ...prev, activeWorkspace: ws, canvasWidth: 1024, canvasHeight: 1024, aspectRatio: '1:1' };
      }
      return { ...prev, activeWorkspace: ws };
    });
    setMobileRailOpen(false);
  };

  const activeMeta =
    STUDIO_WORKSPACES.find((w) => w.id === project.activeWorkspace) || STUDIO_WORKSPACES[0];

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#090d16] text-slate-100 overflow-hidden select-none">
      {/* Top Studio Suite Bar */}
      <header className="px-3 py-2 border-b border-slate-800 bg-slate-950 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileRailOpen((o) => !o)}
            aria-label="Toggle Studio Workspaces"
            className="md:hidden p-1.5 rounded-lg border border-slate-700 bg-slate-900 text-slate-200"
          >
            {mobileRailOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          <input
            type="text"
            aria-label="Studio project name"
            value={project.name}
            onChange={(e) =>
              setProject((p) => ({ ...p, name: e.target.value.slice(0, 80) }))
            }
            className="w-44 sm:w-56 px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-xs font-bold text-white focus:outline-none focus:ring-1 focus:ring-sky-500"
          />

          <span className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-800 bg-slate-900 text-[11px] font-mono tabular-nums text-slate-400">
            {activeMeta.index} · {activeMeta.label}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Undo"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs text-slate-200 disabled:opacity-35"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Undo</span>
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Redo"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs text-slate-200 disabled:opacity-35"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Redo</span>
          </button>

          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 text-[11px] text-slate-400">
            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
            <span>{saveState === 'saving' ? 'Saving...' : 'Autosaved'}</span>
          </span>

          <button
            type="button"
            onClick={() => {
              if (entitlements.tier === 'free') {
                onNavigate({ view: 'billing', preselectPlan: 'pro' });
              }
            }}
            className={`px-2.5 py-1 rounded border text-[11px] font-bold ${
              entitlements.tier === 'pro'
                ? 'border-emerald-700 bg-emerald-950/50 text-emerald-300'
                : 'border-amber-700/80 bg-amber-950/40 text-amber-300 hover:bg-amber-900/50'
            }`}
          >
            {entitlements.tier === 'pro'
              ? `${entitlements.plan.toUpperCase()} · 4K`
              : 'Free (1080p) · Upgrade Pro'}
          </button>

          <button
            type="button"
            onClick={() => setPlatformModalOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200"
          >
            <Monitor className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden md:inline">Windows &amp; Android</span>
          </button>
        </div>
      </header>

      {/* Main Layout: 12-Workspace Rail + Active Studio Canvas */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <aside
          className={`${
            mobileRailOpen
              ? 'fixed inset-y-14 left-0 z-40 w-60 shadow-2xl'
              : 'hidden md:flex md:w-52 lg:w-56'
          } flex-col shrink-0 border-r border-slate-800 bg-slate-950 overflow-y-auto p-2 space-y-1`}
        >
          {STUDIO_WORKSPACES.map((ws) => {
            const Icon = getWorkspaceIcon(ws.id);
            const active = project.activeWorkspace === ws.id;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => switchWorkspace(ws.id)}
                className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center gap-2.5 text-xs transition-colors ${
                  active
                    ? 'bg-blue-700 text-white font-semibold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate flex-1">{ws.label}</span>
                <span className="text-[10px] font-mono tabular-nums opacity-60">{ws.index}</span>
              </button>
            );
          })}
        </aside>

        {/* Active Workspace Renderer */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden relative">
          {(project.activeWorkspace === 'photo_editor' ||
            project.activeWorkspace === 'thumbnail_maker' ||
            project.activeWorkspace === 'logo_designer' ||
            project.activeWorkspace === 'social_design') && (
            <StudioPhotoEditor
              project={project}
              workspaceMode={project.activeWorkspace}
              entitlements={entitlements}
              onChangeProject={applyProjectChange}
              onJumpToWorkspace={switchWorkspace}
              onNotify={notify}
            />
          )}

          {project.activeWorkspace === 'video_editor' && (
            <StudioVideoEditor
              project={project}
              onChangeProject={applyProjectChange}
              onJumpToWorkspace={switchWorkspace}
              getAuthToken={getIdToken}
              onOpenAuth={onOpenAuth}
              onNotify={notify}
            />
          )}

          {project.activeWorkspace === 'ai_photo_editor' && (
            <StudioAiPhotoPanel
              project={project}
              capabilities={capabilities}
              onChangeProject={applyProjectChange}
              onJumpToWorkspace={switchWorkspace}
              getAuthToken={getIdToken}
              onOpenAuth={onOpenAuth}
              onNotify={notify}
            />
          )}

          {project.activeWorkspace === 'ai_video_creator' && (
            <StudioAiVideoPanel
              project={project}
              entitlements={entitlements}
              capabilities={capabilities}
              onChangeProject={applyProjectChange}
              onJumpToWorkspace={switchWorkspace}
              getAuthToken={getIdToken}
              onOpenAuth={onOpenAuth}
              onNotify={notify}
            />
          )}

          {project.activeWorkspace === 'color_grading' && (
            <StudioColorGradingPanel
              project={project}
              entitlements={entitlements}
              onChangeProject={applyProjectChange}
              onNotify={notify}
            />
          )}

          {project.activeWorkspace === 'audio_studio' && (
            <StudioAudioStudio
              project={project}
              onChangeProject={applyProjectChange}
              onNotify={notify}
            />
          )}

          {project.activeWorkspace === 'render_export' && (
            <StudioRenderCenterPanel
              project={project}
              entitlements={entitlements}
              onChangeProject={applyProjectChange}
              onNotify={notify}
            />
          )}

          {project.activeWorkspace === 'my_projects' && (
            <StudioProjectsPanel
              project={project}
              userId={firebaseUser?.uid || null}
              entitlements={entitlements}
              onLoadProject={(doc) => {
                setUndoStack((u) => [...u.slice(-39), project]);
                setProject(doc);
              }}
              onOpenAuth={onOpenAuth}
              onNotify={notify}
            />
          )}

          {project.activeWorkspace === 'marketplace' && (
            <StudioMarketplacePanel
              project={project}
              entitlements={entitlements}
              onChangeProject={applyProjectChange}
              onJumpToWorkspace={switchWorkspace}
              onNotify={notify}
            />
          )}

          {toastMsg && (
            <div className="absolute bottom-4 right-4 z-50 max-w-sm px-3.5 py-2.5 rounded-lg border border-sky-500/60 bg-slate-900/95 shadow-2xl text-xs font-medium text-sky-200 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
              <span>{toastMsg}</span>
            </div>
          )}
        </main>
      </div>

      {/* Cross-Platform Windows Desktop & Android APK Modal */}
      {platformModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="max-w-lg w-full rounded-xl border border-slate-700 bg-slate-950 p-5 space-y-4 text-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Download className="w-4 h-4 text-sky-400" />
                <span>M2M Studio Across Web, Windows &amp; Android</span>
              </h3>
              <button
                type="button"
                onClick={() => setPlatformModalOpen(false)}
                className="p-1 rounded hover:bg-slate-800 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs leading-relaxed">
              <div className="p-3 rounded-lg border border-slate-800 bg-slate-900/70 space-y-1">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <Monitor className="w-4 h-4 text-sky-400" />
                  <span>Windows Desktop App (Tauri v2 · desktop-tauri/)</span>
                </p>
                <p className="text-slate-300">
                  Native Windows installer scaffolding lives in <code>desktop-tauri/</code> with{' '}
                  <code>.m2mst</code> file association and direct launch to M2M Studio. Run{' '}
                  <code>cargo tauri build</code> on Windows 10/11 to generate <code>.msi</code> /{' '}
                  <code>.exe</code> installers.
                </p>
              </div>

              <div className="p-3 rounded-lg border border-slate-800 bg-slate-900/70 space-y-1">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-emerald-400" />
                  <span>Android App &amp; APK (android-apk/)</span>
                </p>
                <p className="text-slate-300">
                  Updated Android project in <code>android-apk/</code> registers <code>.m2mst</code>{' '}
                  project intents alongside Camera, Microphone, and WebView hardware acceleration.
                </p>
              </div>

              <p className="text-[11px] text-slate-400">
                All three targets share the portable <code>.m2mst</code> JSON project format — export
                in "My Projects" on any device and open seamlessly on another.
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPlatformModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 text-xs font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
