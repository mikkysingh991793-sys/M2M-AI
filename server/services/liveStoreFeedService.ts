export type LiveFeedKind = 'app' | 'game';

export interface LiveFeedStoreItem {
  id: string;
  kind: LiveFeedKind;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  category: string;
  secondaryCategories: string[];
  developerId: string;
  developerUid: string;
  developerName: string;
  version: string;
  ageRating: '3+' | '7+' | '12+' | '16+' | '18+';
  platforms: ('android' | 'ios' | 'web')[];
  sourceOrigin: 'live_official_feed';
  playStoreSearchUrl: string;
  appStoreUrl: string;
  packageFormatLabel: string;
  packageSizeLabel: string;
  iconUrl: string;
  screenshots: string[];
  ratingAvg: number;
  ratingCount: number;
  downloadsCount: number;
  activeUsersCount: number;
  isFeatured: boolean;
  isTrending: boolean;
  isNewRelease: boolean;
  isPopular: boolean;
  isLiveNew: boolean;
  releasedAt?: string;
  releaseNotes: string;
  compatibilityNote: string;
  engineOrStack: string;
  status: 'approved';
}

export interface LiveFeedResponse {
  ok: true;
  source: 'official_public_rss';
  country: string;
  syncVersion: number;
  lastSyncedAt: string;
  nextRefreshAt: string;
  refreshIntervalSec: number;
  newlyDiscoveredCount: number;
  totalLiveApps: number;
  totalLiveGames: number;
  items: LiveFeedStoreItem[];
}

const REFRESH_INTERVAL_MS = 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const MAX_RSS_ITEMS = 100;

const BLOCKED_GAMBLING_PATTERN =
  /\b(casino|gambl|roulette|blackjack|poker|rummy|teen\s*patti|slots?|jackpot|betting|sportsbook|lottery|satta|matka|wagering|real\s*money|cash\s*game|fantasy\s*cash|aviator|crash\s*bet|baccarat|craps|bingo\s*cash|spin\s*to\s*win)\b/i;

function isSafeNonGambling(title: string, summary: string, genre: string): boolean {
  const combined = `${title} ${summary} ${genre}`;
  return !BLOCKED_GAMBLING_PATTERN.test(combined);
}

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

function mapAppCategory(rawGenre: string): string {
  const g = (rawGenre || '').toLowerCase();
  if (g.includes('social') || g.includes('network')) return 'social';
  if (g.includes('music') || g.includes('audio')) return 'music_audio';
  if (g.includes('entertain') || g.includes('video')) return 'entertainment';
  if (g.includes('shop') || g.includes('food') || g.includes('drink')) return 'shopping';
  if (g.includes('financ') || g.includes('bank')) return 'finance';
  if (g.includes('photo')) return 'photography';
  if (g.includes('educat') || g.includes('reference')) return 'education';
  if (g.includes('business')) return 'business';
  if (g.includes('travel') || g.includes('navigation')) return 'travel';
  if (g.includes('health') || g.includes('fitness') || g.includes('medical')) return 'health_fitness';
  if (g.includes('news') || g.includes('book') || g.includes('magazine')) return 'news_reading';
  if (g.includes('developer') || g.includes('code')) return 'developer_tools';
  if (g.includes('utilit')) return 'utility';
  if (g.includes('productiv')) return 'productivity';
  return 'utility';
}

function mapGameCategory(rawGenre: string, text: string): string {
  const g = `${rawGenre} ${text}`.toLowerCase();
  if (g.includes('rac') || g.includes('driv') || g.includes('car') || g.includes('drift')) return 'racing';
  if (g.includes('puzzle') || g.includes('word') || g.includes('trivia') || g.includes('board') || g.includes('chess') || g.includes('match')) return 'puzzle';
  if (g.includes('educat') || g.includes('math') || g.includes('quiz') || g.includes('learn')) return 'educational';
  if (g.includes('kid') || g.includes('family') || g.includes('toddler') || g.includes('color')) return 'kids';
  if (g.includes('adventure') || g.includes('role') || g.includes('rpg') || g.includes('quest')) return 'adventure';
  if (g.includes('multiplayer') || g.includes('online') || g.includes('pvp') || g.includes('clan') || g.includes('battle')) return 'multiplayer';
  if (g.includes('action') || g.includes('shoot') || g.includes('fight') || g.includes('arcade')) return 'action';
  return 'casual';
}

function mapAgeRating(raw?: string): '3+' | '7+' | '12+' | '16+' | '18+' {
  const val = String(raw || '').trim();
  if (val.startsWith('17') || val.startsWith('18')) return '18+';
  if (val.startsWith('16')) return '16+';
  if (val.startsWith('12') || val.startsWith('13')) return '12+';
  if (val.startsWith('9') || val.startsWith('7')) return '7+';
  return '3+';
}

function upgradeIconUrl(url: string): string {
  if (!url) return '';
  if (!/^https:\/\//i.test(url)) return '';
  return url.replace(/\/\d+x\d+bb\.(png|jpg|webp)$/i, '/256x256bb.jpg');
}

function normalizeCountry(raw?: string): string {
  const clean = String(raw || 'in').trim().toLowerCase();
  if (/^[a-z]{2}$/.test(clean)) return clean;
  return 'in';
}

async function fetchJsonWithTimeout(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'M2MStoreLiveSync/1.0',
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface RssEntry {
  id?: { label?: string; attributes?: { 'im:id'?: string } };
  'im:name'?: { label?: string };
  'im:artist'?: { label?: string };
  'im:image'?: Array<{ label?: string }>;
  'im:releaseDate'?: { label?: string; attributes?: { label?: string } };
  summary?: { label?: string };
  category?: { attributes?: { label?: string; 'im:id'?: string } };
  link?: { attributes?: { href?: string } } | Array<{ attributes?: { href?: string } }>;
}

function extractRssEntries(payload: unknown): RssEntry[] {
  const root = payload as { feed?: { entry?: RssEntry | RssEntry[] } } | null;
  const raw = root?.feed?.entry;
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

function mapRssEntryToItem(
  entry: RssEntry,
  kind: LiveFeedKind,
  isNewFeed: boolean,
  isTrendingFeed: boolean
): LiveFeedStoreItem | null {
  const title = (entry['im:name']?.label || '').trim().slice(0, 120);
  const trackId = sanitizeId(entry.id?.attributes?.['im:id'] || '', kind);
  if (!title || !trackId) return null;

  const summary = (entry.summary?.label || '').trim();
  const rawGenre = entry.category?.attributes?.label || (kind === 'game' ? 'Games' : 'App');
  if (!isSafeNonGambling(title, summary, rawGenre)) return null;

  const linkObj = Array.isArray(entry.link) ? entry.link[0] : entry.link;
  const appStoreUrl =
    linkObj?.attributes?.href ||
    entry.id?.label ||
    `https://apps.apple.com/in/app/id${trackId}`;
  if (!/^https:\/\//i.test(appStoreUrl)) return null;

  const images = Array.isArray(entry['im:image']) ? entry['im:image'] : [];
  const rawIcon = images[images.length - 1]?.label || images[0]?.label || '';
  const iconUrl = upgradeIconUrl(rawIcon);
  if (!iconUrl) return null;

  const artist = (entry['im:artist']?.label || 'Verified Publisher').trim().slice(0, 100);
  const releasedAt = entry['im:releaseDate']?.label;
  const category =
    kind === 'game'
      ? mapGameCategory(rawGenre, `${title} ${summary}`)
      : mapAppCategory(rawGenre);
  const secondaryCategories = [
    ...(isNewFeed ? ['new_releases'] : []),
    ...(isTrendingFeed ? ['trending', 'popular'] : []),
  ];
  const shortTagline =
    summary.replace(/\s+/g, ' ').slice(0, 125) ||
    `${rawGenre} · Official live store listing by ${artist}`;

  const playStoreSearchUrl = `https://play.google.com/store/search?q=${encodeURIComponent(title)}&c=${
    kind === 'game' ? 'games' : 'apps'
  }`;

  return {
    id: `live-${kind}-${trackId}`,
    kind,
    slug: `live-${kind}-${trackId}`,
    title,
    tagline: shortTagline,
    description:
      summary.slice(0, 2000) ||
      `${title} by ${artist}. Synced automatically from official public App Store feeds with direct Play Store search discovery.`,
    category,
    secondaryCategories,
    developerId: `LIVE-${trackId.slice(0, 8)}`,
    developerUid: 'live_official_feed',
    developerName: artist,
    version: 'Live Latest',
    ageRating: '7+',
    platforms: ['android', 'ios'],
    sourceOrigin: 'live_official_feed',
    playStoreSearchUrl,
    appStoreUrl,
    packageFormatLabel: 'Official Live Store Feed',
    packageSizeLabel: 'Store Managed',
    iconUrl,
    screenshots: [iconUrl],
    ratingAvg: 4.5,
    ratingCount: 0,
    downloadsCount: 0,
    activeUsersCount: 0,
    isFeatured: false,
    isTrending: isTrendingFeed,
    isNewRelease: isNewFeed,
    isPopular: isTrendingFeed,
    isLiveNew: isNewFeed,
    releasedAt,
    releaseNotes: releasedAt
      ? `Latest live feed entry detected (${entry['im:releaseDate']?.attributes?.label || releasedAt.slice(0, 10)}).`
      : 'Synced automatically from official live store feed.',
    compatibilityNote: 'Available on iOS App Store & searchable on Google Play',
    engineOrStack: rawGenre,
    status: 'approved',
  };
}

interface ItunesSearchResult {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  artworkUrl512?: string;
  artworkUrl100?: string;
  screenshotUrls?: string[];
  description?: string;
  releaseNotes?: string;
  version?: string;
  releaseDate?: string;
  currentVersionReleaseDate?: string;
  averageUserRating?: number;
  userRatingCount?: number;
  fileSizeBytes?: string;
  trackViewUrl?: string;
  primaryGenreName?: string;
  contentAdvisoryRating?: string;
  genres?: string[];
}

function mapItunesSearchItem(
  item: ItunesSearchResult,
  forcedKind?: LiveFeedKind
): LiveFeedStoreItem | null {
  const title = (item.trackName || '').trim().slice(0, 120);
  const trackId = sanitizeId(String(item.trackId || ''), 'search');
  if (!title || !trackId) return null;

  const rawGenre = item.primaryGenreName || '';
  const allGenres = (item.genres || []).join(' ');
  const description = (item.description || '').trim();
  if (!isSafeNonGambling(title, description, `${rawGenre} ${allGenres}`)) return null;

  const inferredKind: LiveFeedKind =
    forcedKind ||
    (/games?/i.test(rawGenre) || /games?/i.test(allGenres) ? 'game' : 'app');

  const appStoreUrl = item.trackViewUrl || `https://apps.apple.com/in/app/id${trackId}`;
  if (!/^https:\/\//i.test(appStoreUrl)) return null;

  const iconUrl = upgradeIconUrl(item.artworkUrl512 || item.artworkUrl100 || '');
  if (!iconUrl) return null;

  const screenshots = (item.screenshotUrls || [])
    .filter((u) => /^https:\/\//i.test(u))
    .slice(0, 4);

  const sizeBytes = Number(item.fileSizeBytes || 0);
  const sizeLabel =
    sizeBytes > 0
      ? `${Math.max(1, Math.round(sizeBytes / (1024 * 1024)))} MB`
      : 'Store Managed';

  const artist = (item.artistName || 'Verified Publisher').trim().slice(0, 100);
  const category =
    inferredKind === 'game'
      ? mapGameCategory(rawGenre, `${title} ${allGenres}`)
      : mapAppCategory(rawGenre);

  const playStoreSearchUrl = `https://play.google.com/store/search?q=${encodeURIComponent(title)}&c=${
    inferredKind === 'game' ? 'games' : 'apps'
  }`;

  return {
    id: `live-${inferredKind}-${trackId}`,
    kind: inferredKind,
    slug: `live-${inferredKind}-${trackId}`,
    title,
    tagline:
      description.replace(/\s+/g, ' ').slice(0, 125) ||
      `${rawGenre || (inferredKind === 'game' ? 'Game' : 'App')} by ${artist}`,
    description: description.slice(0, 2000) || `${title} by ${artist}.`,
    category,
    secondaryCategories: ['new_releases'],
    developerId: `LIVE-${trackId.slice(0, 8)}`,
    developerUid: 'live_official_feed',
    developerName: artist,
    version: (item.version || 'Latest').slice(0, 32),
    ageRating: mapAgeRating(item.contentAdvisoryRating),
    platforms: ['android', 'ios'],
    sourceOrigin: 'live_official_feed',
    playStoreSearchUrl,
    appStoreUrl,
    packageFormatLabel: 'Official Live Store Listing',
    packageSizeLabel: sizeLabel,
    iconUrl,
    screenshots: screenshots.length > 0 ? screenshots : [iconUrl],
    ratingAvg: Number(item.averageUserRating || 4.4),
    ratingCount: Math.max(0, Math.round(Number(item.userRatingCount || 0))),
    downloadsCount: Math.max(0, Math.round(Number(item.userRatingCount || 0) * 12)),
    activeUsersCount: Math.max(0, Math.round(Number(item.userRatingCount || 0) * 3)),
    isFeatured: false,
    isTrending: true,
    isNewRelease: true,
    isPopular: (item.userRatingCount || 0) >= 5000,
    isLiveNew: false,
    releasedAt: item.currentVersionReleaseDate || item.releaseDate,
    releaseNotes: (item.releaseNotes || `Latest live version ${item.version || ''} from official store feed.`).slice(0, 600),
    compatibilityNote: 'Available on iOS App Store & searchable on Google Play',
    engineOrStack: rawGenre || (inferredKind === 'game' ? 'Mobile Game' : 'Mobile App'),
    status: 'approved',
  };
}

interface CountryCacheState {
  items: LiveFeedStoreItem[];
  seenIds: Set<string>;
  syncVersion: number;
  lastSyncedAt: number;
  newlyDiscoveredCount: number;
  inFlight: Promise<void> | null;
}

const cacheByCountry = new Map<string, CountryCacheState>();

function getOrCreateCache(country: string): CountryCacheState {
  let state = cacheByCountry.get(country);
  if (!state) {
    state = {
      items: [],
      seenIds: new Set<string>(),
      syncVersion: 0,
      lastSyncedAt: 0,
      newlyDiscoveredCount: 0,
      inFlight: null,
    };
    cacheByCountry.set(country, state);
  }
  return state;
}

async function refreshCountryFeed(country: string): Promise<void> {
  const state = getOrCreateCache(country);
  if (state.inFlight) {
    await state.inFlight;
    return;
  }

  const job = (async () => {
    const [topAppsRes, newAppsRes, newAllAppsRes, topGamesRes, newGamesRes, newAllGamesRes] = await Promise.all([
      fetchJsonWithTimeout(`https://itunes.apple.com/${country}/rss/topfreeapplications/limit=${MAX_RSS_ITEMS}/json`),
      fetchJsonWithTimeout(`https://itunes.apple.com/${country}/rss/newfreeapplications/limit=${MAX_RSS_ITEMS}/json`),
      fetchJsonWithTimeout(`https://itunes.apple.com/${country}/rss/newapplications/limit=${MAX_RSS_ITEMS}/json`),
      fetchJsonWithTimeout(`https://itunes.apple.com/${country}/rss/topfreeapplications/limit=${MAX_RSS_ITEMS}/genre=6014/json`),
      fetchJsonWithTimeout(`https://itunes.apple.com/${country}/rss/newfreeapplications/limit=${MAX_RSS_ITEMS}/genre=6014/json`),
      fetchJsonWithTimeout(`https://itunes.apple.com/${country}/rss/newapplications/limit=${MAX_RSS_ITEMS}/genre=6014/json`),
    ]);

    const merged = new Map<string, LiveFeedStoreItem>();

    // Preserve previous items capped so feed feels continuously enriched across refreshes
    for (const prev of state.items) {
      merged.set(prev.id, { ...prev, isLiveNew: false });
    }

    const pushBatch = (
      payload: unknown,
      kind: LiveFeedKind,
      isNewFeed: boolean,
      isTrendingFeed: boolean
    ) => {
      const entries = extractRssEntries(payload);
      for (const entry of entries) {
        const mapped = mapRssEntryToItem(entry, kind, isNewFeed, isTrendingFeed);
        if (!mapped) continue;
        const alreadyKnown = state.seenIds.has(mapped.id);
        merged.set(mapped.id, {
          ...mapped,
          isLiveNew: !alreadyKnown && state.syncVersion > 0,
        });
      }
    };

    pushBatch(topAppsRes, 'app', false, true);
    pushBatch(newAppsRes, 'app', true, false);
    pushBatch(newAllAppsRes, 'app', true, false);
    pushBatch(topGamesRes, 'game', false, true);
    pushBatch(newGamesRes, 'game', true, false);
    pushBatch(newAllGamesRes, 'game', true, false);

    // Only update cache if upstream returned valid real items
    if (merged.size > 0) {
      let newCount = 0;
      const nextSeen = new Set<string>(state.seenIds);
      for (const id of merged.keys()) {
        if (!state.seenIds.has(id)) {
          if (state.syncVersion > 0) newCount += 1;
          nextSeen.add(id);
        }
      }

      // Cap memory safely at 400 real live entries (220 apps + 180 games max)
      const apps = Array.from(merged.values())
        .filter((i) => i.kind === 'app')
        .slice(0, 220);
      const games = Array.from(merged.values())
        .filter((i) => i.kind === 'game')
        .slice(0, 180);

      state.items = [...apps, ...games];
      state.seenIds = nextSeen;
      state.syncVersion += 1;
      state.lastSyncedAt = Date.now();
      state.newlyDiscoveredCount = newCount;
    }
  })();

  state.inFlight = job;
  try {
    await job;
  } finally {
    state.inFlight = null;
  }
}

export async function getLiveStoreFeed(params: {
  kind?: 'app' | 'game' | 'all';
  country?: string;
  force?: boolean;
}): Promise<LiveFeedResponse> {
  const country = normalizeCountry(params.country);
  const kind = params.kind === 'app' || params.kind === 'game' ? params.kind : 'all';
  const state = getOrCreateCache(country);

  const isStale = Date.now() - state.lastSyncedAt > REFRESH_INTERVAL_MS;
  if (state.items.length === 0 || (params.force && Date.now() - state.lastSyncedAt > 8000)) {
    await refreshCountryFeed(country);
  } else if (isStale) {
    // Non-blocking stale-while-revalidate refresh
    void refreshCountryFeed(country);
  }

  const totalLiveApps = state.items.filter((i) => i.kind === 'app').length;
  const totalLiveGames = state.items.filter((i) => i.kind === 'game').length;
  const filtered = kind === 'all' ? state.items : state.items.filter((i) => i.kind === kind);

  return {
    ok: true,
    source: 'official_public_rss',
    country,
    syncVersion: state.syncVersion,
    lastSyncedAt: state.lastSyncedAt
      ? new Date(state.lastSyncedAt).toISOString()
      : new Date().toISOString(),
    nextRefreshAt: new Date((state.lastSyncedAt || Date.now()) + REFRESH_INTERVAL_MS).toISOString(),
    refreshIntervalSec: Math.round(REFRESH_INTERVAL_MS / 1000),
    newlyDiscoveredCount: state.newlyDiscoveredCount,
    totalLiveApps,
    totalLiveGames,
    items: filtered,
  };
}

export async function searchLiveOfficialStores(params: {
  query: string;
  kind?: 'app' | 'game';
  country?: string;
}): Promise<{ ok: true; query: string; country: string; items: LiveFeedStoreItem[] }> {
  const cleanQuery = String(params.query || '').trim().slice(0, 80);
  const country = normalizeCountry(params.country);
  if (cleanQuery.length < 2) {
    return { ok: true, query: cleanQuery, country, items: [] };
  }

  const genreParam = params.kind === 'game' ? '&genreId=6014' : '';
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanQuery)}&country=${country}&entity=software${genreParam}&limit=28`;
  const data = (await fetchJsonWithTimeout(url)) as { results?: ItunesSearchResult[] } | null;
  const rawResults = Array.isArray(data?.results) ? data.results : [];

  const items: LiveFeedStoreItem[] = [];
  for (const r of rawResults) {
    const mapped = mapItunesSearchItem(r, params.kind);
    if (mapped) items.push(mapped);
  }

  return {
    ok: true,
    query: cleanQuery,
    country,
    items,
  };
}
