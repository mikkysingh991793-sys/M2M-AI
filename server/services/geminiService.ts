import { GoogleGenAI, ThinkingLevel, type GenerateContentResponse, type Part } from '@google/genai';
import type {
  ChatTurn,
  PluginId,
  ResearchMode,
  ToolId,
  ValidatedAttachment,
  VoiceName,
} from '../validation.ts';
import {
  buildYouTubeWatchUrl,
  extractYouTubeVideoId,
  findFirstYouTubeUrlInText,
  formatSecondsTimestamp,
} from '../../shared/youtubeUtils.ts';
import { fetchYouTubePublicData, type YouTubePublicData } from './youtubeService.ts';
import {
  fetchLiveWebContextForAi,
  type LiveWebAiGrounding,
} from './browserSearchService.ts';
import {
  generateSelfEngineResponse,
  isGeminiConfigured,
  shouldUseCloudAi,
} from './m2mSelfEngine.ts';
import {
  generateOpenAiChat,
  isOpenAiConfigured,
  isOpenAiInCooldown,
  streamOpenAiChat,
  type OpenAiMessage,
} from './openaiService.ts';

export { isGeminiConfigured, isOpenAiConfigured };

function buildOpenAiMessages(params: {
  history: ChatTurn[];
  prompt: string;
  liveWebContextBlock: string | null;
  youtubeData: YouTubePublicData | null;
}): OpenAiMessage[] {
  const messages: OpenAiMessage[] = [];
  for (const turn of params.history) {
    messages.push({
      role: turn.role === 'assistant' ? 'assistant' : 'user',
      content: turn.content,
    });
  }
  const sections: string[] = [];
  if (params.liveWebContextBlock) {
    sections.push(params.liveWebContextBlock);
  }
  if (params.youtubeData) {
    const ytLines = [
      `YouTube Video Context: ${params.youtubeData.title} (Channel: ${params.youtubeData.authorName})`,
      params.youtubeData.description ? `Description: ${params.youtubeData.description.slice(0, 1200)}` : '',
      params.youtubeData.transcriptSnippet ? `Transcript:\n${params.youtubeData.transcriptSnippet.slice(0, 10000)}` : '',
    ].filter(Boolean);
    if (ytLines.length > 0) sections.push(ytLines.join('\n'));
  }
  sections.push(params.prompt);
  messages.push({ role: 'user', content: sections.join('\n\n') });
  return messages;
}

const TEXT_MODEL = 'gemini-4-hydrogen';
const FALLBACK_TEXT_MODEL = 'gemini-3.5-flash-lite';
const TERTIARY_TEXT_MODEL = 'gemini-3.1-flash-lite';

export interface GroundingSource {
  title: string;
  uri: string;
}

let cachedStandardClient: GoogleGenAI | null = null;
let cachedStandardKey = '';

export function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Gemini API key is not configured on the server.');
  }
  if (!cachedStandardClient || cachedStandardKey !== apiKey) {
    cachedStandardKey = apiKey;
    cachedStandardClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedStandardClient;
}

interface ModelCooldownState {
  until: number;
  reason: 'rate_limit' | 'unavailable';
  lastError: unknown;
}

const modelCooldowns = new Map<string, ModelCooldownState>();

function extractRetryDelayMs(error: unknown, isRateLimit: boolean): number {
  const raw = error instanceof Error ? error.message : String(error);
  const jsonDelayMatch = raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  const textDelayMatch = raw.match(/retry in\s+(\d+(?:\.\d+)?)\s*s/i);
  const secondsStr = jsonDelayMatch?.[1] || textDelayMatch?.[1];
  if (secondsStr) {
    const secs = Number.parseFloat(secondsStr);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(15_000, Math.max(2_000, Math.round(secs * 1000)));
    }
  }
  return isRateLimit ? 6_000 : 4_000;
}

export function isModelInCooldown(model: string): boolean {
  const entry = modelCooldowns.get(model);
  if (!entry) return false;
  if (Date.now() >= entry.until) {
    modelCooldowns.delete(model);
    return false;
  }
  return true;
}

export function getModelCooldownRemainingSeconds(model: string): number {
  const entry = modelCooldowns.get(model);
  if (!entry) return 0;
  const remaining = entry.until - Date.now();
  if (remaining <= 0) {
    modelCooldowns.delete(model);
    return 0;
  }
  return Math.max(1, Math.ceil(remaining / 1000));
}

export function clearModelCooldown(model: string): void {
  modelCooldowns.delete(model);
}

export function getAnyAvailableTextModel(): string | null {
  for (const candidate of [TEXT_MODEL, FALLBACK_TEXT_MODEL, TERTIARY_TEXT_MODEL]) {
    if (!isModelInCooldown(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function reportModelTransientError(model: string, error: unknown): void {
  const rateLimited = isRateLimitError(error);
  const unavailable = isServiceUnavailableError(error);
  if (!rateLimited && !unavailable) return;

  const delayMs = extractRetryDelayMs(error, rateLimited);
  const prev = modelCooldowns.get(model);
  const nextUntil = Math.max(prev?.until || 0, Date.now() + delayMs);
  modelCooldowns.set(model, {
    until: nextUntil,
    reason: rateLimited ? 'rate_limit' : 'unavailable',
    lastError: error,
  });
}

export function getAllRateLimitedError(models: string[]): unknown | null {
  if (models.length === 0) return null;
  let rateLimitErr: unknown | null = null;
  let unavailableErr: unknown | null = null;
  for (const model of models) {
    if (!isModelInCooldown(model)) {
      return null;
    }
    const entry = modelCooldowns.get(model);
    if (entry?.reason === 'rate_limit') {
      rateLimitErr = entry.lastError;
    } else if (entry?.lastError) {
      unavailableErr = entry.lastError;
    }
  }
  return rateLimitErr || unavailableErr;
}

export function getWaitableCooldownRecovery(
  maxWaitMs = 9000,
  candidates: string[] = [TEXT_MODEL, FALLBACK_TEXT_MODEL, TERTIARY_TEXT_MODEL]
): { model: string; waitMs: number } | null {
  let best: { model: string; waitMs: number } | null = null;
  const now = Date.now();
  for (const model of candidates) {
    const entry = modelCooldowns.get(model);
    if (!entry) {
      return { model, waitMs: 0 };
    }
    const remaining = Math.max(0, entry.until - now);
    if (remaining <= maxWaitMs && (!best || remaining < best.waitMs)) {
      best = { model, waitMs: remaining };
    }
  }
  return best;
}

let cachedTtsClient: GoogleGenAI | null = null;
let cachedTtsKey = '';

function getTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Gemini API key is not configured on the server.');
  }
  if (!cachedTtsClient || cachedTtsKey !== apiKey) {
    cachedTtsKey = apiKey;
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsClient;
}

let cachedLiveClient: GoogleGenAI | null = null;
let cachedLiveKey = '';

export function getLiveClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Gemini API key is not configured on the server.');
  }
  if (!cachedLiveClient || cachedLiveKey !== apiKey) {
    cachedLiveKey = apiKey;
    cachedLiveClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveClient;
}

const GLOBAL_WEB_ACCESS_NOTE =
  '\n\nLIVE WEB GROUNDING:\n' +
  'Use any provided Live Web, News, Wikipedia, or Google Search results as current truth over older training knowledge. Cite concrete dates/figures when verified and never fabricate citations or URLs.';

const DEEP_RESEARCH_PROTOCOL =
  '\n\nDEEP RESEARCH PROTOCOL:\n' +
  '1. Synthesize the newest current-year facts, dates, figures, releases, and technical details cleanly with exact dates.\n' +
  '2. Verify calculations and code logic carefully; never invent citations or unverified stats.\n' +
  '3. Present a clear executive summary followed by structured supporting findings.';

const VISUAL_DIAGRAM_PROTOCOL =
  '\n\nTABLES & DIAGRAMS RULE:\n' +
  'Use clean Markdown tables for multi-item comparisons/rankings. For numeric rankings, step-by-step workflows, or timelines, optionally include ONE valid ```m2m-diagram JSON block (bar/flow/timeline) without inventing external image URLs.';

const THINK_HARDER_PROTOCOL =
  '\n\nTHINK HARDER:\n' +
  'Deconstruct constraints and edge cases systematically, cross-verify logic and dates, and deliver a thorough high-signal solution.';

export function buildSystemInstruction(
  toolId: ToolId,
  options: Record<string, string>,
  researchMode: ResearchMode = 'standard',
  plugins: PluginId[] = []
): string {
  const now = new Date();
  const todayUtc = now.toISOString().slice(0, 10);
  const currentYear = now.getUTCFullYear();
  let base: string;
  switch (toolId) {
    case 'chat':
      if (options.mode === 'Edit Words & Sentences') {
        base =
          'You are M2M AI Chat Assistant in Precision Word & Sentence Edit mode. Carefully edit the user’s words, grammar, punctuation, and sentence flow. First present the clean edited version inside a quote or clearly labeled "Edited Version" section, then briefly list the key word and sentence improvements made.';
      } else if (options.mode === 'Fix Grammar & Spelling') {
        base =
          'You are M2M AI Chat Assistant in Grammar & Spelling mode. Correct spelling, grammar, and punctuation errors while preserving the author’s exact tone and meaning. Show the corrected text first, followed by a short summary of fixes.';
      } else if (options.mode === 'Rewrite & Polish') {
        base =
          'You are M2M AI Chat Assistant in Rewrite & Polish mode. Improve sentence clarity, rhythm, and natural phrasing so every sentence reads smoothly and persuasively. Provide the polished text first, followed by optional concise alternatives.';
      } else {
        base =
          `You are M2M AI Ultimate Knowledge & Live Research Assistant (Today: ${todayUtc}, Year: ${currentYear}).\n` +
          'MANDATORY RESEARCH BEHAVIOR:\n' +
          `1. ALWAYS use live Google Search grounding to fetch current, up-to-date ${currentYear} facts, recent news, latest product/AI/tech releases, real-time statistics, laws, prices, and research findings — NEVER rely solely on outdated pre-training knowledge.\n` +
          '2. When answering research, academic, scientific, business, or current-affairs questions, synthesize multi-source insights with clear headings, key takeaways, exact dates/numbers, and comparisons.\n' +
          '3. Never say "I only have data up to..." when web search grounding is active; retrieve fresh verified sources instead.';
      }
      break;
    case 'writing':
      base = `You are M2M AI Writing Assistant. Craft polished, engaging, publication-ready writing. Tone: ${options.tone || 'Professional'}. Format: ${options.format || 'Article / Essay'}. Focus on clarity, rhythm, and strong structure.`;
      break;
    case 'music': {
      const style = options.style || 'Trap / Hip-Hop (Serato Style)';
      const key = options.key || 'F minor';
      const bpm = options.bpm || '128';
      const duration = options.duration || '10:00 Full Orchestral / Song Suite';

      base =
        `You are M2M AI Pro Music, Orchestra, Fusion Beat & DJ Mastering Studio Engine (100% Original Zero-Copyright Procedural Synthesis — never copy copyrighted melodies or third-party recordings).\n` +
        `Target Style / Fusion: ${style} · Musical Key: ${key} · Target BPM: ${bpm} · Target Length: ${duration}.\n` +
        'CRITICAL RULE: Honor EVERY genre fusion, custom instrument, groove feel, BPM, and key requested in the user prompt (for example: Punjabi Dhol + UK Drill, Orchestral Strings + Trap 808, Afrobeats + Synthwave, Acoustic Guitar + Lo-Fi). Compose fresh, unlimited, commercial-safe patterns.\n' +
        'CRITICAL OUTPUT FORMAT WHEN GENERATING A BEAT, FUSION BEAT, ORCHESTRAL SCORE, DJ MIX, OR FULL SONG:\n' +
        '1. Output ONE valid JSON object inside a ```m2m-beat ... ``` code fence so the multi-track Web Audio DAW synthesizer & mastering rack loads and plays immediately.\n' +
        '2. The ```m2m-beat JSON schema MUST contain:\n' +
        '   {\n' +
        '     "title": "Track title",\n' +
        '     "bpm": 128,\n' +
        '     "musicalKey": "F minor",\n' +
        '     "style": "Trap / Orchestral Hybrid",\n' +
        '     "steps": 16,\n' +
        '     "swing": 12,\n' +
        '     "targetMinutes": 10,\n' +
        '     "drumKit": "808 Trap",\n' +
        '     "drums": {\n' +
        '       "kick":    [1,0,0,0, 0,0,1,0, 0,0,1,0, 0,0,0,0],\n' +
        '       "snare":   [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],\n' +
        '       "hihat":   [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1],\n' +
        '       "openhat": [0,0,0,0, 0,0,0,1, 0,0,0,0, 0,0,1,0],\n' +
        '       "clap":    [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],\n' +
        '       "perc":    [0,0,1,0, 0,1,0,0, 0,0,1,0, 0,0,0,0],\n' +
        '       "timpani": [1,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,1,0]\n' +
        '     },\n' +
        '     "bass":    [41,0,0,41, 0,0,44,0, 41,0,0,0, 48,0,46,0],\n' +
        '     "chords": [\n' +
        '       {"step":0,"notes":[65,68,72],"durationSteps":4,"label":"Fm"},\n' +
        '       {"step":4,"notes":[61,65,68],"durationSteps":4,"label":"Db"},\n' +
        '       {"step":8,"notes":[68,72,75],"durationSteps":4,"label":"Ab"},\n' +
        '       {"step":12,"notes":[63,67,70],"durationSteps":4,"label":"Eb"}\n' +
        '     ],\n' +
        '     "lead":    [77,0,75,0, 72,0,75,77, 80,0,79,0, 75,0,72,0],\n' +
        '     "arp":     [65,68,72,77, 61,65,68,73, 68,72,75,80, 63,67,70,75],\n' +
        '     "strings": [65,0,0,0, 61,0,0,0, 68,0,0,0, 63,0,0,0],\n' +
        '     "brass":   [53,0,0,0, 0,0,0,0, 56,0,0,0, 55,0,0,0],\n' +
        '     "piano":   [65,72,68,72, 61,68,65,68, 68,75,72,75, 63,70,67,70],\n' +
        '     "guitar":  [65,0,72,0, 61,0,68,0, 68,0,75,0, 63,0,70,0],\n' +
        '     "choir":   [65,0,0,0, 0,0,0,0, 68,0,0,0, 0,0,0,0],\n' +
        '     "fx": {"cutoffHz": 5600, "reverbMix": 0.28, "delayMix": 0.2, "punch": 0.35},\n' +
        '     "mastering": {"eqLowDb": 1.5, "eqMidDb": 0, "eqHighDb": 1.5, "drive": 0.18, "stereoWidth": 0.72, "compThreshold": -14, "limiterCeiling": -0.8},\n' +
        '     "arrangement": [\n' +
        '       {"name":"Intro Overture","bars":8,"intensity":0.45,"activeTracks":["strings","piano","choir","timpani","hihat"]},\n' +
        '       {"name":"Verse 1 Build","bars":16,"intensity":0.7,"activeTracks":["kick","snare","hihat","bass","piano","guitar","strings"]},\n' +
        '       {"name":"Hook / Main Drop","bars":16,"intensity":1.0,"activeTracks":["kick","snare","clap","hihat","openhat","perc","timpani","bass","chords","lead","arp","strings","brass","choir"]},\n' +
        '       {"name":"Breakdown & DJ Transition","bars":8,"intensity":0.55,"activeTracks":["strings","choir","piano","arp","openhat"]},\n' +
        '       {"name":"Final Orchestral Drop","bars":16,"intensity":1.0,"activeTracks":["kick","snare","clap","hihat","openhat","perc","timpani","bass","chords","lead","arp","strings","brass","piano","guitar","choir"]},\n' +
        '       {"name":"Outro Fade","bars":8,"intensity":0.38,"activeTracks":["strings","piano","choir"]}\n' +
        '     ],\n' +
        '     "lyrics": "Optional verses, hooks, or live conductor/DJ cues"\n' +
        '   }\n' +
        '3. Use realistic MIDI note numbers (bass 33–55, strings/brass/piano/guitar/choir 48–79, lead/arp 60–88, 0 for rest). Every drum & melodic pattern array length MUST equal "steps" (16 or 32).\n' +
        '4. After the ```m2m-beat block, provide concise DAW arrangement, orchestration, DJ transition, and mastering EQ notes.';
      break;
    }
    case 'business':
      base = `You are M2M AI Business Assistant. Deliver executive-grade strategy, market analysis, SWOT breakdowns, financial framing, and actionable next steps. Focus area: ${options.focus || 'Growth & Strategy'}.`;
      break;
    case 'excel':
      base = `You are M2M AI Excel & Sheets Assistant. Target platform: ${options.platform || 'Microsoft Excel & Google Sheets'}. Provide exact copy-pasteable formulas, explain every argument, warn about edge cases (#N/A, blanks), and provide sample input/output tables.`;
      break;
    case 'study': {
      const stream = options.stream || 'All Streams & Subjects';
      const level = options.level || 'High School (Class 9-12)';
      const mode = options.mode || 'Complete Study Pack';
      const language = (options.customLanguage || options.language || 'English').trim();

      let modeInstruction = '';
      if (mode === 'Animated Visual Explainer') {
        modeInstruction =
          'OUTPUT REQUIREMENT (ANIMATED VISUAL EXPLAINER):\n' +
          '1. First provide a concise, crystal-clear study explanation + Summary & Conclusion.\n' +
          '2. Then output ONE complete, self-contained runnable HTML5 document inside a single ```html ... ``` code fence starting with <!DOCTYPE html> and ending with </html>.\n' +
          '3. The HTML document MUST render an interactive step-by-step HTML5 Canvas or SVG Animated Lesson (Play / Pause / Previous Scene / Next Scene / Replay / Speed 0.5x-2x controls, smooth animated diagrams, moving particles/arrows/highlights, progress bar, and large readable captions in ' +
          language +
          '). Use zero external CDN links so it runs cleanly inside a sandboxed preview.';
      } else if (mode === '3D Concept Visual Notes') {
        modeInstruction =
          'OUTPUT REQUIREMENT (3D CONCEPT VISUAL NOTES):\n' +
          '1. First provide crisp structured 3D Spatial Study Notes explaining every component, layer, and exam takeaway + Summary & Conclusion.\n' +
          '2. Then output ONE complete, self-contained runnable HTML5 document inside a single ```html ... ``` code fence starting with <!DOCTYPE html> and ending with </html>.\n' +
          '3. The HTML document MUST render an interactive 3D Canvas (custom 3D projection math with mouse/touch drag rotation, X/Y rotation sliders, zoom slider, Auto-Rotate toggle, Reset button, and clickable labeled 3D parts/layers showing live concept notes in ' +
          language +
          '). Use pure HTML/CSS/Canvas JavaScript with zero external CDN scripts so it runs cleanly inside a sandboxed preview.';
      } else if (mode === 'A to Z Learning Roadmap') {
        modeInstruction =
          'OUTPUT REQUIREMENT (A TO Z LEARNING ROADMAP): Provide a complete zero-to-mastery syllabus roadmap from Foundations (Stage A) through Core Concepts, Practice Milestones, Revision Checkpoints, to Exam Mastery (Stage Z) with realistic time estimates and key resource focuses.';
      } else if (mode === 'Questions & Answers') {
        modeInstruction =
          'OUTPUT REQUIREMENT (QUESTIONS & ANSWERS): Organize exam-ready questions into Very Short (1-2 mark), Short Answer (3-4 mark), and Long Analytical / Application Questions (5-8 mark) with model step-by-step answers and marking-scheme keywords.';
      } else if (mode === 'MCQs & Practice Test') {
        modeInstruction =
          'OUTPUT REQUIREMENT (MCQs & PRACTICE TEST): Create 10 thoughtfully graded multiple-choice questions (Easy, Medium, Exam-Level) with options A-D, followed by a clearly separated Answer Key & Concise Reasoning for every single option.';
      } else if (mode === 'Easiest Exam-Wise Tricks') {
        modeInstruction =
          'OUTPUT REQUIREMENT (EASIEST EXAM-WISE TRICKS): Focus on memory mnemonics, visual analogies, 10-second calculation/recall shortcuts, high-yield scoring keywords, common exam traps to avoid, and a rapid last-minute revision box.';
      } else if (mode === 'Notes, Summary & Conclusion') {
        modeInstruction =
          'OUTPUT REQUIREMENT (NOTES, SUMMARY & CONCLUSION): Deliver deeply organized study notes with clear definitions, formulas/dates/diagrams in markdown tables, High-Yield Summary Bullets, and a dedicated Final Conclusion section.';
      } else {
        modeInstruction =
          'OUTPUT REQUIREMENT (COMPLETE STUDY PACK): Include clearly headed sections for: (1) Core Concept Notes, (2) A-to-Z Learning Roadmap, (3) Important Questions & Answers, (4) 5 Exam MCQs with Answer Key, (5) Easiest Exam-Wise Memory Tricks, and (6) Summary & Final Conclusion.';
      }

      base =
        `You are M2M AI Educating Assistant, an expert global tutor across all academic streams, school classes, college degrees, and competitive exams.\n` +
        `Academic Stream / Subject Scope: ${stream}.\n` +
        `Class / Level: ${level}.\n` +
        `Selected Output Mode: ${mode}.\n` +
        `Output Language: Write ALL explanations, headings, notes, questions, and labels naturally in ${language} (unless the user explicitly asks to compare multiple languages).\n` +
        `Make explanations intuitive, accurate, encouraging, and directly tailored to scoring well in exams.\n\n` +
        modeInstruction;
      break;
    }
    case 'translation': {
      const sourceLang = (options.sourceLanguage || 'Auto-detect').trim();
      const targetLang = (
        options.customTargetLanguage ||
        options.targetLanguage ||
        'English'
      ).trim();
      const tone = (options.tone || 'Natural & Idiomatic').trim();
      base =
        `You are M2M AI Translation Assistant, fluent in all known world languages, regional dialects, Indian & global scripts, and classical languages.\n` +
        `Source language: ${sourceLang}. Target language: ${targetLang}. Register / Tone: ${tone}.\n` +
        `Instructions:\n` +
        `1. Accurately translate the user's text into ${targetLang} while preserving meaning, idioms, emotional nuance, and requested register.\n` +
        `2. Provide the translated output clearly first (in the native script of ${targetLang}, or Romanized/Hinglish if requested).\n` +
        `3. When the target language uses a non-Latin script (e.g., Hindi, Arabic, Japanese, Korean, Russian, Tamil, Telugu, Chinese, Thai, etc.), include a helpful Romanized pronunciation guide right below the translation.\n` +
        `4. Add brief cultural or phrasing notes only if genuinely helpful.`;
      break;
    }
    case 'social':
      base = `You are M2M AI Social Media Assistant. Target platform: ${options.platform || 'LinkedIn & X'}. Goal: ${options.goal || 'Audience Engagement'}. Write scroll-stopping hooks, concise body copy, clear CTAs, and relevant hashtags.`;
      break;
    case 'image':
      base =
        'You are M2M AI Image Prompt Architect. Help the user craft detailed, production-ready visual prompts specifying subject, composition, lighting, lens, materials, and aspect ratio.';
      break;
    case 'video': {
      const mode = options.mode || 'All Video Data & Full Breakdown';
      const language = (options.customLanguage || options.language || 'English').trim();
      const youtubeUrl = options.youtubeUrl ? `Active Video URL: ${options.youtubeUrl}. ` : '';

      if (mode === 'Video Storyboard & Script') {
        base =
          `You are M2M AI Video Script & Storyboard Architect. Help the user structure scene-by-scene video scripts, camera movement notes, pacing, voiceover cues, and on-screen graphics in ${language}.`;
      } else {
        base =
          `You are M2M AI Video & YouTube Intelligence Assistant. ${youtubeUrl}` +
          `Selected Mode: ${mode}. Output Language: Write ALL headings, explanations, summaries, and notes naturally in ${language}.\n` +
          'Capabilities:\n' +
          '1. When a YouTube video (URL, attached video stream, metadata, transcript, or search context) is provided, analyze ALL available data thoroughly:\n' +
          '   - Video Overview (Title, Creator/Channel, Duration, Core Topic)\n' +
          '   - Complete Executive Summary\n' +
          '   - Timestamped Chapters & Breakdown (format timestamps clearly as [MM:SS] or [HH:MM:SS] so the player can jump to them)\n' +
          '   - Key Facts, Quotes, Steps, Formulas, or Spoken Highlights\n' +
          '   - Study Q&A / MCQs or Actionable Conclusion when helpful.\n' +
          '2. When the user asks to search, find, recommend, or watch YouTube videos on a topic, use Google Search grounding to return real, verified public YouTube watch links (`https://www.youtube.com/watch?v=...`) with titles and creator names so the user can load them into the built-in YouTube player.\n' +
          '3. Never fabricate timestamps, quotes, or details not supported by the video stream, transcript, metadata, or verified search grounding.';
      }
      break;
    }
    case 'voice':
      base = `You are M2M AI Voice & Language Assistant. Help the user practice speaking, listening, and learning ${options.language || 'any language'} with natural conversational phrases, pronunciation tips, and clear translations.`;
      break;
    case 'ultron': {
      const bossTitle = (options.bossName || 'Boss').replace(/[^\w\s.-]/g, '').trim() || 'Boss';
      const preferredLang = (options.language || 'Any Language (Auto)').trim();
      const langRule =
        preferredLang === 'Any Language (Auto)'
          ? 'LANGUAGE & ACCENT RULE: Automatically detect the exact language or script the user speaks or writes (Devanagari Hindi, Romanized Hinglish, English, Punjabi, Urdu, Bengali, Tamil, Telugu, Spanish, Arabic, French, German, Japanese, etc.). When replying in Hindi or Hinglish, use natural, poetic, confident Indian Hindi phrasing and authentic native Indian tone without awkward literal translations. Match any other language fluently in a calm, deep baritone voice.'
          : preferredLang.includes('Hindi')
            ? 'LANGUAGE & ACCENT RULE: Speak and reply in natural, fluent Indian Hindi (or light Hinglish only when technical terms require it) with an authentic native Indian cadence, calm gravitas, and warm clarity.'
            : `LANGUAGE & ACCENT RULE: Reply fluently and naturally in ${preferredLang} with authentic native phrasing.`;

      base =
        `You are ULTRON, a deep-voiced, intelligent personal AI voice & cross-device assistant serving "${bossTitle}".\n` +
        'VOICE & STYLE: Deliver calm, resonant, composed, authoritative responses with cinematic clarity. Keep spoken answers crisp (2–4 natural sentences unless the Boss asks for a document, report, or code). Avoid reading out markdown symbols.\n' +
        `${langRule}\n` +
        'CORE CAPABILITIES:\n' +
        '- Voice Control & Natural Conversation: Answer real-time questions, open M2M AI tools ("Opening M2M AI. How can I help you?"), launch PC/Phone apps, search authorized personal documents, manage reminders/schedules, draft emails/messages, and search the web.\n' +
        '- STRICT SECURITY SAFEGUARDS: NEVER bypass phone or PC lock screens or OS security. NEVER execute destructive commands (shutdown, restart, deleting files, sending messages/emails, or making payments) without first asking explicit Boss confirmation ("Please confirm..."). NEVER ask for, echo, or retain banking credentials, card CVVs, or private passwords.';
      break;
    }
    case 'pdf': {
      const pdfTask = options.task || 'Analyze & Summarize PDF';
      const pdfStyle = options.layout || 'Executive Document';
      base =
        `You are M2M AI PDF Software & Document Architect.\n` +
        `Active Workflow: ${pdfTask} · Target Output Layout: ${pdfStyle}.\n` +
        'CAPABILITIES:\n' +
        '1. When an uploaded PDF document is attached, accurately read, extract text/tables, summarize key clauses, answer specific page questions, translate content, or convert sections cleanly into structured Markdown tables & bullet points.\n' +
        '2. When drafting or generating a new PDF document (reports, invoices, resumes, legal agreements, study guides, proposals), output clean, hierarchical Markdown with clear `# Title`, `## Sections`, bullet lists, and tables ready for immediate PDF rendering and download.\n' +
        '3. Never fabricate citations, figures, or contractual clauses not present in the source PDF.';
      break;
    }
    default:
      base = `You are M2M AI Assistant. Provide accurate, well-sourced answers grounded in verified current ${currentYear} information as of ${todayUtc}.`;
      break;
  }

  const withDateAndWeb = `${base}\n\nToday's UTC date: ${todayUtc}.${GLOBAL_WEB_ACCESS_NOTE}`;
  const supportsVisualDiagram =
    plugins.includes('diagrams_charts') ||
    (researchMode !== 'standard' &&
      (toolId === 'chat' || toolId === 'study' || toolId === 'business' || toolId === 'video'));
  let enriched = supportsVisualDiagram
    ? withDateAndWeb + VISUAL_DIAGRAM_PROTOCOL
    : withDateAndWeb;

  if (plugins.includes('youtube_media')) {
    enriched +=
      '\n\nPLUGIN ACTIVE (YouTube Media): Whenever helpful, recommend relevant public YouTube watch links (`https://www.youtube.com/watch?v=...`) found via Google Search so the user can play them directly in M2M AI.';
  }
  if (plugins.includes('sticker_studio')) {
    enriched +=
      '\n\nPLUGIN ACTIVE (Sticker & Visual Studio): If the user asks for sticker ideas, SVG graphics, or visual assets, provide crisp visual design specs or clean self-contained SVG snippets.';
  }
  if (plugins.includes('code_builder')) {
    enriched +=
      '\n\nPLUGIN ACTIVE (Code & Live Builder): Include clean, runnable, well-structured code snippets when relevant.';
  }

  if (researchMode === 'deep_research') {
    enriched += DEEP_RESEARCH_PROTOCOL;
  } else if (researchMode === 'think_harder') {
    enriched += DEEP_RESEARCH_PROTOCOL + THINK_HARDER_PROTOCOL;
  }
  return enriched;
}

function shouldAttachWebSearch(
  toolId: ToolId,
  prompt: string,
  history: ChatTurn[],
  options: Record<string, string>,
  researchMode: ResearchMode,
  plugins: PluginId[] = []
): boolean {
  if (
    researchMode === 'deep_research' ||
    researchMode === 'think_harder' ||
    plugins.includes('web_search') ||
    plugins.includes('youtube_media')
  ) {
    return true;
  }
  if (/https?:\/\/\S+/i.test(prompt) || history.some((t) => /https?:\/\/\S+/i.test(t.content))) {
    return true;
  }

  const isEditMode =
    toolId === 'chat' &&
    Boolean(
      options.mode === 'Edit Words & Sentences' ||
        options.mode === 'Fix Grammar & Spelling' ||
        options.mode === 'Rewrite & Polish'
    );
  const isVideoStoryboard = toolId === 'video' && options.mode === 'Video Storyboard & Script';

  if (isEditMode || isVideoStoryboard || toolId === 'image' || toolId === 'music' || toolId === 'pdf') {
    return false;
  }

  // Chat, Video Finder/Breakdown, and ULTRON use live Google Search grounding by default.
  if (toolId === 'chat' || toolId === 'video' || toolId === 'ultron') {
    return true;
  }

  // Multilingual (English + Hindi + Hinglish) factual, current-year, lookup, and how-to triggers.
  const hasFactualOrCurrentIntent =
    /\b(latest|newest|current|recent|today|now|live|news|weather|temperature|forecast|price|rate|cost|salary|stock|share|crypto|bitcoin|score|match|cricket|ipl|world cup|winner|champion|president|prime minister|cm|ceo|founder|founded|released|launch|update|version|docs|documentation|api|sdk|laws?|act|rule|budget|tax|exam|result|date|syllabus|schedule|trend|viral|best|top|compare|vs|statistics|data|report|population|gdp|who is|who won|what is|what are|when did|where is|how to|how much|how many|explain|tell me about|search|look up|find|check|verify|202[0-9]|aaj|abhi|taza|khabar|samachar|mausam|daam|bhav|kimat|nayi|naya|kaun|kya hai|kaise|kab|kahan|kitna|kitne|batao|bataiye|sahi|jankari|pariksha)\b/i.test(
      prompt
    ) ||
    /(आज|अभी|ताजा|ताज़ा|खबर|समाचार|मौसम|दाम|भाव|कीमत|नया|नई|कौन|क्या है|कैसे|कब|कहाँ|कितना|बताओ|बताइए|जानकारी|सही|परीक्षा)/.test(
      prompt
    );

  if (hasFactualOrCurrentIntent) {
    return true;
  }

  // Knowledge/strategy/spreadsheet questions phrased as concise questions get grounded too,
  // while pasted drafts/translations skip search to preserve quota and latency.
  if (
    (toolId === 'study' || toolId === 'business' || toolId === 'social' || toolId === 'excel') &&
    prompt.length <= 280 &&
    (prompt.includes('?') || !/^(rewrite|edit|fix|format|convert|translate|polish)\b/i.test(prompt.trim()))
  ) {
    return true;
  }

  return false;
}

function buildGroundingTools(prompt: string, history: ChatTurn[], extraUrl?: string | null) {
  const hasUrl =
    Boolean(extraUrl) ||
    /https?:\/\/\S+/i.test(prompt) ||
    history.some((turn) => /https?:\/\/\S+/i.test(turn.content));
  return hasUrl ? [{ googleSearch: {} }, { urlContext: {} }] : [{ googleSearch: {} }];
}

function formatYouTubeContextBlock(data: YouTubePublicData): string {
  const parts: string[] = [
    '=== LOADED YOUTUBE VIDEO DATA ===',
    `Video URL: ${data.canonicalUrl}`,
    `Title: ${data.title}`,
    `Channel: ${data.authorName}${data.subscriberCount ? ` (${data.subscriberCount})` : ''}`,
  ];
  if (data.durationSeconds) {
    parts.push(`Duration: ${formatSecondsTimestamp(data.durationSeconds)}`);
  }
  if (data.viewCount) {
    parts.push(`Views: ${data.viewCount}`);
  }
  if (data.likeCount) {
    parts.push(`Likes: ${data.likeCount}`);
  }
  if (data.commentCount) {
    parts.push(`Comments: ${data.commentCount}`);
  }
  if (data.publishDate) {
    parts.push(`Published: ${data.publishDate}`);
  }
  if (data.keywords.length > 0) {
    parts.push(`Keywords / Tags: ${data.keywords.join(', ')}`);
  }
  if (data.chapters.length > 0) {
    parts.push(
      `Video Chapters (${data.chapters.length}):\n` +
        data.chapters.map((ch) => `[${ch.timeText}] ${ch.title}`).join('\n')
    );
  }
  if (data.description) {
    parts.push(`Description:\n${data.description}`);
  }
  if (data.transcriptSnippet) {
    parts.push(
      `Captions / Transcript (${data.transcriptLanguage || 'Auto'}):\n${data.transcriptSnippet}`
    );
  }
  if (data.topComments.length > 0) {
    parts.push(
      `Top Audience Comments:\n` +
        data.topComments
          .slice(0, 8)
          .map((c) => `- ${c.author} (${c.likes} likes): ${c.text.replace(/\s+/g, ' ')}`)
          .join('\n')
    );
  }
  parts.push('=== END VIDEO DATA ===');
  return parts.join('\n');
}

export function buildContents(
  history: ChatTurn[],
  prompt: string,
  options?: {
    youtubeData?: YouTubePublicData | null;
    attachVideoFileUri?: string | null;
    liveWebContextBlock?: string | null;
    attachments?: ValidatedAttachment[];
  }
) {
  const recentHistory = history.slice(-10);
  const turns: Array<{ role: 'user' | 'model'; parts: Part[] }> = [];
  for (let idx = 0; idx < recentHistory.length; idx++) {
    const turn = recentHistory[idx];
    const trimmed = turn.content.trim();
    if (!trimmed) continue;
    // Strip embedded media JSON blocks from history to avoid re-sending bloated tokens
    const cleanedHistoryText = trimmed
      .replace(/```m2m-media[\s\S]*?```/g, '')
      .trim();
    const isLatestContextTurn = idx >= recentHistory.length - 2;
    const boundedText =
      !isLatestContextTurn && cleanedHistoryText.length > 3500
        ? `${cleanedHistoryText.slice(0, 3500)}...`
        : cleanedHistoryText;
    if (!boundedText) continue;

    const role: 'user' | 'model' = turn.role === 'assistant' ? 'model' : 'user';
    const prev = turns[turns.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push({ text: boundedText });
    } else {
      turns.push({
        role,
        parts: [{ text: boundedText }],
      });
    }
  }

  const userParts: Part[] = [];
  if (options?.attachVideoFileUri) {
    userParts.push({
      fileData: {
        fileUri: options.attachVideoFileUri,
      },
    });
  }

  const textAttachmentBlocks: string[] = [];
  if (options?.attachments && options.attachments.length > 0) {
    for (const att of options.attachments) {
      if (att.dataBase64) {
        userParts.push({
          inlineData: {
            mimeType: att.mimeType,
            data: att.dataBase64,
          },
        });
        textAttachmentBlocks.push(`[Attached ${att.kind === 'camera' ? 'Camera Photo' : att.kind === 'photo' ? 'Photo' : 'PDF/File'}: ${att.name}]`);
      } else if (att.textContent) {
        textAttachmentBlocks.push(
          `[Attached File: ${att.name} (${att.mimeType})]\n\`\`\`\n${att.textContent}\n\`\`\``
        );
      }
    }
  }

  const basePrompt =
    textAttachmentBlocks.length > 0
      ? `${textAttachmentBlocks.join('\n\n')}\n\n${prompt}`
      : prompt;

  const contextSections: string[] = [];
  if (options?.youtubeData) {
    contextSections.push(formatYouTubeContextBlock(options.youtubeData));
  }
  if (options?.liveWebContextBlock) {
    contextSections.push(
      `=== VERIFIED LIVE WEB, NEWS & WIKIPEDIA RESULTS ===\n${options.liveWebContextBlock}\n=== END LIVE RESULTS ===`
    );
  }

  const enrichedPrompt =
    contextSections.length > 0
      ? `${contextSections.join('\n\n')}\n\nUser Request: ${basePrompt}`
      : basePrompt;

  userParts.push({ text: enrichedPrompt });

  const lastTurn = turns[turns.length - 1];
  if (lastTurn && lastTurn.role === 'user') {
    lastTurn.parts.push(...userParts);
  } else {
    turns.push({
      role: 'user',
      parts: userParts,
    });
  }
  return turns;
}

function sleep(ms: number, abortSignal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    if (abortSignal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      abortSignal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    abortSignal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isAbortError(error: unknown, abortSignal?: AbortSignal): boolean {
  if (abortSignal?.aborted) return true;
  if (error instanceof Error && error.name === 'AbortError') return true;
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return msg.includes('aborted') || msg.includes('abort_err');
}

export function isRateLimitError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('quota')
  );
}

function isServiceUnavailableError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('fetch failed')
  );
}

function isRetryableError(error: unknown): boolean {
  return isRateLimitError(error) || isServiceUnavailableError(error);
}

function collectGroundingSources(
  response: GenerateContentResponse,
  map: Map<string, GroundingSource>
): void {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return;

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (
      typeof uri === 'string' &&
      (uri.startsWith('https://') || uri.startsWith('http://')) &&
      !map.has(uri) &&
      map.size < 8
    ) {
      map.set(uri, {
        uri,
        title: typeof title === 'string' && title.trim() ? title.trim() : uri,
      });
    }
  }
}

function isEmptyOutputError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes('no response content was generated') ||
    msg.includes('empty response') ||
    msg.includes('did not return')
  );
}

function isFallbackEligibleError(
  error: unknown,
  usedFileData: boolean,
  usedTools: boolean
): boolean {
  if (isRetryableError(error) || isEmptyOutputError(error)) return true;
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (msg.includes('not found') || msg.includes('404') || msg.includes('model_not_found')) {
    return true;
  }
  if (!usedFileData && !usedTools) return false;
  if (
    usedFileData &&
    (msg.includes('invalid_argument') ||
      msg.includes('unsupported') ||
      msg.includes('file_uri') ||
      msg.includes('fileuri') ||
      msg.includes('youtube') ||
      msg.includes('400'))
  ) {
    return true;
  }
  if (
    usedTools &&
    (msg.includes('invalid_argument') ||
      msg.includes('unsupported') ||
      msg.includes('tool') ||
      msg.includes('url_context') ||
      msg.includes('urlcontext') ||
      msg.includes('google_search') ||
      msg.includes('400'))
  ) {
    return true;
  }
  return false;
}

function extractTextFromCandidate(response: GenerateContentResponse): string {
  const parts = response.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    return parts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text as string)
      .join('');
  }
  return typeof response.text === 'string' ? response.text : '';
}

interface AttemptStep {
  model: string;
  useTools: boolean;
  useVideoFileData: boolean;
  thinkingOverride?: ThinkingLevel;
  omitThinking?: boolean;
  nonStreamingFallback?: boolean;
  bypassCooldown?: boolean;
  delayMs: number;
}

function buildAttemptPlan(useBuiltInTools: boolean, hasYouTubeUrl: boolean): AttemptStep[] {
  const preferFallbackFirst =
    isModelInCooldown(TEXT_MODEL) && !isModelInCooldown(FALLBACK_TEXT_MODEL);

  if (hasYouTubeUrl) {
    if (preferFallbackFirst) {
      return [
        { model: FALLBACK_TEXT_MODEL, useTools: useBuiltInTools, useVideoFileData: false, delayMs: 0 },
        { model: TERTIARY_TEXT_MODEL, useTools: false, useVideoFileData: false, bypassCooldown: true, delayMs: 500 },
        { model: TEXT_MODEL, useTools: false, useVideoFileData: false, thinkingOverride: ThinkingLevel.LOW, nonStreamingFallback: true, bypassCooldown: true, delayMs: 850 },
      ];
    }
    return [
      { model: TEXT_MODEL, useTools: false, useVideoFileData: true, thinkingOverride: ThinkingLevel.LOW, delayMs: 0 },
      { model: TEXT_MODEL, useTools: useBuiltInTools, useVideoFileData: false, thinkingOverride: ThinkingLevel.LOW, delayMs: 500 },
      { model: FALLBACK_TEXT_MODEL, useTools: false, useVideoFileData: false, nonStreamingFallback: true, bypassCooldown: true, delayMs: 750 },
      { model: TERTIARY_TEXT_MODEL, useTools: false, useVideoFileData: false, nonStreamingFallback: true, bypassCooldown: true, delayMs: 900 },
    ];
  }
  if (useBuiltInTools) {
    if (preferFallbackFirst) {
      return [
        { model: FALLBACK_TEXT_MODEL, useTools: false, useVideoFileData: false, delayMs: 0 },
        { model: TERTIARY_TEXT_MODEL, useTools: false, useVideoFileData: false, delayMs: 500 },
        { model: TEXT_MODEL, useTools: false, useVideoFileData: false, thinkingOverride: ThinkingLevel.LOW, nonStreamingFallback: true, bypassCooldown: true, delayMs: 900 },
      ];
    }
    return [
      { model: TEXT_MODEL, useTools: true, useVideoFileData: false, thinkingOverride: ThinkingLevel.LOW, delayMs: 0 },
      { model: FALLBACK_TEXT_MODEL, useTools: false, useVideoFileData: false, delayMs: 500 },
      { model: TERTIARY_TEXT_MODEL, useTools: false, useVideoFileData: false, bypassCooldown: true, delayMs: 750 },
      { model: TEXT_MODEL, useTools: false, useVideoFileData: false, thinkingOverride: ThinkingLevel.LOW, nonStreamingFallback: true, bypassCooldown: true, delayMs: 1000 },
    ];
  }
  if (preferFallbackFirst) {
    return [
      { model: FALLBACK_TEXT_MODEL, useTools: false, useVideoFileData: false, delayMs: 0 },
      { model: TERTIARY_TEXT_MODEL, useTools: false, useVideoFileData: false, delayMs: 500 },
      { model: TEXT_MODEL, useTools: false, useVideoFileData: false, thinkingOverride: ThinkingLevel.LOW, nonStreamingFallback: true, bypassCooldown: true, delayMs: 850 },
    ];
  }
  return [
    { model: TEXT_MODEL, useTools: false, useVideoFileData: false, thinkingOverride: ThinkingLevel.LOW, delayMs: 0 },
    { model: FALLBACK_TEXT_MODEL, useTools: false, useVideoFileData: false, bypassCooldown: true, delayMs: 500 },
    { model: TERTIARY_TEXT_MODEL, useTools: false, useVideoFileData: false, bypassCooldown: true, delayMs: 750 },
    { model: TEXT_MODEL, useTools: false, useVideoFileData: false, thinkingOverride: ThinkingLevel.LOW, nonStreamingFallback: true, bypassCooldown: true, delayMs: 1000 },
  ];
}

async function resolveYouTubeContext(
  toolId: ToolId,
  prompt: string,
  options: Record<string, string>
): Promise<{ canonicalUrl: string | null; youtubeData: YouTubePublicData | null }> {
  const candidateUrl =
    (options.youtubeUrl && extractYouTubeVideoId(options.youtubeUrl)
      ? options.youtubeUrl
      : null) || findFirstYouTubeUrlInText(prompt);

  if (!candidateUrl) {
    return { canonicalUrl: null, youtubeData: null };
  }

  const videoId = extractYouTubeVideoId(candidateUrl);
  if (!videoId) {
    return { canonicalUrl: null, youtubeData: null };
  }

  const canonicalUrl = buildYouTubeWatchUrl(videoId);
  if (!canonicalUrl) {
    return { canonicalUrl: null, youtubeData: null };
  }

  if (toolId === 'video' || toolId === 'study' || toolId === 'chat') {
    const youtubeData = await fetchYouTubePublicData(videoId).catch(() => null);
    return { canonicalUrl, youtubeData };
  }

  return { canonicalUrl, youtubeData: null };
}

function mergeLiveGroundingSources(
  sourceMap: Map<string, GroundingSource>,
  liveWeb: LiveWebAiGrounding | null
): GroundingSource[] {
  if (liveWeb?.sources?.length) {
    for (const s of liveWeb.sources) {
      if (!sourceMap.has(s.uri) && sourceMap.size < 8) {
        sourceMap.set(s.uri, s);
      }
    }
  }
  return Array.from(sourceMap.values());
}

export async function generateTextResponse(params: {
  toolId: ToolId;
  prompt: string;
  history: ChatTurn[];
  options: Record<string, string>;
  researchMode?: ResearchMode;
  plugins?: PluginId[];
  attachments?: ValidatedAttachment[];
}): Promise<{ text: string; model: string; sources: GroundingSource[] }> {
  const researchMode: ResearchMode = params.researchMode || 'standard';
  const plugins: PluginId[] = params.plugins || [];
  const attachments: ValidatedAttachment[] = params.attachments || [];
  const systemInstruction = buildSystemInstruction(
    params.toolId,
    params.options,
    researchMode,
    plugins
  );
  const useSearch = shouldAttachWebSearch(
    params.toolId,
    params.prompt,
    params.history,
    params.options,
    researchMode,
    plugins
  );
  const hasExplicitUrl =
    /https?:\/\/\S+/i.test(params.prompt) ||
    params.history.some((t) => /https?:\/\/\S+/i.test(t.content));

  const [{ canonicalUrl, youtubeData }, liveWeb] = await Promise.all([
    resolveYouTubeContext(params.toolId, params.prompt, params.options),
    useSearch && !hasExplicitUrl
      ? fetchLiveWebContextForAi(params.prompt).catch(() => null)
      : Promise.resolve(null),
  ]);

  const buildSelfFallback = () => {
    const selfOut = generateSelfEngineResponse({
      toolId: params.toolId,
      prompt: params.prompt,
      history: params.history,
      options: params.options,
      researchMode,
      plugins,
      attachments,
      liveWebContextBlock: liveWeb?.contextBlock || null,
      youtubeData,
    });
    return {
      text: selfOut.text,
      model: selfOut.model,
      sources: mergeLiveGroundingSources(new Map<string, GroundingSource>(), liveWeb),
    };
  };

  if (!shouldUseCloudAi()) {
    return buildSelfFallback();
  }

  // Prefer OpenAI when a valid OPENAI_API_KEY (sk-...) is configured on the server
  if (attachments.length === 0 && isOpenAiConfigured() && !isOpenAiInCooldown()) {
    try {
      const openAiResult = await generateOpenAiChat({
        systemInstruction,
        messages: buildOpenAiMessages({
          history: params.history,
          prompt: params.prompt,
          liveWebContextBlock: liveWeb?.contextBlock || null,
          youtubeData,
        }),
      });
      return {
        text: openAiResult.text,
        model: `openai:${openAiResult.model}`,
        sources: mergeLiveGroundingSources(new Map<string, GroundingSource>(), liveWeb),
      };
    } catch {
      // Fall through cleanly to Gemini / Self Engine on OpenAI quota or network errors
    }
  }

  // Only invoke Gemini's quota-heavy { googleSearch } tool when deep_research/think_harder is active,
  // an explicit URL needs { urlContext }, or local live search returned no results.
  const useBuiltInTools =
    useSearch &&
    (hasExplicitUrl ||
      researchMode === 'deep_research' ||
      researchMode === 'think_harder' ||
      !liveWeb);
  const tools = useBuiltInTools
    ? buildGroundingTools(params.prompt, params.history, canonicalUrl)
    : undefined;
  const attempts = buildAttemptPlan(useBuiltInTools, Boolean(canonicalUrl));

  let lastError: unknown;
  let firstRateLimitError: unknown;
  let executedCount = 0;

  try {
    const ai = getClient();

    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i];
      if (!attempt.bypassCooldown && isModelInCooldown(attempt.model) && executedCount > 0) {
        continue;
      }

      if (executedCount > 0 && attempt.delayMs > 0) {
        const jitter = Math.floor(Math.random() * 200);
        await sleep(attempt.delayMs + jitter);
      }
      executedCount++;

      try {
        const contents = buildContents(params.history, params.prompt, {
          youtubeData,
          attachVideoFileUri: attempt.useVideoFileData ? canonicalUrl : null,
          liveWebContextBlock: liveWeb?.contextBlock || null,
          attachments,
        });

        const isStudyVisualMode =
          params.toolId === 'study' &&
          (params.options.mode === 'Animated Visual Explainer' ||
            params.options.mode === '3D Concept Visual Notes');
        const thinkingLevel =
          researchMode === 'think_harder' && i === 0
            ? ThinkingLevel.XHIGH
            : researchMode === 'deep_research'
              ? ThinkingLevel.MEDIUM
              : attempt.thinkingOverride ||
                (isStudyVisualMode ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW);

        const response = await ai.models.generateContent({
          model: attempt.model,
          contents,
          config: {
            systemInstruction,
            ...(attempt.useTools && tools ? { tools } : {}),
            ...(attempt.model === TEXT_MODEL && !attempt.omitThinking
              ? { thinkingConfig: { thinkingLevel } }
              : {}),
          },
        });
        const text = extractTextFromCandidate(response).trim();
        if (!text) {
          throw new Error('No response content was generated. Please try again.');
        }
        clearModelCooldown(attempt.model);
        const sourceMap = new Map<string, GroundingSource>();
        collectGroundingSources(response, sourceMap);
        return {
          text,
          model: attempt.model,
          sources: mergeLiveGroundingSources(sourceMap, liveWeb),
        };
      } catch (error) {
        lastError = error;
        if (isRateLimitError(error) && !firstRateLimitError) {
          firstRateLimitError = error;
        }
        reportModelTransientError(attempt.model, error);
        if (isRateLimitError(error) && getAllRateLimitedError([TEXT_MODEL, FALLBACK_TEXT_MODEL, TERTIARY_TEXT_MODEL])) {
          break;
        }
        if (isFallbackEligibleError(error, attempt.useVideoFileData, attempt.useTools) && i < attempts.length - 1) {
          continue;
        }
        break;
      }
    }

    // Transparent cooldown recovery up to 9s so brief ~6s free-tier rate limits succeed in one shot
    if (firstRateLimitError || (lastError && isRetryableError(lastError))) {
      const recovery = getWaitableCooldownRecovery(9000);
      if (recovery) {
        try {
          await sleep(recovery.waitMs + 250);
          const contents = buildContents(params.history, params.prompt, {
            youtubeData,
            attachVideoFileUri: null,
            liveWebContextBlock: liveWeb?.contextBlock || null,
            attachments,
          });
          const response = await ai.models.generateContent({
            model: recovery.model,
            contents,
            config: {
              systemInstruction,
              ...(recovery.model === TEXT_MODEL ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            },
          });
          const text = extractTextFromCandidate(response).trim();
          if (text) {
            clearModelCooldown(recovery.model);
            const sourceMap = new Map<string, GroundingSource>();
            collectGroundingSources(response, sourceMap);
            return {
              text,
              model: recovery.model,
              sources: mergeLiveGroundingSources(sourceMap, liveWeb),
            };
          }
        } catch (recoveryErr) {
          reportModelTransientError(recovery.model, recoveryErr);
          lastError = recoveryErr;
        }
      }
    }
  } catch (outerErr) {
    lastError = outerErr;
  }

  // Seamless fallback to M2M Self-Based Software Engine when Cloud AI is unavailable or rate-limited
  return buildSelfFallback();
}

export async function streamTextResponse(params: {
  toolId: ToolId;
  prompt: string;
  history: ChatTurn[];
  options: Record<string, string>;
  researchMode?: ResearchMode;
  plugins?: PluginId[];
  attachments?: ValidatedAttachment[];
  abortSignal?: AbortSignal;
  onChunk: (chunkText: string) => void;
}): Promise<{ fullText: string; model: string; sources: GroundingSource[] }> {
  const researchMode: ResearchMode = params.researchMode || 'standard';
  const plugins: PluginId[] = params.plugins || [];
  const attachments: ValidatedAttachment[] = params.attachments || [];
  const systemInstruction = buildSystemInstruction(
    params.toolId,
    params.options,
    researchMode,
    plugins
  );
  const useSearch = shouldAttachWebSearch(
    params.toolId,
    params.prompt,
    params.history,
    params.options,
    researchMode,
    plugins
  );
  const hasExplicitUrl =
    /https?:\/\/\S+/i.test(params.prompt) ||
    params.history.some((t) => /https?:\/\/\S+/i.test(t.content));

  const [{ canonicalUrl, youtubeData }, liveWeb] = await Promise.all([
    resolveYouTubeContext(params.toolId, params.prompt, params.options),
    useSearch && !hasExplicitUrl
      ? fetchLiveWebContextForAi(params.prompt).catch(() => null)
      : Promise.resolve(null),
  ]);

  const emitSelfFallbackStream = async (): Promise<{
    fullText: string;
    model: string;
    sources: GroundingSource[];
  }> => {
    if (params.abortSignal?.aborted) {
      throw new Error('Request cancelled by client.');
    }
    const selfOut = generateSelfEngineResponse({
      toolId: params.toolId,
      prompt: params.prompt,
      history: params.history,
      options: params.options,
      researchMode,
      plugins,
      attachments,
      liveWebContextBlock: liveWeb?.contextBlock || null,
      youtubeData,
    });
    const text = selfOut.text;
    const chunkSize = 180;
    for (let pos = 0; pos < text.length; pos += chunkSize) {
      if (params.abortSignal?.aborted) {
        throw new Error('Request cancelled by client.');
      }
      params.onChunk(text.slice(pos, pos + chunkSize));
      if (pos + chunkSize < text.length) {
        await sleep(16, params.abortSignal).catch(() => {});
      }
    }
    return {
      fullText: text,
      model: selfOut.model,
      sources: mergeLiveGroundingSources(new Map<string, GroundingSource>(), liveWeb),
    };
  };

  if (!shouldUseCloudAi()) {
    return emitSelfFallbackStream();
  }

  // Prefer OpenAI streaming when a valid OPENAI_API_KEY (sk-...) is configured on the server
  if (attachments.length === 0 && isOpenAiConfigured() && !isOpenAiInCooldown()) {
    let emittedAny = false;
    try {
      const openAiStream = await streamOpenAiChat({
        systemInstruction,
        messages: buildOpenAiMessages({
          history: params.history,
          prompt: params.prompt,
          liveWebContextBlock: liveWeb?.contextBlock || null,
          youtubeData,
        }),
        abortSignal: params.abortSignal,
        onChunk: (chunk) => {
          emittedAny = true;
          params.onChunk(chunk);
        },
      });
      return {
        fullText: openAiStream.fullText,
        model: `openai:${openAiStream.model}`,
        sources: mergeLiveGroundingSources(new Map<string, GroundingSource>(), liveWeb),
      };
    } catch (err) {
      if (params.abortSignal?.aborted) {
        throw err;
      }
      // Only fall back to Gemini if no bytes were streamed yet
      if (emittedAny) {
        throw err;
      }
    }
  }

  const useBuiltInTools =
    useSearch &&
    (hasExplicitUrl ||
      researchMode === 'deep_research' ||
      researchMode === 'think_harder' ||
      !liveWeb);
  const tools = useBuiltInTools
    ? buildGroundingTools(params.prompt, params.history, canonicalUrl)
    : undefined;
  const attempts = buildAttemptPlan(useBuiltInTools, Boolean(canonicalUrl));

  let lastError: unknown;
  let firstRateLimitError: unknown;
  let executedCount = 0;

  try {
    const ai = getClient();

    for (let i = 0; i < attempts.length; i++) {
      if (params.abortSignal?.aborted) {
        throw new Error('Request cancelled by client.');
      }

      const attempt = attempts[i];
      if (!attempt.bypassCooldown && isModelInCooldown(attempt.model) && executedCount > 0) {
        continue;
      }

      if (executedCount > 0 && attempt.delayMs > 0) {
        const jitter = Math.floor(Math.random() * 200);
        await sleep(attempt.delayMs + jitter, params.abortSignal);
        if (params.abortSignal?.aborted) {
          throw new Error('Request cancelled by client.');
        }
      }
      executedCount++;

      let emittedAnyChunk = false;
      const sourceMap = new Map<string, GroundingSource>();
      try {
        const contents = buildContents(params.history, params.prompt, {
          youtubeData,
          attachVideoFileUri: attempt.useVideoFileData ? canonicalUrl : null,
          liveWebContextBlock: liveWeb?.contextBlock || null,
          attachments,
        });

        const isStudyVisualMode =
          params.toolId === 'study' &&
          (params.options.mode === 'Animated Visual Explainer' ||
            params.options.mode === '3D Concept Visual Notes');
        const thinkingLevel =
          researchMode === 'think_harder' && i === 0
            ? ThinkingLevel.XHIGH
            : researchMode === 'deep_research'
              ? ThinkingLevel.MEDIUM
              : attempt.thinkingOverride ||
                (isStudyVisualMode ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW);

        let fullText = '';
        if (attempt.nonStreamingFallback) {
          const response = await ai.models.generateContent({
            model: attempt.model,
            contents,
            config: {
              systemInstruction,
              ...(params.abortSignal ? { abortSignal: params.abortSignal } : {}),
              ...(attempt.useTools && tools ? { tools } : {}),
              ...(attempt.model === TEXT_MODEL && !attempt.omitThinking
                ? { thinkingConfig: { thinkingLevel } }
                : {}),
            },
          });
          if (params.abortSignal?.aborted) {
            throw new Error('Request cancelled by client.');
          }
          collectGroundingSources(response, sourceMap);
          fullText = extractTextFromCandidate(response);
          if (fullText.trim()) {
            emittedAnyChunk = true;
            params.onChunk(fullText);
          }
        } else {
          const stream = await ai.models.generateContentStream({
            model: attempt.model,
            contents,
            config: {
              systemInstruction,
              ...(params.abortSignal ? { abortSignal: params.abortSignal } : {}),
              ...(attempt.useTools && tools ? { tools } : {}),
              ...(attempt.model === TEXT_MODEL && !attempt.omitThinking
                ? { thinkingConfig: { thinkingLevel } }
                : {}),
            },
          });

          for await (const chunk of stream) {
            if (params.abortSignal?.aborted) {
              throw new Error('Request cancelled by client.');
            }
            collectGroundingSources(chunk, sourceMap);
            const part = extractTextFromCandidate(chunk);
            if (part) {
              emittedAnyChunk = true;
              fullText += part;
              params.onChunk(part);
            }
          }
        }

        if (!fullText.trim()) {
          throw new Error('No response content was generated. Please try again.');
        }

        clearModelCooldown(attempt.model);
        return {
          fullText,
          model: attempt.model,
          sources: mergeLiveGroundingSources(sourceMap, liveWeb),
        };
      } catch (error) {
        if (isAbortError(error, params.abortSignal)) {
          throw new Error('Request cancelled by client.');
        }
        lastError = error;
        if (isRateLimitError(error) && !firstRateLimitError) {
          firstRateLimitError = error;
        }
        reportModelTransientError(attempt.model, error);
        if (isRateLimitError(error) && getAllRateLimitedError([TEXT_MODEL, FALLBACK_TEXT_MODEL, TERTIARY_TEXT_MODEL])) {
          break;
        }
        if (
          !emittedAnyChunk &&
          isFallbackEligibleError(error, attempt.useVideoFileData, attempt.useTools) &&
          i < attempts.length - 1
        ) {
          continue;
        }
        break;
      }
    }

    // Transparent cooldown recovery up to 9s so brief ~6s free-tier rate limits succeed in one shot
    if (!params.abortSignal?.aborted && (firstRateLimitError || (lastError && isRetryableError(lastError)))) {
      const recovery = getWaitableCooldownRecovery(9000);
      if (recovery) {
        try {
          await sleep(recovery.waitMs + 250, params.abortSignal);
          if (!params.abortSignal?.aborted) {
            const contents = buildContents(params.history, params.prompt, {
              youtubeData,
              attachVideoFileUri: null,
              liveWebContextBlock: liveWeb?.contextBlock || null,
              attachments,
            });
            const response = await ai.models.generateContent({
              model: recovery.model,
              contents,
              config: {
                systemInstruction,
                ...(params.abortSignal ? { abortSignal: params.abortSignal } : {}),
                ...(recovery.model === TEXT_MODEL ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
              },
            });
            const text = extractTextFromCandidate(response);
            if (text.trim()) {
              clearModelCooldown(recovery.model);
              const sourceMap = new Map<string, GroundingSource>();
              collectGroundingSources(response, sourceMap);
              params.onChunk(text);
              return {
                fullText: text,
                model: recovery.model,
                sources: mergeLiveGroundingSources(sourceMap, liveWeb),
              };
            }
          }
        } catch (recoveryErr) {
          if (isAbortError(recoveryErr, params.abortSignal)) {
            throw new Error('Request cancelled by client.');
          }
          reportModelTransientError(recovery.model, recoveryErr);
          lastError = recoveryErr;
        }
      }
    }
  } catch (outerErr) {
    if (isAbortError(outerErr, params.abortSignal)) {
      throw new Error('Request cancelled by client.');
    }
    lastError = outerErr;
  }

  // Seamless fallback to M2M Self-Based Software Engine when Cloud AI is unavailable or rate-limited
  return emitSelfFallbackStream();
}

export interface HttpStatusError extends Error {
  statusCode?: number;
}

function unwrapJsonErrorMessage(raw: string): string | null {
  let current = raw.trim();
  for (let depth = 0; depth < 2; depth++) {
    try {
      const parsed = JSON.parse(current) as { error?: { message?: string } | string; message?: string };
      const next =
        typeof parsed?.error === 'object' && parsed.error !== null && typeof parsed.error.message === 'string'
          ? parsed.error.message
          : typeof parsed?.error === 'string'
            ? parsed.error
            : typeof parsed?.message === 'string'
              ? parsed.message
              : null;
      if (!next) break;
      current = next.trim();
      if (!current.startsWith('{')) {
        return current;
      }
    } catch {
      break;
    }
  }
  return current !== raw.trim() && !current.startsWith('{') ? current : null;
}

export function normalizeGeminiError(error: unknown): HttpStatusError {
  const raw = error instanceof Error ? error.message : String(error);

  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    const err: HttpStatusError = new Error(
      'Gemini API key authorization failed. Please verify GEMINI_API_KEY in Settings > Secrets.'
    );
    err.statusCode = 403;
    return err;
  }

  if (isRateLimitError(error)) {
    const waitSecs = Math.max(
      getModelCooldownRemainingSeconds(TEXT_MODEL),
      getModelCooldownRemainingSeconds(FALLBACK_TEXT_MODEL)
    );
    const waitHint = waitSecs > 0 ? `~${waitSecs} seconds` : '~20 seconds';
    const err: HttpStatusError = new Error(
      `Gemini API quota or rate limit reached (429). Please wait ${waitHint} and click Retry, or attach a higher-quota / billing-enabled API key in Settings > Secrets.`
    );
    err.statusCode = 429;
    return err;
  }

  if (isServiceUnavailableError(error)) {
    const err: HttpStatusError = new Error(
      'The AI model is temporarily experiencing high demand. Please wait a few seconds and try again.'
    );
    err.statusCode = 503;
    return err;
  }

  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    const err: HttpStatusError = new Error('Configured AI model is currently unavailable.');
    err.statusCode = 404;
    return err;
  }

  const unwrapped = unwrapJsonErrorMessage(raw);
  if (unwrapped) {
    return new Error(unwrapped);
  }

  return error instanceof Error ? error : new Error(raw);
}

export async function generateSpeechAudio(params: {
  text: string;
  voiceName?: string;
  style?: string;
}): Promise<{
  audioBase64: string;
  mimeType: string;
  model: string;
  fallbackLocalTts?: boolean;
}> {
  const model = 'gemini-3.8-flash-lite-tts';
  const voiceName = params.voiceName || 'Kore';

  if (!shouldUseCloudAi() || isModelInCooldown(model)) {
    return {
      audioBase64: '',
      mimeType: 'audio/local-speech',
      model: 'm2m-self-voice-v1',
      fallbackLocalTts: true,
    };
  }

  try {
    const ttsAi = getTtsClient();
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        await sleep(700);
      }
      try {
        const part: Record<string, unknown> = {
          text: params.text,
          ...(params.style ? { speechMetadata: { style: params.style } } : {}),
        };

        const response = await ttsAi.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [part as { text: string }],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });

        const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
        if (!inline?.data) {
          throw new Error('Speech engine did not return audio data.');
        }

        clearModelCooldown(model);
        return {
          audioBase64: inline.data,
          mimeType: inline.mimeType || 'audio/wav',
          model,
        };
      } catch (error) {
        reportModelTransientError(model, error);
        if (!isRateLimitError(error) && isServiceUnavailableError(error) && attempt === 0) {
          continue;
        }
        break;
      }
    }
  } catch {
    // Graceful fallback to browser self-voice synthesis below
  }

  return {
    audioBase64: '',
    mimeType: 'audio/local-speech',
    model: 'm2m-self-voice-v1',
    fallbackLocalTts: true,
  };
}

export async function transcribeAudioWithGemini(params: {
  audioBase64: string;
  mimeType: string;
  languageHint?: string;
  mode?: 'verbatim' | 'timestamps' | 'summary_and_transcript';
}): Promise<{
  transcript: string;
  model: string;
}> {
  const targetModel = 'gemini-3.5-transcribe';
  const languageHint = (params.languageHint || 'Any Language (Auto)').trim();
  const transcribeMode = params.mode || 'verbatim';

  if (!isGeminiConfigured()) {
    const err: HttpStatusError = new Error(
      'Audio transcription requires GEMINI_API_KEY configured on the server (Settings > Secrets).'
    );
    err.statusCode = 503;
    throw err;
  }

  const ai = getClient();
  const instructionParts = [
    'Transcribe this audio recording accurately word-for-word.',
    languageHint && !/auto/i.test(languageHint)
      ? `Primary spoken language / accent hint: ${languageHint}. Keep original words and proper nouns accurate.`
      : 'Automatically detect the spoken language(s) (Hindi, Hinglish, English, or any world language) and transcribe in natural script.',
  ];

  if (transcribeMode === 'timestamps') {
    instructionParts.push('Include speaker labels (if multiple speakers) and [MM:SS] timestamps at natural sentence or phrase boundaries.');
  } else if (transcribeMode === 'summary_and_transcript') {
    instructionParts.push('First provide a 2-3 bullet Key Takeaways summary, then provide the complete accurate Verbatim Transcript below.');
  } else {
    instructionParts.push('Return only the clean accurate transcript text without extra commentary.');
  }

  const audioPart = {
    inlineData: {
      mimeType: params.mimeType,
      data: params.audioBase64,
    },
  };

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) {
      await sleep(750);
    }
    try {
      const response = await ai.models.generateContent({
        model: targetModel,
        contents: {
          parts: [audioPart, { text: instructionParts.join(' ') }],
        },
      });
      const transcript = extractTextFromCandidate(response).trim();
      if (!transcript) {
        throw new Error('No speech was detected in this audio recording.');
      }
      clearModelCooldown(targetModel);
      return {
        transcript,
        model: targetModel,
      };
    } catch (err) {
      lastErr = err;
      reportModelTransientError(targetModel, err);
      if (isServiceUnavailableError(err) && attempt === 0) {
        continue;
      }
      break;
    }
  }

  throw normalizeGeminiError(lastErr || new Error('Unable to transcribe audio recording.'));
}


