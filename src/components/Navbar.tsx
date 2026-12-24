import { useState } from 'react';
import { LayoutGrid, Menu, Moon, Search, Smartphone, Sun, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './PWAInstallBanner';
import { AppDownloadShareModal } from './AppDownloadShareModal';

export type AppRoute =
  | { view: 'home' }
  | { view: 'browser_portal' }
  | { view: 'tool'; toolId: string }
  | { view: 'games' }
  | { view: 'store'; initialTab?: 'apps' | 'games' }
  | { view: 'developer' }
  | { view: 'workspace' }
  | { view: 'open_studio' }
  | { view: 'dashboard' }
  | { view: 'billing'; preselectPlan?: 'basic' | 'pro' | 'enterprise'; preselectCycle?: 'monthly' | 'annual' }
  | { view: 'admin' }
  | { view: 'privacy' }
  | { view: 'terms' }
  | { view: 'refund' }
  | { view: 'cancellation' }
  | { view: 'about' }
  | { view: 'contact' }
  | { view: 'publish' };

interface NavbarProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onOpenSearch?: () => void;
  onOpenApp?: () => void;
}

export function Navbar({ onNavigate, onOpenAuth, onOpenSearch, onOpenApp }: NavbarProps) {
  const { firebaseUser, isVerified, isAdmin } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const scrollToSection = (id: string) => {
    setMobileOpen(false);
    onNavigate({ view: 'home' });
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const focusGlobalSearch = () => {
    setMobileOpen(false);
    if (onOpenSearch) {
      onOpenSearch();
      return;
    }
    onNavigate({ view: 'home' });
    setTimeout(() => {
      const input = document.getElementById('m2m-global-tool-search') as HTMLInputElement | null;
      if (input) {
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        input.focus();
      }
    }, 80);
  };

  return (
    <>
      <header className="sticky top-0 z-40 h-16 border-b border-[#101629]/10 dark:border-white/10 bg-white/88 dark:bg-[#101629]/88 backdrop-blur-xl transition-colors">
        <div className="max-w-[1240px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Zone 1: Brand Wordmark + Tagline */}
          <button
            type="button"
            onClick={() => onNavigate({ view: 'home' })}
            className="text-left focus-visible:outline-2 focus-visible:outline-[#8055F7] rounded-md whitespace-nowrap shrink-0"
          >
            <BrandMark showTagline />
          </button>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#525E7A] dark:text-[#A4ADC2]">
            <button
              type="button"
              onClick={() => scrollToSection('tools')}
              className="hover:text-[#101629] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              AI Ecosystem
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'open_studio' })}
              className="font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:opacity-85 transition-opacity whitespace-nowrap shrink-0"
            >
              Open Studio
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'store', initialTab: 'apps' })}
              className="font-semibold text-[#101629] dark:text-white hover:text-[#8055F7] dark:hover:text-[#16C7DF] transition-colors whitespace-nowrap shrink-0"
            >
              App Store
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'games' })}
              className="font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:opacity-85 transition-opacity whitespace-nowrap shrink-0"
            >
              Games Hub
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'browser_portal' })}
              className="font-semibold text-[#2563EB] dark:text-[#16C7DF] hover:opacity-85 transition-opacity whitespace-nowrap shrink-0"
            >
              M2M Browser
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'developer' })}
              className="hover:text-[#101629] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Developers
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'workspace' })}
              className="hover:text-[#101629] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Google Apps
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('pricing')}
              className="hover:text-[#101629] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'dashboard' })}
              className="hover:text-[#101629] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Dashboard
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate({ view: 'admin' })}
                className="text-[#8055F7] dark:text-[#16C7DF] font-semibold hover:opacity-80 transition-opacity whitespace-nowrap shrink-0"
              >
                Admin
              </button>
            )}
          </nav>

          {/* Zone 3: Quick Search, Theme, Mobile App & Account Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={focusGlobalSearch}
              aria-label="Search all AI tools"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#101629]/12 dark:border-white/12 bg-[#E8ECF5]/60 dark:bg-[#202B42]/70 text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Search Tools</span>
            </button>

            {onOpenApp && (
              <button
                type="button"
                onClick={onOpenApp}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#8055F7]/30 bg-[#8055F7]/10 text-[#6A3EE8] dark:text-[#C5B0FF] hover:bg-[#8055F7]/18 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Open App</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#16C7DF]/35 bg-[#16C7DF]/10 text-[#0B8294] dark:text-[#7CE8F7] hover:bg-[#16C7DF]/18 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Phone App / APK</span>
            </button>

            <span className="hidden xl:inline-flex">
              <PWAInstallButton compact />
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2 rounded-lg text-[#525E7A] dark:text-[#A4ADC2] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] hover:text-[#101629] dark:hover:text-white transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {firebaseUser && isVerified ? (
              <button
                type="button"
                onClick={() => onNavigate({ view: 'tool', toolId: 'chat' })}
                className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg m2m-gradient-primary text-white hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 shadow-sm"
              >
                Open Workspace
              </button>
            ) : (
              <div className="hidden sm:flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-3 py-2 text-xs sm:text-sm font-semibold text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg m2m-gradient-primary text-white hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 shadow-sm"
                >
                  Get Started
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 rounded-lg text-[#101629] dark:text-white hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] transition-colors"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileOpen && (
          <div className="lg:hidden border-b border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] px-4 py-4 space-y-1.5 shadow-xl">
            {onOpenApp && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenApp();
                }}
                className="flex items-center gap-2 w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold m2m-gradient-primary text-white"
              >
                <LayoutGrid className="w-4 h-4" />
                <span>Switch to Mobile App View (All 18 Tools)</span>
              </button>
            )}
            <button
              type="button"
              onClick={focusGlobalSearch}
              className="flex items-center gap-2 w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#101629] dark:text-white hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
            >
              <Search className="w-4 h-4 text-[#8055F7]" />
              <span>Search AI Tools</span>
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('tools')}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#101629] dark:text-[#E8ECF5] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
            >
              AI Ecosystem
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigate({ view: 'open_studio' });
              }}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
            >
              Open Creation Studio (Zero API Keys)
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setShareOpen(true);
              }}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-[#0B8294] dark:text-[#16C7DF] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
            >
              Phone App, APK &amp; Share
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigate({ view: 'store', initialTab: 'apps' });
              }}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-[#101629] dark:text-white hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
            >
              M2M App Store &amp; Google Play Directory
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigate({ view: 'games' });
              }}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
            >
              M2M Games Hub (2D, 3D &amp; Multiplayer)
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigate({ view: 'developer' });
              }}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-[#0B8294] dark:text-[#16C7DF] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
            >
              Developer Console (₹49 / $0.99 Publish)
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigate({ view: 'workspace' });
              }}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#101629] dark:text-[#E8ECF5] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
            >
              Google Workspace Apps
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('pricing')}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#101629] dark:text-[#E8ECF5] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('contact')}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#101629] dark:text-[#E8ECF5] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
            >
              Contact
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigate({ view: 'dashboard' });
              }}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#101629] dark:text-[#E8ECF5] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
            >
              Dashboard
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onNavigate({ view: 'admin' });
                }}
                className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
              >
                Admin Console
              </button>
            )}
            {(!firebaseUser || !isVerified) && (
              <div className="pt-3 flex gap-2 border-t border-[#101629]/10 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenAuth('login');
                  }}
                  className="flex-1 py-2.5 text-sm font-semibold rounded-lg border border-[#101629]/15 dark:border-white/15 text-[#101629] dark:text-white"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenAuth('signup');
                  }}
                  className="flex-1 py-2.5 text-sm font-semibold rounded-lg m2m-gradient-primary text-white"
                >
                  Register Free
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      <AppDownloadShareModal isOpen={shareOpen} onClose={() => setShareOpen(false)} />
    </>
  );
}
