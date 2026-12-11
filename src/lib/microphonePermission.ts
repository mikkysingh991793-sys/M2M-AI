export interface MicrophoneAccessResult {
  ok: boolean;
  error?: string;
}

export function describeMicrophoneError(err: unknown): string {
  const errName = err instanceof DOMException ? err.name : err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  const inIframe = typeof window !== 'undefined' && window.self !== window.top;

  if (errName === 'SecurityError' || lower.includes('secure') || (typeof window !== 'undefined' && !window.isSecureContext)) {
    return 'Microphone requires a secure HTTPS connection. Open the published app URL over HTTPS or install the standalone app.';
  }

  if (
    errName === 'NotAllowedError' ||
    errName === 'PermissionDeniedError' ||
    lower.includes('not-allowed') ||
    lower.includes('permission denied') ||
    lower.includes('denied')
  ) {
    if (inIframe) {
      return 'Microphone permission was blocked inside this embedded preview or phone browser. Open the live published app link directly in Chrome/Safari or install the standalone app, then tap Allow Microphone.';
    }
    return 'Microphone permission denied. On your phone: tap the Lock/Settings icon in the address bar -> Permissions -> Microphone -> Allow (and check Phone Settings > Apps > Chrome/M2M > Permissions > Microphone), then tap Allow & Retry Mic.';
  }

  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return 'No microphone was found on this device. Connect a headset or enable your device microphone and try again.';
  }

  if (errName === 'NotReadableError' || errName === 'TrackStartError' || errName === 'AbortError') {
    return 'Microphone is currently busy in another app or phone call. Close the other audio app and tap Retry.';
  }

  return msg || 'Unable to access the device microphone. Please allow microphone permission and try again.';
}

/**
 * Requests explicit microphone permission via getUserMedia before starting
 * Web SpeechRecognition (required on Android Chrome, iOS Safari, and WebView/PWA)
 * and immediately releases the audio hardware tracks so SpeechRecognition can bind cleanly.
 */
export async function ensureMicrophoneAccess(): Promise<MicrophoneAccessResult> {
  if (typeof window === 'undefined') {
    return { ok: false, error: 'Microphone is only available inside the browser or app.' };
  }

  if (!window.isSecureContext) {
    return {
      ok: false,
      error: 'Microphone requires an HTTPS connection. Open the published HTTPS app link or installed app.',
    };
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    return {
      ok: false,
      error: 'This browser does not support WebRTC microphone capture. Open in Chrome, Safari, Edge, or the installed M2M app.',
    };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    for (const track of stream.getTracks()) {
      track.stop();
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: describeMicrophoneError(err),
    };
  }
}
