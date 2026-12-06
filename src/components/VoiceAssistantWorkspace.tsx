import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Globe,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  appendMessageToConversation,
  createConversation,
  createUsageLog,
  getTodayUtcDate,
  recordUserUsageIncrement,
  type ChatMessageRecord,
} from '../lib/firestoreService';

export interface VoiceLanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

export const WORLD_LANGUAGES: VoiceLanguageOption[] = [
  { code: 'auto', label: 'Any Language (Auto)', nativeLabel: 'Auto-detect' },
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'pa', label: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية' },
  { code: 'zh', label: 'Mandarin Chinese', nativeLabel: '中文' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português' },
  { code: 'it', label: 'Italian', nativeLabel: 'Italiano' },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский' },
  { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe' },
  { code: 'nl', label: 'Dutch', nativeLabel: 'Nederlands' },
  { code: 'pl', label: 'Polish', nativeLabel: 'Polski' },
  { code: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt' },
  { code: 'th', label: 'Thai', nativeLabel: 'ไทย' },
  { code: 'id', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা' },
  { code: 'ur', label: 'Urdu', nativeLabel: 'اردو' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు' },
  { code: 'sw', label: 'Swahili', nativeLabel: 'Kiswahili' },
];

type VoiceMode = 'conversation' | 'tutor' | 'translate';

interface TranscriptTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface VoiceAssistantWorkspaceProps {
  voiceName: string;
  activeConvId: string | null;
  savedMessages: ChatMessageRecord[];
  onConversationCreated: (convId: string) => void;
}

function downsampleTo16k(input: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === 16000) return input;
  const ratio = inputSampleRate / 16000;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    result[i] = count > 0 ? sum / count : input[Math.min(start, input.length - 1)];
  }
  return result;
}

function float32ToBase64Pcm16(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function decodeBase64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(len / 2);
  const floats = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    floats[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return floats;
}

export function VoiceAssistantWorkspace({
  voiceName,
  activeConvId,
  savedMessages,
  onConversationCreated,
}: VoiceAssistantWorkspaceProps) {
  const { firebaseUser, userProfile, getIdToken } = useAuth();

  const [mode, setMode] = useState<VoiceMode>('conversation');
  const [selectedLangCode, setSelectedLangCode] = useState<string>('auto');
  const [customLanguage, setCustomLanguage] = useState<string>('');
  const [connectionState, setConnectionState] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [draftText, setDraftText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const [isSavingTranscript, setIsSavingTranscript] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const mutedRef = useRef(false);
  const readyHandledRef = useRef(false);
  const cleaningUpRef = useRef(false);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const turnsRef = useRef<TranscriptTurn[]>([]);

  useEffect(() => {
    turnsRef.current = turns;
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns]);

  useEffect(() => {
    mutedRef.current = isMuted;
  }, [isMuted]);

  const prevConvIdRef = useRef<string | null>(activeConvId);

  // Sync saved transcript from Firestore when selecting or clearing a saved voice thread while idle
  useEffect(() => {
    const prevId = prevConvIdRef.current;
    prevConvIdRef.current = activeConvId;

    if (connectionState !== 'idle') return;

    if (activeConvId && savedMessages.length > 0) {
      setTurns(
        savedMessages.map((m) => ({
          id: m.id,
          role: m.role,
          text: m.content,
        }))
      );
    } else if (prevId && !activeConvId) {
      setTurns([]);
    }
  }, [activeConvId, savedMessages, connectionState]);

  const stopOutputPlayback = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    setIsAiSpeaking(false);
  };

  const cleanupMediaAndSocket = () => {
    if (cleaningUpRef.current) return;
    cleaningUpRef.current = true;
    readyHandledRef.current = false;
    stopOutputPlayback();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setConnectionState('idle');
    setIsMuted(false);
    setMicLevel(0);
    cleaningUpRef.current = false;
  };

  useEffect(() => {
    return () => {
      cleanupMediaAndSocket();
    };
  }, []);

  const schedulePcmAudio = (base64Audio: string) => {
    const outputCtx = outputCtxRef.current;
    if (!outputCtx) return;

    if (outputCtx.state === 'suspended') {
      void outputCtx.resume();
    }

    const floats = decodeBase64Pcm16ToFloat32(base64Audio);
    if (floats.length === 0) return;

    const buffer = outputCtx.createBuffer(1, floats.length, 24000);
    buffer.getChannelData(0).set(floats);

    const source = outputCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(outputCtx.destination);

    const now = outputCtx.currentTime;
    const startAt = Math.max(now, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    setIsAiSpeaking(true);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setIsAiSpeaking(false);
      }
    };

    source.start(startAt);
  };

  const appendTranscriptSegment = (role: 'user' | 'assistant', chunk: string) => {
    const clean = chunk;
    if (!clean) return;
    setTurns((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text}${last.text.endsWith(' ') || clean.startsWith(' ') ? '' : ' '}${clean}`.trimStart() },
        ];
      }
      return [
        ...prev,
        {
          id: `${role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: clean.trimStart(),
        },
      ];
    });
  };

  const resolvedLanguageLabel = (): string => {
    if (customLanguage.trim()) return customLanguage.trim();
    return WORLD_LANGUAGES.find((l) => l.code === selectedLangCode)?.label || 'Any Language (Auto)';
  };

  const resolvedTargetLangCode = (): string => {
    if (selectedLangCode === 'auto') return 'es';
    return selectedLangCode;
  };

  const effectiveRequestsToday = userProfile
    ? userProfile.lastRequestDate === getTodayUtcDate()
      ? userProfile.requestsToday
      : 0
    : 0;

  const isQuotaExhausted = Boolean(
    userProfile && effectiveRequestsToday >= userProfile.dailyLimit
  );

  const startLiveSession = async () => {
    if (!firebaseUser || !userProfile) return;
    if (isQuotaExhausted) {
      setError(`Daily limit of ${userProfile.dailyLimit} requests reached on your current plan.`);
      return;
    }

    setError(null);
    setSavedNotice(null);
    readyHandledRef.current = false;
    cleaningUpRef.current = false;
    setConnectionState('connecting');

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access requires a secure HTTPS browser with WebRTC audio support.');
      }
      const token = await getIdToken();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inputCtx;
      if (inputCtx.state === 'suspended') await inputCtx.resume();

      const outputCtx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = outputCtx;
      if (outputCtx.state === 'suspended') await outputCtx.resume();

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProtocol}//${window.location.host}/ws/voice`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'start',
            token,
            mode,
            language: resolvedLanguageLabel(),
            targetLanguageCode: resolvedTargetLangCode(),
            voiceName,
          })
        );
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data as string) as {
          type: string;
          audio?: string;
          text?: string;
          error?: string;
          model?: string;
        };

        if (msg.type === 'ready') {
          if (readyHandledRef.current) return;
          readyHandledRef.current = true;
          setConnectionState('live');

          // Start mic PCM streaming once session is ready (route through silent gain to prevent local mic echo)
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          const silentGain = inputCtx.createGain();
          silentGain.gain.value = 0;
          processorRef.current = processor;

          processor.onaudioprocess = (audioEvt) => {
            if (mutedRef.current || ws.readyState !== WebSocket.OPEN) {
              setMicLevel(0);
              return;
            }
            const rawFloat = audioEvt.inputBuffer.getChannelData(0);
            let peak = 0;
            for (let i = 0; i < rawFloat.length; i += 16) {
              const abs = Math.abs(rawFloat[i]);
              if (abs > peak) peak = abs;
            }
            setMicLevel(Math.min(100, Math.round(peak * 220)));

            const pcm16k = downsampleTo16k(rawFloat, inputCtx.sampleRate);
            const b64 = float32ToBase64Pcm16(pcm16k);
            ws.send(JSON.stringify({ type: 'audio', audio: b64 }));
          };

          source.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(inputCtx.destination);

          // Record 1 session usage increment
          void recordUserUsageIncrement(userProfile).catch(() => {});
          void createUsageLog({
            userId: firebaseUser.uid,
            toolId: 'voice',
            model: msg.model || 'gemini-4-live',
            status: 'success',
            promptChars: 1,
            responseChars: 1,
          }).catch(() => {});
        } else if (msg.type === 'audio' && msg.audio) {
          schedulePcmAudio(msg.audio);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          appendTranscriptSegment('user', msg.text);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          appendTranscriptSegment('assistant', msg.text);
        } else if (msg.type === 'interrupted') {
          stopOutputPlayback();
        } else if (msg.type === 'error') {
          setError(msg.error || 'Voice connection error.');
          cleanupMediaAndSocket();
        } else if (msg.type === 'closed') {
          cleanupMediaAndSocket();
        }
      };

      ws.onerror = () => {
        setError('Unable to maintain live voice WebSocket connection. Please try again.');
        cleanupMediaAndSocket();
      };

      ws.onclose = () => {
        cleanupMediaAndSocket();
      };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.name === 'NotAllowedError'
            ? 'Microphone permission was blocked. Please allow microphone access in your browser to talk live.'
            : err.message
          : 'Unable to start live voice session.';
      setError(message);
      cleanupMediaAndSocket();
    }
  };

  const handleEndSession = async () => {
    const snapshot = [...turnsRef.current];
    cleanupMediaAndSocket();
    if (snapshot.length > 0 && !activeConvId) {
      await persistTranscriptToFirestore(snapshot);
    }
  };

  const handleSendTextToLive = (e?: React.FormEvent, overrideText?: string) => {
    e?.preventDefault();
    const content = (overrideText ?? draftText).trim();
    if (!content) return;
    if (connectionState !== 'live' || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setError('Click "Start Live Voice" first to speak or send a phrase into the live voice session.');
      return;
    }
    if (mode === 'translate') {
      setError('Live Translator works with spoken microphone input. Switch to Talk Live or Language Tutor to send typed text.');
      return;
    }
    appendTranscriptSegment('user', content);
    wsRef.current.send(JSON.stringify({ type: 'text', text: content }));
    if (!overrideText) setDraftText('');
  };

  const persistTranscriptToFirestore = async (transcriptTurns: TranscriptTurn[]) => {
    if (!firebaseUser || transcriptTurns.length === 0) return;
    setIsSavingTranscript(true);
    try {
      const langSummary = resolvedLanguageLabel();
      const firstText = transcriptTurns[0]?.text || `Voice Session (${langSummary})`;
      const convId =
        activeConvId ||
        (await createConversation({
          userId: firebaseUser.uid,
          toolId: 'voice',
          title: `${langSummary}: ${firstText}`.slice(0, 72),
        }));

      let count = savedMessages.length;
      for (const turn of transcriptTurns.slice(savedMessages.length)) {
        count += 1;
        await appendMessageToConversation({
          conversationId: convId,
          userId: firebaseUser.uid,
          role: turn.role,
          content: turn.text,
          model: mode === 'translate' ? 'gemini-4-live-translate' : 'gemini-4-live',
          nextMessageCount: count,
        });
      }

      onConversationCreated(convId);
      setSavedNotice('Voice transcript saved to your private History.');
      setTimeout(() => setSavedNotice(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save transcript.');
    } finally {
      setIsSavingTranscript(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedTurnId(id);
    setTimeout(() => setCopiedTurnId(null), 1600);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Live Voice Controls Bar */}
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
        <div className="max-w-3xl mx-auto space-y-4">
          {/* Mode Selector + Language Picker */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg self-start">
              {(
                [
                  { id: 'conversation', label: 'Talk Live' },
                  { id: 'tutor', label: 'Language Tutor' },
                  { id: 'translate', label: 'Live Translator' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={connectionState !== 'idle'}
                  onClick={() => {
                    setMode(item.id);
                    if (item.id === 'translate' && selectedLangCode === 'auto') {
                      setSelectedLangCode('es');
                    }
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap disabled:opacity-60 ${
                    mode === item.id
                      ? 'bg-blue-700 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs">
                <Globe className="w-3.5 h-3.5 text-slate-500" />
                <span className="text-slate-600 dark:text-slate-400">
                  {mode === 'translate' ? 'Translate to:' : 'Language:'}
                </span>
                <select
                  disabled={connectionState !== 'idle'}
                  value={selectedLangCode}
                  onChange={(e) => setSelectedLangCode(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
                >
                  {WORLD_LANGUAGES.filter((l) => mode !== 'translate' || l.code !== 'auto').map(
                    (lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label} ({lang.nativeLabel})
                      </option>
                    )
                  )}
                </select>
              </label>

              {mode !== 'translate' && (
                <input
                  type="text"
                  disabled={connectionState !== 'idle'}
                  value={customLanguage}
                  onChange={(e) => setCustomLanguage(e.target.value)}
                  placeholder="Or type any language..."
                  maxLength={40}
                  className="w-40 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
                />
              )}
            </div>
          </div>

          {/* Primary Voice Call Strip */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  connectionState === 'live'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-blue-700 text-white'
                }`}
              >
                {connectionState === 'connecting' ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : isAiSpeaking ? (
                  <Volume2 className="w-5 h-5" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
              </div>

              <div>
                <div className="flex items-center gap-2">
                  {connectionState === 'live' && (
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  )}
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {connectionState === 'idle'
                      ? mode === 'translate'
                        ? `Ready to Translate Spoken Voice (${resolvedLanguageLabel()})`
                        : mode === 'tutor'
                          ? `Language Coach Ready (${resolvedLanguageLabel()})`
                          : `Live Voice Ready (${resolvedLanguageLabel()})`
                      : connectionState === 'connecting'
                        ? 'Connecting live voice session...'
                        : isAiSpeaking
                          ? 'M2M AI is speaking... (speak anytime to interrupt)'
                          : isMuted
                            ? 'Microphone muted — click Unmute to talk'
                            : 'Listening — speak naturally like talking to a person'}
                  </p>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {mode === 'translate'
                    ? 'Speak into your microphone and hear instant voice translation.'
                    : 'Real-time 2-way voice conversation. Works in every major world language.'}
                </p>
                {connectionState === 'live' && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      Mic Signal
                    </span>
                    <div className="w-28 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-75"
                        style={{ width: `${Math.max(4, micLevel)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {connectionState === 'idle' ? (
                <button
                  type="button"
                  onClick={() => void startLiveSession()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <Mic className="w-4 h-4" />
                  <span>Start Live Voice</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setIsMuted((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                      isMuted
                        ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                        : 'border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    <span>{isMuted ? 'Unmute' : 'Mute'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleEndSession()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <PhoneOff className="w-4 h-4" />
                    <span>End Call</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Live Transcript Area */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="max-w-3xl mx-auto space-y-4">
          {turns.length === 0 ? (
            <div className="py-6 space-y-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Speak naturally & practice any language
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Press <strong>Start Live Voice</strong> above to talk in real time. Once connected, you can speak freely or tap a practice starter below.
                </p>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                {[
                  `Greet me in ${resolvedLanguageLabel()} and ask about my day.`,
                  `Teach me 5 everyday sentences in ${resolvedLanguageLabel()} and check my pronunciation.`,
                  `Let's roleplay ordering coffee or asking directions in ${resolvedLanguageLabel()}.`,
                ].map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => {
                      if (connectionState === 'live') {
                        handleSendTextToLive(undefined, starter);
                      } else {
                        setDraftText(starter);
                      }
                    }}
                    className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-600/60 dark:hover:border-blue-500/60 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed transition-colors"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Live Voice Transcript</span>
                {connectionState === 'idle' && !activeConvId && (
                  <button
                    type="button"
                    disabled={isSavingTranscript}
                    onClick={() => void persistTranscriptToFirestore(turns)}
                    className="font-semibold text-blue-700 dark:text-blue-400 hover:underline disabled:opacity-50"
                  >
                    {isSavingTranscript ? 'Saving...' : 'Save to History'}
                  </button>
                )}
              </div>

              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`p-4 rounded-xl border ${
                    turn.role === 'assistant'
                      ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      : 'bg-slate-100 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {turn.role === 'assistant' ? 'M2M AI Voice' : 'You'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(turn.id, turn.text)}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                    >
                      {copiedTurnId === turn.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedTurnId === turn.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="text-sm text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                    {turn.text}
                  </p>
                </div>
              ))}
              <div ref={transcriptEndRef} />
            </>
          )}
        </div>
      </div>

      {/* Bottom Typed Input into Live Session */}
      <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 py-4">
        <div className="max-w-3xl mx-auto space-y-2">
          {savedNotice && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {savedNotice}
            </p>
          )}
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={(e) => handleSendTextToLive(e)} className="flex items-center gap-3">
            <input
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              disabled={connectionState !== 'live' || mode === 'translate'}
              placeholder={
                mode === 'translate'
                  ? 'Live Translator listens directly to your microphone...'
                  : connectionState === 'live'
                    ? 'Optionally type a sentence to hear M2M AI reply by voice...'
                    : 'Click "Start Live Voice" above to speak or send live text...'
              }
              maxLength={2000}
              className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={connectionState !== 'live' || mode === 'translate' || !draftText.trim()}
              className="h-10 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50 shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Speak Reply</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
