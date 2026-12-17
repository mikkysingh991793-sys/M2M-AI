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

setLogLevel('error');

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
        experimentalForceLongPolling: true,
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

export async function testFirestoreConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    if (
      code === 'unavailable' ||
      (error instanceof Error && error.message.includes('the client is offline'))
    ) {
      if (typeof window !== 'undefined' && !onlineRecoveryAttached) {
        onlineRecoveryAttached = true;
        const onReconnect = () => {
          void enableNetwork(db)
            .then(() => getDocFromServer(doc(db, 'test', 'connection')))
            .catch(() => {});
        };
        window.addEventListener('online', onReconnect, { once: true });
      }
    }
    return false;
  }
}

void testFirestoreConnection();
