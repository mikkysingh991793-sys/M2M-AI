import React, { useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  Package,
  QrCode,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  downloadStandaloneM2mAndroidApkZip,
  M2M_PUBLIC_APP_URL,
} from '../lib/androidApkExporter';

interface AppDownloadShareModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AppDownloadShareModal({ isOpen, onClose }: AppDownloadShareModalProps) {
  const { canInstall, isInstalled, installPlatform, promptInstall } = usePWAInstall();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [downloadedZip, setDownloadedZip] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const shareUrl = M2M_PUBLIC_APP_URL;

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    void QRCode.toDataURL(shareUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [isOpen, shareUrl]);

  if (!isOpen) return null;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      setShareNote('Copy the public URL above manually.');
    }
  };

  const handleNativeShare = async () => {
    setShareNote(null);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'M2M AI — Standalone App',
          text: 'Open or install M2M AI (Music & Beats DAW, ULTRON Voice, Image Studio, Browser & Workspace):',
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyLink();
    setShareNote('Public app link copied — paste in WhatsApp, Telegram, or any chat to share.');
  };

  const handleDownloadApkProject = () => {
    downloadStandaloneM2mAndroidApkZip(shareUrl);
    setDownloadedZip(true);
    setTimeout(() => setDownloadedZip(false), 2600);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-download-share-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="sticky top-0 z-10 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="app-download-share-title"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate"
              >
                M2M AI Phone App, APK Project &amp; Public Share
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Install standalone on your phone, download APK source, or share publicly
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download and share center"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Section 1: Public Share Link & QR */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 grid sm:grid-cols-[1fr_140px] gap-4 items-center">
            <div className="space-y-2.5 min-w-0">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <Share2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Public App Link (Share Anywhere)</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Share this public link or QR code with friends, clients, or your phone. Everyone can open M2M AI directly and install it as a standalone app.
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  aria-label="Public M2M AI URL"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-800 dark:text-slate-200"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  {copiedUrl ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share Link Publicly</span>
                </button>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Public URL</span>
                </a>
              </div>
              {shareNote && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">{shareNote}</p>
              )}
            </div>

            <div className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-white border border-slate-200 mx-auto">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR code to open M2M AI on mobile"
                  className="w-28 h-28 object-contain"
                />
              ) : (
                <div className="w-28 h-28 flex items-center justify-center text-slate-400">
                  <QrCode className="w-8 h-8" />
                </div>
              )}
              <span className="mt-1 text-[10px] font-semibold text-slate-600">
                Scan on Phone
              </span>
            </div>
          </div>

          {/* Section 2: Standalone Phone App (No Browser Chrome) */}
          <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-blue-950 dark:text-blue-200">
                <Monitor className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Option A — Instant Standalone Phone &amp; Desktop App</span>
              </div>
              {isInstalled ? (
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Running Standalone
                </span>
              ) : null}
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              Installs M2M AI directly into your Android app drawer, iPhone Home Screen, or PC Start Menu so it opens full-screen without Chrome tabs or address bars.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              {canInstall && (
                <button
                  type="button"
                  onClick={() => void promptInstall()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Install Standalone App Now</span>
                </button>
              )}
              <span className="text-[11px] text-slate-600 dark:text-slate-400">
                {installPlatform === 'ios'
                  ? 'iPhone Safari: Share -> Add to Home Screen'
                  : 'Android Chrome: Menu (⋮) -> Install app'}
              </span>
            </div>
          </div>

          {/* Section 3: Standalone Android APK Project in /android-apk & ZIP Download */}
          <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/25 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-950 dark:text-emerald-200">
                <Package className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Option B — Standalone Android APK Project (com.m2mai.app)</span>
              </div>
              <span className="text-[11px] font-mono font-semibold text-emerald-800 dark:text-emerald-300">
                /android-apk
              </span>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              The complete standalone Android Gradle/Kotlin APK wrapper (<code className="font-mono">/android-apk</code>) is already extracted outside in the <strong>Code</strong> section, and you can also download it as a ZIP right here. It includes full-screen WebView, Mic/Camera runtime grants, file upload, Google sign-in &amp; UPI intents, and offline fallback.
            </p>

            <div className="p-3 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-emerald-200/80 dark:border-emerald-800/70 text-[11px] text-slate-700 dark:text-slate-300 space-y-1">
              <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Code2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>How to compile your installable app-debug.apk:</span>
              </p>
              <p>
                This cloud preview container does not have Android SDK/Gradle preinstalled, so push <code className="font-mono">/android-apk</code> to GitHub and click <strong>Actions -&gt; Build Android APK</strong> (builds <code className="font-mono">app-debug.apk</code> free in ~2 minutes) or run <code className="font-mono">gradle assembleDebug</code> in Android Studio.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleDownloadApkProject}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                {downloadedZip ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {downloadedZip
                    ? 'Downloaded m2m-ai-android-apk-project.zip'
                    : 'Download Android APK Project (.zip)'}
                </span>
              </button>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Code path: /android-apk/
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
