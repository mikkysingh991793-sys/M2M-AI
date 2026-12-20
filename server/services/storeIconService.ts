interface CachedIconEntry {
  url: string | null;
  expiresAt: number;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6500;
const MAX_CACHE_SIZE = 2000;

const iconCache = new Map<string, CachedIconEntry>();
const inFlightLookups = new Map<string, Promise<string | null>>();

const VALID_PKG_REGEX = /^[a-zA-Z0-9._-]{3,160}$/;

function isTrustedIconCdn(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'play-lh.googleusercontent.com' ||
      host.endsWith('.googleusercontent.com') ||
      host.endsWith('.mzstatic.com')
    );
  } catch {
    return false;
  }
}

function normalizePlayIconUrl(raw: string): string {
  const cleaned = raw.trim().replace(/&amp;/g, '&');
  if (!cleaned) return '';
  // Replace Play Store blurred og:image suffix (=s0-br30) with crisp square 256px PNG
  if (cleaned.includes('play-lh.googleusercontent.com')) {
    return cleaned.replace(/=(s\d+|w\d+|h\d+)[^?&#]*/i, '=s256');
  }
  return cleaned;
}

function extractPlayOgImage(html: string): string | null {
  const matchA = html.match(/property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
  const matchB = html.match(/content=["']([^"']+)["'][^>]*property=["']og:image["']/i);
  const raw = matchA?.[1] || matchB?.[1] || '';
  if (!raw) return null;
  const normalized = normalizePlayIconUrl(raw);
  return isTrustedIconCdn(normalized) ? normalized : null;
}

async function fetchWithTimeout(url: string, headers: Record<string, string>): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { signal: controller.signal, headers });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function lookupGooglePlayIcon(pkg: string): Promise<string | null> {
  const url = `https://play.google.com/store/apps/details?id=${encodeURIComponent(pkg)}&hl=en&gl=IN`;
  const res = await fetchWithTimeout(url, {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Accept-Language': 'en-IN,en;q=0.9',
  });
  if (!res || !res.ok) return null;
  const html = await res.text();
  return extractPlayOgImage(html);
}

async function lookupItunesFallbackIcon(title: string): Promise<string | null> {
  const cleanTitle = title.replace(/\(play store\)/gi, '').trim().slice(0, 80);
  if (cleanTitle.length < 2) return null;
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&country=in&entity=software&limit=1`;
  const res = await fetchWithTimeout(url, {
    Accept: 'application/json',
    'User-Agent': 'M2MStoreIconResolver/1.0',
  });
  if (!res || !res.ok) return null;
  try {
    const data = (await res.json()) as {
      results?: Array<{ artworkUrl512?: string; artworkUrl100?: string }>;
    };
    const raw = data?.results?.[0]?.artworkUrl512 || data?.results?.[0]?.artworkUrl100 || '';
    if (!raw) return null;
    const sized = raw.replace(/\/\d+x\d+bb\.(png|jpg|webp)$/i, '/256x256bb.jpg');
    return isTrustedIconCdn(sized) ? sized : null;
  } catch {
    return null;
  }
}

function setCached(key: string, url: string | null): void {
  if (iconCache.size >= MAX_CACHE_SIZE) {
    const firstKey = iconCache.keys().next().value;
    if (firstKey) iconCache.delete(firstKey);
  }
  iconCache.set(key, {
    url,
    expiresAt: Date.now() + (url ? CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS),
  });
}

export function isValidPlayPackageId(pkg: string): boolean {
  return VALID_PKG_REGEX.test(pkg);
}

export async function resolveOfficialStoreIcon(
  pkg: string,
  title = ''
): Promise<string | null> {
  const cleanPkg = pkg.trim();
  if (!isValidPlayPackageId(cleanPkg)) return null;

  const cached = iconCache.get(cleanPkg);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  const existingJob = inFlightLookups.get(cleanPkg);
  if (existingJob) return existingJob;

  const job = (async () => {
    let resolved = await lookupGooglePlayIcon(cleanPkg);
    if (!resolved && title.trim()) {
      resolved = await lookupItunesFallbackIcon(title);
    }
    setCached(cleanPkg, resolved);
    return resolved;
  })();

  inFlightLookups.set(cleanPkg, job);
  try {
    return await job;
  } finally {
    inFlightLookups.delete(cleanPkg);
  }
}
