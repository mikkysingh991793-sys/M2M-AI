import { useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Box,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Loader2,
  Map as MapIcon,
  Mic,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Square,
  Tablet,
  Volume2,
} from 'lucide-react';
import { extractWebBuildFromMarkdown } from '../lib/codePreviewExtractor';

interface StudyVisualPanelProps {
  sourceMarkdown: string;
  isGenerating: boolean;
  activeLanguage: string;
  activeStream: string;
  activeLevel: string;
  hasAssistantMessage: boolean;
  isSpeakingLatest: boolean;
  isLoadingAudio: boolean;
  onSpeakLatest: () => void;
  onQuickStudyAction: (mode: string, promptText: string) => void;
  onOpenVoiceTutor: () => void;
}

type PanelTab = 'stage' | 'code';
type ViewportPreset = 'desktop' | 'tablet' | 'mobile';

export function StudyVisualPanel({
  sourceMarkdown,
  isGenerating,
  activeLanguage,
  activeStream,
  activeLevel,
  hasAssistantMessage,
  isSpeakingLatest,
  isLoadingAudio,
  onSpeakLatest,
  onQuickStudyAction,
  onOpenVoiceTutor,
}: StudyVisualPanelProps) {
  const extracted = useMemo(
    () => extractWebBuildFromMarkdown(sourceMarkdown),
    [sourceMarkdown]
  );

  const [activeTab, setActiveTab] = useState<PanelTab>('stage');
  const [viewport, setViewport] = useState<ViewportPreset>('desktop');
  const [selectedBlockIndex, setSelectedBlockIndex] = useState(0);
  const [editedHtml, setEditedHtml] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setEditedHtml(null);
    setSelectedBlockIndex(0);
  }, [extracted.previewHtml]);

  useEffect(() => {
    if (isGenerating && extracted.hasIncompleteBlock && !extracted.previewHtml) {
      setActiveTab('code');
    } else if (!isGenerating && extracted.previewHtml) {
      setActiveTab('stage');
    }
  }, [isGenerating, extracted.hasIncompleteBlock, extracted.previewHtml]);

  const activeBlock =
    extracted.blocks[selectedBlockIndex] || extracted.blocks[0] || null;
  const livePreviewHtml = editedHtml ?? extracted.previewHtml;
  const displayedCode =
    activeTab === 'code' && livePreviewHtml && activeBlock?.lang === 'html'
      ? livePreviewHtml
      : activeBlock?.code || '';

  const handleCopyCode = async () => {
    const contentToCopy = displayedCode || livePreviewHtml || '';
    if (!contentToCopy) return;
    await navigator.clipboard.writeText(contentToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadHtml = () => {
    if (!livePreviewHtml) return;
    const blob = new Blob([livePreviewHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'm2m-ai-visual-lesson.html';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const frameWidthClass =
    viewport === 'mobile'
      ? 'w-[375px] max-w-full'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full'
        : 'w-full';

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-950 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 min-w-0">
      {/* Studio Stage Toolbar */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('stage')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'stage'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Interactive 3D &amp; Animated</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('code')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'code'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Code</span>
            {extracted.blocks.length > 0 && (
              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                ({extracted.blocks.length})
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {activeTab === 'stage' && livePreviewHtml && (
            <div className="hidden sm:flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
              {(
                [
                  { id: 'desktop', label: 'Desktop view', Icon: Monitor },
                  { id: 'tablet', label: 'Tablet view', Icon: Tablet },
                  { id: 'mobile', label: 'Mobile view', Icon: Smartphone },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  onClick={() => setViewport(id)}
                  className={`p-1.5 rounded-md transition-colors ${
                    viewport === id
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>
          )}

          {livePreviewHtml && (
            <>
              <button
                type="button"
                aria-label="Reload visual lesson"
                onClick={() => setRefreshNonce((n) => n + 1)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>

              {editedHtml !== null && (
                <button
                  type="button"
                  onClick={() => setEditedHtml(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleDownloadHtml}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Save Lesson</span>
              </button>
            </>
          )}

          {(displayedCode || livePreviewHtml) && (
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Stage / Studio Launchpad */}
      {activeTab === 'stage' ? (
        livePreviewHtml ? (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 p-3 sm:p-4 flex justify-center overflow-auto bg-slate-100 dark:bg-slate-950">
              <div
                className={`${frameWidthClass} h-full min-h-[340px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white shadow-xs transition-[width] duration-150`}
              >
                <iframe
                  key={`${refreshNonce}-${extracted.previewHtml?.length || 0}`}
                  title="M2M AI Interactive 3D & Animated Visual Lesson"
                  sandbox="allow-scripts allow-forms allow-modals"
                  srcDoc={livePreviewHtml}
                  className="w-full h-full border-0 bg-white"
                />
              </div>
            </div>

            {hasAssistantMessage && (
              <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  Audio Lesson ({activeLanguage})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isLoadingAudio}
                    onClick={onSpeakLatest}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {isLoadingAudio ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : isSpeakingLatest ? (
                      <Square className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isSpeakingLatest ? 'Stop Audio' : `Listen in ${activeLanguage}`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenVoiceTutor}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>Live Tutor</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto flex items-center justify-center p-5 sm:p-6">
            <div className="max-w-lg w-full p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Interactive 3D Notes, Animated Explainer &amp; Audio Studio
                </h3>
                <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Active profile: <span className="font-semibold text-slate-800 dark:text-slate-200">{activeStream}</span> ·{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{activeLevel}</span> ·{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{activeLanguage}</span>
                </p>
              </div>

              {hasAssistantMessage && (
                <div className="p-3.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Turn latest study note into Audio
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Generates clear teacher speech in {activeLanguage}.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isLoadingAudio}
                    onClick={onSpeakLatest}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {isLoadingAudio ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : isSpeakingLatest ? (
                      <Square className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isSpeakingLatest ? 'Stop Audio' : `Make Audio (${activeLanguage})`}
                    </span>
                  </button>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  One-click interactive &amp; exam generators
                </p>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() =>
                      onQuickStudyAction(
                        '3D Concept Visual Notes',
                        hasAssistantMessage
                          ? `Turn our current topic into interactive 3D Concept Visual Notes in ${activeLanguage} with a rotatable 3D labeled diagram, spatial study notes, and conclusion.`
                          : `Create interactive 3D Concept Visual Notes in ${activeLanguage} for ${activeStream} (${activeLevel}): explain Human Heart Chambers & Blood Flow (or a core topic in this stream) with a rotatable 3D Canvas model.`
                      )
                    }
                    className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-600/60 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors disabled:opacity-60"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                      <Box className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                      <span>3D Concept Notes</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Rotatable 3D model + clickable part explanations
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() =>
                      onQuickStudyAction(
                        'Animated Visual Explainer',
                        hasAssistantMessage
                          ? `Build a step-by-step Animated Visual Explainer in ${activeLanguage} for the topic above with Play, Pause, Next Scene, and speed controls.`
                          : `Build an Animated Visual Explainer in ${activeLanguage} for ${activeStream} (${activeLevel}) with Play, Pause, and Next Scene controls showing step-by-step concept flow.`
                      )
                    }
                    className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-600/60 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors disabled:opacity-60"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                      <Play className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                      <span>Animated Explainer</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Scene-by-scene animated canvas with playback controls
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() =>
                      onQuickStudyAction(
                        'A to Z Learning Roadmap',
                        hasAssistantMessage
                          ? `Give me a complete A to Z Learning Roadmap in ${activeLanguage} for mastering this topic from zero to exam perfection.`
                          : `Create a complete A to Z Learning Roadmap in ${activeLanguage} for ${activeStream} (${activeLevel}) from beginner foundations to exam mastery.`
                      )
                    }
                    className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-600/60 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors disabled:opacity-60"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                      <MapIcon className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                      <span>A to Z Roadmap</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Step-by-step syllabus &amp; timeline from zero to exam day
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() =>
                      onQuickStudyAction(
                        'Easiest Exam-Wise Tricks',
                        hasAssistantMessage
                          ? `Give me the Easiest Exam-Wise Memory Tricks, 5 MCQs with Answer Key, and a crisp Summary & Conclusion in ${activeLanguage}.`
                          : `Share the Easiest Exam-Wise Memory Tricks, high-yield shortcuts, and 5 practice MCQs in ${activeLanguage} for ${activeStream} (${activeLevel}).`
                      )
                    }
                    className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-600/60 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors disabled:opacity-60"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                      <BookOpenCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                      <span>Exam Tricks &amp; MCQs</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Mnemonics, shortcuts, high-yield Q&amp;A &amp; quiz
                    </p>
                  </button>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Need spoken Q&amp;A practice in any language?
                </span>
                <button
                  type="button"
                  onClick={onOpenVoiceTutor}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Live Voice Tutor</span>
                </button>
              </div>
            </div>
          </div>
        )
      ) : (
        <div className="flex-1 min-h-0 flex flex-col bg-slate-950 text-slate-100">
          {extracted.blocks.length > 0 ? (
            <>
              <div className="px-3 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 overflow-x-auto">
                <div className="flex items-center gap-1">
                  {extracted.blocks.map((blk, idx) => (
                    <button
                      key={blk.id}
                      type="button"
                      onClick={() => setSelectedBlockIndex(idx)}
                      className={`px-2.5 py-1 rounded text-xs font-mono whitespace-nowrap shrink-0 transition-colors ${
                        selectedBlockIndex === idx
                          ? 'bg-slate-800 text-white font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {blk.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                  {displayedCode.split('\n').length} lines
                </span>
              </div>

              {(activeBlock?.lang === 'html' || livePreviewHtml) && !isGenerating ? (
                <textarea
                  value={displayedCode}
                  onChange={(e) => {
                    if (activeBlock?.lang === 'html' || livePreviewHtml) {
                      setEditedHtml(e.target.value);
                    }
                  }}
                  spellCheck={false}
                  aria-label="Editable interactive lesson HTML source"
                  className="flex-1 w-full p-4 bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed resize-none focus:outline-none"
                />
              ) : (
                <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-100">
                  <code>{displayedCode}</code>
                </pre>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-400">
              Interactive 3D or Animated Lesson code will appear here when generated.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
