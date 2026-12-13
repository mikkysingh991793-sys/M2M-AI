export interface MicrophoneAccessResult {
  ok: boolean;
  error?: string;
}

export function describeMicrophoneError(err: unknown): string {
  const errName = err instanceof DOMException ? err.name : err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  const inIframe = typeof window !== 'undefined' && window.self !== window.top;

  if (
    errName === 'SecurityError' ||
    lower.includes('secure') ||
    (typeof window !== 'undefined' && !window.isSecureContext)
  ) {
    return 'Microphone requires a secure HTTPS connection. Open the live HTTPS app or installed standalone app.';
  }

  if (
    errName === 'NotAllowedError' ||
    errName === 'PermissionDeniedError' ||
    lower.includes('not-allowed') ||
    lower.includes('permission denied') ||
    lower.includes('denied')
  ) {
    if (inIframe) {
      return 'Microphone permission was blocked inside this embedded preview. Install the standalone app or open in your phone browser and allow Microphone.';
    }
    return 'Microphone permission denied. On your phone: tap the Lock/Settings icon -> Permissions -> Microphone -> Allow (and check Phone Settings > Apps > M2M AI / Chrome > Permissions > Microphone), then tap Allow & Retry Mic.';
  }

  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return 'No microphone was found on this device. Connect a headset or enable your device microphone and try again.';
  }

  if (errName === 'NotReadableError' || errName === 'TrackStartError' || errName === 'AbortError') {
    return 'Microphone is currently busy in another app or phone call. Close the other audio app and tap Retry.';
  }

  return (
    msg || 'Unable to access the device microphone. Please allow microphone permission and try again.'
  );
}

/**
 * Checks whether Permissions API explicitly reports 'denied' (non-blocking if unsupported).
 */
export async function getMicrophonePermissionState(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'microphone' as PermissionName,
    });
    if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
      return status.state;
    }
  } catch {
    // Safari / some Android WebViews throw on microphone permission query
  }
  return 'unknown';
}

/**
 * Acquires a single live microphone MediaStream cleanly without double-opening hardware,
 * trying acoustic echo cancellation first and falling back to { audio: true } for strict Android HALs.
 */
export async function acquireMicrophoneStream(): Promise<MediaStream> {
  if (typeof window === 'undefined' || !window.isSecureContext) {
    throw new DOMException('Microphone requires an HTTPS secure context.', 'SecurityError');
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('This browser or app runtime does not support WebRTC microphone capture.');
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'OverconstrainedError' || name === 'NotFoundError' || name === 'AbortError') {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    throw err;
  }
}

/**
 * Requests explicit microphone permission via getUserMedia before starting
 * Web SpeechRecognition when permission is not yet granted, then cleanly waits
 * briefly for mobile Android AudioRecord HAL to release the handle.
 */
export async function ensureMicrophoneAccess(): Promise<MicrophoneAccessResult> {
  if (typeof window === 'undefined') {
    return { ok: false, error: 'Microphone is only available inside the browser or app.' };
  }

  if (!window.isSecureContext) {
    return {
      ok: false,
      error: 'Microphone requires an HTTPS connection. Open the live HTTPS link or installed standalone app.',
    };
  }

  const state = await getMicrophonePermissionState();
  if (state === 'granted') {
    return { ok: true };
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    return {
      ok: false,
      error: 'This browser does not support WebRTC microphone capture. Open in the installed M2M app.',
    };
  }

  try {
    const stream = await acquireMicrophoneStream();
    for (const track of stream.getTracks()) {
      track.stop();
    }
    // Give Android Audio HAL 180ms to release exclusive hardware lock before SpeechRecognition binds
    await new Promise((resolve) => setTimeout(resolve, 180));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: describeMicrophoneError(err),
    };
  }
}
