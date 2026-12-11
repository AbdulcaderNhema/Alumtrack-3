import React, { type ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** Reset error when this key changes. */
  resetKey?: unknown;
  onReset?: () => void;
  fallbackTitle?: string;
};

type State = { error: Error | null };

/** Isolate a render failure inside one card/modal; never crash the whole page. */
export class AdminRenderBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("[render-boundary] Render failed:", error, info);
  }

  componentDidUpdate(prevProps: Props): void {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          <p className="font-semibold">{this.props.fallbackTitle ?? "Could not render this record."}</p>
          <p className="mt-1 text-xs opacity-80">{String(this.state.error?.message ?? "")}</p>
          {this.props.onReset && (
            <button
              type="button"
              onClick={() => { this.setState({ error: null }); this.props.onReset?.(); }}
              className="mt-3 rounded-md border border-red-300 px-3 py-1.5 text-xs font-semibold hover:bg-red-100"
            >
              Close
            </button>
          )}
        </div>
      );
    }
    return this.props.children;
  }
}
