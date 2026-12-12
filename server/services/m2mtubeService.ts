import { parseYouTubeInput } from '../../shared/youtubeUtils.ts';
import { assertSafePublicHttpUrl, inspectWebPage } from './webBrowserService.ts';
import { fetchYouTubePublicData } from './youtubeService.ts';

export type M2MtubePlatform =
  | 'youtube'
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'twitter'
  | 'threads'
  | 'soundcloud'
  | 'vimeo'
  | 'dailymotion'
  | 'direct_audio'
  | 'direct_video'
  | 'direct_file'
  | 'webpage';

export interface M2MtubeDownloadFormat {
  id: string;
  category: 'music' | 'video' | 'other';
  label: string;
  quality: string;
  mimeType: string;
  ext: string;
  sizeText: string;
  directMediaUrl: string | null;
  downloadProxyUrl: string | null;
  streamableAudioOnly: boolean;
}

export interface M2MtubeResolvedResult {
  requestedUrl: string;
  finalUrl: string;
  platform: M2MtubePlatform;
  platformLabel: string;
  title: string;
  artistOrChannel: string;
  durationText: string;
  thumbnailUrl: string;
  youtubeId: string | null;
  playableAudioUrl: string | null;
  playableVideoUrl: string | null;
  formats: M2MtubeDownloadFormat[];
  note: string;
}

function formatByteSize(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 'Stream';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function detectPlatform(url: URL): { platform: M2MtubePlatform; label: string } {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.toLowerCase();

  if (/\.(mp3|m4a|wav|aac|flac|ogg|opus)(\?.*)?$/i.test(path)) {
    return { platform: 'direct_audio', label: 'Direct Audio File' };
  }
  if (/\.(mp4|webm|mov|m4v|mkv)(\?.*)?$/i.test(path)) {
    return { platform: 'direct_video', label: 'Direct Video File' };
  }
  if (/\.(pdf|zip|rar|7z|apk|exe|dmg|doc|docx|xls|xlsx|ppt|pptx|png|jpg|jpeg|webp|svg)(\?.*)?$/i.test(path)) {
    return { platform: 'direct_file', label: 'Direct File / Document' };
  }
  if (host === 'youtu.be' || host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
    return { platform: 'youtube', label: 'YouTube' };
  }
  if (host.endsWith('instagram.com')) {
    return { platform: 'instagram', label: 'Instagram' };
  }
  if (host.endsWith('facebook.com') || host === 'fb.watch' || host.endsWith('fb.com')) {
    return { platform: 'facebook', label: 'Facebook' };
  }
  if (host.endsWith('tiktok.com')) {
    return { platform: 'tiktok', label: 'TikTok' };
  }
  if (host === 'x.com' || host.endsWith('twitter.com')) {
    return { platform: 'twitter', label: 'Twitter / X' };
  }
  if (host.endsWith('threads.net')) {
    return { platform: 'threads', label: 'Threads' };
  }
  if (host.endsWith('soundcloud.com')) {
    return { platform: 'soundcloud', label: 'SoundCloud' };
  }
  if (host.endsWith('vimeo.com')) {
    return { platform: 'vimeo', label: 'Vimeo' };
  }
  if (host.endsWith('dailymotion.com')) {
    return { platform: 'dailymotion', label: 'DailyMotion' };
  }
  return { platform: 'webpage', label: host };
}

function buildDownloadUrl(targetUrl: string, filename: string): string {
  return `/api/browser/download?u=${encodeURIComponent(targetUrl)}&filename=${encodeURIComponent(filename)}`;
}

async function tryExtractYouTubeStreams(videoId: string): Promise<{
  audioStreams: Array<{ url: string; mimeType: string; ext: string; bitrateKbps: number; sizeText: string }>;
  videoStreams: Array<{ url: string; mimeType: string; ext: string; qualityLabel: string; sizeText: string }>;
}> {
  const audioStreams: Array<{ url: string; mimeType: string; ext: string; bitrateKbps: number; sizeText: string }> = [];
  const videoStreams: Array<{ url: string; mimeType: string; ext: string; qualityLabel: string; sizeText: string }> = [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'com.google.android.youtube/19.29.37 (Linux; U; Android 14) gzip',
      },
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            clientName: 'ANDROID',
            clientVersion: '19.29.37',
            androidSdkVersion: 34,
            hl: 'en',
            gl: 'US',
          },
        },
      }),
    }).finally(() => clearTimeout(timer));

    if (!resp.ok) {
      return { audioStreams, videoStreams };
    }
    const data = (await resp.json()) as {
      streamingData?: {
        formats?: Array<Record<string, unknown>>;
        adaptiveFormats?: Array<Record<string, unknown>>;
      };
    };

    const rawFormats = [
      ...(data.streamingData?.formats || []),
      ...(data.streamingData?.adaptiveFormats || []),
    ];

    for (const fmt of rawFormats) {
      const rawUrl = typeof fmt.url === 'string' ? fmt.url : '';
      if (!rawUrl || !rawUrl.startsWith('https://')) continue;
      try {
        await assertSafePublicHttpUrl(rawUrl);
      } catch {
        continue;
      }

      const mimeFull = typeof fmt.mimeType === 'string' ? fmt.mimeType : '';
      const baseMime = mimeFull.split(';')[0].trim().toLowerCase();
      const contentLen = typeof fmt.contentLength === 'string' ? Number(fmt.contentLength) : 0;
      const sizeText = formatByteSize(contentLen);

      if (baseMime.startsWith('audio/')) {
        const bitrate = typeof fmt.bitrate === 'number' ? Math.round(fmt.bitrate / 1000) : 128;
        const ext = baseMime.includes('webm') ? 'webm' : 'm4a';
        audioStreams.push({
          url: rawUrl,
          mimeType: baseMime,
          ext,
          bitrateKbps: bitrate,
          sizeText,
        });
      } else if (baseMime.startsWith('video/') && fmt.audioQuality) {
        const qualityLabel = typeof fmt.qualityLabel === 'string' ? fmt.qualityLabel : 'MP4';
        const ext = baseMime.includes('webm') ? 'webm' : 'mp4';
        videoStreams.push({
          url: rawUrl,
          mimeType: baseMime,
          ext,
          qualityLabel,
          sizeText,
        });
      }
    }
  } catch {
    // Upstream player endpoint may block datacenter IPs; graceful embed + WebAudio playback remains available
  }

  audioStreams.sort((a, b) => b.bitrateKbps - a.bitrateKbps);
  return { audioStreams: audioStreams.slice(0, 3), videoStreams: videoStreams.slice(0, 4) };
}

export async function resolveM2MtubeUrl(rawInput: string): Promise<M2MtubeResolvedResult> {
  const safeUrl = await assertSafePublicHttpUrl(rawInput);
  const { platform, label: platformLabel } = detectPlatform(safeUrl);
  const canonicalUrl = safeUrl.toString();

  // 1. Direct audio/video/document files
  if (platform === 'direct_audio' || platform === 'direct_video' || platform === 'direct_file') {
    let mimeType =
      platform === 'direct_audio'
        ? 'audio/mpeg'
        : platform === 'direct_video'
          ? 'video/mp4'
          : 'application/octet-stream';
    let sizeText = 'Direct File';

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const headRes = await fetch(canonicalUrl, {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
      const ct = headRes.headers.get('content-type');
      if (ct) mimeType = ct.split(';')[0].trim();
      const cl = headRes.headers.get('content-length');
      if (cl && /^\d+$/.test(cl)) {
        sizeText = formatByteSize(Number(cl));
      }
    } catch {
      // Proceed with direct URL anyway
    }

    const rawFileName =
      decodeURIComponent(safeUrl.pathname.split('/').pop() || '') || `m2mtube_${Date.now()}`;
    const extMatch = rawFileName.match(/\.([a-zA-Z0-9]{1,8})$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : platform === 'direct_audio' ? 'mp3' : 'mp4';
    const category =
      platform === 'direct_audio' ? 'music' : platform === 'direct_video' ? 'video' : 'other';

    return {
      requestedUrl: rawInput,
      finalUrl: canonicalUrl,
      platform,
      platformLabel,
      title: rawFileName,
      artistOrChannel: safeUrl.hostname,
      durationText: platform === 'direct_file' ? sizeText : 'Stream',
      thumbnailUrl: '',
      youtubeId: null,
      playableAudioUrl: platform === 'direct_audio' ? canonicalUrl : null,
      playableVideoUrl: platform === 'direct_video' ? canonicalUrl : null,
      formats: [
        {
          id: 'direct_primary',
          category,
          label: rawFileName,
          quality: ext.toUpperCase(),
          mimeType,
          ext,
          sizeText,
          directMediaUrl: canonicalUrl,
          downloadProxyUrl: buildDownloadUrl(canonicalUrl, rawFileName),
          streamableAudioOnly: platform === 'direct_audio',
        },
      ],
      note: 'Direct media link verified and ready for streaming & download.',
    };
  }

  // 2. YouTube links (supports audio-only Lark player streaming + extracted format downloads when available)
  if (platform === 'youtube') {
    const parsedYt = parseYouTubeInput(canonicalUrl);
    const ytId = parsedYt.videoId;
    if (!ytId) {
      throw new Error('Could not find a valid YouTube video ID in this URL.');
    }

    const [ytMeta, streams] = await Promise.all([
      fetchYouTubePublicData(canonicalUrl).catch(() => null),
      tryExtractYouTubeStreams(ytId),
    ]);

    const title = ytMeta?.title || `YouTube Track (${ytId})`;
    const cleanBase = title.replace(/[/\\<>:"|?*\r\n]+/g, ' ').trim().slice(0, 72) || ytId;
    const formats: M2MtubeDownloadFormat[] = [];

    if (streams.audioStreams.length > 0) {
      streams.audioStreams.forEach((as, idx) => {
        formats.push({
          id: `yt_audio_${idx}`,
          category: 'music',
          label: idx === 0 ? 'Classic Audio (High Quality)' : `Fast Audio (${as.bitrateKbps}K)`,
          quality: `${as.bitrateKbps}K ${as.ext.toUpperCase()}`,
          mimeType: as.mimeType,
          ext: as.ext,
          sizeText: as.sizeText,
          directMediaUrl: as.url,
          downloadProxyUrl: buildDownloadUrl(as.url, `${cleanBase}.${as.ext}`),
          streamableAudioOnly: true,
        });
      });
    } else {
      formats.push({
        id: 'yt_audio_stream_only',
        category: 'music',
        label: 'Lark Audio-Only Stream',
        quality: 'Online Audio',
        mimeType: 'audio/webm',
        ext: 'stream',
        sizeText: 'Audio Mode',
        directMediaUrl: null,
        downloadProxyUrl: null,
        streamableAudioOnly: true,
      });
    }

    streams.videoStreams.forEach((vs, idx) => {
      formats.push({
        id: `yt_video_${idx}`,
        category: 'video',
        label: `${vs.qualityLabel} Video`,
        quality: vs.qualityLabel,
        mimeType: vs.mimeType,
        ext: vs.ext,
        sizeText: vs.sizeText,
        directMediaUrl: vs.url,
        downloadProxyUrl: buildDownloadUrl(vs.url, `${cleanBase}_${vs.qualityLabel}.${vs.ext}`),
        streamableAudioOnly: false,
      });
    });

    return {
      requestedUrl: rawInput,
      finalUrl: ytMeta?.canonicalUrl || `https://www.youtube.com/watch?v=${ytId}`,
      platform: 'youtube',
      platformLabel: 'YouTube',
      title,
      artistOrChannel: ytMeta?.authorName || 'YouTube Creator',
      durationText: ytMeta?.durationText || '03:30',
      thumbnailUrl: ytMeta?.thumbnailUrl || `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      youtubeId: ytId,
      playableAudioUrl: streams.audioStreams[0]?.url || null,
      playableVideoUrl: streams.videoStreams[0]?.url || null,
      formats,
      note:
        streams.audioStreams.length > 0 || streams.videoStreams.length > 0
          ? 'Direct audio & video streams resolved and ready for download or background listening.'
          : 'Loaded for instant audio-only online streaming in M2Mtube Lark Player.',
    };
  }

  // 3. Social Platforms & Any Public Webpage -> inspect HTML & media tags safely
  const inspected = await inspectWebPage(canonicalUrl);
  const title = inspected.title || `${platformLabel} Media`;
  const cleanBase = title.replace(/[/\\<>:"|?*\r\n]+/g, ' ').trim().slice(0, 72) || 'media';
  const formats: M2MtubeDownloadFormat[] = [];

  for (let idx = 0; idx < inspected.detectedVideoUrls.length; idx++) {
    const mediaUrl = inspected.detectedVideoUrls[idx];
    const isAudio = /\.(mp3|m4a|wav|aac|flac|ogg)(\?.*)?$/i.test(mediaUrl);
    const ext = isAudio ? 'm4a' : 'mp4';
    formats.push({
      id: `page_media_${idx}`,
      category: isAudio ? 'music' : 'video',
      label: isAudio ? `Detected Audio Stream ${idx + 1}` : `Detected Video MP4 (${idx + 1})`,
      quality: isAudio ? 'Audio' : 'HD MP4',
      mimeType: isAudio ? 'audio/mp4' : 'video/mp4',
      ext,
      sizeText: 'Stream',
      directMediaUrl: mediaUrl,
      downloadProxyUrl: buildDownloadUrl(mediaUrl, `${cleanBase}.${ext}`),
      streamableAudioOnly: isAudio,
    });
  }

  // Include downloadable document/archive/media links discovered on the page
  for (let idx = 0; idx < inspected.links.length; idx++) {
    const lnk = inspected.links[idx];
    if (/\.(pdf|zip|apk|mp3|mp4|m4a|wav|doc|docx|xls|xlsx|png|jpg)(\?.*)?$/i.test(lnk.url)) {
      const extMatch = lnk.url.match(/\.([a-zA-Z0-9]{1,6})(?:\?.*)?$/i);
      const ext = (extMatch?.[1] || 'bin').toLowerCase();
      const cat: 'music' | 'video' | 'other' = ['mp3', 'm4a', 'wav'].includes(ext)
        ? 'music'
        : ['mp4', 'webm', 'mov'].includes(ext)
          ? 'video'
          : 'other';
      formats.push({
        id: `page_file_${idx}`,
        category: cat,
        label: lnk.text || `Download .${ext.toUpperCase()}`,
        quality: ext.toUpperCase(),
        mimeType: 'application/octet-stream',
        ext,
        sizeText: 'File',
        directMediaUrl: lnk.url,
        downloadProxyUrl: buildDownloadUrl(lnk.url, `${cleanBase}_${idx + 1}.${ext}`),
        streamableAudioOnly: cat === 'music',
      });
    }
  }

  // Fallback page snapshot download option for general links ("Others")
  if (formats.length === 0) {
    formats.push({
      id: 'page_other_html',
      category: 'other',
      label: `Save Webpage (${safeUrl.hostname})`,
      quality: 'HTML',
      mimeType: 'text/html',
      ext: 'html',
      sizeText: 'Webpage',
      directMediaUrl: inspected.finalUrl,
      downloadProxyUrl: buildDownloadUrl(inspected.finalUrl, `${cleanBase}.html`),
      streamableAudioOnly: false,
    });
  }

  const firstAudio = formats.find((f) => f.category === 'music')?.directMediaUrl || null;
  const firstVideo = formats.find((f) => f.category === 'video')?.directMediaUrl || null;

  return {
    requestedUrl: rawInput,
    finalUrl: inspected.finalUrl,
    platform,
    platformLabel,
    title,
    artistOrChannel: inspected.siteName || inspected.hostname,
    durationText: inspected.embedSuggestion ? 'Stream' : 'Link',
    thumbnailUrl: inspected.previewImageUrl || '',
    youtubeId: null,
    playableAudioUrl: firstAudio,
    playableVideoUrl: firstVideo,
    formats,
    note:
      firstAudio || firstVideo
        ? `Extracted ${formats.length} downloadable media source(s) from ${platformLabel}.`
        : inspected.frameBlockedReason ||
          `Resolved ${platformLabel} link. Choose any file or open in M2M Browser for interactive login.`,
  };
}
