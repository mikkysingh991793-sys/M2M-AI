export type StoryVersionKey = 'v1_romantic' | 'v2_dark' | 'v3_creative';

export type StoryPlanTier = 'free' | 'basic' | 'pro' | 'ultimate';

export type VoiceEmotionStyle =
  | 'neutral'
  | 'romantic'
  | 'whisper'
  | 'crying'
  | 'laughing'
  | 'angry'
  | 'suspense'
  | 'passionate'
  | 'tender'
  | 'cold'
  | 'fearful'
  | 'triumphant';

export interface StoryEngineDefinition {
  key: StoryVersionKey;
  number: 1 | 2 | 3;
  name: string;
  shortLabel: string;
  tagline: string;
  accentHex: string;
  secondaryHex: string;
  badgeClass: string;
  borderClass: string;
  themes: string[];
  creativeMandate: string;
}

export const STORY_ENGINES: Record<StoryVersionKey, StoryEngineDefinition> = {
  v1_romantic: {
    key: 'v1_romantic',
    number: 1,
    name: 'Romantic & Emotional',
    shortLabel: 'Version 1 · Romantic',
    tagline: 'Deep love arcs, emotional confrontations, jealousy, heartbreak & yearning.',
    accentHex: '#F43F5E',
    secondaryHex: '#A855F7',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    borderClass: 'border-rose-500/40',
    themes: [
      'Deep Romance',
      'Emotional Relationships',
      'Love Triangles',
      'Jealousy',
      'Heartbreak',
      'Dramatic Confrontations',
    ],
    creativeMandate:
      'Drive the episode through heartfelt emotional stakes, yearning gazes, vulnerable confessions, aching misunderstandings, jealousy sparks, tender intimacy, and a heartbreaking or breathless romantic cliffhanger.',
  },
  v2_dark: {
    key: 'v2_dark',
    number: 2,
    name: 'Dark & Passionate',
    shortLabel: 'Version 2 · Dark & Passionate',
    tagline: 'Mafia/billionaire shadows, psychological tension, consenting adult passion & betrayal.',
    accentHex: '#E11D48',
    secondaryHex: '#F59E0B',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    borderClass: 'border-amber-500/40',
    themes: [
      'Dark Romance',
      'Mafia & Billionaire Tension',
      'Psychological Mystery',
      'Sensual Adult Chemistry',
      'Consensual BDSM Dynamics',
      'Betrayal & Suspense',
    ],
    creativeMandate:
      'Heighten danger, power dynamics, obsidian secrets, psychological mind games, betrayal, possessive tension, and sensual chemistry between consenting adults (respecting boundaries and avoiding graphic pornography).',
  },
  v3_creative: {
    key: 'v3_creative',
    number: 3,
    name: 'Creative & Unexpected',
    shortLabel: 'Version 3 · Creative & Twist',
    tagline: 'Shocking revelations, genre-bending twists, hidden mysteries & supernatural turns.',
    accentHex: '#16C7DF',
    secondaryHex: '#8055F7',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
    borderClass: 'border-cyan-500/40',
    themes: [
      'Shocking Twists',
      'Unexpected Revelations',
      'New Mysteries',
      'Fantasy & Supernatural Turns',
      'Shifting Alliances',
      'Bold Story Directions',
    ],
    creativeMandate:
      'Subvert every expectation while honoring character continuity. Introduce an electrifying revelation, a hidden bloodline/secret organization/supernatural clue, an unexpected alliance, and a jaw-dropping twist ending.',
  },
};

export const STORY_ENGINE_LIST: StoryEngineDefinition[] = [
  STORY_ENGINES.v1_romantic,
  STORY_ENGINES.v2_dark,
  STORY_ENGINES.v3_creative,
];

export interface StoryGenreSpec {
  id: string;
  label: string;
  group: 'mature_romance' | 'episodic_drama';
  adultOnly: boolean;
  description: string;
}

export const STORY_GENRES: StoryGenreSpec[] = [
  { id: 'billionaire_romance', label: 'Billionaire Romance', group: 'mature_romance', adultOnly: true, description: 'High-stakes boardrooms, penthouses, guarded hearts & undeniable chemistry.' },
  { id: 'mafia_romance', label: 'Mafia Romance', group: 'mature_romance', adultOnly: true, description: 'Crime empires, forbidden loyalties, dangerous protection & slow-burn obsession.' },
  { id: 'dark_romance', label: 'Dark Romance', group: 'mature_romance', adultOnly: true, description: 'Morally grey leads, psychological tension, redemption & intense power play.' },
  { id: 'arranged_marriage', label: 'Arranged Marriage', group: 'mature_romance', adultOnly: true, description: 'Contract vows, family politics, strangers-to-lovers warmth & secret devotion.' },
  { id: 'enemies_to_lovers', label: 'Enemies to Lovers', group: 'mature_romance', adultOnly: true, description: 'Razor-sharp banter, bitter rivalries & fierce magnetic attraction.' },
  { id: 'werewolf_romance', label: 'Werewolf Romance', group: 'mature_romance', adultOnly: true, description: 'Alpha packs, moonlit fates, rejected mates & supernatural pack wars.' },
  { id: 'vampire_romance', label: 'Vampire Romance', group: 'mature_romance', adultOnly: true, description: 'Immortal courts, blood oaths, gothic desire & centuries-old secrets.' },
  { id: 'fantasy_romance', label: 'Fantasy Romance', group: 'mature_romance', adultOnly: true, description: 'Cursed kingdoms, rival royals, forbidden magic & epic soulmates.' },
  { id: 'historical_romance', label: 'Historical Romance', group: 'mature_romance', adultOnly: true, description: 'Royal palaces, secret letters, honor vs passion & sweeping destiny.' },
  { id: 'college_romance_adult', label: 'College Romance (18+ Adults)', group: 'mature_romance', adultOnly: true, description: 'University seniors, campus rivalries, late-night confessions & ambition.' },
  { id: 'office_romance', label: 'Office Romance', group: 'mature_romance', adultOnly: true, description: 'Executive tension, secret glances, career stakes & forbidden after-hours.' },
  { id: 'suspense_thriller', label: 'Suspense & Thriller', group: 'episodic_drama', adultOnly: false, description: 'High-voltage conspiracies, missing clues & relentless twists.' },
  { id: 'mystery_detective', label: 'Mystery & Crime', group: 'episodic_drama', adultOnly: false, description: 'Unreliable witnesses, layered secrets & sharp revelations.' },
  { id: 'supernatural_drama', label: 'Supernatural & Myth', group: 'episodic_drama', adultOnly: false, description: 'Ancient curses, hidden realms, folklore & destined heroes.' },
  { id: 'family_drama', label: 'Emotional Family Drama', group: 'episodic_drama', adultOnly: false, description: 'Generational secrets, sacrifice, loyalty & heartfelt reunion.' },
  { id: 'scifi_saga', label: 'Sci-Fi & Cyberpunk', group: 'episodic_drama', adultOnly: false, description: 'Future megacities, AI rebellions, memory heists & star-crossed survival.' },
];

export interface StoryLanguageSpec {
  code: string;
  label: string;
  nativeName: string;
  bcp47: string;
  region: 'india' | 'international';
  script: string;
  /** Average natural narration words/tokens per minute at 1.0x speed. */
  wordsPerMinute: number;
  /** Whether Gemini 3.8 TTS supports this language reliably. */
  ttsSupport: 'verified' | 'experimental' | 'text_only';
  ttsNote: string;
  defaultVoices: string[];
}

export const STORY_LANGUAGES: StoryLanguageSpec[] = [
  { code: 'en', label: 'English', nativeName: 'English', bcp47: 'en-US', region: 'international', script: 'Latin', wordsPerMinute: 130, ttsSupport: 'verified', ttsNote: 'Full multi-speaker emotional TTS (Gemini 3.8 Flash TTS)', defaultVoices: ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] },
  { code: 'hi', label: 'Hindi', nativeName: 'हिन्दी', bcp47: 'hi-IN', region: 'india', script: 'Devanagari', wordsPerMinute: 125, ttsSupport: 'verified', ttsNote: 'Multi-speaker Hindi/Hinglish narration & dialogue (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Puck', 'Charon', 'Zephyr', 'Fenrir'] },
  { code: 'ur', label: 'Urdu', nativeName: 'اردو', bcp47: 'ur-PK', region: 'india', script: 'Perso-Arabic', wordsPerMinute: 118, ttsSupport: 'experimental', ttsNote: 'Experimental Urdu TTS via Gemini 3.8 multilingual voices; script fully supported', defaultVoices: ['Charon', 'Kore', 'Zephyr', 'Puck'] },
  { code: 'bn', label: 'Bengali', nativeName: 'বাংলা', bcp47: 'bn-IN', region: 'india', script: 'Bengali', wordsPerMinute: 118, ttsSupport: 'verified', ttsNote: 'Multilingual Bengali TTS available (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Puck', 'Zephyr', 'Charon'] },
  { code: 'ta', label: 'Tamil', nativeName: 'தமிழ்', bcp47: 'ta-IN', region: 'india', script: 'Tamil', wordsPerMinute: 105, ttsSupport: 'verified', ttsNote: 'Multilingual Tamil TTS available (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Charon', 'Puck', 'Zephyr'] },
  { code: 'te', label: 'Telugu', nativeName: 'తెలుగు', bcp47: 'te-IN', region: 'india', script: 'Telugu', wordsPerMinute: 108, ttsSupport: 'verified', ttsNote: 'Multilingual Telugu TTS available (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Puck', 'Charon', 'Zephyr'] },
  { code: 'mr', label: 'Marathi', nativeName: 'मराठी', bcp47: 'mr-IN', region: 'india', script: 'Devanagari', wordsPerMinute: 120, ttsSupport: 'verified', ttsNote: 'Multilingual Marathi TTS available (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Puck', 'Zephyr', 'Charon'] },
  { code: 'gu', label: 'Gujarati', nativeName: 'ગુજરાતી', bcp47: 'gu-IN', region: 'india', script: 'Gujarati', wordsPerMinute: 118, ttsSupport: 'verified', ttsNote: 'Multilingual Gujarati TTS available (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Puck', 'Zephyr', 'Charon'] },
  { code: 'pa', label: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', bcp47: 'pa-IN', region: 'india', script: 'Gurmukhi', wordsPerMinute: 122, ttsSupport: 'experimental', ttsNote: 'Experimental Punjabi TTS via Gemini 3.8; review pronunciation on export', defaultVoices: ['Puck', 'Charon', 'Kore', 'Fenrir'] },
  { code: 'ml', label: 'Malayalam', nativeName: 'മലയാളം', bcp47: 'ml-IN', region: 'india', script: 'Malayalam', wordsPerMinute: 102, ttsSupport: 'verified', ttsNote: 'Multilingual Malayalam TTS available (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Charon', 'Zephyr', 'Puck'] },
  { code: 'kn', label: 'Kannada', nativeName: 'ಕನ್ನಡ', bcp47: 'kn-IN', region: 'india', script: 'Kannada', wordsPerMinute: 106, ttsSupport: 'verified', ttsNote: 'Multilingual Kannada TTS available (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Puck', 'Charon', 'Zephyr'] },
  { code: 'or', label: 'Odia', nativeName: 'ଓଡ଼ିଆ', bcp47: 'or-IN', region: 'india', script: 'Odia', wordsPerMinute: 112, ttsSupport: 'experimental', ttsNote: 'Experimental Odia audio preview; full script & localization active', defaultVoices: ['Kore', 'Puck', 'Charon'] },
  { code: 'as', label: 'Assamese', nativeName: 'অসমীয়া', bcp47: 'as-IN', region: 'india', script: 'Bengali-Assamese', wordsPerMinute: 114, ttsSupport: 'experimental', ttsNote: 'Experimental Assamese audio preview; full script & localization active', defaultVoices: ['Kore', 'Zephyr', 'Puck'] },
  { code: 'sa', label: 'Sanskrit', nativeName: 'संस्कृतम्', bcp47: 'sa-IN', region: 'india', script: 'Devanagari', wordsPerMinute: 100, ttsSupport: 'text_only', ttsNote: 'Full script generation active; dedicated Sanskrit voice model requires external provider', defaultVoices: ['Charon', 'Kore'] },
  { code: 'ja', label: 'Japanese', nativeName: '日本語', bcp47: 'ja-JP', region: 'international', script: 'Kanji/Kana', wordsPerMinute: 240, ttsSupport: 'verified', ttsNote: 'Multi-speaker Japanese TTS active (Gemini 3.8 TTS); WPM counts characters/moras', defaultVoices: ['Kore', 'Zephyr', 'Puck', 'Charon'] },
  { code: 'ko', label: 'Korean', nativeName: '한국어', bcp47: 'ko-KR', region: 'international', script: 'Hangul', wordsPerMinute: 145, ttsSupport: 'verified', ttsNote: 'Multi-speaker Korean TTS active (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Zephyr', 'Puck', 'Charon'] },
  { code: 'zh', label: 'Chinese (Mandarin)', nativeName: '中文', bcp47: 'zh-CN', region: 'international', script: 'Simplified Han', wordsPerMinute: 210, ttsSupport: 'verified', ttsNote: 'Multi-speaker Mandarin TTS active (Gemini 3.8 TTS); measured in characters/min', defaultVoices: ['Kore', 'Zephyr', 'Charon', 'Puck'] },
  { code: 'es', label: 'Spanish', nativeName: 'Español', bcp47: 'es-ES', region: 'international', script: 'Latin', wordsPerMinute: 138, ttsSupport: 'verified', ttsNote: 'Full multi-speaker Spanish TTS active (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] },
  { code: 'fr', label: 'French', nativeName: 'Français', bcp47: 'fr-FR', region: 'international', script: 'Latin', wordsPerMinute: 132, ttsSupport: 'verified', ttsNote: 'Full multi-speaker French TTS active (Gemini 3.8 TTS)', defaultVoices: ['Zephyr', 'Kore', 'Charon', 'Puck'] },
  { code: 'de', label: 'German', nativeName: 'Deutsch', bcp47: 'de-DE', region: 'international', script: 'Latin', wordsPerMinute: 120, ttsSupport: 'verified', ttsNote: 'Full multi-speaker German TTS active (Gemini 3.8 TTS)', defaultVoices: ['Charon', 'Fenrir', 'Kore', 'Zephyr'] },
  { code: 'ar', label: 'Arabic', nativeName: 'العربية', bcp47: 'ar-SA', region: 'international', script: 'Arabic', wordsPerMinute: 112, ttsSupport: 'verified', ttsNote: 'Multilingual Arabic TTS active (Gemini 3.8 TTS)', defaultVoices: ['Charon', 'Kore', 'Fenrir', 'Zephyr'] },
  { code: 'pt', label: 'Portuguese', nativeName: 'Português', bcp47: 'pt-BR', region: 'international', script: 'Latin', wordsPerMinute: 134, ttsSupport: 'verified', ttsNote: 'Full multi-speaker Portuguese TTS active (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Puck', 'Charon', 'Zephyr'] },
  { code: 'ru', label: 'Russian', nativeName: 'Русский', bcp47: 'ru-RU', region: 'international', script: 'Cyrillic', wordsPerMinute: 118, ttsSupport: 'verified', ttsNote: 'Full multi-speaker Russian TTS active (Gemini 3.8 TTS)', defaultVoices: ['Charon', 'Fenrir', 'Kore', 'Zephyr'] },
  { code: 'it', label: 'Italian', nativeName: 'Italiano', bcp47: 'it-IT', region: 'international', script: 'Latin', wordsPerMinute: 136, ttsSupport: 'verified', ttsNote: 'Full multi-speaker Italian TTS active (Gemini 3.8 TTS)', defaultVoices: ['Zephyr', 'Kore', 'Puck', 'Charon'] },
  { code: 'tr', label: 'Turkish', nativeName: 'Türkçe', bcp47: 'tr-TR', region: 'international', script: 'Latin', wordsPerMinute: 115, ttsSupport: 'verified', ttsNote: 'Multilingual Turkish TTS active (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Charon', 'Puck', 'Zephyr'] },
  { code: 'id', label: 'Indonesian', nativeName: 'Bahasa Indonesia', bcp47: 'id-ID', region: 'international', script: 'Latin', wordsPerMinute: 126, ttsSupport: 'verified', ttsNote: 'Multilingual Indonesian TTS active (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Puck', 'Zephyr', 'Charon'] },
  { code: 'th', label: 'Thai', nativeName: 'ไทย', bcp47: 'th-TH', region: 'international', script: 'Thai', wordsPerMinute: 155, ttsSupport: 'experimental', ttsNote: 'Experimental Thai audio via Gemini 3.8; full script & localization active', defaultVoices: ['Kore', 'Zephyr', 'Puck'] },
  { code: 'vi', label: 'Vietnamese', nativeName: 'Tiếng Việt', bcp47: 'vi-VN', region: 'international', script: 'Latin', wordsPerMinute: 145, ttsSupport: 'verified', ttsNote: 'Multilingual Vietnamese TTS active (Gemini 3.8 TTS)', defaultVoices: ['Kore', 'Zephyr', 'Puck', 'Charon'] },
  { code: 'nl', label: 'Dutch', nativeName: 'Nederlands', bcp47: 'nl-NL', region: 'international', script: 'Latin', wordsPerMinute: 126, ttsSupport: 'verified', ttsNote: 'Multilingual Dutch TTS active (Gemini 3.8 TTS)', defaultVoices: ['Charon', 'Kore', 'Zephyr', 'Puck'] },
  { code: 'pl', label: 'Polish', nativeName: 'Polski', bcp47: 'pl-PL', region: 'international', script: 'Latin', wordsPerMinute: 116, ttsSupport: 'verified', ttsNote: 'Multilingual Polish TTS active (Gemini 3.8 TTS)', defaultVoices: ['Charon', 'Fenrir', 'Kore', 'Zephyr'] },
];

export interface StoryVoicePreset {
  id: string;
  voiceName: 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
  displayName: string;
  gender: 'female' | 'male';
  archetype: string;
  styleHint: string;
  bestFor: string;
  provider: 'gemini_tts';
}

export const GEMINI_VOICE_PRESETS: StoryVoicePreset[] = [
  { id: 'kore', voiceName: 'Kore', displayName: 'Kore · Warm Dramatic', gender: 'female', archetype: 'Heroine / Narrator', styleHint: 'Velvet, emotionally expressive, clear intimate tone', bestFor: 'Romantic heroines, emotional narration, heartfelt confessions', provider: 'gemini_tts' },
  { id: 'zephyr', voiceName: 'Zephyr', displayName: 'Zephyr · Silky Intimate', gender: 'female', archetype: 'Soft Lead / Confidante', styleHint: 'Gentle, airy, captivating, intimate warmth', bestFor: 'Whispered tension, poetic narration, gentle romance', provider: 'gemini_tts' },
  { id: 'charon', voiceName: 'Charon', displayName: 'Charon · Deep Baritone', gender: 'male', archetype: 'Billionaire / Mafia Alpha', styleHint: 'Deep, gravelly, authoritative, slow commanding cadence', bestFor: 'Dark romance leads, mafia bosses, suspense narration', provider: 'gemini_tts' },
  { id: 'fenrir', voiceName: 'Fenrir', displayName: 'Fenrir · Intense Raspy', gender: 'male', archetype: 'Antagonist / Rival', styleHint: 'Sharp, intense, brooding, dynamic emotional range', bestFor: 'Dramatic confrontations, angry dialogue, thriller villains', provider: 'gemini_tts' },
  { id: 'puck', voiceName: 'Puck', displayName: 'Puck · Expressive Youth', gender: 'male', archetype: 'Energetic Lead / Best Friend', styleHint: 'Bright, nimble, sarcastic, lively conversational tone', bestFor: 'Banter, comedy relief, spirited rivals, modern leads', provider: 'gemini_tts' },
];

export interface AmbientCueSpec {
  id: string;
  label: string;
  kind: 'music' | 'sfx';
  mood: string;
  defaultVolume: number;
  description: string;
}

export const AMBIENT_AND_SFX_LIBRARY: AmbientCueSpec[] = [
  { id: 'none', label: 'No Background Bed', kind: 'music', mood: 'Clean', defaultVolume: 0, description: 'Pure dry dialogue & narration track' },
  { id: 'romantic_piano', label: 'Romantic Midnight Piano', kind: 'music', mood: 'Emotional / Love', defaultVolume: 0.22, description: 'Warm soft harmonic chord pad (procedural original)' },
  { id: 'dark_cello_drone', label: 'Obsidian Cello Drone', kind: 'music', mood: 'Dark / Mafia', defaultVolume: 0.24, description: 'Low resonant tension strings (procedural original)' },
  { id: 'suspense_pulse', label: 'Suspense Heartbeat Pulse', kind: 'music', mood: 'Mystery / Twist', defaultVolume: 0.2, description: 'Slow low-pass rhythmic pulse (procedural original)' },
  { id: 'mystic_shimmer', label: 'Supernatural Shimmer Pad', kind: 'music', mood: 'Fantasy / Twist', defaultVolume: 0.18, description: 'Ethereal harmonic shimmer bed (procedural original)' },
  { id: 'soft_rain', label: 'Soft Night Rain', kind: 'sfx', mood: 'Atmospheric', defaultVolume: 0.18, description: 'Filtered stereo-feel rainfall texture' },
  { id: 'thunder_roll', label: 'Distant Thunder Roll', kind: 'sfx', mood: 'Dramatic', defaultVolume: 0.32, description: 'Sub-bass storm rumble swell' },
  { id: 'heartbeat_sfx', label: 'Close Heartbeat', kind: 'sfx', mood: 'Intimate / Tension', defaultVolume: 0.34, description: 'Dual-pulse rhythmic heartbeat cue' },
  { id: 'door_slam', label: 'Heavy Door Slam', kind: 'sfx', mood: 'Confrontation', defaultVolume: 0.38, description: 'Transient low-mid wood slam impact' },
  { id: 'glass_clink', label: 'Champagne Glass Clink', kind: 'sfx', mood: 'Luxury / Gala', defaultVolume: 0.26, description: 'Crisp high harmonic crystal chime' },
  { id: 'suspense_riser', label: 'Cliffhanger Riser', kind: 'sfx', mood: 'Ending / Reveal', defaultVolume: 0.3, description: 'Building filtered sweep toward reveal' },
];

export interface StoryversePlanLimits {
  plan: StoryPlanTier;
  label: string;
  monthlyPriceInr: number;
  monthlyPriceUsd: number;
  episodesPerMonth: number;
  maxTargetMinutes: number;
  audioScenesPerMonth: number;
  multilingualEnabled: boolean;
  customVoiceProfiles: boolean;
  advancedAudioMixer: boolean;
  priorityQueue: boolean;
  maxActiveStories: number;
  notes: string;
}

export const DEFAULT_STORYVERSE_PLANS: Record<StoryPlanTier, StoryversePlanLimits> = {
  free: {
    plan: 'free',
    label: 'FREE',
    monthlyPriceInr: 0,
    monthlyPriceUsd: 0,
    episodesPerMonth: 2,
    maxTargetMinutes: 20,
    audioScenesPerMonth: 3,
    multilingualEnabled: false,
    customVoiceProfiles: false,
    advancedAudioMixer: false,
    priorityQueue: false,
    maxActiveStories: 2,
    notes: 'Limited episode scripts & audio previews via active Gemini API quota.',
  },
  basic: {
    plan: 'basic',
    label: 'BASIC',
    monthlyPriceInr: 299,
    monthlyPriceUsd: 4.99,
    episodesPerMonth: 10,
    maxTargetMinutes: 25,
    audioScenesPerMonth: 25,
    multilingualEnabled: false,
    customVoiceProfiles: true,
    advancedAudioMixer: false,
    priorityQueue: false,
    maxActiveStories: 8,
    notes: 'Script editing, continuity lock & standard multi-voice scenes.',
  },
  pro: {
    plan: 'pro',
    label: 'PRO',
    monthlyPriceInr: 799,
    monthlyPriceUsd: 12.99,
    episodesPerMonth: 30,
    maxTargetMinutes: 30,
    audioScenesPerMonth: 120,
    multilingualEnabled: true,
    customVoiceProfiles: true,
    advancedAudioMixer: true,
    priorityQueue: false,
    maxActiveStories: 25,
    notes: 'Full 3-version scripts, multilingual localization & multitrack audio studio.',
  },
  ultimate: {
    plan: 'ultimate',
    label: 'ULTIMATE',
    monthlyPriceInr: 1999,
    monthlyPriceUsd: 29.99,
    episodesPerMonth: 100,
    maxTargetMinutes: 30,
    audioScenesPerMonth: 400,
    multilingualEnabled: true,
    customVoiceProfiles: true,
    advancedAudioMixer: true,
    priorityQueue: true,
    maxActiveStories: 100,
    notes: 'Highest configured quotas, extended series worlds & priority job scheduling. Third-party API costs apply.',
  },
};

export interface ExtractedCharacter {
  name: string;
  role: string;
  ageNote: string;
  personality: string;
  speechPattern: string;
  relationships: string;
  suggestedVoice: 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
  genderPresentation: 'female' | 'male' | 'neutral';
}

export interface ContinuityAnalysis {
  sourceSummary: string;
  detectedLanguage: string;
  genreGuess: string;
  toneSummary: string;
  previousEpisodeEnding: string;
  timeline: Array<{ order: number; event: string; chapterHint?: string }>;
  characters: ExtractedCharacter[];
  locations: string[];
  dialoguePatterns: string[];
  mysteries: string[];
  unresolvedConflicts: string[];
  continuityRules: string[];
  rawTranscriptExcerpt: string;
  sourceFiles: Array<{ name: string; kind: 'audio' | 'pdf' | 'docx' | 'text'; charsExtracted: number }>;
  analyzedAt: string;
}

export interface ScriptBeat {
  id: string;
  type: 'narrator' | 'dialogue' | 'sfx' | 'pause';
  speaker: string;
  emotion: VoiceEmotionStyle;
  voiceDirection: string;
  text: string;
  pauseAfterMs: number;
}

export interface ScriptScene {
  sceneNumber: number;
  heading: string;
  location: string;
  timeOfDay: string;
  atmosphere: string;
  musicCue: string;
  sfxCues: string[];
  transition: string;
  beats: ScriptBeat[];
}

export interface GeneratedEpisodeScript {
  id: string;
  storyId?: string;
  episodeNumber: number;
  versionKey: StoryVersionKey;
  title: string;
  subtitle: string;
  genre: string;
  languageCode: string;
  languageLabel: string;
  narrationSpeed: number;
  targetDurationMin: number;
  targetWordCount: number;
  actualWordCount: number;
  estimatedDurationMin: number;
  openingHook: string;
  synopsis: string;
  scenes: ScriptScene[];
  endingCliffhanger: string;
  charactersUsed: string[];
  status: 'draft' | 'approved' | 'published';
  matureConfirmed: boolean;
  generatedModel: string;
  createdAt: string;
  updatedAt: string;
}

export interface QualityControlIssue {
  id: string;
  severity: 'pass' | 'warning' | 'error';
  category:
    | 'continuity'
    | 'characters'
    | 'dialogues'
    | 'duplicates'
    | 'language'
    | 'duration'
    | 'audio'
    | 'transitions';
  message: string;
  sceneNumber?: number;
}

export interface QualityControlReport {
  overallScore: number;
  readyToPublish: boolean;
  checkedAt: string;
  metrics: {
    wordCount: number;
    targetWordCount: number;
    estimatedDurationMin: number;
    sceneCount: number;
    dialogueBeats: number;
    narratorBeats: number;
    duplicateParagraphCount: number;
    missingTransitionCount: number;
    synthesizedSceneCount: number;
    totalSceneCount: number;
  };
  issues: QualityControlIssue[];
  aiContinuityNotes?: string;
}

export interface VoiceCastAssignment {
  speaker: string;
  voiceName: 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
  styleHint: string;
  speed: number;
  pitchSemitones: number;
  volume: number;
}

export interface StoryAudioSceneAsset {
  sceneNumber: number;
  heading: string;
  status: 'pending' | 'synthesizing' | 'completed' | 'failed';
  assetId?: string;
  mimeType?: string;
  durationSec?: number;
  byteSize?: number;
  modelUsed?: string;
  error?: string;
  attempts: number;
  updatedAt: string;
}

export interface StoryAudioJobSnapshot {
  id: string;
  userId: string;
  storyId?: string;
  scriptId: string;
  versionKey: StoryVersionKey;
  title: string;
  languageCode: string;
  status: 'queued' | 'running' | 'completed' | 'partial' | 'failed';
  totalScenes: number;
  completedScenes: number;
  failedScenes: number;
  currentSceneNumber: number | null;
  progressPercent: number;
  fullAssetId?: string;
  fullDurationSec?: number;
  fullByteSize?: number;
  estimatedCostUsd: number;
  totalCharsSynthesized: number;
  providerUsed: string;
  scenes: StoryAudioSceneAsset[];
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export function getLanguageSpec(code: string): StoryLanguageSpec {
  return STORY_LANGUAGES.find((l) => l.code === code) || STORY_LANGUAGES[0];
}

export function calculateTargetWordCount(
  languageCode: string,
  targetDurationMin: number,
  narrationSpeed = 1.0
): { minWords: number; targetWords: number; maxWords: number; effectiveWpm: number } {
  const lang = getLanguageSpec(languageCode);
  const clampedMin = Math.max(15, Math.min(35, targetDurationMin));
  const clampedSpeed = Math.max(0.75, Math.min(1.4, narrationSpeed));
  const effectiveWpm = Math.round(lang.wordsPerMinute * clampedSpeed);
  const targetWords = Math.round(effectiveWpm * clampedMin);
  const minWords = Math.round(targetWords * 0.88);
  const maxWords = Math.round(targetWords * 1.12);
  return { minWords, targetWords, maxWords, effectiveWpm };
}

export function countScriptWords(script: Pick<GeneratedEpisodeScript, 'openingHook' | 'endingCliffhanger' | 'scenes'>): number {
  const chunks: string[] = [script.openingHook || '', script.endingCliffhanger || ''];
  for (const scene of script.scenes || []) {
    for (const beat of scene.beats || []) {
      if (beat.type === 'narrator' || beat.type === 'dialogue') {
        chunks.push(beat.text || '');
      }
    }
  }
  const combined = chunks.join(' ').trim();
  if (!combined) return 0;
  // For CJK scripts without spaces, approximate character tokens
  const hasCjk = /[\u3040-\u30ff\u4e00-\u9faf]/.test(combined);
  if (hasCjk) {
    return combined.replace(/\s+/g, '').length;
  }
  return combined.split(/\s+/).filter(Boolean).length;
}

export function estimateDurationMinutes(
  wordCount: number,
  languageCode: string,
  narrationSpeed = 1.0
): number {
  const lang = getLanguageSpec(languageCode);
  const effectiveWpm = Math.max(60, lang.wordsPerMinute * Math.max(0.75, Math.min(1.4, narrationSpeed)));
  return Number((wordCount / effectiveWpm).toFixed(1));
}
