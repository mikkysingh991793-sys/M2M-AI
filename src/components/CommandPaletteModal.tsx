import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CreditCard,
  Gamepad2,
  Home,
  Layers,
  LayoutDashboard,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { AI_TOOLS, type AiToolDefinition } from '../data/tools';
import { getEcosystemCategoryForTool, getProductTheme } from '../data/designSystem';
import { useTheme } from '../context/ThemeContext';
import { ToolIcon } from './BrandMark';
import type { AppRoute } from './Navbar';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (route: AppRoute) => void;
}

type CommandEntry =
  | {
      kind: 'tool';
      id: string;
      title: string;
      subtitle: string;
      keywords: string;
      toolId: AiToolDefinition['id'];
    }
  | {
      kind: 'route';
      id: string;
      title: string;
      subtitle: string;
      keywords: string;
      route: AppRoute;
      icon: 'home' | 'dashboard' | 'workspace' | 'billing' | 'games';
    }
  | {
      kind: 'theme';
      id: string;
      title: string;
      subtitle: string;
      keywords: string;
    };

export function CommandPaletteModal({
  isOpen,
  onClose,
  onNavigate,
}: CommandPaletteModalProps) {
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const allEntries = useMemo<CommandEntry[]>(() => {
    const routeEntries: CommandEntry[] = [
      {
        kind: 'route',
        id: 'nav-home',
        title: 'M2M AI Home Ecosystem',
        subtitle: 'Overview, categories, featured tools & pricing',
        keywords: 'home landing overview pricing',
        route: { view: 'home' },
        icon: 'home',
      },
      {
        kind: 'route',
        id: 'nav-store',
        title: 'M2M App Store & Games Store',
        subtitle: 'Apps, Games, APK/Web/PC downloads & Google Play Verified Directory',
        keywords: 'store app store games store google play apk android ios pc download',
        route: { view: 'store', initialTab: 'apps' },
        icon: 'games',
      },
      {
        kind: 'route',
        id: 'nav-developer',
        title: 'M2M Developer Console',
        subtitle: 'One-time ₹49 / $0.99 registration, publish apps & games, updates & admin queue',
        keywords: 'developer console publish upload apk aab web game studio 49 0.99',
        route: { view: 'developer' },
        icon: 'workspace',
      },
      {
        kind: 'route',
        id: 'nav-games',
        title: 'M2M Games Hub',
        subtitle: 'Phaser 2D, Three.js 3D, Chess Multiplayer, Developer Studio',
        keywords: 'games hub gaming phaser threejs 3d chess arcade kids puzzle developer',
        route: { view: 'games' },
        icon: 'games',
      },
      {
        kind: 'route',
        id: 'nav-dashboard',
        title: 'User Dashboard',
        subtitle: 'Favorites, recent tools, quota & saved threads',
        keywords: 'dashboard account profile quota usage',
        route: { view: 'dashboard' },
        icon: 'dashboard',
      },
      {
        kind: 'route',
        id: 'nav-workspace',
        title: 'Google Workspace Hub',
        subtitle: 'Drive, Sheets, Slides, Tasks, Contacts & Gmail',
        keywords: 'google drive sheets slides gmail tasks contacts',
        route: { view: 'workspace' },
        icon: 'workspace',
      },
      {
        kind: 'route',
        id: 'nav-billing',
        title: 'Plans & Billing',
        subtitle: 'Manage plans, currencies, UPI & cards',
        keywords: 'billing plans upgrade subscription pricing',
        route: { view: 'billing' },
        icon: 'billing',
      },
      {
        kind: 'theme',
        id: 'action-theme',
        title: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        subtitle: 'Toggle M2M AI global visual appearance',
        keywords: 'theme dark light mode appearance',
      },
    ];

    const toolEntries: CommandEntry[] = AI_TOOLS.map((tool) => {
      const cat = getEcosystemCategoryForTool(tool.id);
      return {
        kind: 'tool',
        id: `tool-${tool.id}`,
        title: tool.name,
        subtitle: `${cat.name} · ${tool.categoryLabel}`,
        keywords: `${tool.name} ${tool.shortName} ${tool.categoryLabel} ${cat.name} ${tool.description}`,
        toolId: tool.id,
      };
    });

    return [...toolEntries, ...routeEntries];
  }, [theme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries;
    return allEntries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(q) ||
        entry.subtitle.toLowerCase().includes(q) ||
        entry.keywords.toLowerCase().includes(q)
    );
  }, [allEntries, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const executeEntry = (entry: CommandEntry) => {
    if (entry.kind === 'tool') {
      onNavigate({ view: 'tool', toolId: entry.toolId });
    } else if (entry.kind === 'route') {
      onNavigate(entry.route);
    } else {
      toggleTheme();
    }
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        executeEntry(filtered[selectedIndex]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-[#101629]/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="M2M AI Quick Search"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[#101629]/12 dark:border-white/15 bg-white dark:bg-[#172038] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#101629]/10 dark:border-white/10">
          <Search className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any of 18 workspaces, Dashboard, Billing, or Theme..."
            aria-label="Quick search M2M AI workspaces"
            className="flex-1 bg-transparent text-sm text-[#101629] dark:text-white placeholder:text-[#525E7A]/70 dark:placeholder:text-[#A4ADC2]/70 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick search"
            className="p-1 rounded-lg text-[#525E7A] dark:text-[#A4ADC2] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              No matching M2M AI tools or pages for "{query}".
            </p>
          ) : (
            filtered.map((entry, idx) => {
              const isSelected = idx === selectedIndex;
              const pTheme = entry.kind === 'tool' ? getProductTheme(entry.toolId) : null;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => executeEntry(entry)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                    isSelected
                      ? 'bg-[#8055F7]/12 dark:bg-[#8055F7]/22 text-[#101629] dark:text-white'
                      : 'text-[#525E7A] dark:text-[#A4ADC2] hover:bg-[#F6F8FC] dark:hover:bg-[#202B42]/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        pTheme
                          ? `${pTheme.iconBgClass} ${pTheme.iconTextClass}`
                          : 'bg-[#E8ECF5] dark:bg-[#202B42] text-[#8055F7] dark:text-[#16C7DF]'
                      }`}
                    >
                      {entry.kind === 'tool' ? (
                        <ToolIcon toolId={entry.toolId} className="w-4 h-4" />
                      ) : entry.kind === 'theme' ? (
                        theme === 'dark' ? (
                          <Sun className="w-4 h-4" />
                        ) : (
                          <Moon className="w-4 h-4" />
                        )
                      ) : entry.icon === 'home' ? (
                        <Home className="w-4 h-4" />
                      ) : entry.icon === 'games' ? (
                        <Gamepad2 className="w-4 h-4" />
                      ) : entry.icon === 'dashboard' ? (
                        <LayoutDashboard className="w-4 h-4" />
                      ) : entry.icon === 'workspace' ? (
                        <Layers className="w-4 h-4" />
                      ) : (
                        <CreditCard className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-[#101629] dark:text-white truncate">
                        {entry.title}
                      </p>
                      <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2] truncate">
                        {entry.subtitle}
                      </p>
                    </div>
                  </div>
                  <ArrowRight
                    className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
                      isSelected ? 'opacity-100 text-[#8055F7] dark:text-[#16C7DF]' : 'opacity-40'
                    }`}
                  />
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#101629] flex items-center justify-between text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">
          <span>↑↓ Navigate · Enter Open · Esc Close</span>
          <span className="font-mono">Ctrl / Cmd + K</span>
        </div>
      </div>
    </div>
  );
}
