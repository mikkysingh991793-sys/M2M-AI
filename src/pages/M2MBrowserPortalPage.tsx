import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Columns2,
  Cpu,
  Download,
  Globe,
  KeyRound,
  Laptop,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TabletSmartphone,
  Zap,
} from 'lucide-react';
import { SUBSCRIPTION_PLANS } from '../data/tools';
import {
  formatCurrencyAmount,
  getPlanChargeAmount,
} from '../../shared/paymentsCatalog';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/Navbar';

interface M2MBrowserPortalPageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

type PlatformKey = 'windows' | 'macos' | 'linux' | 'android' | 'ios' | 'web';

const PLATFORM_CARDS: Record<
  PlatformKey,
  {
    label: string;
    engine: string;
    packageFormat: string;
    buildPath: string;
    highlights: string[];
    actionLabel: string;
  }
> = {
  windows: {
    label: 'Windows 10 & 11',
    engine: 'Microsoft Edge WebView2 (Chromium / Blink)',
    packageFormat: '.msi / .exe (NSIS Installer)',
    buildPath: '/desktop-tauri (Tauri v2 Rust Shell)',
    highlights: [
      'Full modern HTML5, WebAssembly, WebRTC & DRM media playback',
      'Hardware-accelerated multi-window desktop browsing with system DNS',
      'Native IPC bridge in Rust without restricted browser iframe caps',
    ],
    actionLabel: 'View Windows Packaging Guide',
  },
  macos: {
    label: 'macOS (Apple Silicon & Intel)',
    engine: 'Apple WKWebView (Native WebKit)',
    packageFormat: 'Universal .dmg / .app',
    buildPath: '/desktop-tauri (universal-apple-darwin)',
    highlights: [
      'Low-power Apple Silicon optimization with native gesture navigation',
      'Hardware-decoded video and Picture-in-Picture support',
      'Direct M2M Cloud Sync for Workspaces, Notes & Encrypted Vault',
    ],
    actionLabel: 'View macOS Packaging Guide',
  },
  linux: {
    label: 'Linux Desktop',
    engine: 'WebKitGTK Native Engine',
    packageFormat: '.AppImage / .deb / .rpm',
    buildPath: '/desktop-tauri (WebKitGTK 4.1)',
    highlights: [
      'Lightweight standalone binary with encrypted DoH DNS resolution',
      'Zero telemetry by default unless explicitly opted in',
      'Syncs seamlessly with your M2M AI web and mobile accounts',
    ],
    actionLabel: 'View Linux Packaging Guide',
  },
  android: {
    label: 'Android Phones & Tablets',
    engine: 'Android System Chromium / Blink WebView',
    packageFormat: 'Standalone APK / AAB (API 24+)',
    buildPath: '/android-apk (M2MBrowserActivity.kt)',
    highlights: [
      'Multi-tab Chromium WebView with Mobile/Desktop User-Agent toggle',
      'Native Android DownloadManager background file downloads',
      'Hardware BiometricPrompt privacy lock & HTTP/HTTPS intent handler',
    ],
    actionLabel: 'Open Android APK Guide',
  },
  ios: {
    label: 'iPhone & iPad (iOS / iPadOS)',
    engine: 'Apple WKWebView (App Store Policy 2.5.6 Compliant)',
    packageFormat: 'SwiftUI Native iOS App (.ipa)',
    buildPath: '/ios-app (M2MBrowserView.swift)',
    highlights: [
      'WKContentRuleListStore native tracker & ad blocking rules',
      'Face ID / Touch ID LocalAuthentication privacy lock',
      'Inline Picture-in-Picture, swipe navigation & native Share Sheet',
    ],
    actionLabel: 'Open iOS Build Guide',
  },
  web: {
    label: 'Web Management & Cloud Browser',
    engine: 'Server-Assisted Smart Reader, Proxy & AI Workspace',
    packageFormat: 'Instant Zero-Install Web App',
    buildPath: '/?tool=browser',
    highlights: [
      '16-mode Supersmart AI Sidebar (incl. Analyze Website & Saved Notes), Multi-Tab Compare & YouTube Summary',
      'AES-256-GCM Password Vault, Tab Groups, Reading List, PDF Viewer & Export',
      'Honest compatibility reporting when external sites enforce X-Frame-Options',
    ],
    actionLabel: 'Launch Web Workspace Now',
  },
};

const SEO_LOCALES = {
  en: {
    label: 'English',
    tagline: 'Browse Beyond Limits.',
    summary:
      'An AI-native web browser built on genuine Chromium/Blink, WebKit, and WebView2 platform engines — pairing zero-plaintext AES-256-GCM credential protection with instant page intelligence, translation, and multi-tab research.',
  },
  hi: {
    label: 'हिन्दी',
    tagline: 'सीमाओं से परे ब्राउज़ करें।',
    summary:
      'असली Chromium/Blink, WebKit और WebView2 इंजन पर आधारित AI वेब ब्राउज़र — AES-256-GCM एन्क्रिप्टेड पासवर्ड वॉल्ट, 16 AI टूल्स, हिंदी/इंग्लिश अनुवाद और सुरक्षित टैब सिंक के साथ।',
  },
  es: {
    label: 'Español',
    tagline: 'Navega sin límites.',
    summary:
      'Un navegador web con IA basado en motores reales Chromium/Blink, WebKit y WebView2, con bóveda cifrada AES-256-GCM, traducción instantánea y análisis multipestaña.',
  },
  ar: {
    label: 'العربية',
    tagline: 'تصفح بلا حدود.',
    summary:
      'متصفح ويب مدعوم بالذكاء الاصطناعي مبني على محركات Chromium/Blink وWebKit وWebView2 مع خزنة كلمات مرور مشفرة AES-256-GCM وترجمة فورية.',
  },
} as const;

export function M2MBrowserPortalPage({
  onNavigate,
  onOpenAuth,
}: M2MBrowserPortalPageProps) {
  const { firebaseUser, isVerified } = useAuth();
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformKey>('windows');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [seoLocale, setSeoLocale] = useState<keyof typeof SEO_LOCALES>('en');
  const [countryCode] = useState<string>(() => {
    try {
      return localStorage.getItem('m2m_country_code') || 'IN';
    } catch {
      return 'IN';
    }
  });

  const currentPlatform = PLATFORM_CARDS[selectedPlatform];
  const localeCopy = SEO_LOCALES[seoLocale];

  const handleLaunchBrowser = () => {
    onNavigate({ view: 'tool', toolId: 'browser' });
  };

  const handleSelectPlan = (planId: 'free' | 'basic' | 'pro' | 'enterprise') => {
    if (planId === 'free') {
      handleLaunchBrowser();
      return;
    }
    if (!firebaseUser || !isVerified) {
      onOpenAuth('signup');
      return;
    }
    onNavigate({
      view: 'billing',
      preselectPlan: planId,
      preselectCycle: billingCycle,
    });
  };

  return (
    <div className="bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white transition-colors">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[#101629]/10 dark:border-white/10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 right-0 w-[560px] h-[560px] rounded-full opacity-25 blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(22,199,223,0.35) 0%, rgba(128,85,247,0.22) 55%, transparent 75%)',
          }}
        />
        <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-20 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs font-bold uppercase tracking-widest text-[#8055F7] dark:text-[#16C7DF]">
                M2M AI Official Web Browser
              </p>
              <div className="inline-flex items-center gap-1 rounded-lg border border-[#101629]/10 dark:border-white/15 bg-white/70 dark:bg-[#172038] px-1.5 py-0.5 text-[11px]">
                {(Object.keys(SEO_LOCALES) as Array<keyof typeof SEO_LOCALES>).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setSeoLocale(code)}
                    className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                      seoLocale === code
                        ? 'bg-[#8055F7] text-white'
                        : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
                    }`}
                  >
                    {SEO_LOCALES[code].label}
                  </button>
                ))}
              </div>
            </div>
            <h1 className="font-display font-extrabold tracking-tight leading-[1.06] text-4xl sm:text-5xl lg:text-[3.4rem]">
              M2M Browser.{' '}
              <span className="m2m-gradient-text">{localeCopy.tagline}</span>
            </h1>
            <p
              dir={seoLocale === 'ar' ? 'rtl' : 'ltr'}
              className="text-base sm:text-lg text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed max-w-2xl"
            >
              {localeCopy.summary}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleLaunchBrowser}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl m2m-gradient-primary text-white text-sm font-semibold hover:opacity-95 transition-opacity"
              >
                <Globe className="w-4 h-4" />
                <span>Launch M2M Browser</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#platforms"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#172038] text-sm font-semibold hover:border-[#8055F7]/50 transition-colors"
              >
                <Download className="w-4 h-4 text-[#16C7DF]" />
                <span>Desktop &amp; Mobile Builds</span>
              </a>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'privacy' })}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <span>Security &amp; Privacy</span>
              </button>
            </div>
          </div>

          {/* Right Highlight Grid */}
          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            {[
              {
                icon: Sparkles,
                title: '16-Mode AI Sidebar',
                desc: 'Summarize, Translate (19+ langs), Analyze Website, Saved Notes, PDF Q&A & Multi-Tab Compare.',
              },
              {
                icon: KeyRound,
                title: 'AES-256-GCM Vault',
                desc: 'Zero-plaintext local encryption derived via PBKDF2-SHA256 before cloud sync.',
              },
              {
                icon: Columns2,
                title: 'Split & Vertical Tabs',
                desc: 'Resizable side-by-side windows, Workspaces, Reading List & PDF export.',
              },
              {
                icon: Zap,
                title: 'Tab Auto-Suspend',
                desc: 'Reclaims background RAM automatically while keeping media tabs alive.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="p-4 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] space-y-2"
                >
                  <Icon className="w-5 h-5 text-[#2563EB] dark:text-[#16C7DF]" />
                  <h2 className="text-sm font-bold">{item.title}</h2>
                  <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Native Multi-Platform Engines Section */}
      <section id="platforms" className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
            Native Browser Engines
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold">
            Built for Desktop, Mobile &amp; Web
          </h2>
          <p className="text-sm text-[#525E7A] dark:text-[#A4ADC2] max-w-2xl">
            Every operating system uses its native browser rendering engine — no deceptive iframe-only promises.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'windows', label: 'Windows', icon: Laptop },
              { id: 'macos', label: 'macOS', icon: Laptop },
              { id: 'linux', label: 'Linux', icon: Cpu },
              { id: 'android', label: 'Android', icon: Smartphone },
              { id: 'ios', label: 'iOS / iPadOS', icon: TabletSmartphone },
              { id: 'web', label: 'Web Browser', icon: Globe },
            ] as const
          ).map((p) => {
            const Icon = p.icon;
            const active = selectedPlatform === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPlatform(p.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  active
                    ? 'm2m-gradient-primary text-white'
                    : 'bg-white dark:bg-[#172038] border border-[#101629]/10 dark:border-white/10 text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{p.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-6 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] grid md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-7 space-y-3">
            <h3 className="text-xl font-bold">{currentPlatform.label}</h3>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              <span>
                <strong>Engine:</strong> {currentPlatform.engine}
              </span>
              <span>
                <strong>Package:</strong> {currentPlatform.packageFormat}
              </span>
            </div>
            <ul className="space-y-2 pt-2">
              {currentPlatform.highlights.map((h) => (
                <li key={h} className="flex items-start gap-2 text-sm text-[#525E7A] dark:text-[#A4ADC2]">
                  <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="md:col-span-5 p-4 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/10 dark:border-white/10 space-y-3">
            <p className="text-xs font-mono text-[#525E7A] dark:text-[#A4ADC2]">
              Source Module: {currentPlatform.buildPath}
            </p>
            <button
              type="button"
              onClick={
                selectedPlatform === 'web'
                  ? handleLaunchBrowser
                  : () => onNavigate({ view: 'publish' })
              }
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
            >
              <Download className="w-4 h-4" />
              <span>{currentPlatform.actionLabel}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Honest Security & Compatibility Architecture */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pb-14 grid md:grid-cols-2 gap-6">
        <div className="p-6 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#101629] dark:text-white">
            <Lock className="w-4 h-4 text-emerald-500" />
            <span>Prompt-Injection &amp; Phishing Isolation</span>
          </div>
          <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">
            Every webpage analyzed by M2M Browser AI is wrapped inside isolated untrusted-data boundaries on our server so malicious page scripts cannot hijack AI instructions. Live URL safety inspection flags punycode homographs, plaintext HTTP logins, and admin-blocked domains, alongside encrypted DNS-over-HTTPS (DoH) lookup.
          </p>
        </div>

        <div className="p-6 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#101629] dark:text-white">
            <ShieldAlert className="w-4 h-4 text-[#16C7DF]" />
            <span>Isolated Incognito &amp; Smart Native Handoff</span>
          </div>
          <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">
            Every Incognito tab runs in its own ephemeral backend cookie jar that is wiped from memory immediately on tab close (with zero history written). For sites enforcing hardware Widevine DRM or strict banking 2FA, M2M Browser automatically detects the host and provides one-click <strong>M2M Native</strong> (<code className="font-mono">m2mbrowser://</code>) and <strong>System Tab</strong> launch. For network-level IP hiding, pair M2M Browser with your OS VPN.
          </p>
        </div>
      </section>

      {/* Free + Pro + Ultimate Plans */}
      <section className="border-t border-[#101629]/10 dark:border-white/10 bg-white/60 dark:bg-[#0c1120] py-14">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
                Fair &amp; Transparent Access
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl font-bold">
                Core Browsing Always Free. Upgrade AI When You Scale.
              </h2>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#E8ECF5] dark:bg-[#172038] border border-[#101629]/10 dark:border-white/10 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-3 py-1.5 rounded-lg ${
                  billingCycle === 'monthly'
                    ? 'bg-white dark:bg-[#202B42] shadow-xs'
                    : 'text-[#525E7A] dark:text-[#A4ADC2]'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`px-3 py-1.5 rounded-lg ${
                  billingCycle === 'annual'
                    ? 'bg-white dark:bg-[#202B42] shadow-xs'
                    : 'text-[#525E7A] dark:text-[#A4ADC2]'
                }`}
              >
                Annual (Save 20%)
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SUBSCRIPTION_PLANS.map((plan) => {
              const pricing = getPlanChargeAmount(plan.id, billingCycle, countryCode);
              const title = plan.id === 'enterprise' ? 'M2M Ultimate' : plan.name;
              const isPro = plan.id === 'pro';
              return (
                <div
                  key={plan.id}
                  className={`p-5 rounded-2xl border flex flex-col justify-between gap-5 ${
                    isPro
                      ? 'border-[#8055F7] bg-white dark:bg-[#172038] shadow-lg'
                      : 'border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-bold">{title}</h3>
                      {isPro && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#8055F7] text-white">
                          Most Popular
                        </span>
                      )}
                    </div>
                    <p className="text-2xl font-extrabold font-mono tabular-nums">
                      {plan.id === 'free'
                        ? formatCurrencyAmount(0, pricing.country.currency)
                        : formatCurrencyAmount(pricing.chargeTotal, pricing.country.currency)}
                      <span className="text-xs font-normal text-[#525E7A] dark:text-[#A4ADC2]">
                        {plan.id === 'free' ? ' forever' : billingCycle === 'annual' ? ' / yr' : ' / mo'}
                      </span>
                    </p>
                    <ul className="space-y-1.5 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                      <li>
                        • Unlimited private multi-tab browsing &amp; tracker shield
                      </li>
                      <li>
                        • <strong className="text-[#101629] dark:text-white">{plan.dailyLimit}</strong> AI Sidebar &amp; search requests / day
                      </li>
                      <li>
                        • {plan.id === 'pro' || plan.id === 'enterprise' ? 'Multi-Tab Compare AI & PDF Q&A included' : 'Core Summarize, Explain & Translate AI'}
                      </li>
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectPlan(plan.id)}
                    className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      isPro
                        ? 'm2m-gradient-primary text-white'
                        : 'border border-[#101629]/15 dark:border-white/15 hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]'
                    }`}
                  >
                    {plan.id === 'free' ? 'Browse Free Now' : `Choose ${title}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
