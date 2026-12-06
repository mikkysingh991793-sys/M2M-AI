import React, { useCallback, useEffect, useState } from 'react';
import {
  ExternalLink,
  Loader2,
  Plus,
  Presentation,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  appendSlideToPresentation,
  createPresentation,
  getPresentation,
  listPresentations,
  type DriveFileItem,
  type PresentationDetail,
} from '../../lib/googleWorkspaceApi';
import type { WorkspaceConfirmRequest } from './WorkspaceConfirmModal';

interface SlidesTabProps {
  accessToken: string;
  onUnauthorized: () => void;
  requestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunAiSummary?: (promptText: string) => Promise<string | null>;
}

export function SlidesTab({
  accessToken,
  onUnauthorized,
  requestConfirm,
  onNotify,
  onRunAiSummary,
}: SlidesTabProps) {
  const [decks, setDecks] = useState<DriveFileItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PresentationDetail | null>(null);
  const [loadingDeck, setLoadingDeck] = useState(false);

  const [creatingDeck, setCreatingDeck] = useState(false);
  const [newDeckTitle, setNewDeckTitle] = useState('');

  const [newSlideTitle, setNewSlideTitle] = useState('');
  const [newSlideBody, setNewSlideBody] = useState('');

  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const loadDecks = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await listPresentations(accessToken, undefined, onUnauthorized);
      setDecks(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to load Google Slides presentations.',
        'error'
      );
    } finally {
      setLoadingList(false);
    }
  }, [accessToken, onUnauthorized, onNotify, selectedId]);

  useEffect(() => {
    void loadDecks();
  }, [loadDecks]);

  const loadPresentation = useCallback(
    async (id: string) => {
      setLoadingDeck(true);
      setAiSummary(null);
      try {
        const res = await getPresentation(accessToken, id, onUnauthorized);
        setDetail(res);
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : 'Unable to read presentation.',
          'error'
        );
      } finally {
        setLoadingDeck(false);
      }
    },
    [accessToken, onUnauthorized, onNotify]
  );

  useEffect(() => {
    if (selectedId) {
      void loadPresentation(selectedId);
    }
  }, [selectedId, loadPresentation]);

  const handleCreateDeck = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newDeckTitle.trim();
    if (!clean) return;
    requestConfirm({
      title: 'Create New Google Slides Presentation',
      description: 'This will create a new presentation deck in your Google Drive.',
      targetLabel: clean,
      confirmLabel: 'Create Presentation',
      onConfirm: async () => {
        const created = await createPresentation(accessToken, clean, onUnauthorized);
        setCreatingDeck(false);
        setNewDeckTitle('');
        onNotify(`Created presentation "${created.title}".`);
        await loadDecks();
        setSelectedId(created.presentationId);
      },
    });
  };

  const handleAddSlide = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || (!newSlideTitle.trim() && !newSlideBody.trim())) return;

    requestConfirm({
      title: 'Add Slide to Presentation',
      description: `Append a new Title & Body slide to "${detail.title}".`,
      targetLabel: newSlideTitle.trim() || newSlideBody.trim().slice(0, 80),
      confirmLabel: 'Add Slide',
      onConfirm: async () => {
        await appendSlideToPresentation(
          accessToken,
          detail.presentationId,
          newSlideTitle,
          newSlideBody,
          onUnauthorized
        );
        setNewSlideTitle('');
        setNewSlideBody('');
        onNotify('New slide added to presentation.');
        await loadPresentation(detail.presentationId);
      },
    });
  };

  const handleAiSummarize = async () => {
    if (!onRunAiSummary || !detail) return;
    setAiBusy(true);
    try {
      const content = detail.slides
        .map((s) => `Slide ${s.index}: ${s.texts.join(' — ') || '(Empty slide)'}`)
        .join('\n\n');
      const result = await onRunAiSummary(
        `Summarize this Google Slides presentation ("${detail.title}") with key takeaways and suggested improvements:\n\n${content}`
      );
      if (result) setAiSummary(result);
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-5">
      {/* Deck List */}
      <div className="lg:col-span-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
            Presentations
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadDecks()}
              disabled={loadingList}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Refresh presentations"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setCreatingDeck((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>
        </div>

        {creatingDeck && (
          <form
            onSubmit={handleCreateDeck}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
          >
            <input
              type="text"
              value={newDeckTitle}
              onChange={(e) => setNewDeckTitle(e.target.value)}
              placeholder="Presentation title"
              required
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreatingDeck(false)}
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
          {loadingList && decks.length === 0 ? (
            <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading presentations...</span>
            </div>
          ) : decks.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              No Google Slides decks found in Drive.
            </p>
          ) : (
            decks.map((deck) => {
              const active = deck.id === selectedId;
              return (
                <button
                  key={deck.id}
                  type="button"
                  onClick={() => setSelectedId(deck.id)}
                  className={`w-full text-left px-3.5 py-3 flex items-start gap-2.5 transition-colors ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <Presentation className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{deck.name}</p>
                    {deck.modifiedTime && (
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                        {new Date(deck.modifiedTime).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Slides Reader & Builder */}
      <div className="lg:col-span-8 space-y-4">
        {!detail ? (
          <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-xs text-slate-500">
            Select a presentation on the left to inspect slides or add new slides.
          </div>
        ) : (
          <>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {detail.title}
                </h3>
                <p className="text-xs font-mono tabular-nums text-slate-500">
                  {detail.slides.length} slide{detail.slides.length === 1 ? '' : 's'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onRunAiSummary && detail.slides.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleAiSummarize()}
                    disabled={aiBusy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-semibold disabled:opacity-50"
                  >
                    {aiBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>Summarize Deck</span>
                  </button>
                )}
                <a
                  href={`https://docs.google.com/presentation/d/${encodeURIComponent(
                    detail.presentationId
                  )}/edit`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Open in Slides</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {aiSummary && (
              <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                <p className="font-bold text-blue-800 dark:text-blue-300 mb-1.5">
                  M2M AI Presentation Summary
                </p>
                {aiSummary}
              </div>
            )}

            {loadingDeck ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading slides...</span>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {detail.slides.map((slide) => (
                  <div
                    key={slide.objectId}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
                  >
                    <p className="text-[11px] font-mono tabular-nums font-semibold text-slate-500">
                      Slide {slide.index}
                    </p>
                    {slide.texts.length === 0 ? (
                      <p className="text-xs italic text-slate-400">
                        (Visual / non-text elements only)
                      </p>
                    ) : (
                      <div className="space-y-1.5 text-xs text-slate-800 dark:text-slate-200">
                        {slide.texts.map((t, i) => (
                          <p
                            key={i}
                            className={
                              i === 0
                                ? 'font-bold text-slate-900 dark:text-white'
                                : 'text-slate-600 dark:text-slate-300 whitespace-pre-line'
                            }
                          >
                            {t}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Add Slide Form */}
            <form
              onSubmit={handleAddSlide}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
            >
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Append New Slide
              </p>
              <input
                type="text"
                value={newSlideTitle}
                onChange={(e) => setNewSlideTitle(e.target.value)}
                placeholder="Slide title"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <textarea
                rows={3}
                value={newSlideBody}
                onChange={(e) => setNewSlideBody(e.target.value)}
                placeholder="Slide bullet points or speaker content..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
              >
                Add Slide to Deck
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
