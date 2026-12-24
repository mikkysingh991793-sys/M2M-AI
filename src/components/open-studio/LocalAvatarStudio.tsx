import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Loader2,
  Mic,
  Play,
  ShieldCheck,
  Square,
  Upload,
  UserCircle2,
  Video,
} from 'lucide-react';
import type { DispatchJobPayload, OpenJobRecord, OpenModelWithState, OpenWorkerStatus } from './types';
import { isWorkerOnlineForBackend } from './types';

interface LocalAvatarStudioProps {
  models: OpenModelWithState[];
  workers: OpenWorkerStatus[];
  onDispatchJob: (payload: DispatchJobPayload) => Promise<OpenJobRecord | null>;
}

const BACKGROUNDS = [
  { id: 'studio-navy', label: 'Midnight Studio', c1: '#080D1A', c2: '#1E293B' },
  { id: 'cyber-violet', label: 'Neon Violet', c1: '#1E1B4B', c2: '#6D28D9' },
  { id: 'ocean-cyan', label: 'Cyan Broadcast', c1: '#082F49', c2: '#0284C7' },
  { id: 'warm-office', label: 'Warm Studio', c1: '#27272A', c2: '#7C2D12' },
];

export function LocalAvatarStudio({
  models,
  workers,
  onDispatchJob,
}: LocalAvatarStudioProps) {
  const avatarModels = models.filter(
    (m) => m.category === 'avatar' && m.inferenceBackend !== 'browser_canvas'
  );
  const avatarOnline = isWorkerOnlineForBackend(workers, 'musetalk');

  const [script, setScript] = useState(
    'Welcome to M2M AI Ultimate. This talking presenter preview runs directly inside your browser with zero paid API keys.'
  );
  const [presenterName, setPresenterName] = useState('M2M Presenter');
  const [bgId, setBgId] = useState('studio-navy');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceUri, setVoiceUri] = useState('');
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);

  // Self-hosted GPU avatar dispatch with mandatory consent
  const [selectedGpuModel, setSelectedGpuModel] = useState('musetalk-1.5');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [consentStatement, setConsentStatement] = useState(
    'I confirm I own or have explicit written permission to animate this likeness and voice.'
  );
  const [dispatching, setDispatching] = useState(false);
  const [gpuResult, setGpuResult] = useState<OpenJobRecord | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef<number | null>(null);
  const speakingRef = useRef(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    speakingRef.current = speaking;
  }, [speaking]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (!voiceUri && list.length > 0) {
        const preferred = list.find((v) => v.lang.startsWith('en') || v.lang.startsWith('hi'));
        setVoiceUri((preferred || list[0]).voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderFrame = (time: number) => {
      const w = canvas.width;
      const h = canvas.height;
      const bg = BACKGROUNDS.find((b) => b.id === bgId) || BACKGROUNDS[0];
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, bg.c1);
      grad.addColorStop(1, bg.c2);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle studio ring light
      const glow = ctx.createRadialGradient(w / 2, h * 0.44, 40, w / 2, h * 0.44, 300);
      glow.addColorStop(0, 'rgba(22, 199, 223, 0.25)');
      glow.addColorStop(1, 'rgba(22, 199, 223, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const talkAmp = speakingRef.current ? 0.5 + 0.5 * Math.sin(time * 0.025) * Math.cos(time * 0.011) : 0;
      const bobY = speakingRef.current ? Math.sin(time * 0.008) * 4 : Math.sin(time * 0.002) * 1.5;

      const cx = w / 2;
      const cy = h * 0.44 + bobY;
      const avatarR = 128;

      ctx.save();
      if (photo) {
        // Circular cropped talking photo presenter
        ctx.beginPath();
        ctx.arc(cx, cy, avatarR, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        const scale = Math.max((avatarR * 2) / photo.width, (avatarR * 2) / photo.height);
        const dw = photo.width * scale;
        const dh = photo.height * scale;
        ctx.drawImage(photo, cx - dw / 2, cy - dh / 2, dw, dh);
        ctx.restore();

        // Audio-reactive glow halo ring
        ctx.strokeStyle = speakingRef.current ? '#16C7DF' : 'rgba(255,255,255,0.28)';
        ctx.lineWidth = speakingRef.current ? 5 + talkAmp * 4 : 3;
        ctx.beginPath();
        ctx.arc(cx, cy, avatarR + 4, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Clean stylized studio presenter avatar
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.arc(cx, cy + 165, 160, Math.PI, 0);
        ctx.fill();

        ctx.fillStyle = '#E2E8F0';
        ctx.beginPath();
        ctx.arc(cx, cy, 88, 0, Math.PI * 2);
        ctx.fill();

        // Eyes with gentle blink
        const blink = Math.sin(time * 0.0014) > 0.985;
        ctx.fillStyle = '#0F172A';
        if (blink) {
          ctx.fillRect(cx - 34, cy - 12, 16, 3);
          ctx.fillRect(cx + 18, cy - 12, 16, 3);
        } else {
          ctx.beginPath();
          ctx.arc(cx - 26, cy - 12, 7, 0, Math.PI * 2);
          ctx.arc(cx + 26, cy - 12, 7, 0, Math.PI * 2);
          ctx.fill();
        }

        // Animated mouth synced during speech
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 32, 22, 4 + talkAmp * 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Live audio waveform bars at bottom
      const barCount = 24;
      const startX = w / 2 - (barCount * 10) / 2;
      for (let i = 0; i < barCount; i++) {
        const wave = speakingRef.current
          ? 8 + Math.abs(Math.sin(time * 0.015 + i * 0.6)) * 28
          : 4;
        ctx.fillStyle = speakingRef.current ? '#16C7DF' : 'rgba(255,255,255,0.22)';
        ctx.fillRect(startX + i * 10, h - 78 - wave / 2, 5, wave);
      }

      // Lower-third broadcast nameplate
      ctx.fillStyle = 'rgba(8, 13, 26, 0.72)';
      ctx.beginPath();
      ctx.roundRect(24, h - 54, w - 48, 36, 10);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 14px system-ui, sans-serif';
      ctx.fillText(presenterName || 'M2M Presenter', 40, h - 31);
      ctx.fillStyle = '#16C7DF';
      ctx.textAlign = 'right';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(speakingRef.current ? 'SPEAKING LIVE • LOCAL CANVAS' : 'READY • ZERO API KEYS', w - 40, h - 31);
      ctx.textAlign = 'left';

      animRef.current = requestAnimationFrame(renderFrame);
    };

    animRef.current = requestAnimationFrame(renderFrame);
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [bgId, photo, presenterName]);

  const stopAll = () => {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    setSpeaking(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const handleSpeak = (recordWebm = false) => {
    if (!script.trim() || !window.speechSynthesis) return;
    stopAll();
    setRecordedUrl(null);

    if (recordWebm && canvasRef.current && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = canvasRef.current.captureStream(30);
        const rec = new MediaRecorder(stream, { mimeType: 'video/webm' });
        chunksRef.current = [];
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        rec.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: 'video/webm' });
          setRecordedUrl(URL.createObjectURL(blob));
        };
        rec.start();
        recorderRef.current = rec;
        setRecording(true);
      } catch {
        setRecording(false);
      }
    }

    const utter = new SpeechSynthesisUtterance(script);
    const chosen = voices.find((v) => v.voiceURI === voiceUri);
    if (chosen) utter.voice = chosen;
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => {
      setSpeaking(false);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      setRecording(false);
    };
    utter.onerror = () => stopAll();
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const handleUploadPhoto = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => setPhoto(img);
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleDispatchGpu = async () => {
    if (!consentAccepted) return;
    setDispatching(true);
    try {
      const res = await onDispatchJob({
        modelId: selectedGpuModel,
        workflow: 'lip_sync',
        prompt: script,
        consentAccepted: true,
        consentStatement,
      });
      setGpuResult(res);
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      <div className="xl:col-span-5 space-y-4">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <UserCircle2 className="w-4 h-4 text-[#16C7DF]" />
              Local Talking Avatar Studio
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
              BROWSER FREE
            </span>
          </div>

          <textarea
            value={script}
            onChange={(e) => setScript(e.target.value)}
            rows={4}
            placeholder="Write the presenter script..."
            className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#16C7DF]"
          />

          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-600 dark:text-[#A4ADC2] space-y-1">
              <span className="font-semibold">Presenter Name</span>
              <input
                type="text"
                value={presenterName}
                onChange={(e) => setPresenterName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-[#A4ADC2] space-y-1">
              <span className="font-semibold">Background</span>
              <select
                value={bgId}
                onChange={(e) => setBgId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                {BACKGROUNDS.map((b) => (
                  <option key={b.id} value={b.id}>{b.label}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-xs text-slate-600 dark:text-[#A4ADC2] space-y-1">
            <span className="font-semibold">Device Voice (Multilingual)</span>
            <select
              value={voiceUri}
              onChange={(e) => setVoiceUri(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
            >
              {voices.length === 0 && <option value="">Default Browser Voice</option>}
              {voices.slice(0, 40).map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>

          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadPhoto(e.target.files?.[0])} />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-[#C8D0E0] inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              {photo ? 'Change Photo' : 'Upload Portrait'}
            </button>
            {photo && (
              <button
                type="button"
                onClick={() => setPhoto(null)}
                className="px-2.5 py-2 rounded-xl text-xs text-slate-500 hover:underline"
              >
                Use Stylized
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {!speaking ? (
              <>
                <button
                  type="button"
                  onClick={() => handleSpeak(false)}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#8055F7] to-[#16C7DF] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" />
                  Preview Talking Avatar
                </button>
                <button
                  type="button"
                  onClick={() => handleSpeak(true)}
                  className="px-3.5 py-2.5 rounded-xl border border-[#16C7DF]/40 bg-[#16C7DF]/10 text-[#0B8294] dark:text-[#7CE8F7] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Video className="w-3.5 h-3.5" />
                  Record WebM
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={stopAll}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" />
                {recording ? 'Stop & Finalize WebM' : 'Stop Speaking'}
              </button>
            )}
          </div>

          {recordedUrl && (
            <a
              href={recordedUrl}
              download="m2m-talking-avatar.webm"
              className="w-full py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <Download className="w-3.5 h-3.5" />
              Download Recorded Avatar Video (.webm)
            </a>
          )}
        </div>

        {/* Consent-gated Self-Hosted GPU Lip-Sync */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#8055F7]" />
              MuseTalk 1.5 / LivePortrait Worker
            </h4>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                avatarOnline
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {avatarOnline ? 'WORKER ONLINE' : 'WORKER OFFLINE'}
            </span>
          </div>

          <select
            value={selectedGpuModel}
            onChange={(e) => setSelectedGpuModel(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
          >
            {avatarModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.creditCost} cr)
              </option>
            ))}
          </select>

          <label className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-[#A4ADC2] cursor-pointer">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5"
            />
            <span>{consentStatement} (Mandatory likeness consent gate)</span>
          </label>
          <input
            type="text"
            value={consentStatement}
            onChange={(e) => setConsentStatement(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-[#C8D0E0]"
          />

          <button
            type="button"
            disabled={!consentAccepted || dispatching}
            onClick={handleDispatchGpu}
            className="w-full py-2 rounded-xl border border-[#8055F7]/40 bg-[#8055F7]/10 text-[#6A3EE8] dark:text-[#C5B0FF] text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {dispatching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mic className="w-3.5 h-3.5" />}
            Submit Consent-Verified Lip-Sync Job
          </button>

          {gpuResult && (
            <div className="rounded-xl p-2.5 text-xs border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200">
              <strong className="uppercase">{gpuResult.status.replace('_', ' ')}:</strong>{' '}
              {gpuResult.errorMessage || `Job ${gpuResult.id} queued.`}
            </div>
          )}
        </div>
      </div>

      <div className="xl:col-span-7">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#A4ADC2]">
            <span className="font-semibold">Live Presenter Canvas (16:9 HD)</span>
            <span>Synced to Browser Speech</span>
          </div>
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-[#080D1A]">
            <canvas ref={canvasRef} width={864} height={486} className="w-full h-auto block" />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-[#A4ADC2]">
            Note: WebM recording captures visual lip-sync motion directly from the canvas. For studio neural audio-driven lip-sync (MuseTalk 1.5 / LivePortrait), connect the self-hosted GPU worker in <code>/self-hosted/</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
