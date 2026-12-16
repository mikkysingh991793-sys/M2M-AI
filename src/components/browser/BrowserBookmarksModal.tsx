import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Cloud,
  Folder,
  FolderPlus,
  Globe,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';

export interface BrowserBookmarkEntry {
  id: string;
  url: string;
  title: string;
  folder: string;
  faviconUrl?: string;
  pinned?: boolean;
  createdAt: number;
}

interface BrowserBookmarksModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookmarks: BrowserBookmarkEntry[];
  cloudSynced: boolean;
  activeTabUrl: string;
  activeTabTitle: string;
  onOpenBookmark: (url: string) => void;
  onSaveBookmark: (entry: { url: string; title: string; folder: string; pinned?: boolean }) => void;
  onDeleteBookmark: (id: string) => void;
}

const DEFAULT_FOLDERS = [
  'All',
  'AI & Microsoft',
  'Google Maps',
  'Saved Websites',
  'Social & Shopping',
  'General',
];

export function BrowserBookmarksModal({
  isOpen,
  onClose,
  bookmarks,
  cloudSynced,
  activeTabUrl,
  activeTabTitle,
  onOpenBookmark,
  onSaveBookmark,
  onDeleteBookmark,
}: BrowserBookmarksModalProps) {
  const [selectedFolder, setSelectedFolder] = useState('All');
  const [filterText, setFilterText] = useState('');
  const [newUrl, setNewUrl] = useState(activeTabUrl || '');
  const [newTitle, setNewTitle] = useState(activeTabTitle || '');
  const [newFolder, setNewFolder] = useState('Saved Websites');

  const allFolders = useMemo(() => {
    const set = new Set<string>(DEFAULT_FOLDERS);
    for (const bm of bookmarks) {
      if (bm.folder) set.add(bm.folder);
    }
    return Array.from(set);
  }, [bookmarks]);

  const filteredBookmarks = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return bookmarks
      .filter((bm) => (selectedFolder === 'All' ? true : (bm.folder || 'General') === selectedFolder))
      .filter(
        (bm) =>
          !q ||
          bm.title.toLowerCase().includes(q) ||
          bm.url.toLowerCase().includes(q) ||
          (bm.folder || '').toLowerCase().includes(q)
      );
  }, [bookmarks, selectedFolder, filterText]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[86vh] rounded-2xl border border-slate-700 bg-[#141720] text-slate-100 flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bookmark className="w-5 h-5 text-blue-400" />
            <div>
              <h3 className="text-sm font-bold">Bookmarks, Folders &amp; Saved Websites</h3>
              <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <Cloud className={`w-3 h-3 ${cloudSynced ? 'text-emerald-400' : 'text-slate-500'}`} />
                <span>
                  {cloudSynced
                    ? 'Synced with Firebase across your devices'
                    : 'Stored locally (Sign in with Google to sync bookmarks across devices)'}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bookmarks manager"
            className="p-1.5 rounded-lg hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Save Website / New Bookmark Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newUrl.trim()) return;
            onSaveBookmark({
              url: newUrl.trim(),
              title: newTitle.trim() || newUrl.trim(),
              folder: newFolder.trim() || 'General',
              pinned: true,
            });
            setNewUrl('');
            setNewTitle('');
          }}
          className="p-4 border-b border-slate-800 bg-slate-900/60 grid sm:grid-cols-[1.2fr_1.5fr_1fr_auto] gap-2 text-xs"
        >
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Title (e.g. Microsoft Copilot)"
            className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-white"
          />
          <input
            type="text"
            required
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder="https://... or m2m://maps"
            className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-white"
          />
          <input
            type="text"
            value={newFolder}
            onChange={(e) => setNewFolder(e.target.value)}
            list="m2m-bookmark-folders"
            placeholder="Folder name"
            className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-white"
          />
          <datalist id="m2m-bookmark-folders">
            {allFolders
              .filter((f) => f !== 'All')
              .map((f) => (
                <option key={f} value={f} />
              ))}
          </datalist>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>
        </form>

        {/* Body: Folders + Filtered List */}
        <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
          <aside className="sm:w-48 shrink-0 border-b sm:border-b-0 sm:border-r border-slate-800 p-2.5 flex sm:flex-col gap-1 overflow-x-auto">
            {allFolders.map((folder) => (
              <button
                key={folder}
                type="button"
                onClick={() => setSelectedFolder(folder)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap text-left ${
                  selectedFolder === folder
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'hover:bg-slate-800 text-slate-300'
                }`}
              >
                {folder === 'All' ? <FolderPlus className="w-3.5 h-3.5 shrink-0" /> : <Folder className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{folder}</span>
              </button>
            ))}
          </aside>

          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="p-3 border-b border-slate-800">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950">
                <Search className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter bookmarks or saved websites..."
                  className="flex-1 bg-transparent text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80">
              {filteredBookmarks.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-400">
                  No bookmarks in this folder yet.
                </p>
              ) : (
                filteredBookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-900/70"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onOpenBookmark(bm.url);
                        onClose();
                      }}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left"
                    >
                      {bm.faviconUrl ? (
                        <img
                          src={bm.faviconUrl}
                          alt=""
                          className="w-5 h-5 rounded object-contain shrink-0"
                        />
                      ) : (
                        <Globe className="w-4 h-4 text-blue-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-white truncate">{bm.title}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                            {bm.folder || 'General'}
                          </span>
                          {bm.pinned && <Pin className="w-3 h-3 text-amber-400 shrink-0" />}
                        </div>
                        <p className="text-[11px] font-mono text-slate-400 truncate">{bm.url}</p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteBookmark(bm.id)}
                      aria-label={`Delete ${bm.title}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
