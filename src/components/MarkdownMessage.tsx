import React, { useState } from 'react';
import {
  ArrowDown,
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  GitBranch,
  Image as ImageIcon,
  Play,
  Youtube,
} from 'lucide-react';
import { useOptionalBackgroundPlayer } from '../context/BackgroundPlayerContext';

interface BarDiagramItem {
  label: string;
  value: number;
  note?: string;
}

interface FlowStepItem {
  title: string;
  detail?: string;
}

interface TimelineEventItem {
  date: string;
  title: string;
  detail?: string;
}

type M2MDiagramPayload =
  | {
      type: 'bar';
      title?: string;
      subtitle?: string;
      unitPrefix?: string;
      unitSuffix?: string;
      items: BarDiagramItem[];
    }
  | {
      type: 'flow';
      title?: string;
      subtitle?: string;
      steps: FlowStepItem[];
    }
  | {
      type: 'timeline';
      title?: string;
      subtitle?: string;
      events: TimelineEventItem[];
    };

interface M2MMediaPayload {
  images?: Array<{
    title: string;
    imageUrl: string;
    sourceUrl?: string;
    sourceName?: string;
  }>;
  videos?: Array<{
    videoId: string;
    title: string;
    channelName?: string;
    durationText?: string;
    viewCountText?: string;
    thumbnailUrl: string;
    canonicalUrl: string;
  }>;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(
    /(!\[[^\]]*\]\(https?:\/\/[^)\s]+\)|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[^*]+\*\*|`[^`]+`)/g
  );
  return parts.map((part, idx) => {
    const imgMatch = part.match(/^!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)$/);
    if (imgMatch) {
      const [, alt, url] = imgMatch;
      return (
        <span key={idx} className="block my-2">
          <img
            src={url}
            alt={alt || 'Visual reference'}
            referrerPolicy="no-referrer"
            className="max-h-72 rounded-xl border border-slate-200 dark:border-slate-800 object-contain bg-slate-100 dark:bg-slate-900"
          />
        </span>
      );
    }

    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      const [, label, url] = linkMatch;
      return (
        <a
          key={idx}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-700 dark:text-blue-400 underline underline-offset-2 hover:text-blue-800 dark:hover:text-blue-300"
        >
          {label}
        </a>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-xs text-slate-900 dark:text-slate-100"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-3 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 text-slate-100">
      <div className="px-3.5 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
        <span className="font-mono">{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 hover:text-white transition-colors"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs font-mono leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function DiagramBlock({ rawJson }: { rawJson: string }) {
  let payload: M2MDiagramPayload | null = null;
  try {
    payload = JSON.parse(rawJson.trim()) as M2MDiagramPayload;
  } catch {
    return null;
  }

  if (!payload || typeof payload !== 'object') return null;

  if (payload.type === 'bar' && Array.isArray(payload.items) && payload.items.length > 0) {
    const validItems = payload.items.filter(
      (i) => i && typeof i.label === 'string' && typeof i.value === 'number' && Number.isFinite(i.value)
    );
    if (validItems.length === 0) return null;
    const maxVal = Math.max(...validItems.map((i) => Math.abs(i.value)), 1);
    const prefix = payload.unitPrefix || '';
    const suffix = payload.unitSuffix || '';

    return (
      <div className="my-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-blue-400">
              <BarChart3 className="w-3.5 h-3.5" />
              <span>{payload.title || 'Visual Comparison Diagram'}</span>
            </div>
            {payload.subtitle && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {payload.subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-2.5">
          {validItems.map((item, idx) => {
            const pct = Math.max(4, Math.min(100, (Math.abs(item.value) / maxVal) * 100));
            return (
              <div key={`${item.label}-${idx}`} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                    <span className="font-mono text-slate-400 mr-1.5">{idx + 1}.</span>
                    {item.label}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400 shrink-0">
                    {prefix}
                    {item.value.toLocaleString()}
                    {suffix}
                  </span>
                </div>
                <div className="h-3 w-full rounded-md bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-md bg-gradient-to-r from-blue-600 to-indigo-500 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                {item.note && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.note}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (payload.type === 'flow' && Array.isArray(payload.steps) && payload.steps.length > 0) {
    return (
      <div className="my-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-blue-400">
            <GitBranch className="w-3.5 h-3.5" />
            <span>{payload.title || 'Process Diagram'}</span>
          </div>
          {payload.subtitle && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {payload.subtitle}
            </p>
          )}
        </div>

        <div className="flex flex-col items-stretch gap-1.5">
          {payload.steps.map((step, idx) => (
            <React.Fragment key={`${step.title}-${idx}`}>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-md bg-blue-700 text-white text-[11px] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    {step.title}
                  </p>
                  {step.detail && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      {step.detail}
                    </p>
                  )}
                </div>
              </div>
              {idx < payload.steps.length - 1 && (
                <div className="flex justify-center text-slate-400">
                  <ArrowDown className="w-3.5 h-3.5" />
                </div>
              )}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  }

  if (payload.type === 'timeline' && Array.isArray(payload.events) && payload.events.length > 0) {
    return (
      <div className="my-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-blue-400">
            <GitBranch className="w-3.5 h-3.5" />
            <span>{payload.title || 'Timeline Diagram'}</span>
          </div>
          {payload.subtitle && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {payload.subtitle}
            </p>
          )}
        </div>

        <div className="border-l-2 border-blue-600/50 pl-4 space-y-3 ml-2">
          {payload.events.map((ev, idx) => (
            <div key={`${ev.date}-${idx}`} className="relative">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 absolute -left-[21px] top-1.5" />
              <span className="inline-block px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 font-mono text-[10px] font-bold">
                {ev.date}
              </span>
              <p className="text-xs font-semibold text-slate-900 dark:text-white mt-1">
                {ev.title}
              </p>
              {ev.detail && (
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  {ev.detail}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return null;
}

function SafeSvgDiagram({ rawSvg }: { rawSvg: string }) {
  const cleaned = rawSvg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .trim();

  if (!cleaned.toLowerCase().startsWith('<svg')) {
    return <CodeBlock code={rawSvg} lang="svg" />;
  }

  return (
    <div className="my-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden">
      <img
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleaned)}`}
        alt="Generated visual diagram"
        className="w-full max-h-96 object-contain mx-auto"
      />
    </div>
  );
}

function MediaShowcaseBlock({ rawJson }: { rawJson: string }) {
  const bgPlayer = useOptionalBackgroundPlayer();
  const [brokenImg, setBrokenImg] = useState<Record<string, boolean>>({});

  let media: M2MMediaPayload | null = null;
  try {
    media = JSON.parse(rawJson.trim()) as M2MMediaPayload;
  } catch {
    return null;
  }

  const images = (media?.images || []).filter(
    (img) => img.imageUrl?.startsWith('https://') && !brokenImg[img.imageUrl]
  );
  const videos = (media?.videos || []).filter((vid) => vid.videoId && vid.canonicalUrl);

  if (images.length === 0 && videos.length === 0) return null;

  return (
    <div className="my-3 space-y-4">
      {images.length > 0 && (
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
            <ImageIcon className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Visual Images &amp; Reference Gallery</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {images.map((img, idx) => (
              <a
                key={`${img.imageUrl}-${idx}`}
                href={img.sourceUrl || img.imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col hover:border-blue-600/60 transition-colors"
              >
                <div className="aspect-video bg-slate-900 overflow-hidden">
                  <img
                    src={img.imageUrl}
                    alt={img.title}
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenImg((prev) => ({ ...prev, [img.imageUrl]: true }))}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="p-2 space-y-0.5">
                  <p className="text-[11px] font-semibold text-slate-900 dark:text-white line-clamp-1">
                    {img.title}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {img.sourceName || 'Verified Visual'}
                  </p>
                </div>
              </a>
            ))}
          </div>
        </div>
      )}

      {videos.length > 0 && (
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
            <Youtube className="w-4 h-4 text-red-600 dark:text-red-500" />
            <span>Playable Videos</span>
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {videos.map((vid, idx) => (
              <div
                key={`${vid.videoId}-${idx}`}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => bgPlayer?.playVideo(vid.canonicalUrl, 0)}
                  className="relative aspect-video bg-slate-900 overflow-hidden group text-left"
                >
                  <img
                    src={vid.thumbnailUrl}
                    alt={vid.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:opacity-90 transition-opacity"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/35 transition-colors">
                    <span className="w-10 h-10 rounded-full bg-red-600 text-white flex items-center justify-center shadow-lg">
                      <Play className="w-4 h-4 fill-white ml-0.5" />
                    </span>
                  </span>
                  {vid.durationText && (
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-white font-mono tabular-nums text-[10px]">
                      {vid.durationText}
                    </span>
                  )}
                </button>
                <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                      {vid.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {vid.channelName || 'YouTube'}
                      {vid.viewCountText ? ` · ${vid.viewCountText}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => bgPlayer?.playVideo(vid.canonicalUrl, 0)}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold"
                    >
                      <Play className="w-3 h-3" />
                      <span>Play Video</span>
                    </button>
                    <a
                      href={vid.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open on YouTube"
                      className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isMarkdownSeparatorRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') && !trimmed.includes('-')) return false;
  const cells = parseTableRow(trimmed);
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function renderTextAndTables(segment: string, segIdx: number): React.ReactNode {
  const lines = segment.split('\n');
  const blocks: React.ReactNode[] = [];

  let i = 0;
  while (i < lines.length) {
    const current = lines[i];
    const next = i + 1 < lines.length ? lines[i + 1] : '';

    // Detect Markdown Table
    if (current.includes('|') && isMarkdownSeparatorRow(next)) {
      const headers = parseTableRow(current);
      const rows: string[][] = [];
      let r = i + 2;
      while (r < lines.length && lines[r].trim().includes('|')) {
        rows.push(parseTableRow(lines[r]));
        r += 1;
      }

      blocks.push(
        <div
          key={`tbl-${segIdx}-${i}`}
          className="my-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
        >
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className="px-3 py-2 font-bold text-slate-900 dark:text-white whitespace-nowrap"
                  >
                    {renderInlineFormatting(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {rows.map((row, rowIdx) => (
                <tr
                  key={rowIdx}
                  className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors"
                >
                  {headers.map((_, colIdx) => (
                    <td
                      key={colIdx}
                      className="px-3 py-2 text-slate-700 dark:text-slate-300 align-top"
                    >
                      {renderInlineFormatting(row[colIdx] || '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

      i = r;
      continue;
    }

    const trimmed = current.trim();
    if (!trimmed) {
      blocks.push(<div key={`sp-${segIdx}-${i}`} className="h-1" />);
    } else if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4
          key={`h4-${segIdx}-${i}`}
          className="font-display font-bold text-sm text-slate-900 dark:text-white pt-2"
        >
          {renderInlineFormatting(trimmed.slice(4))}
        </h4>
      );
    } else if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3
          key={`h3-${segIdx}-${i}`}
          className="font-display font-bold text-base text-slate-900 dark:text-white pt-2"
        >
          {renderInlineFormatting(trimmed.slice(3))}
        </h3>
      );
    } else if (trimmed.startsWith('# ')) {
      blocks.push(
        <h2
          key={`h2-${segIdx}-${i}`}
          className="font-display font-bold text-lg text-slate-900 dark:text-white pt-2"
        >
          {renderInlineFormatting(trimmed.slice(2))}
        </h2>
      );
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      blocks.push(
        <div key={`ul-${segIdx}-${i}`} className="flex items-start gap-2 pl-2">
          <span className="text-slate-400 select-none">•</span>
          <span className="flex-1">{renderInlineFormatting(trimmed.slice(2))}</span>
        </div>
      );
    } else if (/^\d+\.\s/.test(trimmed)) {
      const dotIndex = trimmed.indexOf('.');
      const num = trimmed.slice(0, dotIndex + 1);
      const rest = trimmed.slice(dotIndex + 2);
      blocks.push(
        <div key={`ol-${segIdx}-${i}`} className="flex items-start gap-2 pl-1">
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 pt-0.5 tabular-nums">
            {num}
          </span>
          <span className="flex-1">{renderInlineFormatting(rest)}</span>
        </div>
      );
    } else {
      blocks.push(<p key={`p-${segIdx}-${i}`}>{renderInlineFormatting(current)}</p>);
    }

    i += 1;
  }

  return (
    <div key={segIdx} className="space-y-1.5">
      {blocks}
    </div>
  );
}

export function MarkdownMessage({ content }: { content: string }) {
  const segments = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200 break-words">
      {segments.map((segment, segIdx) => {
        if (segment.startsWith('```') && segment.endsWith('```')) {
          const inner = segment.slice(3, -3);
          const firstNewline = inner.indexOf('\n');
          const lang = (firstNewline >= 0 ? inner.slice(0, firstNewline).trim() : '').toLowerCase();
          const code = firstNewline >= 0 ? inner.slice(firstNewline + 1) : inner;

          if (lang === 'm2m-diagram') {
            return <DiagramBlock key={segIdx} rawJson={code} />;
          }
          if (lang === 'm2m-media') {
            return <MediaShowcaseBlock key={segIdx} rawJson={code} />;
          }
          if (lang === 'svg') {
            return <SafeSvgDiagram key={segIdx} rawSvg={code} />;
          }
          return <CodeBlock key={segIdx} code={code} lang={lang} />;
        }

        // Hide unfinished streaming m2m-diagram / m2m-media fence gracefully until closing ``` arrives
        const openDiagramIdx = segment.indexOf('```m2m-diagram');
        const openMediaIdx = segment.indexOf('```m2m-media');
        const openFenceIdx =
          openDiagramIdx >= 0
            ? openDiagramIdx
            : openMediaIdx >= 0
              ? openMediaIdx
              : -1;

        if (openFenceIdx >= 0) {
          const prefixText = segment.slice(0, openFenceIdx);
          return (
            <React.Fragment key={segIdx}>
              {prefixText.trim() && renderTextAndTables(prefixText, segIdx)}
              <div className="my-2 px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30 text-xs text-blue-700 dark:text-blue-300 font-medium">
                Preparing interactive visual diagram...
              </div>
            </React.Fragment>
          );
        }

        return renderTextAndTables(segment, segIdx);
      })}
    </div>
  );
}
