"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Edit3,
  History,
  MapPin,
  Megaphone,
  Plus,
  Search,
  ShieldCheck,
  Square,
  Stethoscope,
  Tent,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { ChartContainer } from "@/components/data-display/ChartContainer";
import { ProgressBar } from "@/components/data-display/ProgressIndicators";
import { Alert } from "@/components/feedback/Alert";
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
  addCampChecklistItem,
  assignCampDoctorOp,
  assignCampVolunteerOp,
  createCampOperation,
  createCampOperationLocation,
  deleteCampChecklistItem,
  fetchCampAnalyticsSummary,
  fetchCampOperationLocations,
  fetchCampOperationsList,
  fetchCampOperationsWorkspace,
  removeCampDoctorOp,
  removeCampVolunteerOp,
  reportCampOperationalIssue,
  sendCampOperationalAnnouncement,
  transitionCampLifecycle,
  updateCampChecklistItem,
  updateCampOperation,
  updateCampOperationalIssue,
  updateCampOperationLocation,
} from "@/services/camp-operations.service";
import type { CampLifecycleState } from "@/types/auth";
import type {
  CampAnalyticsSummaryResponse,
  CampIssueCategory,
  CampIssuePriority,
  CampIssueResponse,
  CampIssueStatus,
  CampLocationDetailItem,
  CampOperationItem,
  CampOperationsWorkspaceResponse,
  ChecklistPhase,
} from "@/types/camp-operations";

const LIFECYCLE_BADGE: Record<CampLifecycleState, { label: string; tone: BadgeTone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  PENDING_APPROVAL: { label: "Pending Approval", tone: "amber" },
  APPROVED: { label: "Approved", tone: "info" },
  SCHEDULED: { label: "Scheduled", tone: "blue" },
  REGISTRATION_OPEN: { label: "Registration Open", tone: "cyan" },
  REGISTRATION_CLOSED: { label: "Registration Closed", tone: "amber" },
  IN_PROGRESS: { label: "In Progress", tone: "emerald" },
  COMPLETED: { label: "Completed", tone: "blue" },
  CANCELLED: { label: "Cancelled", tone: "crimson" },
};

const ACTION_META: Record<
  string,
  {
    label: string;
    variant: "primary" | "secondary" | "outline" | "danger";
    needsReason?: boolean;
  }
> = {
  submit: { label: "Submit for Approval", variant: "primary" },
  approve: { label: "Approve Camp", variant: "primary" },
  reject: { label: "Reject / Return", variant: "danger", needsReason: true },
  schedule: { label: "Mark Scheduled", variant: "primary" },
  open_registration: { label: "Open Registration", variant: "primary" },
  close_registration: { label: "Close Registration", variant: "outline" },
  start: { label: "Start Execution", variant: "primary" },
  complete: { label: "Complete Camp", variant: "primary" },
  cancel: { label: "Cancel Camp", variant: "danger", needsReason: true },
};

const ISSUE_PRIORITY_TONE: Record<CampIssuePriority, BadgeTone> = {
  LOW: "neutral",
  MEDIUM: "info",
  HIGH: "amber",
  CRITICAL: "crimson",
};

const ISSUE_STATUS_TONE: Record<CampIssueStatus, BadgeTone> = {
  OPEN: "crimson",
  ACKNOWLEDGED: "amber",
  IN_PROGRESS: "cyan",
  RESOLVED: "emerald",
  CLOSED: "neutral",
};

const PHASE_LABELS: Record<ChecklistPhase, string> = {
  BEFORE_CAMP: "Before Camp",
  DURING_CAMP: "During Camp",
  AFTER_CAMP: "After Camp",
};

function toLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function CampOperationsWorkspace({
  roleScope,
}: {
  roleScope: "ADMIN" | "ORGANIZER";
}) {
  const searchParams = useSearchParams();
  const initialCampParam = searchParams.get("campId") ?? "";
  const { pushToast } = useToast();

  const [camps, setCamps] = useState<CampOperationItem[]>([]);
  const [locations, setLocations] = useState<CampLocationDetailItem[]>([]);
  const [analytics, setAnalytics] = useState<CampAnalyticsSummaryResponse | null>(null);
  const [selectedCampId, setSelectedCampId] = useState<string>(initialCampParam);
  const [workspace, setWorkspace] = useState<CampOperationsWorkspaceResponse | null>(
    null
  );
  const [loadingList, setLoadingList] = useState(true);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<CampLifecycleState | "">("");
  const [activeTab, setActiveTab] = useState("lifecycle");
  const [busyAction, setBusyAction] = useState(false);

  // Lifecycle transition reason modal
  const [reasonModalAction, setReasonModalAction] = useState<string | null>(null);
  const [transitionReason, setTransitionReason] = useState("");

  // Create / Edit Camp Modal
  const [campModalOpen, setCampModalOpen] = useState(false);
  const [editingCampId, setEditingCampId] = useState<string | null>(null);
  const [campTitle, setCampTitle] = useState("");
  const [campCategory, setCampCategory] = useState("Preventive Screening");
  const [campDescription, setCampDescription] = useState("");
  const [campLocationId, setCampLocationId] = useState("");
  const [campSpecialties, setCampSpecialties] = useState("General Medicine");
  const [campFacilities, setCampFacilities] = useState("Clean Water, Backup Power");
  const [campInstructions, setCampInstructions] = useState("");
  const [campStart, setCampStart] = useState("");
  const [campEnd, setCampEnd] = useState("");
  const [campCapacity, setCampCapacity] = useState("100");
  const [campInitialState, setCampInitialState] = useState<CampLifecycleState>("DRAFT");

  // Venue Management Modal
  const [venueModalOpen, setVenueModalOpen] = useState(false);
  const [editingVenueId, setEditingVenueId] = useState<string | null>(null);
  const [venueName, setVenueName] = useState("");
  const [venueAddress, setVenueAddress] = useState("");
  const [venueCity, setVenueCity] = useState("");
  const [venueDistrict, setVenueDistrict] = useState("");
  const [venueFacilities, setVenueFacilities] = useState("Wheelchair Ramp, Clean Water");
  const [venueCapacity, setVenueCapacity] = useState("250");
  const [venueStatus, setVenueStatus] = useState<"ACTIVE" | "INACTIVE" | "MAINTENANCE">(
    "ACTIVE"
  );

  // Checklist Form
  const [chkPhase, setChkPhase] = useState<ChecklistPhase>("BEFORE_CAMP");
  const [chkTitle, setChkTitle] = useState("");
  const [chkDesc, setChkDesc] = useState("");
  const [chkAssignee, setChkAssignee] = useState("");

  // Issue Form & Resolution Modal
  const [issCategory, setIssCategory] = useState<CampIssueCategory>("EQUIPMENT");
  const [issPriority, setIssPriority] = useState<CampIssuePriority>("MEDIUM");
  const [issTitle, setIssTitle] = useState("");
  const [issDesc, setIssDesc] = useState("");
  const [resolvingIssue, setResolvingIssue] = useState<CampIssueResponse | null>(null);
  const [issueStatusDraft, setIssueStatusDraft] = useState<CampIssueStatus>("RESOLVED");
  const [issueNotesDraft, setIssueNotesDraft] = useState("");

  // Staff Assignment & Announcement
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [doctorStation, setDoctorStation] = useState("General Clinic");
  const [selectedVolunteerId, setSelectedVolunteerId] = useState("");
  const [volunteerRole, setVolunteerRole] = useState("Registration Desk");
  const [annAudience, setAnnAudience] = useState<
    "ALL" | "PATIENTS" | "DOCTORS" | "VOLUNTEERS"
  >("ALL");
  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");

  const loadDirectory = useCallback(async () => {
    setLoadingList(true);
    try {
      const [campsRes, locsRes, analyticsRes] = await Promise.all([
        fetchCampOperationsList({
          search: searchQuery,
          lifecycle_state: stateFilter,
          page_size: 40,
        }),
        fetchCampOperationLocations(),
        fetchCampAnalyticsSummary(),
      ]);
      setCamps(campsRes.items);
      setLocations(locsRes);
      setAnalytics(analyticsRes);
      setSelectedCampId((prev) => {
        if (prev && campsRes.items.some((c) => c.id === prev)) return prev;
        if (initialCampParam && campsRes.items.some((c) => c.id === initialCampParam)) {
          return initialCampParam;
        }
        return campsRes.items[0]?.id ?? "";
      });
    } catch (err) {
      pushToast({
        title: "Failed to load camp operations",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoadingList(false);
    }
  }, [initialCampParam, pushToast, searchQuery, stateFilter]);

  const loadWorkspace = useCallback(
    async (campId: string) => {
      if (!campId) {
        setWorkspace(null);
        return;
      }
      setLoadingWorkspace(true);
      try {
        const ws = await fetchCampOperationsWorkspace(campId);
        setWorkspace(ws);
      } catch (err) {
        pushToast({
          title: "Could not load camp workspace",
          description: extractApiErrorMessage(err),
          tone: "error",
        });
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (selectedCampId) {
      void loadWorkspace(selectedCampId);
    } else {
      setWorkspace(null);
    }
  }, [selectedCampId, loadWorkspace]);

  const refreshAll = async (targetCampId?: string) => {
    await loadDirectory();
    const idToLoad = targetCampId ?? selectedCampId;
    if (idToLoad) {
      await loadWorkspace(idToLoad);
    }
  };

  const openCreateCampModal = () => {
    setEditingCampId(null);
    setCampTitle("");
    setCampCategory("");
    setCampDescription("");
    setCampLocationId(locations[0]?.id ?? "");
    setCampSpecialties("");
    setCampFacilities("");
    setCampInstructions("");
    const startDefault = new Date(Date.now() + 3 * 24 * 3600 * 1000);
    const endDefault = new Date(startDefault.getTime() + 6 * 3600 * 1000);
    setCampStart(toLocalDateTimeInput(startDefault.toISOString()));
    setCampEnd(toLocalDateTimeInput(endDefault.toISOString()));
    setCampCapacity("100");
    setCampInitialState("DRAFT");
    setCampModalOpen(true);
  };

  const openEditCampModal = (camp: CampOperationItem) => {
    setEditingCampId(camp.id);
    setCampTitle(camp.title);
    setCampCategory(camp.category ?? "General Screening");
    setCampDescription(camp.description);
    setCampLocationId(camp.location_id);
    setCampSpecialties(camp.specialties.join(", "));
    setCampFacilities(camp.required_facilities.join(", "));
    setCampInstructions(camp.operational_instructions ?? "");
    setCampStart(toLocalDateTimeInput(camp.start_datetime));
    setCampEnd(toLocalDateTimeInput(camp.end_datetime));
    setCampCapacity(String(camp.max_capacity));
    setCampModalOpen(true);
  };

  const handleSaveCamp = async () => {
    const trimmedTitle = campTitle.trim();
    if (trimmedTitle.length < 3) {
      pushToast({
        title: "Camp Name required",
        description: "Camp Name must be at least 3 characters.",
        tone: "warning",
      });
      return;
    }
    if (!campLocationId) {
      pushToast({
        title: "Venue required",
        description: "Please select or create an active venue first.",
        tone: "warning",
      });
      return;
    }
    const start = new Date(campStart);
    const end = new Date(campEnd);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      pushToast({
        title: "Invalid schedule",
        description: "End Date & Time must be after Start Date & Time.",
        tone: "warning",
      });
      return;
    }
    const capacityNum = Number(campCapacity);
    if (!Number.isInteger(capacityNum) || capacityNum < 1 || capacityNum > 5000) {
      pushToast({
        title: "Invalid capacity",
        description: "Maximum Participants must be between 1 and 5000.",
        tone: "warning",
      });
      return;
    }
    setBusyAction(true);
    try {
      const specs = campSpecialties
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const facs = campFacilities
        .split(",")
        .map((f) => f.trim())
        .filter(Boolean);

      if (editingCampId) {
        await updateCampOperation(editingCampId, {
          title: trimmedTitle,
          category: campCategory || undefined,
          description: campDescription.trim(),
          location_id: campLocationId,
          specialties: specs,
          required_facilities: facs,
          operational_instructions: campInstructions || undefined,
          start_datetime: start.toISOString(),
          end_datetime: end.toISOString(),
          max_capacity: capacityNum,
        });
        pushToast({ title: "Camp details updated", tone: "success" });
        setCampModalOpen(false);
        await refreshAll(editingCampId);
      } else {
        const created = await createCampOperation({
          title: trimmedTitle,
          description: campDescription.trim(),
          location_id: campLocationId,
          specialties: specs,
          start_datetime: start.toISOString(),
          end_datetime: end.toISOString(),
          max_capacity: capacityNum,
          initial_state: campInitialState,
        });
        pushToast({
          title: "Health camp created",
          description: `Initialized in ${created.lifecycle_state} state. Assign staff and checklists below.`,
          tone: "success",
        });
        setCampModalOpen(false);
        setSelectedCampId(created.id);
        await refreshAll(created.id);
      }
    } catch (err) {
      pushToast({
        title: "Failed to save health camp",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleLifecycleAction = async (action: string, reason?: string) => {
    if (!workspace) return;
    setBusyAction(true);
    try {
      const updated = await transitionCampLifecycle(workspace.camp.id, action, reason);
      pushToast({
        title: "Lifecycle updated",
        description: `Camp transitioned to ${updated.lifecycle_state}.`,
        tone: "success",
      });
      setReasonModalAction(null);
      setTransitionReason("");
      await refreshAll(workspace.camp.id);
    } catch (err) {
      pushToast({
        title: "Transition blocked",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveVenue = async () => {
    setBusyAction(true);
    try {
      const facs = venueFacilities
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (editingVenueId) {
        await updateCampOperationLocation(editingVenueId, {
          name: venueName,
          address_line: venueAddress,
          city: venueCity,
          district: venueDistrict || null,
          facilities: facs,
          venue_capacity: venueCapacity ? Number(venueCapacity) : null,
          status: venueStatus,
        });
        pushToast({ title: "Venue updated", tone: "success" });
      } else {
        await createCampOperationLocation({
          name: venueName,
          address_line: venueAddress,
          city: venueCity,
          district: venueDistrict || null,
          facilities: facs,
          venue_capacity: venueCapacity ? Number(venueCapacity) : null,
        });
        pushToast({ title: "Venue created", tone: "success" });
      }
      setVenueModalOpen(false);
      await loadDirectory();
    } catch (err) {
      pushToast({
        title: "Venue operation failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddChecklist = async () => {
    if (!workspace || !chkTitle.trim()) return;
    setBusyAction(true);
    try {
      const summary = await addCampChecklistItem(workspace.camp.id, {
        phase: chkPhase,
        title: chkTitle.trim(),
        description: chkDesc.trim() || undefined,
        responsible_user_id: chkAssignee || null,
      });
      setWorkspace((prev) => (prev ? { ...prev, checklist: summary } : prev));
      setChkTitle("");
      setChkDesc("");
      pushToast({ title: "Checklist item added", tone: "success" });
      await loadDirectory();
    } catch (err) {
      pushToast({
        title: "Failed to add checklist item",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleChecklist = async (itemId: string, current: boolean) => {
    if (!workspace) return;
    try {
      const summary = await updateCampChecklistItem(workspace.camp.id, itemId, {
        is_completed: !current,
      });
      setWorkspace((prev) => (prev ? { ...prev, checklist: summary } : prev));
      await loadDirectory();
    } catch (err) {
      pushToast({
        title: "Checklist update failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleDeleteChecklist = async (itemId: string) => {
    if (!workspace) return;
    try {
      const summary = await deleteCampChecklistItem(workspace.camp.id, itemId);
      setWorkspace((prev) => (prev ? { ...prev, checklist: summary } : prev));
      await loadDirectory();
    } catch (err) {
      pushToast({
        title: "Delete failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleReportIssue = async () => {
    if (!workspace || !issTitle.trim() || !issDesc.trim()) return;
    setBusyAction(true);
    try {
      const issue = await reportCampOperationalIssue(workspace.camp.id, {
        category: issCategory,
        priority: issPriority,
        title: issTitle.trim(),
        description: issDesc.trim(),
      });
      setWorkspace((prev) =>
        prev ? { ...prev, issues: [issue, ...prev.issues] } : prev
      );
      setIssTitle("");
      setIssDesc("");
      pushToast({ title: "Operational issue logged", tone: "warning" });
      await loadDirectory();
    } catch (err) {
      pushToast({
        title: "Could not report issue",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateIssue = async () => {
    if (!workspace || !resolvingIssue) return;
    setBusyAction(true);
    try {
      const updated = await updateCampOperationalIssue(
        workspace.camp.id,
        resolvingIssue.id,
        {
          status: issueStatusDraft,
          resolution_notes: issueNotesDraft.trim() || undefined,
        }
      );
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              issues: prev.issues.map((i) => (i.id === updated.id ? updated : i)),
            }
          : prev
      );
      setResolvingIssue(null);
      setIssueNotesDraft("");
      pushToast({ title: "Issue updated", tone: "success" });
      await loadDirectory();
    } catch (err) {
      pushToast({
        title: "Failed to update issue",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleAssignDoctor = async () => {
    if (!workspace || !selectedDoctorId) return;
    setBusyAction(true);
    try {
      const doctors = await assignCampDoctorOp(workspace.camp.id, {
        user_id: selectedDoctorId,
        station_label: doctorStation.trim() || "General Clinic",
      });
      setWorkspace((prev) => (prev ? { ...prev, doctors } : prev));
      setSelectedDoctorId("");
      pushToast({ title: "Doctor assigned to camp", tone: "success" });
      await loadDirectory();
    } catch (err) {
      pushToast({
        title: "Doctor assignment blocked",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleAssignVolunteer = async () => {
    if (!workspace || !selectedVolunteerId) return;
    setBusyAction(true);
    try {
      const volunteers = await assignCampVolunteerOp(workspace.camp.id, {
        user_id: selectedVolunteerId,
        station_label: volunteerRole.trim() || "Registration Desk",
      });
      setWorkspace((prev) => (prev ? { ...prev, volunteers } : prev));
      setSelectedVolunteerId("");
      pushToast({ title: "Volunteer assigned to camp", tone: "success" });
      await loadDirectory();
    } catch (err) {
      pushToast({
        title: "Volunteer assignment blocked",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleSendAnnouncement = async () => {
    if (!workspace || !annTitle.trim() || !annMessage.trim()) return;
    setBusyAction(true);
    try {
      const res = await sendCampOperationalAnnouncement(workspace.camp.id, {
        audience: annAudience,
        title: annTitle.trim(),
        message: annMessage.trim(),
      });
      setAnnTitle("");
      setAnnMessage("");
      pushToast({
        title: "Announcement sent",
        description: res.message,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Announcement failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const chartData = useMemo(
    () =>
      (analytics?.camps ?? []).slice(0, 8).map((c) => ({
        name: c.title.length > 16 ? `${c.title.slice(0, 14)}…` : c.title,
        Registered: c.registered_count,
        Capacity: c.max_capacity,
        ChecklistPct: c.checklist_completion_percent,
      })),
    [analytics]
  );

  const staffOptions = useMemo(() => {
    if (!workspace) return [{ value: "", label: "Unassigned (Shared Task)" }];
    return [
      { value: "", label: "Unassigned (Shared Task)" },
      ...workspace.doctors.map((d) => ({
        value: d.user_id,
        label: `Dr. ${d.full_name} (${d.detail_label})`,
      })),
      ...workspace.volunteers.map((v) => ({
        value: v.user_id,
        label: `${v.full_name} (${v.detail_label})`,
      })),
    ];
  }, [workspace]);

  const camp = workspace?.camp ?? null;

  return (
    <div className="space-y-6">
      {/* Header & Command Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neon-cyan">
            {roleScope === "ADMIN"
              ? "Platform Governance & Lifecycle Control"
              : "Organizer Operations Command"}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-ink-primary sm:text-3xl">
            Advanced Camp Operations
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Coordinate 9-stage approvals, readiness checklists, field incidents, venues,
            and live capacity utilization.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button
            variant="outline"
            leftIcon={<MapPin className="h-4 w-4" />}
            onClick={() => {
              setEditingVenueId(null);
              setVenueName("");
              setVenueAddress("");
              setVenueCity("");
              setVenueDistrict("");
              setVenueModalOpen(true);
            }}
          >
            Manage Venues
          </Button>
          <Button
            variant="primary"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={openCreateCampModal}
          >
            New Health Camp
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <GlassCard className="p-4">
          <div className="flex items-center justify-between text-xs text-ink-secondary">
            <span>Total Managed Camps</span>
            <Tent className="h-4 w-4 text-neon-cyan" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-ink-primary">
            {analytics?.total_camps ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {analytics?.active_camps ?? 0} active ·{" "}
            {analytics?.pending_approval_camps ?? 0} awaiting approval
          </p>
        </GlassCard>

        <GlassCard className="p-4">
          <div className="flex items-center justify-between text-xs text-ink-secondary">
            <span>Capacity Utilization</span>
            <Users className="h-4 w-4 text-electric-blue" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-ink-primary">
            {analytics?.overall_utilization_rate ?? 0}%
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {analytics?.total_registered ?? 0} / {analytics?.total_capacity ?? 0} enrolled
          </p>
        </GlassCard>

        <GlassCard className="p-4">
          <div className="flex items-center justify-between text-xs text-ink-secondary">
            <span>Checklist Readiness</span>
            <ClipboardCheck className="h-4 w-4 text-clinical-emerald" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-ink-primary">
            {analytics?.avg_checklist_completion ?? 0}%
          </p>
          <p className="mt-1 text-xs text-ink-muted">Average readiness across camps</p>
        </GlassCard>

        <GlassCard className="p-4">
          <div className="flex items-center justify-between text-xs text-ink-secondary">
            <span>Open Operational Issues</span>
            <AlertTriangle className="h-4 w-4 text-triage-amber" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-ink-primary">
            {analytics?.open_issues_count ?? 0}
          </p>
          <p className="mt-1 text-xs text-rose-300">
            {analytics?.critical_issues_count ?? 0} high / critical priority
          </p>
        </GlassCard>
      </div>

      {/* Main Split: Directory Rail + Command Workspace */}
      <div className="grid gap-6 xl:grid-cols-12">
        <GlassCard className="space-y-4 p-4 xl:col-span-4">
          <div className="space-y-3">
            <Input
              label="Filter Camps"
              placeholder="Search title, city, venue..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <Select
              label="Lifecycle State"
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value as CampLifecycleState | "")}
              options={[
                { value: "", label: "All Lifecycle States" },
                ...Object.entries(LIFECYCLE_BADGE).map(([value, meta]) => ({
                  value,
                  label: meta.label,
                })),
              ]}
            />
          </div>

          <div className="max-h-[580px] space-y-2.5 overflow-y-auto pr-1">
            {loadingList ? (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            ) : camps.length === 0 ? (
              <EmptyState
                icon={<Search className="h-5 w-5" />}
                title="No camps found"
                description="Create a health camp or adjust your lifecycle filters."
              />
            ) : (
              camps.map((item) => {
                const selected = item.id === selectedCampId;
                const badge = LIFECYCLE_BADGE[item.lifecycle_state];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedCampId(item.id)}
                    className={`w-full rounded-xl border p-3.5 text-left transition-all ${
                      selected
                        ? "border-brand-turquoise bg-mint-surface shadow-teal-sm"
                        : "border-clinical-border bg-soft-bg hover:border-brand-turquoise/50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-ink-primary">{item.title}</p>
                      <Badge label={badge.label} tone={badge.tone} />
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">
                      {item.location_name} · {item.city}
                      {item.district ? ` (${item.district})` : ""}
                    </p>
                    <div className="mt-2.5 flex items-center justify-between text-[11px] text-ink-muted">
                      <span>
                        {item.registered_count}/{item.max_capacity} enrolled
                      </span>
                      <span>{item.checklist_completion_percent}% ready</span>
                      {item.open_issues_count > 0 ? (
                        <span className="font-medium text-amber-700">
                          {item.open_issues_count} open issue(s)
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </GlassCard>

        <div className="space-y-5 xl:col-span-8">
          {loadingWorkspace ? (
            <GlassCard className="flex min-h-[420px] items-center justify-center p-10">
              <Spinner />
            </GlassCard>
          ) : !workspace || !camp ? (
            <GlassCard className="p-10">
              <EmptyState
                icon={<Tent className="h-6 w-6" />}
                title="Select a Health Camp"
                description="Choose a camp on the left or create a new camp to manage its lifecycle, checklists, staff, and incidents."
                action={
                  <Button
                    variant="primary"
                    leftIcon={<Plus className="h-4 w-4" />}
                    onClick={openCreateCampModal}
                  >
                    Create Health Camp
                  </Button>
                }
              />
            </GlassCard>
          ) : (
            <>
              {/* Active Camp Header + Lifecycle Transitions */}
              <GlassCard className="space-y-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        label={LIFECYCLE_BADGE[camp.lifecycle_state].label}
                        tone={LIFECYCLE_BADGE[camp.lifecycle_state].tone}
                        dot
                      />
                      {camp.category ? <Badge label={camp.category} tone="info" /> : null}
                    </div>
                    <h2 className="mt-2 font-display text-xl font-bold text-ink-primary">
                      {camp.title}
                    </h2>
                    <p className="mt-1 text-xs text-ink-secondary">
                      {camp.location_name}, {camp.address_line}, {camp.city}
                      {camp.organizer_name
                        ? ` · Organized by ${camp.organizer_name}`
                        : ""}
                    </p>
                  </div>

                  {camp.lifecycle_state !== "COMPLETED" &&
                  camp.lifecycle_state !== "CANCELLED" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                      onClick={() => openEditCampModal(camp)}
                    >
                      Edit Camp
                    </Button>
                  ) : null}
                </div>

                {camp.cancellation_reason ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                    <strong>Cancellation Reason:</strong> {camp.cancellation_reason}
                  </div>
                ) : null}

                <div className="grid gap-4 sm:grid-cols-2">
                  <ProgressBar
                    label={`Enrollment Capacity (${camp.registered_count}/${camp.max_capacity})`}
                    value={
                      camp.max_capacity > 0
                        ? Math.round((camp.registered_count / camp.max_capacity) * 100)
                        : 0
                    }
                    tone="cyan"
                  />
                  <ProgressBar
                    label={`Operational Readiness (${workspace.checklist.completed_items}/${workspace.checklist.total_items} tasks)`}
                    value={workspace.checklist.completion_percent}
                    tone="emerald"
                  />
                </div>

                {/* Action Bar */}
                {workspace.allowed_actions.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-clinical-border pt-3">
                    <span className="mr-1 text-xs font-medium text-ink-muted">
                      Lifecycle Actions:
                    </span>
                    {workspace.allowed_actions.map((action) => {
                      const meta = ACTION_META[action] ?? {
                        label: action,
                        variant: "secondary" as const,
                      };
                      return (
                        <Button
                          key={action}
                          size="sm"
                          variant={meta.variant}
                          disabled={busyAction}
                          onClick={() => {
                            if (meta.needsReason) {
                              setReasonModalAction(action);
                              setTransitionReason("");
                            } else {
                              void handleLifecycleAction(action);
                            }
                          }}
                        >
                          {meta.label}
                        </Button>
                      );
                    })}
                  </div>
                ) : null}
              </GlassCard>

              <Tabs
                layoutGroupId="camp-ops-tabs"
                activeId={activeTab}
                onChange={setActiveTab}
                tabs={[
                  {
                    id: "lifecycle",
                    label: "Details & History",
                    icon: <History className="h-3.5 w-3.5" />,
                  },
                  {
                    id: "checklist",
                    label: `Checklists (${workspace.checklist.completed_items}/${workspace.checklist.total_items})`,
                    icon: <CheckSquare className="h-3.5 w-3.5" />,
                  },
                  {
                    id: "issues",
                    label: `Issues (${workspace.issues.length})`,
                    icon: <AlertTriangle className="h-3.5 w-3.5" />,
                  },
                  {
                    id: "coordination",
                    label: "Staff & Comms",
                    icon: <Stethoscope className="h-3.5 w-3.5" />,
                  },
                  {
                    id: "analytics",
                    label: "Analytics",
                    icon: <BarChart3 className="h-3.5 w-3.5" />,
                  },
                ]}
              />

              {/* TAB 1: Lifecycle & Metadata */}
              {activeTab === "lifecycle" ? (
                <div className="grid gap-5 lg:grid-cols-2">
                  <GlassCard className="space-y-3 p-5">
                    <h3 className="font-display text-base font-semibold text-ink-primary">
                      Operational Specification
                    </h3>
                    <p className="text-sm text-ink-secondary">{camp.description}</p>
                    <div className="space-y-2 border-t border-white/10 pt-3 text-xs text-ink-secondary">
                      <div className="flex items-center gap-2">
                        <CalendarClock className="h-4 w-4 text-neon-cyan" />
                        <span>
                          {new Date(camp.start_datetime).toLocaleString()} →{" "}
                          {new Date(camp.end_datetime).toLocaleString()}
                        </span>
                      </div>
                      <p>
                        <strong className="text-ink-primary">Required Facilities:</strong>{" "}
                        {camp.required_facilities.length > 0
                          ? camp.required_facilities.join(", ")
                          : "Standard field setup"}
                      </p>
                      <p>
                        <strong className="text-ink-primary">Venue Facilities:</strong>{" "}
                        {camp.venue_facilities.length > 0
                          ? camp.venue_facilities.join(", ")
                          : "None listed"}
                      </p>
                      {camp.operational_instructions ? (
                        <p>
                          <strong className="text-ink-primary">Instructions:</strong>{" "}
                          {camp.operational_instructions}
                        </p>
                      ) : null}
                    </div>
                  </GlassCard>

                  <GlassCard className="space-y-3 p-5">
                    <h3 className="font-display text-base font-semibold text-ink-primary">
                      Lifecycle Audit Timeline
                    </h3>
                    <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                      {workspace.lifecycle_history.map((h) => (
                        <div
                          key={h.id}
                          className="rounded-xl border border-white/10 bg-obsidian/60 p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-neon-cyan">
                              {h.from_state ? `${h.from_state} → ` : ""}
                              {h.to_state}
                            </span>
                            <span className="text-ink-muted">
                              {new Date(h.changed_at).toLocaleString()}
                            </span>
                          </div>
                          {h.changed_by_name ? (
                            <p className="mt-1 text-ink-secondary">
                              By {h.changed_by_name}
                            </p>
                          ) : null}
                          {h.reason ? (
                            <p className="mt-1 italic text-ink-muted">“{h.reason}”</p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </GlassCard>
                </div>
              ) : null}

              {/* TAB 2: Before/During/After Operational Checklists */}
              {activeTab === "checklist" ? (
                <GlassCard className="space-y-5 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-ink-primary">
                        Before / During / After Camp Readiness
                      </h3>
                      <p className="text-xs text-ink-secondary">
                        {workspace.checklist.completed_items} completed ·{" "}
                        {workspace.checklist.overdue_items} overdue
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {workspace.checklist.phases.map((p) => (
                        <Badge
                          key={p.phase}
                          label={`${PHASE_LABELS[p.phase]}: ${p.completed}/${p.total}`}
                          tone={
                            p.completed === p.total && p.total > 0 ? "emerald" : "neutral"
                          }
                        />
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-3 rounded-xl border border-white/10 bg-obsidian/50 p-4 sm:grid-cols-12">
                    <div className="sm:col-span-3">
                      <Select
                        label="Phase"
                        value={chkPhase}
                        onChange={(e) => setChkPhase(e.target.value as ChecklistPhase)}
                        options={[
                          { value: "BEFORE_CAMP", label: "Before Camp" },
                          { value: "DURING_CAMP", label: "During Camp" },
                          { value: "AFTER_CAMP", label: "After Camp" },
                        ]}
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <Input
                        label="Task Title"
                        placeholder="Verify cold chain generator..."
                        value={chkTitle}
                        onChange={(e) => setChkTitle(e.target.value)}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <Select
                        label="Assignee"
                        value={chkAssignee}
                        onChange={(e) => setChkAssignee(e.target.value)}
                        options={staffOptions}
                      />
                    </div>
                    <div className="flex items-end sm:col-span-2">
                      <Button
                        variant="primary"
                        className="w-full"
                        loading={busyAction}
                        onClick={handleAddChecklist}
                      >
                        Add Task
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {workspace.checklist.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian/50 p-3.5"
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleChecklist(item.id, item.is_completed)
                            }
                            className="mt-0.5 text-neon-cyan hover:opacity-80"
                            aria-label={`Toggle ${item.title}`}
                          >
                            {item.is_completed ? (
                              <CheckCircle2 className="h-5 w-5 text-clinical-emerald" />
                            ) : (
                              <Square className="h-5 w-5 text-ink-muted" />
                            )}
                          </button>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-sm font-medium ${
                                  item.is_completed
                                    ? "text-ink-muted line-through"
                                    : "text-ink-primary"
                                }`}
                              >
                                {item.title}
                              </span>
                              <Badge label={PHASE_LABELS[item.phase]} tone="neutral" />
                              {item.is_overdue ? (
                                <Badge label="Overdue" tone="crimson" />
                              ) : null}
                            </div>
                            <p className="mt-0.5 text-xs text-ink-secondary">
                              {item.responsible_name
                                ? `Assigned to ${item.responsible_name}`
                                : "Shared operations checklist"}
                              {item.completed_by_name
                                ? ` · Completed by ${item.completed_by_name}`
                                : ""}
                            </p>
                          </div>
                        </div>

                        <Button
                          size="sm"
                          variant="ghost"
                          leftIcon={<Trash2 className="h-3.5 w-3.5 text-rose-300" />}
                          onClick={() => void handleDeleteChecklist(item.id)}
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                  </div>
                </GlassCard>
              ) : null}

              {/* TAB 3: Operational Incidents & Issues */}
              {activeTab === "issues" ? (
                <div className="space-y-5">
                  <GlassCard className="space-y-3 p-5">
                    <h3 className="font-display text-base font-semibold text-ink-primary">
                      Report Non-Clinical Operational Issue
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Select
                        label="Category"
                        value={issCategory}
                        onChange={(e) =>
                          setIssCategory(e.target.value as CampIssueCategory)
                        }
                        options={[
                          { value: "EQUIPMENT", label: "Equipment" },
                          { value: "STAFFING", label: "Staffing" },
                          { value: "VENUE", label: "Venue" },
                          { value: "REGISTRATION", label: "Registration" },
                          { value: "SCHEDULING", label: "Scheduling" },
                          { value: "SAFETY", label: "Safety" },
                          { value: "OTHER", label: "Other" },
                        ]}
                      />
                      <Select
                        label="Priority"
                        value={issPriority}
                        onChange={(e) =>
                          setIssPriority(e.target.value as CampIssuePriority)
                        }
                        options={[
                          { value: "LOW", label: "Low" },
                          { value: "MEDIUM", label: "Medium" },
                          { value: "HIGH", label: "High" },
                          { value: "CRITICAL", label: "Critical" },
                        ]}
                      />
                      <Input
                        label="Short Title"
                        placeholder="Power backup voltage drop..."
                        value={issTitle}
                        onChange={(e) => setIssTitle(e.target.value)}
                      />
                    </div>
                    <Textarea
                      label="Operational Description (No Patient Clinical Data)"
                      placeholder="Describe facility, queue, or equipment issue..."
                      value={issDesc}
                      onChange={(e) => setIssDesc(e.target.value)}
                    />
                    <div className="flex justify-end">
                      <Button
                        variant="primary"
                        loading={busyAction}
                        leftIcon={<AlertTriangle className="h-4 w-4" />}
                        onClick={handleReportIssue}
                      >
                        Log Operational Issue
                      </Button>
                    </div>
                  </GlassCard>

                  <GlassCard className="space-y-3 p-5">
                    <h3 className="font-display text-base font-semibold text-ink-primary">
                      Incident Tracker & Audit History
                    </h3>
                    {workspace.issues.length === 0 ? (
                      <EmptyState
                        icon={<ShieldCheck className="h-5 w-5" />}
                        title="No operational issues"
                        description="All field logistics and equipment checks are running smoothly."
                      />
                    ) : (
                      <div className="space-y-3">
                        {workspace.issues.map((issue) => (
                          <div
                            key={issue.id}
                            className="space-y-2 rounded-xl border border-white/10 bg-obsidian/55 p-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge
                                    label={issue.priority}
                                    tone={ISSUE_PRIORITY_TONE[issue.priority]}
                                  />
                                  <Badge
                                    label={issue.status}
                                    tone={ISSUE_STATUS_TONE[issue.status]}
                                  />
                                  <Badge label={issue.category} tone="neutral" />
                                </div>
                                <p className="mt-1.5 font-semibold text-ink-primary">
                                  {issue.title}
                                </p>
                              </div>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setResolvingIssue(issue);
                                  setIssueStatusDraft(
                                    issue.status === "OPEN" ? "IN_PROGRESS" : "RESOLVED"
                                  );
                                  setIssueNotesDraft(issue.resolution_notes ?? "");
                                }}
                              >
                                Update Status
                              </Button>
                            </div>
                            <p className="text-xs text-ink-secondary">
                              {issue.description}
                            </p>
                            {issue.resolution_notes ? (
                              <p className="rounded-lg border border-clinical-emerald/30 bg-clinical-emerald/10 px-3 py-1.5 text-xs text-emerald-200">
                                Resolution: {issue.resolution_notes}
                              </p>
                            ) : null}
                            <div className="border-t border-white/10 pt-2 text-[11px] text-ink-muted">
                              Reported by {issue.reported_by_name ?? "Staff"} ·{" "}
                              {issue.history.length} audit entry(ies)
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </GlassCard>
                </div>
              ) : null}

              {/* TAB 4: Staff Coordination & Operational Announcements */}
              {activeTab === "coordination" ? (
                <div className="space-y-5">
                  <div className="grid gap-5 lg:grid-cols-2">
                    <GlassCard className="space-y-4 p-5">
                      <h3 className="font-display text-base font-semibold text-ink-primary">
                        Assigned Doctors ({workspace.doctors.length})
                      </h3>
                      <div className="grid gap-2 sm:grid-cols-12">
                        <div className="sm:col-span-6">
                          <Select
                            label="Verified Doctor"
                            value={selectedDoctorId}
                            onChange={(e) => setSelectedDoctorId(e.target.value)}
                            placeholder="Select doctor..."
                            options={workspace.eligible_doctors.map((d) => ({
                              value: d.user_id,
                              label: `${d.full_name} (${d.detail_label})`,
                            }))}
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <Input
                            label="Station"
                            value={doctorStation}
                            onChange={(e) => setDoctorStation(e.target.value)}
                          />
                        </div>
                        <div className="flex items-end sm:col-span-2">
                          <Button
                            size="sm"
                            className="w-full"
                            onClick={handleAssignDoctor}
                          >
                            Add
                          </Button>
                        </div>
                      </div>
                      <div className="space-y-2">
                        {workspace.doctors.map((doc) => (
                          <div
                            key={doc.user_id}
                            className="flex items-center justify-between rounded-lg border border-white/10 bg-obsidian/50 px-3 py-2 text-xs"
                          >
                            <div>
                              <p className="font-medium text-ink-primary">
                                {doc.full_name}
                              </p>
                              <p className="text-ink-muted">{doc.detail_label}</p>
                            </div>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={async () => {
                                await removeCampDoctorOp(camp.id, doc.user_id);
                                await refreshAll(camp.id);
                              }}
                            >
                              <XCircle className="h-4 w-4 text-rose-300" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </GlassCard>

                    <GlassCard className="space-y-4 p-5">
                      <h3 className="font-display text-base font-semibold text-ink-primary">
                        Assigned Volunteers ({workspace.volunteers.length})
                      </h3>
                      <div className="grid gap-2 sm:grid-cols-12">
                        <div className="sm:col-span-6">
                          <Select
                            label="Active Volunteer"
                            value={selectedVolunteerId}
                            onChange={(e) => setSelectedVolunteerId(e.target.value)}
                            placeholder="Select volunteer..."
                            options={workspace.eligible_volunteers.map((v) => ({
                              value: v.user_id,
                              label: v.full_name,
                            }))}
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <Input
                            label="Role"
                            value={volunteerRole}
                            onChange={(e) => setVolunteerRole(e.target.value)}
                          />
                        </div>
                        <div className="flex items-end sm:col-span-2">
                          <Button
                            size="sm"
                            className="w-full"
                            onClick={handleAssignVolunteer}
                          >
                            Add
                          </Button>
                        </div>
                      </div>
                      <div className="space-y-2">
                        {workspace.volunteers.map((vol) => (
                          <div
                            key={vol.user_id}
                            className="flex items-center justify-between rounded-lg border border-white/10 bg-obsidian/50 px-3 py-2 text-xs"
                          >
                            <div>
                              <p className="font-medium text-ink-primary">
                                {vol.full_name}
                              </p>
                              <p className="text-ink-muted">
                                {vol.detail_label} · {vol.assignment_status}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={async () => {
                                await removeCampVolunteerOp(camp.id, vol.user_id);
                                await refreshAll(camp.id);
                              }}
                            >
                              <XCircle className="h-4 w-4 text-rose-300" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </GlassCard>
                  </div>

                  <GlassCard className="space-y-3 p-5">
                    <h3 className="font-display text-base font-semibold text-ink-primary">
                      Broadcast Camp Operational Notice
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Select
                        label="Audience"
                        value={annAudience}
                        onChange={(e) =>
                          setAnnAudience(
                            e.target.value as
                              "ALL" | "PATIENTS" | "DOCTORS" | "VOLUNTEERS"
                          )
                        }
                        options={[
                          { value: "ALL", label: "All Participants & Staff" },
                          { value: "PATIENTS", label: "Registered Patients" },
                          { value: "DOCTORS", label: "Assigned Doctors" },
                          { value: "VOLUNTEERS", label: "Assigned Volunteers" },
                        ]}
                      />
                      <div className="sm:col-span-2">
                        <Input
                          label="Headline"
                          placeholder="Gate B opened for morning triage check-in"
                          value={annTitle}
                          onChange={(e) => setAnnTitle(e.target.value)}
                        />
                      </div>
                    </div>
                    <Textarea
                      label="Operational Message"
                      placeholder="Share arrival instructions, parking gates, or timing updates..."
                      value={annMessage}
                      onChange={(e) => setAnnMessage(e.target.value)}
                    />
                    <div className="flex justify-end">
                      <Button
                        variant="primary"
                        loading={busyAction}
                        leftIcon={<Megaphone className="h-4 w-4" />}
                        onClick={handleSendAnnouncement}
                      >
                        Dispatch Announcement
                      </Button>
                    </div>
                  </GlassCard>
                </div>
              ) : null}

              {/* TAB 5: Analytics */}
              {activeTab === "analytics" ? (
                <ChartContainer
                  title="Camp Capacity & Registration Performance"
                  subtitle="Real-time aggregate enrollment vs max capacity across active camps"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(255,255,255,0.08)"
                      />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                      <YAxis stroke="#94a3b8" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0D1626",
                          borderColor: "rgba(34,211,238,0.3)",
                          borderRadius: "12px",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="Capacity" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Registered" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartContainer>
              ) : null}
            </>
          )}
        </div>
      </div>

      {/* Modal: Lifecycle Reason Prompt (Reject / Cancel) */}
      <Dialog
        open={Boolean(reasonModalAction)}
        onClose={() => setReasonModalAction(null)}
        title={
          reasonModalAction === "cancel"
            ? "Cancel Health Camp"
            : "Return / Reject Health Camp"
        }
        description="Provide an operational reason. This is logged in immutable audit history and dispatched to stakeholders."
        footer={
          <>
            <Button variant="ghost" onClick={() => setReasonModalAction(null)}>
              Back
            </Button>
            <Button
              variant="danger"
              loading={busyAction}
              onClick={() => {
                if (reasonModalAction) {
                  void handleLifecycleAction(reasonModalAction, transitionReason);
                }
              }}
            >
              Confirm Action
            </Button>
          </>
        }
      >
        <Textarea
          label="Reason"
          required
          placeholder="Specify why the camp is being cancelled or returned for changes..."
          value={transitionReason}
          onChange={(e) => setTransitionReason(e.target.value)}
        />
      </Dialog>

      {/* Modal: Create / Edit Health Camp */}
      <Dialog
        open={campModalOpen}
        onClose={() => setCampModalOpen(false)}
        title={editingCampId ? "Edit Health Camp Operations" : "Create Health Camp"}
        className="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCampModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busyAction}
              disabled={locations.length === 0}
              onClick={handleSaveCamp}
            >
              {editingCampId ? "Save Changes" : "Create Health Camp"}
            </Button>
          </>
        }
      >
        <div className="grid max-h-[68vh] gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
          {locations.length === 0 ? (
            <div className="sm:col-span-2">
              <Alert
                variant="warning"
                title="No Venues Available"
                description="Create an active venue before launching a health camp."
                action={
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setCampModalOpen(false);
                      setVenueModalOpen(true);
                    }}
                  >
                    Create Venue
                  </Button>
                }
              />
            </div>
          ) : null}
          <div className="sm:col-span-2">
            <Input
              label="Camp Name"
              required
              placeholder="e.g. Eastside Preventive Screening Drive"
              value={campTitle}
              onChange={(e) => setCampTitle(e.target.value)}
            />
          </div>
          <Select
            label="Venue / Location"
            required
            disabled={locations.length === 0}
            placeholder={locations.length ? "Select venue..." : "No venues available"}
            value={campLocationId}
            onChange={(e) => setCampLocationId(e.target.value)}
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
            value={campCapacity}
            onChange={(e) => setCampCapacity(e.target.value)}
          />
          <Input
            label="Start Date & Time"
            type="datetime-local"
            required
            value={campStart}
            onChange={(e) => setCampStart(e.target.value)}
          />
          <Input
            label="End Date & Time"
            type="datetime-local"
            required
            value={campEnd}
            onChange={(e) => setCampEnd(e.target.value)}
          />
          <div className="sm:col-span-2">
            <Input
              label="Medical Specialties (Optional)"
              placeholder="e.g. General Medicine, Pediatrics, Vision Care (comma-separated)"
              value={campSpecialties}
              onChange={(e) => setCampSpecialties(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <Textarea
              label="Description (Optional)"
              rows={3}
              placeholder="Optional: describe screenings, eligibility notes, or arrival instructions..."
              value={campDescription}
              onChange={(e) => setCampDescription(e.target.value)}
            />
          </div>
          {editingCampId ? (
            <>
              <Input
                label="Category"
                value={campCategory}
                onChange={(e) => setCampCategory(e.target.value)}
              />
              <Input
                label="Required Facilities (comma-separated)"
                value={campFacilities}
                onChange={(e) => setCampFacilities(e.target.value)}
              />
              <div className="sm:col-span-2">
                <Textarea
                  label="Field Operational Instructions"
                  value={campInstructions}
                  onChange={(e) => setCampInstructions(e.target.value)}
                />
              </div>
            </>
          ) : null}
        </div>
      </Dialog>

      {/* Modal: Venue Directory & Edit */}
      <Dialog
        open={venueModalOpen}
        onClose={() => setVenueModalOpen(false)}
        title="Camp Venue Management"
        className="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setVenueModalOpen(false)}>
              Close
            </Button>
            <Button variant="primary" loading={busyAction} onClick={handleSaveVenue}>
              {editingVenueId ? "Update Venue" : "Create Venue"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {locations.length > 0 ? (
            <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto border-b border-white/10 pb-3">
              {locations.map((loc) => (
                <Button
                  key={loc.id}
                  size="sm"
                  variant={editingVenueId === loc.id ? "primary" : "outline"}
                  onClick={() => {
                    setEditingVenueId(loc.id);
                    setVenueName(loc.name);
                    setVenueAddress(loc.address_line);
                    setVenueCity(loc.city);
                    setVenueDistrict(loc.district ?? "");
                    setVenueFacilities(loc.facilities.join(", "));
                    setVenueCapacity(
                      loc.venue_capacity ? String(loc.venue_capacity) : ""
                    );
                    setVenueStatus(loc.status);
                  }}
                >
                  {loc.name} ({loc.status})
                </Button>
              ))}
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Venue Name"
              required
              value={venueName}
              onChange={(e) => setVenueName(e.target.value)}
            />
            <Input
              label="Address"
              required
              value={venueAddress}
              onChange={(e) => setVenueAddress(e.target.value)}
            />
            <Input
              label="City"
              required
              value={venueCity}
              onChange={(e) => setVenueCity(e.target.value)}
            />
            <Input
              label="District / Ward"
              value={venueDistrict}
              onChange={(e) => setVenueDistrict(e.target.value)}
            />
            <Input
              label="Venue Capacity"
              type="number"
              value={venueCapacity}
              onChange={(e) => setVenueCapacity(e.target.value)}
            />
            {editingVenueId ? (
              <Select
                label="Venue Status"
                value={venueStatus}
                onChange={(e) =>
                  setVenueStatus(e.target.value as "ACTIVE" | "INACTIVE" | "MAINTENANCE")
                }
                options={[
                  { value: "ACTIVE", label: "Active" },
                  { value: "MAINTENANCE", label: "Maintenance" },
                  { value: "INACTIVE", label: "Inactive" },
                ]}
              />
            ) : null}
            <div className="sm:col-span-2">
              <Input
                label="Available Facilities (comma-separated)"
                value={venueFacilities}
                onChange={(e) => setVenueFacilities(e.target.value)}
              />
            </div>
          </div>
        </div>
      </Dialog>

      {/* Modal: Update Issue Status */}
      <Dialog
        open={Boolean(resolvingIssue)}
        onClose={() => setResolvingIssue(null)}
        title="Update Operational Issue"
        description={resolvingIssue?.title}
        footer={
          <>
            <Button variant="ghost" onClick={() => setResolvingIssue(null)}>
              Cancel
            </Button>
            <Button variant="primary" loading={busyAction} onClick={handleUpdateIssue}>
              Save Status
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            label="Issue Status"
            value={issueStatusDraft}
            onChange={(e) => setIssueStatusDraft(e.target.value as CampIssueStatus)}
            options={[
              { value: "OPEN", label: "Open" },
              { value: "ACKNOWLEDGED", label: "Acknowledged" },
              { value: "IN_PROGRESS", label: "In Progress" },
              { value: "RESOLVED", label: "Resolved" },
              { value: "CLOSED", label: "Closed" },
            ]}
          />
          <Textarea
            label="Status / Resolution Notes"
            placeholder="Required when marking issue RESOLVED or CLOSED..."
            value={issueNotesDraft}
            onChange={(e) => setIssueNotesDraft(e.target.value)}
          />
        </div>
      </Dialog>
    </div>
  );
}
