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
  ExternalLink,
  Fingerprint,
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
import {
  acquireMicrophoneStream,
  blobToBase64Audio,
  describeMicrophoneError,
  ensureMicrophoneAccess,
  normalizeRecordedAudioMimeType,
  pickSupportedAudioMimeType,
} from '../lib/microphonePermission';
import {
  clearDeviceBiometric,
  enrollDeviceBiometric,
  getBiometricSupportStatus,
  verifyDeviceBiometric,
  type BiometricSupportStatus,
} from '../lib/biometricAuth';
import {
  cleanTextForSpeech,
  extractRateLimitWaitSeconds,
} from '../lib/aiRetryHelper';

export type UltronSpeechLocale =
  | 'en-IN'
  | 'hi-IN'
  | 'en-US'
  | 'en-GB'
  | 'pa-IN'
  | 'ur-PK'
  | 'bn-IN'
  | 'ta-IN'
  | 'te-IN'
  | 'mr-IN'
  | 'gu-IN'
  | 'kn-IN'
  | 'ml-IN'
  | 'es-ES'
  | 'fr-FR'
  | 'de-DE'
  | 'it-IT'
  | 'pt-BR'
  | 'ru-RU'
  | 'ar-SA'
  | 'zh-CN'
  | 'zh-TW'
  | 'ja-JP'
  | 'ko-KR'
  | 'tr-TR'
  | 'nl-NL'
  | 'pl-PL'
  | 'vi-VN'
  | 'th-TH'
  | 'id-ID'
  | 'fa-IR'
  | 'he-IL'
  | 'uk-UA'
  | 'sv-SE'
  | 'el-GR';

export interface AuthorizedDocItem {
  id: string;
  title: string;
  category: string;
  pathHint: string;
  summary: string;
  updatedAt: string;
}

export interface UltronReminderItem {
  id: string;
  title: string;
  whenText: string;
  done: boolean;
  createdAt: string;
}

export interface UltronAuditEntry {
  id: string;
  action: string;
  risk: 'low' | 'medium' | 'high' | 'blocked';
  status: string;
  detail: string;
  timestamp: string;
}

export interface PendingSensitiveAction {
  id: string;
  kind: 'shutdown' | 'delete_file' | 'send_message' | 'payment' | 'restart';
  title: string;
  promptQuestion: string;
  requiresPin: boolean;
  payload: Record<string, unknown>;
  createdAt: string;
}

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
  matchedDocs?: AuthorizedDocItem[];
  timestamp: string;
}

export interface ConnectedBridgeDevice {
  deviceId: string;
  role: 'laptop-browser' | 'phone-browser' | 'desktop-agent' | 'phone-agent';
  deviceName: string;
  capabilities: string[];
  connectedAt: string;
}

export interface AdbBridgeState {
  adbAvailable: boolean;
  devicesRaw: string;
  lastOutput: string;
  lastOk: boolean | null;
  updatedAt: string | null;
}

export type UltronControlledItemCategory =
  | 'light'
  | 'climate'
  | 'tv_media'
  | 'fan_plug'
  | 'bluetooth'
  | 'phone'
  | 'laptop'
  | 'speaker';

export type UltronConnectionType =
  | 'wifi_lan'
  | 'bluetooth'
  | 'home_assistant'
  | 'cloud_bridge'
  | 'adb_wireless';

export interface UltronControlledItem {
  id: string;
  name: string;
  category: UltronControlledItemCategory;
  connectionType: UltronConnectionType;
  room: string;
  entityOrAddress: string;
  powerState: 'on' | 'off' | 'standby' | 'connected';
  bluetoothDeviceId?: string;
  batteryLevel?: number;
  requiresConfirm?: boolean;
  lastUpdated: string;
}

const VOICE_PROFILE_KEY = 'm2m_ultron_voice_profile_v2';
const HA_CONFIG_KEY = 'm2m_ultron_ha_config_v1';
const DESKTOP_WS_KEY = 'm2m_ultron_desktop_ws_v1';
const BRIDGE_ROLE_KEY = 'm2m_ultron_bridge_role_v1';
const AUTH_DOCS_KEY = 'm2m_ultron_authorized_docs_v1';
const AUTH_FOLDERS_KEY = 'm2m_ultron_authorized_folders_v1';
const REMINDERS_KEY = 'm2m_ultron_reminders_v1';
const AUDIT_LOG_KEY = 'm2m_ultron_audit_log_v1';
const CONTROLLED_DEVICES_KEY = 'm2m_ultron_devices_registry_v1';

const DEFAULT_CONTROLLED_DEVICES: UltronControlledItem[] = [
  {
    id: 'dev_living_light',
    name: 'Living Room Smart Light',
    category: 'light',
    connectionType: 'home_assistant',
    room: 'Living Room',
    entityOrAddress: 'light.living_room',
    powerState: 'off',
    lastUpdated: 'Ready',
  },
  {
    id: 'dev_bedroom_ac',
    name: 'Bedroom Air Conditioner',
    category: 'climate',
    connectionType: 'home_assistant',
    room: 'Bedroom',
    entityOrAddress: 'climate.bedroom_ac',
    powerState: 'off',
    lastUpdated: 'Ready',
  },
  {
    id: 'dev_smart_tv',
    name: 'Hall Smart TV',
    category: 'tv_media',
    connectionType: 'wifi_lan',
    room: 'Living Room',
    entityOrAddress: 'media_player.living_room_tv',
    powerState: 'standby',
    lastUpdated: 'Ready',
  },
  {
    id: 'dev_ceiling_fan',
    name: 'Ceiling Fan & Smart Plug',
    category: 'fan_plug',
    connectionType: 'wifi_lan',
    room: 'Office',
    entityOrAddress: 'switch.office_fan_plug',
    powerState: 'off',
    lastUpdated: 'Ready',
  },
  {
    id: 'dev_admin_phone',
    name: 'Admin Android Phone',
    category: 'phone',
    connectionType: 'adb_wireless',
    room: 'Mobile',
    entityOrAddress: 'bridge:phone',
    powerState: 'connected',
    lastUpdated: 'Ready',
  },
  {
    id: 'dev_admin_pc',
    name: 'Admin Windows 11 PC',
    category: 'laptop',
    connectionType: 'cloud_bridge',
    room: 'Office',
    entityOrAddress: 'bridge:desktop',
    powerState: 'connected',
    lastUpdated: 'Ready',
  },
];

const DEFAULT_AUTHORIZED_DOCS: AuthorizedDocItem[] = [
  {
    id: 'doc_roadmap',
    title: 'Important Project Plan 2026.pdf',
    category: 'Work',
    pathHint: 'Authorized Workspace / Documents',
    summary: 'Q1–Q4 milestones, revenue plan, and technical architecture notes.',
    updatedAt: 'Today',
  },
  {
    id: 'doc_resume',
    title: 'Important Personal ID & Resume Notes.docx',
    category: 'Personal',
    pathHint: 'Authorized Workspace / Vault',
    summary: 'Verified profile summary, skills, and emergency contacts (no passwords stored).',
    updatedAt: 'Yesterday',
  },
  {
    id: 'doc_budget',
    title: 'Monthly Expenses & Invoice Summary.xlsx',
    category: 'Finance',
    pathHint: 'Authorized Workspace / Finance',
    summary: 'Monthly subscription tracking and invoice checklist.',
    updatedAt: 'This Week',
  },
];

const DEFAULT_AUTHORIZED_FOLDERS: string[] = [
  'Documents/M2M_Authorized',
  'Desktop/ULTRON_Notes',
];

function redactSensitiveSecrets(input: string): { sanitized: string; redactedCount: number } {
  let count = 0;
  let out = input;
  // Redact explicit password / pin / cvv / otp key-value patterns
  out = out.replace(
    /\b(password|passcode|passwd|pin|cvv|cvc|otp|secret\s*key|bank\s*password|upi\s*pin)\s*[:=is]+\s*([^\s,;]+)/gi,
    (_m, label) => {
      count += 1;
      return `${label}: [REDACTED_BY_ULTRON_SHIELD]`;
    }
  );
  // Redact 13-19 digit payment card PAN patterns
  out = out.replace(/\b(?:\d[ -]*?){13,19}\b/g, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19) {
      count += 1;
      return `[REDACTED_CARD_${digits.slice(-4)}]`;
    }
    return match;
  });
  return { sanitized: out, redactedCount: count };
}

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
  autoRetrySeconds: number | null;
  cancelAutoRetry: () => void;
  hasLastCommand: boolean;
  retryLastCommand: () => Promise<void>;
  logs: CommandLogEntry[];
  clearLogs: () => void;
  // Security, Confirmations, Biometrics, Docs, Reminders & Audit Log
  isAdminBoss: boolean;
  biometricStatus: BiometricSupportStatus;
  enrollBiometric: () => Promise<{ ok: boolean; error?: string }>;
  removeBiometric: () => void;
  verifyBiometricUnlock: () => Promise<{ ok: boolean; error?: string }>;
  pendingAction: PendingSensitiveAction | null;
  confirmPendingAction: (pinAttempt?: string, viaBiometric?: boolean) => Promise<void>;
  cancelPendingAction: () => void;
  authorizedDocs: AuthorizedDocItem[];
  addAuthorizedDoc: (doc: Omit<AuthorizedDocItem, 'id' | 'updatedAt'>) => void;
  removeAuthorizedDoc: (id: string) => void;
  authorizedFolders: string[];
  addAuthorizedFolder: (folderPath: string) => void;
  removeAuthorizedFolder: (folderPath: string) => void;
  reminders: UltronReminderItem[];
  addReminder: (title: string, whenText?: string) => void;
  toggleReminderDone: (id: string) => void;
  removeReminder: (id: string) => void;
  auditTrail: UltronAuditEntry[];
  clearAuditTrail: () => void;
  // Voice, Mobile/Tablet Clip Recorder & Gemini 3.5 Transcribe Command API
  executeUltronCommand: (rawCommand: string, options?: { isRetry?: boolean }) => Promise<void>;
  toggleVoiceListening: () => void;
  isRecordingClip: boolean;
  isTranscribingClip: boolean;
  isEmbeddedMicBlocked: boolean;
  toggleClipRecording: () => Promise<void>;
  transcribeAudioCommandFile: (file: File | Blob, fileName?: string) => Promise<void>;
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
  joinedPairingCode: string | null;
  adbBridgeState: AdbBridgeState;
  generatePairingCode: (fresh?: boolean) => Promise<void>;
  joinBridgeWithCode: (code: string) => Promise<void>;
  leavePairingCodeBridge: () => void;
  connectCloudBridge: (overrideCode?: string) => Promise<void>;
  disconnectCloudBridge: () => void;
  sendBridgeCommand: (
    targetScope: 'phone' | 'desktop' | 'all',
    payload: Record<string, unknown>
  ) => boolean;
  runWirelessAdbAction: (payload: Record<string, unknown>) => {
    dispatched: boolean;
    via: 'local' | 'bridge' | 'none';
  };
  // Multi-Device Home Electronics, Wi-Fi & Bluetooth Hub
  controlledDevices: UltronControlledItem[];
  selectedDeviceIds: string[];
  toggleDeviceSelection: (id: string) => void;
  selectAllDevices: (selectAll: boolean) => void;
  addControlledDevice: (item: Omit<UltronControlledItem, 'id' | 'lastUpdated'>) => void;
  removeControlledDevice: (id: string) => void;
  scanAndPairBluetooth: () => Promise<{ ok: boolean; message: string }>;
  controlMultipleDevices: (
    deviceIds: string[],
    targetState: 'on' | 'off' | 'toggle',
    label?: string
  ) => Promise<{ executedCount: number; summary: string }>;
  runDeviceScene: (
    scene: 'all_on' | 'all_off' | 'night_mode' | 'entertainment' | 'focus_work'
  ) => Promise<void>;
  syncDevicesToBridge: () => void;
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
    'Say "Hey ULTRON" in Hindi, Hinglish, or English to control tools, media & devices.'
  );
  const [error, setError] = useState<string | null>(null);
  const [autoRetryInfo, setAutoRetryInfo] = useState<{
    command: string;
    secondsLeft: number;
  } | null>(null);
  const lastCommandRef = useRef<string>('');
  const [hasLastCommand, setHasLastCommand] = useState(false);
  const [hudMinimized, setHudMinimized] = useState(false);

  const [logs, setLogs] = useState<CommandLogEntry[]>([
    {
      id: 'welcome',
      role: 'ultron',
      text: 'Hello, Boss. ULTRON is online in Listening Mode with Hindi native voice, active safeguards, and background control. Say "Hey ULTRON" anytime.',
      actionBadge: 'ULTRON Online · Safeguards Armed',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const [pendingAction, setPendingAction] = useState<PendingSensitiveAction | null>(null);
  const [pendingMessageRecipient, setPendingMessageRecipient] = useState<string | null>(null);

  const [authorizedDocs, setAuthorizedDocs] = useState<AuthorizedDocItem[]>(() => {
    try {
      const raw = localStorage.getItem(AUTH_DOCS_KEY);
      if (raw) return JSON.parse(raw) as AuthorizedDocItem[];
    } catch {
      // ignore
    }
    return DEFAULT_AUTHORIZED_DOCS;
  });

  const [authorizedFolders, setAuthorizedFolders] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(AUTH_FOLDERS_KEY);
      if (raw) return JSON.parse(raw) as string[];
    } catch {
      // ignore
    }
    return DEFAULT_AUTHORIZED_FOLDERS;
  });

  const [reminders, setReminders] = useState<UltronReminderItem[]>(() => {
    try {
      const raw = localStorage.getItem(REMINDERS_KEY);
      if (raw) return JSON.parse(raw) as UltronReminderItem[];
    } catch {
      // ignore
    }
    return [
      {
        id: 'rem_demo_1',
        title: 'Review M2M AI & ULTRON daily schedule',
        whenText: 'Today · 09:00 PM',
        done: false,
        createdAt: new Date().toLocaleDateString(),
      },
    ];
  });

  const [auditTrail, setAuditTrail] = useState<UltronAuditEntry[]>(() => {
    try {
      const raw = localStorage.getItem(AUDIT_LOG_KEY);
      if (raw) return JSON.parse(raw) as UltronAuditEntry[];
    } catch {
      // ignore
    }
    return [
      {
        id: 'aud_init',
        action: 'ULTRON Safeguards Initialized',
        risk: 'low',
        status: 'Protected',
        detail: 'Confirmation gate & secret redaction armed before sensitive OS or messaging actions.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ];
  });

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
  const [joinedPairingCode, setJoinedPairingCode] = useState<string | null>(null);
  const [adbBridgeState, setAdbBridgeState] = useState<AdbBridgeState>({
    adbAvailable: false,
    devicesRaw: '',
    lastOutput: '',
    lastOk: null,
    updatedAt: null,
  });

  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [isTranscribingClip, setIsTranscribingClip] = useState(false);
  const [isEmbeddedMicBlocked, setIsEmbeddedMicBlocked] = useState(false);
  const [biometricStatus, setBiometricStatus] = useState<BiometricSupportStatus>({
    supported: false,
    platformAvailable: false,
    enrolled: false,
    enrolledAt: null,
    deviceLabel: null,
  });

  const [controlledDevices, setControlledDevices] = useState<UltronControlledItem[]>(() => {
    try {
      const raw = localStorage.getItem(CONTROLLED_DEVICES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UltronControlledItem[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_CONTROLLED_DEVICES;
  });
  const [selectedDeviceIds, setSelectedDeviceIds] = useState<string[]>([]);

  const isAdminBoss = useMemo(
    () =>
      Boolean(
        userProfile?.role === 'admin' ||
          userProfile?.email?.toLowerCase() === 'mikkysingh991793@gmail.com'
      ),
    [userProfile]
  );

  useEffect(() => {
    void getBiometricSupportStatus().then(setBiometricStatus);
  }, []);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const desktopSocketRef = useRef<WebSocket | null>(null);
  const bridgeSocketRef = useRef<WebSocket | null>(null);
  const joinedPairingCodeRef = useRef<string | null>(null);
  const activePlaybackRef = useRef<ActiveUltronPlayback | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const clipRecorderRef = useRef<MediaRecorder | null>(null);
  const clipStreamRef = useRef<MediaStream | null>(null);
  const clipChunksRef = useRef<BlobPart[]>([]);
  const clipMimeTypeRef = useRef<string>('audio/webm');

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

  const recordAudit = useCallback(
    (entry: Omit<UltronAuditEntry, 'id' | 'timestamp'>) => {
      setAuditTrail((prev) => {
        const next = [
          {
            ...entry,
            id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
          ...prev,
        ].slice(0, 80);
        try {
          localStorage.setItem(AUDIT_LOG_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    []
  );

  const clearAuditTrail = useCallback(() => {
    setAuditTrail([]);
    try {
      localStorage.removeItem(AUDIT_LOG_KEY);
    } catch {
      // ignore
    }
  }, []);

  const addAuthorizedDoc = useCallback(
    (item: Omit<AuthorizedDocItem, 'id' | 'updatedAt'>) => {
      const created: AuthorizedDocItem = {
        ...item,
        id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        updatedAt: 'Just now',
      };
      setAuthorizedDocs((prev) => {
        const next = [created, ...prev].slice(0, 60);
        try {
          localStorage.setItem(AUTH_DOCS_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      recordAudit({
        action: 'Authorized Document Added',
        risk: 'low',
        status: 'Permitted',
        detail: created.title,
      });
    },
    [recordAudit]
  );

  const removeAuthorizedDoc = useCallback((id: string) => {
    setAuthorizedDocs((prev) => {
      const next = prev.filter((d) => d.id !== id);
      try {
        localStorage.setItem(AUTH_DOCS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const addAuthorizedFolder = useCallback(
    (folderPath: string) => {
      const clean = folderPath.trim();
      if (!clean) return;
      setAuthorizedFolders((prev) => {
        if (prev.includes(clean)) return prev;
        const next = [...prev, clean].slice(0, 30);
        try {
          localStorage.setItem(AUTH_FOLDERS_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      recordAudit({
        action: 'Folder Permission Granted',
        risk: 'medium',
        status: 'Authorized',
        detail: clean,
      });
    },
    [recordAudit]
  );

  const removeAuthorizedFolder = useCallback((folderPath: string) => {
    setAuthorizedFolders((prev) => {
      const next = prev.filter((f) => f !== folderPath);
      try {
        localStorage.setItem(AUTH_FOLDERS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const addReminder = useCallback(
    (title: string, whenText = 'Upcoming') => {
      const clean = title.trim();
      if (!clean) return;
      const item: UltronReminderItem = {
        id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        title: clean,
        whenText: whenText.trim() || 'Upcoming',
        done: false,
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setReminders((prev) => {
        const next = [item, ...prev].slice(0, 50);
        try {
          localStorage.setItem(REMINDERS_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      recordAudit({
        action: 'Reminder Scheduled',
        risk: 'low',
        status: 'Saved',
        detail: `${item.title} (${item.whenText})`,
      });
    },
    [recordAudit]
  );

  const toggleReminderDone = useCallback((id: string) => {
    setReminders((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, done: !r.done } : r));
      try {
        localStorage.setItem(REMINDERS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const removeReminder = useCallback((id: string) => {
    setReminders((prev) => {
      const next = prev.filter((r) => r.id !== id);
      try {
        localStorage.setItem(REMINDERS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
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
      const clean = cleanTextForSpeech(text, 650);
      if (!clean) return;

      stopSpeaking();

      const timbre = voiceProfile.timbre || 'ultron_metallic';
      const hasDevanagari = /[\u0900-\u097F]/.test(clean);
      const isHindiProfile =
        hasDevanagari ||
        voiceProfile.language.includes('Hindi') ||
        voiceProfile.speechLocale === 'hi-IN' ||
        voiceProfile.speechLocale === 'en-IN';

      const prebuiltVoice = timbre === 'clean_butler' ? 'Charon' : 'Fenrir';
      const voiceDirection =
        timbre === 'clean_butler'
          ? isHindiProfile
            ? 'Warm, crisp, composed Indian Hindi and English AI assistant voice with clear diction'
            : 'Confident, crisp, polite AI butler voice'
          : isHindiProfile
            ? 'Deep, calm, resonant, cinematic Hindi and Indian-accent baritone AI voice with warm dramatic authority and natural native pronunciation'
            : 'Deep, calm, commanding, authoritative cinematic AI intelligence with resonant baritone clarity';

      if (firebaseUser && isVerified && (typeof navigator === 'undefined' || navigator.onLine)) {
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
          if (resp.ok) {
            const data = (await resp.json()) as { audioBase64?: string };
            if (data.audioBase64) {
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
          }
        } catch {
          // Fall seamlessly back to browser speech synthesis
        } finally {
          if (!activePlaybackRef.current) {
            setIsSpeaking(false);
          }
        }
      }

      const fallback = speakWithBrowserFallback({
        text: clean,
        timbre,
        preferredLangCode: hasDevanagari ? 'hi-IN' : voiceProfile.speechLocale,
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
      voiceProfile.language,
      voiceProfile.speechLocale,
      firebaseUser,
      isVerified,
      getIdToken,
    ]
  );

  const testUltronVoice = useCallback(async () => {
    const sample =
      voiceProfile.language.includes('Hindi') ||
      voiceProfile.speechLocale === 'hi-IN' ||
      voiceProfile.timbre === 'hindi_native_deep'
        ? `मैं अल्ट्रॉन हूँ, ${voiceProfile.bossName}। आपके सभी सिस्टम, आवाज़ पहचान और सुरक्षा कवच मेरे नियंत्रण में तैयार हैं।`
        : `I am ULTRON, ${voiceProfile.bossName}. All M2M AI systems, background listening, and device safeguards are online.`;
    await speakUltronReply(sample);
  }, [voiceProfile.bossName, voiceProfile.language, voiceProfile.speechLocale, voiceProfile.timbre, speakUltronReply]);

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

  const connectCloudBridge = useCallback(
    async (overrideCode?: string) => {
      const pairingToken = (overrideCode ?? joinedPairingCodeRef.current ?? '').trim().toUpperCase();
      const canUseFirebase = Boolean(firebaseUser && isVerified);
      if (!pairingToken && !canUseFirebase) return;

      if (
        bridgeSocketRef.current &&
        (bridgeSocketRef.current.readyState === WebSocket.OPEN ||
          bridgeSocketRef.current.readyState === WebSocket.CONNECTING)
      ) {
        if (!overrideCode) return;
        bridgeSocketRef.current.close();
        bridgeSocketRef.current = null;
      }

      try {
        setBridgeStatus('connecting');
        const idToken = !pairingToken && canUseFirebase ? await getIdToken() : '';
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws/ultron-bridge`);
        bridgeSocketRef.current = ws;

        ws.onopen = () => {
          const registerPayload: Record<string, unknown> = {
            type: 'register',
            role: bridgeRole,
            deviceName:
              bridgeRole === 'phone-browser'
                ? 'My Phone M2M Browser'
                : 'My Laptop M2M Console',
            capabilities: ['voice', 'youtube', 'navigate', 'suggestions', 'adb_control'],
          };
          if (pairingToken) {
            registerPayload.pairingCode = pairingToken;
          } else {
            registerPayload.token = idToken;
          }
          ws.send(JSON.stringify(registerPayload));
        };

        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
            if (msg.type === 'registered') {
              setBridgeStatus('connected');
              setSelfDeviceId(typeof msg.deviceId === 'string' ? msg.deviceId : null);
            } else if (msg.type === 'devices' && Array.isArray(msg.devices)) {
              setConnectedDevices(msg.devices as ConnectedBridgeDevice[]);
            } else if (msg.type === 'adb_status') {
              setAdbBridgeState((prev) => ({
                ...prev,
                adbAvailable: Boolean(msg.adbAvailable),
                devicesRaw:
                  typeof msg.devicesRaw === 'string' ? msg.devicesRaw : prev.devicesRaw,
                updatedAt:
                  typeof msg.updatedAt === 'string'
                    ? msg.updatedAt
                    : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              }));
            } else if (msg.type === 'command' && msg.payload && typeof msg.payload === 'object') {
              handleIncomingBridgeCommand(
                typeof msg.fromDeviceName === 'string' ? msg.fromDeviceName : 'Paired Device',
                msg.payload as Record<string, unknown>
              );
            } else if (msg.type === 'command_result') {
              const summary =
                typeof msg.summary === 'string' ? msg.summary : 'Remote action finished.';
              const from =
                typeof msg.fromDeviceName === 'string' ? msg.fromDeviceName : 'Remote Agent';
              const actionName = typeof msg.action === 'string' ? msg.action : '';
              const resultData =
                typeof msg.data === 'object' && msg.data !== null
                  ? (msg.data as Record<string, unknown>)
                  : null;

              if (
                actionName.startsWith('adb_') ||
                actionName.startsWith('phone_') ||
                (resultData && typeof resultData.devicesRaw === 'string')
              ) {
                setAdbBridgeState((prev) => ({
                  adbAvailable:
                    typeof resultData?.adbAvailable === 'boolean'
                      ? resultData.adbAvailable
                      : prev.adbAvailable,
                  devicesRaw:
                    typeof resultData?.devicesRaw === 'string'
                      ? resultData.devicesRaw
                      : prev.devicesRaw,
                  lastOutput: summary,
                  lastOk: typeof msg.ok === 'boolean' ? msg.ok : null,
                  updatedAt: new Date().toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                }));
              }

              appendLog({
                role: 'ultron',
                text: summary,
                actionBadge: `${from}`,
              });
              setStatusLabel('Ready');
              if (summary.length < 220 && !actionName.startsWith('adb_devices')) {
                void speakUltronReply(summary);
              }
            } else if (msg.type === 'device_sync' && Array.isArray(msg.devices)) {
              const incoming = msg.devices as UltronControlledItem[];
              setControlledDevices((prev) => {
                const map = new Map(prev.map((item) => [item.id, item]));
                for (const d of incoming) {
                  if (d && typeof d.id === 'string' && typeof d.name === 'string') {
                    map.set(d.id, d);
                  }
                }
                const next = Array.from(map.values()).slice(0, 60);
                try {
                  localStorage.setItem(CONTROLLED_DEVICES_KEY, JSON.stringify(next));
                } catch {
                  // ignore
                }
                return next;
              });
            } else if (msg.type === 'error' && typeof msg.error === 'string') {
              setError(msg.error);
              if (/pairing code/i.test(msg.error)) {
                joinedPairingCodeRef.current = null;
                setJoinedPairingCode(null);
              }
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
    },
    [
      firebaseUser,
      isVerified,
      getIdToken,
      bridgeRole,
      handleIncomingBridgeCommand,
      appendLog,
      speakUltronReply,
    ]
  );

  const disconnectCloudBridge = useCallback(() => {
    bridgeSocketRef.current?.close();
    bridgeSocketRef.current = null;
    setBridgeStatus('disconnected');
    setConnectedDevices([]);
    setSelfDeviceId(null);
  }, []);

  const joinBridgeWithCode = useCallback(
    async (rawCode: string) => {
      const normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (normalized.length < 6) {
        setError('Enter a valid ULTRON pairing code.');
        return;
      }
      setError(null);
      joinedPairingCodeRef.current = normalized;
      setJoinedPairingCode(normalized);
      await connectCloudBridge(normalized);
    },
    [connectCloudBridge]
  );

  const leavePairingCodeBridge = useCallback(() => {
    joinedPairingCodeRef.current = null;
    setJoinedPairingCode(null);
    disconnectCloudBridge();
  }, [disconnectCloudBridge]);

  // Auto-read ?ultron_pair=CODE from QR links on Phone/Laptop & auto-connect Cloud Bridge
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const pairParam = params.get('ultron_pair');
    if (pairParam) {
      const cleanCode = pairParam.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (cleanCode.length >= 6) {
        joinedPairingCodeRef.current = cleanCode;
        setJoinedPairingCode(cleanCode);
        if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')) {
          setBridgeRole('phone-browser');
        }
      }
      params.delete('ultron_pair');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [setBridgeRole]);

  // Auto-connect Cloud Bridge when signed in & verified OR when paired via Pairing Code
  useEffect(() => {
    if ((firebaseUser && isVerified) || joinedPairingCode) {
      void connectCloudBridge();
    } else {
      disconnectCloudBridge();
    }
  }, [firebaseUser, isVerified, joinedPairingCode, bridgeRole, connectCloudBridge, disconnectCloudBridge]);

  const generatePairingCode = useCallback(
    async (fresh = false) => {
      if (!firebaseUser || !isVerified) {
        openAuthHandlerRef.current('login');
        return;
      }
      try {
        const token = await getIdToken();
        const resp = await fetch('/api/ultron/pairing-code', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ fresh }),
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
    },
    [firebaseUser, isVerified, getIdToken]
  );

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
      ws.onopen = () => {
        setDesktopStatus('connected');
        ws.send(JSON.stringify({ action: 'adb_devices' }));
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as {
            type?: string;
            ok?: boolean;
            action?: string;
            summary?: string;
            data?: Record<string, unknown> | null;
          };
          if (msg.data && typeof msg.data === 'object') {
            setAdbBridgeState((prev) => ({
              adbAvailable:
                typeof msg.data?.adbAvailable === 'boolean'
                  ? msg.data.adbAvailable
                  : prev.adbAvailable,
              devicesRaw:
                typeof msg.data?.devicesRaw === 'string'
                  ? msg.data.devicesRaw
                  : prev.devicesRaw,
              lastOutput: msg.summary || prev.lastOutput,
              lastOk: typeof msg.ok === 'boolean' ? msg.ok : prev.lastOk,
              updatedAt: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
            }));
          } else if (msg.summary) {
            setAdbBridgeState((prev) => ({
              ...prev,
              lastOutput: msg.summary || prev.lastOutput,
              lastOk: typeof msg.ok === 'boolean' ? msg.ok : prev.lastOk,
              updatedAt: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
            }));
          }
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

  const runWirelessAdbAction = useCallback(
    (payload: Record<string, unknown>): { dispatched: boolean; via: 'local' | 'bridge' | 'none' } => {
      const localSent = sendDesktopPayload(payload);
      if (localSent) {
        return { dispatched: true, via: 'local' };
      }
      const hasDesktopAgent = connectedDevices.some((d) => d.role === 'desktop-agent');
      if (hasDesktopAgent && sendBridgeCommand('desktop', payload)) {
        return { dispatched: true, via: 'bridge' };
      }
      return { dispatched: false, via: 'none' };
    },
    [sendDesktopPayload, connectedDevices, sendBridgeCommand]
  );

  const enrollBiometric = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const res = await enrollDeviceBiometric(voiceProfile.bossName);
    const updatedStatus = await getBiometricSupportStatus();
    setBiometricStatus(updatedStatus);
    if (res.ok) {
      recordAudit({
        action: 'OS Biometric Security Registered',
        risk: 'low',
        status: 'Protected',
        detail: res.deviceLabel || 'Platform Biometrics (Fingerprint / Windows Hello / PIN)',
      });
    }
    return { ok: res.ok, error: res.error };
  }, [voiceProfile.bossName, recordAudit]);

  const removeBiometric = useCallback(() => {
    clearDeviceBiometric();
    void getBiometricSupportStatus().then(setBiometricStatus);
    recordAudit({
      action: 'OS Biometric Credential Cleared',
      risk: 'medium',
      status: 'Removed',
      detail: 'Fallback Boss PIN confirmation remains active.',
    });
  }, [recordAudit]);

  const verifyBiometricUnlock = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const res = await verifyDeviceBiometric();
    if (res.ok) {
      setVoiceUnlocked(true);
      recordAudit({
        action: 'OS Biometric Unlock',
        risk: 'low',
        status: 'Verified',
        detail: res.method || 'Platform Fingerprint / Windows Hello / PIN confirmed.',
      });
      return { ok: true };
    }
    recordAudit({
      action: 'OS Biometric Unlock',
      risk: 'blocked',
      status: 'Canceled / Failed',
      detail: res.error || 'OS lock screen security respected.',
    });
    return { ok: false, error: res.error };
  }, [recordAudit]);

  const persistControlledDevices = useCallback((next: UltronControlledItem[]) => {
    setControlledDevices(next);
    try {
      localStorage.setItem(CONTROLLED_DEVICES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    const sock = bridgeSocketRef.current;
    if (sock && sock.readyState === WebSocket.OPEN) {
      sock.send(
        JSON.stringify({
          type: 'device_sync',
          action: 'update',
          devices: next,
        })
      );
    }
  }, []);

  const syncDevicesToBridge = useCallback(() => {
    const sock = bridgeSocketRef.current;
    if (sock && sock.readyState === WebSocket.OPEN) {
      sock.send(
        JSON.stringify({
          type: 'device_sync',
          action: 'full_sync',
          devices: controlledDevices,
        })
      );
      recordAudit({
        action: 'Multi-Device State Sync',
        risk: 'low',
        status: 'Synced',
        detail: `Synced ${controlledDevices.length} connected devices across Bridge.`,
      });
    } else {
      setError('Connect Cloud Bridge first to sync devices across your phone and laptop.');
    }
  }, [controlledDevices, recordAudit]);

  const toggleDeviceSelection = useCallback((id: string) => {
    setSelectedDeviceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }, []);

  const selectAllDevices = useCallback(
    (selectAll: boolean) => {
      setSelectedDeviceIds(selectAll ? controlledDevices.map((d) => d.id) : []);
    },
    [controlledDevices]
  );

  const addControlledDevice = useCallback(
    (item: Omit<UltronControlledItem, 'id' | 'lastUpdated'>) => {
      const created: UltronControlledItem = {
        ...item,
        id: `dev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        lastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      const next = [created, ...controlledDevices].slice(0, 60);
      persistControlledDevices(next);
      recordAudit({
        action: 'Connected Device Added',
        risk: 'low',
        status: 'Registered',
        detail: `${created.name} (${created.connectionType})`,
      });
    },
    [controlledDevices, persistControlledDevices, recordAudit]
  );

  const removeControlledDevice = useCallback(
    (id: string) => {
      const next = controlledDevices.filter((d) => d.id !== id);
      persistControlledDevices(next);
      setSelectedDeviceIds((prev) => prev.filter((x) => x !== id));
    },
    [controlledDevices, persistControlledDevices]
  );

  const scanAndPairBluetooth = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const nav = navigator as unknown as {
      bluetooth?: {
        requestDevice: (opts: {
          acceptAllDevices?: boolean;
          optionalServices?: string[];
        }) => Promise<{
          id?: string;
          name?: string;
          gatt?: {
            connect: () => Promise<{
              getPrimaryService: (svc: string) => Promise<{
                getCharacteristic: (ch: string) => Promise<{
                  readValue: () => Promise<DataView>;
                }>;
              }>;
            }>;
          };
        }>;
      };
    };

    if (!nav.bluetooth?.requestDevice) {
      return {
        ok: false,
        message:
          'Web Bluetooth requires Chrome/Edge on Android or Windows (not iOS Safari). You can still add Bluetooth/Wi-Fi items manually or via Windows Agent.',
      };
    }

    try {
      const btDevice = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['battery_service', 'device_information', 'generic_access'],
      });

      let batteryLevel: number | undefined;
      let connected = false;
      if (btDevice.gatt) {
        try {
          const server = await btDevice.gatt.connect();
          connected = true;
          try {
            const batteryService = await server.getPrimaryService('battery_service');
            const batteryChar = await batteryService.getCharacteristic('battery_level');
            const val = await batteryChar.readValue();
            batteryLevel = val.getUint8(0);
          } catch {
            // Optional GATT battery service not advertised on all accessories
          }
        } catch {
          // Some accessories expose name only without an active GATT keepalive
        }
      }

      const name = btDevice.name || 'Bluetooth Accessory';
      const newItem: UltronControlledItem = {
        id: `bt_${(btDevice.id || Date.now().toString()).replace(/[^a-zA-Z0-9_-]/g, '')}`,
        name,
        category: /speaker|headphone|ear|buds|audio|jbl|sony|boat|bose/i.test(name)
          ? 'speaker'
          : 'bluetooth',
        connectionType: 'bluetooth',
        room: 'Bluetooth Nearby',
        entityOrAddress: `bluetooth:${btDevice.id || name}`,
        powerState: connected ? 'connected' : 'on',
        bluetoothDeviceId: btDevice.id,
        batteryLevel,
        lastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      const filtered = controlledDevices.filter((d) => d.id !== newItem.id);
      persistControlledDevices([newItem, ...filtered].slice(0, 60));
      recordAudit({
        action: 'Bluetooth Device Paired',
        risk: 'low',
        status: connected ? 'GATT Connected' : 'Paired',
        detail: batteryLevel !== undefined ? `${name} · Battery ${batteryLevel}%` : name,
      });
      return {
        ok: true,
        message:
          batteryLevel !== undefined
            ? `Paired Bluetooth device "${name}" (${batteryLevel}% battery).`
            : `Paired Bluetooth device "${name}".`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bluetooth scan canceled.';
      return {
        ok: false,
        message: /cancel|NotFoundError/i.test(msg)
          ? 'Bluetooth picker closed without selecting a device.'
          : msg,
      };
    }
  }, [controlledDevices, persistControlledDevices, recordAudit]);

  const controlMultipleDevices = useCallback(
    async (
      deviceIds: string[],
      targetState: 'on' | 'off' | 'toggle',
      label?: string
    ): Promise<{ executedCount: number; summary: string }> => {
      const targetSet = new Set(deviceIds);
      const targets = controlledDevices.filter((d) => targetSet.has(d.id));
      if (targets.length === 0) {
        return { executedCount: 0, summary: 'No matching devices selected.' };
      }

      const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const resolvedTargets = new Map<string, 'on' | 'off'>();

      await Promise.all(
        targets.map(async (dev) => {
          const desired: 'on' | 'off' =
            targetState === 'toggle'
              ? dev.powerState === 'on' || dev.powerState === 'connected'
                ? 'off'
                : 'on'
              : targetState;
          resolvedTargets.set(dev.id, desired);

          const serviceName = desired === 'on' ? 'turn_on' : 'turn_off';

          if (dev.connectionType === 'home_assistant') {
            const domain =
              dev.entityOrAddress.split('.')[0] ||
              (dev.category === 'climate'
                ? 'climate'
                : dev.category === 'tv_media'
                  ? 'media_player'
                  : dev.category === 'light'
                    ? 'light'
                    : 'switch');
            await triggerHomeAssistant(domain, serviceName, {
              entity_id: dev.entityOrAddress,
            });
          } else if (dev.connectionType === 'wifi_lan') {
            if (/^https?:\/\//i.test(dev.entityOrAddress)) {
              const finalUrl = dev.entityOrAddress
                .replace(/\{state\}/gi, desired.toUpperCase())
                .replace(/\{onoff\}/gi, desired === 'on' ? '1' : '0');
              sendDesktopPayload({
                action: 'wifi_http_request',
                url: finalUrl,
                method: 'GET',
              });
              sendBridgeCommand('desktop', {
                action: 'wifi_http_request',
                url: finalUrl,
                method: 'GET',
              });
              if (window.location.protocol === 'http:' || finalUrl.startsWith('https://')) {
                void fetch(finalUrl, { mode: 'no-cors' }).catch(() => {});
              }
            } else {
              const domain =
                dev.entityOrAddress.split('.')[0] ||
                (dev.category === 'tv_media' ? 'media_player' : 'switch');
              await triggerHomeAssistant(domain, serviceName, {
                entity_id: dev.entityOrAddress,
              });
            }
          } else if (dev.connectionType === 'adb_wireless') {
            const payload =
              desired === 'on'
                ? { action: 'phone_keyevent', key: 'home' }
                : { action: 'phone_keyevent', key: 'power' };
            sendDesktopPayload(payload);
            sendBridgeCommand('phone', payload);
          } else if (dev.connectionType === 'cloud_bridge') {
            sendBridgeCommand('all', {
              action: 'speak',
              text: `${dev.name} set to ${desired.toUpperCase()} by ${voiceProfile.bossName}.`,
            });
          }
        })
      );

      const nextList: UltronControlledItem[] = controlledDevices.map((d) => {
        const nextState = resolvedTargets.get(d.id);
        if (!nextState) return d;
        const resolvedPower: UltronControlledItem['powerState'] =
          d.connectionType === 'adb_wireless' || d.connectionType === 'cloud_bridge'
            ? nextState === 'on'
              ? 'connected'
              : 'standby'
            : nextState;
        return {
          ...d,
          powerState: resolvedPower,
          lastUpdated: nowStr,
        };
      });
      persistControlledDevices(nextList);

      const namesPreview = targets
        .slice(0, 4)
        .map((t) => `${t.name} -> ${(resolvedTargets.get(t.id) || 'on').toUpperCase()}`)
        .join(', ');
      const extraCount = targets.length > 4 ? ` (+${targets.length - 4} more)` : '';
      const summary = `${label ? `${label}: ` : ''}Updated ${targets.length} item${targets.length === 1 ? '' : 's'} simultaneously (${namesPreview}${extraCount}).`;

      recordAudit({
        action: label || 'Multi-Device Batch Control',
        risk: 'low',
        status: isAdminBoss ? 'Admin Executed' : 'Executed',
        detail: summary,
      });

      return { executedCount: targets.length, summary };
    },
    [
      controlledDevices,
      triggerHomeAssistant,
      sendDesktopPayload,
      sendBridgeCommand,
      voiceProfile.bossName,
      persistControlledDevices,
      recordAudit,
      isAdminBoss,
    ]
  );

  const runDeviceScene = useCallback(
    async (scene: 'all_on' | 'all_off' | 'night_mode' | 'entertainment' | 'focus_work') => {
      let targetIds: string[] = [];
      let desired: 'on' | 'off' = 'on';
      let title = 'Scene';

      if (scene === 'all_on') {
        targetIds = controlledDevices.map((d) => d.id);
        desired = 'on';
        title = 'All Devices ON';
      } else if (scene === 'all_off') {
        targetIds = controlledDevices.map((d) => d.id);
        desired = 'off';
        title = 'All Electronics OFF';
      } else if (scene === 'night_mode') {
        targetIds = controlledDevices
          .filter((d) => d.category === 'light' || d.category === 'tv_media')
          .map((d) => d.id);
        desired = 'off';
        title = 'Night Mode';
      } else if (scene === 'entertainment') {
        targetIds = controlledDevices
          .filter(
            (d) =>
              d.category === 'tv_media' ||
              d.category === 'speaker' ||
              d.category === 'bluetooth' ||
              d.category === 'light'
          )
          .map((d) => d.id);
        desired = 'on';
        title = 'Entertainment & Media Mode';
      } else {
        targetIds = controlledDevices
          .filter((d) => d.category === 'laptop' || d.category === 'light' || d.category === 'fan_plug')
          .map((d) => d.id);
        desired = 'on';
        title = 'Focus Work Setup';
      }

      if (targetIds.length === 0) {
        targetIds = controlledDevices.map((d) => d.id);
      }

      const res = await controlMultipleDevices(targetIds, desired, title);
      appendLog({ role: 'ultron', text: res.summary, actionBadge: title });
      void speakUltronReply(res.summary);
    },
    [controlledDevices, controlMultipleDevices, appendLog, speakUltronReply]
  );

  const cancelPendingAction = useCallback(() => {
    if (!pendingAction) return;
    recordAudit({
      action: pendingAction.title,
      risk: 'high',
      status: 'Canceled',
      detail: 'Action canceled by user at confirmation gate.',
    });
    const reply = `Understood, ${voiceProfile.bossName}. Action canceled safely.`;
    setPendingAction(null);
    appendLog({ role: 'ultron', text: reply, actionBadge: 'Safeguard Canceled' });
    void speakUltronReply(reply);
  }, [pendingAction, voiceProfile.bossName, recordAudit, appendLog, speakUltronReply]);

  const confirmPendingAction = useCallback(
    async (pinAttempt?: string, viaBiometric = false) => {
      if (!pendingAction) return;
      const expectedPin = (voiceProfile.securityPin || '').trim();
      if (viaBiometric) {
        const bioCheck = await verifyDeviceBiometric();
        if (!bioCheck.ok) {
          const denyMsg = bioCheck.error || 'OS fingerprint / Windows Hello confirmation was not completed.';
          recordAudit({
            action: pendingAction.title,
            risk: 'blocked',
            status: 'Biometric Canceled',
            detail: denyMsg,
          });
          appendLog({ role: 'ultron', text: denyMsg, actionBadge: 'OS Security Respected' });
          void speakUltronReply(denyMsg);
          return;
        }
      } else if (pendingAction.requiresPin && expectedPin) {
        if (!pinAttempt || pinAttempt.trim() !== expectedPin) {
          const denyMsg = 'PIN verification failed. Enter your valid Boss PIN or verify with Fingerprint / Windows Hello.';
          recordAudit({
            action: pendingAction.title,
            risk: 'blocked',
            status: 'PIN Rejected',
            detail: 'Invalid or missing PIN at sensitive action confirmation.',
          });
          appendLog({ role: 'ultron', text: denyMsg, actionBadge: 'PIN Required' });
          void speakUltronReply(denyMsg);
          return;
        }
      }

      const current = pendingAction;
      setPendingAction(null);

      let dispatched = false;
      if (current.kind === 'shutdown' || current.kind === 'restart' || current.kind === 'delete_file') {
        const sentLocal = sendDesktopPayload(current.payload);
        const sentBridge = sendBridgeCommand('desktop', current.payload);
        dispatched = sentLocal || sentBridge;
      } else if (current.kind === 'send_message') {
        const sentLocal = sendDesktopPayload(current.payload);
        const sentBridge = sendBridgeCommand('phone', current.payload);
        dispatched = sentLocal || sentBridge;
      }

      const reply =
        current.kind === 'payment'
          ? `Payment authorization verified, ${voiceProfile.bossName}. Opening Plans & Billing for your final checkout review (ULTRON never submits money silently).`
          : dispatched
            ? `Confirmed and verified${viaBiometric ? ' via OS biometrics' : ''}. Executing "${current.title}" on your connected agent now.`
            : `Confirmed and logged ("${current.title}"). Connect your Windows/Android Companion Agent to execute OS-level actions locally.`;

      if (current.kind === 'payment') {
        navigateHandlerRef.current({ view: 'billing' });
      }

      recordAudit({
        action: current.title,
        risk: 'high',
        status: dispatched ? 'Executed' : 'Confirmed',
        detail: viaBiometric
          ? 'Authorized with OS Fingerprint / Windows Hello confirmation.'
          : current.requiresPin
            ? 'Authorized with Boss PIN & explicit confirmation.'
            : 'Confirmed by user.',
      });
      appendLog({ role: 'ultron', text: reply, actionBadge: 'Confirmed & Authorized' });
      void speakUltronReply(reply);
    },
    [pendingAction, voiceProfile.securityPin, voiceProfile.bossName, sendDesktopPayload, sendBridgeCommand, recordAudit, appendLog, speakUltronReply]
  );

  const executeUltronCommand = useCallback(
    async (rawCommand: string, cmdOptions?: { isRetry?: boolean }) => {
      const trimmed = rawCommand.trim();
      if (!trimmed) return;
      lastCommandRef.current = trimmed;
      setHasLastCommand(true);
      setAutoRetryInfo(null);

      if (voiceProfile.strictMode && !voiceUnlocked) {
        const rejection =
          'Unauthorized access rejected. Verify your Boss Voice PIN in Voice Identity first.';
        recordAudit({
          action: 'Locked Command Attempt',
          risk: 'blocked',
          status: 'Access Denied',
          detail: 'Strict voice lock is enabled without PIN unlock.',
        });
        appendLog({ role: 'ultron', text: rejection, actionBadge: 'Access Denied' });
        void speakUltronReply(rejection);
        return;
      }

      setError(null);
      setStreamingReply('');

      // 0A. Privacy Guardrail: Never log or transmit raw passwords, CVVs, OTPs, or PAN cards to AI models
      const { sanitized, redactedCount } = redactSensitiveSecrets(trimmed);
      if (redactedCount > 0) {
        recordAudit({
          action: 'Privacy Shield Redaction',
          risk: 'medium',
          status: 'Protected',
          detail: `Redacted ${redactedCount} credential/card field(s) before AI model processing.`,
        });
      }

      if (!cmdOptions?.isRetry) {
        appendLog({ role: 'boss', text: sanitized });
      }
      const lower = sanitized.toLowerCase();

      // 0B. Handle pending two-step message draft reply ("What message should I send?")
      if (pendingMessageRecipient) {
        const recipient = pendingMessageRecipient;
        setPendingMessageRecipient(null);
        const msgText = sanitized.replace(/^(hey\s+)?ultron[,\s]*/i, '').trim();
        const pending: PendingSensitiveAction = {
          id: `act_${Date.now()}`,
          kind: 'send_message',
          title: `Send message to ${recipient}`,
          promptQuestion: `Ready to send to ${recipient}: "${msgText}". Please confirm.`,
          requiresPin: Boolean(voiceProfile.securityPin),
          payload: { action: 'phone_send_message', recipient, message: msgText },
          createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setPendingAction(pending);
        recordAudit({
          action: pending.title,
          risk: 'high',
          status: 'Awaiting Confirmation',
          detail: 'Message drafted — held for explicit confirmation before sending.',
        });
        appendLog({ role: 'ultron', text: pending.promptQuestion, actionBadge: 'Confirm Message' });
        void speakUltronReply(pending.promptQuestion);
        return;
      }

      // 0C. Voice confirmation/cancel for active pending sensitive action
      if (pendingAction) {
        if (/^(cancel|no|stop|mat karo|nahi|abort)/i.test(lower)) {
          cancelPendingAction();
          return;
        }
        if (/^(confirm|yes|haan|proceed|ok confirm|verify)/i.test(lower)) {
          const inlinePin = sanitized.match(/\b(\d{4,12})\b/)?.[1];
          await confirmPendingAction(inlinePin || (pendingAction.requiresPin ? undefined : voiceProfile.securityPin));
          return;
        }
      }

      setIsProcessing(true);
      setStatusLabel('Processing...');

      try {
        // 1. Sensitive Action Safeguards (Shutdown / Delete / Payment / Send Message)
        if (/(shut\s*down|shutdown|turn off my (pc|computer|laptop)|computer band|pc band|restart my (pc|computer))/i.test(lower)) {
          const isRestart = /restart/i.test(lower);
          const pending: PendingSensitiveAction = {
            id: `act_${Date.now()}`,
            kind: isRestart ? 'restart' : 'shutdown',
            title: isRestart ? 'Restart Windows PC' : 'Shut down Computer',
            promptQuestion: isRestart ? 'Please confirm computer restart.' : 'Please confirm shutdown.',
            requiresPin: true,
            payload: { action: isRestart ? 'system_restart' : 'system_shutdown' },
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setPendingAction(pending);
          recordAudit({
            action: pending.title,
            risk: 'high',
            status: 'Confirmation Gate',
            detail: 'Power action blocked until Boss PIN & confirmation.',
          });
          appendLog({ role: 'ultron', text: pending.promptQuestion, actionBadge: 'PIN & Confirm Required' });
          setStatusLabel('Awaiting Confirmation');
          void speakUltronReply(pending.promptQuestion);
          return;
        }

        if (/(delete|remove|erase)\s+(my\s+)?(file|files|folder|document)/i.test(lower)) {
          const pending: PendingSensitiveAction = {
            id: `act_${Date.now()}`,
            kind: 'delete_file',
            title: 'Delete Authorized File',
            promptQuestion: `Please confirm file deletion and verify your Boss PIN.`,
            requiresPin: true,
            payload: { action: 'delete_authorized_file', query: sanitized },
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setPendingAction(pending);
          recordAudit({
            action: pending.title,
            risk: 'high',
            status: 'Confirmation Gate',
            detail: sanitized,
          });
          appendLog({ role: 'ultron', text: pending.promptQuestion, actionBadge: 'PIN & Confirm Required' });
          setStatusLabel('Awaiting Confirmation');
          void speakUltronReply(pending.promptQuestion);
          return;
        }

        if (/(make a payment|pay money|send money|upi payment|transfer \d+|paise bhejo)/i.test(lower)) {
          const pending: PendingSensitiveAction = {
            id: `act_${Date.now()}`,
            kind: 'payment',
            title: 'Financial Payment Request',
            promptQuestion: 'Please confirm before opening payment checkout with your Boss PIN.',
            requiresPin: true,
            payload: { action: 'open_billing_review' },
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setPendingAction(pending);
          recordAudit({
            action: pending.title,
            risk: 'high',
            status: 'Confirmation Gate',
            detail: 'ULTRON requires explicit PIN confirmation for payment actions.',
          });
          appendLog({ role: 'ultron', text: pending.promptQuestion, actionBadge: 'Payment Safeguard' });
          setStatusLabel('Awaiting Confirmation');
          void speakUltronReply(pending.promptQuestion);
          return;
        }

        if (/(send\s+(a\s+)?(message|whatsapp|sms|email)|message\s+(to|bhejo))/i.test(lower)) {
          const recMatch = sanitized.match(/\bto\s+([a-zA-Z0-9\s._-]{2,32}?)(?:\s+saying|\s+that|:|$)/i);
          const recipient = (recMatch?.[1] || 'my friend').trim();
          const bodyMatch = sanitized.match(/(?:saying|that|:)\s+(.+)$/i);
          if (!bodyMatch?.[1]) {
            setPendingMessageRecipient(recipient);
            const askReply = 'What message should I send?';
            appendLog({ role: 'ultron', text: askReply, actionBadge: `Drafting -> ${recipient}` });
            setStatusLabel('Waiting for message...');
            void speakUltronReply(askReply);
            return;
          }
          const msgText = bodyMatch[1].trim();
          const pending: PendingSensitiveAction = {
            id: `act_${Date.now()}`,
            kind: 'send_message',
            title: `Send message to ${recipient}`,
            promptQuestion: `Ready to send "${msgText}" to ${recipient}. Please confirm.`,
            requiresPin: Boolean(voiceProfile.securityPin),
            payload: { action: 'phone_send_message', recipient, message: msgText },
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setPendingAction(pending);
          appendLog({ role: 'ultron', text: pending.promptQuestion, actionBadge: 'Confirm Message' });
          setStatusLabel('Awaiting Confirmation');
          void speakUltronReply(pending.promptQuestion);
          return;
        }

        // 2. Authorized Personal Documents Search (Searches ONLY authorized docs & folders)
        if (/(find|search|show|open|dhundo|nikalo).*(important\s+)?(document|documents|files|folder|notes)/i.test(lower)) {
          const keyword = sanitized
            .replace(/^(hey\s+)?ultron[,\s]*/i, '')
            .replace(/\b(find|search|show|open|my|important|documents|document|files|file|folders|folder|dhundo|nikalo)\b/gi, '')
            .trim()
            .toLowerCase();

          const matches = authorizedDocs.filter((d) => {
            if (!keyword) return true;
            return (
              d.title.toLowerCase().includes(keyword) ||
              d.category.toLowerCase().includes(keyword) ||
              d.summary.toLowerCase().includes(keyword)
            );
          });

          sendDesktopPayload({ action: 'search_authorized_docs', query: keyword });
          recordAudit({
            action: 'Authorized Document Search',
            risk: 'low',
            status: 'Permitted',
            detail: `Searched ${authorizedDocs.length} authorized files (${matches.length} matched).`,
          });

          const reply =
            matches.length > 0
              ? `I found ${matches.length} authorized document${matches.length === 1 ? '' : 's'}. Would you like me to open one?`
              : `No authorized documents matched "${keyword}". I only search files and folders you have permitted in Safeguards & Vault.`;

          appendLog({
            role: 'ultron',
            text: reply,
            actionBadge: 'Authorized Files',
            matchedDocs: matches,
          });
          setStatusLabel('Listening mode');
          void speakUltronReply(reply);
          return;
        }

        // 3. Scheduling & Reminders (Offline-capable SQLite/local store)
        if (/(remind me|add reminder|set reminder|schedule|calendar|my reminders|yaad dilana)/i.test(lower)) {
          if (/(show|what are|list|check)\s+(my\s+)?(reminders|schedule)/i.test(lower)) {
            const activeCount = reminders.filter((r) => !r.done).length;
            const summary =
              activeCount > 0
                ? `You have ${activeCount} pending reminder${activeCount === 1 ? '' : 's'}: ${reminders
                    .filter((r) => !r.done)
                    .slice(0, 4)
                    .map((r) => `${r.title} (${r.whenText})`)
                    .join('; ')}.`
                : 'Your reminder list is clear right now.';
            appendLog({ role: 'ultron', text: summary, actionBadge: 'Schedule' });
            setStatusLabel('Listening mode');
            void speakUltronReply(summary);
            return;
          }

          const remTitle = sanitized
            .replace(/^(hey\s+)?ultron[,\s]*/i, '')
            .replace(/^(please\s+)?(remind me to|add reminder to|set reminder to|schedule)\s*/i, '')
            .trim() || sanitized;
          const timeMatch = sanitized.match(/\b(at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?|tomorrow|today|tonight)\b/i);
          const whenStr = timeMatch?.[1] || 'Upcoming';
          addReminder(remTitle, whenStr);
          sendDesktopPayload({ action: 'add_reminder', title: remTitle, when: whenStr });
          const reply = `Scheduled reminder: "${remTitle}" (${whenStr}).`;
          appendLog({ role: 'ultron', text: reply, actionBadge: 'Reminder Saved' });
          setStatusLabel('Listening mode');
          void speakUltronReply(reply);
          return;
        }

        // 4. Open M2M AI Application ("ULTRON, open my M2M AI application.")
        if (/(open|launch|start|kholo|chalao)\s+(my\s+)?m2m(\s+ai)?(\s+application|\s+app)?\b/i.test(lower)) {
          const reply = 'Opening M2M AI. How can I help you?';
          recordAudit({ action: 'Open M2M AI', risk: 'low', status: 'Executed', detail: 'Opened M2M AI workspace.' });
          appendLog({ role: 'ultron', text: reply, actionBadge: 'M2M AI Active' });
          void speakUltronReply(reply);
          setTimeout(() => navigateHandlerRef.current({ view: 'dashboard' }), 350);
          return;
        }

        // Require account & online connectivity only for cloud AI & YouTube streaming endpoints
        const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;

        // 5. Phone Touch / Open Phone App / Read Phone Screen / Call via ADB & Bridge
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
            const m = sanitized.match(/(?:tap|touch|click|press)\s+(?:on\s+)?["']?(.+?)["']?(?:\s+on\s+(?:my\s+)?phone)?$/i);
            const targetText = (m?.[1] || '').trim();
            if (targetText && !/^(phone|screen)$/i.test(targetText)) {
              phoneActionPayload = { action: 'phone_smart_tap', targetText };
              intentDescription = `Locating & tapping "${targetText}" on your Android screen`;
            }
          } else if (/^call\s+|make a call/i.test(lower)) {
            const numMatch = sanitized.match(/(\+?\d[\d\s-]{5,16})/);
            if (numMatch) {
              phoneActionPayload = {
                action: 'phone_call',
                number: numMatch[1].replace(/[\s-]/g, ''),
              };
              intentDescription = `Dialing ${numMatch[1]} on your paired phone`;
            }
          } else if (/(open|launch|start|chalu|kholo)\s+/i.test(lower) && !/(youtube and play|coding|study|excel|business)/i.test(lower)) {
            const appMatch = lower.match(
              /\b(whatsapp|youtube|instagram|chrome|camera|settings|maps|spotify|telegram|gmail|phone|dialer|messages|calculator|gallery|photos|play store|facebook)\b/i
            );
            const appName = appMatch?.[1] || sanitized.replace(/^(hey\s+)?(vision|ultron)[,\s]*/i, '').trim();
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

            recordAudit({
              action: `Phone Control: ${intentDescription}`,
              risk: 'medium',
              status: hasPhoneAgent ? 'Executed' : 'Queued',
              detail: 'Dispatched via supported ADB / Android Bridge.',
            });

            const reply = hasPhoneAgent
              ? `Understood, ${voiceProfile.bossName}. ${intentDescription} now.`
              : sentBridge
                ? `Command dispatched to your paired Phone browser, ${voiceProfile.bossName}. Keep the Python + ADB Agent or Android Companion Service running for external native apps.`
                : `Phone command queued (${intentDescription}), ${voiceProfile.bossName}. Connect your Always-On Companion Agent under Background & Devices.`;

            appendLog({
              role: 'ultron',
              text: reply,
              actionBadge: hasPhoneAgent ? 'Phone Bridge Executed' : 'Companion Ready',
            });
            setStatusLabel('Listening mode');
            void speakUltronReply(reply);
            return;
          }
        }

        // 6. Open ANY M2M AI Workspace Tool or Page (Multilingual Control Everything)
        if (
          /(open|launch|go to|switch to|show|kholo|chalao|abrir|ouvrir|öffnen|افتح|開く|열어|открой)/i.test(lower) &&
          /(browser|web browser|music|beats|beat maker|daw|song|study|education|translate|translation|image|video|excel|business|chat|billing|plans|google workspace|drive|gmail|tasks|sheets|slides|accountant|tax|invoice|gst|storyverse|story|studio|editor|fashion|architecture|pdf|social|voice|hologram|interface|vision|dashboard|profile|home|apps|games|admin)/i.test(
            lower
          )
        ) {
          let targetRoute: AppRoute = { view: 'tool', toolId: 'chat' };
          let targetLabel = 'AI Chat Assistant';

          if (/accountant|tax|invoice|gst/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'accountant' };
            targetLabel = 'AI Accountant';
          } else if (/storyverse|story/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'storyverse' };
            targetLabel = 'StoryVerse AI';
          } else if (/studio|editor/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'studio' };
            targetLabel = 'M2M Studio';
          } else if (/fashion/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'fashion' };
            targetLabel = 'Fashion Studio';
          } else if (/architecture/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'architecture' };
            targetLabel = 'Architecture Studio';
          } else if (/pdf/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'pdf' };
            targetLabel = 'PDF Studio';
          } else if (/social/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'social' };
            targetLabel = 'Social AI';
          } else if (/voice/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'voice' };
            targetLabel = 'Live Voice Coach';
          } else if (/ultron|assistant/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'ultron' };
            targetLabel = 'ULTRON Voice Console';
          } else if (/browser/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'browser' };
            targetLabel = 'Web Browser';
          } else if (/music|beats|beat maker|daw|song/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'music' };
            targetLabel = 'AI Music & Beats Assistant';
          } else if (/study|education/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'study' };
            targetLabel = 'AI Educating Assistant';
          } else if (/image/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'image' };
            targetLabel = 'AI Image Assistant';
          } else if (/video|youtube/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'video' };
            targetLabel = 'AI Video & YouTube Player';
          } else if (/translate|translation/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'translation' };
            targetLabel = 'AI Translation Assistant';
          } else if (/excel/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'excel' };
            targetLabel = 'AI Excel Assistant';
          } else if (/business/.test(lower)) {
            targetRoute = { view: 'tool', toolId: 'business' };
            targetLabel = 'AI Business Assistant';
          } else if (/billing|plans/.test(lower)) {
            targetRoute = { view: 'billing' };
            targetLabel = 'Plans & Billing';
          } else if (/dashboard|profile/.test(lower)) {
            targetRoute = { view: 'dashboard' };
            targetLabel = 'User Dashboard';
          } else if (/home/.test(lower)) {
            targetRoute = { view: 'home' };
            targetLabel = 'Home';
          } else if (/apps|app store|store/.test(lower)) {
            targetRoute = { view: 'store' };
            targetLabel = 'App Store';
          } else if (/games/.test(lower)) {
            targetRoute = { view: 'games' };
            targetLabel = 'Games Store';
          } else if (/admin/.test(lower)) {
            targetRoute = { view: 'admin' };
            targetLabel = 'Admin Dashboard';
          } else if (/google workspace|drive|gmail|tasks|sheets|slides/.test(lower)) {
            targetRoute = { view: 'workspace' };
            targetLabel = 'Google Workspace';
          }

          recordAudit({ action: `Navigate -> ${targetLabel}`, risk: 'low', status: 'Executed', detail: sanitized });
          const reply = `Certainly, ${voiceProfile.bossName}. Opening ${targetLabel}. I remain active in the background.`;
          appendLog({ role: 'ultron', text: reply, actionBadge: `Open ${targetLabel}` });
          void speakUltronReply(reply);
          setTimeout(() => navigateHandlerRef.current(targetRoute), 350);
          return;
        }

        // 7. Local Offline Mode Check before Cloud API calls
        if (isOfflineNow) {
          const offlineReply =
            `You are currently offline, ${voiceProfile.bossName}. Online Gemini search is paused, while local reminders, authorized document search, M2M navigation, and the standalone Windows FastAPI/SQLite agent continue working normally.`;
          appendLog({ role: 'ultron', text: offlineReply, actionBadge: 'Offline Mode' });
          setStatusLabel('Offline Ready');
          void speakUltronReply(offlineReply);
          return;
        }

        if (!firebaseUser || !userProfile || !isVerified) {
          openAuthHandlerRef.current('login');
          return;
        }

        const token = await getIdToken();

        // 8. YouTube & Music Playback Command
        if (/(youtube|play music|play song|play video|gaana|song baja|music baja)/i.test(lower)) {
          const cleanedQuery =
            sanitized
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
              : `Certainly, ${voiceProfile.bossName}. Playing "${first.title}" by ${first.channelName} in your background player.`;
            recordAudit({ action: 'Play YouTube', risk: 'low', status: 'Executed', detail: first.title });
            appendLog({ role: 'ultron', text: reply, actionBadge: 'YouTube Playing' });
            setSmartSuggestion(
              `Tip: Switch to Coding, Chat, or Study anytime — "${first.title}" keeps playing and ULTRON stays active.`
            );
            setStatusLabel('YouTube Playing');
            void speakUltronReply(reply);
            return;
          }
        }

        // 9. Desktop App Launch or Document Typing Command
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
            recordAudit({ action: `Launch PC App: ${appName}`, risk: 'medium', status: sentDesktop ? 'Executed' : 'Queued', detail: sanitized });
            const reply = sentDesktop
              ? `Certainly, ${voiceProfile.bossName}. Launching ${appName} on your Windows PC now.`
              : `Understood, ${voiceProfile.bossName}. Run the Always-On Windows Companion Agent so ULTRON can launch ${appName} anytime, even with M2M AI closed.`;
            appendLog({ role: 'ultron', text: reply, actionBadge: sentDesktop ? 'Desktop App' : 'Companion Needed' });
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
              prompt: `Prepare a complete, ready-to-use document or email for this voice command: ${sanitized}`,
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

          recordAudit({ action: 'Draft & Type Document', risk: 'low', status: 'Completed', detail: sanitized.slice(0, 80) });
          const reply = typedOnDesktop
            ? `Understood, ${voiceProfile.bossName}. Document prepared and dispatched to your connected Windows Agent.`
            : `Understood, ${voiceProfile.bossName}. Your complete document is ready below to copy or save to your vault.`;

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

        // 10. Multi-Device Home Electronics, Wi-Fi & Bluetooth Voice Commands
        const mentionsBatchElectronics =
          /(all devices|all electronics|everything|sabhi|sab kuch|saare|night mode|entertainment mode|focus mode|pair bluetooth|connect bluetooth|bluetooth device|smart home|light|lights|lamp|ac\b|air conditioner|tv\b|television|switch|fan|plug|speaker|thermostat)/i.test(
            lower
          ) ||
          controlledDevices.some((d) => lower.includes(d.name.toLowerCase()));

        if (mentionsBatchElectronics) {
          if (/(pair|scan|connect)\s+(a\s+)?bluetooth/i.test(lower)) {
            const btRes = await scanAndPairBluetooth();
            appendLog({
              role: 'ultron',
              text: btRes.message,
              actionBadge: btRes.ok ? 'Bluetooth Paired' : 'Bluetooth Info',
            });
            setStatusLabel('Listening mode');
            void speakUltronReply(btRes.message);
            return;
          }

          if (/night\s*mode|sone\s*ja\s*raha/i.test(lower)) {
            await runDeviceScene('night_mode');
            setStatusLabel('Night Mode Active');
            return;
          }
          if (/entertainment\s*mode|movie\s*mode|party\s*mode/i.test(lower)) {
            await runDeviceScene('entertainment');
            setStatusLabel('Entertainment Active');
            return;
          }
          if (/focus\s*mode|work\s*mode|study\s*mode/i.test(lower)) {
            await runDeviceScene('focus_work');
            setStatusLabel('Focus Mode Active');
            return;
          }

          const turnOff = /\b(off|stop|close|disable|shut|band|hatao)\b/i.test(lower);
          const wantsToggle = /\btoggle\b/i.test(lower);
          const targetState: 'on' | 'off' | 'toggle' = wantsToggle
            ? 'toggle'
            : turnOff
              ? 'off'
              : 'on';

          const wantsAll =
            /\b(all devices|all electronics|everything|sabhi|sab kuch|saare|all items)\b/i.test(
              lower
            );
          const matchedIds = new Set<string>();

          if (wantsAll) {
            for (const d of controlledDevices) matchedIds.add(d.id);
          } else {
            for (const d of controlledDevices) {
              if (lower.includes(d.name.toLowerCase())) {
                matchedIds.add(d.id);
                continue;
              }
              if (d.category === 'light' && /(light|lights|lamp|batti)/i.test(lower)) {
                matchedIds.add(d.id);
              } else if (d.category === 'climate' && /(ac\b|air conditioner|thermostat)/i.test(lower)) {
                matchedIds.add(d.id);
              } else if (d.category === 'tv_media' && /(tv\b|television)/i.test(lower)) {
                matchedIds.add(d.id);
              } else if (d.category === 'fan_plug' && /(fan|pankha|plug|switch)/i.test(lower)) {
                matchedIds.add(d.id);
              } else if (
                (d.category === 'speaker' || d.category === 'bluetooth') &&
                /(speaker|bluetooth|audio)/i.test(lower)
              ) {
                matchedIds.add(d.id);
              }
            }
          }

          if (matchedIds.size > 0) {
            const batch = await controlMultipleDevices(
              Array.from(matchedIds),
              targetState,
              isAdminBoss ? 'Admin Multi-Device Command' : 'Multi-Device Command'
            );
            const reply = `Certainly, ${voiceProfile.bossName}. ${batch.summary}`;
            appendLog({
              role: 'ultron',
              text: reply,
              actionBadge: `Multi-Control (${batch.executedCount})`,
            });
            setStatusLabel('Devices Updated');
            void speakUltronReply(reply);
            return;
          }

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

        // 11. Ultrafast Streaming AI Brain (redacted safe prompt + history)
        const wantsDeep = /(deep research|detailed report|full research|comprehensive)/i.test(lower);
        const recentHistory = logs
          .slice(-6)
          .filter((l) => l.id !== 'welcome')
          .map((l) => ({
            role: (l.role === 'boss' ? 'user' : 'assistant') as 'user' | 'assistant',
            content: redactSensitiveSecrets(l.text.slice(0, 1200)).sanitized,
          }));

        const resp = await fetch('/api/ai/stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            toolId: 'ultron',
            prompt: sanitized,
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

        recordAudit({ action: 'Voice/AI Response', risk: 'low', status: 'Completed', detail: sanitized.slice(0, 70) });
        appendLog({ role: 'ultron', text: fullText, actionBadge: 'M2M + Gemini AI' });
        setStatusLabel('Listening mode');
        void speakUltronReply(fullText);
      } catch (err) {
        setStreamingReply('');
        const msg = err instanceof Error ? err.message : 'Unable to execute command.';
        setError(msg);
        setStatusLabel('Listening mode');
        const waitSecs = !cmdOptions?.isRetry ? extractRateLimitWaitSeconds(msg) : null;
        if (waitSecs !== null) {
          setAutoRetryInfo({ command: trimmed, secondsLeft: waitSecs });
        }
      } finally {
        setIsProcessing(false);
      }
    },
    [
      voiceProfile.strictMode,
      voiceProfile.bossName,
      voiceProfile.language,
      voiceProfile.securityPin,
      voiceUnlocked,
      firebaseUser,
      userProfile,
      isVerified,
      getIdToken,
      logs,
      pendingAction,
      pendingMessageRecipient,
      authorizedDocs,
      reminders,
      connectedDevices,
      controlledDevices,
      isAdminBoss,
      playVideo,
      appendLog,
      recordAudit,
      addReminder,
      confirmPendingAction,
      cancelPendingAction,
      speakUltronReply,
      sendDesktopPayload,
      sendBridgeCommand,
      triggerHomeAssistant,
      controlMultipleDevices,
      runDeviceScene,
      scanAndPairBluetooth,
    ]
  );

  const cancelAutoRetry = useCallback(() => {
    setAutoRetryInfo(null);
  }, []);

  const retryLastCommand = useCallback(async () => {
    setAutoRetryInfo(null);
    if (lastCommandRef.current) {
      await executeUltronCommand(lastCommandRef.current, { isRetry: true });
    }
  }, [executeUltronCommand]);

  useEffect(() => {
    if (!autoRetryInfo || isProcessing) return;
    if (autoRetryInfo.secondsLeft <= 0) {
      const cmd = autoRetryInfo.command;
      setAutoRetryInfo(null);
      void executeUltronCommand(cmd, { isRetry: true });
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoRetryInfo((prev) =>
        prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : null
      );
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [autoRetryInfo, isProcessing, executeUltronCommand]);

  // Latest command executor ref so continuous SpeechRecognition never holds stale closure
  const executeRef = useRef(executeUltronCommand);
  useEffect(() => {
    executeRef.current = executeUltronCommand;
  }, [executeUltronCommand]);

  const transcribeAudioCommandFile = useCallback(
    async (file: File | Blob, fileName = 'voice-command.webm') => {
      if (!firebaseUser || !isVerified) {
        openAuthHandlerRef.current('login');
        setError('Sign in to transcribe voice recordings with Gemini 3.5 Transcribe.');
        return;
      }

      setError(null);
      setIsTranscribingClip(true);
      setStatusLabel('Transcribing with Gemini 3.5...');
      try {
        const token = await getIdToken();
        const audioBase64 = await blobToBase64Audio(file);
        const mimeType = normalizeRecordedAudioMimeType(file.type, fileName);
        const resp = await fetch('/api/ai/transcribe', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            audioBase64,
            mimeType,
            languageHint: voiceProfile.speechLocale || voiceProfile.language,
            mode: 'verbatim',
          }),
        });
        const data = (await resp.json()) as { transcript?: string; error?: string };
        if (!resp.ok || !data.transcript) {
          throw new Error(data.error || 'Gemini 3.5 audio transcription failed.');
        }
        setStatusLabel('Executing voice command...');
        await executeRef.current(data.transcript);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to transcribe audio clip.');
        setStatusLabel('Standing by');
      } finally {
        setIsTranscribingClip(false);
      }
    },
    [firebaseUser, isVerified, getIdToken, voiceProfile.speechLocale, voiceProfile.language]
  );

  const stopActiveClipRecorder = useCallback(() => {
    if (clipRecorderRef.current && clipRecorderRef.current.state !== 'inactive') {
      try {
        clipRecorderRef.current.stop();
      } catch {
        // ignore stop race
      }
    } else if (clipStreamRef.current) {
      for (const track of clipStreamRef.current.getTracks()) track.stop();
      clipStreamRef.current = null;
    }
    setIsRecordingClip(false);
  }, []);

  const toggleClipRecording = useCallback(async () => {
    if (isRecordingClip) {
      stopActiveClipRecorder();
      return;
    }

    setError(null);
    setIsEmbeddedMicBlocked(false);
    const access = await ensureMicrophoneAccess(true);
    if (!access.ok || !access.stream) {
      setIsEmbeddedMicBlocked(Boolean(access.isEmbedded));
      setStatusLabel('Permission needed');
      setError(access.error || 'Unable to access microphone on this device.');
      return;
    }

    try {
      const mimeType = pickSupportedAudioMimeType();
      clipMimeTypeRef.current = mimeType || 'audio/webm';
      const recorder = mimeType
        ? new MediaRecorder(access.stream, { mimeType })
        : new MediaRecorder(access.stream);
      clipStreamRef.current = access.stream;
      clipRecorderRef.current = recorder;
      clipChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          clipChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        if (clipStreamRef.current) {
          for (const track of clipStreamRef.current.getTracks()) track.stop();
          clipStreamRef.current = null;
        }
        clipRecorderRef.current = null;
        setIsRecordingClip(false);
        const chunks = clipChunksRef.current;
        clipChunksRef.current = [];
        if (chunks.length === 0) return;
        const blob = new Blob(chunks, { type: clipMimeTypeRef.current });
        void transcribeAudioCommandFile(blob, 'ultron-voice.webm');
      };

      recorder.start(250);
      setIsRecordingClip(true);
      setStatusLabel('Recording voice clip (tap Stop to send)');
    } catch (err) {
      for (const track of access.stream.getTracks()) track.stop();
      setError(describeMicrophoneError(err));
      setStatusLabel('Standing by');
    }
  }, [isRecordingClip, stopActiveClipRecorder, transcribeAudioCommandFile]);

  const startRecognitionInstance = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const RecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      shouldKeepListeningRef.current = false;
      setIsListening(false);
      // Seamless mobile/tablet fallback: automatically launch live MediaRecorder -> Gemini 3.5 Transcribe
      void toggleClipRecording();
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
      const isWakeHit =
        !wakeWordOnly ||
        (wakeLower && spokenLower.includes(wakeLower)) ||
        /\b(vision|ultron|vishon|vizhan)\b/i.test(spokenLower) ||
        spokenLower.includes('विज़न') ||
        spokenLower.includes('अल्ट्रॉन');
      if (!isWakeHit) {
        setStatusLabel(`Waiting for "${voiceProfile.wakeWord}"...`);
        return;
      }

      void executeRef.current(transcript);
    };

    recognition.onerror = (evt) => {
      const errCode = evt?.error || '';
      if (errCode === 'service-not-allowed' || errCode === 'audio-capture' || errCode === 'network') {
        // Android/tablet browsers often block Web SpeechRecognition service even when mic permission IS allowed.
        // Fall back smoothly to MediaRecorder + Gemini 3.5 Transcribe without throwing a permission dead-end.
        shouldKeepListeningRef.current = false;
        setIsListening(false);
        setStatusLabel('Switched to Mobile Gemini Voice Recorder');
        void toggleClipRecording();
        return;
      }
      if (errCode === 'not-allowed') {
        shouldKeepListeningRef.current = false;
        setIsListening(false);
        void ensureMicrophoneAccess(false).then((probe) => {
          if (probe.ok) {
            // Mic hardware permission actually succeeded; Web Speech engine itself was blocked on device.
            void toggleClipRecording();
          } else {
            setIsEmbeddedMicBlocked(Boolean(probe.isEmbedded));
            setError(probe.error || describeMicrophoneError(new Error('Microphone permission denied.')));
            setStatusLabel('Permission needed');
          }
        });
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
      setIsEmbeddedMicBlocked(false);
      setStatusLabel(
        voiceProfile.alwaysOnBackground ? 'Always-On Background Listening' : 'Listening mode'
      );
    } catch {
      setIsListening(false);
      void toggleClipRecording();
    }
  }, [
    voiceProfile.speechLocale,
    voiceProfile.wakeWord,
    voiceProfile.alwaysOnBackground,
    wakeWordOnly,
    toggleClipRecording,
  ]);

  const toggleVoiceListening = useCallback(async () => {
    if (isRecordingClip) {
      stopActiveClipRecorder();
      return;
    }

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
    setIsEmbeddedMicBlocked(false);
    setStatusLabel('Requesting microphone...');

    // Request getUserMedia synchronously inside the user tap gesture (no async permissions.query beforehand)
    // so Android, iOS, and tablet browsers always show the native Allow Microphone prompt.
    const micPerm = await ensureMicrophoneAccess(false);
    if (!micPerm.ok) {
      shouldKeepListeningRef.current = false;
      setIsListening(false);
      setIsEmbeddedMicBlocked(Boolean(micPerm.isEmbedded));
      setStatusLabel('Permission needed');
      setError(
        micPerm.error ||
          'Microphone permission denied. Allow microphone access or use Record / Upload Audio.'
      );
      return;
    }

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
  }, [
    isRecordingClip,
    stopActiveClipRecorder,
    isListening,
    startRecognitionInstance,
    voiceProfile.bossName,
    stopSpeaking,
  ]);

  const enrollVoiceprint = useCallback(async () => {
    setError(null);
    setEnrollingVoice(true);
    try {
      const stream = await acquireMicrophoneStream();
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
    } catch (err) {
      setError(describeMicrophoneError(err));
    } finally {
      setEnrollingVoice(false);
    }
  }, [voiceProfile, saveVoiceProfile]);

  const notifyRouteChange = useCallback(
    (route: AppRoute) => {
      if (!voiceProfile.proactiveSuggestions) return;
      if (route.view === 'tool' && route.toolId === 'music') {
        setSmartSuggestion(
          'ULTRON Suggestion: Describe any beat, genre, or BPM to generate multi-track drums, bass & synths and export lossless WAV.'
        );
      } else if (route.view === 'tool' && route.toolId === 'video') {
        setSmartSuggestion(
          hasPlayableVideo && metadata?.title
            ? `ULTRON Suggestion: Listening in background while "${metadata.title.slice(0, 40)}" plays.`
            : 'ULTRON Suggestion: Say "Hey ULTRON, play lo-fi coding beats" to start any video hands-free.'
        );
      } else if (route.view === 'tool' && route.toolId === 'chat') {
        setSmartSuggestion(
          'ULTRON Suggestion: Live 2026 Research is active here, or speak a command in Hindi/English to control your workspace.'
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
      autoRetrySeconds: autoRetryInfo?.secondsLeft ?? null,
      cancelAutoRetry,
      hasLastCommand,
      retryLastCommand,
      logs,
      clearLogs,
      isAdminBoss,
      biometricStatus,
      enrollBiometric,
      removeBiometric,
      verifyBiometricUnlock,
      pendingAction,
      confirmPendingAction,
      cancelPendingAction,
      authorizedDocs,
      addAuthorizedDoc,
      removeAuthorizedDoc,
      authorizedFolders,
      addAuthorizedFolder,
      removeAuthorizedFolder,
      reminders,
      addReminder,
      toggleReminderDone,
      removeReminder,
      auditTrail,
      clearAuditTrail,
      executeUltronCommand,
      toggleVoiceListening,
      isRecordingClip,
      isTranscribingClip,
      isEmbeddedMicBlocked,
      toggleClipRecording,
      transcribeAudioCommandFile,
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
      joinedPairingCode,
      adbBridgeState,
      generatePairingCode,
      joinBridgeWithCode,
      leavePairingCodeBridge,
      connectCloudBridge,
      disconnectCloudBridge,
      sendBridgeCommand,
      runWirelessAdbAction,
      controlledDevices,
      selectedDeviceIds,
      toggleDeviceSelection,
      selectAllDevices,
      addControlledDevice,
      removeControlledDevice,
      scanAndPairBluetooth,
      controlMultipleDevices,
      runDeviceScene,
      syncDevicesToBridge,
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
      autoRetryInfo,
      cancelAutoRetry,
      hasLastCommand,
      retryLastCommand,
      logs,
      clearLogs,
      isAdminBoss,
      biometricStatus,
      enrollBiometric,
      removeBiometric,
      verifyBiometricUnlock,
      pendingAction,
      confirmPendingAction,
      cancelPendingAction,
      authorizedDocs,
      addAuthorizedDoc,
      removeAuthorizedDoc,
      authorizedFolders,
      addAuthorizedFolder,
      removeAuthorizedFolder,
      reminders,
      addReminder,
      toggleReminderDone,
      removeReminder,
      auditTrail,
      clearAuditTrail,
      executeUltronCommand,
      toggleVoiceListening,
      isRecordingClip,
      isTranscribingClip,
      isEmbeddedMicBlocked,
      toggleClipRecording,
      transcribeAudioCommandFile,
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
      joinedPairingCode,
      adbBridgeState,
      generatePairingCode,
      joinBridgeWithCode,
      leavePairingCodeBridge,
      connectCloudBridge,
      disconnectCloudBridge,
      sendBridgeCommand,
      runWirelessAdbAction,
      controlledDevices,
      selectedDeviceIds,
      toggleDeviceSelection,
      selectAllDevices,
      addControlledDevice,
      removeControlledDevice,
      scanAndPairBluetooth,
      controlMultipleDevices,
      runDeviceScene,
      syncDevicesToBridge,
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

const ULTRON_FAB_POS_KEY = 'm2m_ultron_fab_pos_v1';

function clampFabPosition(x: number, y: number, width = 44, height = 44): { x: number; y: number } {
  if (typeof window === 'undefined') return { x, y };
  const maxX = Math.max(8, window.innerWidth - width - 8);
  const maxY = Math.max(8, window.innerHeight - height - 8);
  return {
    x: Math.min(Math.max(8, Math.round(x)), maxX),
    y: Math.min(Math.max(8, Math.round(y)), maxY),
  };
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
    pendingAction,
    confirmPendingAction,
    cancelPendingAction,
    biometricStatus,
    voiceProfile,
  } = useUltron();
  const { hasPlayableVideo, miniCorner } = useBackgroundPlayer();
  const [hudPin, setHudPin] = useState('');

  const [fabPos, setFabPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem(ULTRON_FAB_POS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return clampFabPosition(parsed.x, parsed.y);
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });
  const [isDraggingFab, setIsDraggingFab] = useState(false);

  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    boxW: number;
    boxH: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    if (!fabPos) return;
    const onResize = () => {
      setFabPos((prev) => (prev ? clampFabPosition(prev.x, prev.y) : null));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [fabPos]);

  const startDrag = (e: React.PointerEvent<HTMLElement>, boxW: number, boxH: number) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const containerEl =
      e.currentTarget.closest('[data-ultron-floating-root]') || e.currentTarget;
    const rect = containerEl.getBoundingClientRect();
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: fabPos ? fabPos.x : rect.left,
      origY: fabPos ? fabPos.y : rect.top,
      boxW,
      boxH,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore capture issues on synthetic events
    }
  };

  const moveDrag = (e: React.PointerEvent<HTMLElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const dx = e.clientX - state.startClientX;
    const dy = e.clientY - state.startClientY;
    if (!state.moved && Math.hypot(dx, dy) < 6) return;
    state.moved = true;
    setIsDraggingFab(true);
    const next = clampFabPosition(state.origX + dx, state.origY + dy, state.boxW, state.boxH);
    setFabPos(next);
  };

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    setIsDraggingFab(false);
    if (state.moved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 120);
      const dx = e.clientX - state.startClientX;
      const dy = e.clientY - state.startClientY;
      const finalPos = clampFabPosition(state.origX + dx, state.origY + dy, state.boxW, state.boxH);
      setFabPos(finalPos);
      try {
        localStorage.setItem(ULTRON_FAB_POS_KEY, JSON.stringify(finalPos));
      } catch {
        // ignore storage errors
      }
    }
  };

  // Inside the full ULTRON workspace, we don't need a duplicate floating bar
  if (isOnUltronTool) return null;

  // Show HUD automatically whenever ULTRON is listening, speaking, processing, paired, or awaiting PIN confirmation
  const hasActiveBridge = desktopStatus === 'connected' || connectedDevices.length > 1;
  const shouldShowBar =
    !hudMinimized &&
    (isListening ||
      isSpeaking ||
      isProcessing ||
      hasActiveBridge ||
      Boolean(smartSuggestion) ||
      Boolean(pendingAction));

  // Position cleanly opposite to YouTube mini-player if YouTube is active (when user hasn't dragged it elsewhere)
  const isRightSide = hasPlayableVideo && miniCorner === 'bottom-left';
  const hudWidth =
    typeof window !== 'undefined' ? Math.min(340, Math.max(240, window.innerWidth - 24)) : 340;
  const clampedBarPos = fabPos ? clampFabPosition(fabPos.x, fabPos.y, hudWidth, 120) : null;

  const cornerStyle: React.CSSProperties = clampedBarPos
    ? { position: 'fixed', left: clampedBarPos.x, top: clampedBarPos.y, zIndex: 41 }
    : isRightSide
      ? { position: 'fixed', bottom: 16, right: 16, zIndex: 41 }
      : { position: 'fixed', bottom: 16, left: 16, zIndex: 41 };

  const sideWallStyle: React.CSSProperties = fabPos
    ? { position: 'fixed', left: fabPos.x, top: fabPos.y, zIndex: 41 }
    : isRightSide
      ? { position: 'fixed', bottom: 16, right: 0, zIndex: 41 }
      : { position: 'fixed', bottom: 16, left: 0, zIndex: 41 };

  if (!shouldShowBar) {
    return (
      <div data-ultron-floating-root style={sideWallStyle}>
        <button
          type="button"
          onPointerDown={(e) => startDrag(e, 44, 44)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onClick={() => {
            if (suppressClickRef.current) return;
            setHudMinimized(false);
            if (!isListening) toggleVoiceListening();
          }}
          title="Tap to activate ULTRON · Drag to move anywhere"
          aria-label="Activate ULTRON background listening (drag to move)"
          className={`group relative w-11 h-11 p-0 rounded-full overflow-hidden bg-transparent border-0 shadow-none touch-none select-none ${
            isDraggingFab
              ? 'opacity-100 scale-110 cursor-grabbing transition-none'
              : 'opacity-80 hover:opacity-100 focus-visible:opacity-100 cursor-grab transition-all duration-300'
          } [mask-image:radial-gradient(circle_closest-side,#000_76%,transparent_100%)] [-webkit-mask-image:radial-gradient(circle_closest-side,#000_76%,transparent_100%)] ${
            fabPos
              ? ''
              : isRightSide
                ? 'translate-x-4 hover:-translate-x-1 focus-visible:-translate-x-1 active:-translate-x-1'
                : '-translate-x-4 hover:translate-x-1 focus-visible:translate-x-1 active:translate-x-1'
          }`}
        >
          <img
            src="/assets/aistudio/Futuristic_Ultron_AI_Interface_Button_1885dfec.png"
            alt="ULTRON"
            draggable={false}
            className="w-full h-full rounded-full object-cover object-center scale-[1.28] pointer-events-none select-none"
          />
        </button>
      </div>
    );
  }

  return (
    <div
      data-ultron-floating-root
      style={{
        ...cornerStyle,
        width: 'min(340px, calc(100vw - 24px))',
      }}
      className="rounded-xl bg-slate-950/95 text-white border border-slate-700/90 shadow-2xl backdrop-blur-md overflow-hidden"
    >
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button, input')) return;
          startDrag(e, hudWidth, 120);
        }}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        title="Drag bar to move anywhere"
        className="px-3 py-2.5 flex items-center justify-between gap-2 touch-none select-none cursor-grab active:cursor-grabbing"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={toggleVoiceListening}
            aria-label="Toggle ULTRON listening"
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
              isListening
                ? 'bg-blue-600 text-white'
                : isSpeaking
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
            }`}
          >
            {isListening ? <Mic className="w-4 h-4 animate-pulse" /> : <MicOff className="w-4 h-4" />}
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className={`text-[11px] font-bold tracking-wider uppercase ${isSpeaking ? 'text-amber-400' : 'text-blue-400'}`}>
                ULTRON
              </span>
              {hasActiveBridge && (
                <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400">
                  <Smartphone className="w-3 h-3" />
                  <span>Linked</span>
                </span>
              )}
              {biometricStatus.enrolled && (
                <span className="inline-flex items-center text-blue-400" title="OS Biometric Ready">
                  <Fingerprint className="w-3 h-3" />
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-300 truncate">
              {pendingAction
                ? `Confirm: ${pendingAction.title}`
                : isProcessing
                  ? 'Thinking & executing...'
                  : isSpeaking
                    ? 'Speaking...'
                    : statusLabel}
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

      {pendingAction && (
        <div className="px-3 py-2.5 border-t border-amber-500/40 bg-amber-950/30 space-y-2">
          <p className="text-[11px] text-amber-200 leading-snug">{pendingAction.promptQuestion}</p>
          {pendingAction.requiresPin && voiceProfile.securityPin && (
            <input
              type="password"
              value={hudPin}
              onChange={(e) => setHudPin(e.target.value)}
              placeholder="Enter Security PIN"
              maxLength={12}
              className="w-full px-2.5 py-1 rounded bg-slate-900 border border-amber-500/40 text-xs text-white"
            />
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                void confirmPendingAction(hudPin, false);
                setHudPin('');
              }}
              className="flex-1 py-1 px-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold"
            >
              Confirm PIN
            </button>
            {biometricStatus.enrolled && (
              <button
                type="button"
                onClick={() => {
                  void confirmPendingAction(undefined, true);
                  setHudPin('');
                }}
                className="py-1 px-2 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold inline-flex items-center gap-1"
              >
                <Fingerprint className="w-3 h-3" />
                <span>Bio</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                cancelPendingAction();
                setHudPin('');
              }}
              className="py-1 px-2 rounded border border-slate-700 text-slate-300 hover:bg-slate-800 text-[11px] font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {smartSuggestion && !pendingAction && (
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
