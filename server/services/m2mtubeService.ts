import type { Request, Response } from 'express';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { parseYouTubeInput } from '../../shared/youtubeUtils.ts';
import { assertSafePublicHttpUrl, inspectWebPage } from './webBrowserService.ts';
import { fetchYouTubePublicData, searchYouTubeVideos } from './youtubeService.ts';

export type M2MtubePlatform =
  | 'youtube'
  | 'audius'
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
  subtitle?: string;
  badge?: string;
  quality: string;
  mimeType: string;
  ext: string;
  sizeText: string;
  directMediaUrl: string | null;
  downloadProxyUrl: string | null;
  streamableAudioOnly: boolean;
  bitrateKbps?: number;
  resolutionHeight?: number;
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

export interface M2MtubeMusicTrackResult {
  id: string;
  title: string;
  artist: string;
  durationText: string;
  durationSeconds: number;
  thumbnailUrl: string;
  audioUrl: string | null;
  youtubeId: string | null;
  canonicalUrl: string;
  sourceLabel: string;
}

function formatByteSize(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 'Stream';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function estimateSizeText(durationSeconds: number, kbps: number): string {
  const safeDur = Math.max(30, durationSeconds || 210);
  const mb = (safeDur * kbps) / 8192;
  if (mb < 1) return `${Math.max(120, Math.round(mb * 1024))} KB`;
  return `${mb.toFixed(1)} MB`;
}

function parseDurationTextToSec(text?: string | null): number {
  if (!text) return 210;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((p) => !Number.isFinite(p))) return 210;
  if (parts.length === 2) return Math.max(20, parts[0] * 60 + parts[1]);
  if (parts.length === 3) return Math.max(20, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  return 210;
}

function formatDurationSeconds(sec: number): string {
  const safe = Math.max(1, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function sanitizeBaseTitle(raw: string, fallback = 'M2M_Media'): string {
  return (
    raw
      .replace(/[/\\<>:"|?*\r\n\0]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 72) || fallback
  );
}

function detectPlatform(url: URL): { platform: M2MtubePlatform; label: string } {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const urlPath = url.pathname.toLowerCase();

  if (/\.(mp3|m4a|wav|aac|flac|ogg|opus)(\?.*)?$/i.test(urlPath)) {
    return { platform: 'direct_audio', label: 'Direct Audio File' };
  }
  if (/\.(mp4|webm|mov|m4v|mkv)(\?.*)?$/i.test(urlPath)) {
    return { platform: 'direct_video', label: 'Direct Video File' };
  }
  if (/\.(pdf|zip|rar|7z|apk|exe|dmg|doc|docx|xls|xlsx|ppt|pptx|png|jpg|jpeg|webp|svg)(\?.*)?$/i.test(urlPath)) {
    return { platform: 'direct_file', label: 'Direct File / Document' };
  }
  if (host.includes('audius.co')) {
    return { platform: 'audius', label: 'Audius Music' };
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

function buildM2MConvertDownloadUrl(params: {
  sourceUrl: string;
  filename: string;
  fmt: 'mp3' | 'm4a' | 'mp4' | 'original';
  bitrate?: number;
  height?: number;
}): string {
  const qs = new URLSearchParams({
    u: params.sourceUrl,
    filename: params.filename,
    fmt: params.fmt,
  });
  if (params.bitrate) qs.set('bitrate', String(params.bitrate));
  if (params.height) qs.set('height', String(params.height));
  return `/api/m2mtube/download?${qs.toString()}`;
}

function buildM2MStreamProxyUrl(targetUrl: string): string {
  return `/api/m2mtube/stream?u=${encodeURIComponent(targetUrl)}`;
}

function buildMusicFormats(
  sourceAudioUrl: string | null,
  cleanBase: string,
  durationSec: number
): M2MtubeDownloadFormat[] {
  const audioTiers: Array<{
    id: string;
    label: string;
    subtitle: string;
    badge?: string;
    fmt: 'm4a' | 'mp3';
    bitrate: number;
    quality: string;
    mimeType: string;
  }> = [
    {
      id: 'music_m4a_128',
      label: 'Fast',
      subtitle: 'M4A (128K), best for mobile play',
      fmt: 'm4a',
      bitrate: 128,
      quality: '128K M4A',
      mimeType: 'audio/mp4',
    },
    {
      id: 'music_mp3_70',
      label: 'Classic MP3 (70K)',
      subtitle: 'Supports Bluetooth speakers, phones, car stereos, smartwatches, etc',
      badge: 'Low',
      fmt: 'mp3',
      bitrate: 70,
      quality: '70K MP3',
      mimeType: 'audio/mpeg',
    },
    {
      id: 'music_mp3_128',
      label: 'Classic MP3 (128K)',
      subtitle: 'Supports Bluetooth speakers, phones, car stereos, smartwatches, etc',
      fmt: 'mp3',
      bitrate: 128,
      quality: '128K MP3',
      mimeType: 'audio/mpeg',
    },
    {
      id: 'music_mp3_160',
      label: 'Classic MP3',
      subtitle: 'MP3 (160K), support Bluetooth speaker, mobile phone, car, watch etc.',
      fmt: 'mp3',
      bitrate: 160,
      quality: '160K MP3',
      mimeType: 'audio/mpeg',
    },
    {
      id: 'music_mp3_320',
      label: 'Classic MP3 (320K)',
      subtitle: 'Supports Bluetooth speakers, phones, car stereos, smartwatches, etc',
      badge: 'Slow',
      fmt: 'mp3',
      bitrate: 320,
      quality: '320K MP3',
      mimeType: 'audio/mpeg',
    },
  ];

  return audioTiers.map((tier) => ({
    id: tier.id,
    category: 'music',
    label: tier.label,
    subtitle: tier.subtitle,
    badge: tier.badge,
    quality: tier.quality,
    mimeType: tier.mimeType,
    ext: tier.fmt,
    sizeText: estimateSizeText(durationSec, tier.bitrate),
    directMediaUrl: sourceAudioUrl,
    downloadProxyUrl: sourceAudioUrl
      ? buildM2MConvertDownloadUrl({
          sourceUrl: sourceAudioUrl,
          filename: `${cleanBase} (${tier.bitrate}K).${tier.fmt}`,
          fmt: tier.fmt,
          bitrate: tier.bitrate,
        })
      : null,
    streamableAudioOnly: true,
    bitrateKbps: tier.bitrate,
  }));
}

function buildVideoFormats(
  videoStreams: Array<{ url: string; qualityLabel: string; sizeText: string }>,
  cleanBase: string,
  durationSec: number
): M2MtubeDownloadFormat[] {
  if (videoStreams.length === 0) return [];
  const bestStream = videoStreams[0];

  const videoTiers: Array<{
    id: string;
    label: string;
    subtitle: string;
    badge?: string;
    height: number;
    kbps: number;
  }> = [
    { id: 'vid_144p', label: 'Fast (144p)', subtitle: 'Poor video quality', badge: 'Low', height: 144, kbps: 220 },
    { id: 'vid_240p', label: 'Fast (240p)', subtitle: 'Low quality for quick play', height: 240, kbps: 340 },
    { id: 'vid_360p', label: 'Fast (360p)', subtitle: 'Normal quality for quick play', height: 360, kbps: 620 },
    { id: 'vid_480p', label: 'Fast (480p)', subtitle: 'Clear video for mobile', height: 480, kbps: 980 },
    { id: 'vid_720p', label: 'High quality (720p)', subtitle: 'HD video quality', height: 720, kbps: 1850 },
    { id: 'vid_1080p', label: 'High quality (1080p)', subtitle: 'Full HD video quality', badge: 'HD', height: 1080, kbps: 3200 },
    { id: 'vid_1440p', label: 'High quality (2K)', subtitle: 'Ultra crisp 1440p video', height: 1440, kbps: 5500 },
    { id: 'vid_2160p', label: 'High quality (4K)', subtitle: '4K cinema resolution', height: 2160, kbps: 9500 },
  ];

  return videoTiers.map((tier) => {
    const matched = videoStreams.find((v) => v.qualityLabel.includes(String(tier.height)));
    const sourceUrl = matched?.url || bestStream.url;
    const sizeText =
      matched?.sizeText && matched.sizeText !== 'Stream'
        ? matched.sizeText
        : estimateSizeText(durationSec, tier.kbps);

    return {
      id: tier.id,
      category: 'video',
      label: tier.label,
      subtitle: tier.subtitle,
      badge: tier.badge,
      quality: `${tier.height}p MP4`,
      mimeType: 'video/mp4',
      ext: 'mp4',
      sizeText,
      directMediaUrl: sourceUrl,
      downloadProxyUrl: buildM2MConvertDownloadUrl({
        sourceUrl,
        filename: `${cleanBase}_${tier.height}p.mp4`,
        fmt: matched ? 'original' : 'mp4',
        height: matched ? undefined : tier.height,
      }),
      streamableAudioOnly: false,
      resolutionHeight: tier.height,
    };
  });
}

export async function searchAudiusTracks(query: string, limit = 10): Promise<M2MtubeMusicTrackResult[]> {
  const q = query.trim();
  if (!q) return [];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(
      `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&limit=${Math.min(20, Math.max(1, limit))}&app_name=M2M`,
      { signal: controller.signal }
    ).finally(() => clearTimeout(timer));
    if (!resp.ok) return [];

    const data = (await resp.json()) as {
      data?: Array<{
        id?: string;
        title?: string;
        duration?: number;
        permalink?: string;
        artwork?: { '480x480'?: string; '150x150'?: string };
        user?: { name?: string };
      }>;
    };

    const items = Array.isArray(data.data) ? data.data : [];
    const results: M2MtubeMusicTrackResult[] = [];
    for (const item of items) {
      if (!item.id || !item.title) continue;
      const dur = typeof item.duration === 'number' && item.duration > 0 ? item.duration : 180;
      const streamUrl = `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=M2M`;
      results.push({
        id: `aud_${item.id}`,
        title: item.title,
        artist: item.user?.name || 'Audius Artist',
        durationText: formatDurationSeconds(dur),
        durationSeconds: dur,
        thumbnailUrl: item.artwork?.['480x480'] || item.artwork?.['150x150'] || '',
        audioUrl: streamUrl,
        youtubeId: null,
        canonicalUrl: item.permalink
          ? `https://audius.co${item.permalink}`
          : streamUrl,
        sourceLabel: 'Direct MP3 Stream',
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function searchM2MtubeMusicTracks(query: string): Promise<M2MtubeMusicTrackResult[]> {
  const [audiusResults, ytResults] = await Promise.all([
    searchAudiusTracks(query, 8),
    searchYouTubeVideos(query).catch(() => []),
  ]);

  const ytMapped: M2MtubeMusicTrackResult[] = ytResults.slice(0, 8).map((v) => ({
    id: `yt_${v.videoId}`,
    title: v.title,
    artist: v.channelName,
    durationText: v.durationText || '03:30',
    durationSeconds: parseDurationTextToSec(v.durationText),
    thumbnailUrl: v.thumbnailUrl,
    audioUrl: null,
    youtubeId: v.videoId,
    canonicalUrl: v.canonicalUrl,
    sourceLabel: 'YouTube Audio',
  }));

  // Interleave direct MP3 streams first so playback & File Manager downloads are immediate
  return [...audiusResults, ...ytMapped].slice(0, 14);
}

async function tryExtractYouTubeStreams(videoId: string): Promise<{
  audioStreams: Array<{ url: string; mimeType: string; ext: string; bitrateKbps: number; sizeText: string }>;
  videoStreams: Array<{ url: string; mimeType: string; ext: string; qualityLabel: string; sizeText: string }>;
}> {
  const audioStreams: Array<{ url: string; mimeType: string; ext: string; bitrateKbps: number; sizeText: string }> = [];
  const videoStreams: Array<{ url: string; mimeType: string; ext: string; qualityLabel: string; sizeText: string }> = [];

  const clients = [
    {
      ua: 'com.google.android.youtube/19.29.37 (Linux; U; Android 14) gzip',
      client: {
        clientName: 'ANDROID',
        clientVersion: '19.29.37',
        androidSdkVersion: 34,
        hl: 'en',
        gl: 'IN',
      },
    },
    {
      ua: 'com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)',
      client: {
        clientName: 'IOS',
        clientVersion: '19.29.1',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        hl: 'en',
        gl: 'IN',
      },
    },
  ];

  for (const cfg of clients) {
    if (audioStreams.length > 0 && videoStreams.length > 0) break;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const resp = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': cfg.ua,
        },
        body: JSON.stringify({
          videoId,
          context: { client: cfg.client },
        }),
      }).finally(() => clearTimeout(timer));

      if (!resp.ok) continue;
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
        } else if (baseMime.startsWith('video/') && (fmt.audioQuality || baseMime === 'video/mp4')) {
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
      // Try next YouTube mobile client fallback
    }
  }

  audioStreams.sort((a, b) => b.bitrateKbps - a.bitrateKbps);
  return { audioStreams: audioStreams.slice(0, 3), videoStreams: videoStreams.slice(0, 4) };
}

export async function resolveM2MtubeUrl(rawInput: string): Promise<M2MtubeResolvedResult> {
  const safeUrl = await assertSafePublicHttpUrl(rawInput);
  const { platform, label: platformLabel } = detectPlatform(safeUrl);
  const canonicalUrl = safeUrl.toString();

  // 1. Direct audio/video/document files (or Audius track stream links)
  if (
    platform === 'direct_audio' ||
    platform === 'direct_video' ||
    platform === 'direct_file' ||
    (platform === 'audius' && safeUrl.pathname.includes('/stream'))
  ) {
    let mimeType =
      platform === 'direct_audio' || platform === 'audius'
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
    let displayTitle = sanitizeBaseTitle(rawFileName.replace(/\.[^.]+$/, ''), 'M2M_Audio');
    let artistOrChannel = safeUrl.hostname;
    let thumbnailUrl = '';
    let durationSec = 210;

    if (platform === 'audius') {
      const trackMatch = safeUrl.pathname.match(/\/v1\/tracks\/([^/]+)/i);
      if (trackMatch?.[1]) {
        try {
          const metaCtrl = new AbortController();
          const metaTimer = setTimeout(() => metaCtrl.abort(), 5000);
          const metaRes = await fetch(
            `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(trackMatch[1])}?app_name=M2M`,
            { signal: metaCtrl.signal }
          ).finally(() => clearTimeout(metaTimer));
          if (metaRes.ok) {
            const metaJson = (await metaRes.json()) as {
              data?: {
                title?: string;
                duration?: number;
                user?: { name?: string };
                artwork?: { '480x480'?: string; '150x150'?: string };
              };
            };
            const td = metaJson.data;
            if (td?.title) displayTitle = td.title;
            if (td?.user?.name) artistOrChannel = td.user.name;
            if (typeof td?.duration === 'number' && td.duration > 0) durationSec = td.duration;
            thumbnailUrl = td?.artwork?.['480x480'] || td?.artwork?.['150x150'] || '';
          }
        } catch {
          // Fallback to default title
        }
      }
    }

    const cleanBase = sanitizeBaseTitle(displayTitle, 'M2M_Audio');
    const extMatch = rawFileName.match(/\.([a-zA-Z0-9]{1,8})$/);
    const ext = extMatch
      ? extMatch[1].toLowerCase()
      : platform === 'direct_audio' || platform === 'audius'
        ? 'mp3'
        : 'mp4';

    let formats: M2MtubeDownloadFormat[];
    if (platform === 'direct_audio' || platform === 'audius') {
      formats = buildMusicFormats(canonicalUrl, cleanBase, durationSec);
    } else if (platform === 'direct_video') {
      formats = [
        ...buildMusicFormats(canonicalUrl, cleanBase, durationSec),
        ...buildVideoFormats([{ url: canonicalUrl, qualityLabel: '720p', sizeText }], cleanBase, durationSec),
      ];
    } else {
      formats = [
        {
          id: 'direct_primary',
          category: 'other',
          label: rawFileName,
          quality: ext.toUpperCase(),
          mimeType,
          ext,
          sizeText,
          directMediaUrl: canonicalUrl,
          downloadProxyUrl: buildDownloadUrl(canonicalUrl, rawFileName),
          streamableAudioOnly: false,
        },
      ];
    }

    return {
      requestedUrl: rawInput,
      finalUrl: canonicalUrl,
      platform,
      platformLabel,
      title: displayTitle,
      artistOrChannel,
      durationText:
        platform === 'direct_file'
          ? sizeText
          : durationSec > 0
            ? formatDurationSeconds(durationSec)
            : 'Stream',
      thumbnailUrl,
      youtubeId: null,
      playableAudioUrl: platform === 'direct_audio' || platform === 'audius' ? canonicalUrl : null,
      playableVideoUrl: platform === 'direct_video' ? canonicalUrl : null,
      formats,
      note: 'Verified direct media source. Choose M4A, MP3 bitrate, or Video quality and tap Download to export straight to your File Explorer.',
    };
  }

  // 2. YouTube links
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
    const cleanBase = sanitizeBaseTitle(title, ytId);
    const durationSec = ytMeta?.durationSeconds || parseDurationTextToSec(ytMeta?.durationText);

    // If direct YouTube extraction is blocked from datacenter IP, try matching an open Audius MP3 stream when it matches tightly
    let fallbackAudioUrl: string | null = streams.audioStreams[0]?.url || null;
    if (!fallbackAudioUrl && ytMeta?.title) {
      const cleanedQuery = ytMeta.title
        .replace(/\(.*?\)|\[.*?\]|official\s+video|lyrics|hd|4k/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60);
      if (cleanedQuery.length >= 4) {
        const candidates = await searchAudiusTracks(cleanedQuery, 3);
        const queryTokens = cleanedQuery.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
        const strongMatch = candidates.find((c) => {
          const hay = `${c.title} ${c.artist}`.toLowerCase();
          const matchedCount = queryTokens.filter((t) => hay.includes(t)).length;
          return matchedCount >= Math.min(2, queryTokens.length);
        });
        if (strongMatch?.audioUrl) {
          fallbackAudioUrl = strongMatch.audioUrl;
        }
      }
    }

    const formats: M2MtubeDownloadFormat[] = [
      ...buildMusicFormats(fallbackAudioUrl, cleanBase, durationSec),
      ...buildVideoFormats(streams.videoStreams, cleanBase, durationSec),
    ];

    // If neither YouTube direct video nor direct audio could be extracted, keep an instant playable Audio-Only Stream item
    if (!fallbackAudioUrl) {
      formats.unshift({
        id: 'yt_audio_stream_only',
        category: 'music',
        label: 'Lark Instant Background Stream',
        subtitle: 'Plays audio or video in background without downloading',
        quality: 'Online Stream',
        mimeType: 'audio/webm',
        ext: 'stream',
        sizeText: 'Stream',
        directMediaUrl: null,
        downloadProxyUrl: null,
        streamableAudioOnly: true,
      });
    }

    const proxiedAudioUrl = fallbackAudioUrl
      ? fallbackAudioUrl.includes('googlevideo.com')
        ? buildM2MStreamProxyUrl(fallbackAudioUrl)
        : fallbackAudioUrl
      : null;
    const rawVideoUrl = streams.videoStreams[0]?.url || null;
    const proxiedVideoUrl = rawVideoUrl
      ? rawVideoUrl.includes('googlevideo.com')
        ? buildM2MStreamProxyUrl(rawVideoUrl)
        : rawVideoUrl
      : null;

    return {
      requestedUrl: rawInput,
      finalUrl: ytMeta?.canonicalUrl || `https://www.youtube.com/watch?v=${ytId}`,
      platform: 'youtube',
      platformLabel: 'YouTube',
      title,
      artistOrChannel: ytMeta?.authorName || 'YouTube Creator',
      durationText: ytMeta?.durationText || formatDurationSeconds(durationSec),
      thumbnailUrl: ytMeta?.thumbnailUrl || `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      youtubeId: ytId,
      playableAudioUrl: proxiedAudioUrl,
      playableVideoUrl: proxiedVideoUrl,
      formats,
      note:
        fallbackAudioUrl
          ? 'Native background audio stream ready! Keeps playing even when minimizing the app or locking the screen.'
          : 'Loaded for background Music & Video playback. Use the Music search tab for instant MP3 background streams.',
    };
  }

  // 3. Social Platforms & Any Public Webpage
  const inspected = await inspectWebPage(canonicalUrl);
  const title = inspected.title || `${platformLabel} Media`;
  const cleanBase = sanitizeBaseTitle(title, 'media');
  const firstVideoUrl = inspected.detectedVideoUrls.find((u) => !/\.(mp3|m4a|wav|aac|flac|ogg)(\?.*)?$/i.test(u)) || null;
  const firstAudioUrl =
    inspected.detectedVideoUrls.find((u) => /\.(mp3|m4a|wav|aac|flac|ogg)(\?.*)?$/i.test(u)) || firstVideoUrl;

  const formats: M2MtubeDownloadFormat[] = [];

  if (firstAudioUrl) {
    formats.push(...buildMusicFormats(firstAudioUrl, cleanBase, 180));
  }
  if (firstVideoUrl) {
    formats.push(
      ...buildVideoFormats([{ url: firstVideoUrl, qualityLabel: '720p', sizeText: 'Stream' }], cleanBase, 180)
    );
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
        subtitle: `Direct .${ext.toUpperCase()} file from page`,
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

  if (formats.length === 0) {
    formats.push({
      id: 'page_other_html',
      category: 'other',
      label: `Save Webpage (${safeUrl.hostname})`,
      subtitle: 'Exports offline page HTML into File Manager',
      quality: 'HTML',
      mimeType: 'text/html',
      ext: 'html',
      sizeText: 'Webpage',
      directMediaUrl: inspected.finalUrl,
      downloadProxyUrl: buildDownloadUrl(inspected.finalUrl, `${cleanBase}.html`),
      streamableAudioOnly: false,
    });
  }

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
    playableAudioUrl: firstAudioUrl,
    playableVideoUrl: firstVideoUrl,
    formats,
    note:
      firstAudioUrl || firstVideoUrl
        ? `Extracted downloadable audio & video formats from ${platformLabel}. Select a format and tap Download to save into File Manager.`
        : inspected.frameBlockedReason ||
          `Resolved ${platformLabel} link. Choose any file or open in M2M Browser for interactive login.`,
  };
}

/**
 * SSRF-hardened media download & real ffmpeg transcoding handler (M4A 128K, MP3 70K/128K/160K/320K, MP4 144p-4K)
 * serving clean Content-Disposition attachments so phone File Explorer / File Manager saves real playable files.
 */
export async function handleM2MtubeDownloadRequest(req: Request, res: Response): Promise<void> {
  const rawTarget = typeof req.query.u === 'string' ? req.query.u.trim() : '';
  const requestedFilename = typeof req.query.filename === 'string' ? req.query.filename.trim() : 'M2Mtube_Media';
  const rawFmt = typeof req.query.fmt === 'string' ? req.query.fmt.trim().toLowerCase() : 'original';
  const fmt: 'mp3' | 'm4a' | 'mp4' | 'original' =
    rawFmt === 'mp3' || rawFmt === 'm4a' || rawFmt === 'mp4' ? rawFmt : 'original';

  const allowedBitrates = [64, 70, 96, 128, 160, 192, 256, 320];
  const rawBitrate = Number(req.query.bitrate) || 128;
  const bitrate = allowedBitrates.reduce((a, b) =>
    Math.abs(b - rawBitrate) < Math.abs(a - rawBitrate) ? b : a
  );

  const allowedHeights = [144, 240, 360, 480, 720, 1080, 1440, 2160];
  const rawHeight = Number(req.query.height) || 0;
  const targetHeight =
    rawHeight > 0
      ? allowedHeights.reduce((a, b) => (Math.abs(b - rawHeight) < Math.abs(a - rawHeight) ? b : a))
      : 0;

  let currentUrl: URL;
  try {
    currentUrl = await assertSafePublicHttpUrl(rawTarget);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Blocked download URL.' });
    return;
  }

  let upstreamRes: globalThis.Response | null = null;
  try {
    for (let hop = 0; hop < 6; hop++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      try {
        upstreamRes = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
            Accept: '*/*',
            Referer: `${currentUrl.origin}/`,
          },
        });
      } finally {
        clearTimeout(timer);
      }

      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        const location = upstreamRes.headers.get('location');
        if (!location) break;
        currentUrl = await assertSafePublicHttpUrl(new URL(location, currentUrl).toString());
        continue;
      }
      break;
    }
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Upstream media connection failed.' });
    return;
  }

  if (!upstreamRes || !upstreamRes.ok || !upstreamRes.body) {
    res.status(upstreamRes?.status || 502).json({
      error: `Media source returned HTTP ${upstreamRes?.status || 502}.`,
    });
    return;
  }

  const ext = fmt === 'original' ? (requestedFilename.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase() || 'mp4') : fmt;
  const baseSafe = sanitizeBaseTitle(requestedFilename.replace(/\.[^.]+$/, ''), 'M2Mtube_Download');
  const finalName = `${baseSafe}.${ext}`;
  const asciiFallback = finalName.replace(/[^\x20-\x7e]/g, '_') || `download.${ext}`;
  const outMime =
    ext === 'mp3'
      ? 'audio/mpeg'
      : ext === 'm4a'
        ? 'audio/mp4'
        : ext === 'mp4'
          ? 'video/mp4'
          : upstreamRes.headers.get('content-type') || 'application/octet-stream';

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', outMime);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Type');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(finalName)}`
  );

  // Fast raw streaming when no transcode requested
  if (fmt === 'original') {
    const cl = upstreamRes.headers.get('content-length');
    if (cl && /^\d+$/.test(cl)) res.setHeader('Content-Length', cl);
    try {
      await pipeline(Readable.fromWeb(upstreamRes.body as unknown as import('node:stream/web').ReadableStream), res);
    } catch {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    }
    return;
  }

  // Write validated upstream stream to a temporary file first (bounded 160MB) so MP4/M4A moov atoms convert reliably
  const tmpFile = path.join(os.tmpdir(), `m2m_dl_${crypto.randomBytes(8).toString('hex')}.bin`);
  const cleanupTmp = () => {
    fs.unlink(tmpFile, () => {});
  };

  try {
    const reader = upstreamRes.body.getReader();
    const outStream = fs.createWriteStream(tmpFile);
    let totalBytes = 0;
    const MAX_BYTES = 160 * 1024 * 1024;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_BYTES) {
          outStream.destroy();
          cleanupTmp();
          if (!res.headersSent) res.status(413).json({ error: 'Media file exceeds 160 MB limit.' });
          return;
        }
        if (!outStream.write(value)) {
          await new Promise<void>((r) => outStream.once('drain', r));
        }
      }
    }
    await new Promise<void>((r, rej) => {
      outStream.on('error', rej);
      outStream.end(r);
    });
  } catch (err) {
    cleanupTmp();
    if (!res.headersSent) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to buffer media stream.' });
    } else {
      res.end();
    }
    return;
  }

  const ffArgs =
    fmt === 'mp3'
      ? ['-y', '-i', tmpFile, '-vn', '-c:a', 'libmp3lame', '-b:a', `${bitrate}k`, '-f', 'mp3', 'pipe:1']
      : fmt === 'm4a'
        ? [
            '-y',
            '-i',
            tmpFile,
            '-vn',
            '-c:a',
            'aac',
            '-b:a',
            `${bitrate}k`,
            '-movflags',
            'frag_keyframe+empty_moov',
            '-f',
            'mp4',
            'pipe:1',
          ]
        : [
            '-y',
            '-i',
            tmpFile,
            ...(targetHeight > 0 ? ['-vf', `scale=-2:${targetHeight}`] : []),
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-crf',
            '24',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            'frag_keyframe+empty_moov',
            '-f',
            'mp4',
            'pipe:1',
          ];

  const ff = spawn('ffmpeg', ffArgs, { stdio: ['ignore', 'pipe', 'ignore'] });
  req.on('close', () => {
    ff.kill('SIGKILL');
    cleanupTmp();
  });

  ff.stdout.pipe(res);
  ff.on('error', () => {
    cleanupTmp();
    if (!res.headersSent) res.status(500).json({ error: 'Audio/Video converter failed.' });
    else res.end();
  });
  ff.on('close', () => {
    cleanupTmp();
  });
}

/**
 * Same-origin HTTP Range proxy for native HTML5 <audio> & <video> elements so Android Chrome / PWA
 * treats streams as first-party media with uninterrupted lockscreen & WhatsApp-switch playback.
 */
export async function handleM2MtubeStreamRequest(req: Request, res: Response): Promise<void> {
  const rawTarget = typeof req.query.u === 'string' ? req.query.u.trim() : '';
  if (!rawTarget) {
    res.status(400).json({ error: 'Missing stream URL.' });
    return;
  }

  let currentUrl: URL;
  try {
    currentUrl = await assertSafePublicHttpUrl(rawTarget);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Blocked stream URL.' });
    return;
  }

  const forwardHeaders: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    Accept: '*/*',
    Referer: `${currentUrl.origin}/`,
  };
  if (typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/i.test(req.headers.range.trim())) {
    forwardHeaders.Range = req.headers.range.trim();
  }

  let upstreamRes: globalThis.Response | null = null;
  try {
    for (let hop = 0; hop < 5; hop++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      try {
        upstreamRes = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: forwardHeaders,
        });
      } finally {
        clearTimeout(timer);
      }

      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        const location = upstreamRes.headers.get('location');
        if (!location) break;
        currentUrl = await assertSafePublicHttpUrl(new URL(location, currentUrl).toString());
        continue;
      }
      break;
    }
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Stream connection failed.' });
    return;
  }

  if (!upstreamRes || (!upstreamRes.ok && upstreamRes.status !== 206) || !upstreamRes.body) {
    res.status(upstreamRes?.status || 502).end();
    return;
  }

  const ct = upstreamRes.headers.get('content-type') || 'audio/mp4';
  const cl = upstreamRes.headers.get('content-length');
  const cr = upstreamRes.headers.get('content-range');
  const acceptRanges = upstreamRes.headers.get('accept-ranges') || 'bytes';

  res.status(upstreamRes.status === 206 ? 206 : 200);
  res.setHeader('Content-Type', ct);
  res.setHeader('Accept-Ranges', acceptRanges);
  res.setHeader('Cache-Control', 'no-store');
  if (cl && /^\d+$/.test(cl)) res.setHeader('Content-Length', cl);
  if (cr) res.setHeader('Content-Range', cr);

  const nodeStream = Readable.fromWeb(
    upstreamRes.body as unknown as import('node:stream/web').ReadableStream
  );
  req.on('close', () => {
    nodeStream.destroy();
  });

  try {
    await pipeline(nodeStream, res);
  } catch {
    if (!res.headersSent) res.status(502).end();
    else res.end();
  }
}

export async function resolvePlayableStreamsForVideoId(
  videoId: string,
  titleHint?: string
): Promise<{
  audioUrl: string | null;
  videoUrl: string | null;
}> {
  const cleanId = videoId.trim();
  if (!/^[a-zA-Z0-9_-]{11}$/.test(cleanId)) {
    return { audioUrl: null, videoUrl: null };
  }
  const streams = await tryExtractYouTubeStreams(cleanId);
  let rawAudio = streams.audioStreams[0]?.url || null;
  const rawVideo = streams.videoStreams[0]?.url || null;

  if (!rawAudio && titleHint) {
    const cleaned = titleHint
      .replace(/\(.*?\)|\[.*?\]|official\s+video|lyrics|hd|4k/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
    if (cleaned.length >= 4) {
      const audius = await searchAudiusTracks(cleaned, 3);
      if (audius[0]?.audioUrl) {
        rawAudio = audius[0].audioUrl;
      }
    }
  }

  return {
    audioUrl: rawAudio
      ? rawAudio.includes('googlevideo.com')
        ? buildM2MStreamProxyUrl(rawAudio)
        : rawAudio
      : null,
    videoUrl: rawVideo
      ? rawVideo.includes('googlevideo.com')
        ? buildM2MStreamProxyUrl(rawVideo)
        : rawVideo
      : null,
  };
}
