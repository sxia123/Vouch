import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';
import { DEMO_STORAGE_KEY, LIVE_STORAGE_KEY, MODE_STORAGE_KEY } from '../lib/storage';
import { VouchLogoMark } from './VouchLogo';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'An unexpected error interrupted this view.';
    return {
      hasError: true,
      message,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Vouch ErrorBoundary caught an error:', error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetCache = (): void => {
    try {
      window.localStorage.removeItem(DEMO_STORAGE_KEY);
      window.localStorage.removeItem(LIVE_STORAGE_KEY);
      window.localStorage.removeItem(MODE_STORAGE_KEY);
      window.localStorage.removeItem('vouch_cloud_squad_id_v1');
      window.localStorage.removeItem('vouch_custom_subjects_v1');
    } catch {
      // Ignore storage access errors during recovery
    }
    try {
      window.sessionStorage.removeItem('vouch_app_opened_at_demo_v1');
      window.sessionStorage.removeItem('vouch_app_opened_at_live_v1');
      window.sessionStorage.removeItem('vouch_block_planned_at_demo_v1');
      window.sessionStorage.removeItem('vouch_block_planned_at_live_v1');
    } catch {
      // Ignore sessionStorage access errors during recovery
    }
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="bg-canvas text-primary flex min-h-screen items-center justify-center p-4">
        <div className="bg-surface border-hairline w-full max-w-[420px] rounded-2xl border p-6 text-center sm:p-8 animate-fade-up">
          <div className="mx-auto flex w-fit items-center justify-center">
            <VouchLogoMark size={48} />
          </div>

          <div className="bg-elevated border-hairline mx-auto mt-6 flex h-12 w-12 items-center justify-center rounded-full border text-zinc-600 dark:text-zinc-300">
            <AlertTriangle className="h-5 w-5" />
          </div>

          <h1 className="font-display text-primary mt-4 text-xl font-extrabold tracking-[-0.03em]">
            Something went sideways
          </h1>
          <p className="text-secondary mt-2 text-xs leading-[1.55]">
            Vouch hit an unexpected snag while rendering your squad feed. You can reload safely or
            clear local browser cache to start fresh.
          </p>

          {this.state.message && (
            <p className="bg-elevated border-hairline text-muted mt-4 truncate rounded-xl border px-3 py-2 font-mono text-[11px]">
              {this.state.message}
            </p>
          )}

          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={this.handleReload}
              className="ig-btn-gradient inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition duration-150 ease-out hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-[0.98]"
            >
              <RotateCcw className="h-4 w-4" />
              Reload App
            </button>
            <button
              type="button"
              onClick={this.handleResetCache}
              className="border-hairline bg-elevated text-primary inline-flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition duration-150 ease-out hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-[0.98]"
            >
              <Trash2 className="h-4 w-4 text-rose-500" />
              Reset Local Cache
            </button>
          </div>
        </div>
      </div>
    );
  }
}
