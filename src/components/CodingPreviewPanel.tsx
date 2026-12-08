import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileArchive,
  Monitor,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Tablet,
} from 'lucide-react';
import { extractWebBuildFromMarkdown } from '../lib/codePreviewExtractor';
import {
  buildAndroidApkProjectFiles,
  buildDefaultM2mAndroidShellHtml,
  downloadAndroidApkProjectZip,
  sanitizePackageName,
} from '../lib/androidApkExporter';

export type CodingPanelTab = 'preview' | 'code' | 'apk';

interface CodingPreviewPanelProps {
  sourceMarkdown: string;
  isGenerating: boolean;
  onQuickBuildPrompt: (promptText: string) => void;
  requestedTab?: { tab: CodingPanelTab; nonce: number } | null;
}

type PanelTab = CodingPanelTab;
type ViewportPreset = 'desktop' | 'tablet' | 'mobile';

const SANDBOX_STORAGE_SHIM = `<script>
(function () {
  function createMemStorage() {
    var store = Object.create(null);
    return {
      get length() { return Object.keys(store).length; },
      clear: function () { store = Object.create(null); },
      getItem: function (k) { var key = String(k); return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null; },
      key: function (i) { var keys = Object.keys(store); return i >= 0 && i < keys.length ? keys[i] : null; },
      removeItem: function (k) { delete store[String(k)]; },
      setItem: function (k, v) { store[String(k)] = String(v); }
    };
  }
  ['localStorage', 'sessionStorage'].forEach(function (prop) {
    try {
      var test = window[prop];
      test.setItem('__m2m_test__', '1');
      test.removeItem('__m2m_test__');
    } catch (e) {
      try {
        Object.defineProperty(window, prop, {
          value: createMemStorage(),
          configurable: true
        });
      } catch (inner) {}
    }
  });
})();
</script>`;

function injectStorageShimIntoHtml(html: string): string {
  if (!html) return html;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head([^>]*)>/i, `<head$1>\n${SANDBOX_STORAGE_SHIM}`);
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html([^>]*)>/i, `<html$1>\n<head>${SANDBOX_STORAGE_SHIM}</head>`);
  }
  return `${SANDBOX_STORAGE_SHIM}\n${html}`;
}

export function CodingPreviewPanel({
  sourceMarkdown,
  isGenerating,
  onQuickBuildPrompt,
  requestedTab,
}: CodingPreviewPanelProps) {
  const extracted = useMemo(
    () => extractWebBuildFromMarkdown(sourceMarkdown, !isGenerating),
    [sourceMarkdown, isGenerating]
  );

  const [activeTab, setActiveTab] = useState<PanelTab>('preview');
  const [viewport, setViewport] = useState<ViewportPreset>('desktop');
  const [selectedBlockIndex, setSelectedBlockIndex] = useState(0);
  const [editedHtml, setEditedHtml] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [copied, setCopied] = useState(false);

  // Android APK export configuration
  const [apkAppName, setApkAppName] = useState('M2M Mobile App');
  const [apkPackageName, setApkPackageName] = useState('com.m2mai.mobileapp');
  const [apkVersionName, setApkVersionName] = useState('1.0.0');
  const [apkVersionCode, setApkVersionCode] = useState('1');
  const [apkPermissions, setApkPermissions] = useState({
    internet: true,
    camera: false,
    microphone: false,
  });
  const [apkDownloaded, setApkDownloaded] = useState(false);

  // Reset user edits when a new AI build finishes
  useEffect(() => {
    setEditedHtml(null);
    setSelectedBlockIndex(0);
  }, [extracted.previewHtml]);

  // Switch automatically to Code tab while streaming an incomplete HTML block, then back to Preview when ready
  useEffect(() => {
    if (isGenerating && extracted.hasIncompleteBlock && !extracted.previewHtml) {
      setActiveTab('code');
    } else if (!isGenerating && extracted.previewHtml) {
      setActiveTab('preview');
    }
  }, [isGenerating, extracted.hasIncompleteBlock, extracted.previewHtml]);

  useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab?.nonce, requestedTab?.tab]);

  const activeBlock =
    extracted.blocks[selectedBlockIndex] || extracted.blocks[0] || null;

  const livePreviewHtml = editedHtml ?? extracted.previewHtml;
  const apkHtmlSource = useMemo(
    () => livePreviewHtml || buildDefaultM2mAndroidShellHtml(apkAppName),
    [livePreviewHtml, apkAppName]
  );
  const androidProjectFiles = useMemo(
    () =>
      buildAndroidApkProjectFiles(apkHtmlSource, {
        appName: apkAppName,
        packageName: apkPackageName,
        versionName: apkVersionName,
        versionCode: Math.max(1, parseInt(apkVersionCode, 10) || 1),
        permissions: apkPermissions,
      }),
    [apkHtmlSource, apkAppName, apkPackageName, apkVersionName, apkVersionCode, apkPermissions]
  );

  const [codeSourceMode, setCodeSourceMode] = useState<'generated' | 'android'>('generated');
  const [selectedAndroidFileIdx, setSelectedAndroidFileIdx] = useState(0);

  const effectiveCodeMode: 'generated' | 'android' =
    extracted.blocks.length === 0 ? 'android' : codeSourceMode;

  const safeSandboxedSrcDoc = useMemo(
    () => (livePreviewHtml ? injectStorageShimIntoHtml(livePreviewHtml) : ''),
    [livePreviewHtml]
  );
  const activeAndroidFile =
    androidProjectFiles[selectedAndroidFileIdx] || androidProjectFiles[0] || null;
  const displayedCode =
    effectiveCodeMode === 'android'
      ? activeAndroidFile?.content || ''
      : activeTab === 'code' && livePreviewHtml && activeBlock?.lang === 'html'
        ? livePreviewHtml
        : activeBlock?.code || '';

  const sanitizedPackageId = sanitizePackageName(apkPackageName);

  const handleCopyCode = async () => {
    const contentToCopy = displayedCode || livePreviewHtml || '';
    if (!contentToCopy) return;
    await navigator.clipboard.writeText(contentToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadHtml = () => {
    const htmlContent = livePreviewHtml;
    if (!htmlContent) return;
    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'm2m-ai-app.html';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadApkProject = () => {
    downloadAndroidApkProjectZip(apkHtmlSource, {
      appName: apkAppName,
      packageName: apkPackageName,
      versionName: apkVersionName,
      versionCode: Math.max(1, parseInt(apkVersionCode, 10) || 1),
      permissions: apkPermissions,
    });
    setApkDownloaded(true);
    setTimeout(() => setApkDownloaded(false), 2400);
  };

  const handleCodeChange = (nextVal: string) => {
    if (activeBlock?.lang === 'html' || livePreviewHtml) {
      setEditedHtml(nextVal);
    }
  };

  const frameWidthClass =
    viewport === 'mobile'
      ? 'w-[375px] max-w-full'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full'
        : 'w-full';

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-950 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 min-w-0">
      {/* Preview, Code & APK Section Header */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('preview')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'preview'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview</span>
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
          <button
            type="button"
            onClick={() => setActiveTab('apk')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'apk'
                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>APK</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {activeTab === 'preview' && livePreviewHtml && (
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
                aria-label="Reload preview"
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
                <span className="hidden sm:inline">Download HTML</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('apk')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'apk'
                ? 'border-emerald-600 bg-emerald-700 text-white'
                : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
            }`}
          >
            <FileArchive className="w-3.5 h-3.5" />
            <span>Android APK</span>
          </button>

          {(displayedCode || livePreviewHtml) && activeTab !== 'apk' && (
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

      {/* Main Preview, Code, or Android APK Display */}
      {activeTab === 'preview' ? (
        livePreviewHtml ? (
          <div className="flex-1 min-h-0 p-3 sm:p-4 flex justify-center overflow-auto bg-slate-100 dark:bg-slate-950">
            <div
              className={`${frameWidthClass} h-full min-h-[360px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white shadow-xs transition-[width] duration-150`}
            >
              <iframe
                key={`${refreshNonce}-${extracted.previewHtml?.length || 0}`}
                title="M2M AI Live Website & App Preview"
                sandbox="allow-scripts allow-forms allow-modals allow-downloads"
                srcDoc={safeSandboxedSrcDoc}
                className="w-full h-full border-0 bg-white"
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center p-6 overflow-y-auto">
            <div className="max-w-md w-full p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Website &amp; Android App Live Preview
                </h3>
                <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {extracted.blocks.length > 0
                    ? 'Code snippets were generated in the Code tab. Ask M2M AI to render them into a complete runnable app so you can preview it or export an Android APK Studio project.'
                    : 'Ask the AI Coding Assistant on the left to build any website, dashboard, or mobile Android app. Your live preview, source code, and Android APK Studio exporter appear right here.'}
                </p>
              </div>

              {extracted.blocks.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() =>
                      onQuickBuildPrompt(
                        'Convert the code from your previous response into a complete, self-contained runnable <!DOCTYPE html> app with embedded CSS and interactive JavaScript so I can preview it live and export the Android APK Studio project.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Build Live Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('code')}
                    className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Inspect Code ({extracted.blocks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('apk')}
                    className="px-4 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 whitespace-nowrap"
                  >
                    Android APK Builder
                  </button>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Quick build templates
                  </p>
                  <div className="grid gap-2">
                    {[
                      {
                        label: 'Android Mobile App (APK Ready)',
                        prompt:
                          'Build a touch-friendly Android mobile utility & daily task tracker app using a single self-contained <!DOCTYPE html> file with bottom tab navigation, offline localStorage saving, and smooth mobile UI ready to package into an Android APK.',
                      },
                      {
                        label: 'SaaS Landing Page with Pricing & FAQ',
                        prompt:
                          'Build a modern responsive SaaS landing website with hero section, interactive monthly/annual pricing cards, FAQ accordion, and dark/light theme toggle.',
                      },
                      {
                        label: 'Interactive Finance & Expense Dashboard',
                        prompt:
                          'Build an interactive personal finance & budget tracker web app with add/delete transactions, category breakdown chart, and live balance totals.',
                      },
                    ].map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        disabled={isGenerating}
                        onClick={() => onQuickBuildPrompt(tpl.prompt)}
                        className="text-left px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-600/60 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors"
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      ) : activeTab === 'apk' ? (
        /* Android APK Studio Project Builder */
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-slate-50 dark:bg-slate-950">
          <div className="max-w-xl mx-auto space-y-4">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Android APK Project Builder</span>
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Packages your generated app into a complete Kotlin WebView Android Studio &amp; Gradle project (`.zip`) with an automated GitHub Actions APK workflow so you can generate an installable `app-debug.apk`.
                  </p>
                </div>
                {livePreviewHtml && (
                  <button
                    type="button"
                    onClick={() => {
                      setViewport('mobile');
                      setActiveTab('preview');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Mobile Preview</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    App Name
                  </span>
                  <input
                    type="text"
                    value={apkAppName}
                    onChange={(e) => setApkAppName(e.target.value)}
                    placeholder="M2M Mobile App"
                    maxLength={40}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Android Package ID
                  </span>
                  <input
                    type="text"
                    value={apkPackageName}
                    onChange={(e) => setApkPackageName(e.target.value)}
                    placeholder="com.m2mai.mobileapp"
                    maxLength={60}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <span className="block text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Resolved: {sanitizedPackageId}
                  </span>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Version Name
                  </span>
                  <input
                    type="text"
                    value={apkVersionName}
                    onChange={(e) => setApkVersionName(e.target.value)}
                    placeholder="1.0.0"
                    maxLength={16}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Version Code
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={999999}
                    value={apkVersionCode}
                    onChange={(e) => setApkVersionCode(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Android Permissions
                </span>
                <div className="flex flex-wrap gap-3">
                  {(
                    [
                      { key: 'internet', label: 'Internet (INTERNET)' },
                      { key: 'camera', label: 'Camera (CAMERA)' },
                      { key: 'microphone', label: 'Microphone (RECORD_AUDIO)' },
                    ] as const
                  ).map(({ key, label }) => (
                    <label
                      key={key}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={apkPermissions[key]}
                        onChange={(e) =>
                          setApkPermissions((prev) => ({
                            ...prev,
                            [key]: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="pt-1 space-y-3">
                {!livePreviewHtml && (
                  <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-200 leading-relaxed">
                    Packaging the built-in <span className="font-semibold">M2M Mobile App</span> starter right now. Generate a custom app on the left anytime to package your custom app instead.
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleDownloadApkProject}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold transition-colors"
                >
                  {apkDownloaded ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Android APK Studio Project (.zip) Downloaded</span>
                    </>
                  ) : (
                    <>
                      <FileArchive className="w-4 h-4" />
                      <span>Download Android APK Studio Project (.zip)</span>
                    </>
                  )}
                </button>

                <div className="p-3.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Included APK Source Files &amp; Build Guide
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setCodeSourceMode('android');
                        setActiveTab('code');
                      }}
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Inspect Files in Code Tab
                    </button>
                  </div>
                  <ul className="font-mono text-[11px] space-y-0.5 text-slate-600 dark:text-slate-400">
                    <li>app/src/main/assets/index.html ({livePreviewHtml ? 'your generated app' : 'M2M starter app'})</li>
                    <li>app/src/main/java/{sanitizedPackageId.replace(/\./g, '/')}/MainActivity.kt</li>
                    <li>app/src/main/AndroidManifest.xml</li>
                    <li>app/build.gradle.kts + settings.gradle.kts</li>
                    <li>.github/workflows/build-apk.yml (cloud APK build)</li>
                  </ul>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed pt-1">
                    Note: This web runtime does not run an Android SDK compiler locally, so unzip and push to GitHub to run <span className="font-semibold">Build Android APK</span> in GitHub Actions (outputs <code className="font-mono">app-debug.apk</code>), or open in Android Studio and run <code className="font-mono">gradle assembleDebug</code>.
                  </p>
                </div>

                {!livePreviewHtml && (
                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Quick Custom Android App Prompts
                    </p>
                    <div className="grid gap-2">
                      {[
                        {
                          label: 'Expense & Budget Tracker Android App',
                          prompt:
                            'Build a mobile-first Expense & Budget Tracker Android app as a complete single-file <!DOCTYPE html> with bottom navigation tabs, offline localStorage persistence, quick expense entry, and spending breakdown charts ready for Android APK packaging.',
                        },
                        {
                          label: 'Habit & Daily Routine Android App',
                          prompt:
                            'Build a mobile-first Habit & Daily Routine Tracker Android app as a complete single-file <!DOCTYPE html> with touch-friendly checklists, streak counters, localStorage persistence, and dark/light theme ready for Android APK packaging.',
                        },
                        {
                          label: 'Smart Scientific & Unit Converter Android App',
                          prompt:
                            'Build a mobile-first Smart Calculator & Unit Converter Android app as a complete single-file <!DOCTYPE html> with large touch keypad, history log, currency/length/weight conversions, and localStorage persistence ready for Android APK packaging.',
                        },
                      ].map((starter) => (
                        <button
                          key={starter.label}
                          type="button"
                          disabled={isGenerating}
                          onClick={() => onQuickBuildPrompt(starter.prompt)}
                          className="text-left px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-600/60 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors disabled:opacity-50"
                        >
                          {starter.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Code Inspector: Generated Code + Full Android APK Project Files */
        <div className="flex-1 min-h-0 flex flex-col bg-slate-950 text-slate-100">
          <div className="px-3 py-2 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-950 border border-slate-800">
              {extracted.blocks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCodeSourceMode('generated')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap ${
                    effectiveCodeMode === 'generated'
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Generated App ({extracted.blocks.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setCodeSourceMode('android')}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap ${
                  effectiveCodeMode === 'android'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Android APK Project ({androidProjectFiles.length} files)
              </button>
            </div>

            <div className="flex items-center gap-2">
              {effectiveCodeMode === 'android' && (
                <button
                  type="button"
                  onClick={handleDownloadApkProject}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-semibold whitespace-nowrap"
                >
                  <FileArchive className="w-3 h-3" />
                  <span>{apkDownloaded ? 'Downloaded .zip' : 'Download APK Project (.zip)'}</span>
                </button>
              )}
              <span className="text-[11px] font-mono text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                {displayedCode.split('\n').length} lines
              </span>
            </div>
          </div>

          <div className="px-3 py-1.5 bg-slate-900/70 border-b border-slate-800 flex items-center gap-1 overflow-x-auto">
            {effectiveCodeMode === 'android'
              ? androidProjectFiles.map((file, idx) => {
                  const shortName = file.path.split('/').slice(-1)[0] || file.path;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      title={file.path}
                      onClick={() => setSelectedAndroidFileIdx(idx)}
                      className={`px-2.5 py-1 rounded text-xs font-mono whitespace-nowrap shrink-0 transition-colors ${
                        selectedAndroidFileIdx === idx
                          ? 'bg-slate-800 text-emerald-300 font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {shortName}
                    </button>
                  );
                })
              : extracted.blocks.map((blk, idx) => (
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

          {effectiveCodeMode === 'generated' &&
          (activeBlock?.lang === 'html' || livePreviewHtml) &&
          !isGenerating ? (
            <textarea
              value={displayedCode}
              onChange={(e) => handleCodeChange(e.target.value)}
              spellCheck={false}
              aria-label="Editable application HTML source code"
              className="flex-1 w-full p-4 bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed resize-none focus:outline-none"
            />
          ) : (
            <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-100">
              <code>{displayedCode}</code>
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
