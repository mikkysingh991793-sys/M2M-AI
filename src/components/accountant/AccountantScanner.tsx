import React, { useRef, useState } from 'react';
import { Camera, CheckCircle2, FileUp, Loader2, AlertTriangle, Plus, Trash2 } from 'lucide-react';
import type {
  AccountantCompany,
  ExtractedDocumentResult,
  LedgerAccount,
  VoucherLine,
  VoucherRecord,
  VoucherType,
} from '../../../shared/accountingCatalog';
import { getFinancialYearForDate } from '../../../shared/accountingCatalog';
import { formatMoney, fromMinor, toMinor, validateVoucherBalance } from '../../../shared/accountingEngine';
import { makeId } from '../../lib/accountantFirestore';
import { SectionHeader } from './AccountantShared';

interface Props {
  company: AccountantCompany;
  ledgers: LedgerAccount[];
  vouchers: VoucherRecord[];
  activeFyLabel: string;
  lockedFyLabels: Set<string>;
  authTokenGetter: () => Promise<string | null>;
  userUid: string;
  userEmail: string;
  onSaveVoucher: (voucher: VoucherRecord, action: 'voucher_created' | 'voucher_posted' | 'voucher_submitted') => Promise<void>;
  onCancel?: () => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      resolve(res.replace(/^data:[^;]+;base64,/, ''));
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

function matchLedgerByHint(hint: string, ledgers: LedgerAccount[]): LedgerAccount {
  const h = (hint || '').toLowerCase();
  const exact = ledgers.find((l) => l.name.toLowerCase() === h);
  if (exact) return exact;
  const partial = ledgers.find(
    (l) => l.name.toLowerCase().includes(h) || h.includes(l.name.toLowerCase().split(' ')[0])
  );
  if (partial) return partial;
  if (h.includes('cgst') && h.includes('input')) return ledgers.find((l) => l.code === '1110') || ledgers[0];
  if (h.includes('sgst') && h.includes('input')) return ledgers.find((l) => l.code === '1111') || ledgers[0];
  if (h.includes('igst') && h.includes('input')) return ledgers.find((l) => l.code === '1112') || ledgers[0];
  if (h.includes('cgst') && h.includes('output')) return ledgers.find((l) => l.code === '2210') || ledgers[0];
  if (h.includes('sgst') && h.includes('output')) return ledgers.find((l) => l.code === '2211') || ledgers[0];
  if (h.includes('igst') && h.includes('output')) return ledgers.find((l) => l.code === '2212') || ledgers[0];
  if (h.includes('sales')) return ledgers.find((l) => l.code === '3001') || ledgers[0];
  if (h.includes('purchase')) return ledgers.find((l) => l.code === '4001') || ledgers[0];
  if (h.includes('creditor') || h.includes('payable')) return ledgers.find((l) => l.code === '2202') || ledgers[0];
  if (h.includes('debtor') || h.includes('receivable')) return ledgers.find((l) => l.code === '1101') || ledgers[0];
  if (h.includes('bank')) return ledgers.find((l) => l.code === '1002') || ledgers[0];
  if (h.includes('machin')) return ledgers.find((l) => l.code === '1501') || ledgers[0];
  if (h.includes('computer') || h.includes('laptop')) return ledgers.find((l) => l.code === '1502') || ledgers[0];
  return ledgers.find((l) => l.code === '5005') || ledgers[0];
}

export function AccountantScanner({
  company,
  ledgers,
  vouchers,
  activeFyLabel,
  lockedFyLabels,
  authTokenGetter,
  userUid,
  userEmail,
  onSaveVoucher,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [queueResults, setQueueResults] = useState<Array<{ fileName: string; mimeType: string; sizeBytes: number; extracted: ExtractedDocumentResult }>>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);

  // Editable draft lines
  const [draftDate, setDraftDate] = useState(new Date().toISOString().slice(0, 10));
  const [draftType, setDraftType] = useState<VoucherType>('purchase');
  const [draftParty, setDraftParty] = useState('');
  const [draftInvoice, setDraftInvoice] = useState('');
  const [draftGstin, setDraftGstin] = useState('');
  const [draftNarration, setDraftNarration] = useState('');
  const [draftLines, setDraftLines] = useState<VoucherLine[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const loadExtractedIntoDraft = (extracted: ExtractedDocumentResult) => {
    setDraftDate(/^\d{4}-\d{2}-\d{2}$/.test(extracted.invoiceDate) ? extracted.invoiceDate : new Date().toISOString().slice(0, 10));
    setDraftType(extracted.suggestedVoucherType || 'purchase');
    setDraftParty(extracted.supplierOrCustomerName || '');
    setDraftInvoice(extracted.invoiceNumber || '');
    setDraftGstin(extracted.gstin || '');
    setDraftNarration(extracted.narration || `${extracted.documentType} from ${extracted.supplierOrCustomerName}`);
    setDraftLines(
      (extracted.suggestedLines || []).map((sl, i) => {
        const ledger = matchLedgerByHint(sl.ledgerHint, ledgers);
        return {
          id: `sl_${Date.now()}_${i}`,
          ledgerId: ledger.id,
          ledgerName: ledger.name,
          side: sl.side,
          amountMinor: Math.max(0, Math.round(sl.amountMinor || 0)),
          hsnSac: sl.hsnSac,
          gstRate: sl.gstRate,
          description: sl.description,
        };
      })
    );
    setSaveMessage(null);
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setScanning(true);
    setScanError(null);
    setSaveMessage(null);
    const token = await authTokenGetter();
    if (!token) {
      setScanError('Please sign in to use AI document OCR scanning.');
      setScanning(false);
      return;
    }

    const existingInvoiceNumbers = vouchers
      .map((v) => v.invoiceNumber)
      .filter((x): x is string => Boolean(x));

    const newItems: typeof queueResults = [];
    try {
      for (const file of Array.from(fileList).slice(0, 5)) {
        const base64Data = await readFileAsBase64(file);
        const resp = await fetch('/api/accountant/scan-document', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type || (file.name.endsWith('.csv') ? 'text/csv' : file.name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
            base64Data,
            companyName: company.name,
            companyGstin: company.gstin,
            companyStateCode: company.stateCode,
            currency: company.currency,
            existingLedgers: ledgers.map((l) => ({ code: l.code, name: l.name, group: l.group })),
            existingInvoiceNumbers,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || `Failed to scan ${file.name}`);
        }
        newItems.push({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          extracted: data.result as ExtractedDocumentResult,
        });
      }
      setQueueResults(newItems);
      setSelectedIdx(0);
      if (newItems[0]) loadExtractedIntoDraft(newItems[0].extracted);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Document scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const activeItem = queueResults[selectedIdx];
  const fyLabel = getFinancialYearForDate(draftDate, company.fyStartMonth);
  const validation = validateVoucherBalance(
    {
      date: draftDate,
      fyLabel,
      gstTreatment: activeItem?.extracted.gstTreatment || 'none',
      gstin: draftGstin,
      invoiceNumber: draftInvoice,
      lines: draftLines,
      attachments: activeItem
        ? [{ id: 'att_0', fileName: activeItem.fileName, mimeType: activeItem.mimeType, sizeBytes: activeItem.sizeBytes, uploadedAt: new Date().toISOString() }]
        : [],
    },
    ledgers,
    { lockedFyLabels, fyStartMonth: company.fyStartMonth, materialityThresholdMinor: company.materialityThresholdMinor }
  );

  const handleSave = async (targetStatus: 'draft' | 'pending_approval' | 'posted') => {
    if (targetStatus === 'posted' && !validation.valid) {
      setScanError(validation.errors[0]);
      return;
    }
    setSaving(true);
    setScanError(null);
    try {
      const now = new Date().toISOString();
      const id = makeId('v');
      const seq = String(vouchers.length + 1).padStart(3, '0');
      const voucher: VoucherRecord = {
        id,
        companyId: company.id,
        ownerUid: company.ownerUid,
        voucherNumber: `AI-${draftType.slice(0, 2).toUpperCase()}-${seq}`,
        voucherType: draftType,
        date: draftDate,
        fyLabel: fyLabel || activeFyLabel,
        partyName: draftParty || undefined,
        invoiceNumber: draftInvoice || undefined,
        invoiceDate: draftDate,
        gstin: draftGstin || undefined,
        gstTreatment: activeItem?.extracted.gstTreatment || 'none',
        narration: draftNarration || 'AI-extracted document entry',
        lines: draftLines,
        totalDebitMinor: validation.totalDebitMinor,
        totalCreditMinor: validation.totalCreditMinor,
        status: targetStatus,
        source: 'ai_scan',
        ruleApplied: activeItem?.extracted.ruleApplied,
        aiConfidence: activeItem?.extracted.confidence,
        warnings: [...(activeItem?.extracted.warnings || []), ...validation.warnings],
        attachments: activeItem
          ? [
              {
                id: makeId('att'),
                fileName: activeItem.fileName,
                mimeType: activeItem.mimeType,
                sizeBytes: activeItem.sizeBytes,
                uploadedAt: now,
              },
            ]
          : [],
        createdByUid: userUid,
        createdByEmail: userEmail,
        approvedByUid: targetStatus === 'posted' ? userUid : undefined,
        approvedByEmail: targetStatus === 'posted' ? userEmail : undefined,
        approvedAt: targetStatus === 'posted' ? now : undefined,
        postedAt: targetStatus === 'posted' ? now : undefined,
        isSample: company.isSample,
        createdAt: now,
        updatedAt: now,
      };
      await onSaveVoucher(
        voucher,
        targetStatus === 'posted'
          ? 'voucher_posted'
          : targetStatus === 'pending_approval'
          ? 'voucher_submitted'
          : 'voucher_created'
      );
      setSaveMessage(`Saved ${voucher.voucherNumber} as ${targetStatus.replace('_', ' ')}.`);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to save voucher.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="AI Document Scanner"
        subtitle="Upload bills, invoices, receipts, or PDFs — supports Hindi, English, GSTIN/HSN extraction, duplicate detection, and asset capitalization."
      />

      {/* Upload Dropzone */}
      <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/60 p-8 text-center">
        <input
          ref={fileRef}
          type="file"
          multiple
          accept="image/*,.pdf,.csv,.txt,.xlsx,.xls"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
          {scanning ? <Loader2 className="h-6 w-6 animate-spin" /> : <FileUp className="h-6 w-6" />}
        </div>
        <h3 className="mt-3 text-base font-medium text-slate-900 dark:text-slate-100">
          {scanning ? 'Analyzing document with AI OCR...' : 'Upload purchase bills, sales invoices, or receipts'}
        </h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Supports PDF, JPG, PNG, WEBP, CSV, TXT · Up to 16 MB per file · Batch up to 5 documents
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={scanning}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            <FileUp className="h-4 w-4" />
            Upload Document
          </button>
          <button
            type="button"
            disabled={scanning}
            onClick={() => cameraRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60"
          >
            <Camera className="h-4 w-4" />
            Scan with Camera
          </button>
        </div>
      </div>

      {scanError && (
        <div className="rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{scanError}</span>
        </div>
      )}

      {saveMessage && (
        <div className="rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{saveMessage}</span>
        </div>
      )}

      {/* Batch Selector */}
      {queueResults.length > 0 && activeItem && (
        <div className="space-y-5">
          {queueResults.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {queueResults.map((item, i) => (
                <button
                  key={`${item.fileName}_${i}`}
                  type="button"
                  onClick={() => {
                    setSelectedIdx(i);
                    loadExtractedIntoDraft(item.extracted);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium border ${
                    i === selectedIdx
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {item.fileName}
                </button>
              ))}
            </div>
          )}

          {/* Extracted Review Summary */}
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2 text-sm">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Extracted Metadata</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">{activeItem.fileName}</div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Type: {activeItem.extracted.documentType.replace(/_/g, ' ')} · Language: {activeItem.extracted.languageDetected} · AI Confidence: {activeItem.extracted.confidence}%
              </div>
              <div className="pt-2 space-y-1 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">Taxable Value</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">{formatMoney(activeItem.extracted.taxableValueMinor, company.currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">CGST / SGST / IGST</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">
                    {formatMoney(activeItem.extracted.cgstMinor + activeItem.extracted.sgstMinor + activeItem.extracted.igstMinor, company.currency)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold border-t border-slate-200 dark:border-slate-800 pt-1">
                  <span>Invoice Total</span>
                  <span className="font-mono">{formatMoney(activeItem.extracted.totalMinor, company.currency)}</span>
                </div>
              </div>
              {activeItem.extracted.isCapitalAssetDetected && (
                <div className="text-xs text-amber-700 dark:text-amber-300 pt-1">
                  Capital asset detected — verify capitalization vs revenue expense.
                </div>
              )}
              {(activeItem.extracted.warnings.length > 0 || activeItem.extracted.missingFields.length > 0) && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1 text-xs text-amber-700 dark:text-amber-400">
                  {activeItem.extracted.warnings.map((w, i) => (
                    <div key={i}>Warning: {w}</div>
                  ))}
                  {activeItem.extracted.missingFields.length > 0 && (
                    <div>Missing: {activeItem.extracted.missingFields.join(', ')}</div>
                  )}
                </div>
              )}
            </div>

            {/* Editable Journal Proposal */}
            <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <span>Voucher Date</span>
                  <input
                    type="date"
                    value={draftDate}
                    onChange={(e) => setDraftDate(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <span>Voucher Type</span>
                  <select
                    value={draftType}
                    onChange={(e) => setDraftType(e.target.value as VoucherType)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="purchase">Purchase</option>
                    <option value="sales">Sales</option>
                    <option value="fixed_asset">Fixed Asset</option>
                    <option value="payment">Payment</option>
                    <option value="receipt">Receipt</option>
                    <option value="journal">Journal</option>
                    <option value="salary">Salary / Payroll</option>
                  </select>
                </label>
                <label className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <span>Invoice #</span>
                  <input
                    value={draftInvoice}
                    onChange={(e) => setDraftInvoice(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <span>GSTIN</span>
                  <input
                    value={draftGstin}
                    onChange={(e) => setDraftGstin(e.target.value.toUpperCase())}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm font-mono text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <span>Party Name</span>
                  <input
                    value={draftParty}
                    onChange={(e) => setDraftParty(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <span>Narration</span>
                  <input
                    value={draftNarration}
                    onChange={(e) => setDraftNarration(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      <th className="py-2 text-left font-medium">Ledger</th>
                      <th className="py-2 text-left font-medium w-24">Dr / Cr</th>
                      <th className="py-2 text-right font-medium w-36">Amount</th>
                      <th className="py-2 w-10" />
                    </tr>
                  </thead>
                  <tbody>
                    {draftLines.map((line, i) => (
                      <tr key={line.id} className="border-b border-slate-100 dark:border-slate-800/60">
                        <td className="py-2 pr-2">
                          <select
                            value={line.ledgerId}
                            onChange={(e) => {
                              const led = ledgers.find((l) => l.id === e.target.value);
                              if (!led) return;
                              setDraftLines((prev) =>
                                prev.map((p, idx) => (idx === i ? { ...p, ledgerId: led.id, ledgerName: led.name } : p))
                              );
                            }}
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                          >
                            {ledgers.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.code} — {l.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 pr-2">
                          <select
                            value={line.side}
                            onChange={(e) =>
                              setDraftLines((prev) =>
                                prev.map((p, idx) =>
                                  idx === i ? { ...p, side: e.target.value as 'debit' | 'credit' } : p
                                )
                              )
                            }
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                          >
                            <option value="debit">Debit</option>
                            <option value="credit">Credit</option>
                          </select>
                        </td>
                        <td className="py-2 pr-2">
                          <input
                            type="number"
                            step="0.01"
                            value={fromMinor(line.amountMinor)}
                            onChange={(e) =>
                              setDraftLines((prev) =>
                                prev.map((p, idx) => (idx === i ? { ...p, amountMinor: toMinor(e.target.value) } : p))
                              )
                            }
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs text-right font-mono tabular-nums"
                          />
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => setDraftLines((prev) => prev.filter((_, idx) => idx !== i))}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            aria-label="Remove line"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setDraftLines((prev) => [
                      ...prev,
                      {
                        id: makeId('ln'),
                        ledgerId: ledgers[0].id,
                        ledgerName: ledgers[0].name,
                        side: 'debit',
                        amountMinor: 0,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Line
                </button>
                <div className="text-xs font-mono tabular-nums">
                  Dr {formatMoney(validation.totalDebitMinor, company.currency)} · Cr{' '}
                  {formatMoney(validation.totalCreditMinor, company.currency)}{' '}
                  <span className={validation.differenceMinor === 0 ? 'text-emerald-600' : 'text-rose-600'}>
                    ({validation.differenceMinor === 0 ? 'Balanced' : `Diff ${fromMinor(validation.differenceMinor).toFixed(2)}`})
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave('draft')}
                  className="rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave('pending_approval')}
                  className="rounded-md border border-amber-400 dark:border-amber-700 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                >
                  Submit for Approval
                </button>
                <button
                  type="button"
                  disabled={saving || !validation.valid}
                  onClick={() => handleSave('posted')}
                  className="rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  Approve & Post to Ledger
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
