"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

type CursorMode = "default" | "interactive" | "text";

const INTERACTIVE_SELECTOR = [
  "a[href]",
  "button",
  '[role="button"]',
  "summary",
  "label[for]",
  'input[type="button"]',
  'input[type="submit"]',
  'input[type="reset"]',
  'input[type="checkbox"]',
  'input[type="radio"]',
  '[data-cursor="interactive"]',
].join(", ");

const TEXT_INPUT_SELECTOR = [
  'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"])',
  "textarea",
  "select",
  '[contenteditable="true"]',
  '[contenteditable=""]',
].join(", ");

function isTextSelectionTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(TEXT_INPUT_SELECTOR)) return true;
  if (typeof window !== "undefined") {
    const computed = window.getComputedStyle(target).cursor;
    if (computed === "text" || computed === "vertical-text") return true;
  }
  return false;
}

function findInteractiveTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const match = target.closest(INTERACTIVE_SELECTOR);
  if (!(match instanceof HTMLElement)) return null;
  if (match.matches(":disabled") || match.getAttribute("aria-disabled") === "true") {
    return null;
  }
  return match;
}

/**
 * Global futuristic electric-blue & cyan pointer follower:
 * - Enabled only on fine-pointer hover devices without prefers-reduced-motion
 * - Driven by requestAnimationFrame + direct DOM transforms (zero mousemove React re-renders)
 * - Auto-hides on text inputs/selection and touch input; never intercepts pointer events
 */
export function CustomCursor() {
  const pathname = usePathname();
  const [enabled, setEnabled] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const rippleRef = useRef<HTMLDivElement>(null);

  const stateRef = useRef({
    targetX: -100,
    targetY: -100,
    ringX: -100,
    ringY: -100,
    visible: false,
    pressed: false,
    mode: "default" as CursorMode,
    rafId: 0,
    running: false,
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const finePointer = window.matchMedia("(pointer: fine) and (hover: hover)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const syncCapability = () => {
      setEnabled(finePointer.matches && !reducedMotion.matches);
    };

    syncCapability();
    finePointer.addEventListener?.("change", syncCapability);
    reducedMotion.addEventListener?.("change", syncCapability);
    return () => {
      finePointer.removeEventListener?.("change", syncCapability);
      reducedMotion.removeEventListener?.("change", syncCapability);
    };
  }, []);

  useEffect(() => {
    const s = stateRef.current;
    s.mode = "default";
    s.pressed = false;
    if (rootRef.current) {
      rootRef.current.dataset.cursorMode = "default";
      rootRef.current.dataset.cursorPressed = "false";
    }
  }, [pathname]);

  useEffect(() => {
    if (!enabled) return;

    const s = stateRef.current;

    const applyModeAndVisibility = () => {
      const root = rootRef.current;
      if (!root) return;
      root.dataset.cursorVisible = s.visible ? "true" : "false";
      root.dataset.cursorMode = s.mode;
      root.dataset.cursorPressed = s.pressed ? "true" : "false";
    };

    const tick = () => {
      const dot = dotRef.current;
      const ring = ringRef.current;
      if (!dot || !ring) {
        s.running = false;
        return;
      }

      const dx = s.targetX - s.ringX;
      const dy = s.targetY - s.ringY;
      s.ringX += dx * 0.2;
      s.ringY += dy * 0.2;

      dot.style.transform = `translate3d(${s.targetX}px, ${s.targetY}px, 0) translate(-50%, -50%)`;
      const scale = s.pressed ? 0.84 : s.mode === "interactive" ? 1.42 : 1;
      ring.style.transform = `translate3d(${s.ringX}px, ${s.ringY}px, 0) translate(-50%, -50%) scale(${scale})`;

      if (Math.abs(dx) > 0.15 || Math.abs(dy) > 0.15) {
        s.rafId = window.requestAnimationFrame(tick);
      } else {
        s.ringX = s.targetX;
        s.ringY = s.targetY;
        ring.style.transform = `translate3d(${s.ringX}px, ${s.ringY}px, 0) translate(-50%, -50%) scale(${scale})`;
        s.running = false;
      }
    };

    const scheduleFrame = () => {
      if (!s.running) {
        s.running = true;
        s.rafId = window.requestAnimationFrame(tick);
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      let nextX = e.clientX;
      let nextY = e.clientY;

      if (isTextSelectionTarget(e.target)) {
        s.mode = "text";
      } else {
        const interactive = findInteractiveTarget(e.target);
        if (interactive) {
          s.mode = "interactive";
          const rect = interactive.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const centerX = rect.left + rect.width / 2;
            const centerY = rect.top + rect.height / 2;
            const pullX = Math.max(-5, Math.min(5, (centerX - e.clientX) * 0.14));
            const pullY = Math.max(-5, Math.min(5, (centerY - e.clientY) * 0.14));
            nextX += pullX;
            nextY += pullY;
          }
        } else {
          s.mode = "default";
        }
      }

      if (!s.visible) {
        s.ringX = nextX;
        s.ringY = nextY;
      }
      s.targetX = nextX;
      s.targetY = nextY;
      s.visible = true;
      applyModeAndVisibility();
      scheduleFrame();
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || s.mode === "text") return;
      s.pressed = true;
      applyModeAndVisibility();
      scheduleFrame();

      const ripple = rippleRef.current;
      if (ripple) {
        ripple.style.left = `${e.clientX}px`;
        ripple.style.top = `${e.clientY}px`;
        ripple.classList.remove("pulsecamp-cursor-ripple-active");
        void ripple.offsetWidth;
        ripple.classList.add("pulsecamp-cursor-ripple-active");
      }
    };

    const onMouseUp = () => {
      if (!s.pressed) return;
      s.pressed = false;
      applyModeAndVisibility();
      scheduleFrame();
    };

    const onHide = () => {
      s.visible = false;
      s.pressed = false;
      applyModeAndVisibility();
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("mousedown", onMouseDown, { passive: true });
    window.addEventListener("mouseup", onMouseUp, { passive: true });
    window.addEventListener("touchstart", onHide, { passive: true });
    document.addEventListener("mouseleave", onHide);
    window.addEventListener("blur", onHide);

    return () => {
      if (s.rafId) {
        window.cancelAnimationFrame(s.rafId);
      }
      s.running = false;
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("touchstart", onHide);
      document.removeEventListener("mouseleave", onHide);
      window.removeEventListener("blur", onHide);
    };
  }, [enabled]);

  if (!enabled) {
    return null;
  }

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      data-testid="custom-cursor"
      data-cursor-visible="false"
      data-cursor-mode="default"
      data-cursor-pressed="false"
      className="pulsecamp-cursor-layer pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
    >
      <div
        ref={ringRef}
        data-testid="custom-cursor-ring"
        className="pulsecamp-cursor-ring"
      />
      <div
        ref={dotRef}
        data-testid="custom-cursor-dot"
        className="pulsecamp-cursor-dot"
      />
      <div
        ref={rippleRef}
        data-testid="custom-cursor-ripple"
        className="pulsecamp-cursor-ripple"
      />
    </div>
  );
}
