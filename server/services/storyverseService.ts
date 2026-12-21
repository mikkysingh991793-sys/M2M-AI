import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { GoogleGenAI } from '@google/genai';
import {
  generateOpenAiStructuredJson,
  getOpenAiStatus,
  isOpenAiConfigured,
  isOpenAiInCooldown,
} from './openaiService.ts';
import {
  STORY_ENGINES,
  STORY_GENRES,
  STORY_LANGUAGES,
  calculateTargetWordCount,
  countScriptWords,
  estimateDurationMinutes,
  getLanguageSpec,
  type ContinuityAnalysis,
  type ExtractedCharacter,
  type GeneratedEpisodeScript,
  type QualityControlIssue,
  type QualityControlReport,
  type ScriptBeat,
  type ScriptScene,
  type StoryAudioJobSnapshot,
  type StoryAudioSceneAsset,
  type StoryVersionKey,
  type VoiceCastAssignment,
  type VoiceEmotionStyle,
} from '../../shared/storyverseCatalog.ts';

const TEXT_MODEL = 'gemini-helium';
const FALLBACK_TEXT_MODEL = 'gemini-3.5-flash-lite';
const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const FLAGSHIP_TTS_MODEL = 'gemini-3.8-flash-tts';
const LITE_TTS_MODEL = 'gemini-3.8-flash-lite-tts';

const ALLOWED_VOICES = new Set(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);
const VALID_EMOTIONS = new Set<VoiceEmotionStyle>([
  'neutral',
  'romantic',
  'whisper',
  'crying',
  'laughing',
  'angry',
  'suspense',
  'passionate',
  'tender',
  'cold',
  'fearful',
  'triumphant',
]);

// Approximate blended cost estimates for admin monitoring (USD; actual billing depends on provider tier)
const COST_EST_PER_1K_INPUT_CHARS_USD = 0.0001;
const COST_EST_PER_1K_OUTPUT_CHARS_USD = 0.0004;
const COST_EST_PER_1K_TTS_CHARS_USD = 0.004;
const COST_EST_PER_AUDIO_MIN_STT_USD = 0.006;

let cachedAi: GoogleGenAI | null = null;
let cachedAiKey = '';
let cachedAudioAi: GoogleGenAI | null = null;
let cachedAudioAiKey = '';

function getGeminiKey(): string {
  const key = process.env.GEMINI_API_KEY || '';
  if (!key || key === 'MY_GEMINI_API_KEY') {
    const err = new Error('GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return key;
}

function getAi(): GoogleGenAI {
  const key = getGeminiKey();
  if (!cachedAi || cachedAiKey !== key) {
    cachedAiKey = key;
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

function getAudioAi(): GoogleGenAI {
  const key = getGeminiKey();
  if (!cachedAudioAi || cachedAudioAiKey !== key) {
    cachedAudioAiKey = key;
    // Transcription and TTS models require v1beta (@google/genai >= 3.0 defaults to v1).
    cachedAudioAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAudioAi;
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function isApiConfigured(envName: string): boolean {
  const val = process.env[envName] || '';
  return val.trim().length > 4 && !val.startsWith('MY_');
}

// ---------------------------------------------------------------------------
// In-Memory Asset Cache, Job Queue & Server Telemetry (bounded & TTL-pruned)
// ---------------------------------------------------------------------------

interface StoredAudioAsset {
  id: string;
  userId: string;
  jobId: string;
  scriptId: string;
  sceneNumber: number | null; // null = full combined audiobook
  mimeType: string;
  fileName: string;
  buffer: Buffer;
  durationSec: number;
  createdAtMs: number;
}

interface InternalUsageEntry {
  id: string;
  userId: string;
  userEmail: string;
  action: string;
  provider: string;
  model: string;
  charsProcessed: number;
  estimatedCostUsd: number;
  status: 'success' | 'partial' | 'failed';
  createdAt: string;
}

interface InternalAudioJob extends StoryAudioJobSnapshot {
  userEmail: string;
  scriptSnapshot: GeneratedEpisodeScript;
  voiceCast: VoiceCastAssignment[];
  narrationSpeed: number;
  ttsModel: 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts';
}

const audioAssets = new Map<string, StoredAudioAsset>();
const audioJobs = new Map<string, InternalAudioJob>();
const usageHistory: InternalUsageEntry[] = [];
const MAX_TOTAL_ASSET_BYTES = 260 * 1024 * 1024; // 260 MB RAM guard
const ASSET_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

function pruneExpiredAssets() {
  const now = Date.now();
  let totalBytes = 0;
  const entries = Array.from(audioAssets.values()).sort((a, b) => a.createdAtMs - b.createdAtMs);
  for (const item of entries) {
    if (now - item.createdAtMs > ASSET_TTL_MS) {
      audioAssets.delete(item.id);
    } else {
      totalBytes += item.buffer.length;
    }
  }
  if (totalBytes > MAX_TOTAL_ASSET_BYTES) {
    for (const item of entries) {
      if (!audioAssets.has(item.id)) continue;
      audioAssets.delete(item.id);
      totalBytes -= item.buffer.length;
      if (totalBytes <= MAX_TOTAL_ASSET_BYTES * 0.75) break;
    }
  }
}

function storeAudioAsset(asset: Omit<StoredAudioAsset, 'createdAtMs'>) {
  pruneExpiredAssets();
  audioAssets.set(asset.id, { ...asset, createdAtMs: Date.now() });
}

function recordUsage(entry: Omit<InternalUsageEntry, 'id' | 'createdAt'>) {
  usageHistory.unshift({
    ...entry,
    id: makeId('svu'),
    createdAt: new Date().toISOString(),
  });
  if (usageHistory.length > 500) {
    usageHistory.length = 500;
  }
}

export function getStoryverseCapabilities() {
  const geminiReady = isApiConfigured('GEMINI_API_KEY');
  return {
    providers: [
      {
        id: 'gemini_llm',
        name: 'Google Gemini (Stories, Scripts, Continuity, Translation, QC)',
        category: 'llm',
        model: TEXT_MODEL,
        configured: geminiReady,
        status: geminiReady ? 'active' : 'missing_key',
        note: geminiReady
          ? 'Server-side Interactions API active with fallback to gemini-3.5-flash-lite.'
          : 'Configure GEMINI_API_KEY in Settings > Secrets.',
      },
      {
        id: 'gemini_transcribe',
        name: 'Gemini 3.5 Transcribe (MP3/WAV/M4A Upload STT)',
        category: 'stt',
        model: TRANSCRIBE_MODEL,
        configured: geminiReady,
        status: geminiReady ? 'active' : 'missing_key',
        note: geminiReady
          ? 'Active on v1beta Interactions API for pre-recorded audio transcription.'
          : 'Configure GEMINI_API_KEY in Settings > Secrets.',
      },
      {
        id: 'gemini_tts',
        name: 'Gemini 3.8 Flash & Flash-Lite TTS (Multi-Speaker Audiobook)',
        category: 'tts',
        model: `${FLAGSHIP_TTS_MODEL} / ${LITE_TTS_MODEL}`,
        configured: geminiReady,
        status: geminiReady ? 'active' : 'missing_key',
        note: geminiReady
          ? 'Real 24kHz WAV narration & multi-speaker emotional screenplay synthesis.'
          : 'Configure GEMINI_API_KEY in Settings > Secrets.',
      },
      {
        id: 'elevenlabs',
        name: 'ElevenLabs Custom Voice Cloning (Optional External Adapter)',
        category: 'tts_external',
        model: 'eleven_multilingual_v2',
        configured: isApiConfigured('ELEVENLABS_API_KEY'),
        status: isApiConfigured('ELEVENLABS_API_KEY') ? 'key_detected_adapter_ready' : 'not_configured',
        note: isApiConfigured('ELEVENLABS_API_KEY')
          ? 'Key detected on server. Custom voice adapter enabled for future expansion.'
          : 'Optional: add ELEVENLABS_API_KEY server secret if you want paid third-party cloned voices.',
      },
      {
        id: 'openai_tts',
        name: 'OpenAI GPT Text & Optional TTS Adapter',
        category: 'tts_external',
        model: getOpenAiStatus().model,
        configured: getOpenAiStatus().configured,
        status: getOpenAiStatus().configured
          ? 'active'
          : getOpenAiStatus().keyPresent
            ? 'invalid_key_format'
            : 'not_configured',
        note: getOpenAiStatus().configured
          ? `Active primary text engine via OPENAI_API_KEY (${getOpenAiStatus().model}) with Gemini fallback.`
          : getOpenAiStatus().keyPresent
            ? 'OPENAI_API_KEY is set but does not match standard sk-... secret key format.'
            : 'Optional: add a valid OPENAI_API_KEY (sk-...) in Settings > Secrets.',
      },
      {
        id: 'procedural_music_sfx',
        name: 'M2M Original Ambient Music & SFX Synthesizer (Web Audio)',
        category: 'audio_processing',
        model: 'local_webaudio_v1',
        configured: true,
        status: 'active',
        note: 'Copyright-free procedural ambient beds & SFX cues mixed directly into exports in the Audio Studio. Users can also upload custom MP3/WAV music beds.',
      },
    ],
    supportedLanguagesCount: STORY_LANGUAGES.length,
    verifiedTtsLanguagesCount: STORY_LANGUAGES.filter((l) => l.ttsSupport === 'verified').length,
    experimentalTtsLanguagesCount: STORY_LANGUAGES.filter((l) => l.ttsSupport === 'experimental').length,
    textOnlyLanguagesCount: STORY_LANGUAGES.filter((l) => l.ttsSupport === 'text_only').length,
    storageNote:
      'Generated WAV files are cached server-side for immediate playback & download (6-hour rolling window, 260 MB guard). Download exports or connect Firebase Storage bucket for permanent long-term archiving.',
  };
}

// ---------------------------------------------------------------------------
// Safe Pure-Node DOCX Extractor (zero shell, strict zip-bomb limit)
// ---------------------------------------------------------------------------

function extractTextFromDocxBuffer(buf: Buffer): string {
  const MAX_DECOMPRESSED_BYTES = 4 * 1024 * 1024; // 4 MB guard
  const chunks: string[] = [];
  let offset = 0;

  while (offset + 30 <= buf.length) {
    const sig = buf.readUInt32LE(offset);
    if (sig !== 0x04034b50) break; // Local file header signature
    const compressionMethod = buf.readUInt16LE(offset + 8);
    const compressedSize = buf.readUInt32LE(offset + 18);
    const fileNameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLen + extraLen;
    if (dataStart + compressedSize > buf.length) break;

    const entryName = buf.subarray(nameStart, nameStart + fileNameLen).toString('utf8');
    const compressedData = buf.subarray(dataStart, dataStart + compressedSize);
    offset = dataStart + compressedSize;

    if (entryName === 'word/document.xml' || /^word\/header\d*\.xml$/.test(entryName)) {
      let xmlBuf: Buffer;
      if (compressionMethod === 0) {
        xmlBuf = compressedData.subarray(0, MAX_DECOMPRESSED_BYTES);
      } else if (compressionMethod === 8) {
        xmlBuf = zlib.inflateRawSync(compressedData, { maxOutputLength: MAX_DECOMPRESSED_BYTES });
      } else {
        continue;
      }
      const xml = xmlBuf.toString('utf8');
      const text = xml
        .replace(/<\/w:p>/g, '\n')
        .replace(/<w:tab\/>/g, ' ')
        .replace(/<w:br\/>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      if (text) chunks.push(text);
    }
  }

  return chunks.join('\n\n').slice(0, 120000);
}

// ---------------------------------------------------------------------------
// JSON Parsing & Model Call Helpers
// ---------------------------------------------------------------------------

function parseJsonLoose<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const firstObj = candidate.indexOf('{');
    const lastObj = candidate.lastIndexOf('}');
    if (firstObj !== -1 && lastObj > firstObj) {
      return JSON.parse(candidate.slice(firstObj, lastObj + 1)) as T;
    }
    throw new Error('AI returned malformed JSON output. Please retry.');
  }
}

async function runStructuredGemini<T>(params: {
  prompt: string;
  systemInstruction: string;
  schema?: Record<string, unknown>;
  inputBlocks?: Array<Record<string, unknown>>;
}): Promise<{ data: T; model: string; inputChars: number; outputChars: number }> {
  if (!params.inputBlocks && isOpenAiConfigured() && !isOpenAiInCooldown()) {
    try {
      const schemaNote = params.schema
        ? `\n\nFollow this JSON schema strictly:\n${JSON.stringify(params.schema)}`
        : '';
      return await generateOpenAiStructuredJson<T>({
        systemInstruction: `${params.systemInstruction}${schemaNote}`,
        prompt: params.prompt,
      });
    } catch {
      // Fall back cleanly to Gemini if OpenAI is unavailable or quota-limited
    }
  }

  const ai = getAi();
  const input = params.inputBlocks
    ? [...params.inputBlocks, { type: 'text', text: params.prompt }]
    : params.prompt;
  const inputChars = JSON.stringify(input).length;
  const models = [TEXT_MODEL, FALLBACK_TEXT_MODEL];
  let lastErr: unknown = null;

  for (const model of models) {
    try {
      const response = await ai.interactions.create({
        model,
        input: input as never,
        system_instruction: params.systemInstruction,
        response_format: params.schema
          ? ({
              type: 'text',
              mime_type: 'application/json',
              schema: params.schema,
            } as never)
          : ({ type: 'text', mime_type: 'application/json' } as never),
        store: false,
      });
      const text = (response.output_text || '').trim();
      if (!text) throw new Error(`Empty response from ${model}`);
      const parsed = parseJsonLoose<T>(text);
      return { data: parsed, model, inputChars, outputChars: text.length };
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('StoryVerse AI request failed.');
}

// ---------------------------------------------------------------------------
// 1. Previous Episode Upload, Transcription & Continuity Analysis
// ---------------------------------------------------------------------------

export interface UploadFilePayload {
  name: string;
  mimeType: string;
  dataBase64: string;
  kind: 'audio' | 'pdf' | 'docx' | 'text';
}

export async function analyzePreviousEpisodes(params: {
  userId: string;
  userEmail: string;
  files: UploadFilePayload[];
  outlineNotes?: string;
  characterNotes?: string;
  storyTitleHint?: string;
}): Promise<{ analysis: ContinuityAnalysis; model: string }> {
  const sourceFiles: ContinuityAnalysis['sourceFiles'] = [];
  const extractedTexts: string[] = [];
  let sttMinutesApprox = 0;

  for (const file of params.files.slice(0, 8)) {
    const safeName = file.name.replace(/[^\w.\-\s()]/g, '_').slice(0, 120) || 'upload';
    const rawBuf = Buffer.from(file.dataBase64, 'base64');

    if (file.kind === 'audio') {
      const audioAi = getAudioAi();
      const mime = /^audio\/(mpeg|mp3|wav|x-wav|mp4|m4a|x-m4a|ogg|webm|aac|flac)$/i.test(
        file.mimeType
      )
        ? file.mimeType === 'audio/x-m4a' || file.mimeType === 'audio/m4a'
          ? 'audio/mp4'
          : file.mimeType
        : 'audio/mp3';
      const transcribeResp = await audioAi.interactions.create({
        model: TRANSCRIBE_MODEL,
        input: [
          {
            type: 'audio',
            data: file.dataBase64,
            mime_type: mime,
          },
          {
            type: 'text',
            text: 'Transcribe this audio episode verbatim in its original language, preserving speaker changes and emotional tone markers where audible.',
          },
        ] as never,
        store: false,
      });
      const transcript = (transcribeResp.output_text || '').trim();
      if (!transcript) {
        throw new Error(`No transcription text was returned for audio file "${safeName}".`);
      }
      sttMinutesApprox += Math.max(0.5, rawBuf.length / (1024 * 1024));
      extractedTexts.push(`=== AUDIO EPISODE TRANSCRIPT: ${safeName} ===\n${transcript}`);
      sourceFiles.push({ name: safeName, kind: 'audio', charsExtracted: transcript.length });
    } else if (file.kind === 'pdf') {
      const ai = getAi();
      const pdfResp = await ai.interactions.create({
        model: TEXT_MODEL,
        input: [
          {
            type: 'document',
            mime_type: 'application/pdf',
            data: file.dataBase64,
          },
          {
            type: 'text',
            text: 'Extract all story text, episode numbers, scene headings, character names, dialogues, and plot notes from this PDF accurately without summarizing.',
          },
        ] as never,
        store: false,
      });
      const pdfText = (pdfResp.output_text || '').trim();
      extractedTexts.push(`=== PDF SCRIPT: ${safeName} ===\n${pdfText}`);
      sourceFiles.push({ name: safeName, kind: 'pdf', charsExtracted: pdfText.length });
    } else if (file.kind === 'docx') {
      const docxText = extractTextFromDocxBuffer(rawBuf);
      if (!docxText) {
        throw new Error(`Could not extract readable text from DOCX file "${safeName}".`);
      }
      extractedTexts.push(`=== DOCX SCRIPT: ${safeName} ===\n${docxText}`);
      sourceFiles.push({ name: safeName, kind: 'docx', charsExtracted: docxText.length });
    } else {
      const txt = rawBuf.toString('utf8').slice(0, 120000).trim();
      extractedTexts.push(`=== TEXT DOCUMENT: ${safeName} ===\n${txt}`);
      sourceFiles.push({ name: safeName, kind: 'text', charsExtracted: txt.length });
    }
  }

  if (params.outlineNotes?.trim()) {
    extractedTexts.push(`=== STORY OUTLINE / SERIES NOTES ===\n${params.outlineNotes.trim()}`);
  }
  if (params.characterNotes?.trim()) {
    extractedTexts.push(`=== CHARACTER DESCRIPTIONS ===\n${params.characterNotes.trim()}`);
  }

  const combinedCorpus = extractedTexts.join('\n\n').slice(0, 180000);
  if (!combinedCorpus.trim()) {
    throw new Error('Please upload at least one audio/script file or paste previous episode notes.');
  }

  const schema = {
    type: 'object',
    properties: {
      sourceSummary: { type: 'string' },
      detectedLanguage: { type: 'string' },
      genreGuess: { type: 'string' },
      toneSummary: { type: 'string' },
      previousEpisodeEnding: { type: 'string' },
      timeline: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            order: { type: 'integer' },
            event: { type: 'string' },
            chapterHint: { type: 'string' },
          },
          required: ['order', 'event'],
        },
      },
      characters: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            role: { type: 'string' },
            ageNote: { type: 'string' },
            personality: { type: 'string' },
            speechPattern: { type: 'string' },
            relationships: { type: 'string' },
            suggestedVoice: { type: 'string' },
            genderPresentation: { type: 'string' },
          },
          required: ['name', 'role', 'personality', 'speechPattern', 'relationships', 'suggestedVoice', 'genderPresentation'],
        },
      },
      locations: { type: 'array', items: { type: 'string' } },
      dialoguePatterns: { type: 'array', items: { type: 'string' } },
      mysteries: { type: 'array', items: { type: 'string' } },
      unresolvedConflicts: { type: 'array', items: { type: 'string' } },
      continuityRules: { type: 'array', items: { type: 'string' } },
    },
    required: [
      'sourceSummary',
      'detectedLanguage',
      'genreGuess',
      'toneSummary',
      'previousEpisodeEnding',
      'timeline',
      'characters',
      'locations',
      'dialoguePatterns',
      'mysteries',
      'unresolvedConflicts',
      'continuityRules',
    ],
  };

  const result = await runStructuredGemini<Omit<ContinuityAnalysis, 'rawTranscriptExcerpt' | 'sourceFiles' | 'analyzedAt'>>({
    systemInstruction:
      'You are M2M StoryVerse AI Continuity Analyst for episodic audio dramas like Pocket FM and Pocket Novel. Analyze ALL uploaded episodes, outlines, and character bios with forensic accuracy. Never invent characters not grounded in the source unless marked as implied. For suggestedVoice, pick exclusively from: Kore (warm dramatic female), Zephyr (soft intimate female), Charon (deep baritone male), Fenrir (intense raspy male), Puck (expressive youthful male). For genderPresentation, pick exclusively from: female, male, neutral.',
    prompt: `Analyze the following previous episode material${params.storyTitleHint ? ` for "${params.storyTitleHint}"` : ''} and extract complete continuity memory so future episodes stay 100% consistent:\n\n${combinedCorpus}`,
    schema,
  });

  const normalizedCharacters: ExtractedCharacter[] = (result.data.characters || []).map((c) => ({
    name: String(c.name || 'Character').trim(),
    role: String(c.role || 'Supporting').trim(),
    ageNote: String(c.ageNote || 'Adult').trim(),
    personality: String(c.personality || '').trim(),
    speechPattern: String(c.speechPattern || '').trim(),
    relationships: String(c.relationships || '').trim(),
    suggestedVoice: ALLOWED_VOICES.has(c.suggestedVoice)
      ? (c.suggestedVoice as ExtractedCharacter['suggestedVoice'])
      : 'Kore',
    genderPresentation:
      c.genderPresentation === 'male' || c.genderPresentation === 'female' ? c.genderPresentation : 'neutral',
  }));

  const estimatedCostUsd = Number(
    (
      (result.inputChars / 1000) * COST_EST_PER_1K_INPUT_CHARS_USD +
      (result.outputChars / 1000) * COST_EST_PER_1K_OUTPUT_CHARS_USD +
      sttMinutesApprox * COST_EST_PER_AUDIO_MIN_STT_USD
    ).toFixed(5)
  );

  recordUsage({
    userId: params.userId,
    userEmail: params.userEmail,
    action: 'analyze_previous_episodes',
    provider: sttMinutesApprox > 0 ? 'gemini_llm+gemini_transcribe' : 'gemini_llm',
    model: result.model,
    charsProcessed: result.inputChars + result.outputChars,
    estimatedCostUsd,
    status: 'success',
  });

  return {
    model: result.model,
    analysis: {
      ...result.data,
      characters: normalizedCharacters,
      rawTranscriptExcerpt: combinedCorpus.slice(0, 6000),
      sourceFiles,
      analyzedAt: new Date().toISOString(),
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Three Independent Story Engines (Full 20–30 Min Multi-Act Generation)
// ---------------------------------------------------------------------------

function normalizeScenes(rawScenes: unknown[], startSceneNumber = 1): ScriptScene[] {
  if (!Array.isArray(rawScenes)) return [];
  return rawScenes.map((item, sIdx) => {
    const s = (item || {}) as Record<string, unknown>;
    const rawBeats = Array.isArray(s.beats) ? s.beats : [];
    const beats: ScriptBeat[] = rawBeats
      .map((bRaw, bIdx) => {
        const b = (bRaw || {}) as Record<string, unknown>;
        const rawType = String(b.type || 'dialogue').toLowerCase();
        const type: ScriptBeat['type'] =
          rawType === 'narrator' || rawType === 'sfx' || rawType === 'pause' ? rawType : 'dialogue';
        const rawEmotion = String(b.emotion || 'neutral').toLowerCase() as VoiceEmotionStyle;
        const emotion: VoiceEmotionStyle = VALID_EMOTIONS.has(rawEmotion) ? rawEmotion : 'neutral';
        const text = String(b.text || '').trim();
        if (!text && type !== 'pause') return null;
        return {
          id: `sc${startSceneNumber + sIdx}_b${bIdx + 1}_${crypto.randomBytes(2).toString('hex')}`,
          type,
          speaker: type === 'narrator' ? 'NARRATOR' : type === 'sfx' ? 'SFX' : String(b.speaker || 'CHARACTER').trim(),
          emotion,
          voiceDirection: String(b.voiceDirection || '').trim() || `${emotion} delivery`,
          text,
          pauseAfterMs: Math.max(0, Math.min(4000, Number(b.pauseAfterMs) || 350)),
        };
      })
      .filter((x): x is ScriptBeat => x !== null);

    return {
      sceneNumber: startSceneNumber + sIdx,
      heading: String(s.heading || `Scene ${startSceneNumber + sIdx}`).trim(),
      location: String(s.location || 'Unspecified location').trim(),
      timeOfDay: String(s.timeOfDay || 'Night').trim(),
      atmosphere: String(s.atmosphere || '').trim(),
      musicCue: String(s.musicCue || 'none').trim(),
      sfxCues: Array.isArray(s.sfxCues) ? s.sfxCues.map((x) => String(x)) : [],
      transition: String(s.transition || 'Slow crossfade').trim(),
      beats,
    };
  });
}

function buildSafetyAndStyleRules(params: {
  matureEnabled: boolean;
  genreLabel: string;
  languageLabel: string;
  versionKey: StoryVersionKey;
}): string {
  const engine = STORY_ENGINES[params.versionKey];
  const matureBoundary = params.matureEnabled
    ? 'MATURE ROMANCE SAFETY RULES: All romantic/intimate characters MUST be explicitly consenting adults (18+). You may write passionate kissing, sensual tension, breathless emotional intimacy, desire, and consensual BDSM power-dynamic themes with emotional consent and aftercare cues. DO NOT write graphic pornographic or explicit anatomical sexual descriptions; keep intimacy tasteful, cinematic, and emotionally charged like a bestselling Pocket FM / streaming romance drama.'
    : 'CONTENT BOUNDARY: Keep romance tasteful, dramatic, and non-explicit (PG-13 / 16+).';

  return [
    `You are M2M StoryVerse AI, a master episodic audio-drama showrunner writing in ${params.languageLabel}.`,
    `ACTIVE ENGINE: ${engine.name} — ${engine.creativeMandate}`,
    `GENRE: ${params.genreLabel}.`,
    matureBoundary,
    'ANTI-SUMMARY RULE: NEVER summarize events or skip scenes with "later they argued..." or "[continue dialogue]". Write EVERY SINGLE spoken line of narrator prose and character dialogue in full production quality ready for voice actors.',
    'AUDIO DIRECTION: Every beat MUST include emotion, voiceDirection (e.g., "whispering close, trembling breath", "cold controlled anger", "tears cracking on last word"), and natural pacing pauseAfterMs.',
    'MUSIC CUE IDs: For musicCue, prefer one of: romantic_piano, dark_cello_drone, suspense_pulse, mystic_shimmer, none.',
  ].join('\n');
}

const SCENE_ARRAY_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      heading: { type: 'string' },
      location: { type: 'string' },
      timeOfDay: { type: 'string' },
      atmosphere: { type: 'string' },
      musicCue: { type: 'string' },
      sfxCues: { type: 'array', items: { type: 'string' } },
      transition: { type: 'string' },
      beats: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string' },
            speaker: { type: 'string' },
            emotion: { type: 'string' },
            voiceDirection: { type: 'string' },
            text: { type: 'string' },
            pauseAfterMs: { type: 'integer' },
          },
          required: ['type', 'speaker', 'emotion', 'voiceDirection', 'text', 'pauseAfterMs'],
        },
      },
    },
    required: ['heading', 'location', 'timeOfDay', 'atmosphere', 'musicCue', 'sfxCues', 'transition', 'beats'],
  },
};

export async function generateEpisodeVersion(params: {
  userId: string;
  userEmail: string;
  storyId?: string;
  storyTitle: string;
  episodeNumber: number;
  versionKey: StoryVersionKey;
  genreId: string;
  languageCode: string;
  narrationSpeed: number;
  targetDurationMin: number;
  matureConfirmed: boolean;
  fullLengthMode: boolean; // true = multi-act 20-30 min target; false = faster compact pilot (~1/3 length)
  customDirection?: string;
  continuity?: ContinuityAnalysis | null;
}): Promise<{ script: GeneratedEpisodeScript; estimatedCostUsd: number }> {
  const lang = getLanguageSpec(params.languageCode);
  const genreSpec = STORY_GENRES.find((g) => g.id === params.genreId) || STORY_GENRES[0];
  const engine = STORY_ENGINES[params.versionKey];
  const wordBudget = calculateTargetWordCount(
    params.languageCode,
    params.targetDurationMin,
    params.narrationSpeed
  );

  const continuityBlock = params.continuity
    ? [
        'PREVIOUS EPISODE CONTINUITY MEMORY (MUST HONOR):',
        `Summary: ${params.continuity.sourceSummary}`,
        `Exact Ending of Previous Episode: ${params.continuity.previousEpisodeEnding}`,
        `Characters: ${params.continuity.characters.map((c) => `${c.name} (${c.role}, ${c.personality}; speech: ${c.speechPattern}; rel: ${c.relationships})`).join(' | ')}`,
        `Locations: ${params.continuity.locations.join(', ')}`,
        `Open Mysteries: ${params.continuity.mysteries.join(' | ')}`,
        `Unresolved Conflicts: ${params.continuity.unresolvedConflicts.join(' | ')}`,
        `Continuity Rules: ${params.continuity.continuityRules.join(' | ')}`,
      ].join('\n')
    : 'NO PREVIOUS EPISODE UPLOADED: Establish compelling original consenting-adult lead characters, vivid locations, rich emotional chemistry, and episodic hooks suitable for an ongoing Pocket FM-style series.';

  const systemInstruction = buildSafetyAndStyleRules({
    matureEnabled: params.matureConfirmed || genreSpec.adultOnly,
    genreLabel: genreSpec.label,
    languageLabel: `${lang.label} (${lang.nativeName})`,
    versionKey: params.versionKey,
  });

  // Multi-act generation ensures genuine 20–30 minute scripts without hitting single-output truncation!
  const acts = params.fullLengthMode
    ? [
        {
          label: 'Act 1: Cold Open Hook, Setup & Rising Chemistry',
          targetWords: Math.round(wordBudget.targetWords * 0.34),
          sceneCount: 4,
        },
        {
          label: 'Act 2: Deepening Conflict, Confrontation & Emotional Escalation',
          targetWords: Math.round(wordBudget.targetWords * 0.35),
          sceneCount: 4,
        },
        {
          label: 'Act 3: Climax, Shocking Revelation & Breathless Cliffhanger',
          targetWords: Math.round(wordBudget.targetWords * 0.31),
          sceneCount: 3,
        },
      ]
    : [
        {
          label: 'Complete Compact Episode Draft (Full Scenes, Zero Summaries)',
          targetWords: Math.max(950, Math.round(wordBudget.targetWords * 0.42)),
          sceneCount: 4,
        },
      ];

  let title = `${params.storyTitle} — Episode ${params.episodeNumber}`;
  let subtitle = engine.name;
  let openingHook = '';
  let synopsis = '';
  let endingCliffhanger = '';
  let allScenes: ScriptScene[] = [];
  let modelUsed = TEXT_MODEL;
  let totalInputChars = 0;
  let totalOutputChars = 0;

  for (let i = 0; i < acts.length; i++) {
    const act = acts[i];
    const isFirst = i === 0;
    const isLast = i === acts.length - 1;
    const prevRecap =
      allScenes.length > 0
        ? `SCENES ALREADY WRITTEN IN THIS EPISODE (CONTINUE SEAMLESSLY WITHOUT REPEATING):\n${allScenes
            .map((sc) => `Scene ${sc.sceneNumber}: ${sc.heading} (${sc.location}) — ${sc.beats.slice(-2).map((b) => `${b.speaker}: ${b.text.slice(0, 140)}`).join(' / ')}`)
            .join('\n')}`
        : '';

    const prompt = [
      `STORY SERIES: ${params.storyTitle}`,
      `EPISODE NUMBER: ${params.episodeNumber}`,
      `ENGINE VERSION: ${engine.number} — ${engine.name}`,
      `LANGUAGE: ${lang.label} (${lang.nativeName}). Write ALL titles, narration, and dialogue natively and conversationally in ${lang.label}.`,
      `CURRENT SECTION: ${act.label}`,
      `STRICT WORD/CHARACTER TARGET FOR THIS SECTION: Approximately ${act.targetWords} spoken words/tokens across ${act.sceneCount} rich, cinematic scenes. Write long, immersive narrator descriptions and multi-turn dramatic dialogues — DO NOT cut short.`,
      params.customDirection?.trim() ? `USER CREATIVE DIRECTION: ${params.customDirection.trim()}` : '',
      continuityBlock,
      prevRecap,
    ]
      .filter(Boolean)
      .join('\n\n');

    const schema = {
      type: 'object',
      properties: {
        ...(isFirst
          ? {
              title: { type: 'string' },
              subtitle: { type: 'string' },
              openingHook: { type: 'string' },
              synopsis: { type: 'string' },
            }
          : {}),
        scenes: SCENE_ARRAY_SCHEMA,
        ...(isLast ? { endingCliffhanger: { type: 'string' } } : {}),
      },
      required: [
        ...(isFirst ? ['title', 'subtitle', 'openingHook', 'synopsis'] : []),
        'scenes',
        ...(isLast ? ['endingCliffhanger'] : []),
      ],
    };

    const actRes = await runStructuredGemini<{
      title?: string;
      subtitle?: string;
      openingHook?: string;
      synopsis?: string;
      scenes: unknown[];
      endingCliffhanger?: string;
    }>({
      systemInstruction,
      prompt,
      schema,
    });

    modelUsed = actRes.model;
    totalInputChars += actRes.inputChars;
    totalOutputChars += actRes.outputChars;

    if (isFirst) {
      title = String(actRes.data.title || title).trim();
      subtitle = String(actRes.data.subtitle || engine.name).trim();
      openingHook = String(actRes.data.openingHook || '').trim();
      synopsis = String(actRes.data.synopsis || '').trim();
    }
    const normalized = normalizeScenes(actRes.data.scenes, allScenes.length + 1);
    allScenes = [...allScenes, ...normalized];
    if (isLast) {
      endingCliffhanger = String(actRes.data.endingCliffhanger || '').trim();
    }
  }

  const speakersSet = new Set<string>();
  for (const sc of allScenes) {
    for (const b of sc.beats) {
      if (b.type === 'dialogue' && b.speaker && b.speaker !== 'SFX' && b.speaker !== 'NARRATOR') {
        speakersSet.add(b.speaker);
      }
    }
  }

  const actualWordCount = countScriptWords({
    openingHook,
    endingCliffhanger,
    scenes: allScenes,
  });
  const estimatedDurationMin = estimateDurationMinutes(
    actualWordCount,
    params.languageCode,
    params.narrationSpeed
  );

  const nowIso = new Date().toISOString();
  const script: GeneratedEpisodeScript = {
    id: makeId('scr'),
    storyId: params.storyId,
    episodeNumber: params.episodeNumber,
    versionKey: params.versionKey,
    title,
    subtitle,
    genre: genreSpec.label,
    languageCode: lang.code,
    languageLabel: lang.label,
    narrationSpeed: params.narrationSpeed,
    targetDurationMin: params.targetDurationMin,
    targetWordCount: wordBudget.targetWords,
    actualWordCount,
    estimatedDurationMin,
    openingHook,
    synopsis,
    scenes: allScenes,
    endingCliffhanger,
    charactersUsed: Array.from(speakersSet),
    status: 'draft',
    matureConfirmed: params.matureConfirmed || genreSpec.adultOnly,
    generatedModel: modelUsed,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const estimatedCostUsd = Number(
    (
      (totalInputChars / 1000) * COST_EST_PER_1K_INPUT_CHARS_USD +
      (totalOutputChars / 1000) * COST_EST_PER_1K_OUTPUT_CHARS_USD
    ).toFixed(5)
  );

  recordUsage({
    userId: params.userId,
    userEmail: params.userEmail,
    action: `generate_episode_${params.versionKey}`,
    provider: 'gemini_llm',
    model: modelUsed,
    charsProcessed: totalInputChars + totalOutputChars,
    estimatedCostUsd,
    status: 'success',
  });

  return { script, estimatedCostUsd };
}

export async function regenerateSingleScene(params: {
  userId: string;
  userEmail: string;
  script: GeneratedEpisodeScript;
  sceneNumber: number;
  instruction?: string;
}): Promise<{ scene: ScriptScene; estimatedCostUsd: number }> {
  const targetIdx = params.script.scenes.findIndex((s) => s.sceneNumber === params.sceneNumber);
  if (targetIdx === -1) {
    throw new Error(`Scene ${params.sceneNumber} not found in script.`);
  }
  const currentScene = params.script.scenes[targetIdx];
  const prevScene = params.script.scenes[targetIdx - 1];
  const nextScene = params.script.scenes[targetIdx + 1];

  const lang = getLanguageSpec(params.script.languageCode);
  const res = await runStructuredGemini<{ scenes: unknown[] }>({
    systemInstruction: buildSafetyAndStyleRules({
      matureEnabled: params.script.matureConfirmed,
      genreLabel: params.script.genre,
      languageLabel: `${lang.label} (${lang.nativeName})`,
      versionKey: params.script.versionKey,
    }),
    prompt: [
      `Rewrite Scene ${params.sceneNumber} of "${params.script.title}" (Episode ${params.script.episodeNumber}) with richer emotion, natural dialogue, and cinematic audio cues in ${lang.label}.`,
      params.instruction?.trim() ? `USER EDIT DIRECTION: ${params.instruction.trim()}` : '',
      prevScene ? `PREVIOUS SCENE (${prevScene.sceneNumber}): ${prevScene.heading} — ${prevScene.atmosphere}` : '',
      `CURRENT SCENE TO REPLACE:\n${JSON.stringify(currentScene)}`,
      nextScene ? `NEXT SCENE (${nextScene.sceneNumber}): ${nextScene.heading} — ${nextScene.atmosphere}` : '',
      'Return a JSON object { "scenes": [ <single rewritten scene> ] } matching the schema.',
    ]
      .filter(Boolean)
      .join('\n\n'),
    schema: {
      type: 'object',
      properties: { scenes: SCENE_ARRAY_SCHEMA },
      required: ['scenes'],
    },
  });

  const rewritten = normalizeScenes(res.data.scenes, params.sceneNumber)[0];
  if (!rewritten) {
    throw new Error('Could not regenerate the requested scene.');
  }

  const estimatedCostUsd = Number(
    (
      (res.inputChars / 1000) * COST_EST_PER_1K_INPUT_CHARS_USD +
      (res.outputChars / 1000) * COST_EST_PER_1K_OUTPUT_CHARS_USD
    ).toFixed(5)
  );
  recordUsage({
    userId: params.userId,
    userEmail: params.userEmail,
    action: 'regenerate_scene',
    provider: 'gemini_llm',
    model: res.model,
    charsProcessed: res.inputChars + res.outputChars,
    estimatedCostUsd,
    status: 'success',
  });

  return { scene: rewritten, estimatedCostUsd };
}

// ---------------------------------------------------------------------------
// 3. Multilingual Translation & Cultural Localization
// ---------------------------------------------------------------------------

export async function translateEpisodeScript(params: {
  userId: string;
  userEmail: string;
  script: GeneratedEpisodeScript;
  targetLanguageCode: string;
}): Promise<{ script: GeneratedEpisodeScript; estimatedCostUsd: number }> {
  const targetLang = getLanguageSpec(params.targetLanguageCode);
  const translatedScenes: ScriptScene[] = [];
  let totalInput = 0;
  let totalOutput = 0;
  let modelUsed = TEXT_MODEL;

  // Translate header fields first
  const headerRes = await runStructuredGemini<{
    title: string;
    subtitle: string;
    openingHook: string;
    synopsis: string;
    endingCliffhanger: string;
  }>({
    systemInstruction: `You are a master literary translator and cultural localization director specializing in audio dramas. Localize naturally into ${targetLang.label} (${targetLang.nativeName}) with authentic idioms, zero robotic literal phrasing, and natural conversational cadence.`,
    prompt: JSON.stringify({
      title: params.script.title,
      subtitle: params.script.subtitle,
      openingHook: params.script.openingHook,
      synopsis: params.script.synopsis,
      endingCliffhanger: params.script.endingCliffhanger,
    }),
    schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        subtitle: { type: 'string' },
        openingHook: { type: 'string' },
        synopsis: { type: 'string' },
        endingCliffhanger: { type: 'string' },
      },
      required: ['title', 'subtitle', 'openingHook', 'synopsis', 'endingCliffhanger'],
    },
  });
  totalInput += headerRes.inputChars;
  totalOutput += headerRes.outputChars;
  modelUsed = headerRes.model;

  // Translate scenes in batches of 3 to preserve every beat without truncation
  for (let i = 0; i < params.script.scenes.length; i += 3) {
    const batch = params.script.scenes.slice(i, i + 3);
    const batchRes = await runStructuredGemini<{ scenes: unknown[] }>({
      systemInstruction: `Localize this episodic audio-drama screenplay batch into natural, spoken ${targetLang.label} (${targetLang.nativeName}). Keep the exact same number of scenes, exact beat count, exact speaker names (transliterated only if appropriate), exact emotion tags, and exact musicCue IDs. Write dialogue and narration that sounds like a native blockbuster audio series.`,
      prompt: JSON.stringify({ scenes: batch }),
      schema: {
        type: 'object',
        properties: { scenes: SCENE_ARRAY_SCHEMA },
        required: ['scenes'],
      },
    });
    totalInput += batchRes.inputChars;
    totalOutput += batchRes.outputChars;
    modelUsed = batchRes.model;
    translatedScenes.push(...normalizeScenes(batchRes.data.scenes, i + 1));
  }

  const nowIso = new Date().toISOString();
  const actualWordCount = countScriptWords({
    openingHook: headerRes.data.openingHook,
    endingCliffhanger: headerRes.data.endingCliffhanger,
    scenes: translatedScenes,
  });

  const localized: GeneratedEpisodeScript = {
    ...params.script,
    id: makeId('scr'),
    title: headerRes.data.title,
    subtitle: headerRes.data.subtitle,
    openingHook: headerRes.data.openingHook,
    synopsis: headerRes.data.synopsis,
    endingCliffhanger: headerRes.data.endingCliffhanger,
    languageCode: targetLang.code,
    languageLabel: targetLang.label,
    scenes: translatedScenes,
    actualWordCount,
    estimatedDurationMin: estimateDurationMinutes(
      actualWordCount,
      targetLang.code,
      params.script.narrationSpeed
    ),
    status: 'draft',
    generatedModel: modelUsed,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const estimatedCostUsd = Number(
    (
      (totalInput / 1000) * COST_EST_PER_1K_INPUT_CHARS_USD +
      (totalOutput / 1000) * COST_EST_PER_1K_OUTPUT_CHARS_USD
    ).toFixed(5)
  );
  recordUsage({
    userId: params.userId,
    userEmail: params.userEmail,
    action: `translate_to_${targetLang.code}`,
    provider: 'gemini_llm',
    model: modelUsed,
    charsProcessed: totalInput + totalOutput,
    estimatedCostUsd,
    status: 'success',
  });

  return { script: localized, estimatedCostUsd };
}

// ---------------------------------------------------------------------------
// 4. Real WAV PCM Pipeline & Multi-Speaker Audiobook Synthesis
// ---------------------------------------------------------------------------

const SAMPLE_RATE = 24000;
const CHANNELS = 1;
const BITS_PER_SAMPLE = 16;

function extractRawPcm24kMono(audioBuffer: Buffer): Buffer {
  // Gemini unary TTS returns a complete RIFF/WAV file (44+ byte header).
  // Locate the 'data' subchunk to extract raw signed 16-bit LE PCM cleanly before concatenation.
  if (
    audioBuffer.length >= 44 &&
    audioBuffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    audioBuffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    let offset = 12;
    while (offset + 8 <= audioBuffer.length) {
      const chunkId = audioBuffer.subarray(offset, offset + 4).toString('ascii');
      const chunkSize = audioBuffer.readUInt32LE(offset + 4);
      if (chunkId === 'data') {
        const start = offset + 8;
        const end = Math.min(audioBuffer.length, start + chunkSize);
        const slice = audioBuffer.subarray(start, end);
        return slice.length % 2 === 0 ? slice : slice.subarray(0, slice.length - 1);
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    return audioBuffer.subarray(44);
  }
  return audioBuffer.length % 2 === 0 ? audioBuffer : audioBuffer.subarray(0, audioBuffer.length - 1);
}

function buildSilencePcm(durationMs: number): Buffer {
  const safeMs = Math.max(0, Math.min(5000, durationMs));
  const samples = Math.round((SAMPLE_RATE * safeMs) / 1000);
  return Buffer.alloc(samples * 2);
}

function normalizePcm16(pcm: Buffer, targetPeakRatio = 0.86): Buffer {
  if (pcm.length < 4) return pcm;
  const out = Buffer.from(pcm);
  let maxAbs = 0;
  for (let i = 0; i + 1 < out.length; i += 2) {
    const sample = Math.abs(out.readInt16LE(i));
    if (sample > maxAbs) maxAbs = sample;
  }
  if (maxAbs < 120) return out;
  const targetPeak = 32767 * targetPeakRatio;
  const gain = Math.min(2.6, targetPeak / maxAbs);
  if (Math.abs(gain - 1) < 0.05) return out;
  for (let i = 0; i + 1 < out.length; i += 2) {
    const scaled = Math.max(-32768, Math.min(32767, Math.round(out.readInt16LE(i) * gain)));
    out.writeInt16LE(scaled, i);
  }
  return out;
}

function wrapPcmAsWav(pcm: Buffer): Buffer {
  const byteRate = (SAMPLE_RATE * CHANNELS * BITS_PER_SAMPLE) / 8;
  const blockAlign = (CHANNELS * BITS_PER_SAMPLE) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(CHANNELS, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(BITS_PER_SAMPLE, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function getPcmDurationSec(pcm: Buffer): number {
  const bytesPerSec = (SAMPLE_RATE * CHANNELS * BITS_PER_SAMPLE) / 8;
  return Number((pcm.length / bytesPerSec).toFixed(2));
}

function resolveVoiceForSpeaker(
  speaker: string,
  voiceCast: VoiceCastAssignment[]
): VoiceCastAssignment {
  const upper = speaker.trim().toLowerCase();
  const match = voiceCast.find((v) => v.speaker.trim().toLowerCase() === upper);
  if (match && ALLOWED_VOICES.has(match.voiceName)) return match;
  if (upper === 'narrator') {
    return {
      speaker: 'NARRATOR',
      voiceName: 'Charon',
      styleHint: 'Captivating, atmospheric cinematic audiobook narrator',
      speed: 1.0,
      pitchSemitones: 0,
      volume: 1.0,
    };
  }
  const fallbackPool: Array<VoiceCastAssignment['voiceName']> = [
    'Kore',
    'Puck',
    'Zephyr',
    'Charon',
    'Fenrir',
  ];
  let hash = 0;
  for (let i = 0; i < upper.length; i++) hash = (hash * 31 + upper.charCodeAt(i)) % 997;
  return {
    speaker,
    voiceName: fallbackPool[hash % fallbackPool.length],
    styleHint: 'Natural expressive character voice',
    speed: 1.0,
    pitchSemitones: 0,
    volume: 1.0,
  };
}

async function synthesizeSceneWav(params: {
  scene: ScriptScene;
  languageCode: string;
  voiceCast: VoiceCastAssignment[];
  preferredModel: 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts';
}): Promise<{ wavBuffer: Buffer; rawPcm: Buffer; durationSec: number; chars: number; modelUsed: string }> {
  const audioAi = getAudioAi();
  const lang = getLanguageSpec(params.languageCode);
  const spokenBeats = params.scene.beats.filter(
    (b) => (b.type === 'narrator' || b.type === 'dialogue') && b.text.trim().length > 0
  );

  if (spokenBeats.length === 0) {
    throw new Error(`Scene ${params.scene.sceneNumber} contains no spoken narration or dialogue.`);
  }

  const totalChars = spokenBeats.reduce((sum, b) => sum + b.text.length, 0);

  // Chunk into small groups of up to 8 beats for high reliability & consistent multi-speaker direction
  const pcmSegments: Buffer[] = [];
  let modelUsed: string = params.preferredModel;

  for (let i = 0; i < spokenBeats.length; i += 6) {
    const chunk = spokenBeats.slice(i, i + 6);
    const uniqueSpeakers = Array.from(new Set(chunk.map((b) => b.speaker || 'NARRATOR')));

    // Path A: Multi-speaker screenplay direction with flagship gemini-3.8-flash-tts when <= 2 speakers
    if (params.preferredModel === FLAGSHIP_TTS_MODEL && uniqueSpeakers.length <= 2) {
      try {
        const speakerConfigs = uniqueSpeakers.map((spk) => {
          const cast = resolveVoiceForSpeaker(spk, params.voiceCast);
          return { speaker: spk, voice: cast.voiceName };
        });
        const inputBlocks = chunk.map((beat) => {
          const cast = resolveVoiceForSpeaker(beat.speaker, params.voiceCast);
          const style = [cast.styleHint, beat.voiceDirection, beat.emotion !== 'neutral' ? `${beat.emotion} tone` : '']
            .filter(Boolean)
            .join(', ')
            .slice(0, 180);
          return {
            type: 'text',
            text: `${beat.speaker}: ${beat.text.trim()}`,
            annotations: [
              {
                type: 'speech_metadata',
                speaker: beat.speaker,
                style,
              },
            ],
          };
        });

        const resp = await audioAi.interactions.create({
          model: FLAGSHIP_TTS_MODEL,
          input: inputBlocks as never,
          response_format: { type: 'audio' } as never,
          generation_config: {
            speech_config: {
              speakers: speakerConfigs,
            },
          } as never,
          store: false,
        });

        const b64 = resp.output_audio?.data;
        if (b64) {
          pcmSegments.push(extractRawPcm24kMono(Buffer.from(b64, 'base64')));
          pcmSegments.push(buildSilencePcm(chunk[chunk.length - 1]?.pauseAfterMs || 400));
          modelUsed = FLAGSHIP_TTS_MODEL;
          continue;
        }
      } catch {
        // Fall through to individual per-beat synthesis with exact speaker voice fallback
      }
    }

    // Path B: Per-beat synthesis with distinct character voice & style (works for any speaker count)
    for (const beat of chunk) {
      const cast = resolveVoiceForSpeaker(beat.speaker, params.voiceCast);
      const style = [
        cast.styleHint,
        beat.voiceDirection,
        beat.emotion !== 'neutral' ? `${beat.emotion} delivery` : '',
      ]
        .filter(Boolean)
        .join(', ')
        .slice(0, 180);

      let beatBuf: Buffer | null = null;
      let lastErr: unknown = null;

      for (const candidateModel of [params.preferredModel, LITE_TTS_MODEL]) {
        try {
          const resp = await audioAi.interactions.create({
            model: candidateModel,
            input: [
              {
                type: 'text',
                text: beat.text.trim(),
                annotations: [{ type: 'speech_metadata', style }],
              },
            ] as never,
            response_format: { type: 'audio' } as never,
            generation_config: {
              speech_config: [{ language: lang.bcp47, voice: cast.voiceName }],
            } as never,
            store: false,
          });
          if (resp.output_audio?.data) {
            beatBuf = Buffer.from(resp.output_audio.data, 'base64');
            modelUsed = candidateModel;
            break;
          }
        } catch (err) {
          lastErr = err;
        }
      }

      if (!beatBuf) {
        throw lastErr instanceof Error
          ? lastErr
          : new Error(`Failed synthesizing dialogue by ${beat.speaker} in scene ${params.scene.sceneNumber}.`);
      }

      pcmSegments.push(extractRawPcm24kMono(beatBuf));
      pcmSegments.push(buildSilencePcm(beat.pauseAfterMs || 350));
    }
  }

  const normalizedPcm = normalizePcm16(Buffer.concat(pcmSegments));
  const wavBuffer = wrapPcmAsWav(normalizedPcm);
  return {
    wavBuffer,
    rawPcm: normalizedPcm,
    durationSec: getPcmDurationSec(normalizedPcm),
    chars: totalChars,
    modelUsed,
  };
}

function toPublicJobSnapshot(job: InternalAudioJob): StoryAudioJobSnapshot {
  return {
    id: job.id,
    userId: job.userId,
    storyId: job.storyId,
    scriptId: job.scriptId,
    versionKey: job.versionKey,
    title: job.title,
    languageCode: job.languageCode,
    status: job.status,
    totalScenes: job.totalScenes,
    completedScenes: job.completedScenes,
    failedScenes: job.failedScenes,
    currentSceneNumber: job.currentSceneNumber,
    progressPercent: job.progressPercent,
    fullAssetId: job.fullAssetId,
    fullDurationSec: job.fullDurationSec,
    fullByteSize: job.fullByteSize,
    estimatedCostUsd: job.estimatedCostUsd,
    totalCharsSynthesized: job.totalCharsSynthesized,
    providerUsed: job.providerUsed,
    scenes: job.scenes,
    error: job.error,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

function rebuildFullAudiobookAsset(job: InternalAudioJob) {
  const orderedPcms: Buffer[] = [];
  for (const sc of job.scenes) {
    if (sc.status === 'completed' && sc.assetId) {
      const asset = audioAssets.get(sc.assetId);
      if (asset) {
        orderedPcms.push(extractRawPcm24kMono(asset.buffer));
        orderedPcms.push(buildSilencePcm(750)); // scene transition gap
      }
    }
  }
  if (orderedPcms.length === 0) return;
  const combinedPcm = normalizePcm16(Buffer.concat(orderedPcms));
  const combinedWav = wrapPcmAsWav(combinedPcm);
  const fullId = job.fullAssetId || makeId('ava_full');
  const safeTitle = job.title.replace(/[^\w\-]+/g, '_').slice(0, 60) || 'episode';

  storeAudioAsset({
    id: fullId,
    userId: job.userId,
    jobId: job.id,
    scriptId: job.scriptId,
    sceneNumber: null,
    mimeType: 'audio/wav',
    fileName: `${safeTitle}_${job.versionKey}.wav`,
    buffer: combinedWav,
    durationSec: getPcmDurationSec(combinedPcm),
  });

  job.fullAssetId = fullId;
  job.fullDurationSec = getPcmDurationSec(combinedPcm);
  job.fullByteSize = combinedWav.length;
}

async function executeAudioJobScenes(job: InternalAudioJob, sceneNumbersToRun?: number[]) {
  job.status = 'running';
  job.error = undefined;
  job.updatedAt = new Date().toISOString();

  const targets = sceneNumbersToRun
    ? job.scenes.filter((s) => sceneNumbersToRun.includes(s.sceneNumber))
    : job.scenes.filter((s) => s.status !== 'completed');

  for (const sceneMeta of targets) {
    const scene = job.scriptSnapshot.scenes.find((s) => s.sceneNumber === sceneMeta.sceneNumber);
    if (!scene) {
      sceneMeta.status = 'failed';
      sceneMeta.error = 'Scene missing from script snapshot.';
      continue;
    }

    job.currentSceneNumber = scene.sceneNumber;
    sceneMeta.status = 'synthesizing';
    sceneMeta.attempts += 1;
    sceneMeta.error = undefined;
    sceneMeta.updatedAt = new Date().toISOString();
    job.updatedAt = sceneMeta.updatedAt;

    try {
      const synth = await synthesizeSceneWav({
        scene,
        languageCode: job.languageCode,
        voiceCast: job.voiceCast,
        preferredModel: job.ttsModel,
      });

      const assetId = sceneMeta.assetId || makeId(`ava_s${scene.sceneNumber}`);
      const safeTitle = job.title.replace(/[^\w\-]+/g, '_').slice(0, 48) || 'episode';
      storeAudioAsset({
        id: assetId,
        userId: job.userId,
        jobId: job.id,
        scriptId: job.scriptId,
        sceneNumber: scene.sceneNumber,
        mimeType: 'audio/wav',
        fileName: `${safeTitle}_sc${scene.sceneNumber}.wav`,
        buffer: synth.wavBuffer,
        durationSec: synth.durationSec,
      });

      sceneMeta.status = 'completed';
      sceneMeta.assetId = assetId;
      sceneMeta.mimeType = 'audio/wav';
      sceneMeta.durationSec = synth.durationSec;
      sceneMeta.byteSize = synth.wavBuffer.length;
      sceneMeta.modelUsed = synth.modelUsed;
      sceneMeta.updatedAt = new Date().toISOString();

      job.totalCharsSynthesized += synth.chars;
      job.estimatedCostUsd = Number(
        (job.estimatedCostUsd + (synth.chars / 1000) * COST_EST_PER_1K_TTS_CHARS_USD).toFixed(5)
      );
      job.providerUsed = synth.modelUsed;
    } catch (err) {
      sceneMeta.status = 'failed';
      sceneMeta.error = err instanceof Error ? err.message : 'TTS synthesis failed for this scene.';
      sceneMeta.updatedAt = new Date().toISOString();
    }

    job.completedScenes = job.scenes.filter((s) => s.status === 'completed').length;
    job.failedScenes = job.scenes.filter((s) => s.status === 'failed').length;
    job.progressPercent = Math.round(((job.completedScenes + job.failedScenes) / Math.max(1, job.totalScenes)) * 100);
    job.updatedAt = new Date().toISOString();
  }

  job.currentSceneNumber = null;
  if (job.completedScenes > 0) {
    rebuildFullAudiobookAsset(job);
  }

  if (job.failedScenes === 0 && job.completedScenes === job.totalScenes) {
    job.status = 'completed';
  } else if (job.completedScenes > 0) {
    job.status = 'partial';
    job.error = `${job.failedScenes} scene(s) failed synthesis. Retry failed scenes to complete the audiobook.`;
  } else {
    job.status = 'failed';
    job.error = job.scenes.find((s) => s.error)?.error || 'Audiobook synthesis failed.';
  }
  job.updatedAt = new Date().toISOString();

  recordUsage({
    userId: job.userId,
    userEmail: job.userEmail,
    action: 'synthesize_audiobook',
    provider: 'gemini_tts',
    model: job.providerUsed,
    charsProcessed: job.totalCharsSynthesized,
    estimatedCostUsd: job.estimatedCostUsd,
    status: job.status === 'completed' ? 'success' : job.status === 'partial' ? 'partial' : 'failed',
  });
}

export function startAudiobookJob(params: {
  userId: string;
  userEmail: string;
  script: GeneratedEpisodeScript;
  voiceCast: VoiceCastAssignment[];
  narrationSpeed?: number;
  ttsModel?: 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts';
  selectedSceneNumbers?: number[];
}): StoryAudioJobSnapshot {
  // Validate GEMINI_API_KEY eagerly so client sees real 503 instead of a stuck job
  getGeminiKey();

  const lang = getLanguageSpec(params.script.languageCode);
  if (lang.ttsSupport === 'text_only') {
    const err = new Error(
      `Direct TTS voices are not currently available for ${lang.label}. Generate the script or localize it into a supported voice language.`
    );
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const nowIso = new Date().toISOString();
  const targetScenes =
    params.selectedSceneNumbers && params.selectedSceneNumbers.length > 0
      ? params.script.scenes.filter((s) => params.selectedSceneNumbers!.includes(s.sceneNumber))
      : params.script.scenes;

  if (targetScenes.length === 0) {
    throw new Error('No scenes available to synthesize.');
  }

  const scenes: StoryAudioSceneAsset[] = targetScenes.map((s) => ({
    sceneNumber: s.sceneNumber,
    heading: s.heading,
    status: 'pending',
    attempts: 0,
    updatedAt: nowIso,
  }));

  const job: InternalAudioJob = {
    id: makeId('ajob'),
    userId: params.userId,
    userEmail: params.userEmail,
    storyId: params.script.storyId,
    scriptId: params.script.id,
    versionKey: params.script.versionKey,
    title: params.script.title,
    languageCode: params.script.languageCode,
    status: 'queued',
    totalScenes: scenes.length,
    completedScenes: 0,
    failedScenes: 0,
    currentSceneNumber: null,
    progressPercent: 0,
    estimatedCostUsd: 0,
    totalCharsSynthesized: 0,
    providerUsed: params.ttsModel || FLAGSHIP_TTS_MODEL,
    scenes,
    scriptSnapshot: params.script,
    voiceCast: params.voiceCast,
    narrationSpeed: params.narrationSpeed || params.script.narrationSpeed || 1.0,
    ttsModel: params.ttsModel || FLAGSHIP_TTS_MODEL,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  audioJobs.set(job.id, job);

  // Run sequentially in background so HTTP response returns immediately with real jobId
  setImmediate(() => {
    void executeAudioJobScenes(job).catch((err) => {
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : 'Unexpected synthesis failure.';
      job.updatedAt = new Date().toISOString();
    });
  });

  return toPublicJobSnapshot(job);
}

export function getAudioJobForUser(
  jobId: string,
  userId: string,
  isAdmin: boolean
): StoryAudioJobSnapshot | null {
  const job = audioJobs.get(jobId);
  if (!job) return null;
  if (!isAdmin && job.userId !== userId) return null;
  return toPublicJobSnapshot(job);
}

export function listAudioJobsForUser(userId: string): StoryAudioJobSnapshot[] {
  return Array.from(audioJobs.values())
    .filter((j) => j.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30)
    .map(toPublicJobSnapshot);
}

export function retryAudioJobScenes(params: {
  jobId: string;
  userId: string;
  isAdmin: boolean;
  sceneNumbers?: number[];
  updatedVoiceCast?: VoiceCastAssignment[];
  updatedScript?: GeneratedEpisodeScript;
}): StoryAudioJobSnapshot | null {
  const job = audioJobs.get(params.jobId);
  if (!job) return null;
  if (!params.isAdmin && job.userId !== params.userId) return null;
  if (job.status === 'running') return toPublicJobSnapshot(job);

  if (params.updatedVoiceCast) job.voiceCast = params.updatedVoiceCast;
  if (params.updatedScript) job.scriptSnapshot = params.updatedScript;

  const toRun =
    params.sceneNumbers && params.sceneNumbers.length > 0
      ? params.sceneNumbers
      : job.scenes.filter((s) => s.status !== 'completed').map((s) => s.sceneNumber);

  if (toRun.length === 0) return toPublicJobSnapshot(job);

  setImmediate(() => {
    void executeAudioJobScenes(job, toRun).catch((err) => {
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : 'Retry failed.';
      job.updatedAt = new Date().toISOString();
    });
  });

  return toPublicJobSnapshot({ ...job, status: 'running' });
}

export function getAudioAssetForUser(
  assetId: string,
  userId: string,
  isAdmin: boolean
): StoredAudioAsset | null {
  pruneExpiredAssets();
  const asset = audioAssets.get(assetId);
  if (!asset) return null;
  if (!isAdmin && asset.userId !== userId) return null;
  return asset;
}

// ---------------------------------------------------------------------------
// 5. Quality Control Auditor
// ---------------------------------------------------------------------------

export async function runQualityControlAudit(params: {
  userId: string;
  userEmail: string;
  script: GeneratedEpisodeScript;
  continuity?: ContinuityAnalysis | null;
  audioJob?: StoryAudioJobSnapshot | null;
  withAiReview?: boolean;
}): Promise<QualityControlReport> {
  const issues: QualityControlIssue[] = [];
  const wordCount = countScriptWords(params.script);
  const estMin = estimateDurationMinutes(
    wordCount,
    params.script.languageCode,
    params.script.narrationSpeed
  );

  // Duration & word count check
  if (wordCount >= params.script.targetWordCount * 0.85) {
    issues.push({
      id: 'qc_duration',
      severity: 'pass',
      category: 'duration',
      message: `Script hits ${wordCount.toLocaleString()} words (~${estMin} min vs ${params.script.targetDurationMin} min target).`,
    });
  } else {
    issues.push({
      id: 'qc_duration',
      severity: wordCount < params.script.targetWordCount * 0.5 ? 'error' : 'warning',
      category: 'duration',
      message: `Script is ${wordCount.toLocaleString()} words (~${estMin} min), below the ${params.script.targetWordCount.toLocaleString()}-word target for ${params.script.targetDurationMin} min. Regenerate or expand scenes.`,
    });
  }

  // Dialogue & narrator balance + missing dialogues + transitions
  let dialogueBeats = 0;
  let narratorBeats = 0;
  let missingTransitions = 0;
  const seenParagraphs = new Map<string, number>();
  let duplicates = 0;

  for (const scene of params.script.scenes) {
    if (!scene.transition?.trim()) missingTransitions += 1;
    const scDialogue = scene.beats.filter((b) => b.type === 'dialogue' && b.text.trim()).length;
    if (scDialogue === 0) {
      issues.push({
        id: `qc_nodial_${scene.sceneNumber}`,
        severity: 'warning',
        category: 'dialogues',
        sceneNumber: scene.sceneNumber,
        message: `Scene ${scene.sceneNumber} ("${scene.heading}") has no character dialogue lines.`,
      });
    }
    for (const beat of scene.beats) {
      if (beat.type === 'dialogue') dialogueBeats += 1;
      if (beat.type === 'narrator') narratorBeats += 1;
      const norm = beat.text.trim().toLowerCase().replace(/\s+/g, ' ');
      if (norm.length > 48) {
        const count = (seenParagraphs.get(norm) || 0) + 1;
        seenParagraphs.set(norm, count);
        if (count === 2) duplicates += 1;
      }
    }
  }

  if (duplicates > 0) {
    issues.push({
      id: 'qc_dupes',
      severity: 'warning',
      category: 'duplicates',
      message: `Detected ${duplicates} duplicate paragraph(s)/line(s). Review and polish repeated beats.`,
    });
  } else {
    issues.push({
      id: 'qc_dupes',
      severity: 'pass',
      category: 'duplicates',
      message: 'No duplicate paragraphs or repeated long dialogue blocks found.',
    });
  }

  if (missingTransitions > 0) {
    issues.push({
      id: 'qc_trans',
      severity: 'warning',
      category: 'transitions',
      message: `${missingTransitions} scene(s) are missing an explicit audio transition cue.`,
    });
  } else {
    issues.push({
      id: 'qc_trans',
      severity: 'pass',
      category: 'transitions',
      message: 'Every scene has an audio transition cue.',
    });
  }

  // Character consistency vs uploaded continuity
  if (params.continuity?.characters?.length) {
    const knownNames = params.continuity.characters.map((c) => c.name.toLowerCase());
    const usedText = params.script.charactersUsed.join(' ').toLowerCase();
    const presentCount = knownNames.filter((n) => usedText.includes(n.split(' ')[0])).length;
    issues.push({
      id: 'qc_chars',
      severity: presentCount > 0 ? 'pass' : 'warning',
      category: 'characters',
      message:
        presentCount > 0
          ? `${presentCount} of ${knownNames.length} original continuity character(s) appear in this episode.`
          : 'None of the uploaded continuity characters were matched by name in dialogue speakers.',
    });
  }

  // Audio completeness
  const totalSceneCount = params.script.scenes.length;
  const synthesizedSceneCount = params.audioJob ? params.audioJob.completedScenes : 0;
  if (params.audioJob) {
    if (params.audioJob.status === 'completed' && synthesizedSceneCount === totalSceneCount) {
      issues.push({
        id: 'qc_audio',
        severity: 'pass',
        category: 'audio',
        message: `All ${totalSceneCount} scene audio tracks synthesized cleanly (${Math.round(params.audioJob.fullDurationSec || 0)}s WAV).`,
      });
    } else if (params.audioJob.failedScenes > 0) {
      issues.push({
        id: 'qc_audio',
        severity: 'error',
        category: 'audio',
        message: `Audio incomplete: ${params.audioJob.failedScenes} scene(s) failed synthesis. Retry failed scenes before publishing.`,
      });
    } else {
      issues.push({
        id: 'qc_audio',
        severity: 'warning',
        category: 'audio',
        message: `Audio synthesis in progress or partial (${synthesizedSceneCount}/${totalSceneCount} scenes).`,
      });
    }
  } else {
    issues.push({
      id: 'qc_audio',
      severity: 'warning',
      category: 'audio',
      message: 'Audiobook WAV has not been generated yet for this script version.',
    });
  }

  let aiContinuityNotes: string | undefined;
  if (params.withAiReview && isApiConfigured('GEMINI_API_KEY')) {
    try {
      const sampleScript = [
        `TITLE: ${params.script.title}`,
        `HOOK: ${params.script.openingHook}`,
        ...params.script.scenes.slice(0, 6).map((s) => `Scene ${s.sceneNumber} (${s.heading}): ${s.beats.slice(0, 3).map((b) => `${b.speaker}: ${b.text}`).join(' / ')}`),
        `CLIFFHANGER: ${params.script.endingCliffhanger}`,
      ].join('\n');

      const ai = getAi();
      const resp = await ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction:
          'You are a senior audio-drama story editor. Give a concise 3–4 bullet editorial review covering continuity, emotional pacing, language naturalness, and cliffhanger strength.',
        input: `${params.continuity ? `Continuity Summary: ${params.continuity.sourceSummary}\nPrevious Ending: ${params.continuity.previousEpisodeEnding}\n\n` : ''}${sampleScript}`,
        store: false,
      });
      aiContinuityNotes = (resp.output_text || '').trim() || undefined;
    } catch {
      aiContinuityNotes = undefined;
    }
  }

  let score = 100;
  for (const iss of issues) {
    if (iss.severity === 'error') score -= 22;
    else if (iss.severity === 'warning') score -= 8;
  }
  score = Math.max(0, Math.min(100, score));

  return {
    overallScore: score,
    readyToPublish: !issues.some((i) => i.severity === 'error'),
    checkedAt: new Date().toISOString(),
    metrics: {
      wordCount,
      targetWordCount: params.script.targetWordCount,
      estimatedDurationMin: estMin,
      sceneCount: totalSceneCount,
      dialogueBeats,
      narratorBeats,
      duplicateParagraphCount: duplicates,
      missingTransitionCount: missingTransitions,
      synthesizedSceneCount,
      totalSceneCount,
    },
    issues,
    aiContinuityNotes,
  };
}

// ---------------------------------------------------------------------------
// 6. Admin Analytics & Job Monitoring
// ---------------------------------------------------------------------------

export function getStoryverseAdminOverview() {
  pruneExpiredAssets();
  const totalBytes = Array.from(audioAssets.values()).reduce((sum, a) => sum + a.buffer.length, 0);
  const allJobs = Array.from(audioJobs.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const totalEstimatedCostUsd = Number(
    usageHistory.reduce((sum, u) => sum + u.estimatedCostUsd, 0).toFixed(4)
  );
  const providerTotals: Record<string, { requests: number; chars: number; costUsd: number }> = {};
  for (const u of usageHistory) {
    if (!providerTotals[u.provider]) {
      providerTotals[u.provider] = { requests: 0, chars: 0, costUsd: 0 };
    }
    providerTotals[u.provider].requests += 1;
    providerTotals[u.provider].chars += u.charsProcessed;
    providerTotals[u.provider].costUsd = Number((providerTotals[u.provider].costUsd + u.estimatedCostUsd).toFixed(5));
  }

  return {
    capabilities: getStoryverseCapabilities(),
    stats: {
      totalAudioJobs: allJobs.length,
      runningJobs: allJobs.filter((j) => j.status === 'running' || j.status === 'queued').length,
      completedJobs: allJobs.filter((j) => j.status === 'completed').length,
      failedOrPartialJobs: allJobs.filter((j) => j.status === 'failed' || j.status === 'partial').length,
      cachedAssetsCount: audioAssets.size,
      cachedStorageMb: Number((totalBytes / (1024 * 1024)).toFixed(2)),
      storageCapMb: Math.round(MAX_TOTAL_ASSET_BYTES / (1024 * 1024)),
      recentUsageEvents: usageHistory.length,
      totalEstimatedCostUsd,
    },
    providerTotals,
    jobs: allJobs.slice(0, 50).map(toPublicJobSnapshot),
    usageHistory: usageHistory.slice(0, 100),
  };
}
