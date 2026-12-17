import { useEffect, useState } from 'react';
import { ShieldCheck, Terminal } from 'lucide-react';

interface SandboxedGameFrameProps {
  gameId: string;
  title: string;
  launchUrl?: string;
  onScoreReported?: (score: number, level: number) => void;
}

export function SandboxedGameFrame({
  gameId,
  title,
  launchUrl,
  onScoreReported,
}: SandboxedGameFrameProps) {
  const [lastScoreMsg, setLastScoreMsg] = useState<string | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        type?: string;
        gameId?: string;
        score?: unknown;
        level?: unknown;
      };
      if (!data || data.type !== 'M2M_SANDBOX_SCORE' || data.gameId !== gameId) return;
      const numericScore = Math.max(0, Math.min(100_000_000, Math.trunc(Number(data.score) || 0)));
      const numericLevel = Math.max(1, Math.min(1000, Math.trunc(Number(data.level) || 1)));
      setLastScoreMsg(`Sandbox reported verified score: ${numericScore} (Level ${numericLevel})`);
      onScoreReported?.(numericScore, numericLevel);
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [gameId, onScoreReported]);

  const params = new URLSearchParams({
    gameId,
    title,
    ...(launchUrl ? { launchUrl } : {}),
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#101629] border border-[#16C7DF]/30 text-xs text-[#A4ADC2]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#16C7DF]">
          <ShieldCheck className="w-4 h-4" />
          <span>Origin-Isolated Sandbox Container (No Auth / Cookie Access)</span>
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-[11px]">
          <Terminal className="w-3.5 h-3.5 text-[#8055F7]" />
          <span>CSP Sandbox Active</span>
        </span>
      </div>

      <div className="rounded-2xl overflow-hidden border border-[#8055F7]/35 bg-[#0D1326] shadow-2xl">
        <iframe
          title={`${title} Isolated Runtime`}
          src={`/sandbox-game-runner.html?${params.toString()}`}
          sandbox="allow-scripts allow-pointer-lock"
          referrerPolicy="no-referrer"
          className="w-full h-[460px] sm:h-[520px] border-0"
        />
      </div>

      {lastScoreMsg && (
        <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          {lastScoreMsg}
        </p>
      )}
    </div>
  );
}
