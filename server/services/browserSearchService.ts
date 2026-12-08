import { ThinkingLevel } from '@google/genai';
import { getClient, isModelInCooldown } from './geminiService.ts';
import { fetchTopicVisualMedia } from './mediaSearchService.ts';

export type SearchEngineId = 'google' | 'bing' | 'baidu' | 'yahoo' | 'yandex' | 'naver';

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

export interface SearchResponsePayload {
  query: string;
  engine: SearchEngineId;
  engineName: string;
  directEngineUrl: string;
  aiOverview: {
    summary: string;
    sources: Array<{ title: string; uri: string }>;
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

async function fetchBingRss(url: string, limit = 12): Promise<SearchWebResultItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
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

function buildLiveGroundedFallbackSummary(params: {
  query: string;
  wikipedia: WikipediaKnowledgePayload | null;
  webResults: SearchWebResultItem[];
  newsResults: SearchWebResultItem[];
}): { summary: string; sources: Array<{ title: string; uri: string }>; modeLabel: string } | null {
  const { query, wikipedia, webResults, newsResults } = params;
  const bullets: string[] = [];
  const sourcesMap = new Map<string, { title: string; uri: string }>();

  if (wikipedia?.extract) {
    bullets.push(
      `Wikipedia (${wikipedia.title}${wikipedia.description ? ` — ${wikipedia.description}` : ''}): ${wikipedia.extract}`
    );
    sourcesMap.set(wikipedia.url, { title: `Wikipedia · ${wikipedia.title}`, uri: wikipedia.url });
  }

  for (const news of newsResults.slice(0, 3)) {
    const line = news.snippet ? `${news.title} — ${news.snippet}` : news.title;
    bullets.push(`Latest News (${news.displayHost}): ${line}`);
    if (!sourcesMap.has(news.url)) {
      sourcesMap.set(news.url, { title: news.displayHost || news.title, uri: news.url });
    }
  }

  for (const web of webResults.slice(0, 3)) {
    if (!sourcesMap.has(web.url)) {
      sourcesMap.set(web.url, { title: web.displayHost || web.title, uri: web.url });
    }
    if (bullets.length < 4 && web.snippet) {
      bullets.push(`${web.title} (${web.displayHost}): ${web.snippet}`);
    }
  }

  if (bullets.length === 0) return null;

  return {
    summary: `Live grounded results for "${query}":\n\n• ${bullets.join('\n\n• ')}`,
    sources: Array.from(sourcesMap.values()).slice(0, 8),
    modeLabel: 'Live Web + Wikipedia Synthesis',
  };
}

async function fetchAiSearchOverview(params: {
  query: string;
  includeSummary: boolean;
  wikipedia: WikipediaKnowledgePayload | null;
  webResults: SearchWebResultItem[];
  newsResults: SearchWebResultItem[];
}): Promise<{
  summary: string;
  sources: Array<{ title: string; uri: string }>;
  modeLabel: string;
} | null> {
  const { query, includeSummary, wikipedia, webResults, newsResults } = params;
  if (!includeSummary) return null;

  const todayUtc = new Date().toISOString().slice(0, 10);
  const contextLines: string[] = [];
  if (wikipedia?.extract) {
    contextLines.push(
      `Wikipedia (${wikipedia.title}): ${wikipedia.extract.slice(0, 900)}`
    );
  }
  newsResults.slice(0, 4).forEach((n, idx) => {
    contextLines.push(
      `News ${idx + 1} (${n.displayHost}${n.publishedAt ? `, ${n.publishedAt}` : ''}): ${n.title} — ${n.snippet}`
    );
  });
  webResults.slice(0, 5).forEach((w, idx) => {
    contextLines.push(`Web ${idx + 1} (${w.displayHost}): ${w.title} — ${w.snippet}`);
  });

  const groundedContextBlock = contextLines.length > 0
    ? `\n\nVerified live web & Wikipedia context:\n${contextLines.join('\n')}`
    : '';

  const attemptConfigs: Array<{ model: string; useGoogleSearchTool: boolean }> = [
    { model: 'gemini-4-hydrogen', useGoogleSearchTool: true },
    { model: 'gemini-3.1-flash-lite', useGoogleSearchTool: false },
  ];

  for (const cfg of attemptConfigs) {
    if (isModelInCooldown(cfg.model)) {
      continue;
    }
    try {
      const ai = getClient();
      const response = await Promise.race([
        ai.models.generateContent({
          model: cfg.model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text:
                    `Today's date is ${todayUtc}. Answer this user search query clearly, accurately, and up-to-date with concise key facts and bullet points (no fluff, cite concrete dates/stats where verified): "${query}"` +
                    groundedContextBlock,
                },
              ],
            },
          ],
          config: {
            ...(cfg.useGoogleSearchTool ? { tools: [{ googleSearch: {} }] } : {}),
            ...(cfg.model === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
          },
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
      ]);

      if (!response) continue;

      const parts = response.candidates?.[0]?.content?.parts;
      const partText = Array.isArray(parts)
        ? parts
            .filter((p) => !p.thought && typeof p.text === 'string')
            .map((p) => p.text as string)
            .join('')
            .trim()
        : '';
      const summary = partText || (response.text || '').trim();
      if (!summary) continue;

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
      for (const item of [...newsResults.slice(0, 2), ...webResults.slice(0, 3)]) {
        if (!sourcesMap.has(item.url) && sourcesMap.size < 8) {
          sourcesMap.set(item.url, {
            title: item.displayHost || item.title,
            uri: item.url,
          });
        }
      }

      return {
        summary,
        sources: Array.from(sourcesMap.values()).slice(0, 8),
        modeLabel: cfg.useGoogleSearchTool
          ? 'Live Gemini Web Grounded'
          : 'AI + Live Web & Wikipedia',
      };
    } catch {
      // Fall through cleanly to next model or deterministic live web overview
    }
  }

  // Deterministic live web + Wikipedia fallback so AI Mode always shows accurate live data
  return buildLiveGroundedFallbackSummary({
    query,
    wikipedia,
    webResults,
    newsResults,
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
  const wantAiOverview = Boolean(params.aiMode);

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

  const aiOverview = await fetchAiSearchOverview({
    query,
    includeSummary: wantAiOverview,
    wikipedia,
    webResults: webRss,
    newsResults: newsRss,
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

  return {
    query,
    engine,
    engineName: engineInfo.name,
    directEngineUrl: engineInfo.buildUrl(query),
    aiOverview,
    wikipedia,
    webResults: mergedWeb.slice(0, 16),
    newsResults: newsRss.slice(0, 8),
    images: visualMedia.images || [],
    videos: visualMedia.videos || [],
    fetchedAt: new Date().toISOString(),
  };
}
