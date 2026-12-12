import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Globe,
  Loader2,
  Moon,
  Search,
  Send,
  Smartphone,
  Sun,
} from 'lucide-react';
import { AI_TOOLS, SUBSCRIPTION_PLANS, type ToolCategory } from '../data/tools';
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

export function HomePage({ onNavigate, onOpenAuth }: HomePageProps) {
  const { firebaseUser, isVerified } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<'all' | ToolCategory>('all');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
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

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return AI_TOOLS.filter((tool) => {
      const matchesCategory =
        selectedCategory === 'all' || tool.category === selectedCategory;
      const matchesSearch =
        !q ||
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.categoryLabel.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [searchQuery, selectedCategory]);

  const handlePlanSelect = (planId: 'free' | 'basic' | 'pro' | 'enterprise') => {
    if (!firebaseUser || !isVerified) {
      onOpenAuth('signup');
      return;
    }
    if (planId === 'free') {
      onNavigate({ view: 'tool', toolId: 'chat' });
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

    if (!contactName.trim() || !contactEmail.includes('@') || !contactSubject.trim() || contactMessage.trim().length < 5) {
      setContactError('Please fill out all fields with a valid email and at least 5 characters in your message.');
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
    <div className="bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Hero Section */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
        <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 tracking-wide">
              M2M AI Worldwide Workspace
            </p>
            <h1
              className="mt-3 font-display font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.08]"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.75rem)', textWrap: 'balance' }}
            >
              One Platform. Every AI Tool.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              Chat, write, produce music &amp; beats, analyze spreadsheets, translate across languages, and plan business strategy inside one full-screen workspace built for mobile and desktop.
            </p>

            {/* Live Search AI Tools Bar */}
            <div className="mt-7 max-w-xl">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search AI tools (Chat, Music & Beats, Excel, Translation...)"
                  aria-label="Search AI tools"
                  className="w-full pl-11 pr-4 py-3 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {/* Auth & Primary Actions */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate({ view: 'tool', toolId: 'chat' })}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <span>Launch AI Chat</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate({ view: 'tool', toolId: 'music' })}
                className="px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                Music &amp; Beats Studio
              </button>

              <button
                type="button"
                onClick={() => onNavigate({ view: 'tool', toolId: 'browser' })}
                className="px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                Web Browser &amp; Player
              </button>

              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Smartphone className="w-4 h-4" />
                <span>Phone App, APK &amp; Share</span>
              </button>

              <PWAInstallButton />

              {!firebaseUser || !isVerified ? (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('signup')}
                    className="px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    Sign Up Free
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    Login
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'dashboard' })}
                  className="px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  Open Dashboard
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[260px] lg:min-h-[400px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-900 relative">
              <img
                src="/src/assets/images/hero_m2m_workspace_1796385209233.jpg"
                alt="M2M AI modern workspace environment"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
                <p className="text-xs font-medium text-slate-200">
                  Server-verified Gemini text intelligence · Cloud conversation history · {AI_TOOLS.length} specialized workspaces
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Column Summary Strip Below Hero */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-b border-slate-200 dark:border-slate-800 py-6">
          <div>
            <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {AI_TOOLS.length}
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Dedicated AI Workspaces
            </p>
          </div>
          <div>
            <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {AI_TOOLS.filter((t) => t.engineStatus === 'active').length} Active
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Live AI, Voice &amp; Browser Tools
            </p>
          </div>
          <div>
            <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              25 / day
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Free Tier Daily Allowance
            </p>
          </div>
          <div>
            <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              Server-Side
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Protected API Keys & Rate Limits
            </p>
          </div>
        </div>
      </section>

      {/* Featured & Searchable 10 AI Tools Directory */}
      <section id="tools" className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Every specialized tool in one place
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl">
              Select any workspace below to open its dedicated controls, starter prompts, and persistent thread history.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg self-start">
            {(
              [
                { id: 'all', label: 'All Tools' },
                { id: 'productivity', label: 'Productivity' },
                { id: 'engineering', label: 'Engineering' },
                { id: 'creative', label: 'Creative' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedCategory(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredTools.length === 0 ? (
          <div className="p-10 text-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No AI tools matched "{searchQuery}".
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
              }}
              className="mt-3 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredTools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => onNavigate({ view: 'tool', toolId: tool.id })}
                className="group text-left p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-600/60 dark:hover:border-blue-500/60 transition-colors flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {tool.index}. {tool.categoryLabel}
                    </span>
                    <span
                      className={
                        tool.engineStatus === 'active'
                          ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                          : 'text-amber-700 dark:text-amber-400 font-medium'
                      }
                    >
                      {tool.engineLabel}
                    </span>
                  </div>

                  <div className="mt-4 flex items-center gap-3">
                    <span className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 flex items-center justify-center shrink-0">
                      <ToolIcon toolId={tool.id} className="w-4 h-4" />
                    </span>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors">
                      {tool.name}
                    </h3>
                  </div>

                  <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {tool.description}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-semibold text-blue-700 dark:text-blue-400">
                  <span>Open Tool</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Asymmetric Capability Spotlight */}
        <div className="mt-12 grid lg:grid-cols-2 gap-6">
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid sm:grid-cols-5 items-stretch">
            <div className="sm:col-span-2 min-h-[180px] bg-slate-200 dark:bg-slate-800">
              <img
                src="/src/assets/images/tool_showcase_writing_1796385210495.jpg"
                alt="Editorial writing workspace"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="sm:col-span-3 p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Writing · Translation · Social
                </p>
                <h3 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                  Built for multilingual publishing teams
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Draft long-form articles, adapt tone across 8+ languages, and spin out LinkedIn or X threads without switching apps.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'tool', toolId: 'writing' })}
                className="mt-4 self-start text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
              >
                <span>Open AI Writing Assistant</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid sm:grid-cols-5 items-stretch">
            <div className="sm:col-span-2 min-h-[180px] bg-slate-950 p-5 flex flex-col justify-between text-white">
              <div className="text-[11px] font-mono text-blue-400">DAW · 140 BPM · F MINOR</div>
              <div className="flex items-end gap-1.5 h-20 my-2" aria-hidden="true">
                {[36, 68, 48, 86, 62, 92, 54, 78, 42, 88, 70, 52].map((pct, i) => (
                  <div
                    key={i}
                    className="flex-1 rounded-t bg-gradient-to-t from-blue-600 via-cyan-500 to-indigo-400"
                    style={{ height: `${pct}%` }}
                  />
                ))}
              </div>
              <div className="text-[11px] font-mono text-slate-400">6-Track Drums · 808 · WAV</div>
            </div>
            <div className="sm:col-span-3 p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Music &amp; Beats · Studio DAW · WAV Export
                </p>
                <h3 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                  Pro multi-track beat studio &amp; synth workstation
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Compose Trap, Lo-Fi, EDM, or Desi beats with AI, record vocals on mic, shape reverb &amp; FX, and export lossless WAV files.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'tool', toolId: 'music' })}
                className="mt-4 self-start text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
              >
                <span>Open AI Music &amp; Beats Assistant</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section
        id="pricing"
        className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 py-16"
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Transparent plans that scale with usage
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400">
                Start free with 25 daily AI requests. Select your country currency to preview local pricing.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 self-start">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                <Globe className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <label htmlFor="home-country-currency" className="sr-only">
                  Country and Currency
                </label>
                <select
                  id="home-country-currency"
                  value={countryCode}
                  onChange={(e) => handleCountryChange(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none"
                >
                  {COUNTRY_CURRENCIES.map((c) => (
                    <option
                      key={c.countryCode}
                      value={c.countryCode}
                      className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    >
                      {c.countryName} ({c.currency} {c.symbol.trim()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    billingCycle === 'monthly'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('annual')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    billingCycle === 'annual'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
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
                  className={`p-7 rounded-xl border flex flex-col justify-between bg-white dark:bg-slate-900 ${
                    isPro
                      ? 'border-blue-600 dark:border-blue-500'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {plan.audience}
                    </p>
                    <h3 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                      {plan.name}
                    </h3>

                    <div className="mt-4 flex items-baseline gap-1.5">
                      <span className="font-mono text-3xl sm:text-4xl font-bold tabular-nums text-slate-900 dark:text-white">
                        {formattedMonthly}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {pricing.country.currency} / month
                      </span>
                    </div>
                    {plan.id !== 'free' && billingCycle === 'annual' && (
                      <div className="mt-1 space-y-0.5">
                        <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          <span className="line-through mr-1.5 text-slate-400">
                            {formatCurrencyAmount(pricing.regularAnnualTotal, countryCode)}
                          </span>
                          <span>
                            Billed {formattedAnnualTotal} {pricing.country.currency} / year
                          </span>
                        </p>
                        {pricing.savingsAmount > 0 && (
                          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            Save {formatCurrencyAmount(pricing.savingsAmount, countryCode)} ({pricing.discountPercent}% Off Yearly Discount) · Autopay Enabled
                          </p>
                        )}
                      </div>
                    )}

                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
                      {plan.summary}
                    </p>

                    <ul className="mt-6 space-y-2.5 border-t border-slate-100 dark:border-slate-800 pt-5">
                      {plan.specs.map((spec) => (
                        <li
                          key={spec}
                          className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300"
                        >
                          <Check className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                          <span>{spec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePlanSelect(plan.id)}
                    className={`mt-8 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                      isPro
                        ? 'bg-blue-700 hover:bg-blue-800 text-white'
                        : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white'
                    }`}
                  >
                    {plan.cta}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-8 p-4 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/25 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300">
            <div className="space-y-1">
              <p className="font-semibold text-slate-900 dark:text-white">
                First-time public offer: Use coupon <code className="font-mono px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800">M2Mfamily99</code> for 1 month on Basic (₹199 → ₹99, 1-time only) · Or start any paid plan at ₹29 for 30 days.
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                ₹29 starter auto-activates Autopay &amp; switches to your chosen plan amount after 30 days (₹29 is non-refundable; cancel anytime). Accepted in {getCountryConfig(countryCode).currency}: Cards, PayPal, Wise, Payoneer, UPI, PhonePe, GPay, Amazon Pay, Bank.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handlePlanSelect('basic')}
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold whitespace-nowrap shrink-0 self-start md:self-auto transition-colors"
            >
              Try Basic / ₹29 Starter →
            </button>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16">
        <div className="grid lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Questions or custom team rollout?
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Send a message directly to the M2M AI team. All inquiries are stored securely in Firestore and reviewed inside the Admin Console.
            </p>
            <div className="mt-6 space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <p>Worldwide coverage · 24/7 Cloud Availability</p>
              <p>Direct support for Enterprise quotas & custom integrations</p>
            </div>
          </div>

          <div className="lg:col-span-7">
            <form
              onSubmit={handleContactSubmit}
              className="p-6 sm:p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
            >
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Name
                  </label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Your name"
                    required
                    maxLength={120}
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="you@domain.com"
                    required
                    maxLength={200}
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  value={contactSubject}
                  onChange={(e) => setContactSubject(e.target.value)}
                  placeholder="How can we help?"
                  required
                  maxLength={200}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Message
                </label>
                <textarea
                  rows={4}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Tell us about your team or question..."
                  required
                  maxLength={4000}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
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
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <BrandMark />
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              One Platform. Every AI Tool. © {new Date().getFullYear()} M2M AI.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'privacy' })}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'terms' })}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'publish' })}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Publishing Guide
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'Light Theme' : 'Dark Theme'}</span>
            </button>
          </div>
        </div>
      </footer>

      <AppDownloadShareModal isOpen={shareOpen} onClose={() => setShareOpen(false)} />
    </div>
  );
}
