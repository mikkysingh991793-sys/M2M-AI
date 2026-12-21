import type { AiToolDefinition } from './tools';

export const M2M_BRAND_COLORS = {
  midnightNavy: '#101629',
  electricViolet: '#8055F7',
  neonCyan: '#16C7DF',
  white: '#FFFFFF',
  softGrey: '#E8ECF5',
  darkSurface: '#202B42',
  darkElevated: '#172038',
  mutedText: '#A4ADC2',
  lightCanvas: '#F6F8FC',
  lightMutedText: '#525E7A',
} as const;

export type EcosystemCategoryId = 'intelligence' | 'media' | 'design';

export interface EcosystemCategorySpec {
  id: EcosystemCategoryId;
  code: string;
  name: string;
  tagline: string;
  description: string;
  accentGradientClass: string;
  accentTextClass: string;
  badgeClass: string;
  toolIds: AiToolDefinition['id'][];
}

export const ECOSYSTEM_CATEGORIES: EcosystemCategorySpec[] = [
  {
    id: 'intelligence',
    code: 'Category A',
    name: 'AI Intelligence',
    tagline: 'Knowledge, Writing, Productivity & Voice',
    description:
      'Conversational reasoning, live research, spreadsheets, strategy, multilingual learning, social publishing, and ULTRON voice automation.',
    accentGradientClass: 'from-[#8055F7] to-[#16C7DF]',
    accentTextClass: 'text-[#8055F7] dark:text-[#16C7DF]',
    badgeClass:
      'bg-[#8055F7]/10 text-[#683CE8] border-[#8055F7]/25 dark:bg-[#8055F7]/18 dark:text-[#C5B2FF] dark:border-[#8055F7]/35',
    toolIds: [
      'chat',
      'writing',
      'image',
      'business',
      'excel',
      'study',
      'translation',
      'social',
      'voice',
      'ultron',
      'accountant',
    ],
  },
  {
    id: 'media',
    code: 'Category B',
    name: 'Media & Entertainment',
    tagline: 'Streaming, Audio DAW, Browser & Multimedia',
    description:
      'Chrome-inspired multi-window web browsing, AI PDF tools, video & YouTube intelligence, offline media, and pro photo/video editing.',
    accentGradientClass: 'from-[#16C7DF] to-[#8055F7]',
    accentTextClass: 'text-[#0E9DB3] dark:text-[#16C7DF]',
    badgeClass:
      'bg-[#16C7DF]/10 text-[#0B879B] border-[#16C7DF]/25 dark:bg-[#16C7DF]/15 dark:text-[#7CE8F7] dark:border-[#16C7DF]/30',
    toolIds: ['video', 'music', 'browser', 'pdf', 'm2mtube', 'studio', 'storyverse'],
  },
  {
    id: 'design',
    code: 'Category C',
    name: 'Professional Design',
    tagline: 'Apparel, Patterns, Interiors & Architecture',
    description:
      'Dedicated creative workstations for original fashion design, pattern making, interior visualization, and 2D floor planning.',
    accentGradientClass: 'from-[#E11D74] via-[#8055F7] to-[#14B8A6]',
    accentTextClass: 'text-[#8055F7] dark:text-[#C5B2FF]',
    badgeClass:
      'bg-[#8055F7]/10 text-[#683CE8] border-[#8055F7]/25 dark:bg-[#202B42] dark:text-[#E8ECF5] dark:border-[#8055F7]/35',
    toolIds: ['fashion', 'architecture'],
  },
];

export interface ProductThemeSpec {
  toolId: AiToolDefinition['id'];
  ecosystemCategory: EcosystemCategoryId;
  paletteName: string;
  primaryHex: string;
  secondaryHex: string;
  iconBgClass: string;
  iconTextClass: string;
  ringHoverClass: string;
  accentBarClass: string;
  badgeClass: string;
}

export const PRODUCT_THEMES: Record<AiToolDefinition['id'], ProductThemeSpec> = {
  chat: {
    toolId: 'chat',
    ecosystemCategory: 'intelligence',
    paletteName: 'Violet & Cyan',
    primaryHex: '#8055F7',
    secondaryHex: '#16C7DF',
    iconBgClass: 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20',
    iconTextClass: 'text-[#6A3EE8] dark:text-[#B99EFF]',
    ringHoverClass: 'hover:border-[#8055F7]/45 dark:hover:border-[#8055F7]/55',
    accentBarClass: 'bg-gradient-to-r from-[#8055F7] to-[#16C7DF]',
    badgeClass: 'bg-[#8055F7]/10 text-[#6A3EE8] dark:bg-[#8055F7]/20 dark:text-[#C7B3FF]',
  },
  writing: {
    toolId: 'writing',
    ecosystemCategory: 'intelligence',
    paletteName: 'Violet & Cyan',
    primaryHex: '#8055F7',
    secondaryHex: '#16C7DF',
    iconBgClass: 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20',
    iconTextClass: 'text-[#6A3EE8] dark:text-[#B99EFF]',
    ringHoverClass: 'hover:border-[#8055F7]/45 dark:hover:border-[#8055F7]/55',
    accentBarClass: 'bg-gradient-to-r from-[#8055F7] to-[#16C7DF]',
    badgeClass: 'bg-[#8055F7]/10 text-[#6A3EE8] dark:bg-[#8055F7]/20 dark:text-[#C7B3FF]',
  },
  image: {
    toolId: 'image',
    ecosystemCategory: 'intelligence',
    paletteName: 'Violet & Cyan',
    primaryHex: '#8055F7',
    secondaryHex: '#16C7DF',
    iconBgClass: 'bg-[#16C7DF]/12 dark:bg-[#16C7DF]/18',
    iconTextClass: 'text-[#0D8B9E] dark:text-[#4AE0F4]',
    ringHoverClass: 'hover:border-[#16C7DF]/45 dark:hover:border-[#16C7DF]/55',
    accentBarClass: 'bg-gradient-to-r from-[#8055F7] to-[#16C7DF]',
    badgeClass: 'bg-[#16C7DF]/10 text-[#0B8294] dark:bg-[#16C7DF]/18 dark:text-[#7AE9F8]',
  },
  business: {
    toolId: 'business',
    ecosystemCategory: 'intelligence',
    paletteName: 'Emerald & Navy',
    primaryHex: '#10B981',
    secondaryHex: '#101629',
    iconBgClass: 'bg-emerald-500/12 dark:bg-emerald-500/20',
    iconTextClass: 'text-emerald-700 dark:text-emerald-300',
    ringHoverClass: 'hover:border-emerald-500/45 dark:hover:border-emerald-400/50',
    accentBarClass: 'bg-gradient-to-r from-emerald-500 to-[#202B42]',
    badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  },
  excel: {
    toolId: 'excel',
    ecosystemCategory: 'intelligence',
    paletteName: 'Emerald & Navy',
    primaryHex: '#059669',
    secondaryHex: '#101629',
    iconBgClass: 'bg-emerald-600/12 dark:bg-emerald-500/20',
    iconTextClass: 'text-emerald-700 dark:text-emerald-300',
    ringHoverClass: 'hover:border-emerald-500/45 dark:hover:border-emerald-400/50',
    accentBarClass: 'bg-gradient-to-r from-emerald-600 to-[#202B42]',
    badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  },
  study: {
    toolId: 'study',
    ecosystemCategory: 'intelligence',
    paletteName: 'Violet & Cyan',
    primaryHex: '#8055F7',
    secondaryHex: '#16C7DF',
    iconBgClass: 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20',
    iconTextClass: 'text-[#6A3EE8] dark:text-[#B99EFF]',
    ringHoverClass: 'hover:border-[#8055F7]/45 dark:hover:border-[#16C7DF]/50',
    accentBarClass: 'bg-gradient-to-r from-[#8055F7] to-[#16C7DF]',
    badgeClass: 'bg-[#8055F7]/10 text-[#6A3EE8] dark:bg-[#8055F7]/20 dark:text-[#C7B3FF]',
  },
  translation: {
    toolId: 'translation',
    ecosystemCategory: 'intelligence',
    paletteName: 'Violet & Cyan',
    primaryHex: '#16C7DF',
    secondaryHex: '#8055F7',
    iconBgClass: 'bg-[#16C7DF]/12 dark:bg-[#16C7DF]/18',
    iconTextClass: 'text-[#0D8B9E] dark:text-[#4AE0F4]',
    ringHoverClass: 'hover:border-[#16C7DF]/45 dark:hover:border-[#16C7DF]/55',
    accentBarClass: 'bg-gradient-to-r from-[#16C7DF] to-[#8055F7]',
    badgeClass: 'bg-[#16C7DF]/10 text-[#0B8294] dark:bg-[#16C7DF]/18 dark:text-[#7AE9F8]',
  },
  social: {
    toolId: 'social',
    ecosystemCategory: 'intelligence',
    paletteName: 'Violet & Cyan',
    primaryHex: '#8055F7',
    secondaryHex: '#16C7DF',
    iconBgClass: 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20',
    iconTextClass: 'text-[#6A3EE8] dark:text-[#B99EFF]',
    ringHoverClass: 'hover:border-[#8055F7]/45 dark:hover:border-[#8055F7]/55',
    accentBarClass: 'bg-gradient-to-r from-[#8055F7] to-[#16C7DF]',
    badgeClass: 'bg-[#8055F7]/10 text-[#6A3EE8] dark:bg-[#8055F7]/20 dark:text-[#C7B3FF]',
  },
  voice: {
    toolId: 'voice',
    ecosystemCategory: 'intelligence',
    paletteName: 'Violet & Cyan',
    primaryHex: '#16C7DF',
    secondaryHex: '#8055F7',
    iconBgClass: 'bg-[#16C7DF]/12 dark:bg-[#16C7DF]/18',
    iconTextClass: 'text-[#0D8B9E] dark:text-[#4AE0F4]',
    ringHoverClass: 'hover:border-[#16C7DF]/45 dark:hover:border-[#16C7DF]/55',
    accentBarClass: 'bg-gradient-to-r from-[#16C7DF] to-[#8055F7]',
    badgeClass: 'bg-[#16C7DF]/10 text-[#0B8294] dark:bg-[#16C7DF]/18 dark:text-[#7AE9F8]',
  },
  ultron: {
    toolId: 'ultron',
    ecosystemCategory: 'intelligence',
    paletteName: 'Electric Blue & Violet',
    primaryHex: '#2563EB',
    secondaryHex: '#8055F7',
    iconBgClass: 'bg-blue-600/12 dark:bg-blue-500/20',
    iconTextClass: 'text-blue-700 dark:text-blue-300',
    ringHoverClass: 'hover:border-blue-500/45 dark:hover:border-[#8055F7]/55',
    accentBarClass: 'bg-gradient-to-r from-blue-600 to-[#8055F7]',
    badgeClass: 'bg-blue-600/10 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
  },
  video: {
    toolId: 'video',
    ecosystemCategory: 'media',
    paletteName: 'Purple & Cyan',
    primaryHex: '#9333EA',
    secondaryHex: '#16C7DF',
    iconBgClass: 'bg-purple-600/12 dark:bg-purple-500/20',
    iconTextClass: 'text-purple-700 dark:text-purple-300',
    ringHoverClass: 'hover:border-purple-500/45 dark:hover:border-[#16C7DF]/50',
    accentBarClass: 'bg-gradient-to-r from-purple-600 to-[#16C7DF]',
    badgeClass: 'bg-purple-600/10 text-purple-700 dark:bg-purple-500/20 dark:text-purple-300',
  },
  music: {
    toolId: 'music',
    ecosystemCategory: 'media',
    paletteName: 'Purple & Cyan',
    primaryHex: '#8055F7',
    secondaryHex: '#16C7DF',
    iconBgClass: 'bg-purple-600/12 dark:bg-purple-500/20',
    iconTextClass: 'text-purple-700 dark:text-purple-300',
    ringHoverClass: 'hover:border-purple-500/45 dark:hover:border-[#16C7DF]/50',
    accentBarClass: 'bg-gradient-to-r from-purple-600 to-[#16C7DF]',
    badgeClass: 'bg-purple-600/10 text-purple-700 dark:bg-purple-500/20 dark:text-purple-300',
  },
  browser: {
    toolId: 'browser',
    ecosystemCategory: 'media',
    paletteName: 'Blue & Cyan',
    primaryHex: '#2563EB',
    secondaryHex: '#16C7DF',
    iconBgClass: 'bg-sky-500/12 dark:bg-sky-500/20',
    iconTextClass: 'text-sky-700 dark:text-sky-300',
    ringHoverClass: 'hover:border-sky-500/45 dark:hover:border-[#16C7DF]/55',
    accentBarClass: 'bg-gradient-to-r from-blue-600 to-[#16C7DF]',
    badgeClass: 'bg-sky-500/10 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300',
  },
  pdf: {
    toolId: 'pdf',
    ecosystemCategory: 'media',
    paletteName: 'Blue & White',
    primaryHex: '#1D4ED8',
    secondaryHex: '#E8ECF5',
    iconBgClass: 'bg-blue-700/12 dark:bg-blue-500/20',
    iconTextClass: 'text-blue-700 dark:text-blue-200',
    ringHoverClass: 'hover:border-blue-600/45 dark:hover:border-blue-400/50',
    accentBarClass: 'bg-gradient-to-r from-blue-700 to-sky-400',
    badgeClass: 'bg-blue-700/10 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200',
  },
  m2mtube: {
    toolId: 'm2mtube',
    ecosystemCategory: 'media',
    paletteName: 'Red & Charcoal',
    primaryHex: '#E11D48',
    secondaryHex: '#202B42',
    iconBgClass: 'bg-rose-600/12 dark:bg-rose-500/20',
    iconTextClass: 'text-rose-700 dark:text-rose-300',
    ringHoverClass: 'hover:border-rose-500/45 dark:hover:border-rose-400/50',
    accentBarClass: 'bg-gradient-to-r from-rose-600 to-[#202B42]',
    badgeClass: 'bg-rose-600/10 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  },
  studio: {
    toolId: 'studio',
    ecosystemCategory: 'media',
    paletteName: 'Purple & Pink',
    primaryHex: '#9333EA',
    secondaryHex: '#EC4899',
    iconBgClass: 'bg-fuchsia-600/12 dark:bg-fuchsia-500/20',
    iconTextClass: 'text-fuchsia-700 dark:text-fuchsia-300',
    ringHoverClass: 'hover:border-fuchsia-500/45 dark:hover:border-pink-400/50',
    accentBarClass: 'bg-gradient-to-r from-purple-600 to-pink-500',
    badgeClass: 'bg-fuchsia-600/10 text-fuchsia-700 dark:bg-fuchsia-500/20 dark:text-fuchsia-300',
  },
  fashion: {
    toolId: 'fashion',
    ecosystemCategory: 'design',
    paletteName: 'Rose & Violet',
    primaryHex: '#E11D74',
    secondaryHex: '#8055F7',
    iconBgClass: 'bg-rose-500/12 dark:bg-rose-500/20',
    iconTextClass: 'text-rose-700 dark:text-rose-300',
    ringHoverClass: 'hover:border-rose-500/45 dark:hover:border-[#8055F7]/50',
    accentBarClass: 'bg-gradient-to-r from-rose-500 to-[#8055F7]',
    badgeClass: 'bg-rose-500/10 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  },
  architecture: {
    toolId: 'architecture',
    ecosystemCategory: 'design',
    paletteName: 'Teal & Silver',
    primaryHex: '#0D9488',
    secondaryHex: '#A4ADC2',
    iconBgClass: 'bg-teal-500/12 dark:bg-teal-500/20',
    iconTextClass: 'text-teal-700 dark:text-teal-300',
    ringHoverClass: 'hover:border-teal-500/45 dark:hover:border-teal-400/50',
    accentBarClass: 'bg-gradient-to-r from-teal-500 to-[#A4ADC2]',
    badgeClass: 'bg-teal-500/10 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300',
  },
  storyverse: {
    toolId: 'storyverse',
    ecosystemCategory: 'media',
    paletteName: 'Royal Violet & Gold',
    primaryHex: '#8055F7',
    secondaryHex: '#F59E0B',
    iconBgClass: 'bg-violet-500/12 dark:bg-violet-500/20',
    iconTextClass: 'text-violet-700 dark:text-violet-300',
    ringHoverClass: 'hover:border-violet-500/45 dark:hover:border-cyan-400/50',
    accentBarClass: 'bg-gradient-to-r from-[#8055F7] via-[#F43F5E] to-[#16C7DF]',
    badgeClass: 'bg-violet-500/10 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300',
  },
  accountant: {
    toolId: 'accountant',
    ecosystemCategory: 'intelligence',
    paletteName: 'Slate & Emerald',
    primaryHex: '#4F46E5',
    secondaryHex: '#059669',
    iconBgClass: 'bg-indigo-500/12 dark:bg-indigo-500/20',
    iconTextClass: 'text-indigo-700 dark:text-indigo-300',
    ringHoverClass: 'hover:border-indigo-500/45 dark:hover:border-indigo-400/50',
    accentBarClass: 'bg-gradient-to-r from-indigo-600 to-emerald-600',
    badgeClass: 'bg-indigo-500/10 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300',
  },
};

export function getProductTheme(toolId: AiToolDefinition['id']): ProductThemeSpec {
  return PRODUCT_THEMES[toolId];
}

export function getEcosystemCategoryForTool(
  toolId: AiToolDefinition['id']
): EcosystemCategorySpec {
  const found = ECOSYSTEM_CATEGORIES.find((cat) => cat.toolIds.includes(toolId));
  return found ?? ECOSYSTEM_CATEGORIES[0];
}

const RECENT_TOOLS_KEY = 'm2m_recent_tools';

export function getRecentToolIds(): AiToolDefinition['id'][] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_TOOLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is AiToolDefinition['id'] => id in PRODUCT_THEMES);
  } catch {
    return [];
  }
}

export function recordRecentTool(toolId: string): void {
  if (typeof window === 'undefined') return;
  if (!(toolId in PRODUCT_THEMES)) return;
  try {
    const current = getRecentToolIds().filter((id) => id !== toolId);
    const updated = [toolId as AiToolDefinition['id'], ...current].slice(0, 6);
    window.localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

const FAVORITE_TOOLS_KEY = 'm2m_favorite_tools';
const DEFAULT_FAVORITES: AiToolDefinition['id'][] = [
  'chat',
  'ultron',
  'browser',
  'studio',
  'fashion',
  'architecture',
];

export function getFavoriteToolIds(): AiToolDefinition['id'][] {
  if (typeof window === 'undefined') return DEFAULT_FAVORITES;
  try {
    const raw = window.localStorage.getItem(FAVORITE_TOOLS_KEY);
    if (!raw) return DEFAULT_FAVORITES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_FAVORITES;
    return parsed.filter((id): id is AiToolDefinition['id'] => id in PRODUCT_THEMES);
  } catch {
    return DEFAULT_FAVORITES;
  }
}

export function toggleFavoriteToolId(
  toolId: AiToolDefinition['id']
): AiToolDefinition['id'][] {
  const current = getFavoriteToolIds();
  const next = current.includes(toolId)
    ? current.filter((id) => id !== toolId)
    : [toolId, ...current].slice(0, 12);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FAVORITE_TOOLS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}


