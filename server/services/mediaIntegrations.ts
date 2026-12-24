import { ThinkingLevel, Type, type Part } from '@google/genai';
import type { PluginId, ValidatedAttachment } from '../validation.ts';
import {
  clearModelCooldown,
  generateTextResponse,
  getClient,
  getWaitableCooldownRecovery,
  isModelInCooldown,
  normalizeGeminiError,
  reportModelTransientError,
} from './geminiService.ts';
import {
  generateSelfSvgArtwork,
  isXaiConfigured,
  shouldUseCloudAi,
} from './m2mSelfEngine.ts';

export type ImageStudioMode = 'image' | 'sticker' | 'write_edit' | 'blueprint';
export type ImageEngineChoice = 'auto' | 'gemini_hd' | 'xai_grok' | 'svg_free';

export interface FreeMotionVideoScene {
  title: string;
  caption: string;
  skyTop: string;
  skyBottom: string;
  accentColor: string;
  glowColor: string;
  cameraMotion: 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'orbit';
  particleStyle: 'rain' | 'embers' | 'stars' | 'snow' | 'confetti' | 'mist' | 'none';
  motif: 'city' | 'mountains' | 'space' | 'ocean' | 'car' | 'abstract' | 'hero';
}

export interface FreeMotionVideoPlan {
  title: string;
  mood: 'cinematic' | 'epic' | 'chill' | 'cyberpunk' | 'nature';
  musicNotesHz: number[];
  scenes: FreeMotionVideoScene[];
}

export interface MediaIntegrationStatus {
  toolId: 'image' | 'video';
  connected: boolean;
  targetModel: string;
  status: 'pending_integration' | 'connected';
  message: string;
  mode?: ImageStudioMode;
  engineUsed?: string;
  refinedPrompt?: string;
  writtenContent?: string;
  title?: string;
  palette?: string[];
  svgMarkup?: string;
  imageDataUri?: string;
  videoDataUri?: string;
  motionPlan?: FreeMotionVideoPlan;
  duration?: string;
  resolution?: string;
  aspectRatio?: string;
  style?: string;
  width?: number;
  height?: number;
}

const ASPECT_RATIO_DIMENSIONS: Record<string, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '4:3': { width: 1024, height: 768 },
  '1:1': { width: 1024, height: 1024 },
  '3:4': { width: 768, height: 1024 },
  '9:16': { width: 720, height: 1280 },
};

const SAFE_INLINE_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function sanitizeSvgArtwork(rawSvg: string, width: number, height: number): string | null {
  const startIdx = rawSvg.search(/<svg[\s>]/i);
  const endIdx = rawSvg.toLowerCase().lastIndexOf('</svg>');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return null;
  }

  let svg = rawSvg.slice(startIdx, endIdx + 6);
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /(?:href|xlink:href)\s*=\s*(?:"(?:javascript:|vbscript:|https?:|\/\/|data:(?!image\/(?:png|jpeg|jpg|webp|gif);base64,))[^"]*"|'(?:javascript:|vbscript:|https?:|\/\/|data:(?!image\/(?:png|jpeg|jpg|webp|gif);base64,))[^']*')/gi,
      ''
    );

  svg = svg.replace(/^<svg([^>]*)>/i, (_full, attrs: string) => {
    const cleanedAttrs = attrs
      .replace(/\s(?:width|height|viewBox|xmlns|xmlns:xlink)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .trim();
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"${cleanedAttrs ? ' ' + cleanedAttrs : ''}>`;
  });

  return svg;
}

function buildAttachmentParts(attachments: ValidatedAttachment[]): {
  parts: Part[];
  textNotes: string[];
  imageAttachments: ValidatedAttachment[];
} {
  const parts: Part[] = [];
  const textNotes: string[] = [];
  const imageAttachments: ValidatedAttachment[] = [];

  for (const att of attachments) {
    if (att.dataBase64) {
      parts.push({
        inlineData: {
          mimeType: att.mimeType,
          data: att.dataBase64,
        },
      });
      if (SAFE_INLINE_IMAGE_MIME.has(att.mimeType.toLowerCase())) {
        imageAttachments.push(att);
        textNotes.push(
          `[Attached Photo #${imageAttachments.length} (${att.kind === 'camera' ? 'Camera Snapshot' : 'Uploaded Photo'}: ${att.name}) -> placeholder token: {{ATTACHED_PHOTO_${imageAttachments.length}}}]`
        );
      } else {
        textNotes.push(`[Attached File: ${att.name}]`);
      }
    } else if (att.textContent) {
      textNotes.push(`[Attached File: ${att.name}]\n${att.textContent.slice(0, 12000)}`);
    }
  }

  return { parts, textNotes, imageAttachments };
}

function injectAttachedPhotosIntoSvg(
  svg: string,
  imageAttachments: ValidatedAttachment[],
  width: number,
  height: number,
  preservePhoto: boolean,
  isSticker: boolean
): string {
  if (imageAttachments.length === 0) return svg;

  let out = svg;
  let replacedAny = false;

  imageAttachments.forEach((att, idx) => {
    const mime = att.mimeType.toLowerCase();
    if (!SAFE_INLINE_IMAGE_MIME.has(mime) || !att.dataBase64) return;
    const dataUri = `data:${mime};base64,${att.dataBase64}`;
    const token = `{{ATTACHED_PHOTO_${idx + 1}}}`;
    if (out.includes(token)) {
      replacedAny = true;
      out = out.split(token).join(dataUri);
    }
  });

  // If the user explicitly asked to transform/edit their attached photo and the model forgot the placeholder,
  // composite the attached photo cleanly behind/inside the artwork layer so their real photo is preserved.
  if (preservePhoto && !replacedAny && imageAttachments[0]?.dataBase64) {
    const first = imageAttachments[0];
    const dataUri = `data:${first.mimeType.toLowerCase()};base64,${first.dataBase64}`;
    const pad = isSticker ? Math.round(Math.min(width, height) * 0.1) : 0;
    const imgW = width - pad * 2;
    const imgH = height - pad * 2;
    const rx = isSticker ? Math.round(Math.min(width, height) * 0.12) : 0;
    const embeddedLayer =
      `<defs><clipPath id="m2mUserPhotoClip"><rect x="${pad}" y="${pad}" width="${imgW}" height="${imgH}" rx="${rx}" /></clipPath></defs>` +
      (isSticker
        ? `<rect x="${pad - 12}" y="${pad - 12}" width="${imgW + 24}" height="${imgH + 24}" rx="${rx + 12}" fill="#ffffff" />`
        : '') +
      `<image href="${dataUri}" x="${pad}" y="${pad}" width="${imgW}" height="${imgH}" preserveAspectRatio="xMidYMid slice" clip-path="url(#m2mUserPhotoClip)" />`;

    out = out.replace(/^<svg([^>]*)>/i, (full) => `${full}\n${embeddedLayer}`);
  }

  return out;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStudioError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('quota') ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('fetch failed') ||
    msg.includes('could not compose valid artwork') ||
    msg.includes('json')
  );
}

interface ImageAttemptStep {
  model: string;
  thinkingLevel?: ThinkingLevel;
  jsonMode: boolean;
  delayMs: number;
}

function stripJsonCodeFences(raw: string): string {
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned;
}

function isRateLimitMessage(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('quota')
  );
}

function buildImageAttemptPlan(thinkHarder: boolean): ImageAttemptStep[] {
  const preferFallbackFirst =
    isModelInCooldown('gemini-4-hydrogen') && !isModelInCooldown('gemini-3.5-flash-lite');

  if (preferFallbackFirst) {
    return [
      {
        model: 'gemini-3.5-flash-lite',
        jsonMode: true,
        delayMs: 0,
      },
      {
        model: 'gemini-3.1-flash-lite',
        jsonMode: false,
        delayMs: 450,
      },
      {
        model: 'gemini-4-hydrogen',
        thinkingLevel: ThinkingLevel.LOW,
        jsonMode: true,
        delayMs: 700,
      },
    ];
  }

  return [
    {
      model: 'gemini-4-hydrogen',
      thinkingLevel: thinkHarder ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
      jsonMode: true,
      delayMs: 0,
    },
    {
      model: 'gemini-3.5-flash-lite',
      jsonMode: true,
      delayMs: 450,
    },
    {
      model: 'gemini-3.1-flash-lite',
      jsonMode: false,
      delayMs: 650,
    },
  ];
}

function mapInteractionsAspectRatio(ratio: string): string {
  if (ratio === '1:1' || ratio === '4:3' || ratio === '3:4' || ratio === '9:16' || ratio === '16:9') {
    return ratio;
  }
  return '16:9';
}

async function tryGenerateGeminiRasterImage(params: {
  prompt: string;
  style: string;
  ratio: string;
  thinkHarder: boolean;
  imageAttachments: ValidatedAttachment[];
}): Promise<{ imageDataUri: string; modelUsed: string }> {
  const ai = getClient();
  const styledPrompt = `${params.prompt.trim()}. Visual style: ${params.style}. Ultra-high detail, rich lighting, crisp focus.`;
  const modelsToTry = params.thinkHarder
    ? ['gemini-nano-banana-3', 'gemini-3.1-flash-lite-image']
    : ['gemini-3.1-flash-lite-image', 'gemini-nano-banana-3'];

  const inputPayload =
    params.imageAttachments.length > 0 && params.imageAttachments[0]?.dataBase64
      ? [
          {
            type: 'image' as const,
            data: params.imageAttachments[0].dataBase64,
            mime_type: params.imageAttachments[0].mimeType || 'image/png',
          },
          {
            type: 'text' as const,
            text: styledPrompt,
          },
        ]
      : styledPrompt;

  let lastErr: unknown = new Error('Gemini HD image generation did not return an image.');
  for (const modelName of modelsToTry) {
    try {
      const interaction = await ai.interactions.create(
        {
          model: modelName,
          input: inputPayload,
          store: false,
          response_format: {
            type: 'image',
            aspect_ratio: mapInteractionsAspectRatio(params.ratio),
            image_size: '1K',
          },
        },
        { timeout: 120000 }
      );

      const directOut = (
        interaction as { output_image?: { data?: string; mime_type?: string } }
      ).output_image;
      if (directOut?.data) {
        const mime = directOut.mime_type || 'image/png';
        return {
          imageDataUri: `data:${mime};base64,${directOut.data}`,
          modelUsed: modelName,
        };
      }

      const steps =
        (interaction as {
          steps?: Array<{
            type?: string;
            content?: Array<{ type?: string; data?: string; mime_type?: string }>;
          }>;
        }).steps ?? [];
      for (const step of steps) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'image' && block.data) {
              const mime = block.mime_type || 'image/png';
              return {
                imageDataUri: `data:${mime};base64,${block.data}`,
                modelUsed: modelName,
              };
            }
          }
        }
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function tryGenerateXaiImage(params: {
  prompt: string;
  style: string;
  ratio: string;
}): Promise<{ imageDataUri: string; revisedPrompt?: string }> {
  const xaiKey = (process.env.XAI_API_KEY || '').trim();
  if (!xaiKey) {
    const err = new Error(
      'XAI_API_KEY is not configured yet. Add your xAI API key in Settings > Secrets to generate images with https://api.x.ai/v1/images/generations.'
    ) as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const styledPrompt = `${params.prompt.trim()} (${params.style}, ${params.ratio} composition)`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const resp = await fetch('https://api.x.ai/v1/images/generations', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${xaiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt: styledPrompt,
        response_format: 'b64_json',
      }),
      signal: controller.signal,
    });

    const data = (await resp.json().catch(() => ({}))) as {
      data?: Array<{ b64_json?: string; url?: string; revised_prompt?: string }>;
      error?: { message?: string } | string;
    };

    if (!resp.ok) {
      const errMsg =
        typeof data.error === 'string'
          ? data.error
          : data.error?.message || `xAI image generation failed (${resp.status}).`;
      const err = new Error(errMsg) as Error & { statusCode?: number };
      err.statusCode = resp.status >= 400 ? resp.status : 500;
      throw err;
    }

    const first = data.data?.[0];
    if (first?.b64_json) {
      return {
        imageDataUri: `data:image/png;base64,${first.b64_json}`,
        revisedPrompt: first.revised_prompt,
      };
    }

    if (first?.url && /^https?:\/\//i.test(first.url)) {
      const imgResp = await fetch(first.url, { signal: controller.signal });
      if (imgResp.ok) {
        const ct = imgResp.headers.get('content-type') || 'image/png';
        const buf = Buffer.from(await imgResp.arrayBuffer());
        return {
          imageDataUri: `data:${ct};base64,${buf.toString('base64')}`,
          revisedPrompt: first.revised_prompt,
        };
      }
    }

    throw new Error('xAI API returned no image payload.');
  } finally {
    clearTimeout(timer);
  }
}

export async function handleImageIntegrationRequest(params: {
  prompt: string;
  mode?: ImageStudioMode;
  engine?: ImageEngineChoice;
  aspectRatio?: string;
  style?: string;
  refinePromptOnly?: boolean;
  writeCopyOnly?: boolean;
  thinkHarder?: boolean;
  preservePhoto?: boolean;
  sourceSvg?: string;
  attachments?: ValidatedAttachment[];
  plugins?: PluginId[];
}): Promise<MediaIntegrationStatus> {
  const mode: ImageStudioMode = params.refinePromptOnly
    ? 'blueprint'
    : params.mode || 'image';

  const engine: ImageEngineChoice =
    params.engine === 'gemini_hd' ||
    params.engine === 'xai_grok' ||
    params.engine === 'svg_free'
      ? params.engine
      : 'auto';

  const ratio =
    mode === 'sticker' && !params.aspectRatio
      ? '1:1'
      : params.aspectRatio && ASPECT_RATIO_DIMENSIONS[params.aspectRatio]
        ? params.aspectRatio
        : mode === 'sticker'
          ? '1:1'
          : '16:9';

  const style =
    mode === 'sticker'
      ? params.style?.trim() || 'Die-Cut Glossy Sticker'
      : params.style?.trim() || 'Photorealistic Cinema';

  const dims = ASPECT_RATIO_DIMENSIONS[ratio];
  const attachments = params.attachments || [];
  const plugins = params.plugins || [];
  const thinkHarder = Boolean(params.thinkHarder);
  const preservePhoto = params.preservePhoto !== false;

  if (mode === 'blueprint' || (mode === 'write_edit' && params.writeCopyOnly)) {
    const blueprintPrompt =
      mode === 'write_edit'
        ? `Write or edit polished visual copy, captions, headlines, or creative text for this request (style: ${style}, aspect ratio: ${ratio}): ${params.prompt}`
        : `Refine this image/sticker concept into a crisp production visual blueprint (aspect ratio: ${ratio}, style: ${style}): ${params.prompt}`;

    const result = await generateTextResponse({
      toolId: 'image',
      prompt: blueprintPrompt,
      history: [],
      options: {},
      researchMode: thinkHarder
        ? 'think_harder'
        : plugins.includes('web_search')
          ? 'deep_research'
          : 'standard',
      plugins,
      attachments,
    });

    return {
      toolId: 'image',
      connected: true,
      targetModel: 'gemini-4-hydrogen (Free AI Image Studio)',
      status: 'connected',
      mode,
      message:
        mode === 'write_edit'
          ? 'Written & edited copy generated with M2M AI Studio.'
          : 'Prompt blueprint crafted with M2M Free AI Image Studio.',
      refinedPrompt: result.text,
      writtenContent: result.text,
      aspectRatio: ratio,
      style,
      width: dims.width,
      height: dims.height,
    };
  }

  const { parts: attachmentParts, textNotes, imageAttachments } =
    buildAttachmentParts(attachments);

  const hasPhotoAttachment = imageAttachments.length > 0;
  const shouldCompositePhoto = hasPhotoAttachment && preservePhoto;

  const isSticker = mode === 'sticker';
  const isEditMode = mode === 'write_edit';
  const cleanSourceSvg =
    typeof params.sourceSvg === 'string' &&
    params.sourceSvg.includes('<svg') &&
    !params.sourceSvg.includes('data:image/')
      ? params.sourceSvg.slice(0, 28000)
      : '';

  const buildSelfImageFallback = (): MediaIntegrationStatus => {
    const selfArtwork = generateSelfSvgArtwork({
      prompt: params.prompt,
      mode,
      style,
      width: dims.width,
      height: dims.height,
      hasPhotoAttachment,
      preservePhoto,
    });
    const finalSvg = injectAttachedPhotosIntoSvg(
      selfArtwork.svgMarkup,
      imageAttachments,
      dims.width,
      dims.height,
      shouldCompositePhoto,
      isSticker
    );
    return {
      toolId: 'image',
      connected: true,
      targetModel: 'M2M Self Image & Photo Compositor',
      engineUsed: 'svg_free',
      status: 'connected',
      mode,
      message: shouldCompositePhoto
        ? 'Transformed your attached photo using M2M Self Image Compositor (PNG & SVG export ready).'
        : isSticker
          ? 'Generated transparent die-cut sticker using M2M Self Sticker Studio.'
          : 'Generated artwork using M2M Self Image Studio (PNG & SVG export ready).',
      title: selfArtwork.title,
      refinedPrompt: selfArtwork.refinedPrompt,
      writtenContent: selfArtwork.writtenContent,
      palette: selfArtwork.palette,
      svgMarkup: finalSvg,
      aspectRatio: ratio,
      style,
      width: dims.width,
      height: dims.height,
    };
  };

  // Attempt photorealistic raster generation (Gemini HD / xAI Grok) only when Cloud AI is enabled & configured
  if (!isSticker && engine !== 'svg_free' && !(isEditMode && cleanSourceSvg)) {
    if (engine === 'xai_grok' && shouldUseCloudAi() && isXaiConfigured()) {
      const xaiOut = await tryGenerateXaiImage({ prompt: params.prompt, style, ratio });
      return {
        toolId: 'image',
        connected: true,
        targetModel: 'xAI Grok Image (/v1/images/generations)',
        engineUsed: 'xai_grok',
        status: 'connected',
        mode,
        message: 'Generated photorealistic image via xAI Grok Imagine API.',
        title: params.prompt.slice(0, 48),
        refinedPrompt: xaiOut.revisedPrompt || params.prompt,
        palette: [],
        imageDataUri: xaiOut.imageDataUri,
        aspectRatio: ratio,
        style,
        width: dims.width,
        height: dims.height,
      };
    }

    if ((engine === 'gemini_hd' || engine === 'auto') && shouldUseCloudAi()) {
      try {
        const geminiRaster = await tryGenerateGeminiRasterImage({
          prompt: params.prompt,
          style,
          ratio,
          thinkHarder,
          imageAttachments,
        });
        return {
          toolId: 'image',
          connected: true,
          targetModel: geminiRaster.modelUsed,
          engineUsed: 'gemini_hd',
          status: 'connected',
          mode,
          message: `Generated high-resolution photo artwork via ${geminiRaster.modelUsed}.`,
          title: params.prompt.slice(0, 48),
          refinedPrompt: params.prompt,
          palette: [],
          imageDataUri: geminiRaster.imageDataUri,
          aspectRatio: ratio,
          style,
          width: dims.width,
          height: dims.height,
        };
      } catch {
        if (isXaiConfigured()) {
          try {
            const xaiFallback = await tryGenerateXaiImage({ prompt: params.prompt, style, ratio });
            return {
              toolId: 'image',
              connected: true,
              targetModel: 'xAI Grok Image (/v1/images/generations)',
              engineUsed: 'xai_grok',
              status: 'connected',
              mode,
              message: 'Generated photorealistic image via xAI Grok Imagine API.',
              title: params.prompt.slice(0, 48),
              refinedPrompt: xaiFallback.revisedPrompt || params.prompt,
              palette: [],
              imageDataUri: xaiFallback.imageDataUri,
              aspectRatio: ratio,
              style,
              width: dims.width,
              height: dims.height,
            };
          } catch {
            // fall through cleanly to Self Image Studio below
          }
        }
      }
    }
  }

  if (!shouldUseCloudAi()) {
    return buildSelfImageFallback();
  }

  const photoInstructionBlock = shouldCompositePhoto
    ? [
        `PHOTO COMPOSITING & EDITING REQUIREMENT (CRITICAL):`,
        `- The user provided a real photo (${imageAttachments[0].name}) and wants their ACTUAL photo transformed/edited as requested.`,
        `- You MUST embed the user's real photo using <image href="{{ATTACHED_PHOTO_1}}" x="..." y="..." width="..." height="..." preserveAspectRatio="xMidYMid slice" /> inside the SVG (NEVER write raw base64 data yourself; always use the exact token "{{ATTACHED_PHOTO_1}}").`,
        isSticker
          ? `- For Sticker mode with a photo: clip the photo inside a clean rounded portrait/silhouette or shield <clipPath>, surround it with a bold crisp WHITE die-cut border + soft drop shadow, and layer thematic vector sticker accents, sparkles, badges, and playful overlays around/over it on a TRANSPARENT outer background.`
          : `- Apply the user's exact requested edits ON TOP OF and AROUND <image href="{{ATTACHED_PHOTO_1}}" ... /> using rich SVG <defs> (<filter> with <feColorMatrix> for cinematic/neon/warm/cool/BW color grading, <feGaussianBlur> ambient glow, <linearGradient>/<radialGradient> sky/lighting rays/vignettes/auras, bokeh particles, stylized overlays, scenic framing, shadows, and clean typography/badges if requested). Keep the main subject of the user's photo clearly visible and never cover it with an opaque box!`,
      ]
    : [];

  const instructionLines: string[] = [];

  if (isSticker) {
    instructionLines.push(
      `Create a vibrant, expressive, isolated DIE-CUT STICKER as self-contained SVG artwork for the user's request.`,
      `Sticker Prompt: ${params.prompt}`,
      `Sticker Finish: ${style}`,
      `Canvas Size: ${dims.width}x${dims.height} (viewBox="0 0 ${dims.width} ${dims.height}")`,
      ...photoInstructionBlock,
      `Sticker Requirements (STRICT):`,
      `1. TRANSPARENT BACKGROUND: Do NOT draw a full-bleed background rectangle. Keep the outer SVG background 100% transparent so it exports cleanly as a sticker.`,
      `2. DIE-CUT WHITE BORDER: Wrap the central silhouette with a bold, smooth crisp white outer die-cut contour and a soft subtle drop shadow.`,
      `3. CENTERED & BOLD: Fill ~72-82% of the canvas cleanly centered inside safe padding so edges never clip. Use bold outlines, vibrant gradients, glossy highlights, and rich detail.`,
      `4. Self-contained only: NO external URLs (only "{{ATTACHED_PHOTO_1}}" if a photo is attached), NO <script>, NO <foreignObject>.`
    );
  } else if (isEditMode) {
    instructionLines.push(
      `You are an AI Visual Writer & SVG Photo/Artwork Editor.`,
      `User Write / Edit Instruction: ${params.prompt}`,
      `Target Style: ${style}`,
      `Canvas Size: ${dims.width}x${dims.height} (viewBox="0 0 ${dims.width} ${dims.height}")`,
      ...photoInstructionBlock,
      cleanSourceSvg
        ? `EXISTING SVG TO EDIT & TRANSFORM:\n\`\`\`svg\n${cleanSourceSvg}\n\`\`\`\nCarefully apply the user's requested edits to colors, elements, lighting, layout, or text.`
        : !shouldCompositePhoto && hasPhotoAttachment
          ? `Use the attached camera photo / uploaded image as visual inspiration and re-illustrate it in the requested style.`
          : !hasPhotoAttachment
            ? `Create a clean edited composition matching the user's instruction and write helpful creative copy/summary in writtenContent.`
            : '',
      `Also provide clear creative notes or edit summary in "writtenContent".`
    );
  } else {
    instructionLines.push(
      `Create a detailed, visually rich, multi-layered SVG artwork for the user's request.`,
      `User Prompt: ${params.prompt}`,
      `Style: ${style}`,
      `Canvas Size: ${dims.width}x${dims.height} (viewBox="0 0 ${dims.width} ${dims.height}")`,
      ...photoInstructionBlock,
      !shouldCompositePhoto && hasPhotoAttachment
        ? `Re-illustrate the subject, pose, and composition seen in the attached photo in "${style}" style according to the prompt.`
        : '',
      `Requirements:`,
      shouldCompositePhoto
        ? `1. Preserve the real photo via <image href="{{ATTACHED_PHOTO_1}}" .../> and enhance/transform lighting, color grade, atmosphere, foreground/background effects, frames, and graphic details seamlessly.`
        : `1. Craft a full-bleed background with rich atmospheric <linearGradient> / <radialGradient> lighting inside <defs>.`,
      `2. Build rich layered visual elements (atmosphere, lighting glow/rays, subjects, highlights, shadows) using expressive SVG elements (<defs>, <filter>, <linearGradient>, <path>, <circle>, <g>).`,
      `3. Stay 100% self-contained: NO external URLs (only "{{ATTACHED_PHOTO_1}}" if attached), NO <script>, NO <foreignObject>.`
    );
  }

  if (textNotes.length > 0) {
    instructionLines.push('', 'Attached Context:', ...textNotes);
  }
  if (plugins.length > 0) {
    instructionLines.push('', `Enabled Studio Plugins: ${plugins.join(', ')}`);
  }

  const baseInstructionText = instructionLines.filter(Boolean).join('\n');
  const attempts = buildImageAttemptPlan(thinkHarder);

  let lastError: unknown;
  let firstRateLimitError: unknown;
  let executedCount = 0;

  try {
    const ai = getClient();

    for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (isModelInCooldown(attempt.model) && executedCount > 0 && i < attempts.length - 1) {
      continue;
    }
    if (executedCount > 0 && attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    executedCount++;

    try {
      const promptText = attempt.jsonMode
        ? baseInstructionText
        : `${baseInstructionText}\n\nIMPORTANT OUTPUT FORMAT: Output ONLY valid raw <svg viewBox="0 0 ${dims.width} ${dims.height}" ...>...</svg> markup wrapped in a \`\`\`svg code block. No extra commentary needed.`;

      const userParts: Part[] = [...attachmentParts, { text: promptText }];

      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: [{ role: 'user', parts: userParts }],
        config: attempt.jsonMode
          ? {
              ...(attempt.model === 'gemini-4-hydrogen' && attempt.thinkingLevel
                ? { thinkingConfig: { thinkingLevel: attempt.thinkingLevel } }
                : {}),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING, description: 'Short 3-6 word title' },
                  refinedPrompt: {
                    type: Type.STRING,
                    description:
                      'Descriptive visual summary of the generated or edited composition',
                  },
                  writtenContent: {
                    type: Type.STRING,
                    description: 'Helpful edit summary or captions for the user',
                  },
                  palette: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: '4 to 6 hex colors used',
                  },
                  svgMarkup: {
                    type: Type.STRING,
                    description: `Complete self-contained <svg viewBox="0 0 ${dims.width} ${dims.height}" ...>...</svg> markup`,
                  },
                },
                required: ['title', 'refinedPrompt', 'palette', 'svgMarkup'],
              },
            }
          : {
              ...(attempt.model === 'gemini-4-hydrogen' && attempt.thinkingLevel
                ? { thinkingConfig: { thinkingLevel: attempt.thinkingLevel } }
                : {}),
            },
      });

      const rawOutput = (response.text || '').trim();
      let title = params.prompt.slice(0, 48);
      let refinedPrompt = params.prompt;
      let writtenContent: string | undefined;
      let palette: string[] = [];
      let rawSvgCandidate = '';

      if (attempt.jsonMode) {
        const cleanedJson = stripJsonCodeFences(rawOutput || '{}');
        const parsed = JSON.parse(cleanedJson || '{}') as {
          title?: string;
          refinedPrompt?: string;
          writtenContent?: string;
          palette?: string[];
          svgMarkup?: string;
        };
        title = parsed.title?.trim() || title;
        refinedPrompt = parsed.refinedPrompt?.trim() || refinedPrompt;
        writtenContent = parsed.writtenContent?.trim() || undefined;
        palette = Array.isArray(parsed.palette) ? parsed.palette.slice(0, 6) : [];
        rawSvgCandidate = parsed.svgMarkup || '';
      } else {
        rawSvgCandidate = rawOutput;
      }

      const sanitizedSvg = rawSvgCandidate
        ? sanitizeSvgArtwork(rawSvgCandidate, dims.width, dims.height)
        : null;

      if (!sanitizedSvg) {
        throw new Error(
          'Image studio could not compose valid artwork for that prompt. Please try again.'
        );
      }

      const finalSvg = injectAttachedPhotosIntoSvg(
        sanitizedSvg,
        imageAttachments,
        dims.width,
        dims.height,
        shouldCompositePhoto,
        isSticker
      );

      clearModelCooldown(attempt.model);

      return {
        toolId: 'image',
        connected: true,
        targetModel: `${attempt.model} (Free AI Image Studio)`,
        status: 'connected',
        mode,
        message: shouldCompositePhoto
          ? 'Transformed your attached photo with visual effects and edits (exportable as PNG & SVG).'
          : isSticker
            ? 'Generated transparent die-cut sticker (exportable as transparent PNG & SVG).'
            : isEditMode
              ? 'Artwork edited and written notes prepared.'
              : 'Generated free with M2M AI Image Studio (exportable as PNG & SVG).',
        title,
        refinedPrompt,
        writtenContent,
        palette,
        svgMarkup: finalSvg,
        aspectRatio: ratio,
        style,
        width: dims.width,
        height: dims.height,
      };
    } catch (err) {
      lastError = err;
      if (isRateLimitMessage(err) && !firstRateLimitError) {
        firstRateLimitError = err;
      }
      reportModelTransientError(attempt.model, err);
      if (isRetryableStudioError(err) && i < attempts.length - 1) {
        continue;
      }
      break;
    }
  }

  // Transparent cooldown recovery up to 9s if both models hit a short free-tier rate limit burst
  if (firstRateLimitError || (lastError && isRetryableStudioError(lastError))) {
    const recovery = getWaitableCooldownRecovery(9000);
    if (recovery) {
      try {
        await sleep(recovery.waitMs + 250);
        const promptText = `${baseInstructionText}\n\nIMPORTANT OUTPUT FORMAT: Output ONLY valid raw <svg viewBox="0 0 ${dims.width} ${dims.height}" ...>...</svg> markup wrapped in a \`\`\`svg code block. No extra commentary needed.`;
        const userParts: Part[] = [...attachmentParts, { text: promptText }];
        const response = await ai.models.generateContent({
          model: recovery.model,
          contents: [{ role: 'user', parts: userParts }],
          config:
            recovery.model === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : undefined,
        });
        const rawOutput = (response.text || '').trim();
        const sanitizedSvg = rawOutput
          ? sanitizeSvgArtwork(rawOutput, dims.width, dims.height)
          : null;
          if (sanitizedSvg) {
            clearModelCooldown(recovery.model);
            const finalSvg = injectAttachedPhotosIntoSvg(
              sanitizedSvg,
              imageAttachments,
              dims.width,
              dims.height,
              shouldCompositePhoto,
              isSticker
            );
            return {
              toolId: 'image',
              connected: true,
              targetModel: `${recovery.model} (Free AI Image Studio)`,
              status: 'connected',
              mode,
              message: shouldCompositePhoto
                ? 'Transformed your attached photo with visual effects and edits (exportable as PNG & SVG).'
                : isSticker
                  ? 'Generated transparent die-cut sticker (exportable as transparent PNG & SVG).'
                  : isEditMode
                    ? 'Artwork edited and written notes prepared.'
                    : 'Generated free with M2M AI Image Studio (exportable as PNG & SVG).',
              title: params.prompt.slice(0, 48),
              refinedPrompt: params.prompt,
              palette: [],
              svgMarkup: finalSvg,
              aspectRatio: ratio,
              style,
              width: dims.width,
              height: dims.height,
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

  // Graceful fallback to M2M Self Image & Photo Compositor so Image Studio never fails
  return buildSelfImageFallback();
}

function buildFallbackMotionPlan(prompt: string): FreeMotionVideoPlan {
  const lower = prompt.toLowerCase();
  const isCar = /\b(car|drift|tokyo|neon|cyberpunk|highway|speed|race)\b/.test(lower);
  const isNature = /\b(waterfall|mountain|alpine|iceland|forest|lake|sun|valley|nature|river)\b/.test(lower);
  const isSpace = /\b(space|mars|astronaut|galaxy|orbit|star|nebula|moon)\b/.test(lower);
  const isOcean = /\b(ocean|sea|wave|beach|water|ship|island)\b/.test(lower);

  const motif: FreeMotionVideoScene['motif'] = isCar
    ? 'car'
    : isNature
      ? 'mountains'
      : isSpace
        ? 'space'
        : isOcean
          ? 'ocean'
          : 'city';

  const particleStyle: FreeMotionVideoScene['particleStyle'] = isCar || /\brain\b/.test(lower)
    ? 'rain'
    : isNature
      ? 'mist'
      : /\bfire|ember|lava\b/.test(lower)
        ? 'embers'
        : 'stars';

  return {
    title: prompt.trim().slice(0, 60) || 'Cinematic AI Motion Clip',
    mood: isCar ? 'cyberpunk' : isNature ? 'nature' : 'cinematic',
    musicNotesHz: isCar ? [146.83, 220, 293.66, 349.23] : [220, 261.63, 329.63, 392],
    scenes: [
      {
        title: 'Establishing Shot',
        caption: prompt.trim().slice(0, 68),
        skyTop: isNature ? '#0c4a6e' : isCar ? '#1a0b2e' : '#090d1f',
        skyBottom: isNature ? '#0f766e' : isCar ? '#3b0764' : '#1e1b4b',
        accentColor: isCar ? '#f43f5e' : isNature ? '#34d399' : '#38bdf8',
        glowColor: isNature ? '#fcd34d' : '#818cf8',
        cameraMotion: 'zoom_in',
        particleStyle,
        motif,
      },
      {
        title: 'Dynamic Motion Reveal',
        caption: 'Atmosphere & kinetic lighting sweep',
        skyTop: isNature ? '#064e3b' : '#020617',
        skyBottom: isCar ? '#4c0519' : '#172554',
        accentColor: isCar ? '#22d3ee' : '#60a5fa',
        glowColor: isCar ? '#fb7185' : '#a5b4fc',
        cameraMotion: 'pan_right',
        particleStyle,
        motif,
      },
      {
        title: 'Hero Finale',
        caption: 'Wide cinematic frame hold',
        skyTop: '#030712',
        skyBottom: isNature ? '#115e59' : '#1e293b',
        accentColor: '#f59e0b',
        glowColor: '#38bdf8',
        cameraMotion: 'orbit',
        particleStyle,
        motif,
      },
    ],
  };
}

async function generateFreeMotionVideoPlan(params: {
  prompt: string;
  duration: string;
  aspectRatio: string;
}): Promise<{ plan: FreeMotionVideoPlan; modelUsed: string }> {
  if (!shouldUseCloudAi()) {
    return {
      plan: buildFallbackMotionPlan(params.prompt),
      modelUsed: 'M2M Self Motion Video Studio',
    };
  }
  let ai: ReturnType<typeof getClient>;
  try {
    ai = getClient();
  } catch {
    return {
      plan: buildFallbackMotionPlan(params.prompt),
      modelUsed: 'M2M Self Motion Video Studio',
    };
  }
  const candidates = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
  for (const model of candidates) {
    if (isModelInCooldown(model)) continue;
    try {
      const resp = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Design a 3-scene animated motion video plan (${params.duration}, ${params.aspectRatio}) for this prompt: "${params.prompt.trim()}". Return valid JSON matching the schema with rich hex sky colors, camera motions, atmospheric particles, and concise 5-8 word visual captions.`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              mood: { type: Type.STRING, enum: ['cinematic', 'epic', 'chill', 'cyberpunk', 'nature'] },
              musicNotesHz: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    caption: { type: Type.STRING },
                    skyTop: { type: Type.STRING },
                    skyBottom: { type: Type.STRING },
                    accentColor: { type: Type.STRING },
                    glowColor: { type: Type.STRING },
                    cameraMotion: {
                      type: Type.STRING,
                      enum: ['zoom_in', 'zoom_out', 'pan_left', 'pan_right', 'orbit'],
                    },
                    particleStyle: {
                      type: Type.STRING,
                      enum: ['rain', 'embers', 'stars', 'snow', 'confetti', 'mist', 'none'],
                    },
                    motif: {
                      type: Type.STRING,
                      enum: ['city', 'mountains', 'space', 'ocean', 'car', 'abstract', 'hero'],
                    },
                  },
                  required: [
                    'title',
                    'caption',
                    'skyTop',
                    'skyBottom',
                    'accentColor',
                    'glowColor',
                    'cameraMotion',
                    'particleStyle',
                    'motif',
                  ],
                },
              },
            },
            required: ['title', 'mood', 'musicNotesHz', 'scenes'],
          },
        },
      });
      const raw = (resp.text || '').trim();
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<FreeMotionVideoPlan>;
        if (Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
          clearModelCooldown(model);
          return {
            plan: {
              title: parsed.title || params.prompt.slice(0, 50),
              mood: parsed.mood || 'cinematic',
              musicNotesHz:
                Array.isArray(parsed.musicNotesHz) && parsed.musicNotesHz.length > 0
                  ? parsed.musicNotesHz
                  : [220, 261.63, 329.63, 392],
              scenes: parsed.scenes.slice(0, 4),
            },
            modelUsed: `M2M Free AI Motion (${model})`,
          };
        }
      }
    } catch (err) {
      reportModelTransientError(model, err);
    }
  }
  return {
    plan: buildFallbackMotionPlan(params.prompt),
    modelUsed: 'M2M Free AI Motion Studio',
  };
}

export async function handleVideoIntegrationRequest(params: {
  prompt: string;
  duration?: string;
  aspectRatio?: string;
  resolution?: string;
  engine?: 'auto' | 'free_motion' | 'gemini_omni';
  generateStoryboardOnly?: boolean;
  attachments?: ValidatedAttachment[];
}): Promise<MediaIntegrationStatus> {
  const targetModel = 'gemini-omni-1.2-flash';
  const safeAspect =
    params.aspectRatio === '9:16'
      ? '9:16'
      : params.aspectRatio === '1:1'
        ? '1:1'
        : '16:9';
  const safeResolution =
    params.resolution === '1080p' || params.resolution === '360p' ? params.resolution : '720p';
  const requestedEngine = params.engine || 'auto';

  const parsedDurationNum = Number.parseInt((params.duration || '10s').replace(/\D/g, ''), 10);
  const clampedDurationNum = Number.isFinite(parsedDurationNum)
    ? Math.max(5, Math.min(15, parsedDurationNum))
    : 10;
  const safeDuration = `${clampedDurationNum}s`;

  if (params.generateStoryboardOnly) {
    const result = await generateTextResponse({
      toolId: 'video',
      prompt: `Create a shot-by-shot storyboard & script blueprint (target duration: ${safeDuration}, aspect ratio: ${safeAspect}, resolution: ${safeResolution}) for: ${params.prompt}`,
      history: [],
      options: {},
    });
    return {
      toolId: 'video',
      connected: true,
      targetModel: `M2M Storyboard Engine (${result.model})`,
      status: 'connected',
      message: `Shot-by-shot storyboard (${safeDuration} · ${safeAspect}) created.`,
      refinedPrompt: result.text,
      duration: safeDuration,
      aspectRatio: safeAspect,
      resolution: safeResolution,
    };
  }

  if (requestedEngine === 'free_motion' || !shouldUseCloudAi()) {
    const { plan, modelUsed } = await generateFreeMotionVideoPlan({
      prompt: params.prompt,
      duration: safeDuration,
      aspectRatio: safeAspect,
    });
    return {
      toolId: 'video',
      connected: true,
      targetModel: modelUsed,
      engineUsed: 'free_motion',
      status: 'connected',
      message: `Rendering free ${safeDuration} (${safeAspect} · ${safeResolution}) AI Motion Video.`,
      motionPlan: plan,
      duration: safeDuration,
      aspectRatio: safeAspect,
      resolution: safeResolution,
    };
  }

  const imageAtts = (params.attachments || []).filter(
    (a) => a.dataBase64 && SAFE_INLINE_IMAGE_MIME.has(a.mimeType.toLowerCase())
  );

  const inputPayload =
    imageAtts.length > 0 && imageAtts[0]?.dataBase64
      ? [
          {
            type: 'image' as const,
            mime_type: imageAtts[0].mimeType || 'image/png',
            data: imageAtts[0].dataBase64,
          },
          {
            type: 'text' as const,
            text: params.prompt.trim(),
          },
        ]
      : params.prompt.trim();

  try {
    if (isModelInCooldown(targetModel) && requestedEngine === 'auto') {
      throw new Error('Cooldown active — routing to Free AI Motion Engine.');
    }

    const ai = getClient();
    const interaction = await ai.interactions.create(
      {
        model: targetModel,
        input: inputPayload,
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: safeAspect === '9:16' ? '9:16' : '16:9',
          duration: safeDuration,
          resolution: safeResolution,
        },
      },
      { timeout: requestedEngine === 'gemini_omni' ? 300000 : 12000 }
    );

    const outVideo = (
      interaction as { output_video?: { data?: string; mime_type?: string; uri?: string } }
    ).output_video;

    let videoDataUri: string | undefined;
    if (outVideo?.data) {
      videoDataUri = `data:${outVideo.mime_type || 'video/mp4'};base64,${outVideo.data}`;
    } else if (outVideo?.uri) {
      videoDataUri = outVideo.uri;
    }

    if (!videoDataUri) {
      throw new Error('gemini-omni-1.2-flash did not return video bytes for this prompt.');
    }

    return {
      toolId: 'video',
      connected: true,
      targetModel,
      engineUsed: 'gemini_omni',
      status: 'connected',
      message: `Generated ${safeDuration} (${safeAspect} · ${safeResolution}) AI video via ${targetModel}.`,
      videoDataUri,
      duration: safeDuration,
      aspectRatio: safeAspect,
      resolution: safeResolution,
    };
  } catch (err) {
    reportModelTransientError(targetModel, err);
    if (requestedEngine === 'gemini_omni') {
      throw normalizeGeminiError(err);
    }
    // Seamless Free Motion Video Engine fallback in 'auto' mode so users ALWAYS get a real playable video!
    const { plan, modelUsed } = await generateFreeMotionVideoPlan({
      prompt: params.prompt,
      duration: safeDuration,
      aspectRatio: safeAspect,
    });
    return {
      toolId: 'video',
      connected: true,
      targetModel: modelUsed,
      engineUsed: 'free_motion',
      status: 'connected',
      message: `Rendering free ${safeDuration} (${safeAspect} · ${safeResolution}) AI Motion Video.`,
      motionPlan: plan,
      duration: safeDuration,
      aspectRatio: safeAspect,
      resolution: safeResolution,
    };
  }
}
