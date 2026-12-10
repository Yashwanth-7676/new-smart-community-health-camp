"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Info, AlertTriangle, X, AlertCircle } from "lucide-react";
import { cn } from "@/components/ui/cn";

export type ToastTone = "info" | "success" | "warning" | "error";

interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastMessage, "id">) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_MAP: Record<ToastTone, { border: string; Icon: typeof Info; color: string }> =
  {
    info: {
      border: "border-brand-turquoise/40",
      Icon: Info,
      color: "text-brand-turquoise",
    },
    success: {
      border: "border-emerald-300",
      Icon: CheckCircle2,
      color: "text-emerald-600",
    },
    warning: {
      border: "border-amber-300",
      Icon: AlertTriangle,
      color: "text-amber-600",
    },
    error: {
      border: "border-red-300",
      Icon: AlertCircle,
      color: "text-red-600",
    },
  };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastMessage, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      setTimeout(() => dismiss(id), 4200);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        role="status"
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      >
        <AnimatePresence>
          {toasts.map((t) => {
            const { border, Icon, color } = TONE_MAP[t.tone];
            return (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                transition={{ duration: 0.22 }}
                className={cn(
                  "pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-4 shadow-teal-md",
                  border
                )}
              >
                <Icon
                  className={cn("mt-0.5 h-5 w-5 shrink-0", color)}
                  aria-hidden="true"
                />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-ink-primary">{t.title}</p>
                  {t.description ? (
                    <p className="mt-0.5 text-xs text-ink-secondary">{t.description}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(t.id)}
                  aria-label="Dismiss notification"
                  className="rounded-lg p-1 text-ink-muted transition hover:bg-mint-surface hover:text-forest-teal"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}
