import { searchYouTubeVideos, type YouTubeSearchVideoItem } from './youtubeService.ts';

export interface VerifiedImageItem {
  title: string;
  imageUrl: string;
  sourceUrl: string;
  sourceName: string;
}

export interface TopicVisualMedia {
  images: VerifiedImageItem[];
  videos: YouTubeSearchVideoItem[];
}

const STOP_PHRASES_REGEX =
  /\b(with|show|give|tell|please|explain|correct|accurate|answers?|this|me|and|for|of|the|in|images?|photos?|pictures?|posters?|videos?|trailers?|diagrams?|charts?|visuals?|infographics?)\b/gi;

function buildCleanMediaQuery(rawPrompt: string): string {
  const cleaned = rawPrompt
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(STOP_PHRASES_REGEX, ' ')
    .replace(/[^\p{L}\p{N}\s:&'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  return cleaned || rawPrompt.replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function shouldEnrichVisualMedia(
  toolId: string,
  prompt: string,
  forceEnrich = false
): boolean {
  if (forceEnrich) return prompt.trim().length >= 2;
  if (toolId !== 'chat' && toolId !== 'study' && toolId !== 'video' && toolId !== 'business') {
    return false;
  }
  const lower = prompt.toLowerCase();
  // Skip purely editorial text transforms
  if (
    lower.includes('fix grammar') ||
    lower.includes('proofread') ||
    lower.includes('rewrite this sentence')
  ) {
    return false;
  }
  return (
    /\b(image|images|photo|photos|picture|pictures|poster|posters|video|videos|trailer|trailers|diagram|diagrams|chart|charts|visual|visuals|infographic|show|watch|movie|movies|film|films|top \d+|highest|largest|biggest|best|world|explain|how does|history|science|biology|physics|space|planet|country|city|architecture)\b/i.test(
      lower
    ) || prompt.trim().length >= 12
  );
}

function scoreTitleMatch(title: string, queryText: string): number {
  const normTitle = title.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const normQuery = queryText.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!normTitle || !normQuery) return 0;
  let score = 0;
  if (normTitle === normQuery) score += 1000;
  else if (normTitle.includes(normQuery)) score += 350;

  const qTokens = Array.from(new Set(normQuery.split(' ').filter((t) => t.length >= 2)));
  const titleWords = new Set(normTitle.split(' '));
  let matched = 0;
  for (const tok of qTokens) {
    if (titleWords.has(tok) || normTitle.includes(tok)) {
      matched += 1;
      score += 40;
    }
  }
  if (qTokens.length > 0 && matched === qTokens.length) {
    score += 200;
  }
  return score;
}

async function fetchWikimediaCommonsImages(queryText: string, limitCount = 6): Promise<VerifiedImageItem[]> {
  if (!queryText) return [];
  const apiUrl =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6` +
    `&gsrsearch=${encodeURIComponent(queryText)}&gsrlimit=${Math.min(14, limitCount + 6)}` +
    `&prop=imageinfo&iiprop=url|mime&iiurlwidth=640&format=json`;

  try {
    const resp = await fetch(apiUrl, {
      signal: AbortSignal.timeout(3500),
      headers: { 'User-Agent': 'M2M-AI-Studio/1.0 (https://m2m.ai)' },
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            index?: number;
            title?: string;
            imageinfo?: Array<{
              thumburl?: string;
              url?: string;
              descriptionurl?: string;
              mime?: string;
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages || {}).sort((a, b) => {
      const scoreDiff = scoreTitleMatch(b.title || '', queryText) - scoreTitleMatch(a.title || '', queryText);
      if (scoreDiff !== 0) return scoreDiff;
      return (a.index ?? 999) - (b.index ?? 999);
    });
    const results: VerifiedImageItem[] = [];
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      const mime = (info?.mime || '').toLowerCase();
      if (!mime.startsWith('image/') || mime.includes('tiff') || mime.includes('svg') || mime.includes('gif')) {
        continue;
      }
      const imageUrl = info?.thumburl || info?.url || '';
      if (!imageUrl.startsWith('https://')) continue;
      const cleanTitle = (p.title || 'Reference Image')
        .replace(/^File:/i, '')
        .replace(/\.[a-z0-9]+$/i, '')
        .replace(/_/g, ' ')
        .trim()
        .slice(0, 100);

      results.push({
        title: cleanTitle || 'Wikimedia Image',
        imageUrl,
        sourceUrl: info?.descriptionurl || imageUrl,
        sourceName: 'Wikimedia Commons',
      });
      if (results.length >= limitCount) break;
    }
    return results;
  } catch {
    return [];
  }
}

async function fetchWikipediaTopicImages(queryText: string, limitCount = 4): Promise<VerifiedImageItem[]> {
  if (!queryText) return [];
  const apiUrl =
    `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
    `&gsrsearch=${encodeURIComponent(queryText)}&gsrlimit=${limitCount + 5}` +
    `&prop=pageimages|info&piprop=thumbnail&pithumbsize=640&inprop=url&format=json`;

  try {
    const resp = await fetch(apiUrl, {
      signal: AbortSignal.timeout(3500),
      headers: { 'User-Agent': 'M2M-AI-Studio/1.0 (https://m2m.ai)' },
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            index?: number;
            title?: string;
            fullurl?: string;
            thumbnail?: { source?: string };
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages || {}).sort((a, b) => {
      const scoreDiff = scoreTitleMatch(b.title || '', queryText) - scoreTitleMatch(a.title || '', queryText);
      if (scoreDiff !== 0) return scoreDiff;
      return (a.index ?? 999) - (b.index ?? 999);
    });
    const results: VerifiedImageItem[] = [];
    for (const p of pages) {
      const imageUrl = p.thumbnail?.source || '';
      if (!imageUrl.startsWith('https://') || /\.(svg|gif)(\?|$)/i.test(imageUrl)) continue;
      results.push({
        title: (p.title || 'Wikipedia Topic').slice(0, 100),
        imageUrl,
        sourceUrl: p.fullurl || imageUrl,
        sourceName: 'Wikipedia',
      });
      if (results.length >= limitCount) break;
    }
    return results;
  } catch {
    return [];
  }
}

export async function fetchTopicVisualMedia(params: {
  toolId: string;
  prompt: string;
  forceEnrich?: boolean;
}): Promise<TopicVisualMedia> {
  if (!shouldEnrichVisualMedia(params.toolId, params.prompt, Boolean(params.forceEnrich))) {
    return { images: [], videos: [] };
  }

  const baseQuery = buildCleanMediaQuery(params.prompt);
  if (!baseQuery || baseQuery.length < 2) {
    return { images: [], videos: [] };
  }

  const [wikiOutcome, commonsOutcome, youtubeOutcome] = await Promise.allSettled([
    fetchWikipediaTopicImages(baseQuery, 5),
    fetchWikimediaCommonsImages(baseQuery, 5),
    searchYouTubeVideos(baseQuery),
  ]);

  const rawCandidates: VerifiedImageItem[] = [];
  if (wikiOutcome.status === 'fulfilled') rawCandidates.push(...wikiOutcome.value);
  if (commonsOutcome.status === 'fulfilled') rawCandidates.push(...commonsOutcome.value);

  rawCandidates.sort(
    (a, b) => scoreTitleMatch(b.title, baseQuery) - scoreTitleMatch(a.title, baseQuery)
  );
  const topScore = rawCandidates[0] ? scoreTitleMatch(rawCandidates[0].title, baseQuery) : 0;

  const images: VerifiedImageItem[] = [];
  const seenImgUrls = new Set<string>();

  const pushImage = (item: VerifiedImageItem) => {
    if (!seenImgUrls.has(item.imageUrl) && images.length < 6) {
      seenImgUrls.add(item.imageUrl);
      images.push(item);
    }
  };

  for (const item of rawCandidates) {
    const s = scoreTitleMatch(item.title, baseQuery);
    // Avoid pulling unrelated co-mentioned figures (e.g., Diljit Dosanjh on Honey Singh search) when exact matches exist
    if (topScore >= 200 && s < 40) continue;
    pushImage(item);
  }

  const videos =
    youtubeOutcome.status === 'fulfilled' ? youtubeOutcome.value.slice(0, 6) : [];

  // For entertainment/movie/trending queries where Wikipedia omits non-free posters,
  // supplement the visual gallery with verified YouTube HD key-frame visuals alongside playable videos.
  if (images.length < 3 && videos.length > 0) {
    for (const v of videos) {
      pushImage({
        title: v.title.slice(0, 90),
        imageUrl: v.thumbnailUrl,
        sourceUrl: v.canonicalUrl,
        sourceName: v.channelName || 'YouTube Visual',
      });
    }
  }

  return { images, videos };
}
