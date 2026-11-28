"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  MapPin,
  Maximize2,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { ConfirmDialog, Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { TiltCard } from "@/components/ui/TiltCard";
import { cn } from "@/components/ui/cn";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchPatientDigitalPass,
  generatePatientDigitalPass,
} from "@/services/checkin.service";
import type {
  CampPassStatus,
  CampQueueStatus,
  PatientDigitalPassResponse,
} from "@/types/checkin";

const PASS_STATUS_TONE: Record<CampPassStatus, BadgeTone> = {
  ACTIVE: "cyan",
  USED: "emerald",
  REVOKED: "crimson",
  EXPIRED: "amber",
};

const QUEUE_STATUS_TONE: Record<CampQueueStatus, BadgeTone> = {
  REGISTERED: "neutral",
  CHECKED_IN: "cyan",
  WAITING: "amber",
  IN_SERVICE: "blue",
  COMPLETED: "emerald",
  CANCELLED: "crimson",
};

export function DigitalPassCard({ registrationId }: { registrationId: string }) {
  const { pushToast } = useToast();
  const [passData, setPassData] = useState<PatientDigitalPassResponse | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [regenConfirmOpen, setRegenConfirmOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(q.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    q.addEventListener("change", onChange);
    return () => q.removeEventListener("change", onChange);
  }, []);

  const loadPass = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchPatientDigitalPass(registrationId);
      setPassData(res);
      if (res.qr_payload) {
        const url = await QRCode.toDataURL(res.qr_payload, {
          width: 320,
          margin: 2,
          color: {
            dark: "#080D18",
            light: "#FFFFFF",
          },
          errorCorrectionLevel: "M",
        });
        setQrDataUrl(url);
      } else {
        setQrDataUrl(null);
      }
    } catch (err) {
      pushToast({
        title: "Could not load Digital Pass",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast, registrationId]);

  useEffect(() => {
    void loadPass();
  }, [loadPass]);

  const handleRegenerate = async () => {
    setBusy(true);
    try {
      const updated = await generatePatientDigitalPass(registrationId, true);
      setPassData(updated);
      if (updated.qr_payload) {
        const url = await QRCode.toDataURL(updated.qr_payload, {
          width: 320,
          margin: 2,
          color: { dark: "#080D18", light: "#FFFFFF" },
          errorCorrectionLevel: "M",
        });
        setQrDataUrl(url);
      }
      pushToast({
        title: "QR Pass Regenerated",
        description: "Previous pass token has been revoked immediately.",
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Regeneration blocked",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = () => {
    if (!qrDataUrl || !passData) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `${passData.registration_code}-${passData.pass_code}.png`;
    link.click();
  };

  const handlePrint = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  if (loading) {
    return (
      <GlassCard className="flex min-h-[280px] items-center justify-center p-8">
        <Spinner size="lg" />
      </GlassCard>
    );
  }

  if (!passData) {
    return (
      <GlassCard className="p-6 text-sm text-ink-secondary">
        Digital pass is not available for this registration.
      </GlassCard>
    );
  }

  const isCheckedIn =
    passData.registration_status === "ATTENDED" || Boolean(passData.checked_in_at);

  const canScanQr =
    Boolean(qrDataUrl) && passData.status !== "REVOKED" && passData.status !== "EXPIRED";

  return (
    <>
      <TiltCard
        variant="floating"
        maxTiltDeg={4.5}
        className="overflow-hidden border border-neon-cyan/30 bg-gradient-to-br from-[#080D18] via-[#0D1626] to-[#112236] p-0 shadow-glass"
      >
        {/* Persistent Top Ticket Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-electric-blue/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-neon-cyan/40 bg-neon-cyan/15 text-neon-cyan">
              <Ticket className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-neon-cyan">
                Digital Health Camp Entry Pass
              </p>
              <h2 className="font-display text-lg font-bold text-ink-primary">
                {passData.camp_title}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge
              label={`Pass: ${passData.status}`}
              tone={PASS_STATUS_TONE[passData.status]}
              dot
            />
            <Badge
              label={`Queue: ${passData.queue_status}`}
              tone={QUEUE_STATUS_TONE[passData.queue_status]}
            />
            <button
              type="button"
              aria-pressed={flipped}
              onClick={() => setFlipped((f) => !f)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-neon-cyan/40 bg-neon-cyan/10 px-3 text-xs font-semibold text-neon-cyan transition hover:bg-neon-cyan/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan print:hidden"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{flipped ? "Show Pass Front" : "Flip to QR Back"}</span>
            </button>
          </div>
        </div>

        {/* Two-Sided Flipping Stage (Front: Camp, Date, Status | Back: QR Matrix) */}
        <div
          className="relative px-6 py-6"
          style={reducedMotion ? undefined : { perspective: "1200px" }}
        >
          <div
            className={cn(
              "grid transition-transform duration-500 ease-premium motion-reduce:transition-none",
              "print:transform-none"
            )}
            style={
              reducedMotion
                ? undefined
                : {
                    transformStyle: "preserve-3d",
                    transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)",
                  }
            }
          >
            {/* FRONT FACE: Camp, Date, Venue, Check-In Status */}
            <div
              className={cn(
                "[grid-area:1/1] space-y-4 transition-opacity duration-200 motion-reduce:transition-none",
                flipped &&
                  "pointer-events-none select-none opacity-0 print:pointer-events-auto print:opacity-100"
              )}
              style={
                reducedMotion
                  ? undefined
                  : {
                      backfaceVisibility: "hidden",
                    }
              }
            >
              <div className="grid gap-3 rounded-2xl border border-white/10 bg-obsidian/75 p-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                    Registration Ref
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-neon-cyan">
                    {passData.registration_code}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                    Pass ID
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold text-ink-primary">
                    {passData.pass_code}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                    Camp Schedule
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-primary">
                    <CalendarClock className="h-3.5 w-3.5 text-electric-blue" />
                    {new Date(passData.camp_start).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                    Reporting Time
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-primary">
                    <Clock className="h-3.5 w-3.5 text-neon-cyan" />
                    {new Date(passData.reporting_time).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-xs text-ink-secondary">
                <p className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-neon-cyan" />
                  <span>
                    <strong className="text-ink-primary">{passData.location_name}</strong>{" "}
                    — {passData.address_line}, {passData.city}
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-clinical-emerald" />
                  <span>{passData.entry_instructions}</span>
                </p>
              </div>

              {isCheckedIn ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-clinical-emerald/40 bg-clinical-emerald/15 p-3.5">
                  <div className="flex items-center gap-2.5 text-xs text-emerald-200">
                    <CheckCircle2 className="h-5 w-5 text-clinical-emerald" />
                    <div>
                      <p className="font-semibold text-ink-primary">
                        Checked In Successfully
                      </p>
                      <p>
                        {passData.checked_in_at
                          ? new Date(passData.checked_in_at).toLocaleString()
                          : "Verified at entrance"}
                      </p>
                    </div>
                  </div>
                  {passData.queue_number ? (
                    <div className="rounded-lg border border-neon-cyan/40 bg-obsidian px-3 py-1.5 text-center">
                      <p className="text-[10px] uppercase tracking-wider text-ink-muted">
                        Queue Token
                      </p>
                      <p className="font-mono text-base font-bold text-neon-cyan">
                        {passData.queue_number}
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-obsidian/55 px-3.5 py-2.5 text-xs text-ink-muted">
                  <span>
                    Pass valid until{" "}
                    <span className="text-ink-secondary">
                      {new Date(passData.expires_at).toLocaleString()}
                    </span>
                    . Zero clinical or contact data stored inside QR token.
                  </span>
                  <button
                    type="button"
                    onClick={() => setFlipped(true)}
                    className="inline-flex items-center gap-1 font-semibold text-neon-cyan hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan"
                  >
                    <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reveal QR Side</span>
                  </button>
                </div>
              )}
            </div>

            {/* BACK FACE: High-Contrast Scannable QR Matrix */}
            <div
              className={cn(
                "[grid-area:1/1] flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-obsidian/70 p-5 transition-opacity duration-200 motion-reduce:transition-none",
                !flipped &&
                  "pointer-events-none select-none opacity-0 print:pointer-events-auto print:opacity-100"
              )}
              style={
                reducedMotion
                  ? undefined
                  : {
                      backfaceVisibility: "hidden",
                      transform: "rotateY(180deg)",
                    }
              }
            >
              {canScanQr && qrDataUrl ? (
                <div className="flex flex-col items-center text-center">
                  <div className="rounded-2xl bg-white p-4 shadow-lg">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt={`QR Pass ${passData.pass_code}`}
                      className="h-48 w-48 select-none object-contain"
                    />
                  </div>
                  <p className="mt-3 flex items-center gap-1.5 font-mono text-xs font-semibold text-neon-cyan">
                    <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{passData.pass_code}</span>
                  </p>
                  <p className="mt-1 text-xs text-ink-secondary">
                    Present this QR code to the gate volunteer scanner (
                    {passData.location_name})
                  </p>
                </div>
              ) : (
                <div className="space-y-2 py-8 text-center">
                  <QrCode className="mx-auto h-10 w-10 text-ink-muted" />
                  <p className="text-sm font-semibold text-ink-primary">
                    Pass {passData.status}
                  </p>
                  <p className="max-w-xs text-xs text-ink-secondary">
                    This QR pass cannot be scanned because it is{" "}
                    {passData.status.toLowerCase()}.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Persistent Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-midnight/60 px-6 py-4 print:hidden">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void loadPass()}
            >
              Refresh Status
            </Button>
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RotateCw className="h-3.5 w-3.5" />}
              onClick={() => setFlipped((f) => !f)}
            >
              {flipped ? "Flip to Summary" : "Flip to QR"}
            </Button>
            {qrDataUrl ? (
              <>
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<Maximize2 className="h-3.5 w-3.5" />}
                  onClick={() => setFullscreenOpen(true)}
                >
                  Full-Screen Mobile
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                  onClick={handleDownload}
                >
                  Download QR
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<Printer className="h-3.5 w-3.5" />}
                  onClick={handlePrint}
                >
                  Print Pass
                </Button>
              </>
            ) : null}
          </div>

          {passData.registration_status === "REGISTERED" ? (
            <Button
              size="sm"
              variant="ghost"
              loading={busy}
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() => setRegenConfirmOpen(true)}
            >
              Regenerate Token
            </Button>
          ) : null}
        </div>
      </TiltCard>

      {/* High-Contrast Full-Screen Mobile Pass Modal */}
      <Dialog
        open={fullscreenOpen}
        onClose={() => setFullscreenOpen(false)}
        title={passData.camp_title}
        description={`Ref: ${passData.registration_code} · Pass: ${passData.pass_code}`}
        footer={
          <Button variant="primary" onClick={() => setFullscreenOpen(false)}>
            Close Mobile Pass
          </Button>
        }
      >
        <div className="flex flex-col items-center space-y-4 py-2">
          {qrDataUrl ? (
            <div className="rounded-3xl bg-white p-5 shadow-2xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt={`Mobile Fullscreen QR ${passData.pass_code}`}
                className="h-64 w-64 object-contain"
              />
            </div>
          ) : null}
          <div className="text-center text-xs text-ink-secondary">
            <p className="font-semibold text-ink-primary">
              Hold steady inside volunteer scanner frame
            </p>
            <p className="mt-1">
              {passData.location_name} · Queue:{" "}
              <span className="font-mono text-neon-cyan">
                {passData.queue_number ?? passData.queue_status}
              </span>
            </p>
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={regenConfirmOpen}
        onClose={() => setRegenConfirmOpen(false)}
        onConfirm={() => void handleRegenerate()}
        title="Regenerate QR Pass Token?"
        description="Your current QR pass token will be immediately revoked and will no longer scan at the gate."
        confirmLabel="Regenerate Now"
      />
    </>
  );
}
