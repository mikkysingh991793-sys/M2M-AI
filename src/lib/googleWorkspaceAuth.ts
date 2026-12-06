import {
  GoogleAuthProvider,
  linkWithPopup,
  reauthenticateWithPopup,
  signInWithPopup,
} from 'firebase/auth';
import { auth } from './firebase';

/**
 * Exact OAuth scopes configured for M2M AI Google Workspace integration:
 * Google Drive, Google Sheets, Google Slides, Google Tasks, Contacts (People), and Gmail.
 */
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://www.googleapis.com/auth/presentations',
  'https://www.googleapis.com/auth/presentations.readonly',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/tasks.readonly',
  'https://www.googleapis.com/auth/contacts',
  'https://www.googleapis.com/auth/contacts.other.readonly',
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/directory.readonly',
  'https://www.googleapis.com/auth/user.addresses.read',
  'https://www.googleapis.com/auth/user.birthday.read',
  'https://www.googleapis.com/auth/user.emails.read',
  'https://www.googleapis.com/auth/user.gender.read',
  'https://www.googleapis.com/auth/user.organization.read',
  'https://www.googleapis.com/auth/user.phonenumbers.read',
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
] as const;

function createWorkspaceProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: 'consent select_account',
    include_granted_scopes: 'true',
  });
  return provider;
}

// Strict in-memory token cache — never persisted to localStorage or sessionStorage.
let cachedWorkspaceAccessToken: string | null = null;
let cachedWorkspaceEmail: string | null = null;

type TokenListener = (token: string | null, email: string | null) => void;
const tokenListeners = new Set<TokenListener>();

function notifyTokenListeners(): void {
  for (const listener of tokenListeners) {
    listener(cachedWorkspaceAccessToken, cachedWorkspaceEmail);
  }
}

export function subscribeWorkspaceToken(listener: TokenListener): () => void {
  tokenListeners.add(listener);
  listener(cachedWorkspaceAccessToken, cachedWorkspaceEmail);
  return () => {
    tokenListeners.delete(listener);
  };
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function getWorkspaceAccountEmail(): string | null {
  return cachedWorkspaceEmail;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
  cachedWorkspaceEmail = null;
  notifyTokenListeners();
}

export async function connectGoogleWorkspaceAccess(): Promise<{
  accessToken: string;
  email: string | null;
}> {
  const provider = createWorkspaceProvider();
  const currentUser = auth.currentUser;

  let result;
  if (!currentUser) {
    result = await signInWithPopup(auth, provider);
  } else {
    const hasGoogleProvider = currentUser.providerData.some(
      (p) => p.providerId === 'google.com'
    );
    if (hasGoogleProvider) {
      try {
        result = await reauthenticateWithPopup(currentUser, provider);
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/user-mismatch' || code === 'auth/operation-not-allowed') {
          result = await signInWithPopup(auth, provider);
        } else {
          throw err;
        }
      }
    } else {
      try {
        result = await linkWithPopup(currentUser, provider);
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (
          code === 'auth/credential-already-in-use' ||
          code === 'auth/email-already-in-use' ||
          code === 'auth/provider-already-linked'
        ) {
          result = await signInWithPopup(auth, provider);
        } else {
          throw err;
        }
      }
    }
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  if (!accessToken) {
    throw new Error(
      'Google did not return an OAuth access token. Please try connecting again and approve the requested permissions.'
    );
  }

  cachedWorkspaceAccessToken = accessToken;
  cachedWorkspaceEmail = result.user.email || currentUser?.email || null;
  notifyTokenListeners();

  return {
    accessToken,
    email: cachedWorkspaceEmail,
  };
}
