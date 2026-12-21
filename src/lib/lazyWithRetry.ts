import { lazy, type ComponentType } from 'react';

const RELOAD_STORAGE_KEY = 'm2m_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

export function isDynamicImportError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk \d+ failed|Unable to preload CSS/i.test(
    message
  );
}

export function triggerGuardedReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastReloadRaw = window.sessionStorage.getItem(RELOAD_STORAGE_KEY);
    const lastReloadAt = lastReloadRaw ? Number.parseInt(lastReloadRaw, 10) : 0;
    const now = Date.now();
    if (Number.isFinite(lastReloadAt) && now - lastReloadAt < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_STORAGE_KEY, String(now));
    if (typeof window.caches !== 'undefined') {
      void window.caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
        .catch(() => {})
        .finally(() => {
          window.location.reload();
        });
    } else {
      window.location.reload();
    }
    return true;
  } catch {
    return false;
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  retries = 2
) {
  return lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await factory();
      } catch (error) {
        lastError = error;
        if (!isDynamicImportError(error) || attempt === retries) {
          break;
        }
        await wait(300 * (attempt + 1));
      }
    }

    if (isDynamicImportError(lastError) && triggerGuardedReload()) {
      // Hold suspense open briefly while the browser reloads fresh modules.
      return await new Promise<{ default: T }>(() => {});
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Unable to load workspace module.');
  });
}
