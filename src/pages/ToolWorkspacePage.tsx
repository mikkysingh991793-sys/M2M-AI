import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry } from '../lib/lazyWithRetry';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  Copy,
  History,
  Info,
  Loader2,
  Lock,
  MessageSquarePlus,
  Mic,
  Pencil,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { AI_TOOLS, type AiToolDefinition } from '../data/tools';
import { resolveBcp47SpeechCode } from '../data/languages';
import { PRODUCT_THEMES, getProductTheme } from '../data/designSystem';
import { useAuth } from '../context/AuthContext';
import {
  appendMessageToConversation,
  clearConversationMessages,
  createConversation,
  createUsageLog,
  deleteMessagesByIds,
  getTodayUtcDate,
  recordUserUsageIncrement,
  subscribeToConversationMessages,
  subscribeToUserConversations,
  type ChatMessageRecord,
  type ConversationRecord,
} from '../lib/firestoreService';
import { MarkdownMessage } from '../components/MarkdownMessage';
import { ToolIcon } from '../components/BrandMark';
import {
  AttachmentPreviewBar,
  MultimodalActionBar,
  type AttachmentItem,
  type PluginId,
} from '../components/MultimodalControls';
import { useBackgroundPlayer } from '../context/BackgroundPlayerContext';
import { findFirstYouTubeUrlInText } from '../../shared/youtubeUtils';
import {
  speakWithBrowserFallback,
  type ActiveUltronPlayback,
} from '../utils/ultronAudioFx';
import {
  cleanTextForSpeech,
  extractRateLimitWaitSeconds,
} from '../lib/aiRetryHelper';
import type { AppRoute } from '../components/Navbar';

const VoiceAssistantWorkspace = lazyWithRetry(() =>
  import('../components/VoiceAssistantWorkspace').then((m) => ({ default: m.VoiceAssistantWorkspace }))
);
const MusicStudioWorkspace = lazyWithRetry(() =>
  import('../components/MusicStudioWorkspace').then((m) => ({ default: m.MusicStudioWorkspace }))
);
const StudyVisualPanel = lazyWithRetry(() =>
  import('../components/StudyVisualPanel').then((m) => ({ default: m.StudyVisualPanel }))
);
const YouTubeVideoPlayerPanel = lazyWithRetry(() =>
  import('../components/YouTubeVideoPlayerPanel').then((m) => ({ default: m.YouTubeVideoPlayerPanel }))
);
const ImageStudioPanel = lazyWithRetry(() =>
  import('../components/ImageStudioPanel').then((m) => ({ default: m.ImageStudioPanel }))
);
const UltronAssistantWorkspace = lazyWithRetry(() =>
  import('../components/UltronAssistantWorkspace').then((m) => ({ default: m.UltronAssistantWorkspace }))
);
const WebBrowserWorkspace = lazyWithRetry(() =>
  import('../components/WebBrowserWorkspace').then((m) => ({ default: m.WebBrowserWorkspace }))
);
const AiPdfStudioWorkspace = lazyWithRetry(() =>
  import('../components/AiPdfStudioWorkspace').then((m) => ({ default: m.AiPdfStudioWorkspace }))
);
const M2MtubeWorkspace = lazyWithRetry(() =>
  import('../components/M2MtubeWorkspace').then((m) => ({ default: m.M2MtubeWorkspace }))
);
const M2MStudioWorkspace = lazyWithRetry(() =>
  import('../components/studio/M2MStudioWorkspace').then((m) => ({ default: m.M2MStudioWorkspace }))
);
const FashionStudioWorkspace = lazyWithRetry(() =>
  import('../components/fashion/FashionStudioWorkspace').then((m) => ({ default: m.FashionStudioWorkspace }))
);
const ArchitectureStudioWorkspace = lazyWithRetry(() =>
  import('../components/architecture/ArchitectureStudioWorkspace').then((m) => ({ default: m.ArchitectureStudioWorkspace }))
);
const StoryVerseWorkspace = lazyWithRetry(() =>
  import('../components/storyverse/StoryVerseWorkspace').then((m) => ({ default: m.StoryVerseWorkspace }))
);
const AccountantWorkspace = lazyWithRetry(() =>
  import('../components/accountant/AccountantWorkspace')
);
const AiVideoGeneratorPanel = lazyWithRetry(() =>
  import('../components/AiVideoGeneratorPanel').then((m) => ({ default: m.AiVideoGeneratorPanel }))
);

function StudioChunkFallback({ label }: { label: string }) {
  return (
    <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center gap-3 p-8 text-slate-600 dark:text-[#A4ADC2]">
      <Loader2 className="w-6 h-6 animate-spin text-[#8055F7] dark:text-[#16C7DF]" />
      <p className="text-sm font-medium">Opening {label}...</p>
    </div>
  );
}

interface ToolWorkspacePageProps {
  toolId: string;
  isActive?: boolean;
  initialConversationId?: string;
  conversationRequest?: { convId: string; nonce: number } | null;
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

type VerifiedMediaPayload = {
  images?: Array<{ title: string; imageUrl: string; sourceUrl: string; sourceName: string }>;
  videos?: Array<{
    videoId: string;
    title: string;
    channelName: string;
    durationText: string;
    viewCountText: string;
    thumbnailUrl: string;
    canonicalUrl: string;
  }>;
};

interface PendingBgJobRecord {
  jobId: string;
  toolId: string;
  convId: string;
  prompt: string;
  nextCount: number;
  createdAt: number;
}

const PENDING_BG_JOBS_STORAGE_KEY = 'm2m_pending_ai_jobs_v1';
const BG_JOB_MAX_AGE_MS = 2 * 60 * 60 * 1000;

function readPendingBgJobs(): PendingBgJobRecord[] {
  try {
    const raw = window.localStorage.getItem(PENDING_BG_JOBS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingBgJobRecord[];
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - BG_JOB_MAX_AGE_MS;
    return parsed.filter((j) => j && typeof j.jobId === 'string' && j.createdAt >= cutoff);
  } catch {
    return [];
  }
}

function savePendingBgJob(record: PendingBgJobRecord) {
  try {
    const list = readPendingBgJobs().filter((j) => j.jobId !== record.jobId);
    list.unshift(record);
    window.localStorage.setItem(PENDING_BG_JOBS_STORAGE_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // Ignore storage errors
  }
}

function removePendingBgJob(jobId: string) {
  try {
    const next = readPendingBgJobs().filter((j) => j.jobId !== jobId);
    window.localStorage.setItem(PENDING_BG_JOBS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function formatCompletedAiMarkdown(
  rawText: string,
  verifiedMedia: VerifiedMediaPayload | null,
  verifiedSources: Array<{ title: string; uri: string }>
): string {
  let output = rawText.trim();
  if (
    verifiedMedia &&
    ((verifiedMedia.images && verifiedMedia.images.length > 0) ||
      (verifiedMedia.videos && verifiedMedia.videos.length > 0))
  ) {
    const mediaBlock = `\n\n\`\`\`m2m-media\n${JSON.stringify({
      images: (verifiedMedia.images || []).slice(0, 6),
      videos: (verifiedMedia.videos || []).slice(0, 6),
    })}\n\`\`\``;
    if (output.length + mediaBlock.length < 30500) {
      output = `${output}${mediaBlock}`;
    }
  }
  if (verifiedSources.length > 0) {
    const citationsBlock = verifiedSources
      .map((src) => `- [${src.title.replace(/[\[\]]/g, '')}](${src.uri})`)
      .join('\n');
    output = `${output}\n\n### Verified Sources\n${citationsBlock}`;
  }
  return output;
}

function fireBackgroundCompleteNotification(toolName: string, promptPreview: string) {
  try {
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden' &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      new Notification(`${toolName} response ready`, {
        body: promptPreview || 'Tap to view your completed M2M AI output.',
        icon: '/pwa-192x192.png',
      });
    }
  } catch {
    // Ignore notification API errors on restricted mobile browsers
  }
}

export function ToolWorkspacePage({
  toolId,
  isActive = true,
  initialConversationId,
  conversationRequest,
  onNavigate,
  onOpenAuth,
}: ToolWorkspacePageProps) {
  const {
    firebaseUser,
    userProfile,
    authReady,
    isAdmin,
    isVerified,
    resendVerificationEmail,
    getIdToken,
  } = useAuth();
  const {
    activeVideoUrl: activeYouTubeUrl,
    playVideo: playYouTubeVideo,
    setPassiveVideoUrl: setPassiveYouTubeUrl,
    reportToolStatus,
  } = useBackgroundPlayer();

  const tool: AiToolDefinition = useMemo(
    () => AI_TOOLS.find((t) => t.id === toolId) || AI_TOOLS[0],
    [toolId]
  );

  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>(() => {
    const initialTool = AI_TOOLS.find((t) => t.id === toolId) || AI_TOOLS[0];
    const defaults: Record<string, string> = {};
    for (const opt of initialTool.options) {
      defaults[opt.key] = opt.choices[0];
    }
    return defaults;
  });
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(
    initialConversationId || null
  );
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [prompt, setPrompt] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [researchMode, setResearchMode] = useState<'standard' | 'deep_research' | 'think_harder'>('standard');
  const [autoRetryState, setAutoRetryState] = useState<{
    secondsLeft: number;
    promptText: string;
    optionsOverride?: Record<string, string>;
  } | null>(null);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [plugins, setPlugins] = useState<PluginId[]>(() =>
    toolId === 'chat' || toolId === 'study' || toolId === 'business'
      ? ['web_search', 'diagrams_charts']
      : []
  );
  const [studyLayout, setStudyLayout] = useState<'split' | 'notes' | 'visuals'>('split');
  const [videoLayout, setVideoLayout] = useState<'split' | 'analysis' | 'player' | 'ai_gen'>('split');
  const [mobileOptionsOpen, setMobileOptionsOpen] = useState(false);
  const [ttsVoice, setTtsVoice] = useState<'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir'>('Kore');

  // Inline word & sentence editing states
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [localEditedOutputs, setLocalEditedOutputs] = useState<Record<string, string>>({});
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const browserSpeechRef = useRef<ActiveUltronPlayback | null>(null);

  // Dedicated state for Image & Video honest integration status
  const [mediaIntegrationNotice, setMediaIntegrationNotice] = useState<{
    targetModel: string;
    message: string;
    refinedPrompt?: string;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastAssistantCardRef = useRef<HTMLDivElement | null>(null);
  const lastScrolledMsgIdRef = useRef<string | null>(null);
  const inFlightRequestRef = useRef(false);
  const activeJobIdRef = useRef<string | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  // Handle explicit saved-conversation selection from User Dashboard without wiping tool state
  useEffect(() => {
    if (!conversationRequest?.convId) return;
    setActiveConvId(conversationRequest.convId);
    setError(null);
    setStreamingText('');
  }, [conversationRequest?.nonce, conversationRequest?.convId]);

  // Keep device awake while an AI request is actively streaming so mobile OS does not freeze generation
  useEffect(() => {
    if (!isGenerating) {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      return;
    }
    const navWithWakeLock = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (navWithWakeLock.wakeLock && typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void navWithWakeLock.wakeLock
        .request('screen')
        .then((sentinel) => {
          wakeLockRef.current = sentinel;
        })
        .catch(() => {});
    }
    return () => {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [isGenerating]);

  // Report live background generation & audio state to sidebar navigation
  useEffect(() => {
    reportToolStatus(tool.id, {
      isGenerating,
      hasAudio: Boolean(speakingMsgId),
    });
  }, [tool.id, isGenerating, speakingMsgId, reportToolStatus]);

  // Clean up TTS audio on unmount only
  useEffect(() => {
    return () => {
      if (ttsAudioRef.current) {
        ttsAudioRef.current.pause();
        ttsAudioRef.current = null;
      }
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      reportToolStatus(tool.id, { isGenerating: false, hasAudio: false });
    };
  }, [tool.id, reportToolStatus]);

  const workspaceUid = firebaseUser?.uid || '';

  // Subscribe to conversations for this user & tool (pause listener when background tab is idle)
  useEffect(() => {
    if (!workspaceUid || !isVerified) {
      setConversations([]);
      return;
    }
    if (!isActive && !isGenerating) {
      return;
    }
    const unsub = subscribeToUserConversations(
      workspaceUid,
      tool.id,
      (items) => {
        setConversations(items);
      }
    );
    return () => unsub();
  }, [workspaceUid, isVerified, tool.id, isActive, isGenerating]);

  // Subscribe to messages for active conversation (pause listener when background tab is idle)
  useEffect(() => {
    if (!workspaceUid || !isVerified || !activeConvId) {
      setMessages([]);
      return;
    }
    if (!isActive && !isGenerating) {
      return;
    }
    const unsub = subscribeToConversationMessages(
      activeConvId,
      workspaceUid,
      (msgs) => {
        setMessages(msgs);
      }
    );
    return () => unsub();
  }, [workspaceUid, isVerified, activeConvId, isActive, isGenerating]);

  useEffect(() => {
    if (!isActive) return;
    const lastMsg = messages[messages.length - 1];
    const isNarrowViewport = typeof window !== 'undefined' && window.innerWidth < 1024;
    if (
      isNarrowViewport &&
      !isGenerating &&
      !streamingText &&
      lastMsg?.role === 'assistant' &&
      lastMsg.id !== lastScrolledMsgIdRef.current &&
      lastAssistantCardRef.current
    ) {
      lastScrolledMsgIdRef.current = lastMsg.id;
      lastAssistantCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (streamingText && !isNarrowViewport) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      return;
    }
    if (lastMsg?.role === 'user' || (!isNarrowViewport && !streamingText)) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, streamingText, isActive, isGenerating]);

  // Auto-load the latest YouTube link from a loaded conversation when opening a saved video thread
  useEffect(() => {
    if (tool.id !== 'video' || activeYouTubeUrl || messages.length === 0) return;
    for (let i = messages.length - 1; i >= 0; i--) {
      const found = findFirstYouTubeUrlInText(messages[i].content);
      if (found) {
        setPassiveYouTubeUrl(found);
        break;
      }
    }
  }, [tool.id, messages, activeYouTubeUrl, setPassiveYouTubeUrl]);

  const effectiveRequestsToday = useMemo(() => {
    if (!userProfile) return 0;
    return userProfile.lastRequestDate === getTodayUtcDate()
      ? userProfile.requestsToday
      : 0;
  }, [userProfile]);

  const isQuotaExhausted = Boolean(
    userProfile && effectiveRequestsToday >= userProfile.dailyLimit
  );

  const latestAssistantMessage = useMemo(
    () => [...messages].reverse().find((m) => m.role === 'assistant') || null,
    [messages]
  );

  const latestStudyMarkdown = useMemo(() => {
    if (tool.id !== 'study') return '';
    if (streamingText && streamingText.includes('```')) {
      return streamingText;
    }
    if (!latestAssistantMessage) return streamingText || '';
    return localEditedOutputs[latestAssistantMessage.id] ?? latestAssistantMessage.content;
  }, [tool.id, streamingText, latestAssistantMessage, localEditedOutputs]);

  const latestVideoMarkdown = useMemo(() => {
    if (tool.id !== 'video') return '';
    if (streamingText) return streamingText;
    if (!latestAssistantMessage) return '';
    return localEditedOutputs[latestAssistantMessage.id] ?? latestAssistantMessage.content;
  }, [tool.id, streamingText, latestAssistantMessage, localEditedOutputs]);

  const allVideoChatText = useMemo(() => {
    if (tool.id !== 'video') return '';
    return messages.map((m) => localEditedOutputs[m.id] ?? m.content).join('\n') + '\n' + streamingText;
  }, [tool.id, messages, localEditedOutputs, streamingText]);

  const activeStudyLanguage = useMemo(() => {
    const custom = selectedOptions.customLanguage?.trim();
    if (custom) return custom;
    if (tool.id === 'study' || tool.id === 'video') {
      return selectedOptions.language || 'English';
    }
    if (tool.id === 'translation') {
      return selectedOptions.customTargetLanguage?.trim() || selectedOptions.targetLanguage || 'English';
    }
    return 'English';
  }, [tool.id, selectedOptions]);

  const hasSplitStudio =
    (tool.id === 'study' && studyLayout !== 'notes') ||
    (tool.id === 'video' && (videoLayout === 'split' || videoLayout === 'player'));
  const hideMainChatPane =
    (tool.id === 'study' && studyLayout === 'visuals') ||
    (tool.id === 'video' && (videoLayout === 'player' || videoLayout === 'ai_gen'));
  const isSplitChatPane =
    (tool.id === 'study' && studyLayout === 'split') ||
    (tool.id === 'video' && videoLayout === 'split');

  const handleCopyMessage = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedMsgId(id);
    setTimeout(() => setCopiedMsgId(null), 1800);
  };

  const handleNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setStreamingText('');
    setError(null);
    setMediaIntegrationNotice(null);
  };

  const handleClearChat = async () => {
    if (!firebaseUser || !activeConvId) {
      handleNewChat();
      return;
    }
    setError(null);
    try {
      await clearConversationMessages(activeConvId, firebaseUser.uid);
      handleNewChat();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to clear chat.');
    }
  };

  const stopActiveMessageSpeech = () => {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }
    if (browserSpeechRef.current) {
      browserSpeechRef.current.stop();
      browserSpeechRef.current = null;
    }
    setSpeakingMsgId(null);
  };

  const handleSpeakMessage = async (msgId: string, rawText: string) => {
    if (speakingMsgId === msgId && (ttsAudioRef.current || browserSpeechRef.current)) {
      stopActiveMessageSpeech();
      return;
    }

    stopActiveMessageSpeech();

    const plainText = cleanTextForSpeech(rawText, 1800);

    if (!plainText) return;

    const fallbackLangCode = resolveBcp47SpeechCode(activeStudyLanguage);

    const startDeviceSpeechFallback = () => {
      const playback = speakWithBrowserFallback({
        text: plainText.slice(0, 900),
        timbre: 'clean_butler',
        preferredLangCode: fallbackLangCode,
        onStart: () => setSpeakingMsgId(msgId),
        onEnd: () => {
          browserSpeechRef.current = null;
          setSpeakingMsgId((prev) => (prev === msgId ? null : prev));
        },
      });
      if (playback) {
        browserSpeechRef.current = playback;
        setSpeakingMsgId(msgId);
      } else {
        setError('Device speech playback is unavailable in this browser.');
      }
    };

    if (!firebaseUser || !isVerified) {
      startDeviceSpeechFallback();
      return;
    }

    setError(null);
    setLoadingAudioId(msgId);
    try {
      const token = await getIdToken();
      const ttsStyle =
        tool.id === 'study' || tool.id === 'video'
          ? `Clear, encouraging narration in ${activeStudyLanguage}`.slice(0, 120)
          : tool.id === 'translation'
            ? `Natural native pronunciation in ${activeStudyLanguage}`.slice(0, 120)
            : undefined;
      const resp = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          text: plainText,
          voiceName: ttsVoice,
          ...(ttsStyle ? { style: ttsStyle } : {}),
        }),
      });
      if (!resp.ok) {
        startDeviceSpeechFallback();
        return;
      }
      const data = (await resp.json()) as {
        error?: string;
        audioBase64?: string;
        mimeType?: string;
      };
      if (!data.audioBase64) {
        startDeviceSpeechFallback();
        return;
      }

      const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
      ttsAudioRef.current = audio;
      setSpeakingMsgId(msgId);
      audio.onended = () => {
        setSpeakingMsgId(null);
        ttsAudioRef.current = null;
      };
      audio.onerror = () => {
        setSpeakingMsgId(null);
        ttsAudioRef.current = null;
      };
      await audio.play();
    } catch {
      startDeviceSpeechFallback();
    } finally {
      setLoadingAudioId(null);
    }
  };

  const executeTextPrompt = async (
    inputPrompt: string,
    editContext?: {
      overrideHistory: ChatMessageRecord[];
      baseCount: number;
    },
    optionsOverride?: Record<string, string>,
    isAutoRetry = false
  ) => {
    if (!firebaseUser || !userProfile || !isVerified) {
      onOpenAuth(tool.id === 'video' ? 'signup' : 'login');
      return;
    }
    const trimmed = inputPrompt.trim();
    if (!trimmed) return;

    if (isQuotaExhausted) {
      setError(
        `You have reached your daily limit of ${userProfile.dailyLimit} requests on the ${userProfile.plan} plan. Visit Plans & Billing to increase your quota.`
      );
      return;
    }

    if (inFlightRequestRef.current) {
      return;
    }
    inFlightRequestRef.current = true;
    setAutoRetryState(null);
    setError(null);
    setIsGenerating(true);
    setStreamingText('');

    try {
      const token = await getIdToken();
      let convId = activeConvId;
      const activeConv = conversations.find((c) => c.id === convId);
      let currentCount = Math.max(
        editContext?.baseCount ?? messages.length,
        activeConv?.messageCount ?? 0
      );

      if (!convId) {
        convId = await createConversation({
          userId: firebaseUser.uid,
          toolId: tool.id,
          title: trimmed.slice(0, 72),
        });
        setActiveConvId(convId);
        currentCount = 0;
      }

      const sourceMessages = editContext ? editContext.overrideHistory : messages;
      const lastMsg = sourceMessages[sourceMessages.length - 1];
      const isRetryingLastUserPrompt =
        !editContext &&
        Boolean(lastMsg && lastMsg.role === 'user' && lastMsg.content === trimmed);

      const historySource = isRetryingLastUserPrompt
        ? sourceMessages.slice(0, -1)
        : sourceMessages;
      const historyPayload = historySource.slice(-10).map((m) => ({
        role: m.role,
        content: m.content.slice(0, 12000),
      }));

      const attachmentsForRequest = attachments;
      const attachmentLabels =
        attachmentsForRequest.length > 0
          ? `\n\n[Attached: ${attachmentsForRequest.map((a) => a.name).join(', ')}]`
          : '';

      // Save user message in Firestore unless retrying the already-saved prompt
      if (!isRetryingLastUserPrompt) {
        currentCount += 1;
        await appendMessageToConversation({
          conversationId: convId,
          userId: firebaseUser.uid,
          role: 'user',
          content: `${trimmed}${attachmentLabels}`.slice(0, 32000),
          model: 'user-input',
          nextMessageCount: currentCount,
          updatedTitle: currentCount === 1 ? trimmed.slice(0, 72) : undefined,
        });
      }

      setPrompt('');
      setAttachments([]);

      const promptYouTubeUrl =
        tool.id === 'video' ? findFirstYouTubeUrlInText(trimmed) : null;
      const resolvedVideoUrl =
        optionsOverride?.youtubeUrl || promptYouTubeUrl || activeYouTubeUrl || '';
      if (tool.id === 'video' && promptYouTubeUrl && promptYouTubeUrl !== activeYouTubeUrl) {
        playYouTubeVideo(promptYouTubeUrl, 0);
      }

      const effectiveOptions = {
        ...selectedOptions,
        ...(optionsOverride || {}),
        ...(tool.id === 'translation' && selectedOptions.customTargetLanguage?.trim()
          ? { targetLanguage: selectedOptions.customTargetLanguage.trim() }
          : {}),
        ...(tool.id === 'video' && resolvedVideoUrl ? { youtubeUrl: resolvedVideoUrl } : {}),
      };

      const canUseThinkHarder =
        !userProfile ||
        userProfile.role === 'admin' ||
        userProfile.plan === 'pro' ||
        userProfile.plan === 'enterprise';
      const effectiveResearchMode =
        !canUseThinkHarder && researchMode === 'think_harder' ? 'standard' : researchMode;

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'default'
      ) {
        void Notification.requestPermission().catch(() => {});
      }

      const requestObject = {
        toolId: tool.id,
        prompt: trimmed,
        history: historyPayload,
        options: effectiveOptions,
        researchMode: effectiveResearchMode,
        plugins,
        attachments: attachmentsForRequest.map((att) => ({
          name: att.name,
          kind: att.kind,
          mimeType: att.mimeType,
          dataBase64: att.dataBase64,
          textContent: att.textContent,
        })),
      };
      const requestBodyPayload = JSON.stringify(requestObject);

      let accumulated = '';
      let modelUsed = 'gemini-4-hydrogen';
      let verifiedSources: Array<{ title: string; uri: string }> = [];
      let verifiedMedia: VerifiedMediaPayload | null = null;

      let receivedBackendError = false;
      const processSseEventChunk = (rawEvt: string) => {
        const line = rawEvt.trim();
        if (!line.startsWith('data:')) return;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) return;
        const parsed = JSON.parse(jsonStr) as {
          type: 'snapshot' | 'chunk' | 'done' | 'error';
          text?: string;
          model?: string;
          error?: string;
          statusCode?: number;
          sources?: Array<{ title: string; uri: string }>;
          media?: VerifiedMediaPayload | null;
        };
        if (parsed.type === 'snapshot' && parsed.text) {
          accumulated = parsed.text;
          setStreamingText(accumulated);
        } else if (parsed.type === 'chunk' && parsed.text) {
          accumulated += parsed.text;
          setStreamingText(accumulated);
        } else if (parsed.type === 'done') {
          if (parsed.model) modelUsed = parsed.model;
          if (parsed.text) accumulated = parsed.text;
          if (Array.isArray(parsed.sources)) verifiedSources = parsed.sources;
          if (parsed.media) verifiedMedia = parsed.media;
        } else if (parsed.type === 'error') {
          receivedBackendError = true;
          throw new Error(parsed.error || 'AI generation failed.');
        }
      };

      const consumeSseStream = async (resp: Response) => {
        if (!resp.body) {
          throw new Error('Streaming response body was unavailable.');
        }
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split('\n\n');
          buffer = events.pop() || '';
          for (const evt of events) {
            processSseEventChunk(evt);
          }
        }

        buffer += decoder.decode();
        if (buffer.trim()) {
          for (const evt of buffer.split('\n\n')) {
            if (evt.trim()) {
              processSseEventChunk(evt);
            }
          }
        }
      };

      const isTransientTransportFailure = (message: string) => {
        const lower = message.toLowerCase();
        return (
          lower.includes('no output received') ||
          lower.includes('streaming response body') ||
          lower.includes('network') ||
          lower.includes('failed to fetch') ||
          lower.includes('aborted') ||
          lower.includes('load failed')
        );
      };

      let launchedJobId: string | null = null;
      let streamFailedError: Error | null = null;

      try {
        // Primary path: launch detached server-side job so switching apps/minimizing phone never kills AI generation
        const jobResp = await fetch('/api/ai/jobs', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ...requestObject,
            convId,
          }),
        });

        if (jobResp.status === 202 || jobResp.ok) {
          const jobInit = (await jobResp.json()) as { jobId: string };
          launchedJobId = jobInit.jobId;
          activeJobIdRef.current = launchedJobId;
          savePendingBgJob({
            jobId: launchedJobId,
            toolId: tool.id,
            convId,
            prompt: trimmed,
            nextCount: currentCount + 1,
            createdAt: Date.now(),
          });

          const sseResp = await fetch(`/api/ai/jobs/${encodeURIComponent(launchedJobId)}/stream`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!sseResp.ok) {
            throw new Error(`Background stream connection interrupted (${sseResp.status}).`);
          }
          await consumeSseStream(sseResp);
        } else if (jobResp.status >= 400 && jobResp.status < 500 && jobResp.status !== 404) {
          receivedBackendError = true;
          const errBody = (await jobResp.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || `Request failed with status ${jobResp.status}`);
        } else {
          const response = await fetch('/api/ai/stream', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: requestBodyPayload,
          });
          if (!response.ok) {
            receivedBackendError = true;
            const errBody = (await response.json().catch(() => ({}))) as { error?: string };
            throw new Error(errBody.error || `Request failed with status ${response.status}`);
          }
          await consumeSseStream(response);
        }

        if (!accumulated.trim()) {
          throw new Error('No output received from the AI engine.');
        }
      } catch (streamErr) {
        streamFailedError =
          streamErr instanceof Error ? streamErr : new Error('Streaming request failed.');
      }

      // If browser dropped the SSE connection (e.g. OS froze Chrome while in WhatsApp), recover the server job directly
      if (streamFailedError && launchedJobId && !receivedBackendError) {
        try {
          for (let attempt = 0; attempt < 90; attempt++) {
            const freshToken = await getIdToken().catch(() => token);
            const statusResp = await fetch(
              `/api/ai/jobs/${encodeURIComponent(launchedJobId)}`,
              { headers: { Authorization: `Bearer ${freshToken}` } }
            );
            if (!statusResp.ok) break;
            const jobSnap = (await statusResp.json()) as {
              status: 'running' | 'completed' | 'failed';
              text: string;
              model: string;
              sources: Array<{ title: string; uri: string }>;
              media: VerifiedMediaPayload | null;
              error?: string;
            };
            if (jobSnap.text) {
              accumulated = jobSnap.text;
              setStreamingText(accumulated);
            }
            if (jobSnap.status === 'completed') {
              modelUsed = jobSnap.model || modelUsed;
              accumulated = jobSnap.text || accumulated;
              verifiedSources = Array.isArray(jobSnap.sources) ? jobSnap.sources : [];
              verifiedMedia = jobSnap.media || null;
              streamFailedError = null;
              break;
            }
            if (jobSnap.status === 'failed') {
              receivedBackendError = true;
              streamFailedError = new Error(jobSnap.error || 'Background AI task failed.');
              break;
            }
            await new Promise((r) => setTimeout(r, 1200));
          }
        } catch {
          // Leave pending job record in localStorage for visibilitychange auto-recovery
        }
      }

      // Only fall back to /api/ai/generate if no detached job existed and streaming broke on transport
      if (
        streamFailedError &&
        !launchedJobId &&
        !receivedBackendError &&
        !accumulated.trim() &&
        isTransientTransportFailure(streamFailedError.message)
      ) {
        await new Promise((resolve) => setTimeout(resolve, 900));
        const fallbackResp = await fetch('/api/ai/generate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: requestBodyPayload,
        });
        const fallbackData = (await fallbackResp.json().catch(() => ({}))) as {
          error?: string;
          text?: string;
          model?: string;
          sources?: Array<{ title: string; uri: string }>;
          media?: VerifiedMediaPayload | null;
        };
        if (!fallbackResp.ok || !fallbackData.text?.trim()) {
          throw new Error(fallbackData.error || streamFailedError.message);
        }
        accumulated = fallbackData.text;
        if (fallbackData.model) modelUsed = fallbackData.model;
        if (Array.isArray(fallbackData.sources)) verifiedSources = fallbackData.sources;
        if (fallbackData.media) verifiedMedia = fallbackData.media;
        streamFailedError = null;
      }

      if (streamFailedError) {
        if (launchedJobId && receivedBackendError) {
          removePendingBgJob(launchedJobId);
        }
        throw streamFailedError;
      }

      if (!accumulated.trim()) {
        throw new Error('No output received from the AI engine.');
      }

      if (launchedJobId) {
        removePendingBgJob(launchedJobId);
      }
      activeJobIdRef.current = null;

      accumulated = formatCompletedAiMarkdown(accumulated, verifiedMedia, verifiedSources);

      // Persist assistant response + increment quota + write usage log
      await appendMessageToConversation({
        conversationId: convId,
        userId: firebaseUser.uid,
        role: 'assistant',
        content: accumulated,
        model: modelUsed,
        nextMessageCount: currentCount + 1,
      });

      await recordUserUsageIncrement(userProfile);
      await createUsageLog({
        userId: firebaseUser.uid,
        toolId: tool.id,
        model: modelUsed,
        status: 'success',
        promptChars: trimmed.length,
        responseChars: accumulated.length,
      });

      fireBackgroundCompleteNotification(tool.name, trimmed.slice(0, 90));
      setStreamingText('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete request.';
      setError(msg);
      const waitSecs = !isAutoRetry && !isQuotaExhausted ? extractRateLimitWaitSeconds(msg) : null;
      if (waitSecs !== null) {
        setAutoRetryState({
          secondsLeft: waitSecs,
          promptText: trimmed,
          optionsOverride,
        });
      }
      if (firebaseUser) {
        await createUsageLog({
          userId: firebaseUser.uid,
          toolId: tool.id,
          model: 'gemini-4-hydrogen',
          status: msg.toLowerCase().includes('rate limit') ? 'rate_limited' : 'error',
          promptChars: trimmed.length,
          responseChars: 0,
        }).catch(() => {});
      }
    } finally {
      inFlightRequestRef.current = false;
      activeJobIdRef.current = null;
      setIsGenerating(false);
    }
  };

  // Recover any background AI jobs that finished or continued while the user switched apps or reloaded
  useEffect(() => {
    if (!workspaceUid || !isVerified || !userProfile) return;
    let cancelled = false;

    const recoverPendingJobs = async () => {
      if (inFlightRequestRef.current || cancelled) return;
      const pending = readPendingBgJobs().filter(
        (j) => j.toolId === tool.id && j.jobId !== activeJobIdRef.current
      );
      if (pending.length === 0) return;

      for (const item of pending) {
        if (cancelled || inFlightRequestRef.current) break;
        try {
          const token = await getIdToken();
          const resp = await fetch(`/api/ai/jobs/${encodeURIComponent(item.jobId)}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (resp.status === 404) {
            removePendingBgJob(item.jobId);
            continue;
          }
          if (!resp.ok) continue;
          const job = (await resp.json()) as {
            status: 'running' | 'completed' | 'failed';
            text: string;
            model: string;
            sources: Array<{ title: string; uri: string }>;
            media: VerifiedMediaPayload | null;
            error?: string;
          };

          if (job.status === 'completed' && job.text?.trim()) {
            const finalMd = formatCompletedAiMarkdown(
              job.text,
              job.media || null,
              Array.isArray(job.sources) ? job.sources : []
            );
            setActiveConvId(item.convId);
            await appendMessageToConversation({
              conversationId: item.convId,
              userId: workspaceUid,
              role: 'assistant',
              content: finalMd,
              model: job.model || 'gemini-4-hydrogen',
              nextMessageCount: item.nextCount + 1,
            });
            await recordUserUsageIncrement(userProfile);
            await createUsageLog({
              userId: workspaceUid,
              toolId: tool.id,
              model: job.model || 'gemini-4-hydrogen',
              status: 'success',
              promptChars: item.prompt.length,
              responseChars: finalMd.length,
            });
            removePendingBgJob(item.jobId);
            setStreamingText('');
            setIsGenerating(false);
          } else if (job.status === 'failed') {
            removePendingBgJob(item.jobId);
            setError(job.error || 'Background AI task failed.');
            setIsGenerating(false);
          } else if (job.status === 'running') {
            inFlightRequestRef.current = true;
            activeJobIdRef.current = item.jobId;
            setActiveConvId(item.convId);
            setIsGenerating(true);
            if (job.text) setStreamingText(job.text);
            try {
              const streamResp = await fetch(
                `/api/ai/jobs/${encodeURIComponent(item.jobId)}/stream`,
                { headers: { Authorization: `Bearer ${token}` } }
              );
              let recoveredText = job.text || '';
              let recoveredModel = job.model || 'gemini-4-hydrogen';
              let recoveredSources = Array.isArray(job.sources) ? job.sources : [];
              let recoveredMedia = job.media || null;
              let recoveredDone = false;

              if (streamResp.ok && streamResp.body) {
                const reader = streamResp.body.getReader();
                const decoder = new TextDecoder();
                let buf = '';
                while (true) {
                  const { done, value } = await reader.read();
                  if (done) break;
                  buf += decoder.decode(value, { stream: true });
                  const evts = buf.split('\n\n');
                  buf = evts.pop() || '';
                  for (const raw of evts) {
                    const line = raw.trim();
                    if (!line.startsWith('data:')) continue;
                    const evt = JSON.parse(line.slice(5).trim()) as {
                      type: 'snapshot' | 'chunk' | 'done' | 'error';
                      text?: string;
                      model?: string;
                      sources?: Array<{ title: string; uri: string }>;
                      media?: VerifiedMediaPayload | null;
                      error?: string;
                    };
                    if (evt.type === 'snapshot' && evt.text) {
                      recoveredText = evt.text;
                      setStreamingText(recoveredText);
                    } else if (evt.type === 'chunk' && evt.text) {
                      recoveredText += evt.text;
                      setStreamingText(recoveredText);
                    } else if (evt.type === 'done') {
                      if (evt.text) recoveredText = evt.text;
                      if (evt.model) recoveredModel = evt.model;
                      if (Array.isArray(evt.sources)) recoveredSources = evt.sources;
                      if (evt.media) recoveredMedia = evt.media;
                      recoveredDone = true;
                    } else if (evt.type === 'error') {
                      throw new Error(evt.error || 'Background AI task failed.');
                    }
                  }
                }
              }

              if (recoveredDone && recoveredText.trim()) {
                const finalMd = formatCompletedAiMarkdown(
                  recoveredText,
                  recoveredMedia,
                  recoveredSources
                );
                await appendMessageToConversation({
                  conversationId: item.convId,
                  userId: workspaceUid,
                  role: 'assistant',
                  content: finalMd,
                  model: recoveredModel,
                  nextMessageCount: item.nextCount + 1,
                });
                await recordUserUsageIncrement(userProfile);
                await createUsageLog({
                  userId: workspaceUid,
                  toolId: tool.id,
                  model: recoveredModel,
                  status: 'success',
                  promptChars: item.prompt.length,
                  responseChars: finalMd.length,
                });
                removePendingBgJob(item.jobId);
                fireBackgroundCompleteNotification(tool.name, item.prompt.slice(0, 90));
                setStreamingText('');
                setIsGenerating(false);
              }
            } catch (recErr) {
              removePendingBgJob(item.jobId);
              setError(recErr instanceof Error ? recErr.message : 'Background AI task failed.');
              setIsGenerating(false);
            } finally {
              inFlightRequestRef.current = false;
              activeJobIdRef.current = null;
            }
          }
        } catch {
          // Retry on next visibility/focus event
        }
      }
    };

    void recoverPendingJobs();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void recoverPendingJobs();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [workspaceUid, isVerified, userProfile, tool.id, getIdToken]);

  useEffect(() => {
    if (!autoRetryState || isGenerating) return;
    if (autoRetryState.secondsLeft <= 0) {
      const pending = autoRetryState;
      setAutoRetryState(null);
      void executeTextPrompt(pending.promptText, undefined, pending.optionsOverride, true);
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoRetryState((prev) =>
        prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : null
      );
    }, 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRetryState, isGenerating]);

  const executeMediaIntegration = async (refineWithTextAi: boolean) => {
    if (!firebaseUser || !userProfile || !isVerified) {
      onOpenAuth('login');
      return;
    }
    const trimmed = prompt.trim();
    if (!trimmed) {
      setError('Please enter a prompt or scene concept first.');
      return;
    }
    if (refineWithTextAi && isQuotaExhausted) {
      setError('Daily usage limit reached on your current plan.');
      return;
    }

    if (inFlightRequestRef.current) {
      return;
    }
    inFlightRequestRef.current = true;
    setError(null);
    setIsGenerating(true);
    try {
      const token = await getIdToken();
      const endpoint = tool.id === 'image' ? '/api/ai/image' : '/api/ai/video';
      const payload =
        tool.id === 'image'
          ? {
              prompt: trimmed,
              aspectRatio: selectedOptions.aspectRatio,
              style: selectedOptions.style,
              refinePromptOnly: refineWithTextAi,
            }
          : {
              prompt: trimmed,
              duration: selectedOptions.duration,
              aspectRatio: selectedOptions.aspectRatio,
              generateStoryboardOnly: refineWithTextAi,
            };

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = (await resp.json()) as {
        error?: string;
        targetModel?: string;
        message?: string;
        refinedPrompt?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Media integration request failed.');
      }

      setMediaIntegrationNotice({
        targetModel: data.targetModel || '',
        message: data.message || '',
        refinedPrompt: data.refinedPrompt,
      });

      if (refineWithTextAi) {
        await recordUserUsageIncrement(userProfile);
        await createUsageLog({
          userId: firebaseUser.uid,
          toolId: tool.id,
          model: 'gemini-4-hydrogen',
          status: 'pending_integration',
          promptChars: trimmed.length,
          responseChars: data.refinedPrompt?.length || 0,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process request.');
    } finally {
      inFlightRequestRef.current = false;
      setIsGenerating(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (tool.engineStatus === 'integration_pending') {
      void executeMediaIntegration(false);
    } else {
      void executeTextPrompt(prompt);
    }
  };

  const handleRegenerate = () => {
    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUserMessage && !isGenerating) {
      void executeTextPrompt(lastUserMessage.content);
    }
  };

  const handleSaveEditedUserMessage = async (msgIndex: number) => {
    const edited = editingDraft.trim();
    if (!edited || !activeConvId || isGenerating) return;

    const toDelete = messages.slice(msgIndex).map((m) => m.id);
    const priorMessages = messages.slice(0, msgIndex);
    const existingConv = conversations.find((c) => c.id === activeConvId);
    const safeBaseCount = Math.max(existingConv?.messageCount ?? messages.length, priorMessages.length);

    setEditingMsgId(null);
    setEditingDraft('');

    try {
      await deleteMessagesByIds(activeConvId, toDelete);
      await executeTextPrompt(edited, {
        overrideHistory: priorMessages,
        baseCount: safeBaseCount,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save edited message.');
    }
  };

  // Unauthenticated or Unverified Gate (YouTube Player, PDF Studio offline tools & M2Mtube stay accessible; Music Studio requires sign-in + paid plan)
  if (
    (!firebaseUser || !isVerified) &&
    tool.id !== 'video' &&
    tool.id !== 'pdf' &&
    tool.id !== 'm2mtube' &&
    tool.id !== 'studio' &&
    tool.id !== 'fashion' &&
    tool.id !== 'architecture' &&
    tool.id !== 'storyverse' &&
    tool.id !== 'accountant'
  ) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16">
        <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
              <ToolIcon toolId={tool.id} className="w-5 h-5" />
            </span>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                {tool.name}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tool.categoryLabel} · {tool.engineLabel}
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {tool.description}
          </p>

          {firebaseUser && !isVerified ? (
            <div className="mt-6 p-4 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 space-y-3">
              <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
                Verify your email address ({firebaseUser.email}) to activate AI tools and private cloud history.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    await resendVerificationEmail();
                    setVerificationSent(true);
                  }}
                  className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
                >
                  {verificationSent ? 'Verification Email Sent' : 'Resend Verification Email'}
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="px-4 py-2 rounded-lg border border-amber-300 dark:border-amber-800 text-xs font-semibold text-amber-900 dark:text-amber-200"
                >
                  I Have Verified
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-6 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
              >
                Create Free Account
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Paid Subscription Gate for AI Music & Beats Assistant (public access requires active paid plan; admins always allowed)
  if (tool.id === 'music') {
    const waitingProfile = !authReady || (Boolean(firebaseUser) && isVerified && !userProfile);
    if (waitingProfile) {
      return <StudioChunkFallback label={tool.name} />;
    }
    const hasPaidMusicPlan = Boolean(
      isAdmin ||
        (userProfile &&
          (userProfile.role === 'admin' ||
            userProfile.plan === 'basic' ||
            userProfile.plan === 'pro' ||
            userProfile.plan === 'enterprise'))
    );
    if (!hasPaidMusicPlan) {
      return (
        <div className="max-w-2xl mx-auto px-4 py-14">
          <div className="p-6 sm:p-8 rounded-2xl border border-violet-300/60 dark:border-violet-800/70 bg-white dark:bg-slate-900 shadow-lg space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </span>
                <div>
                  <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-violet-600 text-white mb-1">
                    Paid Subscription Exclusive
                  </span>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                    {tool.name}
                  </h1>
                </div>
              </div>
              <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                Current: {userProfile?.plan === 'free' ? 'Free Starter' : userProfile?.plan || 'Free'}
              </span>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Public access to <strong>AI Music &amp; Beats Assistant</strong> is available exclusively on active paid subscription plans (<strong>M2M Basic, Pro, or Enterprise</strong>).
            </p>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2 text-xs text-slate-700 dark:text-slate-200">
              <p className="font-bold text-slate-900 dark:text-white">
                Included With Any Paid Subscription Plan:
              </p>
              <ul className="space-y-1.5 list-disc list-inside">
                <li>Unlimited all-genre beats &amp; multi-genre fusion beats — <strong>100% original &amp; copyright-free</strong></li>
                <li>Custom AI Beat Prompt Composer (tell AI exact instruments, fusion genres, BPM &amp; vibe)</li>
                <li>Pro AutoTuner &amp; AutoBeats Studio for Singers, Rappers &amp; Musicians</li>
                <li>Full 18-channel DAW, DDJ Controller, AI Stem Splitter &amp; 10-minute commercial-safe WAV export</li>
              </ul>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate({ view: 'billing', preselectPlan: 'pro' })}
                className="px-5 py-2.5 rounded-xl m2m-gradient-primary hover:opacity-95 text-white text-sm font-semibold shadow-sm"
              >
                Upgrade to Paid Plan (From ₹29 / ₹99)
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'home' })}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Back to Tools
              </button>
            </div>
          </div>
        </div>
      );
    }
  }

  const toolAccent =
    tool.id in PRODUCT_THEMES
      ? getProductTheme(tool.id as AiToolDefinition['id'])
      : null;

  const isDedicatedToolHeaderless =
    tool.engineStatus === 'active' &&
    (tool.id === 'voice' ||
      tool.id === 'image' ||
      tool.id === 'ultron' ||
      tool.id === 'browser' ||
      tool.id === 'music' ||
      tool.id === 'pdf' ||
      tool.id === 'm2mtube' ||
      tool.id === 'studio' ||
      tool.id === 'fashion' ||
      tool.id === 'architecture' ||
      tool.id === 'storyverse' ||
      tool.id === 'accountant') &&
    tool.options.length === 0;

  return (
    <div className="flex-1 h-full min-h-0 w-full flex flex-col lg:flex-row overflow-hidden">
      {/* Main Interactive Tool Column */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Tool Header & Options Bar (auto-collapsed on mobile for dedicated full-screen studios) */}
        <div
          className={`${
            isDedicatedToolHeaderless ? 'hidden lg:flex ' : 'flex '
          }px-3 sm:px-5 py-2 sm:py-2.5 border-b border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] flex-wrap items-center justify-between gap-2 sm:gap-2.5 shrink-0`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1 sm:flex-initial">
            <span
              className={`w-8 h-8 rounded-xl ${
                toolAccent
                  ? `${toolAccent.iconBgClass} ${toolAccent.iconTextClass}`
                  : 'bg-[#E8ECF5] dark:bg-[#202B42] text-[#101629] dark:text-white'
              } flex items-center justify-center shrink-0`}
            >
              <ToolIcon toolId={tool.id} className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#101629] dark:text-white truncate">
                {tool.name}
              </h1>
              <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2] truncate">
                {tool.categoryLabel} · {tool.engineLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileOptionsOpen((prev) => !prev)}
            className="sm:hidden min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{mobileOptionsOpen ? 'Hide' : 'Controls'}</span>
          </button>

          <div
            className={`${
              mobileOptionsOpen ? 'flex w-full pt-1' : 'hidden sm:flex'
            } flex-wrap items-center gap-2`}
          >
            {tool.options.map((opt) => (
              <React.Fragment key={opt.key}>
                <label className="inline-flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
                    {opt.label}:
                  </span>
                  <select
                    value={selectedOptions[opt.key] || opt.choices[0]}
                    onChange={(e) =>
                      setSelectedOptions((prev) => ({
                        ...prev,
                        [opt.key]: e.target.value,
                      }))
                    }
                    className="max-w-[175px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {opt.choices.map((choice) => (
                      <option key={choice} value={choice}>
                        {choice}
                      </option>
                    ))}
                  </select>
                </label>

                {tool.id === 'translation' && opt.key === 'sourceLanguage' && (
                  <button
                    type="button"
                    title="Swap From & To Languages"
                    aria-label="Swap source and target languages"
                    onClick={() =>
                      setSelectedOptions((prev) => {
                        const from = prev.sourceLanguage || 'Auto-detect';
                        const to = prev.targetLanguage || 'English';
                        return {
                          ...prev,
                          sourceLanguage: to,
                          targetLanguage: from === 'Auto-detect' ? 'English' : from,
                        };
                      })
                    }
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </React.Fragment>
            ))}

            {tool.id === 'translation' && (
              <input
                type="text"
                value={selectedOptions.customTargetLanguage || ''}
                onChange={(e) =>
                  setSelectedOptions((prev) => ({
                    ...prev,
                    customTargetLanguage: e.target.value,
                  }))
                }
                placeholder="Any language / dialect..."
                maxLength={50}
                aria-label="Custom target language or dialect"
                className="w-40 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            )}

            {(tool.id === 'study' || tool.id === 'video') && (
              <>
                <input
                  type="text"
                  value={selectedOptions.customLanguage || ''}
                  onChange={(e) =>
                    setSelectedOptions((prev) => ({
                      ...prev,
                      customLanguage: e.target.value,
                    }))
                  }
                  placeholder="Other language..."
                  maxLength={40}
                  aria-label="Custom output or audio language"
                  className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <label className="inline-flex items-center gap-1 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 hidden xl:inline">
                    Voice:
                  </span>
                  <select
                    value={ttsVoice}
                    onChange={(e) =>
                      setTtsVoice(
                        e.target.value as 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir'
                      )
                    }
                    aria-label="Audio lesson voice"
                    className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="Kore">Kore</option>
                    <option value="Zephyr">Zephyr</option>
                    <option value="Puck">Puck</option>
                    <option value="Charon">Charon</option>
                    <option value="Fenrir">Fenrir</option>
                  </select>
                </label>
              </>
            )}

            {tool.engineStatus === 'active' && (
              <>
                {tool.id === 'study' && (
                  <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                    {(
                      [
                        { id: 'split', label: 'Split' },
                        { id: 'notes', label: 'Notes' },
                        { id: 'visuals', label: '3D & Visuals' },
                      ] as const
                    ).map((viewOpt) => (
                      <button
                        key={viewOpt.id}
                        type="button"
                        onClick={() => setStudyLayout(viewOpt.id)}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                          studyLayout === viewOpt.id
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {viewOpt.label}
                      </button>
                    ))}
                  </div>
                )}
                {tool.id === 'video' && (
                  <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                    {(
                      [
                        { id: 'split', label: 'Split' },
                        { id: 'analysis', label: 'AI Data' },
                        { id: 'player', label: 'Player' },
                        { id: 'ai_gen', label: 'AI Video Gen (8-15s)' },
                      ] as const
                    ).map((viewOpt) => (
                      <button
                        key={viewOpt.id}
                        type="button"
                        onClick={() => setVideoLayout(viewOpt.id)}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                          videoLayout === viewOpt.id
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {viewOpt.label}
                      </button>
                    ))}
                  </div>
                )}
                {tool.id !== 'voice' &&
                  tool.id !== 'image' &&
                  tool.id !== 'ultron' &&
                  tool.id !== 'browser' &&
                  tool.id !== 'music' &&
                  tool.id !== 'pdf' &&
                  tool.id !== 'm2mtube' &&
                  tool.id !== 'studio' &&
                  tool.id !== 'fashion' &&
                  tool.id !== 'architecture' &&
                  tool.id !== 'storyverse' &&
                  tool.id !== 'accountant' && (
                  <div className="flex items-center gap-0.5 p-0.5 bg-[#E8ECF5] dark:bg-[#101629] rounded-lg border border-[#101629]/10 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => setResearchMode('standard')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                        researchMode === 'standard'
                          ? 'm2m-gradient-primary text-white shadow-xs'
                          : 'text-[#525E7A] dark:text-[#A4ADC2]'
                      }`}
                    >
                      Fast
                    </button>
                    <button
                      type="button"
                      onClick={() => setResearchMode('deep_research')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                        researchMode === 'deep_research'
                          ? 'm2m-gradient-primary text-white shadow-xs'
                          : 'text-[#525E7A] dark:text-[#A4ADC2]'
                      }`}
                    >
                      Live Research
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const isProOrAbove =
                          !userProfile ||
                          userProfile.role === 'admin' ||
                          userProfile.plan === 'pro' ||
                          userProfile.plan === 'enterprise';
                        if (!isProOrAbove) {
                          onNavigate({ view: 'billing', preselectPlan: 'pro' });
                          return;
                        }
                        setResearchMode('think_harder');
                      }}
                      title={
                        userProfile &&
                        userProfile.role !== 'admin' &&
                        userProfile.plan !== 'pro' &&
                        userProfile.plan !== 'enterprise'
                          ? 'Think Harder requires M2M Pro or Enterprise (or ₹29 30-day starter)'
                          : 'Enable deep reasoning mode'
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                        researchMode === 'think_harder'
                          ? 'bg-[#8055F7] text-white shadow-xs'
                          : 'text-[#525E7A] dark:text-[#A4ADC2]'
                      }`}
                    >
                      {userProfile &&
                        userProfile.role !== 'admin' &&
                        userProfile.plan !== 'pro' &&
                        userProfile.plan !== 'enterprise' && (
                          <Lock className="w-3 h-3 text-amber-500 shrink-0" />
                        )}
                      <span>Think Harder</span>
                    </button>
                  </div>
                )}
                {(tool.id === 'chat' || tool.id === 'translation' || tool.id === 'study') && (
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'tool', toolId: 'voice' })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16C7DF]/10 border border-[#16C7DF]/30 text-xs font-semibold text-[#0B8294] dark:text-[#7CE8F7] hover:bg-[#16C7DF]/18 transition-colors whitespace-nowrap"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>Talk Live</span>
                  </button>
                )}
                {tool.id !== 'image' &&
                  tool.id !== 'ultron' &&
                  tool.id !== 'browser' &&
                  tool.id !== 'music' &&
                  tool.id !== 'pdf' &&
                  tool.id !== 'm2mtube' &&
                  tool.id !== 'studio' &&
                  tool.id !== 'fashion' &&
                  tool.id !== 'architecture' &&
                  tool.id !== 'storyverse' &&
                  tool.id !== 'accountant' && (
                  <>
                    <button
                      type="button"
                      onClick={handleNewChat}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      <span>New</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearChat}
                      disabled={messages.length === 0 && !activeConvId}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear Chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryOpen((prev) => !prev)}
                      className={`${
                        hasSplitStudio ? '' : 'xl:hidden '
                      }inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap`}
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>History</span>
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {/* Always-Visible Mobile & Tablet View Tabs for AI Education & AI Video Tools */}
        {tool.engineStatus === 'active' && (tool.id === 'study' || tool.id === 'video') && (
          <div className="lg:hidden px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2 overflow-x-auto shrink-0">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              View:
            </span>
            {tool.id === 'study' ? (
              <div className="flex items-center gap-1 p-0.5 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
                {(
                  [
                    { id: 'notes', label: 'Answers & Notes' },
                    { id: 'split', label: 'Split' },
                    { id: 'visuals', label: '3D & Visuals' },
                  ] as const
                ).map((viewOpt) => (
                  <button
                    key={`mob-study-${viewOpt.id}`}
                    type="button"
                    onClick={() => setStudyLayout(viewOpt.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                      studyLayout === viewOpt.id
                        ? 'bg-blue-700 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {viewOpt.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-1 p-0.5 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
                {(
                  [
                    { id: 'analysis', label: 'AI Answers' },
                    { id: 'split', label: 'Split' },
                    { id: 'player', label: 'Player' },
                    { id: 'ai_gen', label: 'Video Gen' },
                  ] as const
                ).map((viewOpt) => (
                  <button
                    key={`mob-video-${viewOpt.id}`}
                    type="button"
                    onClick={() => setVideoLayout(viewOpt.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                      videoLayout === viewOpt.id
                        ? 'bg-blue-700 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {viewOpt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Dedicated Live Voice, Free Image Studio & ULTRON Workspaces */}
        {tool.id === 'voice' ? (
          <Suspense fallback={<StudioChunkFallback label={tool.name} />}>
            <VoiceAssistantWorkspace
              voiceName={selectedOptions.voiceName || 'Zephyr'}
              activeConvId={activeConvId}
              savedMessages={messages}
              onConversationCreated={(id) => setActiveConvId(id)}
            />
          </Suspense>
        ) : tool.id === 'image' ? (
          <Suspense fallback={<StudioChunkFallback label={tool.name} />}>
            <ImageStudioPanel
              tool={tool}
              selectedOptions={selectedOptions}
              onOpenAuth={onOpenAuth}
              onStartVoiceChat={() => onNavigate({ view: 'tool', toolId: 'voice' })}
              onReportGenerating={(gen) =>
                reportToolStatus('image', { isGenerating: gen, hasAudio: false })
              }
            />
          </Suspense>
        ) : tool.id === 'music' ? (
          <Suspense fallback={<StudioChunkFallback label={tool.name} />}>
            <MusicStudioWorkspace
              selectedOptions={selectedOptions}
              onOpenAuth={onOpenAuth}
              onReportStatus={(status) => reportToolStatus('music', status)}
            />
          </Suspense>
        ) : tool.id === 'ultron' ? (
          <Suspense fallback={<StudioChunkFallback label={tool.name} />}>
            <UltronAssistantWorkspace />
          </Suspense>
        ) : tool.id === 'video' && videoLayout === 'ai_gen' ? (
          <Suspense fallback={<StudioChunkFallback label="AI Video Generator" />}>
            <AiVideoGeneratorPanel onOpenAuth={onOpenAuth} />
          </Suspense>
        ) : tool.id === 'browser' ? (
          <Suspense fallback={<StudioChunkFallback label={tool.name} />}>
            <WebBrowserWorkspace
              userLabel={userProfile?.displayName || firebaseUser?.displayName || userProfile?.email || firebaseUser?.email || 'Guest'}
              onOpenAuth={onOpenAuth}
              onOpenBilling={() => onNavigate({ view: 'billing' })}
              onOpenTool={(targetToolId) =>
                onNavigate({
                  view: 'tool',
                  toolId: targetToolId,
                })
              }
            />
          </Suspense>
        ) : tool.id === 'pdf' ? (
          <Suspense fallback={<StudioChunkFallback label={tool.name} />}>
            <AiPdfStudioWorkspace onOpenAuth={onOpenAuth} />
          </Suspense>
        ) : tool.id === 'm2mtube' ? (
          <Suspense fallback={<StudioChunkFallback label={tool.name} />}>
            <M2MtubeWorkspace />
          </Suspense>
        ) : tool.id === 'studio' ? (
          <Suspense fallback={<StudioChunkFallback label={tool.name} />}>
            <M2MStudioWorkspace onOpenAuth={onOpenAuth} onNavigate={onNavigate} />
          </Suspense>
        ) : tool.id === 'fashion' ? (
          <Suspense fallback={<StudioChunkFallback label={tool.name} />}>
            <FashionStudioWorkspace onOpenAuth={onOpenAuth} onNavigate={onNavigate} />
          </Suspense>
        ) : tool.id === 'architecture' ? (
          <Suspense fallback={<StudioChunkFallback label={tool.name} />}>
            <ArchitectureStudioWorkspace onOpenAuth={onOpenAuth} onNavigate={onNavigate} />
          </Suspense>
        ) : tool.id === 'storyverse' ? (
          <Suspense fallback={<StudioChunkFallback label={tool.name} />}>
            <div className="flex-1 overflow-y-auto">
              <StoryVerseWorkspace onOpenAuth={() => onOpenAuth('login')} />
            </div>
          </Suspense>
        ) : tool.id === 'accountant' ? (
          <Suspense fallback={<StudioChunkFallback label={tool.name} />}>
            <div className="flex-1 overflow-y-auto">
              <AccountantWorkspace onOpenAuth={() => onOpenAuth('login')} />
            </div>
          </Suspense>
        ) : tool.engineStatus === 'integration_pending' ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-8">
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="p-5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30">
                <div className="flex items-start gap-3">
                  <Info className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                      Video Storyboard &amp; Free Motion Engine Active · Upcoming Paid Gemini Rendering Model
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-amber-900 dark:text-amber-300 leading-relaxed">
                      M2M AI includes our Free Motion Video Renderer (in-browser canvas + WebAudio) alongside storyboard scripting below. Paid-tier Gemini Video Rendering API models are an upcoming release and will be switched ON once post-launch public subscription plans and usage scale up. Switch to AI Video Gen (8-15s) to render and download playable clips anytime.
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                <label className="block text-sm font-semibold text-slate-900 dark:text-white">
                  Video Concept &amp; Scenes
                </label>
                <textarea
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={tool.placeholder}
                  maxLength={2000}
                  className="w-full px-4 py-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />

                <div className="flex flex-wrap gap-2">
                  {tool.starterPrompts.map((starter, idx) => (
                    <button
                      key={`pending-starter-${idx}`}
                      type="button"
                      onClick={() => setPrompt(starter)}
                      className="text-left text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
                    >
                      {starter}
                    </button>
                  ))}
                </div>

                {error && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => void executeMediaIntegration(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                  >
                    {isGenerating && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Draft Scene Storyboard (Text AI)</span>
                  </button>
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => void executeMediaIntegration(false)}
                    className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
                  >
                    Check Media API Status
                  </button>
                </div>
              </div>

              {mediaIntegrationNotice && (
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Target Model: {mediaIntegrationNotice.targetModel}</span>
                    <span>Status: Integration Pending Activation</span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300">
                    {mediaIntegrationNotice.message}
                  </p>
                  {mediaIntegrationNotice.refinedPrompt && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          Generated Storyboard &amp; Script
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyMessage(
                              'media_prompt',
                              mediaIntegrationNotice.refinedPrompt || ''
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          {copiedMsgId === 'media_prompt' ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedMsgId === 'media_prompt' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <MarkdownMessage content={mediaIntegrationNotice.refinedPrompt} />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Active Text AI Chat & Tool Workspace (with Split Studio for Coding & Educating) */
          <div
            className={`flex-1 min-h-0 flex flex-col lg:flex-row ${
              isSplitChatPane ? 'overflow-y-auto lg:overflow-hidden' : 'overflow-hidden'
            }`}
          >
            <div
              className={`${
                hideMainChatPane
                  ? 'hidden'
                  : isSplitChatPane
                    ? 'flex-none h-[68dvh] min-h-[380px] sm:min-h-[440px] lg:h-auto lg:flex-none lg:w-[46%] lg:min-h-0'
                    : 'flex-1 min-h-0'
              } min-w-0 flex flex-col`}
            >
              <div className="flex-1 min-h-[160px] overflow-y-auto px-2.5 sm:px-6 py-3 sm:py-6">
                <div className="max-w-5xl mx-auto space-y-4 sm:space-y-5">
                {messages.length === 0 && !streamingText ? (
                  <div className="py-5 sm:py-8 space-y-5 sm:space-y-6">
                    <div>
                      <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                        {tool.name}
                      </h2>
                      <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-xl">
                        {tool.description}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5">
                        Starter prompts
                      </p>
                      <div className="grid sm:grid-cols-3 gap-2.5 sm:gap-3">
                        {tool.starterPrompts.map((starter, idx) => (
                          <button
                            key={`starter-${idx}`}
                            type="button"
                            onClick={() => setPrompt(starter)}
                            className="text-left p-3 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-600/60 dark:hover:border-blue-500/60 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed transition-colors"
                          >
                            {starter}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    {messages.map((msg, idx) => {
                      const isAssistant = msg.role === 'assistant';
                      const isLastAssistant =
                        isAssistant && idx === messages.length - 1 && !streamingText;
                      const isEditingThis = editingMsgId === msg.id;
                      const displayContent = localEditedOutputs[msg.id] ?? msg.content;

                      return (
                        <div
                          key={msg.id}
                          ref={isLastAssistant ? lastAssistantCardRef : undefined}
                          className={`p-3.5 sm:p-5 rounded-xl border ${
                            isAssistant
                              ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                              : 'bg-slate-100 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {isAssistant ? 'M2M AI' : 'You'}
                            </span>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {isAssistant && (
                                <button
                                  type="button"
                                  disabled={loadingAudioId === msg.id}
                                  onClick={() => void handleSpeakMessage(msg.id, displayContent)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-50"
                                >
                                  {loadingAudioId === msg.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : speakingMsgId === msg.id ? (
                                    <Square className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                                  ) : (
                                    <Volume2 className="w-3.5 h-3.5" />
                                  )}
                                  <span>
                                    {speakingMsgId === msg.id
                                      ? 'Stop'
                                      : tool.id === 'study'
                                        ? 'Audio Lesson'
                                        : 'Listen'}
                                  </span>
                                </button>
                              )}

                              {!isEditingThis && (
                                <button
                                  type="button"
                                  disabled={isGenerating}
                                  onClick={() => {
                                    setEditingMsgId(msg.id);
                                    setEditingDraft(displayContent);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-50"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>{isAssistant ? 'Edit Words' : 'Edit'}</span>
                                </button>
                              )}

                              {isAssistant && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyMessage(msg.id, displayContent)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
                                  >
                                    {copiedMsgId === msg.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                    <span>{copiedMsgId === msg.id ? 'Copied' : 'Copy'}</span>
                                  </button>

                                  {isLastAssistant && (
                                    <button
                                      type="button"
                                      onClick={handleRegenerate}
                                      disabled={isGenerating}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-50"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5" />
                                      <span>Regenerate</span>
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          {isEditingThis ? (
                            <div className="space-y-2.5">
                              <textarea
                                rows={isAssistant ? 6 : 3}
                                value={editingDraft}
                                onChange={(e) => setEditingDraft(e.target.value)}
                                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-blue-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsgId(null);
                                    setEditingDraft('');
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Cancel</span>
                                </button>
                                {isAssistant ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLocalEditedOutputs((prev) => ({
                                        ...prev,
                                        [msg.id]: editingDraft,
                                      }));
                                      setEditingMsgId(null);
                                      setEditingDraft('');
                                    }}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Apply Word & Sentence Edits</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!editingDraft.trim() || isGenerating}
                                    onClick={() => void handleSaveEditedUserMessage(idx)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
                                  >
                                    <Send className="w-3.5 h-3.5" />
                                    <span>Save & Re-ask</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : isAssistant ? (
                            <>
                              <MarkdownMessage content={displayContent} />
                              {isLastAssistant && !isGenerating && (
                                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {tool.id === 'study'
                                      ? 'Study next:'
                                      : tool.id === 'video'
                                        ? 'Video data:'
                                        : 'Quick edit:'}
                                  </span>
                                  {tool.id === 'study'
                                    ? [
                                        {
                                          label: '3D Visual Notes',
                                          mode: '3D Concept Visual Notes',
                                          prompt: `Create interactive 3D Concept Visual Notes in ${activeStudyLanguage} for this topic with a rotatable 3D Canvas model, clickable components, and summary.`,
                                        },
                                        {
                                          label: 'Animated Explainer',
                                          mode: 'Animated Visual Explainer',
                                          prompt: `Build an interactive step-by-step Animated Visual Explainer in ${activeStudyLanguage} for this topic with Play, Pause, and Next Scene controls.`,
                                        },
                                        {
                                          label: 'A–Z Roadmap',
                                          mode: 'A to Z Learning Roadmap',
                                          prompt: `Provide a complete A to Z Learning Roadmap in ${activeStudyLanguage} for mastering this topic from zero to exam ready.`,
                                        },
                                        {
                                          label: '5 Exam MCQs',
                                          mode: 'MCQs & Practice Test',
                                          prompt: `Generate 5 exam-level MCQs with Answer Key & explanations in ${activeStudyLanguage} on this topic.`,
                                        },
                                        {
                                          label: 'Easiest Exam Tricks',
                                          mode: 'Easiest Exam-Wise Tricks',
                                          prompt: `Give me the easiest memory tricks, mnemonics, scoring keywords, and final conclusion in ${activeStudyLanguage} for this topic.`,
                                        },
                                      ].map((action) => (
                                        <button
                                          key={action.label}
                                          type="button"
                                          onClick={() => {
                                            setSelectedOptions((prev) => ({
                                              ...prev,
                                              mode: action.mode,
                                            }));
                                            void executeTextPrompt(action.prompt, undefined, {
                                              mode: action.mode,
                                            });
                                          }}
                                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                        >
                                          {action.label}
                                        </button>
                                      ))
                                    : tool.id === 'video'
                                      ? [
                                          {
                                            label: 'All Video Data',
                                            mode: 'All Video Data & Full Breakdown',
                                            prompt: `Extract all available video data, summary, timestamped [MM:SS] chapters, key takeaways, and conclusion in ${activeStudyLanguage}.`,
                                          },
                                          {
                                            label: 'Chapters [MM:SS]',
                                            mode: 'Timestamps & Chapters',
                                            prompt: `List exact timestamped chapters ([MM:SS] format) and section breakdowns for this video in ${activeStudyLanguage}.`,
                                          },
                                          {
                                            label: 'Spoken Notes',
                                            mode: 'Transcript & Spoken Notes',
                                            prompt: `Summarize all spoken explanations, key quotes, and step-by-step details from this video in ${activeStudyLanguage}.`,
                                          },
                                          {
                                            label: 'Study Q&A & MCQs',
                                            mode: 'Study Notes, Q&A & MCQs',
                                            prompt: `Create structured study notes, 5 important Q&As, and 5 MCQs with answers from this video in ${activeStudyLanguage}.`,
                                          },
                                        ].map((action) => (
                                          <button
                                            key={action.label}
                                            type="button"
                                            onClick={() => {
                                              setSelectedOptions((prev) => ({
                                                ...prev,
                                                mode: action.mode,
                                              }));
                                              void executeTextPrompt(action.prompt, undefined, {
                                                mode: action.mode,
                                              });
                                            }}
                                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                          >
                                            {action.label}
                                          </button>
                                        ))
                                      : [
                                          {
                                            label: 'Fix Grammar & Words',
                                            prompt:
                                              'Edit the words and sentences in your previous response to fix any grammar, spelling, or phrasing issues while keeping the exact meaning.',
                                          },
                                          {
                                            label: 'Make Shorter',
                                            prompt:
                                              'Edit the sentences in your previous response to be shorter, tighter, and easier to read.',
                                          },
                                          {
                                            label: 'Clearer Sentences',
                                            prompt:
                                              'Rewrite the sentences in your previous response using simpler, clearer words.',
                                          },
                                        ].map((action) => (
                                          <button
                                            key={action.label}
                                            type="button"
                                            onClick={() => void executeTextPrompt(action.prompt)}
                                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                          >
                                            {action.label}
                                          </button>
                                        ))}
                                </div>
                              )}
                            </>
                          ) : (
                            <p className="text-sm text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
                              {msg.content}
                            </p>
                          )}
                        </div>
                      );
                    })}

                    {isGenerating && (
                      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                        <div className="flex items-center gap-2 mb-2.5 text-xs font-semibold text-blue-700 dark:text-blue-400">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>
                            {researchMode === 'think_harder'
                              ? 'Think Harder: Deep multi-step reasoning & verification...'
                              : researchMode === 'deep_research'
                                ? 'Deep Research: Verifying facts & web sources...'
                                : 'M2M AI is generating...'}
                          </span>
                        </div>
                        {streamingText && <MarkdownMessage content={streamingText} />}
                      </div>
                    )}
                  </>
                )}
                <div ref={messagesEndRef} />
              </div>
            </div>

            {/* Composer */}
            <div className="border-t border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] px-2.5 sm:px-6 py-2 sm:py-3.5 shrink-0">
              <div className="max-w-5xl mx-auto space-y-2">
                {error && (
                  <div className="flex flex-wrap items-start justify-between gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                    <span className="flex items-start gap-2 min-w-0 flex-1">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {autoRetryState
                          ? `Busy right now — automatically retrying in ${autoRetryState.secondsLeft}s... (${error})`
                          : error}
                      </span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {autoRetryState && (
                        <button
                          type="button"
                          onClick={() => setAutoRetryState(null)}
                          className="font-medium underline whitespace-nowrap opacity-80 hover:opacity-100"
                        >
                          Cancel
                        </button>
                      )}
                      {isQuotaExhausted ? (
                        <button
                          type="button"
                          onClick={() => onNavigate({ view: 'billing' })}
                          className="font-semibold underline whitespace-nowrap shrink-0"
                        >
                          Upgrade Plan
                        </button>
                      ) : (
                        messages.some((m) => m.role === 'user') && (
                          <button
                            type="button"
                            onClick={() => {
                              setAutoRetryState(null);
                              handleRegenerate();
                            }}
                            disabled={isGenerating}
                            className="font-semibold underline whitespace-nowrap shrink-0"
                          >
                            Retry Now
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}

                <AttachmentPreviewBar
                  attachments={attachments}
                  onRemove={(id) =>
                    setAttachments((prev) => prev.filter((item) => item.id !== id))
                  }
                />

                <form onSubmit={handleFormSubmit} className="flex items-end gap-2 sm:gap-3">
                  <textarea
                    rows={1}
                    value={prompt}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPrompt(val);
                      if (tool.id === 'video') {
                        const detected = findFirstYouTubeUrlInText(val);
                        if (detected && detected !== activeYouTubeUrl) {
                          setPassiveYouTubeUrl(detected);
                        }
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        if (!isGenerating && prompt.trim()) {
                          void executeTextPrompt(prompt);
                        }
                      }
                    }}
                    placeholder={tool.placeholder}
                    maxLength={8000}
                    disabled={isGenerating}
                    className="flex-1 min-h-[40px] sm:min-h-[54px] max-h-[110px] resize-none px-3 sm:px-4 py-2 sm:py-2.5 text-sm rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7] disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={isGenerating || !prompt.trim()}
                    aria-label="Send prompt"
                    className="h-10 sm:h-11 px-3.5 sm:px-4 rounded-xl m2m-gradient-primary text-white text-sm font-semibold inline-flex items-center gap-2 hover:opacity-95 transition-opacity disabled:opacity-50 shrink-0 shadow-sm"
                  >
                    {isGenerating ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">Send</span>
                  </button>
                </form>

                <MultimodalActionBar
                  attachments={attachments}
                  onAddAttachments={(items) =>
                    setAttachments((prev) => [...prev, ...items].slice(0, 5))
                  }
                  onAttachmentError={(msg) => setError(msg)}
                  plugins={plugins}
                  onTogglePlugin={(id) =>
                    setPlugins((prev) =>
                      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
                    )
                  }
                  thinkHarder={researchMode === 'think_harder'}
                  onToggleThinkHarder={() =>
                    setResearchMode((prev) =>
                      prev === 'think_harder' ? 'standard' : 'think_harder'
                    )
                  }
                  onStartVoiceChat={() => onNavigate({ view: 'tool', toolId: 'voice' })}
                  onDictatePrompt={(transcript) =>
                    setPrompt((prev) => (prev ? `${prev.trim()} ${transcript}` : transcript))
                  }
                  disabled={isGenerating}
                />

                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="hidden sm:inline">Enter to send · Shift+Enter for new line</span>
                  <span className="font-mono tabular-nums ml-auto">
                    {prompt.length}/8000 · Daily: {effectiveRequestsToday}/{userProfile?.dailyLimit || 25}
                  </span>
                </div>
              </div>
            </div>
            </div>

            {tool.id === 'study' && studyLayout !== 'notes' && (
              <div
                className={
                  studyLayout === 'visuals'
                    ? 'flex-1 min-w-0 min-h-0'
                    : 'flex-none min-h-[420px] sm:min-h-[480px] lg:h-auto lg:flex-none lg:w-[54%] lg:min-h-0 min-w-0'
                }
              >
                <Suspense fallback={<StudioChunkFallback label="Visual Study Board" />}>
                  <StudyVisualPanel
                    sourceMarkdown={latestStudyMarkdown}
                    isGenerating={isGenerating}
                    activeLanguage={activeStudyLanguage}
                    activeStream={selectedOptions.stream || 'All Streams & Subjects'}
                    activeLevel={selectedOptions.level || 'High School (Class 9-12)'}
                    hasAssistantMessage={Boolean(latestAssistantMessage)}
                    isSpeakingLatest={Boolean(
                      latestAssistantMessage && speakingMsgId === latestAssistantMessage.id
                    )}
                    isLoadingAudio={Boolean(
                      latestAssistantMessage && loadingAudioId === latestAssistantMessage.id
                    )}
                    onSpeakLatest={() => {
                      if (!latestAssistantMessage) return;
                      const text =
                        localEditedOutputs[latestAssistantMessage.id] ??
                        latestAssistantMessage.content;
                      void handleSpeakMessage(latestAssistantMessage.id, text);
                    }}
                    onQuickStudyAction={(nextMode, nextPrompt) => {
                      setSelectedOptions((prev) => ({ ...prev, mode: nextMode }));
                      void executeTextPrompt(nextPrompt, undefined, { mode: nextMode });
                    }}
                    onOpenVoiceTutor={() => onNavigate({ view: 'tool', toolId: 'voice' })}
                  />
                </Suspense>
              </div>
            )}

            {tool.id === 'video' && videoLayout !== 'analysis' && (
              <div
                className={
                  videoLayout === 'player'
                    ? 'flex-1 min-w-0 min-h-0'
                    : 'flex-none min-h-[420px] sm:min-h-[480px] lg:h-auto lg:flex-none lg:w-[54%] lg:min-h-0 min-w-0'
                }
              >
                <Suspense fallback={<StudioChunkFallback label="Video Player" />}>
                  <YouTubeVideoPlayerPanel
                    isPanelVisible={isActive}
                    latestAnalysisMarkdown={latestVideoMarkdown}
                    allChatTextForLinks={allVideoChatText}
                    activeLanguage={activeStudyLanguage}
                    isGenerating={isGenerating}
                    hasAssistantMessage={Boolean(latestAssistantMessage)}
                    isSpeakingLatest={Boolean(
                      latestAssistantMessage && speakingMsgId === latestAssistantMessage.id
                    )}
                    isLoadingAudio={Boolean(
                      latestAssistantMessage && loadingAudioId === latestAssistantMessage.id
                    )}
                    onOpenAuth={onOpenAuth}
                    onSpeakLatest={() => {
                      if (!latestAssistantMessage) return;
                      const text =
                        localEditedOutputs[latestAssistantMessage.id] ??
                        latestAssistantMessage.content;
                      void handleSpeakMessage(latestAssistantMessage.id, text);
                    }}
                    onAnalyzeVideo={(nextMode, nextPrompt, explicitVideoUrl) => {
                      if (explicitVideoUrl) {
                        playYouTubeVideo(explicitVideoUrl, 0);
                      }
                      setSelectedOptions((prev) => ({ ...prev, mode: nextMode }));
                      void executeTextPrompt(nextPrompt, undefined, {
                        mode: nextMode,
                        ...(explicitVideoUrl ? { youtubeUrl: explicitVideoUrl } : {}),
                      });
                    }}
                  />
                </Suspense>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Conversation History Panel (Text Tools) */}
      {tool.engineStatus === 'active' &&
        tool.id !== 'image' &&
        tool.id !== 'ultron' &&
        tool.id !== 'browser' &&
        tool.id !== 'music' &&
        tool.id !== 'pdf' &&
        tool.id !== 'm2mtube' &&
        tool.id !== 'studio' &&
        tool.id !== 'fashion' &&
        tool.id !== 'architecture' &&
        tool.id !== 'storyverse' &&
        tool.id !== 'accountant' && (
        <aside
          className={`${
            historyOpen
              ? 'fixed inset-y-0 right-0 z-40 w-72 shadow-xl'
              : hasSplitStudio
                ? 'hidden'
                : 'hidden xl:block xl:static xl:w-72'
          } border-l border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] flex flex-col shrink-0`}
        >
          <div className="h-12 px-4 border-b border-[#101629]/10 dark:border-white/10 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#101629] dark:text-white">
              {tool.shortName} History
            </span>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              className={`${
                hasSplitStudio ? '' : 'xl:hidden '
              }text-xs text-[#525E7A] dark:text-[#A4ADC2]`}
            >
              Close
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-1">
            {conversations.length === 0 ? (
              <p className="p-3 text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                No saved conversations for {tool.shortName} yet. Start a prompt to save automatically.
              </p>
            ) : (
              conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    setActiveConvId(conv.id);
                    setHistoryOpen(false);
                    setError(null);
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-xs transition-colors ${
                    activeConvId === conv.id
                      ? 'bg-[#8055F7]/12 dark:bg-[#8055F7]/20 text-[#6A3EE8] dark:text-white font-semibold'
                      : 'text-[#525E7A] dark:text-[#A4ADC2] hover:bg-[#E8ECF5]/70 dark:hover:bg-[#202B42]'
                  }`}
                >
                  <p className="truncate">{conv.title}</p>
                  <p className="mt-0.5 text-[11px] opacity-75 font-mono tabular-nums">
                    {conv.messageCount} messages
                  </p>
                </button>
              ))
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
