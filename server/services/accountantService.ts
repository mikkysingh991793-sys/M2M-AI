import { GoogleGenAI } from '@google/genai';
import {
  type BankStatementLine,
  type ExtractedDocumentResult,
  type SupportedCurrency,
} from '../../shared/accountingCatalog.ts';
import {
  generateOpenAiStructuredJson,
  getOpenAiStatus,
  isOpenAiConfigured,
  isOpenAiInCooldown,
} from './openaiService.ts';

const TEXT_MODEL = 'gemini-helium';
const FALLBACK_TEXT_MODEL = 'gemini-3.5-flash-lite';

let cachedAi: GoogleGenAI | null = null;
let cachedAiKey = '';

function getGeminiKey(): string {
  const key = process.env.GEMINI_API_KEY || '';
  if (!key || key === 'MY_GEMINI_API_KEY') {
    const err = new Error('GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return key;
}

function getAi(): GoogleGenAI {
  const key = getGeminiKey();
  if (!cachedAi || cachedAiKey !== key) {
    cachedAiKey = key;
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

export function getAccountantCapabilities() {
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
  const openAi = getOpenAiStatus();
  return {
    status: 'ok',
    ocrAvailable: geminiConfigured,
    aiCfoAvailable: geminiConfigured || openAi.configured,
    openaiConfigured: openAi.configured,
    primaryModel: openAi.configured ? `openai:${openAi.model}` : TEXT_MODEL,
    fallbackModel: FALLBACK_TEXT_MODEL,
    supportedDocumentTypes: ['PDF', 'JPG', 'PNG', 'WEBP', 'CSV', 'TXT'],
  };
}

function extractTextFromInteraction(interaction: unknown): string {
  const anyInt = interaction as {
    outputs?: Array<{ type?: string; text?: string }>;
    output_text?: string;
  };
  if (typeof anyInt?.output_text === 'string' && anyInt.output_text.trim()) {
    return anyInt.output_text.trim();
  }
  if (Array.isArray(anyInt?.outputs)) {
    const textParts = anyInt.outputs
      .filter((o) => o && (o.type === 'text' || typeof o.text === 'string'))
      .map((o) => o.text || '')
      .filter(Boolean);
    if (textParts.length > 0) return textParts.join('\n').trim();
  }
  return '';
}

function parseJsonSafe<T>(raw: string): T {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

async function runStructuredJsonInteraction<T>(params: {
  input: string | Array<Record<string, unknown>>;
  systemInstruction: string;
  schema: Record<string, unknown>;
  maxOutputTokens?: number;
}): Promise<T> {
  if (typeof params.input === 'string' && isOpenAiConfigured() && !isOpenAiInCooldown()) {
    try {
      const openAiRes = await generateOpenAiStructuredJson<T>({
        systemInstruction: `${params.systemInstruction}\n\nFollow this JSON schema structure strictly:\n${JSON.stringify(params.schema)}`,
        prompt: params.input,
        maxTokens: params.maxOutputTokens ?? 4096,
      });
      return openAiRes.data;
    } catch {
      // Fall back cleanly to Gemini when OpenAI returns quota/rate/format error
    }
  }

  const ai = getAi();
  const models = [TEXT_MODEL, FALLBACK_TEXT_MODEL];
  let lastError: unknown;

  for (const model of models) {
    try {
      const interaction = await ai.interactions.create({
        model,
        store: false,
        system_instruction: params.systemInstruction,
        input: params.input as never,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: params.schema,
        },
        generation_config: {
          max_output_tokens: params.maxOutputTokens ?? 4096,
        },
      } as never);

      const text = extractTextFromInteraction(interaction);
      if (!text) {
        throw new Error(`Empty response from ${model}`);
      }
      return parseJsonSafe<T>(text);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('AI request failed.');
}

export interface DocumentScanInput {
  fileName: string;
  mimeType: string;
  base64Data: string;
  companyName: string;
  companyGstin: string;
  companyStateCode: string;
  currency: SupportedCurrency;
  existingLedgers: Array<{ code: string; name: string; group: string }>;
  existingInvoiceNumbers: string[];
}

const EXTRACT_DOC_SCHEMA = {
  type: 'object',
  properties: {
    documentType: {
      type: 'string',
      enum: [
        'purchase_bill',
        'sales_invoice',
        'expense_receipt',
        'payment_voucher',
        'receipt_voucher',
        'journal_voucher',
        'fixed_asset_bill',
        'salary_sheet',
        'loan_document',
        'bank_statement',
        'credit_note',
        'debit_note',
      ],
    },
    languageDetected: { type: 'string' },
    invoiceNumber: { type: 'string' },
    invoiceDate: { type: 'string' },
    dueDate: { type: 'string' },
    supplierOrCustomerName: { type: 'string' },
    partyRole: { type: 'string', enum: ['supplier', 'customer', 'employee', 'bank', 'other'] },
    gstin: { type: 'string' },
    pan: { type: 'string' },
    placeOfSupply: { type: 'string' },
    paymentTerms: { type: 'string' },
    poNumber: { type: 'string' },
    grnNumber: { type: 'string' },
    currency: { type: 'string', enum: ['INR', 'USD', 'EUR', 'GBP', 'AED'] },
    lineItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          description: { type: 'string' },
          hsnSac: { type: 'string' },
          quantity: { type: 'number' },
          unitPriceMinor: { type: 'integer' },
          taxableValueMinor: { type: 'integer' },
          gstRate: { type: 'number' },
          cgstMinor: { type: 'integer' },
          sgstMinor: { type: 'integer' },
          igstMinor: { type: 'integer' },
          isCapitalAsset: { type: 'boolean' },
          assetCategory: {
            type: 'string',
            enum: ['machinery', 'computers', 'vehicles', 'furniture', 'building', 'land', 'intangibles'],
          },
        },
        required: [
          'description',
          'hsnSac',
          'quantity',
          'unitPriceMinor',
          'taxableValueMinor',
          'gstRate',
          'cgstMinor',
          'sgstMinor',
          'igstMinor',
          'isCapitalAsset',
        ],
      },
    },
    taxableValueMinor: { type: 'integer' },
    cgstMinor: { type: 'integer' },
    sgstMinor: { type: 'integer' },
    igstMinor: { type: 'integer' },
    roundOffMinor: { type: 'integer' },
    totalMinor: { type: 'integer' },
    isInterState: { type: 'boolean' },
    isCapitalAssetDetected: { type: 'boolean' },
    handwrittenDetected: { type: 'boolean' },
    gstTreatment: {
      type: 'string',
      enum: [
        'none',
        'intra_state_gst',
        'inter_state_igst',
        'exempt',
        'zero_rated_export',
        'reverse_charge',
        'input_credit_ineligible',
      ],
    },
    suggestedVoucherType: {
      type: 'string',
      enum: [
        'purchase',
        'sales',
        'cash',
        'bank',
        'payment',
        'receipt',
        'contra',
        'journal',
        'debit_note',
        'credit_note',
        'fixed_asset',
        'salary',
        'loan',
      ],
    },
    suggestedLines: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ledgerHint: { type: 'string' },
          side: { type: 'string', enum: ['debit', 'credit'] },
          amountMinor: { type: 'integer' },
          gstRate: { type: 'number' },
          hsnSac: { type: 'string' },
          description: { type: 'string' },
        },
        required: ['ledgerHint', 'side', 'amountMinor'],
      },
    },
    narration: { type: 'string' },
    confidence: { type: 'integer' },
    missingFields: { type: 'array', items: { type: 'string' } },
    warnings: { type: 'array', items: { type: 'string' } },
    ruleApplied: { type: 'string' },
  },
  required: [
    'documentType',
    'languageDetected',
    'invoiceNumber',
    'invoiceDate',
    'supplierOrCustomerName',
    'partyRole',
    'gstin',
    'pan',
    'currency',
    'lineItems',
    'taxableValueMinor',
    'cgstMinor',
    'sgstMinor',
    'igstMinor',
    'totalMinor',
    'isInterState',
    'isCapitalAssetDetected',
    'handwrittenDetected',
    'gstTreatment',
    'suggestedVoucherType',
    'suggestedLines',
    'narration',
    'confidence',
    'missingFields',
    'warnings',
    'ruleApplied',
  ],
};

export async function extractAccountingDocument(
  input: DocumentScanInput
): Promise<ExtractedDocumentResult> {
  const ledgerList = input.existingLedgers
    .slice(0, 50)
    .map((l) => `${l.code}: ${l.name} (${l.group})`)
    .join('\n');

  const promptText = `Extract all accounting, GST, and line-item information from the attached financial document ("${input.fileName}").
Company context:
- Our Company: ${input.companyName}
- Our GSTIN: ${input.companyGstin || 'Not set'} (State Code: ${input.companyStateCode || 'Unknown'})
- Default Currency: ${input.currency}
- Existing invoice numbers (check for duplicate!): ${input.existingInvoiceNumbers.slice(0, 40).join(', ') || 'None'}

Available Chart of Accounts ledgers (pick exact names in suggestedLines.ledgerHint):
${ledgerList}

Strict accounting rules:
1. Return ALL monetary values in INTEGER MINOR UNITS (paise for INR, cents for USD/EUR/GBP, fils for AED; multiply visible decimal rupee/dollar figure by 100 and round to nearest integer).
2. Read Hindi and English invoices, international formats, and handwritten vouchers carefully. If a field is unclear or missing, leave it "" and list it inside missingFields.
3. If the invoice matches an existing invoice number, add a warning starting with "DUPLICATE WARNING:".
4. Detect capital assets (machinery, CNC, computers, laptops, vehicles, furniture, building) and set isCapitalAssetDetected = true and suggestedVoucherType = "fixed_asset".
5. Ensure suggestedLines are BALANCED double-entry lines (sum of debit amountMinor === sum of credit amountMinor === totalMinor). Never fabricate figures not supported by the document; if tax is unreadable, put 0 and flag it in warnings.
6. Use YYYY-MM-DD for invoiceDate and dueDate.`;

  const contentBlocks: Array<Record<string, unknown>> = [];
  if (input.mimeType.startsWith('image/')) {
    contentBlocks.push({
      type: 'image',
      data: input.base64Data,
      mime_type: input.mimeType,
    });
    contentBlocks.push({ type: 'text', text: promptText });
  } else if (input.mimeType === 'application/pdf') {
    contentBlocks.push({
      type: 'document',
      data: input.base64Data,
      mime_type: 'application/pdf',
    });
    contentBlocks.push({ type: 'text', text: promptText });
  } else {
    // CSV / TXT / decoded text content
    const decoded = Buffer.from(input.base64Data, 'base64').toString('utf8').slice(0, 40000);
    contentBlocks.push({
      type: 'text',
      text: `${promptText}\n\n--- DOCUMENT TEXT CONTENT ---\n${decoded}`,
    });
  }

  return runStructuredJsonInteraction<ExtractedDocumentResult>({
    input: contentBlocks,
    systemInstruction:
      'You are a Chartered Accountant and OCR financial extraction engine for M2M AI Accountant. Never fabricate invoice numbers, GSTINs, or amounts. Return valid JSON matching the schema with exact integer minor units (paise/cents).',
    schema: EXTRACT_DOC_SCHEMA,
    maxOutputTokens: 4096,
  });
}

const BANK_STMT_SCHEMA = {
  type: 'object',
  properties: {
    openingBalanceMinor: { type: 'integer' },
    closingBalanceMinor: { type: 'integer' },
    periodStart: { type: 'string' },
    periodEnd: { type: 'string' },
    lines: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          date: { type: 'string' },
          description: { type: 'string' },
          reference: { type: 'string' },
          debitMinor: { type: 'integer' },
          creditMinor: { type: 'integer' },
          balanceMinor: { type: 'integer' },
          categoryHint: {
            type: 'string',
            enum: ['bank_charge', 'interest', 'customer_receipt', 'vendor_payment', 'salary', 'tax', 'transfer', 'unknown'],
          },
        },
        required: ['date', 'description', 'debitMinor', 'creditMinor'],
      },
    },
  },
  required: ['openingBalanceMinor', 'closingBalanceMinor', 'periodStart', 'periodEnd', 'lines'],
};

export async function parseBankStatementWithAi(params: {
  fileName: string;
  mimeType: string;
  base64Data: string;
}): Promise<{
  openingBalanceMinor: number;
  closingBalanceMinor: number;
  periodStart: string;
  periodEnd: string;
  lines: BankStatementLine[];
}> {
  const promptText = `Parse the bank statement "${params.fileName}" into structured transactions.
Rules:
- All money MUST be integer minor units (paise/cents = amount * 100).
- debitMinor = withdrawal / money out. creditMinor = deposit / money in.
- Dates MUST be YYYY-MM-DD.
- Do not invent transactions or alter figures.`;

  const contentBlocks: Array<Record<string, unknown>> = [];
  if (params.mimeType === 'application/pdf') {
    contentBlocks.push({ type: 'document', data: params.base64Data, mime_type: 'application/pdf' });
    contentBlocks.push({ type: 'text', text: promptText });
  } else if (params.mimeType.startsWith('image/')) {
    contentBlocks.push({ type: 'image', data: params.base64Data, mime_type: params.mimeType });
    contentBlocks.push({ type: 'text', text: promptText });
  } else {
    const decoded = Buffer.from(params.base64Data, 'base64').toString('utf8').slice(0, 50000);
    contentBlocks.push({ type: 'text', text: `${promptText}\n\n${decoded}` });
  }

  const result = await runStructuredJsonInteraction<{
    openingBalanceMinor: number;
    closingBalanceMinor: number;
    periodStart: string;
    periodEnd: string;
    lines: Array<{
      date: string;
      description: string;
      reference?: string;
      debitMinor: number;
      creditMinor: number;
      balanceMinor?: number;
      categoryHint?: BankStatementLine['categoryHint'];
    }>;
  }>({
    input: contentBlocks,
    systemInstruction: 'You are a bank statement parsing engine. Output exact integer minor units and valid JSON.',
    schema: BANK_STMT_SCHEMA,
    maxOutputTokens: 4096,
  });

  return {
    ...result,
    lines: result.lines.map((l, idx) => ({
      id: `bsl_ai_${Date.now()}_${idx}`,
      date: l.date,
      description: l.description,
      reference: l.reference,
      debitMinor: Math.max(0, Math.round(l.debitMinor || 0)),
      creditMinor: Math.max(0, Math.round(l.creditMinor || 0)),
      balanceMinor: typeof l.balanceMinor === 'number' ? Math.round(l.balanceMinor) : undefined,
      matchStatus: 'unmatched',
      categoryHint: l.categoryHint || 'unknown',
    })),
  };
}

const CFO_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    verifiedFiguresCited: { type: 'array', items: { type: 'string' } },
    estimatesAndAssumptions: { type: 'array', items: { type: 'string' } },
    riskWarnings: { type: 'array', items: { type: 'string' } },
    recommendedActions: { type: 'array', items: { type: 'string' } },
  },
  required: ['answer', 'verifiedFiguresCited', 'estimatesAndAssumptions', 'riskWarnings', 'recommendedActions'],
};

export async function askAiCfo(params: {
  companyName: string;
  currency: SupportedCurrency;
  fyLabel: string;
  framework: string;
  question: string;
  verifiedSnapshot: Record<string, unknown>;
  isSampleData: boolean;
}) {
  const prompt = `Company: ${params.companyName} (${params.framework}, Currency: ${params.currency}, FY: ${params.fyLabel})
Data flag: ${params.isSampleData ? 'SAMPLE / DEMO COMPANY DATA' : 'USER COMPANY LEDGER DATA'}

VERIFIED DETERMINISTIC LEDGER SNAPSHOT (the ONLY source of truth for actual figures):
${JSON.stringify(params.verifiedSnapshot, null, 2)}

User / Executive Question:
"${params.question}"

Rules:
1. Quote ONLY actual numbers present in the verified ledger snapshot above. Never invent revenues, balances, tax amounts, or customer names.
2. Put any projections, forecasts, or scenario math explicitly in estimatesAndAssumptions with clear rationale.
3. Highlight cash flow, receivable ageing, leverage, GST/TDS, or expense-control risks in riskWarnings.
4. Provide practical, prioritized actions in recommendedActions.
5. Remind the user that tax filings and statutory compliance require CA review; never claim any return has been filed.`;

  return runStructuredJsonInteraction<{
    answer: string;
    verifiedFiguresCited: string[];
    estimatesAndAssumptions: string[];
    riskWarnings: string[];
    recommendedActions: string[];
  }>({
    input: prompt,
    systemInstruction:
      'You are an experienced CFO and Chartered Accountant advising business owners inside M2M AI Accountant. Never hallucinate numbers. Separate verified actuals from forecasts and assumptions strictly.',
    schema: CFO_RESPONSE_SCHEMA,
    maxOutputTokens: 2048,
  });
}

const BOARD_NARRATIVE_SCHEMA = {
  type: 'object',
  properties: {
    executiveSummary: { type: 'string' },
    revenueCommentary: { type: 'string' },
    profitabilityAndMargins: { type: 'string' },
    liquidityAndWorkingCapital: { type: 'string' },
    keyRisks: { type: 'array', items: { type: 'string' } },
    strategicRecommendations: { type: 'array', items: { type: 'string' } },
    boardDecisionsRequired: { type: 'array', items: { type: 'string' } },
    forecastAssumptions: { type: 'string' },
  },
  required: [
    'executiveSummary',
    'revenueCommentary',
    'profitabilityAndMargins',
    'liquidityAndWorkingCapital',
    'keyRisks',
    'strategicRecommendations',
    'boardDecisionsRequired',
    'forecastAssumptions',
  ],
};

export async function generateBoardNarrative(params: {
  companyName: string;
  currency: SupportedCurrency;
  fyLabel: string;
  framework: string;
  verifiedSnapshot: Record<string, unknown>;
}) {
  const prompt = `Draft a crisp, board-ready executive narrative for ${params.companyName} (${params.fyLabel}, ${params.framework}, ${params.currency}) strictly based on these verified financial figures:
${JSON.stringify(params.verifiedSnapshot, null, 2)}

Do NOT fabricate any numbers. Explicitly mark any forward-looking statements as estimates/assumptions.`;

  return runStructuredJsonInteraction<{
    executiveSummary: string;
    revenueCommentary: string;
    profitabilityAndMargins: string;
    liquidityAndWorkingCapital: string;
    keyRisks: string[];
    strategicRecommendations: string[];
    boardDecisionsRequired: string[];
    forecastAssumptions: string;
  }>({
    input: prompt,
    systemInstruction:
      'You are preparing a Board of Directors financial briefing deck. Be concise, precise, objective, and never invent numbers outside the provided snapshot.',
    schema: BOARD_NARRATIVE_SCHEMA,
    maxOutputTokens: 2048,
  });
}

const AUDIT_EXPLAIN_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    priorityOrder: { type: 'array', items: { type: 'string' } },
    remediationPlan: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'priorityOrder', 'remediationPlan'],
};

export async function explainAuditFindings(params: {
  companyName: string;
  fyLabel: string;
  findings: Array<{ severity: string; code: string; title: string; description: string }>;
}) {
  return runStructuredJsonInteraction<{
    summary: string;
    priorityOrder: string[];
    remediationPlan: string[];
  }>({
    input: `Audit findings for ${params.companyName} (${params.fyLabel}):\n${JSON.stringify(params.findings, null, 2)}\n\nSummarize audit readiness, rank critical fixes, and suggest traceable remediation (reversal + adjustment vouchers where posted).`,
    systemInstruction:
      'You are a statutory auditor reviewing internal controls. Recommend immutable, traceable corrections (never silent deletions of posted entries).',
    schema: AUDIT_EXPLAIN_SCHEMA,
    maxOutputTokens: 1500,
  });
}
