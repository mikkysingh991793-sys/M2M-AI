import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  CreditCard,
  Home,
  Layers,
  LayoutDashboard,
  LogOut,
  MapPin,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  Search,
  Shield,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import { AI_TOOLS } from '../data/tools';
import { useAuth } from '../context/AuthContext';
import { useBackgroundPlayer } from '../context/BackgroundPlayerContext';
import { useUltron } from '../context/UltronContext';
import { useTheme } from '../context/ThemeContext';
import { BrandMark, ToolIcon } from './BrandMark';
import type { AppRoute } from './Navbar';
import { PWAInstallButton } from './PWAInstallBanner';
import { AppDownloadShareModal } from './AppDownloadShareModal';
import {
  getLocationPermissionState,
  requestLocationAccess,
  type LocationPermissionState,
} from '../lib/locationPermission';

interface WorkspaceLayoutProps {
  currentRoute: AppRoute;
  pageTitle: string;
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  children: React.ReactNode;
}

export function WorkspaceLayout({
  currentRoute,
  pageTitle,
  onNavigate,
  onOpenAuth,
  children,
}: WorkspaceLayoutProps) {
  const { firebaseUser, userProfile, isAdmin, isVerified, signOut } = useAuth();
  const { hasPlayableVideo, toolStatuses } = useBackgroundPlayer();
  const { isListening: ultronListening, isSpeaking: ultronSpeaking } = useUltron();
  const { theme, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [toolFilter, setToolFilter] = useState('');
  const [locationState, setLocationState] = useState<LocationPermissionState>('prompt');
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  useEffect(() => {
    void getLocationPermissionState().then(setLocationState);
  }, []);

  const handleOpenLocationPermission = async () => {
    setLocationBusy(true);
    setLocationNotice(null);
    const res = await requestLocationAccess();
    const updatedState = await getLocationPermissionState();
    if (res.ok) {
      setLocationState('granted');
      setLocationNotice(
        res.coords
          ? `Location open (${res.coords.latitude}, ${res.coords.longitude})`
          : 'Location permission open'
      );
    } else {
      setLocationState(updatedState === 'granted' ? 'granted' : 'denied');
      setLocationNotice(res.error || 'Enable location in browser settings.');
    }
    setLocationBusy(false);
  };

  const isToolRoute = currentRoute.view === 'tool';

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        // Keep layout fullscreen even if user pressed browser ESC or leave user toggle intact
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [isFullscreen]);

  const toggleFullscreenMode = async () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    setSidebarOpen(false);
    try {
      if (next && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if (!next && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Safe fallback inside iframes or mobile Safari where requestFullscreen is restricted
    }
  };

  const filteredTools = useMemo(() => {
    const q = toolFilter.trim().toLowerCase();
    if (!q) return AI_TOOLS;
    return AI_TOOLS.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.categoryLabel.toLowerCase().includes(q)
    );
  }, [toolFilter]);

  const activeToolId = currentRoute.view === 'tool' ? currentRoute.toolId : null;

  const quotaPct = userProfile
    ? Math.min(100, Math.round((userProfile.requestsToday / Math.max(1, userProfile.dailyLimit)) * 100))
    : 0;

  const sidebarContent = (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => {
            setSidebarOpen(false);
            onNavigate({ view: 'home' });
          }}
          className="text-left"
        >
          <BrandMark />
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Search */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={toolFilter}
            onChange={(e) => setToolFilter(e.target.value)}
            placeholder="Filter AI tools..."
            aria-label="Filter AI tools"
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        <div>
          <p className="px-2 mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Workspace
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onNavigate({ view: 'home' });
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Home className="w-4 h-4 shrink-0" />
              <span className="truncate">Home Overview</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onNavigate({ view: 'dashboard' });
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                currentRoute.view === 'dashboard'
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span className="truncate">User Dashboard</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onNavigate({ view: 'workspace' });
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                currentRoute.view === 'workspace'
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span className="truncate">Google Workspace</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onNavigate({ view: 'billing' });
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                currentRoute.view === 'billing'
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <CreditCard className="w-4 h-4 shrink-0" />
              <span className="truncate">Plans & Billing</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                setShareModalOpen(true);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span className="truncate">Phone App, APK &amp; Share</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  onNavigate({ view: 'admin' });
                }}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                  currentRoute.view === 'admin'
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span className="truncate">Admin Console</span>
              </button>
            )}
          </div>
        </div>

        <div>
          <p className="px-2 mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            All {AI_TOOLS.length} AI Tools
          </p>
          <div className="space-y-0.5">
            {filteredTools.map((tool) => {
              const active = activeToolId === tool.id;
              const status = toolStatuses[tool.id];
              const isPlayingBg = tool.id === 'video' && hasPlayableVideo;
              const isUltronBg = tool.id === 'ultron' && (ultronListening || ultronSpeaking);
              const statusLabel = isPlayingBg
                ? 'Playing'
                : isUltronBg
                  ? ultronSpeaking
                    ? 'Speaking'
                    : 'Listening'
                  : status?.isGenerating
                    ? 'Running'
                    : status?.hasAudio
                      ? 'Audio'
                      : null;

              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    setSidebarOpen(false);
                    onNavigate({ view: 'tool', toolId: tool.id });
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ToolIcon toolId={tool.id} className="w-4 h-4 shrink-0" />
                    <span className="truncate">{tool.name}</span>
                  </span>
                  {statusLabel ? (
                    <span className="text-[10px] font-semibold text-blue-700 dark:text-blue-400 shrink-0">
                      {statusLabel}
                    </span>
                  ) : tool.engineStatus === 'integration_pending' ? (
                    <span className="text-[10px] text-amber-700 dark:text-amber-400 shrink-0">
                      Setup
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Quota + Account Footer */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
        {userProfile && (
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-300">
              <span className="capitalize">{userProfile.plan} Plan</span>
              <span className="font-mono tabular-nums">
                {userProfile.requestsToday}/{userProfile.dailyLimit}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-blue-700 dark:bg-blue-500 transition-all"
                style={{ width: `${quotaPct}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>

          {firebaseUser && isVerified ? (
            <button
              type="button"
              onClick={() => signOut()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
            >
              Sign In
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="h-[100dvh] w-full overflow-hidden flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        {/* Desktop Sidebar (collapses when Full Screen active) */}
        {!isFullscreen && (
          <aside className="hidden lg:block w-[256px] shrink-0 h-full">
            {sidebarContent}
          </aside>
        )}

        {/* Mobile & Fullscreen Drawer Sidebar */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-slate-950/50"
              onClick={() => setSidebarOpen(false)}
            />
            <aside className="relative w-72 max-w-[85vw] h-full z-10">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* Main Content Shell */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          {/* Workspace Top Breadcrumb Header */}
          <header
            className={`shrink-0 z-30 ${
              isFullscreen ? 'h-11 px-3 sm:px-4' : 'h-13 px-3 sm:px-5'
            } border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md flex items-center justify-between gap-3`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open workspace navigation"
                className={`${
                  isFullscreen ? '' : 'lg:hidden '
                }p-1.5 -ml-1 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800`}
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-1.5 text-xs sm:text-sm min-w-0">
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'home' })}
                  className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0"
                >
                  M2M AI
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {pageTitle}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                disabled={locationBusy}
                onClick={() => void handleOpenLocationPermission()}
                title={
                  locationNotice ||
                  (locationState === 'granted'
                    ? 'Location Permission Open (Click to refresh)'
                    : 'Allow / Open Device Location Permission')
                }
                aria-label="Open Location Permission"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                  locationState === 'granted'
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                    : locationState === 'denied'
                      ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">
                  {locationBusy
                    ? 'Locating...'
                    : locationState === 'granted'
                      ? 'Location On'
                      : 'Location'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void toggleFullscreenMode()}
                title={isFullscreen ? 'Exit Full Screen' : 'Expand Full Screen'}
                aria-label={isFullscreen ? 'Exit Full Screen' : 'Expand Full Screen'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isFullscreen
                    ? 'border-blue-600 bg-blue-700 text-white'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {isFullscreen ? 'Exit Full' : 'Full Screen'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                title="Download Phone App, Android APK & Share Publicly"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Phone App / APK</span>
              </button>

              <span className="hidden sm:inline-flex">
                <PWAInstallButton compact />
              </span>

              {firebaseUser && isVerified ? (
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'dashboard' })}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors max-w-[130px] truncate"
                >
                  {userProfile?.displayName || firebaseUser.email}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In
                </button>
              )}
            </div>
          </header>

          <main
            className={`flex-1 min-w-0 min-h-0 flex flex-col ${
              isToolRoute ? 'overflow-hidden' : 'overflow-y-auto'
            }`}
          >
            {children}
          </main>
        </div>
      </div>

      <AppDownloadShareModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
      />
    </>
  );
}
