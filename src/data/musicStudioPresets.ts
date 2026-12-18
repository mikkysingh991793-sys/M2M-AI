export type DrumTrackId =
  | 'kick'
  | 'snare'
  | 'clap'
  | 'hihat'
  | 'openhat'
  | 'perc'
  | 'timpani';

export type SynthAndOrchTrackId =
  | 'bass'
  | 'chords'
  | 'lead'
  | 'arp'
  | 'strings'
  | 'brass'
  | 'piano'
  | 'guitar'
  | 'choir';

export type StudioTrackId = DrumTrackId | SynthAndOrchTrackId;
export type MixTrackId = StudioTrackId | 'vocal' | 'deckB';
export type DrumKitModel = '808 Trap' | '909 Club' | 'Acoustic Studio' | 'Lo-Fi Crispy' | 'Desi & Afro';
export type DurationPresetMode = 'loop' | '3min' | '5min' | '10min' | 'infinite';

export interface ChordStepEvent {
  step: number;
  notes: number[];
  durationSteps: number;
  label?: string;
}

export interface ArrangementSection {
  id: string;
  name: string;
  bars: number;
  intensity: number; // 0.3 to 1.0
  activeTracks: StudioTrackId[];
  filterOpenPct?: number;
}

export interface MasteringSettings {
  eqLowDb: number;
  eqMidDb: number;
  eqHighDb: number;
  drive: number;
  stereoWidth: number;
  compThreshold: number;
  limiterCeiling: number;
  masterGain: number;
}

export interface BeatProject {
  title: string;
  bpm: number;
  musicalKey: string;
  style: string;
  drumKit: DrumKitModel;
  steps: 16 | 32;
  swing: number;
  durationMode: DurationPresetMode;
  drums: Record<DrumTrackId, number[]>;
  bass: number[];
  chords: ChordStepEvent[];
  lead: number[];
  arp: number[];
  strings: number[];
  brass: number[];
  piano: number[];
  guitar: number[];
  choir: number[];
  fx: {
    cutoffHz: number;
    reverbMix: number;
    delayMix: number;
    punch: number;
  };
  mastering: MasteringSettings;
  mix: Record<MixTrackId, number>;
  arrangement: ArrangementSection[];
  lyrics: string;
}

export interface TrackDefinition {
  id: StudioTrackId;
  label: string;
  shortLabel: string;
  category: 'drum' | 'synth' | 'orchestral';
  accent: string;
  isMelodic: boolean;
}

export const ALL_STUDIO_TRACKS: TrackDefinition[] = [
  // Drum Machine
  { id: 'kick', label: 'Kick Drum', shortLabel: 'KICK', category: 'drum', accent: 'bg-blue-600', isMelodic: false },
  { id: 'snare', label: 'Snare', shortLabel: 'SNR', category: 'drum', accent: 'bg-rose-600', isMelodic: false },
  { id: 'clap', label: 'Clap', shortLabel: 'CLAP', category: 'drum', accent: 'bg-amber-600', isMelodic: false },
  { id: 'hihat', label: 'Closed Hat', shortLabel: 'CH', category: 'drum', accent: 'bg-cyan-600', isMelodic: false },
  { id: 'openhat', label: 'Open Hat', shortLabel: 'OH', category: 'drum', accent: 'bg-teal-600', isMelodic: false },
  { id: 'perc', label: 'Dhol / Perc', shortLabel: 'PERC', category: 'drum', accent: 'bg-violet-600', isMelodic: false },
  { id: 'timpani', label: 'Orch Timpani', shortLabel: 'TIMP', category: 'drum', accent: 'bg-orange-600', isMelodic: false },
  // Synthesizers
  { id: 'bass', label: '808 / Sub Bass', shortLabel: 'BASS', category: 'synth', accent: 'bg-emerald-600', isMelodic: true },
  { id: 'lead', label: 'Lead Synth', shortLabel: 'LEAD', category: 'synth', accent: 'bg-indigo-600', isMelodic: true },
  { id: 'arp', label: 'Arpeggiator', shortLabel: 'ARP', category: 'synth', accent: 'bg-sky-600', isMelodic: true },
  { id: 'chords', label: 'Poly Chords', shortLabel: 'CHRD', category: 'synth', accent: 'bg-fuchsia-600', isMelodic: true },
  // Orchestral & Acoustic Instruments
  { id: 'strings', label: 'Strings Ensemble', shortLabel: 'STRG', category: 'orchestral', accent: 'bg-amber-700', isMelodic: true },
  { id: 'brass', label: 'Brass / Horns', shortLabel: 'BRSS', category: 'orchestral', accent: 'bg-yellow-700', isMelodic: true },
  { id: 'piano', label: 'Grand Piano', shortLabel: 'PIANO', category: 'orchestral', accent: 'bg-slate-700', isMelodic: true },
  { id: 'guitar', label: 'Acoustic Guitar', shortLabel: 'GTR', category: 'orchestral', accent: 'bg-lime-700', isMelodic: true },
  { id: 'choir', label: 'Cathedral Choir', shortLabel: 'CHOIR', category: 'orchestral', accent: 'bg-purple-700', isMelodic: true },
];

export const DRUM_TRACK_IDS: DrumTrackId[] = [
  'kick',
  'snare',
  'clap',
  'hihat',
  'openhat',
  'perc',
  'timpani',
];

export const MIX_CHANNEL_LIST: Array<{ id: MixTrackId; label: string; group: string }> = [
  { id: 'kick', label: 'Kick Drum', group: 'Drums' },
  { id: 'snare', label: 'Snare', group: 'Drums' },
  { id: 'clap', label: 'Clap', group: 'Drums' },
  { id: 'hihat', label: 'Closed Hat', group: 'Drums' },
  { id: 'openhat', label: 'Open Hat', group: 'Drums' },
  { id: 'perc', label: 'Dhol / Perc', group: 'Drums' },
  { id: 'timpani', label: 'Timpani', group: 'Orchestra' },
  { id: 'bass', label: 'Sub / Acid Bass', group: 'Synths' },
  { id: 'chords', label: 'Poly Chords', group: 'Synths' },
  { id: 'lead', label: 'Lead Synth', group: 'Synths' },
  { id: 'arp', label: 'Arpeggiator', group: 'Synths' },
  { id: 'strings', label: 'Strings Ensemble', group: 'Orchestra' },
  { id: 'brass', label: 'Brass Section', group: 'Orchestra' },
  { id: 'piano', label: 'Grand Piano', group: 'Orchestra' },
  { id: 'guitar', label: 'Guitar Pluck', group: 'Orchestra' },
  { id: 'choir', label: 'Choir Pad', group: 'Orchestra' },
  { id: 'deckB', label: 'DJ Deck B', group: 'DJ' },
  { id: 'vocal', label: 'Mic Vocal Take', group: 'Vocal' },
];

export const DRUM_KIT_MODELS: DrumKitModel[] = [
  '808 Trap',
  '909 Club',
  'Acoustic Studio',
  'Lo-Fi Crispy',
  'Desi & Afro',
];

export interface DjCompanionLoop {
  id: string;
  name: string;
  genre: string;
  drums: Partial<Record<DrumTrackId, number[]>>;
  bass?: number[];
  arp?: number[];
}

export const DJ_COMPANION_LOOPS: DjCompanionLoop[] = [
  {
    id: 'techno_rolling',
    name: 'Techno 909 Rolling Top + Sub',
    genre: 'Techno / House',
    drums: {
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      hihat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
      openhat: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1],
      clap: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    },
    bass: [38, 0, 38, 0, 38, 0, 38, 41, 38, 0, 38, 0, 45, 0, 43, 0],
  },
  {
    id: 'trap_rolls',
    name: 'Trap Hi-Hat Rolls & 808 Drop',
    genre: 'Trap / Drill',
    drums: {
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hihat: [1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      perc: [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1],
    },
    arp: [62, 65, 69, 74, 62, 65, 69, 74, 60, 64, 67, 72, 58, 62, 65, 70],
  },
  {
    id: 'dhol_festival',
    name: 'Desi Dhol & Bhangra DJ Groove',
    genre: 'Punjabi / Bollywood',
    drums: {
      kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
      clap: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0],
      perc: [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1],
      timpani: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    },
  },
  {
    id: 'orch_epic_bed',
    name: 'Orchestral Timpani & Arp Swell',
    genre: 'Cinematic / Symphonic',
    drums: {
      timpani: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 1],
      perc: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0],
    },
    arp: [62, 69, 74, 69, 65, 69, 74, 69, 60, 67, 72, 67, 58, 65, 70, 65],
  },
  {
    id: 'afro_amapiano',
    name: 'Amapiano Shaker & Log-Drum Mix',
    genre: 'Afrobeats / Amapiano',
    drums: {
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      hihat: [1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1],
      perc: [0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0],
    },
    bass: [43, 0, 0, 43, 0, 46, 0, 0, 43, 0, 48, 0, 46, 0, 43, 0],
  },
];

export const DEFAULT_MIX: Record<MixTrackId, number> = {
  kick: 0.9,
  snare: 0.82,
  clap: 0.72,
  hihat: 0.56,
  openhat: 0.5,
  perc: 0.62,
  timpani: 0.78,
  bass: 0.86,
  chords: 0.64,
  lead: 0.72,
  arp: 0.6,
  strings: 0.72,
  brass: 0.68,
  piano: 0.76,
  guitar: 0.66,
  choir: 0.56,
  deckB: 0.68,
  vocal: 0.9,
};

export const DEFAULT_MASTERING: MasteringSettings = {
  eqLowDb: 1.2,
  eqMidDb: 0,
  eqHighDb: 1.5,
  drive: 0.16,
  stereoWidth: 0.72,
  compThreshold: -14,
  limiterCeiling: -0.8,
  masterGain: 0.95,
};

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export function midiToLabel(midi: number): string {
  if (!midi || midi <= 0) return '·';
  const note = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${octave}`;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function keyRootSemitone(musicalKey: string): number {
  const clean = musicalKey.trim().toUpperCase();
  if (clean.startsWith('C#') || clean.startsWith('DB')) return 1;
  if (clean.startsWith('D#') || clean.startsWith('EB')) return 3;
  if (clean.startsWith('F#') || clean.startsWith('GB')) return 6;
  if (clean.startsWith('G#') || clean.startsWith('AB')) return 8;
  if (clean.startsWith('A#') || clean.startsWith('BB')) return 10;
  if (clean.startsWith('C')) return 0;
  if (clean.startsWith('D')) return 2;
  if (clean.startsWith('E')) return 4;
  if (clean.startsWith('F')) return 5;
  if (clean.startsWith('G')) return 7;
  if (clean.startsWith('A')) return 9;
  if (clean.startsWith('B')) return 11;
  return 5;
}

export function buildScaleMidiNotes(musicalKey: string, baseOctaveMidi: number): number[] {
  const root = keyRootSemitone(musicalKey);
  const isMajor = /major/i.test(musicalKey);
  const intervals = isMajor ? [0, 2, 4, 5, 7, 9, 11, 12] : [0, 2, 3, 5, 7, 8, 10, 12];
  return intervals.map((step) => baseOctaveMidi + root + step);
}

export function fitPatternLength(arr: unknown, length: number, fallback: number[]): number[] {
  const source = Array.isArray(arr) ? arr : fallback;
  const out: number[] = [];
  for (let i = 0; i < length; i++) {
    const val = Number(source[i % source.length]);
    out.push(Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0);
  }
  return out;
}

export function secondsPerBar(bpm: number): number {
  return (60 / Math.max(40, bpm)) * 4;
}

export function computeTotalArrangementSeconds(sections: ArrangementSection[], bpm: number): number {
  const totalBars = sections.reduce((sum, sec) => sum + Math.max(1, sec.bars), 0);
  return totalBars * secondsPerBar(bpm);
}

export function formatTimeClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildFullArrangementSections(
  bpm: number,
  durationMode: DurationPresetMode,
  primaryTracks: StudioTrackId[]
): ArrangementSection[] {
  const templateCycle: Array<{
    name: string;
    bars: number;
    intensity: number;
    filterOpenPct: number;
    subset: 'intro' | 'verse' | 'pre' | 'drop' | 'bridge' | 'outro';
  }> = [
    { name: 'Intro Overture', bars: 8, intensity: 0.45, filterOpenPct: 55, subset: 'intro' },
    { name: 'Verse 1 Groove', bars: 16, intensity: 0.72, filterOpenPct: 78, subset: 'verse' },
    { name: 'Pre-Chorus Riser', bars: 8, intensity: 0.85, filterOpenPct: 88, subset: 'pre' },
    { name: 'Main Hook / Full Drop', bars: 16, intensity: 1.0, filterOpenPct: 100, subset: 'drop' },
    { name: 'Orchestral Interlude', bars: 8, intensity: 0.52, filterOpenPct: 62, subset: 'intro' },
    { name: 'Verse 2 + Countermelody', bars: 16, intensity: 0.78, filterOpenPct: 84, subset: 'verse' },
    { name: 'DJ Breakdown & Build', bars: 8, intensity: 0.65, filterOpenPct: 72, subset: 'pre' },
    { name: 'Climax Symphonic Drop', bars: 16, intensity: 1.0, filterOpenPct: 100, subset: 'drop' },
    { name: 'Solo & Bridge Variation', bars: 12, intensity: 0.74, filterOpenPct: 82, subset: 'bridge' },
    { name: 'Final Festival Encore', bars: 16, intensity: 1.0, filterOpenPct: 100, subset: 'drop' },
    { name: 'Grand Outro Fade', bars: 8, intensity: 0.4, filterOpenPct: 50, subset: 'outro' },
  ];

  const hasTrack = (id: StudioTrackId) => primaryTracks.includes(id);
  const pickForSubset = (subset: 'intro' | 'verse' | 'pre' | 'drop' | 'bridge' | 'outro'): StudioTrackId[] => {
    const pick = (ids: StudioTrackId[]) => {
      const filtered = ids.filter((id) => hasTrack(id));
      return filtered.length > 0 ? filtered : primaryTracks;
    };
    switch (subset) {
      case 'intro':
        return pick(['strings', 'piano', 'choir', 'guitar', 'arp', 'timpani', 'hihat']);
      case 'verse':
        return pick(['kick', 'snare', 'hihat', 'bass', 'piano', 'guitar', 'strings', 'chords']);
      case 'pre':
        return pick(['kick', 'clap', 'hihat', 'openhat', 'timpani', 'arp', 'strings', 'brass', 'choir']);
      case 'bridge':
        return pick(['piano', 'guitar', 'strings', 'brass', 'choir', 'bass', 'perc', 'timpani']);
      case 'outro':
        return pick(['strings', 'piano', 'choir', 'guitar', 'timpani']);
      case 'drop':
      default:
        return [...primaryTracks];
    }
  };

  const targetMinutes =
    durationMode === '3min'
      ? 3.5
      : durationMode === '5min'
        ? 5.2
        : durationMode === '10min'
          ? 10.2
          : durationMode === 'infinite'
            ? 10.0
            : 0.5;

  const targetSeconds = targetMinutes * 60;
  const barSec = secondsPerBar(bpm);
  const result: ArrangementSection[] = [];
  let accumSec = 0;
  let cycleIdx = 0;

  while (accumSec < targetSeconds && result.length < 48) {
    const tpl = templateCycle[cycleIdx % templateCycle.length];
    const partSuffix = cycleIdx >= templateCycle.length ? ` Pt.${Math.floor(cycleIdx / templateCycle.length) + 1}` : '';
    const bars = durationMode === 'loop' ? 4 : tpl.bars;
    result.push({
      id: `sec_${cycleIdx + 1}`,
      name: `${tpl.name}${partSuffix}`,
      bars,
      intensity: tpl.intensity,
      filterOpenPct: tpl.filterOpenPct,
      activeTracks: pickForSubset(tpl.subset),
    });
    accumSec += bars * barSec;
    cycleIdx++;
    if (durationMode === 'loop') break;
  }

  return result;
}

const zero16 = (): number[] => new Array(16).fill(0);

export const PRESET_PROJECTS: BeatProject[] = [
  {
    title: 'Imperial Symphony & 808 Suite',
    bpm: 110,
    musicalKey: 'D minor',
    style: 'Epic Orchestral & Cinematic Score',
    drumKit: '808 Trap',
    steps: 16,
    swing: 8,
    durationMode: '10min',
    drums: {
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      clap: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
      hihat: [1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 1],
      openhat: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0],
      perc: [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0],
      timpani: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1],
    },
    bass: [38, 0, 0, 38, 0, 0, 41, 0, 36, 0, 0, 36, 34, 0, 36, 0],
    chords: [
      { step: 0, notes: [62, 65, 69], durationSteps: 4, label: 'Dm' },
      { step: 4, notes: [58, 62, 65], durationSteps: 4, label: 'Bb' },
      { step: 8, notes: [60, 64, 67], durationSteps: 4, label: 'C' },
      { step: 12, notes: [57, 60, 64], durationSteps: 4, label: 'Am' },
    ],
    lead: [74, 0, 72, 0, 69, 0, 70, 72, 74, 0, 77, 0, 76, 0, 72, 0],
    arp: [62, 65, 69, 74, 58, 62, 65, 70, 60, 64, 67, 72, 57, 60, 64, 69],
    strings: [62, 0, 0, 0, 58, 0, 0, 0, 60, 0, 0, 0, 57, 0, 0, 0],
    brass: [50, 0, 0, 0, 0, 0, 0, 0, 48, 0, 0, 0, 45, 0, 50, 0],
    piano: [62, 69, 65, 69, 58, 65, 62, 65, 60, 67, 64, 67, 57, 64, 60, 64],
    guitar: [62, 0, 69, 0, 58, 0, 65, 0, 60, 0, 67, 0, 57, 0, 64, 0],
    choir: [62, 0, 0, 0, 0, 0, 0, 0, 60, 0, 0, 0, 0, 0, 0, 0],
    fx: { cutoffHz: 7800, reverbMix: 0.34, delayMix: 0.2, punch: 0.4 },
    mastering: { ...DEFAULT_MASTERING, eqLowDb: 1.8, eqHighDb: 2.0 },
    mix: { ...DEFAULT_MIX },
    arrangement: buildFullArrangementSections(110, '10min', [
      'kick', 'snare', 'clap', 'hihat', 'openhat', 'perc', 'timpani',
      'bass', 'chords', 'lead', 'arp', 'strings', 'brass', 'piano', 'guitar', 'choir',
    ]),
    lyrics:
      '[Intro Overture] Soft strings + cathedral choir + grand piano arpeggios\n[Main Hook Drop] Full brass horns, timpani impacts, and sub 808 foundation',
  },
  {
    title: 'Midnight 808 Serato Trap',
    bpm: 140,
    musicalKey: 'F minor',
    style: 'Trap / Hip-Hop (Serato 808 Style)',
    drumKit: '808 Trap',
    steps: 16,
    swing: 12,
    durationMode: '10min',
    drums: {
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      clap: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
      hihat: [1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1],
      openhat: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0],
      perc: [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0],
      timpani: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    },
    bass: [41, 0, 0, 41, 0, 0, 44, 0, 41, 0, 0, 0, 48, 0, 46, 0],
    chords: [
      { step: 0, notes: [65, 68, 72], durationSteps: 4, label: 'Fm' },
      { step: 4, notes: [61, 65, 68], durationSteps: 4, label: 'Db' },
      { step: 8, notes: [68, 72, 75], durationSteps: 4, label: 'Ab' },
      { step: 12, notes: [63, 67, 70], durationSteps: 4, label: 'Eb' },
    ],
    lead: [77, 0, 75, 0, 72, 0, 75, 77, 80, 0, 79, 0, 75, 0, 72, 0],
    arp: [65, 72, 68, 72, 61, 68, 65, 68, 68, 75, 72, 75, 63, 70, 67, 70],
    strings: [65, 0, 0, 0, 61, 0, 0, 0, 68, 0, 0, 0, 63, 0, 0, 0],
    brass: [53, 0, 0, 0, 0, 0, 0, 0, 56, 0, 0, 0, 0, 0, 55, 0],
    piano: [65, 0, 72, 0, 61, 0, 68, 0, 68, 0, 75, 0, 63, 0, 70, 0],
    guitar: zero16(),
    choir: [65, 0, 0, 0, 0, 0, 0, 0, 68, 0, 0, 0, 0, 0, 0, 0],
    fx: { cutoffHz: 5400, reverbMix: 0.25, delayMix: 0.18, punch: 0.44 },
    mastering: { ...DEFAULT_MASTERING, eqLowDb: 2.5, drive: 0.22 },
    mix: { ...DEFAULT_MIX, strings: 0.52, brass: 0.55 },
    arrangement: buildFullArrangementSections(140, '10min', [
      'kick', 'snare', 'clap', 'hihat', 'openhat', 'perc', 'timpani',
      'bass', 'chords', 'lead', 'arp', 'strings', 'brass', 'piano', 'choir',
    ]),
    lyrics: '[Hook] City lights burning late, 808 heavy in the trunk...',
  },
  {
    title: 'Warehouse Techno & 909 DJ Mix',
    bpm: 132,
    musicalKey: 'A minor',
    style: 'Techno / Acid 909 Rave',
    drumKit: '909 Club',
    steps: 16,
    swing: 4,
    durationMode: 'infinite',
    drums: {
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      snare: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      clap: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hihat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
      openhat: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1],
      perc: [0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 1],
      timpani: zero16(),
    },
    bass: [45, 0, 45, 45, 0, 45, 48, 0, 45, 0, 45, 45, 0, 52, 50, 0],
    chords: [
      { step: 0, notes: [57, 60, 64, 67], durationSteps: 4, label: 'Am7' },
      { step: 4, notes: [53, 57, 60, 64], durationSteps: 4, label: 'Fmaj7' },
      { step: 8, notes: [60, 64, 67, 71], durationSteps: 4, label: 'Cmaj7' },
      { step: 12, notes: [55, 59, 62, 67], durationSteps: 4, label: 'G6' },
    ],
    lead: [69, 0, 72, 0, 76, 0, 72, 0, 79, 0, 76, 0, 74, 0, 72, 0],
    arp: [57, 64, 69, 72, 53, 60, 65, 69, 60, 67, 72, 76, 55, 62, 67, 71],
    strings: [57, 0, 0, 0, 0, 0, 0, 0, 60, 0, 0, 0, 55, 0, 0, 0],
    brass: zero16(),
    piano: [69, 0, 64, 0, 69, 0, 64, 0, 72, 0, 67, 0, 71, 0, 67, 0],
    guitar: zero16(),
    choir: [57, 0, 0, 0, 0, 0, 0, 0, 60, 0, 0, 0, 0, 0, 0, 0],
    fx: { cutoffHz: 9200, reverbMix: 0.28, delayMix: 0.26, punch: 0.45 },
    mastering: { ...DEFAULT_MASTERING, eqLowDb: 2.2, eqHighDb: 2.0, drive: 0.25 },
    mix: { ...DEFAULT_MIX, piano: 0.45, strings: 0.48 },
    arrangement: buildFullArrangementSections(132, 'infinite', [
      'kick', 'clap', 'hihat', 'openhat', 'perc', 'bass', 'chords', 'lead', 'arp', 'strings', 'choir',
    ]),
    lyrics: '[DJ Cue] Continuous 909 club engine — blend Deck B & sweep filter across drops.',
  },
  {
    title: 'Desi Dhol & Bollywood Orchestra Pop',
    bpm: 108,
    musicalKey: 'D minor',
    style: 'Punjabi / Bollywood & Dhol Pop',
    drumKit: 'Desi & Afro',
    steps: 16,
    swing: 10,
    durationMode: '10min',
    drums: {
      kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      clap: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0],
      hihat: [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1],
      openhat: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1],
      perc: [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1],
      timpani: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    },
    bass: [38, 0, 0, 38, 0, 0, 41, 0, 38, 0, 0, 43, 0, 41, 40, 0],
    chords: [
      { step: 0, notes: [62, 65, 69], durationSteps: 4, label: 'Dm' },
      { step: 4, notes: [60, 64, 67], durationSteps: 4, label: 'C' },
      { step: 8, notes: [58, 62, 65], durationSteps: 4, label: 'Bb' },
      { step: 12, notes: [57, 61, 64], durationSteps: 4, label: 'A' },
    ],
    lead: [74, 76, 77, 0, 74, 0, 72, 0, 70, 72, 74, 0, 69, 0, 72, 0],
    arp: [62, 69, 65, 69, 60, 67, 64, 67, 58, 65, 62, 65, 57, 64, 61, 64],
    strings: [62, 0, 0, 0, 60, 0, 0, 0, 58, 0, 0, 0, 57, 0, 0, 0],
    brass: [50, 0, 0, 0, 0, 0, 0, 0, 58, 0, 0, 0, 57, 0, 0, 0],
    piano: [62, 0, 69, 0, 60, 0, 67, 0, 58, 0, 65, 0, 57, 0, 64, 0],
    guitar: [62, 65, 69, 0, 60, 64, 67, 0, 58, 62, 65, 0, 57, 61, 64, 0],
    choir: [62, 0, 0, 0, 0, 0, 0, 0, 58, 0, 0, 0, 0, 0, 0, 0],
    fx: { cutoffHz: 8600, reverbMix: 0.28, delayMix: 0.2, punch: 0.42 },
    mastering: { ...DEFAULT_MASTERING, eqLowDb: 2.0, eqHighDb: 1.8 },
    mix: { ...DEFAULT_MIX, perc: 0.86 },
    arrangement: buildFullArrangementSections(108, '10min', [
      'kick', 'snare', 'clap', 'hihat', 'openhat', 'perc', 'timpani',
      'bass', 'chords', 'lead', 'arp', 'strings', 'brass', 'piano', 'guitar', 'choir',
    ]),
    lyrics: '[Chorus] Raat bhar baje dhol, orchestral strings soaring high...',
  },
  {
    title: 'Velvet Rain Piano & Jazz Lo-Fi',
    bpm: 84,
    musicalKey: 'C minor',
    style: 'Lo-Fi Chill & Jazz Neo-Soul',
    drumKit: 'Lo-Fi Crispy',
    steps: 16,
    swing: 22,
    durationMode: '10min',
    drums: {
      kick: [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      clap: zero16(),
      hihat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1],
      openhat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0],
      perc: [0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0],
      timpani: zero16(),
    },
    bass: [36, 0, 0, 0, 41, 0, 0, 0, 43, 0, 0, 0, 39, 0, 43, 0],
    chords: [
      { step: 0, notes: [60, 63, 67, 70], durationSteps: 4, label: 'Cm7' },
      { step: 4, notes: [56, 60, 63, 67], durationSteps: 4, label: 'Abmaj7' },
      { step: 8, notes: [58, 62, 65, 70], durationSteps: 4, label: 'Bb6' },
      { step: 12, notes: [55, 58, 62, 65], durationSteps: 4, label: 'Gm7' },
    ],
    lead: [72, 0, 75, 0, 74, 0, 72, 0, 70, 0, 67, 0, 68, 0, 67, 0],
    arp: zero16(),
    strings: [60, 0, 0, 0, 56, 0, 0, 0, 58, 0, 0, 0, 55, 0, 0, 0],
    brass: zero16(),
    piano: [60, 67, 70, 74, 56, 63, 67, 72, 58, 65, 70, 74, 55, 62, 67, 70],
    guitar: [60, 0, 67, 0, 56, 0, 63, 0, 58, 0, 65, 0, 55, 0, 62, 0],
    choir: [60, 0, 0, 0, 0, 0, 0, 0, 58, 0, 0, 0, 0, 0, 0, 0],
    fx: { cutoffHz: 3400, reverbMix: 0.36, delayMix: 0.24, punch: 0.22 },
    mastering: { ...DEFAULT_MASTERING, eqLowDb: 1.5, eqHighDb: -0.5, drive: 0.14 },
    mix: { ...DEFAULT_MIX, piano: 0.88, guitar: 0.78, strings: 0.58 },
    arrangement: buildFullArrangementSections(84, '10min', [
      'kick', 'snare', 'hihat', 'openhat', 'perc', 'bass', 'chords', 'lead', 'strings', 'piano', 'guitar', 'choir',
    ]),
    lyrics: '[Chill Session] Warm dusty vinyl jazz piano, acoustic guitar plucks & slow strings.',
  },
  {
    title: 'Liquid Drum & Bass Jungle (174 BPM)',
    bpm: 174,
    musicalKey: 'E minor',
    style: 'Drum & Bass / Liquid Jungle (174 BPM)',
    drumKit: '909 Club',
    steps: 16,
    swing: 4,
    durationMode: '5min',
    drums: {
      kick: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      clap: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hihat: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      openhat: [0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1],
      perc: [0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0],
      timpani: zero16(),
    },
    bass: [40, 0, 0, 0, 40, 0, 43, 0, 47, 0, 0, 0, 45, 0, 43, 0],
    chords: [
      { step: 0, notes: [64, 67, 71, 74], durationSteps: 4, label: 'Em7' },
      { step: 4, notes: [60, 64, 67, 71], durationSteps: 4, label: 'Cmaj7' },
      { step: 8, notes: [62, 66, 69, 72], durationSteps: 4, label: 'D7' },
      { step: 12, notes: [59, 62, 66, 69], durationSteps: 4, label: 'Bm7' },
    ],
    lead: [76, 0, 79, 0, 74, 0, 71, 0, 72, 0, 74, 0, 71, 0, 67, 0],
    arp: [64, 67, 71, 76, 60, 64, 67, 72, 62, 66, 69, 74, 59, 62, 66, 71],
    strings: [64, 0, 0, 0, 60, 0, 0, 0, 62, 0, 0, 0, 59, 0, 0, 0],
    brass: zero16(),
    piano: [64, 71, 67, 71, 60, 67, 64, 67, 62, 69, 66, 69, 59, 66, 62, 66],
    guitar: zero16(),
    choir: [64, 0, 0, 0, 0, 0, 0, 0, 62, 0, 0, 0, 0, 0, 0, 0],
    fx: { cutoffHz: 9600, reverbMix: 0.3, delayMix: 0.25, punch: 0.42 },
    mastering: { ...DEFAULT_MASTERING, eqLowDb: 2.0, eqHighDb: 2.2 },
    mix: { ...DEFAULT_MIX },
    arrangement: buildFullArrangementSections(174, '5min', [
      'kick', 'snare', 'clap', 'hihat', 'openhat', 'perc', 'bass', 'chords', 'lead', 'arp', 'strings', 'piano', 'choir',
    ]),
    lyrics: '[Liquid DnB] Rolling breakbeats, uplifting liquid piano & atmospheric strings.',
  },
];

export interface FusionGenreOption {
  id: string;
  label: string;
  promptHint: string;
  suggestedBpm: number;
}

export const BEAT_FUSION_GENRE_CHIPS: FusionGenreOption[] = [
  { id: 'trap', label: 'Trap / 808', promptHint: 'Trap 808 heavy sub & rolling hi-hats', suggestedBpm: 138 },
  { id: 'drill', label: 'UK / NY Drill', promptHint: 'UK Drill sliding 808s & syncopated snare bounce', suggestedBpm: 142 },
  { id: 'desi', label: 'Desi / Punjabi Dhol', promptHint: 'Punjabi Dhol & tabla Bollywood club percussion', suggestedBpm: 102 },
  { id: 'afro', label: 'Afrobeats / Amapiano', promptHint: 'Afrobeats log-drum & Amapiano shaker groove', suggestedBpm: 110 },
  { id: 'orchestral', label: 'Orchestral / Cinematic', promptHint: 'Epic orchestral strings, brass horns, timpani & choir', suggestedBpm: 112 },
  { id: 'edm', label: 'EDM / Festival House', promptHint: 'EDM 4-on-floor festival kick & supersaw drops', suggestedBpm: 128 },
  { id: 'techno', label: 'Techno / Acid 909', promptHint: 'Warehouse 909 techno & acid sub bass', suggestedBpm: 132 },
  { id: 'lofi', label: 'Lo-Fi / Jazz Chill', promptHint: 'Warm dusty lo-fi boom-bap & jazz piano chords', suggestedBpm: 84 },
  { id: 'boombap', label: 'Boom Bap Hip-Hop', promptHint: 'Classic 90s boom-bap crispy snare & soulful chops', suggestedBpm: 92 },
  { id: 'phonk', label: 'Phonk / Memphis Drift', promptHint: 'Hard drift phonk cowbell & distorted 808 bass', suggestedBpm: 126 },
  { id: 'dnb', label: 'Liquid DnB / Jungle', promptHint: '174 BPM liquid drum and bass breakbeat', suggestedBpm: 174 },
  { id: 'reggaeton', label: 'Reggaeton / Latin', promptHint: 'Reggaeton DemBow rhythm & Latin percussion', suggestedBpm: 96 },
  { id: 'synthwave', label: 'Synthwave 80s', promptHint: '1984 retro analog synthwave arps & punchy snare', suggestedBpm: 116 },
  { id: 'acoustic', label: 'Acoustic / Pop Rock', promptHint: 'Acoustic guitar strums, live studio drums & piano', suggestedBpm: 104 },
  { id: 'rnb', label: 'R&B / Neo-Soul', promptHint: 'Silky R&B slow jam 7th chords & deep pocket', suggestedBpm: 78 },
  { id: 'classical', label: 'Classical / Ambient', promptHint: 'Grand piano concert suite & emotional violin', suggestedBpm: 88 },
];

export const BEAT_INSTRUMENT_FOCUS_TAGS: string[] = [
  'Heavy 808 Bass',
  'Desi Dhol & Perc',
  'Orchestral Strings',
  'Grand Piano',
  'Acoustic Guitar',
  'Brass Horns',
  'Synth Arp',
  'Cathedral Choir',
  'Rolling Hi-Hats',
  'Orch Timpani',
];

function parsePromptKeyOverride(prompt: string): string | null {
  const m = prompt.match(
    /\b([A-G][#b]?)\s*(harmonic\s*minor|major|minor|maj|min|dorian)\b/i
  );
  if (!m) return null;
  const noteRaw = m[1].charAt(0).toUpperCase() + m[1].slice(1);
  const modeRaw = m[2].toLowerCase();
  if (modeRaw.startsWith('maj')) return `${noteRaw} major`;
  if (modeRaw.includes('harm')) return `${noteRaw} minor`;
  if (modeRaw.includes('dor')) return `${noteRaw} dorian`;
  return `${noteRaw} minor`;
}

function mergePatternOr(a: number[], b: number[]): number[] {
  return a.map((v, idx) => (v > 0 || (b[idx] ?? 0) > 0 ? 1 : 0));
}

function buildFreshScalePattern(
  steps: number,
  scale: number[],
  density: number,
  emphasisEvery: number
): number[] {
  const out = new Array<number>(steps).fill(0);
  for (let i = 0; i < steps; i++) {
    const onBeat = i % emphasisEvery === 0;
    if (onBeat || Math.random() < density) {
      out[i] = scale[Math.floor(Math.random() * Math.min(scale.length, 6))];
    }
  }
  return out;
}

function extractQuotedStyleKeyBpm(
  prompt: string,
  options: Record<string, string>,
  fallbackProject: BeatProject
): BeatProject {
  const combinedText = `${prompt} ${options.style || ''}`.toLowerCase();
  const bpmMatch = combinedText.match(/\b(6\d|7\d|8\d|9\d|1\d{2}|20\d)\s*bpm\b/i);

  let durationMode: DurationPresetMode = fallbackProject.durationMode;
  if (/infinite|endless|non-?stop|forever/i.test(combinedText) || /infinite/i.test(options.duration || '')) {
    durationMode = 'infinite';
  } else if (/10\s*min|ten\s*min|epic|suite|symphony/i.test(combinedText) || /10:00/i.test(options.duration || '')) {
    durationMode = '10min';
  } else if (/5\s*min|five\s*min|club/i.test(combinedText) || /05:00/i.test(options.duration || '')) {
    durationMode = '5min';
  } else if (/3\s*min|radio/i.test(combinedText) || /03:30/i.test(options.duration || '')) {
    durationMode = '3min';
  }

  // Detect ALL matched genres simultaneously so Fusion Beats genuinely layer multiple styles
  const matchedTags: string[] = [];
  if (/trap|808/i.test(combinedText)) matchedTags.push('trap');
  if (/drill|uk\s*drill|ny\s*drill|slide/i.test(combinedText)) matchedTags.push('drill');
  if (/punjabi|bollywood|dhol|bhangra|desi|tabla|sitar|sufi|hindi|bhojpuri/i.test(combinedText)) matchedTags.push('desi');
  if (/afro|amapiano|log[\s-]*drum/i.test(combinedText)) matchedTags.push('afro');
  if (/orchestr|symphon|cinematic|classical|epic|violin|cello/i.test(combinedText)) matchedTags.push('orchestral');
  if (/edm|house|festival|club|dj|progressive/i.test(combinedText)) matchedTags.push('edm');
  if (/techno|rave|acid|909/i.test(combinedText)) matchedTags.push('techno');
  if (/lo-?fi|chill|study|relax|vinyl|neo-?soul|jazz|r&b|rnb/i.test(combinedText)) matchedTags.push('lofi');
  if (/boom\s*bap|old\s*school|90s|hip-?hop|rap/i.test(combinedText)) matchedTags.push('boombap');
  if (/phonk|memphis|cowbell|drift/i.test(combinedText)) matchedTags.push('phonk');
  if (/dnb|drum\s*&\s*bass|jungle|174/i.test(combinedText)) matchedTags.push('dnb');
  if (/reggaeton|latin|dembow/i.test(combinedText)) matchedTags.push('reggaeton');
  if (/synthwave|retrowave|1984|80s/i.test(combinedText)) matchedTags.push('synthwave');
  if (/acoustic|guitar|rock|folk|pop|ballad|unplugged/i.test(combinedText)) matchedTags.push('acoustic');

  const isFusion = matchedTags.length > 1 || /\b(fusion|hybrid|blend|mix|mashup|crossover|\bx\b|\+)\b/i.test(combinedText);

  let primaryPreset = PRESET_PROJECTS[1];
  if (matchedTags.includes('techno') || matchedTags.includes('edm')) primaryPreset = PRESET_PROJECTS[2];
  else if (matchedTags.includes('desi')) primaryPreset = PRESET_PROJECTS[3];
  else if (matchedTags.includes('lofi')) primaryPreset = PRESET_PROJECTS[4];
  else if (matchedTags.includes('dnb')) primaryPreset = PRESET_PROJECTS[5];
  else if (matchedTags.includes('orchestral')) primaryPreset = PRESET_PROJECTS[0];

  const defaultMatchedBpm =
    matchedTags.includes('dnb')
      ? 174
      : matchedTags.includes('drill')
        ? 142
        : matchedTags.includes('trap')
          ? 136
          : matchedTags.includes('techno')
            ? 132
            : matchedTags.includes('edm')
              ? 128
              : matchedTags.includes('phonk')
                ? 124
                : matchedTags.includes('synthwave')
                  ? 116
                  : matchedTags.includes('afro')
                    ? 110
                    : matchedTags.includes('desi')
                      ? 104
                      : matchedTags.includes('lofi')
                        ? 84
                        : Number(options.bpm) || primaryPreset.bpm;

  const parsedBpm = bpmMatch
    ? Math.min(200, Math.max(60, Number(bpmMatch[1])))
    : Number(options.bpm) || defaultMatchedBpm;

  const promptKey = parsePromptKeyOverride(prompt);
  const keyChoice = promptKey || options.key || primaryPreset.musicalKey;
  const semiShift = keyRootSemitone(keyChoice) - keyRootSemitone(primaryPreset.musicalKey);
  const shiftNote = (n: number) => (n > 0 ? n + semiShift : 0);

  // Build layered fusion drum grooves so multi-genre prompts sound genuinely fused & original
  const kick = [...primaryPreset.drums.kick];
  const snare = [...primaryPreset.drums.snare];
  const clap = [...primaryPreset.drums.clap];
  const hihat = [...primaryPreset.drums.hihat];
  const openhat = [...primaryPreset.drums.openhat];
  const perc = [...primaryPreset.drums.perc];
  const timpani = [...primaryPreset.drums.timpani];

  if (matchedTags.includes('edm') || matchedTags.includes('techno')) {
    const fourFloor = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    for (let i = 0; i < 16; i++) {
      if (fourFloor[i]) kick[i] = 1;
      if (i % 4 === 2) openhat[i] = 1;
    }
  }
  if (matchedTags.includes('trap') || matchedTags.includes('drill') || matchedTags.includes('phonk')) {
    for (let i = 0; i < 16; i++) {
      hihat[i] = 1;
      if (matchedTags.includes('drill') && (i === 4 || i === 10 || i === 15)) snare[i] = 1;
    }
  }
  if (matchedTags.includes('desi')) {
    const dholBounce = [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0];
    for (let i = 0; i < 16; i++) {
      if (dholBounce[i]) perc[i] = 1;
    }
  }
  if (matchedTags.includes('afro') || matchedTags.includes('reggaeton')) {
    const afroLog = [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0];
    for (let i = 0; i < 16; i++) {
      if (afroLog[i]) perc[i] = 1;
      if (i === 3 || i === 6 || i === 11 || i === 14) clap[i] = 1;
    }
  }
  if (matchedTags.includes('orchestral')) {
    const timpSteps = [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0];
    for (let i = 0; i < 16; i++) {
      if (timpSteps[i]) timpani[i] = 1;
    }
  }

  // Inject subtle unique groove variation so every prompt run creates an unlimited original beat
  const ghostStep = [2, 7, 11, 14, 15][Math.floor(Math.random() * 5)];
  if (Math.random() < 0.75) clap[ghostStep] = 1;
  if (Math.random() < 0.65) perc[Math.floor(Math.random() * 16)] = 1;

  const bassScale = buildScaleMidiNotes(keyChoice, 36);
  const midScale = buildScaleMidiNotes(keyChoice, 48);
  const leadScale = buildScaleMidiNotes(keyChoice, 60);

  const wantsOrchestra =
    matchedTags.includes('orchestral') || /orchestr|strings|brass|choir|piano|timpani|violin|cello|cinematic/i.test(combinedText);
  const wantsGuitar =
    matchedTags.includes('acoustic') || matchedTags.includes('afro') || /guitar|acoustic|rock|pop|ballad|afro/i.test(combinedText);
  const wantsArp =
    matchedTags.includes('synthwave') || matchedTags.includes('edm') || matchedTags.includes('techno') || matchedTags.includes('trap') || /arp|synth/i.test(combinedText);

  const primaryTracks: StudioTrackId[] = [
    'kick',
    'snare',
    'clap',
    'hihat',
    'openhat',
    'perc',
    'bass',
    'chords',
    'lead',
    'piano',
    ...(wantsArp ? (['arp'] as StudioTrackId[]) : []),
    ...(wantsOrchestra ? (['timpani', 'strings', 'brass', 'choir'] as StudioTrackId[]) : (['strings'] as StudioTrackId[])),
    ...(wantsGuitar ? (['guitar'] as StudioTrackId[]) : []),
  ];

  const uniqueTracks = Array.from(new Set(primaryTracks));
  const drumKit: DrumKitModel = matchedTags.includes('desi') || matchedTags.includes('afro')
    ? 'Desi & Afro'
    : matchedTags.includes('techno') || matchedTags.includes('edm') || matchedTags.includes('dnb')
      ? '909 Club'
      : matchedTags.includes('lofi') || matchedTags.includes('boombap')
        ? 'Lo-Fi Crispy'
        : matchedTags.includes('acoustic')
          ? 'Acoustic Studio'
          : '808 Trap';

  const styleLabel = isFusion && matchedTags.length > 1
    ? `${matchedTags.slice(0, 3).map((t) => t.toUpperCase()).join(' x ')} Original Fusion`
    : options.style || primaryPreset.style;

  const cleanTitle =
    prompt.trim().length > 5
      ? prompt
          .trim()
          .replace(/^(create|produce|compose|make|generate|build)\s+(a|an|me)?\s*/i, '')
          .slice(0, 48)
      : styleLabel;

  const mix = { ...primaryPreset.mix };
  if (/808|sub|bass|phonk|drill/i.test(combinedText)) mix.bass = 0.94;
  if (/dhol|tabla|perc/i.test(combinedText)) mix.perc = 0.88;
  if (/string|violin|cello/i.test(combinedText)) mix.strings = 0.86;
  if (/brass|horn|trumpet/i.test(combinedText)) mix.brass = 0.84;
  if (/piano|keys/i.test(combinedText)) mix.piano = 0.86;
  if (/guitar|acoustic/i.test(combinedText)) mix.guitar = 0.86;
  if (/choir/i.test(combinedText)) mix.choir = 0.78;

  const freshBass = isFusion
    ? buildFreshScalePattern(16, bassScale, 0.34, 4)
    : primaryPreset.bass.map(shiftNote);
  const freshLead = isFusion
    ? buildFreshScalePattern(16, leadScale, 0.42, 4)
    : primaryPreset.lead.map(shiftNote);
  const freshGuitar = wantsGuitar
    ? buildFreshScalePattern(16, midScale.map((n) => n + 12), 0.48, 2)
    : primaryPreset.guitar.map(shiftNote);
  const freshArp = wantsArp
    ? buildFreshScalePattern(16, leadScale, 0.75, 2)
    : primaryPreset.arp.map(shiftNote);

  return {
    ...primaryPreset,
    title: cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1),
    bpm: parsedBpm,
    musicalKey: keyChoice,
    style: styleLabel,
    drumKit,
    drums: {
      kick: mergePatternOr(kick, [1, ...new Array(15).fill(0)]),
      snare,
      clap,
      hihat,
      openhat,
      perc,
      timpani,
    },
    bass: freshBass,
    lead: freshLead,
    arp: freshArp,
    strings: primaryPreset.strings.map(shiftNote),
    brass: wantsOrchestra ? primaryPreset.brass.map(shiftNote) : zero16(),
    piano: primaryPreset.piano.map(shiftNote),
    guitar: freshGuitar,
    choir: wantsOrchestra ? primaryPreset.choir.map(shiftNote) : zero16(),
    chords: primaryPreset.chords.map((c) => ({
      ...c,
      notes: c.notes.map(shiftNote),
    })),
    mix,
    durationMode,
    arrangement: buildFullArrangementSections(parsedBpm, durationMode, uniqueTracks),
  };
}

export function buildProceduralBeatFromPrompt(
  prompt: string,
  options: Record<string, string>,
  fallbackProject: BeatProject
): BeatProject {
  return extractQuotedStyleKeyBpm(prompt, options, fallbackProject);
}

export function parseBeatFromAiText(
  rawText: string,
  fallbackProject: BeatProject
): { beat: BeatProject | null; notes: string } {
  const fenceMatch =
    rawText.match(/```(?:m2m-beat|json)?\s*([\s\S]*?)```/i) ||
    rawText.match(/(\{[\s\S]*"drums"[\s\S]*"bpm"[\s\S]*\})/i);

  if (!fenceMatch) {
    return { beat: null, notes: rawText.trim() };
  }

  let parsedJson: Record<string, unknown> | null = null;
  try {
    parsedJson = JSON.parse(fenceMatch[1].trim()) as Record<string, unknown>;
  } catch {
    return { beat: null, notes: rawText.trim() };
  }

  const steps: 16 | 32 = Number(parsedJson.steps) === 32 ? 32 : 16;
  const rawDrums = (parsedJson.drums || {}) as Record<string, unknown>;
  const bpm = Math.min(200, Math.max(60, Number(parsedJson.bpm) || fallbackProject.bpm));
  const targetMinutes = Number(parsedJson.targetMinutes);
  const durationMode: DurationPresetMode =
    targetMinutes >= 9
      ? '10min'
      : targetMinutes >= 5
        ? '5min'
        : targetMinutes >= 2
          ? '3min'
          : fallbackProject.durationMode;

  const chordsRaw = Array.isArray(parsedJson.chords) ? parsedJson.chords : fallbackProject.chords;
  const chords: ChordStepEvent[] = chordsRaw
    .map((item) => {
      const obj = (item || {}) as Record<string, unknown>;
      const notes = Array.isArray(obj.notes)
        ? obj.notes.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 24 && n <= 108)
        : [];
      return {
        step: Math.max(0, Math.min(steps - 1, Math.round(Number(obj.step) || 0))),
        notes,
        durationSteps: Math.max(1, Math.min(16, Math.round(Number(obj.durationSteps) || 4))),
        label: typeof obj.label === 'string' ? obj.label : undefined,
      };
    })
    .filter((c) => c.notes.length > 0);

  const fxRaw = (parsedJson.fx || {}) as Record<string, unknown>;
  const masterRaw = (parsedJson.mastering || {}) as Record<string, unknown>;
  const mixRaw = (parsedJson.mix || {}) as Record<string, unknown>;
  const nextMix: Record<MixTrackId, number> = { ...fallbackProject.mix };
  (Object.keys(nextMix) as MixTrackId[]).forEach((k) => {
    const val = Number(mixRaw[k]);
    if (Number.isFinite(val)) {
      nextMix[k] = Math.min(1, Math.max(0, val));
    }
  });

  const validDrumKit = DRUM_KIT_MODELS.includes(parsedJson.drumKit as DrumKitModel)
    ? (parsedJson.drumKit as DrumKitModel)
    : fallbackProject.drumKit;

  const parsedArrangementRaw = Array.isArray(parsedJson.arrangement)
    ? parsedJson.arrangement
    : null;

  let arrangement: ArrangementSection[];
  if (parsedArrangementRaw && parsedArrangementRaw.length > 0) {
    const validIds = new Set(ALL_STUDIO_TRACKS.map((t) => t.id));
    arrangement = parsedArrangementRaw.map((item, idx) => {
      const rec = (item || {}) as Record<string, unknown>;
      const activeRaw = Array.isArray(rec.activeTracks) ? rec.activeTracks : [];
      const activeTracks = activeRaw.filter(
        (id): id is StudioTrackId => typeof id === 'string' && validIds.has(id as StudioTrackId)
      );
      return {
        id: `ai_sec_${idx + 1}`,
        name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : `Section ${idx + 1}`,
        bars: Math.max(2, Math.min(32, Math.round(Number(rec.bars) || 8))),
        intensity: Math.min(1, Math.max(0.3, Number(rec.intensity) || 0.85)),
        filterOpenPct: Math.min(100, Math.max(30, Number(rec.filterOpenPct) || 95)),
        activeTracks:
          activeTracks.length > 0 ? activeTracks : ALL_STUDIO_TRACKS.map((t) => t.id),
      };
    });
    // Expand up to target minutes if user chose 5min or 10min suite
    if (durationMode === '5min' || durationMode === '10min') {
      const targetSec = durationMode === '10min' ? 605 : 310;
      const barSec = secondsPerBar(bpm);
      const baseLen = arrangement.length;
      let totalSec = computeTotalArrangementSeconds(arrangement, bpm);
      let pass = 1;
      while (totalSec < targetSec && arrangement.length < 48) {
        for (let j = 0; j < baseLen && totalSec < targetSec; j++) {
          const src = arrangement[j];
          arrangement.push({
            ...src,
            id: `ai_sec_${arrangement.length + 1}`,
            name: `${src.name} (Cycle ${pass + 1})`,
          });
          totalSec += src.bars * barSec;
        }
        pass++;
      }
    }
  } else {
    arrangement = buildFullArrangementSections(
      bpm,
      durationMode,
      ALL_STUDIO_TRACKS.map((t) => t.id)
    );
  }

  const beat: BeatProject = {
    title:
      typeof parsedJson.title === 'string' && parsedJson.title.trim()
        ? parsedJson.title.trim()
        : fallbackProject.title,
    bpm,
    musicalKey:
      typeof parsedJson.musicalKey === 'string' && parsedJson.musicalKey.trim()
        ? parsedJson.musicalKey.trim()
        : fallbackProject.musicalKey,
    style:
      typeof parsedJson.style === 'string' && parsedJson.style.trim()
        ? parsedJson.style.trim()
        : fallbackProject.style,
    drumKit: validDrumKit,
    steps,
    swing: Math.min(45, Math.max(0, Number(parsedJson.swing) || fallbackProject.swing)),
    durationMode,
    drums: {
      kick: fitPatternLength(rawDrums.kick, steps, fallbackProject.drums.kick).map((v) => (v > 0 ? 1 : 0)),
      snare: fitPatternLength(rawDrums.snare, steps, fallbackProject.drums.snare).map((v) => (v > 0 ? 1 : 0)),
      clap: fitPatternLength(rawDrums.clap, steps, fallbackProject.drums.clap).map((v) => (v > 0 ? 1 : 0)),
      hihat: fitPatternLength(rawDrums.hihat, steps, fallbackProject.drums.hihat).map((v) => (v > 0 ? 1 : 0)),
      openhat: fitPatternLength(rawDrums.openhat, steps, fallbackProject.drums.openhat).map((v) => (v > 0 ? 1 : 0)),
      perc: fitPatternLength(rawDrums.perc, steps, fallbackProject.drums.perc).map((v) => (v > 0 ? 1 : 0)),
      timpani: fitPatternLength(rawDrums.timpani, steps, fallbackProject.drums.timpani).map((v) => (v > 0 ? 1 : 0)),
    },
    bass: fitPatternLength(parsedJson.bass, steps, fallbackProject.bass),
    chords: chords.length > 0 ? chords : fallbackProject.chords,
    lead: fitPatternLength(parsedJson.lead, steps, fallbackProject.lead),
    arp: fitPatternLength(parsedJson.arp, steps, fallbackProject.arp),
    strings: fitPatternLength(parsedJson.strings, steps, fallbackProject.strings),
    brass: fitPatternLength(parsedJson.brass, steps, fallbackProject.brass),
    piano: fitPatternLength(parsedJson.piano, steps, fallbackProject.piano),
    guitar: fitPatternLength(parsedJson.guitar, steps, fallbackProject.guitar),
    choir: fitPatternLength(parsedJson.choir, steps, fallbackProject.choir),
    fx: {
      cutoffHz: Math.min(14000, Math.max(400, Number(fxRaw.cutoffHz) || fallbackProject.fx.cutoffHz)),
      reverbMix: Math.min(0.8, Math.max(0, Number(fxRaw.reverbMix) ?? fallbackProject.fx.reverbMix)),
      delayMix: Math.min(0.7, Math.max(0, Number(fxRaw.delayMix) ?? fallbackProject.fx.delayMix)),
      punch: Math.min(1, Math.max(0, Number(fxRaw.punch) ?? fallbackProject.fx.punch)),
    },
    mastering: {
      eqLowDb: Math.min(12, Math.max(-12, Number(masterRaw.eqLowDb) ?? fallbackProject.mastering.eqLowDb)),
      eqMidDb: Math.min(12, Math.max(-12, Number(masterRaw.eqMidDb) ?? fallbackProject.mastering.eqMidDb)),
      eqHighDb: Math.min(12, Math.max(-12, Number(masterRaw.eqHighDb) ?? fallbackProject.mastering.eqHighDb)),
      drive: Math.min(1, Math.max(0, Number(masterRaw.drive) ?? fallbackProject.mastering.drive)),
      stereoWidth: Math.min(1, Math.max(0, Number(masterRaw.stereoWidth) ?? fallbackProject.mastering.stereoWidth)),
      compThreshold: Math.min(0, Math.max(-36, Number(masterRaw.compThreshold) ?? fallbackProject.mastering.compThreshold)),
      limiterCeiling: Math.min(-0.1, Math.max(-6, Number(masterRaw.limiterCeiling) ?? fallbackProject.mastering.limiterCeiling)),
      masterGain: fallbackProject.mastering.masterGain,
    },
    mix: nextMix,
    arrangement,
    lyrics:
      typeof parsedJson.lyrics === 'string' && parsedJson.lyrics.trim()
        ? parsedJson.lyrics.trim()
        : fallbackProject.lyrics,
  };

  const cleanedNotes = rawText.replace(fenceMatch[0], '').trim();
  return { beat, notes: cleanedNotes };
}
