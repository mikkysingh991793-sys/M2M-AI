import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { Modality, ThinkingLevel, type LiveServerMessage } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyFirebaseToken } from '../middleware/auth.ts';
import { VALID_VOICE_NAMES, type VoiceName } from '../validation.ts';
import { getLiveClient, normalizeGeminiError } from './geminiService.ts';
import { shouldUseCloudAi } from './m2mSelfEngine.ts';

type VoiceMode = 'conversation' | 'tutor' | 'translate' | 'ultron';

interface StartMessage {
  type: 'start';
  token?: unknown;
  mode?: unknown;
  language?: unknown;
  targetLanguageCode?: unknown;
  voiceName?: unknown;
}

interface ClientAudioMessage {
  type: 'audio' | 'text' | 'stop';
  audio?: unknown;
  text?: unknown;
}

const voiceSessionRateBuckets = new Map<string, number[]>();

function allowVoiceSession(uid: string): boolean {
  const now = Date.now();
  const windowStart = now - 60_000;
  const existing = (voiceSessionRateBuckets.get(uid) || []).filter((ts) => ts > windowStart);
  if (existing.length >= 16) {
    voiceSessionRateBuckets.set(uid, existing);
    return false;
  }
  existing.push(now);
  voiceSessionRateBuckets.set(uid, existing);
  return true;
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function buildVoiceSystemInstruction(mode: VoiceMode, language: string): string {
  const cleanLang = language.trim() || 'Any Language (Auto)';
  if (mode === 'ultron') {
    return (
      'You are ULTRON, a dedicated personal AI voice assistant exclusively serving your user, whom you respectfully address as "Boss". ' +
      `Preferred language: ${cleanLang}. Automatically detect and speak fluently in whatever language the user speaks (English, Hindi, Hinglish, etc.). ` +
      'Respond crisply, confidently, and concisely (e.g., "Certainly, boss." / "Understood, boss. Preparing your request."). ' +
      'Help control apps, play YouTube/music, draft documents, answer complex questions, and manage smart devices.'
    );
  }
  if (mode === 'tutor') {
    return (
      `You are M2M AI Live Language Coach, speaking directly with a real person who wants to learn and practice ${cleanLang}. ` +
      'Talk naturally, warmly, and clearly like a real human tutor. ' +
      'When they speak to you, respond first in the language they are learning, gently correct any word choice, grammar, or pronunciation issues in a supportive way, and give a short, practical example sentence they can repeat back. ' +
      'If the user selects Any Language (Auto) or asks to switch languages mid-conversation, seamlessly adapt and teach that language.'
    );
  }
  return (
    `You are M2M AI Live Voice Companion, having a natural real-time spoken conversation with a real person. ` +
    `Preferred language setting: ${cleanLang}. ` +
    'If a specific language is chosen, speak naturally and fluently in that language; if set to Any Language (Auto), automatically detect and reply fluently in whatever language the person speaks to you. ' +
    'Keep responses conversational, warm, accurate, and natural to hear aloud (avoid reading out raw markdown symbols or bullet lists).'
  );
}

export function createVoiceUpgradeHandler(): (
  request: IncomingMessage,
  socket: Duplex,
  head: Buffer
) => void {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 256 * 1024,
  });

  wss.on('connection', (clientWs) => {
    let liveSession: Awaited<ReturnType<ReturnType<typeof getLiveClient>['live']['connect']>> | null = null;
    let activeMode: VoiceMode = 'conversation';
    let initialized = false;
    let readySent = false;
    let closed = false;

    const emitReadyOnce = (model: string, mode: VoiceMode) => {
      if (readySent || closed) return;
      readySent = true;
      safeSend(clientWs, { type: 'ready', model, mode });
    };

    const authTimeout = setTimeout(() => {
      if (!initialized && !closed) {
        safeSend(clientWs, { type: 'error', error: 'Voice session authentication timed out.' });
        clientWs.close(4001, 'Auth timeout');
      }
    }, 15_000);

    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearTimeout(authTimeout);
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors during teardown
        }
        liveSession = null;
      }
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    clientWs.on('message', async (raw) => {
      if (closed) return;

      let parsed: StartMessage | ClientAudioMessage;
      try {
        parsed = JSON.parse(raw.toString()) as StartMessage | ClientAudioMessage;
      } catch {
        safeSend(clientWs, { type: 'error', error: 'Invalid voice message payload.' });
        return;
      }

      if (!initialized) {
        if (parsed.type !== 'start' || typeof parsed.token !== 'string' || !parsed.token.trim()) {
          safeSend(clientWs, { type: 'error', error: 'Authentication token is required to start live voice.' });
          clientWs.close(4003, 'Unauthorized');
          return;
        }

        clearTimeout(authTimeout);

        try {
          const user = await verifyFirebaseToken(parsed.token.trim());
          if (!user.emailVerified) {
            safeSend(clientWs, { type: 'error', error: 'Please verify your email address before starting live voice.' });
            clientWs.close(4003, 'Unverified email');
            return;
          }

          if (!allowVoiceSession(user.uid)) {
            safeSend(clientWs, { type: 'error', error: 'Too many voice sessions started in a minute. Please wait briefly.' });
            clientWs.close(4029, 'Rate limited');
            return;
          }

          const rawMode = parsed.mode;
          activeMode =
            rawMode === 'tutor' || rawMode === 'translate' || rawMode === 'conversation' || rawMode === 'ultron'
              ? rawMode
              : 'conversation';

          const voiceName: VoiceName =
            typeof parsed.voiceName === 'string' && VALID_VOICE_NAMES.includes(parsed.voiceName as VoiceName)
              ? (parsed.voiceName as VoiceName)
              : 'Zephyr';

          const language =
            typeof parsed.language === 'string' && parsed.language.trim()
              ? parsed.language.trim().slice(0, 60)
              : 'Any Language (Auto)';

          const targetLanguageCode =
            typeof parsed.targetLanguageCode === 'string' && /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$/.test(parsed.targetLanguageCode.trim())
              ? parsed.targetLanguageCode.trim()
              : 'es';

          if (!shouldUseCloudAi()) {
            safeSend(clientWs, {
              type: 'self_voice_fallback',
              reason: 'M2M Self-Voice Engine active.',
            });
            initialized = true;
            clientWs.close(1000, 'Self-voice fallback');
            return;
          }

          const liveAi = getLiveClient();
          const model =
            activeMode === 'translate' ? 'gemini-4-live-translate' : 'gemini-4-live';

          const config =
            activeMode === 'translate'
              ? {
                  responseModalities: [Modality.AUDIO],
                  inputAudioTranscription: {},
                  outputAudioTranscription: {},
                  translationConfig: {
                    targetLanguageCode,
                    echoTargetLanguage: false,
                  },
                }
              : {
                  responseModalities: [Modality.AUDIO],
                  thinkingConfig: {
                    thinkingLevel: ThinkingLevel.MINIMAL,
                  },
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName },
                    },
                  },
                  inputAudioTranscription: {},
                  outputAudioTranscription: {},
                  systemInstruction: buildVoiceSystemInstruction(activeMode, language),
                };

          liveSession = await liveAi.live.connect({
            model,
            config,
            callbacks: {
              onopen: () => {
                emitReadyOnce(model, activeMode);
              },
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  safeSend(clientWs, {
                    type: 'inputTranscript',
                    text: content.inputTranscription.text,
                  });
                }
                if (content?.outputTranscription?.text) {
                  safeSend(clientWs, {
                    type: 'outputTranscript',
                    text: content.outputTranscription.text,
                  });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend(clientWs, {
                      type: 'audio',
                      audio: part.inlineData.data,
                    });
                  }
                }
                if (content?.interrupted) {
                  safeSend(clientWs, { type: 'interrupted' });
                }
                if (content?.turnComplete) {
                  safeSend(clientWs, { type: 'turnComplete' });
                }
              },
              onerror: (errEvent) => {
                const normalized = normalizeGeminiError(errEvent?.error ?? errEvent);
                if (!readySent) {
                  safeSend(clientWs, {
                    type: 'self_voice_fallback',
                    reason: normalized.message,
                  });
                } else {
                  safeSend(clientWs, { type: 'error', error: normalized.message });
                }
              },
              onclose: () => {
                if (!closed && clientWs.readyState === WebSocket.OPEN) {
                  safeSend(clientWs, { type: 'closed' });
                  clientWs.close(1000, 'Live session ended');
                }
              },
            },
          });

          initialized = true;
          emitReadyOnce(model, activeMode);
        } catch (err) {
          const normalized = normalizeGeminiError(err);
          safeSend(clientWs, {
            type: 'self_voice_fallback',
            reason: normalized.message,
          });
          clientWs.close(1000, 'Self-voice fallback');
          cleanup();
        }
        return;
      }

      if (!liveSession) return;

      if (parsed.type === 'stop') {
        cleanup();
        clientWs.close(1000, 'Stopped by user');
        return;
      }

      if (parsed.type === 'audio' && typeof parsed.audio === 'string' && parsed.audio.length > 0 && parsed.audio.length <= 160_000) {
        liveSession.sendRealtimeInput({
          audio: {
            data: parsed.audio,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
        return;
      }

      if (
        parsed.type === 'text' &&
        activeMode !== 'translate' &&
        typeof parsed.text === 'string' &&
        parsed.text.trim().length > 0 &&
        parsed.text.length <= 2000
      ) {
        liveSession.sendRealtimeInput({ text: parsed.text.trim() });
      }
    });
  });

  return (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  };
}

export function attachVoiceWebSocketServer(httpServer: HttpServer): void {
  const handleVoiceUpgrade = createVoiceUpgradeHandler();
  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = (request.url || '').split('?')[0];
    if (pathname !== '/ws/voice') {
      socket.destroy();
      return;
    }
    handleVoiceUpgrade(request, socket, head);
  });
}
