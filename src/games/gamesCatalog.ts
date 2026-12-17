export type GameCategoryId =
  | '2d'
  | '3d'
  | 'multiplayer'
  | 'racing'
  | 'action_adventure'
  | 'arcade'
  | 'puzzle'
  | 'educational'
  | 'kids'
  | 'chess_board'
  | 'casual'
  | 'simulation';

export type GameEngineType =
  | 'phaser'
  | 'threejs'
  | 'websocket_multiplayer'
  | 'unity_webgl'
  | 'html5_sandbox';

export type AgeRating = '3+' | '7+' | '12+' | '16+' | '18+';

export interface GameCategoryDefinition {
  id: GameCategoryId;
  name: string;
  shortName: string;
  description: string;
  engineSummary: string;
}

export interface GamesHubItem {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  category: GameCategoryId;
  secondaryCategories: GameCategoryId[];
  engine: GameEngineType;
  ageRating: AgeRating;
  platforms: string;
  developerUid: string;
  developerName: string;
  thumbnailUrl: string;
  builtInKey?: string;
  launchUrl?: string;
  status: 'approved' | 'suspended' | 'removed';
  isFeatured: boolean;
  isKidsSafe: boolean;
  noRealMoneyCertified: boolean;
  playCount: number;
  controlsHint: string;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  minScore?: number;
  minPlays?: number;
}

export const GAME_CATEGORIES: GameCategoryDefinition[] = [
  {
    id: '2d',
    name: '2D Games',
    shortName: '2D',
    description: 'High-FPS 2D sprite games powered by Phaser 3.',
    engineSummary: 'Phaser 3',
  },
  {
    id: '3d',
    name: '3D Games',
    shortName: '3D',
    description: 'Real-time WebGL 3D worlds built with Three.js & Unity.',
    engineSummary: 'Three.js / Unity',
  },
  {
    id: 'multiplayer',
    name: 'Multiplayer Games',
    shortName: 'Multiplayer',
    description: 'Live server-synchronized WebSocket matches with friends.',
    engineSummary: 'WebSocket Arena',
  },
  {
    id: 'racing',
    name: 'Racing Games',
    shortName: 'Racing',
    description: 'High-speed futuristic 3D circuits and boost tracks.',
    engineSummary: 'Three.js WebGL',
  },
  {
    id: 'action_adventure',
    name: 'Action & Adventure',
    shortName: 'Action',
    description: 'Fast-reflex dungeon runs, starfighter battles & quests.',
    engineSummary: 'Phaser 3',
  },
  {
    id: 'arcade',
    name: 'Arcade Games',
    shortName: 'Arcade',
    description: 'Endless wave shooters, reflex dodging & score chasing.',
    engineSummary: 'Phaser 3',
  },
  {
    id: 'puzzle',
    name: 'Puzzle Games',
    shortName: 'Puzzle',
    description: 'Logic circuits, pattern matrices & spatial challenges.',
    engineSummary: 'Phaser / Canvas',
  },
  {
    id: 'educational',
    name: 'Educational Games',
    shortName: 'Educational',
    description: 'STEM orbital math labs and cognitive skill builders.',
    engineSummary: 'Phaser 3',
  },
  {
    id: 'kids',
    name: 'Kids Games',
    shortName: 'Kids (3+)',
    description: 'Child-safe, ad-restricted games rated 3+ and 7+.',
    engineSummary: 'Phaser 3 Kids-Safe',
  },
  {
    id: 'chess_board',
    name: 'Chess & Board Games',
    shortName: 'Chess & Board',
    description: 'Server-validated live Chess & strategic board rooms.',
    engineSummary: 'WebSocket + Rules',
  },
  {
    id: 'casual',
    name: 'Casual Games',
    shortName: 'Casual',
    description: 'Pick-up-and-play rally & reflex sessions for any screen.',
    engineSummary: 'Phaser / WebSocket',
  },
  {
    id: 'simulation',
    name: 'Simulation Games',
    shortName: 'Simulation',
    description: '3D flight telemetry & zero-gravity orbital drone control.',
    engineSummary: 'Three.js 3D',
  },
];

export const NON_MONETARY_ACHIEVEMENTS: AchievementDefinition[] = [
  { id: 'first_launch', title: 'First Ignition', description: 'Complete your first verified game session on M2M Games Hub.', minPlays: 1 },
  { id: 'score_500', title: 'Neon Challenger', description: 'Reach 500+ points in any skill-based game.', minScore: 500 },
  { id: 'score_2500', title: 'Hyperdrive Ace', description: 'Reach 2,500+ points in any skill-based game.', minScore: 2500 },
  { id: 'score_5000', title: 'Cyber Grandmaster', description: 'Reach 5,000+ points without any assists.', minScore: 5000 },
  { id: 'veteran_5', title: 'Arena Regular', description: 'Play 5+ verified matches across the hub.', minPlays: 5 },
];

export const BUILTIN_OFFICIAL_GAMES: GamesHubItem[] = [
  {
    id: 'phaser-cyber-runner',
    slug: 'phaser-cyber-runner',
    title: 'Cyber Runner: StarBlaster 2D',
    tagline: 'Official Phaser 3 flagship · Blast drones & collect plasma cores',
    description:
      'Built on Phaser 3 with procedural WebGL/Canvas sprites, Web Audio synthesizer SFX, escalating cyber waves, shield pickups, and verified anti-cheat high-score leaderboards. Zero cash prizes — 100% skill-based fun.',
    category: 'arcade',
    secondaryCategories: ['2d', 'action_adventure'],
    engine: 'phaser',
    ageRating: '7+',
    platforms: 'Web, Android, iOS, Windows PC',
    developerUid: 'm2m_official',
    developerName: 'M2M Interactive Studios',
    thumbnailUrl: '/src/assets/images/game_phaser_cyber_runner_1797509672786.jpg',
    builtInKey: 'phaser_starblaster',
    status: 'approved',
    isFeatured: true,
    isKidsSafe: false,
    noRealMoneyCertified: true,
    playCount: 0,
    controlsHint: 'Arrow Keys / WASD or Touch D-Pad to fly · Space / Fire Button to blast plasma',
  },
  {
    id: 'threejs-hyperdrive',
    slug: 'threejs-hyperdrive',
    title: 'Hyperdrive 3D Circuit',
    tagline: 'Three.js anti-gravity 3D racer · Dodge barriers & hit cyan boost rings',
    description:
      'Real-time Three.js 3D racing with multi-part aerodynamic cyber craft, HDR RoomEnvironment reflections, dynamic track rails, boost gates, and responsive touch/keyboard steering.',
    category: '3d',
    secondaryCategories: ['racing'],
    engine: 'threejs',
    ageRating: '7+',
    platforms: 'Web, Android, iOS, Windows PC',
    developerUid: 'm2m_official',
    developerName: 'M2M Interactive Studios',
    thumbnailUrl: '/src/assets/images/game_threejs_hyperdrive_1797509670012.jpg',
    builtInKey: 'threejs_racer',
    status: 'approved',
    isFeatured: true,
    isKidsSafe: false,
    noRealMoneyCertified: true,
    playCount: 0,
    controlsHint: 'A/D or Left/Right Arrows (or Left/Right touch pads) · W / Up for Nitro Boost',
  },
  {
    id: 'ws-chess-arena',
    slug: 'ws-chess-arena',
    title: 'Quantum Chess Arena',
    tagline: 'Real WebSocket 2-player rooms + Local & Engine Practice modes',
    description:
      'Play live server-synchronized Chess with friends using 6-character room codes over /ws/games, or practice offline on a single device. Full legal move validation, captures, castling/promotion support, and zero wagering.',
    category: 'chess_board',
    secondaryCategories: ['multiplayer', 'puzzle'],
    engine: 'websocket_multiplayer',
    ageRating: '3+',
    platforms: 'Web, Android, iOS, Windows PC',
    developerUid: 'm2m_official',
    developerName: 'M2M Interactive Studios',
    thumbnailUrl: '/src/assets/images/game_chess_arena_1797509670492.jpg',
    builtInKey: 'ws_chess',
    status: 'approved',
    isFeatured: true,
    isKidsSafe: true,
    noRealMoneyCertified: true,
    playCount: 0,
    controlsHint: 'Tap/Click a piece to highlight legal squares, then tap target square',
  },
  {
    id: 'phaser-astra-vault',
    slug: 'phaser-astra-vault',
    title: 'Astra Vault Dash 2D',
    tagline: 'Top-down Phaser 3 action quest · Unlock portals & evade sentinels',
    description:
      'Navigate neon laser grids in this 2D top-down Phaser 3 action adventure. Collect all security data keys to unlock the exit portal across procedurally escalating chambers.',
    category: 'action_adventure',
    secondaryCategories: ['2d'],
    engine: 'phaser',
    ageRating: '7+',
    platforms: 'Web, Android, iOS, Windows PC',
    developerUid: 'm2m_official',
    developerName: 'M2M Interactive Studios',
    thumbnailUrl: '/src/assets/images/games_hub_hero_1797509670721.jpg',
    builtInKey: 'phaser_vault',
    status: 'approved',
    isFeatured: false,
    isKidsSafe: false,
    noRealMoneyCertified: true,
    playCount: 0,
    controlsHint: 'WASD / Arrow Keys or On-screen Joystick · Evade sentinels & grab yellow keys',
  },
  {
    id: 'threejs-orbital-sim',
    slug: 'threejs-orbital-sim',
    title: 'Orbital Drone Flight Sim',
    tagline: 'Three.js 3D flight simulation · Steer through telemetry rings',
    description:
      'Precision Three.js 3D aerial drone simulation. Pilot a quad-rotor drone through holographic waypoint rings while balancing vertical lift and lateral drift.',
    category: 'simulation',
    secondaryCategories: ['3d'],
    engine: 'threejs',
    ageRating: '7+',
    platforms: 'Web, Android, iOS, Windows PC',
    developerUid: 'm2m_official',
    developerName: 'M2M Interactive Studios',
    thumbnailUrl: '/src/assets/images/game_threejs_hyperdrive_1797509670012.jpg',
    builtInKey: 'threejs_flight',
    status: 'approved',
    isFeatured: false,
    isKidsSafe: false,
    noRealMoneyCertified: true,
    playCount: 0,
    controlsHint: 'WASD / Arrow Keys to steer pitch & yaw · Space / Up Button to thrust up',
  },
  {
    id: 'ws-hyper-pong',
    slug: 'ws-hyper-pong',
    title: 'HyperPong Live Arena',
    tagline: 'WebSocket 2-player rally + fast casual arcade mode',
    description:
      'Play instant casual rallies or challenge a friend over live WebSocket rooms with real-time paddle synchronization and combo rally counters.',
    category: 'casual',
    secondaryCategories: ['multiplayer', 'arcade'],
    engine: 'websocket_multiplayer',
    ageRating: '3+',
    platforms: 'Web, Android, iOS, Windows PC',
    developerUid: 'm2m_official',
    developerName: 'M2M Interactive Studios',
    thumbnailUrl: '/src/assets/images/games_hub_hero_1797509670721.jpg',
    builtInKey: 'ws_pong',
    status: 'approved',
    isFeatured: false,
    isKidsSafe: true,
    noRealMoneyCertified: true,
    playCount: 0,
    controlsHint: 'Drag / Mouse / W & S or Up & Down arrows to move your energy paddle',
  },
  {
    id: 'puzzle-prism-matrix',
    slug: 'puzzle-prism-matrix',
    title: 'Prism Matrix Logic 2D',
    tagline: 'Tactical light-grid puzzle · Flip nodes into unified cyan resonance',
    description:
      'Pure spatial logic puzzle. Toggle quantum nodes to turn the entire cyber matrix into synchronized electric blue resonance in minimal moves.',
    category: 'puzzle',
    secondaryCategories: ['2d', 'casual'],
    engine: 'phaser',
    ageRating: '3+',
    platforms: 'Web, Android, iOS, Windows PC',
    developerUid: 'm2m_official',
    developerName: 'M2M Interactive Studios',
    thumbnailUrl: '/src/assets/images/game_chess_arena_1797509670492.jpg',
    builtInKey: 'puzzle_matrix',
    status: 'approved',
    isFeatured: false,
    isKidsSafe: true,
    noRealMoneyCertified: true,
    playCount: 0,
    controlsHint: 'Click/Tap any tile to flip itself and orthogonal neighbors until all glow cyan',
  },
  {
    id: 'edu-orbital-math',
    slug: 'edu-orbital-math',
    title: 'Orbital Math Lab',
    tagline: 'Educational STEM defense · Solve equations before meteors land',
    description:
      'Rated 3+ and Child-Safe (strictly zero personalized ads). Sharpen addition, multiplication, and algebra reflexes to power orbital shield emitters.',
    category: 'educational',
    secondaryCategories: ['kids', '2d'],
    engine: 'phaser',
    ageRating: '3+',
    platforms: 'Web, Android, iOS, Windows PC',
    developerUid: 'm2m_official',
    developerName: 'M2M Learning Labs',
    thumbnailUrl: '/src/assets/images/game_phaser_cyber_runner_1797509672786.jpg',
    builtInKey: 'edu_math',
    status: 'approved',
    isFeatured: false,
    isKidsSafe: true,
    noRealMoneyCertified: true,
    playCount: 0,
    controlsHint: 'Tap the correct answer orb or press keys 1-4 to neutralize incoming meteors',
  },
  {
    id: 'kids-critter-hop',
    slug: 'kids-critter-hop',
    title: 'Galaxy Critter Hop',
    tagline: 'Kids-safe Phaser 3 endless jumper · Rated 3+ with gentle pace',
    description:
      'Designed specifically for young explorers (3+) with friendly glowing stars, gentle obstacle timing, encouraging sound effects, and strict zero-personalized-ad child protection.',
    category: 'kids',
    secondaryCategories: ['2d', 'casual'],
    engine: 'phaser',
    ageRating: '3+',
    platforms: 'Web, Android, iOS, Windows PC',
    developerUid: 'm2m_official',
    developerName: 'M2M Family Studio',
    thumbnailUrl: '/src/assets/images/game_phaser_cyber_runner_1797509672786.jpg',
    builtInKey: 'phaser_kids_hop',
    status: 'approved',
    isFeatured: false,
    isKidsSafe: true,
    noRealMoneyCertified: true,
    playCount: 0,
    controlsHint: 'Tap Screen / Click / Spacebar to hop over cosmic pillows and catch stars',
  },
  {
    id: 'unity-webgl-sandbox',
    slug: 'unity-webgl-sandbox',
    title: 'Unity WebGL Sandbox Showcase',
    tagline: 'Isolated third-party / Unity WebGL iframe container verification',
    description:
      'Demonstrates M2M Games Hub origin-isolated sandbox architecture (/sandbox-game-runner.html) with strict CSP headers and verified parent postMessage score handoff for approved Unity WebGL and HTML5 developer packages.',
    category: '3d',
    secondaryCategories: ['simulation'],
    engine: 'unity_webgl',
    ageRating: '7+',
    platforms: 'Web, Desktop Browser, Windows PC',
    developerUid: 'm2m_official',
    developerName: 'M2M Platform Engineering',
    thumbnailUrl: '/src/assets/images/games_hub_hero_1797509670721.jpg',
    builtInKey: 'unity_sandbox',
    status: 'approved',
    isFeatured: false,
    isKidsSafe: false,
    noRealMoneyCertified: true,
    playCount: 0,
    controlsHint: 'Runs inside an isolated sandbox iframe without access to host M2M auth cookies',
  },
];

export function matchesGameCategory(game: GamesHubItem, category: 'all' | GameCategoryId): boolean {
  if (category === 'all') return true;
  return game.category === category || game.secondaryCategories.includes(category);
}

export function engineDisplayLabel(engine: GameEngineType): string {
  switch (engine) {
    case 'phaser':
      return 'Phaser 3 (2D)';
    case 'threejs':
      return 'Three.js (WebGL 3D)';
    case 'websocket_multiplayer':
      return 'WebSocket Live';
    case 'unity_webgl':
      return 'Unity WebGL Sandbox';
    case 'html5_sandbox':
      return 'HTML5 Sandbox';
  }
}
