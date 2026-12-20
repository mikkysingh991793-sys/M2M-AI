import { useMemo, useState } from 'react';
import {
  ExternalLink,
  Gamepad2,
  Globe,
  LayoutGrid,
  Play,
  Plus,
  Search,
  Smartphone,
  Trash2,
} from 'lucide-react';
import type { AppRoute } from '../Navbar';
import { STORE_ARTWORK, type StoreListingItem } from '../../store/marketplaceCatalog';
import {
  HUB_GROUPS,
  isExternalHttpUrl,
  launchInM2MBrowser,
  matchesHubGroup,
  resolveStoreIconUrl,
  type HubGroupId,
  type HubPinnedEntry,
} from '../../store/myHubStorage';

interface MyHubSectionProps {
  hubItems: HubPinnedEntry[];
  onRemove: (id: string) => void;
  onOpened: (id: string) => void;
  onAddEssentials: () => void;
  onBrowseStore: (kind: 'app' | 'game') => void;
  onOpenListingById: (id: string) => void;
  onOpenSandbox: (payload: { title: string; gameId: string; launchUrl?: string }) => void;
  onNavigate: (route: AppRoute) => void;
  catalogItems: StoreListingItem[];
}

const DRM_HOST_HINT = /\b(netflix\.com|primevideo\.com|hotstar\.com|spotify\.com)\b/i;

function canRunWebInHub(entry: HubPinnedEntry): boolean {
  return Boolean(
    entry.builtinToolId ||
      entry.builtinGameKey ||
      isExternalHttpUrl(entry.webLaunchUrl) ||
      (entry.kind === 'game' && isExternalHttpUrl(entry.directPackageUrl))
  );
}

export function MyHubSection({
  hubItems,
  onRemove,
  onOpened,
  onAddEssentials,
  onBrowseStore,
  onOpenListingById,
  onOpenSandbox,
  onNavigate,
}: MyHubSectionProps) {
  const [groupFilter, setGroupFilter] = useState<HubGroupId>('all');
  const [filterText, setFilterText] = useState('');
  const [quickLaunchInput, setQuickLaunchInput] = useState('');

  const filteredItems = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return hubItems
      .filter((entry) => {
        if (!matchesHubGroup(entry, groupFilter)) return false;
        if (!q) return true;
        return (
          entry.title.toLowerCase().includes(q) ||
          entry.developerName.toLowerCase().includes(q) ||
          entry.tagline.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.lastOpenedAt || b.pinnedAt) - (a.lastOpenedAt || a.pinnedAt));
  }, [hubItems, groupFilter, filterText]);

  const handlePrimaryLaunch = (entry: HubPinnedEntry) => {
    onOpened(entry.id);

    if (entry.builtinToolId) {
      onNavigate({ view: 'tool', toolId: entry.builtinToolId });
      return;
    }

    if (entry.builtinGameKey) {
      onNavigate({ view: 'games' });
      return;
    }

    if (entry.kind === 'game' && (entry.webLaunchUrl || entry.directPackageUrl)) {
      onOpenSandbox({
        title: entry.title,
        gameId: entry.id,
        launchUrl: entry.webLaunchUrl || entry.directPackageUrl,
      });
      return;
    }

    if (entry.webLaunchUrl && isExternalHttpUrl(entry.webLaunchUrl)) {
      launchInM2MBrowser(entry.webLaunchUrl, onNavigate);
      return;
    }

    const fallbackQuery = `${entry.title} ${entry.kind === 'game' ? 'online game' : 'official website'}`;
    launchInM2MBrowser(
      `https://www.google.com/search?q=${encodeURIComponent(fallbackQuery)}`,
      onNavigate
    );
  };

  const handleQuickLaunchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = quickLaunchInput.trim();
    if (!raw) return;
    const isUrl = /^https?:\/\//i.test(raw) || /^[a-z0-9-]+\.[a-z]{2,}(\/.*)?$/i.test(raw);
    const target = isUrl
      ? /^https?:\/\//i.test(raw)
        ? raw
        : `https://${raw}`
      : `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
    setQuickLaunchInput('');
    launchInM2MBrowser(target, onNavigate);
  };

  const groupCounts = useMemo(() => {
    const counts: Record<HubGroupId, number> = {
      all: hubItems.length,
      apps: 0,
      games: 0,
      movies_shows: 0,
      shopping: 0,
      social_chat: 0,
      music_audio: 0,
      ai_tools: 0,
      finance_bills: 0,
    };
    for (const item of hubItems) {
      for (const g of HUB_GROUPS) {
        if (g.id !== 'all' && matchesHubGroup(item, g.id)) {
          counts[g.id] += 1;
        }
      }
    }
    return counts;
  }, [hubItems]);

  return (
    <div className="space-y-6">
      {/* Unified Hub Hero Banner */}
      <section className="rounded-2xl border border-[#16C7DF]/30 bg-white dark:bg-[#172038] p-6 sm:p-7 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-[11px] font-semibold text-[#0B8294] dark:text-[#16C7DF]">
              M2M One-Hub Launcher · Zero APK Installs · Low Storage Usage
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#101629] dark:text-white">
              My Apps, Games, Shopping &amp; Movies — All in One Place
            </h2>
            <p className="text-xs sm:text-sm text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">
              Save any app or game here instead of installing separate APKs. Each item only wakes up when you click Open inside M2M AI, keeping background storage and idle memory light. (Streaming platforms with DRM or strict banking logins also include a Direct Launch option.)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onAddEssentials}
              className="min-h-[42px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Popular Essentials</span>
            </button>
            <button
              type="button"
              onClick={() => onBrowseStore('app')}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-xs font-semibold text-[#101629] dark:text-white whitespace-nowrap"
            >
              Browse Store
            </button>
          </div>
        </div>

        {/* Quick Open Any Website / Show / Store inside M2M Browser */}
        <form onSubmit={handleQuickLaunchSubmit} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#101629]/8 dark:border-white/8">
          <div className="relative flex-1">
            <Globe className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={quickLaunchInput}
              onChange={(e) => setQuickLaunchInput(e.target.value)}
              placeholder="Open any website, movie, show, or store inside M2M (e.g. flipkart.com, youtube.com, movies)..."
              aria-label="Open any site inside M2M Browser"
              className="w-full min-h-[42px] pl-10 pr-4 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#16C7DF]"
            />
          </div>
          <button
            type="submit"
            className="min-h-[42px] px-4 py-2 rounded-xl border border-[#16C7DF]/40 bg-[#16C7DF]/10 text-[#0B8294] dark:text-[#7CE8F7] text-xs font-bold whitespace-nowrap"
          >
            Open in M2M
          </button>
        </form>
      </section>

      {/* Filter & Search Bar */}
      <div className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter your saved apps, games, shopping & shows..."
              aria-label="Filter My Hub"
              className="w-full min-h-[40px] pl-10 pr-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
            />
          </div>
          <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] tabular-nums">
            {hubItems.length} pinned · 0 MB APK storage used on device
          </p>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {HUB_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGroupFilter(g.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                groupFilter === g.id
                  ? 'm2m-gradient-primary text-white'
                  : 'bg-[#F6F8FC] dark:bg-[#101629] text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
              }`}
            >
              {g.label} ({groupCounts[g.id]})
            </button>
          ))}
        </div>
      </div>

      {/* Empty State */}
      {hubItems.length === 0 ? (
        <div className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#16C7DF]/12 text-[#0B8294] dark:text-[#16C7DF] flex items-center justify-center mx-auto">
            <LayoutGrid className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-base font-bold text-[#101629] dark:text-white">
              Your M2M Hub is empty
            </h3>
            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">
              Click <strong>+ My Hub</strong> on any app or game in the store, or load our starter pack with YouTube, JioHotstar, Netflix, Instagram, WhatsApp, Flipkart, Meesho, Spotify, ChatGPT, and instant games.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onAddEssentials}
              className="min-h-[42px] px-5 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold"
            >
              Load 16 Popular Essentials
            </button>
            <button
              type="button"
              onClick={() => onBrowseStore('game')}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#101629]/15 dark:border-white/15 text-xs font-semibold"
            >
              Explore Games Store
            </button>
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-8 text-center space-y-2.5">
          <p className="text-sm font-semibold">No saved items match this filter.</p>
          <button
            type="button"
            onClick={() => {
              setGroupFilter('all');
              setFilterText('');
            }}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] text-xs font-semibold"
          >
            Show All Saved Items
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredItems.map((entry) => {
            const hasWebInHub = canRunWebInHub(entry);
            const isDrmSite = Boolean(entry.webLaunchUrl && DRM_HOST_HINT.test(entry.webLaunchUrl));
            const primaryLabel = entry.builtinToolId
              ? 'Open Tool'
              : entry.builtinGameKey
                ? 'Play Now'
                : entry.kind === 'game' && (entry.webLaunchUrl || entry.directPackageUrl)
                  ? 'Play Sandbox'
                  : isExternalHttpUrl(entry.webLaunchUrl)
                    ? 'Open in M2M'
                    : 'Search in M2M';

            return (
              <article
                key={entry.id}
                className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] hover:border-[#8055F7]/45 dark:hover:border-[#16C7DF]/45 p-4 flex flex-col justify-between gap-4 transition-all"
              >
                <div
                  className="flex items-start gap-3.5 cursor-pointer"
                  onClick={() => onOpenListingById(entry.id)}
                >
                  <img
                    src={resolveStoreIconUrl(entry)}
                    alt={entry.title}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (img.dataset.fallbackApplied === '1') return;
                      img.dataset.fallbackApplied = '1';
                      img.src = STORE_ARTWORK.appTile;
                    }}
                    className="w-14 h-14 rounded-2xl object-cover border border-[#101629]/10 dark:border-white/10 shrink-0 bg-white dark:bg-[#101629]"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">
                      <span className="truncate font-medium">
                        {entry.kind === 'game' ? 'Game' : 'App'} · {hasWebInHub ? 'Runs on demand' : 'Mobile / Web'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemove(entry.id);
                        }}
                        aria-label={`Remove ${entry.title} from My Hub`}
                        className="p-1 text-[#525E7A] hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <h3 className="text-sm font-bold text-[#101629] dark:text-white truncate">
                      {entry.title}
                    </h3>
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] line-clamp-1">
                      {entry.tagline}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#101629]/8 dark:border-white/8">
                  <button
                    type="button"
                    onClick={() => handlePrimaryLaunch(entry)}
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl m2m-gradient-primary text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    {entry.kind === 'game' ? (
                      <Gamepad2 className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>{primaryLabel}</span>
                  </button>

                  {isExternalHttpUrl(entry.webLaunchUrl) && (isDrmSite || !entry.builtinToolId) && (
                    <a
                      href={entry.webLaunchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onOpened(entry.id)}
                      title={isDrmSite ? 'Open directly for DRM playback' : 'Open directly in browser tab'}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[11px] font-semibold text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>Direct</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}

                  {(entry.playStoreUrl || entry.playStoreSearchUrl) && !isExternalHttpUrl(entry.webLaunchUrl) && (
                    <a
                      href={entry.playStoreUrl || entry.playStoreSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onOpened(entry.id)}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-emerald-600/35 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Smartphone className="w-3 h-3" />
                      <span>Play</span>
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
