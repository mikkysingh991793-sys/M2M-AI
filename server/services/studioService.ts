import fs from 'node:fs';
import path from 'node:path';
import type { AuthenticatedUser } from '../middleware/auth.ts';
import type { ValidatedAttachment, ValidatedStudioAiRequest } from '../validation.ts';
import {
  resolveEntitlementsFromPlan,
  type StudioEntitlements,
} from '../../shared/studioProject.ts';
import {
  generateSpeechAudio,
  generateTextResponse,
  isModelInCooldown,
  transcribeAudioWithGemini,
} from './geminiService.ts';
import {
  isGeminiConfigured,
  isXaiConfigured,
  shouldUseCloudAi,
} from './m2mSelfEngine.ts';
import {
  handleImageIntegrationRequest,
  handleVideoIntegrationRequest,
} from './mediaIntegrations.ts';

const BOOTSTRAP_ADMIN_EMAIL = 'mikkysingh991793@gmail.com';

interface FirebaseClientConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

let cachedFirebaseConfig: FirebaseClientConfig | null = null;

function getFirebaseConfig(): FirebaseClientConfig {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseClientConfig;
      cachedFirebaseConfig = parsed;
      return parsed;
    }
  } catch {
    // Ignore read error
  }
  return {};
}

const entitlementCache = new Map<string, { value: StudioEntitlements; expiresAt: number }>();

export async function getStudioEntitlements(
  user: AuthenticatedUser,
  rawIdToken?: string
): Promise<StudioEntitlements> {
  const emailLower = (user.email || '').trim().toLowerCase();
  if (emailLower === BOOTSTRAP_ADMIN_EMAIL) {
    return resolveEntitlementsFromPlan('enterprise', 'admin');
  }

  const cached = entitlementCache.get(user.uid);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  let plan = 'free';
  let role = 'user';

  const cfg = getFirebaseConfig();
  if (cfg.projectId && rawIdToken) {
    const dbId = cfg.firestoreDatabaseId || '(default)';
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(dbId)}/documents/users/${encodeURIComponent(user.uid)}`;
    try {
      const resp = await fetch(endpoint, {
        headers: {
          Authorization: `Bearer ${rawIdToken}`,
        },
        signal: AbortSignal.timeout(4000),
      });
      if (resp.ok) {
        const docJson = (await resp.json()) as {
          fields?: {
            plan?: { stringValue?: string };
            role?: { stringValue?: string };
          };
        };
        plan = docJson.fields?.plan?.stringValue || 'free';
        role = docJson.fields?.role?.stringValue || 'user';
      }
    } catch {
      // Safe fallback to free tier if Firestore REST check times out
    }
  }

  const resolved = resolveEntitlementsFromPlan(plan, role);
  entitlementCache.set(user.uid, {
    value: resolved,
    expiresAt: Date.now() + 60_000,
  });
  return resolved;
}

export interface StudioCapabilitiesStatus {
  geminiConfigured: boolean;
  cloudAiActive: boolean;
  xaiConfigured: boolean;
  aiTextReady: boolean;
  aiImageReady: boolean;
  aiTtsReady: boolean;
  aiTranscribeReady: boolean;
  aiVideoOmniConfigured: boolean;
  aiVideoFreeMotionReady: boolean;
  ffmpegWorkerMode: 'cdn_wasm_with_recorder_fallback';
  nativeTargets: Array<'web' | 'android' | 'windows_tauri'>;
  honestNotes: string[];
}

export function getStudioCapabilities(): StudioCapabilitiesStatus {
  const geminiReady = isGeminiConfigured();
  const cloudActive = shouldUseCloudAi();
  const xaiReady = isXaiConfigured();
  const omniCooldown = isModelInCooldown('gemini-omni-1.2-flash');

  const notes: string[] = [];
  if (!geminiReady) {
    notes.push(
      'GEMINI_API_KEY is not set on this server — AI Studio uses deterministic M2M Self Compositor & local WebAudio tools; cloud AI generation requires GEMINI_API_KEY.'
    );
  }
  if (!cloudActive && geminiReady) {
    notes.push('Server is currently in Self-Only engine mode (Admin setting); local tools remain active.');
  }
  if (!cloudActive || omniCooldown) {
    notes.push(
      'Cloud Omni video generation (gemini-omni-1.2-flash) is unavailable or cooling down; AI Video Creator automatically provides Free Motion Video + Storyboard rendering.'
    );
  } else {
    notes.push(
      'Cloud Omni video generation depends on your configured Gemini API key billing/model entitlement; Free Motion Video is always ready.'
    );
  }

  return {
    geminiConfigured: geminiReady,
    cloudAiActive: cloudActive,
    xaiConfigured: xaiReady,
    aiTextReady: true,
    aiImageReady: cloudActive || xaiReady,
    aiTtsReady: cloudActive && !isModelInCooldown('gemini-3.8-flash-lite-tts'),
    aiTranscribeReady: geminiReady && !isModelInCooldown('gemini-3.5-transcribe'),
    aiVideoOmniConfigured: cloudActive && !omniCooldown,
    aiVideoFreeMotionReady: true,
    ffmpegWorkerMode: 'cdn_wasm_with_recorder_fallback',
    nativeTargets: ['web', 'android', 'windows_tauri'],
    honestNotes: notes,
  };
}

export async function runStudioAiAssist(params: {
  request: ValidatedStudioAiRequest;
  entitlements: StudioEntitlements;
}): Promise<Record<string, unknown>> {
  const { request, entitlements } = params;
  const { action } = request;

  const imageAttachments: ValidatedAttachment[] =
    request.imageBase64 && request.imageMimeType
      ? [
          {
            name: 'studio-frame.png',
            kind: 'photo',
            mimeType: request.imageMimeType,
            dataBase64: request.imageBase64,
          },
        ]
      : [];

  if (action === 'ai_video') {
    if (request.videoEngine === 'gemini_omni' && entitlements.tier !== 'pro') {
      const err = new Error(
        'Cloud Gemini Omni video generation requires M2M Pro or Enterprise. Use Free Motion Video Engine anytime for free!'
      ) as Error & { statusCode?: number };
      err.statusCode = 403;
      throw err;
    }

    const result = await handleVideoIntegrationRequest({
      prompt: request.prompt,
      duration: request.videoDuration,
      aspectRatio: request.aspectRatio,
      resolution: request.videoResolution,
      engine: request.videoEngine,
      attachments: imageAttachments,
    });
    return { action, ok: true, result };
  }

  if (
    action === 'image_gen' ||
    action === 'image_edit' ||
    action === 'thumbnail' ||
    action === 'photo_enhance' ||
    action === 'bg_remove' ||
    action === 'object_remove'
  ) {
    let promptToSend = request.prompt;
    let mode: 'image' | 'sticker' | 'write_edit' = 'image';

    if (action === 'thumbnail') {
      promptToSend = `High-CTR bold YouTube / video thumbnail artwork, crisp contrast, clean negative space for title: ${request.prompt}`;
    } else if (action === 'photo_enhance') {
      mode = 'write_edit';
      promptToSend = `Enhance photo lighting, sharpness, dynamic range, and balanced color grading while preserving subject identity: ${request.prompt}`;
    } else if (action === 'bg_remove') {
      mode = 'sticker';
      promptToSend = `Isolate the main subject cleanly on a transparent cutout with crisp edges and soft halo: ${request.prompt}`;
    } else if (action === 'object_remove') {
      mode = 'write_edit';
      promptToSend = `Remove the unwanted distracting object${
        request.maskHint ? ` (mask region: ${request.maskHint})` : ''
      } and reconstruct clean natural background seamlessly: ${request.prompt}`;
    } else if (action === 'image_edit') {
      mode = 'write_edit';
    }

    const result = await handleImageIntegrationRequest({
      prompt: promptToSend,
      mode,
      engine: 'auto',
      aspectRatio: request.aspectRatio,
      style: request.style,
      preservePhoto: imageAttachments.length > 0,
      attachments: imageAttachments,
    });

    return { action, ok: true, result };
  }

  if (action === 'voiceover_tts') {
    const ttsOut = await generateSpeechAudio({
      text: request.prompt.slice(0, 2400),
      voiceName: request.voiceName,
      style: `Crisp studio narration in ${request.targetLanguage || 'English'}`,
    });
    return {
      action,
      ok: true,
      ...ttsOut,
    };
  }

  if (action === 'transcribe_audio') {
    if (!request.audioBase64 || !request.audioMimeType) {
      const err = new Error('Please upload or record an audio clip to generate timestamped subtitles.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 400;
      throw err;
    }
    const tr = await transcribeAudioWithGemini({
      audioBase64: request.audioBase64,
      mimeType: request.audioMimeType,
      languageHint: request.targetLanguage,
      mode: 'timestamps',
    });
    return {
      action,
      ok: true,
      ...tr,
    };
  }

  // Text / Planning Studio actions: captions, subtitles, translate_subtitles, script, editing_suggestions
  let textPrompt = request.prompt;
  if (action === 'captions') {
    textPrompt = `Generate 5 engaging social/video captions + relevant creator hashtags for: ${request.prompt}`;
  } else if (action === 'subtitles') {
    textPrompt = `Create clean timestamped SRT-style subtitle cues ([00:00] - [00:04] ...) for this video topic or script:\n${request.prompt}`;
  } else if (action === 'translate_subtitles') {
    textPrompt = `Translate the following subtitles cleanly into natural ${request.targetLanguage} while preserving exact [MM:SS] timestamps and concise timing:\n${request.prompt}`;
  } else if (action === 'script') {
    textPrompt = `Write a production-ready creator video script with Hook (0-5s), Visual B-Roll Cues, Voiceover Lines, and CTA for:\n${request.prompt}`;
  } else if (action === 'editing_suggestions') {
    textPrompt = `Analyze this M2M Studio project state and give 5 specific actionable color, audio mixing, pacing, and thumbnail composition improvements:\n${
      request.projectSummary || request.prompt
    }`;
  }

  const textRes = await generateTextResponse({
    toolId: 'studio',
    prompt: textPrompt,
    history: [],
    options: { style: request.style },
  });

  return {
    action,
    ok: true,
    text: textRes.text,
    model: textRes.model,
    sources: textRes.sources,
  };
}
