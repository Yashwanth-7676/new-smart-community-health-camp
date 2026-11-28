"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { GlassCard, type GlassCardVariant } from "@/components/ui/GlassCard";
import { cn } from "@/components/ui/cn";

interface TiltCardProps {
  children: ReactNode;
  variant?: GlassCardVariant;
  maxTiltDeg?: number;
  className?: string;
}

/**
 * Interactive 3D perspective card with subtle pointer specular sheen.
 * Automatically disables tilt for coarse pointers and `prefers-reduced-motion`
 * while preserving layout stability (zero CLS).
 */
export function TiltCard({
  children,
  variant = "interactive",
  maxTiltDeg = 5.5,
  className,
}: TiltCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [tiltEnabled, setTiltEnabled] = useState(false);
  const [tiltStyle, setTiltStyle] = useState({
    rx: 0,
    ry: 0,
    gx: 50,
    gy: 50,
    active: false,
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    setTiltEnabled(!reduced && finePointer);
  }, []);

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!tiltEnabled || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 2 * maxTiltDeg;
    const rx = (0.5 - py) * 2 * maxTiltDeg;
    setTiltStyle({
      rx,
      ry,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
      active: true,
    });
  };

  const handleMouseLeave = () => {
    if (!tiltEnabled) return;
    setTiltStyle((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={
        tiltEnabled
          ? {
              transform: tiltStyle.active
                ? `perspective(900px) rotateX(${tiltStyle.rx.toFixed(2)}deg) rotateY(${tiltStyle.ry.toFixed(2)}deg)`
                : "perspective(900px) rotateX(0deg) rotateY(0deg)",
              transition: tiltStyle.active
                ? "transform 120ms ease-out"
                : "transform 360ms cubic-bezier(0.22, 1, 0.36, 1)",
              willChange: tiltStyle.active ? "transform" : "auto",
            }
          : undefined
      }
      className="relative h-full"
    >
      <GlassCard variant={variant} className={cn("relative overflow-hidden", className)}>
        {tiltEnabled && tiltStyle.active ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-200"
            style={{
              background: `radial-gradient(280px circle at ${tiltStyle.gx}% ${tiltStyle.gy}%, rgba(0, 217, 255, 0.14), transparent 70%)`,
            }}
          />
        ) : null}
        {children}
      </GlassCard>
    </div>
  );
}
