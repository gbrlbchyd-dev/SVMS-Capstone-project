import React from "react";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Prevents uncaught render/filter exceptions in any module from blanking out
 * the entire Electron/browser viewport, and offers recovery actions.
 */
export default class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: "",
    };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage:
        error instanceof Error && error.message
          ? error.message
          : "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error("[SVMS ErrorBoundary] Caught runtime UI error:", error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: "" });
  };

  private handleReturnHome = () => {
    this.setState({ hasError: false, errorMessage: "" });
    if (typeof window !== "undefined") {
      if (window.location.protocol === "file:") {
        window.location.hash = "#/dash";
      } else {
        window.location.assign("/dash");
      }
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          background: "#f8faf9",
          color: "#0f172a",
          fontFamily: "var(--font-sans, Inter, system-ui, sans-serif)",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: 480,
            background: "#ffffff",
            border: "1px solid #e2ece6",
            borderRadius: 12,
            padding: 24,
            boxShadow: "0 12px 32px rgba(15, 23, 42, 0.08)",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: "#fef2f2",
                color: "#b91c1c",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <AlertTriangle size={18} aria-hidden="true" />
            </span>
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#0f172a" }}>
                Something interrupted this module view
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "#64748b" }}>
                SVMS recovered from a display error instead of showing a blank screen.
              </p>
            </div>
          </div>

          <div
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              fontSize: 12,
              color: "#475569",
              fontFamily: "var(--font-mono, monospace)",
              wordBreak: "break-word",
            }}
          >
            {this.state.errorMessage}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={this.handleReturnHome}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                height: 34,
                padding: "0 12px",
                borderRadius: 8,
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                color: "#334155",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Home size={14} aria-hidden="true" />
              <span>Dashboard</span>
            </button>
            <button
              type="button"
              onClick={this.handleRetry}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                height: 34,
                padding: "0 14px",
                borderRadius: 8,
                border: "none",
                background: "#12472d",
                color: "#ffffff",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Try Again</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
