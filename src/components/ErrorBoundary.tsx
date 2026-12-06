import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import type { FirestoreErrorInfo } from '../lib/firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  headline: string;
  detail: string;
}

function parseErrorMessage(error: Error): { headline: string; detail: string } {
  const raw = error.message || '';
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string' && parsed.operationType) {
      if (parsed.error.toLowerCase().includes('permission') || parsed.error.includes('PERMISSION_DENIED')) {
        return {
          headline: 'Firebase access permission error',
          detail:
            'Aapka Google account verify aur signed-in hona zaroori hai. Dobara sign in karke try karein.',
        };
      }
      if (parsed.error.toLowerCase().includes('quota') || parsed.error.includes('RESOURCE_EXHAUSTED')) {
        return {
          headline: 'Firestore daily quota reached',
          detail:
            'Cloud database ki limit poori ho gayi hai. Thodi der baad dobara try karein.',
        };
      }
      return {
        headline: 'Cloud sync error',
        detail: parsed.error,
      };
    }
  } catch {
    // non-JSON runtime error
  }

  return {
    headline: 'GoldenHour mein technical error aaya',
    detail: raw || 'App reload karke dobara koshish karein.',
  };
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    headline: '',
    detail: '',
  };

  static getDerivedStateFromError(error: Error): State {
    const parsed = parseErrorMessage(error);
    return {
      hasError: true,
      headline: parsed.headline,
      detail: parsed.detail,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('GoldenHour ErrorBoundary caught:', error, info);
  }

  private handleReset = () => {
    this.setState({ hasError: false, headline: '', detail: '' });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-[#0B0F14] text-[#F3F6FA] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#131A22] border border-red-500/35 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-lg font-bold">{this.state.headline}</h1>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">{this.state.detail}</p>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={this.handleReset}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Dobara try karo</span>
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-slate-200 border border-white/15 font-semibold text-sm transition-colors"
              >
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
