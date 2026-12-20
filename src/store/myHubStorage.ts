import type { AppRoute } from '../components/Navbar';
import type { StoreListingItem } from './marketplaceCatalog';

export const MY_HUB_STORAGE_KEY = 'm2m_hub_pinned_items_v1';
export const BROWSER_PENDING_URL_KEY = 'm2m_browser_pending_url';

export type HubGroupId =
  | 'all'
  | 'apps'
  | 'games'
  | 'movies_shows'
  | 'shopping'
  | 'social_chat'
  | 'music_audio'
  | 'ai_tools'
  | 'finance_bills';

export interface HubPinnedEntry {
  id: string;
  kind: 'app' | 'game';
  title: string;
  tagline: string;
  category: string;
  developerName: string;
  iconUrl: string;
  sourceOrigin: StoreListingItem['sourceOrigin'];
  playStorePackageId?: string;
  playStoreUrl?: string;
  playStoreSearchUrl?: string;
  appStoreUrl?: string;
  webLaunchUrl?: string;
  directPackageUrl?: string;
  builtinToolId?: string;
  builtinGameKey?: string;
  pinnedAt: number;
  lastOpenedAt?: number;
}

export const HUB_GROUPS: Array<{ id: HubGroupId; label: string }> = [
  { id: 'all', label: 'All Saved' },
  { id: 'movies_shows', label: 'Movies & Shows' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'games', label: 'Games' },
  { id: 'social_chat', label: 'Social & Chat' },
  { id: 'music_audio', label: 'Music & Audio' },
  { id: 'ai_tools', label: 'AI & Work' },
  { id: 'finance_bills', label: 'Finance & Bills' },
  { id: 'apps', label: 'All Apps' },
];

export const ESSENTIAL_STARTER_IDS: string[] = [
  'm2m-ai-workspace-suite',
  'm2m-quantum-browser',
  'gplay-youtube',
  'gplay-jiohotstar',
  'gplay-netflix',
  'gplay-instagram',
  'gplay-whatsapp',
  'gplay-telegram',
  'gplay-flipkart',
  'gplay-meesho',
  'gplay-amazon-india',
  'gplay-spotify',
  'gplay-chatgpt',
  'phaser-cyber-runner',
  'ws-chess-arena',
  'threejs-hyperdrive',
];

export function resolveStoreIconUrl(item: {
  sourceOrigin: StoreListingItem['sourceOrigin'];
  playStorePackageId?: string;
  title: string;
  iconUrl: string;
}): string {
  if (item.sourceOrigin === 'google_play_verified' && item.playStorePackageId) {
    return `/api/dev-store/app-icon?pkg=${encodeURIComponent(item.playStorePackageId)}&title=${encodeURIComponent(item.title)}`;
  }
  return item.iconUrl;
}

export function listingToHubEntry(item: StoreListingItem): HubPinnedEntry {
  return {
    id: item.id,
    kind: item.kind,
    title: item.title,
    tagline: item.tagline,
    category: item.category,
    developerName: item.developerName,
    iconUrl: resolveStoreIconUrl(item),
    sourceOrigin: item.sourceOrigin,
    playStorePackageId: item.playStorePackageId,
    playStoreUrl: item.playStoreUrl,
    playStoreSearchUrl: item.playStoreSearchUrl,
    appStoreUrl: item.appStoreUrl,
    webLaunchUrl: item.webLaunchUrl,
    directPackageUrl: item.directPackageUrl,
    builtinToolId: item.builtinToolId,
    builtinGameKey: item.builtinGameKey,
    pinnedAt: Date.now(),
  };
}

export function matchesHubGroup(entry: HubPinnedEntry, group: HubGroupId): boolean {
  if (group === 'all') return true;
  if (group === 'games') return entry.kind === 'game';
  if (group === 'apps') return entry.kind === 'app';
  const cat = (entry.category || '').toLowerCase();
  const title = entry.title.toLowerCase();
  if (group === 'movies_shows') {
    return (
      cat === 'entertainment' ||
      /\b(youtube|hotstar|netflix|prime|sony|zee5|mx player|movie|tv|ott)\b/.test(title)
    );
  }
  if (group === 'shopping') {
    return (
      cat === 'shopping' ||
      /\b(flipkart|meesho|amazon|myntra|ajio|zomato|swiggy|blinkit|zepto)\b/.test(title)
    );
  }
  if (group === 'social_chat') {
    return (
      cat === 'social' ||
      /\b(instagram|whatsapp|telegram|facebook|threads|snapchat|discord|reddit|linkedin)\b/.test(title)
    );
  }
  if (group === 'music_audio') {
    return (
      cat === 'music_audio' ||
      /\b(spotify|jiosaavn|pocket fm|kuku fm|music|podcast|audio)\b/.test(title)
    );
  }
  if (group === 'ai_tools') {
    return (
      cat === 'ai_tools' ||
      cat === 'productivity' ||
      cat === 'business' ||
      cat === 'developer_tools' ||
      cat === 'education' ||
      cat === 'video_editing' ||
      cat === 'photography'
    );
  }
  if (group === 'finance_bills') {
    return (
      cat === 'finance' ||
      cat === 'telecom' ||
      /\b(paytm|phonepe|bajaj|airtel|vi |myjio|google pay|groww|upi)\b/.test(title)
    );
  }
  return true;
}

export function isExternalHttpUrl(url?: string): boolean {
  return Boolean(url && /^https?:\/\//i.test(url.trim()));
}

export function launchInM2MBrowser(url: string, onNavigate: (route: AppRoute) => void): boolean {
  const clean = url.trim();
  if (!isExternalHttpUrl(clean)) return false;
  try {
    sessionStorage.setItem(BROWSER_PENDING_URL_KEY, clean);
  } catch {
    // ignore storage errors
  }
  onNavigate({ view: 'tool', toolId: 'browser' });
  return true;
}

export function loadHubItems(): HubPinnedEntry[] {
  try {
    const raw = localStorage.getItem(MY_HUB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is HubPinnedEntry =>
        Boolean(x && typeof x.id === 'string' && typeof x.title === 'string' && (x.kind === 'app' || x.kind === 'game'))
    );
  } catch {
    return [];
  }
}

export function saveHubItems(items: HubPinnedEntry[]): void {
  try {
    localStorage.setItem(MY_HUB_STORAGE_KEY, JSON.stringify(items.slice(0, 200)));
  } catch {
    // ignore storage quota errors
  }
}

export function addHubItem(current: HubPinnedEntry[], item: StoreListingItem): HubPinnedEntry[] {
  if (current.some((entry) => entry.id === item.id)) {
    return current;
  }
  const next = [listingToHubEntry(item), ...current].slice(0, 200);
  saveHubItems(next);
  return next;
}

export function addManyHubItems(
  current: HubPinnedEntry[],
  items: StoreListingItem[]
): HubPinnedEntry[] {
  const existingIds = new Set(current.map((e) => e.id));
  const additions: HubPinnedEntry[] = [];
  for (const item of items) {
    if (!existingIds.has(item.id)) {
      additions.push(listingToHubEntry(item));
      existingIds.add(item.id);
    }
  }
  if (additions.length === 0) return current;
  const next = [...additions, ...current].slice(0, 200);
  saveHubItems(next);
  return next;
}

export function removeHubItem(current: HubPinnedEntry[], id: string): HubPinnedEntry[] {
  const next = current.filter((entry) => entry.id !== id);
  saveHubItems(next);
  return next;
}

export function touchHubItemOpened(current: HubPinnedEntry[], id: string): HubPinnedEntry[] {
  const next = current.map((entry) =>
    entry.id === id ? { ...entry, lastOpenedAt: Date.now() } : entry
  );
  saveHubItems(next);
  return next;
}
