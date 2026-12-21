import {
  COUNTRY_CURRENCIES,
  VALID_PAYMENT_METHOD_IDS,
  type BillingCycleId,
  type PaymentMethodId,
} from '../shared/paymentsCatalog.ts';

export const VALID_TOOL_IDS = [
  'chat',
  'writing',
  'image',
  'video',
  'music',
  'business',
  'excel',
  'study',
  'translation',
  'social',
  'voice',
  'ultron',
  'browser',
  'pdf',
  'm2mtube',
  'studio',
  'storyverse',
  'accountant',
] as const;

export type ToolId = (typeof VALID_TOOL_IDS)[number];

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export type ResearchMode = 'standard' | 'deep_research' | 'think_harder';

export const VALID_PLUGIN_IDS = [
  'web_search',
  'diagrams_charts',
  'youtube_media',
  'sticker_studio',
  'code_builder',
] as const;

export type PluginId = (typeof VALID_PLUGIN_IDS)[number];

export interface ValidatedAttachment {
  name: string;
  kind: 'camera' | 'photo' | 'file';
  mimeType: string;
  dataBase64?: string;
  textContent?: string;
}

export interface ValidatedAiRequest {
  toolId: ToolId;
  prompt: string;
  history: ChatTurn[];
  options: Record<string, string>;
  researchMode: ResearchMode;
  plugins: PluginId[];
  attachments: ValidatedAttachment[];
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const ALLOWED_BINARY_MIME_PREFIXES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
const ALLOWED_TEXT_MIME_TYPES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/html',
  'text/css',
  'text/javascript',
  'application/json',
  'application/xml',
  'text/xml',
  'image/svg+xml',
]);

export function validateAttachmentsInput(
  raw: unknown
): { ok: true; attachments: ValidatedAttachment[] } | { ok: false; error: string } {
  if (raw === undefined) {
    return { ok: true, attachments: [] };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'Attachments must be an array.' };
  }
  if (raw.length > 5) {
    return { ok: false, error: 'You can attach up to 5 photos or files per message.' };
  }

  const attachments: ValidatedAttachment[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) {
      return { ok: false, error: 'Invalid attachment format.' };
    }
    const name =
      typeof item.name === 'string' && item.name.trim()
        ? item.name.replace(/[\r\n]+/g, ' ').trim().slice(0, 120)
        : 'attachment';
    const kind =
      item.kind === 'camera' || item.kind === 'photo' || item.kind === 'file'
        ? item.kind
        : 'file';
    const mimeType =
      typeof item.mimeType === 'string' ? item.mimeType.trim().toLowerCase().slice(0, 80) : '';

    if (typeof item.dataBase64 === 'string' && item.dataBase64.length > 0) {
      if (!ALLOWED_BINARY_MIME_PREFIXES.includes(mimeType)) {
        return { ok: false, error: `Unsupported binary attachment type: ${mimeType || 'unknown'}` };
      }
      const cleanBase64 = item.dataBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
      if (cleanBase64.length > 12_000_000 || !/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
        return { ok: false, error: `Attachment "${name}" exceeds the 9MB binary size limit or could not be decoded.` };
      }
      attachments.push({ name, kind, mimeType, dataBase64: cleanBase64 });
    } else if (typeof item.textContent === 'string') {
      const safeMime =
        ALLOWED_TEXT_MIME_TYPES.has(mimeType) || mimeType.startsWith('text/')
          ? mimeType
          : 'text/plain';
      attachments.push({
        name,
        kind,
        mimeType: safeMime,
        textContent: item.textContent.slice(0, 24000),
      });
    } else {
      return { ok: false, error: `Attachment "${name}" is empty.` };
    }
  }
  return { ok: true, attachments };
}

export function validatePluginsInput(raw: unknown): PluginId[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<PluginId>();
  for (const entry of raw.slice(0, 8)) {
    if (typeof entry === 'string' && VALID_PLUGIN_IDS.includes(entry as PluginId)) {
      valid.add(entry as PluginId);
    }
  }
  return Array.from(valid);
}

export function validateAiRequest(body: unknown): { ok: true; data: ValidatedAiRequest } | { ok: false; error: string } {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const rawToolId = body.toolId;
  if (typeof rawToolId !== 'string' || !VALID_TOOL_IDS.includes(rawToolId as ToolId)) {
    return { ok: false, error: 'Invalid or unsupported AI tool selected.' };
  }

  const rawPrompt = body.prompt;
  if (typeof rawPrompt !== 'string') {
    return { ok: false, error: 'Prompt must be a text string.' };
  }
  const prompt = rawPrompt.trim();
  if (prompt.length === 0) {
    return { ok: false, error: 'Please enter a prompt before sending.' };
  }
  if (prompt.length > 8000) {
    return { ok: false, error: 'Prompt exceeds the 8,000-character limit.' };
  }

  const history: ChatTurn[] = [];
  if (body.history !== undefined) {
    if (!Array.isArray(body.history)) {
      return { ok: false, error: 'Conversation history must be an array.' };
    }
    const sliced = body.history.slice(-20);
    for (const item of sliced) {
      if (!isPlainObject(item)) {
        return { ok: false, error: 'Invalid conversation turn format.' };
      }
      if (item.role !== 'user' && item.role !== 'assistant') {
        return { ok: false, error: 'Conversation turn role must be user or assistant.' };
      }
      if (typeof item.content !== 'string' || item.content.trim().length === 0 || item.content.length > 32000) {
        return { ok: false, error: 'Conversation turn content must be between 1 and 32,000 characters.' };
      }
      history.push({ role: item.role, content: item.content });
    }
  }

  const options: Record<string, string> = {};
  if (body.options !== undefined) {
    if (!isPlainObject(body.options)) {
      return { ok: false, error: 'Options must be a key-value object.' };
    }
    const entries = Object.entries(body.options).slice(0, 12);
    for (const [k, v] of entries) {
      if (typeof v === 'string' && k.length <= 40 && v.length <= 200) {
        options[k] = v.trim();
      }
    }
  }

  let researchMode: ResearchMode = 'standard';
  if (body.researchMode !== undefined) {
    if (
      body.researchMode !== 'standard' &&
      body.researchMode !== 'deep_research' &&
      body.researchMode !== 'think_harder'
    ) {
      return { ok: false, error: 'Research mode must be "standard", "deep_research", or "think_harder".' };
    }
    researchMode = body.researchMode;
  }

  const plugins = validatePluginsInput(body.plugins);
  const attachResult = validateAttachmentsInput(body.attachments);
  if (!attachResult.ok) {
    return attachResult;
  }

  return {
    ok: true,
    data: {
      toolId: rawToolId as ToolId,
      prompt,
      history,
      options,
      researchMode,
      plugins,
      attachments: attachResult.attachments,
    },
  };
}

export type PaidPlanTierId = 'basic' | 'pro' | 'enterprise';

export interface ValidatedCheckoutRequest {
  planId: PaidPlanTierId;
  billingCycle: BillingCycleId;
  countryCode: string;
  paymentMethod: PaymentMethodId;
  paymentReceivedConfirmed: boolean;
  paymentReference: string;
  autopayEnabled: boolean;
  autopayMandateRef: string;
  couponCode: string;
  isFirstTimeUser: boolean;
  useTrial29: boolean;
  nonRefundableAccepted: boolean;
}

const VALID_COUNTRY_CODES = new Set(COUNTRY_CURRENCIES.map((c) => c.countryCode));

export function validateCheckoutRequest(
  body: unknown
): { ok: true; data: ValidatedCheckoutRequest } | { ok: false; error: string } {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const {
    planId,
    billingCycle,
    countryCode,
    paymentMethod,
    paymentReceivedConfirmed,
    paymentReference,
    autopayEnabled,
    autopayMandateRef,
    couponCode,
    isFirstTimeUser,
    useTrial29,
    nonRefundableAccepted,
  } = body;
  if (planId !== 'basic' && planId !== 'pro' && planId !== 'enterprise') {
    return { ok: false, error: 'Plan must be "basic", "pro", or "enterprise".' };
  }
  if (billingCycle !== 'monthly' && billingCycle !== 'annual') {
    return { ok: false, error: 'Billing cycle must be either "monthly" or "annual".' };
  }

  const resolvedCountry = typeof countryCode === 'string' ? countryCode.trim().toUpperCase() : 'IN';
  if (!VALID_COUNTRY_CODES.has(resolvedCountry)) {
    return { ok: false, error: 'Unsupported country or currency selected.' };
  }

  const resolvedMethod =
    typeof paymentMethod === 'string' ? (paymentMethod.trim() as PaymentMethodId) : 'stripe_card';
  if (!VALID_PAYMENT_METHOD_IDS.includes(resolvedMethod)) {
    return { ok: false, error: 'Unsupported payment method selected.' };
  }

  const confirmed = Boolean(paymentReceivedConfirmed);
  const cleanRef =
    typeof paymentReference === 'string'
      ? paymentReference.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120)
      : '';
  const trial29 = Boolean(useTrial29);
  const acceptedNonRefundable = Boolean(nonRefundableAccepted);
  const autopay = trial29 ? true : autopayEnabled === undefined ? true : Boolean(autopayEnabled);
  const cleanMandateRef =
    typeof autopayMandateRef === 'string'
      ? autopayMandateRef.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120)
      : '';
  const cleanCoupon =
    typeof couponCode === 'string'
      ? couponCode.replace(/[^a-zA-Z0-9_-]/g, '').trim().toUpperCase().slice(0, 32)
      : '';
  const firstTime = isFirstTimeUser === undefined ? true : Boolean(isFirstTimeUser);

  if (trial29 && cleanCoupon) {
    return {
      ok: false,
      error: 'The ₹29 30-day starter trial cannot be combined with a coupon code.',
    };
  }

  if (trial29 && !acceptedNonRefundable) {
    return {
      ok: false,
      error: 'Please accept that the ₹29 starter charge is non-refundable and Autopay starts after 30 days.',
    };
  }

  if (confirmed && cleanRef.length < 3) {
    return {
      ok: false,
      error: 'Please enter your Transaction / UTR / Order Reference ID (at least 3 characters) to confirm payment received.',
    };
  }

  return {
    ok: true,
    data: {
      planId,
      billingCycle,
      countryCode: resolvedCountry,
      paymentMethod: resolvedMethod,
      paymentReceivedConfirmed: confirmed,
      paymentReference: cleanRef,
      autopayEnabled: autopay,
      autopayMandateRef: cleanMandateRef,
      couponCode: cleanCoupon,
      isFirstTimeUser: firstTime,
      useTrial29: trial29,
      nonRefundableAccepted: acceptedNonRefundable,
    },
  };
}


export const VALID_VOICE_NAMES = ['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'] as const;
export type VoiceName = (typeof VALID_VOICE_NAMES)[number];

export function validateTtsRequest(
  body: unknown
): { ok: true; text: string; voiceName: VoiceName; style?: string } | { ok: false; error: string } {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  if (typeof body.text !== 'string') {
    return { ok: false, error: 'Text must be a string.' };
  }
  const text = body.text.trim();
  if (text.length === 0) {
    return { ok: false, error: 'Please provide text to speak.' };
  }
  if (text.length > 2500) {
    return { ok: false, error: 'Speech text exceeds the 2,500-character limit.' };
  }

  let voiceName: VoiceName = 'Kore';
  if (typeof body.voiceName === 'string' && VALID_VOICE_NAMES.includes(body.voiceName as VoiceName)) {
    voiceName = body.voiceName as VoiceName;
  }

  const style =
    typeof body.style === 'string' && body.style.trim().length > 0
      ? body.style.trim().slice(0, 120)
      : undefined;

  return { ok: true, text, voiceName, style };
}

export function validateStripeSessionVerificationRequest(
  body: unknown
): { ok: true; sessionId: string } | { ok: false; error: string } {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const raw = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
  if (!/^cs_(test|live)_[a-zA-Z0-9]{8,200}$/.test(raw)) {
    return { ok: false, error: 'Invalid Stripe checkout session ID.' };
  }
  return { ok: true, sessionId: raw };
}

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp3',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/opus',
  'audio/flac',
]);

export function validateTranscribeRequest(body: unknown):
  | {
      ok: true;
      audioBase64: string;
      mimeType: string;
      languageHint?: string;
      mode: 'verbatim' | 'timestamps' | 'summary_and_transcript';
    }
  | { ok: false; error: string } {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const rawData = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
  const cleanBase64 = rawData.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!cleanBase64 || cleanBase64.length < 16) {
    return { ok: false, error: 'Please record audio or select a valid audio file first.' };
  }
  if (cleanBase64.length > 20_000_000 || !/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    return { ok: false, error: 'Audio recording exceeds the 15 MB limit or is invalid base64.' };
  }

  let mimeType =
    typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
  if (mimeType === 'audio/m4a' || mimeType === 'audio/x-m4a' || mimeType === 'video/mp4') {
    mimeType = 'audio/mp4';
  } else if (mimeType === 'audio/x-wav' || mimeType === 'audio/wave') {
    mimeType = 'audio/wav';
  } else if (mimeType === 'video/webm') {
    mimeType = 'audio/webm';
  } else if (mimeType === 'audio/mpeg') {
    mimeType = 'audio/mp3';
  }

  if (!ALLOWED_AUDIO_MIME_TYPES.has(mimeType)) {
    return { ok: false, error: `Unsupported audio format: ${mimeType || 'unknown'}` };
  }

  const languageHint =
    typeof body.languageHint === 'string' && body.languageHint.trim()
      ? body.languageHint.trim().slice(0, 80)
      : undefined;

  const mode =
    body.mode === 'timestamps' || body.mode === 'summary_and_transcript'
      ? body.mode
      : 'verbatim';

  return {
    ok: true,
    audioBase64: cleanBase64,
    mimeType,
    languageHint,
    mode,
  };
}

export const STUDIO_AI_ACTIONS = [
  'photo_enhance',
  'bg_remove',
  'object_remove',
  'image_gen',
  'image_edit',
  'thumbnail',
  'captions',
  'subtitles',
  'translate_subtitles',
  'script',
  'editing_suggestions',
  'voiceover_tts',
  'transcribe_audio',
  'ai_video',
] as const;

export type StudioAiAction = (typeof STUDIO_AI_ACTIONS)[number];

export interface ValidatedStudioAiRequest {
  action: StudioAiAction;
  prompt: string;
  aspectRatio: string;
  style: string;
  targetLanguage: string;
  voiceName: VoiceName;
  videoEngine: 'auto' | 'free_motion' | 'gemini_omni';
  videoDuration: string;
  videoResolution: string;
  imageBase64?: string;
  imageMimeType?: string;
  audioBase64?: string;
  audioMimeType?: string;
  maskHint?: string;
  projectSummary?: string;
}

export function validateStudioAiRequest(
  body: unknown
): { ok: true; data: ValidatedStudioAiRequest } | { ok: false; error: string } {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const rawAction = typeof body.action === 'string' ? body.action.trim() : '';
  if (!STUDIO_AI_ACTIONS.includes(rawAction as StudioAiAction)) {
    return { ok: false, error: 'Unsupported M2M Studio AI action.' };
  }
  const action = rawAction as StudioAiAction;

  const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (rawPrompt.length > 4000) {
    return { ok: false, error: 'Prompt exceeds 4,000 characters.' };
  }

  let imageBase64: string | undefined;
  let imageMimeType: string | undefined;
  if (typeof body.imageBase64 === 'string' && body.imageBase64.trim().length > 0) {
    const cleanImg = body.imageBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    if (cleanImg.length > 12_000_000 || !/^[A-Za-z0-9+/=]+$/.test(cleanImg)) {
      return { ok: false, error: 'Image attachment exceeds 9 MB limit or has invalid encoding.' };
    }
    const rawMime =
      typeof body.imageMimeType === 'string'
        ? body.imageMimeType.trim().toLowerCase()
        : 'image/png';
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(rawMime)) {
      return { ok: false, error: `Unsupported studio image MIME type: ${rawMime}` };
    }
    imageBase64 = cleanImg;
    imageMimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  }

  let audioBase64: string | undefined;
  let audioMimeType: string | undefined;
  if (typeof body.audioBase64 === 'string' && body.audioBase64.trim().length > 0) {
    const cleanAud = body.audioBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    if (cleanAud.length > 20_000_000 || !/^[A-Za-z0-9+/=]+$/.test(cleanAud)) {
      return { ok: false, error: 'Audio attachment exceeds 15 MB limit or has invalid encoding.' };
    }
    const rawMime =
      typeof body.audioMimeType === 'string'
        ? body.audioMimeType.split(';')[0].trim().toLowerCase()
        : 'audio/webm';
    const normalizedMime =
      rawMime === 'audio/mpeg'
        ? 'audio/mp3'
        : rawMime === 'video/webm'
          ? 'audio/webm'
          : rawMime === 'audio/x-wav' || rawMime === 'audio/wave'
            ? 'audio/wav'
            : rawMime;
    if (!ALLOWED_AUDIO_MIME_TYPES.has(normalizedMime)) {
      return { ok: false, error: `Unsupported studio audio MIME type: ${normalizedMime}` };
    }
    audioBase64 = cleanAud;
    audioMimeType = normalizedMime;
  }

  if (
    !rawPrompt &&
    !imageBase64 &&
    !audioBase64 &&
    action !== 'editing_suggestions'
  ) {
    return { ok: false, error: 'Please provide instructions or media input for this AI action.' };
  }

  const aspectRatio =
    typeof body.aspectRatio === 'string' &&
    ['16:9', '9:16', '1:1', '4:3', '3:4'].includes(body.aspectRatio.trim())
      ? body.aspectRatio.trim()
      : '16:9';

  const style =
    typeof body.style === 'string' && body.style.trim()
      ? body.style.trim().slice(0, 80)
      : 'Photorealistic Cinema';

  const targetLanguage =
    typeof body.targetLanguage === 'string' && body.targetLanguage.trim()
      ? body.targetLanguage.trim().slice(0, 50)
      : 'Hindi';

  let voiceName: VoiceName = 'Kore';
  if (typeof body.voiceName === 'string' && VALID_VOICE_NAMES.includes(body.voiceName as VoiceName)) {
    voiceName = body.voiceName as VoiceName;
  }

  const videoEngine =
    body.videoEngine === 'free_motion' || body.videoEngine === 'gemini_omni' || body.videoEngine === 'auto'
      ? body.videoEngine
      : 'auto';

  const videoDuration =
    typeof body.videoDuration === 'string' ? body.videoDuration.trim().slice(0, 12) : '10s';

  const videoResolution =
    body.videoResolution === '1080p' || body.videoResolution === '360p'
      ? body.videoResolution
      : '720p';

  const maskHint =
    typeof body.maskHint === 'string' && body.maskHint.trim()
      ? body.maskHint.trim().slice(0, 500)
      : undefined;

  const projectSummary =
    typeof body.projectSummary === 'string' && body.projectSummary.trim()
      ? body.projectSummary.trim().slice(0, 1500)
      : undefined;

  return {
    ok: true,
    data: {
      action,
      prompt: rawPrompt || 'Enhance composition cleanly',
      aspectRatio,
      style,
      targetLanguage,
      voiceName,
      videoEngine,
      videoDuration,
      videoResolution,
      imageBase64,
      imageMimeType,
      audioBase64,
      audioMimeType,
      maskHint,
      projectSummary,
    },
  };
}


