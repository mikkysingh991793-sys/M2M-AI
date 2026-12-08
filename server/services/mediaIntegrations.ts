import { ThinkingLevel, Type, type Part } from '@google/genai';
import type { PluginId, ValidatedAttachment } from '../validation.ts';
import {
  generateTextResponse,
  getClient,
  isModelInCooldown,
  normalizeGeminiError,
  reportModelTransientError,
} from './geminiService.ts';

export type ImageStudioMode = 'image' | 'sticker' | 'write_edit' | 'blueprint';

export interface MediaIntegrationStatus {
  toolId: 'image' | 'video';
  connected: boolean;
  targetModel: string;
  status: 'pending_integration' | 'connected';
  message: string;
  mode?: ImageStudioMode;
  refinedPrompt?: string;
  writtenContent?: string;
  title?: string;
  palette?: string[];
  svgMarkup?: string;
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
  return [
    {
      model: 'gemini-4-hydrogen',
      thinkingLevel: thinkHarder ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
      jsonMode: true,
      delayMs: 0,
    },
    {
      model: 'gemini-3.1-flash-lite',
      jsonMode: true,
      delayMs: 500,
    },
    {
      model: 'gemini-3.1-flash-lite',
      jsonMode: false,
      delayMs: 700,
    },
  ];
}

export async function handleImageIntegrationRequest(params: {
  prompt: string;
  mode?: ImageStudioMode;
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
      : params.style?.trim() || 'Photorealistic Vector';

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

  const ai = getClient();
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

  throw normalizeGeminiError(firstRateLimitError || lastError);
}

export async function handleVideoIntegrationRequest(params: {
  prompt: string;
  duration?: string;
  aspectRatio?: string;
  generateStoryboardOnly?: boolean;
}): Promise<MediaIntegrationStatus> {
  const isConnected = process.env.VIDEO_GEN_ENABLED === 'true';
  const targetModel = 'gemini-omni-1.2-flash';

  let refinedPrompt: string | undefined;
  if (params.generateStoryboardOnly) {
    const result = await generateTextResponse({
      toolId: 'video',
      prompt: `Create a shot-by-shot storyboard & script blueprint (target duration: ${params.duration || '15s'}, ratio: ${params.aspectRatio || '16:9'}) for: ${params.prompt}`,
      history: [],
      options: {},
    });
    refinedPrompt = result.text;
  }

  return {
    toolId: 'video',
    connected: isConnected,
    targetModel,
    status: isConnected ? 'connected' : 'pending_integration',
    message: isConnected
      ? 'Video generation pipeline is enabled.'
      : 'Video generation model API (gemini-omni-1.2-flash) is prepared as a separate module and awaits paid model activation. Text-based storyboard & script drafting is active.',
    refinedPrompt,
  };
}
