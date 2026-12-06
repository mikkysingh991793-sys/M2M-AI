import React, { useCallback, useEffect, useState } from 'react';
import {
  ExternalLink,
  FileText,
  Folder,
  FolderPlus,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  createDriveFolder,
  createDriveTextDocument,
  isSafeHttpUrl,
  listDriveFiles,
  trashDriveFile,
  type DriveFileItem,
} from '../../lib/googleWorkspaceApi';
import type { WorkspaceConfirmRequest } from './WorkspaceConfirmModal';

interface DriveTabProps {
  accessToken: string;
  onUnauthorized: () => void;
  requestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const MIME_FILTERS = [
  { id: '', label: 'All Files' },
  { id: 'application/vnd.google-apps.folder', label: 'Folders' },
  { id: 'application/vnd.google-apps.document', label: 'Google Docs' },
  { id: 'application/vnd.google-apps.spreadsheet', label: 'Google Sheets' },
  { id: 'application/vnd.google-apps.presentation', label: 'Google Slides' },
  { id: 'application/pdf', label: 'PDFs' },
];

function formatMimeLabel(mimeType: string): string {
  if (mimeType === 'application/vnd.google-apps.folder') return 'Folder';
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Doc';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheet';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('image/')) return 'Image';
  if (mimeType.startsWith('text/')) return 'Text';
  return mimeType.split('/').pop() || 'File';
}

function formatFileSize(bytesStr?: string): string {
  if (!bytesStr) return '—';
  const bytes = Number(bytesStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DriveTab({
  accessToken,
  onUnauthorized,
  requestConfirm,
  onNotify,
}: DriveTabProps) {
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [mimeFilter, setMimeFilter] = useState('');
  const [newMode, setNewMode] = useState<'none' | 'folder' | 'doc'>('none');
  const [newName, setNewName] = useState('');
  const [newDocContent, setNewDocContent] = useState('');

  const loadFiles = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listDriveFiles(
        accessToken,
        { query: searchQuery, mimeType: mimeFilter || undefined, pageSize: 40 },
        onUnauthorized
      );
      setFiles(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load Drive files.', 'error');
    } finally {
      setLoading(false);
    }
  }, [accessToken, searchQuery, mimeFilter, onUnauthorized, onNotify]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    requestConfirm({
      title: 'Create Google Drive Folder',
      description: 'This will create a new folder in your Google Drive.',
      targetLabel: trimmed,
      confirmLabel: 'Create Folder',
      onConfirm: async () => {
        await createDriveFolder(accessToken, trimmed, onUnauthorized);
        setNewName('');
        setNewMode('none');
        onNotify(`Created folder "${trimmed}".`);
        await loadFiles();
      },
    });
  };

  const handleCreateDocSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    requestConfirm({
      title: 'Create Google Doc in Drive',
      description: 'This will create a new Google Document in your Drive with the provided text.',
      targetLabel: trimmed,
      confirmLabel: 'Create Document',
      onConfirm: async () => {
        await createDriveTextDocument(
          accessToken,
          trimmed,
          newDocContent || 'Created from M2M AI Workspace.',
          true,
          onUnauthorized
        );
        setNewName('');
        setNewDocContent('');
        setNewMode('none');
        onNotify(`Created document "${trimmed}".`);
        await loadFiles();
      },
    });
  };

  const handleTrashFile = (file: DriveFileItem) => {
    requestConfirm({
      title: 'Move Drive File to Trash',
      description: 'This item will be moved to your Google Drive Trash.',
      targetLabel: `${file.name} (${formatMimeLabel(file.mimeType)})`,
      confirmLabel: 'Move to Trash',
      destructive: true,
      onConfirm: async () => {
        await trashDriveFile(accessToken, file.id, onUnauthorized);
        onNotify(`Moved "${file.name}" to Trash.`);
        await loadFiles();
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadFiles();
              }}
              placeholder="Search Drive file names..."
              aria-label="Search Drive files"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            value={mimeFilter}
            onChange={(e) => setMimeFilter(e.target.value)}
            aria-label="Filter Drive by file type"
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
          >
            {MIME_FILTERS.map((f) => (
              <option key={f.id || 'all'} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadFiles()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setNewMode(newMode === 'folder' ? 'none' : 'folder');
              setNewName('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>New Folder</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setNewMode(newMode === 'doc' ? 'none' : 'doc');
              setNewName('');
              setNewDocContent('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Google Doc</span>
          </button>
        </div>
      </div>

      {/* Create Drawer */}
      {newMode === 'folder' && (
        <form
          onSubmit={handleCreateFolderSubmit}
          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
        >
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Folder Name
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Q4 Reports"
              required
              maxLength={120}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setNewMode('none')}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {newMode === 'doc' && (
        <form
          onSubmit={handleCreateDocSubmit}
          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Document Title
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Project Brief"
              required
              maxLength={150}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Initial Body Content
            </label>
            <textarea
              rows={4}
              value={newDocContent}
              onChange={(e) => setNewDocContent(e.target.value)}
              placeholder="Write document notes or paste text..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setNewMode('none')}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
            >
              Create Document
            </button>
          </div>
        </form>
      )}

      {/* Files Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {loading && files.length === 0 ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading Google Drive files...</span>
          </div>
        ) : files.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            No matching Drive files found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold">Name</th>
                  <th className="py-3 px-4 font-semibold">Type</th>
                  <th className="py-3 px-4 font-semibold">Modified</th>
                  <th className="py-3 px-4 font-semibold text-right">Size</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {files.map((file) => {
                  const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                  const modified = file.modifiedTime
                    ? new Date(file.modifiedTime).toLocaleDateString()
                    : '—';
                  return (
                    <tr
                      key={file.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-2.5 min-w-[200px]">
                          {isFolder ? (
                            <Folder className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                          )}
                          <span className="truncate max-w-[320px]">{file.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatMimeLabel(file.mimeType)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {modified}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatFileSize(file.size)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {isSafeHttpUrl(file.webViewLink) && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <span>Open</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handleTrashFile(file)}
                            title="Move to Trash"
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
