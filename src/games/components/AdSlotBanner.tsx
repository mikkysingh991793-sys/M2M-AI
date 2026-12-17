import { useEffect, useRef, useState } from 'react';
import { Info, ShieldAlert } from 'lucide-react';
import type { GamesPlatformConfig } from '../../lib/gamesFirestoreService';

const CONSENT_KEY = 'm2m_games_ads_consent_v1';

export type AdsConsentChoice = 'unset' | 'non_personalized' | 'personalized';

export function getStoredAdsConsent(): AdsConsentChoice {
  try {
    const val = window.localStorage.getItem(CONSENT_KEY);
    if (val === 'non_personalized' || val === 'personalized') return val;
  } catch {
    // Ignore storage access errors
  }
  return 'unset';
}

export function saveAdsConsent(choice: Exclude<AdsConsentChoice, 'unset'>) {
  try {
    window.localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // Ignore storage access errors
  }
}

interface AdSlotBannerProps {
  config: GamesPlatformConfig;
  isKidsSafe: boolean;
  placement?: 'hub_banner' | 'between_game';
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export function AdSlotBanner({
  config,
  isKidsSafe,
  placement = 'hub_banner',
}: AdSlotBannerProps) {
  const [consent, setConsent] = useState<AdsConsentChoice>(() => getStoredAdsConsent());
  const adPushedRef = useRef(false);

  const effectiveNonPersonalized =
    isKidsSafe ||
    config.kidsModeStrictNonPersonalized ||
    consent !== 'personalized';

  const hasLiveAdSense =
    config.adsEnabled &&
    /^ca-pub-\d{10,20}$/.test(config.adsensePublisherId.trim()) &&
    /^\d{6,16}$/.test(
      (placement === 'between_game'
        ? config.adsenseSlotInterstitial || config.adsenseSlotBanner
        : config.adsenseSlotBanner
      ).trim()
    );

  useEffect(() => {
    if (!hasLiveAdSense || consent === 'unset' || adPushedRef.current) return;
    const pubId = config.adsensePublisherId.trim();

    if (!document.querySelector(`script[data-m2m-adsense="${pubId}"]`)) {
      const s = document.createElement('script');
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(pubId)}`;
      s.setAttribute('data-m2m-adsense', pubId);
      document.head.appendChild(s);
    }

    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({
        params: effectiveNonPersonalized ? { google_ad_npa: '1' } : undefined,
      });
      adPushedRef.current = true;
    } catch {
      // AdSense script blocked by adblocker or offline
    }
  }, [hasLiveAdSense, consent, config.adsensePublisherId, effectiveNonPersonalized]);

  return (
    <aside
      aria-label="Advertisement slot"
      className="rounded-xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">
        <span className="font-bold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
          Advertisement · {isKidsSafe ? 'Child-Safe Non-Personalized Inventory' : 'Sponsored Free-to-Play Support'}
        </span>
        <span className="inline-flex items-center gap-1">
          <ShieldAlert className="w-3.5 h-3.5 text-emerald-500" />
          <span>No Accidental-Click Overlays · AdSense / AdMob Policy Compliant</span>
        </span>
      </div>

      {consent === 'unset' && !isKidsSafe ? (
        <div className="p-3 rounded-lg bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/10 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#525E7A] dark:text-[#A4ADC2] space-y-0.5">
            <p className="font-semibold text-[#101629] dark:text-white">
              Privacy &amp; Ad Consent Preference
            </p>
            <p>
              M2M Games Hub is 100% free via non-intrusive ads. Choose how ads are shown (Kids 3+ games always use non-personalized ads).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                saveAdsConsent('non_personalized');
                setConsent('non_personalized');
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#101629]/15 dark:border-white/15 text-xs font-semibold text-[#101629] dark:text-white hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
            >
              Non-Personalized Only
            </button>
            <button
              type="button"
              onClick={() => {
                saveAdsConsent('personalized');
                setConsent('personalized');
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg m2m-gradient-primary text-white text-xs font-semibold"
            >
              Allow Standard Ads
            </button>
          </div>
        </div>
      ) : hasLiveAdSense ? (
        <div className="min-h-[90px] flex items-center justify-center overflow-hidden rounded-lg bg-[#F6F8FC] dark:bg-[#101629]">
          <ins
            className="adsbygoogle block w-full text-center"
            style={{ display: 'block', minHeight: '90px' }}
            data-ad-client={config.adsensePublisherId.trim()}
            data-ad-slot={
              (placement === 'between_game'
                ? config.adsenseSlotInterstitial || config.adsenseSlotBanner
                : config.adsenseSlotBanner
              ).trim()
            }
            data-ad-format="auto"
            data-full-width-responsive="true"
            data-npa={effectiveNonPersonalized ? '1' : undefined}
          />
        </div>
      ) : (
        <div className="p-3 rounded-lg bg-[#F6F8FC] dark:bg-[#101629] border border-dashed border-[#101629]/18 dark:border-white/18 flex items-start gap-2.5 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
          <Info className="w-4 h-4 text-[#16C7DF] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-[#101629] dark:text-white">
              Verified Ad Inventory Slot Ready (Standby Mode)
            </p>
            <p className="mt-0.5">
              AdSense / AdMob integration is wired with {effectiveNonPersonalized ? 'strict Non-Personalized' : 'consent-checked'} rules, and awaits a live approved Publisher ID (`ca-pub-...`) &amp; Ad Unit ID in the Admin Console (`adsEnabled={String(config.adsEnabled)}`). No placeholder clickable ads are shown.
            </p>
          </div>
        </div>
      )}
    </aside>
  );
}

export function InterstitialBreakModal({
  open,
  config,
  isKidsSafe,
  onContinue,
}: {
  open: boolean;
  config: GamesPlatformConfig;
  isKidsSafe: boolean;
  onContinue: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101629]/80"
      role="dialog"
      aria-modal="true"
      aria-label="Between-game AdSense break"
    >
      <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#172038] text-white p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[#16C7DF]">
            Intermission · Free-to-Play Support
          </span>
          <button
            type="button"
            onClick={onContinue}
            className="min-h-[38px] px-4 py-1.5 rounded-lg m2m-gradient-primary text-white text-xs font-bold"
          >
            Continue to Game
          </button>
        </div>

        <AdSlotBanner config={config} isKidsSafe={isKidsSafe} placement="between_game" />
      </div>
    </div>
  );
}
