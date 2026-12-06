import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Cpu,
  ExternalLink,
  Mic,
  MicOff,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { useBackgroundPlayer } from './BackgroundPlayerContext';
import type { AppRoute } from '../components/Navbar';
import {
  playUltronProcessedAudio,
  speakWithBrowserFallback,
  type ActiveUltronPlayback,
  type UltronVoiceTimbre,
} from '../utils/ultronAudioFx';

export type UltronSpeechLocale =
  | 'en-IN'
  | 'hi-IN'
  | 'en-US'
  | 'en-GB'
  | 'pa-IN'
  | 'ur-PK'
  | 'es-ES'
  | 'fr-FR'
  | 'de-DE'
  | 'ar-SA'
  | 'ja-JP'
  | 'bn-IN'
  | 'ta-IN'
  | 'te-IN';

export interface VoiceprintProfile {
  bossName: string;
  wakeWord: string;
  enrolledAt: string;
  avgPitchHz: number;
  energySignature: number;
  strictMode: boolean;
  securityPin: string;
  timbre: UltronVoiceTimbre;
  language: string;
  speechLocale: UltronSpeechLocale;
  alwaysOnBackground: boolean;
  proactiveSuggestions: boolean;
}

export interface CommandLogEntry {
  id: string;
  role: 'boss' | 'ultron';
  text: string;
  actionBadge?: string;
  documentDraft?: string;
  timestamp: string;
}

export interface ConnectedBridgeDevice {
  deviceId: string;
  role: 'laptop-browser' | 'phone-browser' | 'desktop-agent' | 'phone-agent';
  deviceName: string;
  capabilities: string[];
  connectedAt: string;
}

const VOICE_PROFILE_KEY = 'm2m_ultron_voice_profile_v2';
const HA_CONFIG_KEY = 'm2m_ultron_ha_config_v1';
const DESKTOP_WS_KEY = 'm2m_ultron_desktop_ws_v1';
const BRIDGE_ROLE_KEY = 'm2m_ultron_bridge_role_v1';

function detectDefaultBridgeRole(): 'laptop-browser' | 'phone-browser' {
  if (typeof window === 'undefined') return 'laptop-browser';
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua) || window.innerWidth < 768) {
    return 'phone-browser';
  }
  return 'laptop-browser';
}

const DEFAULT_VOICE_PROFILE: VoiceprintProfile = {
  bossName: 'Boss',
  wakeWord: 'Hey ULTRON',
  enrolledAt: '',
  avgPitchHz: 0,
  energySignature: 0,
  strictMode: false,
  securityPin: '2026',
  timbre: 'ultron_metallic',
  language: 'Any Language (Auto)',
  speechLocale: 'en-IN',
  alwaysOnBackground: true,
  proactiveSuggestions: true,
};

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: (evt: {
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void;
  onerror: (evt: { error?: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
}

interface UltronContextValue {
  voiceProfile: VoiceprintProfile;
  saveVoiceProfile: (next: VoiceprintProfile) => void;
  voiceUnlocked: boolean;
  setVoiceUnlocked: (v: boolean) => void;
  isListening: boolean;
  isSpeaking: boolean;
  isProcessing: boolean;
  wakeWordOnly: boolean;
  setWakeWordOnly: (v: boolean) => void;
  voiceOutputEnabled: boolean;
  setVoiceOutputEnabled: (v: boolean) => void;
  statusLabel: string;
  streamingReply: string;
  smartSuggestion: string | null;
  dismissSuggestion: () => void;
  error: string | null;
  setError: (err: string | null) => void;
  logs: CommandLogEntry[];
  clearLogs: () => void;
  // Voice & Command API
  executeUltronCommand: (rawCommand: string) => Promise<void>;
  toggleVoiceListening: () => void;
  stopSpeaking: () => void;
  testUltronVoice: () => Promise<void>;
  enrollVoiceprint: () => Promise<void>;
  enrollingVoice: boolean;
  // Local Python + ADB Agent
  desktopWsUrl: string;
  setDesktopWsUrl: (url: string) => void;
  desktopStatus: 'disconnected' | 'connecting' | 'connected';
  connectDesktopAgent: () => void;
  sendDesktopPayload: (payload: Record<string, unknown>) => boolean;
  // Cloud Phone <-> Laptop Bridge (/ws/ultron-bridge)
  bridgeRole: 'laptop-browser' | 'phone-browser';
  setBridgeRole: (role: 'laptop-browser' | 'phone-browser') => void;
  bridgeStatus: 'disconnected' | 'connecting' | 'connected';
  connectedDevices: ConnectedBridgeDevice[];
  selfDeviceId: string | null;
  pairingCode: string | null;
  pairingExpiresAt: string | null;
  generatePairingCode: () => Promise<void>;
  connectCloudBridge: () => Promise<void>;
  disconnectCloudBridge: () => void;
  sendBridgeCommand: (
    targetScope: 'phone' | 'desktop' | 'all',
    payload: Record<string, unknown>
  ) => boolean;
  // Smart Home
  haUrl: string;
  setHaUrl: (url: string) => void;
  haToken: string;
  setHaToken: (token: string) => void;
  // Root HUD visibility & route integration
  hudMinimized: boolean;
  setHudMinimized: (v: boolean) => void;
  registerHandlers: (handlers: {
    onNavigate?: (route: AppRoute) => void;
    onOpenAuth?: (mode: 'login' | 'signup') => void;
  }) => void;
  notifyRouteChange: (route: AppRoute) => void;
}

const UltronContext = createContext<UltronContextValue | null>(null);

export function UltronProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser, userProfile, isVerified, getIdToken } = useAuth();
  const { playVideo, hasPlayableVideo, metadata } = useBackgroundPlayer();

  const [voiceProfile, setVoiceProfile] = useState<VoiceprintProfile>(() => {
    try {
      const saved = localStorage.getItem(VOICE_PROFILE_KEY);
      if (saved) {
        return { ...DEFAULT_VOICE_PROFILE, ...(JSON.parse(saved) as Partial<VoiceprintProfile>) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_VOICE_PROFILE;
  });

  const [voiceUnlocked, setVoiceUnlocked] = useState(!voiceProfile.strictMode);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [enrollingVoice, setEnrollingVoice] = useState(false);
  const [wakeWordOnly, setWakeWordOnly] = useState(false);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [statusLabel, setStatusLabel] = useState('Listening mode');
  const [streamingReply, setStreamingReply] = useState('');
  const [smartSuggestion, setSmartSuggestion] = useState<string | null>(
    'Say "Hey ULTRON, open YouTube and play music" or connect your Phone & Laptop under Devices.'
  );
  const [error, setError] = useState<string | null>(null);
  const [hudMinimized, setHudMinimized] = useState(false);

  const [logs, setLogs] = useState<CommandLogEntry[]>([
    {
      id: 'welcome',
      role: 'ultron',
      text: 'Hello, Boss. ULTRON online in deep metallic voice mode. I stay active in the background across every M2M AI tool and speak every language fluently.',
      actionBadge: 'System Ready',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const [haUrl, setHaUrlState] = useState(() => {
    try {
      const raw = localStorage.getItem(HA_CONFIG_KEY);
      return raw ? (JSON.parse(raw) as { url?: string }).url || '' : '';
    } catch {
      return '';
    }
  });
  const [haToken, setHaTokenState] = useState(() => {
    try {
      const raw = localStorage.getItem(HA_CONFIG_KEY);
      return raw ? (JSON.parse(raw) as { token?: string }).token || '' : '';
    } catch {
      return '';
    }
  });

  const [desktopWsUrl, setDesktopWsUrlState] = useState(() => {
    try {
      return localStorage.getItem(DESKTOP_WS_KEY) || 'ws://127.0.0.1:8765';
    } catch {
      return 'ws://127.0.0.1:8765';
    }
  });
  const [desktopStatus, setDesktopStatus] = useState<'disconnected' | 'connecting' | 'connected'>(
    'disconnected'
  );

  const [bridgeRole, setBridgeRoleState] = useState<'laptop-browser' | 'phone-browser'>(() => {
    try {
      const saved = localStorage.getItem(BRIDGE_ROLE_KEY);
      if (saved === 'laptop-browser' || saved === 'phone-browser') return saved;
    } catch {
      // ignore
    }
    return detectDefaultBridgeRole();
  });
  const [bridgeStatus, setBridgeStatus] = useState<'disconnected' | 'connecting' | 'connected'>(
    'disconnected'
  );
  const [connectedDevices, setConnectedDevices] = useState<ConnectedBridgeDevice[]>([]);
  const [selfDeviceId, setSelfDeviceId] = useState<string | null>(null);
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [pairingExpiresAt, setPairingExpiresAt] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const desktopSocketRef = useRef<WebSocket | null>(null);
  const bridgeSocketRef = useRef<WebSocket | null>(null);
  const activePlaybackRef = useRef<ActiveUltronPlayback | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const navigateHandlerRef = useRef<(route: AppRoute) => void>(() => {});
  const openAuthHandlerRef = useRef<(mode: 'login' | 'signup') => void>(() => {});

  const registerHandlers = useCallback(
    (handlers: {
      onNavigate?: (route: AppRoute) => void;
      onOpenAuth?: (mode: 'login' | 'signup') => void;
    }) => {
      if (handlers.onNavigate) navigateHandlerRef.current = handlers.onNavigate;
      if (handlers.onOpenAuth) openAuthHandlerRef.current = handlers.onOpenAuth;
    },
    []
  );

  const saveVoiceProfile = useCallback((next: VoiceprintProfile) => {
    setVoiceProfile(next);
    try {
      localStorage.setItem(VOICE_PROFILE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const setHaUrl = useCallback(
    (url: string) => {
      setHaUrlState(url);
      try {
        localStorage.setItem(HA_CONFIG_KEY, JSON.stringify({ url, token: haToken }));
      } catch {
        // ignore
      }
    },
    [haToken]
  );

  const setHaToken = useCallback(
    (token: string) => {
      setHaTokenState(token);
      try {
        localStorage.setItem(HA_CONFIG_KEY, JSON.stringify({ url: haUrl, token }));
      } catch {
        // ignore
      }
    },
    [haUrl]
  );

  const setDesktopWsUrl = useCallback((url: string) => {
    setDesktopWsUrlState(url);
    try {
      localStorage.setItem(DESKTOP_WS_KEY, url);
    } catch {
      // ignore
    }
  }, []);

  const setBridgeRole = useCallback((role: 'laptop-browser' | 'phone-browser') => {
    setBridgeRoleState(role);
    try {
      localStorage.setItem(BRIDGE_ROLE_KEY, role);
    } catch {
      // ignore
    }
  }, []);

  const appendLog = useCallback((entry: Omit<CommandLogEntry, 'id' | 'timestamp'>) => {
    setLogs((prev) => [
      ...prev.slice(-60),
      {
        ...entry,
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  }, []);

  const clearLogs = useCallback(() => {
    setLogs([
      {
        id: `welcome_${Date.now()}`,
        role: 'ultron',
        text: `Standing by, ${voiceProfile.bossName}. Listening across M2M AI.`,
        actionBadge: 'Cleared',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  }, [voiceProfile.bossName]);

  const stopSpeaking = useCallback(() => {
    if (activePlaybackRef.current) {
      activePlaybackRef.current.stop();
      activePlaybackRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakUltronReply = useCallback(
    async (text: string) => {
      if (!voiceOutputEnabled) return;
      const clean = text
        .replace(/```[\s\S]*?```/g, ' Document block ready on screen. ')
        .replace(/[#*_`>\[\]]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 650);
      if (!clean) return;

      stopSpeaking();

      const timbre = voiceProfile.timbre || 'ultron_metallic';
      // Fenrir is the deepest commanding prebuilt voice, shaped further with Web Audio metallic resonators
      const prebuiltVoice = timbre === 'clean_butler' ? 'Charon' : 'Fenrir';
      const voiceDirection =
        timbre === 'clean_butler'
          ? 'Confident, crisp, polite AI butler voice'
          : 'Deep, calm, commanding, authoritative synthetic AI intelligence with dramatic precision';

      if (firebaseUser && isVerified) {
        try {
          setIsSpeaking(true);
          const token = await getIdToken();
          const resp = await fetch('/api/ai/tts', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              text: clean,
              voiceName: prebuiltVoice,
              style: voiceDirection,
            }),
          });
          const data = (await resp.json()) as { audioBase64?: string };
          if (resp.ok && data.audioBase64) {
            const playback = await playUltronProcessedAudio({
              audioBase64: data.audioBase64,
              timbre,
              onStart: () => setIsSpeaking(true),
              onEnd: () => {
                activePlaybackRef.current = null;
                setIsSpeaking(false);
              },
            });
            activePlaybackRef.current = playback;
            return;
          }
        } catch {
          // Fall seamlessly back to browser speech synthesis
        }
      }

      const fallback = speakWithBrowserFallback({
        text: clean,
        timbre,
        preferredLangCode: voiceProfile.speechLocale,
        onStart: () => setIsSpeaking(true),
        onEnd: () => {
          activePlaybackRef.current = null;
          setIsSpeaking(false);
        },
      });
      activePlaybackRef.current = fallback;
    },
    [
      voiceOutputEnabled,
      stopSpeaking,
      voiceProfile.timbre,
      voiceProfile.speechLocale,
      firebaseUser,
      isVerified,
      getIdToken,
    ]
  );

  const testUltronVoice = useCallback(async () => {
    const sample =
      voiceProfile.language === 'Hindi (हिन्दी)' || voiceProfile.speechLocale === 'hi-IN'
        ? `मैं अल्ट्रॉन हूँ, ${voiceProfile.bossName}। आपके सभी सिस्टम और डिवाइस मेरे नियंत्रण में तैयार हैं।`
        : `I am ULTRON, ${voiceProfile.bossName}. All systems, voice recognition, and cross-device bridges are online and awaiting your command.`;
    await speakUltronReply(sample);
  }, [voiceProfile.bossName, voiceProfile.language, voiceProfile.speechLocale, speakUltronReply]);

  const sendDesktopPayload = useCallback((payload: Record<string, unknown>): boolean => {
    const sock = desktopSocketRef.current;
    if (sock && sock.readyState === WebSocket.OPEN) {
      sock.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const sendBridgeCommand = useCallback(
    (targetScope: 'phone' | 'desktop' | 'all', payload: Record<string, unknown>): boolean => {
      const sock = bridgeSocketRef.current;
      if (sock && sock.readyState === WebSocket.OPEN) {
        sock.send(
          JSON.stringify({
            type: 'command',
            targetScope,
            payload,
          })
        );
        return true;
      }
      return false;
    },
    []
  );

  const triggerHomeAssistant = useCallback(
    async (
      domain: string,
      service: string,
      data: Record<string, unknown> = {}
    ): Promise<{ ok: boolean; detail: string }> => {
      if (!haUrl.trim() || !haToken.trim()) {
        return {
          ok: false,
          detail:
            'Smart device controller is ready — connect Home Assistant under Devices & Phone Bridge to control physical hardware.',
        };
      }
      try {
        const cleanBase = haUrl.trim().replace(/\/+$/, '');
        const resp = await fetch(`${cleanBase}/api/services/${domain}/${service}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${haToken.trim()}`,
          },
          body: JSON.stringify(data),
        });
        if (!resp.ok) {
          return { ok: false, detail: `Home Assistant responded with status ${resp.status}.` };
        }
        return {
          ok: true,
          detail: `Executed ${domain}.${service} on your connected Home Assistant.`,
        };
      } catch {
        return {
          ok: false,
          detail: 'Could not reach Home Assistant endpoint (check URL/CORS on your local network).',
        };
      }
    },
    [haUrl, haToken]
  );

  // Execute incoming cross-device command when this browser acts as Phone or Laptop target
  const handleIncomingBridgeCommand = useCallback(
    (fromName: string, payload: Record<string, unknown>) => {
      const action = typeof payload.action === 'string' ? payload.action : '';
      if (action === 'play_youtube' && typeof payload.url === 'string') {
        playVideo(payload.url, 0);
        const msg = `Playing YouTube from ${fromName}: ${typeof payload.title === 'string' ? payload.title : payload.url}`;
        appendLog({ role: 'ultron', text: msg, actionBadge: 'Remote Play' });
        void speakUltronReply(msg);
        return;
      }
      if (action === 'navigate_m2m' && typeof payload.toolId === 'string') {
        navigateHandlerRef.current({ view: 'tool', toolId: payload.toolId });
        const msg = `Opened ${payload.toolId} workspace on command from ${fromName}.`;
        appendLog({ role: 'ultron', text: msg, actionBadge: 'Remote Nav' });
        void speakUltronReply(msg);
        return;
      }
      if (action === 'speak' && typeof payload.text === 'string') {
        appendLog({ role: 'ultron', text: payload.text, actionBadge: `From ${fromName}` });
        void speakUltronReply(payload.text);
        return;
      }
      if (action === 'suggestion' && typeof payload.text === 'string') {
        setSmartSuggestion(payload.text);
        appendLog({ role: 'ultron', text: payload.text, actionBadge: 'Cross-Device Suggestion' });
      }
    },
    [playVideo, appendLog, speakUltronReply]
  );

  const connectCloudBridge = useCallback(async () => {
    if (!firebaseUser || !isVerified) return;
    if (
      bridgeSocketRef.current &&
      (bridgeSocketRef.current.readyState === WebSocket.OPEN ||
        bridgeSocketRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    try {
      setBridgeStatus('connecting');
      const token = await getIdToken();
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/ultron-bridge`);
      bridgeSocketRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'register',
            token,
            role: bridgeRole,
            deviceName:
              bridgeRole === 'phone-browser'
                ? 'My Phone M2M Browser'
                : 'My Laptop M2M Console',
            capabilities: ['voice', 'youtube', 'navigate', 'suggestions'],
          })
        );
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
          if (msg.type === 'registered') {
            setBridgeStatus('connected');
            setSelfDeviceId(typeof msg.deviceId === 'string' ? msg.deviceId : null);
          } else if (msg.type === 'devices' && Array.isArray(msg.devices)) {
            setConnectedDevices(msg.devices as ConnectedBridgeDevice[]);
          } else if (msg.type === 'command' && msg.payload && typeof msg.payload === 'object') {
            handleIncomingBridgeCommand(
              typeof msg.fromDeviceName === 'string' ? msg.fromDeviceName : 'Paired Device',
              msg.payload as Record<string, unknown>
            );
          } else if (msg.type === 'command_result') {
            const summary = typeof msg.summary === 'string' ? msg.summary : 'Remote action finished.';
            const from = typeof msg.fromDeviceName === 'string' ? msg.fromDeviceName : 'Remote Agent';
            appendLog({
              role: 'ultron',
              text: summary,
              actionBadge: `${from}`,
            });
            setStatusLabel('Ready');
            if (summary.length < 220) {
              void speakUltronReply(summary);
            }
          } else if (msg.type === 'error' && typeof msg.error === 'string') {
            setError(msg.error);
          }
        } catch {
          // ignore malformed bridge message
        }
      };

      ws.onerror = () => setBridgeStatus('disconnected');
      ws.onclose = () => {
        setBridgeStatus('disconnected');
        setConnectedDevices([]);
        setSelfDeviceId(null);
      };
    } catch {
      setBridgeStatus('disconnected');
    }
  }, [
    firebaseUser,
    isVerified,
    getIdToken,
    bridgeRole,
    handleIncomingBridgeCommand,
    appendLog,
    speakUltronReply,
  ]);

  const disconnectCloudBridge = useCallback(() => {
    bridgeSocketRef.current?.close();
    bridgeSocketRef.current = null;
    setBridgeStatus('disconnected');
    setConnectedDevices([]);
    setSelfDeviceId(null);
  }, []);

  // Auto-connect Cloud Bridge when signed in & verified
  useEffect(() => {
    if (firebaseUser && isVerified) {
      void connectCloudBridge();
    } else {
      disconnectCloudBridge();
    }
  }, [firebaseUser, isVerified, bridgeRole, connectCloudBridge, disconnectCloudBridge]);

  const generatePairingCode = useCallback(async () => {
    if (!firebaseUser || !isVerified) {
      openAuthHandlerRef.current('login');
      return;
    }
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/ultron/pairing-code', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = (await resp.json()) as {
        pairingCode?: string;
        expiresAt?: string;
        error?: string;
      };
      if (!resp.ok || !data.pairingCode) {
        throw new Error(data.error || 'Could not generate pairing code.');
      }
      setPairingCode(data.pairingCode);
      setPairingExpiresAt(data.expiresAt || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate pairing code.');
    }
  }, [firebaseUser, isVerified, getIdToken]);

  const connectDesktopAgent = useCallback(() => {
    if (desktopStatus === 'connected') {
      desktopSocketRef.current?.close();
      desktopSocketRef.current = null;
      setDesktopStatus('disconnected');
      return;
    }

    try {
      localStorage.setItem(DESKTOP_WS_KEY, desktopWsUrl.trim());
      setDesktopStatus('connecting');
      const ws = new WebSocket(desktopWsUrl.trim());
      desktopSocketRef.current = ws;
      ws.onopen = () => setDesktopStatus('connected');
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as {
            type?: string;
            summary?: string;
          };
          if (msg.summary) {
            appendLog({
              role: 'ultron',
              text: msg.summary,
              actionBadge: 'Desktop + ADB Agent',
            });
          }
        } catch {
          // ignore
        }
      };
      ws.onerror = () => setDesktopStatus('disconnected');
      ws.onclose = () => setDesktopStatus('disconnected');
    } catch {
      setDesktopStatus('disconnected');
    }
  }, [desktopStatus, desktopWsUrl, appendLog]);

  const executeUltronCommand = useCallback(
    async (rawCommand: string) => {
      const trimmed = rawCommand.trim();
      if (!trimmed) return;

      if (voiceProfile.strictMode && !voiceUnlocked) {
        const rejection =
          'Unauthorized access rejected. Verify your Boss Voice PIN in Voice Identity first.';
        appendLog({ role: 'ultron', text: rejection, actionBadge: 'Access Denied' });
        void speakUltronReply(rejection);
        return;
      }

      if (!firebaseUser || !userProfile || !isVerified) {
        openAuthHandlerRef.current('login');
        return;
      }

      setError(null);
      setStreamingReply('');
      appendLog({ role: 'boss', text: trimmed });
      setIsProcessing(true);
      setStatusLabel('Processing...');

      const lower = trimmed.toLowerCase();

      try {
        const token = await getIdToken();

        // 1. Phone Touch / Open Phone App / Read Phone Screen / Call via ADB & Bridge
        const mentionsPhone =
          /\b(phone|mobile|android|whatsapp|instagram|snapchat|telegram|phone pe|tap on phone|touch phone|swipe phone|read phone|phone screen|call )\b/i.test(
            lower
          );
        if (mentionsPhone) {
          let phoneActionPayload: Record<string, unknown> | null = null;
          let intentDescription = '';

          if (/(read phone|what.*on my phone|phone screen|inspect phone)/i.test(lower)) {
            phoneActionPayload = { action: 'phone_read_screen' };
            intentDescription = 'Reading live Android screen UI layout via ADB';
          } else if (/(swipe\s+(up|down|left|right)|scroll\s+(up|down))/i.test(lower)) {
            const dirMatch = lower.match(/\b(up|down|left|right)\b/i);
            const direction = dirMatch ? dirMatch[1].toLowerCase() : 'up';
            phoneActionPayload = { action: 'phone_swipe', direction };
            intentDescription = `Swiping ${direction} on your phone screen`;
          } else if (/(tap|touch|click|press)\s+["']?([^"']+)["']?/i.test(lower)) {
            const m = trimmed.match(/(?:tap|touch|click|press)\s+(?:on\s+)?["']?(.+?)["']?(?:\s+on\s+(?:my\s+)?phone)?$/i);
            const targetText = (m?.[1] || '').trim();
            if (targetText && !/^(phone|screen)$/i.test(targetText)) {
              phoneActionPayload = { action: 'phone_smart_tap', targetText };
              intentDescription = `Locating & tapping "${targetText}" on your Android screen`;
            }
          } else if (/^call\s+|make a call/i.test(lower)) {
            const numMatch = trimmed.match(/(\+?\d[\d\s-]{5,16})/);
            if (numMatch) {
              phoneActionPayload = {
                action: 'phone_call',
                number: numMatch[1].replace(/[\s-]/g, ''),
              };
              intentDescription = `Dialing ${numMatch[1]} on your paired phone`;
            }
          } else if (/(open|launch|start|chalu)\s+/i.test(lower) && !/(youtube and play|coding|study|excel|business)/i.test(lower)) {
            const appMatch = lower.match(
              /\b(whatsapp|youtube|instagram|chrome|camera|settings|maps|spotify|telegram|gmail|phone|dialer|messages|calculator|gallery|photos|play store|facebook)\b/i
            );
            const appName = appMatch?.[1] || trimmed.replace(/^(hey\s+)?ultron[,\s]*/i, '').trim();
            phoneActionPayload = { action: 'phone_open_app', appName };
            intentDescription = `Opening ${appName} on your Android phone`;
          }

          if (phoneActionPayload) {
            const sentLocal = sendDesktopPayload(phoneActionPayload);
            const sentBridge = sendBridgeCommand('phone', phoneActionPayload);

            const hasPhoneAgent =
              sentLocal ||
              connectedDevices.some(
                (d) => d.role === 'desktop-agent' || d.role === 'phone-agent'
              );

            const reply = hasPhoneAgent
              ? `Understood, ${voiceProfile.bossName}. ${intentDescription} now.`
              : sentBridge
                ? `Command dispatched to your paired Phone browser, ${voiceProfile.bossName}. Note: to touch or launch external Android apps outside M2M AI, keep the free Laptop Python + Wireless ADB Agent running.`
                : `Phone bridge queued (${intentDescription}), ${voiceProfile.bossName}. Connect your Laptop Python + Wireless ADB Agent under Devices & Phone Bridge so ULTRON can touch and open every app on your phone.`;

            appendLog({
              role: 'ultron',
              text: reply,
              actionBadge: hasPhoneAgent ? 'Phone Bridge Executed' : 'ADB Setup Ready',
            });
            setStatusLabel('Listening mode');
            void speakUltronReply(reply);
            return;
          }
        }

        // 2. YouTube & Music Playback Command (plays right in persistent player + optional remote phone relay)
        if (/(youtube|play music|play song|play video|gaana|song baja|music baja)/i.test(lower)) {
          const cleanedQuery =
            trimmed
              .replace(/^(hey\s+)?ultron[,\s]*/i, '')
              .replace(/(open youtube( and)?|play( my)?|search youtube( for)?|on my phone|phone me)/gi, '')
              .trim() || 'top focus instrumental mix';

          const resp = await fetch(`/api/youtube/search?q=${encodeURIComponent(cleanedQuery)}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const data = (await resp.json()) as {
            videos?: Array<{ title: string; canonicalUrl: string; channelName: string }>;
          };

          const first = data.videos?.[0];
          if (first?.canonicalUrl) {
            const playOnPhone = /(on my phone|phone me|mobile)/i.test(lower);
            if (playOnPhone) {
              sendBridgeCommand('phone', {
                action: 'play_youtube',
                url: first.canonicalUrl,
                title: first.title,
              });
              sendDesktopPayload({ action: 'phone_open_url', url: first.canonicalUrl });
            } else {
              playVideo(first.canonicalUrl, 0);
              sendDesktopPayload({ action: 'open_url', url: first.canonicalUrl });
            }
            const reply = playOnPhone
              ? `Certainly, ${voiceProfile.bossName}. Sending "${first.title}" to your paired phone now.`
              : `Certainly, ${voiceProfile.bossName}. Playing "${first.title}" by ${first.channelName} in your persistent background player.`;
            appendLog({ role: 'ultron', text: reply, actionBadge: 'YouTube Playing' });
            setSmartSuggestion(
              `Tip: Switch to Coding, Chat, or Study anytime — "${first.title}" keeps playing and ULTRON stays active.`
            );
            setStatusLabel('YouTube Playing');
            void speakUltronReply(reply);
            return;
          }
        }

        // 3. Desktop App Launch or Document Typing Command
        if (
          /(desktop|laptop|type this document|write document|draft document|prepare .*document|write an email|open notepad|open chrome|open vs code|open calculator)/i.test(
            lower
          )
        ) {
          const appMatch = lower.match(/\bopen\s+(notepad|chrome|vs code|vscode|calculator|explorer|cmd|terminal|word|excel)\b/i);
          if (appMatch) {
            const appName = appMatch[1];
            const sentDesktop = sendDesktopPayload({ action: 'open_app', appName });
            sendBridgeCommand('desktop', { action: 'open_app', appName });
            const reply = sentDesktop
              ? `Certainly, ${voiceProfile.bossName}. Launching ${appName} on your desktop now.`
              : `Understood, ${voiceProfile.bossName}. Connect your local Python Desktop Agent on ws://127.0.0.1:8765 to launch ${appName} directly on your PC.`;
            appendLog({ role: 'ultron', text: reply, actionBadge: sentDesktop ? 'Desktop App' : 'Agent Offline' });
            setStatusLabel('Listening mode');
            void speakUltronReply(reply);
            return;
          }

          const resp = await fetch('/api/ai/generate', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              toolId: 'writing',
              prompt: `Prepare a complete, ready-to-use document or email for this voice command: ${trimmed}`,
              history: [],
              options: { tone: 'Professional', format: 'Document' },
              researchMode: 'standard',
            }),
          });
          const data = (await resp.json()) as { text?: string; error?: string };
          if (!resp.ok || !data.text) {
            throw new Error(data.error || 'Unable to prepare document.');
          }

          const typedOnDesktop =
            sendDesktopPayload({ action: 'type_text', text: data.text }) ||
            sendBridgeCommand('desktop', { action: 'type_text', text: data.text });

          const reply = typedOnDesktop
            ? `Understood, ${voiceProfile.bossName}. Document prepared and dispatched to your connected Desktop Agent for typing.`
            : `Understood, ${voiceProfile.bossName}. Your complete document is ready below to copy or send to your desktop.`;

          appendLog({
            role: 'ultron',
            text: reply,
            actionBadge: typedOnDesktop ? 'Sent to Desktop' : 'Document Ready',
            documentDraft: data.text,
          });
          setStatusLabel('Document Ready');
          void speakUltronReply(reply);
          return;
        }

        // 4. Open Specific M2M AI Workspace Tools
        if (
          /(open|launch|go to|switch to)\s+(coding|website builder|study|education|translate|image|video|excel|business|chat|google workspace|drive|gmail|tasks|sheets|slides)/i.test(
            lower
          )
        ) {
          let targetRoute: AppRoute = { view: 'tool', toolId: 'chat' };
          let targetLabel = 'AI Chat Assistant';

          if (/coding|website builder/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'coding' };
            targetLabel = 'AI Coding Assistant';
          } else if (/study|education/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'study' };
            targetLabel = 'AI Educating Assistant';
          } else if (/image/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'image' };
            targetLabel = 'AI Image Assistant';
          } else if (/video|youtube/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'video' };
            targetLabel = 'AI Video & YouTube Player';
          } else if (/translate/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'translation' };
            targetLabel = 'AI Translation Assistant';
          } else if (/excel/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'excel' };
            targetLabel = 'AI Excel Assistant';
          } else if (/business/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'business' };
            targetLabel = 'AI Business Assistant';
          } else if (/google workspace|drive|gmail|tasks|sheets|slides/.test(lower)) {
            targetRoute = { view: 'workspace' };
            targetLabel = 'Google Workspace';
          }

          const reply = `Certainly, ${voiceProfile.bossName}. Opening ${targetLabel}. I will remain active in the background.`;
          appendLog({ role: 'ultron', text: reply, actionBadge: `Open ${targetLabel}` });
          void speakUltronReply(reply);
          setTimeout(() => navigateHandlerRef.current(targetRoute), 350);
          return;
        }

        // 5. Smart Home Command
        if (/(light|lamp|ac|air conditioner|tv|television|switch|fan|thermostat)/i.test(lower)) {
          const turnOff = /\b(off|stop|close|disable|shut|band)\b/i.test(lower);
          const service = turnOff ? 'turn_off' : 'turn_on';
          const domain = /ac|air conditioner|thermostat/.test(lower)
            ? 'climate'
            : /tv|television/.test(lower)
              ? 'media_player'
              : /light|lamp/.test(lower)
                ? 'light'
                : 'switch';

          const haRes = await triggerHomeAssistant(domain, service);
          const reply = haRes.ok
            ? `Certainly, ${voiceProfile.bossName}. ${haRes.detail}`
            : `Understood, ${voiceProfile.bossName}. Command queued (${domain}.${service}). ${haRes.detail}`;
          appendLog({
            role: 'ultron',
            text: reply,
            actionBadge: haRes.ok ? 'Smart Device Executed' : 'Bridge Ready',
          });
          setStatusLabel(haRes.ok ? 'Device Updated' : 'Listening mode');
          void speakUltronReply(reply);
          return;
        }

        // 6. Ultrafast Streaming AI Brain (ThinkingLevel.MINIMAL unless deep research asked)
        const wantsDeep = /(deep research|detailed report|full research|comprehensive)/i.test(lower);
        const recentHistory = logs
          .slice(-6)
          .filter((l) => l.id !== 'welcome')
          .map((l) => ({
            role: (l.role === 'boss' ? 'user' : 'assistant') as 'user' | 'assistant',
            content: l.text.slice(0, 1200),
          }));

        const resp = await fetch('/api/ai/stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            toolId: 'ultron',
            prompt: trimmed,
            history: recentHistory,
            options: {
              bossName: voiceProfile.bossName,
              language: voiceProfile.language,
            },
            researchMode: wantsDeep ? 'deep_research' : 'standard',
          }),
        });

        if (!resp.ok || !resp.body) {
          const errData = (await resp.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData.error || 'ULTRON fast stream failed.');
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let fullText = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';
          for (const frame of parts) {
            const line = frame.trim();
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;
            try {
              const event = JSON.parse(jsonStr) as {
                type?: string;
                text?: string;
                error?: string;
              };
              if (event.type === 'chunk' && event.text) {
                fullText += event.text;
                setStreamingReply(fullText);
              } else if (event.type === 'done' && event.text) {
                fullText = event.text;
              } else if (event.type === 'error' && event.error) {
                throw new Error(event.error);
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && parseErr.message !== 'Unexpected end of JSON input') {
                throw parseErr;
              }
            }
          }
        }

        setStreamingReply('');
        if (!fullText.trim()) {
          throw new Error('No response returned.');
        }

        appendLog({ role: 'ultron', text: fullText, actionBadge: 'Fast AI Brain' });
        setStatusLabel('Listening mode');
        void speakUltronReply(fullText);
      } catch (err) {
        setStreamingReply('');
        const msg = err instanceof Error ? err.message : 'Unable to execute command.';
        setError(msg);
        setStatusLabel('Listening mode');
      } finally {
        setIsProcessing(false);
      }
    },
    [
      voiceProfile.strictMode,
      voiceProfile.bossName,
      voiceProfile.language,
      voiceUnlocked,
      firebaseUser,
      userProfile,
      isVerified,
      getIdToken,
      logs,
      connectedDevices,
      playVideo,
      appendLog,
      speakUltronReply,
      sendDesktopPayload,
      sendBridgeCommand,
      triggerHomeAssistant,
    ]
  );

  // Latest command executor ref so continuous SpeechRecognition never holds stale closure
  const executeRef = useRef(executeUltronCommand);
  useEffect(() => {
    executeRef.current = executeUltronCommand;
  }, [executeUltronCommand]);

  const startRecognitionInstance = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const RecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      setError(
        'Browser speech recognition is not supported here. Use Live Voice or the Python Desktop Agent.'
      );
      shouldKeepListeningRef.current = false;
      setIsListening(false);
      return;
    }

    const recognition = new RecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = voiceProfile.speechLocale || 'en-IN';

    recognition.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      if (!last?.isFinal) return;
      const transcript = last[0]?.transcript?.trim() || '';
      if (!transcript) return;

      const wakeLower = voiceProfile.wakeWord.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
      const spokenLower = transcript.toLowerCase();
      if (wakeWordOnly && wakeLower && !spokenLower.includes(wakeLower) && !spokenLower.includes('ultron')) {
        setStatusLabel(`Waiting for "${voiceProfile.wakeWord}"...`);
        return;
      }

      void executeRef.current(transcript);
    };

    recognition.onerror = (evt) => {
      if (evt?.error === 'not-allowed' || evt?.error === 'service-not-allowed') {
        shouldKeepListeningRef.current = false;
        setIsListening(false);
        setError('Microphone permission denied. Allow microphone access for touchless commands.');
        setStatusLabel('Permission needed');
      }
    };

    recognition.onend = () => {
      if (shouldKeepListeningRef.current && voiceProfile.alwaysOnBackground) {
        if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = window.setTimeout(() => {
          if (shouldKeepListeningRef.current) {
            try {
              startRecognitionInstance();
            } catch {
              setIsListening(false);
            }
          }
        }, 280);
      } else {
        setIsListening(false);
        setStatusLabel('Standing by');
      }
    };

    try {
      recognition.start();
      recognitionRef.current = recognition;
      setIsListening(true);
      setStatusLabel(
        voiceProfile.alwaysOnBackground ? 'Always-On Background Listening' : 'Listening mode'
      );
    } catch {
      setIsListening(false);
    }
  }, [voiceProfile.speechLocale, voiceProfile.wakeWord, voiceProfile.alwaysOnBackground, wakeWordOnly]);

  const toggleVoiceListening = useCallback(() => {
    if (isListening || shouldKeepListeningRef.current) {
      shouldKeepListeningRef.current = false;
      if (restartTimerRef.current) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setIsListening(false);
      setStatusLabel('Standing by');
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      return;
    }

    setError(null);
    shouldKeepListeningRef.current = true;
    startRecognitionInstance();

    // Request Screen Wake Lock so hands-free touchless commands stay responsive
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock) {
      void nav.wakeLock
        .request('screen')
        .then((sentinel) => {
          wakeLockRef.current = sentinel;
        })
        .catch(() => {});
    }

    // Register MediaSession metadata so lock-screen/headset media controls stay aware of ULTRON
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: 'ULTRON Personal Assistant',
          artist: `Active for ${voiceProfile.bossName}`,
          album: 'M2M AI Voice OS',
        });
        navigator.mediaSession.setActionHandler('play', () => {
          if (!shouldKeepListeningRef.current) {
            shouldKeepListeningRef.current = true;
            startRecognitionInstance();
          }
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          stopSpeaking();
        });
      } catch {
        // ignore unsupported browser mediaSession fields
      }
    }
  }, [isListening, startRecognitionInstance, voiceProfile.bossName, stopSpeaking]);

  const enrollVoiceprint = useCallback(async () => {
    setError(null);
    setEnrollingVoice(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      let energySum = 0;
      let peakBinSum = 0;
      const samples = 15;

      for (let i = 0; i < samples; i++) {
        await new Promise((r) => setTimeout(r, 150));
        analyser.getByteFrequencyData(freqData);
        let maxVal = 0;
        let maxIdx = 0;
        let frameSum = 0;
        for (let b = 2; b < freqData.length / 2; b++) {
          frameSum += freqData[b];
          if (freqData[b] > maxVal) {
            maxVal = freqData[b];
            maxIdx = b;
          }
        }
        energySum += frameSum / (freqData.length / 2);
        peakBinSum += (maxIdx * ctx.sampleRate) / analyser.fftSize;
      }

      for (const track of stream.getTracks()) track.stop();
      void ctx.close();

      saveVoiceProfile({
        ...voiceProfile,
        enrolledAt: new Date().toLocaleString(),
        avgPitchHz: Math.round(peakBinSum / samples),
        energySignature: Math.round(energySum / samples),
      });
    } catch {
      setError('Microphone permission is required to record your personal voiceprint.');
    } finally {
      setEnrollingVoice(false);
    }
  }, [voiceProfile, saveVoiceProfile]);

  const notifyRouteChange = useCallback(
    (route: AppRoute) => {
      if (!voiceProfile.proactiveSuggestions) return;
      if (route.view === 'tool' && route.toolId === 'coding') {
        setSmartSuggestion(
          'ULTRON Suggestion: Tell me "Hey ULTRON, build a dashboard" or keep coding while YouTube plays.'
        );
      } else if (route.view === 'tool' && route.toolId === 'video') {
        setSmartSuggestion(
          hasPlayableVideo && metadata?.title
            ? `ULTRON Suggestion: Listening in background while "${metadata.title.slice(0, 40)}" plays.`
            : 'ULTRON Suggestion: Say "Hey ULTRON, play lo-fi coding beats" to start any video hands-free.'
        );
      } else if (route.view === 'tool' && route.toolId === 'chat') {
        setSmartSuggestion(
          'ULTRON Suggestion: Live 2026 Research is active here, or speak a command to control your phone & desktop.'
        );
      }
    },
    [voiceProfile.proactiveSuggestions, hasPlayableVideo, metadata?.title]
  );

  // Clean up only when the entire app unmounts
  useEffect(() => {
    return () => {
      shouldKeepListeningRef.current = false;
      if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
      recognitionRef.current?.stop();
      desktopSocketRef.current?.close();
      bridgeSocketRef.current?.close();
      stopSpeaking();
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
      }
    };
  }, [stopSpeaking]);

  const value = useMemo<UltronContextValue>(
    () => ({
      voiceProfile,
      saveVoiceProfile,
      voiceUnlocked,
      setVoiceUnlocked,
      isListening,
      isSpeaking,
      isProcessing,
      wakeWordOnly,
      setWakeWordOnly,
      voiceOutputEnabled,
      setVoiceOutputEnabled,
      statusLabel,
      streamingReply,
      smartSuggestion,
      dismissSuggestion: () => setSmartSuggestion(null),
      error,
      setError,
      logs,
      clearLogs,
      executeUltronCommand,
      toggleVoiceListening,
      stopSpeaking,
      testUltronVoice,
      enrollVoiceprint,
      enrollingVoice,
      desktopWsUrl,
      setDesktopWsUrl,
      desktopStatus,
      connectDesktopAgent,
      sendDesktopPayload,
      bridgeRole,
      setBridgeRole,
      bridgeStatus,
      connectedDevices,
      selfDeviceId,
      pairingCode,
      pairingExpiresAt,
      generatePairingCode,
      connectCloudBridge,
      disconnectCloudBridge,
      sendBridgeCommand,
      haUrl,
      setHaUrl,
      haToken,
      setHaToken,
      hudMinimized,
      setHudMinimized,
      registerHandlers,
      notifyRouteChange,
    }),
    [
      voiceProfile,
      saveVoiceProfile,
      voiceUnlocked,
      isListening,
      isSpeaking,
      isProcessing,
      wakeWordOnly,
      voiceOutputEnabled,
      statusLabel,
      streamingReply,
      smartSuggestion,
      error,
      logs,
      clearLogs,
      executeUltronCommand,
      toggleVoiceListening,
      stopSpeaking,
      testUltronVoice,
      enrollVoiceprint,
      enrollingVoice,
      desktopWsUrl,
      setDesktopWsUrl,
      desktopStatus,
      connectDesktopAgent,
      sendDesktopPayload,
      bridgeRole,
      setBridgeRole,
      bridgeStatus,
      connectedDevices,
      selfDeviceId,
      pairingCode,
      pairingExpiresAt,
      generatePairingCode,
      connectCloudBridge,
      disconnectCloudBridge,
      sendBridgeCommand,
      haUrl,
      setHaUrl,
      haToken,
      setHaToken,
      hudMinimized,
      registerHandlers,
      notifyRouteChange,
    ]
  );

  return <UltronContext.Provider value={value}>{children}</UltronContext.Provider>;
}

export function useUltron() {
  const ctx = useContext(UltronContext);
  if (!ctx) {
    throw new Error('useUltron must be used within UltronProvider');
  }
  return ctx;
}

interface PersistentUltronHudProps {
  isOnUltronTool: boolean;
  onOpenUltronTool: () => void;
}

/**
 * Floating root-level ULTRON Background Bar.
 * Keeps touchless wake-word listening, voice replies, suggestions, and phone/desktop bridge visible
 * when switching away from the ULTRON page to any other M2M AI workspace or tool.
 */
export function PersistentUltronHud({
  isOnUltronTool,
  onOpenUltronTool,
}: PersistentUltronHudProps) {
  const {
    isListening,
    isSpeaking,
    isProcessing,
    statusLabel,
    smartSuggestion,
    dismissSuggestion,
    toggleVoiceListening,
    stopSpeaking,
    connectedDevices,
    desktopStatus,
    hudMinimized,
    setHudMinimized,
  } = useUltron();
  const { hasPlayableVideo, miniCorner } = useBackgroundPlayer();

  // Inside the full ULTRON workspace, we don't need a duplicate floating bar
  if (isOnUltronTool) return null;

  // Show HUD automatically whenever ULTRON is listening, speaking, processing, or paired with devices;
  // or keep a subtle expandable launcher button at the opposite bottom corner from the YouTube player.
  const hasActiveBridge = desktopStatus === 'connected' || connectedDevices.length > 1;
  const shouldShowBar =
    !hudMinimized && (isListening || isSpeaking || isProcessing || hasActiveBridge || Boolean(smartSuggestion));

  // Position cleanly opposite to YouTube mini-player if YouTube is active
  const cornerStyle: React.CSSProperties =
    hasPlayableVideo && miniCorner === 'bottom-left'
      ? { position: 'fixed', bottom: 16, right: 16, zIndex: 41 }
      : { position: 'fixed', bottom: 16, left: 16, zIndex: 41 };

  if (!shouldShowBar) {
    return (
      <div style={cornerStyle}>
        <button
          type="button"
          onClick={() => {
            setHudMinimized(false);
            if (!isListening) toggleVoiceListening();
          }}
          title="Activate ULTRON background listening"
          className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-950/95 text-white border border-slate-700 shadow-xl hover:border-blue-500 transition-colors text-xs font-semibold"
        >
          <Cpu className="w-4 h-4 text-blue-400" />
          <span>Hey ULTRON</span>
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        ...cornerStyle,
        width: 'min(340px, calc(100vw - 32px))',
      }}
      className="rounded-xl bg-slate-950/95 text-white border border-slate-700/90 shadow-2xl backdrop-blur-md overflow-hidden"
    >
      <div className="px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={toggleVoiceListening}
            aria-label="Toggle ULTRON listening"
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
              isListening
                ? 'bg-blue-600 text-white'
                : isSpeaking
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
            }`}
          >
            {isListening ? <Mic className="w-4 h-4 animate-pulse" /> : <MicOff className="w-4 h-4" />}
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold tracking-wider text-blue-400 uppercase">
                ULTRON
              </span>
              {hasActiveBridge && (
                <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400">
                  <Smartphone className="w-3 h-3" />
                  <span>Linked</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-300 truncate">
              {isProcessing ? 'Thinking & executing...' : isSpeaking ? 'Speaking...' : statusLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isSpeaking ? (
            <button
              type="button"
              onClick={stopSpeaking}
              title="Stop ULTRON speaking"
              className="p-1.5 rounded-md text-amber-400 hover:bg-slate-800"
            >
              <VolumeX className="w-3.5 h-3.5" />
            </button>
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-slate-500 mx-1" />
          )}
          <button
            type="button"
            onClick={onOpenUltronTool}
            title="Open full ULTRON console"
            className="p-1.5 rounded-md text-slate-300 hover:text-blue-400 hover:bg-slate-800"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setHudMinimized(true)}
            title="Collapse background bar"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {smartSuggestion && (
        <div className="px-3 py-2 border-t border-slate-800/90 bg-slate-900/90 flex items-start justify-between gap-2">
          <div className="flex items-start gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />
            <p className="text-[11px] text-slate-300 leading-snug">{smartSuggestion}</p>
          </div>
          <button
            type="button"
            onClick={dismissSuggestion}
            aria-label="Dismiss suggestion"
            className="text-slate-500 hover:text-slate-300 shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}
