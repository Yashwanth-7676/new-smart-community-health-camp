"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, CheckCircle2, ShieldCheck, Stethoscope, XCircle } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  decideDoctorVerification,
  decideOrganizerApproval,
  fetchPendingDoctors,
  fetchPendingOrganizers,
} from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type { PendingDoctorItem, PendingOrganizerItem } from "@/types/auth";

export default function AdminMedicalOperationsPage() {
  const { pushToast } = useToast();
  const [doctors, setDoctors] = useState<PendingDoctorItem[]>([]);
  const [organizers, setOrganizers] = useState<PendingOrganizerItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [rejectTarget, setRejectTarget] = useState<{
    kind: "DOCTOR" | "ORGANIZER";
    userId: string;
    name: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const [docs, orgs] = await Promise.all([
        fetchPendingDoctors(),
        fetchPendingOrganizers(),
      ]);
      setDoctors(docs);
      setOrganizers(orgs);
    } catch (err) {
      pushToast({
        title: "Failed to load approval queue",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const handleApproveDoctor = async (userId: string) => {
    try {
      await decideDoctorVerification(userId, "APPROVED", "Approved via Approval Center");
      pushToast({ title: "Doctor verified and activated", tone: "success" });
      await loadQueue();
    } catch (err) {
      pushToast({
        title: "Approval failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleApproveOrganizer = async (userId: string) => {
    try {
      await decideOrganizerApproval(userId, "APPROVED", "Approved via Approval Center");
      pushToast({ title: "Organizer approved and activated", tone: "success" });
      await loadQueue();
    } catch (err) {
      pushToast({
        title: "Approval failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectTarget) return;
    try {
      if (rejectTarget.kind === "DOCTOR") {
        await decideDoctorVerification(
          rejectTarget.userId,
          "REJECTED",
          rejectReason || "Credentials did not pass review."
        );
      } else {
        await decideOrganizerApproval(
          rejectTarget.userId,
          "REJECTED",
          rejectReason || "Application did not pass review."
        );
      }
      pushToast({ title: `${rejectTarget.kind} application rejected`, tone: "warning" });
      setRejectTarget(null);
      setRejectReason("");
      await loadQueue();
    } catch (err) {
      pushToast({
        title: "Rejection failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Badge label="APPROVAL CENTER & CLINICAL GOVERNANCE" tone="cyan" dot />
        <h1 className="text-page-title mt-2">
          Medical Operations &amp; Credential Queue
        </h1>
        <p className="text-sm text-ink-secondary">
          Centralized verification of physician licenses and partner organizer
          applications.
        </p>
      </div>

      <Alert
        variant="medical"
        title="Data Minimization & RBAC Compliance Enforced"
        description="Administrators govern practitioner credentialing, camp staffing, and audit logs without exposing private encrypted patient clinical summaries."
      />

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <GlassCard className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Stethoscope className="h-5 w-5 text-neon-cyan" />
                <h2 className="text-section-title">Pending Doctor Verifications</h2>
              </div>
              <Badge label={String(doctors.length)} tone="amber" />
            </div>

            {doctors.length === 0 ? (
              <EmptyState
                icon={<ShieldCheck className="h-5 w-5" />}
                title="No Pending Doctors"
                description="All submitted medical credentials are up to date."
              />
            ) : (
              <div className="space-y-3">
                {doctors.map((d) => (
                  <div
                    key={d.user_id}
                    className="rounded-xl border border-white/10 bg-obsidian/70 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="font-semibold text-ink-primary">{d.full_name}</p>
                        <p className="font-mono text-xs text-neon-cyan">
                          License: {d.license_number} · {d.specialization}
                        </p>
                        <p className="text-xs text-ink-secondary">
                          {d.qualifications} · Submitted{" "}
                          {new Date(d.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                          onClick={() => void handleApproveDoctor(d.user_id)}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          leftIcon={<XCircle className="h-3.5 w-3.5" />}
                          onClick={() =>
                            setRejectTarget({
                              kind: "DOCTOR",
                              userId: d.user_id,
                              name: d.full_name,
                            })
                          }
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <GlassCard className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-electric-blue" />
                <h2 className="text-section-title">Pending Organizer Approvals</h2>
              </div>
              <Badge label={String(organizers.length)} tone="amber" />
            </div>

            {organizers.length === 0 ? (
              <EmptyState
                icon={<Building2 className="h-5 w-5" />}
                title="No Pending Organizers"
                description="All partner organization applications have been reviewed."
              />
            ) : (
              <div className="space-y-3">
                {organizers.map((o) => (
                  <div
                    key={o.user_id}
                    className="rounded-xl border border-white/10 bg-obsidian/70 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="font-semibold text-ink-primary">
                          {o.organization_name}
                        </p>
                        <p className="text-xs text-ink-secondary">
                          {o.full_name} ({o.organization_type ?? "Organization"})
                        </p>
                        <p className="font-mono text-[11px] text-ink-muted">
                          Ref: {o.registration_reference ?? "—"} ·{" "}
                          {new Date(o.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                          onClick={() => void handleApproveOrganizer(o.user_id)}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          leftIcon={<XCircle className="h-3.5 w-3.5" />}
                          onClick={() =>
                            setRejectTarget({
                              kind: "ORGANIZER",
                              userId: o.user_id,
                              name: o.organization_name,
                            })
                          }
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      <Dialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={`Reject ${rejectTarget?.name ?? ""}`}
        description="Provide a clear reason recorded in the audit trail and user notification."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void handleRejectConfirm()}>
              Confirm Rejection
            </Button>
          </>
        }
      >
        <Textarea
          label="Rejection Reason"
          required
          placeholder="Specify missing documentation or verification discrepancy..."
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
        />
      </Dialog>
    </div>
  );
}
