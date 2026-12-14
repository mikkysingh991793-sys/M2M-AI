export interface MicrophoneAccessResult {
  ok: boolean;
  error?: string;
  isEmbedded?: boolean;
  permissionState?: 'granted' | 'denied' | 'prompt' | 'unknown';
}

export function isEmbeddedPreviewFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function describeMicrophoneError(err: unknown): string {
  const errName = err instanceof DOMException ? err.name : err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  const inIframe = isEmbeddedPreviewFrame();

  if (
    errName === 'SecurityError' ||
    lower.includes('secure') ||
    (typeof window !== 'undefined' && !window.isSecureContext)
  ) {
    return 'Microphone requires an HTTPS connection. Open the live HTTPS app or installed M2M AI app.';
  }

  if (
    errName === 'NotAllowedError' ||
    errName === 'PermissionDeniedError' ||
    lower.includes('not-allowed') ||
    lower.includes('service-not-allowed') ||
    lower.includes('permission denied') ||
    lower.includes('denied')
  ) {
    if (inIframe) {
      return 'Microphone is blocked inside this embedded preview frame. Tap "Open Standalone App" below or use "Record / Upload Audio" for Gemini 3.5 Transcribe.';
    }
    return 'Microphone permission denied. On your phone or tablet: tap the Lock/Settings icon in the address bar -> Permissions -> Microphone -> Allow (and check Settings > Apps > Chrome / M2M AI > Permissions > Microphone), then tap "Allow & Retry Mic" or use "Record / Upload Audio".';
  }

  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return 'No microphone was found on this device. Connect a headset or enable your device microphone and try again.';
  }

  if (errName === 'NotReadableError' || errName === 'TrackStartError' || errName === 'AbortError') {
    return 'Microphone is currently busy in another app or phone call. Close the other audio app and tap Retry.';
  }

  return (
    msg || 'Unable to access the device microphone. Allow microphone permission or upload an audio clip.'
  );
}

/**
 * Checks whether Permissions API reports current state (non-blocking helper for UI status).
 * Never call before getUserMedia inside a mobile tap handler, because awaiting permissions.query
 * can expire iOS/Android user-gesture activation.
 */
export async function getMicrophonePermissionState(): Promise<
  'granted' | 'denied' | 'prompt' | 'unknown'
> {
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
    // Safari / Android WebViews throw on microphone permission query
  }
  return 'unknown';
}

/**
 * Acquires a single live microphone MediaStream cleanly without losing mobile user activation,
 * trying acoustic echo cancellation first and falling back to { audio: true } for strict Android/tablet HALs.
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
    if (
      name === 'OverconstrainedError' ||
      name === 'NotFoundError' ||
      name === 'AbortError' ||
      name === 'TypeError'
    ) {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    throw err;
  }
}

/**
 * Requests explicit microphone permission synchronously inside the user's tap gesture
 * (never awaiting permissions.query beforehand so iOS/Android/tablet prompts reliably appear),
 * then briefly yields so Android AudioRecord HAL releases any exclusive hardware lock.
 */
export async function ensureMicrophoneAccess(
  keepStreamOpen = false
): Promise<MicrophoneAccessResult & { stream?: MediaStream }> {
  const embedded = isEmbeddedPreviewFrame();
  if (typeof window === 'undefined') {
    return { ok: false, error: 'Microphone is only available inside the browser or app.', isEmbedded: embedded };
  }

  if (!window.isSecureContext) {
    return {
      ok: false,
      isEmbedded: embedded,
      error: 'Microphone requires an HTTPS connection. Open the live HTTPS link or installed standalone app.',
    };
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    return {
      ok: false,
      isEmbedded: embedded,
      error:
        'Live browser microphone capture is unavailable here. Use "Record / Upload Audio" below or open in the installed M2M app.',
    };
  }

  try {
    const stream = await acquireMicrophoneStream();
    if (keepStreamOpen) {
      return { ok: true, stream, isEmbedded: embedded, permissionState: 'granted' };
    }
    for (const track of stream.getTracks()) {
      track.stop();
    }
    // Give Android Audio HAL 160ms to release exclusive hardware lock before SpeechRecognition binds
    await new Promise((resolve) => setTimeout(resolve, 160));
    return { ok: true, isEmbedded: embedded, permissionState: 'granted' };
  } catch (err) {
    const state = await getMicrophonePermissionState();
    return {
      ok: false,
      isEmbedded: embedded,
      permissionState: state,
      error: describeMicrophoneError(err),
    };
  }
}

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // ignore unsupported check
    }
  }
  return '';
}

export function normalizeRecordedAudioMimeType(rawMime: string, fileName = ''): string {
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'video/webm') return 'audio/webm';
  if (base === 'video/mp4') return 'audio/mp4';
  if (base.startsWith('audio/')) return base;

  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith('.mp3')) return 'audio/mp3';
  if (lowerName.endsWith('.wav')) return 'audio/wav';
  if (lowerName.endsWith('.m4a') || lowerName.endsWith('.mp4')) return 'audio/mp4';
  if (lowerName.endsWith('.ogg') || lowerName.endsWith('.opus')) return 'audio/ogg';
  if (lowerName.endsWith('.aac')) return 'audio/aac';
  if (lowerName.endsWith('.flac')) return 'audio/flac';
  return 'audio/webm';
}

export function blobToBase64Audio(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Could not encode audio recording.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read audio recording.'));
    reader.readAsDataURL(blob);
  });
}
