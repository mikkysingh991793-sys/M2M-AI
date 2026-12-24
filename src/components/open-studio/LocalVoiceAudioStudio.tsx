import { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileText,
  Loader2,
  Mic,
  Play,
  Server,
  Square,
  Volume2,
} from 'lucide-react';
import type { DispatchJobPayload, OpenJobRecord, OpenModelWithState, OpenWorkerStatus } from './types';
import { isWorkerOnlineForBackend } from './types';

interface LocalVoiceAudioStudioProps {
  models: OpenModelWithState[];
  workers: OpenWorkerStatus[];
  onDispatchJob: (payload: DispatchJobPayload) => Promise<OpenJobRecord | null>;
}

function buildSrtFromText(text: string): string {
  const sentences = text
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  let cursor = 0;
  const fmt = (sec: number) => {
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.round((sec - Math.floor(sec)) * 1000);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  };
  return sentences
    .map((line, i) => {
      const dur = Math.max(2, Math.min(8, line.split(/\s+/).length * 0.45));
      const start = fmt(cursor);
      cursor += dur;
      const end = fmt(cursor);
      return `${i + 1}\n${start} --> ${end}\n${line}\n`;
    })
    .join('\n');
}

export function LocalVoiceAudioStudio({
  models,
  workers,
  onDispatchJob,
}: LocalVoiceAudioStudioProps) {
  const voiceModels = models.filter(
    (m) => (m.category === 'voice_tts' || m.category === 'voice_stt') && m.inferenceBackend !== 'browser_canvas'
  );
  const ttsOnline = isWorkerOnlineForBackend(workers, 'kokoro_tts');
  const whisperOnline = isWorkerOnlineForBackend(workers, 'faster_whisper');

  const [text, setText] = useState(
    'Namaste! Welcome to M2M AI Open Voice Studio. Generate natural speech in English, Hindi, and global languages with zero paid API keys.'
  );
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceUri, setVoiceUri] = useState('');
  const [rate, setRate] = useState(1.0);
  const [pitch, setPitch] = useState(1.0);
  const [speaking, setSpeaking] = useState(false);

  // Local microphone recorder
  const [recording, setRecording] = useState(false);
  const [recUrl, setRecUrl] = useState<string | null>(null);
  const [recError, setRecError] = useState<string | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Self-hosted worker dispatch
  const [workerModelId, setWorkerModelId] = useState('kokoro-82m');
  const [workerVoiceId, setWorkerVoiceId] = useState('af_heart');
  const [dispatching, setDispatching] = useState(false);
  const [workerResult, setWorkerResult] = useState<OpenJobRecord | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const load = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (!voiceUri && list.length > 0) {
        const hi = list.find((v) => v.lang.startsWith('hi') || v.lang.startsWith('en-IN'));
        setVoiceUri((hi || list[0]).voiceURI);
      }
    };
    load();
    window.speechSynthesis.onvoiceschanged = load;
    return () => {
      window.speechSynthesis.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSpeak = () => {
    if (!text.trim() || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const chosen = voices.find((v) => v.voiceURI === voiceUri);
    if (chosen) utter.voice = chosen;
    utter.rate = rate;
    utter.pitch = pitch;
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const handleStopSpeak = () => {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  };

  const handleToggleRecord = async () => {
    setRecError(null);
    if (recording) {
      mediaRecRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        setRecUrl(URL.createObjectURL(blob));
      };
      rec.start();
      mediaRecRef.current = rec;
      setRecording(true);
    } catch {
      setRecError('Microphone permission denied or unavailable in this browser frame.');
    }
  };

  const handleDownloadSrt = () => {
    const srt = buildSrtFromText(text);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'm2m-subtitles.srt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDispatchWorker = async () => {
    setDispatching(true);
    try {
      const chosen = models.find((m) => m.id === workerModelId);
      const res = await onDispatchJob({
        modelId: workerModelId,
        workflow: chosen?.category === 'voice_stt' ? 'speech_to_text' : 'text_to_speech',
        prompt: text,
        voiceId: workerVoiceId,
      });
      setWorkerResult(res);
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Local Browser TTS & SRT */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-[#8055F7]" />
            Browser Multilingual TTS &amp; SRT Subtitles
          </h3>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
            LOCAL READY
          </span>
        </div>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
          placeholder="Type script in English, Hindi, or any language..."
        />

        <label className="block text-xs text-slate-600 dark:text-[#A4ADC2] space-y-1">
          <span className="font-semibold">OS / Browser Voice ({voices.length} detected)</span>
          <select
            value={voiceUri}
            onChange={(e) => setVoiceUri(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
          >
            {voices.length === 0 && <option value="">Default Device Voice</option>}
            {voices.slice(0, 60).map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3 text-xs text-slate-600 dark:text-[#A4ADC2]">
          <label className="space-y-1">
            <span>Speed ({rate.toFixed(1)}x)</span>
            <input type="range" min={0.6} max={1.8} step={0.1} value={rate} onChange={(e) => setRate(Number(e.target.value))} className="w-full" />
          </label>
          <label className="space-y-1">
            <span>Pitch ({pitch.toFixed(1)})</span>
            <input type="range" min={0.6} max={1.6} step={0.1} value={pitch} onChange={(e) => setPitch(Number(e.target.value))} className="w-full" />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {!speaking ? (
            <button
              type="button"
              onClick={handleSpeak}
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#8055F7] to-[#16C7DF] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              Speak Now (Free)
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStopSpeak}
              className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Square className="w-3.5 h-3.5" />
              Stop Speech
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadSrt}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-[#C8D0E0] inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5" />
            Export .SRT
          </button>
        </div>
      </div>

      {/* Microphone Recorder + Self-Hosted Neural Voice */}
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Mic className="w-4 h-4 text-[#16C7DF]" />
              Local Voiceover Recorder
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
              BROWSER FREE
            </span>
          </div>

          <button
            type="button"
            onClick={handleToggleRecord}
            className={`w-full py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 ${
              recording
                ? 'bg-rose-600 text-white'
                : 'border border-[#16C7DF]/40 bg-[#16C7DF]/10 text-[#0B8294] dark:text-[#7CE8F7]'
            }`}
          >
            {recording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            {recording ? 'Stop Recording' : 'Start Microphone Recording'}
          </button>

          {recError && <p className="text-xs text-rose-500">{recError}</p>}

          {recUrl && (
            <div className="space-y-2 pt-1">
              <audio controls src={recUrl} className="w-full h-9" />
              <a
                href={recUrl}
                download="m2m-voiceover.webm"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16C7DF] hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                Download Recording
              </a>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1426] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-[#8055F7]" />
              Kokoro-82M / Piper / Faster-Whisper
            </h4>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                ttsOnline || whisperOnline
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {ttsOnline || whisperOnline ? 'WORKER ONLINE' : 'WORKER OFFLINE'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={workerModelId}
              onChange={(e) => setWorkerModelId(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
            >
              {voiceModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.creditCost} cr)
                </option>
              ))}
            </select>
            <input
              type="text"
              value={workerVoiceId}
              onChange={(e) => setWorkerVoiceId(e.target.value)}
              placeholder="Voice ID (e.g. af_heart)"
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#080D1A] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="button"
            disabled={dispatching}
            onClick={handleDispatchWorker}
            className="w-full py-2 rounded-xl border border-[#8055F7]/40 bg-[#8055F7]/10 text-[#6A3EE8] dark:text-[#C5B0FF] text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {dispatching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
            Queue on Self-Hosted Voice Worker
          </button>

          {workerResult && (
            <div className="rounded-xl p-2.5 text-xs border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200">
              <strong className="uppercase">{workerResult.status.replace('_', ' ')}:</strong>{' '}
              {workerResult.errorMessage || `Job ${workerResult.id} dispatched.`}
            </div>
          )}

          {workerResult?.outputUrl && workerResult.status === 'completed' && (
            <audio controls src={workerResult.outputUrl} className="w-full h-9" />
          )}
        </div>
      </div>
    </div>
  );
}
