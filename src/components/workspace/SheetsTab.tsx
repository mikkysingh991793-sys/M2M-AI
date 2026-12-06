import React, { useCallback, useEffect, useState } from 'react';
import {
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Table2,
} from 'lucide-react';
import {
  appendSheetRow,
  createSpreadsheet,
  getSpreadsheetMetadata,
  isSafeHttpUrl,
  listSpreadsheets,
  readSheetValues,
  updateSheetRange,
  type DriveFileItem,
  type SpreadsheetMeta,
} from '../../lib/googleWorkspaceApi';
import type { WorkspaceConfirmRequest } from './WorkspaceConfirmModal';

interface SheetsTabProps {
  accessToken: string;
  onUnauthorized: () => void;
  requestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunAiSummary?: (promptText: string) => Promise<string | null>;
}

export function SheetsTab({
  accessToken,
  onUnauthorized,
  requestConfirm,
  onNotify,
  onRunAiSummary,
}: SheetsTabProps) {
  const [spreadsheets, setSpreadsheets] = useState<DriveFileItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [meta, setMeta] = useState<SpreadsheetMeta | null>(null);
  const [activeSheetTitle, setActiveSheetTitle] = useState<string>('');
  const [rangeInput, setRangeInput] = useState('A1:Z40');
  const [rows, setRows] = useState<string[][]>([]);
  const [loadingSheet, setLoadingSheet] = useState(false);

  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTabTitle, setNewTabTitle] = useState('Data');

  const [appendInput, setAppendInput] = useState('');
  const [editCellA1, setEditCellA1] = useState('');
  const [editCellVal, setEditCellVal] = useState('');

  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await listSpreadsheets(accessToken, undefined, onUnauthorized);
      setSpreadsheets(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load Google Sheets.', 'error');
    } finally {
      setLoadingList(false);
    }
  }, [accessToken, onUnauthorized, onNotify, selectedId]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const loadSpreadsheetMeta = useCallback(
    async (id: string) => {
      setLoadingSheet(true);
      setAiSummary(null);
      try {
        const info = await getSpreadsheetMetadata(accessToken, id, onUnauthorized);
        setMeta(info);
        const firstTab = info.sheets[0]?.title || '';
        setActiveSheetTitle(firstTab);
        if (firstTab) {
          const vals = await readSheetValues(
            accessToken,
            id,
            firstTab,
            rangeInput,
            onUnauthorized
          );
          setRows(vals);
        } else {
          setRows([]);
        }
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : 'Unable to read spreadsheet metadata.',
          'error'
        );
      } finally {
        setLoadingSheet(false);
      }
    },
    [accessToken, onUnauthorized, onNotify, rangeInput]
  );

  useEffect(() => {
    if (selectedId) {
      void loadSpreadsheetMeta(selectedId);
    }
  }, [selectedId, loadSpreadsheetMeta]);

  const loadTabValues = async (tabTitle: string) => {
    if (!selectedId || !tabTitle) return;
    setActiveSheetTitle(tabTitle);
    setLoadingSheet(true);
    setAiSummary(null);
    try {
      const vals = await readSheetValues(
        accessToken,
        selectedId,
        tabTitle,
        rangeInput,
        onUnauthorized
      );
      setRows(vals);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to read sheet values.', 'error');
    } finally {
      setLoadingSheet(false);
    }
  };

  const handleCreateSpreadsheet = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newTitle.trim();
    const cleanTab = newTabTitle.trim() || 'Data';
    if (!cleanTitle) return;

    requestConfirm({
      title: 'Create New Google Spreadsheet',
      description: 'This will create a new spreadsheet in your Google Drive.',
      targetLabel: `${cleanTitle} (Tab: ${cleanTab})`,
      confirmLabel: 'Create Spreadsheet',
      onConfirm: async () => {
        const created = await createSpreadsheet(
          accessToken,
          cleanTitle,
          cleanTab,
          onUnauthorized
        );
        setCreating(false);
        setNewTitle('');
        onNotify(`Created spreadsheet "${created.title}".`);
        await loadList();
        setSelectedId(created.spreadsheetId);
      },
    });
  };

  const handleAppendRow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !activeSheetTitle || !appendInput.trim()) return;
    const values = appendInput.split(',').map((s) => s.trim());

    requestConfirm({
      title: 'Append Row to Google Sheet',
      description: `Add a new row to "${meta?.title || 'Spreadsheet'}" -> tab "${activeSheetTitle}".`,
      targetLabel: values.join(' | '),
      confirmLabel: 'Append Row',
      onConfirm: async () => {
        await appendSheetRow(
          accessToken,
          selectedId,
          activeSheetTitle,
          values,
          onUnauthorized
        );
        setAppendInput('');
        onNotify('Row appended to Google Sheet.');
        await loadTabValues(activeSheetTitle);
      },
    });
  };

  const handleUpdateCell = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !activeSheetTitle || !editCellA1.trim()) return;
    const cellRef = editCellA1.trim().toUpperCase();
    requestConfirm({
      title: 'Update Google Sheet Cell',
      description: `Write value into "${activeSheetTitle}!${cellRef}".`,
      targetLabel: `${activeSheetTitle}!${cellRef} = ${editCellVal}`,
      confirmLabel: 'Update Cell',
      onConfirm: async () => {
        await updateSheetRange(
          accessToken,
          selectedId,
          activeSheetTitle,
          cellRef,
          [[editCellVal]],
          onUnauthorized
        );
        setEditCellA1('');
        setEditCellVal('');
        onNotify(`Updated ${activeSheetTitle}!${cellRef}.`);
        await loadTabValues(activeSheetTitle);
      },
    });
  };

  const handleAiAnalyze = async () => {
    if (!onRunAiSummary || rows.length === 0) return;
    setAiBusy(true);
    try {
      const previewCsv = rows
        .slice(0, 30)
        .map((r) => r.join(' | '))
        .join('\n');
      const result = await onRunAiSummary(
        `Analyze this Google Sheet ("${meta?.title}", tab "${activeSheetTitle}") and give key insights, totals, anomalies, and recommended formulas:\n\n${previewCsv}`
      );
      if (result) setAiSummary(result);
    } finally {
      setAiBusy(false);
    }
  };

  const maxCols = rows.reduce((max, r) => Math.max(max, r.length), 0);

  return (
    <div className="grid lg:grid-cols-12 gap-5">
      {/* Left list of Spreadsheets */}
      <div className="lg:col-span-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
            Spreadsheets
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadList()}
              disabled={loadingList}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Refresh spreadsheets"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>
        </div>

        {creating && (
          <form
            onSubmit={handleCreateSpreadsheet}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
          >
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Spreadsheet title"
              required
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <input
              type="text"
              value={newTabTitle}
              onChange={(e) => setNewTabTitle(e.target.value)}
              placeholder="Initial tab name (e.g. Data)"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-2.5 py-1 text-xs rounded-md border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1 text-xs rounded-md bg-blue-700 text-white font-semibold"
              >
                Create
              </button>
            </div>
          </form>
        )}

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
          {loadingList && spreadsheets.length === 0 ? (
            <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading sheets...</span>
            </div>
          ) : spreadsheets.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              No Google Sheets found in Drive.
            </p>
          ) : (
            spreadsheets.map((sheet) => {
              const active = sheet.id === selectedId;
              return (
                <button
                  key={sheet.id}
                  type="button"
                  onClick={() => setSelectedId(sheet.id)}
                  className={`w-full text-left px-3.5 py-3 flex items-start gap-2.5 transition-colors ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <Table2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{sheet.name}</p>
                    {sheet.modifiedTime && (
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                        {new Date(sheet.modifiedTime).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Grid Viewer & Editor */}
      <div className="lg:col-span-8 space-y-4">
        {!selectedId || !meta ? (
          <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-xs text-slate-500">
            Select a Google Spreadsheet on the left to inspect tabs and cells.
          </div>
        ) : (
          <>
            {/* Header & Tabs */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {meta.title}
                  </h3>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {meta.sheets.length} tab{meta.sheets.length === 1 ? '' : 's'} · {rows.length}{' '}
                    rows loaded
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onRunAiSummary && rows.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleAiAnalyze()}
                      disabled={aiBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-semibold disabled:opacity-50"
                    >
                      {aiBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>Analyze with AI</span>
                    </button>
                  )}
                  {isSafeHttpUrl(meta.spreadsheetUrl) && (
                    <a
                      href={meta.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span>Open in Sheets</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-1 overflow-x-auto">
                  {meta.sheets.map((tab) => (
                    <button
                      key={tab.sheetId}
                      type="button"
                      onClick={() => void loadTabValues(tab.title)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        activeSheetTitle === tab.title
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {tab.title}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={rangeInput}
                    onChange={(e) => setRangeInput(e.target.value)}
                    aria-label="Cell range"
                    className="w-24 px-2.5 py-1 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => void loadTabValues(activeSheetTitle)}
                    className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Load
                  </button>
                </div>
              </div>
            </div>

            {aiSummary && (
              <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                <p className="font-bold text-blue-800 dark:text-blue-300 mb-1.5">
                  M2M AI Sheet Insights
                </p>
                {aiSummary}
              </div>
            )}

            {/* Grid Table */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              {loadingSheet ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading cells...</span>
                </div>
              ) : rows.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  No values found in range {rangeInput}.
                </p>
              ) : (
                <div className="overflow-x-auto max-h-[360px]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-950 sticky top-0 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-2 px-3 font-mono text-slate-400 border-r border-slate-200 dark:border-slate-800 w-10">
                          #
                        </th>
                        {Array.from({ length: maxCols }).map((_, cIdx) => (
                          <th
                            key={cIdx}
                            className="py-2 px-3 font-semibold text-slate-700 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap"
                          >
                            {rows[0]?.[cIdx] || `Col ${cIdx + 1}`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {rows.slice(1).map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-400 border-r border-slate-100 dark:border-slate-800">
                            {rIdx + 2}
                          </td>
                          {Array.from({ length: maxCols }).map((_, cIdx) => (
                            <td
                              key={cIdx}
                              className="py-2 px-3 text-slate-800 dark:text-slate-200 border-r border-slate-100 dark:border-slate-800 whitespace-nowrap max-w-[240px] truncate"
                            >
                              {row[cIdx] ?? ''}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Append & Update Forms */}
            <div className="grid sm:grid-cols-2 gap-4">
              <form
                onSubmit={handleAppendRow}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Append Row (comma-separated)
                </p>
                <input
                  type="text"
                  value={appendInput}
                  onChange={(e) => setAppendInput(e.target.value)}
                  placeholder="e.g. 2026-12-05, Marketing, 1250"
                  required
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                >
                  Append Row
                </button>
              </form>

              <form
                onSubmit={handleUpdateCell}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Update Single Cell
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editCellA1}
                    onChange={(e) => setEditCellA1(e.target.value)}
                    placeholder="Cell (e.g. B2)"
                    required
                    className="w-24 px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    value={editCellVal}
                    onChange={(e) => setEditCellVal(e.target.value)}
                    placeholder="New value or formula"
                    required
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
                >
                  Update Cell
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
