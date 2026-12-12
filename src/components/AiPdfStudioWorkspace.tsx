import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  FilePlus2,
  FileText,
  Files,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  RotateCw,
  Scissors,
  Send,
  Sparkles,
  Stamp,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  createUsageLog,
  recordUserUsageIncrement,
} from '../lib/firestoreService';
import { MarkdownMessage } from './MarkdownMessage';

type PdfTabId = 'ai_reader' | 'create' | 'merge' | 'split_rotate' | 'images' | 'watermark';

interface LoadedPdfDoc {
  id: string;
  name: string;
  sizeBytes: number;
  pageCount: number;
  bytes: Uint8Array;
  base64: string;
}

interface ImageEntry {
  id: string;
  name: string;
  previewUrl: string;
  width: number;
  height: number;
  pngOrJpgBytes: Uint8Array;
  kind: 'png' | 'jpg';
}

interface PageEditState {
  pageNumber: number;
  included: boolean;
  rotationDeg: 0 | 90 | 180 | 270;
}

interface PdfChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

interface AiPdfStudioWorkspaceProps {
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

const PDF_TABS: Array<{ id: PdfTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'ai_reader', label: 'AI Reader & Chat', icon: Sparkles },
  { id: 'create', label: 'Create PDF', icon: FilePlus2 },
  { id: 'merge', label: 'Merge PDFs', icon: Files },
  { id: 'split_rotate', label: 'Split & Rotate', icon: Scissors },
  { id: 'images', label: 'Images to PDF', icon: ImageIcon },
  { id: 'watermark', label: 'Watermark & Sign', icon: Stamp },
];

const QUICK_AI_PROMPTS = [
  'Summarize this PDF clearly with key bullet takeaways and final conclusions.',
  'Extract all important tables, numbers, dates, and action items in structured Markdown.',
  'Review this document for risks, missing details, and questions to ask.',
  'Translate the main contents and summary into natural Hindi and English.',
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function normalizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u2026/g, '...')
    .replace(/\t/g, '  ');
}

function containsNonWinAnsi(text: string): boolean {
  const normalized = normalizeWinAnsi(text);
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if (code === 10 || code === 13) continue;
    if (code < 32 || (code > 126 && code < 160) || code > 255) {
      return true;
    }
  }
  return false;
}

async function buildStyledPdfFromText(params: {
  title: string;
  author: string;
  body: string;
  theme: 'Executive' | 'Minimal' | 'Academic';
}): Promise<Uint8Array> {
  const { title, author, body, theme } = params;
  const pdfDoc = await PDFDocument.create();
  if (title.trim()) pdfDoc.setTitle(title.trim());
  if (author.trim()) pdfDoc.setAuthor(author.trim());
  pdfDoc.setCreator('M2M AI PDF Software');

  const safeTitle = normalizeWinAnsi(title.trim() || 'Untitled Document');
  const safeAuthor = normalizeWinAnsi(author.trim() || 'M2M AI PDF Studio');
  const combinedText = `${safeTitle}\n${safeAuthor}\n${body}`;

  // If text includes Hindi, Arabic, CJK, or emoji characters not supported by WinAnsi StandardFonts,
  // render crisp high-DPI pages onto an offscreen canvas and embed as PNG pages so nothing ever fails.
  if (containsNonWinAnsi(combinedText)) {
    const pageW = 1240;
    const pageH = 1754;
    const marginX = 96;
    const topY = 120;
    const bottomLimit = pageH - 110;
    const maxLineW = pageW - marginX * 2;

    const canvas = document.createElement('canvas');
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to initialize canvas renderer for Unicode PDF.');

    const pagesDataUrls: string[] = [];
    const bg = theme === 'Executive' ? '#FFFFFF' : theme === 'Academic' ? '#FCFBF7' : '#FFFFFF';
    const accent = theme === 'Executive' ? '#1D4ED8' : theme === 'Academic' ? '#0F172A' : '#334155';

    const startNewPage = (isFirst: boolean) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, pageW, pageH);
      if (isFirst) {
        ctx.fillStyle = accent;
        ctx.fillRect(marginX, 76, maxLineW, 6);
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 42px sans-serif';
        ctx.fillText(title.trim() || 'M2M AI Document', marginX, 138, maxLineW);
        ctx.fillStyle = '#64748B';
        ctx.font = '22px sans-serif';
        ctx.fillText(`Author: ${author.trim() || 'M2M AI'}`, marginX, 178, maxLineW);
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(marginX, 200);
        ctx.lineTo(pageW - marginX, 200);
        ctx.stroke();
        return 250;
      }
      return topY;
    };

    let cursorY = startNewPage(true);
    const paragraphs = body.replace(/\r\n/g, '\n').split('\n');

    for (const rawLine of paragraphs) {
      const trimmed = rawLine.trim();
      const isHeading = trimmed.startsWith('#');
      const cleanLine = isHeading ? trimmed.replace(/^#+\s*/, '') : rawLine;
      ctx.font = isHeading ? 'bold 30px sans-serif' : '24px sans-serif';
      ctx.fillStyle = isHeading ? '#0F172A' : '#1E293B';
      const lineHeight = isHeading ? 42 : 36;

      if (!cleanLine.trim()) {
        cursorY += 18;
        if (cursorY > bottomLimit) {
          pagesDataUrls.push(canvas.toDataURL('image/png'));
          cursorY = startNewPage(false);
        }
        continue;
      }

      const words = cleanLine.split(/\s+/);
      let current = '';
      for (const w of words) {
        const test = current ? `${current} ${w}` : w;
        if (ctx.measureText(test).width > maxLineW && current) {
          ctx.fillText(current, marginX, cursorY);
          cursorY += lineHeight;
          current = w;
          if (cursorY > bottomLimit) {
            pagesDataUrls.push(canvas.toDataURL('image/png'));
            cursorY = startNewPage(false);
            ctx.font = isHeading ? 'bold 30px sans-serif' : '24px sans-serif';
            ctx.fillStyle = isHeading ? '#0F172A' : '#1E293B';
          }
        } else {
          current = test;
        }
      }
      if (current) {
        ctx.fillText(current, marginX, cursorY);
        cursorY += lineHeight;
        if (cursorY > bottomLimit) {
          pagesDataUrls.push(canvas.toDataURL('image/png'));
          cursorY = startNewPage(false);
        }
      }
    }
    pagesDataUrls.push(canvas.toDataURL('image/png'));

    for (const dataUrl of pagesDataUrls) {
      const base64 = dataUrl.split(',')[1];
      const pngBytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const img = await pdfDoc.embedPng(pngBytes);
      const page = pdfDoc.addPage([595.28, 841.89]);
      page.drawImage(img, { x: 0, y: 0, width: 595.28, height: 841.89 });
    }
    return pdfDoc.save();
  }

  // Standard crisp vector PDF generation
  const bodyFont = await pdfDoc.embedFont(
    theme === 'Academic' ? StandardFonts.TimesRoman : StandardFonts.Helvetica
  );
  const boldFont = await pdfDoc.embedFont(
    theme === 'Academic' ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold
  );

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 52;
  const contentWidth = pageWidth - margin * 2;
  const accentColor =
    theme === 'Executive'
      ? rgb(0.11, 0.31, 0.85)
      : theme === 'Academic'
        ? rgb(0.08, 0.12, 0.2)
        : rgb(0.25, 0.3, 0.38);

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  // Header bar & title block on first page
  page.drawRectangle({
    x: margin,
    y: y - 4,
    width: contentWidth,
    height: 3.5,
    color: accentColor,
  });
  y -= 30;

  page.drawText(safeTitle, {
    x: margin,
    y,
    size: 20,
    font: boldFont,
    color: rgb(0.06, 0.09, 0.16),
    maxWidth: contentWidth,
  });
  y -= 22;

  page.drawText(`${safeAuthor}  |  ${new Date().toLocaleDateString()}`, {
    x: margin,
    y,
    size: 9.5,
    font: bodyFont,
    color: rgb(0.39, 0.45, 0.55),
  });
  y -= 14;

  page.drawLine({
    start: { x: margin, y },
    end: { x: pageWidth - margin, y },
    thickness: 0.75,
    color: rgb(0.88, 0.91, 0.94),
  });
  y -= 24;

  const ensureRoom = (needed: number) => {
    if (y - needed < margin + 24) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  const lines = normalizeWinAnsi(body).replace(/\r\n/g, '\n').split('\n');
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      y -= 10;
      ensureRoom(16);
      continue;
    }

    const isH1 = trimmed.startsWith('# ');
    const isH2 = trimmed.startsWith('## ') || trimmed.startsWith('### ');
    const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('* ');
    const cleanText = isH1
      ? trimmed.slice(2).trim()
      : isH2
        ? trimmed.replace(/^#+\s*/, '')
        : isBullet
          ? `* ${trimmed.slice(2).trim()}`
          : trimmed.replace(/\*\*(.*?)\*\*/g, '$1');

    const fontSize = isH1 ? 15 : isH2 ? 12.5 : 10.8;
    const fontToUse = isH1 || isH2 ? boldFont : bodyFont;
    const lineHeight = isH1 ? 21 : isH2 ? 18 : 16;
    const textColor = isH1 || isH2 ? rgb(0.06, 0.09, 0.16) : rgb(0.15, 0.2, 0.28);

    const words = cleanText.split(/\s+/);
    let lineBuf = '';
    for (const word of words) {
      const candidate = lineBuf ? `${lineBuf} ${word}` : word;
      if (fontToUse.widthOfTextAtSize(candidate, fontSize) > contentWidth && lineBuf) {
        ensureRoom(lineHeight);
        page.drawText(lineBuf, {
          x: margin,
          y,
          size: fontSize,
          font: fontToUse,
          color: textColor,
        });
        y -= lineHeight;
        lineBuf = word;
      } else {
        lineBuf = candidate;
      }
    }
    if (lineBuf) {
      ensureRoom(lineHeight);
      page.drawText(lineBuf, {
        x: margin,
        y,
        size: fontSize,
        font: fontToUse,
        color: textColor,
      });
      y -= lineHeight + (isH1 || isH2 ? 4 : 1);
    }
  }

  // Page numbers footer
  const pages = pdfDoc.getPages();
  pages.forEach((p, idx) => {
    const footer = `Page ${idx + 1} of ${pages.length}`;
    const w = bodyFont.widthOfTextAtSize(footer, 8.5);
    p.drawText(footer, {
      x: pageWidth - margin - w,
      y: 26,
      size: 8.5,
      font: bodyFont,
      color: rgb(0.45, 0.52, 0.6),
    });
  });

  return pdfDoc.save();
}

function parsePageSelection(rangeText: string, totalPages: number): Set<number> {
  const result = new Set<number>();
  const parts = rangeText
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    const dashMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (dashMatch) {
      const start = Math.max(1, Math.min(totalPages, Number(dashMatch[1])));
      const end = Math.max(1, Math.min(totalPages, Number(dashMatch[2])));
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      for (let i = lo; i <= hi; i++) result.add(i);
    } else if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n >= 1 && n <= totalPages) result.add(n);
    }
  }
  return result;
}

export function AiPdfStudioWorkspace({ onOpenAuth }: AiPdfStudioWorkspaceProps) {
  const { firebaseUser, userProfile, isVerified, getIdToken } = useAuth();
  const [activeTab, setActiveTab] = useState<PdfTabId>('ai_reader');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Live PDF preview URL + downloadable blob bytes
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [outputPdfBytes, setOutputPdfBytes] = useState<Uint8Array | null>(null);
  const [outputFileName, setOutputFileName] = useState('m2m_document.pdf');
  const previewUrlRef = useRef<string | null>(null);

  const setOutputPdf = (bytes: Uint8Array, fileName: string) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    previewUrlRef.current = url;
    setPreviewPdfUrl(url);
    setOutputPdfBytes(bytes);
    setOutputFileName(fileName);
  };

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  // Tab 1: AI PDF Reader & Chat state
  const [readerPdf, setReaderPdf] = useState<LoadedPdfDoc | null>(null);
  const [readerPreviewUrl, setReaderPreviewUrl] = useState<string | null>(null);
  const readerPreviewRef = useRef<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiHistory, setAiHistory] = useState<PdfChatTurn[]>([]);
  const [aiStreaming, setAiStreaming] = useState('');
  const [isAiBusy, setIsAiBusy] = useState(false);

  useEffect(() => {
    return () => {
      if (readerPreviewRef.current) URL.revokeObjectURL(readerPreviewRef.current);
    };
  }, []);

  // Tab 2: Create PDF state
  const [createTitle, setCreateTitle] = useState('Project Proposal & Executive Summary');
  const [createAuthor, setCreateAuthor] = useState('M2M AI Studio');
  const [createTheme, setCreateTheme] = useState<'Executive' | 'Minimal' | 'Academic'>('Executive');
  const [createBody, setCreateBody] = useState(
    '# Executive Overview\n\nWrite or paste your report, resume, contract, notes, or invoice content here. You can also click "Draft with Gemini AI" to generate structured document text automatically.\n\n## Key Deliverables\n- Fast mobile and desktop PDF export\n- Clean pagination, headers, and automatic page numbering\n- Full Unicode support for Hindi, English, and global scripts'
  );
  const [aiDraftTopic, setAiDraftTopic] = useState('');

  // Tab 3: Merge PDFs state
  const [mergeList, setMergeList] = useState<LoadedPdfDoc[]>([]);

  // Tab 4: Split & Rotate state
  const [splitPdf, setSplitPdf] = useState<LoadedPdfDoc | null>(null);
  const [pageEdits, setPageEdits] = useState<PageEditState[]>([]);
  const [pageRangeInput, setPageRangeInput] = useState('');

  // Tab 5: Images to PDF state
  const [imagesList, setImagesList] = useState<ImageEntry[]>([]);
  const [imgPageSize, setImgPageSize] = useState<'A4' | 'Letter' | 'Fit'>('A4');

  // Tab 6: Watermark & Sign state
  const [watermarkPdf, setWatermarkPdf] = useState<LoadedPdfDoc | null>(null);
  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL');
  const [watermarkOpacity, setWatermarkOpacity] = useState(22);
  const [addPageNumbers, setAddPageNumbers] = useState(true);
  const [signatureName, setSignatureName] = useState('');

  const loadPdfFile = async (file: File): Promise<LoadedPdfDoc> => {
    const buf = new Uint8Array(await file.arrayBuffer());
    const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
    return {
      id: `pdf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: file.name || 'document.pdf',
      sizeBytes: file.size,
      pageCount: doc.getPageCount(),
      bytes: buf,
      base64: buf.length <= 8_800_000 ? uint8ToBase64(buf) : '',
    };
  };

  const triggerDownloadBytes = (bytes: Uint8Array, fileName: string) => {
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const runGeminiPdfStream = async (promptText: string, includeReaderPdf: boolean): Promise<string | null> => {
    if (!firebaseUser || !userProfile || !isVerified) {
      onOpenAuth('login');
      return null;
    }
    if (userProfile.requestsToday >= userProfile.dailyLimit) {
      setStatusError(`Daily request limit (${userProfile.dailyLimit}) reached on ${userProfile.plan}.`);
      return null;
    }

    const attachments: Array<{
      name: string;
      kind: 'file';
      mimeType: string;
      dataBase64?: string;
    }> = [];

    if (includeReaderPdf && readerPdf) {
      if (!readerPdf.base64) {
        setStatusError(
          'This PDF exceeds the 8.8MB AI inline size limit. Use Split & Rotate to extract the key pages first.'
        );
        return null;
      }
      attachments.push({
        name: readerPdf.name,
        kind: 'file',
        mimeType: 'application/pdf',
        dataBase64: readerPdf.base64,
      });
    }

    setStatusError(null);
    setIsAiBusy(true);
    setAiStreaming('');

    try {
      const token = await getIdToken();
      const response = await fetch('/api/ai/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          toolId: 'pdf',
          prompt: promptText,
          history: aiHistory.slice(-6).map((t) => ({ role: t.role, content: t.content })),
          options: { mode: activeTab },
          researchMode: 'standard',
          plugins: [],
          attachments,
        }),
      });

      if (!response.ok) {
        const err = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Request failed (${response.status})`);
      }
      if (!response.body) throw new Error('Streaming unavailable.');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith('data:')) continue;
          const parsed = JSON.parse(line.slice(5).trim()) as {
            type: 'chunk' | 'done' | 'error';
            text?: string;
            error?: string;
          };
          if (parsed.type === 'chunk' && parsed.text) {
            accumulated += parsed.text;
            setAiStreaming(accumulated);
          } else if (parsed.type === 'done' && parsed.text) {
            accumulated = parsed.text;
          } else if (parsed.type === 'error') {
            throw new Error(parsed.error || 'AI PDF request failed.');
          }
        }
      }

      if (accumulated && userProfile) {
        void recordUserUsageIncrement(userProfile).catch(() => {});
        void createUsageLog({
          userId: firebaseUser.uid,
          toolId: 'pdf',
          model: 'gemini-4-hydrogen',
          status: 'success',
          promptChars: promptText.length,
          responseChars: accumulated.length,
        }).catch(() => {});
      }

      return accumulated;
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to analyze PDF with AI.');
      return null;
    } finally {
      setIsAiBusy(false);
      setAiStreaming('');
    }
  };

  const handleReaderPdfUpload = async (file: File | undefined) => {
    if (!file) return;
    setStatusError(null);
    setBusyAction('Loading PDF...');
    try {
      const loaded = await loadPdfFile(file);
      setReaderPdf(loaded);
      if (readerPreviewRef.current) URL.revokeObjectURL(readerPreviewRef.current);
      const url = URL.createObjectURL(file);
      readerPreviewRef.current = url;
      setReaderPreviewUrl(url);
      setStatusNotice(`Loaded "${loaded.name}" (${loaded.pageCount} pages, ${formatBytes(loaded.sizeBytes)}).`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not read this PDF file.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendReaderChat = async (overridePrompt?: string) => {
    const q = (overridePrompt ?? aiPrompt).trim();
    if (!q || isAiBusy) return;
    if (!readerPdf) {
      setStatusError('Please upload a PDF document first so AI can read it.');
      return;
    }
    setAiPrompt('');
    const userTurn: PdfChatTurn = { id: `u_${Date.now()}`, role: 'user', content: q };
    setAiHistory((prev) => [...prev, userTurn]);

    const answer = await runGeminiPdfStream(q, true);
    if (answer) {
      setAiHistory((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: 'assistant', content: answer },
      ]);
    }
  };

  const handleExportTextAsPdf = async (title: string, content: string) => {
    setBusyAction('Exporting PDF...');
    setStatusError(null);
    try {
      const bytes = await buildStyledPdfFromText({
        title,
        author: userProfile?.displayName || 'M2M AI PDF Studio',
        body: content,
        theme: 'Executive',
      });
      const safeName = `${title.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 40) || 'm2m_export'}.pdf`;
      setOutputPdf(bytes, safeName);
      triggerDownloadBytes(bytes, safeName);
      setStatusNotice(`Downloaded "${safeName}" cleanly.`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleBuildCreatePdf = async (downloadImmediately: boolean) => {
    setBusyAction('Generating PDF...');
    setStatusError(null);
    try {
      const bytes = await buildStyledPdfFromText({
        title: createTitle,
        author: createAuthor,
        body: createBody,
        theme: createTheme,
      });
      const fileName = `${createTitle.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 48) || 'document'}.pdf`;
      setOutputPdf(bytes, fileName);
      if (downloadImmediately) triggerDownloadBytes(bytes, fileName);
      setStatusNotice(
        downloadImmediately ? `Created & downloaded "${fileName}".` : `Preview ready for "${fileName}".`
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to build PDF.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAiDraftCreateBody = async () => {
    const topic = aiDraftTopic.trim() || createTitle.trim();
    if (!topic) {
      setStatusError('Enter a topic or document title for AI drafting.');
      return;
    }
    const drafted = await runGeminiPdfStream(
      `Draft a clean, structured document in Markdown (with # headings, bullet points, and clear paragraphs) ready for PDF export on the topic: "${topic}". Do not include conversational filler before or after the document.`,
      false
    );
    if (drafted) {
      setCreateBody(drafted);
      setStatusNotice('AI document draft inserted. Click Build & Preview PDF or Download.');
    }
  };

  const handleAddMergeFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusyAction('Reading PDF files...');
    setStatusError(null);
    try {
      const added: LoadedPdfDoc[] = [];
      for (const f of Array.from(files)) {
        if (!f.name.toLowerCase().endsWith('.pdf') && f.type !== 'application/pdf') continue;
        added.push(await loadPdfFile(f));
      }
      if (added.length === 0) {
        setStatusError('Please select valid .pdf files.');
      } else {
        setMergeList((prev) => [...prev, ...added]);
        setStatusNotice(`Added ${added.length} PDF file(s) to merge queue.`);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to load PDF files.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleMergeAll = async (downloadImmediately: boolean) => {
    if (mergeList.length < 2) {
      setStatusError('Add at least 2 PDF files to merge.');
      return;
    }
    setBusyAction('Merging PDFs...');
    setStatusError(null);
    try {
      const merged = await PDFDocument.create();
      for (const item of mergeList) {
        const src = await PDFDocument.load(item.bytes, { ignoreEncryption: true });
        const copied = await merged.copyPages(src, src.getPageIndices());
        copied.forEach((p) => merged.addPage(p));
      }
      const bytes = await merged.save();
      const fileName = `merged_${mergeList.length}_docs.pdf`;
      setOutputPdf(bytes, fileName);
      if (downloadImmediately) triggerDownloadBytes(bytes, fileName);
      setStatusNotice(`Merged ${mergeList.length} PDFs (${merged.getPageCount()} pages total).`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to merge selected PDFs.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLoadSplitPdf = async (file: File | undefined) => {
    if (!file) return;
    setBusyAction('Inspecting pages...');
    setStatusError(null);
    try {
      const loaded = await loadPdfFile(file);
      setSplitPdf(loaded);
      setPageEdits(
        Array.from({ length: loaded.pageCount }, (_, i) => ({
          pageNumber: i + 1,
          included: true,
          rotationDeg: 0,
        }))
      );
      setPageRangeInput(`1-${loaded.pageCount}`);
      setStatusNotice(`Loaded "${loaded.name}" (${loaded.pageCount} pages).`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not inspect this PDF.');
    } finally {
      setBusyAction(null);
    }
  };

  const applyRangeSelection = () => {
    if (!splitPdf) return;
    const picked = parsePageSelection(pageRangeInput, splitPdf.pageCount);
    if (picked.size === 0) {
      setStatusError(`Enter valid page numbers between 1 and ${splitPdf.pageCount} (e.g. 1-3, 5).`);
      return;
    }
    setStatusError(null);
    setPageEdits((prev) => prev.map((p) => ({ ...p, included: picked.has(p.pageNumber) })));
  };

  const handleBuildSplitPdf = async (downloadImmediately: boolean) => {
    if (!splitPdf) return;
    const kept = pageEdits.filter((p) => p.included);
    if (kept.length === 0) {
      setStatusError('Select at least 1 page to extract.');
      return;
    }
    setBusyAction('Extracting & rotating pages...');
    setStatusError(null);
    try {
      const src = await PDFDocument.load(splitPdf.bytes, { ignoreEncryption: true });
      const out = await PDFDocument.create();
      const copied = await out.copyPages(
        src,
        kept.map((p) => p.pageNumber - 1)
      );
      copied.forEach((page, i) => {
        const rot = kept[i].rotationDeg;
        if (rot !== 0) {
          const existing = page.getRotation().angle;
          page.setRotation(degrees((existing + rot) % 360));
        }
        out.addPage(page);
      });
      const bytes = await out.save();
      const base = splitPdf.name.replace(/\.pdf$/i, '');
      const fileName = `${base}_edited_${kept.length}p.pdf`;
      setOutputPdf(bytes, fileName);
      if (downloadImmediately) triggerDownloadBytes(bytes, fileName);
      setStatusNotice(`Built edited PDF with ${kept.length} page(s).`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to extract pages.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSplitAllIndividual = async () => {
    if (!splitPdf) return;
    const kept = pageEdits.filter((p) => p.included).slice(0, 12);
    if (kept.length === 0) {
      setStatusError('Select at least 1 page to split.');
      return;
    }
    setBusyAction(`Splitting ${kept.length} individual PDFs...`);
    setStatusError(null);
    try {
      const src = await PDFDocument.load(splitPdf.bytes, { ignoreEncryption: true });
      const base = splitPdf.name.replace(/\.pdf$/i, '');
      for (const item of kept) {
        const single = await PDFDocument.create();
        const [p] = await single.copyPages(src, [item.pageNumber - 1]);
        if (item.rotationDeg !== 0) {
          p.setRotation(degrees((p.getRotation().angle + item.rotationDeg) % 360));
        }
        single.addPage(p);
        const bytes = await single.save();
        triggerDownloadBytes(bytes, `${base}_page_${item.pageNumber}.pdf`);
      }
      setStatusNotice(`Downloaded ${kept.length} single-page PDF file(s).`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Split failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusyAction('Converting images...');
    setStatusError(null);
    try {
      const added: ImageEntry[] = [];
      for (const f of Array.from(files)) {
        if (!f.type.startsWith('image/')) continue;
        const previewUrl = URL.createObjectURL(f);
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error(`Unable to read image ${f.name}`));
          img.src = previewUrl;
        });

        let pngOrJpgBytes: Uint8Array;
        let kind: 'png' | 'jpg';
        if (f.type === 'image/jpeg' || f.type === 'image/jpg') {
          pngOrJpgBytes = new Uint8Array(await f.arrayBuffer());
          kind = 'jpg';
        } else if (f.type === 'image/png') {
          pngOrJpgBytes = new Uint8Array(await f.arrayBuffer());
          kind = 'png';
        } else {
          // Convert WebP / GIF / BMP cleanly to PNG via Canvas
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || 1200;
          canvas.height = img.naturalHeight || 900;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0);
          const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
          if (!blob) throw new Error('Image conversion failed.');
          pngOrJpgBytes = new Uint8Array(await blob.arrayBuffer());
          kind = 'png';
        }

        added.push({
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: f.name,
          previewUrl,
          width: img.naturalWidth || 1000,
          height: img.naturalHeight || 800,
          pngOrJpgBytes,
          kind,
        });
      }
      if (added.length > 0) {
        setImagesList((prev) => [...prev, ...added]);
        setStatusNotice(`Added ${added.length} image(s).`);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to add images.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleBuildImagesPdf = async (downloadImmediately: boolean) => {
    if (imagesList.length === 0) {
      setStatusError('Upload at least 1 image first.');
      return;
    }
    setBusyAction('Building Image PDF...');
    setStatusError(null);
    try {
      const pdfDoc = await PDFDocument.create();
      for (const item of imagesList) {
        const embedded =
          item.kind === 'jpg'
            ? await pdfDoc.embedJpg(item.pngOrJpgBytes)
            : await pdfDoc.embedPng(item.pngOrJpgBytes);

        if (imgPageSize === 'Fit') {
          const page = pdfDoc.addPage([embedded.width, embedded.height]);
          page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
        } else {
          const [pw, ph] = imgPageSize === 'A4' ? [595.28, 841.89] : [612, 792];
          const margin = 28;
          const maxW = pw - margin * 2;
          const maxH = ph - margin * 2;
          const scale = Math.min(maxW / embedded.width, maxH / embedded.height);
          const drawW = embedded.width * scale;
          const drawH = embedded.height * scale;
          const page = pdfDoc.addPage([pw, ph]);
          page.drawImage(embedded, {
            x: (pw - drawW) / 2,
            y: (ph - drawH) / 2,
            width: drawW,
            height: drawH,
          });
        }
      }
      const bytes = await pdfDoc.save();
      const fileName = `images_bundle_${imagesList.length}.pdf`;
      setOutputPdf(bytes, fileName);
      if (downloadImmediately) triggerDownloadBytes(bytes, fileName);
      setStatusNotice(`Created PDF from ${imagesList.length} image(s).`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to convert images to PDF.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLoadWatermarkPdf = async (file: File | undefined) => {
    if (!file) return;
    setBusyAction('Loading PDF...');
    setStatusError(null);
    try {
      const loaded = await loadPdfFile(file);
      setWatermarkPdf(loaded);
      setStatusNotice(`Loaded "${loaded.name}" (${loaded.pageCount} pages).`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not read PDF.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleApplyWatermarkAndSign = async (downloadImmediately: boolean) => {
    if (!watermarkPdf) {
      setStatusError('Upload a PDF document first.');
      return;
    }
    setBusyAction('Applying watermark & stamp...');
    setStatusError(null);
    try {
      const pdfDoc = await PDFDocument.load(watermarkPdf.bytes, { ignoreEncryption: true });
      const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const pages = pdfDoc.getPages();
      const safeWm = normalizeWinAnsi(watermarkText.trim()).replace(/[^\x20-\x7E]/g, '');
      const safeSig = normalizeWinAnsi(signatureName.trim()).replace(/[^\x20-\x7E]/g, '');
      const opacity = Math.max(0.05, Math.min(0.85, watermarkOpacity / 100));

      pages.forEach((page, idx) => {
        const { width, height } = page.getSize();
        if (safeWm) {
          const fontSize = Math.max(24, Math.min(64, Math.round(width / 10)));
          const tw = boldFont.widthOfTextAtSize(safeWm, fontSize);
          page.drawText(safeWm, {
            x: Math.max(24, (width - tw * 0.72) / 2),
            y: height / 2 - fontSize / 3,
            size: fontSize,
            font: boldFont,
            color: rgb(0.55, 0.58, 0.65),
            opacity,
            rotate: degrees(35),
          });
        }
        if (addPageNumbers) {
          const numText = `Page ${idx + 1} of ${pages.length}`;
          const nw = regularFont.widthOfTextAtSize(numText, 9);
          page.drawText(numText, {
            x: width - 36 - nw,
            y: 22,
            size: 9,
            font: regularFont,
            color: rgb(0.35, 0.4, 0.48),
          });
        }
        if (safeSig && idx === pages.length - 1) {
          const boxW = Math.max(180, boldFont.widthOfTextAtSize(safeSig, 12) + 32);
          page.drawRectangle({
            x: width - boxW - 36,
            y: 44,
            width: boxW,
            height: 44,
            borderColor: rgb(0.11, 0.31, 0.85),
            borderWidth: 1,
            color: rgb(0.96, 0.98, 1),
          });
          page.drawText('SIGNED / APPROVED', {
            x: width - boxW - 26,
            y: 74,
            size: 7.5,
            font: boldFont,
            color: rgb(0.11, 0.31, 0.85),
          });
          page.drawText(safeSig, {
            x: width - boxW - 26,
            y: 54,
            size: 11.5,
            font: boldFont,
            color: rgb(0.06, 0.09, 0.16),
          });
        }
      });

      const bytes = await pdfDoc.save();
      const base = watermarkPdf.name.replace(/\.pdf$/i, '');
      const fileName = `${base}_stamped.pdf`;
      setOutputPdf(bytes, fileName);
      if (downloadImmediately) triggerDownloadBytes(bytes, fileName);
      setStatusNotice(`Applied watermark/signature to "${fileName}".`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to stamp PDF.');
    } finally {
      setBusyAction(null);
    }
  };

  const selectedSplitCount = useMemo(
    () => pageEdits.filter((p) => p.included).length,
    [pageEdits]
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden">
      {/* Top Studio Bar */}
      <div className="px-3 sm:px-5 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
          {PDF_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setStatusError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap min-h-[38px] ${
                  isActive
                    ? 'bg-blue-700 text-white shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {outputPdfBytes && (
          <button
            type="button"
            onClick={() => triggerDownloadBytes(outputPdfBytes, outputFileName)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap min-h-[38px]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Latest PDF</span>
          </button>
        )}
      </div>

      {/* Feedback Banner */}
      {(statusError || statusNotice || busyAction) && (
        <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 text-xs shrink-0">
          {statusError ? (
            <div className="flex items-center gap-2 text-red-700 dark:text-red-300 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{statusError}</span>
            </div>
          ) : busyAction ? (
            <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300 font-medium">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>{busyAction}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-medium">
              <Check className="w-4 h-4 shrink-0" />
              <span>{statusNotice}</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setStatusError(null);
              setStatusNotice(null);
            }}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 text-xs"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Responsive Workspace Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5">
        {/* 1. AI PDF READER & CHAT */}
        {activeTab === 'ai_reader' && (
          <div className="h-full min-h-[540px] grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: PDF Dropzone + Preview */}
            <div className="lg:col-span-6 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden min-h-[340px]">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {readerPdf ? readerPdf.name : 'Document Preview'}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {readerPdf
                      ? `${readerPdf.pageCount} pages · ${formatBytes(readerPdf.sizeBytes)}`
                      : 'Upload any PDF to inspect, summarize, or extract data'}
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{readerPdf ? 'Change PDF' : 'Upload PDF'}</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    onChange={(e) => {
                      void handleReaderPdfUpload(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {readerPreviewUrl ? (
                <iframe
                  title="PDF Reader Preview"
                  src={readerPreviewUrl}
                  className="flex-1 w-full min-h-[360px] bg-slate-100 dark:bg-slate-950 border-0"
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                  <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 flex items-center justify-center mb-3">
                    <FileText className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Upload a PDF to Read with Gemini AI
                  </p>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                    Ask questions, extract tables, build exam summaries, translate pages, or export AI insights back into a clean downloadable PDF.
                  </p>
                  <label className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>Select PDF File (up to 9MB for AI)</span>
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      className="sr-only"
                      onChange={(e) => {
                        void handleReaderPdfUpload(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Right: Gemini PDF Intelligence Panel */}
            <div className="lg:col-span-6 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden min-h-[420px]">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    AI Document Intelligence
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Powered by Gemini · Exports directly to PDF
                  </p>
                </div>
                {!firebaseUser || !isVerified ? (
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-700 text-white text-xs font-semibold"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Sign In for AI</span>
                  </button>
                ) : null}
              </div>

              {/* Quick Actions */}
              <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap gap-1.5 bg-slate-50/70 dark:bg-slate-950/50">
                {QUICK_AI_PROMPTS.map((qp, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={isAiBusy || !readerPdf}
                    onClick={() => void handleSendReaderChat(qp)}
                    className="text-left px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-[11px] font-medium text-slate-700 dark:text-slate-200 disabled:opacity-45"
                  >
                    {idx === 0
                      ? 'Summarize PDF'
                      : idx === 1
                        ? 'Extract Tables'
                        : idx === 2
                          ? 'Review Risks'
                          : 'Translate Hindi & English'}
                  </button>
                ))}
              </div>

              {/* Conversation Transcript */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {aiHistory.length === 0 && !aiStreaming ? (
                  <div className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                    {readerPdf
                      ? 'Choose a quick action above or ask any question about your uploaded PDF.'
                      : 'Upload a PDF on the left to start chatting with your document.'}
                  </div>
                ) : (
                  <>
                    {aiHistory.map((turn) => (
                      <div
                        key={turn.id}
                        className={`rounded-xl p-3 text-xs sm:text-sm ${
                          turn.role === 'user'
                            ? 'bg-blue-700 text-white ml-6'
                            : 'bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 mr-2'
                        }`}
                      >
                        {turn.role === 'assistant' ? (
                          <div>
                            <MarkdownMessage content={turn.content} />
                            <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-end">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleExportTextAsPdf(
                                    readerPdf ? `${readerPdf.name.replace(/\.pdf$/i, '')} - AI Notes` : 'AI PDF Notes',
                                    turn.content
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50"
                              >
                                <Download className="w-3 h-3" />
                                <span>Export Response as PDF</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="whitespace-pre-wrap">{turn.content}</p>
                        )}
                      </div>
                    ))}
                    {aiStreaming && (
                      <div className="rounded-xl p-3 bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 text-xs sm:text-sm">
                        <MarkdownMessage content={aiStreaming} />
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Prompt Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendReaderChat();
                }}
                className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Ask anything about this PDF..."
                  className="flex-1 px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="submit"
                  disabled={isAiBusy || !aiPrompt.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold min-h-[40px]"
                >
                  {isAiBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>Ask AI</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* 2. CREATE PDF */}
        {activeTab === 'create' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Create &amp; Format PDF Document
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Supports Markdown headings (#, ##), bullet points (-), and multilingual Unicode fonts.
                  </p>
                </div>
                <select
                  value={createTheme}
                  onChange={(e) => setCreateTheme(e.target.value as 'Executive' | 'Minimal' | 'Academic')}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100"
                >
                  <option value="Executive">Executive Blue Style</option>
                  <option value="Minimal">Minimal Slate Style</option>
                  <option value="Academic">Academic Serif Style</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Document Title
                  </label>
                  <input
                    type="text"
                    value={createTitle}
                    onChange={(e) => setCreateTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Author / Organization
                  </label>
                  <input
                    type="text"
                    value={createAuthor}
                    onChange={(e) => setCreateAuthor(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Optional Gemini Writer Bar */}
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={aiDraftTopic}
                  onChange={(e) => setAiDraftTopic(e.target.value)}
                  placeholder="Optional: Ask Gemini AI to write document content (e.g. Rental Agreement or Study Guide)..."
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={isAiBusy}
                  onClick={() => void handleAiDraftCreateBody()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-700 hover:opacity-95 text-white text-xs font-semibold whitespace-nowrap"
                >
                  {isAiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>Draft with Gemini AI</span>
                </button>
              </div>

              <textarea
                rows={12}
                value={createBody}
                onChange={(e) => setCreateBody(e.target.value)}
                className="w-full p-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100 leading-relaxed"
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleBuildCreatePdf(false)}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  Build &amp; Preview PDF
                </button>
                <button
                  type="button"
                  onClick={() => void handleBuildCreatePdf(true)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  <span>Generate &amp; Download PDF</span>
                </button>
              </div>
            </div>

            <PdfOutputPreviewPane
              previewPdfUrl={previewPdfUrl}
              outputFileName={outputFileName}
              onDownload={() => outputPdfBytes && triggerDownloadBytes(outputPdfBytes, outputFileName)}
            />
          </div>
        )}

        {/* 3. MERGE PDFs */}
        {activeTab === 'merge' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Merge Multiple PDFs
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Combine PDF files cleanly in your preferred order right inside the browser.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Add PDF Files</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      void handleAddMergeFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {mergeList.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                  Select 2 or more PDF documents using &ldquo;Add PDF Files&rdquo; to combine them.
                </div>
              ) : (
                <div className="space-y-2">
                  {mergeList.map((doc, idx) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                    >
                      <div className="min-w-0 flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-md bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-xs font-mono font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {doc.name}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {doc.pageCount} pages · {formatBytes(doc.sizeBytes)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setMergeList((prev) => {
                              const next = [...prev];
                              [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                              return next;
                            })
                          }
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-35"
                          aria-label="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === mergeList.length - 1}
                          onClick={() =>
                            setMergeList((prev) => {
                              const next = [...prev];
                              [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                              return next;
                            })
                          }
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-35"
                          aria-label="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setMergeList((prev) => prev.filter((x) => x.id !== doc.id))}
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          aria-label="Remove PDF"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={mergeList.length < 2}
                  onClick={() => void handleMergeAll(false)}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-45 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  Preview Merged PDF
                </button>
                <button
                  type="button"
                  disabled={mergeList.length < 2}
                  onClick={() => void handleMergeAll(true)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-45 text-white text-xs font-semibold"
                >
                  <Layers className="w-4 h-4" />
                  <span>Merge &amp; Download PDF</span>
                </button>
              </div>
            </div>

            <PdfOutputPreviewPane
              previewPdfUrl={previewPdfUrl}
              outputFileName={outputFileName}
              onDownload={() => outputPdfBytes && triggerDownloadBytes(outputPdfBytes, outputFileName)}
            />
          </div>
        )}

        {/* 4. SPLIT & ROTATE */}
        {activeTab === 'split_rotate' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Split, Extract, Delete &amp; Rotate Pages
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Keep only the pages you need, rotate sideways scans, or split each page into separate files.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{splitPdf ? 'Change PDF' : 'Upload PDF'}</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    onChange={(e) => {
                      void handleLoadSplitPdf(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {splitPdf ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <input
                      type="text"
                      value={pageRangeInput}
                      onChange={(e) => setPageRangeInput(e.target.value)}
                      placeholder="e.g. 1-3, 5"
                      className="w-40 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={applyRangeSelection}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Apply Range
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPageEdits((prev) => prev.map((p) => ({ ...p, included: true })))
                      }
                      className="px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400"
                    >
                      Select All
                    </button>
                    <span className="ml-auto text-xs font-mono tabular-nums text-slate-500">
                      {selectedSplitCount} / {splitPdf.pageCount} selected
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-[320px] overflow-y-auto pr-1">
                    {pageEdits.map((p) => (
                      <div
                        key={p.pageNumber}
                        className={`p-3 rounded-lg border transition-colors ${
                          p.included
                            ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/30'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950 opacity-55'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <label className="inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={p.included}
                              onChange={(e) =>
                                setPageEdits((prev) =>
                                  prev.map((item) =>
                                    item.pageNumber === p.pageNumber
                                      ? { ...item, included: e.target.checked }
                                      : item
                                  )
                                )
                              }
                            />
                            <span>Page {p.pageNumber}</span>
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setPageEdits((prev) =>
                                prev.map((item) =>
                                  item.pageNumber === p.pageNumber
                                    ? {
                                        ...item,
                                        rotationDeg: ((item.rotationDeg + 90) % 360) as
                                          | 0
                                          | 90
                                          | 180
                                          | 270,
                                      }
                                    : item
                                )
                              )
                            }
                            className="p-1 rounded-md hover:bg-white dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                            title="Rotate 90° clockwise"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="mt-1.5 text-[11px] font-mono text-slate-500">
                          Rotate: {p.rotationDeg}°
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleBuildSplitPdf(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Edited PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSplitAllIndividual()}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
                    >
                      <Scissors className="w-4 h-4" />
                      <span>Split Selected into Single Pages</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                  Upload any PDF file to toggle pages, apply a page range, or rotate pages.
                </div>
              )}
            </div>

            <PdfOutputPreviewPane
              previewPdfUrl={previewPdfUrl}
              outputFileName={outputFileName}
              onDownload={() => outputPdfBytes && triggerDownloadBytes(outputPdfBytes, outputFileName)}
            />
          </div>
        )}

        {/* 5. IMAGES TO PDF */}
        {activeTab === 'images' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Images to PDF Converter
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Combine JPG, PNG, and WebP photos or scanned receipts into a crisp multi-page PDF.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={imgPageSize}
                    onChange={(e) => setImgPageSize(e.target.value as 'A4' | 'Letter' | 'Fit')}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                  >
                    <option value="A4">A4 Page Size</option>
                    <option value="Letter">US Letter Size</option>
                    <option value="Fit">Fit to Image Size</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Add Images</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        void handleAddImages(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              {imagesList.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                  Add photos or document scans (PNG, JPG, WebP) to arrange and export as PDF.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {imagesList.map((img, idx) => (
                    <div
                      key={img.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950"
                    >
                      <img
                        src={img.previewUrl}
                        alt={img.name}
                        className="w-full h-28 object-cover bg-slate-200 dark:bg-slate-900"
                      />
                      <div className="p-2 flex items-center justify-between gap-1">
                        <span className="text-[11px] font-medium truncate">
                          {idx + 1}. {img.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            URL.revokeObjectURL(img.previewUrl);
                            setImagesList((prev) => prev.filter((x) => x.id !== img.id));
                          }}
                          className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded"
                          aria-label="Remove image"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={imagesList.length === 0}
                  onClick={() => void handleBuildImagesPdf(false)}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-45 text-xs font-semibold"
                >
                  Preview Image PDF
                </button>
                <button
                  type="button"
                  disabled={imagesList.length === 0}
                  onClick={() => void handleBuildImagesPdf(true)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-45 text-white text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  <span>Convert &amp; Download PDF</span>
                </button>
              </div>
            </div>

            <PdfOutputPreviewPane
              previewPdfUrl={previewPdfUrl}
              outputFileName={outputFileName}
              onDownload={() => outputPdfBytes && triggerDownloadBytes(outputPdfBytes, outputFileName)}
            />
          </div>
        )}

        {/* 6. WATERMARK & SIGN */}
        {activeTab === 'watermark' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Watermark, Page Numbers &amp; Sign
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Protect drafts with a diagonal watermark, stamp page numbers, or add an approval box.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{watermarkPdf ? 'Change PDF' : 'Upload PDF'}</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    onChange={(e) => {
                      void handleLoadWatermarkPdf(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {watermarkPdf && (
                <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-medium">
                  Active file: <span className="font-bold">{watermarkPdf.name}</span> ({watermarkPdf.pageCount} pages)
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Diagonal Watermark Text
                  </label>
                  <input
                    type="text"
                    value={watermarkText}
                    onChange={(e) => setWatermarkText(e.target.value)}
                    placeholder="e.g. CONFIDENTIAL or DRAFT"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Watermark Opacity ({watermarkOpacity}%)
                  </label>
                  <input
                    type="range"
                    min={8}
                    max={70}
                    value={watermarkOpacity}
                    onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                    className="w-full accent-blue-700 mt-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Typed Approval Signature (Last Page)
                  </label>
                  <input
                    type="text"
                    value={signatureName}
                    onChange={(e) => setSignatureName(e.target.value)}
                    placeholder="Optional name / initials..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addPageNumbers}
                    onChange={(e) => setAddPageNumbers(e.target.checked)}
                  />
                  <span>Stamp Page Numbers (Bottom Right)</span>
                </label>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={!watermarkPdf}
                  onClick={() => void handleApplyWatermarkAndSign(false)}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-45 text-xs font-semibold"
                >
                  Apply &amp; Preview
                </button>
                <button
                  type="button"
                  disabled={!watermarkPdf}
                  onClick={() => void handleApplyWatermarkAndSign(true)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-45 text-white text-xs font-semibold"
                >
                  <Stamp className="w-4 h-4" />
                  <span>Stamp &amp; Download PDF</span>
                </button>
              </div>
            </div>

            <PdfOutputPreviewPane
              previewPdfUrl={previewPdfUrl}
              outputFileName={outputFileName}
              onDownload={() => outputPdfBytes && triggerDownloadBytes(outputPdfBytes, outputFileName)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function PdfOutputPreviewPane({
  previewPdfUrl,
  outputFileName,
  onDownload,
}: {
  previewPdfUrl: string | null;
  outputFileName: string;
  onDownload: () => void;
}) {
  return (
    <div className="lg:col-span-5 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden min-h-[420px]">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
            Live PDF Output
          </h3>
          <p className="text-[11px] text-slate-500 font-mono truncate">
            {previewPdfUrl ? outputFileName : 'No PDF generated yet'}
          </p>
        </div>
        {previewPdfUrl && (
          <button
            type="button"
            onClick={onDownload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save .PDF</span>
          </button>
        )}
      </div>
      {previewPdfUrl ? (
        <iframe
          title="Generated PDF Output"
          src={previewPdfUrl}
          className="flex-1 w-full min-h-[380px] border-0 bg-slate-100 dark:bg-slate-950"
        />
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-xs text-slate-500 dark:text-slate-400">
          <FileText className="w-8 h-8 mb-2 opacity-50" />
          <p>Build, merge, split, or stamp a PDF on the left to inspect its live preview here.</p>
        </div>
      )}
    </div>
  );
}
