import { useEffect, useState } from 'react';
import { AI_TOOLS } from './data/tools';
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
import { Navbar, type AppRoute } from './components/Navbar';
import { OfflineIndicator } from './components/PWAInstallBanner';
import { WorkspaceLayout } from './components/WorkspaceLayout';
import { HomePage } from './pages/HomePage';
import { ToolWorkspacePage } from './pages/ToolWorkspacePage';
import { UserDashboardPage } from './pages/UserDashboardPage';
import { BillingPage } from './pages/BillingPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { GoogleWorkspacePage } from './pages/GoogleWorkspacePage';
import { LegalPage } from './pages/LegalPages';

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
      if (params.has('ultron_pair')) {
        return { view: 'tool', toolId: 'ultron' };
      }
      const requestedTool = (params.get('tool') || '').trim();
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
      route.view === 'workspace' ||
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

  const isWorkspaceRoute =
    route.view === 'tool' ||
    route.view === 'workspace' ||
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
    if (route.view === 'workspace') return 'Google Workspace';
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
            onNavigate={(r) => handleNavigate(r)}
            onOpenAuth={openAuth}
          >
            {/* Keep ALL visited AI tools alive off-screen so AI jobs, WebAudio, TTS, downloads & media stay active */}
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
          </WorkspaceLayout>
        </div>
      )}

      {!isWorkspaceRoute && (
        <div className="min-h-screen flex flex-col">
          <Navbar onNavigate={(r) => handleNavigate(r)} onOpenAuth={openAuth} />
          <main className="flex-1">
            {route.view === 'home' && (
              <HomePage onNavigate={(r) => handleNavigate(r)} onOpenAuth={openAuth} />
            )}
            {(route.view === 'privacy' ||
              route.view === 'terms' ||
              route.view === 'publish') && (
              <LegalPage page={route.view} onNavigate={(r) => handleNavigate(r)} />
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

      <OfflineIndicator />

      <AuthModal
        isOpen={authModal.open}
        initialMode={authModal.mode}
        onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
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
