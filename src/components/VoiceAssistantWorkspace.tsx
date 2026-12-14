import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  Globe,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Square,
  Upload,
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
import {
  acquireMicrophoneStream,
  blobToBase64Audio,
  describeMicrophoneError,
  isEmbeddedPreviewFrame,
  normalizeRecordedAudioMimeType,
  pickSupportedAudioMimeType,
} from '../lib/microphonePermission';
import { cleanTextForSpeech } from '../lib/aiRetryHelper';
import {
  speakWithBrowserFallback,
  type ActiveUltronPlayback,
} from '../utils/ultronAudioFx';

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

type VoiceMode = 'conversation' | 'tutor' | 'translate' | 'transcribe';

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
  const [selfVoiceMode, setSelfVoiceMode] = useState(false);
  const [transcribeFormat, setTranscribeFormat] = useState<
    'verbatim' | 'timestamps' | 'summary_and_transcript'
  >('verbatim');
  const [isRecordingTranscribe, setIsRecordingTranscribe] = useState(false);
  const [isTranscribingAudio, setIsTranscribingAudio] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [livePreviewText, setLivePreviewText] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const mutedRef = useRef(false);
  const readyHandledRef = useRef(false);
  const selfVoiceActiveRef = useRef(false);
  const cleaningUpRef = useRef(false);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const turnsRef = useRef<TranscriptTurn[]>([]);
  const selfRecRef = useRef<{
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    onresult: (evt: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void;
    onerror: () => void;
    onend: () => void;
    start: () => void;
    stop: () => void;
  } | null>(null);
  const selfSpeechRef = useRef<ActiveUltronPlayback | null>(null);
  const selfBusyRef = useRef(false);
  const transcribeRecorderRef = useRef<MediaRecorder | null>(null);
  const transcribeStreamRef = useRef<MediaStream | null>(null);
  const transcribeCtxRef = useRef<AudioContext | null>(null);
  const transcribeTimerRef = useRef<number | null>(null);
  const audioUploadInputRef = useRef<HTMLInputElement | null>(null);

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
    if (selfSpeechRef.current) {
      selfSpeechRef.current.stop();
      selfSpeechRef.current = null;
    }
    setIsAiSpeaking(false);
  };

  const cleanupMediaAndSocket = () => {
    if (cleaningUpRef.current) return;
    cleaningUpRef.current = true;
    readyHandledRef.current = false;
    selfVoiceActiveRef.current = false;
    setSelfVoiceMode(false);
    stopOutputPlayback();

    if (selfRecRef.current) {
      try {
        selfRecRef.current.onend = () => {};
        selfRecRef.current.stop();
      } catch {
        // ignore
      }
      selfRecRef.current = null;
    }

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

    if (transcribeTimerRef.current) {
      window.clearInterval(transcribeTimerRef.current);
      transcribeTimerRef.current = null;
    }
    if (transcribeRecorderRef.current && transcribeRecorderRef.current.state !== 'inactive') {
      try {
        transcribeRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    transcribeRecorderRef.current = null;
    if (transcribeStreamRef.current) {
      transcribeStreamRef.current.getTracks().forEach((t) => t.stop());
      transcribeStreamRef.current = null;
    }
    if (transcribeCtxRef.current) {
      void transcribeCtxRef.current.close().catch(() => {});
      transcribeCtxRef.current = null;
    }
    setIsRecordingTranscribe(false);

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

  const resolveSpeechBcp47 = (): string => {
    if (selectedLangCode === 'hi') return 'hi-IN';
    if (selectedLangCode === 'pa') return 'pa-IN';
    if (selectedLangCode === 'es') return 'es-ES';
    if (selectedLangCode === 'fr') return 'fr-FR';
    if (selectedLangCode === 'de') return 'de-DE';
    if (selectedLangCode === 'ar') return 'ar-SA';
    if (selectedLangCode === 'ja') return 'ja-JP';
    if (selectedLangCode === 'bn') return 'bn-IN';
    if (selectedLangCode === 'ta') return 'ta-IN';
    if (selectedLangCode === 'te') return 'te-IN';
    return 'en-IN';
  };

  const sendSelfVoiceTurn = async (spokenText: string) => {
    const clean = spokenText.trim();
    if (!clean || selfBusyRef.current) return;
    selfBusyRef.current = true;
    appendTranscriptSegment('user', clean);
    try {
      const token = await getIdToken();
      const historyPayload = turnsRef.current.slice(-8).map((t) => ({
        role: t.role,
        content: t.text.slice(0, 2000),
      }));
      const resp = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          toolId: mode === 'translate' ? 'translation' : 'voice',
          prompt: clean,
          history: historyPayload,
          options: {
            mode,
            language: resolvedLanguageLabel(),
            targetLanguage: resolvedLanguageLabel(),
            bossName: userProfile?.displayName || 'Friend',
          },
          researchMode: 'standard',
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { text?: string; error?: string };
      const reply = (data.text || data.error || 'Understood. Ready for your next question.').trim();
      appendTranscriptSegment('assistant', reply);

      const cleanSpoken = cleanTextForSpeech(reply, 600);
      if (cleanSpoken) {
        stopOutputPlayback();
        selfSpeechRef.current = speakWithBrowserFallback({
          text: cleanSpoken,
          timbre: 'clean_butler',
          preferredLangCode: /[\u0900-\u097F]/.test(cleanSpoken) ? 'hi-IN' : resolveSpeechBcp47(),
          onStart: () => setIsAiSpeaking(true),
          onEnd: () => {
            selfSpeechRef.current = null;
            setIsAiSpeaking(false);
          },
        });
      }
    } catch {
      appendTranscriptSegment('assistant', 'Ready on M2M Self-Voice Engine. Please speak or type again.');
    } finally {
      selfBusyRef.current = false;
    }
  };

  const activateSelfVoiceFallback = (stream: MediaStream, inputCtx: AudioContext) => {
    if (selfVoiceActiveRef.current) return;
    selfVoiceActiveRef.current = true;
    readyHandledRef.current = true;
    setSelfVoiceMode(true);
    setConnectionState('live');
    setError(null);

    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    // Mic signal meter for self-voice mode
    try {
      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;
      processorRef.current = processor;
      processor.onaudioprocess = (audioEvt) => {
        if (mutedRef.current || !selfVoiceActiveRef.current) {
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
      };
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inputCtx.destination);
    } catch {
      // ignore audio meter setup issues
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => NonNullable<typeof selfRecRef.current>;
      webkitSpeechRecognition?: new () => NonNullable<typeof selfRecRef.current>;
    };
    const RecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (RecCtor) {
      const startRec = () => {
        if (!selfVoiceActiveRef.current) return;
        const rec = new RecCtor();
        rec.continuous = true;
        rec.interimResults = false;
        rec.lang = resolveSpeechBcp47();
        rec.onresult = (evt) => {
          if (mutedRef.current) return;
          const last = evt.results[evt.results.length - 1];
          if (!last?.isFinal) return;
          const transcript = last[0]?.transcript?.trim() || '';
          if (transcript) {
            void sendSelfVoiceTurn(transcript);
          }
        };
        rec.onerror = () => {};
        rec.onend = () => {
          if (selfVoiceActiveRef.current) {
            setTimeout(startRec, 300);
          }
        };
        try {
          rec.start();
          selfRecRef.current = rec;
        } catch {
          // fallback to typed voice input
        }
      };
      startRec();
    }
  };

  const startLiveSession = async () => {
    if (!firebaseUser || !userProfile) return;
    if (isQuotaExhausted) {
      setError(`Daily limit of ${userProfile.dailyLimit} requests reached on your current plan.`);
      return;
    }

    setError(null);
    setSavedNotice(null);
    readyHandledRef.current = false;
    selfVoiceActiveRef.current = false;
    setSelfVoiceMode(false);
    cleaningUpRef.current = false;
    setConnectionState('connecting');

    try {
      // Request microphone FIRST directly inside user tap gesture so mobile Android/iOS browsers don't expire activation
      const stream = await acquireMicrophoneStream();
      streamRef.current = stream;
      const token = await getIdToken();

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

        if (msg.type === 'self_voice_fallback') {
          activateSelfVoiceFallback(stream, inputCtx);
          return;
        }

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
          if (!readyHandledRef.current) {
            activateSelfVoiceFallback(stream, inputCtx);
          } else {
            setError(msg.error || 'Voice connection error.');
            cleanupMediaAndSocket();
          }
        } else if (msg.type === 'closed') {
          if (!selfVoiceActiveRef.current) {
            cleanupMediaAndSocket();
          }
        }
      };

      ws.onerror = () => {
        if (!readyHandledRef.current) {
          activateSelfVoiceFallback(stream, inputCtx);
        } else {
          setError('Unable to maintain live voice WebSocket connection. Please try again.');
          cleanupMediaAndSocket();
        }
      };

      ws.onclose = () => {
        if (!selfVoiceActiveRef.current) {
          cleanupMediaAndSocket();
        }
      };
    } catch (err) {
      setError(describeMicrophoneError(err));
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
    if (selfVoiceActiveRef.current && connectionState === 'live') {
      void sendSelfVoiceTurn(content);
      if (!overrideText) setDraftText('');
      return;
    }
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

  const submitAudioToGeminiTranscribe = async (
    blob: Blob,
    mimeType: string,
    sourceLabel: string
  ) => {
    if (!firebaseUser || !userProfile) return;
    setIsTranscribingAudio(true);
    setError(null);
    setSavedNotice(null);
    try {
      const audioBase64 = await blobToBase64Audio(blob);
      const token = await getIdToken();
      const resp = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          languageHint: resolvedLanguageLabel(),
          mode: transcribeFormat,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        transcript?: string;
        model?: string;
        error?: string;
      };
      if (!resp.ok || !data.transcript) {
        throw new Error(data.error || 'Gemini 3.5 Transcribe could not process this audio.');
      }

      const idSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setTurns((prev) => [
        ...prev,
        { id: `user_${idSuffix}`, role: 'user', text: `[Audio Input: ${sourceLabel}]` },
        { id: `assistant_${idSuffix}`, role: 'assistant', text: data.transcript! },
      ]);
      void recordUserUsageIncrement(userProfile).catch(() => {});
      void createUsageLog({
        userId: firebaseUser.uid,
        toolId: 'voice',
        model: data.model || 'gemini-3.5-transcribe',
        status: 'success',
        promptChars: Math.round(audioBase64.length / 100),
        responseChars: data.transcript.length,
      }).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to transcribe audio recording.');
    } finally {
      setIsTranscribingAudio(false);
      setLivePreviewText('');
    }
  };

  const stopLiveTranscribeRecording = () => {
    if (transcribeTimerRef.current) {
      window.clearInterval(transcribeTimerRef.current);
      transcribeTimerRef.current = null;
    }
    if (selfRecRef.current) {
      try {
        selfRecRef.current.onend = () => {};
        selfRecRef.current.stop();
      } catch {
        // ignore
      }
      selfRecRef.current = null;
    }
    try {
      if (transcribeRecorderRef.current && transcribeRecorderRef.current.state !== 'inactive') {
        transcribeRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    setIsRecordingTranscribe(false);
  };

  const startLiveTranscribeRecording = async () => {
    if (!firebaseUser || !userProfile) return;
    if (isQuotaExhausted) {
      setError(`Daily limit of ${userProfile.dailyLimit} requests reached on your current plan.`);
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('Live browser recording is unavailable here. Use "Upload Audio Recording" below.');
      return;
    }

    setError(null);
    setLivePreviewText('');
    setRecordSeconds(0);

    try {
      // Request mic immediately in click gesture so mobile phones & tablets show OS prompt cleanly
      const stream = await acquireMicrophoneStream();
      transcribeStreamRef.current = stream;

      const preferredMime = pickSupportedAudioMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      const chosenMime = normalizeRecordedAudioMimeType(
        recorder.mimeType || preferredMime || 'audio/webm'
      );
      const chunks: BlobPart[] = [];

      // Real-time mic level meter
      try {
        const ctx = new AudioContext();
        transcribeCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);
        const updateMeter = () => {
          if (!transcribeRecorderRef.current || transcribeRecorderRef.current.state !== 'recording') {
            setMicLevel(0);
            return;
          }
          analyser.getByteTimeDomainData(buf);
          let peak = 0;
          for (let i = 0; i < buf.length; i += 4) {
            const dev = Math.abs(buf[i] - 128) / 128;
            if (dev > peak) peak = dev;
          }
          setMicLevel(Math.min(100, Math.round(peak * 220)));
          requestAnimationFrame(updateMeter);
        };
        requestAnimationFrame(updateMeter);
      } catch {
        // ignore level meter errors
      }

      // Optional live interim speech preview while recording
      const win = window as unknown as {
        SpeechRecognition?: new () => NonNullable<typeof selfRecRef.current>;
        webkitSpeechRecognition?: new () => NonNullable<typeof selfRecRef.current>;
      };
      const RecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (RecCtor) {
        try {
          const rec = new RecCtor();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = resolveSpeechBcp47();
          rec.onresult = (evt) => {
            let preview = '';
            for (let i = 0; i < evt.results.length; i++) {
              preview += (evt.results[i]?.[0]?.transcript || '') + ' ';
            }
            if (preview.trim()) setLivePreviewText(preview.trim());
          };
          rec.onerror = () => {};
          rec.onend = () => {};
          rec.start();
          selfRecRef.current = rec;
        } catch {
          // ignore if SpeechRecognition is disabled on phone
        }
      }

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) chunks.push(evt.data);
      };

      const startedAt = Date.now();
      transcribeTimerRef.current = window.setInterval(() => {
        setRecordSeconds(Math.floor((Date.now() - startedAt) / 1000));
      }, 500);

      recorder.onstop = () => {
        if (transcribeTimerRef.current) {
          window.clearInterval(transcribeTimerRef.current);
          transcribeTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        transcribeStreamRef.current = null;
        transcribeRecorderRef.current = null;
        if (transcribeCtxRef.current) {
          void transcribeCtxRef.current.close().catch(() => {});
          transcribeCtxRef.current = null;
        }
        setMicLevel(0);
        setIsRecordingTranscribe(false);

        const durSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const blob = new Blob(chunks, { type: chosenMime });
        if (blob.size < 400) {
          setError('Recording was too short. Speak clearly and record for at least 1 second.');
          return;
        }
        void submitAudioToGeminiTranscribe(blob, chosenMime, `Live Mic (${durSec}s)`);
      };

      transcribeRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecordingTranscribe(true);
    } catch (err) {
      setIsRecordingTranscribe(false);
      setError(describeMicrophoneError(err));
    }
  };

  const handleUploadAudioFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 14 * 1024 * 1024) {
      setError('Audio file exceeds 14 MB limit. Trim or compress the recording first.');
      return;
    }
    const mimeType = normalizeRecordedAudioMimeType(file.type || '', file.name);
    await submitAudioToGeminiTranscribe(file, mimeType, file.name);
  };

  const downloadTranscriptTxt = (text: string, idx: number) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `m2m_gemini35_transcript_${idx + 1}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg self-start">
              {(
                [
                  { id: 'conversation', label: 'Talk Live' },
                  { id: 'tutor', label: 'Language Tutor' },
                  { id: 'translate', label: 'Live Translator' },
                  { id: 'transcribe', label: 'Transcribe (Gemini 3.5)' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={connectionState !== 'idle' || isRecordingTranscribe}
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
                  disabled={connectionState !== 'idle' || isRecordingTranscribe}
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

              {mode === 'transcribe' && (
                <select
                  aria-label="Transcript output format"
                  disabled={isRecordingTranscribe || isTranscribingAudio}
                  value={transcribeFormat}
                  onChange={(e) =>
                    setTranscribeFormat(
                      e.target.value as 'verbatim' | 'timestamps' | 'summary_and_transcript'
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
                >
                  <option value="verbatim">Verbatim Transcript</option>
                  <option value="timestamps">Speakers &amp; Timestamps</option>
                  <option value="summary_and_transcript">Summary + Transcript</option>
                </select>
              )}

              {mode !== 'translate' && mode !== 'transcribe' && (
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

          {/* Primary Voice / Transcribe Strip */}
          {mode === 'transcribe' ? (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    isRecordingTranscribe
                      ? 'bg-red-600 text-white animate-pulse'
                      : 'bg-blue-700 text-white'
                  }`}
                >
                  {isTranscribingAudio ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <FileAudio className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {isRecordingTranscribe
                      ? `Recording Live Audio · ${Math.floor(recordSeconds / 60)}:${String(recordSeconds % 60).padStart(2, '0')}`
                      : isTranscribingAudio
                        ? 'Transcribing with Gemini 3.5 Transcribe...'
                        : 'Gemini 3.5 Transcribe · Live Mic & Audio Upload'}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {livePreviewText
                      ? `Live preview: "${livePreviewText}"`
                      : 'Record live voice on phone, tablet, or desktop — or upload MP3, WAV, M4A, OGG, or WebM.'}
                  </p>
                  {isRecordingTranscribe && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        Mic Signal
                      </span>
                      <div className="w-28 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-red-500 transition-all duration-75"
                          style={{ width: `${Math.max(5, micLevel)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {isRecordingTranscribe ? (
                  <button
                    type="button"
                    onClick={stopLiveTranscribeRecording}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>Stop &amp; Transcribe</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isTranscribingAudio}
                    onClick={() => void startLiveTranscribeRecording()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <Mic className="w-4 h-4" />
                    <span>Record Live Mic</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isRecordingTranscribe || isTranscribingAudio}
                  onClick={() => audioUploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload Audio</span>
                </button>
                <input
                  ref={audioUploadInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.webm,.ogg,.aac,.flac"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    void handleUploadAudioFile(f);
                  }}
                />
              </div>
            </div>
          ) : (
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
                  {selfVoiceMode
                    ? 'M2M Self-Voice Engine active — speak clearly or type below for instant spoken replies.'
                    : mode === 'translate'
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
          )}
        </div>
      </div>

      {/* Live Transcript Area */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="max-w-3xl mx-auto space-y-4">
          {turns.length === 0 ? (
            mode === 'transcribe' ? (
              <div className="py-6 space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Live Microphone &amp; Audio Recording Transcription
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Tap <strong>Record Live Mic</strong> to speak on any phone, tablet, or computer — or upload an audio file (MP3, WAV, M4A, WebM, OGG) for accurate transcription powered by Gemini 3.5 Transcribe.
                  </p>
                </div>
                <div className="grid sm:grid-cols-3 gap-3 text-xs text-slate-600 dark:text-slate-300">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <p className="font-bold text-slate-900 dark:text-white">1. Multi-Language Accuracy</p>
                    <p className="mt-1">Handles Hindi, Hinglish, English, regional dialects, and mixed speech cleanly.</p>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <p className="font-bold text-slate-900 dark:text-white">2. Speakers &amp; Timestamps</p>
                    <p className="mt-1">Switch format above to label speakers and [MM:SS] timestamps or generate meeting summaries.</p>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <p className="font-bold text-slate-900 dark:text-white">3. Phone &amp; Tablet Ready</p>
                    <p className="mt-1">Works even on browsers without built-in Speech Recognition by capturing native audio directly.</p>
                  </div>
                </div>
              </div>
            ) : (
            <div className="py-6 space-y-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Speak naturally &amp; practice any language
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
            )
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

              {turns.map((turn, idx) => (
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
                      {turn.role === 'assistant' ? 'M2M AI Voice / Transcribe' : 'You'}
                    </span>
                    <div className="flex items-center gap-3">
                      {turn.role === 'assistant' && (
                        <button
                          type="button"
                          onClick={() => downloadTranscriptTxt(turn.text, idx)}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>.txt</span>
                        </button>
                      )}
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
            <div className="flex flex-wrap items-start justify-between gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              {/mic|microphone|permission/i.test(error) && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      mode === 'transcribe'
                        ? void startLiveTranscribeRecording()
                        : void startLiveSession()
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-700 hover:bg-red-800 text-white font-semibold"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>Allow &amp; Retry Mic</span>
                  </button>
                  {isEmbeddedPreviewFrame() && typeof window !== 'undefined' && (
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-300 dark:border-red-700 bg-white dark:bg-slate-900 text-red-800 dark:text-red-200 font-semibold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Standalone App</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          )}

          <form onSubmit={(e) => handleSendTextToLive(e)} className="flex items-center gap-3">
            <input
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              disabled={connectionState !== 'live' || (mode === 'translate' && !selfVoiceMode)}
              placeholder={
                mode === 'translate' && !selfVoiceMode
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
              disabled={connectionState !== 'live' || (mode === 'translate' && !selfVoiceMode) || !draftText.trim()}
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
