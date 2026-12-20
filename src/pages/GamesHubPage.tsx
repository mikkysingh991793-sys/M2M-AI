import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Code2,
  ExternalLink,
  Gamepad2,
  History,
  Play,
  Scale,
  Search,
  Shield,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  BUILTIN_OFFICIAL_GAMES,
  GAME_CATEGORIES,
  NON_MONETARY_ACHIEVEMENTS,
  engineDisplayLabel,
  matchesGameCategory,
  type AgeRating,
  type GameCategoryId,
  type GamesHubItem,
} from '../games/gamesCatalog';
import {
  DEFAULT_GAMES_PLATFORM_CONFIG,
  fetchGamesPlatformConfig,
  fetchUserGameProgressMap,
  subscribeApprovedCommunityGames,
  toggleUserGameFavorite,
  type GamesPlatformConfig,
  type UserGameProgressRecord,
} from '../lib/gamesFirestoreService';
import { AdSlotBanner, InterstitialBreakModal } from '../games/components/AdSlotBanner';
import { GamePlayerView } from '../games/components/GamePlayerView';
import { DeveloperStudioPanel } from '../games/components/DeveloperStudioPanel';
import { GamesAdminPanel } from '../games/components/GamesAdminPanel';
import { GamesComplianceModal } from '../games/components/GamesComplianceModal';

interface GamesHubPageProps {
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

type HubSectionTab = 'catalog' | 'library' | 'developer' | 'admin';

export function GamesHubPage({ onOpenAuth }: GamesHubPageProps) {
  const { firebaseUser, isAdmin, isVerified } = useAuth();
  const [activeTab, setActiveTab] = useState<HubSectionTab>('catalog');
  const [selectedCategory, setSelectedCategory] = useState<'all' | GameCategoryId>('all');
  const [ageFilter, setAgeFilter] = useState<'all' | AgeRating>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(12);

  const [communityGames, setCommunityGames] = useState<GamesHubItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [lastLiveGameUpdate, setLastLiveGameUpdate] = useState<string | null>(null);
  const [progressMap, setProgressMap] = useState<Record<string, UserGameProgressRecord>>({});
  const [platformConfig, setPlatformConfig] = useState<GamesPlatformConfig>({
    ...DEFAULT_GAMES_PLATFORM_CONFIG,
  });

  const [activeGame, setActiveGame] = useState<GamesHubItem | null>(null);
  const [pendingInterstitialGame, setPendingInterstitialGame] = useState<GamesHubItem | null>(null);
  const lastInterstitialAtRef = useRef<number>(0);
  const [complianceOpen, setComplianceOpen] = useState(false);

  const loadCatalogAndConfig = useCallback(async () => {
    try {
      const cfg = await fetchGamesPlatformConfig().catch(() => ({ ...DEFAULT_GAMES_PLATFORM_CONFIG }));
      setPlatformConfig(cfg);
    } catch {
      // Keep default config
    }
  }, []);

  useEffect(() => {
    setCatalogLoading(true);
    const unsubscribe = subscribeApprovedCommunityGames(
      (approved, newlyAddedCount) => {
        setCommunityGames(approved);
        setCatalogLoading(false);
        if (newlyAddedCount > 0) {
          setLastLiveGameUpdate(
            `${newlyAddedCount} new approved ${newlyAddedCount === 1 ? 'game' : 'games'} synced live`
          );
        }
      },
      () => {
        setCatalogLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const loadUserProgress = useCallback(async () => {
    if (!firebaseUser || !isVerified) {
      setProgressMap({});
      return;
    }
    try {
      const map = await fetchUserGameProgressMap(firebaseUser.uid);
      setProgressMap(map);
    } catch {
      setProgressMap({});
    }
  }, [firebaseUser, isVerified]);

  useEffect(() => {
    void loadCatalogAndConfig();
  }, [loadCatalogAndConfig]);

  useEffect(() => {
    void loadUserProgress();
  }, [loadUserProgress]);

  const allGames = useMemo(() => {
    const merged = new Map<string, GamesHubItem>();
    for (const item of BUILTIN_OFFICIAL_GAMES) {
      merged.set(item.id, item);
    }
    for (const ext of communityGames) {
      if (ext.status === 'approved') {
        merged.set(ext.id, ext);
      }
    }
    return Array.from(merged.values());
  }, [communityGames]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allGames.filter((g) => {
      if (!matchesGameCategory(g, selectedCategory)) return false;
      if (ageFilter !== 'all' && g.ageRating !== ageFilter) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        g.developerName.toLowerCase().includes(q) ||
        engineDisplayLabel(g.engine).toLowerCase().includes(q)
      );
    });
  }, [allGames, selectedCategory, ageFilter, searchQuery]);

  const paginatedGames = useMemo(
    () => filteredGames.slice(0, visibleLimit),
    [filteredGames, visibleLimit]
  );

  const favoriteGames = useMemo(
    () => allGames.filter((g) => progressMap[g.id]?.isFavorite),
    [allGames, progressMap]
  );

  const recentlyPlayedGames = useMemo(
    () =>
      allGames
        .filter((g) => (progressMap[g.id]?.playCount ?? 0) > 0)
        .sort(
          (a, b) =>
            (progressMap[b.id]?.lastPlayedAt?.toMillis() ?? 0) -
            (progressMap[a.id]?.lastPlayedAt?.toMillis() ?? 0)
        ),
    [allGames, progressMap]
  );

  const unlockedAchievements = useMemo(() => {
    const ids = new Set<string>();
    Object.values(progressMap).forEach((rec) => {
      (rec.achievementsCsv || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((id) => ids.add(id));
    });
    return ids;
  }, [progressMap]);

  const launchGame = (game: GamesHubItem) => {
    const now = Date.now();
    const cooldownMs = Math.max(30, platformConfig.interstitialCooldownSec) * 1000;
    const shouldShowBreak =
      platformConfig.adsEnabled &&
      Boolean(platformConfig.adsensePublisherId) &&
      lastInterstitialAtRef.current > 0 &&
      now - lastInterstitialAtRef.current >= cooldownMs;

    if (shouldShowBreak) {
      lastInterstitialAtRef.current = now;
      setPendingInterstitialGame(game);
      return;
    }

    if (lastInterstitialAtRef.current === 0) {
      lastInterstitialAtRef.current = now;
    }
    setActiveGame(game);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleCardFav = async (e: React.MouseEvent, game: GamesHubItem) => {
    e.stopPropagation();
    if (!firebaseUser || !isVerified) {
      onOpenAuth('login');
      return;
    }
    const current = Boolean(progressMap[game.id]?.isFavorite);
    await toggleUserGameFavorite({
      userId: firebaseUser.uid,
      gameId: game.id,
      gameTitle: game.title,
      nextFavorite: !current,
    });
    await loadUserProgress();
  };

  if (activeGame) {
    return (
      <div className="min-h-full bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white p-4 sm:p-6">
        <div className="max-w-[1280px] mx-auto">
          <GamePlayerView
            game={activeGame}
            config={platformConfig}
            userProgress={progressMap[activeGame.id]}
            onBack={() => setActiveGame(null)}
            onProgressUpdated={() => void loadUserProgress()}
            onOpenAuth={onOpenAuth}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white pb-12">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-5 space-y-6">
        {/* Futuristic 3-Color Gaming Hub Hero */}
        <section className="relative rounded-2xl overflow-hidden border border-[#8055F7]/30 bg-[#101629] text-white shadow-2xl">
          <img
            src="/src/assets/images/games_hub_hero_1797509670721.jpg"
            alt="M2M Games Hub futuristic arena"
            loading="eager"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
          <div className="relative p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 bg-gradient-to-r from-[#101629]/95 via-[#101629]/85 to-[#172038]/80">
            <div className="space-y-2.5 max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#16C7DF]">
                M2M Games Hub · Phaser 2D · Three.js 3D · WebSocket Multiplayer · Unity Sandbox
              </p>
              <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight">
                Play Free Skill, Strategy &amp; 3D Games Across Every Screen
              </h1>
              <p className="text-xs sm:text-sm text-[#A4ADC2] leading-relaxed">
                100% Free-to-Play entertainment supported by policy-compliant non-intrusive ads. Strictly zero real-money gaming, zero gambling, and child-safe 3+ protection.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => launchGame(allGames[0])}
                className="min-h-[44px] px-5 py-2.5 rounded-xl m2m-gradient-primary text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-lg"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>Quick Play: StarBlaster 2D</span>
              </button>
              <button
                type="button"
                onClick={() => setComplianceOpen(true)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-white/20 bg-[#172038]/90 hover:bg-[#202B42] text-xs font-semibold inline-flex items-center gap-2"
              >
                <Scale className="w-4 h-4 text-[#16C7DF]" />
                <span>Safe-Play &amp; Legal</span>
              </button>
            </div>
          </div>
        </section>

        {/* Primary Hub Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-[#E8ECF5] dark:bg-[#172038] border border-[#101629]/10 dark:border-white/10">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                activeTab === 'catalog'
                  ? 'm2m-gradient-primary text-white'
                  : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
              <span>Play Catalog ({allGames.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('library')}
              className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                activeTab === 'library'
                  ? 'm2m-gradient-primary text-white'
                  : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>My Library &amp; Achievements</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('developer')}
              className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                activeTab === 'developer'
                  ? 'm2m-gradient-primary text-white'
                  : 'text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
              }`}
            >
              <Code2 className="w-4 h-4" />
              <span>Developer Studio</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                  activeTab === 'admin'
                    ? 'm2m-gradient-primary text-white'
                    : 'text-[#8055F7] dark:text-[#16C7DF]'
                }`}
              >
                <Shield className="w-4 h-4" />
                <span>Admin Console</span>
              </button>
            )}
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
            <span>
              {lastLiveGameUpdate || 'Real-Time Catalog Sync · Zero Real-Money Stakes'}
            </span>
          </span>
        </div>

        {/* Maintenance banner if enabled */}
        {platformConfig.maintenanceMode && !isAdmin ? (
          <div className="p-8 rounded-2xl border border-amber-500/35 bg-white dark:bg-[#172038] text-center space-y-2">
            <h2 className="font-display text-lg font-bold">M2M Games Hub Scheduled Maintenance</h2>
            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              Administrators are currently updating platform packages. Please check back shortly.
            </p>
          </div>
        ) : activeTab === 'developer' ? (
          <DeveloperStudioPanel publishedCatalog={allGames} onOpenAuth={onOpenAuth} />
        ) : activeTab === 'admin' ? (
          <GamesAdminPanel
            onCatalogUpdated={() => void loadCatalogAndConfig()}
            onConfigUpdated={(next) => setPlatformConfig(next)}
          />
        ) : activeTab === 'library' ? (
          <div className="space-y-6">
            {!firebaseUser || !isVerified ? (
              <div className="p-8 rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-center space-y-3">
                <p className="text-sm font-bold">Sign in to sync Favorites, Game History &amp; Achievements</p>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl m2m-gradient-primary text-white text-xs font-bold"
                >
                  Sign In Free
                </button>
              </div>
            ) : (
              <>
                <div className="grid md:grid-cols-2 gap-5">
                  <section className="rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-5 space-y-3">
                    <h3 className="font-display text-sm font-bold flex items-center gap-2">
                      <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                      <span>Favorite Games ({favoriteGames.length})</span>
                    </h3>
                    {favoriteGames.length === 0 ? (
                      <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                        Star any game card in the catalog to pin it here.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {favoriteGames.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => launchGame(g)}
                            className="w-full p-3 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] flex items-center justify-between text-left hover:border-[#16C7DF] border border-transparent text-xs"
                          >
                            <span className="font-bold">{g.title}</span>
                            <span className="text-[#16C7DF] font-semibold">Play →</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-5 space-y-3">
                    <h3 className="font-display text-sm font-bold flex items-center gap-2">
                      <History className="w-4 h-4 text-[#16C7DF]" />
                      <span>Recently Played &amp; History ({recentlyPlayedGames.length})</span>
                    </h3>
                    {recentlyPlayedGames.length === 0 ? (
                      <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                        Complete any game session to track play history and personal high scores.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {recentlyPlayedGames.map((g) => {
                          const rec = progressMap[g.id];
                          return (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => launchGame(g)}
                              className="w-full p-3 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] flex items-center justify-between text-left text-xs"
                            >
                              <div>
                                <p className="font-bold">{g.title}</p>
                                <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">
                                  {rec.playCount} plays · Best {rec.bestScore.toLocaleString()}
                                </p>
                              </div>
                              <span className="text-[#8055F7] dark:text-[#16C7DF] font-semibold">Resume</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>

                <section className="rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-5 space-y-3">
                  <h3 className="font-display text-sm font-bold">
                    Skill Achievements ({unlockedAchievements.size}/{NON_MONETARY_ACHIEVEMENTS.length}) · Virtual Recognition Only
                  </h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {NON_MONETARY_ACHIEVEMENTS.map((ach) => {
                      const unlocked = unlockedAchievements.has(ach.id);
                      return (
                        <div
                          key={ach.id}
                          className={`p-3.5 rounded-xl border text-xs ${
                            unlocked
                              ? 'border-emerald-500/40 bg-emerald-500/10'
                              : 'border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#101629]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <strong className="text-[#101629] dark:text-white">{ach.title}</strong>
                            <span className={unlocked ? 'text-emerald-500 font-bold' : 'text-[#525E7A]'}>
                              {unlocked ? 'Earned' : 'Locked'}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">
                            {ach.description}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            )}
          </div>
        ) : (
          /* Catalog View */
          <div className="space-y-5">
            {/* Search & Age Rating Controls */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleLimit(12);
                  }}
                  placeholder="Search games by title, Phaser 2D, Three.js 3D, Chess, Kids..."
                  aria-label="Search M2M Games Hub"
                  className="w-full min-h-[44px] pl-10 pr-10 py-2 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#16C7DF]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear game search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#525E7A] dark:text-[#A4ADC2]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <select
                value={ageFilter}
                onChange={(e) => setAgeFilter(e.target.value as 'all' | AgeRating)}
                aria-label="Filter games by age rating"
                className="min-h-[44px] px-3.5 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-xs font-semibold"
              >
                <option value="all">All Ages (3+ to 18+)</option>
                <option value="3+">3+ Kids &amp; Family Safe</option>
                <option value="7+">7+ Rated</option>
                <option value="12+">12+ Rated</option>
                <option value="16+">16+ Rated</option>
              </select>
            </div>

            {/* 12 Category Filter Rail */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  selectedCategory === 'all'
                    ? 'm2m-gradient-primary text-white border-transparent'
                    : 'bg-white dark:bg-[#172038] border-[#101629]/12 dark:border-white/12 text-[#525E7A] dark:text-[#A4ADC2]'
                }`}
              >
                All Categories ({allGames.length})
              </button>
              {GAME_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    selectedCategory === cat.id
                      ? 'm2m-gradient-primary text-white border-transparent'
                      : 'bg-white dark:bg-[#172038] border-[#101629]/12 dark:border-white/12 text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {/* Loading Skeletons when fetching live community catalog */}
            {catalogLoading && communityGames.length === 0 && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-56 rounded-2xl bg-[#E8ECF5] dark:bg-[#172038] border border-white/10"
                  />
                ))}
              </div>
            )}

            {/* Game Cards Grid */}
            {paginatedGames.length === 0 ? (
              <div className="p-8 rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-center space-y-3">
                <p className="text-sm text-[#525E7A] dark:text-[#A4ADC2]">
                  No instant-play browser games matched your current filters.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('all');
                      setAgeFilter('all');
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold"
                  >
                    Reset Filters
                  </button>
                  <a
                    href={
                      searchQuery.trim()
                        ? `https://play.google.com/store/search?q=${encodeURIComponent(searchQuery.trim())}&c=games`
                        : 'https://play.google.com/store/games'
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-emerald-600/35 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>Search Google Play Games</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {paginatedGames.map((game) => {
                  const isFav = Boolean(progressMap[game.id]?.isFavorite);
                  const best = progressMap[game.id]?.bestScore ?? 0;
                  return (
                    <article
                      key={game.id}
                      onClick={() => launchGame(game)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          launchGame(game);
                        }
                      }}
                      className="group rounded-2xl overflow-hidden border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] hover:border-[#16C7DF]/60 transition-all cursor-pointer flex flex-col shadow-sm hover:shadow-xl"
                    >
                      <div className="relative h-44 bg-[#101629] overflow-hidden">
                        <img
                          src={game.thumbnailUrl}
                          alt={game.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 opacity-90"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#101629] via-transparent to-transparent" />

                        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-[#101629]/90 border border-[#16C7DF]/40 text-[11px] font-bold text-[#16C7DF]">
                            {engineDisplayLabel(game.engine)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => void handleToggleCardFav(e, game)}
                            aria-label={isFav ? `Unfavorite ${game.title}` : `Favorite ${game.title}`}
                            className="w-9 h-9 rounded-xl bg-[#101629]/85 flex items-center justify-center text-white hover:text-amber-400"
                          >
                            <Star className={`w-4 h-4 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`} />
                          </button>
                        </div>

                        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] text-white font-semibold">
                          <span>Rated {game.ageRating}</span>
                          {best > 0 && (
                            <span className="font-mono text-[#16C7DF]">
                              Best: {best.toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div>
                          <h2 className="font-display text-base font-bold text-[#101629] dark:text-white group-hover:text-[#8055F7] dark:group-hover:text-[#16C7DF] transition-colors">
                            {game.title}
                          </h2>
                          <p className="mt-1 text-xs text-[#525E7A] dark:text-[#A4ADC2] line-clamp-2">
                            {game.tagline}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#101629]/8 dark:border-white/8">
                          <span className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2] truncate">
                            {game.developerName}
                          </span>
                          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg m2m-gradient-primary text-white text-xs font-bold shrink-0">
                            <Play className="w-3.5 h-3.5 fill-white" />
                            <span>Play Now</span>
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {filteredGames.length > visibleLimit && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((v) => v + 12)}
                  className="min-h-[42px] px-6 py-2 rounded-xl border border-[#16C7DF]/40 bg-white dark:bg-[#172038] text-xs font-bold text-[#0B8294] dark:text-[#16C7DF]"
                >
                  Load More Games ({filteredGames.length - visibleLimit} remaining)
                </button>
              </div>
            )}

            <div className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              <span>
                Looking for mobile APKs or millions more titles beyond instant browser play?
              </span>
              <a
                href={
                  searchQuery.trim()
                    ? `https://play.google.com/store/search?q=${encodeURIComponent(searchQuery.trim())}&c=games`
                    : 'https://play.google.com/store/games'
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
              >
                <span>Discover on Google Play Games</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {/* Hub Catalog Footer Banner Ad (strictly policy-compliant) */}
            <AdSlotBanner
              config={platformConfig}
              isKidsSafe={selectedCategory === 'kids' || ageFilter === '3+'}
              placement="hub_banner"
            />
          </div>
        )}
      </div>

      <InterstitialBreakModal
        open={Boolean(pendingInterstitialGame)}
        config={platformConfig}
        isKidsSafe={Boolean(pendingInterstitialGame?.isKidsSafe || pendingInterstitialGame?.ageRating === '3+')}
        onContinue={() => {
          const next = pendingInterstitialGame;
          setPendingInterstitialGame(null);
          if (next) {
            setActiveGame(next);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />

      <GamesComplianceModal
        open={complianceOpen}
        onClose={() => setComplianceOpen(false)}
        config={platformConfig}
      />
    </div>
  );
}
