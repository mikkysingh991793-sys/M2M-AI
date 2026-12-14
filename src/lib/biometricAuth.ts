export interface BiometricSupportStatus {
  supported: boolean;
  platformAvailable: boolean;
  enrolled: boolean;
  enrolledAt: string | null;
  deviceLabel: string | null;
}

interface StoredBiometricCredential {
  credentialIdBase64Url: string;
  enrolledAt: string;
  deviceLabel: string;
}

const BIOMETRIC_CRED_KEY = 'm2m_ultron_biometric_cred_v1';

function toBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getStoredCredential(): StoredBiometricCredential | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(BIOMETRIC_CRED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBiometricCredential>;
    if (typeof parsed.credentialIdBase64Url === 'string' && parsed.credentialIdBase64Url.length > 4) {
      return {
        credentialIdBase64Url: parsed.credentialIdBase64Url,
        enrolledAt: parsed.enrolledAt || 'Enrolled',
        deviceLabel: parsed.deviceLabel || 'Platform Fingerprint / PIN',
      };
    }
  } catch {
    // ignore malformed storage
  }
  return null;
}

export async function getBiometricSupportStatus(): Promise<BiometricSupportStatus> {
  const stored = getStoredCredential();
  if (
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials
  ) {
    return {
      supported: false,
      platformAvailable: false,
      enrolled: Boolean(stored),
      enrolledAt: stored?.enrolledAt || null,
      deviceLabel: stored?.deviceLabel || null,
    };
  }

  let platformAvailable = false;
  try {
    if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      platformAvailable =
        await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
  } catch {
    platformAvailable = false;
  }

  return {
    supported: true,
    platformAvailable,
    enrolled: Boolean(stored),
    enrolledAt: stored?.enrolledAt || null,
    deviceLabel: stored?.deviceLabel || null,
  };
}

export function clearDeviceBiometric(): void {
  try {
    localStorage.removeItem(BIOMETRIC_CRED_KEY);
  } catch {
    // ignore
  }
}

export async function enrollDeviceBiometric(
  userDisplayName = 'M2M Boss'
): Promise<{ ok: boolean; deviceLabel?: string; enrolledAt?: string; error?: string }> {
  if (
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials?.create
  ) {
    return {
      ok: false,
      error: 'Platform biometrics require HTTPS in Chrome, Edge, or Safari on Android/Windows/iOS.',
    };
  }

  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'M2M AI ULTRON Security',
          id: window.location.hostname,
        },
        user: {
          id: userId,
          name: userDisplayName.toLowerCase().replace(/\s+/g, '.') || 'boss.m2m',
          displayName: userDisplayName || 'M2M Boss',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 45_000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!cred || !cred.rawId) {
      return { ok: false, error: 'Fingerprint / Windows Hello enrollment was canceled.' };
    }

    const ua = navigator.userAgent || '';
    const deviceLabel = /Android/i.test(ua)
      ? 'Android BiometricPrompt (Fingerprint / Device PIN)'
      : /Windows/i.test(ua)
        ? 'Windows Hello (Fingerprint / Face / PIN)'
        : /iPhone|iPad|Mac/i.test(ua)
          ? 'Apple Touch ID / Face ID'
          : 'Device Platform Biometrics';

    const stored: StoredBiometricCredential = {
      credentialIdBase64Url: toBase64Url(cred.rawId),
      enrolledAt: new Date().toLocaleString(),
      deviceLabel,
    };
    localStorage.setItem(BIOMETRIC_CRED_KEY, JSON.stringify(stored));
    return { ok: true, deviceLabel: stored.deviceLabel, enrolledAt: stored.enrolledAt };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to register device fingerprint.';
    return {
      ok: false,
      error: /cancel|abort|notallowed/i.test(msg)
        ? 'Biometric registration canceled on device. You can always use Boss PIN confirmation.'
        : msg,
    };
  }
}

export async function verifyDeviceBiometric(): Promise<{
  ok: boolean;
  method?: string;
  error?: string;
}> {
  const stored = getStoredCredential();
  if (!stored) {
    return {
      ok: false,
      error: 'Fingerprint / Windows Hello is not registered yet. Register it or verify with your Boss PIN.',
    };
  }
  if (
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials?.get
  ) {
    return {
      ok: false,
      error: 'Device biometrics are unavailable in this browser context. Use your Boss PIN.',
    };
  }

  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const credIdBytes = fromBase64Url(stored.credentialIdBase64Url);
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: window.location.hostname,
        allowCredentials: [
          {
            type: 'public-key',
            id: credIdBytes.buffer as ArrayBuffer,
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 45_000,
      },
    });
    if (!assertion) {
      return { ok: false, error: 'Fingerprint / PIN confirmation was not completed.' };
    }
    return { ok: true, method: stored.deviceLabel };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Biometric verification failed.';
    return {
      ok: false,
      error: /cancel|abort|notallowed/i.test(msg)
        ? 'OS fingerprint / PIN verification was canceled. OS security was respected.'
        : msg,
    };
  }
}
