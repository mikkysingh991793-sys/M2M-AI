import React from 'react';
import { isDynamicImportError, triggerGuardedReload } from '../lib/lazyWithRetry';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isModuleError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '', isModuleError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const isModuleError = isDynamicImportError(error);
    return {
      hasError: true,
      isModuleError,
      errorMessage: isModuleError
        ? 'A newer version of this workspace is available or the connection was interrupted. Please reload to continue.'
        : error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    if (isDynamicImportError(error)) {
      triggerGuardedReload();
    }
  }

  handleReload = () => {
    try {
      window.sessionStorage.removeItem('m2m_chunk_reload_at');
      if ('caches' in window) {
        void window.caches
          .keys()
          .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
          .catch(() => {})
          .finally(() => window.location.reload());
        return;
      }
    } catch {
      // Fall through to standard reload
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
          <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {this.state.isModuleError ? 'Workspace Update Ready' : 'Something went wrong'}
            </h1>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 px-4 py-2 text-sm font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition-colors"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
