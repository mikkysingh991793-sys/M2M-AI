import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Gamepad2,
  Globe,
  Layers,
  Loader2,
  Moon,
  Search,
  Send,
  Smartphone,
  Sparkles,
  Store,
  Sun,
  X,
} from 'lucide-react';
import { AI_TOOLS, SUBSCRIPTION_PLANS, type AiToolDefinition } from '../data/tools';
import {
  ECOSYSTEM_CATEGORIES,
  getProductTheme,
  getRecentToolIds,
  recordRecentTool,
  type EcosystemCategoryId,
} from '../data/designSystem';
import {
  COUNTRY_CURRENCIES,
  formatCurrencyAmount,
  getCountryConfig,
  getPlanChargeAmount,
} from '../../shared/paymentsCatalog';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { submitContactMessage } from '../lib/firestoreService';
import { BrandMark, ToolIcon } from '../components/BrandMark';
import { PWAInstallButton } from '../components/PWAInstallBanner';
import { AppDownloadShareModal } from '../components/AppDownloadShareModal';
import type { AppRoute } from '../components/Navbar';

interface HomePageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

const FEATURED_TOOL_IDS: AiToolDefinition['id'][] = [
  'chat',
  'ultron',
  'browser',
  'studio',
  'fashion',
  'architecture',
];

export function HomePage({ onNavigate, onOpenAuth }: HomePageProps) {
  const { firebaseUser, isVerified } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<'all' | EcosystemCategoryId>('all');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [recentToolIds] = useState<AiToolDefinition['id'][]>(() => getRecentToolIds());
  const [countryCode, setCountryCode] = useState<string>(() => {
    try {
      return localStorage.getItem('m2m_country_code') || 'IN';
    } catch {
      return 'IN';
    }
  });

  const handleCountryChange = (nextCode: string) => {
    setCountryCode(nextCode);
    try {
      localStorage.setItem('m2m_country_code', nextCode);
    } catch {
      // Ignore storage errors
    }
  };

  // Contact Form State
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactLoading, setContactLoading] = useState(false);
  const [contactSuccess, setContactSuccess] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  const openTool = (toolId: AiToolDefinition['id']) => {
    recordRecentTool(toolId);
    onNavigate({ view: 'tool', toolId });
  };

  const featuredTools = useMemo(
    () =>
      FEATURED_TOOL_IDS.map((id) => AI_TOOLS.find((t) => t.id === id)).filter(
        (t): t is AiToolDefinition => Boolean(t)
      ),
    []
  );

  const recentTools = useMemo(
    () =>
      recentToolIds
        .map((id) => AI_TOOLS.find((t) => t.id === id))
        .filter((t): t is AiToolDefinition => Boolean(t)),
    [recentToolIds]
  );

  const visibleCategories = useMemo(() => {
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

  const totalMatchedTools = useMemo(
    () => visibleCategories.reduce((acc, g) => acc + g.tools.length, 0),
    [visibleCategories]
  );

  const handlePlanSelect = (planId: 'free' | 'basic' | 'pro' | 'enterprise') => {
    if (!firebaseUser || !isVerified) {
      onOpenAuth('signup');
      return;
    }
    if (planId === 'free') {
      openTool('chat');
    } else {
      onNavigate({
        view: 'billing',
        preselectPlan: planId,
        preselectCycle: billingCycle,
      });
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    setContactSuccess(false);

    if (
      !contactName.trim() ||
      !contactEmail.includes('@') ||
      !contactSubject.trim() ||
      contactMessage.trim().length < 5
    ) {
      setContactError(
        'Please fill out all fields with a valid email and at least 5 characters in your message.'
      );
      return;
    }

    setContactLoading(true);
    try {
      await submitContactMessage({
        name: contactName,
        email: contactEmail,
        subject: contactSubject,
        message: contactMessage,
      });
      setContactSuccess(true);
      setContactName('');
      setContactEmail('');
      setContactSubject('');
      setContactMessage('');
    } catch (err) {
      setContactError(
        err instanceof Error ? err.message : 'Unable to send your message right now.'
      );
    } finally {
      setContactLoading(false);
    }
  };

  return (
    <div className="bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white transition-colors">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[#101629]/8 dark:border-white/8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 right-0 w-[520px] h-[520px] rounded-full opacity-25 dark:opacity-30 blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(128,85,247,0.34) 0%, rgba(22,199,223,0.18) 50%, transparent 72%)',
          }}
        />

        <div className="relative max-w-[1240px] mx-auto px-4 sm:px-6 pt-10 pb-14 lg:pt-16 lg:pb-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold tracking-widest uppercase text-[#8055F7] dark:text-[#16C7DF]">
                M2M AI · Everything in One Platform.
              </p>

              <h1
                className="mt-3 font-display font-extrabold tracking-tight text-[#101629] dark:text-white leading-[1.06]"
                style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.85rem)', textWrap: 'balance' }}
              >
                One Platform.{' '}
                <span className="m2m-gradient-text">Limitless Possibilities.</span>
              </h1>

              <p className="mt-5 text-base sm:text-lg text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed max-w-xl">
                Discover AI-powered intelligence, creativity, productivity, entertainment and professional design in one connected ecosystem.
              </p>

              {/* Global Search Bar */}
              <div className="mt-7 max-w-xl">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="m2m-global-tool-search"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search all 18 AI tools (Chat, ULTRON, Browser, Studio, Fashion, Architecture...)"
                    aria-label="Search all AI tools"
                    className="w-full pl-11 pr-10 py-3.5 text-sm rounded-xl border border-[#101629]/12 dark:border-white/14 bg-white dark:bg-[#172038] text-[#101629] dark:text-white placeholder:text-[#525E7A]/70 dark:placeholder:text-[#A4ADC2]/70 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Focused Primary CTAs */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    document.getElementById('tools')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl m2m-gradient-primary text-white text-sm font-semibold hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 m2m-glow-subtle"
                >
                  <span>Explore AI Tools</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (firebaseUser && isVerified) {
                      openTool('studio');
                    } else {
                      onOpenAuth('signup');
                    }
                  }}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#202B42] hover:border-[#8055F7]/50 text-sm font-semibold text-[#101629] dark:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF]" />
                  <span>Start Creating</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'store', initialTab: 'apps' })}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#8055F7]/40 bg-[#8055F7]/10 hover:bg-[#8055F7]/18 text-sm font-semibold text-[#6A3EE8] dark:text-[#C5B0FF] transition-colors whitespace-nowrap shrink-0"
                >
                  <Store className="w-4 h-4" />
                  <span>App Store</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'games' })}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#16C7DF]/45 bg-[#16C7DF]/10 hover:bg-[#16C7DF]/18 text-sm font-semibold text-[#0B8294] dark:text-[#7CE8F7] transition-colors whitespace-nowrap shrink-0"
                >
                  <Gamepad2 className="w-4 h-4" />
                  <span>Games Hub</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'developer' })}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/18 text-sm font-semibold text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
                >
                  <Code2 className="w-4 h-4" />
                  <span>Publish Apps (₹49 / $0.99)</span>
                </button>
              </div>

              {/* Quiet Utility Links (App Install, APK, Account) */}
              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2]">
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'browser_portal' })}
                  className="inline-flex items-center gap-1.5 hover:text-[#101629] dark:hover:text-white transition-colors font-semibold text-[#2563EB] dark:text-[#16C7DF]"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>M2M Browser — Browse Beyond Limits.</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="inline-flex items-center gap-1.5 hover:text-[#101629] dark:hover:text-white transition-colors"
                >
                  <Smartphone className="w-3.5 h-3.5 text-[#16C7DF]" />
                  <span>Get Android APK &amp; Mobile App</span>
                </button>
                <PWAInstallButton compact />
                {firebaseUser && isVerified ? (
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'dashboard' })}
                    className="hover:text-[#8055F7] dark:hover:text-[#16C7DF] transition-colors"
                  >
                    Open Dashboard →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="hover:text-[#8055F7] dark:hover:text-[#16C7DF] transition-colors"
                  >
                    Sign in to existing account →
                  </button>
                )}
              </div>
            </div>

            {/* Hero Ecosystem Showcase Frame */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl overflow-hidden border border-[#101629]/12 dark:border-white/14 bg-white dark:bg-[#172038] shadow-xl">
                <div className="relative h-[250px] sm:h-[310px] overflow-hidden bg-[#101629]">
                  <img
                    src="/src/assets/images/hero_m2m_workspace_1796385209233.jpg"
                    alt="M2M AI connected platform workspace"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-90"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#101629] via-[#101629]/35 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#16C7DF]">
                      Connected Platform Architecture
                    </p>
                    <p className="mt-1 text-sm sm:text-base font-display font-bold text-white">
                      {AI_TOOLS.length} Specialized AI, Media &amp; Design Workspaces
                    </p>
                  </div>
                </div>

                {/* 3 Pillar Quick-Jump Grid inside Hero Card */}
                <div className="p-4 sm:p-5 grid sm:grid-cols-3 gap-3 bg-white dark:bg-[#172038]">
                  {ECOSYSTEM_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat.id);
                        document.getElementById('tools')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="text-left p-3.5 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#202B42]/70 hover:border-[#8055F7]/50 transition-colors group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[11px] font-semibold ${cat.accentTextClass}`}>
                          {cat.code}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[#525E7A] dark:text-[#A4ADC2]">
                          {cat.toolIds.length}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-bold text-[#101629] dark:text-white group-hover:text-[#8055F7] dark:group-hover:text-[#16C7DF] transition-colors">
                        {cat.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#525E7A] dark:text-[#A4ADC2] line-clamp-1">
                        {cat.tagline}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Summary Strip */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-5 border-t border-[#101629]/10 dark:border-white/10 pt-7">
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#101629] dark:text-white">
                {AI_TOOLS.length}
              </p>
              <p className="mt-1 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                Connected AI &amp; Design Workspaces
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#101629] dark:text-white">
                3 Pillars
              </p>
              <p className="mt-1 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                Intelligence, Media &amp; Design Studios
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#101629] dark:text-white">
                25 / day
              </p>
              <p className="mt-1 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                Free Starter Daily Allowance
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#101629] dark:text-white">
                Cross-Device
              </p>
              <p className="mt-1 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                Web, Mobile PWA &amp; Desktop Sync
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Recently Used & Featured Flagship Strip */}
      <section className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-12 pb-4 space-y-10">
        {recentTools.length > 0 && (
          <div>
            <div className="flex items-center justify-between gap-4 mb-4">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF]" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-[#525E7A] dark:text-[#A4ADC2]">
                  Continue Where You Left Off
                </h2>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {recentTools.map((tool) => {
                const pTheme = getProductTheme(tool.id);
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => openTool(tool.id)}
                    className={`group text-left p-3.5 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] ${pTheme.ringHoverClass} transition-colors flex items-center gap-3`}
                  >
                    <span
                      className={`w-9 h-9 rounded-lg ${pTheme.iconBgClass} ${pTheme.iconTextClass} flex items-center justify-center shrink-0`}
                    >
                      <ToolIcon toolId={tool.id} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#101629] dark:text-white truncate">
                        {tool.shortName}
                      </p>
                      <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2] truncate">
                        Resume →
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF]" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#525E7A] dark:text-[#A4ADC2]">
                Featured Flagship Workspaces
              </h2>
            </div>
            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              One-click launch with your saved cloud workspace history
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            {featuredTools.map((tool) => {
              const pTheme = getProductTheme(tool.id);
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => openTool(tool.id)}
                  className={`group relative overflow-hidden text-left p-4 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] ${pTheme.ringHoverClass} transition-all flex flex-col justify-between`}
                >
                  <div className={`absolute inset-x-0 top-0 h-0.5 ${pTheme.accentBarClass}`} />
                  <div>
                    <span
                      className={`w-9 h-9 rounded-lg ${pTheme.iconBgClass} ${pTheme.iconTextClass} flex items-center justify-center`}
                    >
                      <ToolIcon toolId={tool.id} className="w-4 h-4" />
                    </span>
                    <h3 className="mt-3 text-sm font-bold text-[#101629] dark:text-white">
                      {tool.shortName}
                    </h3>
                    <p className="mt-1 text-[11px] text-[#525E7A] dark:text-[#A4ADC2] line-clamp-2">
                      {tool.categoryLabel}
                    </p>
                  </div>
                  <span className="mt-3 text-[11px] font-semibold text-[#8055F7] dark:text-[#16C7DF] inline-flex items-center gap-1">
                    Launch
                    <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Ecosystem Category Showcase & Directory */}
      <section id="tools" className="max-w-[1240px] mx-auto px-4 sm:px-6 py-14">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
              M2M AI Ecosystem Directory
            </p>
            <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#101629] dark:text-white">
              Three connected pillars. All 18 workspaces.
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#525E7A] dark:text-[#A4ADC2] max-w-2xl">
              Switch categories or filter by keyword to open any workspace with its own dedicated tools and product-matched theme.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#E8ECF5]/80 dark:bg-[#172038] border border-[#101629]/10 dark:border-white/10 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === 'all'
                  ? 'm2m-gradient-primary text-white shadow-xs'
                  : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
              }`}
            >
              All ({AI_TOOLS.length})
            </button>
            {ECOSYSTEM_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === cat.id
                    ? 'm2m-gradient-primary text-white shadow-xs'
                    : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
                }`}
              >
                {cat.name} ({cat.toolIds.length})
              </button>
            ))}
          </div>
        </div>

        {totalMatchedTools === 0 ? (
          <div className="p-10 text-center rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]">
            <p className="text-sm text-[#525E7A] dark:text-[#A4ADC2]">
              No AI tools matched "{searchQuery}".
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
              }}
              className="mt-4 px-5 py-2 text-xs font-semibold rounded-lg m2m-gradient-primary text-white"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="space-y-12">
            {visibleCategories.map(({ category, tools }) => (
              <div key={category.id} className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-3 border-b border-[#101629]/10 dark:border-white/10">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`text-xs font-bold uppercase tracking-wider ${category.accentTextClass}`}
                      >
                        {category.code}
                      </span>
                      <span className="text-xs text-[#525E7A] dark:text-[#A4ADC2] font-mono tabular-nums">
                        {tools.length} {tools.length === 1 ? 'Workspace' : 'Workspaces'}
                      </span>
                    </div>
                    <h3 className="mt-1 text-xl font-bold text-[#101629] dark:text-white">
                      {category.name}
                    </h3>
                  </div>
                  <p className="text-xs sm:text-sm text-[#525E7A] dark:text-[#A4ADC2] max-w-xl">
                    {category.description}
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {tools.map((tool) => {
                    const pTheme = getProductTheme(tool.id);
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => openTool(tool.id)}
                        className={`group relative overflow-hidden text-left p-6 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] ${pTheme.ringHoverClass} transition-all hover:-translate-y-0.5 hover:shadow-lg flex flex-col justify-between`}
                      >
                        <div
                          className={`absolute inset-x-0 top-0 h-1 opacity-75 group-hover:opacity-100 transition-opacity ${pTheme.accentBarClass}`}
                        />

                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                            <span className="font-mono tabular-nums">
                              {tool.index} · {tool.categoryLabel}
                            </span>
                            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              {pTheme.paletteName}
                            </span>
                          </div>

                          <div className="mt-4 flex items-center gap-3.5">
                            <span
                              className={`w-10 h-10 rounded-xl ${pTheme.iconBgClass} ${pTheme.iconTextClass} flex items-center justify-center shrink-0`}
                            >
                              <ToolIcon toolId={tool.id} className="w-5 h-5" />
                            </span>
                            <h4 className="text-base font-bold text-[#101629] dark:text-white group-hover:text-[#8055F7] dark:group-hover:text-[#16C7DF] transition-colors">
                              {tool.name}
                            </h4>
                          </div>

                          <p className="mt-3 text-sm text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">
                            {tool.description}
                          </p>
                        </div>

                        <div className="mt-5 pt-4 border-t border-[#101629]/8 dark:border-white/8 flex items-center justify-between text-xs font-semibold text-[#8055F7] dark:text-[#16C7DF]">
                          <span className="truncate pr-2">{tool.engineLabel}</span>
                          <span className="inline-flex items-center gap-1 shrink-0">
                            Open
                            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Featured Creative & Intelligence Spotlights */}
        <div className="mt-14 grid lg:grid-cols-2 gap-6">
          <div className="rounded-2xl overflow-hidden border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] grid sm:grid-cols-5 items-stretch">
            <div className="sm:col-span-2 min-h-[190px] bg-[#E8ECF5] dark:bg-[#202B42]">
              <img
                src="/src/assets/images/tool_showcase_writing_1796385210495.jpg"
                alt="Editorial writing workspace"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="sm:col-span-3 p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold text-[#8055F7] dark:text-[#16C7DF]">
                  Writing · Translation · Social
                </p>
                <h3 className="mt-2 text-lg font-bold text-[#101629] dark:text-white">
                  Built for multilingual publishing teams
                </h3>
                <p className="mt-2 text-sm text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">
                  Draft long-form articles, adapt tone across 8+ languages, and spin out social threads without switching apps.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openTool('writing')}
                className="mt-4 self-start text-xs font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:underline inline-flex items-center gap-1"
              >
                <span>Open AI Writing Assistant</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="rounded-2xl overflow-hidden border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] grid sm:grid-cols-5 items-stretch">
            <div className="sm:col-span-2 min-h-[190px] bg-[#101629] p-5 flex flex-col justify-between text-white">
              <div className="text-[11px] font-mono text-[#16C7DF]">DAW · 140 BPM · F MINOR</div>
              <div className="flex items-end gap-1.5 h-20 my-2" aria-hidden="true">
                {[36, 68, 48, 86, 62, 92, 54, 78, 42, 88, 70, 52].map((pct, i) => (
                  <div
                    key={i}
                    className="flex-1 rounded-t bg-gradient-to-t from-[#8055F7] to-[#16C7DF]"
                    style={{ height: `${pct}%` }}
                  />
                ))}
              </div>
              <div className="text-[11px] font-mono text-[#A4ADC2]">14-Track Synth · 808 · WAV</div>
            </div>
            <div className="sm:col-span-3 p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold text-[#8055F7] dark:text-[#16C7DF]">
                  Music &amp; Beats · M2M Studio · Fashion &amp; Architecture
                </p>
                <h3 className="mt-2 text-lg font-bold text-[#101629] dark:text-white">
                  Pro multimedia, audio &amp; design workstations
                </h3>
                <p className="mt-2 text-sm text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">
                  Compose studio audio, edit photos and multitrack video, design original apparel patterns, or plan 2D architectural interiors.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-4">
                <button
                  type="button"
                  onClick={() => openTool('music')}
                  className="text-xs font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:underline inline-flex items-center gap-1"
                >
                  <span>Music DAW</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openTool('fashion')}
                  className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>Fashion Studio</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openTool('architecture')}
                  className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>Architecture</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openTool('storyverse')}
                  className="text-xs font-semibold text-violet-600 dark:text-violet-300 hover:underline inline-flex items-center gap-1"
                >
                  <span>StoryVerse AI</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openTool('accountant')}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>AI Accountant</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* M2M App Store + M2M Games Store + Developer Console Banner */}
        <div className="mt-8 rounded-2xl overflow-hidden border border-[#101629]/12 dark:border-white/12 bg-[#101629] text-white p-6 sm:p-8 grid lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#16C7DF]">
              Global Publishing &amp; Distribution · m2mai.online
            </p>
            <h3 className="text-xl sm:text-2xl font-extrabold text-white">
              M2M App Store, Games Store &amp; Developer Console
            </h3>
            <p className="text-xs sm:text-sm text-[#C7D0E4] leading-relaxed max-w-2xl">
              Discover verified Android, iOS, Web/PWA &amp; PC software, official Google Play Store listings, and HTML5/3D sandbox games — or register globally as a developer for a one-time fee (India ₹49 INR · International $0.99 USD).
            </p>
          </div>
          <div className="lg:col-span-5 flex flex-wrap gap-2.5 lg:justify-end">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'store', initialTab: 'apps' })}
              className="min-h-[42px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Store className="w-4 h-4" />
              <span>Open App Store</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'store', initialTab: 'games' })}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#16C7DF]/45 bg-[#16C7DF]/12 text-[#7CE8F7] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Gamepad2 className="w-4 h-4" />
              <span>Games Store</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'developer' })}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Code2 className="w-4 h-4 text-emerald-400" />
              <span>Developer Console</span>
            </button>
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section
        id="pricing"
        className="border-t border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]/60 py-16"
      >
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
                Flexible Ecosystem Access
              </p>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#101629] dark:text-white">
                Transparent plans that scale with usage
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[#525E7A] dark:text-[#A4ADC2]">
                Start free with 25 daily AI requests. Select your country currency to preview local pricing.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 self-start">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#202B42]">
                <Globe className="w-3.5 h-3.5 text-[#525E7A] dark:text-[#A4ADC2] shrink-0" />
                <label htmlFor="home-country-currency" className="sr-only">
                  Country and Currency
                </label>
                <select
                  id="home-country-currency"
                  value={countryCode}
                  onChange={(e) => handleCountryChange(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-[#101629] dark:text-white focus:outline-none"
                >
                  {COUNTRY_CURRENCIES.map((c) => (
                    <option
                      key={c.countryCode}
                      value={c.countryCode}
                      className="bg-white dark:bg-[#172038] text-[#101629] dark:text-white"
                    >
                      {c.countryName} ({c.currency} {c.symbol.trim()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#E8ECF5] dark:bg-[#202B42] rounded-lg">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    billingCycle === 'monthly'
                      ? 'bg-white dark:bg-[#101629] text-[#101629] dark:text-white shadow-xs'
                      : 'text-[#525E7A] dark:text-[#A4ADC2]'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('annual')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    billingCycle === 'annual'
                      ? 'bg-white dark:bg-[#101629] text-[#101629] dark:text-white shadow-xs'
                      : 'text-[#525E7A] dark:text-[#A4ADC2]'
                  }`}
                >
                  Annual (Save 20%)
                </button>
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {SUBSCRIPTION_PLANS.map((plan) => {
              const pricing = getPlanChargeAmount(plan.id, billingCycle, countryCode);
              const formattedMonthly = formatCurrencyAmount(
                pricing.monthlyEquivalent,
                countryCode
              );
              const formattedAnnualTotal = formatCurrencyAmount(
                pricing.chargeTotal,
                countryCode
              );
              const isPro = plan.id === 'pro';
              return (
                <div
                  key={plan.id}
                  className={`p-7 rounded-2xl border flex flex-col justify-between bg-white dark:bg-[#172038] transition-colors ${
                    isPro
                      ? 'border-[#8055F7] dark:border-[#8055F7] m2m-glow-subtle'
                      : 'border-[#101629]/10 dark:border-white/10'
                  }`}
                >
                  <div>
                    <p
                      className={`text-xs font-semibold ${
                        isPro
                          ? 'text-[#8055F7] dark:text-[#16C7DF]'
                          : 'text-[#525E7A] dark:text-[#A4ADC2]'
                      }`}
                    >
                      {plan.audience}
                    </p>
                    <h3 className="mt-1 text-xl font-bold text-[#101629] dark:text-white">
                      {plan.name}
                    </h3>

                    <div className="mt-4 flex items-baseline gap-1.5">
                      <span className="font-mono text-3xl sm:text-4xl font-bold tabular-nums text-[#101629] dark:text-white">
                        {formattedMonthly}
                      </span>
                      <span className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                        {pricing.country.currency} / month
                      </span>
                    </div>
                    {plan.id !== 'free' && billingCycle === 'annual' && (
                      <div className="mt-1 space-y-0.5">
                        <p className="text-xs font-mono tabular-nums text-[#525E7A] dark:text-[#A4ADC2]">
                          <span className="line-through mr-1.5 opacity-70">
                            {formatCurrencyAmount(pricing.regularAnnualTotal, countryCode)}
                          </span>
                          <span>
                            Billed {formattedAnnualTotal} {pricing.country.currency} / year
                          </span>
                        </p>
                        {pricing.savingsAmount > 0 && (
                          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            Save {formatCurrencyAmount(pricing.savingsAmount, countryCode)} (
                            {pricing.discountPercent}% Off Yearly Discount) · Autopay Enabled
                          </p>
                        )}
                      </div>
                    )}

                    <p className="mt-3 text-sm text-[#525E7A] dark:text-[#A4ADC2]">
                      {plan.summary}
                    </p>

                    <ul className="mt-6 space-y-2.5 border-t border-[#101629]/8 dark:border-white/8 pt-5">
                      {plan.specs.map((spec) => (
                        <li
                          key={spec}
                          className="flex items-start gap-2.5 text-sm text-[#101629]/85 dark:text-[#E8ECF5]"
                        >
                          <Check className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF] shrink-0 mt-0.5" />
                          <span>{spec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePlanSelect(plan.id)}
                    className={`mt-8 w-full py-2.5 px-4 rounded-xl text-sm font-semibold transition-all whitespace-nowrap ${
                      isPro
                        ? 'm2m-gradient-primary text-white hover:opacity-95 shadow-sm'
                        : 'border border-[#101629]/15 dark:border-white/15 hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] text-[#101629] dark:text-white'
                    }`}
                  >
                    {plan.cta}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-8 p-5 rounded-2xl border border-[#8055F7]/25 dark:border-[#8055F7]/35 bg-[#8055F7]/6 dark:bg-[#202B42]/70 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs text-[#101629]/85 dark:text-[#E8ECF5]">
            <div className="space-y-1">
              <p className="font-semibold text-[#101629] dark:text-white">
                First-time public offer: Use coupon{' '}
                <code className="font-mono px-1.5 py-0.5 rounded bg-white dark:bg-[#101629] border border-[#8055F7]/30 text-[#8055F7] dark:text-[#16C7DF]">
                  M2Mfamily99
                </code>{' '}
                for 1 month on Basic (₹199 → ₹99, 1-time only) · Or start any paid plan at ₹29 for 30 days.
              </p>
              <p className="text-[#525E7A] dark:text-[#A4ADC2]">
                ₹29 starter auto-activates Autopay &amp; switches to your chosen plan amount after 30 days (₹29 is non-refundable; cancel anytime). Accepted in {getCountryConfig(countryCode).currency}: Cards, PayPal, Wise, Payoneer, UPI, PhonePe, GPay, Amazon Pay, Bank.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handlePlanSelect('basic')}
              className="px-4 py-2.5 rounded-xl m2m-gradient-primary text-white font-semibold whitespace-nowrap shrink-0 self-start md:self-auto hover:opacity-95 transition-opacity"
            >
              Try Basic / ₹29 Starter →
            </button>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="max-w-[1240px] mx-auto px-4 sm:px-6 py-16">
        <div className="grid lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
              Support &amp; Enterprise
            </p>
            <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#101629] dark:text-white">
              Questions or custom team rollout?
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">
              Send a message directly to the M2M AI team. All inquiries are stored securely in Firestore and reviewed inside the Admin Console.
            </p>
            <div className="mt-6 space-y-2 text-sm text-[#525E7A] dark:text-[#A4ADC2]">
              <p>Worldwide coverage · 24/7 Cloud Availability</p>
              <p>Direct support for Enterprise quotas &amp; custom integrations</p>
            </div>
          </div>

          <div className="lg:col-span-7">
            <form
              onSubmit={handleContactSubmit}
              className="p-6 sm:p-8 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] space-y-4 shadow-sm"
            >
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2] mb-1">
                    Name
                  </label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Your name"
                    required
                    maxLength={120}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2] mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="you@domain.com"
                    required
                    maxLength={200}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2] mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  value={contactSubject}
                  onChange={(e) => setContactSubject(e.target.value)}
                  placeholder="How can we help?"
                  required
                  maxLength={200}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2] mb-1">
                  Message
                </label>
                <textarea
                  rows={4}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Tell us about your team or question..."
                  required
                  maxLength={4000}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
                />
              </div>

              {contactError && (
                <p className="text-xs text-red-600 dark:text-red-400">{contactError}</p>
              )}

              {contactSuccess && (
                <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Message received. Thank you for reaching out to M2M AI.</span>
                </div>
              )}

              <button
                type="submit"
                disabled={contactLoading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl m2m-gradient-primary text-white text-sm font-semibold hover:opacity-95 transition-opacity disabled:opacity-60"
              >
                {contactLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Send Message</span>
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#101629]">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <BrandMark showTagline />
            <p className="mt-2.5 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              Everything in One Platform. © {new Date().getFullYear()} M2M AI.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2]">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'about' })}
              className="hover:text-[#101629] dark:hover:text-white transition-colors"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'contact' })}
              className="hover:text-[#101629] dark:hover:text-white transition-colors"
            >
              Contact
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'privacy' })}
              className="hover:text-[#101629] dark:hover:text-white transition-colors"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'terms' })}
              className="hover:text-[#101629] dark:hover:text-white transition-colors"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'refund' })}
              className="hover:text-[#101629] dark:hover:text-white transition-colors"
            >
              Refund Policy
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'cancellation' })}
              className="hover:text-[#101629] dark:hover:text-white transition-colors"
            >
              Cancellation Policy
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'publish' })}
              className="hover:text-[#101629] dark:hover:text-white transition-colors"
            >
              Publishing Guide
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 hover:text-[#101629] dark:hover:text-white transition-colors"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5" />
              ) : (
                <Moon className="w-3.5 h-3.5" />
              )}
              <span>{theme === 'dark' ? 'Light Theme' : 'Dark Theme'}</span>
            </button>
          </div>
        </div>
      </footer>

      <AppDownloadShareModal isOpen={shareOpen} onClose={() => setShareOpen(false)} />
    </div>
  );
}
