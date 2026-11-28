"use client";

import { useCallback, useEffect, useState } from "react";
import { Edit3, HandHelping, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button, IconButton } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  assignVolunteerToCamp,
  fetchCampVolunteers,
  fetchEligibleVolunteers,
  fetchOrganizerCamps,
  removeVolunteerFromCamp,
  updateCampVolunteerRole,
} from "@/services/organizer.service";
import type {
  OrganizerCampItem,
  OrganizerEligibleVolunteerItem,
  OrganizerVolunteerAssignmentItem,
} from "@/types/organizer";

export default function OrganizerVolunteersPage() {
  const { pushToast } = useToast();
  const [camps, setCamps] = useState<OrganizerCampItem[]>([]);
  const [selectedCampId, setSelectedCampId] = useState("");
  const [roster, setRoster] = useState<OrganizerVolunteerAssignmentItem[]>([]);
  const [eligibleVols, setEligibleVols] = useState<OrganizerEligibleVolunteerItem[]>([]);
  const [search, setSearch] = useState("");
  const [stationRole, setStationRole] = useState("Registration Desk");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [roleTarget, setRoleTarget] = useState<OrganizerVolunteerAssignmentItem | null>(
    null
  );
  const [newRoleValue, setNewRoleValue] = useState("");

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const [campRes, vols] = await Promise.all([
        fetchOrganizerCamps({ page_size: 50 }),
        fetchEligibleVolunteers(search),
      ]);
      setCamps(campRes.items);
      setEligibleVols(vols);
      if (!selectedCampId && campRes.items.length > 0) {
        setSelectedCampId(campRes.items[0].id);
      }
    } catch (err) {
      pushToast({
        title: "Failed to load volunteer management",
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
    fetchCampVolunteers(selectedCampId)
      .then(setRoster)
      .catch(() => setRoster([]));
  }, [selectedCampId]);

  const handleAssign = async (volunteerUserId: string) => {
    if (!selectedCampId) return;
    setBusyId(volunteerUserId);
    try {
      const updated = await assignVolunteerToCamp(selectedCampId, {
        volunteer_user_id: volunteerUserId,
        station_role: stationRole.trim() || "Registration Desk",
      });
      setRoster(updated);
      pushToast({ title: "Volunteer assigned to camp", tone: "success" });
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

  const handleUpdateRole = async () => {
    if (!roleTarget || !selectedCampId || newRoleValue.trim().length < 2) return;
    setBusyId(roleTarget.volunteer_user_id);
    try {
      const updated = await updateCampVolunteerRole(
        selectedCampId,
        roleTarget.volunteer_user_id,
        newRoleValue.trim()
      );
      setRoster(updated);
      setRoleTarget(null);
      pushToast({ title: "Volunteer role updated", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Could not update volunteer role",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (volunteerUserId: string) => {
    if (!selectedCampId) return;
    setBusyId(volunteerUserId);
    try {
      await removeVolunteerFromCamp(selectedCampId, volunteerUserId);
      setRoster((prev) => prev.filter((r) => r.volunteer_user_id !== volunteerUserId));
      pushToast({ title: "Volunteer removed from camp", tone: "info" });
    } catch (err) {
      pushToast({
        title: "Removal failed",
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
        <h1 className="text-page-title">Volunteer Management</h1>
        <p className="text-sm text-ink-secondary">
          Assign active community volunteers to camp stations, review availability, and
          avoid overlapping shifts.
        </p>
      </div>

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
            label="Assigned Station Role"
            value={stationRole}
            onChange={(e) => setStationRole(e.target.value)}
          />
          <Input
            label="Filter Eligible Volunteers"
            placeholder="Name or availability..."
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
              Camp Volunteer Roster ({roster.length})
            </h2>
            {roster.length === 0 ? (
              <EmptyState
                icon={<HandHelping className="h-5 w-5" />}
                title="No Volunteers Assigned"
                description="Assign community volunteers from the directory on the right."
              />
            ) : (
              roster.map((item) => (
                <div
                  key={item.assignment_id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink-primary">
                      {item.volunteer_name}
                    </p>
                    <p className="text-ink-muted">
                      Role: {item.station_role} · Availability: {item.availability}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <IconButton
                      aria-label="Edit station role"
                      variant="ghost"
                      size="sm"
                      icon={<Edit3 className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setRoleTarget(item);
                        setNewRoleValue(item.station_role);
                      }}
                    />
                    <IconButton
                      aria-label="Remove volunteer"
                      variant="ghost"
                      size="sm"
                      icon={<Trash2 className="h-3.5 w-3.5 text-rose-300" />}
                      onClick={() => handleRemove(item.volunteer_user_id)}
                    />
                  </div>
                </div>
              ))
            )}
          </GlassCard>

          <GlassCard className="space-y-3 p-5 lg:col-span-7">
            <h2 className="font-display text-base font-bold text-ink-primary">
              Eligible Active Volunteers ({eligibleVols.length})
            </h2>
            {eligibleVols.length === 0 ? (
              <EmptyState
                icon={<HandHelping className="h-5 w-5" />}
                title="No Matching Volunteers"
                description="Active volunteers matching your search will appear here."
              />
            ) : (
              eligibleVols.map((v) => {
                const already = roster.some((r) => r.volunteer_user_id === v.user_id);
                return (
                  <div
                    key={v.user_id}
                    className="flex flex-col gap-3 rounded-xl border border-white/10 bg-deep-navy/70 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink-primary">
                          {v.full_name}
                        </span>
                        <Badge tone="cyan" label={v.availability} />
                      </div>
                      <p className="mt-1 text-xs text-ink-secondary">
                        {v.experience_summary}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {v.active_assignments_count} active assignment(s)
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={already ? "ghost" : "primary"}
                      disabled={already || !selectedCampId}
                      loading={busyId === v.user_id}
                      leftIcon={<Plus className="h-3.5 w-3.5" />}
                      onClick={() => handleAssign(v.user_id)}
                    >
                      {already ? "Assigned" : "Assign"}
                    </Button>
                  </div>
                );
              })
            )}
          </GlassCard>
        </div>
      )}

      <Dialog
        open={Boolean(roleTarget)}
        onClose={() => setRoleTarget(null)}
        title="Update Volunteer Responsibility"
        description={roleTarget?.volunteer_name}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRoleTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busyId === roleTarget?.volunteer_user_id}
              onClick={handleUpdateRole}
            >
              Update Role
            </Button>
          </>
        }
      >
        <Input
          label="Station Role"
          value={newRoleValue}
          onChange={(e) => setNewRoleValue(e.target.value)}
        />
      </Dialog>
    </div>
  );
}
