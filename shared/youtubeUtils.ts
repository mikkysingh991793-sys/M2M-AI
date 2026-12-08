export interface ParsedYouTubeInput {
  videoId: string | null;
  playlistId: string | null;
  startSeconds: number;
  canonicalWatchUrl: string | null;
}

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const PLAYLIST_ID_REGEX = /^[a-zA-Z0-9_-]{10,64}$/;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

export function parseYouTubeTimeParam(raw: string | null | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.trim().toLowerCase();
  if (/^\d+$/.test(cleaned)) {
    const secs = Number.parseInt(cleaned, 10);
    return Number.isFinite(secs) && secs >= 0 ? Math.min(secs, 86400) : 0;
  }

  // Matches formats like 1h2m30s, 5m10s, 45s
  const hmsMatch = cleaned.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (hmsMatch && (hmsMatch[1] || hmsMatch[2] || hmsMatch[3])) {
    const h = Number.parseInt(hmsMatch[1] || '0', 10);
    const m = Number.parseInt(hmsMatch[2] || '0', 10);
    const s = Number.parseInt(hmsMatch[3] || '0', 10);
    const total = h * 3600 + m * 60 + s;
    return Number.isFinite(total) && total >= 0 ? Math.min(total, 86400) : 0;
  }

  // Matches mm:ss or hh:mm:ss
  const colonMatch = cleaned.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (colonMatch) {
    if (colonMatch[3] !== undefined) {
      const h = Number.parseInt(colonMatch[1], 10);
      const m = Number.parseInt(colonMatch[2], 10);
      const s = Number.parseInt(colonMatch[3], 10);
      if (m < 60 && s < 60) return Math.min(h * 3600 + m * 60 + s, 86400);
    } else {
      const m = Number.parseInt(colonMatch[1], 10);
      const s = Number.parseInt(colonMatch[2], 10);
      if (s < 60) return Math.min(m * 60 + s, 86400);
    }
  }

  return 0;
}

export function formatSecondsTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function extractYouTubeVideoId(input: string): string | null {
  return parseYouTubeInput(input).videoId;
}

export function parseYouTubeInput(rawInput: string): ParsedYouTubeInput {
  const empty: ParsedYouTubeInput = {
    videoId: null,
    playlistId: null,
    startSeconds: 0,
    canonicalWatchUrl: null,
  };
  const trimmed = rawInput.trim();
  if (!trimmed) return empty;

  if (VIDEO_ID_REGEX.test(trimmed)) {
    return {
      videoId: trimmed,
      playlistId: null,
      startSeconds: 0,
      canonicalWatchUrl: `https://www.youtube.com/watch?v=${trimmed}`,
    };
  }

  let parsedUrl: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsedUrl = new URL(withProtocol);
  } catch {
    return empty;
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    return empty;
  }

  const host = parsedUrl.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return empty;
  }

  let videoId: string | null = null;
  const pathParts = parsedUrl.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    if (pathParts[0] && VIDEO_ID_REGEX.test(pathParts[0])) {
      videoId = pathParts[0];
    }
  } else {
    const vParam = parsedUrl.searchParams.get('v');
    if (vParam && VIDEO_ID_REGEX.test(vParam)) {
      videoId = vParam;
    } else if (
      pathParts.length >= 2 &&
      ['embed', 'shorts', 'live', 'v'].includes(pathParts[0]) &&
      VIDEO_ID_REGEX.test(pathParts[1])
    ) {
      videoId = pathParts[1];
    }
  }

  const rawList = parsedUrl.searchParams.get('list');
  const playlistId = rawList && PLAYLIST_ID_REGEX.test(rawList) ? rawList : null;

  const rawTime =
    parsedUrl.searchParams.get('t') ||
    parsedUrl.searchParams.get('start') ||
    parsedUrl.hash.replace(/^#t=/i, '');
  const startSeconds = parseYouTubeTimeParam(rawTime);

  return {
    videoId,
    playlistId,
    startSeconds,
    canonicalWatchUrl: videoId ? `https://www.youtube.com/watch?v=${videoId}` : null,
  };
}

export function buildYouTubeWatchUrl(videoId: string): string | null {
  if (!VIDEO_ID_REGEX.test(videoId)) return null;
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function buildYouTubeEmbedUrl(
  videoId: string | null,
  options?: {
    startSeconds?: number;
    autoplay?: boolean;
    playlistId?: string | null;
    privacyMode?: boolean;
  }
): string | null {
  const start = Math.max(0, Math.min(86400, Math.floor(options?.startSeconds || 0)));
  const autoplay = options?.autoplay ? '1' : '0';
  const host = options?.privacyMode
    ? 'https://www.youtube-nocookie.com'
    : 'https://www.youtube.com';
  const browserOrigin =
    typeof window !== 'undefined' &&
    window.location?.origin &&
    /^https?:\/\//i.test(window.location.origin)
      ? window.location.origin
      : '';

  if (videoId && VIDEO_ID_REGEX.test(videoId)) {
    const params = new URLSearchParams({
      rel: '0',
      playsinline: '1',
      enablejsapi: '1',
      autoplay,
    });
    if (browserOrigin) {
      params.set('origin', browserOrigin);
    }
    if (start > 0) {
      params.set('start', String(start));
    }
    if (options?.playlistId && PLAYLIST_ID_REGEX.test(options.playlistId)) {
      params.set('list', options.playlistId);
    }
    return `${host}/embed/${videoId}?${params.toString()}`;
  }

  if (options?.playlistId && PLAYLIST_ID_REGEX.test(options.playlistId)) {
    const params = new URLSearchParams({
      listType: 'playlist',
      list: options.playlistId,
      rel: '0',
      playsinline: '1',
      enablejsapi: '1',
      autoplay,
    });
    if (browserOrigin) {
      params.set('origin', browserOrigin);
    }
    return `${host}/embed/videoseries?${params.toString()}`;
  }

  return null;
}

export function findFirstYouTubeUrlInText(text: string): string | null {
  const matches = extractYouTubeLinksFromText(text);
  return matches.length > 0 ? matches[0].url : null;
}

export function extractYouTubeLinksFromText(
  text: string
): Array<{ videoId: string; url: string }> {
  const regex =
    /https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?[^\s)\]>]+|shorts\/[a-zA-Z0-9_-]{11}|live\/[a-zA-Z0-9_-]{11}|embed\/[a-zA-Z0-9_-]{11})|youtu\.be\/[a-zA-Z0-9_-]{11}[^\s)\]>]*)/gi;
  const seen = new Set<string>();
  const results: Array<{ videoId: string; url: string }> = [];

  for (const match of text.matchAll(regex)) {
    const cleanedUrl = match[0].replace(/[.,;!?]+$/, '');
    const parsed = parseYouTubeInput(cleanedUrl);
    if (parsed.videoId && !seen.has(parsed.videoId)) {
      seen.add(parsed.videoId);
      results.push({
        videoId: parsed.videoId,
        url: `https://www.youtube.com/watch?v=${parsed.videoId}`,
      });
    }
  }

  return results;
}

export function extractTimestampsFromMarkdown(
  markdown: string
): Array<{ label: string; seconds: number }> {
  const regex = /\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/g;
  const seen = new Set<number>();
  const items: Array<{ label: string; seconds: number }> = [];

  for (const match of markdown.matchAll(regex)) {
    const raw = match[0];
    const secs = parseYouTubeTimeParam(raw);
    if (!seen.has(secs) && secs >= 0) {
      seen.add(secs);
      items.push({ label: raw, seconds: secs });
      if (items.length >= 16) break;
    }
  }

  return items;
}
