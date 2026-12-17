import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Flag,
  Loader2,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Star,
  Trophy,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  NON_MONETARY_ACHIEVEMENTS,
  engineDisplayLabel,
  type GamesHubItem,
} from '../gamesCatalog';
import {
  fetchGameLeaderboard,
  recordUserGameSessionResult,
  submitGameReport,
  toggleUserGameFavorite,
  type GameLeaderboardRecord,
  type GameReportRecord,
  type GamesPlatformConfig,
  type UserGameProgressRecord,
} from '../../lib/gamesFirestoreService';
import type { PhaserMode } from '../engines/PhaserGameStage';
import type { ThreeMode } from '../engines/ThreeRacingGame';
import type { MultiplayerMode } from '../engines/MultiplayerChessArena';
import { AdSlotBanner } from './AdSlotBanner';

const PhaserGameStage = lazy(() =>
  import('../engines/PhaserGameStage').then((m) => ({ default: m.PhaserGameStage }))
);
const ThreeRacingGame = lazy(() =>
  import('../engines/ThreeRacingGame').then((m) => ({ default: m.ThreeRacingGame }))
);
const MultiplayerChessArena = lazy(() =>
  import('../engines/MultiplayerChessArena').then((m) => ({ default: m.MultiplayerChessArena }))
);
const SandboxedGameFrame = lazy(() =>
  import('../engines/SandboxedGameFrame').then((m) => ({ default: m.SandboxedGameFrame }))
);

interface GamePlayerViewProps {
  game: GamesHubItem;
  config: GamesPlatformConfig;
  userProgress?: UserGameProgressRecord;
  onBack: () => void;
  onProgressUpdated: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

export function GamePlayerView({
  game,
  config,
  userProgress,
  onBack,
  onProgressUpdated,
  onOpenAuth,
}: GamePlayerViewProps) {
  const { firebaseUser, userProfile, isVerified } = useAuth();
  const [leaderboard, setLeaderboard] = useState<GameLeaderboardRecord[]>([]);
  const [lbLoading, setLbLoading] = useState(true);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [theaterMode, setTheaterMode] = useState(false);
  const [isFavorite, setIsFavorite] = useState(Boolean(userProgress?.isFavorite));

  // Report / Feedback state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<GameReportRecord['reason']>('bug');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportDone, setReportDone] = useState<string | null>(null);

  const sessionTokenRef = useRef<string | null>(null);
  sessionTokenRef.current = sessionToken;

  useEffect(() => {
    setIsFavorite(Boolean(userProgress?.isFavorite));
  }, [userProgress?.isFavorite, game.id]);

  const loadLeaderboard = useCallback(async () => {
    setLbLoading(true);
    try {
      const rows = await fetchGameLeaderboard(game.id);
      setLeaderboard(rows);
    } catch {
      setLeaderboard([]);
    } finally {
      setLbLoading(false);
    }
  }, [game.id]);

  const issueNewSession = useCallback(async () => {
    try {
      const res = await fetch('/api/games/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: game.id,
          uid: firebaseUser?.uid || 'guest',
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { token?: string };
        setSessionToken(data.token || null);
      }
    } catch {
      setSessionToken(null);
    }
  }, [game.id, firebaseUser?.uid]);

  useEffect(() => {
    void loadLeaderboard();
    void issueNewSession();
  }, [loadLeaderboard, issueNewSession]);

  const handleGameComplete = useCallback(
    async (score: number, levelReached: number, modeUsed: 'single' | 'multiplayer' = 'single') => {
      if (!firebaseUser || !isVerified) {
        setSaveNotice(`Scored ${score.toLocaleString()}! Sign in free to record scores & unlock achievements.`);
        return;
      }

      try {
        let verifiedScore = Math.max(0, Math.trunc(score));
        if (sessionTokenRef.current) {
          const idToken = await firebaseUser.getIdToken();
          const verifyRes = await fetch('/api/games/verify-score', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              token: sessionTokenRef.current,
              gameId: game.id,
              score: verifiedScore,
              levelReached,
            }),
          });
          if (verifyRes.ok) {
            const payload = (await verifyRes.json()) as { score?: number };
            if (typeof payload.score === 'number') {
              verifiedScore = payload.score;
            }
          }
        }

        const result = await recordUserGameSessionResult({
          userId: firebaseUser.uid,
          displayName: userProfile?.displayName || firebaseUser.email?.split('@')[0] || 'Player',
          gameId: game.id,
          gameTitle: game.title,
          score: verifiedScore,
          levelReached,
          mode: modeUsed,
        });

        setSaveNotice(
          `Verified score ${verifiedScore.toLocaleString()} saved! Personal best: ${result.bestScore.toLocaleString()}.`
        );
        onProgressUpdated();
        void loadLeaderboard();
        void issueNewSession();
      } catch (err) {
        setSaveNotice(err instanceof Error ? err.message : 'Unable to save score right now.');
      }
    },
    [firebaseUser, isVerified, game.id, game.title, userProfile?.displayName, onProgressUpdated, loadLeaderboard, issueNewSession]
  );

  const handleToggleFavorite = async () => {
    if (!firebaseUser || !isVerified) {
      onOpenAuth('login');
      return;
    }
    const next = !isFavorite;
    setIsFavorite(next);
    try {
      await toggleUserGameFavorite({
        userId: firebaseUser.uid,
        gameId: game.id,
        gameTitle: game.title,
        nextFavorite: next,
      });
      onProgressUpdated();
    } catch {
      setIsFavorite(!next);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified) {
      onOpenAuth('login');
      return;
    }
    if (reportDetails.trim().length < 6) return;
    setReportBusy(true);
    try {
      await submitGameReport({
        gameId: game.id,
        gameTitle: game.title,
        reporterUid: firebaseUser.uid,
        reporterEmail: firebaseUser.email || 'user@m2mai.app',
        reason: reportReason,
        details: reportDetails.trim(),
      });
      setReportDone('Report logged and queued for M2M Admin moderation review.');
      setReportDetails('');
    } catch (err) {
      setReportDone(err instanceof Error ? err.message : 'Failed to submit report.');
    } finally {
      setReportBusy(false);
    }
  };

  const unlockedSet = new Set(
    (userProgress?.achievementsCsv || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );

  const renderEngine = () => {
    if (game.engine === 'phaser') {
      const mode: PhaserMode =
        game.builtInKey === 'phaser_vault' ||
        game.builtInKey === 'phaser_kids_hop' ||
        game.builtInKey === 'edu_math' ||
        game.builtInKey === 'puzzle_matrix'
          ? game.builtInKey
          : 'phaser_starblaster';
      return (
        <PhaserGameStage
          mode={mode}
          onGameOver={(finalScore, lvl) => void handleGameComplete(finalScore, lvl, 'single')}
        />
      );
    }

    if (game.engine === 'threejs') {
      const mode: ThreeMode =
        game.builtInKey === 'threejs_flight' ? 'threejs_flight' : 'threejs_racer';
      return (
        <ThreeRacingGame
          mode={mode}
          onGameOver={(finalScore, lvl) => void handleGameComplete(finalScore, lvl, 'single')}
        />
      );
    }

    if (game.engine === 'websocket_multiplayer') {
      const mode: MultiplayerMode =
        game.builtInKey === 'ws_pong' ? 'ws_pong' : 'ws_chess';
      return (
        <MultiplayerChessArena
          mode={mode}
          playerName={userProfile?.displayName || firebaseUser?.email?.split('@')[0] || 'Player'}
          onGameOver={(finalScore, lvl, used) => void handleGameComplete(finalScore, lvl, used)}
        />
      );
    }

    return (
      <SandboxedGameFrame
        gameId={game.id}
        title={game.title}
        launchUrl={game.launchUrl}
        onScoreReported={(score, lvl) => void handleGameComplete(score, lvl, 'single')}
      />
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Player Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#101629]/12 dark:border-white/12 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All Games</span>
          </button>

          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-xl font-bold text-[#101629] dark:text-white truncate">
              {game.title}
            </h2>
            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] truncate">
              {game.developerName} · {engineDisplayLabel(game.engine)} · Rated {game.ageRating} · {game.platforms}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleToggleFavorite()}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              isFavorite
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                : 'border-[#101629]/12 dark:border-white/12 text-[#525E7A] dark:text-[#A4ADC2]'
            }`}
          >
            <Star className={`w-4 h-4 ${isFavorite ? 'fill-amber-400' : ''}`} />
            <span>{isFavorite ? 'Favorited' : 'Favorite'}</span>
          </button>

          <button
            type="button"
            onClick={() => setTheaterMode((v) => !v)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#101629]/12 dark:border-white/12 text-xs font-semibold inline-flex items-center gap-1.5 text-[#525E7A] dark:text-[#A4ADC2]"
          >
            {theaterMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{theaterMode ? 'Standard' : 'Theater'}</span>
          </button>

          <button
            type="button"
            onClick={() => setReportOpen((o) => !o)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#101629]/12 dark:border-white/12 text-xs font-semibold inline-flex items-center gap-1.5 text-[#525E7A] dark:text-[#A4ADC2] hover:text-rose-500"
          >
            <Flag className="w-4 h-4" />
            <span>Report / Support</span>
          </button>
        </div>
      </div>

      {/* Main Stage + Right Info/Leaderboard Rail */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className={`${theaterMode ? 'lg:col-span-12' : 'lg:col-span-8'} space-y-4`}>
          <Suspense
            fallback={
              <div className="h-[380px] rounded-2xl border border-[#16C7DF]/30 bg-[#101629] text-white flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-6 h-6 animate-spin text-[#16C7DF]" />
                <p className="text-xs text-[#A4ADC2]">Initializing {engineDisplayLabel(game.engine)} engine...</p>
              </div>
            }
          >
            {renderEngine()}
          </Suspense>

          {saveNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{saveNotice}</span>
              </span>
              {(!firebaseUser || !isVerified) && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-3 py-1.5 rounded-lg m2m-gradient-primary text-white text-xs font-bold shrink-0"
                >
                  Sign In Free
                </button>
              )}
            </div>
          )}

          {/* Controls & Compliance Notice */}
          <div className="rounded-xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-4 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[#101629] dark:text-white">Controls &amp; Overview</span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>100% Free Skill Play · Zero Real-Money Stakes</span>
              </span>
            </div>
            <p className="font-mono text-[11px] text-[#8055F7] dark:text-[#16C7DF]">{game.controlsHint}</p>
            <p className="text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">{game.description}</p>
          </div>

          {/* Non-intrusive AdSense / AdMob Slot placed BELOW gameplay, never near controls */}
          <AdSlotBanner
            config={config}
            isKidsSafe={game.isKidsSafe || game.ageRating === '3+'}
            placement="hub_banner"
          />

          {/* Report / Support Form */}
          {reportOpen && (
            <form
              onSubmit={(e) => void handleSubmitReport(e)}
              className="rounded-xl border border-rose-500/30 bg-white dark:bg-[#172038] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#101629] dark:text-white">
                  Report Issue, Copyright/IP Claim, or Player Feedback
                </h3>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value as GameReportRecord['reason'])}
                  className="min-h-[40px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629] text-xs text-[#101629] dark:text-white"
                >
                  <option value="bug">Gameplay Bug / Performance</option>
                  <option value="child_safety">Child Safety / Age Rating Concern</option>
                  <option value="copyright_ip">Copyright / IP Infringement</option>
                  <option value="security_malware">Security / Suspicious Behavior</option>
                  <option value="inappropriate_content">Inappropriate Content</option>
                  <option value="support_feedback">General Feedback / Support</option>
                </select>
                <input
                  type="text"
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Describe the issue clearly (min 6 characters)..."
                  required
                  minLength={6}
                  className="min-h-[40px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629] text-xs text-[#101629] dark:text-white"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                {reportDone ? (
                  <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{reportDone}</p>
                ) : (
                  <span className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">
                    Reviewed by authorized M2M administrators.
                  </span>
                )}
                <button
                  type="submit"
                  disabled={reportBusy}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-60"
                >
                  {reportBusy ? 'Submitting...' : 'Submit Report'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Real Leaderboard & Non-Monetary Achievements */}
        <div className={`${theaterMode ? 'lg:col-span-12 grid md:grid-cols-2 gap-4' : 'lg:col-span-4 space-y-4'}`}>
          <section className="rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2 text-[#101629] dark:text-white">
                <Trophy className="w-4 h-4 text-[#16C7DF]" />
                <span>Verified Leaderboard</span>
              </h3>
              <span className="text-[11px] font-mono text-[#525E7A] dark:text-[#A4ADC2]">
                Top {leaderboard.length}
              </span>
            </div>

            {lbLoading ? (
              <div className="space-y-2 animate-pulse">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-9 rounded-lg bg-[#E8ECF5] dark:bg-[#202B42]" />
                ))}
              </div>
            ) : leaderboard.length === 0 ? (
              <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2] py-3">
                No verified scores recorded yet for this title. Complete a run while signed in to set #1!
              </p>
            ) : (
              <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
                {leaderboard.map((row, index) => (
                  <div
                    key={row.uid}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 text-center font-mono font-bold text-[#8055F7] dark:text-[#16C7DF]">
                        #{index + 1}
                      </span>
                      <span className="font-semibold truncate text-[#101629] dark:text-white">
                        {row.displayName}
                      </span>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-[#16C7DF] shrink-0">
                      {row.score.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2 text-[#101629] dark:text-white">
                <Award className="w-4 h-4 text-[#8055F7]" />
                <span>Skill Achievements (Non-Monetary)</span>
              </h3>
              {userProgress && (
                <span className="text-[11px] font-mono text-[#16C7DF]">
                  Best: {userProgress.bestScore.toLocaleString()}
                </span>
              )}
            </div>

            <div className="space-y-2">
              {NON_MONETARY_ACHIEVEMENTS.map((ach) => {
                const earned = unlockedSet.has(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`p-2.5 rounded-xl border text-xs flex items-start justify-between gap-2 ${
                      earned
                        ? 'border-emerald-500/35 bg-emerald-500/10'
                        : 'border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#101629]'
                    }`}
                  >
                    <div>
                      <p className="font-bold text-[#101629] dark:text-white">{ach.title}</p>
                      <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">{ach.description}</p>
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase shrink-0 ${
                        earned ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#525E7A] dark:text-[#A4ADC2]'
                      }`}
                    >
                      {earned ? 'Unlocked' : 'Locked'}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
