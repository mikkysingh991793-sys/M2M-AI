import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export interface EncryptedVaultEnvelope {
  v: 1;
  saltB64: string;
  ivB64: string;
  cipherB64: string;
}

export interface VaultCredentialItem {
  id: string;
  siteTitle: string;
  siteUrl: string;
  username: string;
  password: string;
  passkeyLabel?: string;
  notes?: string;
  updatedAt: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations: 150_000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptVaultPayload(
  plaintext: string,
  passphrase: string
): Promise<string> {
  if (!passphrase || passphrase.length < 6) {
    throw new Error('Master passphrase must be at least 6 characters.');
  }
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    encoded
  );
  const envelope: EncryptedVaultEnvelope = {
    v: 1,
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    cipherB64: bytesToBase64(new Uint8Array(encrypted)),
  };
  return JSON.stringify(envelope);
}

export async function decryptVaultPayload(
  serializedEnvelope: string,
  passphrase: string
): Promise<string> {
  if (!passphrase) {
    throw new Error('Enter your vault master passphrase to decrypt.');
  }
  const parsed = JSON.parse(serializedEnvelope) as EncryptedVaultEnvelope;
  if (!parsed || parsed.v !== 1 || !parsed.saltB64 || !parsed.ivB64 || !parsed.cipherB64) {
    throw new Error('Invalid encrypted vault payload.');
  }
  const salt = base64ToBytes(parsed.saltB64);
  const iv = base64ToBytes(parsed.ivB64);
  const cipher = base64ToBytes(parsed.cipherB64);
  const key = await deriveAesKey(passphrase, salt);
  const decrypted = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    cipher as unknown as BufferSource
  );
  return new TextDecoder().decode(decrypted);
}

export function generateStrongPassword(length = 18): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_+=';
  const randomValues = window.crypto.getRandomValues(new Uint32Array(length));
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[randomValues[i] % chars.length];
  }
  return out;
}

export function exportBookmarksAsNetscapeHtml(
  bookmarks: Array<{ title: string; url: string; folder?: string }>
): string {
  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const rows = bookmarks
    .filter((b) => /^https?:\/\//i.test(b.url))
    .map(
      (b) =>
        `    <DT><A HREF="${escapeHtml(b.url)}" TAGS="${escapeHtml(b.folder || 'General')}">${escapeHtml(
          b.title || b.url
        )}</A>`
    )
    .join('\n');

  return [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<!-- This is an automatically generated file by M2M Browser. -->',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>M2M Browser Bookmarks</TITLE>',
    '<H1>M2M Browser Bookmarks</H1>',
    '<DL><p>',
    rows,
    '</DL><p>',
  ].join('\n');
}

export function parseImportedBookmarksFile(
  rawText: string
): Array<{ title: string; url: string; folder: string }> {
  const trimmed = rawText.trim();
  const results: Array<{ title: string; url: string; folder: string }> = [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as { bookmarks?: unknown[] })?.bookmarks)
          ? (parsed as { bookmarks: unknown[] }).bookmarks
          : [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const u = String((item as { url?: unknown }).url || '').trim();
        if (!/^https?:\/\//i.test(u)) continue;
        const t = String((item as { title?: unknown }).title || u).trim().slice(0, 180);
        const f = String((item as { folder?: unknown }).folder || 'Imported').trim().slice(0, 50);
        results.push({ title: t || u, url: u, folder: f || 'Imported' });
      }
      return results.slice(0, 120);
    } catch {
      // Fall through to HTML parsing
    }
  }

  const linkRegex = /<a\s+[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(rawText)) !== null && results.length < 120) {
    const url = match[1].trim();
    const title = match[2].replace(/<[^>]+>/g, '').trim().slice(0, 180) || url;
    if (/^https?:\/\//i.test(url)) {
      results.push({ title, url, folder: 'Imported' });
    }
  }
  return results;
}

export async function exportBrowserDocumentToPdf(params: {
  title: string;
  url: string;
  bodyText: string;
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const drawWrapped = (text: string, size: number, bold = false, color = rgb(0.1, 0.14, 0.24)) => {
    const font = bold ? fontBold : fontRegular;
    const paragraphs = text.replace(/\r/g, '').split('\n');
    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        y -= size * 0.85;
        continue;
      }
      let line = '';
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        const safeCandidate = candidate.replace(/[^\x20-\x7E]/g, '?');
        if (font.widthOfTextAtSize(safeCandidate, size) > maxWidth && line) {
          if (y < margin + size * 2) {
            page = pdfDoc.addPage([pageWidth, pageHeight]);
            y = pageHeight - margin;
          }
          page.drawText(line.replace(/[^\x20-\x7E]/g, '?'), { x: margin, y, size, font, color });
          y -= size * 1.45;
          line = word;
        } else {
          line = candidate;
        }
      }
      if (line) {
        if (y < margin + size * 2) {
          page = pdfDoc.addPage([pageWidth, pageHeight]);
          y = pageHeight - margin;
        }
        page.drawText(line.replace(/[^\x20-\x7E]/g, '?'), { x: margin, y, size, font, color });
        y -= size * 1.45;
      }
    }
  };

  drawWrapped('M2M Browser — Saved Page Snapshot', 10, true, rgb(0.14, 0.39, 0.92));
  y -= 4;
  drawWrapped(params.title || 'Webpage Snapshot', 16, true, rgb(0.06, 0.09, 0.16));
  if (params.url) {
    drawWrapped(`Source: ${params.url}`, 9.5, false, rgb(0.35, 0.42, 0.55));
  }
  drawWrapped(`Saved: ${new Date().toISOString()}`, 9, false, rgb(0.45, 0.5, 0.6));
  y -= 10;
  drawWrapped(params.bodyText || 'No readable text available for this page.', 10.5, false);

  return pdfDoc.save();
}
