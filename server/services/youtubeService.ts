import {
  buildYouTubeEmbedUrl,
  buildYouTubeWatchUrl,
  extractYouTubeVideoId,
  formatSecondsTimestamp,
  parseYouTubeTimeParam,
} from '../../shared/youtubeUtils.ts';

export interface YouTubeChapterItem {
  title: string;
  timeText: string;
  startSeconds: number;
}

export interface YouTubeCommentItem {
  author: string;
  text: string;
  likes: string;
  publishedTime: string;
}

export interface YouTubeSearchVideoItem {
  videoId: string;
  title: string;
  channelName: string;
  durationText: string;
  viewCountText: string;
  publishedTimeText: string;
  thumbnailUrl: string;
  canonicalUrl: string;
}

export interface YouTubePublicData {
  videoId: string;
  canonicalUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
  title: string;
  authorName: string;
  authorUrl: string;
  subscriberCount: string | null;
  durationSeconds: number | null;
  durationText: string | null;
  viewCount: string | null;
  likeCount: string | null;
  commentCount: string | null;
  publishDate: string | null;
  description: string;
  keywords: string[];
  chapters: YouTubeChapterItem[];
  topComments: YouTubeCommentItem[];
  relatedVideos: YouTubeSearchVideoItem[];
  transcriptLanguage: string | null;
  transcriptSnippet: string;
  isAvailable: boolean;
  playableInEmbed: boolean;
  playabilityReason: string | null;
}

export interface YouTubeHomeCategory {
  id: string;
  label: string;
  query: string;
}

export const YOUTUBE_HOME_CATEGORIES: YouTubeHomeCategory[] = [
  { id: 'home', label: 'Home', query: '' },
  { id: 'music', label: 'Music', query: 'official music video trending hits' },
  { id: 'tech', label: 'Tech & AI', query: 'artificial intelligence technology science breakthroughs explained' },
  { id: 'education', label: 'Education', query: 'educational lecture science explained clearly' },
  { id: 'movies', label: 'Movies & Trailers', query: 'official movie trailer 4K' },
  { id: 'gaming', label: 'Gaming', query: 'gaming gameplay highlights walkthrough' },
  { id: 'news', label: 'News & Podcasts', query: 'world news technology podcast interview' },
  { id: 'science', label: 'Science & Space', query: 'space universe physics documentary 4K' },
];

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const metadataCache = new Map<string, CacheEntry<YouTubePublicData>>();
const searchCache = new Map<string, CacheEntry<YouTubeSearchVideoItem[]>>();
const homeFeedCache = new Map<string, CacheEntry<YouTubeSearchVideoItem[]>>();

const WEB_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const INNERTUBE_CLIENT_CONTEXT = {
  client: {
    clientName: 'WEB',
    clientVersion: '2.20240726.00.00',
    hl: 'en',
    gl: 'US',
  },
};

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code < 65535 ? String.fromCharCode(code) : '';
    });
}

function extractBalancedJsonObject(source: string, marker: string): Record<string, unknown> | null {
  const markerIdx = source.indexOf(marker);
  if (markerIdx === -1) return null;
  const startIdx = source.indexOf('{', markerIdx + marker.length);
  if (startIdx === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  const limit = Math.min(source.length, startIdx + 1_500_000);

  for (let i = startIdx; i < limit; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(startIdx, i + 1)) as Record<string, unknown>;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function isAllowedTimedTextUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== 'www.youtube.com' && parsed.hostname !== 'youtube.com') {
      return null;
    }
    if (!parsed.pathname.startsWith('/api/timedtext')) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function readRunsText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const record = node as {
    simpleText?: unknown;
    content?: unknown;
    runs?: Array<{ text?: unknown }>;
  };
  if (typeof record.simpleText === 'string') return record.simpleText.trim();
  if (typeof record.content === 'string') return record.content.trim();
  if (Array.isArray(record.runs)) {
    return record.runs
      .map((r) => (typeof r?.text === 'string' ? r.text : ''))
      .join('')
      .trim();
  }
  return '';
}

function parseLockupViewModel(lvm: Record<string, unknown>): YouTubeSearchVideoItem | null {
  const videoId = typeof lvm.contentId === 'string' ? lvm.contentId : '';
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;

  const metaVm = (lvm.metadata as Record<string, unknown> | undefined)
    ?.lockupMetadataViewModel as Record<string, unknown> | undefined;
  const title = readRunsText(metaVm?.title) || `YouTube Video (${videoId})`;

  const rows = (
    (metaVm?.metadata as Record<string, unknown> | undefined)?.contentMetadataViewModel as
      | { metadataRows?: Array<{ metadataParts?: Array<{ text?: { content?: string } }> }> }
      | undefined
  )?.metadataRows;

  const channelName = rows?.[0]?.metadataParts?.[0]?.text?.content?.trim() || 'YouTube';
  const viewCountRaw = rows?.[1]?.metadataParts?.[0]?.text?.content?.trim() || '';
  const publishedTimeText = rows?.[1]?.metadataParts?.[1]?.text?.content?.trim() || '';

  const overlays = (
    (lvm.contentImage as Record<string, unknown> | undefined)?.thumbnailViewModel as
      | {
          overlays?: Array<{
            thumbnailBottomOverlayViewModel?: {
              badges?: Array<{ thumbnailBadgeViewModel?: { text?: string } }>;
            };
          }>;
        }
      | undefined
  )?.overlays;
  const durationText =
    overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text?.trim() ||
    'Video';

  return {
    videoId,
    title,
    channelName,
    durationText,
    viewCountText: viewCountRaw,
    publishedTimeText,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

function parseCompactOrRendererVideo(
  renderer: Record<string, unknown>
): YouTubeSearchVideoItem | null {
  const videoId = typeof renderer.videoId === 'string' ? renderer.videoId : '';
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
  const title = readRunsText(renderer.title) || `YouTube Video (${videoId})`;
  const channelName =
    readRunsText(renderer.ownerText) ||
    readRunsText(renderer.longBylineText) ||
    readRunsText(renderer.shortBylineText) ||
    'YouTube';
  const durationText = readRunsText(renderer.lengthText) || 'Video';
  const viewCountText =
    readRunsText(renderer.shortViewCountText) || readRunsText(renderer.viewCountText) || '';
  const publishedTimeText = readRunsText(renderer.publishedTimeText) || '';

  return {
    videoId,
    title,
    channelName,
    durationText,
    viewCountText,
    publishedTimeText,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

function extractDescriptionChapters(description: string): YouTubeChapterItem[] {
  if (!description) return [];
  const chapters: YouTubeChapterItem[] = [];
  const lines = description.split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*[-•*]?\s*((?:\d{1,2}:)?\d{1,2}:\d{2})\s+[-–:|]?\s*(.+)$/);
    if (match) {
      const timeText = match[1];
      const title = match[2].trim().slice(0, 120);
      const startSeconds = parseYouTubeTimeParam(timeText);
      if (title) {
        chapters.push({ title, timeText, startSeconds });
      }
      if (chapters.length >= 40) break;
    }
  }
  return chapters;
}

function findNestedLikeCount(node: unknown): string | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findNestedLikeCount(item);
      if (found) return found;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  if (obj.likeButtonViewModel && typeof obj.likeButtonViewModel === 'object') {
    const outer = obj.likeButtonViewModel as Record<string, unknown>;
    const inner =
      (outer.likeButtonViewModel as Record<string, unknown> | undefined) || outer;
    const outerToggle = inner.toggleButtonViewModel as Record<string, unknown> | undefined;
    const toggle =
      (outerToggle?.toggleButtonViewModel as Record<string, unknown> | undefined) || outerToggle;
    const title = (
      (toggle?.defaultButtonViewModel as Record<string, unknown> | undefined)
        ?.buttonViewModel as Record<string, unknown> | undefined
    )?.title;
    if (typeof title === 'string' && title.trim()) {
      return title.trim();
    }
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      const found = findNestedLikeCount(val);
      if (found) return found;
    }
  }
  return null;
}

function findCommentsContinuationToken(panels: unknown[]): string | null {
  for (const panel of panels) {
    const renderer = (panel as { engagementPanelSectionListRenderer?: Record<string, unknown> })
      ?.engagementPanelSectionListRenderer;
    if (renderer?.panelIdentifier !== 'engagement-panel-comments-section') continue;

    const header = renderer.header as Record<string, unknown> | undefined;
    const titleHeader = header?.engagementPanelTitleHeaderRenderer as
      | Record<string, unknown>
      | undefined;
    const subItems = (
      (titleHeader?.menu as Record<string, unknown> | undefined)
        ?.sortFilterSubMenuRenderer as Record<string, unknown> | undefined
    )?.subMenuItems as Array<Record<string, unknown>> | undefined;
    const topToken = (
      (subItems?.[0]?.serviceEndpoint as Record<string, unknown> | undefined)
        ?.continuationCommand as Record<string, unknown> | undefined
    )?.token;
    if (typeof topToken === 'string' && topToken.trim()) {
      return topToken.trim();
    }

    const serialized = JSON.stringify(renderer);
    const match = serialized.match(/"continuationCommand":\{"token":"([^"]+)"/);
    if (match?.[1]) return match[1];
  }
  return null;
}

async function fetchYouTubeNextData(videoId: string): Promise<{
  title?: string;
  authorName?: string;
  authorUrl?: string;
  subscriberCount?: string | null;
  viewCount?: string | null;
  likeCount?: string | null;
  commentCount?: string | null;
  publishDate?: string | null;
  description?: string;
  chapters: YouTubeChapterItem[];
  relatedVideos: YouTubeSearchVideoItem[];
  commentsToken: string | null;
}> {
  const empty = {
    chapters: [] as YouTubeChapterItem[],
    relatedVideos: [] as YouTubeSearchVideoItem[],
    commentsToken: null as string | null,
  };

  try {
    const resp = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
      method: 'POST',
      signal: AbortSignal.timeout(5500),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': WEB_USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
      },
      body: JSON.stringify({
        videoId,
        context: INNERTUBE_CLIENT_CONTEXT,
      }),
    });

    if (!resp.ok) return empty;
    const json = (await resp.json()) as Record<string, unknown>;

    const twoCol = (json.contents as Record<string, unknown> | undefined)
      ?.twoColumnWatchNextResults as Record<string, unknown> | undefined;
    const primaryContents =
      (
        (twoCol?.results as Record<string, unknown> | undefined)?.results as
          | { contents?: Array<Record<string, unknown>> }
          | undefined
      )?.contents || [];

    const vpr = primaryContents.find((c) => c.videoPrimaryInfoRenderer)
      ?.videoPrimaryInfoRenderer as Record<string, unknown> | undefined;
    const vsr = primaryContents.find((c) => c.videoSecondaryInfoRenderer)
      ?.videoSecondaryInfoRenderer as Record<string, unknown> | undefined;

    const title = vpr ? readRunsText(vpr.title) : '';
    const viewTextRaw = vpr
      ? readRunsText(
          (vpr.viewCount as Record<string, unknown> | undefined)?.videoViewCountRenderer
            ? (
                (vpr.viewCount as Record<string, unknown>).videoViewCountRenderer as Record<
                  string,
                  unknown
                >
              ).viewCount
            : undefined
        )
      : '';
    const viewCount = viewTextRaw ? viewTextRaw.replace(/\s+views?$/i, '').trim() : null;
    const publishDate = vpr ? readRunsText(vpr.dateText) || null : null;
    const likeCount = vpr ? findNestedLikeCount(vpr.videoActions) : null;

    const ownerRenderer = (vsr?.owner as Record<string, unknown> | undefined)
      ?.videoOwnerRenderer as Record<string, unknown> | undefined;
    const authorName = ownerRenderer ? readRunsText(ownerRenderer.title) : '';
    const subscriberCount = ownerRenderer
      ? readRunsText(ownerRenderer.subscriberCountText) || null
      : null;
    const ownerBrowseId = (
      (ownerRenderer?.navigationEndpoint as Record<string, unknown> | undefined)
        ?.browseEndpoint as Record<string, unknown> | undefined
    )?.browseId;
    const authorUrl =
      typeof ownerBrowseId === 'string' && ownerBrowseId.startsWith('UC')
        ? `https://www.youtube.com/channel/${ownerBrowseId}`
        : '';

    const description =
      typeof (vsr?.attributedDescription as { content?: unknown } | undefined)?.content === 'string'
        ? ((vsr?.attributedDescription as { content: string }).content).trim().slice(0, 4500)
        : readRunsText(vsr?.description).slice(0, 4500);

    const panels = Array.isArray(json.engagementPanels)
      ? (json.engagementPanels as Array<Record<string, unknown>>)
      : [];

    // Chapters panel
    const chapters: YouTubeChapterItem[] = [];
    for (const p of panels) {
      const renderer = p.engagementPanelSectionListRenderer as Record<string, unknown> | undefined;
      if (renderer?.panelIdentifier !== 'engagement-panel-macro-markers-description-chapters') {
        continue;
      }
      const contents =
        (
          (renderer.content as Record<string, unknown> | undefined)
            ?.macroMarkersListRenderer as { contents?: Array<Record<string, unknown>> } | undefined
        )?.contents || [];
      for (const item of contents) {
        const ch = item.macroMarkersListItemRenderer as Record<string, unknown> | undefined;
        if (!ch) continue;
        const chTitle = readRunsText(ch.title);
        const timeText = readRunsText(ch.timeDescription) || '0:00';
        const watchSecs = (
          (ch.onTap as Record<string, unknown> | undefined)?.watchEndpoint as
            | { startTimeSeconds?: unknown }
            | undefined
        )?.startTimeSeconds;
        const startSeconds =
          typeof watchSecs === 'number' && Number.isFinite(watchSecs)
            ? Math.max(0, Math.floor(watchSecs))
            : parseYouTubeTimeParam(timeText);
        if (chTitle) {
          chapters.push({ title: chTitle, timeText, startSeconds });
        }
        if (chapters.length >= 60) break;
      }
    }

    // Comment count & continuation token
    let commentCount: string | null = null;
    for (const p of panels) {
      const renderer = p.engagementPanelSectionListRenderer as Record<string, unknown> | undefined;
      if (renderer?.panelIdentifier !== 'engagement-panel-comments-section') continue;
      const header = renderer.header as Record<string, unknown> | undefined;
      const titleHeader = header?.engagementPanelTitleHeaderRenderer as
        | Record<string, unknown>
        | undefined;
      commentCount = readRunsText(titleHeader?.contextualInfo) || null;
      break;
    }
    const commentsToken = findCommentsContinuationToken(panels);

    // Related videos (Up Next)
    const secondaryResults =
      (
        (twoCol?.secondaryResults as Record<string, unknown> | undefined)
          ?.secondaryResults as { results?: Array<Record<string, unknown>> } | undefined
      )?.results || [];
    const relatedVideos: YouTubeSearchVideoItem[] = [];
    const seenRelated = new Set<string>([videoId]);

    for (const entry of secondaryResults) {
      let item: YouTubeSearchVideoItem | null = null;
      if (entry.lockupViewModel && typeof entry.lockupViewModel === 'object') {
        item = parseLockupViewModel(entry.lockupViewModel as Record<string, unknown>);
      } else if (entry.compactVideoRenderer && typeof entry.compactVideoRenderer === 'object') {
        item = parseCompactOrRendererVideo(entry.compactVideoRenderer as Record<string, unknown>);
      }
      if (item && !seenRelated.has(item.videoId)) {
        seenRelated.add(item.videoId);
        relatedVideos.push(item);
      }
      if (relatedVideos.length >= 12) break;
    }

    return {
      title: title || undefined,
      authorName: authorName || undefined,
      authorUrl: authorUrl || undefined,
      subscriberCount,
      viewCount,
      likeCount,
      commentCount,
      publishDate,
      description,
      chapters: chapters.length > 0 ? chapters : extractDescriptionChapters(description),
      relatedVideos,
      commentsToken,
    };
  } catch {
    return empty;
  }
}

async function fetchTopYouTubeComments(continuationToken: string): Promise<YouTubeCommentItem[]> {
  try {
    const resp = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
      method: 'POST',
      signal: AbortSignal.timeout(4500),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': WEB_USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
      },
      body: JSON.stringify({
        continuation: continuationToken,
        context: INNERTUBE_CLIENT_CONTEXT,
      }),
    });
    if (!resp.ok) return [];
    const json = (await resp.json()) as {
      frameworkUpdates?: {
        entityBatchUpdate?: {
          mutations?: Array<{
            payload?: {
              commentEntityPayload?: {
                author?: { displayName?: string };
                properties?: {
                  content?: { content?: string };
                  publishedTime?: string;
                };
                toolbar?: { likeCountNotliked?: string };
              };
            };
          }>;
        };
      };
    };

    const mutations = json.frameworkUpdates?.entityBatchUpdate?.mutations || [];
    const comments: YouTubeCommentItem[] = [];
    for (const mut of mutations) {
      const payload = mut.payload?.commentEntityPayload;
      if (!payload) continue;
      const text = payload.properties?.content?.content?.trim();
      if (!text) continue;
      comments.push({
        author: payload.author?.displayName?.trim() || 'Viewer',
        text: text.slice(0, 600),
        likes: payload.toolbar?.likeCountNotliked?.trim() || '0',
        publishedTime: payload.properties?.publishedTime?.trim() || '',
      });
      if (comments.length >= 12) break;
    }
    return comments;
  } catch {
    return [];
  }
}

export async function fetchYouTubePublicData(
  rawUrlOrId: string
): Promise<YouTubePublicData | null> {
  const videoId = extractYouTubeVideoId(rawUrlOrId);
  if (!videoId) return null;

  const cached = metadataCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const canonicalUrl = buildYouTubeWatchUrl(videoId)!;
  const embedUrl = buildYouTubeEmbedUrl(videoId)!;
  let thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  let title = `YouTube Video (${videoId})`;
  let authorName = 'YouTube Creator';
  let authorUrl = '';
  let subscriberCount: string | null = null;
  let durationSeconds: number | null = null;
  let viewCount: string | null = null;
  let likeCount: string | null = null;
  let commentCount: string | null = null;
  let publishDate: string | null = null;
  let description = '';
  let keywords: string[] = [];
  let chapters: YouTubeChapterItem[] = [];
  let topComments: YouTubeCommentItem[] = [];
  let relatedVideos: YouTubeSearchVideoItem[] = [];
  let transcriptLanguage: string | null = null;
  let transcriptSnippet = '';

  let oembedOk = false;
  let oembedStatus = 0;

  // Fetch oEmbed, Innertube Next data, and Watch HTML in parallel for fast complete loading
  const [oembedOutcome, nextOutcome, watchOutcome] = await Promise.allSettled([
    fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`, {
      signal: AbortSignal.timeout(4000),
      headers: { 'User-Agent': 'Mozilla/5.0' },
    }),
    fetchYouTubeNextData(videoId),
    fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
      signal: AbortSignal.timeout(4500),
      headers: {
        'User-Agent': WEB_USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
      },
    }),
  ]);

  if (oembedOutcome.status === 'fulfilled') {
    const oembedResp = oembedOutcome.value;
    oembedStatus = oembedResp.status;
    if (oembedResp.ok) {
      oembedOk = true;
      try {
        const oembedJson = (await oembedResp.json()) as {
          title?: string;
          author_name?: string;
          author_url?: string;
          thumbnail_url?: string;
        };
        if (oembedJson.title) title = oembedJson.title;
        if (oembedJson.author_name) authorName = oembedJson.author_name;
        if (oembedJson.author_url && oembedJson.author_url.startsWith('https://')) {
          authorUrl = oembedJson.author_url;
        }
        if (oembedJson.thumbnail_url && oembedJson.thumbnail_url.startsWith('https://')) {
          thumbnailUrl = oembedJson.thumbnail_url;
        }
      } catch {
        // Non-fatal
      }
    }
  }

  let commentsToken: string | null = null;
  if (nextOutcome.status === 'fulfilled') {
    const nextData = nextOutcome.value;
    if (nextData.title) title = nextData.title;
    if (nextData.authorName) authorName = nextData.authorName;
    if (nextData.authorUrl) authorUrl = nextData.authorUrl;
    if (nextData.subscriberCount) subscriberCount = nextData.subscriberCount;
    if (nextData.viewCount) viewCount = nextData.viewCount;
    if (nextData.likeCount) likeCount = nextData.likeCount;
    if (nextData.commentCount) commentCount = nextData.commentCount;
    if (nextData.publishDate) publishDate = nextData.publishDate;
    if (nextData.description) description = nextData.description;
    if (nextData.chapters.length > 0) chapters = nextData.chapters;
    if (nextData.relatedVideos.length > 0) relatedVideos = nextData.relatedVideos;
    commentsToken = nextData.commentsToken;

    // Extract hashtags from description into keywords
    if (description) {
      const tagMatches = Array.from(description.matchAll(/#([a-zA-Z0-9_]{2,40})/g)).map(
        (m) => m[1]
      );
      if (tagMatches.length > 0) {
        keywords = Array.from(new Set(tagMatches)).slice(0, 15);
      }
    }
  }

  let watchPlayabilityStatus = '';
  let watchPlayabilityReason = '';
  let watchPlayableInEmbed: boolean | null = null;

  if (watchOutcome.status === 'fulfilled' && watchOutcome.value.ok) {
    try {
      const html = await watchOutcome.value.text();
      const playerResponse = extractBalancedJsonObject(html, 'var ytInitialPlayerResponse =');

      if (playerResponse) {
        const playability = playerResponse.playabilityStatus as Record<string, unknown> | undefined;
        if (playability) {
          if (typeof playability.status === 'string') {
            watchPlayabilityStatus = playability.status;
          }
          if (typeof playability.reason === 'string') {
            watchPlayabilityReason = playability.reason;
          }
          if (typeof playability.playableInEmbed === 'boolean') {
            watchPlayableInEmbed = playability.playableInEmbed;
          }
        }

        const videoDetails = playerResponse.videoDetails as Record<string, unknown> | undefined;
        if (videoDetails) {
          if (!title && typeof videoDetails.title === 'string' && videoDetails.title.trim()) {
            title = videoDetails.title.trim();
          }
          if (!authorName && typeof videoDetails.author === 'string' && videoDetails.author.trim()) {
            authorName = videoDetails.author.trim();
          }
          if (!description && typeof videoDetails.shortDescription === 'string') {
            description = videoDetails.shortDescription.trim().slice(0, 4500);
          }
          if (typeof videoDetails.lengthSeconds === 'string') {
            const parsedLen = Number.parseInt(videoDetails.lengthSeconds, 10);
            if (Number.isFinite(parsedLen) && parsedLen > 0) {
              durationSeconds = parsedLen;
            }
          }
          if (
            !viewCount &&
            typeof videoDetails.viewCount === 'string' &&
            /^\d+$/.test(videoDetails.viewCount)
          ) {
            viewCount = Number.parseInt(videoDetails.viewCount, 10).toLocaleString('en-US');
          }
          if (Array.isArray(videoDetails.keywords) && videoDetails.keywords.length > 0) {
            keywords = videoDetails.keywords
              .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
              .slice(0, 15);
          }
        }

        const microformat = (
          playerResponse.microformat as { playerMicroformatRenderer?: Record<string, unknown> } | undefined
        )?.playerMicroformatRenderer;
        if (!publishDate && microformat && typeof microformat.publishDate === 'string') {
          publishDate = microformat.publishDate;
        }

        const captionTracks = (
          playerResponse.captions as
            | {
                playerCaptionsTracklistRenderer?: {
                  captionTracks?: Array<{
                    baseUrl?: string;
                    languageCode?: string;
                    name?: { simpleText?: string };
                  }>;
                };
              }
            | undefined
        )?.playerCaptionsTracklistRenderer?.captionTracks;

        if (Array.isArray(captionTracks) && captionTracks.length > 0) {
          const preferredTrack =
            captionTracks.find((t) => t.languageCode?.startsWith('en')) || captionTracks[0];
          const safeTrackUrl = preferredTrack?.baseUrl
            ? isAllowedTimedTextUrl(preferredTrack.baseUrl)
            : null;

          if (safeTrackUrl) {
            try {
              const captionResp = await fetch(safeTrackUrl.toString(), {
                signal: AbortSignal.timeout(3500),
              });
              if (captionResp.ok) {
                const xml = await captionResp.text();
                const segments: string[] = [];
                const segRegex = /<text start="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g;
                for (const m of xml.matchAll(segRegex)) {
                  const sec = Math.floor(Number.parseFloat(m[1] || '0'));
                  const mins = Math.floor(sec / 60);
                  const rem = sec % 60;
                  const stamp = `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
                  const cleanedLine = decodeXmlEntities(m[2].replace(/<[^>]+>/g, ' '))
                    .replace(/\s+/g, ' ')
                    .trim();
                  if (cleanedLine) {
                    segments.push(`[${stamp}] ${cleanedLine}`);
                  }
                  if (segments.join(' ').length > 10_000) break;
                }
                if (segments.length > 0) {
                  transcriptSnippet = segments.join('\n').slice(0, 10_000);
                  transcriptLanguage =
                    preferredTrack?.name?.simpleText || preferredTrack?.languageCode || 'Captions';
                }
              }
            } catch {
              // Caption download optional
            }
          }
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  // Fetch Top Comments if continuation token is available
  if (commentsToken) {
    topComments = await fetchTopYouTubeComments(commentsToken);
  }

  let isAvailable = true;
  let playableInEmbed = true;
  let playabilityReason: string | null = null;

  if (watchPlayabilityStatus === 'ERROR' || watchPlayabilityStatus === 'UNPLAYABLE') {
    isAvailable = false;
    playableInEmbed = false;
    playabilityReason =
      watchPlayabilityReason ||
      'This video is unavailable on YouTube (deleted, private, or invalid ID).';
  } else if (oembedStatus === 404 && !oembedOk) {
    isAvailable = false;
    playableInEmbed = false;
    playabilityReason = 'This YouTube video could not be found (deleted, private, or invalid URL).';
  } else if (oembedStatus === 401 || oembedStatus === 403 || watchPlayableInEmbed === false) {
    isAvailable = true;
    playableInEmbed = false;
    playabilityReason =
      'The creator or rights holder disabled embedded playback on external apps. Open directly on YouTube or choose another video below.';
  }

  const durationText = durationSeconds ? formatSecondsTimestamp(durationSeconds) : null;

  const data: YouTubePublicData = {
    videoId,
    canonicalUrl,
    embedUrl,
    thumbnailUrl,
    title,
    authorName,
    authorUrl,
    subscriberCount,
    durationSeconds,
    durationText,
    viewCount,
    likeCount,
    commentCount,
    publishDate,
    description,
    keywords,
    chapters,
    topComments,
    relatedVideos,
    transcriptLanguage,
    transcriptSnippet,
    isAvailable,
    playableInEmbed,
    playabilityReason,
  };

  if (metadataCache.size >= 50) {
    const oldestKey = metadataCache.keys().next().value;
    if (oldestKey) metadataCache.delete(oldestKey);
  }
  metadataCache.set(videoId, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data,
  });

  return data;
}

function collectVideoRenderers(
  node: unknown,
  results: YouTubeSearchVideoItem[],
  seen: Set<string>
) {
  if (!node || typeof node !== 'object' || results.length >= 16) return;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectVideoRenderers(item, results, seen);
      if (results.length >= 16) break;
    }
    return;
  }

  const obj = node as Record<string, unknown>;
  if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
    const item = parseCompactOrRendererVideo(obj.videoRenderer as Record<string, unknown>);
    if (item && !seen.has(item.videoId)) {
      seen.add(item.videoId);
      results.push(item);
    }
    return;
  }

  if (obj.lockupViewModel && typeof obj.lockupViewModel === 'object') {
    const item = parseLockupViewModel(obj.lockupViewModel as Record<string, unknown>);
    if (item && !seen.has(item.videoId)) {
      seen.add(item.videoId);
      results.push(item);
    }
    return;
  }

  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      collectVideoRenderers(val, results, seen);
      if (results.length >= 16) break;
    }
  }
}

export async function searchYouTubeVideos(rawQuery: string): Promise<YouTubeSearchVideoItem[]> {
  const query = rawQuery.replace(/\s+/g, ' ').trim().slice(0, 140);
  if (!query) return [];

  const cacheKey = query.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Strictly fixed allowlisted YouTube search URL (no arbitrary URL fetching)
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en`;
  const resp = await fetch(searchUrl, {
    signal: AbortSignal.timeout(5500),
    headers: {
      'User-Agent': WEB_USER_AGENT,
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });

  if (!resp.ok) {
    throw new Error(`YouTube search returned HTTP ${resp.status}.`);
  }

  const html = await resp.text();
  const initialData = extractBalancedJsonObject(html, 'var ytInitialData =');
  const results: YouTubeSearchVideoItem[] = [];
  const seen = new Set<string>();

  if (initialData) {
    collectVideoRenderers(initialData, results, seen);
  }

  if (searchCache.size >= 40) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: results,
  });

  return results;
}

export async function fetchYouTubeHomeFeed(rawCategory = 'home'): Promise<{
  category: YouTubeHomeCategory;
  categories: YouTubeHomeCategory[];
  videos: YouTubeSearchVideoItem[];
}> {
  const normalized = rawCategory.trim().toLowerCase();
  const category =
    YOUTUBE_HOME_CATEGORIES.find((item) => item.id === normalized) || YOUTUBE_HOME_CATEGORIES[0];

  const cached = homeFeedCache.get(category.id);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      category,
      categories: YOUTUBE_HOME_CATEGORIES,
      videos: cached.data,
    };
  }

  let videos: YouTubeSearchVideoItem[] = [];

  if (category.id === 'home') {
    // Strictly fixed allowlisted YouTube Trending / Home feed URL
    try {
      const resp = await fetch('https://www.youtube.com/feed/trending?hl=en&gl=US', {
        signal: AbortSignal.timeout(5500),
        headers: {
          'User-Agent': WEB_USER_AGENT,
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      if (resp.ok) {
        const html = await resp.text();
        const initialData = extractBalancedJsonObject(html, 'var ytInitialData =');
        if (initialData) {
          const seen = new Set<string>();
          collectVideoRenderers(initialData, videos, seen);
        }
      }
    } catch {
      // Fallback to live YouTube search feed below
    }

    if (videos.length < 6) {
      try {
        const fallbackVideos = await searchYouTubeVideos(
          'trending popular music science technology documentary highlights'
        );
        const existingIds = new Set(videos.map((v) => v.videoId));
        for (const item of fallbackVideos) {
          if (!existingIds.has(item.videoId)) {
            existingIds.add(item.videoId);
            videos.push(item);
          }
          if (videos.length >= 16) break;
        }
      } catch {
        // Return whatever was collected
      }
    }
  } else {
    videos = await searchYouTubeVideos(category.query);
  }

  if (videos.length > 0) {
    homeFeedCache.set(category.id, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: videos,
    });
  }

  return {
    category,
    categories: YOUTUBE_HOME_CATEGORIES,
    videos,
  };
}
