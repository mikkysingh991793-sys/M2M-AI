import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Code2,
  CreditCard,
  Gamepad2,
  Globe,
  Home,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MapPin,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Sun,
  User,
  X,
} from 'lucide-react';
import { AI_TOOLS, type AiToolDefinition } from '../data/tools';
import {
  ECOSYSTEM_CATEGORIES,
  PRODUCT_THEMES,
  getFavoriteToolIds,
  getProductTheme,
  toggleFavoriteToolId,
  type EcosystemCategoryId,
} from '../data/designSystem';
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
  surfaceMode?: 'app' | 'website';
  onSwitchSurfaceMode?: (mode: 'app' | 'website') => void;
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onOpenSearch?: () => void;
  children: React.ReactNode;
}

export function WorkspaceLayout({
  currentRoute,
  pageTitle,
  surfaceMode = 'website',
  onSwitchSurfaceMode,
  onNavigate,
  onOpenAuth,
  onOpenSearch,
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
  const [categoryFilter, setCategoryFilter] = useState<'all' | EcosystemCategoryId>('all');
  const [favoriteIds, setFavoriteIds] = useState<AiToolDefinition['id'][]>(() =>
    getFavoriteToolIds()
  );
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
        // Keep user fullscreen layout state intact if browser ESC exited native fullscreen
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

  const handleToggleFavorite = (
    e: React.MouseEvent,
    toolId: AiToolDefinition['id']
  ) => {
    e.stopPropagation();
    setFavoriteIds(toggleFavoriteToolId(toolId));
  };

  const groupedTools = useMemo(() => {
    const q = toolFilter.trim().toLowerCase();
    return ECOSYSTEM_CATEGORIES.filter(
      (cat) => categoryFilter === 'all' || cat.id === categoryFilter
    )
      .map((cat) => {
        const tools = cat.toolIds
          .map((id) => AI_TOOLS.find((t) => t.id === id))
          .filter((t): t is AiToolDefinition => Boolean(t))
          .filter((t) => {
            if (!q) return true;
            return (
              t.name.toLowerCase().includes(q) ||
              t.shortName.toLowerCase().includes(q) ||
              t.categoryLabel.toLowerCase().includes(q)
            );
          });
        return { category: cat, tools };
      })
      .filter((group) => group.tools.length > 0);
  }, [toolFilter, categoryFilter]);

  const favoriteTools = useMemo(
    () =>
      favoriteIds
        .map((id) => AI_TOOLS.find((t) => t.id === id))
        .filter((t): t is AiToolDefinition => Boolean(t)),
    [favoriteIds]
  );

  const activeToolId = currentRoute.view === 'tool' ? currentRoute.toolId : null;
  const activeToolTheme =
    activeToolId && activeToolId in PRODUCT_THEMES
      ? getProductTheme(activeToolId as AiToolDefinition['id'])
      : null;

  const quotaPct = userProfile
    ? Math.min(100, Math.round((userProfile.requestsToday / Math.max(1, userProfile.dailyLimit)) * 100))
    : 0;

  const renderToolRow = (tool: AiToolDefinition) => {
    const active = activeToolId === tool.id;
    const pTheme = getProductTheme(tool.id);
    const isFav = favoriteIds.includes(tool.id);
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
      <div
        key={tool.id}
        className={`group flex items-center gap-1 rounded-xl transition-colors ${
          active
            ? 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20 border border-[#8055F7]/30'
            : 'hover:bg-[#E8ECF5]/70 dark:hover:bg-[#202B42]/70 border border-transparent'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            setSidebarOpen(false);
            onNavigate({ view: 'tool', toolId: tool.id });
          }}
          className={`flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium text-left ${
            active
              ? 'text-[#6A3EE8] dark:text-white font-semibold'
              : 'text-[#525E7A] dark:text-[#A4ADC2] group-hover:text-[#101629] dark:group-hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-6 h-6 rounded-lg ${pTheme.iconBgClass} ${pTheme.iconTextClass} flex items-center justify-center shrink-0`}
            >
              <ToolIcon toolId={tool.id} className="w-3.5 h-3.5" />
            </span>
            <span className="truncate">{tool.shortName}</span>
          </span>
          {statusLabel ? (
            <span className="text-[10px] font-semibold text-[#8055F7] dark:text-[#16C7DF] shrink-0">
              {statusLabel}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={(e) => handleToggleFavorite(e, tool.id)}
          aria-label={isFav ? `Remove ${tool.shortName} from favorites` : `Pin ${tool.shortName} to favorites`}
          className={`p-1.5 mr-1 rounded-lg transition-opacity shrink-0 ${
            isFav
              ? 'text-amber-500 opacity-100'
              : 'text-[#525E7A] dark:text-[#A4ADC2] opacity-0 group-hover:opacity-100 hover:text-amber-500'
          }`}
        >
          <Star className={`w-3 h-3 ${isFav ? 'fill-amber-500' : ''}`} />
        </button>
      </div>
    );
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-white dark:bg-[#172038] border-r border-[#101629]/10 dark:border-white/10">
      <div className="h-14 px-4 flex items-center justify-between border-b border-[#101629]/10 dark:border-white/10">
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
          className="lg:hidden p-1.5 rounded-lg text-[#525E7A] dark:text-[#A4ADC2] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Search + Category Pills */}
      <div className="p-3 border-b border-[#101629]/10 dark:border-white/10 space-y-2.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#525E7A] dark:text-[#A4ADC2] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={toolFilter}
            onChange={(e) => setToolFilter(e.target.value)}
            placeholder="Filter 18 tools..."
            aria-label="Filter AI tools"
            className="w-full pl-8 pr-7 py-1.5 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
          />
          {toolFilter && (
            <button
              type="button"
              onClick={() => setToolFilter('')}
              aria-label="Clear tool filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#525E7A] dark:text-[#A4ADC2]"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/8 dark:border-white/8">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'intelligence', label: 'AI' },
              { id: 'media', label: 'Media' },
              { id: 'design', label: 'Design' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              className={`py-1 text-[10px] font-semibold rounded-md transition-colors ${
                categoryFilter === tab.id
                  ? 'm2m-gradient-primary text-white'
                  : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        <div>
          <p className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#525E7A] dark:text-[#A4ADC2]">
            Platform
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onNavigate({ view: 'home' });
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white hover:bg-[#E8ECF5]/70 dark:hover:bg-[#202B42]/70 transition-colors"
            >
              <Home className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {surfaceMode === 'app' ? 'App Home (All 18 Apps)' : 'Home Ecosystem'}
              </span>
            </button>
            {onSwitchSurfaceMode && (
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  const next = surfaceMode === 'app' ? 'website' : 'app';
                  onSwitchSurfaceMode(next);
                  onNavigate({ view: 'home' });
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#8055F7] dark:text-[#16C7DF] hover:bg-[#8055F7]/10 dark:hover:bg-[#16C7DF]/10 transition-colors"
              >
                <Globe className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {surfaceMode === 'app' ? 'Switch to Website View' : 'Switch to Mobile App View'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onNavigate({ view: 'store', initialTab: 'apps' });
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                currentRoute.view === 'store'
                  ? 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20 text-[#6A3EE8] dark:text-white font-semibold'
                  : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white hover:bg-[#E8ECF5]/70 dark:hover:bg-[#202B42]/70'
              }`}
            >
              <Store className="w-4 h-4 shrink-0 text-[#8055F7] dark:text-[#16C7DF]" />
              <span className="truncate">M2M App &amp; Games Store</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onNavigate({ view: 'games' });
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                currentRoute.view === 'games'
                  ? 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20 text-[#6A3EE8] dark:text-white font-semibold'
                  : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white hover:bg-[#E8ECF5]/70 dark:hover:bg-[#202B42]/70'
              }`}
            >
              <Gamepad2 className="w-4 h-4 shrink-0 text-[#16C7DF]" />
              <span className="truncate">M2M Games Hub</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onNavigate({ view: 'developer' });
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                currentRoute.view === 'developer'
                  ? 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20 text-[#6A3EE8] dark:text-white font-semibold'
                  : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white hover:bg-[#E8ECF5]/70 dark:hover:bg-[#202B42]/70'
              }`}
            >
              <Code2 className="w-4 h-4 shrink-0 text-emerald-500" />
              <span className="truncate">Developer Console</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onNavigate({ view: 'dashboard' });
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                currentRoute.view === 'dashboard'
                  ? 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20 text-[#6A3EE8] dark:text-white font-semibold'
                  : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white hover:bg-[#E8ECF5]/70 dark:hover:bg-[#202B42]/70'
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
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                currentRoute.view === 'workspace'
                  ? 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20 text-[#6A3EE8] dark:text-white font-semibold'
                  : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white hover:bg-[#E8ECF5]/70 dark:hover:bg-[#202B42]/70'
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
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                currentRoute.view === 'billing'
                  ? 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20 text-[#6A3EE8] dark:text-white font-semibold'
                  : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white hover:bg-[#E8ECF5]/70 dark:hover:bg-[#202B42]/70'
              }`}
            >
              <CreditCard className="w-4 h-4 shrink-0" />
              <span className="truncate">Plans &amp; Billing</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                setShareModalOpen(true);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#0B8294] dark:text-[#16C7DF] hover:bg-[#16C7DF]/10 transition-colors"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span className="truncate">Phone App, APK &amp; Share</span>
            </button>
            <div className="md:hidden pt-1 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={locationBusy}
                onClick={() => void handleOpenLocationPermission()}
                className="flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl border border-[#101629]/10 dark:border-white/10 text-[11px] font-medium text-[#525E7A] dark:text-[#A4ADC2]"
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {locationState === 'granted' ? 'Location On' : 'Location'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreenMode()}
                className="flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl border border-[#101629]/10 dark:border-white/10 text-[11px] font-medium text-[#525E7A] dark:text-[#A4ADC2]"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">{isFullscreen ? 'Exit Full' : 'Full Screen'}</span>
              </button>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  onNavigate({ view: 'admin' });
                }}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                  currentRoute.view === 'admin'
                    ? 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20 text-[#6A3EE8] dark:text-white font-semibold'
                    : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white hover:bg-[#E8ECF5]/70 dark:hover:bg-[#202B42]/70'
                }`}
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span className="truncate">Admin Console</span>
              </button>
            )}
          </div>
        </div>

        {/* Pinned Favorites when unfiltered */}
        {!toolFilter && categoryFilter === 'all' && favoriteTools.length > 0 && (
          <div>
            <p className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Pinned Favorites
            </p>
            <div className="space-y-0.5">{favoriteTools.map(renderToolRow)}</div>
          </div>
        )}

        {/* Categorized Ecosystem Tools */}
        {groupedTools.map(({ category, tools }) => (
          <div key={category.id}>
            <p className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#525E7A] dark:text-[#A4ADC2]">
              {category.name}
            </p>
            <div className="space-y-0.5">{tools.map(renderToolRow)}</div>
          </div>
        ))}
      </div>

      {/* Quota + Account Footer */}
      <div className="p-3 border-t border-[#101629]/10 dark:border-white/10 space-y-3">
        {userProfile && (
          <div className="p-2.5 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/10 dark:border-white/10">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#101629] dark:text-white">
              <span className="capitalize">{userProfile.plan} Plan</span>
              <span className="font-mono tabular-nums text-[#525E7A] dark:text-[#A4ADC2]">
                {userProfile.requestsToday}/{userProfile.dailyLimit}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#E8ECF5] dark:bg-[#202B42] overflow-hidden">
              <div
                className="h-full m2m-gradient-primary transition-all"
                style={{ width: `${quotaPct}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] hover:text-[#101629] dark:hover:text-white transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>

          {firebaseUser && isVerified ? (
            <button
              type="button"
              onClick={() => signOut()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2] hover:text-red-600 dark:hover:text-red-400 hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-3 py-1.5 rounded-lg m2m-gradient-primary text-white text-xs font-semibold hover:opacity-95 transition-opacity"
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
      <div className="h-[100dvh] w-full overflow-hidden flex bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white">
        {/* Desktop Sidebar (collapses when Full Screen active) */}
        {!isFullscreen && (
          <aside className="hidden lg:block w-[264px] shrink-0 h-full">
            {sidebarContent}
          </aside>
        )}

        {/* Mobile & Fullscreen Drawer Sidebar */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-[#101629]/60 backdrop-blur-xs"
              onClick={() => setSidebarOpen(false)}
            />
            <aside className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* Main Content Shell */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          {/* Workspace Top Breadcrumb Header */}
          <header
            className={`relative shrink-0 z-30 pt-safe ${
              isFullscreen ? 'h-11 px-2.5 sm:px-4' : 'h-13 px-2.5 sm:px-5'
            } border-b border-[#101629]/10 dark:border-white/10 bg-white/92 dark:bg-[#101629]/92 backdrop-blur-xl flex items-center justify-between gap-2 sm:gap-3`}
          >
            {activeToolTheme && (
              <div className={`absolute inset-x-0 top-0 h-0.5 ${activeToolTheme.accentBarClass}`} />
            )}

            <div className="flex items-center gap-1 sm:gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => onNavigate({ view: 'home' })}
                aria-label="Back to App Home"
                className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#101629] dark:text-white hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open workspace navigation"
                className={`${
                  isFullscreen ? '' : 'lg:hidden '
                }min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] shrink-0`}
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-1.5 text-sm min-w-0">
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'home' })}
                  className="hidden sm:inline text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white whitespace-nowrap shrink-0 font-medium"
                >
                  M2M AI
                </button>
                <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-[#525E7A] dark:text-[#A4ADC2] shrink-0" />
                <span className="font-semibold text-[#101629] dark:text-white truncate">
                  {pageTitle}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {onOpenSearch && (
                <button
                  type="button"
                  onClick={onOpenSearch}
                  title="Quick Switch Workspace (Ctrl / Cmd + K)"
                  aria-label="Quick Switch Workspace"
                  className="min-w-[40px] min-h-[40px] md:min-w-0 md:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl md:rounded-lg border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-[#525E7A] dark:text-[#E8ECF5] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <Search className="w-4 h-4 md:w-3.5 md:h-3.5 shrink-0 text-[#8055F7] dark:text-[#16C7DF]" />
                  <span className="hidden xl:inline">Switch Tool</span>
                </button>
              )}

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
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                  locationState === 'granted'
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                    : locationState === 'denied'
                      ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                      : 'border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-[#525E7A] dark:text-[#E8ECF5] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>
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
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isFullscreen
                    ? 'border-[#8055F7] m2m-gradient-primary text-white'
                    : 'border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-[#525E7A] dark:text-[#E8ECF5] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
                <span>{isFullscreen ? 'Exit Full' : 'Full Screen'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                title="Download Phone App, Android APK & Share Publicly"
                className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#16C7DF]/35 bg-[#16C7DF]/10 text-[#0B8294] dark:text-[#7CE8F7] hover:bg-[#16C7DF]/18 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Phone App / APK</span>
              </button>

              <span className="hidden lg:inline-flex">
                <PWAInstallButton compact />
              </span>

              {firebaseUser && isVerified ? (
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'dashboard' })}
                  className="min-h-[40px] md:min-h-0 px-2.5 py-1.5 text-xs font-medium rounded-xl md:rounded-lg border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] transition-colors max-w-[100px] sm:max-w-[130px] truncate"
                >
                  {userProfile?.displayName?.split(' ')[0] || firebaseUser.email}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="min-h-[40px] md:min-h-0 px-3 py-1.5 text-xs font-semibold rounded-xl md:rounded-lg m2m-gradient-primary text-white hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
                >
                  Sign In
                </button>
              )}
            </div>
          </header>

          <main
            className={`flex-1 min-w-0 min-h-0 flex flex-col ${
              isToolRoute ? 'overflow-hidden' : 'overflow-y-auto pb-20 lg:pb-0'
            }`}
          >
            {children}
          </main>

          {/* Compact Mobile Bottom Navigation on Workspace Dashboard / Billing / Google / Admin Routes */}
          {!isFullscreen && !isToolRoute && (
            <nav
              aria-label="Mobile workspace navigation"
              className="lg:hidden fixed bottom-0 inset-x-0 z-30 pb-safe border-t border-[#101629]/10 dark:border-white/10 bg-white/95 dark:bg-[#101629]/95 backdrop-blur-xl"
            >
              <div className="max-w-lg mx-auto h-15 grid grid-cols-5 items-center px-1">
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'home' })}
                  className="min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-[#525E7A] dark:text-[#A4ADC2]"
                >
                  <LayoutGrid className="w-5 h-5" />
                  <span>Apps</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  className="min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-[#525E7A] dark:text-[#A4ADC2]"
                >
                  <Search className="w-5 h-5" />
                  <span>18 Tools</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'tool', toolId: 'chat' })}
                  className="min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-semibold text-[#8055F7] dark:text-[#16C7DF]"
                >
                  <Sparkles className="w-5 h-5" />
                  <span>AI Chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'workspace' })}
                  className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${
                    currentRoute.view === 'workspace'
                      ? 'text-[#8055F7] dark:text-[#16C7DF] font-semibold'
                      : 'text-[#525E7A] dark:text-[#A4ADC2]'
                  }`}
                >
                  <Layers className="w-5 h-5" />
                  <span>Google</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'dashboard' })}
                  className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${
                    currentRoute.view === 'dashboard'
                      ? 'text-[#8055F7] dark:text-[#16C7DF] font-semibold'
                      : 'text-[#525E7A] dark:text-[#A4ADC2]'
                  }`}
                >
                  <User className="w-5 h-5" />
                  <span>Profile</span>
                </button>
              </div>
            </nav>
          )}
        </div>
      </div>

      <AppDownloadShareModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
      />
    </>
  );
}
