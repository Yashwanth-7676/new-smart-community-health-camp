"use client";

import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Edit3, Eye, MapPin, Plus, Tent } from "lucide-react";
import { PaginationControls } from "@/components/admin/PaginationControls";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { DataTable, type TableColumn } from "@/components/data-display/DataTable";
import { Alert } from "@/components/feedback/Alert";
import { Dialog, Drawer } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Tabs, type TabOption } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  createAdminCamp,
  createCampLocation,
  fetchAdminCamps,
  fetchCampDetail,
  fetchCampLocations,
  fetchCampRegistrations,
  updateAdminCamp,
} from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type {
  CampLocationItem,
  CampRegistrationItem,
  CampStatus,
  HealthCampDetail,
  HealthCampItem,
} from "@/types/auth";

const STATUS_TABS: TabOption[] = [
  { id: "ALL", label: "All" },
  { id: "UPCOMING", label: "Upcoming" },
  { id: "ONGOING", label: "Ongoing" },
  { id: "COMPLETED", label: "Completed" },
  { id: "CANCELLED", label: "Cancelled" },
];

const STATUS_TONE: Record<CampStatus, BadgeTone> = {
  UPCOMING: "cyan",
  ONGOING: "emerald",
  COMPLETED: "blue",
  CANCELLED: "crimson",
};

function AdminCampsContent() {
  const searchParams = useSearchParams();
  const { pushToast } = useToast();

  const [camps, setCamps] = useState<HealthCampItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<CampStatus | "ALL">("ALL");
  const [sortBy, setSortBy] = useState<"start_datetime" | "title" | "max_capacity">(
    "start_datetime"
  );
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [loading, setLoading] = useState(true);

  const [locations, setLocations] = useState<CampLocationItem[]>([]);

  // Modals & Drawers
  const [createOpen, setCreateOpen] = useState(false);
  const [venueOpen, setVenueOpen] = useState(false);
  const [editCamp, setEditCamp] = useState<HealthCampItem | null>(null);
  const [detailCamp, setDetailCamp] = useState<HealthCampDetail | null>(null);
  const [registrations, setRegistrations] = useState<CampRegistrationItem[]>([]);

  // Create Camp form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [locationId, setLocationId] = useState("");
  const [specialtiesText, setSpecialtiesText] = useState("");
  const [startDatetime, setStartDatetime] = useState("");
  const [endDatetime, setEndDatetime] = useState("");
  const [maxCapacity, setMaxCapacity] = useState("100");
  const [createError, setCreateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Create Venue form
  const [venueName, setVenueName] = useState("");
  const [venueAddress, setVenueAddress] = useState("");
  const [venueCity, setVenueCity] = useState("");
  const [venueStations, setVenueStations] = useState("5");

  // Edit Camp form
  const [editStatus, setEditStatus] = useState<CampStatus>("UPCOMING");
  const [editCapacity, setEditCapacity] = useState("100");

  useEffect(() => {
    if (searchParams.get("create") === "1") {
      setCreateOpen(true);
    }
  }, [searchParams]);

  const loadCamps = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminCamps({
        search,
        status_filter: statusFilter === "ALL" ? "" : statusFilter,
        sort_by: sortBy,
        sort_dir: sortDir,
        page,
        page_size: 8,
      });
      setCamps(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      pushToast({
        title: "Failed to load camps",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, sortBy, sortDir, page, pushToast]);

  const loadSupportingLists = useCallback(async () => {
    try {
      const locs = await fetchCampLocations();
      setLocations(locs);
      if (locs.length > 0 && !locationId) setLocationId(locs[0].id);
    } catch {
      // Handled gracefully when creating
    }
  }, [locationId]);

  useEffect(() => {
    void loadCamps();
  }, [loadCamps]);

  useEffect(() => {
    void loadSupportingLists();
  }, [loadSupportingLists]);

  const handleCreateVenue = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await createCampLocation({
        name: venueName,
        address_line: venueAddress,
        city: venueCity,
        max_stations: Number(venueStations) || 4,
      });
      setLocations((prev) => [created, ...prev]);
      setLocationId(created.id);
      setVenueOpen(false);
      setVenueName("");
      setVenueAddress("");
      setVenueCity("");
      pushToast({ title: "Venue added", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Failed to create venue",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCamp = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3) {
      setCreateError("Camp Name must be at least 3 characters.");
      return;
    }
    if (!locationId) {
      setCreateError("Please add or select a venue first.");
      return;
    }
    if (!startDatetime || !endDatetime) {
      setCreateError("Please provide both start and end date & time.");
      return;
    }
    const start = new Date(startDatetime);
    const end = new Date(endDatetime);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      setCreateError("End Date & Time must be after Start Date & Time.");
      return;
    }
    const capacityNum = Number(maxCapacity);
    if (!Number.isInteger(capacityNum) || capacityNum < 1 || capacityNum > 5000) {
      setCreateError("Maximum Participants must be a whole number between 1 and 5000.");
      return;
    }

    setSubmitting(true);
    try {
      await createAdminCamp({
        title: trimmedTitle,
        description: description.trim(),
        location_id: locationId,
        specialties: specialtiesText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        start_datetime: start.toISOString(),
        end_datetime: end.toISOString(),
        max_capacity: capacityNum,
        status: "UPCOMING",
      });
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setSpecialtiesText("");
      setStartDatetime("");
      setEndDatetime("");
      setMaxCapacity("100");
      setCreateError(null);
      pushToast({
        title: "Health camp created",
        description:
          "Assign doctors, volunteers, and checklists from Camp Operations or Camp Details.",
        tone: "success",
      });
      await loadCamps();
    } catch (err) {
      const msg = extractApiErrorMessage(err);
      setCreateError(msg);
      pushToast({
        title: "Camp creation failed",
        description: msg,
        tone: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editCamp) return;
    setSubmitting(true);
    try {
      await updateAdminCamp(editCamp.id, {
        status: editStatus,
        max_capacity: Number(editCapacity) || editCamp.max_capacity,
      });
      setEditCamp(null);
      pushToast({ title: "Health camp updated", tone: "success" });
      await loadCamps();
    } catch (err) {
      pushToast({
        title: "Update failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openCampDetails = async (campId: string) => {
    try {
      const [detail, regs] = await Promise.all([
        fetchCampDetail(campId),
        fetchCampRegistrations(campId),
      ]);
      setDetailCamp(detail);
      setRegistrations(regs);
    } catch (err) {
      pushToast({
        title: "Unable to load camp details",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const columns: TableColumn<HealthCampItem>[] = [
    {
      key: "title",
      header: "Camp",
      render: (c) => (
        <div>
          <p className="font-semibold text-ink-primary">{c.title}</p>
          <p className="text-xs text-ink-muted">
            {c.location_name} · {c.city}
          </p>
        </div>
      ),
    },
    {
      key: "dates",
      header: "Schedule",
      render: (c) => (
        <span className="font-mono text-xs text-ink-secondary">
          {new Date(c.start_datetime).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "doctors",
      header: "Doctors",
      render: (c) => <span className="font-mono">{c.assigned_doctors_count}</span>,
    },
    {
      key: "regs",
      header: "Registrations",
      render: (c) => (
        <span className="font-mono text-neon-cyan">
          {c.registrations_count} / {c.max_capacity}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (c) => <Badge label={c.status} tone={STATUS_TONE[c.status]} dot />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (c) => (
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="ghost"
            leftIcon={<Eye className="h-3.5 w-3.5" />}
            onClick={() => void openCampDetails(c.id)}
          >
            Details
          </Button>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Edit3 className="h-3.5 w-3.5" />}
            onClick={() => {
              setEditCamp(c);
              setEditStatus(c.status);
              setEditCapacity(String(c.max_capacity));
            }}
          >
            Edit
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-page-title">Health Camp Operations</h1>
          <p className="text-sm text-ink-secondary">
            Manage venues, schedules, doctor assignments, and camp registrations.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            leftIcon={<MapPin className="h-4 w-4" />}
            onClick={() => setVenueOpen(true)}
          >
            Add Venue
          </Button>
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setCreateOpen(true)}
          >
            Create Health Camp
          </Button>
        </div>
      </div>

      {/* Filters */}
      <GlassCard className="space-y-4 p-5">
        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label="Search camps or cities"
            placeholder="Search by title, venue, city..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Sort by"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as "start_datetime" | "title" | "max_capacity")
            }
            options={[
              { value: "start_datetime", label: "Scheduled Date" },
              { value: "title", label: "Camp Title" },
              { value: "max_capacity", label: "Capacity" },
            ]}
          />
          <Select
            label="Sort direction"
            value={sortDir}
            onChange={(e) => setSortDir(e.target.value as "asc" | "desc")}
            options={[
              { value: "desc", label: "Descending" },
              { value: "asc", label: "Ascending" },
            ]}
          />
        </div>

        <Tabs
          tabs={STATUS_TABS}
          activeId={statusFilter}
          onChange={(id) => {
            setStatusFilter(id as CampStatus | "ALL");
            setPage(1);
          }}
          layoutGroupId="admin-camp-status-tabs"
        />
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : camps.length === 0 ? (
        <EmptyState
          icon={<Tent className="h-5 w-5" />}
          title="No Health Camps Found"
          description="No camps match the active filters, or none have been created yet."
          action={
            <Button size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
              Create First Camp
            </Button>
          }
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={camps}
            rowKey={(c) => c.id}
            caption="Health camps table"
          />
          <PaginationControls
            page={page}
            totalPages={totalPages}
            totalItems={total}
            onPageChange={setPage}
          />
        </>
      )}

      {/* Create Venue Modal */}
      <Dialog
        open={venueOpen}
        onClose={() => setVenueOpen(false)}
        title="Add Camp Location"
        description="Register a verified physical venue for hosting community health camps."
      >
        <form onSubmit={(e) => void handleCreateVenue(e)} className="space-y-4">
          <Input
            label="Venue Name"
            required
            value={venueName}
            onChange={(e) => setVenueName(e.target.value)}
            placeholder="Community Civic Hall"
          />
          <Input
            label="Address Line"
            required
            value={venueAddress}
            onChange={(e) => setVenueAddress(e.target.value)}
            placeholder="120 Main Avenue"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="City / District"
              required
              value={venueCity}
              onChange={(e) => setVenueCity(e.target.value)}
            />
            <Input
              label="Max Triage/Doctor Stations"
              type="number"
              min={1}
              max={50}
              required
              value={venueStations}
              onChange={(e) => setVenueStations(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setVenueOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Save Venue
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Create Camp Modal */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Health Camp"
        description="Enter the essential camp details. Assign doctors, volunteers, and checklists after creation."
      >
        <form onSubmit={(e) => void handleCreateCamp(e)} className="space-y-4" noValidate>
          {createError ? <Alert variant="error" title={createError} /> : null}
          {locations.length === 0 ? (
            <Alert
              variant="warning"
              title="No Venues Available"
              description="Add a venue before scheduling a health camp."
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    setCreateOpen(false);
                    setVenueOpen(true);
                  }}
                >
                  Add Venue
                </Button>
              }
            />
          ) : null}
          <Input
            label="Camp Name"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Preventive Cardiac & Wellness Camp"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Venue / Location"
              required
              disabled={locations.length === 0}
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              placeholder={locations.length ? "Select venue" : "Add a venue first"}
              options={locations.map((l) => ({
                value: l.id,
                label: `${l.name} (${l.city})`,
              }))}
            />
            <Input
              label="Maximum Participants"
              type="number"
              min={1}
              max={5000}
              required
              placeholder="100"
              value={maxCapacity}
              onChange={(e) => setMaxCapacity(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Start Date & Time"
              type="datetime-local"
              required
              value={startDatetime}
              onChange={(e) => setStartDatetime(e.target.value)}
            />
            <Input
              label="End Date & Time"
              type="datetime-local"
              required
              value={endDatetime}
              onChange={(e) => setEndDatetime(e.target.value)}
            />
          </div>
          <Input
            label="Medical Specialties (Optional)"
            placeholder="e.g. General Medicine, Preventive Screening (comma-separated)"
            value={specialtiesText}
            onChange={(e) => setSpecialtiesText(e.target.value)}
          />
          <Textarea
            label="Description (Optional)"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional: describe screenings, target community, and arrival notes..."
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={locations.length === 0}
            >
              Create Health Camp
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Edit Camp Modal */}
      <Dialog
        open={Boolean(editCamp)}
        onClose={() => setEditCamp(null)}
        title={`Edit Camp: ${editCamp?.title ?? ""}`}
      >
        <form onSubmit={(e) => void handleEditSave(e)} className="space-y-4">
          <Select
            label="Camp Status"
            value={editStatus}
            onChange={(e) => setEditStatus(e.target.value as CampStatus)}
            options={[
              { value: "UPCOMING", label: "Upcoming" },
              { value: "ONGOING", label: "Ongoing" },
              { value: "COMPLETED", label: "Completed" },
              { value: "CANCELLED", label: "Cancelled" },
            ]}
          />
          <Input
            label="Max Capacity"
            type="number"
            min={1}
            value={editCapacity}
            onChange={(e) => setEditCapacity(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setEditCamp(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Save Changes
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Camp Detail & Registrations Drawer */}
      <Drawer
        open={Boolean(detailCamp)}
        onClose={() => setDetailCamp(null)}
        title={detailCamp?.title ?? "Camp Details"}
        description={`${detailCamp?.location_name ?? ""} · ${detailCamp?.city ?? ""}`}
      >
        {detailCamp ? (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge
                label={detailCamp.status}
                tone={STATUS_TONE[detailCamp.status]}
                dot
              />
              <Badge
                label={`${detailCamp.registrations_count}/${detailCamp.max_capacity} Registered`}
                tone="neutral"
              />
            </div>
            <p className="text-xs leading-relaxed text-ink-secondary">
              {detailCamp.description}
            </p>
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-neon-cyan">
                Assigned Doctors ({detailCamp.assigned_doctors.length})
              </p>
              <p className="mt-1 text-xs text-ink-primary">
                {detailCamp.assigned_doctors.length > 0
                  ? detailCamp.assigned_doctors.join(", ")
                  : "None assigned yet"}
              </p>
            </div>
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-neon-cyan">
                Registrations ({registrations.length})
              </p>
              {registrations.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">
                  No patient appointments booked for this camp yet.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {registrations.map((r) => (
                    <li
                      key={r.appointment_id}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-obsidian/70 p-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-ink-primary">{r.patient_name}</p>
                        <p className="font-mono text-[11px] text-ink-muted">
                          {r.patient_code}
                        </p>
                      </div>
                      <Badge label={r.attendance_status} tone="cyan" />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}

export default function AdminCampsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-16">
          <Spinner size="lg" />
        </div>
      }
    >
      <AdminCampsContent />
    </Suspense>
  );
}
