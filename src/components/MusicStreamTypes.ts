export interface StyleSuggestion {
  title: string;
  bpm: number;
  musicalKey: string;
  style: string;
}

export interface DdjDeckTrack {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  musicalKey?: string;
  durationLabel?: string;
  artworkUrl?: string;
  coverAccent?: string;
  sourceType: 'synth-loop' | 'audio-url' | 'youtube';
  loopPresetId?: string;
  audioUrl?: string;
  youtubeId?: string;
}
