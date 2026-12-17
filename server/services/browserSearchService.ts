import { ThinkingLevel } from '@google/genai';
import {
  getClient,
  isModelInCooldown,
  reportModelTransientError,
} from './geminiService.ts';
import { fetchTopicVisualMedia } from './mediaSearchService.ts';
import { shouldUseCloudAi } from './m2mSelfEngine.ts';

export type SearchEngineId =
  | 'google'
  | 'bing'
  | 'duckduckgo'
  | 'baidu'
  | 'yahoo'
  | 'yandex'
  | 'naver';

export interface SearchWebResultItem {
  title: string;
  url: string;
  displayHost: string;
  snippet: string;
  publishedAt?: string;
}

export interface WikipediaKnowledgePayload {
  title: string;
  description: string;
  extract: string;
  fullExtract: string;
  url: string;
  thumbnailUrl?: string;
  relatedArticles: Array<{
    title: string;
    snippet: string;
    url: string;
  }>;
}

export interface AiOverviewSourceCard {
  title: string;
  host: string;
  url: string;
  snippet: string;
  imageUrl?: string;
}

export interface SearchResponsePayload {
  query: string;
  engine: SearchEngineId;
  engineName: string;
  directEngineUrl: string;
  aiOverview: {
    summary: string;
    headlineHighlight?: string;
    secondaryHeading?: string;
    secondaryPoints?: string[];
    expandedDetails?: string;
    sources: Array<{ title: string; uri: string }>;
    sourceCards?: AiOverviewSourceCard[];
    modeLabel: string;
  } | null;
  wikipedia: WikipediaKnowledgePayload | null;
  webResults: SearchWebResultItem[];
  newsResults: SearchWebResultItem[];
  images: Array<{
    title: string;
    imageUrl: string;
    sourceUrl: string;
    sourceName: string;
  }>;
  videos: Array<{
    videoId: string;
    title: string;
    channelName: string;
    thumbnailUrl: string;
    canonicalUrl: string;
  }>;
  fetchedAt: string;
}

export interface LiveWebAiGrounding {
  contextBlock: string;
  sources: Array<{ title: string; uri: string }>;
}

const LIVE_GROUNDING_CACHE = new Map<string, { expiresAt: number; data: LiveWebAiGrounding | null }>();
const LIVE_GROUNDING_TTL_MS = 90_000;
const SEARCH_CACHE = new Map<string, { expiresAt: number; payload: SearchResponsePayload }>();
const SEARCH_CACHE_TTL_MS = 60_000;

const ENGINE_META: Record<
  SearchEngineId,
  { name: string; buildUrl: (q: string) => string }
> = {
  google: {
    name: 'Google',
    buildUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  },
  bing: {
    name: 'Microsoft Bing',
    buildUrl: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}`,
  },
  duckduckgo: {
    name: 'DuckDuckGo',
    buildUrl: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
  },
  baidu: {
    name: 'Baidu',
    buildUrl: (q) => `https://www.baidu.com/s?wd=${encodeURIComponent(q)}`,
  },
  yahoo: {
    name: 'Yahoo',
    buildUrl: (q) => `https://search.yahoo.com/search?p=${encodeURIComponent(q)}`,
  },
  yandex: {
    name: 'Yandex',
    buildUrl: (q) => `https://yandex.com/search/?text=${encodeURIComponent(q)}`,
  },
  naver: {
    name: 'Naver',
    buildUrl: (q) => `https://search.naver.com/search.naver?query=${encodeURIComponent(q)}`,
  },
};

export function normalizeSearchEngineId(raw: string): SearchEngineId {
  const lower = raw.trim().toLowerCase();
  if (
    lower === 'google' ||
    lower === 'bing' ||
    lower === 'duckduckgo' ||
    lower === 'baidu' ||
    lower === 'yahoo' ||
    lower === 'yandex' ||
    lower === 'naver'
  ) {
    return lower;
  }
  return 'google';
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeDisplayHost(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function isSafeHttpUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function unwrapSearchResultUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.hostname.endsWith('bing.com') &&
      parsed.pathname.toLowerCase().includes('apiclick.aspx')
    ) {
      const target = parsed.searchParams.get('url');
      if (target && isSafeHttpUrl(target)) {
        return target;
      }
    }
  } catch {
    // ignore malformed URL
  }
  return rawUrl;
}

async function fetchBingRss(
  url: string,
  limit = 12,
  timeoutMs = 4500
): Promise<SearchWebResultItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!resp.ok) return [];
    const xml = await resp.text();
    const items: SearchWebResultItem[] = [];
    const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
    let m: RegExpExecArray | null;
    while ((m = itemRegex.exec(xml)) !== null && items.length < limit) {
      const block = m[1];
      const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
      const linkMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
      const descMatch = block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i);
      const dateMatch = block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i);

      const rawLink = linkMatch ? unwrapSearchResultUrl(decodeXmlEntities(linkMatch[1])) : '';
      const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
      const snippet = descMatch ? decodeXmlEntities(descMatch[1]) : '';
      const publishedAt = dateMatch ? decodeXmlEntities(dateMatch[1]) : undefined;

      if (title && isSafeHttpUrl(rawLink)) {
        items.push({
          title,
          url: rawLink,
          displayHost: safeDisplayHost(rawLink),
          snippet,
          publishedAt,
        });
      }
    }
    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWikipediaSummaryLite(query: string): Promise<{
  title: string;
  description: string;
  extract: string;
  url: string;
} | null> {
  const headers = {
    'User-Agent': 'M2MAI-Browser/1.0 (+https://en.wikipedia.org)',
    Accept: 'application/json',
  };
  try {
    const searchUrl =
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}` +
      `&srlimit=2&format=json&utf8=1`;
    const searchResp = await fetch(searchUrl, {
      signal: AbortSignal.timeout(2000),
      headers,
    });
    if (!searchResp.ok) return null;
    const searchJson = (await searchResp.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    };
    const topTitle = searchJson.query?.search?.[0]?.title;
    if (!topTitle) return null;

    const encodedSlug = encodeURIComponent(topTitle.replace(/\s+/g, '_'));
    const sumResp = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodedSlug}`,
      { signal: AbortSignal.timeout(1800), headers }
    );
    if (!sumResp.ok) {
      return {
        title: topTitle,
        description: '',
        extract: decodeXmlEntities(searchJson.query?.search?.[0]?.snippet || ''),
        url: `https://en.wikipedia.org/wiki/${encodedSlug}`,
      };
    }
    const sj = (await sumResp.json()) as {
      title?: string;
      description?: string;
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
    };
    return {
      title: sj.title || topTitle,
      description: sj.description || '',
      extract: (sj.extract || '').slice(0, 700),
      url:
        sj.content_urls?.desktop?.page && isSafeHttpUrl(sj.content_urls.desktop.page)
          ? sj.content_urls.desktop.page
          : `https://en.wikipedia.org/wiki/${encodedSlug}`,
    };
  } catch {
    return null;
  }
}

function cleanQueryForLiveSearch(rawPrompt: string): string {
  return rawPrompt
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

export async function fetchLiveWebContextForAi(
  rawQuery: string
): Promise<LiveWebAiGrounding | null> {
  const query = cleanQueryForLiveSearch(rawQuery);
  if (query.length < 3) return null;

  const cacheKey = query.toLowerCase();
  const cached = LIVE_GROUNDING_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const [wiki, webRss, newsRss] = await Promise.all([
    fetchWikipediaSummaryLite(query),
    fetchBingRss(`https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`, 8, 2400),
    fetchBingRss(
      `https://www.bing.com/news/search?format=rss&q=${encodeURIComponent(query)}`,
      5,
      2400
    ),
  ]);

  const lines: string[] = [];
  const sourcesMap = new Map<string, { title: string; uri: string }>();

  if (newsRss.length > 0) {
    lines.push('Latest Live News:');
    for (const item of newsRss.slice(0, 4)) {
      lines.push(
        `- ${item.title} (${item.displayHost}${item.publishedAt ? `, ${item.publishedAt}` : ''}): ${item.snippet.slice(0, 220)}`
      );
      if (!sourcesMap.has(item.url) && sourcesMap.size < 8) {
        sourcesMap.set(item.url, {
          title: `${item.title.slice(0, 64)} (${item.displayHost})`,
          uri: item.url,
        });
      }
    }
  }

  if (webRss.length > 0) {
    lines.push('Live Web Results:');
    for (const item of webRss.slice(0, 6)) {
      lines.push(
        `- ${item.title} (${item.displayHost}): ${item.snippet.slice(0, 240)} [${item.url}]`
      );
      if (!sourcesMap.has(item.url) && sourcesMap.size < 8) {
        sourcesMap.set(item.url, {
          title: `${item.title.slice(0, 64)} (${item.displayHost})`,
          uri: item.url,
        });
      }
    }
  }

  if (wiki?.extract) {
    lines.push(
      `Wikipedia Reference (${wiki.title}${wiki.description ? ` — ${wiki.description}` : ''}): ${wiki.extract}`
    );
    if (!sourcesMap.has(wiki.url) && sourcesMap.size < 8) {
      sourcesMap.set(wiki.url, { title: `Wikipedia · ${wiki.title}`, uri: wiki.url });
    }
  }

  const data: LiveWebAiGrounding | null =
    lines.length > 0
      ? {
          contextBlock: lines.join('\n'),
          sources: Array.from(sourcesMap.values()),
        }
      : null;

  if (LIVE_GROUNDING_CACHE.size > 60) {
    const firstKey = LIVE_GROUNDING_CACHE.keys().next().value;
    if (firstKey) LIVE_GROUNDING_CACHE.delete(firstKey);
  }
  LIVE_GROUNDING_CACHE.set(cacheKey, {
    expiresAt: Date.now() + LIVE_GROUNDING_TTL_MS,
    data,
  });

  return data;
}

async function fetchWikipediaKnowledge(query: string): Promise<WikipediaKnowledgePayload | null> {
  const headers = {
    'User-Agent': 'M2MAI-Browser/1.0 (+https://en.wikipedia.org)',
    Accept: 'application/json',
  };

  try {
    const searchUrl =
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}` +
      `&srlimit=5&format=json&utf8=1`;
    const searchResp = await fetch(searchUrl, {
      signal: AbortSignal.timeout(4500),
      headers,
    });
    if (!searchResp.ok) return null;

    const searchJson = (await searchResp.json()) as {
      query?: {
        search?: Array<{ title?: string; snippet?: string }>;
      };
    };
    const hits = searchJson.query?.search || [];
    if (hits.length === 0 || !hits[0]?.title) return null;

    const topTitle = hits[0].title;
    const encodedSlug = encodeURIComponent(topTitle.replace(/\s+/g, '_'));

    const [summaryRes, fullRes] = await Promise.allSettled([
      fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodedSlug}`, {
        signal: AbortSignal.timeout(4000),
        headers,
      }),
      fetch(
        `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
          topTitle
        )}&prop=extracts|pageimages|info&inprop=url&explaintext=1&exchars=2600&pithumbsize=640&format=json&utf8=1`,
        {
          signal: AbortSignal.timeout(4000),
          headers,
        }
      ),
    ]);

    let title = topTitle;
    let description = '';
    let extract = '';
    let fullExtract = '';
    let url = `https://en.wikipedia.org/wiki/${encodedSlug}`;
    let thumbnailUrl: string | undefined;

    if (summaryRes.status === 'fulfilled' && summaryRes.value.ok) {
      const sj = (await summaryRes.value.json()) as {
        title?: string;
        description?: string;
        extract?: string;
        thumbnail?: { source?: string };
        content_urls?: { desktop?: { page?: string } };
      };
      if (sj.title) title = sj.title;
      if (sj.description) description = sj.description;
      if (sj.extract) extract = sj.extract;
      if (sj.thumbnail?.source && isSafeHttpUrl(sj.thumbnail.source)) {
        thumbnailUrl = sj.thumbnail.source;
      }
      if (sj.content_urls?.desktop?.page && isSafeHttpUrl(sj.content_urls.desktop.page)) {
        url = sj.content_urls.desktop.page;
      }
    }

    if (fullRes.status === 'fulfilled' && fullRes.value.ok) {
      const fj = (await fullRes.value.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title?: string;
              extract?: string;
              fullurl?: string;
              thumbnail?: { source?: string };
            }
          >;
        };
      };
      const firstPage = fj.query?.pages ? Object.values(fj.query.pages)[0] : undefined;
      if (firstPage) {
        if (firstPage.title) title = firstPage.title;
        if (firstPage.extract) fullExtract = firstPage.extract.trim();
        if (!extract && fullExtract) extract = fullExtract.slice(0, 520);
        if (!thumbnailUrl && firstPage.thumbnail?.source && isSafeHttpUrl(firstPage.thumbnail.source)) {
          thumbnailUrl = firstPage.thumbnail.source;
        }
        if (firstPage.fullurl && isSafeHttpUrl(firstPage.fullurl)) {
          url = firstPage.fullurl;
        }
      }
    }

    if (!extract && !fullExtract) {
      extract = decodeXmlEntities(hits[0].snippet || '');
    }

    const relatedArticles = hits
      .slice(1)
      .filter((h) => Boolean(h.title))
      .map((h) => ({
        title: h.title!,
        snippet: decodeXmlEntities(h.snippet || ''),
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title!.replace(/\s+/g, '_'))}`,
      }));

    return {
      title,
      description,
      extract: extract || fullExtract.slice(0, 520),
      fullExtract: fullExtract || extract,
      url,
      thumbnailUrl,
      relatedArticles,
    };
  } catch {
    return null;
  }
}

function buildOverviewSourceCards(params: {
  wikipedia: WikipediaKnowledgePayload | null;
  webResults: SearchWebResultItem[];
  newsResults: SearchWebResultItem[];
  images: Array<{ title: string; imageUrl: string; sourceUrl: string; sourceName: string }>;
  extraSources?: Array<{ title: string; uri: string }>;
}): AiOverviewSourceCard[] {
  const { wikipedia, webResults, newsResults, images, extraSources = [] } = params;
  const seen = new Set<string>();
  const cards: AiOverviewSourceCard[] = [];
  const candidates: Array<{ title: string; url: string; host: string; snippet: string; imageUrl?: string }> = [];

  for (const news of newsResults.slice(0, 3)) {
    candidates.push({
      title: news.title,
      url: news.url,
      host: news.displayHost || safeDisplayHost(news.url),
      snippet: news.snippet || `${news.title} (${news.displayHost})`,
    });
  }
  for (const web of webResults.slice(0, 5)) {
    candidates.push({
      title: web.title,
      url: web.url,
      host: web.displayHost || safeDisplayHost(web.url),
      snippet: web.snippet || `${web.title} — ${web.displayHost}`,
    });
  }
  if (wikipedia) {
    candidates.push({
      title: `${wikipedia.title} — Wikipedia`,
      url: wikipedia.url,
      host: 'en.wikipedia.org',
      snippet: wikipedia.extract,
      imageUrl: wikipedia.thumbnailUrl || images[0]?.imageUrl,
    });
  }
  for (const src of extraSources) {
    if (isSafeHttpUrl(src.uri)) {
      candidates.push({
        title: src.title,
        url: src.uri,
        host: safeDisplayHost(src.uri),
        snippet: `Verified web source from ${safeDisplayHost(src.uri)}`,
      });
    }
  }

  const usedImages = new Set<string>();
  let imgCursor = 0;
  for (let i = 0; i < candidates.length && cards.length < 4; i++) {
    const c = candidates[i];
    if (!c.url || seen.has(c.url)) continue;
    seen.add(c.url);
    let pickedImg = c.imageUrl;
    if (!pickedImg && imgCursor < images.length) {
      while (imgCursor < images.length && usedImages.has(images[imgCursor].imageUrl)) {
        imgCursor += 1;
      }
      if (imgCursor < images.length) {
        pickedImg = images[imgCursor].imageUrl;
        imgCursor += 1;
      }
    }
    if (pickedImg) usedImages.add(pickedImg);
    cards.push({
      title: c.title.slice(0, 120),
      host: c.host || safeDisplayHost(c.url) || 'web',
      url: c.url,
      snippet: c.snippet.slice(0, 220),
      imageUrl: pickedImg,
    });
  }

  return cards;
}

function parseStructuredAiOverviewText(rawText: string, query: string): {
  headlineHighlight?: string;
  summary: string;
  secondaryHeading?: string;
  secondaryPoints?: string[];
  expandedDetails?: string;
} {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  const extractBlock = (tag: string): string => {
    const regex = new RegExp(`\\[${tag}\\]\\s*([\\s\\S]*?)(?=\\n\\[[A-Z0-9_]+\\]|$)`, 'i');
    const match = normalized.match(regex);
    return match ? match[1].trim() : '';
  };

  const taggedEntity = extractBlock('ENTITY');
  const taggedSummary = extractBlock('SUMMARY');
  const taggedSecondTitle = extractBlock('SECOND_HEADING');
  const taggedSecondBody = extractBlock('SECOND_POINTS');
  const taggedMore = extractBlock('MORE_DETAILS');

  if (taggedSummary) {
    const secondaryPoints = taggedSecondBody
      ? taggedSecondBody
          .split('\n')
          .map((line) => line.replace(/^[-•*]\s*/, '').trim())
          .filter(Boolean)
          .slice(0, 4)
      : undefined;

    return {
      headlineHighlight: taggedEntity || undefined,
      summary: taggedSummary,
      secondaryHeading: taggedSecondTitle || undefined,
      secondaryPoints: secondaryPoints && secondaryPoints.length > 0 ? secondaryPoints : undefined,
      expandedDetails: taggedMore || undefined,
    };
  }

  // Graceful prose fallback if model omitted section tags
  const paragraphs = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const firstBold = normalized.match(/\*\*([^*]{2,60})\*\*/)?.[1];
  const summary = paragraphs.slice(0, 2).join('\n\n') || normalized;
  const rest = paragraphs.slice(2);
  return {
    headlineHighlight: firstBold || (query.length <= 40 ? undefined : undefined),
    summary,
    secondaryHeading: rest.length > 0 ? 'Key Details & 2026–2027 Context' : undefined,
    secondaryPoints: rest.length > 0 ? [rest[0].replace(/^[-•*]\s*/, '')] : undefined,
    expandedDetails: rest.length > 1 ? rest.slice(1).join('\n\n') : undefined,
  };
}

function isTimeSensitiveOrLiveQuery(query: string): boolean {
  return /\b(2025|2026|2027|latest|current|today|now|richest|worth|net worth|price|stock|rate|winner|score|champion|president|prime minister|ceo|news|weather|election|world cup|ipl|release|upcoming|ranking|top 10|who is|kaun)\b/i.test(
    query
  );
}

function buildLiveGroundedFallbackSummary(params: {
  query: string;
  wikipedia: WikipediaKnowledgePayload | null;
  webResults: SearchWebResultItem[];
  newsResults: SearchWebResultItem[];
  images: Array<{ title: string; imageUrl: string; sourceUrl: string; sourceName: string }>;
}): SearchResponsePayload['aiOverview'] {
  const { query, wikipedia, webResults, newsResults, images } = params;
  const bullets: string[] = [];
  const sourcesMap = new Map<string, { title: string; uri: string }>();

  for (const news of newsResults.slice(0, 3)) {
    const line = news.snippet ? `${news.title} — ${news.snippet}` : news.title;
    bullets.push(`${line} (${news.displayHost})`);
    if (!sourcesMap.has(news.url)) {
      sourcesMap.set(news.url, { title: news.displayHost || news.title, uri: news.url });
    }
  }

  if (wikipedia?.extract) {
    bullets.unshift(
      `${wikipedia.title}${wikipedia.description ? ` (${wikipedia.description})` : ''}: ${wikipedia.extract}`
    );
    sourcesMap.set(wikipedia.url, { title: `Wikipedia · ${wikipedia.title}`, uri: wikipedia.url });
  }

  for (const web of webResults.slice(0, 4)) {
    if (!sourcesMap.has(web.url)) {
      sourcesMap.set(web.url, { title: web.displayHost || web.title, uri: web.url });
    }
    if (bullets.length < 4 && web.snippet) {
      bullets.push(`${web.title}: ${web.snippet}`);
    }
  }

  if (bullets.length === 0) return null;

  const sources = Array.from(sourcesMap.values()).slice(0, 8);
  const sourceCards = buildOverviewSourceCards({
    wikipedia,
    webResults,
    newsResults,
    images,
    extraSources: sources,
  });

  return {
    headlineHighlight: wikipedia?.title || undefined,
    summary: bullets.slice(0, 2).join('\n\n'),
    secondaryHeading: bullets.length > 2 ? 'Additional Live Findings' : undefined,
    secondaryPoints: bullets.length > 2 ? bullets.slice(2, 4) : undefined,
    expandedDetails:
      webResults
        .slice(0, 4)
        .map((w) => `• ${w.title} (${w.displayHost}): ${w.snippet}`)
        .join('\n') || undefined,
    sources,
    sourceCards,
    modeLabel: 'Live Web + Wikipedia Synthesis (2026–2027)',
  };
}

async function fetchAiSearchOverview(params: {
  query: string;
  includeSummary: boolean;
  wikipedia: WikipediaKnowledgePayload | null;
  webResults: SearchWebResultItem[];
  newsResults: SearchWebResultItem[];
  images: Array<{ title: string; imageUrl: string; sourceUrl: string; sourceName: string }>;
}): Promise<SearchResponsePayload['aiOverview']> {
  const { query, includeSummary, wikipedia, webResults, newsResults, images } = params;
  if (!includeSummary) return null;

  const todayUtc = new Date().toISOString().slice(0, 10);
  const contextLines: string[] = [];
  if (wikipedia?.extract) {
    contextLines.push(
      `Wikipedia (${wikipedia.title}): ${wikipedia.extract.slice(0, 900)}`
    );
  }
  newsResults.slice(0, 5).forEach((n, idx) => {
    contextLines.push(
      `News ${idx + 1} (${n.displayHost}${n.publishedAt ? `, ${n.publishedAt}` : ''}): ${n.title} — ${n.snippet}`
    );
  });
  webResults.slice(0, 6).forEach((w, idx) => {
    contextLines.push(`Web ${idx + 1} (${w.displayHost}): ${w.title} — ${w.snippet}`);
  });

  const groundedContextBlock =
    contextLines.length > 0
      ? `\n\nLive retrieved web, news & Wikipedia snippets (${todayUtc}):\n${contextLines.join('\n')}`
      : '';

  const prioritizeGoogleGrounding =
    isTimeSensitiveOrLiveQuery(query) || contextLines.length < 2;

  const attemptConfigs: Array<{ model: string; useGoogleSearchTool: boolean }> =
    prioritizeGoogleGrounding
      ? [
          { model: 'gemini-4-hydrogen', useGoogleSearchTool: true },
          { model: 'gemini-3.5-flash-lite', useGoogleSearchTool: false },
          { model: 'gemini-3.1-flash-lite', useGoogleSearchTool: false },
        ]
      : [
          { model: 'gemini-3.5-flash-lite', useGoogleSearchTool: false },
          { model: 'gemini-4-hydrogen', useGoogleSearchTool: true },
          { model: 'gemini-3.1-flash-lite', useGoogleSearchTool: false },
        ];

  const promptText =
    `Today's date is ${todayUtc} (late 2026). You are powering the Google-style AI Overview for a live web browser.\n` +
    `Ensure knowledge is completely current through 2026 and accurately covers confirmed 2027 schedules, elections, sports calendars, technology roadmaps, rankings, and economic figures.\n` +
    `Query: "${query}"\n\n` +
    `Return your answer using these exact clean section tags (plain text / simple bold markdown allowed, no JSON):\n` +
    `[ENTITY]\nShort primary name or key figure/subject (e.g. "Elon Musk" or "ICC Cricket World Cup 2027", 1 line)\n` +
    `[SUMMARY]\n2 concise, accurate paragraphs with exact current figures/dates from live sources (no hype).\n` +
    `[SECOND_HEADING]\nShort 2-4 word subheading like "Right Behind Him", "Key Highlights", or "2026–2027 Outlook"\n` +
    `[SECOND_POINTS]\n- 1 to 3 concise bullet facts comparing runner-ups, next steps, or 2027 milestones\n` +
    `[MORE_DETAILS]\n2-3 deeper factual points or context when the user clicks "Show more".` +
    groundedContextBlock;

  if (!shouldUseCloudAi()) {
    return buildLiveGroundedFallbackSummary({
      query,
      wikipedia,
      webResults,
      newsResults,
      images,
    });
  }

  for (const cfg of attemptConfigs) {
    if (isModelInCooldown(cfg.model)) {
      continue;
    }
    const abortController = new AbortController();
    const abortTimer = setTimeout(
      () => abortController.abort(),
      cfg.useGoogleSearchTool ? 8500 : 5000
    );
    try {
      const ai = getClient();
      const response = await ai.models.generateContent({
        model: cfg.model,
        contents: [
          {
            role: 'user',
            parts: [{ text: promptText }],
          },
        ],
        config: {
          abortSignal: abortController.signal,
          ...(cfg.useGoogleSearchTool ? { tools: [{ googleSearch: {} }] } : {}),
          ...(cfg.model === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });

      const parts = response.candidates?.[0]?.content?.parts;
      const partText = Array.isArray(parts)
        ? parts
            .filter((p) => !p.thought && typeof p.text === 'string')
            .map((p) => p.text as string)
            .join('')
            .trim()
        : '';
      const rawOutput = partText || (response.text || '').trim();
      if (!rawOutput) continue;

      const parsed = parseStructuredAiOverviewText(rawOutput, query);
      const sourcesMap = new Map<string, { title: string; uri: string }>();
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(chunks)) {
        for (const ch of chunks) {
          const uri = ch?.web?.uri;
          const title = ch?.web?.title;
          if (typeof uri === 'string' && isSafeHttpUrl(uri) && !sourcesMap.has(uri)) {
            sourcesMap.set(uri, {
              uri,
              title: typeof title === 'string' && title.trim() ? title.trim() : safeDisplayHost(uri),
            });
          }
        }
      }

      if (wikipedia && !sourcesMap.has(wikipedia.url)) {
        sourcesMap.set(wikipedia.url, {
          title: `Wikipedia · ${wikipedia.title}`,
          uri: wikipedia.url,
        });
      }
      for (const item of [...newsResults.slice(0, 3), ...webResults.slice(0, 4)]) {
        if (!sourcesMap.has(item.url) && sourcesMap.size < 8) {
          sourcesMap.set(item.url, {
            title: item.displayHost || item.title,
            uri: item.url,
          });
        }
      }

      const sources = Array.from(sourcesMap.values()).slice(0, 8);
      const sourceCards = buildOverviewSourceCards({
        wikipedia,
        webResults,
        newsResults,
        images,
        extraSources: sources,
      });

      return {
        summary: parsed.summary,
        headlineHighlight: parsed.headlineHighlight,
        secondaryHeading: parsed.secondaryHeading,
        secondaryPoints: parsed.secondaryPoints,
        expandedDetails: parsed.expandedDetails,
        sources,
        sourceCards,
        modeLabel: cfg.useGoogleSearchTool
          ? 'Live Google Grounded · 2026–2027'
          : 'AI Overview · Live Web Grounded',
      };
    } catch (err) {
      if (!abortController.signal.aborted) {
        reportModelTransientError(cfg.model, err);
      }
    } finally {
      clearTimeout(abortTimer);
    }
  }

  // Deterministic live web + Wikipedia fallback so AI Overview always shows verified live data
  return buildLiveGroundedFallbackSummary({
    query,
    wikipedia,
    webResults,
    newsResults,
    images,
  });
}

export async function runAdvancedBrowserSearch(params: {
  query: string;
  engine?: string;
  aiMode?: boolean;
}): Promise<SearchResponsePayload> {
  const query = params.query.trim().slice(0, 200);
  const engine = normalizeSearchEngineId(params.engine || 'google');
  const engineInfo = ENGINE_META[engine];
  const wantAiOverview = params.aiMode !== false;

  const cacheKey = `${engine}:${wantAiOverview ? '1' : '0'}:${query.toLowerCase()}`;
  const cached = SEARCH_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  // Fetch Wikipedia, Bing Web, Bing News, and Visual Media in parallel first
  const [wikipedia, webRss, newsRss, visualMedia] = await Promise.all([
    fetchWikipediaKnowledge(query),
    fetchBingRss(`https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`, 14),
    fetchBingRss(`https://www.bing.com/news/search?format=rss&q=${encodeURIComponent(query)}`, 8),
    fetchTopicVisualMedia({
      toolId: 'chat',
      prompt: query,
      forceEnrich: true,
    }).catch(() => ({ images: [], videos: [] })),
  ]);

  const rawImages = visualMedia.images || [];
  const images = wikipedia?.thumbnailUrl
    ? [
        {
          title: wikipedia.title,
          imageUrl: wikipedia.thumbnailUrl,
          sourceUrl: wikipedia.url,
          sourceName: 'Wikipedia',
        },
        ...rawImages.filter((img) => img.imageUrl !== wikipedia.thumbnailUrl),
      ].slice(0, 6)
    : rawImages;
  const aiOverview = await fetchAiSearchOverview({
    query,
    includeSummary: wantAiOverview,
    wikipedia,
    webResults: webRss,
    newsResults: newsRss,
    images,
  });

  const seenUrls = new Set<string>();
  const mergedWeb: SearchWebResultItem[] = [];

  if (wikipedia) {
    seenUrls.add(wikipedia.url);
    mergedWeb.push({
      title: `${wikipedia.title} - Wikipedia`,
      url: wikipedia.url,
      displayHost: 'en.wikipedia.org',
      snippet: wikipedia.extract,
    });
  }

  for (const item of webRss) {
    if (!seenUrls.has(item.url)) {
      seenUrls.add(item.url);
      mergedWeb.push(item);
    }
  }

  if (wikipedia?.relatedArticles?.length) {
    for (const rel of wikipedia.relatedArticles) {
      if (!seenUrls.has(rel.url) && mergedWeb.length < 12) {
        seenUrls.add(rel.url);
        mergedWeb.push({
          title: `${rel.title} - Wikipedia`,
          url: rel.url,
          displayHost: 'en.wikipedia.org',
          snippet: rel.snippet,
        });
      }
    }
  }

  if (aiOverview?.sources) {
    for (const src of aiOverview.sources) {
      if (!seenUrls.has(src.uri)) {
        seenUrls.add(src.uri);
        mergedWeb.push({
          title: src.title,
          url: src.uri,
          displayHost: safeDisplayHost(src.uri),
          snippet: 'Verified live web search source',
        });
      }
    }
  }

  const resultPayload: SearchResponsePayload = {
    query,
    engine,
    engineName: engineInfo.name,
    directEngineUrl: engineInfo.buildUrl(query),
    aiOverview,
    wikipedia,
    webResults: mergedWeb.slice(0, 16),
    newsResults: newsRss.slice(0, 8),
    images,
    videos: visualMedia.videos || [],
    fetchedAt: new Date().toISOString(),
  };

  if (SEARCH_CACHE.size >= 60) {
    const oldest = SEARCH_CACHE.keys().next().value;
    if (oldest) SEARCH_CACHE.delete(oldest);
  }
  SEARCH_CACHE.set(cacheKey, {
    expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
    payload: resultPayload,
  });

  return resultPayload;
}

export async function fetchBrowserSearchSuggestions(rawQuery: string): Promise<string[]> {
  const query = rawQuery.trim().slice(0, 120);
  if (!query) return [];

  const merged: string[] = [];
  const seen = new Set<string>();
  const addSuggestion = (item: unknown) => {
    if (typeof item !== 'string') return;
    const cleaned = item.trim();
    if (!cleaned || cleaned.length > 120) return;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(cleaned);
    }
  };

  const [ddgResult, wikiResult] = await Promise.all([
    fetch(`https://duckduckgo.com/ac/?q=${encodeURIComponent(query)}&type=list`, {
      signal: AbortSignal.timeout(1800),
      headers: {
        'User-Agent': 'M2MAI-Browser/1.0',
        Accept: 'application/json',
      },
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(
      `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=5&namespace=0&format=json`,
      {
        signal: AbortSignal.timeout(1800),
        headers: {
          'User-Agent': 'M2MAI-Browser/1.0',
          Accept: 'application/json',
        },
      }
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  if (Array.isArray(ddgResult) && Array.isArray(ddgResult[1])) {
    for (const s of ddgResult[1]) {
      addSuggestion(s);
    }
  }
  if (Array.isArray(wikiResult) && Array.isArray(wikiResult[1])) {
    for (const s of wikiResult[1]) {
      addSuggestion(s);
    }
  }

  return merged.slice(0, 8);
}
