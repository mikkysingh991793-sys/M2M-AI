import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredPromptGlobal: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    deferredPromptGlobal = e as BeforeInstallPromptEvent;
    promptListeners.forEach((fn) => fn());
  });
  window.addEventListener('appinstalled', () => {
    deferredPromptGlobal = null;
    promptListeners.forEach((fn) => fn());
  });
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isAppleTouchDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as unknown as { MSStream?: unknown }).MSStream;
}

export function usePWAInstall() {
  const [canNativePrompt, setCanNativePrompt] = useState(() => Boolean(deferredPromptGlobal));
  const [isInstalled, setIsInstalled] = useState(() => isStandaloneMode());
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [needRefresh, setNeedRefresh] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [updateSwFn, setUpdateSwFn] = useState<((reloadPage?: boolean) => Promise<void>) | null>(
    null
  );

  useEffect(() => {
    const syncPrompt = () => {
      setCanNativePrompt(Boolean(deferredPromptGlobal));
      setIsInstalled(isStandaloneMode());
    };
    promptListeners.add(syncPrompt);

    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayChange = () => setIsInstalled(isStandaloneMode());
    mq.addEventListener?.('change', onDisplayChange);

    return () => {
      promptListeners.delete(syncPrompt);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      mq.removeEventListener?.('change', onDisplayChange);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          setNeedRefresh(true);
        },
        onOfflineReady() {
          // Offline cache ready
        },
      });
      setUpdateSwFn(() => updateSW);
    } catch {
      // Ignore SW registration issues in restricted previews
    }
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'ios' | 'unavailable'> => {
    if (deferredPromptGlobal) {
      await deferredPromptGlobal.prompt();
      const choice = await deferredPromptGlobal.userChoice;
      deferredPromptGlobal = null;
      promptListeners.forEach((fn) => fn());
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      return choice.outcome;
    }
    if (isAppleTouchDevice() && !isStandaloneMode()) {
      setShowIosGuide(true);
      return 'ios';
    }
    return 'unavailable';
  }, []);

  const applyUpdate = useCallback(async () => {
    setNeedRefresh(false);
    if (updateSwFn) {
      await updateSwFn(true);
    } else {
      window.location.reload();
    }
  }, [updateSwFn]);

  return {
    canInstall: !isInstalled && (canNativePrompt || isAppleTouchDevice()),
    canNativePrompt,
    isInstalled,
    isOffline,
    needRefresh,
    showIosGuide,
    setShowIosGuide,
    promptInstall,
    applyUpdate,
    dismissRefresh: () => setNeedRefresh(false),
  };
}
