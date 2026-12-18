import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Clock,
  Code2,
  CreditCard,
  Gamepad2,
  Globe,
  Layers,
  LayoutGrid,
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
  getFavoriteToolIds,
  getProductTheme,
  getRecentToolIds,
  recordRecentTool,
  toggleFavoriteToolId,
  type EcosystemCategoryId,
} from '../data/designSystem';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { BrandMark, ToolIcon } from './BrandMark';
import type { AppRoute } from './Navbar';
import { AppDownloadShareModal } from './AppDownloadShareModal';
import { PWAInstallButton } from './PWAInstallBanner';

interface MobileAppShellProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onOpenSearch: () => void;
  onSwitchToWebsite: () => void;
}

export function MobileAppShell({
  onNavigate,
  onOpenAuth,
  onOpenSearch,
  onSwitchToWebsite,
}: MobileAppShellProps) {
  const { firebaseUser, userProfile, isVerified, isAdmin } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | EcosystemCategoryId>('all');
  const [favoriteIds, setFavoriteIds] = useState<AiToolDefinition['id'][]>(() =>
    getFavoriteToolIds()
  );
  const [recentIds] = useState<AiToolDefinition['id'][]>(() => getRecentToolIds());
  const [shareOpen, setShareOpen] = useState(false);

  const openTool = (toolId: AiToolDefinition['id']) => {
    recordRecentTool(toolId);
    onNavigate({ view: 'tool', toolId });
  };

  const handleToggleFav = (e: React.MouseEvent, toolId: AiToolDefinition['id']) => {
    e.stopPropagation();
    setFavoriteIds(toggleFavoriteToolId(toolId));
  };

  const recentTools = useMemo(
    () =>
      recentIds
        .map((id) => AI_TOOLS.find((t) => t.id === id))
        .filter((t): t is AiToolDefinition => Boolean(t)),
    [recentIds]
  );

  const favoriteTools = useMemo(
    () =>
      favoriteIds
        .map((id) => AI_TOOLS.find((t) => t.id === id))
        .filter((t): t is AiToolDefinition => Boolean(t)),
    [favoriteIds]
  );

  const quickHighlightTools = useMemo(
    () =>
      (recentTools.length > 0 ? recentTools : favoriteTools).slice(0, 6),
    [recentTools, favoriteTools]
  );

  const visibleGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ECOSYSTEM_CATEGORIES.filter(
      (cat) => selectedCategory === 'all' || cat.id === selectedCategory
    )
      .map((cat) => {
        const tools = cat.toolIds
          .map((id) => AI_TOOLS.find((t) => t.id === id))
          .filter((t): t is AiToolDefinition => Boolean(t))
          .filter((tool) => {
            if (!q) return true;
            return (
              tool.name.toLowerCase().includes(q) ||
              tool.shortName.toLowerCase().includes(q) ||
              tool.description.toLowerCase().includes(q) ||
              tool.categoryLabel.toLowerCase().includes(q) ||
              cat.name.toLowerCase().includes(q)
            );
          });
        return { category: cat, tools };
      })
      .filter((group) => group.tools.length > 0);
  }, [searchQuery, selectedCategory]);

  const totalMatches = useMemo(
    () => visibleGroups.reduce((acc, g) => acc + g.tools.length, 0),
    [visibleGroups]
  );

  const quotaUsed = userProfile?.requestsToday ?? 0;
  const quotaMax = userProfile?.dailyLimit ?? 25;

  return (
    <>
      <div className="min-h-[100dvh] w-full flex flex-col bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white">
        {/* Compact Native-Style App Top Bar (52px) */}
        <header className="sticky top-0 z-30 h-13 px-3.5 sm:px-6 pt-safe border-b border-[#101629]/10 dark:border-white/10 bg-white/92 dark:bg-[#101629]/92 backdrop-blur-xl flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center">
            <BrandMark />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onSwitchToWebsite}
              title="Open Public Website View"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#172038] text-xs font-semibold text-[#525E7A] dark:text-[#E8ECF5] hover:text-[#101629] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-[#16C7DF]" />
              <span>Website</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-[#525E7A] dark:text-[#A4ADC2] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {firebaseUser && isVerified ? (
              <button
                type="button"
                onClick={() => onNavigate({ view: 'dashboard' })}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-xs font-semibold max-w-[110px]"
              >
                <span className="w-5 h-5 rounded-full m2m-gradient-primary text-white text-[10px] font-bold flex items-center justify-center uppercase shrink-0">
                  {(userProfile?.displayName || firebaseUser.email || 'U').slice(0, 1)}
                </span>
                <span className="truncate hidden sm:inline">
                  {userProfile?.displayName || 'Account'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl m2m-gradient-primary text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Mobile App Home Launcher */}
        <main className="flex-1 w-full max-w-5xl mx-auto px-3.5 sm:px-6 pt-4 pb-24 space-y-5">
          {/* App Welcome & Account Quota Strip */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#101629] dark:text-white truncate">
                {firebaseUser && isVerified && userProfile?.displayName
                  ? `Hi, ${userProfile.displayName.split(' ')[0]}`
                  : 'M2M AI App'}
              </h1>
              <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] truncate">
                {AI_TOOLS.length} separate workspaces · Tap any app to launch
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {userProfile ? (
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'billing' })}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] text-right"
                >
                  <p className="text-[11px] font-semibold capitalize text-[#8055F7] dark:text-[#16C7DF]">
                    {userProfile.plan} Plan
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-[#525E7A] dark:text-[#A4ADC2]">
                    {quotaUsed}/{quotaMax}
                  </p>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#16C7DF]/35 bg-[#16C7DF]/10 text-[#0B8294] dark:text-[#7CE8F7] text-xs font-semibold whitespace-nowrap"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Install App</span>
                </button>
              )}
            </div>
          </div>

          {/* Search Input (44px+ Touch Target) */}
          <div className="relative">
            <Search className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search AI Chat, Browser, ULTRON, Studio, Fashion..."
              aria-label="Search tools in mobile app"
              className="w-full min-h-[46px] pl-10 pr-10 py-2.5 text-sm rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-[#101629] dark:text-white placeholder:text-[#525E7A]/70 dark:placeholder:text-[#A4ADC2]/70 shadow-xs focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear app search"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-[#525E7A] dark:text-[#A4ADC2]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Continue / Quick Launch Horizontal Strip */}
          {!searchQuery && quickHighlightTools.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                <span className="font-semibold inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#8055F7] dark:text-[#16C7DF]" />
                  <span>{recentTools.length > 0 ? 'Quick Resume' : 'Pinned Apps'}</span>
                </span>
                <span className="font-mono tabular-nums text-[11px]">
                  {quickHighlightTools.length}
                </span>
              </div>
              <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1">
                {quickHighlightTools.map((tool) => {
                  const pTheme = getProductTheme(tool.id);
                  return (
                    <button
                      key={`quick-${tool.id}`}
                      type="button"
                      onClick={() => openTool(tool.id)}
                      className="min-h-[56px] px-3 py-2 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] flex items-center gap-2.5 shrink-0 active:scale-[0.98] transition-transform"
                    >
                      <span
                        className={`w-8 h-8 rounded-xl ${pTheme.iconBgClass} ${pTheme.iconTextClass} flex items-center justify-center shrink-0`}
                      >
                        <ToolIcon toolId={tool.id} className="w-4 h-4" />
                      </span>
                      <span className="text-xs font-semibold whitespace-nowrap">
                        {tool.shortName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Category Filter Segmented Control */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-[#E8ECF5]/90 dark:bg-[#172038] border border-[#101629]/10 dark:border-white/10">
            {(
              [
                { id: 'all', label: 'All (18)' },
                { id: 'intelligence', label: 'AI' },
                { id: 'media', label: 'Media' },
                { id: 'design', label: 'Design' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedCategory(tab.id)}
                className={`min-h-[40px] py-2 px-1 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap ${
                  selectedCategory === tab.id
                    ? 'm2m-gradient-primary text-white shadow-xs'
                    : 'text-[#525E7A] dark:text-[#A4ADC2]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Dedicated App Tools Launcher Grid */}
          {totalMatches === 0 ? (
            <div className="p-8 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] text-center space-y-3">
              <p className="text-sm text-[#525E7A] dark:text-[#A4ADC2]">
                No tools matched "{searchQuery}".
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                }}
                className="min-h-[44px] px-5 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-semibold"
              >
                Show All 18 Tools
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {visibleGroups.map(({ category, tools }) => (
                <section key={category.id} className="space-y-2.5">
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="text-sm font-bold text-[#101629] dark:text-white">
                      {category.name}
                    </h2>
                    <span className="text-xs font-mono tabular-nums text-[#525E7A] dark:text-[#A4ADC2]">
                      {tools.length} apps
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {tools.map((tool) => {
                      const pTheme = getProductTheme(tool.id);
                      const isFav = favoriteIds.includes(tool.id);
                      return (
                        <div
                          key={tool.id}
                          onClick={() => openTool(tool.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openTool(tool.id);
                            }
                          }}
                          className="group relative overflow-hidden rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-3.5 flex flex-col justify-between min-h-[116px] active:scale-[0.98] transition-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-[#8055F7]"
                        >
                          <div className={`absolute inset-x-0 top-0 h-0.5 ${pTheme.accentBarClass}`} />

                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`w-10 h-10 rounded-xl ${pTheme.iconBgClass} ${pTheme.iconTextClass} flex items-center justify-center shrink-0`}
                            >
                              <ToolIcon toolId={tool.id} className="w-5 h-5" />
                            </span>

                            <button
                              type="button"
                              onClick={(e) => handleToggleFav(e, tool.id)}
                              aria-label={
                                isFav
                                  ? `Unpin ${tool.shortName}`
                                  : `Pin ${tool.shortName} to favorites`
                              }
                              className={`min-w-[36px] min-h-[36px] -mt-1 -mr-1 rounded-lg flex items-center justify-center ${
                                isFav
                                  ? 'text-amber-500'
                                  : 'text-[#525E7A]/50 dark:text-[#A4ADC2]/50 hover:text-amber-500'
                              }`}
                            >
                              <Star className={`w-4 h-4 ${isFav ? 'fill-amber-500' : ''}`} />
                            </button>
                          </div>

                          <div className="mt-3 min-w-0">
                            <h3 className="text-sm font-bold text-[#101629] dark:text-white truncate">
                              {tool.shortName}
                            </h3>
                            <p className="mt-0.5 text-[11px] text-[#525E7A] dark:text-[#A4ADC2] truncate">
                              {tool.categoryLabel}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}

          {/* Connected Hubs & Mobile App Controls */}
          <section className="space-y-2 pt-2">
            <h2 className="text-sm font-bold text-[#101629] dark:text-white px-0.5">
              Connected Hubs &amp; Account
            </h2>

            <div className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] divide-y divide-[#101629]/8 dark:divide-white/8 overflow-hidden">
              <button
                type="button"
                onClick={() => onNavigate({ view: 'store', initialTab: 'apps' })}
                className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[#E8ECF5]/60 dark:active:bg-[#202B42]/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-indigo-500/12 text-[#8055F7] dark:text-[#16C7DF] flex items-center justify-center shrink-0">
                    <Store className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">M2M App &amp; Games Store</p>
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] truncate">
                      Verified Android, iOS, Web, PC &amp; Google Play Directory
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate({ view: 'developer' })}
                className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[#E8ECF5]/60 dark:active:bg-[#202B42]/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Code2 className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">Developer Console (₹49 / $0.99)</p>
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] truncate">
                      Publish your own apps &amp; games globally
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate({ view: 'games' })}
                className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[#E8ECF5]/60 dark:active:bg-[#202B42]/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl m2m-gradient-primary text-white flex items-center justify-center shrink-0">
                    <Gamepad2 className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">M2M Games Hub</p>
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] truncate">
                      Phaser 2D, Three.js 3D, Chess &amp; Developer Studio
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate({ view: 'workspace' })}
                className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[#E8ECF5]/60 dark:active:bg-[#202B42]/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-blue-500/12 text-blue-600 dark:text-cyan-400 flex items-center justify-center shrink-0">
                    <Layers className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">Google Workspace &amp; Maps</p>
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] truncate">
                      Drive, Sheets, Slides, Gmail, Tasks &amp; Maps
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate({ view: 'billing' })}
                className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[#E8ECF5]/60 dark:active:bg-[#202B42]/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-violet-500/12 text-[#8055F7] dark:text-[#16C7DF] flex items-center justify-center shrink-0">
                    <CreditCard className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">Plans &amp; Billing</p>
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] truncate">
                      Daily limits, ₹29 starter &amp; upgrades
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[#E8ECF5]/60 dark:active:bg-[#202B42]/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-cyan-500/12 text-[#0B8294] dark:text-[#16C7DF] flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">Phone App, APK &amp; Install</p>
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] truncate">
                      Add to home screen or share APK link
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] shrink-0" />
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'admin' })}
                  className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[#E8ECF5]/60 dark:active:bg-[#202B42]/60"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Shield className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">Admin Console</p>
                      <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] truncate">
                        Manage platform users &amp; billing
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] shrink-0" />
                </button>
              )}

              <button
                type="button"
                onClick={onSwitchToWebsite}
                className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[#E8ECF5]/60 dark:active:bg-[#202B42]/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-slate-500/12 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                    <Globe className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">Switch to M2M Website</p>
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] truncate">
                      Full website, About, Pricing, Contact &amp; Legal
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] shrink-0" />
              </button>
            </div>

            <div className="pt-1 flex justify-center">
              <PWAInstallButton compact />
            </div>
          </section>
        </main>

        {/* Fixed Bottom App Navigation Bar */}
        <nav
          aria-label="Mobile App Navigation"
          className="fixed bottom-0 inset-x-0 z-40 pb-safe border-t border-[#101629]/10 dark:border-white/10 bg-white/95 dark:bg-[#101629]/95 backdrop-blur-xl"
        >
          <div className="max-w-lg mx-auto h-15 grid grid-cols-5 items-center px-1">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-semibold text-[#8055F7] dark:text-[#16C7DF]"
            >
              <LayoutGrid className="w-5 h-5" />
              <span>Apps</span>
            </button>

            <button
              type="button"
              onClick={onOpenSearch}
              className="min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-[#525E7A] dark:text-[#A4ADC2]"
            >
              <Search className="w-5 h-5" />
              <span>Search</span>
            </button>

            <button
              type="button"
              onClick={() => openTool('chat')}
              className="min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-[#525E7A] dark:text-[#A4ADC2]"
            >
              <Sparkles className="w-5 h-5" />
              <span>AI Chat</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate({ view: 'workspace' })}
              className="min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-[#525E7A] dark:text-[#A4ADC2]"
            >
              <Layers className="w-5 h-5" />
              <span>Google</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (firebaseUser && isVerified) {
                  onNavigate({ view: 'dashboard' });
                } else {
                  onOpenAuth('login');
                }
              }}
              className="min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-[#525E7A] dark:text-[#A4ADC2]"
            >
              <User className="w-5 h-5" />
              <span>{firebaseUser && isVerified ? 'Profile' : 'Sign In'}</span>
            </button>
          </div>
        </nav>
      </div>

      <AppDownloadShareModal isOpen={shareOpen} onClose={() => setShareOpen(false)} />
    </>
  );
}
