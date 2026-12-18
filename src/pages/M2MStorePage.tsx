import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Code2,
  Download,
  ExternalLink,
  Flag,
  Gamepad2,
  Globe,
  History,
  Layers,
  Loader2,
  Megaphone,
  Monitor,
  Play,
  Scale,
  Search,
  ShieldCheck,
  Smartphone,
  Star,
  Store,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/Navbar';
import {
  ALL_APP_CATEGORIES,
  APP_DISCOVERY_FILTERS,
  APP_DOMAIN_CATEGORIES,
  DEVELOPER_STORE_POLICIES,
  OFFICIAL_AND_GOOGLE_PLAY_CATALOG,
  PLATFORM_LABELS,
  STORE_ARTWORK,
  STORE_GAME_CATEGORIES,
  type StoreListingItem,
  type StoreListingKind,
  type StorePlatformTarget,
} from '../store/marketplaceCatalog';
import {
  fetchActiveAnnouncements,
  fetchApprovedStoreApplications,
  fetchReviewsForListing,
  fetchVersionsForListing,
  recordStoreDownloadEvent,
  submitListingReview,
  submitStoreReport,
  type StoreAnnouncementRecord,
  type StoreReportRecord,
  type StoreReviewRecord,
  type StoreVersionRecord,
} from '../lib/developerStoreService';

interface M2MStorePageProps {
  initialTab?: StoreListingKind;
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

type SourceFilter = 'all' | 'm2m_official' | 'm2m_developer' | 'google_play_verified';

function formatCompactCount(count: number): string {
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1)}B`;
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

function sourceLabel(origin: StoreListingItem['sourceOrigin']): string {
  if (origin === 'google_play_verified') return 'Google Play Verified';
  if (origin === 'm2m_official') return 'M2M Official';
  return 'Verified Developer';
}

export function M2MStorePage({
  initialTab = 'apps' as unknown as StoreListingKind,
  onNavigate,
  onOpenAuth,
}: M2MStorePageProps) {
  const normalizedInitial: StoreListingKind =
    (initialTab as string) === 'games' || initialTab === 'game' ? 'game' : 'app';

  const { firebaseUser, userProfile, isVerified } = useAuth();
  const [storeKind, setStoreKind] = useState<StoreListingKind>(normalizedInitial);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [platformFilter, setPlatformFilter] = useState<'all' | StorePlatformTarget>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [communityListings, setCommunityListings] = useState<StoreListingItem[]>([]);
  const [announcements, setAnnouncements] = useState<StoreAnnouncementRecord[]>([]);
  const [loadingStore, setLoadingStore] = useState(true);

  const [activeListing, setActiveListing] = useState<StoreListingItem | null>(null);
  const [reviews, setReviews] = useState<StoreReviewRecord[]>([]);
  const [versions, setVersions] = useState<StoreVersionRecord[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<StoreReportRecord['reason']>('copyright_ip');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportMsg, setReportMsg] = useState<string | null>(null);

  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [sandboxModal, setSandboxModal] = useState<{
    title: string;
    gameId: string;
    launchUrl?: string;
  } | null>(null);
  const [policyModalOpen, setPolicyModalOpen] = useState(false);

  useEffect(() => {
    setStoreKind(normalizedInitial);
    setSelectedCategory('all');
  }, [normalizedInitial]);

  const loadStoreData = useCallback(async () => {
    setLoadingStore(true);
    try {
      const [approvedApps, activeNotes] = await Promise.all([
        fetchApprovedStoreApplications().catch(() => []),
        fetchActiveAnnouncements().catch(() => []),
      ]);
      setCommunityListings(approvedApps);
      setAnnouncements(activeNotes);
    } finally {
      setLoadingStore(false);
    }
  }, []);

  useEffect(() => {
    void loadStoreData();
  }, [loadStoreData]);

  const allListings = useMemo(() => {
    const map = new Map<string, StoreListingItem>();
    for (const item of OFFICIAL_AND_GOOGLE_PLAY_CATALOG) {
      map.set(item.id, item);
    }
    for (const item of communityListings) {
      if (item.status === 'approved') {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values());
  }, [communityListings]);

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allListings.filter((item) => {
      if (item.kind !== storeKind) return false;
      if (sourceFilter !== 'all' && item.sourceOrigin !== sourceFilter) return false;
      if (platformFilter !== 'all' && !item.platforms.includes(platformFilter)) return false;

      if (selectedCategory !== 'all') {
        if (selectedCategory === 'featured' && !item.isFeatured && !item.secondaryCategories.includes('featured')) {
          return false;
        } else if (selectedCategory === 'trending' && !item.isTrending && !item.secondaryCategories.includes('trending')) {
          return false;
        } else if (selectedCategory === 'new_releases' && !item.isNewRelease && !item.secondaryCategories.includes('new_releases')) {
          return false;
        } else if (selectedCategory === 'popular' && !item.isPopular && !item.secondaryCategories.includes('popular')) {
          return false;
        } else if (
          selectedCategory !== 'featured' &&
          selectedCategory !== 'trending' &&
          selectedCategory !== 'new_releases' &&
          selectedCategory !== 'popular' &&
          item.category !== selectedCategory &&
          !item.secondaryCategories.includes(selectedCategory)
        ) {
          return false;
        }
      }

      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.tagline.toLowerCase().includes(q) ||
        item.developerName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.playStorePackageId || '').toLowerCase().includes(q)
      );
    });
  }, [allListings, storeKind, sourceFilter, platformFilter, selectedCategory, searchQuery]);

  const openListingDetails = async (item: StoreListingItem) => {
    setActiveListing(item);
    setReportOpen(false);
    setReviewMsg(null);
    setReportMsg(null);
    setActionStatus(null);
    setDetailLoading(true);
    try {
      const [revList, verList] = await Promise.all([
        fetchReviewsForListing(item.kind, item.id).catch(() => []),
        fetchVersionsForListing(item.kind, item.id).catch(() => []),
      ]);
      setReviews(revList);
      setVersions(verList);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleVerifiedLaunchOrDownload = async (
    item: StoreListingItem,
    mode: 'play_store' | 'app_store' | 'direct_package' | 'web' | 'sandbox' | 'builtin_tool' | 'builtin_game'
  ) => {
    setActionStatus(null);

    if (mode === 'builtin_tool' && item.builtinToolId) {
      onNavigate({ view: 'tool', toolId: item.builtinToolId });
      return;
    }

    if (mode === 'builtin_game') {
      if (firebaseUser && isVerified) {
        void recordStoreDownloadEvent({
          listingId: item.id,
          kind: item.kind,
          platform: 'web',
          userId: firebaseUser.uid,
        }).catch(() => {});
      }
      onNavigate({ view: 'games' });
      return;
    }

    if (mode === 'sandbox') {
      if (firebaseUser && isVerified) {
        void recordStoreDownloadEvent({
          listingId: item.id,
          kind: item.kind,
          platform: 'web',
          userId: firebaseUser.uid,
        }).catch(() => {});
      }
      setSandboxModal({
        title: item.title,
        gameId: item.id,
        launchUrl: item.webLaunchUrl || item.directPackageUrl,
      });
      return;
    }

    const targetUrl =
      mode === 'play_store'
        ? item.playStoreUrl
        : mode === 'app_store'
          ? item.appStoreUrl
          : mode === 'direct_package'
            ? item.directPackageUrl
            : item.webLaunchUrl;

    if (!targetUrl) {
      setActionStatus('Distribution link is currently only available through verified builds.');
      return;
    }

    if (targetUrl.startsWith('/?tool=')) {
      const parsedTool = targetUrl.replace('/?tool=', '').trim();
      onNavigate({ view: 'tool', toolId: parsedTool });
      return;
    }

    try {
      const checkRes = await fetch('/api/dev-store/verify-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId: item.id, targetUrl }),
      });
      const checkData = (await checkRes.json()) as { ok?: boolean; error?: string };
      if (!checkRes.ok || !checkData.ok) {
        setActionStatus(checkData.error || 'Download target blocked by M2M security verification.');
        return;
      }

      if (firebaseUser && isVerified) {
        await recordStoreDownloadEvent({
          listingId: item.id,
          kind: item.kind,
          platform: mode === 'play_store' ? 'android' : mode === 'app_store' ? 'ios' : 'web',
          userId: firebaseUser.uid,
        }).catch(() => {});
      }

      const anchor = document.createElement('a');
      anchor.href = targetUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setActionStatus('Verified launch opened safely in a new tab.');
    } catch (err) {
      setActionStatus(err instanceof Error ? err.message : 'Unable to verify download link.');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeListing) return;
    if (!firebaseUser || !isVerified) {
      onOpenAuth('login');
      return;
    }
    if (reviewComment.trim().length < 2) {
      setReviewMsg('Please write at least 2 characters for your review.');
      return;
    }
    setReviewBusy(true);
    setReviewMsg(null);
    try {
      await submitListingReview({
        kind: activeListing.kind,
        listingId: activeListing.id,
        userId: firebaseUser.uid,
        displayName: userProfile?.displayName || firebaseUser.email?.split('@')[0] || 'M2M User',
        rating: reviewRating,
        comment: reviewComment,
        version: activeListing.version,
      });
      const refreshed = await fetchReviewsForListing(activeListing.kind, activeListing.id);
      setReviews(refreshed);
      setReviewComment('');
      setReviewMsg('Verified review saved.');
    } catch (err) {
      setReviewMsg(err instanceof Error ? err.message : 'Could not publish review.');
    } finally {
      setReviewBusy(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeListing) return;
    if (!firebaseUser || !isVerified) {
      onOpenAuth('login');
      return;
    }
    if (reportDetails.trim().length < 10) {
      setReportMsg('Please provide at least 10 characters explaining the security or copyright concern.');
      return;
    }
    setReportBusy(true);
    setReportMsg(null);
    try {
      await submitStoreReport({
        listingId: activeListing.id,
        listingTitle: activeListing.title,
        kind: activeListing.kind,
        reporterUid: firebaseUser.uid,
        reporterEmail: firebaseUser.email || 'user@m2mai.online',
        reason: reportReason,
        details: reportDetails,
      });
      setReportDetails('');
      setReportMsg('Report submitted to M2M Trust & Safety and Grievance Desk.');
    } catch (err) {
      setReportMsg(err instanceof Error ? err.message : 'Failed to submit report.');
    } finally {
      setReportBusy(false);
    }
  };

  const totalAppCount = useMemo(
    () => allListings.filter((i) => i.kind === 'app').length,
    [allListings]
  );
  const totalGameCount = useMemo(
    () => allListings.filter((i) => i.kind === 'game').length,
    [allListings]
  );

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-7">
        {/* Top Store Switcher & Action Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStoreKind('app');
                setSelectedCategory('all');
              }}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap ${
                storeKind === 'app'
                  ? 'm2m-gradient-primary text-white shadow-md'
                  : 'bg-white dark:bg-[#172038] border border-[#101629]/10 dark:border-white/10 text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
              }`}
            >
              <Store className="w-4 h-4" />
              <span>M2M App Store ({totalAppCount})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setStoreKind('game');
                setSelectedCategory('all');
              }}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap ${
                storeKind === 'game'
                  ? 'm2m-gradient-primary text-white shadow-md'
                  : 'bg-white dark:bg-[#172038] border border-[#101629]/10 dark:border-white/10 text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
              <span>M2M Games Store ({totalGameCount})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setPolicyModalOpen(true)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] text-xs font-semibold text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Scale className="w-3.5 h-3.5 text-[#16C7DF]" />
              <span>Store Policies &amp; Legal</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate({ view: 'developer' })}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#16C7DF]/40 bg-[#16C7DF]/10 text-[#0B8294] dark:text-[#7CE8F7] hover:bg-[#16C7DF]/18 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Publish App / Game (₹49 / $0.99)</span>
            </button>
          </div>
        </div>

        {/* Store Announcements */}
        {announcements.length > 0 && (
          <div className="rounded-2xl border border-[#16C7DF]/30 bg-[#16C7DF]/8 px-4 py-3 flex items-start gap-3">
            <Megaphone className="w-4 h-4 text-[#0B8294] dark:text-[#16C7DF] mt-0.5 shrink-0" />
            <div className="min-w-0 text-xs">
              <p className="font-bold text-[#101629] dark:text-white">{announcements[0].title}</p>
              <p className="text-[#525E7A] dark:text-[#A4ADC2] mt-0.5">{announcements[0].body}</p>
            </div>
          </div>
        )}

        {/* Marketplace Hero Banner */}
        <section className="relative overflow-hidden rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-[#101629] text-white">
          <img
            src={storeKind === 'game' ? STORE_ARTWORK.gamesHero : STORE_ARTWORK.storeHero}
            alt={storeKind === 'game' ? 'M2M Games Store showcase' : 'M2M App Store showcase'}
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#101629] via-[#101629]/88 to-[#101629]/55" />

          <div className="relative z-10 p-6 sm:p-8 lg:p-10 grid lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#16C7DF]">
                {storeKind === 'app'
                  ? 'm2mai.online · Verified Apps + Google Play Directory'
                  : 'm2mai.online · Isolated Sandbox + Multi-Engine Games'}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                {storeKind === 'app'
                  ? 'M2M App Store — Web, Android, iOS & Desktop Apps'
                  : 'M2M Games Store — Play Instant HTML5, 3D & Mobile Titles'}
              </h1>
              <p className="text-sm text-[#C7D0E4] max-w-2xl leading-relaxed">
                {storeKind === 'app'
                  ? 'Explore M2M AI flagship suites, security-scanned third-party developer releases, and verified Google Play Store official apps — all free to browse and launch.'
                  : 'Enjoy Phaser 2D, Three.js 3D, WebSocket multiplayer, Unity/Unreal WebGL sandbox games, and verified Google Play Store classics. Zero gambling or cash wagering.'}
              </p>
            </div>

            <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-2.5 lg:items-end justify-end">
              <button
                type="button"
                onClick={() => onNavigate({ view: 'developer' })}
                className="min-h-[44px] px-5 py-2.5 rounded-xl m2m-gradient-primary text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-lg"
              >
                <span>Open Developer Console</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
              <p className="text-[11px] text-[#A4ADC2] lg:text-right">
                Every third-party package is security-scanned &amp; human-reviewed before listing.
              </p>
            </div>
          </div>
        </section>

        {/* Search & Platform / Origin Filters */}
        <section className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-4 space-y-4">
          <div className="grid md:grid-cols-12 gap-3">
            <div className="md:col-span-6 relative">
              <Search className="w-4 h-4 text-[#525E7A] dark:text-[#A4ADC2] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  storeKind === 'app'
                    ? 'Search apps, Google Play IDs (e.g. com.whatsapp), AI tools, developers...'
                    : 'Search 2D, 3D, Racing, Phaser, Chess, or Play Store games...'
                }
                aria-label="Search M2M Store"
                className="w-full min-h-[44px] pl-10 pr-9 py-2 text-sm rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear store search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#525E7A] dark:text-[#A4ADC2] p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="md:col-span-3">
              <select
                value={platformFilter}
                onChange={(e) => setPlatformFilter(e.target.value as 'all' | StorePlatformTarget)}
                aria-label="Filter by platform"
                className="w-full min-h-[44px] px-3 text-xs font-semibold rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
              >
                <option value="all">All Platforms (Web, Android, iOS, PC)</option>
                <option value="android">Android (APK / Play Store)</option>
                <option value="ios">iOS / App Store</option>
                <option value="web">Web / PWA / HTML5</option>
                <option value="windows">Windows PC</option>
                <option value="macos">macOS</option>
                <option value="linux">Linux</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
                aria-label="Filter by distribution origin"
                className="w-full min-h-[44px] px-3 text-xs font-semibold rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
              >
                <option value="all">All Trusted Sources</option>
                <option value="m2m_official">M2M AI Official</option>
                <option value="google_play_verified">Google Play Store Directory</option>
                <option value="m2m_developer">Community Developers</option>
              </select>
            </div>
          </div>

          {/* Discovery + Category Tab Strip */}
          <div className="space-y-2">
            {storeKind === 'app' && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    selectedCategory === 'all'
                      ? 'm2m-gradient-primary text-white'
                      : 'bg-[#F6F8FC] dark:bg-[#101629] text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
                  }`}
                >
                  All Apps ({totalAppCount})
                </button>
                {APP_DISCOVERY_FILTERS.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      selectedCategory === cat.id
                        ? 'm2m-gradient-primary text-white'
                        : 'bg-[#F6F8FC] dark:bg-[#101629] text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
                {APP_DOMAIN_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      selectedCategory === cat.id
                        ? 'bg-[#8055F7] text-white font-semibold'
                        : 'bg-[#F6F8FC] dark:bg-[#101629] text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            )}

            {storeKind === 'game' && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    selectedCategory === 'all'
                      ? 'm2m-gradient-primary text-white'
                      : 'bg-[#F6F8FC] dark:bg-[#101629] text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
                  }`}
                >
                  All Games ({totalGameCount})
                </button>
                {STORE_GAME_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      selectedCategory === cat.id
                        ? 'bg-[#8055F7] text-white'
                        : 'bg-[#F6F8FC] dark:bg-[#101629] text-[#525E7A] dark:text-[#A4ADC2] hover:text-[#101629] dark:hover:text-white'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Listings Grid */}
        {loadingStore && filteredListings.length === 0 ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-52 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] animate-pulse"
              />
            ))}
          </div>
        ) : filteredListings.length === 0 ? (
          <div className="p-10 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] text-center space-y-3">
            <p className="text-sm font-semibold text-[#101629] dark:text-white">
              No {storeKind === 'app' ? 'applications' : 'games'} matched your current filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
                setPlatformFilter('all');
                setSourceFilter('all');
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-semibold"
            >
              Reset Store Filters
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredListings.map((item) => {
              const catName =
                (item.kind === 'app'
                  ? ALL_APP_CATEGORIES.find((c) => c.id === item.category)?.name
                  : STORE_GAME_CATEGORIES.find((c) => c.id === item.category)?.name) || item.category;

              return (
                <article
                  key={item.id}
                  onClick={() => void openListingDetails(item)}
                  className="group cursor-pointer rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] hover:border-[#8055F7]/50 dark:hover:border-[#16C7DF]/50 p-5 flex flex-col justify-between transition-all hover:shadow-lg"
                >
                  <div className="space-y-3.5">
                    <div className="flex items-start gap-3.5">
                      <img
                        src={item.iconUrl || STORE_ARTWORK.appTile}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-2xl object-cover border border-[#101629]/10 dark:border-white/10 shrink-0 bg-[#101629]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                          <span
                            className={
                              item.sourceOrigin === 'google_play_verified'
                                ? 'text-emerald-700 dark:text-emerald-400 truncate'
                                : 'text-[#8055F7] dark:text-[#16C7DF] truncate'
                            }
                          >
                            {sourceLabel(item.sourceOrigin)}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#101629] dark:text-white shrink-0">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            {item.ratingAvg.toFixed(1)}
                          </span>
                        </div>
                        <h3 className="mt-1 text-base font-bold text-[#101629] dark:text-white truncate group-hover:text-[#8055F7] dark:group-hover:text-[#16C7DF] transition-colors">
                          {item.title}
                        </h3>
                        <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] truncate">
                          {item.developerName}
                        </p>
                      </div>
                    </div>

                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] line-clamp-2 leading-relaxed">
                      {item.tagline}
                    </p>

                    <div className="text-[11px] font-mono text-[#525E7A] dark:text-[#A4ADC2] tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>{catName}</span>
                      <span>·</span>
                      <span>{formatCompactCount(item.downloadsCount)} installs</span>
                      <span>·</span>
                      <span>{item.ageRating}</span>
                      <span>·</span>
                      <span>{item.platforms.slice(0, 3).map((p) => PLATFORM_LABELS[p]).join(', ')}</span>
                    </div>
                  </div>

                  <div className="mt-4 pt-3.5 border-t border-[#101629]/8 dark:border-white/8 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      Free Distribution
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void openListingDetails(item);
                      }}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#F6F8FC] dark:bg-[#202B42] hover:bg-[#8055F7] hover:text-white text-xs font-bold text-[#101629] dark:text-white transition-colors whitespace-nowrap"
                    >
                      View Details
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Distribution Compliance Footer */}
        <div className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
          <div className="flex items-start sm:items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#16C7DF] shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Official Google Play entries link straight to Google Play Store. Developer packages are scanned for malware, signed SHA-256, and human-approved. Zero gambling or real-money games.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPolicyModalOpen(true)}
            className="text-[#8055F7] dark:text-[#16C7DF] font-semibold hover:underline whitespace-nowrap shrink-0 text-left sm:text-right"
          >
            Read Terms &amp; DMCA Policy →
          </button>
        </div>
      </div>

      {/* Product Detail Drawer / Modal */}
      {activeListing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#101629]/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={activeListing.title}
          onClick={() => setActiveListing(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[92dvh] overflow-y-auto rounded-2xl border border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#172038] text-[#101629] dark:text-white shadow-2xl"
          >
            {/* Sticky Modal Header */}
            <div className="sticky top-0 z-10 px-5 py-4 border-b border-[#101629]/10 dark:border-white/10 bg-white/95 dark:bg-[#172038]/95 backdrop-blur-md flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={activeListing.iconUrl || STORE_ARTWORK.appTile}
                  alt={activeListing.title}
                  className="w-11 h-11 rounded-xl object-cover shrink-0 bg-[#101629]"
                />
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold truncate">{activeListing.title}</h2>
                  <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] truncate">
                    {activeListing.developerName} · {activeListing.developerId} · v{activeListing.version}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveListing(null)}
                aria-label="Close listing details"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#525E7A] dark:text-[#A4ADC2] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-6">
              {/* Primary Stats + Action Buttons */}
              <div className="grid md:grid-cols-12 gap-5 items-center rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#101629] p-4 sm:p-5">
                <div className="md:col-span-7 grid grid-cols-3 gap-3 text-center sm:text-left">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#525E7A] dark:text-[#A4ADC2]">
                      Rating
                    </p>
                    <p className="mt-1 text-base font-bold font-mono tabular-nums inline-flex items-center gap-1">
                      <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                      {activeListing.ratingAvg.toFixed(1)}
                      <span className="text-xs font-normal text-[#525E7A] dark:text-[#A4ADC2]">
                        ({formatCompactCount(activeListing.ratingCount)})
                      </span>
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#525E7A] dark:text-[#A4ADC2]">
                      Downloads
                    </p>
                    <p className="mt-1 text-base font-bold font-mono tabular-nums">
                      {formatCompactCount(activeListing.downloadsCount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#525E7A] dark:text-[#A4ADC2]">
                      Age &amp; Size
                    </p>
                    <p className="mt-1 text-xs sm:text-sm font-bold font-mono tabular-nums">
                      {activeListing.ageRating} · {activeListing.packageSizeLabel}
                    </p>
                  </div>
                </div>

                <div className="md:col-span-5 flex flex-wrap gap-2 md:justify-end">
                  {activeListing.builtinToolId && (
                    <button
                      type="button"
                      onClick={() => void handleVerifiedLaunchOrDownload(activeListing, 'builtin_tool')}
                      className="min-h-[42px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Open Workspace</span>
                    </button>
                  )}

                  {activeListing.builtinGameKey && (
                    <button
                      type="button"
                      onClick={() => void handleVerifiedLaunchOrDownload(activeListing, 'builtin_game')}
                      className="min-h-[42px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Gamepad2 className="w-3.5 h-3.5" />
                      <span>Play in M2M Games Hub</span>
                    </button>
                  )}

                  {activeListing.kind === 'game' && !activeListing.builtinGameKey && (activeListing.webLaunchUrl || activeListing.directPackageUrl) && (
                    <button
                      type="button"
                      onClick={() => void handleVerifiedLaunchOrDownload(activeListing, 'sandbox')}
                      className="min-h-[42px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Run in Secure Sandbox</span>
                    </button>
                  )}

                  {activeListing.playStoreUrl && (
                    <button
                      type="button"
                      onClick={() => void handleVerifiedLaunchOrDownload(activeListing, 'play_store')}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>Get on Google Play</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}

                  {activeListing.appStoreUrl && (
                    <button
                      type="button"
                      onClick={() => void handleVerifiedLaunchOrDownload(activeListing, 'app_store')}
                      className="min-h-[42px] px-4 py-2 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#172038] text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <span>App Store</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}

                  {activeListing.directPackageUrl && (
                    <button
                      type="button"
                      onClick={() => void handleVerifiedLaunchOrDownload(activeListing, 'direct_package')}
                      className="min-h-[42px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Verified Build</span>
                    </button>
                  )}

                  {activeListing.webLaunchUrl && !activeListing.builtinToolId && activeListing.kind !== 'game' && (
                    <button
                      type="button"
                      onClick={() => void handleVerifiedLaunchOrDownload(activeListing, 'web')}
                      className="min-h-[42px] px-4 py-2 rounded-xl border border-[#16C7DF]/40 bg-[#16C7DF]/10 text-[#0B8294] dark:text-[#7CE8F7] text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Open Web App</span>
                    </button>
                  )}
                </div>
              </div>

              {actionStatus && (
                <div className="p-3 rounded-xl border border-[#16C7DF]/30 bg-[#16C7DF]/10 text-xs font-medium text-[#0B8294] dark:text-[#7CE8F7]">
                  {actionStatus}
                </div>
              )}

              {/* Screenshots Strip */}
              {activeListing.screenshots.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#525E7A] dark:text-[#A4ADC2]">
                    Screenshots &amp; Preview
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {activeListing.screenshots.slice(0, 4).map((src, i) => (
                      <div
                        key={`${src}-${i}`}
                        className="h-44 rounded-xl overflow-hidden border border-[#101629]/10 dark:border-white/10 bg-[#101629]"
                      >
                        <img
                          src={src}
                          alt={`${activeListing.title} screenshot ${i + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* About, Metadata, Compatibility & SHA-256 */}
              <div className="grid md:grid-cols-12 gap-5">
                <div className="md:col-span-7 space-y-3">
                  <h3 className="text-sm font-bold">About this {activeListing.kind === 'game' ? 'Game' : 'Application'}</h3>
                  <p className="text-sm text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed whitespace-pre-line">
                    {activeListing.description}
                  </p>
                  <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/10 dark:border-white/10 text-xs space-y-1">
                    <p className="font-bold text-[#101629] dark:text-white">What&apos;s New (v{activeListing.version})</p>
                    <p className="text-[#525E7A] dark:text-[#A4ADC2]">{activeListing.releaseNotes}</p>
                  </div>
                </div>

                <div className="md:col-span-5 space-y-2.5 p-4 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/10 dark:border-white/10 text-xs">
                  <div className="flex items-center gap-2 font-bold text-[#101629] dark:text-white">
                    <Monitor className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF]" />
                    <span>Technical &amp; Security Details</span>
                  </div>
                  <p className="text-[#525E7A] dark:text-[#A4ADC2]">
                    <strong className="text-[#101629] dark:text-white">Format:</strong> {activeListing.packageFormatLabel}
                  </p>
                  <p className="text-[#525E7A] dark:text-[#A4ADC2]">
                    <strong className="text-[#101629] dark:text-white">Platforms:</strong>{' '}
                    {activeListing.platforms.map((p) => PLATFORM_LABELS[p]).join(' · ')}
                  </p>
                  <p className="text-[#525E7A] dark:text-[#A4ADC2]">
                    <strong className="text-[#101629] dark:text-white">Stack:</strong> {activeListing.engineOrStack}
                  </p>
                  <p className="text-[#525E7A] dark:text-[#A4ADC2]">
                    <strong className="text-[#101629] dark:text-white">Compatibility:</strong> {activeListing.compatibilityNote}
                  </p>
                  {activeListing.playStorePackageId && (
                    <p className="text-[#525E7A] dark:text-[#A4ADC2] font-mono break-all">
                      <strong className="text-[#101629] dark:text-white font-sans">Play Package ID:</strong>{' '}
                      {activeListing.playStorePackageId}
                    </p>
                  )}
                  {activeListing.sha256Preview && (
                    <p className="text-[#525E7A] dark:text-[#A4ADC2] font-mono break-all text-[11px]">
                      <strong className="text-[#101629] dark:text-white font-sans">SHA-256:</strong>{' '}
                      {activeListing.sha256Preview}
                    </p>
                  )}
                </div>
              </div>

              {/* Version History */}
              {versions.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold inline-flex items-center gap-2">
                    <History className="w-4 h-4 text-[#16C7DF]" />
                    <span>Approved Version History</span>
                  </h3>
                  <div className="space-y-2">
                    {versions.map((ver) => (
                      <div
                        key={ver.id}
                        className="p-3 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#101629] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-bold font-mono text-[#8055F7] dark:text-[#16C7DF]">
                            v{ver.version}
                          </span>
                          <span className="mx-2 text-[#525E7A]">·</span>
                          <span>{ver.changelog}</span>
                        </div>
                        <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 shrink-0">
                          Scan {ver.scanStatus} · {ver.packageFileName}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Ratings & Community Reviews */}
              <div className="space-y-4 pt-2 border-t border-[#101629]/10 dark:border-white/10">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold">Ratings &amp; Reviews ({reviews.length})</h3>
                  <button
                    type="button"
                    onClick={() => setReportOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Report / Copyright Notice</span>
                  </button>
                </div>

                {reportOpen && (
                  <form
                    onSubmit={(e) => void handleSubmitReport(e)}
                    className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/5 space-y-3"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-rose-600 dark:text-rose-400">
                      <AlertTriangle className="w-4 h-4" />
                      <span>Submit Copyright IP Takedown or Safety Report</span>
                    </div>
                    <select
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value as StoreReportRecord['reason'])}
                      className="w-full min-h-[40px] px-3 text-xs rounded-xl border border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#101629]"
                    >
                      <option value="copyright_ip">Copyright / Trademark Ownership Dispute (DMCA / India Copyright Act)</option>
                      <option value="malware_security">Suspected Malware / Unsafe Binary / Phishing</option>
                      <option value="gambling_violation">Real-Money Gambling / Wagering Violation</option>
                      <option value="inappropriate_content">Age Rating or Child Safety Issue</option>
                      <option value="broken_package">Broken Package / Non-Functional App</option>
                      <option value="other">Other Policy Violation</option>
                    </select>
                    <textarea
                      rows={3}
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                      placeholder="Describe the copyright ownership link, reproduction details, or safety issue (minimum 10 characters)..."
                      className="w-full p-3 text-xs rounded-xl border border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#101629]"
                    />
                    {reportMsg && <p className="text-xs font-semibold text-rose-600 dark:text-rose-300">{reportMsg}</p>}
                    <button
                      type="submit"
                      disabled={reportBusy}
                      className="min-h-[38px] px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      {reportBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Submit Report</span>
                    </button>
                  </form>
                )}

                <form
                  onSubmit={(e) => void handleSubmitReview(e)}
                  className="p-4 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/10 dark:border-white/10 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Write a Review</span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((starVal) => (
                        <button
                          key={starVal}
                          type="button"
                          onClick={() => setReviewRating(starVal)}
                          aria-label={`Rate ${starVal} stars`}
                          className="p-1"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              starVal <= reviewRating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-[#525E7A]/40 dark:text-[#A4ADC2]/40'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder={
                        firebaseUser && isVerified
                          ? 'Share how this app or game runs on your device...'
                          : 'Sign in to leave a verified review...'
                      }
                      className="flex-1 min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038]"
                    />
                    <button
                      type="submit"
                      disabled={reviewBusy}
                      className="min-h-[42px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold whitespace-nowrap disabled:opacity-60"
                    >
                      {reviewBusy ? 'Saving...' : 'Post Review'}
                    </button>
                  </div>
                  {reviewMsg && (
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {reviewMsg}
                    </p>
                  )}
                </form>

                {detailLoading ? (
                  <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">Loading reviews...</p>
                ) : reviews.length === 0 ? (
                  <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                    No user reviews yet — be the first to review {activeListing.title}.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {reviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="p-3.5 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#101629] text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold">{rev.displayName}</span>
                          <span className="inline-flex items-center gap-0.5 text-amber-400 font-mono">
                            <Star className="w-3.5 h-3.5 fill-amber-400" /> {rev.rating}.0
                          </span>
                        </div>
                        <p className="text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">{rev.comment}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Isolated HTML5 / WebGL Game Sandbox Runner Modal */}
      {sandboxModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#101629]/85 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label={`${sandboxModal.title} isolated sandbox`}
        >
          <div className="w-full max-w-5xl h-[82dvh] rounded-2xl overflow-hidden border border-[#16C7DF]/35 bg-[#0B1020] flex flex-col shadow-2xl">
            <div className="px-4 py-3 border-b border-white/10 bg-[#101629] flex items-center justify-between gap-3 text-white">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-[#16C7DF] shrink-0" />
                <span className="text-xs sm:text-sm font-bold truncate">
                  {sandboxModal.title} — Isolated Game Sandbox
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSandboxModal(null)}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold"
              >
                Exit Game
              </button>
            </div>
            <iframe
              title={sandboxModal.title}
              src={`/sandbox-game-runner.html?gameId=${encodeURIComponent(
                sandboxModal.gameId
              )}&title=${encodeURIComponent(sandboxModal.title)}&launchUrl=${encodeURIComponent(
                sandboxModal.launchUrl || ''
              )}`}
              sandbox="allow-scripts allow-pointer-lock"
              referrerPolicy="no-referrer"
              className="flex-1 w-full h-full border-0 bg-[#0B1020]"
            />
          </div>
        </div>
      )}

      {/* Store Legal, Privacy & Copyright Policy Modal */}
      {policyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#101629]/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="M2M Store Legal & Policy Center"
          onClick={() => setPolicyModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[88dvh] overflow-y-auto rounded-2xl border border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#172038] text-[#101629] dark:text-white shadow-2xl"
          >
            <div className="sticky top-0 px-5 py-4 border-b border-[#101629]/10 dark:border-white/10 bg-white/95 dark:bg-[#172038]/95 backdrop-blur-md flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF]" />
                <h2 className="text-base font-bold">M2M Store Policies, Copyright &amp; Compliance</h2>
              </div>
              <button
                type="button"
                onClick={() => setPolicyModalOpen(false)}
                aria-label="Close policies"
                className="p-1.5 rounded-lg hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 sm:p-6 space-y-5">
              {DEVELOPER_STORE_POLICIES.map((sec) => (
                <div
                  key={sec.id}
                  className="p-4 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#101629] space-y-2"
                >
                  <h3 className="text-sm font-bold">{sec.title}</h3>
                  <p className="text-xs font-medium text-[#8055F7] dark:text-[#16C7DF]">{sec.summary}</p>
                  <ul className="space-y-1.5 pt-1">
                    {sec.clauses.map((c, idx) => (
                      <li key={idx} className="text-xs text-[#525E7A] dark:text-[#A4ADC2] flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
