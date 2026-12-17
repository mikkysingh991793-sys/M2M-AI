import dns from 'node:dns/promises';
import net from 'node:net';

export interface BrowserLinkItem {
  text: string;
  url: string;
}

export interface VideoEmbedSuggestion {
  platform:
    | 'youtube'
    | 'tiktok'
    | 'instagram'
    | 'facebook'
    | 'vimeo'
    | 'dailymotion'
    | 'direct_video'
    | 'direct_audio';
  embedUrl: string;
  playableInHtmlVideo: boolean;
  label: string;
}

export interface InspectedWebPage {
  requestedUrl: string;
  finalUrl: string;
  hostname: string;
  title: string;
  description: string;
  siteName: string;
  faviconUrl: string;
  previewImageUrl: string;
  contentType: string;
  frameAllowedHint: boolean;
  frameBlockedReason: string | null;
  embedSuggestion: VideoEmbedSuggestion | null;
  detectedVideoUrls: string[];
  paragraphs: string[];
  links: BrowserLinkItem[];
  fetchedAt: string;
  canonicalUrl?: string;
  robotsMeta?: string;
  h1Text?: string;
  wordCount?: number;
  responseTimeMs?: number;
}

const PRIVATE_HOSTNAME_SUFFIXES = ['.local', '.internal', '.localhost', '.arpa', '.lan', '.home'];
const DNS_CACHE = new Map<string, { expiresAt: number; addresses: Array<{ address: string }> }>();
const DNS_CACHE_TTL_MS = 5 * 60 * 1000;

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // Link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isBlockedIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase();
  const ver = net.isIP(cleaned);
  if (ver === 4) {
    return isBlockedIpv4(cleaned);
  }
  if (ver === 6) {
    if (cleaned === '::' || cleaned === '::1') return true;
    if (cleaned.startsWith('fe80:') || cleaned.startsWith('fc') || cleaned.startsWith('fd')) {
      return true;
    }
    if (cleaned.startsWith('ff')) return true;
    if (cleaned.startsWith('::ffff:')) {
      const mapped = cleaned.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) {
        return isBlockedIpv4(mapped);
      }
    }
    return false;
  }
  return true;
}

export async function assertSafePublicHttpUrl(rawInput: string): Promise<URL> {
  let candidate = rawInput.trim();
  if (!candidate || candidate.length > 8192) {
    throw new Error('Please enter a valid web address (1 to 8,192 characters).');
  }

  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  } else if (
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate) &&
    !/\s/.test(candidate) &&
    /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}([/:?#].*)?$/.test(candidate)
  ) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid URL format. Please include a valid domain such as https://example.com.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// web addresses are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in web URLs are not allowed.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    PRIVATE_HOSTNAME_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    throw new Error('Local and private network hosts cannot be inspected.');
  }

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new Error('Private or loopback IP addresses cannot be accessed.');
    }
    return parsed;
  }

  const now = Date.now();
  const cachedDns = DNS_CACHE.get(hostname);
  let resolved: Array<{ address: string }>;
  if (cachedDns && cachedDns.expiresAt > now) {
    resolved = cachedDns.addresses;
  } else {
    try {
      resolved = await dns.lookup(hostname, { all: true });
    } catch {
      throw new Error(`Could not resolve domain "${hostname}". Check spelling or try searching instead.`);
    }

    if (!resolved || resolved.length === 0) {
      throw new Error(`No public DNS records found for "${hostname}".`);
    }
    if (DNS_CACHE.size >= 500) {
      const oldestKey = DNS_CACHE.keys().next().value;
      if (oldestKey) DNS_CACHE.delete(oldestKey);
    }
    DNS_CACHE.set(hostname, {
      expiresAt: now + DNS_CACHE_TTL_MS,
      addresses: resolved,
    });
  }

  for (const record of resolved) {
    if (isBlockedIp(record.address)) {
      throw new Error('Target domain resolves to a restricted network address.');
    }
  }

  return parsed;
}

export function resolveEmbedSuggestion(urlStr: string): VideoEmbedSuggestion | null {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname;

  if (/\.(mp4|webm|ogg|mov|m4v)(\?.*)?$/i.test(path)) {
    return {
      platform: 'direct_video',
      embedUrl: parsed.toString(),
      playableInHtmlVideo: true,
      label: 'Direct Video Stream',
    };
  }
  if (/\.(mp3|wav|m4a|aac|flac)(\?.*)?$/i.test(path)) {
    return {
      platform: 'direct_audio',
      embedUrl: parsed.toString(),
      playableInHtmlVideo: true,
      label: 'Direct Audio Stream',
    };
  }

  // YouTube (including music.youtube.com & youtube-nocookie.com)
  if (
    host === 'youtu.be' ||
    host.endsWith('youtube.com') ||
    host.endsWith('youtube-nocookie.com')
  ) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = path.split('/').filter(Boolean)[0] || '';
    } else if (path === '/watch') {
      videoId = parsed.searchParams.get('v') || '';
    } else {
      const match = path.match(/^\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
      if (match) videoId = match[1];
    }
    if (/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return {
        platform: 'youtube',
        embedUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1&enablejsapi=1`,
        playableInHtmlVideo: false,
        label: 'YouTube Video Player',
      };
    }
  }

  // TikTok post/video URL -> official TikTok v2 embed
  if (host.endsWith('tiktok.com')) {
    const match = path.match(/\/video\/(\d{8,24})/);
    if (match) {
      return {
        platform: 'tiktok',
        embedUrl: `https://www.tiktok.com/embed/v2/${match[1]}`,
        playableInHtmlVideo: false,
        label: 'TikTok Embedded Video',
      };
    }
  }

  // Instagram Post / Reel / TV URL -> official embed endpoint
  if (host.endsWith('instagram.com')) {
    const match = path.match(/^\/(p|reel|reels|tv)\/([a-zA-Z0-9_-]{5,40})/);
    if (match) {
      const kind = match[1] === 'reels' ? 'reel' : match[1];
      return {
        platform: 'instagram',
        embedUrl: `https://www.instagram.com/${kind}/${match[2]}/embed`,
        playableInHtmlVideo: false,
        label: 'Instagram Post / Reel Player',
      };
    }
  }

  // Facebook Video / Reel / Watch URL -> official video plugin
  if (host.endsWith('facebook.com') || host === 'fb.watch') {
    if (
      path.includes('/videos/') ||
      path.includes('/reel/') ||
      path.includes('/watch') ||
      path.includes('/share/v/') ||
      path.includes('/share/r/') ||
      (path === '/video.php' && parsed.searchParams.has('v')) ||
      host === 'fb.watch'
    ) {
      return {
        platform: 'facebook',
        embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
          parsed.toString()
        )}&show_text=false&width=720`,
        playableInHtmlVideo: false,
        label: 'Facebook Video Player',
      };
    }
  }

  // Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const match = path.match(/\/(?:video\/)?(\d{5,14})/);
    if (match) {
      return {
        platform: 'vimeo',
        embedUrl: `https://player.vimeo.com/video/${match[1]}?autoplay=1`,
        playableInHtmlVideo: false,
        label: 'Vimeo Player',
      };
    }
  }

  // Dailymotion
  if (host === 'dailymotion.com' || host === 'dai.ly') {
    const match = path.match(/\/(?:video\/)?([a-zA-Z0-9]{5,12})/);
    if (match) {
      return {
        platform: 'dailymotion',
        embedUrl: `https://www.dailymotion.com/embed/video/${match[1]}`,
        playableInHtmlVideo: false,
        label: 'Dailymotion Player',
      };
    }
  }

  return null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d{1,5});/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 65536 ? String.fromCharCode(code) : ' ';
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

function extractMetaTag(html: string, attrName: string, attrValue: string): string {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]*${attrName}\\s*=\\s*["']${escaped}["'][^>]*content\\s*=\\s*["']([^"']{1,600})["'][^>]*>`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]*content\\s*=\\s*["']([^"']{1,600})["'][^>]*${attrName}\\s*=\\s*["']${escaped}["'][^>]*>`,
    'i'
  );
  const match = html.match(re1) || html.match(re2);
  return match?.[1] ? decodeHtmlEntities(match[1].trim()) : '';
}

function resolveSafeHttpHref(raw: string, baseUrl: string): string {
  try {
    const resolved = new URL(raw, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return '';
    return resolved.toString();
  } catch {
    return '';
  }
}

function detectFrameBlocking(headers: Headers, hostname: string): {
  allowed: boolean;
  reason: string | null;
} {
  const xfo = (headers.get('x-frame-options') || '').trim().toUpperCase();
  if (xfo.includes('DENY') || xfo.includes('SAMEORIGIN')) {
    return {
      allowed: false,
      reason: `${hostname} sends X-Frame-Options (${xfo}), which prevents direct full-site embedding inside frames. Reader & Media view and Social Embeds remain available below.`,
    };
  }

  const csp = headers.get('content-security-policy') || '';
  const faMatch = csp.match(/frame-ancestors\s+([^;]+)/i);
  if (faMatch) {
    const directive = faMatch[1].trim().toLowerCase();
    if (
      directive.includes("'none'") ||
      directive.includes("'self'") ||
      !directive.includes('*')
    ) {
      return {
        allowed: false,
        reason: `${hostname} enforces Content-Security-Policy frame-ancestors restrictions on external embedding. Reader & Media view and Playable Video detection are active.`,
      };
    }
  }

  return { allowed: true, reason: null };
}

export async function inspectWebPage(rawUrl: string): Promise<InspectedWebPage> {
  const startedAt = Date.now();
  let currentUrl = await assertSafePublicHttpUrl(rawUrl);
  let response: Response | null = null;

  for (let hop = 0; hop < 4; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,video/*;q=0.8,*/*;q=0.5',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) break;
      const nextResolved = new URL(location, currentUrl).toString();
      currentUrl = await assertSafePublicHttpUrl(nextResolved);
      continue;
    }
    break;
  }

  if (!response) {
    throw new Error('Unable to reach the requested web address.');
  }

  const finalUrl = currentUrl.toString();
  const hostname = currentUrl.hostname.toLowerCase();
  const contentType = (response.headers.get('content-type') || 'text/html').toLowerCase();
  const frameCheck = detectFrameBlocking(response.headers, hostname);
  const directEmbedSuggestion = resolveEmbedSuggestion(finalUrl);

  // Handle direct video/audio streams immediately without downloading large media payloads
  if (contentType.startsWith('video/') || contentType.startsWith('audio/')) {
    const isAudio = contentType.startsWith('audio/');
    return {
      requestedUrl: rawUrl,
      finalUrl,
      hostname,
      title: currentUrl.pathname.split('/').filter(Boolean).pop() || hostname,
      description: `Direct ${isAudio ? 'audio' : 'video'} media stream (${contentType}).`,
      siteName: hostname,
      faviconUrl: `https://${hostname}/favicon.ico`,
      previewImageUrl: '',
      contentType,
      frameAllowedHint: true,
      frameBlockedReason: null,
      embedSuggestion: {
        platform: isAudio ? 'direct_audio' : 'direct_video',
        embedUrl: finalUrl,
        playableInHtmlVideo: true,
        label: isAudio ? 'Direct Audio Stream' : 'Direct Video Stream',
      },
      detectedVideoUrls: [finalUrl],
      paragraphs: [],
      links: [],
      fetchedAt: new Date().toISOString(),
      responseTimeMs: Math.max(1, Date.now() - startedAt),
    };
  }

  let html = '';
  if (
    contentType.includes('text/html') ||
    contentType.includes('application/xhtml+xml') ||
    contentType.includes('text/plain')
  ) {
    const reader = response.body?.getReader();
    if (reader) {
      const chunks: Uint8Array[] = [];
      let total = 0;
      const maxBytes = 900_000;
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value);
        total += value.byteLength;
      }
      await reader.cancel().catch(() => {});
      const combined = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        combined.set(c, offset);
        offset += c.byteLength;
      }
      html = new TextDecoder('utf-8', { fatal: false }).decode(combined);
    }
  }

  const titleTagMatch = html.match(/<title[^>]*>([\s\S]{1,300}?)<\/title>/i);
  const ogTitle = extractMetaTag(html, 'property', 'og:title');
  const title =
    ogTitle ||
    (titleTagMatch ? stripTags(titleTagMatch[1]) : '') ||
    hostname;

  const description =
    extractMetaTag(html, 'property', 'og:description') ||
    extractMetaTag(html, 'name', 'description') ||
    extractMetaTag(html, 'name', 'twitter:description') ||
    '';

  const siteName = extractMetaTag(html, 'property', 'og:site_name') || hostname;
  const ogImage = extractMetaTag(html, 'property', 'og:image');
  const twitterImage = extractMetaTag(html, 'name', 'twitter:image');
  const previewImageUrl = resolveSafeHttpHref(ogImage || twitterImage, finalUrl);

  const iconMatch =
    html.match(/<link[^>]*rel=["'][^"']*icon[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>/i) ||
    html.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["'][^"']*icon[^"']*["'][^>]*>/i);
  const faviconUrl =
    resolveSafeHttpHref(iconMatch?.[1] || '/favicon.ico', finalUrl) ||
    `https://${hostname}/favicon.ico`;

  // Detect embedded / OpenGraph / HTML5 video URLs cleanly
  const detectedVideoSet = new Set<string>();
  const ogVideoCandidates = [
    extractMetaTag(html, 'property', 'og:video:secure_url'),
    extractMetaTag(html, 'property', 'og:video:url'),
    extractMetaTag(html, 'property', 'og:video'),
  ];
  for (const cand of ogVideoCandidates) {
    const resolved = resolveSafeHttpHref(cand, finalUrl);
    if (resolved) detectedVideoSet.add(resolved);
  }

  const videoSrcRegex = /<(?:video|source)[^>]*src=["']([^"']+)["'][^>]*>/gi;
  let vm: RegExpExecArray | null;
  while ((vm = videoSrcRegex.exec(html)) !== null && detectedVideoSet.size < 8) {
    const resolved = resolveSafeHttpHref(vm[1], finalUrl);
    if (resolved && /\.(mp4|webm|ogg|m3u8|mov)/i.test(resolved)) {
      detectedVideoSet.add(resolved);
    }
  }

  const detectedVideoUrls = Array.from(detectedVideoSet);
  const resolvedSuggestion =
    directEmbedSuggestion ||
    (detectedVideoUrls[0] ? resolveEmbedSuggestion(detectedVideoUrls[0]) : null) ||
    (detectedVideoUrls[0] && /\.(mp4|webm|ogg|mov)/i.test(detectedVideoUrls[0])
      ? {
          platform: 'direct_video' as const,
          embedUrl: detectedVideoUrls[0],
          playableInHtmlVideo: true,
          label: 'Detected Page Video',
        }
      : null);

  // Extract clean readable paragraphs
  const paragraphs: string[] = [];
  const pRegex = /<(?:h1|h2|h3|p)[^>]*>([\s\S]{25,900}?)<\/(?:h1|h2|h3|p)>/gi;
  let pm: RegExpExecArray | null;
  while ((pm = pRegex.exec(html)) !== null && paragraphs.length < 18) {
    const cleaned = stripTags(pm[1]);
    if (cleaned.length >= 28 && !paragraphs.includes(cleaned)) {
      paragraphs.push(cleaned);
    }
  }

  // Extract clean navigable links
  const links: BrowserLinkItem[] = [];
  const seenLinks = new Set<string>();
  const aRegex = /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]{1,180}?)<\/a>/gi;
  let am: RegExpExecArray | null;
  while ((am = aRegex.exec(html)) !== null && links.length < 24) {
    const resolved = resolveSafeHttpHref(am[1], finalUrl);
    const label = stripTags(am[2]).slice(0, 100);
    if (resolved && label.length >= 3 && !seenLinks.has(resolved)) {
      seenLinks.add(resolved);
      links.push({ text: label, url: resolved });
    }
  }

  const canonicalMatch =
    html.match(/<link[^>]*rel=["'][^"']*\bcanonical\b[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>/i) ||
    html.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["'][^"']*\bcanonical\b[^"']*["'][^>]*>/i);
  const canonicalUrl = resolveSafeHttpHref(canonicalMatch?.[1] || '', finalUrl) || finalUrl;
  const robotsMeta = extractMetaTag(html, 'name', 'robots') || '';
  const h1Match = html.match(/<h1[^>]*>([\s\S]{1,300}?)<\/h1>/i);
  const h1Text = h1Match?.[1] ? stripTags(h1Match[1]).slice(0, 180) : '';
  const bodyOnlyMatch = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  const plainWords = stripTags(bodyOnlyMatch?.[1] || html).split(/\s+/).filter(Boolean);
  const wordCount = plainWords.length;

  return {
    requestedUrl: rawUrl,
    finalUrl,
    hostname,
    title,
    description,
    siteName,
    faviconUrl,
    previewImageUrl,
    contentType,
    frameAllowedHint: frameCheck.allowed,
    frameBlockedReason: frameCheck.reason,
    embedSuggestion: resolvedSuggestion,
    detectedVideoUrls,
    paragraphs,
    links,
    fetchedAt: new Date().toISOString(),
    canonicalUrl,
    robotsMeta: robotsMeta || undefined,
    h1Text: h1Text || undefined,
    wordCount,
    responseTimeMs: Math.max(1, Date.now() - startedAt),
  };
}
