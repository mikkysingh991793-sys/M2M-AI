import { CheckCircle2, FileWarning, Scale, ShieldCheck, X } from 'lucide-react';
import type { GamesPlatformConfig } from '../../lib/gamesFirestoreService';

interface GamesComplianceModalProps {
  open: boolean;
  onClose: () => void;
  config: GamesPlatformConfig;
}

export function GamesComplianceModal({
  open,
  onClose,
  config,
}: GamesComplianceModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101629]/75"
      role="dialog"
      aria-modal="true"
      aria-label="M2M Games Hub Legal & Compliance Disclosure"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#172038] text-[#101629] dark:text-white p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#101629]/10 dark:border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-xl bg-[#8055F7]/15 text-[#8055F7] dark:text-[#16C7DF] flex items-center justify-center shrink-0">
              <Scale className="w-5 h-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold">
                M2M Games Hub — Legal, Safety &amp; Indian Gaming Compliance
              </h2>
              <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                100% Free-to-Play Skill, Strategy &amp; Educational Entertainment Platform
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close compliance modal"
            className="p-2 rounded-lg text-[#525E7A] dark:text-[#A4ADC2] hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Zero Real-Money Gaming &amp; Zero Gambling Policy</span>
          </div>
          <ul className="text-xs text-[#101629] dark:text-[#E8ECF5] space-y-1.5 list-disc pl-5">
            <li>Strictly NO real-money games, gambling, betting, wagering, fantasy cash contests, or lotteries.</li>
            <li>Strictly NO paid tournament entry for monetary prizes, cash rewards, vouchers, or withdrawals.</li>
            <li>All leaderboards, XP levels, and achievements are purely virtual skill recognition with zero monetary value.</li>
            <li>Monetization operates strictly through policy-compliant non-intrusive ads (AdSense / AdMob).</li>
          </ul>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/10 dark:border-white/10 space-y-1.5">
            <p className="font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#16C7DF]" />
              <span>Child Safety &amp; Age Ratings</span>
            </p>
            <p className="text-[#525E7A] dark:text-[#A4ADC2]">
              Every title carries a mandatory age rating (<strong>3+</strong>, <strong>7+</strong>, <strong>12+</strong>, <strong>16+</strong>, <strong>18+</strong>). Games rated <strong>3+</strong> or tagged <strong>Kids Safe</strong> block all behavioral ad tracking and enforce non-personalized ads only.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/10 dark:border-white/10 space-y-1.5">
            <p className="font-bold flex items-center gap-1.5">
              <FileWarning className="w-4 h-4 text-[#8055F7]" />
              <span>Third-Party Isolation &amp; IP Verification</span>
            </p>
            <p className="text-[#525E7A] dark:text-[#A4ADC2]">
              External packages require developer IP declaration, automated anti-malware/anti-gambling bundle scanning, manual admin approval, and origin-isolated CSP iframe sandboxing.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/10 dark:border-white/10 text-xs space-y-1">
          <p className="font-bold">Grievance Officer &amp; Copyright / Safe-Play Takedowns</p>
          <p className="text-[#525E7A] dark:text-[#A4ADC2]">
            In accordance with Indian IT Rules &amp; safe gaming guidelines, report copyright claims, child safety concerns, or bugs directly inside any game&apos;s Report panel or write to:
          </p>
          <p className="font-mono text-[#8055F7] dark:text-[#16C7DF] pt-1">
            {config.grievanceOfficerName} · {config.grievanceOfficerEmail}
          </p>
        </div>
      </div>
    </div>
  );
}
