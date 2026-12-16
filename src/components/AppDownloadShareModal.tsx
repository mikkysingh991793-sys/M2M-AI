import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Gift,
  Loader2,
  Monitor,
  Package,
  QrCode,
  Send,
  Share2,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useAuth } from '../context/AuthContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  downloadStandaloneM2mAndroidApkZip,
  downloadStandaloneM2mIosProjectZip,
  M2M_PUBLIC_APP_URL,
} from '../lib/androidApkExporter';
import {
  claimFiveReferralDailyCredits,
  incrementReferralShareCount,
} from '../lib/firestoreService';

interface AppDownloadShareModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const REFERRAL_TARGET = 5;

export function AppDownloadShareModal({ isOpen, onClose }: AppDownloadShareModalProps) {
  const { firebaseUser, userProfile, isVerified } = useAuth();
  const { canInstall, isInstalled, installPlatform, promptInstall } = usePWAInstall();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedRefUrl, setCopiedRefUrl] = useState(false);
  const [downloadedZip, setDownloadedZip] = useState(false);
  const [downloadedIosZip, setDownloadedIosZip] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const [friendNameInput, setFriendNameInput] = useState('');
  const [sharedFriends, setSharedFriends] = useState<string[]>([]);
  const [referralBusy, setReferralBusy] = useState(false);
  const [referralMessage, setReferralMessage] = useState<{
    text: string;
    tone: 'success' | 'error' | 'info';
  } | null>(null);

  const activeOrigin =
    typeof window !== 'undefined' &&
    window.location.origin.startsWith('https://') &&
    !window.location.hostname.includes('localhost')
      ? window.location.origin
      : M2M_PUBLIC_APP_URL;

  const isRunningOnPublishedUrl =
    typeof window !== 'undefined' && window.location.origin === M2M_PUBLIC_APP_URL;

  const [shareUrlMode, setShareUrlMode] = useState<'published' | 'current'>(
    isRunningOnPublishedUrl || activeOrigin === M2M_PUBLIC_APP_URL ? 'published' : 'current'
  );

  const baseShareUrl =
    shareUrlMode === 'current' && activeOrigin ? activeOrigin : M2M_PUBLIC_APP_URL;
  const referralUrl = useMemo(() => {
    const uid = userProfile?.uid || firebaseUser?.uid;
    return uid ? `${baseShareUrl}/?ref=${encodeURIComponent(uid)}` : baseShareUrl;
  }, [baseShareUrl, firebaseUser?.uid, userProfile?.uid]);

  const storageKey = firebaseUser?.uid
    ? `m2m_shared_friends_${firebaseUser.uid}`
    : 'm2m_shared_friends_guest';

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setSharedFriends(
            parsed.filter((item): item is string => typeof item === 'string').slice(0, 10)
          );
          return;
        }
      }
      setSharedFriends([]);
    } catch {
      setSharedFriends([]);
    }
  }, [storageKey, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    void QRCode.toDataURL(referralUrl, {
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
  }, [isOpen, referralUrl]);

  if (!isOpen) return null;

  const referralCount = Math.max(0, userProfile?.referralCount ?? sharedFriends.length);
  const completedCount = Math.min(REFERRAL_TARGET, referralCount);
  const progressPct = Math.round((completedCount / REFERRAL_TARGET) * 100);
  const rewardClaimed = Boolean(userProfile?.referralRewardClaimed);
  const canClaimReward =
    Boolean(firebaseUser && isVerified && userProfile) &&
    referralCount >= REFERRAL_TARGET &&
    !rewardClaimed;

  const saveSharedFriendLabel = (label: string) => {
    const clean = label.trim().slice(0, 60);
    if (!clean) return;
    const next = [...sharedFriends, clean].slice(-10);
    setSharedFriends(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  };

  const recordPersonShare = async (personLabel: string) => {
    if (!firebaseUser || !isVerified || !userProfile) {
      setReferralMessage({
        text: 'Sign in with a verified account to track your 5 referrals and earn +5 daily task credits.',
        tone: 'info',
      });
      return;
    }

    const cleanLabel =
      personLabel.trim() || `Person #${Math.min(REFERRAL_TARGET + 5, referralCount + 1)}`;

    if (
      sharedFriends.some((f) => f.toLowerCase() === cleanLabel.toLowerCase()) &&
      personLabel.trim().length > 0
    ) {
      setReferralMessage({
        text: `"${cleanLabel}" is already counted. Share with a different person to reach 5/5!`,
        tone: 'info',
      });
      return;
    }

    setReferralBusy(true);
    setReferralMessage(null);
    try {
      const updatedCount = await incrementReferralShareCount(userProfile.uid);
      saveSharedFriendLabel(cleanLabel);
      setFriendNameInput('');

      if (updatedCount >= REFERRAL_TARGET && !rewardClaimed) {
        const newLimit = await claimFiveReferralDailyCredits(userProfile.uid);
        setReferralMessage({
          text: `5/5 referrals reached! +5 Free Daily Task Credits added to your plan (Daily limit is now ${newLimit}).`,
          tone: 'success',
        });
      } else {
        const remaining = Math.max(0, REFERRAL_TARGET - updatedCount);
        setReferralMessage({
          text:
            remaining > 0
              ? `Shared with "${cleanLabel}" (${updatedCount}/5). Refer ${remaining} more ${
                  remaining === 1 ? 'person' : 'people'
                } to unlock +5 daily credits.`
              : 'All 5 referrals completed!',
          tone: 'success',
        });
      }
    } catch (err) {
      setReferralMessage({
        text: err instanceof Error ? err.message : 'Unable to save referral progress.',
        tone: 'error',
      });
    } finally {
      setReferralBusy(false);
    }
  };

  const handleClaimBonus = async () => {
    if (!firebaseUser || !isVerified || !userProfile) return;
    setReferralBusy(true);
    setReferralMessage(null);
    try {
      const newLimit = await claimFiveReferralDailyCredits(userProfile.uid);
      setReferralMessage({
        text: `Success! +5 Free Daily Task Credits activated. Your plan limit is now ${newLimit}/day.`,
        tone: 'success',
      });
    } catch (err) {
      setReferralMessage({
        text: err instanceof Error ? err.message : 'Could not activate bonus credits yet.',
        tone: 'error',
      });
    } finally {
      setReferralBusy(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(baseShareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      setShareNote('Copy the public URL above manually.');
    }
  };

  const handleCopyReferralLink = async () => {
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopiedRefUrl(true);
      setTimeout(() => setCopiedRefUrl(false), 1800);
    } catch {
      setReferralMessage({
        text: 'Copy your referral link from the box above.',
        tone: 'info',
      });
    }
  };

  const handleNativeShare = async () => {
    setShareNote(null);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'M2M AI — Standalone App',
          text: 'Try M2M AI (Music & Beats DAW, ULTRON Voice, Image Studio, Browser & Workspace):',
          url: referralUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyLink();
    setShareNote('Public app link copied — paste in WhatsApp, Telegram, or any chat to share.');
  };

  const handleShareWithPerson = async () => {
    const shareText = `Join me on M2M AI! AI Chat, Study, Music DAW, Browser & Workspace: ${referralUrl}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: 'M2M AI Invite',
          text: shareText,
          url: referralUrl,
        });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      }
    } catch {
      // User may have canceled OS sheet or clipboard wasn't needed
    }
    await recordPersonShare(friendNameInput);
  };

  const handleDownloadApkProject = () => {
    downloadStandaloneM2mAndroidApkZip(baseShareUrl);
    setDownloadedZip(true);
    setTimeout(() => setDownloadedZip(false), 2600);
  };

  const handleDownloadIosProject = () => {
    downloadStandaloneM2mIosProjectZip(baseShareUrl);
    setDownloadedIosZip(true);
    setTimeout(() => setDownloadedIosZip(false), 2600);
  };

  const whatsappInviteHref = `https://wa.me/?text=${encodeURIComponent(
    `Try M2M AI — AI Study, Music & Beats Studio, Image & Video Tools, Web Browser & Workspace: ${referralUrl}`
  )}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#101629]/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-download-share-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#172038] shadow-2xl">
        <div className="sticky top-0 z-10 px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#101629]/95 backdrop-blur-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg m2m-gradient-primary text-white flex items-center justify-center shrink-0 shadow-sm">
              <Smartphone className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="app-download-share-title"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate"
              >
                M2M AI Phone App, Android APK, iOS &amp; Share
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Test on Android &amp; iPhone immediately, download APK/iOS projects, or refer friends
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
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F4F6FB] dark:bg-[#101629] grid sm:grid-cols-[1fr_140px] gap-4 items-center">
            <div className="space-y-2.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                  <Share2 className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF] shrink-0" />
                  <span>Public App Link (Share Anywhere)</span>
                </div>
                {activeOrigin !== M2M_PUBLIC_APP_URL && (
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#202B42] p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setShareUrlMode('published')}
                      className={`px-2 py-1 rounded-md transition-colors ${
                        shareUrlMode === 'published'
                          ? 'bg-[#8055F7] text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Published URL
                    </button>
                    <button
                      type="button"
                      onClick={() => setShareUrlMode('current')}
                      className={`px-2 py-1 rounded-md transition-colors ${
                        shareUrlMode === 'current'
                          ? 'bg-[#8055F7] text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Current Origin
                    </button>
                  </div>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Share this link or QR code to open M2M AI and install it as a standalone phone app. If the <code className="font-mono">ais-pre-...</code> link shows HTTP 404 on external phones, click <strong>Publish</strong> in AI Studio first to put the live public URL online.
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={baseShareUrl}
                  aria-label="Public M2M AI URL"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#202B42] text-xs font-mono text-slate-800 dark:text-slate-200"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#202B42] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0"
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg m2m-gradient-primary hover:opacity-95 text-white text-xs font-semibold whitespace-nowrap shadow-sm transition-opacity"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share Link Publicly</span>
                </button>
                <a
                  href={baseShareUrl}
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

          {/* Section 1B (Inside Public Share): Share & Refer 5 People -> +5 Free Daily Task Credits */}
          <div className="p-4 rounded-xl border-2 border-amber-300/80 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/25 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                  <Gift className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    Share &amp; Refer 5 People — Earn +5 Free Daily Task Credits
                  </h3>
                  <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed mt-0.5">
                    Refer &amp; share M2M AI with <strong>5 people</strong> to unlock{' '}
                    <strong>+5 free daily limit task credits</strong> permanently added to your plan account.
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 tabular-nums shrink-0">
                {completedCount} / {REFERRAL_TARGET} Referred
              </span>
            </div>

            {/* 5-Step Progress Bar & Milestones */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-full rounded-full bg-amber-200/70 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    completedCount >= REFERRAL_TARGET
                      ? 'bg-emerald-600 dark:bg-emerald-500'
                      : 'bg-amber-500'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="grid grid-cols-5 gap-1.5 pt-1">
                {[1, 2, 3, 4, 5].map((step) => {
                  const done = completedCount >= step;
                  return (
                    <div
                      key={step}
                      className={`px-2 py-1 rounded-md text-center text-[10px] font-bold border ${
                        done
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white/80 dark:bg-slate-900/80 text-slate-500 dark:text-slate-400 border-amber-200 dark:border-slate-700'
                      }`}
                    >
                      {done ? `Person ${step} ✓` : `Person ${step}`}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Personal Referral URL */}
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Your Personal Referral Share Link
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={referralUrl}
                  aria-label="Personal M2M AI Referral Link"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-amber-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-800 dark:text-slate-200"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyReferralLink()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-amber-100/60 dark:hover:bg-slate-800 text-xs font-semibold shrink-0"
                >
                  {copiedRefUrl ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedRefUrl ? 'Copied' : 'Copy Ref'}</span>
                </button>
              </div>
            </div>

            {/* Refer a Friend Input + Action Buttons */}
            {!rewardClaimed ? (
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={friendNameInput}
                    onChange={(e) => setFriendNameInput(e.target.value)}
                    placeholder="Friend name or contact (e.g. Rahul, Priya)..."
                    maxLength={60}
                    aria-label="Friend name or contact for referral"
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-amber-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={referralBusy}
                      onClick={() => void handleShareWithPerson()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap"
                    >
                      {referralBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>Share &amp; Count ({completedCount}/5)</span>
                    </button>

                    <a
                      href={whatsappInviteHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        if (!referralBusy) {
                          void recordPersonShare(friendNameInput || `WhatsApp Invite #${referralCount + 1}`);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>WhatsApp Share</span>
                    </a>
                  </div>
                </div>

                {canClaimReward && (
                  <button
                    type="button"
                    disabled={referralBusy}
                    onClick={() => void handleClaimBonus()}
                    className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm"
                  >
                    <Gift className="w-4 h-4" />
                    <span>Unlock &amp; Add +5 Free Daily Task Credits Now</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Unlocked! +5 Free Daily Limit Task Credits are active in your plan account (Current daily limit:{' '}
                    {userProfile?.dailyLimit ?? 30}/day).
                  </span>
                </div>
              </div>
            )}

            {sharedFriends.length > 0 && (
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Referred people: {sharedFriends.slice(-5).join(', ')}
              </p>
            )}

            {referralMessage && (
              <p
                className={`text-xs font-medium ${
                  referralMessage.tone === 'success'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : referralMessage.tone === 'error'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-amber-800 dark:text-amber-300'
                }`}
              >
                {referralMessage.text}
              </p>
            )}
          </div>

          {/* Section 2: Instant Phone Testing (No Browser Chrome) */}
          <div className="p-4 rounded-xl border border-[#8055F7]/25 dark:border-[#8055F7]/30 bg-[#8055F7]/5 dark:bg-[#202B42]/70 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <Monitor className="w-4 h-4 text-[#8055F7] dark:text-[#16C7DF] shrink-0" />
                <span>Option A — Instant Phone Testing (Android &amp; iOS, Zero Build)</span>
              </div>
              {isInstalled ? (
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Running Standalone
                </span>
              ) : null}
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              Test M2M AI on your phone right now with full background playback, ULTRON mic, and no Chrome/Safari toolbars:
            </p>
            <div className="grid sm:grid-cols-2 gap-2 text-[11px]">
              <div className="p-2.5 rounded-lg bg-white/90 dark:bg-[#101629]/80 border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-300">
                <span className="font-bold text-slate-900 dark:text-white block mb-0.5">
                  Android Phone (Chrome)
                </span>
                Open the link above -&gt; tap <strong>⋮ Menu -&gt; Install app</strong> (or tap Install below).
              </div>
              <div className="p-2.5 rounded-lg bg-white/90 dark:bg-[#101629]/80 border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-300">
                <span className="font-bold text-slate-900 dark:text-white block mb-0.5">
                  iPhone / iPad (Safari)
                </span>
                Open the link above in Safari -&gt; tap <strong>Share -&gt; Add to Home Screen</strong>.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {canInstall && (
                <button
                  type="button"
                  onClick={() => void promptInstall()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg m2m-gradient-primary hover:opacity-95 text-white text-xs font-semibold shadow-sm transition-opacity"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Install Standalone App Now</span>
                </button>
              )}
              <span className="text-[11px] text-slate-600 dark:text-slate-400">
                {installPlatform === 'ios'
                  ? 'Detected iOS Safari: Share -> Add to Home Screen'
                  : 'QR scan above also opens this page directly on your phone.'}
              </span>
            </div>
          </div>

          {/* Section 3: Native Android APK (/android-apk) & iOS IPA (/ios-app) Projects */}
          <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/25 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-950 dark:text-emerald-200">
                <Package className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Option B — Native Android APK &amp; iOS Projects (com.m2mai.app)</span>
              </div>
              <span className="text-[11px] font-mono font-semibold text-emerald-800 dark:text-emerald-300">
                /android-apk &amp; /ios-app
              </span>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              Complete native source projects are placed in the <strong>Code</strong> section (<code className="font-mono">/android-apk</code> for Kotlin/Gradle Android APK and <code className="font-mono">/ios-app</code> for SwiftUI/WKWebView iOS IPA) with background audio, mic/camera/location permissions, file chooser, and offline fallback.
            </p>

            <div className="p-3 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-emerald-200/80 dark:border-emerald-800/70 text-[11px] text-slate-700 dark:text-slate-300 space-y-1">
              <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Code2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Why compiled .apk / .ipa files are built outside the preview sandbox:</span>
              </p>
              <p>
                This cloud Linux web container does not include Android SDK/Gradle or macOS Xcode, so binary <code className="font-mono">.apk</code> and <code className="font-mono">.ipa</code> files cannot be compiled inside this sandbox. Download a project ZIP below (or copy <code className="font-mono">/android-apk</code> / <code className="font-mono">/ios-app</code> from Code) to GitHub and run the included <strong>Actions</strong> workflow (<code className="font-mono">app-debug.apk</code> on Ubuntu, <code className="font-mono">M2MAI-unsigned.ipa</code> on macOS), or open in Android Studio / Xcode.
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
                    ? 'Downloaded Android APK (.zip)'
                    : 'Download Android APK Project (.zip)'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleDownloadIosProject}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold border border-slate-700"
              >
                {downloadedIosZip ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {downloadedIosZip
                    ? 'Downloaded iOS Project (.zip)'
                    : 'Download iOS App Project (.zip)'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
