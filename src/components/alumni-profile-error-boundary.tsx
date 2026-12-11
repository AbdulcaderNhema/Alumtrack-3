import { Component, type ErrorInfo, type ReactNode } from "react";

import { Modal } from "@/components/modal";

type Props = {
  children: ReactNode;
  /** Reset a caught render error when another alumni record is opened. */
  resetKey?: unknown;
  onReset?: () => void;
};

type State = { hasError: boolean; error: unknown };

function renderedErrorMessage(error: unknown): string {
  try {
    if (error instanceof Error) return error.message || "Unknown render error";
    return String(error ?? "");
  } catch {
    return "";
  }
}

/** Dedicated boundary: malformed or unexpected alumni data cannot crash /admin/alumni. */
export class AlumniProfileDetailsErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, error };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error("[alumni-profile-details] Render failed:", error, info);
  }

  override componentDidUpdate(prevProps: Props): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  private reset = (): void => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <Modal title="Alumni Profile Details" onClose={this.reset}>
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800"
          >
            <p className="font-semibold">Could not render this alumni record.</p>
            <p className="mt-1 text-xs opacity-80">{renderedErrorMessage(this.state.error)}</p>
            <button
              type="button"
              onClick={this.reset}
              className="mt-3 rounded-md border border-red-300 px-3 py-1.5 text-xs font-semibold hover:bg-red-100"
            >
              Close
            </button>
          </div>
        </Modal>
      );
    }
    return this.props.children;
  }
}
