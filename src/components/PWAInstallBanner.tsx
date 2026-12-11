import { Download, Monitor, RefreshCw, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const {
    canInstall,
    isInstalled,
    installPlatform,
    showInstallGuide,
    setShowInstallGuide,
    promptInstall,
  } = usePWAInstall();

  if (isInstalled || !canInstall) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void promptInstall()}
        title="Install M2M AI as a standalone full-screen phone or desktop app"
        className={`inline-flex items-center gap-1.5 rounded-lg border border-blue-600/40 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 font-semibold transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install Standalone App</span>
      </button>

      {showInstallGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-blue-600 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Install M2M AI Like a Native Phone App
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Once installed, M2M AI launches directly from your phone or PC app drawer in full-screen standalone mode without any browser tabs or Chrome address bar.
            </p>

            {installPlatform === 'ios' ? (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 space-y-1.5">
                <p className="font-bold">iPhone / iPad (Safari)</p>
                <p className="leading-relaxed">
                  Tap <Share className="inline w-3.5 h-3.5 mx-0.5 text-blue-600" />{' '}
                  <strong>Share</strong> at the bottom of Safari, then select{' '}
                  <strong>Add to Home Screen</strong>.
                </p>
              </div>
            ) : installPlatform === 'android' ? (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 space-y-1.5">
                <p className="font-bold">Android Phone (Chrome / Edge)</p>
                <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed">
                  <li>Open the live published M2M AI link directly in Chrome (outside embedded previews).</li>
                  <li>Tap the top-right <strong>⋮ Menu</strong> and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                  <li>Confirm <strong>Install</strong> to add the standalone M2M AI icon alongside YouTube &amp; WhatsApp.</li>
                </ol>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 space-y-1.5">
                <p className="font-bold inline-flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5 text-blue-600" />
                  <span>Desktop &amp; Android Install Options</span>
                </p>
                <ul className="list-disc list-inside space-y-1 text-[11px] leading-relaxed">
                  <li>On Chrome/Edge address bar, click the <strong>Install app</strong> icon to run M2M AI as a standalone window.</li>
                  <li>On Android phones, open Chrome Menu <strong>⋮ -&gt; Install app</strong> for full-screen standalone launch.</li>
                  <li>Or open the <strong>Phone App &amp; APK</strong> center (or the <code className="font-mono">/android-apk</code> Code folder) to download the standalone Android APK project.</li>
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowInstallGuide(false)}
              className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const { isOffline, needRefresh, applyUpdate, dismissRefresh } = usePWAInstall();

  if (!isOffline && !needRefresh) return null;

  return (
    <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 pointer-events-none px-4 w-full max-w-md">
      {isOffline && (
        <div className="pointer-events-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold shadow-lg">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline Mode · ULTRON local commands, reminders &amp; cache active</span>
        </div>
      )}
      {needRefresh && (
        <div className="pointer-events-auto flex items-center gap-3 px-3.5 py-2 rounded-xl bg-slate-900 text-white border border-slate-700 text-xs shadow-xl">
          <span>Update ready for M2M AI</span>
          <button
            type="button"
            onClick={() => void applyUpdate()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 font-semibold"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Reload</span>
          </button>
          <button
            type="button"
            onClick={dismissRefresh}
            aria-label="Dismiss update notice"
            className="text-slate-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
