export type LocationPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported';

export interface LocationAccessResult {
  ok: boolean;
  coords?: {
    latitude: number;
    longitude: number;
    accuracy: number;
  };
  error?: string;
}

export function describeLocationError(err: unknown): string {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Location requires a secure HTTPS connection. Open the published app link over HTTPS or install the standalone app.';
  }

  const code =
    err && typeof err === 'object' && 'code' in err ? Number((err as { code: unknown }).code) : 0;
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message: unknown }).message || '')
      : '';
  const lower = msg.toLowerCase();
  const inIframe = typeof window !== 'undefined' && window.self !== window.top;

  if (code === 1 || lower.includes('denied') || lower.includes('permission')) {
    if (inIframe) {
      return 'Location permission was blocked inside this embedded preview. Open the live app URL or install the standalone app, then tap Allow Location.';
    }
    return 'Location permission denied. Tap the Lock/Site settings icon in your address bar -> Permissions -> Location -> Allow, and check device GPS settings.';
  }

  if (code === 2 || lower.includes('unavailable')) {
    return 'Location signal unavailable right now. Make sure GPS / Location Services are turned ON on your device and try again.';
  }

  if (code === 3 || lower.includes('timeout')) {
    return 'Location lookup timed out. Enable GPS / High Accuracy Location on your device and retry.';
  }

  return msg || 'Unable to access device location. Check browser and device Location settings.';
}

export async function getLocationPermissionState(): Promise<LocationPermissionState> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return 'unsupported';
  }
  try {
    if (navigator.permissions?.query) {
      const status = await navigator.permissions.query({
        name: 'geolocation' as PermissionName,
      });
      if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
        return status.state;
      }
    }
  } catch {
    // Safari / WebView fallback
  }
  return 'prompt';
}

export function requestLocationAccess(timeoutMs = 10000): Promise<LocationAccessResult> {
  if (typeof window === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({
      ok: false,
      error: 'Geolocation is not supported in this browser.',
    });
  }

  if (!window.isSecureContext) {
    return Promise.resolve({
      ok: false,
      error: 'Location access requires a secure HTTPS connection.',
    });
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          coords: {
            latitude: Number(pos.coords.latitude.toFixed(5)),
            longitude: Number(pos.coords.longitude.toFixed(5)),
            accuracy: Math.round(pos.coords.accuracy),
          },
        });
      },
      (err) => {
        resolve({
          ok: false,
          error: describeLocationError(err),
        });
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 60000,
      }
    );
  });
}
