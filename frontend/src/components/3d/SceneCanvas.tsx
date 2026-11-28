"use client";

import type { ReactNode } from "react";
import { ResponsiveCanvas } from "@/components/3d/core/ResponsiveCanvas";

interface SceneCanvasProps {
  children?: ReactNode;
  className?: string;
}

/**
 * Backwards-compatible wrapper around ResponsiveCanvas.
 */
export function SceneCanvas({ children, className }: SceneCanvasProps) {
  return <ResponsiveCanvas className={className}>{() => children}</ResponsiveCanvas>;
}
