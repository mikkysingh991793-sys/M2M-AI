import { Suspense, useEffect, useState } from 'react';
import { lazyWithRetry } from './lib/lazyWithRetry';
import { Loader2 } from 'lucide-react';
import { AI_TOOLS } from './data/tools';
import { recordRecentTool } from './data/designSystem';
import { AuthProvider } from './context/AuthContext';
import {
  BackgroundPlayerProvider,
  PersistentYouTubeStage,
} from './context/BackgroundPlayerContext';
import {
  PersistentUltronHud,
  UltronProvider,
  useUltron,
} from './context/UltronContext';
import { ThemeProvider } from './context/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthModal } from './components/AuthModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { MobileAppShell } from './components/MobileAppShell';
import { Navbar, type AppRoute } from './components/Navbar';
import { OfflineIndicator } from './components/PWAInstallBanner';
import { SupportChatbotWidget } from './components/SupportChatbotWidget';
import { WorkspaceLayout } from './components/WorkspaceLayout';
import { HomePage } from './pages/HomePage';
import { ToolWorkspacePage } from './pages/ToolWorkspacePage';
const UserDashboardPage = lazyWithRetry(() =>
  import('./pages/UserDashboardPage').then((m) => ({ default: m.UserDashboardPage }))
);
const BillingPage = lazyWithRetry(() =>
  import('./pages/BillingPage').then((m) => ({ default: m.BillingPage }))
);
const AdminDashboardPage = lazyWithRetry(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const GoogleWorkspacePage = lazyWithRetry(() =>
  import('./pages/GoogleWorkspacePage').then((m) => ({ default: m.GoogleWorkspacePage }))
);
const LegalPage = lazyWithRetry(() =>
  import('./pages/LegalPages').then((m) => ({ default: m.LegalPage }))
);
const GamesHubPage = lazyWithRetry(() =>
  import('./pages/GamesHubPage').then((m) => ({ default: m.GamesHubPage }))
);
const M2MStorePage = lazyWithRetry(() =>
  import('./pages/M2MStorePage').then((m) => ({ default: m.M2MStorePage }))
);
const DeveloperConsolePage = lazyWithRetry(() =>
  import('./pages/DeveloperConsolePage').then((m) => ({ default: m.DeveloperConsolePage }))
);
const M2MBrowserPortalPage = lazyWithRetry(() =>
  import('./pages/M2MBrowserPortalPage').then((m) => ({ default: m.M2MBrowserPortalPage }))
);
const OpenCreationStudio = lazyWithRetry(() =>
  import('./components/OpenCreationStudio').then((m) => ({ default: m.OpenCreationStudio }))
);

function RouteLoadingFallback() {
  return (
    <div className="flex-1 min-h-[280px] h-full w-full flex flex-col items-center justify-center gap-3 p-8 text-slate-600 dark:text-[#A4ADC2]">
      <Loader2 className="w-6 h-6 animate-spin text-[#8055F7] dark:text-[#16C7DF]" />
      <p className="text-sm font-medium">Loading M2M AI workspace...</p>
    </div>
  );
}

function M2MRouter() {
  const [route, setRoute] = useState<AppRoute>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const refCode = (params.get('ref') || '').trim();
      if (/^[a-zA-Z0-9_-]{4,128}$/.test(refCode)) {
        window.localStorage.setItem('m2m_referred_by', refCode);
      }
      const checkout = params.get('checkout');
      if (checkout === 'success' || checkout === 'canceled') {
        const plan = params.get('plan');
        const cycle = params.get('cycle');
        return {
          view: 'billing',
          preselectPlan:
            plan === 'enterprise' ? 'enterprise' : plan === 'basic' ? 'basic' : 'pro',
          preselectCycle: cycle === 'annual' ? 'annual' : 'monthly',
        };
      }
      const devCheckout = params.get('dev_checkout');
      if (devCheckout === 'success' || devCheckout === 'canceled') {
        return { view: 'developer' };
      }
      if (params.has('ultron_pair')) {
        return { view: 'tool', toolId: 'ultron' };
      }
      const cleanPath = window.location.pathname.replace(/\/+$/, '');
      if (cleanPath === '/architecture-studio') {
        return { view: 'tool', toolId: 'architecture' };
      }
      if (cleanPath === '/m2m-browser') {
        return { view: 'browser_portal' };
      }
      if (cleanPath === '/open-studio' || cleanPath === '/open-ai-studio') {
        return { view: 'open_studio' };
      }
      if (cleanPath === '/privacy') return { view: 'privacy' };
      if (cleanPath === '/terms') return { view: 'terms' };
      if (cleanPath === '/refund-policy' || cleanPath === '/refund') return { view: 'refund' };
      if (cleanPath === '/cancellation-policy' || cleanPath === '/cancellation') {
        return { view: 'cancellation' };
      }
      if (cleanPath === '/about') return { view: 'about' };
      if (cleanPath === '/contact') return { view: 'contact' };
      if (cleanPath === '/billing' || cleanPath === '/pricing') return { view: 'billing' };

      const requestedView = (params.get('view') || '').trim().toLowerCase();
      if (requestedView === 'open_studio' || requestedView === 'open-studio') return { view: 'open_studio' };
      if (requestedView === 'store') return { view: 'store', initialTab: 'apps' };
      if (requestedView === 'games') return { view: 'games' };
      if (requestedView === 'developer') return { view: 'developer' };
      if (requestedView === 'billing') return { view: 'billing' };
      if (requestedView === 'dashboard') return { view: 'dashboard' };
      if (requestedView === 'privacy') return { view: 'privacy' };
      if (requestedView === 'terms') return { view: 'terms' };
      if (requestedView === 'refund') return { view: 'refund' };
      if (requestedView === 'cancellation') return { view: 'cancellation' };
      if (requestedView === 'about') return { view: 'about' };
      if (requestedView === 'contact') return { view: 'contact' };
      if (requestedView === 'publish') return { view: 'publish' };

      const requestedTool = (params.get('tool') || '').trim();
      if (requestedTool === 'games') {
        return { view: 'games' };
      }
      if (requestedTool && AI_TOOLS.some((t) => t.id === requestedTool)) {
        return { view: 'tool', toolId: requestedTool };
      }
    } catch {
      // Ignore query parsing errors
    }
    return { view: 'home' };
  });

  const [mountedTools, setMountedTools] = useState<string[]>(() =>
    route.view === 'tool' ? [route.toolId] : []
  );
  const [hasVisitedWorkspaceShell, setHasVisitedWorkspaceShell] = useState<boolean>(
    () =>
      route.view === 'tool' ||
      route.view === 'games' ||
      route.view === 'store' ||
      route.view === 'developer' ||
      route.view === 'workspace' ||
      route.view === 'open_studio' ||
      route.view === 'dashboard' ||
      route.view === 'billing' ||
      route.view === 'admin'
  );
  const [hasVisitedGoogleWorkspace, setHasVisitedGoogleWorkspace] = useState<boolean>(
    () => route.view === 'workspace'
  );
  const [convRequests, setConvRequests] = useState<
    Record<string, { convId: string; nonce: number }>
  >({});
  const [authModal, setAuthModal] = useState<{ open: boolean; mode: 'login' | 'signup' }>({
    open: false,
    mode: 'login',
  });
  const [commandOpen, setCommandOpen] = useState(false);
  const [surfaceMode, setSurfaceMode] = useState<'app' | 'website'>(() => {
    try {
      const saved = window.localStorage.getItem('m2m_surface_mode');
      if (saved === 'app' || saved === 'website') return saved;
      const isStandalone =
        window.matchMedia?.('(display-mode: standalone)').matches ||
        (window.navigator as { standalone?: boolean }).standalone === true;
      return isStandalone || window.innerWidth < 768 ? 'app' : 'website';
    } catch {
      return 'website';
    }
  });

  const handleSwitchSurfaceMode = (mode: 'app' | 'website') => {
    setSurfaceMode(mode);
    try {
      window.localStorage.setItem('m2m_surface_mode', mode);
    } catch {
      // Ignore storage errors
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onResize = () => {
      try {
        const saved = window.localStorage.getItem('m2m_surface_mode');
        if (saved === 'app' || saved === 'website') return;
        const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches;
        setSurfaceMode(isStandalone || window.innerWidth < 768 ? 'app' : 'website');
      } catch {
        // Ignore resize errors
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  const isWorkspaceRoute =
    route.view === 'tool' ||
    route.view === 'games' ||
    route.view === 'store' ||
    route.view === 'developer' ||
    route.view === 'workspace' ||
    route.view === 'open_studio' ||
    route.view === 'dashboard' ||
    route.view === 'billing' ||
    route.view === 'admin';

  useEffect(() => {
    if (isWorkspaceRoute && !hasVisitedWorkspaceShell) {
      setHasVisitedWorkspaceShell(true);
    }
    if (route.view === 'workspace' && !hasVisitedGoogleWorkspace) {
      setHasVisitedGoogleWorkspace(true);
    }
    if (route.view === 'tool') {
      setMountedTools((prev) => (prev.includes(route.toolId) ? prev : [...prev, route.toolId]));
    }
  }, [route, isWorkspaceRoute, hasVisitedWorkspaceShell, hasVisitedGoogleWorkspace]);

  const { registerHandlers, notifyRouteChange } = useUltron();

  const handleNavigate = (nextRoute: AppRoute, conversationId?: string) => {
    if (nextRoute.view === 'tool') {
      recordRecentTool(nextRoute.toolId);
      setMountedTools((prev) =>
        prev.includes(nextRoute.toolId) ? prev : [...prev, nextRoute.toolId]
      );
      if (conversationId) {
        setConvRequests((prev) => ({
          ...prev,
          [nextRoute.toolId]: { convId: conversationId, nonce: Date.now() },
        }));
      }
    }
    setRoute(nextRoute);
    notifyRouteChange(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAuth = (mode: 'login' | 'signup') => {
    setAuthModal({ open: true, mode });
  };

  useEffect(() => {
    registerHandlers({
      onNavigate: (nextRoute) => handleNavigate(nextRoute),
      onOpenAuth: (mode) => openAuth(mode),
    });
  });

  const getWorkspaceTitle = (): string => {
    if (route.view === 'tool') {
      return AI_TOOLS.find((t) => t.id === route.toolId)?.name || 'AI Workspace';
    }
    if (route.view === 'games') return 'M2M Games Hub';
    if (route.view === 'store') {
      return route.initialTab === 'games' ? 'M2M Games Store' : 'M2M App Store';
    }
    if (route.view === 'developer') return 'Developer Console';
    if (route.view === 'workspace') return 'Google Workspace';
    if (route.view === 'open_studio') return 'Open Creation Studio';
    if (route.view === 'dashboard') return 'User Dashboard';
    if (route.view === 'billing') return 'Plans & Billing';
    if (route.view === 'admin') return 'Admin Console';
    return 'Workspace';
  };

  return (
    <>
      {hasVisitedWorkspaceShell && (
        <div
          className={
            isWorkspaceRoute
              ? 'flex-1 h-[100dvh] w-full flex flex-col overflow-hidden'
              : 'fixed -left-[9999px] top-0 w-[1280px] h-[720px] opacity-0 pointer-events-none overflow-hidden'
          }
        >
          <WorkspaceLayout
            currentRoute={route}
            pageTitle={getWorkspaceTitle()}
            surfaceMode={surfaceMode}
            onSwitchSurfaceMode={handleSwitchSurfaceMode}
            onNavigate={(r) => handleNavigate(r)}
            onOpenAuth={openAuth}
            onOpenSearch={() => setCommandOpen(true)}
          >
            {/* Keep ALL visited AI tools alive off-screen so AI jobs, WebAudio, TTS, downloads & media stay active */}
            <Suspense fallback={<RouteLoadingFallback />}>
              {mountedTools.map((tid) => {
                const isCurrentTool = route.view === 'tool' && route.toolId === tid;
                const req = convRequests[tid] || null;
                const inactiveClass =
                  'fixed -left-[9999px] top-0 w-[1280px] h-[720px] opacity-0 pointer-events-none overflow-hidden';
                return (
                  <div
                    key={tid}
                    aria-hidden={!isCurrentTool}
                    className={isCurrentTool ? 'flex-1 min-h-0 h-full w-full flex flex-col overflow-hidden' : inactiveClass}
                  >
                    <ToolWorkspacePage
                      toolId={tid}
                      isActive={isCurrentTool}
                      initialConversationId={req?.convId}
                      conversationRequest={req}
                      onNavigate={(r) => handleNavigate(r)}
                      onOpenAuth={openAuth}
                    />
                  </div>
                );
              })}

              {hasVisitedGoogleWorkspace && (
                <div className={route.view === 'workspace' ? 'block' : 'hidden'}>
                  <GoogleWorkspacePage />
                </div>
              )}

              {route.view === 'games' && <GamesHubPage onOpenAuth={openAuth} />}
              {route.view === 'store' && (
                <M2MStorePage
                  initialTab={route.initialTab === 'games' ? 'game' : 'app'}
                  onNavigate={(r) => handleNavigate(r)}
                  onOpenAuth={openAuth}
                />
              )}
              {route.view === 'developer' && (
                <DeveloperConsolePage
                  onNavigate={(r) => handleNavigate(r)}
                  onOpenAuth={openAuth}
                />
              )}
              {route.view === 'dashboard' && (
                <UserDashboardPage onNavigate={handleNavigate} onOpenAuth={openAuth} />
              )}
              {route.view === 'billing' && (
                <BillingPage
                  onNavigate={(r) => handleNavigate(r)}
                  onOpenAuth={openAuth}
                  preselectPlan={route.preselectPlan}
                  preselectCycle={route.preselectCycle}
                />
              )}
              {route.view === 'admin' && <AdminDashboardPage />}
              {route.view === 'open_studio' && (
                <OpenCreationStudio
                  onNavigate={(r) => handleNavigate(r)}
                  onOpenAuth={openAuth}
                />
              )}
            </Suspense>
          </WorkspaceLayout>
        </div>
      )}

      {!isWorkspaceRoute && route.view === 'home' && surfaceMode === 'app' && (
        <MobileAppShell
          onNavigate={(r) => handleNavigate(r)}
          onOpenAuth={openAuth}
          onOpenSearch={() => setCommandOpen(true)}
          onSwitchToWebsite={() => handleSwitchSurfaceMode('website')}
        />
      )}

      {!isWorkspaceRoute && (route.view !== 'home' || surfaceMode === 'website') && (
        <div className="min-h-screen flex flex-col">
          <Navbar
            onNavigate={(r) => handleNavigate(r)}
            onOpenAuth={openAuth}
            onOpenSearch={() => setCommandOpen(true)}
            onOpenApp={() => {
              handleSwitchSurfaceMode('app');
              handleNavigate({ view: 'home' });
            }}
          />
          <main className="flex-1">
            {route.view === 'home' && (
              <HomePage onNavigate={(r) => handleNavigate(r)} onOpenAuth={openAuth} />
            )}
            {route.view === 'browser_portal' && (
              <Suspense fallback={<RouteLoadingFallback />}>
                <M2MBrowserPortalPage
                  onNavigate={(r) => handleNavigate(r)}
                  onOpenAuth={openAuth}
                />
              </Suspense>
            )}
            {(route.view === 'privacy' ||
              route.view === 'terms' ||
              route.view === 'refund' ||
              route.view === 'cancellation' ||
              route.view === 'about' ||
              route.view === 'contact' ||
              route.view === 'publish') && (
              <Suspense fallback={<RouteLoadingFallback />}>
                <LegalPage page={route.view} onNavigate={(r) => handleNavigate(r)} />
              </Suspense>
            )}
          </main>
        </div>
      )}

      {/* Persistent YouTube Background Player — never unmounts or pauses when switching AI tools */}
      <PersistentYouTubeStage
        isOnVideoTool={route.view === 'tool' && route.toolId === 'video'}
        onOpenVideoTool={() => handleNavigate({ view: 'tool', toolId: 'video' })}
      />

      {/* Persistent ULTRON Background Voice & Cross-Device HUD */}
      <PersistentUltronHud
        isOnUltronTool={route.view === 'tool' && route.toolId === 'ultron'}
        onOpenUltronTool={() => handleNavigate({ view: 'tool', toolId: 'ultron' })}
      />

      {/* Context-Aware Gemini Support & Multi-Step Booking Chatbot */}
      <SupportChatbotWidget
        currentRoute={route}
        surfaceMode={surfaceMode}
        onNavigate={(r) => handleNavigate(r)}
      />

      <OfflineIndicator />

      <AuthModal
        isOpen={authModal.open}
        initialMode={authModal.mode}
        onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
      />

      <CommandPaletteModal
        isOpen={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={(r) => handleNavigate(r)}
      />
    </>
  );
}

export default function App() {
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <ErrorBoundary>
      {gmpQuotaExceeded && (
        <div
          role="alert"
          className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm flex items-center justify-center gap-3"
        >
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setGmpQuotaExceeded(false)}
            className="px-2 py-0.5 rounded border border-amber-300 text-amber-900 hover:bg-amber-100 text-[11px] font-medium shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
      <ThemeProvider>
        <AuthProvider>
          <BackgroundPlayerProvider>
            <UltronProvider>
              <M2MRouter />
            </UltronProvider>
          </BackgroundPlayerProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

