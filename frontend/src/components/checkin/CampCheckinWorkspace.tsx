"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import jsQR from "jsqr";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardCheck,
  History,
  KeyRound,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Users,
  WifiOff,
  XCircle,
} from "lucide-react";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { ProgressBar } from "@/components/data-display/ProgressIndicators";
import { Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Tabs } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  commitManualCheckin,
  correctCheckinRecord,
  fetchCheckinAudits,
  fetchCheckinCampChoices,
  fetchCheckinOverview,
  fetchCheckinRecords,
  manualLookupCheckin,
  scanCheckinQr,
  updateQueueStatus,
  validateCheckinQr,
} from "@/services/checkin.service";
import type {
  CampCheckinConfirmation,
  CampCheckinOverviewResponse,
  CampQueueStatus,
  CheckinAuditItem,
  CheckinCampChoiceItem,
  CheckinRecordItem,
  ManualLookupResponse,
} from "@/types/checkin";

interface ScanOutcomeBanner {
  status: "SUCCESS" | "DUPLICATE" | "ERROR";
  title: string;
  detail: string;
  confirmation?: CampCheckinConfirmation | null;
}

const QUEUE_BADGE: Record<CampQueueStatus, BadgeTone> = {
  REGISTERED: "neutral",
  CHECKED_IN: "cyan",
  WAITING: "amber",
  IN_SERVICE: "blue",
  COMPLETED: "emerald",
  CANCELLED: "crimson",
};

export function CampCheckinWorkspace({
  roleScope,
}: {
  roleScope: "VOLUNTEER" | "ORGANIZER" | "ADMIN";
}) {
  const searchParams = useSearchParams();
  const requestedCampId = searchParams.get("campId") ?? "";
  const { pushToast } = useToast();

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [networkErrorBanner, setNetworkErrorBanner] = useState<string | null>(null);

  const [camps, setCamps] = useState<CheckinCampChoiceItem[]>([]);
  const [selectedCampId, setSelectedCampId] = useState(requestedCampId);
  const [overview, setOverview] = useState<CampCheckinOverviewResponse | null>(null);
  const [records, setRecords] = useState<CheckinRecordItem[]>([]);
  const [audits, setAudits] = useState<CheckinAuditItem[]>([]);

  const [loadingCamps, setLoadingCamps] = useState(true);
  const [loadingDash, setLoadingDash] = useState(false);
  const [activeTab, setActiveTab] = useState(
    roleScope === "VOLUNTEER" ? "scanner" : "overview"
  );

  // Camera & QR scanner state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastScannedRef = useRef<{ token: string; time: number } | null>(null);
  const scanBusyRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");

  const [tokenInput, setTokenInput] = useState("");
  const [scanBusy, setScanBusy] = useState(false);
  const [scanBanner, setScanBanner] = useState<ScanOutcomeBanner | null>(null);

  // Manual Lookup Fallback
  const [manualCode, setManualCode] = useState("");
  const [manualResult, setManualResult] = useState<ManualLookupResponse | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);

  // Search / Filter Attendees
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // Attendance Correction Modal (Organizer / Admin)
  const [correctionTarget, setCorrectionTarget] = useState<CheckinRecordItem | null>(
    null
  );
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionBusy, setCorrectionBusy] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setNetworkErrorBanner(null);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setNetworkErrorBanner(
        "Offline mode detected. Check-ins cannot be confirmed without live server verification."
      );
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const loadCamps = useCallback(async () => {
    setLoadingCamps(true);
    try {
      const list = await fetchCheckinCampChoices();
      setCamps(list);
      setNetworkErrorBanner(null);
      setSelectedCampId((prev) => {
        if (requestedCampId && list.some((c) => c.id === requestedCampId)) {
          return requestedCampId;
        }
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id ?? "";
      });
    } catch (err) {
      const msg = extractApiErrorMessage(err);
      if (!navigator.onLine || msg.toLowerCase().includes("fetch")) {
        setNetworkErrorBanner(
          "Connection interrupted while loading camps. Safe read retry available."
        );
      }
      pushToast({ title: "Camp list unavailable", description: msg, tone: "error" });
    } finally {
      setLoadingCamps(false);
    }
  }, [pushToast, requestedCampId]);

  const loadCampDashboard = useCallback(
    async (campId: string) => {
      if (!campId) return;
      setLoadingDash(true);
      try {
        const [ov, recs] = await Promise.all([
          fetchCheckinOverview(campId),
          fetchCheckinRecords(campId, {
            search: searchQuery,
            statusFilter,
          }),
        ]);
        setOverview(ov);
        setRecords(recs);
        setNetworkErrorBanner(null);

        if (roleScope !== "VOLUNTEER") {
          const auditRows = await fetchCheckinAudits(campId);
          setAudits(auditRows);
        }
      } catch (err) {
        const msg = extractApiErrorMessage(err);
        if (!navigator.onLine || msg.toLowerCase().includes("fetch")) {
          setNetworkErrorBanner(
            "Network interruption: showing last loaded counts. Click Retry when connected."
          );
        } else {
          pushToast({
            title: "Dashboard refresh failed",
            description: msg,
            tone: "error",
          });
        }
      } finally {
        setLoadingDash(false);
      }
    },
    [pushToast, roleScope, searchQuery, statusFilter]
  );

  useEffect(() => {
    void loadCamps();
  }, [loadCamps]);

  useEffect(() => {
    if (selectedCampId) {
      void loadCampDashboard(selectedCampId);
    }
  }, [selectedCampId, loadCampDashboard]);

  const processScannedToken = useCallback(
    async (rawToken: string, dryRun = false) => {
      const trimmed = rawToken.trim();
      if (!trimmed || !selectedCampId) return;

      if (!navigator.onLine || !isOnline) {
        setScanBanner({
          status: "ERROR",
          title: "Offline — Server Verification Required",
          detail:
            "Check-in cannot be verified or saved locally while offline. Reconnect to validate and record attendance.",
        });
        return;
      }

      // Duplicate rapid-scan debounce (3s cooldown)
      const nowMs = Date.now();
      if (
        !dryRun &&
        lastScannedRef.current &&
        lastScannedRef.current.token === trimmed &&
        nowMs - lastScannedRef.current.time < 3000
      ) {
        return;
      }
      if (scanBusyRef.current) return;

      scanBusyRef.current = true;
      setScanBusy(true);
      try {
        if (dryRun) {
          const v = await validateCheckinQr(selectedCampId, trimmed);
          setScanBanner({
            status: v.valid
              ? "SUCCESS"
              : v.code === "ALREADY_CHECKED_IN"
                ? "DUPLICATE"
                : "ERROR",
            title: v.valid ? "Valid Pass Ready for Check-In" : v.code,
            detail: v.message,
            confirmation: v.confirmation,
          });
          return;
        }

        lastScannedRef.current = { token: trimmed, time: nowMs };
        const res = await scanCheckinQr(selectedCampId, trimmed);
        setScanBanner({
          status: "SUCCESS",
          title: `Checked In · Queue ${res.confirmation.queue_number ?? ""}`,
          detail: res.message,
          confirmation: res.confirmation,
        });
        setTokenInput("");
        pushToast({
          title: "Patient Checked In",
          description: `${res.confirmation.patient_display_name} (${res.confirmation.queue_number ?? ""})`,
          tone: "success",
        });
        await loadCampDashboard(selectedCampId);
      } catch (err) {
        const msg = extractApiErrorMessage(err);
        const isDuplicate = msg.toLowerCase().includes("already checked in");
        setScanBanner({
          status: isDuplicate ? "DUPLICATE" : "ERROR",
          title: isDuplicate ? "Already Checked In" : "Check-In Rejected",
          detail: msg,
        });
        pushToast({
          title: isDuplicate ? "Duplicate Scan" : "Scan Rejected",
          description: msg,
          tone: isDuplicate ? "warning" : "error",
        });
      } finally {
        scanBusyRef.current = false;
        setScanBusy(false);
      }
    },
    [isOnline, loadCampDashboard, pushToast, selectedCampId]
  );

  const startCamera = async (deviceId?: string) => {
    setCameraError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        "Camera streaming is unavailable in this browser context. Use Manual Registration Reference Lookup below."
      );
      return;
    }

    stopCamera();
    try {
      const constraints: MediaStreamConstraints = {
        video: deviceId
          ? { deviceId: { exact: deviceId } }
          : { facingMode: { ideal: "environment" } },
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);

      if (navigator.mediaDevices.enumerateDevices) {
        const devs = await navigator.mediaDevices.enumerateDevices();
        const cams = devs.filter((d) => d.kind === "videoinput");
        setVideoDevices(cams);
        if (!deviceId && cams.length > 0) {
          const rear = cams.find((c) => /back|rear|environment/i.test(c.label));
          setSelectedDeviceId((rear ?? cams[0]).deviceId);
        }
      }
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraError(
          "Camera permission denied. Allow camera access in your browser site settings, or use Manual Lookup below."
        );
      } else {
        setCameraError(
          "Could not access device camera. Check hardware availability or switch to Manual Lookup."
        );
      }
      setCameraActive(false);
    }
  };

  // Continuous jsQR frame decoder loop while cameraActive
  useEffect(() => {
    if (!cameraActive) return;
    let rafId = 0;

    const tick = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (
        video &&
        canvas &&
        video.readyState === video.HAVE_ENOUGH_DATA &&
        !scanBusyRef.current
      ) {
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 480;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: "dontInvert",
          });
          if (code && code.data) {
            void processScannedToken(code.data, false);
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [cameraActive, processScannedToken]);

  const handleManualLookup = async () => {
    if (!selectedCampId || !manualCode.trim()) return;
    if (!isOnline) {
      setScanBanner({
        status: "ERROR",
        title: "Offline Mode",
        detail: "Manual lookup requires online verification against the server.",
      });
      return;
    }
    setLookupBusy(true);
    setManualResult(null);
    try {
      const res = await manualLookupCheckin(selectedCampId, manualCode.trim());
      setManualResult(res);
    } catch (err) {
      pushToast({
        title: "Lookup Failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLookupBusy(false);
    }
  };

  const handleConfirmManualCheckin = async () => {
    if (!selectedCampId || !manualResult || !isOnline) return;
    setLookupBusy(true);
    try {
      const res = await commitManualCheckin(
        selectedCampId,
        manualResult.confirmation.registration_id
      );
      setManualResult(null);
      setManualCode("");
      setScanBanner({
        status: "SUCCESS",
        title: `Manual Check-In · Queue ${res.confirmation.queue_number ?? ""}`,
        detail: res.message,
        confirmation: res.confirmation,
      });
      pushToast({
        title: "Manual Check-In Recorded",
        description: `${res.confirmation.patient_display_name} (${res.confirmation.queue_number ?? ""})`,
        tone: "success",
      });
      await loadCampDashboard(selectedCampId);
    } catch (err) {
      pushToast({
        title: "Manual check-in failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLookupBusy(false);
    }
  };

  const handleQueueAdvance = async (
    registrationId: string,
    nextStatus: "WAITING" | "IN_SERVICE" | "COMPLETED"
  ) => {
    if (!isOnline) return;
    try {
      await updateQueueStatus(registrationId, nextStatus);
      pushToast({ title: `Queue moved to ${nextStatus}`, tone: "success" });
      await loadCampDashboard(selectedCampId);
    } catch (err) {
      pushToast({
        title: "Queue update rejected",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleCorrectAttendance = async () => {
    if (!correctionTarget?.event_id || correctionReason.trim().length < 5) {
      return;
    }
    setCorrectionBusy(true);
    try {
      await correctCheckinRecord(correctionTarget.event_id, correctionReason.trim());
      pushToast({
        title: "Attendance corrected & logged",
        description: "Registration reset to REGISTERED with fresh pass issued.",
        tone: "info",
      });
      setCorrectionTarget(null);
      setCorrectionReason("");
      await loadCampDashboard(selectedCampId);
    } catch (err) {
      pushToast({
        title: "Correction failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setCorrectionBusy(false);
    }
  };

  const campOptions = useMemo(
    () =>
      camps.map((c) => ({
        value: c.id,
        label: `${c.title} — ${c.city} (${c.checked_in_count}/${c.registered_count})`,
      })),
    [camps]
  );

  return (
    <div className="space-y-6">
      {/* Header + Camp Selector */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p
            className={`text-xs font-semibold uppercase tracking-[0.2em] ${
              roleScope === "VOLUNTEER" ? "text-rose-300" : "text-neon-cyan"
            }`}
          >
            {roleScope === "VOLUNTEER"
              ? "Field Reception & QR Gate"
              : roleScope === "ORGANIZER"
                ? "Organizer Entry & Queue Command"
                : "Platform Check-In Oversight"}
          </p>
          <h1 className="mt-1 text-page-title">QR Check-In & Patient Queue</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Scan digital camp passes, verify real-time gate eligibility, and manage queue
            flow cleanly.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:min-w-[320px]">
          <Select
            label="Active Health Camp"
            value={selectedCampId}
            onChange={(e) => setSelectedCampId(e.target.value)}
            placeholder={loadingCamps ? "Loading camps..." : "Select camp..."}
            options={campOptions}
          />
        </div>
      </div>

      {/* Offline / Network Failure Banner */}
      {!isOnline || networkErrorBanner ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-critical-crimson/50 bg-critical-crimson/15 px-4 py-3 text-xs text-rose-100"
        >
          <div className="flex items-center gap-2.5">
            <WifiOff className="h-4 w-4 shrink-0 text-rose-300" />
            <span>
              {networkErrorBanner ??
                "You are currently offline. Live server verification is required before confirming any check-in."}
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void loadCamps()}
          >
            Retry Connection
          </Button>
        </div>
      ) : null}

      {loadingCamps ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : camps.length === 0 ? (
        <EmptyState
          icon={<QrCode className="h-6 w-6" />}
          title="No Assigned Camps Available"
          description="Only camps assigned to you or owned by your organization appear here for gate check-in."
        />
      ) : (
        <>
          {/* Live KPI Cards */}
          {overview ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <GlassCard className="p-4">
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <span>Total Registered</span>
                  <Users className="h-4 w-4 text-neon-cyan" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-ink-primary">
                  {overview.total_registered}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {overview.cancelled_count} cancelled
                </p>
              </GlassCard>

              <GlassCard className="p-4">
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <span>Checked In</span>
                  <CheckCircle2 className="h-4 w-4 text-clinical-emerald" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-ink-primary">
                  {overview.checked_in_count}
                </p>
                <p className="mt-1 text-xs font-medium text-emerald-700">
                  {overview.checkin_progress_percent}% arrived
                </p>
              </GlassCard>

              <GlassCard className="p-4">
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <span>Awaiting Arrival</span>
                  <ClipboardCheck className="h-4 w-4 text-triage-amber" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-ink-primary">
                  {overview.not_arrived_count}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Active passes pending gate scan
                </p>
              </GlassCard>

              <GlassCard className="p-4">
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <span>Active Queue Flow</span>
                  <QrCode className="h-4 w-4 text-electric-blue" />
                </div>
                <p className="mt-2 font-display text-lg font-bold text-ink-primary">
                  {overview.waiting_count} Wait · {overview.in_service_count} Serving
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {overview.completed_queue_count} completed
                </p>
              </GlassCard>
            </div>
          ) : null}

          <Tabs
            layoutGroupId="checkin-workspace-tabs"
            activeId={activeTab}
            onChange={setActiveTab}
            tabs={[
              {
                id: "scanner",
                label: "QR Scanner & Manual Lookup",
                icon: <QrCode className="h-3.5 w-3.5" />,
              },
              {
                id: "overview",
                label: `Check-In List & Queue (${records.length})`,
                icon: <Users className="h-3.5 w-3.5" />,
              },
              ...(roleScope !== "VOLUNTEER"
                ? [
                    {
                      id: "audits",
                      label: `Staff Activity & Audits (${audits.length})`,
                      icon: <History className="h-3.5 w-3.5" />,
                    },
                  ]
                : []),
            ]}
          />

          {/* TAB 1: Camera Scanner + Manual Lookup */}
          {activeTab === "scanner" ? (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Camera QR Scanner Column */}
              <GlassCard className="space-y-4 p-5 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-ink-primary">
                      Optical QR Pass Scanner
                    </h2>
                    <p className="text-xs text-ink-secondary">
                      Point rear camera at patient&apos;s Digital Health Camp Pass.
                      Verified exclusively on backend.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {!cameraActive ? (
                      <Button
                        size="md"
                        variant="primary"
                        className="min-h-[44px]"
                        leftIcon={<Camera className="h-4 w-4" />}
                        onClick={() => void startCamera(selectedDeviceId)}
                      >
                        Start Camera
                      </Button>
                    ) : (
                      <Button
                        size="md"
                        variant="danger"
                        className="min-h-[44px]"
                        leftIcon={<CameraOff className="h-4 w-4" />}
                        onClick={stopCamera}
                      >
                        Stop Camera
                      </Button>
                    )}
                  </div>
                </div>

                {videoDevices.length > 1 ? (
                  <Select
                    label="Select Camera Lens"
                    value={selectedDeviceId}
                    onChange={(e) => {
                      setSelectedDeviceId(e.target.value);
                      if (cameraActive) void startCamera(e.target.value);
                    }}
                    options={videoDevices.map((d, idx) => ({
                      value: d.deviceId,
                      label: d.label || `Camera ${idx + 1}`,
                    }))}
                  />
                ) : null}

                {cameraError ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                    <p className="font-semibold text-amber-950">Camera Guidance</p>
                    <p className="mt-1">{cameraError}</p>
                  </div>
                ) : null}

                <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-2xl border border-clinical-border bg-soft-bg">
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    className={`h-64 w-full object-cover ${
                      cameraActive ? "block" : "hidden"
                    }`}
                  />
                  <canvas ref={canvasRef} className="hidden" />
                  {cameraActive ? (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="h-44 w-44 rounded-2xl border-2 border-neon-cyan/80 shadow-[0_0_24px_rgba(34,211,238,0.35)]" />
                    </div>
                  ) : (
                    <div className="space-y-2 p-6 text-center">
                      <QrCode className="mx-auto h-10 w-10 text-neon-cyan/70" />
                      <p className="text-sm font-medium text-ink-primary">
                        Scanner Standby
                      </p>
                      <p className="text-xs text-ink-secondary">
                        Click &quot;Start Camera&quot; or scan/paste token payload below.
                      </p>
                    </div>
                  )}
                </div>

                {/* Direct Token / Hardware Scanner Fallback Input */}
                <div className="grid gap-2 border-t border-clinical-border pt-3 sm:grid-cols-12">
                  <div className="sm:col-span-7">
                    <Input
                      label="QR Token Payload (USB Scanner / Direct Verify)"
                      placeholder="SCHCMS-PASS:v1:..."
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                    />
                  </div>
                  <div className="flex items-end gap-2 sm:col-span-5">
                    <Button
                      size="md"
                      variant="outline"
                      className="min-h-[44px]"
                      disabled={!isOnline || scanBusy || !tokenInput.trim()}
                      onClick={() => void processScannedToken(tokenInput, true)}
                    >
                      Validate
                    </Button>
                    <Button
                      size="md"
                      variant="primary"
                      className="min-h-[44px] flex-1"
                      loading={scanBusy}
                      disabled={!isOnline || !tokenInput.trim()}
                      onClick={() => void processScannedToken(tokenInput, false)}
                    >
                      Verify &amp; Check In
                    </Button>
                  </div>
                </div>

                {/* Scan Result Banner */}
                {scanBanner ? (
                  <div
                    role="status"
                    className={`rounded-2xl border p-4 text-xs ${
                      scanBanner.status === "SUCCESS"
                        ? "border-clinical-emerald/45 bg-clinical-emerald/15 text-emerald-100"
                        : scanBanner.status === "DUPLICATE"
                          ? "border-triage-amber/45 bg-triage-amber/15 text-amber-100"
                          : "border-critical-crimson/45 bg-critical-crimson/15 text-rose-100"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {scanBanner.status === "SUCCESS" ? (
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-clinical-emerald" />
                      ) : scanBanner.status === "DUPLICATE" ? (
                        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-triage-amber" />
                      ) : (
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" />
                      )}
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-ink-primary">
                          {scanBanner.title}
                        </p>
                        <p>{scanBanner.detail}</p>
                        {scanBanner.confirmation ? (
                          <p className="font-mono text-[11px] text-neon-cyan">
                            {scanBanner.confirmation.patient_display_name} ·{" "}
                            {scanBanner.confirmation.registration_code}
                            {scanBanner.confirmation.queue_number
                              ? ` · ${scanBanner.confirmation.queue_number}`
                              : ""}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ) : null}
              </GlassCard>

              {/* Manual Registration Reference Lookup Column */}
              <GlassCard className="space-y-4 p-5 lg:col-span-5">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-neon-cyan" />
                  <h2 className="font-display text-base font-semibold text-ink-primary">
                    Manual Reference Fallback
                  </h2>
                </div>
                <p className="text-xs text-ink-secondary">
                  If a patient&apos;s phone battery is dead or camera access is
                  unavailable, verify their exact registration code (scoped strictly to
                  this camp).
                </p>

                <div className="flex gap-2">
                  <div className="flex-1">
                    <Input
                      label="Registration Reference"
                      placeholder="REG-A1B2C3D4"
                      value={manualCode}
                      onChange={(e) => setManualCode(e.target.value)}
                    />
                  </div>
                  <div className="flex items-end">
                    <Button
                      variant="secondary"
                      size="md"
                      className="min-h-[44px]"
                      loading={lookupBusy}
                      disabled={!isOnline || !manualCode.trim()}
                      leftIcon={<Search className="h-4 w-4" />}
                      onClick={handleManualLookup}
                    >
                      Lookup
                    </Button>
                  </div>
                </div>

                {manualResult ? (
                  <div className="space-y-3 rounded-xl border border-white/10 bg-obsidian/70 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-neon-cyan">
                        {manualResult.confirmation.registration_code}
                      </span>
                      <Badge
                        label={
                          manualResult.eligible_for_checkin
                            ? "ELIGIBLE"
                            : manualResult.confirmation.registration_status
                        }
                        tone={manualResult.eligible_for_checkin ? "emerald" : "amber"}
                      />
                    </div>
                    <p className="text-sm font-semibold text-ink-primary">
                      {manualResult.confirmation.patient_display_name}
                    </p>
                    <p className="text-ink-secondary">{manualResult.reason}</p>
                    {manualResult.eligible_for_checkin ? (
                      <Button
                        variant="primary"
                        size="md"
                        className="min-h-[44px] w-full"
                        loading={lookupBusy}
                        disabled={!isOnline}
                        onClick={handleConfirmManualCheckin}
                      >
                        Confirm Manual Check-In
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                {overview && overview.recent_checkins.length > 0 ? (
                  <div className="border-t border-white/10 pt-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Latest Arrivals
                    </p>
                    <div className="space-y-2">
                      {overview.recent_checkins.slice(0, 4).map((rc) => (
                        <div
                          key={rc.registration_id}
                          className="flex items-center justify-between rounded-lg border border-white/10 bg-obsidian/50 px-3 py-2 text-xs"
                        >
                          <div>
                            <p className="font-medium text-ink-primary">
                              {rc.patient_display_name}
                            </p>
                            <p className="font-mono text-[11px] text-ink-muted">
                              {rc.registration_code}
                            </p>
                          </div>
                          <div className="text-right">
                            <span className="font-mono font-bold text-neon-cyan">
                              {rc.queue_number ?? "—"}
                            </span>
                            <p className="text-[10px] text-ink-muted">
                              {rc.checked_in_at
                                ? new Date(rc.checked_in_at).toLocaleTimeString()
                                : ""}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </GlassCard>
            </div>
          ) : null}

          {/* TAB 2: Attendee Check-In & Queue Management */}
          {activeTab === "overview" ? (
            <GlassCard className="space-y-4 p-5">
              {overview ? (
                <ProgressBar
                  label={`Camp Gate Check-In Progress (${overview.checked_in_count}/${overview.total_registered})`}
                  value={overview.checkin_progress_percent}
                  tone="emerald"
                />
              ) : null}

              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <Input
                    label="Search Registration or Patient Code"
                    placeholder="REG-... or patient name"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-4">
                  <Select
                    label="Attendance Filter"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    options={[
                      { value: "", label: "All Registrations" },
                      { value: "CHECKED_IN", label: "Checked In" },
                      { value: "NOT_ARRIVED", label: "Not Yet Arrived" },
                      { value: "CANCELLED", label: "Cancelled" },
                    ]}
                  />
                </div>
                <div className="flex items-end sm:col-span-2">
                  <Button
                    variant="outline"
                    className="w-full"
                    loading={loadingDash}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                    onClick={() => void loadCampDashboard(selectedCampId)}
                  >
                    Refresh
                  </Button>
                </div>
              </div>

              {records.length === 0 ? (
                <EmptyState
                  icon={<Users className="h-5 w-5" />}
                  title="No matching registrations"
                  description="Adjust your search or status filter."
                />
              ) : (
                <div className="space-y-2.5">
                  {records.map((rec) => (
                    <div
                      key={rec.registration_id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian/55 p-3.5 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-neon-cyan">
                            {rec.registration_code}
                          </span>
                          <Badge
                            label={rec.queue_status}
                            tone={QUEUE_BADGE[rec.queue_status]}
                            dot
                          />
                          {rec.queue_number ? (
                            <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-primary">
                              {rec.queue_number}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-sm font-medium text-ink-primary">
                          {rec.patient_display_name}
                          {rec.patient_code ? (
                            <span className="ml-2 font-mono text-xs text-ink-muted">
                              ({rec.patient_code})
                            </span>
                          ) : null}
                        </p>
                        {rec.checked_in_at ? (
                          <p className="text-ink-muted">
                            Checked in {new Date(rec.checked_in_at).toLocaleString()} via{" "}
                            {rec.method ?? "QR_SCAN"}
                            {rec.checked_in_by_name
                              ? ` by ${rec.checked_in_by_name}`
                              : ""}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {rec.queue_status === "CHECKED_IN" ? (
                          <Button
                            size="md"
                            variant="outline"
                            className="min-h-[44px]"
                            disabled={!isOnline}
                            onClick={() =>
                              void handleQueueAdvance(rec.registration_id, "WAITING")
                            }
                          >
                            Move to Waiting
                          </Button>
                        ) : null}
                        {rec.queue_status === "WAITING" ||
                        rec.queue_status === "CHECKED_IN" ? (
                          <Button
                            size="md"
                            variant="primary"
                            className="min-h-[44px]"
                            disabled={!isOnline}
                            onClick={() =>
                              void handleQueueAdvance(rec.registration_id, "IN_SERVICE")
                            }
                          >
                            Call In Service
                          </Button>
                        ) : null}
                        {rec.queue_status === "IN_SERVICE" ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={!isOnline}
                            onClick={() =>
                              void handleQueueAdvance(rec.registration_id, "COMPLETED")
                            }
                          >
                            Complete Visit
                          </Button>
                        ) : null}
                        {roleScope !== "VOLUNTEER" &&
                        rec.event_id &&
                        rec.registration_status === "ATTENDED" ? (
                          <Button
                            size="sm"
                            variant="danger"
                            leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                            onClick={() => {
                              setCorrectionTarget(rec);
                              setCorrectionReason("");
                            }}
                          >
                            Correct Check-In
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          ) : null}

          {/* TAB 3: Staff Activity & Security Audits (Organizer / Admin) */}
          {activeTab === "audits" && roleScope !== "VOLUNTEER" ? (
            <div className="grid gap-5 lg:grid-cols-2">
              <GlassCard className="space-y-3 p-5">
                <h3 className="font-display text-base font-semibold text-ink-primary">
                  Staff Check-In Activity
                </h3>
                {!overview || overview.staff_activity.length === 0 ? (
                  <p className="text-xs text-ink-secondary">
                    No check-in activity recorded yet for this camp.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {overview.staff_activity.map((sa, i) => (
                      <div
                        key={sa.staff_user_id ?? `sys-${i}`}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-obsidian/55 p-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-ink-primary">
                            {sa.staff_name}
                          </p>
                          <p className="text-ink-muted">
                            Last scan: {new Date(sa.last_checkin_at).toLocaleString()}
                          </p>
                        </div>
                        <Badge label={`${sa.checkins_processed} check-ins`} tone="cyan" />
                      </div>
                    ))}
                  </div>
                )}
              </GlassCard>

              <GlassCard className="space-y-3 p-5">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-neon-cyan" />
                  <h3 className="font-display text-base font-semibold text-ink-primary">
                    Check-In Security &amp; Audit Trail
                  </h3>
                </div>
                <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                  {audits.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xl border border-white/10 bg-obsidian/55 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          label={a.action}
                          tone={a.outcome === "SUCCESS" ? "emerald" : "crimson"}
                        />
                        <span className="text-ink-muted">
                          {new Date(a.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1 text-ink-secondary">
                        Actor: {a.actor_name ?? "System"}{" "}
                        {a.detail ? `· ${a.detail}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              </GlassCard>
            </div>
          ) : null}
        </>
      )}

      {/* Controlled Attendance Correction Dialog */}
      <Dialog
        open={Boolean(correctionTarget)}
        onClose={() => setCorrectionTarget(null)}
        title="Correct Check-In Record"
        description={`Reverse accidental check-in for ${correctionTarget?.patient_display_name ?? ""} (${correctionTarget?.registration_code ?? ""}) and re-issue a fresh digital pass.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCorrectionTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={correctionBusy}
              disabled={correctionReason.trim().length < 5}
              onClick={handleCorrectAttendance}
            >
              Confirm Audited Correction
            </Button>
          </>
        }
      >
        <Textarea
          label="Audit Reason (min 5 characters)"
          required
          placeholder="Explain why this check-in event is being reversed..."
          value={correctionReason}
          onChange={(e) => setCorrectionReason(e.target.value)}
        />
      </Dialog>
    </div>
  );
}
