import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  ensureUserProfile,
  subscribeToUserProfile,
  type UserProfile,
} from '../lib/firestoreService';

import {
  clearWorkspaceAccessToken,
  connectGoogleWorkspaceAccess,
  subscribeWorkspaceToken,
} from '../lib/googleWorkspaceAuth';

interface AuthContextValue {
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  isVerified: boolean;
  workspaceToken: string | null;
  workspaceEmail: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  connectGoogleWorkspace: () => Promise<string>;
  disconnectGoogleWorkspace: () => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);
  const [workspaceEmail, setWorkspaceEmail] = useState<string | null>(null);

  useEffect(() => {
    return subscribeWorkspaceToken((token, email) => {
      setWorkspaceToken(token);
      setWorkspaceEmail(email);
    });
  }, []);

  useEffect(() => {
    let profileUnsub: (() => void) | null = null;

    void getRedirectResult(auth).catch((err) => {
      const code = (err as { code?: string })?.code || '';
      if (code && code !== 'auth/no-current-user') {
        console.warn('Google redirect sign-in notice:', code);
      }
    });

    const authUnsub = onAuthStateChanged(auth, async (user) => {
      if (profileUnsub) {
        profileUnsub();
        profileUnsub = null;
      }

      setFirebaseUser(user);

      if (!user) {
        clearWorkspaceAccessToken();
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      if (!user.emailVerified) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const profile = await ensureUserProfile({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email?.split('@')[0] || 'M2M User',
        });
        setUserProfile(profile);
        profileUnsub = subscribeToUserProfile(user.uid, (liveProfile) => {
          if (liveProfile) setUserProfile(liveProfile);
        });
      } catch (err) {
        console.error('Failed to load user profile:', err);
      } finally {
        setAuthReady(true);
      }
    });

    return () => {
      authUnsub();
      if (profileUnsub) profileUnsub();
    };
  }, []);

  const signInWithGoogle = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'auth/popup-blocked' || msg.includes('auth/popup-blocked')) {
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      throw err;
    }
  };

  const signInWithGoogleRedirect = async () => {
    await signInWithRedirect(auth, googleProvider);
  };

  const connectGoogleWorkspace = async () => {
    const res = await connectGoogleWorkspaceAccess();
    return res.accessToken;
  };

  const disconnectGoogleWorkspace = () => {
    clearWorkspaceAccessToken();
  };

  const signInWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const signUpWithEmail = async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (name.trim()) {
      await updateProfile(cred.user, { displayName: name.trim().slice(0, 120) });
    }
    await sendEmailVerification(cred.user);
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const signOut = async () => {
    clearWorkspaceAccessToken();
    await firebaseSignOut(auth);
  };

  const getIdToken = async (forceRefresh = false) => {
    if (!auth.currentUser) {
      throw new Error('Please sign in first.');
    }
    try {
      return await auth.currentUser.getIdToken(forceRefresh);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('network-request-failed')) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        try {
          return await auth.currentUser.getIdToken(false);
        } catch {
          throw new Error('Temporary network issue refreshing your session token. Please retry.');
        }
      }
      throw err;
    }
  };

  const isVerified = Boolean(firebaseUser?.emailVerified);
  const isAdmin = Boolean(
    firebaseUser?.emailVerified &&
      (userProfile?.role === 'admin' ||
        firebaseUser?.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase())
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userProfile,
        authReady,
        isAdmin,
        isVerified,
        workspaceToken,
        workspaceEmail,
        signInWithGoogle,
        signInWithGoogleRedirect,
        connectGoogleWorkspace,
        disconnectGoogleWorkspace,
        signInWithEmail,
        signUpWithEmail,
        resendVerificationEmail,
        signOut,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

