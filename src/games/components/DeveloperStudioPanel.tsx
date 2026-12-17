import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  FileArchive,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  GAME_CATEGORIES,
  type AgeRating,
  type GameCategoryId,
  type GameEngineType,
  type GamesHubItem,
} from '../gamesCatalog';
import {
  fetchDeveloperProfile,
  fetchDeveloperSubmissions,
  registerOrUpdateDeveloperProfile,
  submitGameForAdminReview,
  type DeveloperProfileRecord,
  type GameSubmissionRecord,
} from '../../lib/gamesFirestoreService';

interface DeveloperStudioPanelProps {
  publishedCatalog: GamesHubItem[];
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

const PLATFORM_OPTIONS = ['Web', 'Android', 'iOS', 'Windows PC'] as const;

export function DeveloperStudioPanel({
  publishedCatalog,
  onOpenAuth,
}: DeveloperStudioPanelProps) {
  const { firebaseUser, isVerified } = useAuth();
  const [profile, setProfile] = useState<DeveloperProfileRecord | null>(null);
  const [submissions, setSubmissions] = useState<GameSubmissionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Registration form
  const [studioName, setStudioName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [regAgreement, setRegAgreement] = useState(false);
  const [regNoGambling, setRegNoGambling] = useState(false);
  const [regBusy, setRegBusy] = useState(false);

  // Game Submission form
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<GameCategoryId>('2d');
  const [engine, setEngine] = useState<GameEngineType>('html5_sandbox');
  const [ageRating, setAgeRating] = useState<AgeRating>('7+');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['Web', 'Android', 'iOS', 'Windows PC']);
  const [thumbnailUrl, setThumbnailUrl] = useState('/src/assets/images/games_hub_hero_1797509670721.jpg');
  const [packageUrl, setPackageUrl] = useState('');
  const [packageFileName, setPackageFileName] = useState('');
  const [packageSizeBytes, setPackageSizeBytes] = useState(0);
  const [packageSample, setPackageSample] = useState('');
  const [scanResult, setScanResult] = useState<{
    safe: boolean;
    scanStatus: 'passed' | 'flagged';
    sha256: string;
    summary: string;
  } | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [ipDeclared, setIpDeclared] = useState(false);
  const [noGamblingDeclared, setNoGamblingDeclared] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);

  const loadDeveloperData = useCallback(async () => {
    if (!firebaseUser || !isVerified) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [devProf, subs] = await Promise.all([
        fetchDeveloperProfile(firebaseUser.uid),
        fetchDeveloperSubmissions(firebaseUser.uid),
      ]);
      setProfile(devProf);
      setSubmissions(subs);
      if (devProf) {
        setStudioName(devProf.studioName);
        setContactEmail(devProf.contactEmail);
        setWebsiteUrl(devProf.websiteUrl || '');
      } else if (firebaseUser.email) {
        setContactEmail(firebaseUser.email);
      }
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to load developer studio records.',
      });
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, isVerified]);

  useEffect(() => {
    void loadDeveloperData();
  }, [loadDeveloperData]);

  const handleRegisterStudio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!regAgreement || !regNoGambling) {
      setStatusMsg({
        kind: 'err',
        text: 'You must accept the Developer Agreement and No-Real-Money Gaming Pledge.',
      });
      return;
    }
    setRegBusy(true);
    setStatusMsg(null);
    try {
      const saved = await registerOrUpdateDeveloperProfile({
        uid: firebaseUser.uid,
        studioName,
        contactEmail,
        websiteUrl,
      });
      setProfile(saved);
      setStatusMsg({
        kind: 'ok',
        text: 'Developer studio registered! You can now submit packages for security scanning and Admin approval.',
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to register developer studio.',
      });
    } finally {
      setRegBusy(false);
    }
  };

  const handlePackageFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPackageFileName(file.name);
    setPackageSizeBytes(file.size);
    setScanResult(null);

    try {
      const sliceText = await file.slice(0, 65000).text();
      setPackageSample(sliceText);
      await runBundleScan(file.name, file.size, sliceText);
    } catch {
      await runBundleScan(file.name, file.size, '');
    }
  };

  const runBundleScan = async (
    fileNameArg = packageFileName || 'bundle.html',
    sizeArg = packageSizeBytes || 2048,
    sampleArg = packageSample
  ) => {
    if (!firebaseUser) return;
    setScanBusy(true);
    setStatusMsg(null);
    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch('/api/games/scan-package', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fileName: fileNameArg,
          sizeBytes: sizeArg,
          title,
          description,
          packageUrl: packageUrl.trim() || undefined,
          contentSample: sampleArg,
        }),
      });
      const data = (await res.json()) as {
        safe: boolean;
        scanStatus: 'passed' | 'flagged';
        sha256: string;
        summary: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Security scan failed.');
      }
      setScanResult({
        safe: data.safe,
        scanStatus: data.scanStatus,
        sha256: data.sha256,
        summary: data.summary,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to complete automated security scan.',
      });
    } finally {
      setScanBusy(false);
    }
  };

  const handleSubmitGame = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (!ipDeclared || !noGamblingDeclared) {
      setStatusMsg({
        kind: 'err',
        text: 'Please confirm both IP ownership and 100% Free-to-Play (no real-money/gambling) declarations.',
      });
      return;
    }
    if (!packageFileName && !packageUrl.trim()) {
      setStatusMsg({
        kind: 'err',
        text: 'Select a game package (.zip / .html / .unityweb) or provide a valid HTTPS package URL.',
      });
      return;
    }
    setSubmitBusy(true);
    setStatusMsg(null);
    try {
      let currentScan = scanResult;
      if (!currentScan) {
        const idToken = await firebaseUser.getIdToken();
        const res = await fetch('/api/games/scan-package', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            fileName: packageFileName || 'remote_bundle.html',
            sizeBytes: packageSizeBytes || 4096,
            title,
            description,
            packageUrl: packageUrl.trim() || undefined,
            contentSample: packageSample,
          }),
        });
        currentScan = (await res.json()) as typeof scanResult;
      }

      if (!currentScan) {
        throw new Error('Security scan did not return a result.');
      }

      await submitGameForAdminReview({
        developerUid: firebaseUser.uid,
        developerName: profile.studioName,
        title,
        tagline,
        description,
        category,
        engine,
        ageRating,
        platforms: selectedPlatforms.join(', ') || 'Web',
        thumbnailUrl,
        packageUrl: packageUrl.trim() || undefined,
        packageFileName: packageFileName || 'remote_bundle.html',
        packageSizeBytes: packageSizeBytes || 4096,
        packageSha256: currentScan.sha256,
        scanStatus: currentScan.scanStatus,
        scanSummary: currentScan.summary,
      });

      setStatusMsg({
        kind: 'ok',
        text: `"${title}" submitted! Automated scan: ${currentScan.scanStatus.toUpperCase()}. Awaiting M2M Admin approval before public release.`,
      });
      setTitle('');
      setTagline('');
      setDescription('');
      setPackageUrl('');
      setPackageFileName('');
      setPackageSizeBytes(0);
      setPackageSample('');
      setScanResult(null);
      setIpDeclared(false);
      setNoGamblingDeclared(false);
      await loadDeveloperData();
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to submit game.',
      });
    } finally {
      setSubmitBusy(false);
    }
  };

  if (!firebaseUser || !isVerified) {
    return (
      <div className="rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-8 text-center space-y-4">
        <span className="w-12 h-12 rounded-2xl bg-[#8055F7]/15 text-[#8055F7] dark:text-[#16C7DF] flex items-center justify-center mx-auto">
          <Code2 className="w-6 h-6" />
        </span>
        <div className="space-y-1 max-w-md mx-auto">
          <h3 className="font-display text-lg font-bold text-[#101629] dark:text-white">
            M2M Game Developer Studio
          </h3>
          <p className="text-xs sm:text-sm text-[#525E7A] dark:text-[#A4ADC2]">
            Sign in with a verified M2M account to register your game studio, scan HTML5 / Unity WebGL packages, and submit titles for Admin approval.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenAuth('login')}
          className="min-h-[44px] px-6 py-2.5 rounded-xl m2m-gradient-primary text-white text-sm font-bold"
        >
          Sign In / Register Developer Account
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="p-10 flex items-center justify-center text-sm text-[#525E7A] dark:text-[#A4ADC2] gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-[#16C7DF]" />
        <span>Loading Developer Studio...</span>
      </div>
    );
  }

  const myApprovedGames = publishedCatalog.filter((g) => g.developerUid === firebaseUser.uid);

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            statusMsg.kind === 'ok'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {statusMsg.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <ShieldAlert className="w-4 h-4 shrink-0" />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Step 1: Developer Studio Profile */}
      <section className="rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#101629] dark:text-white">
              1. Studio Profile &amp; Compliance Pledge
            </h3>
            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              All third-party games execute inside an origin-isolated CSP sandbox and require Admin approval.
            </p>
          </div>
          {profile && (
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase ${
                profile.status === 'verified'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : profile.status === 'suspended'
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
              }`}
            >
              Studio Status: {profile.status}
            </span>
          )}
        </div>

        <form onSubmit={(e) => void handleRegisterStudio(e)} className="grid sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={studioName}
            onChange={(e) => setStudioName(e.target.value)}
            placeholder="Studio / Developer Name"
            required
            className="min-h-[42px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629] text-xs text-[#101629] dark:text-white"
          />
          <input
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            placeholder="Studio Support Email"
            required
            className="min-h-[42px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629] text-xs text-[#101629] dark:text-white"
          />
          <input
            type="url"
            value={websiteUrl}
            onChange={(e) => setWebsiteUrl(e.target.value)}
            placeholder="Portfolio / Studio URL (optional)"
            className="min-h-[42px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629] text-xs text-[#101629] dark:text-white"
          />

          {!profile && (
            <div className="sm:col-span-3 space-y-2 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={regAgreement}
                  onChange={(e) => setRegAgreement(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I agree to the M2M Games Hub Developer Agreement, sandbox isolation rules, and automated security checks.
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={regNoGambling}
                  onChange={(e) => setRegNoGambling(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I certify ZERO real-money gaming, gambling, betting, wagering, cash prizes, or unauthorized malware/trackers.
                </span>
              </label>
            </div>
          )}

          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={regBusy}
              className="min-h-[40px] px-5 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold disabled:opacity-60"
            >
              {regBusy ? 'Saving...' : profile ? 'Update Studio Profile' : 'Register Developer Studio'}
            </button>
          </div>
        </form>
      </section>

      {/* Step 2: Submit New Game + Automated Security Scanner */}
      {profile && profile.status !== 'suspended' && (
        <section className="rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#101629] dark:text-white">
                2. Submit Game Package for Review &amp; Sandboxing
              </h3>
              <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                Every upload runs server-side SHA-256 hashing, extension checks, script/eval inspection, and anti-gambling scanning.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#16C7DF]">
              <Lock className="w-3.5 h-3.5" />
              <span>Admin Approval Required</span>
            </span>
          </div>

          <form onSubmit={(e) => void handleSubmitGame(e)} className="grid sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-[#101629] dark:text-white">Game Title *</label>
              <input
                type="text"
                required
                minLength={2}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Neon Drift Galaxy"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-[#101629] dark:text-white">Tagline *</label>
              <input
                type="text"
                required
                minLength={4}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Short 1-line gameplay pitch"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="font-semibold text-[#101629] dark:text-white">Description &amp; Controls *</label>
              <textarea
                rows={3}
                required
                minLength={10}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe gameplay, controls, and educational/skill mechanics..."
                className="w-full p-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-[#101629] dark:text-white">Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as GameCategoryId)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white"
              >
                {GAME_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-[#101629] dark:text-white">Engine *</label>
                <select
                  value={engine}
                  onChange={(e) => setEngine(e.target.value as GameEngineType)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white"
                >
                  <option value="html5_sandbox">HTML5 Sandbox</option>
                  <option value="unity_webgl">Unity WebGL</option>
                  <option value="phaser">Phaser 2D</option>
                  <option value="threejs">Three.js 3D</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-[#101629] dark:text-white">Age Rating *</label>
                <select
                  value={ageRating}
                  onChange={(e) => setAgeRating(e.target.value as AgeRating)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white"
                >
                  <option value="3+">3+ (Kids Safe)</option>
                  <option value="7+">7+</option>
                  <option value="12+">12+</option>
                  <option value="16+">16+</option>
                  <option value="18+">18+</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-[#101629] dark:text-white">Supported Platforms</label>
              <div className="flex flex-wrap gap-2 pt-1">
                {PLATFORM_OPTIONS.map((plat) => {
                  const active = selectedPlatforms.includes(plat);
                  return (
                    <button
                      key={plat}
                      type="button"
                      onClick={() =>
                        setSelectedPlatforms((prev) =>
                          prev.includes(plat) ? prev.filter((x) => x !== plat) : [...prev, plat]
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                        active
                          ? 'border-[#16C7DF] bg-[#16C7DF]/15 text-[#0B8294] dark:text-[#7CE8F7]'
                          : 'border-[#101629]/15 dark:border-white/15 text-[#525E7A] dark:text-[#A4ADC2]'
                      }`}
                    >
                      {plat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-[#101629] dark:text-white">Cover Artwork Preset / HTTPS URL</label>
              <input
                type="text"
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white"
              />
            </div>

            <div className="sm:col-span-2 p-4 rounded-xl border border-dashed border-[#8055F7]/40 bg-[#F6F8FC] dark:bg-[#101629] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold flex items-center gap-1.5 text-[#101629] dark:text-white">
                  <FileArchive className="w-4 h-4 text-[#8055F7]" />
                  <span>Upload Game Package (.zip / .html / .unityweb) or CDN Launch URL</span>
                </span>
                {scanBusy && (
                  <span className="inline-flex items-center gap-1 text-[#16C7DF] font-semibold">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Running Security Scan...</span>
                  </span>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-3 items-center">
                <label className="min-h-[44px] px-4 py-2 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#172038] flex items-center justify-center gap-2 cursor-pointer hover:border-[#16C7DF]">
                  <Upload className="w-4 h-4 text-[#16C7DF]" />
                  <span className="font-semibold truncate">
                    {packageFileName
                      ? `${packageFileName} (${Math.round(packageSizeBytes / 1024)} KB)`
                      : 'Choose .zip / .html / .unityweb'}
                  </span>
                  <input
                    type="file"
                    accept=".zip,.html,.htm,.unityweb,.wasm,.json"
                    onChange={(e) => void handlePackageFileSelected(e)}
                    className="hidden"
                  />
                </label>

                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    value={packageUrl}
                    onChange={(e) => setPackageUrl(e.target.value)}
                    placeholder="Or https://cdn.example.com/game/index.html"
                    className="flex-1 min-h-[44px] px-3 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#172038] text-[#101629] dark:text-white"
                  />
                  {packageUrl.trim() && (
                    <button
                      type="button"
                      onClick={() => void runBundleScan('remote_cdn.html', 4096, '')}
                      className="min-h-[44px] px-3 rounded-xl bg-[#172038] text-[#16C7DF] border border-[#16C7DF]/30 font-semibold"
                    >
                      Scan URL
                    </button>
                  )}
                </div>
              </div>

              {scanResult && (
                <div
                  className={`p-3 rounded-lg border text-xs ${
                    scanResult.safe
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <p className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Security Scan: {scanResult.scanStatus.toUpperCase()}</span>
                  </p>
                  <p className="mt-1">{scanResult.summary}</p>
                  <p className="mt-1 font-mono text-[10px] opacity-80">SHA-256: {scanResult.sha256}</p>
                </div>
              )}
            </div>

            <div className="sm:col-span-2 space-y-2 text-[#525E7A] dark:text-[#A4ADC2]">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ipDeclared}
                  onChange={(e) => setIpDeclared(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I declare full Intellectual Property (IP) ownership or valid commercial distribution rights for all game code, art, and audio.
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={noGamblingDeclared}
                  onChange={(e) => setNoGamblingDeclared(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I confirm this game contains ZERO real-money wagering, gambling, betting, or paid cash-prize mechanics.
                </span>
              </label>
            </div>

            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={submitBusy}
                className="min-h-[44px] px-6 py-2.5 rounded-xl m2m-gradient-primary text-white text-xs sm:text-sm font-bold disabled:opacity-60"
              >
                {submitBusy ? 'Scanning & Submitting...' : 'Submit Game for Admin Review'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Step 3: Submission Pipeline & Analytics */}
      <div className="grid lg:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#101629] dark:text-white">
            Your Submission Pipeline ({submissions.length})
          </h3>
          {submissions.length === 0 ? (
            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              No submissions yet. Submit your first HTML5, Phaser, Three.js, or Unity WebGL game above.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto">
              {submissions.map((sub) => (
                <div
                  key={sub.id}
                  className="p-3 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#101629] space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-[#101629] dark:text-white truncate">{sub.title}</strong>
                    <span
                      className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                        sub.status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : sub.status === 'rejected'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {sub.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">
                    {sub.engine} · Rated {sub.ageRating} · Scan: {sub.scanStatus.toUpperCase()}
                  </p>
                  {sub.reviewerNotes && (
                    <p className="text-[11px] text-[#8055F7] dark:text-[#16C7DF]">
                      Admin Note: {sub.reviewerNotes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#101629] dark:text-white">
            Approved Games Analytics ({myApprovedGames.length})
          </h3>
          {myApprovedGames.length === 0 ? (
            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
              Approved games appear here with verified catalog status and play analytics once published by Admin.
            </p>
          ) : (
            <div className="space-y-2">
              {myApprovedGames.map((g) => (
                <div
                  key={g.id}
                  className="p-3 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/10 dark:border-white/10 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#101629] dark:text-white">{g.title}</p>
                    <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">
                      {g.platforms} · Status: {g.status}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-[#16C7DF]">
                    {g.playCount} plays
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
