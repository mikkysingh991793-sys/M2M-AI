import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from 'firebase/app-check';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  setLogLevel,
  type Firestore,
  type FirestoreLocalCache,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

setLogLevel('silent');

const app = initializeApp(firebaseConfig);
const typedConfig = firebaseConfig as typeof firebaseConfig & {
  firestoreDatabaseId?: string;
  recaptchaSiteKey?: string;
  storageBucket?: string;
};

export const FIRESTORE_DATABASE_ID = typedConfig.firestoreDatabaseId || '(default)';
export const APP_CHECK_SITE_KEY =
  (import.meta.env.VITE_FIREBASE_APPCHECK_KEY as string | undefined) ||
  typedConfig.recaptchaSiteKey ||
  '';
export const FIREBASE_STORAGE_BUCKET = typedConfig.storageBucket || '';

let appCheckInstance: AppCheck | null = null;
if (typeof window !== 'undefined' && APP_CHECK_SITE_KEY.trim().length > 8) {
  try {
    appCheckInstance = initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(APP_CHECK_SITE_KEY.trim()),
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    appCheckInstance = null;
  }
}
export const appCheck = appCheckInstance;

function createFirestoreInstance(): Firestore {
  const dbId = typedConfig.firestoreDatabaseId || undefined;
  let localCache: FirestoreLocalCache = memoryLocalCache();
  try {
    if (typeof window !== 'undefined' && typeof indexedDB !== 'undefined') {
      localCache = persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      });
    }
  } catch {
    localCache = memoryLocalCache();
  }

  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
        localCache,
      },
      dbId
    );
  } catch {
    return dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
}

const firestoreDb: Firestore = createFirestoreInstance();

export const db = firestoreDb;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

let onlineRecoveryAttached = false;
let connectionProbePromise: Promise<boolean> | null = null;

function isTransientConnectionError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    msg.includes('the client is offline') ||
    msg.includes('could not reach cloud firestore backend')
  );
}

function attachNetworkRecoveryListeners() {
  if (typeof window === 'undefined' || onlineRecoveryAttached) return;
  onlineRecoveryAttached = true;

  const recover = () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    void enableNetwork(db)
      .then(() => getDocFromServer(doc(db, 'test', 'connection')))
      .catch(() => {});
  };

  window.addEventListener('online', recover);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        recover();
      }
    });
  }
}

export async function testFirestoreConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    attachNetworkRecoveryListeners();
    return false;
  }
  if (connectionProbePromise) {
    return connectionProbePromise;
  }

  connectionProbePromise = (async () => {
    const delays = [0, 900, 2200];
    for (let attempt = 0; attempt < delays.length; attempt++) {
      if (delays[attempt] > 0) {
        await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        attachNetworkRecoveryListeners();
        return false;
      }
      try {
        if (attempt > 0) {
          await enableNetwork(db).catch(() => {});
        }
        await getDocFromServer(doc(db, 'test', 'connection'));
        return true;
      } catch (error) {
        if (!isTransientConnectionError(error)) {
          return false;
        }
      }
    }
    attachNetworkRecoveryListeners();
    return false;
  })().finally(() => {
    connectionProbePromise = null;
  });

  return connectionProbePromise;
}

if (typeof window !== 'undefined') {
  attachNetworkRecoveryListeners();
  window.setTimeout(() => {
    void testFirestoreConnection();
  }, 250);
}
