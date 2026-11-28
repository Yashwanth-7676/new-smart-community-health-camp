"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { Fallback3DVisual } from "@/components/3d/core/Fallback3DVisual";

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
}

export class SceneErrorBoundary extends Component<Props, State> {
  public state: State = { hasError: false };

  public static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("3D Scene boundary caught error:", error, info);
  }

  private handleReset = () => {
    this.setState({ hasError: false });
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback !== undefined) {
        return this.props.fallback;
      }

      return (
        <Fallback3DVisual
          title={this.props.fallbackTitle ?? "3D Viewport Recovered"}
          subtitle="WebGL encountered a graphics driver interruption. You can retry 3D rendering or continue using standard controls."
          onRetry={this.handleReset}
        />
      );
    }

    return this.props.children;
  }
}
