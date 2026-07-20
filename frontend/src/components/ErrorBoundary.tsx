import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ShieldAlert, RefreshCw } from 'lucide-react';

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error in react tree:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-slate-900 text-white">
          <div className="glass-panel p-8 rounded-2xl max-w-md w-full text-center space-y-6 border border-rose-500/20 bg-rose-950/10">
            <ShieldAlert className="h-16 w-16 mx-auto text-rose-500 animate-pulse" />
            <div className="space-y-2">
              <h2 className="text-2xl font-bold tracking-tight">予期しないエラーが発生しました</h2>
              <p className="text-sm text-slate-400 leading-normal">
                画面のレンダリング中にエラーが発生しました。一時的な問題の可能性があります。
              </p>
            </div>
            {this.state.error && (
              <div className="p-3 bg-black/40 border border-border/40 rounded-xl text-left font-mono text-xs max-h-32 overflow-y-auto text-rose-300">
                {this.state.error.toString()}
              </div>
            )}
            <button
              onClick={this.handleReload}
              className="w-full flex items-center justify-center gap-2 py-3 text-sm font-bold gradient-bg rounded-xl hover:opacity-90 transition-all cursor-pointer shadow-lg shadow-primary/20"
            >
              <RefreshCw className="h-4 w-4" />
              <span>画面をリロードする</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
