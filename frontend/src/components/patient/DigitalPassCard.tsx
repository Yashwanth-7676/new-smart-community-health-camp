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
  ShieldCheck,
  Ticket,
} from "lucide-react";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { ConfirmDialog, Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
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
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [regenConfirmOpen, setRegenConfirmOpen] = useState(false);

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

  return (
    <>
      <GlassCard className="overflow-hidden border border-neon-cyan/30 bg-gradient-to-br from-[#080D18] via-[#0D1626] to-[#112236] p-0 shadow-glass">
        {/* Top Ticket Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-electric-blue/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-neon-cyan/40 bg-neon-cyan/15 text-neon-cyan">
              <Ticket className="h-5 w-5" />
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
          </div>
        </div>

        <div className="grid gap-6 p-6 md:grid-cols-12">
          {/* Left: Non-clinical Ticket Details */}
          <div className="space-y-4 md:col-span-7">
            <div className="grid gap-3 rounded-2xl border border-white/10 bg-obsidian/70 p-4 sm:grid-cols-2">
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
                  <strong className="text-ink-primary">{passData.location_name}</strong> —{" "}
                  {passData.address_line}, {passData.city}
                </span>
              </p>
              <p className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-clinical-emerald" />
                <span>{passData.entry_instructions}</span>
              </p>
            </div>

            {/* Check-In & Queue Banner */}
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
              <div className="rounded-xl border border-white/10 bg-obsidian/50 px-3.5 py-2.5 text-xs text-ink-muted">
                Pass valid until{" "}
                <span className="text-ink-secondary">
                  {new Date(passData.expires_at).toLocaleString()}
                </span>
                . Contains zero clinical or personal contact details.
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-2 pt-1 print:hidden">
              <Button
                size="sm"
                variant="outline"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => void loadPass()}
              >
                Refresh Status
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
          </div>

          {/* Right: High-Contrast QR Matrix */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-obsidian/60 p-5 md:col-span-5">
            {qrDataUrl &&
            passData.status !== "REVOKED" &&
            passData.status !== "EXPIRED" ? (
              <div className="flex flex-col items-center">
                <div className="rounded-2xl bg-white p-3.5 shadow-lg">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt={`QR Pass ${passData.pass_code}`}
                    className="h-48 w-48 select-none object-contain"
                  />
                </div>
                <p className="mt-3 flex items-center gap-1.5 font-mono text-xs text-ink-secondary">
                  <QrCode className="h-3.5 w-3.5 text-neon-cyan" />
                  <span>{passData.pass_code}</span>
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
      </GlassCard>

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
