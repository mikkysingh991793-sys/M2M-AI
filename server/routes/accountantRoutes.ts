import express from 'express';
import { requireAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import {
  askAiCfo,
  explainAuditFindings,
  extractAccountingDocument,
  generateBoardNarrative,
  getAccountantCapabilities,
  parseBankStatementWithAi,
} from '../services/accountantService.ts';
import type { SupportedCurrency } from '../../shared/accountingCatalog.ts';

const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;
const ALLOWED_MIME_PREFIXES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'application/pdf',
  'text/csv',
  'text/plain',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

function getErrStatus(err: unknown): number {
  if (err && typeof err === 'object' && 'statusCode' in err) {
    const code = Number((err as { statusCode?: number }).statusCode);
    if (Number.isInteger(code) && code >= 400 && code < 600) return code;
  }
  return 500;
}

export function createAccountantRouter() {
  const router = express.Router();

  const heavyLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 25,
    prefix: 'accountant_ai',
  });

  // Non-secret health/capability endpoint
  router.get('/health', (_req, res) => {
    res.json(getAccountantCapabilities());
  });

  // All AI routes require authentication
  router.use(requireAuth);

  router.post('/scan-document', heavyLimiter, async (req, res) => {
    try {
      const {
        fileName,
        mimeType,
        base64Data,
        companyName,
        companyGstin,
        companyStateCode,
        currency,
        existingLedgers,
        existingInvoiceNumbers,
      } = req.body || {};

      if (typeof base64Data !== 'string' || !base64Data.trim()) {
        res.status(400).json({ error: 'Missing document base64 payload.' });
        return;
      }

      const estimatedBytes = Math.floor((base64Data.length * 3) / 4);
      if (estimatedBytes > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: 'Document exceeds the 16 MB upload limit.' });
        return;
      }

      const safeMime = String(mimeType || 'application/octet-stream').toLowerCase();
      const allowed = ALLOWED_MIME_PREFIXES.some((p) => safeMime.startsWith(p));
      if (!allowed) {
        res.status(400).json({
          error: `Unsupported file type "${safeMime}". Upload PDF, JPG, PNG, WEBP, CSV, or TXT.`,
        });
        return;
      }

      const result = await extractAccountingDocument({
        fileName: String(fileName || 'document').slice(0, 180),
        mimeType: safeMime,
        base64Data: base64Data.replace(/^data:[^;]+;base64,/, ''),
        companyName: String(companyName || 'My Company').slice(0, 180),
        companyGstin: String(companyGstin || '').slice(0, 20),
        companyStateCode: String(companyStateCode || '').slice(0, 4),
        currency: (['INR', 'USD', 'EUR', 'GBP', 'AED'].includes(currency) ? currency : 'INR') as SupportedCurrency,
        existingLedgers: Array.isArray(existingLedgers) ? existingLedgers.slice(0, 80) : [],
        existingInvoiceNumbers: Array.isArray(existingInvoiceNumbers) ? existingInvoiceNumbers.slice(0, 100) : [],
      });

      res.json({ result });
    } catch (err) {
      const status = getErrStatus(err);
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Document extraction failed.',
      });
    }
  });

  router.post('/parse-bank-statement', heavyLimiter, async (req, res) => {
    try {
      const { fileName, mimeType, base64Data } = req.body || {};
      if (typeof base64Data !== 'string' || !base64Data.trim()) {
        res.status(400).json({ error: 'Missing bank statement payload.' });
        return;
      }
      const estimatedBytes = Math.floor((base64Data.length * 3) / 4);
      if (estimatedBytes > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: 'Statement file exceeds 16 MB limit.' });
        return;
      }
      const result = await parseBankStatementWithAi({
        fileName: String(fileName || 'statement').slice(0, 180),
        mimeType: String(mimeType || 'text/csv').toLowerCase(),
        base64Data: base64Data.replace(/^data:[^;]+;base64,/, ''),
      });
      res.json({ result });
    } catch (err) {
      const status = getErrStatus(err);
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Bank statement parsing failed.',
      });
    }
  });

  router.post('/ai-cfo', heavyLimiter, async (req, res) => {
    try {
      const { companyName, currency, fyLabel, framework, question, verifiedSnapshot, isSampleData } =
        req.body || {};
      if (typeof question !== 'string' || !question.trim()) {
        res.status(400).json({ error: 'Please enter a CFO question.' });
        return;
      }
      const result = await askAiCfo({
        companyName: String(companyName || 'My Company').slice(0, 180),
        currency: (['INR', 'USD', 'EUR', 'GBP', 'AED'].includes(currency) ? currency : 'INR') as SupportedCurrency,
        fyLabel: String(fyLabel || 'FY 2025-26').slice(0, 24),
        framework: String(framework || 'IND_AS').slice(0, 32),
        question: question.trim().slice(0, 2000),
        verifiedSnapshot: verifiedSnapshot && typeof verifiedSnapshot === 'object' ? verifiedSnapshot : {},
        isSampleData: Boolean(isSampleData),
      });
      res.json({ result });
    } catch (err) {
      const status = getErrStatus(err);
      res.status(status).json({
        error: err instanceof Error ? err.message : 'AI CFO request failed.',
      });
    }
  });

  router.post('/board-narrative', heavyLimiter, async (req, res) => {
    try {
      const { companyName, currency, fyLabel, framework, verifiedSnapshot } = req.body || {};
      const result = await generateBoardNarrative({
        companyName: String(companyName || 'My Company').slice(0, 180),
        currency: (['INR', 'USD', 'EUR', 'GBP', 'AED'].includes(currency) ? currency : 'INR') as SupportedCurrency,
        fyLabel: String(fyLabel || 'FY 2025-26').slice(0, 24),
        framework: String(framework || 'IND_AS').slice(0, 32),
        verifiedSnapshot: verifiedSnapshot && typeof verifiedSnapshot === 'object' ? verifiedSnapshot : {},
      });
      res.json({ result });
    } catch (err) {
      const status = getErrStatus(err);
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Board narrative generation failed.',
      });
    }
  });

  router.post('/audit-explain', heavyLimiter, async (req, res) => {
    try {
      const { companyName, fyLabel, findings } = req.body || {};
      const result = await explainAuditFindings({
        companyName: String(companyName || 'My Company').slice(0, 180),
        fyLabel: String(fyLabel || 'FY 2025-26').slice(0, 24),
        findings: Array.isArray(findings) ? findings.slice(0, 40) : [],
      });
      res.json({ result });
    } catch (err) {
      const status = getErrStatus(err);
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Audit explanation failed.',
      });
    }
  });

  return router;
}
