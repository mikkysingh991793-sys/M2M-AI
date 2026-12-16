export const STUDIO_SCHEMA_VERSION = 1;

export type StudioWorkspaceId =
  | 'photo_editor'
  | 'video_editor'
  | 'ai_photo_editor'
  | 'ai_video_creator'
  | 'color_grading'
  | 'thumbnail_maker'
  | 'logo_designer'
  | 'social_design'
  | 'audio_studio'
  | 'render_export'
  | 'my_projects'
  | 'marketplace';

export interface StudioWorkspaceMeta {
  id: StudioWorkspaceId;
  index: string;
  label: string;
  shortLabel: string;
  description: string;
  group: 'create' | 'ai' | 'finish' | 'library';
}

export const STUDIO_WORKSPACES: StudioWorkspaceMeta[] = [
  {
    id: 'photo_editor',
    index: '01',
    label: 'Photo Editor',
    shortLabel: 'Photo',
    description: 'Non-destructive layers, masks, retouching, curves, perspective & PNG/JPEG/WebP export.',
    group: 'create',
  },
  {
    id: 'video_editor',
    index: '02',
    label: 'Video Editor',
    shortLabel: 'Video',
    description: 'Multitrack NLE timeline with trim, split, keyframes, speed ramp, chroma key & subtitles.',
    group: 'create',
  },
  {
    id: 'ai_photo_editor',
    index: '03',
    label: 'AI Photo Editor',
    shortLabel: 'AI Photo',
    description: 'Gemini-powered background removal, object cleanup, enhancement & image-to-image.',
    group: 'ai',
  },
  {
    id: 'ai_video_creator',
    index: '04',
    label: 'AI Video Creator',
    shortLabel: 'AI Video',
    description: 'AI scripts, storyboards, captions, voiceovers & Free Motion / configured Omni clips.',
    group: 'ai',
  },
  {
    id: 'color_grading',
    index: '05',
    label: 'Color Grading Studio',
    shortLabel: 'Color',
    description: 'Lift/Gamma/Gain wheels, HSL, RGB curves, .cube 3D LUTs & split comparison.',
    group: 'create',
  },
  {
    id: 'thumbnail_maker',
    index: '06',
    label: 'Thumbnail Maker',
    shortLabel: 'Thumbnail',
    description: 'High-CTR 16:9 creator thumbnails with cutouts, drop shadows & bold typography.',
    group: 'create',
  },
  {
    id: 'logo_designer',
    index: '07',
    label: 'Logo & Graphic Designer',
    shortLabel: 'Logos',
    description: 'Vector badges, geometric primitives, typography & transparent PNG/SVG export.',
    group: 'create',
  },
  {
    id: 'social_design',
    index: '08',
    label: 'Social Media Design Studio',
    shortLabel: 'Social',
    description: 'Ready canvas sizes for 9:16 Reels/Shorts, 1:1 Posts, 4:5 Portrait & Banners.',
    group: 'create',
  },
  {
    id: 'audio_studio',
    index: '09',
    label: 'Audio Studio',
    shortLabel: 'Audio',
    description: 'Multi-track audio mixer, 3-band EQ, mic voiceover recording, SFX & WAV export.',
    group: 'finish',
  },
  {
    id: 'render_export',
    index: '10',
    label: 'Rendering & Export Center',
    shortLabel: 'Render',
    description: 'FFmpeg.wasm Web Worker & hardware-accelerated local queue from 480p up to 4K.',
    group: 'finish',
  },
  {
    id: 'my_projects',
    index: '11',
    label: 'My Projects',
    shortLabel: 'Projects',
    description: 'Local IndexedDB autosave, version snapshots, .m2mst portability & optional Cloud Sync.',
    group: 'library',
  },
  {
    id: 'marketplace',
    index: '12',
    label: 'Templates & Effects Marketplace',
    shortLabel: 'Effects',
    description: '17 pro effect categories, templates & presets with live intensity preview.',
    group: 'library',
  },
];

export type LayerBlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'soft-light';

export type StudioLayerKind = 'image' | 'text' | 'shape' | 'group' | 'mask' | 'vector';

export interface StudioPhotoAdjustments {
  exposure: number; // -100..100
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  temperature: number; // -100..100
  tint: number; // -100..100
  highlights: number; // -100..100
  shadows: number; // -100..100
  blur: number; // 0..40
  sharpen: number; // 0..100
  vignette: number; // 0..100
  skinSmooth: number; // 0..100
  hueShift: number; // -180..180
  hdrStrength: number; // 0..100
  lutPresetId: string;
  lutIntensity: number; // 0..100
}

export interface StudioColorGradingState {
  lift: [number, number, number]; // -0.5..0.5 RGB
  gamma: [number, number, number]; // 0.5..1.5 RGB
  gain: [number, number, number]; // 0.5..1.5 RGB
  curvesMidpoint: [number, number]; // 0..1, 0..1
  curvesHighlights: [number, number];
  curvesShadows: [number, number];
  hslHue: number;
  hslSat: number;
  hslLight: number;
  customCubeLutName?: string;
  customCubeLutSize?: number;
  customCubeLutData?: number[]; // flattened RGB triplets when small <= 17^3
}

export interface StudioLayer {
  id: string;
  name: string;
  kind: StudioLayerKind;
  parentId?: string | null;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..1
  blendMode: LayerBlendMode;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  skewX: number;
  skewY: number;
  cropX?: number;
  cropY?: number;
  cropWidth?: number;
  cropHeight?: number;
  // Image / vector data
  assetId?: string;
  src?: string;
  // Text properties
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontStyle?: 'normal' | 'bold' | 'italic' | 'bold italic';
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  shadowBlur?: number;
  shadowColor?: string;
  align?: 'left' | 'center' | 'right';
  // Shape / badge properties
  shapeType?: 'rect' | 'circle' | 'star' | 'polygon' | 'arrow' | 'badge';
  cornerRadius?: number;
  // Masking & effects
  hasMask?: boolean;
  maskInverted?: boolean;
  effectId?: string;
  effectIntensity?: number; // 0..100
  adjustments?: Partial<StudioPhotoAdjustments>;
}

export type StudioBrushTool = 'select' | 'brush' | 'eraser' | 'clone' | 'healing' | 'lasso' | 'crop' | 'text' | 'shape';

export interface StudioBrushStroke {
  id: string;
  tool: 'brush' | 'eraser' | 'clone' | 'healing' | 'lasso';
  points: number[]; // flattened [x0, y0, x1, y1, ...]
  color: string;
  size: number;
  opacity: number;
  hardness: number;
  cloneSource?: { x: number; y: number };
}

export type TimelineTrackKind = 'video' | 'image' | 'audio' | 'text' | 'subtitle';

export interface StudioKeyframe {
  timeOffsetSec: number;
  x?: number;
  y?: number;
  scale?: number;
  opacity?: number;
  rotation?: number;
}

export type ClipTransitionKind = 'none' | 'cross_dissolve' | 'slide_left' | 'zoom_push' | 'wipe' | 'glitch_cut' | 'flash';

export interface StudioTimelineClip {
  id: string;
  trackId: string;
  kind: TimelineTrackKind;
  name: string;
  assetId?: string;
  src?: string;
  startTimeSec: number;
  durationSec: number;
  trimInSec: number;
  trimOutSec: number;
  speed: number; // 0.25..4
  reversed: boolean;
  opacity: number; // 0..1
  volume: number; // 0..2
  muted: boolean;
  // Spatial / PiP / Crop
  x: number;
  y: number;
  scale: number;
  rotation: number;
  cropPct?: { top: number; right: number; bottom: number; left: number };
  // Chroma Key / Mask
  chromaKeyEnabled?: boolean;
  chromaKeyColor?: string;
  chromaKeyTolerance?: number; // 0..100
  maskShape?: 'none' | 'circle' | 'rounded' | 'split_half';
  // Visual FX & Transitions
  effectId?: string;
  effectIntensity?: number;
  transitionIn?: ClipTransitionKind;
  transitionOut?: ClipTransitionKind;
  transitionDurationSec?: number;
  stabilizeEnabled?: boolean;
  denoiseEnabled?: boolean;
  keyframes?: StudioKeyframe[];
  // Text / Subtitles
  text?: string;
  subtitleTranslatedText?: string;
  textColor?: string;
  textBgColor?: string;
  textAnimation?: 'none' | 'typewriter' | 'pop_in' | 'slide_up' | 'neon_flicker';
}

export interface StudioTimelineTrack {
  id: string;
  name: string;
  kind: TimelineTrackKind;
  muted: boolean;
  solo: boolean;
  locked: boolean;
  gain: number; // 0..2
  pan: number; // -1..1
  eqLowDb: number;
  eqMidDb: number;
  eqHighDb: number;
  noiseGateEnabled: boolean;
}

export type ExportResolutionId = '480p' | '720p' | '1080p' | '1440p' | '4k';
export type ExportFormatId = 'mp4' | 'webm' | 'png' | 'jpeg' | 'webp' | 'wav';

export interface StudioExportPreset {
  resolution: ExportResolutionId;
  fps: 24 | 30 | 60;
  quality: 'draft' | 'standard' | 'high' | 'master';
  audioBitrateKbps: 128 | 192 | 320;
  format: ExportFormatId;
  preferWorkerFfmpeg: boolean;
  preferHardwareAccel: boolean;
}

export interface StudioProjectDocument {
  schemaVersion: number;
  id: string;
  name: string;
  activeWorkspace: StudioWorkspaceId;
  canvasWidth: number;
  canvasHeight: number;
  aspectRatio: string;
  backgroundColor: string;
  durationSec: number;
  fps: 24 | 30 | 60;
  layers: StudioLayer[];
  brushStrokes: StudioBrushStroke[];
  photoAdjustments: StudioPhotoAdjustments;
  colorGrading: StudioColorGradingState;
  tracks: StudioTimelineTrack[];
  clips: StudioTimelineClip[];
  exportPreset: StudioExportPreset;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface StudioEffectItem {
  id: string;
  name: string;
  category:
    | 'cinematic'
    | 'color_filters'
    | 'vintage'
    | 'film_grain'
    | 'glitch'
    | 'neon'
    | '3d_effects'
    | 'motion_blur'
    | 'lens'
    | 'light_leaks'
    | 'portrait'
    | 'beauty'
    | 'anime'
    | 'social'
    | 'text_animations'
    | 'transitions'
    | 'pro_presets';
  categoryLabel: string;
  tier: 'free' | 'pro';
  description: string;
  cssFilterTemplate: string; // uses {I} for 0..1 intensity
  overlayGradient?: string;
  lutShift?: { rMul: number; gMul: number; bMul: number; grain: number; glitch: number; neonGlow: number };
}

export const STUDIO_EFFECT_CATEGORIES: Array<{ id: StudioEffectItem['category']; label: string }> = [
  { id: 'cinematic', label: 'Cinematic Effects' },
  { id: 'color_filters', label: 'Professional Color Filters' },
  { id: 'vintage', label: 'Vintage Effects' },
  { id: 'film_grain', label: 'Film Grain' },
  { id: 'glitch', label: 'Glitch Effects' },
  { id: 'neon', label: 'Neon Effects' },
  { id: '3d_effects', label: '3D Effects' },
  { id: 'motion_blur', label: 'Motion Blur' },
  { id: 'lens', label: 'Lens Effects' },
  { id: 'light_leaks', label: 'Light Leaks' },
  { id: 'portrait', label: 'Portrait Effects' },
  { id: 'beauty', label: 'Beauty Effects' },
  { id: 'anime', label: 'Anime-Inspired Visuals' },
  { id: 'social', label: 'Social Media Effects' },
  { id: 'text_animations', label: 'Text Animations' },
  { id: 'transitions', label: 'Transitions' },
  { id: 'pro_presets', label: 'Professional Presets' },
];

export const STUDIO_EFFECTS_CATALOG: StudioEffectItem[] = [
  {
    id: 'none',
    name: 'Original / Clean',
    category: 'color_filters',
    categoryLabel: 'Professional Color Filters',
    tier: 'free',
    description: 'Neutral unprocessed source colors.',
    cssFilterTemplate: 'none',
  },
  {
    id: 'cine_teal_orange',
    name: 'Teal & Amber Blockbuster',
    category: 'cinematic',
    categoryLabel: 'Cinematic Effects',
    tier: 'free',
    description: 'Deep slate shadows with warm skin highlights.',
    cssFilterTemplate: 'contrast(calc(1 + 0.18 * {I})) saturate(calc(1 + 0.14 * {I})) sepia(calc(0.14 * {I}))',
    lutShift: { rMul: 1.07, gMul: 1.0, bMul: 0.94, grain: 0.04, glitch: 0, neonGlow: 0 },
  },
  {
    id: 'cine_anamorphic_noir',
    name: 'Anamorphic Steel Noir',
    category: 'cinematic',
    categoryLabel: 'Cinematic Effects',
    tier: 'pro',
    description: 'High-contrast moody theater grade with cool shadows.',
    cssFilterTemplate: 'contrast(calc(1 + 0.35 * {I})) brightness(calc(1 - 0.08 * {I})) saturate(calc(1 - 0.35 * {I}))',
    lutShift: { rMul: 0.9, gMul: 0.96, bMul: 1.12, grain: 0.12, glitch: 0, neonGlow: 0 },
  },
  {
    id: 'filter_crisp_velvia',
    name: 'Crisp Landscape Vivid',
    category: 'color_filters',
    categoryLabel: 'Professional Color Filters',
    tier: 'free',
    description: 'Balanced punchy contrast and emerald/sky richness.',
    cssFilterTemplate: 'contrast(calc(1 + 0.15 * {I})) saturate(calc(1 + 0.32 * {I}))',
    lutShift: { rMul: 1.03, gMul: 1.05, bMul: 1.06, grain: 0, glitch: 0, neonGlow: 0 },
  },
  {
    id: 'vintage_kodak_74',
    name: 'Retro 1974 Analog Warmth',
    category: 'vintage',
    categoryLabel: 'Vintage Effects',
    tier: 'free',
    description: 'Faded blacks and golden nostalgic emulsion.',
    cssFilterTemplate: 'sepia(calc(0.45 * {I})) contrast(calc(1 - 0.06 * {I})) brightness(calc(1 + 0.05 * {I}))',
    lutShift: { rMul: 1.12, gMul: 1.02, bMul: 0.82, grain: 0.18, glitch: 0, neonGlow: 0 },
  },
  {
    id: 'grain_35mm_fine',
    name: '35mm Fine Silver Grain',
    category: 'film_grain',
    categoryLabel: 'Film Grain',
    tier: 'free',
    description: 'Organic celluloid texture without digital mush.',
    cssFilterTemplate: 'contrast(calc(1 + 0.08 * {I}))',
    lutShift: { rMul: 1.0, gMul: 1.0, bMul: 1.0, grain: 0.35, glitch: 0, neonGlow: 0 },
  },
  {
    id: 'glitch_rgb_split',
    name: 'RGB Chromatic Glitch',
    category: 'glitch',
    categoryLabel: 'Glitch Effects',
    tier: 'free',
    description: 'Horizontal scanline shift & cyan/magenta aberration.',
    cssFilterTemplate: 'contrast(calc(1 + 0.25 * {I})) saturate(calc(1 + 0.4 * {I}))',
    lutShift: { rMul: 1.05, gMul: 0.95, bMul: 1.1, grain: 0.08, glitch: 0.6, neonGlow: 0.2 },
  },
  {
    id: 'neon_cyber_pulse',
    name: 'Cyber Electric Bloom',
    category: 'neon',
    categoryLabel: 'Neon Effects',
    tier: 'free',
    description: 'High-voltage magenta and cyan specular edge glow.',
    cssFilterTemplate: 'contrast(calc(1 + 0.22 * {I})) saturate(calc(1 + 0.55 * {I})) hue-rotate(calc(-12deg * {I}))',
    overlayGradient: 'linear-gradient(135deg, rgba(6,182,212,0.22), rgba(217,70,239,0.22))',
    lutShift: { rMul: 1.05, gMul: 0.92, bMul: 1.2, grain: 0, glitch: 0, neonGlow: 0.75 },
  },
  {
    id: '3d_anaglyph_depth',
    name: '3D Parallax & Depth Shift',
    category: '3d_effects',
    categoryLabel: '3D Effects',
    tier: 'pro',
    description: 'Stereo red/cyan depth edge separation for kinetic motion.',
    cssFilterTemplate: 'contrast(calc(1 + 0.16 * {I})) drop-shadow(3px 0 0 rgba(239,68,68,0.45)) drop-shadow(-3px 0 0 rgba(34,211,238,0.45))',
    lutShift: { rMul: 1.04, gMul: 0.98, bMul: 1.04, grain: 0, glitch: 0.35, neonGlow: 0.1 },
  },
  {
    id: 'motion_directional_blur',
    name: 'Kinetic Velocity Blur',
    category: 'motion_blur',
    categoryLabel: 'Motion Blur',
    tier: 'free',
    description: 'Speed-ramp directional softness on movement.',
    cssFilterTemplate: 'blur(calc(2.5px * {I})) contrast(calc(1 + 0.08 * {I}))',
  },
  {
    id: 'lens_anamorphic_flare',
    name: 'Anamorphic Blue Lens Flare',
    category: 'lens',
    categoryLabel: 'Lens Effects',
    tier: 'free',
    description: 'Horizontal optical streak & soft halation.',
    cssFilterTemplate: 'brightness(calc(1 + 0.08 * {I})) contrast(calc(1 + 0.12 * {I}))',
    overlayGradient: 'radial-gradient(ellipse at 25% 25%, rgba(56,189,248,0.28), transparent 60%)',
  },
  {
    id: 'leak_golden_amber',
    name: 'Sunlit Film Light Leak',
    category: 'light_leaks',
    categoryLabel: 'Light Leaks',
    tier: 'free',
    description: 'Warm tangerine prism spill across corner highlights.',
    cssFilterTemplate: 'brightness(calc(1 + 0.1 * {I})) saturate(calc(1 + 0.18 * {I}))',
    overlayGradient: 'linear-gradient(120deg, rgba(251,146,60,0.34), transparent 55%, rgba(244,63,94,0.2))',
  },
  {
    id: 'portrait_studio_matte',
    name: 'Editorial Studio Portrait',
    category: 'portrait',
    categoryLabel: 'Portrait Effects',
    tier: 'free',
    description: 'Clean midtone lift and flattering facial contrast.',
    cssFilterTemplate: 'contrast(calc(1 + 0.12 * {I})) brightness(calc(1 + 0.06 * {I})) saturate(calc(1 - 0.08 * {I}))',
  },
  {
    id: 'beauty_soft_glow',
    name: 'Silky Skin Soft Glow',
    category: 'beauty',
    categoryLabel: 'Beauty Effects',
    tier: 'free',
    description: 'Gentle highlight diffusion for smooth skin tones.',
    cssFilterTemplate: 'brightness(calc(1 + 0.09 * {I})) contrast(calc(1 - 0.05 * {I})) blur(calc(0.6px * {I}))',
  },
  {
    id: 'anime_cel_bloom',
    name: 'Anime Cel Sky Bloom',
    category: 'anime',
    categoryLabel: 'Anime-Inspired Visuals',
    tier: 'free',
    description: 'Vibrant illustrated sky saturation & crisp dark inks.',
    cssFilterTemplate: 'saturate(calc(1 + 0.65 * {I})) contrast(calc(1 + 0.25 * {I})) brightness(calc(1 + 0.06 * {I}))',
    overlayGradient: 'linear-gradient(180deg, rgba(56,189,248,0.16), rgba(244,114,182,0.12))',
  },
  {
    id: 'social_reels_pop',
    name: 'Reels / Shorts Viral Pop',
    category: 'social',
    categoryLabel: 'Social Media Effects',
    tier: 'free',
    description: 'Scroll-stopping sharpness and micro-contrast for mobile screens.',
    cssFilterTemplate: 'contrast(calc(1 + 0.2 * {I})) saturate(calc(1 + 0.28 * {I})) brightness(calc(1 + 0.04 * {I}))',
  },
  {
    id: 'text_anim_kinetic',
    name: 'Kinetic Subtitle Pop-In',
    category: 'text_animations',
    categoryLabel: 'Text Animations',
    tier: 'free',
    description: 'Dynamic typography scale & shadow bounce on timeline cues.',
    cssFilterTemplate: 'contrast(calc(1 + 0.1 * {I}))',
  },
  {
    id: 'trans_smooth_dissolve',
    name: 'Smooth Optical Cross Dissolve',
    category: 'transitions',
    categoryLabel: 'Transitions',
    tier: 'free',
    description: 'Linear gamma blend between adjacent timeline cuts.',
    cssFilterTemplate: 'none',
  },
  {
    id: 'pro_master_arri',
    name: 'Pro Studio Cinema Log-C',
    category: 'pro_presets',
    categoryLabel: 'Professional Presets',
    tier: 'pro',
    description: 'Reference cinema finishing grade with roll-off highlight protection.',
    cssFilterTemplate: 'contrast(calc(1 + 0.22 * {I})) saturate(calc(1 + 0.12 * {I})) brightness(calc(1 + 0.02 * {I}))',
    lutShift: { rMul: 1.05, gMul: 1.01, bMul: 0.96, grain: 0.08, glitch: 0, neonGlow: 0 },
  },
];

export interface StudioTemplateSpec {
  id: string;
  title: string;
  workspace: StudioWorkspaceId;
  aspectRatio: string;
  width: number;
  height: number;
  tier: 'free' | 'pro';
  backgroundColor: string;
  previewAccent: string;
  layers: Omit<StudioLayer, 'id'>[];
}

export const STUDIO_TEMPLATES: StudioTemplateSpec[] = [
  {
    id: 'tpl_yt_thumb_ctr',
    title: 'YouTube Creator High-CTR',
    workspace: 'thumbnail_maker',
    aspectRatio: '16:9',
    width: 1280,
    height: 720,
    tier: 'free',
    backgroundColor: '#090d16',
    previewAccent: '#f59e0b',
    layers: [
      {
        name: 'Backdrop Accent Shape',
        kind: 'shape',
        shapeType: 'rect',
        visible: true,
        locked: false,
        opacity: 0.92,
        blendMode: 'source-over',
        x: 680,
        y: 60,
        width: 540,
        height: 600,
        rotation: -4,
        skewX: 0,
        skewY: 0,
        fill: '#1e293b',
        stroke: '#f59e0b',
        strokeWidth: 4,
        cornerRadius: 28,
      },
      {
        name: 'Headline Banner',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 64,
        y: 160,
        width: 560,
        height: 200,
        rotation: 0,
        skewX: 0,
        skewY: 0,
        text: 'PRO STUDIO\nIN 60 SECONDS',
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 64,
        fontStyle: 'bold',
        fill: '#ffffff',
        stroke: '#000000',
        strokeWidth: 3,
        shadowBlur: 18,
        shadowColor: 'rgba(245,158,11,0.55)',
      },
      {
        name: 'Sub-badge Pill',
        kind: 'shape',
        shapeType: 'badge',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 64,
        y: 80,
        width: 240,
        height: 44,
        rotation: 0,
        skewX: 0,
        skewY: 0,
        fill: '#ef4444',
        cornerRadius: 8,
      },
    ],
  },
  {
    id: 'tpl_reels_vertical',
    title: '9:16 Reels / Shorts Cover',
    workspace: 'social_design',
    aspectRatio: '9:16',
    width: 1080,
    height: 1920,
    tier: 'free',
    backgroundColor: '#0f172a',
    previewAccent: '#38bdf8',
    layers: [
      {
        name: 'Glow Accent Ring',
        kind: 'shape',
        shapeType: 'circle',
        visible: true,
        locked: false,
        opacity: 0.35,
        blendMode: 'screen',
        x: 540,
        y: 780,
        width: 740,
        height: 740,
        rotation: 0,
        skewX: 0,
        skewY: 0,
        fill: '#0284c7',
      },
      {
        name: 'Creator Hook Title',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 90,
        y: 260,
        width: 900,
        height: 300,
        rotation: 0,
        skewX: 0,
        skewY: 0,
        text: 'STEP-BY-STEP\nCOLOR WORKFLOW',
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 78,
        fontStyle: 'bold',
        fill: '#f8fafc',
        align: 'center',
      },
    ],
  },
  {
    id: 'tpl_logo_monogram',
    title: 'Studio Emblem Logo',
    workspace: 'logo_designer',
    aspectRatio: '1:1',
    width: 1024,
    height: 1024,
    tier: 'free',
    backgroundColor: 'transparent',
    previewAccent: '#10b981',
    layers: [
      {
        name: 'Outer Emblem Shield',
        kind: 'shape',
        shapeType: 'polygon',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 512,
        y: 480,
        width: 420,
        height: 420,
        rotation: 0,
        skewX: 0,
        skewY: 0,
        fill: '#0f172a',
        stroke: '#38bdf8',
        strokeWidth: 16,
      },
      {
        name: 'Brand Monogram',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 262,
        y: 410,
        width: 500,
        height: 160,
        rotation: 0,
        skewX: 0,
        skewY: 0,
        text: 'M2M',
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 132,
        fontStyle: 'bold',
        fill: '#ffffff',
        align: 'center',
      },
    ],
  },
  {
    id: 'tpl_social_square',
    title: 'Instagram 1:1 Editorial Drop',
    workspace: 'social_design',
    aspectRatio: '1:1',
    width: 1080,
    height: 1080,
    tier: 'pro',
    backgroundColor: '#111827',
    previewAccent: '#a855f7',
    layers: [
      {
        name: 'Editorial Frame',
        kind: 'shape',
        shapeType: 'rect',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 72,
        y: 72,
        width: 936,
        height: 936,
        rotation: 0,
        skewX: 0,
        skewY: 0,
        fill: '#1e1b4b',
        stroke: '#a855f7',
        strokeWidth: 4,
        cornerRadius: 24,
      },
      {
        name: 'Campaign Headline',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 120,
        y: 380,
        width: 840,
        height: 220,
        rotation: 0,
        skewX: 0,
        skewY: 0,
        text: 'NEW RELEASE\nM2M STUDIO',
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 82,
        fontStyle: 'bold',
        fill: '#ffffff',
        align: 'center',
      },
    ],
  },
];

export const DEFAULT_PHOTO_ADJUSTMENTS: StudioPhotoAdjustments = {
  exposure: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  blur: 0,
  sharpen: 0,
  vignette: 0,
  skinSmooth: 0,
  hueShift: 0,
  hdrStrength: 0,
  lutPresetId: 'none',
  lutIntensity: 100,
};

export const DEFAULT_COLOR_GRADING: StudioColorGradingState = {
  lift: [0, 0, 0],
  gamma: [1, 1, 1],
  gain: [1, 1, 1],
  curvesMidpoint: [0.5, 0.5],
  curvesHighlights: [0.75, 0.78],
  curvesShadows: [0.25, 0.22],
  hslHue: 0,
  hslSat: 0,
  hslLight: 0,
};

export const DEFAULT_EXPORT_PRESET: StudioExportPreset = {
  resolution: '1080p',
  fps: 30,
  quality: 'high',
  audioBitrateKbps: 192,
  format: 'mp4',
  preferWorkerFfmpeg: true,
  preferHardwareAccel: true,
};

export function createDefaultStudioProject(
  name = 'Untitled M2M Studio Project',
  workspace: StudioWorkspaceId = 'photo_editor'
): StudioProjectDocument {
  const nowIso = new Date().toISOString();
  const id = `m2mst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return {
    schemaVersion: STUDIO_SCHEMA_VERSION,
    id,
    name,
    activeWorkspace: workspace,
    canvasWidth: 1280,
    canvasHeight: 720,
    aspectRatio: '16:9',
    backgroundColor: '#0f172a',
    durationSec: 15,
    fps: 30,
    layers: [
      {
        id: 'layer_bg_plate',
        name: 'Studio Backdrop',
        kind: 'shape',
        shapeType: 'rect',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 0,
        y: 0,
        width: 1280,
        height: 720,
        rotation: 0,
        skewX: 0,
        skewY: 0,
        fill: '#111827',
      },
      {
        id: 'layer_hero_badge',
        name: 'Accent Card',
        kind: 'shape',
        shapeType: 'rect',
        visible: true,
        locked: false,
        opacity: 0.9,
        blendMode: 'source-over',
        x: 80,
        y: 120,
        width: 520,
        height: 480,
        rotation: 0,
        skewX: 0,
        skewY: 0,
        fill: '#1e293b',
        stroke: '#38bdf8',
        strokeWidth: 2,
        cornerRadius: 18,
      },
      {
        id: 'layer_title_text',
        name: 'Headline Typography',
        kind: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 650,
        y: 230,
        width: 540,
        height: 220,
        rotation: 0,
        skewX: 0,
        skewY: 0,
        text: 'M2M STUDIO\nPRO CREATOR',
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 58,
        fontStyle: 'bold',
        fill: '#f8fafc',
        shadowBlur: 12,
        shadowColor: 'rgba(56,189,248,0.4)',
      },
    ],
    brushStrokes: [],
    photoAdjustments: { ...DEFAULT_PHOTO_ADJUSTMENTS },
    colorGrading: { ...DEFAULT_COLOR_GRADING },
    tracks: [
      {
        id: 'trk_v1',
        name: 'V1 Main Video',
        kind: 'video',
        muted: false,
        solo: false,
        locked: false,
        gain: 1,
        pan: 0,
        eqLowDb: 0,
        eqMidDb: 0,
        eqHighDb: 0,
        noiseGateEnabled: false,
      },
      {
        id: 'trk_o1',
        name: 'V2 Overlays & PiP',
        kind: 'image',
        muted: false,
        solo: false,
        locked: false,
        gain: 1,
        pan: 0,
        eqLowDb: 0,
        eqMidDb: 0,
        eqHighDb: 0,
        noiseGateEnabled: false,
      },
      {
        id: 'trk_t1',
        name: 'T1 Titles & Subtitles',
        kind: 'subtitle',
        muted: false,
        solo: false,
        locked: false,
        gain: 1,
        pan: 0,
        eqLowDb: 0,
        eqMidDb: 0,
        eqHighDb: 0,
        noiseGateEnabled: false,
      },
      {
        id: 'trk_a1',
        name: 'A1 Voiceover & Music',
        kind: 'audio',
        muted: false,
        solo: false,
        locked: false,
        gain: 1,
        pan: 0,
        eqLowDb: 0,
        eqMidDb: 0,
        eqHighDb: 0,
        noiseGateEnabled: true,
      },
    ],
    clips: [
      {
        id: 'clip_intro_title',
        trackId: 'trk_t1',
        kind: 'subtitle',
        name: 'Opening Caption',
        startTimeSec: 0.5,
        durationSec: 4.5,
        trimInSec: 0,
        trimOutSec: 4.5,
        speed: 1,
        reversed: false,
        opacity: 1,
        volume: 1,
        muted: false,
        x: 640,
        y: 620,
        scale: 1,
        rotation: 0,
        text: 'Crafted in M2M Studio — Import video, audio, or generate AI scenes.',
        textColor: '#ffffff',
        textBgColor: 'rgba(15,23,42,0.78)',
        textAnimation: 'pop_in',
        transitionIn: 'cross_dissolve',
        transitionOut: 'cross_dissolve',
        transitionDurationSec: 0.4,
      },
    ],
    exportPreset: { ...DEFAULT_EXPORT_PRESET },
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

export interface StudioEntitlements {
  tier: 'free' | 'pro';
  plan: 'free' | 'basic' | 'pro' | 'enterprise';
  role: 'user' | 'admin';
  maxExportHeight: number;
  canExport4K: boolean;
  proEffectsUnlocked: boolean;
  proLutsUnlocked: boolean;
  maxCloudProjects: number;
  aiStudioDailyQuota: number;
}

export function resolveEntitlementsFromPlan(
  plan: string | undefined,
  role: string | undefined
): StudioEntitlements {
  const safeRole: 'user' | 'admin' = role === 'admin' ? 'admin' : 'user';
  const safePlan: 'free' | 'basic' | 'pro' | 'enterprise' =
    plan === 'enterprise'
      ? 'enterprise'
      : plan === 'pro'
        ? 'pro'
        : plan === 'basic'
          ? 'basic'
          : 'free';

  const isPro = safeRole === 'admin' || safePlan === 'pro' || safePlan === 'enterprise';
  return {
    tier: isPro ? 'pro' : 'free',
    plan: safePlan,
    role: safeRole,
    maxExportHeight: isPro ? 2160 : 1080,
    canExport4K: isPro,
    proEffectsUnlocked: isPro,
    proLutsUnlocked: isPro,
    maxCloudProjects: isPro ? 50 : 3,
    aiStudioDailyQuota: isPro ? 250 : safePlan === 'basic' ? 60 : 15,
  };
}
