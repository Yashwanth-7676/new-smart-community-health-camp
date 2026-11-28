"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Stethoscope, Trash2 } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button, IconButton } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  assignDoctorToCamp,
  fetchCampDoctors,
  fetchEligibleDoctors,
  fetchOrganizerCamps,
  removeDoctorFromCamp,
} from "@/services/organizer.service";
import type {
  OrganizerCampItem,
  OrganizerDoctorAssignmentItem,
  OrganizerEligibleDoctorItem,
} from "@/types/organizer";

export default function OrganizerDoctorsPage() {
  const { pushToast } = useToast();
  const [camps, setCamps] = useState<OrganizerCampItem[]>([]);
  const [selectedCampId, setSelectedCampId] = useState("");
  const [roster, setRoster] = useState<OrganizerDoctorAssignmentItem[]>([]);
  const [eligibleDocs, setEligibleDocs] = useState<OrganizerEligibleDoctorItem[]>([]);
  const [search, setSearch] = useState("");
  const [stationLabel, setStationLabel] = useState("General Clinic");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const [campRes, docs] = await Promise.all([
        fetchOrganizerCamps({ page_size: 50 }),
        fetchEligibleDoctors(search),
      ]);
      setCamps(campRes.items);
      setEligibleDocs(docs);
      if (!selectedCampId && campRes.items.length > 0) {
        setSelectedCampId(campRes.items[0].id);
      }
    } catch (err) {
      pushToast({
        title: "Failed to load doctor coordination",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, selectedCampId, pushToast]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (!selectedCampId) {
      setRoster([]);
      return;
    }
    fetchCampDoctors(selectedCampId)
      .then(setRoster)
      .catch(() => setRoster([]));
  }, [selectedCampId]);

  const handleAssign = async (doctorUserId: string) => {
    if (!selectedCampId) {
      pushToast({ title: "Select a camp first", tone: "warning" });
      return;
    }
    setBusyId(doctorUserId);
    try {
      const updated = await assignDoctorToCamp(selectedCampId, {
        doctor_user_id: doctorUserId,
        station_label: stationLabel.trim() || "General Clinic",
      });
      setRoster(updated);
      pushToast({ title: "Verified doctor assigned to camp", tone: "success" });
      await loadInitial();
    } catch (err) {
      pushToast({
        title: "Assignment blocked",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (doctorUserId: string) => {
    if (!selectedCampId) return;
    setBusyId(doctorUserId);
    try {
      await removeDoctorFromCamp(selectedCampId, doctorUserId);
      setRoster((prev) => prev.filter((r) => r.doctor_user_id !== doctorUserId));
      pushToast({ title: "Doctor removed from camp roster", tone: "info" });
    } catch (err) {
      pushToast({
        title: "Removal blocked",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Verified Doctor Coordination</h1>
        <p className="text-sm text-ink-secondary">
          Coordinate administrator-verified physicians across your camps while enforcing
          schedule conflict and clinical boundary rules.
        </p>
      </div>

      <Alert
        variant="info"
        title="Credential Governance"
        description="Only administrator-verified active doctors appear below. Organizers coordinate camp stations and schedules without modifying medical license verification status."
      />

      <GlassCard className="p-4">
        <div className="grid gap-4 md:grid-cols-3">
          <Select
            label="Target Health Camp"
            placeholder="Select camp..."
            options={camps.map((c) => ({
              value: c.id,
              label: `${c.title} (${new Date(c.start_datetime).toLocaleDateString()})`,
            }))}
            value={selectedCampId}
            onChange={(e) => setSelectedCampId(e.target.value)}
          />
          <Input
            label="Station Assignment Label"
            value={stationLabel}
            onChange={(e) => setStationLabel(e.target.value)}
          />
          <Input
            label="Filter Eligible Doctors"
            placeholder="Name or specialty..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <GlassCard className="space-y-3 p-5 lg:col-span-5">
            <h2 className="font-display text-base font-bold text-ink-primary">
              Current Camp Doctor Roster ({roster.length})
            </h2>
            {roster.length === 0 ? (
              <EmptyState
                icon={<Stethoscope className="h-5 w-5" />}
                title="No Doctors Assigned"
                description="Assign verified physicians from the eligible directory on the right."
              />
            ) : (
              roster.map((item) => (
                <div
                  key={item.assignment_id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink-primary">{item.doctor_name}</p>
                    <p className="text-ink-muted">
                      {item.specialization} · Station: {item.station_label}
                    </p>
                  </div>
                  <IconButton
                    aria-label="Remove doctor from camp"
                    variant="ghost"
                    size="sm"
                    icon={<Trash2 className="h-4 w-4 text-rose-300" />}
                    onClick={() => handleRemove(item.doctor_user_id)}
                  />
                </div>
              ))
            )}
          </GlassCard>

          <GlassCard className="space-y-3 p-5 lg:col-span-7">
            <h2 className="font-display text-base font-bold text-ink-primary">
              Verified Eligible Physicians ({eligibleDocs.length})
            </h2>
            {eligibleDocs.length === 0 ? (
              <EmptyState
                icon={<Stethoscope className="h-5 w-5" />}
                title="No Matching Doctors"
                description="Verified doctors matching your filter will appear here."
              />
            ) : (
              <div className="space-y-2.5">
                {eligibleDocs.map((doc) => {
                  const alreadyAssigned = roster.some(
                    (r) => r.doctor_user_id === doc.user_id
                  );
                  return (
                    <div
                      key={doc.user_id}
                      className="flex flex-col gap-3 rounded-xl border border-white/10 bg-deep-navy/70 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink-primary">
                            {doc.full_name}
                          </span>
                          <Badge tone="emerald" label={doc.verification_status} />
                          <Badge tone="cyan" label={doc.availability_status} />
                        </div>
                        <p className="mt-1 text-xs text-ink-secondary">
                          {doc.specialization} · {doc.qualifications}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {doc.active_assignments_count} camp assignment(s) ·{" "}
                          {doc.configured_slots_count} availability block(s)
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={alreadyAssigned ? "ghost" : "primary"}
                        disabled={alreadyAssigned || !selectedCampId}
                        loading={busyId === doc.user_id}
                        leftIcon={<Plus className="h-3.5 w-3.5" />}
                        onClick={() => handleAssign(doc.user_id)}
                      >
                        {alreadyAssigned ? "Assigned" : "Assign to Camp"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </GlassCard>
        </div>
      )}
    </div>
  );
}
