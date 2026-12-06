import { ThinkingLevel, Type, type Part } from '@google/genai';
import type { PluginId, ValidatedAttachment } from '../validation.ts';
import { generateTextResponse, getClient, normalizeGeminiError } from './geminiService.ts';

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
    .replace(/(?:href|xlink:href)\s*=\s*(?:"(?:javascript:|https?:|\/\/)[^"]*"|'(?:javascript:|https?:|\/\/)[^']*')/gi, '');

  svg = svg.replace(/^<svg([^>]*)>/i, (_full, attrs: string) => {
    const cleanedAttrs = attrs
      .replace(/\s(?:width|height|viewBox|xmlns)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .trim();
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"${cleanedAttrs ? ' ' + cleanedAttrs : ''}>`;
  });

  return svg;
}

function buildAttachmentParts(attachments: ValidatedAttachment[]): {
  parts: Part[];
  textNotes: string[];
} {
  const parts: Part[] = [];
  const textNotes: string[] = [];

  for (const att of attachments) {
    if (att.dataBase64) {
      parts.push({
        inlineData: {
          mimeType: att.mimeType,
          data: att.dataBase64,
        },
      });
      textNotes.push(
        `[Attached ${att.kind === 'camera' ? 'Camera Snapshot' : att.kind === 'photo' ? 'Reference Photo' : 'File'}: ${att.name}]`
      );
    } else if (att.textContent) {
      textNotes.push(`[Attached File: ${att.name}]\n${att.textContent.slice(0, 12000)}`);
    }
  }

  return { parts, textNotes };
}

export async function handleImageIntegrationRequest(params: {
  prompt: string;
  mode?: ImageStudioMode;
  aspectRatio?: string;
  style?: string;
  refinePromptOnly?: boolean;
  writeCopyOnly?: boolean;
  thinkHarder?: boolean;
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
      researchMode: thinkHarder ? 'think_harder' : plugins.includes('web_search') ? 'deep_research' : 'standard',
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

  try {
    const ai = getClient();
    const { parts: attachmentParts, textNotes } = buildAttachmentParts(attachments);

    const isSticker = mode === 'sticker';
    const isEditMode = mode === 'write_edit';
    const cleanSourceSvg =
      typeof params.sourceSvg === 'string' && params.sourceSvg.includes('<svg')
        ? params.sourceSvg.slice(0, 28000)
        : '';

    const instructionLines: string[] = [];

    if (isSticker) {
      instructionLines.push(
        `Create a vibrant, expressive, isolated DIE-CUT STICKER as self-contained SVG artwork for the user's request.`,
        `Sticker Prompt: ${params.prompt}`,
        `Sticker Finish: ${style}`,
        `Canvas Size: ${dims.width}x${dims.height} (viewBox="0 0 ${dims.width} ${dims.height}")`,
        `Sticker Requirements (STRICT):`,
        `1. TRANSPARENT BACKGROUND: Do NOT draw a full-bleed background rectangle. Keep the outer SVG background 100% transparent so it exports cleanly as a sticker.`,
        `2. DIE-CUT WHITE BORDER: Wrap the central character/object/badge silhouette with a bold, smooth crisp white outer die-cut contour (thick white stroke="white" / #FFFFFF around a base silhouette path or <filter id="stickerBorder"> using feMorphology dilate + flood white) and a soft subtle drop shadow.`,
        `3. CENTERED & BOLD: Fill ~72-82% of the canvas cleanly centered inside safe padding so edges never clip. Use bold vector outlines, vibrant gradients, glossy highlights, and charming detail (35-85 SVG elements).`,
        `4. Self-contained only: NO external URLs, NO <script>, NO <foreignObject>.`
      );
    } else if (isEditMode) {
      instructionLines.push(
        `You are an AI Visual Writer & SVG Artwork Editor.`,
        `User Write / Edit Instruction: ${params.prompt}`,
        `Target Style: ${style}`,
        `Canvas Size: ${dims.width}x${dims.height} (viewBox="0 0 ${dims.width} ${dims.height}")`,
        cleanSourceSvg
          ? `EXISTING SVG TO EDIT & TRANSFORM:\n\`\`\`svg\n${cleanSourceSvg}\n\`\`\`\nCarefully apply the user's requested edits to colors, elements, lighting, layout, or text while preserving recognizable composition where appropriate.`
          : attachments.length > 0
            ? `Use the attached camera photo / uploaded image / file as the primary visual subject and transform or re-illustrate it according to the user's edit instruction.`
            : `Create a clean, edited composition matching the user's instruction and write helpful creative copy/summary in writtenContent.`,
        `Also provide clear creative notes or copy in "writtenContent" summarizing the edits made or captions/text requested.`
      );
    } else {
      instructionLines.push(
        `Create a detailed, visually rich, multi-layered SVG artwork for the user's request.`,
        `User Prompt: ${params.prompt}`,
        `Style: ${style}`,
        `Canvas Size: ${dims.width}x${dims.height} (viewBox="0 0 ${dims.width} ${dims.height}")`,
        attachments.length > 0
          ? `Incorporate visual inspiration, layout, subject details, or file context from the attached camera/photo/file inputs.`
          : '',
        `Requirements:`,
        `1. Craft a full-bleed background with rich atmospheric <linearGradient> / <radialGradient> lighting inside <defs>.`,
        `2. Build multi-layered scene composition (background environment, lighting glow/rays, detailed midground subjects, crisp foreground depth, highlights, and subtle shadows) using ${thinkHarder ? '55-105' : '35-85'} expressive SVG elements (<path>, <circle>, <ellipse>, <rect>, <polygon>, <g>, opacity layers, filters/blur if helpful).`,
        `3. Stay 100% self-contained: NO external URLs, NO <script>, NO <foreignObject>, NO watermark text unless specifically requested in the prompt.`,
        `4. Make it genuinely artistic, balanced, and recognizable for the exact subject described.`
      );
    }

    if (textNotes.length > 0) {
      instructionLines.push('', 'Attached Context:', ...textNotes);
    }
    if (plugins.length > 0) {
      instructionLines.push('', `Enabled Studio Plugins: ${plugins.join(', ')}`);
    }

    const userParts: Part[] = [
      ...attachmentParts,
      { text: instructionLines.filter(Boolean).join('\n') },
    ];

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [{ role: 'user', parts: userParts }],
      config: {
        thinkingConfig: {
          thinkingLevel: thinkHarder ? ThinkingLevel.XHIGH : ThinkingLevel.LOW,
        },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Short 3-6 word title' },
            refinedPrompt: {
              type: Type.STRING,
              description: 'Expanded descriptive visual prompt describing composition, lighting, colors, and mood',
            },
            writtenContent: {
              type: Type.STRING,
              description: 'Helpful captions, copywriting, or edit summary notes for the user',
            },
            palette: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '4 to 6 hex colors used in the artwork',
            },
            svgMarkup: {
              type: Type.STRING,
              description: `Complete self-contained <svg viewBox="0 0 ${dims.width} ${dims.height}" ...>...</svg> markup`,
            },
          },
          required: ['title', 'refinedPrompt', 'palette', 'svgMarkup'],
        },
      },
    });

    const rawJson = (response.text || '{}').trim();
    const parsed = JSON.parse(rawJson) as {
      title?: string;
      refinedPrompt?: string;
      writtenContent?: string;
      palette?: string[];
      svgMarkup?: string;
    };

    const sanitizedSvg = parsed.svgMarkup
      ? sanitizeSvgArtwork(parsed.svgMarkup, dims.width, dims.height)
      : null;

    if (!sanitizedSvg) {
      throw new Error('Image studio could not compose valid artwork for that prompt. Please try again.');
    }

    return {
      toolId: 'image',
      connected: true,
      targetModel: 'gemini-4-hydrogen (Free AI Image Studio)',
      status: 'connected',
      mode,
      message: isSticker
        ? 'Generated transparent die-cut sticker (exportable as transparent PNG & SVG).'
        : isEditMode
          ? 'Artwork edited and written notes prepared.'
          : 'Generated free with M2M AI Image Studio (exportable as PNG & SVG).',
      title: parsed.title?.trim() || params.prompt.slice(0, 48),
      refinedPrompt: parsed.refinedPrompt?.trim() || params.prompt,
      writtenContent: parsed.writtenContent?.trim() || undefined,
      palette: Array.isArray(parsed.palette) ? parsed.palette.slice(0, 6) : [],
      svgMarkup: sanitizedSvg,
      aspectRatio: ratio,
      style,
      width: dims.width,
      height: dims.height,
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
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
