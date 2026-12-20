import storeHeroImg from '../assets/images/m2m_app_store_hero_1797592770689.jpg';
import devBannerImg from '../assets/images/m2m_dev_console_banner_1797592773586.jpg';
import appTileImg from '../assets/images/m2m_app_showcase_tile_1797592773622.jpg';
import chessArenaImg from '../assets/images/game_chess_arena_1797509670492.jpg';
import cyberRunnerImg from '../assets/images/game_phaser_cyber_runner_1797509672786.jpg';
import hyperdriveImg from '../assets/images/game_threejs_hyperdrive_1797509670012.jpg';
import gamesHeroImg from '../assets/images/games_hub_hero_1797509670721.jpg';
import workspaceHeroImg from '../assets/images/hero_m2m_workspace_1796385209233.jpg';
import writingShowcaseImg from '../assets/images/tool_showcase_writing_1796385210495.jpg';
import { GOOGLE_PLAY_APPS_EXPANSION } from './googlePlayAppsCatalog';
import { GOOGLE_PLAY_GAMES_EXPANSION } from './googlePlayGamesCatalog';

export const STORE_ARTWORK = {
  storeHero: storeHeroImg,
  devBanner: devBannerImg,
  appTile: appTileImg,
  gamesHero: gamesHeroImg,
  workspaceHero: workspaceHeroImg,
  writingShowcase: writingShowcaseImg,
  chessArena: chessArenaImg,
  cyberRunner: cyberRunnerImg,
  hyperdrive: hyperdriveImg,
};

export type StoreListingKind = 'app' | 'game';

export type StorePlatformTarget = 'android' | 'ios' | 'web' | 'windows' | 'macos' | 'linux';

export type StoreAppCategoryId =
  | 'featured'
  | 'trending'
  | 'new_releases'
  | 'popular'
  | 'productivity'
  | 'education'
  | 'business'
  | 'entertainment'
  | 'music_audio'
  | 'social'
  | 'shopping'
  | 'finance'
  | 'telecom'
  | 'travel'
  | 'health_fitness'
  | 'news_reading'
  | 'ai_tools'
  | 'photography'
  | 'video_editing'
  | 'utility'
  | 'developer_tools';

export type StoreGameCategoryId =
  | '2d'
  | '3d'
  | 'racing'
  | 'action'
  | 'adventure'
  | 'puzzle'
  | 'multiplayer'
  | 'casual'
  | 'kids'
  | 'educational';

export interface StoreCategoryDef<T extends string> {
  id: T;
  name: string;
  description: string;
}

export const APP_DISCOVERY_FILTERS: StoreCategoryDef<'featured' | 'trending' | 'new_releases' | 'popular'>[] = [
  { id: 'featured', name: 'Featured Apps', description: 'Editor-verified flagship M2M & Google Play releases.' },
  { id: 'trending', name: 'Trending Apps', description: 'Fastest-rising apps across Web, Android, iOS & PC.' },
  { id: 'new_releases', name: 'New Releases', description: 'Freshly approved developer launches & major updates.' },
  { id: 'popular', name: 'Popular Apps', description: 'Highest community downloads & top verified ratings.' },
];

export const APP_DOMAIN_CATEGORIES: StoreCategoryDef<
  Exclude<StoreAppCategoryId, 'featured' | 'trending' | 'new_releases' | 'popular'>
>[] = [
  { id: 'ai_tools', name: 'AI Tools', description: 'Autonomous assistants, LLMs, voice & image intelligence.' },
  { id: 'social', name: 'Social & Messaging', description: 'Communities, Reels, chat, calls & creator networks.' },
  { id: 'entertainment', name: 'Entertainment & OTT', description: 'Streaming, movies, live sports & video players.' },
  { id: 'music_audio', name: 'Music & Audio', description: 'Music streaming, podcasts, audiobooks & audio series.' },
  { id: 'shopping', name: 'Shopping & Delivery', description: 'E-commerce, fashion, groceries & food delivery.' },
  { id: 'finance', name: 'Finance & UPI', description: 'UPI payments, banking, EMIs, investing & bills.' },
  { id: 'telecom', name: 'Telecom & Bills', description: 'Mobile recharge, broadband, DTH & operator self-care.' },
  { id: 'photography', name: 'Photography', description: 'RAW enhancement, retouching & creative filters.' },
  { id: 'video_editing', name: 'Video Editing', description: 'Multi-track editors, reels & timeline studios.' },
  { id: 'productivity', name: 'Productivity', description: 'Notes, docs, team workflows & cloud workspaces.' },
  { id: 'education', name: 'Education', description: 'STEM learning, language tutors & exam prep platforms.' },
  { id: 'business', name: 'Business', description: 'Spreadsheets, invoicing, CRM & enterprise suites.' },
  { id: 'travel', name: 'Travel & Maps', description: 'GPS navigation, trains, flights, rides & hotels.' },
  { id: 'health_fitness', name: 'Health & Fitness', description: 'Workouts, GPS runs, nutrition & wellness trackers.' },
  { id: 'news_reading', name: 'News & Reading', description: 'Daily headlines, encyclopedias & quick summaries.' },
  { id: 'utility', name: 'Utility Apps', description: 'Browsers, PDF tools, DigiLocker & system utilities.' },
  { id: 'developer_tools', name: 'Developer Tools', description: 'IDEs, terminals, Git clients & DevOps tools.' },
];

export const ALL_APP_CATEGORIES: StoreCategoryDef<StoreAppCategoryId>[] = [
  ...APP_DISCOVERY_FILTERS,
  ...APP_DOMAIN_CATEGORIES,
];

export const STORE_GAME_CATEGORIES: StoreCategoryDef<StoreGameCategoryId>[] = [
  { id: '2d', name: '2D Games', description: 'Phaser & HTML5 2D sprite adventures.' },
  { id: '3d', name: '3D Games', description: 'Three.js, Unity & Unreal 3D experiences.' },
  { id: 'racing', name: 'Racing Games', description: 'Anti-gravity circuits & motorsport simulators.' },
  { id: 'action', name: 'Action Games', description: 'High-tempo combat & arcade wave defense.' },
  { id: 'adventure', name: 'Adventure Games', description: 'Quests, open maps & exploration realms.' },
  { id: 'puzzle', name: 'Puzzle Games', description: 'Logic vaults, chess tactics & spatial challenges.' },
  { id: 'multiplayer', name: 'Multiplayer Games', description: 'Real-time WebSocket & cross-platform arenas.' },
  { id: 'casual', name: 'Casual Games', description: 'Instant pick-up-and-play titles for every screen.' },
  { id: 'kids', name: 'Kids Games', description: 'Child-safe 3+ and 7+ curated games.' },
  { id: 'educational', name: 'Educational Games', description: 'Interactive STEM, math & strategy games.' },
];

export interface StoreListingItem {
  id: string;
  kind: StoreListingKind;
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
  platforms: StorePlatformTarget[];
  sourceOrigin: 'm2m_official' | 'm2m_developer' | 'google_play_verified' | 'live_official_feed';
  playStorePackageId?: string;
  playStoreUrl?: string;
  playStoreSearchUrl?: string;
  appStoreUrl?: string;
  webLaunchUrl?: string;
  directPackageUrl?: string;
  builtinToolId?: string;
  builtinGameKey?: string;
  packageFormatLabel: string;
  packageSizeLabel: string;
  sha256Preview?: string;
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
  isLiveNew?: boolean;
  releasedAt?: string;
  releaseNotes: string;
  compatibilityNote: string;
  engineOrStack: string;
  status: 'approved' | 'suspended' | 'removed';
}

export const PLATFORM_LABELS: Record<StorePlatformTarget, string> = {
  android: 'Android',
  ios: 'iOS',
  web: 'Web / PWA',
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};

export const OFFICIAL_AND_GOOGLE_PLAY_CATALOG: StoreListingItem[] = [
  // --- M2M Official Flagship Apps ---
  {
    id: 'm2m-ai-workspace-suite',
    kind: 'app',
    slug: 'm2m-ai-workspace-suite',
    title: 'M2M AI Super App',
    tagline: '18 AI Workspaces · ULTRON Voice Agent · Browser · Studio',
    description:
      'Complete unified AI productivity, creative media, live browser, ULTRON voice automation, and cloud workspace suite built for m2mai.online across Android PWA/APK, iOS, Windows, macOS, and Desktop browsers.',
    category: 'ai_tools',
    secondaryCategories: ['featured', 'trending', 'popular', 'productivity'],
    developerId: 'M2MDEV-OFFICIAL',
    developerUid: 'm2m_official',
    developerName: 'M2M AI Interactive',
    version: '4.2.0',
    ageRating: '7+',
    platforms: ['android', 'ios', 'web', 'windows', 'macos', 'linux'],
    sourceOrigin: 'm2m_official',
    webLaunchUrl: '/?tool=chat',
    builtinToolId: 'chat',
    packageFormatLabel: 'PWA / Android APK / Desktop',
    packageSizeLabel: '18.4 MB',
    sha256Preview: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    iconUrl: appTileImg,
    screenshots: [storeHeroImg, workspaceHeroImg],
    ratingAvg: 4.9,
    ratingCount: 1842,
    downloadsCount: 142500,
    activeUsersCount: 48200,
    isFeatured: true,
    isTrending: true,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Added M2M App Store, M2M Developer Console, and 180-language AI Translation Engine.',
    compatibilityNote: 'Android 9+, iOS 15+, Chrome/Edge/Safari, Windows 10/11',
    engineOrStack: 'React 19 + TypeScript + Gemini + Firebase',
    status: 'approved',
  },
  {
    id: 'm2m-studio-editor',
    kind: 'app',
    slug: 'm2m-studio-editor',
    title: 'M2M Studio Pro (Photo & Video)',
    tagline: 'Non-destructive canvas layers, color grading & FFmpeg timeline export',
    description:
      'Browser & desktop-grade creative studio featuring AI photo retouching, thumbnail design, logo vector composer, audio mastering, and FFmpeg client-side video export.',
    category: 'video_editing',
    secondaryCategories: ['featured', 'photography', 'new_releases'],
    developerId: 'M2MDEV-OFFICIAL',
    developerUid: 'm2m_official',
    developerName: 'M2M AI Interactive',
    version: '2.8.1',
    ageRating: '7+',
    platforms: ['web', 'windows', 'macos', 'android'],
    sourceOrigin: 'm2m_official',
    webLaunchUrl: '/?tool=studio',
    builtinToolId: 'studio',
    packageFormatLabel: 'WebAssembly + Cloud Sync',
    packageSizeLabel: '24.2 MB',
    iconUrl: writingShowcaseImg,
    screenshots: [workspaceHeroImg, appTileImg],
    ratingAvg: 4.8,
    ratingCount: 910,
    downloadsCount: 68400,
    activeUsersCount: 21900,
    isFeatured: true,
    isTrending: false,
    isNewRelease: true,
    isPopular: true,
    releaseNotes: 'Cloud project snapshots up to 180 KB with immutable version history.',
    compatibilityNote: 'WebGL 2 browser, Windows 10+, Android 10+',
    engineOrStack: 'Konva + FFmpeg.wasm + React',
    status: 'approved',
  },
  {
    id: 'm2m-quantum-browser',
    kind: 'app',
    slug: 'm2m-quantum-browser',
    title: 'M2M Live AI Browser',
    tagline: 'Fast live web proxy, reader view, ad shield & instant page translation',
    description:
      'Full live internet browser with Google, DuckDuckGo, Bing & Yandex search modes, Mobile/Desktop UA switcher, reader mode, bookmarks cloud sync, and instant AI summarization.',
    category: 'utility',
    secondaryCategories: ['trending', 'popular', 'ai_tools'],
    developerId: 'M2MDEV-OFFICIAL',
    developerUid: 'm2m_official',
    developerName: 'M2M AI Interactive',
    version: '3.5.0',
    ageRating: '7+',
    platforms: ['web', 'android', 'ios', 'windows'],
    sourceOrigin: 'm2m_official',
    webLaunchUrl: '/?tool=browser',
    builtinToolId: 'browser',
    packageFormatLabel: 'Secure Cloud Proxy Web App',
    packageSizeLabel: '6.1 MB',
    iconUrl: storeHeroImg,
    screenshots: [storeHeroImg, devBannerImg],
    ratingAvg: 4.7,
    ratingCount: 740,
    downloadsCount: 54100,
    activeUsersCount: 19400,
    isFeatured: true,
    isTrending: true,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Improved mobile UA switching, ad blocking, and Google Search compatibility.',
    compatibilityNote: 'Works on all mobile & desktop browsers',
    engineOrStack: 'Express Proxy + React + Cloud Bookmarks',
    status: 'approved',
  },

  // --- Verified Google Play Store Apps Directory (Official Play Store Links) ---
  {
    id: 'gplay-google-gemini',
    kind: 'app',
    slug: 'gplay-google-gemini',
    title: 'Google Gemini (Play Store)',
    tagline: 'Official Google AI assistant app from Google Play Store',
    description:
      'Verified Google Play Store listing for Google Gemini. Opens the official Google Play Store distribution page for genuine signed Android installation and Google Play Protect updates.',
    category: 'ai_tools',
    secondaryCategories: ['featured', 'trending', 'popular'],
    developerId: 'GPLAY-GOOGLE',
    developerUid: 'google_play_verified',
    developerName: 'Google LLC · Google Play',
    version: 'Google Play Latest',
    ageRating: '12+',
    platforms: ['android', 'ios', 'web'],
    sourceOrigin: 'google_play_verified',
    playStorePackageId: 'com.google.android.apps.bard',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.google.android.apps.bard',
    appStoreUrl: 'https://apps.apple.com/app/google-gemini/id6477489729',
    webLaunchUrl: 'https://gemini.google.com',
    packageFormatLabel: 'Official Google Play Listing',
    packageSizeLabel: 'Google Play Managed',
    iconUrl: appTileImg,
    screenshots: [storeHeroImg],
    ratingAvg: 4.6,
    ratingCount: 1250000,
    downloadsCount: 500000000,
    activeUsersCount: 150000000,
    isFeatured: true,
    isTrending: true,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Official Google Play Store distribution verified via package ID com.google.android.apps.bard.',
    compatibilityNote: 'Android 10+ via Google Play Store',
    engineOrStack: 'Google Play Verified Android App',
    status: 'approved',
  },
  {
    id: 'gplay-whatsapp',
    kind: 'app',
    slug: 'gplay-whatsapp',
    title: 'WhatsApp Messenger (Play Store)',
    tagline: 'End-to-end encrypted messaging & HD calls · Official Play Store',
    description:
      'Official Google Play Store listing for WhatsApp Messenger (com.whatsapp). Install safely directly from Google Play Protect.',
    category: 'productivity',
    secondaryCategories: ['popular', 'business'],
    developerId: 'GPLAY-WHATSAPP',
    developerUid: 'google_play_verified',
    developerName: 'WhatsApp LLC · Google Play',
    version: 'Google Play Latest',
    ageRating: '12+',
    platforms: ['android', 'ios', 'web', 'windows', 'macos'],
    sourceOrigin: 'google_play_verified',
    playStorePackageId: 'com.whatsapp',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.whatsapp',
    appStoreUrl: 'https://apps.apple.com/app/whatsapp-messenger/id310633997',
    webLaunchUrl: 'https://web.whatsapp.com',
    packageFormatLabel: 'Official Google Play Listing',
    packageSizeLabel: 'Google Play Managed',
    iconUrl: workspaceHeroImg,
    screenshots: [workspaceHeroImg],
    ratingAvg: 4.4,
    ratingCount: 192000000,
    downloadsCount: 5000000000,
    activeUsersCount: 2000000000,
    isFeatured: false,
    isTrending: true,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Official signed release on Google Play Store & WhatsApp Web.',
    compatibilityNote: 'Android 5.0+ · iOS 12+ · Desktop',
    engineOrStack: 'Native Android / iOS / Web',
    status: 'approved',
  },
  {
    id: 'gplay-youtube',
    kind: 'app',
    slug: 'gplay-youtube',
    title: 'YouTube (Play Store)',
    tagline: 'Official streaming, Shorts, podcasts & creator channels',
    description:
      'Verified Google Play Store entry for YouTube (com.google.android.youtube). Launch on Google Play or explore inside M2M AI YouTube.',
    category: 'entertainment',
    secondaryCategories: ['featured', 'popular', 'trending'],
    developerId: 'GPLAY-GOOGLE',
    developerUid: 'google_play_verified',
    developerName: 'Google LLC · Google Play',
    version: 'Google Play Latest',
    ageRating: '12+',
    platforms: ['android', 'ios', 'web'],
    sourceOrigin: 'google_play_verified',
    playStorePackageId: 'com.google.android.youtube',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.google.android.youtube',
    webLaunchUrl: 'https://www.youtube.com',
    packageFormatLabel: 'Official Google Play Listing',
    packageSizeLabel: 'Google Play Managed',
    iconUrl: storeHeroImg,
    screenshots: [storeHeroImg],
    ratingAvg: 4.3,
    ratingCount: 155000000,
    downloadsCount: 10000000000,
    activeUsersCount: 2500000000,
    isFeatured: true,
    isTrending: true,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Verified official Google Play distribution.',
    compatibilityNote: 'Android 8.0+ · iOS 14+',
    engineOrStack: 'Native Mobile + Web',
    status: 'approved',
  },
  {
    id: 'gplay-canva',
    kind: 'app',
    slug: 'gplay-canva',
    title: 'Canva: Design, Art & AI Editor',
    tagline: 'Official Google Play Store graphic design & video studio',
    description:
      'Verified Google Play Store listing for Canva (com.canva.editor). Create social posts, logos, presentations, and short videos directly via official Google Play install.',
    category: 'photography',
    secondaryCategories: ['video_editing', 'business', 'popular', 'featured'],
    developerId: 'GPLAY-CANVA',
    developerUid: 'google_play_verified',
    developerName: 'Canva · Google Play',
    version: 'Google Play Latest',
    ageRating: '3+',
    platforms: ['android', 'ios', 'web', 'windows', 'macos'],
    sourceOrigin: 'google_play_verified',
    playStorePackageId: 'com.canva.editor',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.canva.editor',
    webLaunchUrl: 'https://www.canva.com',
    packageFormatLabel: 'Official Google Play Listing',
    packageSizeLabel: 'Google Play Managed',
    iconUrl: writingShowcaseImg,
    screenshots: [writingShowcaseImg],
    ratingAvg: 4.8,
    ratingCount: 18500000,
    downloadsCount: 500000000,
    activeUsersCount: 175000000,
    isFeatured: true,
    isTrending: false,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Official Google Play signed build.',
    compatibilityNote: 'Android 7.0+ · iOS 14+ · Web',
    engineOrStack: 'Google Play Verified App',
    status: 'approved',
  },
  {
    id: 'gplay-capcut',
    kind: 'app',
    slug: 'gplay-capcut',
    title: 'CapCut — Video Editor (Play Store)',
    tagline: '4K timeline editing, auto captions & stabilization',
    description:
      'Verified Google Play Store listing for CapCut (com.lemon.lvoverseas). Opens the genuine Google Play Store page for verified Android installation.',
    category: 'video_editing',
    secondaryCategories: ['trending', 'popular'],
    developerId: 'GPLAY-BYTEDANCE',
    developerUid: 'google_play_verified',
    developerName: 'Bytedance Pte. Ltd. · Google Play',
    version: 'Google Play Latest',
    ageRating: '12+',
    platforms: ['android', 'ios', 'web', 'windows', 'macos'],
    sourceOrigin: 'google_play_verified',
    playStorePackageId: 'com.lemon.lvoverseas',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.lemon.lvoverseas',
    packageFormatLabel: 'Official Google Play Listing',
    packageSizeLabel: 'Google Play Managed',
    iconUrl: devBannerImg,
    screenshots: [devBannerImg],
    ratingAvg: 4.5,
    ratingCount: 11200000,
    downloadsCount: 1000000000,
    activeUsersCount: 310000000,
    isFeatured: false,
    isTrending: true,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Verified Google Play Store distribution.',
    compatibilityNote: 'Android 6.0+',
    engineOrStack: 'Google Play Verified App',
    status: 'approved',
  },
  {
    id: 'gplay-duolingo',
    kind: 'app',
    slug: 'gplay-duolingo',
    title: 'Duolingo: Language Lessons (Play Store)',
    tagline: 'Gamified 40+ language courses · Official Play Store',
    description:
      'Verified Google Play Store listing for Duolingo (com.duolingo). Learn English, Hindi, Spanish, Japanese, French, and more via official Google Play release.',
    category: 'education',
    secondaryCategories: ['popular', 'new_releases'],
    developerId: 'GPLAY-DUOLINGO',
    developerUid: 'google_play_verified',
    developerName: 'Duolingo · Google Play',
    version: 'Google Play Latest',
    ageRating: '3+',
    platforms: ['android', 'ios', 'web'],
    sourceOrigin: 'google_play_verified',
    playStorePackageId: 'com.duolingo',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.duolingo',
    webLaunchUrl: 'https://www.duolingo.com',
    packageFormatLabel: 'Official Google Play Listing',
    packageSizeLabel: 'Google Play Managed',
    iconUrl: appTileImg,
    screenshots: [appTileImg],
    ratingAvg: 4.7,
    ratingCount: 24500000,
    downloadsCount: 500000000,
    activeUsersCount: 95000000,
    isFeatured: true,
    isTrending: false,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Official Google Play Store release.',
    compatibilityNote: 'Android 8.0+ · iOS 15+ · Web',
    engineOrStack: 'Google Play Verified App',
    status: 'approved',
  },
  {
    id: 'gplay-notion',
    kind: 'app',
    slug: 'gplay-notion',
    title: 'Notion: Notes, Tasks & AI (Play Store)',
    tagline: 'Connected workspace for docs, wikis & project boards',
    description:
      'Verified Google Play Store listing for Notion (notion.id). Sync docs, kanban sprints, and knowledge bases seamlessly across phone and desktop.',
    category: 'business',
    secondaryCategories: ['productivity', 'new_releases'],
    developerId: 'GPLAY-NOTION',
    developerUid: 'google_play_verified',
    developerName: 'Notion Labs, Inc. · Google Play',
    version: 'Google Play Latest',
    ageRating: '3+',
    platforms: ['android', 'ios', 'web', 'windows', 'macos'],
    sourceOrigin: 'google_play_verified',
    playStorePackageId: 'notion.id',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=notion.id',
    webLaunchUrl: 'https://www.notion.so',
    packageFormatLabel: 'Official Google Play Listing',
    packageSizeLabel: 'Google Play Managed',
    iconUrl: workspaceHeroImg,
    screenshots: [workspaceHeroImg],
    ratingAvg: 4.7,
    ratingCount: 840000,
    downloadsCount: 50000000,
    activeUsersCount: 35000000,
    isFeatured: false,
    isTrending: true,
    isNewRelease: true,
    isPopular: false,
    releaseNotes: 'Verified official Google Play distribution.',
    compatibilityNote: 'Android 7.0+ · Web · Desktop',
    engineOrStack: 'Google Play Verified App',
    status: 'approved',
  },
  {
    id: 'gplay-github',
    kind: 'app',
    slug: 'gplay-github',
    title: 'GitHub Mobile (Play Store)',
    tagline: 'Review PRs, merge builds & inspect code repositories on mobile',
    description:
      'Verified Google Play Store listing for GitHub (com.github.android). Manage commits, issues, Actions workflows, and pull requests from any Android or iOS device.',
    category: 'developer_tools',
    secondaryCategories: ['productivity', 'new_releases'],
    developerId: 'GPLAY-GITHUB',
    developerUid: 'google_play_verified',
    developerName: 'GitHub · Google Play',
    version: 'Google Play Latest',
    ageRating: '3+',
    platforms: ['android', 'ios', 'web'],
    sourceOrigin: 'google_play_verified',
    playStorePackageId: 'com.github.android',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.github.android',
    webLaunchUrl: 'https://github.com',
    packageFormatLabel: 'Official Google Play Listing',
    packageSizeLabel: 'Google Play Managed',
    iconUrl: devBannerImg,
    screenshots: [devBannerImg],
    ratingAvg: 4.8,
    ratingCount: 280000,
    downloadsCount: 10000000,
    activeUsersCount: 8000000,
    isFeatured: true,
    isTrending: false,
    isNewRelease: true,
    isPopular: false,
    releaseNotes: 'Official Google Play distribution for software engineers.',
    compatibilityNote: 'Android 8.0+ · iOS 15+',
    engineOrStack: 'Google Play Verified Dev App',
    status: 'approved',
  },

  // --- M2M Official Playable Games + Verified Google Play Store Games ---
  {
    id: 'phaser-cyber-runner',
    kind: 'game',
    slug: 'phaser-cyber-runner',
    title: 'Cyber Runner: StarBlaster 2D',
    tagline: 'Official Phaser 3 action shooter · Instant sandbox play',
    description:
      'High-FPS Phaser 3 WebGL/Canvas arcade action game running inside the M2M Games Store. Collect plasma cores, activate shields, and climb verified skill leaderboards (100% free, zero wagering).',
    category: 'action',
    secondaryCategories: ['2d', 'casual'],
    developerId: 'M2MDEV-OFFICIAL',
    developerUid: 'm2m_official',
    developerName: 'M2M Interactive Studios',
    version: '1.6.0',
    ageRating: '7+',
    platforms: ['web', 'android', 'ios', 'windows'],
    sourceOrigin: 'm2m_official',
    builtinGameKey: 'phaser_starblaster',
    packageFormatLabel: 'Phaser 3 HTML5 Instant Play',
    packageSizeLabel: '4.8 MB',
    iconUrl: cyberRunnerImg,
    screenshots: [cyberRunnerImg, gamesHeroImg],
    ratingAvg: 4.9,
    ratingCount: 642,
    downloadsCount: 38200,
    activeUsersCount: 12400,
    isFeatured: true,
    isTrending: true,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: '60 FPS Phaser physics & anti-cheat session token verification.',
    compatibilityNote: 'Any modern browser, Android, iOS, Windows PC',
    engineOrStack: 'Phaser 3 + WebAudio + TypeScript',
    status: 'approved',
  },
  {
    id: 'threejs-hyperdrive',
    kind: 'game',
    slug: 'threejs-hyperdrive',
    title: 'Hyperdrive 3D Circuit',
    tagline: 'Three.js anti-gravity 3D racer · Touch & keyboard controls',
    description:
      'Futuristic 3D racing title powered by Three.js WebGL with HDR craft reflections, nitro boost gates, and responsive multi-platform controls.',
    category: 'racing',
    secondaryCategories: ['3d', 'action'],
    developerId: 'M2MDEV-OFFICIAL',
    developerUid: 'm2m_official',
    developerName: 'M2M Interactive Studios',
    version: '1.4.2',
    ageRating: '7+',
    platforms: ['web', 'android', 'ios', 'windows', 'macos'],
    sourceOrigin: 'm2m_official',
    builtinGameKey: 'threejs_racer',
    packageFormatLabel: 'Three.js WebGL 3D Build',
    packageSizeLabel: '7.4 MB',
    iconUrl: hyperdriveImg,
    screenshots: [hyperdriveImg, gamesHeroImg],
    ratingAvg: 4.8,
    ratingCount: 518,
    downloadsCount: 29400,
    activeUsersCount: 9800,
    isFeatured: true,
    isTrending: true,
    isNewRelease: true,
    isPopular: true,
    releaseNotes: 'Dynamic boost rings and touch pad steering calibrated for phones.',
    compatibilityNote: 'WebGL 2.0 browsers & Capacitor mobile shell',
    engineOrStack: 'Three.js WebGL 3D',
    status: 'approved',
  },
  {
    id: 'ws-chess-arena',
    kind: 'game',
    slug: 'ws-chess-arena',
    title: 'Quantum Chess Arena',
    tagline: 'Live WebSocket multiplayer chess rooms + Kids-safe 3+ mode',
    description:
      'Server-authoritative multiplayer chess over WebSockets (/ws/games) with 6-character room codes, legal move validation, and solo practice board. Zero real-money wagering.',
    category: 'multiplayer',
    secondaryCategories: ['puzzle', 'educational', 'kids'],
    developerId: 'M2MDEV-OFFICIAL',
    developerUid: 'm2m_official',
    developerName: 'M2M Interactive Studios',
    version: '2.1.0',
    ageRating: '3+',
    platforms: ['web', 'android', 'ios', 'windows'],
    sourceOrigin: 'm2m_official',
    builtinGameKey: 'ws_chess',
    packageFormatLabel: 'WebSocket Live Multiplayer',
    packageSizeLabel: '3.2 MB',
    iconUrl: chessArenaImg,
    screenshots: [chessArenaImg],
    ratingAvg: 4.9,
    ratingCount: 890,
    downloadsCount: 44800,
    activeUsersCount: 15100,
    isFeatured: true,
    isTrending: false,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Added instant room-code invites and pawn promotion verification.',
    compatibilityNote: 'Cross-device real-time multiplayer',
    engineOrStack: 'WebSocket + React Board Engine',
    status: 'approved',
  },
  {
    id: 'gplay-asphalt-legends',
    kind: 'game',
    slug: 'gplay-asphalt-legends',
    title: 'Asphalt Legends Unite (Play Store)',
    tagline: 'Console-grade 3D arcade racing · Official Play Store',
    description:
      'Verified Google Play Store listing for Asphalt Legends Unite (com.gameloft.android.ANMP.GloftA9HM). Links directly to official Google Play Protect signed installer.',
    category: 'racing',
    secondaryCategories: ['3d', 'multiplayer', 'action'],
    developerId: 'GPLAY-GAMELOFT',
    developerUid: 'google_play_verified',
    developerName: 'Gameloft SE · Google Play',
    version: 'Google Play Latest',
    ageRating: '12+',
    platforms: ['android', 'ios', 'windows'],
    sourceOrigin: 'google_play_verified',
    playStorePackageId: 'com.gameloft.android.ANMP.GloftA9HM',
    playStoreUrl:
      'https://play.google.com/store/apps/details?id=com.gameloft.android.ANMP.GloftA9HM',
    packageFormatLabel: 'Official Google Play Game',
    packageSizeLabel: 'Google Play Managed',
    iconUrl: hyperdriveImg,
    screenshots: [hyperdriveImg],
    ratingAvg: 4.6,
    ratingCount: 4200000,
    downloadsCount: 100000000,
    activeUsersCount: 18000000,
    isFeatured: true,
    isTrending: true,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Official Google Play cross-play multiplayer racing build.',
    compatibilityNote: 'Android 9.0+ with Vulkan / OpenGL ES 3.2',
    engineOrStack: 'Google Play Verified 3D Game',
    status: 'approved',
  },
  {
    id: 'gplay-minecraft',
    kind: 'game',
    slug: 'gplay-minecraft',
    title: 'Minecraft: Play with Friends (Play Store)',
    tagline: 'Endless 3D adventure, creative building & realms · Official Play Store',
    description:
      'Verified Google Play Store listing for Minecraft (com.mojang.minecraftpe). Safe family-friendly sandbox adventure linked to official Google Play Store.',
    category: 'adventure',
    secondaryCategories: ['3d', 'kids', 'multiplayer', 'casual'],
    developerId: 'GPLAY-MOJANG',
    developerUid: 'google_play_verified',
    developerName: 'Mojang · Google Play',
    version: 'Google Play Latest',
    ageRating: '7+',
    platforms: ['android', 'ios', 'windows'],
    sourceOrigin: 'google_play_verified',
    playStorePackageId: 'com.mojang.minecraftpe',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.mojang.minecraftpe',
    packageFormatLabel: 'Official Google Play Game',
    packageSizeLabel: 'Google Play Managed',
    iconUrl: gamesHeroImg,
    screenshots: [gamesHeroImg],
    ratingAvg: 4.6,
    ratingCount: 5400000,
    downloadsCount: 50000000,
    activeUsersCount: 14000000,
    isFeatured: true,
    isTrending: false,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Verified official Google Play Store listing.',
    compatibilityNote: 'Android 8.0+ · iOS · Windows',
    engineOrStack: 'Google Play Verified 3D Sandbox',
    status: 'approved',
  },
  {
    id: 'gplay-subway-surfers',
    kind: 'game',
    slug: 'gplay-subway-surfers',
    title: 'Subway Surfers (Play Store)',
    tagline: 'Classic endless 3D casual arcade dash · Official Play Store',
    description:
      'Verified Google Play Store listing for Subway Surfers (com.kiloo.subwaysurf). Kid-friendly casual runner linked directly to Google Play.',
    category: 'casual',
    secondaryCategories: ['3d', 'kids', 'action'],
    developerId: 'GPLAY-SYBO',
    developerUid: 'google_play_verified',
    developerName: 'SYBO Games · Google Play',
    version: 'Google Play Latest',
    ageRating: '7+',
    platforms: ['android', 'ios'],
    sourceOrigin: 'google_play_verified',
    playStorePackageId: 'com.kiloo.subwaysurf',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.kiloo.subwaysurf',
    packageFormatLabel: 'Official Google Play Game',
    packageSizeLabel: 'Google Play Managed',
    iconUrl: cyberRunnerImg,
    screenshots: [cyberRunnerImg],
    ratingAvg: 4.6,
    ratingCount: 41000000,
    downloadsCount: 1000000000,
    activeUsersCount: 120000000,
    isFeatured: false,
    isTrending: true,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Official signed release on Google Play Store.',
    compatibilityNote: 'Android 6.0+',
    engineOrStack: 'Google Play Verified Unity Game',
    status: 'approved',
  },
  {
    id: 'gplay-chess-com',
    kind: 'game',
    slug: 'gplay-chess-com',
    title: 'Chess - Play & Learn (Play Store)',
    tagline: 'Puzzles, bots & live multiplayer chess · Official Play Store',
    description:
      'Verified Google Play Store listing for Chess.com (com.chess). Sharpen endgame tactics, solve daily puzzles, and play ranked skill games.',
    category: 'puzzle',
    secondaryCategories: ['educational', 'multiplayer', '2d'],
    developerId: 'GPLAY-CHESS',
    developerUid: 'google_play_verified',
    developerName: 'Chess.com · Google Play',
    version: 'Google Play Latest',
    ageRating: '3+',
    platforms: ['android', 'ios', 'web'],
    sourceOrigin: 'google_play_verified',
    playStorePackageId: 'com.chess',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.chess',
    webLaunchUrl: 'https://www.chess.com',
    packageFormatLabel: 'Official Google Play Game',
    packageSizeLabel: 'Google Play Managed',
    iconUrl: chessArenaImg,
    screenshots: [chessArenaImg],
    ratingAvg: 4.8,
    ratingCount: 2800000,
    downloadsCount: 100000000,
    activeUsersCount: 30000000,
    isFeatured: true,
    isTrending: false,
    isNewRelease: false,
    isPopular: true,
    releaseNotes: 'Verified official Google Play distribution.',
    compatibilityNote: 'Android 7.0+ · iOS · Web',
    engineOrStack: 'Google Play Verified Strategy Game',
    status: 'approved',
  },
  ...GOOGLE_PLAY_APPS_EXPANSION,
  ...GOOGLE_PLAY_GAMES_EXPANSION,
];

export interface PolicyDocumentSection {
  id: string;
  title: string;
  summary: string;
  clauses: string[];
}

export const DEVELOPER_STORE_POLICIES: PolicyDocumentSection[] = [
  {
    id: 'developer_terms',
    title: '1. M2M Developer Registration & One-Time Fee Terms',
    summary: 'Transparent one-time fee (India ₹49 INR · International $0.99 USD) with zero recurring developer tax.',
    clauses: [
      'Developer registration carries a single one-time fee: ₹49 INR for India developers and $0.99 USD for International developers (shown in supported local currencies with transparent FX rates).',
      'There are zero recurring annual developer registration renewal fees.',
      'Developer accounts activate strictly after server-side payment / webhook verification or administrator transfer verification.',
      'M2M AI does NOT guarantee any developer income, download volume, or ad revenue.',
    ],
  },
  {
    id: 'publishing_security',
    title: '2. Publishing, Security Scanning & Platform Distribution Rules',
    summary: 'Never auto-publish unverified third-party binaries; strict platform signing & sandbox isolation.',
    clauses: [
      'Every uploaded app, game, or version update undergoes automated extension, size, SHA-256 hash, malware heuristic, and anti-gambling compliance scanning followed by Admin review before going live.',
      'Android APK/AAB packages must use unique package IDs and authentic developer signing keys. Official Google Play listings in M2M Store route to genuine Google Play Store pages.',
      'iOS submissions require valid App Store / TestFlight distribution links or eligible notarized metadata bundles signed under Apple Developer guidelines.',
      'HTML5 & Web games execute inside an isolated iframe sandbox with strict Content-Security-Policy (CSP) headers and zero access to user session tokens or cookies.',
      'PC applications (Windows, macOS, Linux) must expose verified SHA-256 integrity checksums and clean code provenance.',
    ],
  },
  {
    id: 'copyright_ip',
    title: '3. Copyright, IP Verification & Takedown Procedure',
    summary: 'Strict intellectual property ownership declaration and fast DMCA / Indian Copyright Act takedown workflow.',
    clauses: [
      'Developers must legally declare full intellectual property ownership or written distribution authorization for every binary, icon, screenshot, and asset.',
      'Users and rights holders can file Copyright/IP takedown notices from any M2M Store listing page.',
      'Administrators investigate notices, suspend infringing listings immediately, log actions in immutable auditLogs, and allow formal counter-notice appeals.',
    ],
  },
  {
    id: 'anti_gambling_safety',
    title: '4. Zero Gambling, Indian Gaming Law & Child Safety Policy',
    summary: '100% free distribution & non-monetary skill play — strictly zero gambling, wagering, or cash payouts.',
    clauses: [
      'Real-money games, betting, wagering, casinos, paid-entry cash tournaments, and cash/crypto prize withdrawals are strictly prohibited across M2M App Store & M2M Games Store.',
      'Games rated 3+ and 7+ enforce strict non-personalized AdSense/AdMob rules and age-appropriate visuals.',
    ],
  },
  {
    id: 'privacy_grievance',
    title: '5. Privacy Policy & Grievance Redressal (India IT Rules)',
    summary: 'Isolated PII storage, Firebase security rules, and direct Grievance Officer escalation.',
    clauses: [
      'Developer emails, payment receipts, and user profiles are protected by attribute-based Firestore rules and never sold or publicly exposed.',
      'Grievance Officer & Takedown Desk: support@m2mai.online · Response target within 24–48 hours under Information Technology (Intermediary Guidelines) Rules.',
    ],
  },
];
