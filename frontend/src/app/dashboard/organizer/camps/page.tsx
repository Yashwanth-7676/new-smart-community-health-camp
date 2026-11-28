"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Edit3, Eye, MapPin, Megaphone, PlusCircle, Tent, XCircle } from "lucide-react";
import { PaginationControls } from "@/components/admin/PaginationControls";
import { Badge } from "@/components/data-display/Badge";
import { ConfirmDialog, Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchOrganizerCampDetail,
  fetchOrganizerCamps,
  sendOrganizerCampAnnouncement,
  updateOrganizerCamp,
} from "@/services/organizer.service";
import type { CampStatus } from "@/types/auth";
import type { OrganizerCampDetail, OrganizerCampItem } from "@/types/organizer";

const STATUS_OPTIONS = [
  { value: "", label: "All Statuses" },
  { value: "UPCOMING", label: "Upcoming" },
  { value: "ONGOING", label: "Ongoing" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
];

const SORT_OPTIONS = [
  { value: "start_datetime", label: "Camp Date" },
  { value: "created_at", label: "Recently Created" },
  { value: "title", label: "Camp Name" },
  { value: "max_capacity", label: "Capacity" },
];

function OrganizerCampsInner() {
  const searchParams = useSearchParams();
  const requestedCampId = searchParams.get("campId") ?? "";
  const { pushToast } = useToast();

  const [camps, setCamps] = useState<OrganizerCampItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<CampStatus | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [sortBy, setSortBy] = useState("start_datetime");
  const [loading, setLoading] = useState(true);

  const [detailCamp, setDetailCamp] = useState<OrganizerCampDetail | null>(null);
  const [editTarget, setEditTarget] = useState<OrganizerCampItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editCapacity, setEditCapacity] = useState("");
  const [editStatus, setEditStatus] = useState<CampStatus>("UPCOMING");
  const [editContact, setEditContact] = useState("");
  const [cancelTarget, setCancelTarget] = useState<OrganizerCampItem | null>(null);

  const [announceTarget, setAnnounceTarget] = useState<OrganizerCampItem | null>(null);
  const [announceTitle, setAnnounceTitle] = useState("");
  const [announceMsg, setAnnounceMsg] = useState("");
  const [saving, setSaving] = useState(false);

  const loadCamps = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchOrganizerCamps({
        search,
        status_filter: statusFilter,
        date_from: dateFrom || undefined,
        sort_by: sortBy,
        page,
        page_size: 10,
      });
      setCamps(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      pushToast({
        title: "Failed to load health camps",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, dateFrom, sortBy, page, pushToast]);

  useEffect(() => {
    void loadCamps();
  }, [loadCamps]);

  useEffect(() => {
    if (!requestedCampId) return;
    fetchOrganizerCampDetail(requestedCampId)
      .then(setDetailCamp)
      .catch(() => {});
  }, [requestedCampId]);

  const openDetails = async (campId: string) => {
    try {
      const det = await fetchOrganizerCampDetail(campId);
      setDetailCamp(det);
    } catch (err) {
      pushToast({
        title: "Could not load camp details",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const openEdit = (camp: OrganizerCampItem) => {
    setEditTarget(camp);
    setEditTitle(camp.title);
    setEditDesc(camp.description);
    setEditCapacity(String(camp.max_capacity));
    setEditStatus(camp.status);
    setEditContact(camp.contact_info ?? "");
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    setSaving(true);
    try {
      await updateOrganizerCamp(editTarget.id, {
        title: editTitle.trim(),
        description: editDesc.trim(),
        max_capacity: Math.max(1, Number(editCapacity) || editTarget.max_capacity),
        status: editStatus,
        contact_info: editContact.trim() || undefined,
      });
      pushToast({ title: "Health camp updated", tone: "success" });
      setEditTarget(null);
      await loadCamps();
    } catch (err) {
      pushToast({
        title: "Update failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCancelCamp = async () => {
    if (!cancelTarget) return;
    setSaving(true);
    try {
      await updateOrganizerCamp(cancelTarget.id, { status: "CANCELLED" });
      pushToast({ title: "Camp cancelled and registrants notified", tone: "info" });
      setCancelTarget(null);
      await loadCamps();
    } catch (err) {
      pushToast({
        title: "Cancellation failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAnnounce = async () => {
    if (!announceTarget) return;
    setSaving(true);
    try {
      const res = await sendOrganizerCampAnnouncement(announceTarget.id, {
        title: announceTitle.trim(),
        message: announceMsg.trim(),
      });
      pushToast({ title: res.message, tone: "success" });
      setAnnounceTarget(null);
      setAnnounceTitle("");
      setAnnounceMsg("");
    } catch (err) {
      pushToast({
        title: "Failed to send announcement",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-page-title">My Health Camps</h1>
          <p className="text-sm text-ink-secondary">
            Manage camp lifecycles, capacity, operational updates, and staff rosters.
          </p>
        </div>
        <Link href="/dashboard/organizer/camps/new">
          <Button
            size="sm"
            variant="primary"
            leftIcon={<PlusCircle className="h-4 w-4" />}
          >
            Create New Camp
          </Button>
        </Link>
      </div>

      <GlassCard className="p-4">
        <div className="grid gap-4 md:grid-cols-4">
          <Input
            label="Search camps"
            placeholder="Title, venue, or city..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Status Filter"
            options={STATUS_OPTIONS}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as CampStatus | "");
              setPage(1);
            }}
          />
          <Input
            label="From Date"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Sort By"
            options={SORT_OPTIONS}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          />
        </div>
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : camps.length === 0 ? (
        <EmptyState
          icon={<Tent className="h-5 w-5" />}
          title="No Health Camps Found"
          description="Create your first community health camp or adjust your filter criteria."
        />
      ) : (
        <div className="space-y-4">
          {camps.map((camp) => (
            <GlassCard key={camp.id} className="p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-bold text-ink-primary">
                      {camp.title}
                    </h2>
                    <Badge
                      tone={
                        camp.status === "COMPLETED"
                          ? "emerald"
                          : camp.status === "CANCELLED"
                            ? "crimson"
                            : camp.status === "ONGOING"
                              ? "cyan"
                              : "blue"
                      }
                      label={camp.status}
                    />
                    <Badge
                      tone="neutral"
                      label={`${camp.registered_count}/${camp.max_capacity} Registered`}
                    />
                    <Badge
                      tone="info"
                      label={`${camp.assigned_doctors_count} Docs · ${camp.assigned_volunteers_count} Vols`}
                    />
                  </div>
                  <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
                    <MapPin className="h-3.5 w-3.5 text-neon-cyan" />
                    {camp.location_name}, {camp.city} ·{" "}
                    {new Date(camp.start_datetime).toLocaleString()} –{" "}
                    {new Date(camp.end_datetime).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                  <p className="line-clamp-2 text-xs text-ink-muted">
                    {camp.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    leftIcon={<Eye className="h-3.5 w-3.5" />}
                    onClick={() => openDetails(camp.id)}
                  >
                    Details
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                    onClick={() => openEdit(camp)}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    leftIcon={<Megaphone className="h-3.5 w-3.5" />}
                    onClick={() => setAnnounceTarget(camp)}
                  >
                    Announce
                  </Button>
                  {camp.status !== "COMPLETED" && camp.status !== "CANCELLED" ? (
                    <Button
                      size="sm"
                      variant="danger"
                      leftIcon={<XCircle className="h-3.5 w-3.5" />}
                      onClick={() => setCancelTarget(camp)}
                    >
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      <PaginationControls
        page={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={setPage}
      />

      {/* Detail Dialog */}
      <Dialog
        open={Boolean(detailCamp)}
        onClose={() => setDetailCamp(null)}
        title={detailCamp?.camp.title ?? "Camp Details"}
        description={
          detailCamp
            ? `${detailCamp.camp.location_name} (${detailCamp.camp.city})`
            : undefined
        }
        className="max-w-2xl"
      >
        {detailCamp ? (
          <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1 text-xs">
            <p className="text-sm text-ink-secondary">{detailCamp.camp.description}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-deep-navy/70 p-3">
                <p className="font-semibold text-neon-cyan">
                  Assigned Doctors ({detailCamp.doctors.length})
                </p>
                {detailCamp.doctors.map((d) => (
                  <p key={d.assignment_id} className="mt-1 text-ink-primary">
                    • {d.doctor_name} ({d.specialization}) — {d.station_label}
                  </p>
                ))}
              </div>
              <div className="rounded-xl border border-white/10 bg-deep-navy/70 p-3">
                <p className="font-semibold text-neon-cyan">
                  Assigned Volunteers ({detailCamp.volunteers.length})
                </p>
                {detailCamp.volunteers.map((v) => (
                  <p key={v.assignment_id} className="mt-1 text-ink-primary">
                    • {v.volunteer_name} — {v.station_role}
                  </p>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-deep-navy/70 p-3">
              <p className="font-semibold text-neon-cyan">
                Recent Registrations ({detailCamp.registrations.length})
              </p>
              {detailCamp.registrations.slice(0, 6).map((r) => (
                <p key={r.registration_id} className="mt-1 text-ink-secondary">
                  • {r.registration_code} · {r.patient_name} ({r.status})
                </p>
              ))}
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* Edit Modal */}
      <Dialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="Update Health Camp"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button variant="primary" loading={saving} onClick={handleSaveEdit}>
              Save Changes
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Camp Title"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
          />
          <Textarea
            label="Description"
            rows={3}
            value={editDesc}
            onChange={(e) => setEditDesc(e.target.value)}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Max Capacity"
              type="number"
              min={1}
              value={editCapacity}
              onChange={(e) => setEditCapacity(e.target.value)}
            />
            <Select
              label="Status"
              options={STATUS_OPTIONS.filter((o) => o.value !== "")}
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as CampStatus)}
            />
          </div>
          <Input
            label="Camp Contact Info"
            value={editContact}
            onChange={(e) => setEditContact(e.target.value)}
          />
        </div>
      </Dialog>

      {/* Announcement Modal */}
      <Dialog
        open={Boolean(announceTarget)}
        onClose={() => setAnnounceTarget(null)}
        title="Send Camp Announcement"
        description={
          announceTarget
            ? `Recipients: registered patients & staff for ${announceTarget.title}`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setAnnounceTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={saving}
              disabled={announceTitle.trim().length < 3 || announceMsg.trim().length < 5}
              onClick={handleAnnounce}
            >
              Broadcast Update
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Announcement Title"
            placeholder="e.g. Gate B Check-In Open"
            value={announceTitle}
            onChange={(e) => setAnnounceTitle(e.target.value)}
          />
          <Textarea
            label="Operational Message (No PHI)"
            rows={3}
            placeholder="Share schedule, venue entry, or preparation reminders..."
            value={announceMsg}
            onChange={(e) => setAnnounceMsg(e.target.value)}
          />
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelCamp}
        title="Cancel Health Camp?"
        description="All active registrations for this camp will be cancelled and registered patients will be notified."
        confirmLabel="Confirm Cancellation"
        danger
      />
    </div>
  );
}

export default function OrganizerCampsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      }
    >
      <OrganizerCampsInner />
    </Suspense>
  );
}
