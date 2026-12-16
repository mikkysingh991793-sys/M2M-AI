import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from './BrandMark';

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'signup';
  onClose: () => void;
  onSuccess?: () => void;
}

export function AuthModal({
  isOpen,
  initialMode = 'login',
  onClose,
  onSuccess,
}: AuthModalProps) {
  const { signInWithGoogle, signInWithGoogleRedirect, signInWithEmail, signUpWithEmail } =
    useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await signInWithGoogle();
      onSuccess?.();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Sign-in window was closed before completing.');
      } else if (msg.includes('auth/popup-blocked')) {
        setNotice('Opening full-page Google Sign-In redirect...');
        await signInWithGoogleRedirect().catch(() => {
          setError('Sign-in popup was blocked. Click "Use Redirect Sign-In" below or allow popups.');
        });
      } else if (msg.includes('auth/network-request-failed')) {
        setError(
          'Network connection to sign-in servers failed. Check your internet connection or temporarily disable strict trackers/VPN and retry.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleRedirect = async () => {
    setError(null);
    setNotice('Redirecting to Google Sign-In...');
    setLoading(true);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Google redirect sign-in.');
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    if (mode === 'signup' && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(name, email, password);
        setNotice(
          'Account created. Please check your inbox and click the verification link before signing in.'
        );
      } else {
        await signInWithEmail(email, password);
        onSuccess?.();
        onClose();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('auth/operation-not-allowed')) {
        setError(
          'Email/Password sign-in is not enabled in Firebase Console yet. Enable it under Authentication > Sign-in method, or sign in immediately with Google above.'
        );
      } else if (msg.includes('auth/invalid-credential')) {
        setError('Incorrect email or password.');
      } else if (msg.includes('auth/email-already-in-use')) {
        setError('An account already exists with this email. Try logging in instead.');
      } else if (msg.includes('auth/network-request-failed')) {
        setError(
          'Network connection to authentication servers failed. Please check your connection or retry in a few seconds.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#101629]/70 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#172038] border border-[#101629]/12 dark:border-white/14 rounded-2xl p-6 sm:p-8 shadow-2xl relative my-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute top-4 right-4 p-2 rounded-lg text-[#525E7A] hover:text-[#101629] dark:text-[#A4ADC2] dark:hover:text-white hover:bg-[#E8ECF5] dark:hover:bg-[#202B42] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="mb-6">
          <BrandMark showTagline />
          <h2
            id="auth-modal-title"
            className="mt-4 text-2xl font-bold tracking-tight text-[#101629] dark:text-white"
          >
            {mode === 'login' ? 'Sign in to M2M AI' : 'Create your M2M AI account'}
          </h2>
          <p className="mt-1 text-sm text-[#525E7A] dark:text-[#A4ADC2]">
            Save your conversation history, track usage, and unlock all 18 workspaces.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGoogle}
          disabled={loading}
          className="w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-[#F6F8FC] dark:bg-[#202B42] text-[#101629] dark:text-white text-sm font-semibold hover:bg-[#E8ECF5] dark:hover:bg-[#202B42]/80 transition-colors disabled:opacity-60"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="mt-2 text-center">
          <button
            type="button"
            onClick={handleGoogleRedirect}
            disabled={loading}
            className="text-[11px] font-medium text-[#8055F7] dark:text-[#16C7DF] hover:underline disabled:opacity-50"
          >
            Popup blocked on mobile or browser? Use Redirect Sign-In
          </button>
        </div>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#101629]/10 dark:bg-white/10" />
          <span className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">or with email</span>
          <div className="h-px flex-1 bg-[#101629]/10 dark:bg-white/10" />
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#E8ECF5] dark:bg-[#101629] rounded-xl mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              mode === 'login'
                ? 'bg-white dark:bg-[#202B42] text-[#101629] dark:text-white shadow-xs'
                : 'text-[#525E7A] dark:text-[#A4ADC2]'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              mode === 'signup'
                ? 'bg-white dark:bg-[#202B42] text-[#101629] dark:text-white shadow-xs'
                : 'text-[#525E7A] dark:text-[#A4ADC2]'
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2] mb-1">
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Rahul Sharma"
                maxLength={120}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2] mb-1">
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              maxLength={200}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#525E7A] dark:text-[#A4ADC2] mb-1">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              required
              minLength={6}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8055F7]"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl m2m-gradient-primary text-white text-sm font-semibold hover:opacity-95 transition-opacity disabled:opacity-60 shadow-sm"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
