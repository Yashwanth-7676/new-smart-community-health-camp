import type {
  CommandCenterCampChoice,
  CommandCenterToggleItem,
  CommandCenterZoneData,
  CommandTone,
} from "@/components/command-center/types";
import type { CampLifecycleState } from "@/types/auth";
import type {
  CampOperationItem,
  CampOperationsWorkspaceResponse,
} from "@/types/camp-operations";

const LIFECYCLE_LABEL: Record<CampLifecycleState, string> = {
  DRAFT: "Draft",
  PENDING_APPROVAL: "Pending Approval",
  APPROVED: "Approved",
  SCHEDULED: "Scheduled",
  REGISTRATION_OPEN: "Registration Open",
  REGISTRATION_CLOSED: "Registration Closed",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export function lifecycleTone(state?: CampLifecycleState): CommandTone {
  switch (state) {
    case "IN_PROGRESS":
    case "REGISTRATION_OPEN":
    case "APPROVED":
      return "emerald";
    case "PENDING_APPROVAL":
    case "REGISTRATION_CLOSED":
      return "amber";
    case "CANCELLED":
      return "crimson";
    case "SCHEDULED":
      return "blue";
    default:
      return "cyan";
  }
}

export function toCampChoice(camp: CampOperationItem): CommandCenterCampChoice {
  return {
    id: camp.id,
    title: camp.title,
    locationLabel: camp.city ? `${camp.location_name}, ${camp.city}` : camp.location_name,
    lifecycleLabel: LIFECYCLE_LABEL[camp.lifecycle_state] ?? camp.status,
    tone: lifecycleTone(camp.lifecycle_state),
  };
}

interface BuildZonesParams {
  roleScope: "ADMIN" | "ORGANIZER";
  camp: CampOperationItem | null;
  workspace: CampOperationsWorkspaceResponse | null;
  totals: {
    totalCamps: number;
    ongoingCamps: number;
    upcomingCamps: number;
    primaryPopulationLabel: string;
    primaryPopulationValue: number;
    doctorsCount: number;
    pendingDoctorsCount?: number;
    volunteersCount: number;
    appointmentsOrPendingCount: number;
    appointmentsOrPendingLabel: string;
  };
  busyActionId: string | null;
  onToggleRegistrationGate?: (open: boolean) => void | Promise<void>;
  onToggleChecklistItem?: (
    itemId: string,
    nextCompleted: boolean
  ) => void | Promise<void>;
}

/**
 * Maps verified Admin or Organizer API responses into the 5 synchronized Camp Command Center zones.
 * Never fabricates telemetry: falls back strictly to 0 and empty-state notices when no data exists.
 */
export function buildCampCommandZones({
  roleScope,
  camp,
  workspace,
  totals,
  busyActionId,
  onToggleRegistrationGate,
  onToggleChecklistItem,
}: BuildZonesParams): CommandCenterZoneData[] {
  const baseHref = roleScope === "ADMIN" ? "/dashboard/admin" : "/dashboard/organizer";
  const opsHref = camp
    ? `${baseHref}/operations?campId=${camp.id}`
    : `${baseHref}/operations`;

  const registeredCount = camp?.registered_count ?? 0;
  const maxCapacity = Math.max(1, camp?.max_capacity ?? 0);
  const attendedCount = camp?.attended_count ?? 0;
  const remainingSpots = camp?.remaining_spots ?? 0;

  const canOpenReg = Boolean(workspace?.allowed_actions.includes("open_registration"));
  const canCloseReg = Boolean(workspace?.allowed_actions.includes("close_registration"));
  const regGateChecked = camp?.lifecycle_state === "REGISTRATION_OPEN";
  const regGateEditable =
    Boolean(onToggleRegistrationGate) && (canOpenReg || canCloseReg);

  const openIssues = camp?.open_issues_count ?? 0;
  const checklistPct = Math.round(
    workspace?.checklist.completion_percent ?? camp?.checklist_completion_percent ?? 0
  );
  const overdueChecklist = workspace?.checklist.overdue_items ?? 0;

  const doctorsAssigned = workspace?.doctors.length ?? camp?.assigned_doctors_count ?? 0;
  const volunteersAssigned =
    workspace?.volunteers.length ?? camp?.assigned_volunteers_count ?? 0;

  const waitingCount = Math.max(0, registeredCount - attendedCount);
  const pendingReviewCount = totals.pendingDoctorsCount ?? 0;

  const checklistToggles: CommandCenterToggleItem[] = (
    workspace?.checklist.items.slice(0, 2) ?? []
  ).map((item) => ({
    id: item.id,
    label: item.title,
    description: `${item.phase.replace(/_/g, " ")} readiness checkpoint`,
    checked: item.is_completed,
    statusText: item.is_completed ? "Completed" : item.is_overdue ? "Overdue" : "Pending",
    tone: item.is_completed ? "emerald" : item.is_overdue ? "amber" : "cyan",
    canEdit: Boolean(onToggleChecklistItem),
    loading: busyActionId === item.id,
    onToggle: (next) => onToggleChecklistItem?.(item.id, next),
  }));

  const pharmacyToggles: CommandCenterToggleItem[] =
    checklistToggles.length > 0
      ? checklistToggles
      : [
          {
            id: "readiness-readonly",
            label: "Supply & Checklist Verification",
            description: camp
              ? "Select an active camp with operational tasks to toggle checkpoints."
              : "No active camp workspace loaded.",
            checked: checklistPct >= 100 && camp !== null,
            statusText: camp ? `${checklistPct}% Complete` : "Unavailable",
            tone: openIssues > 0 ? "amber" : checklistPct >= 100 ? "emerald" : "cyan",
            canEdit: false,
          },
        ];

  return [
    {
      id: "overview",
      label: "Camp Command Pavilion",
      shortLabel: "Overview",
      subtitle: camp
        ? `${camp.title} · ${camp.location_name}`
        : "System-wide community camp telemetry",
      statusLabel: camp
        ? (LIFECYCLE_LABEL[camp.lifecycle_state] ?? camp.status)
        : totals.ongoingCamps > 0
          ? `${totals.ongoingCamps} Live`
          : "Standby",
      tone: camp
        ? lifecycleTone(camp.lifecycle_state)
        : totals.ongoingCamps > 0
          ? "emerald"
          : "cyan",
      summaryLabel: "Active / Total Camps",
      summaryValue: `${totals.ongoingCamps + totals.upcomingCamps} / ${totals.totalCamps}`,
      metrics: [
        {
          id: "ov-capacity",
          label: camp ? "Selected Camp Enrollment" : "Upcoming Camp Ratio",
          valueLabel: camp
            ? `${registeredCount} / ${camp.max_capacity}`
            : `${totals.upcomingCamps} / ${Math.max(0, totals.totalCamps)}`,
          value: camp ? registeredCount : totals.upcomingCamps,
          max: camp ? maxCapacity : Math.max(1, totals.totalCamps),
          tone: "cyan",
          supportingText: camp
            ? `${remainingSpots} spots remaining in active camp`
            : `${totals.ongoingCamps} camp(s) operating right now`,
        },
        {
          id: "ov-ops",
          label: "Operational Readiness",
          valueLabel: `${checklistPct}%`,
          value: checklistPct,
          max: 100,
          tone: openIssues > 0 ? "amber" : checklistPct >= 80 ? "emerald" : "blue",
          supportingText:
            openIssues > 0
              ? `${openIssues} open operational issue(s) flagged`
              : "Zero critical camp blockers reported",
        },
      ],
      highlights: [
        {
          id: "hl-pop",
          title: totals.primaryPopulationLabel,
          subtitle: "Verified database count",
          badgeLabel: String(totals.primaryPopulationValue),
          tone: "cyan",
        },
        {
          id: "hl-appts",
          title: totals.appointmentsOrPendingLabel,
          subtitle: "Scheduled platform workload",
          badgeLabel: String(totals.appointmentsOrPendingCount),
          tone: "blue",
        },
      ],
      actionHref: opsHref,
      actionLabel: "Operations Workspace",
    },
    {
      id: "registration",
      label: "Registration & QR Gate",
      shortLabel: "Gate",
      subtitle: camp
        ? `Check-in & entry capacity for ${camp.title}`
        : "Select a camp to inspect registration gate status",
      statusLabel: regGateChecked
        ? "Gate Open"
        : camp?.lifecycle_state === "IN_PROGRESS"
          ? "Check-In Active"
          : camp
            ? LIFECYCLE_LABEL[camp.lifecycle_state]
            : "Idle",
      tone: regGateChecked
        ? "emerald"
        : camp?.lifecycle_state === "REGISTRATION_CLOSED"
          ? "amber"
          : "cyan",
      summaryLabel: "Checked-In / Registered",
      summaryValue: `${attendedCount} / ${registeredCount}`,
      metrics: [
        {
          id: "reg-fill",
          label: "Seat Capacity Utilization",
          valueLabel: camp
            ? `${Math.round((registeredCount / maxCapacity) * 100)}%`
            : "0%",
          value: registeredCount,
          max: maxCapacity,
          tone: remainingSpots === 0 && camp ? "amber" : "cyan",
          supportingText: camp
            ? `${registeredCount} registered out of ${camp.max_capacity} capacity`
            : "No camp selected",
        },
        {
          id: "reg-checkin",
          label: "Gate Attendance Verified",
          valueLabel: `${attendedCount} Checked In`,
          value: attendedCount,
          max: Math.max(1, registeredCount),
          tone: "emerald",
          supportingText:
            registeredCount > 0
              ? `${waitingCount} registrant(s) awaiting gate scan`
              : "No registrants recorded yet",
        },
      ],
      toggles: [
        {
          id: "toggle-reg-gate",
          label: "Public Registration Gate",
          description: regGateEditable
            ? "Switch public camp enrollment state via camp operations."
            : "Registration toggle unlocks only during Scheduled / Registration phases.",
          checked: regGateChecked,
          statusText: regGateChecked
            ? "Open"
            : camp
              ? LIFECYCLE_LABEL[camp.lifecycle_state]
              : "Closed",
          tone: regGateChecked ? "emerald" : "amber",
          canEdit: regGateEditable,
          loading: busyActionId === "reg-gate",
          onToggle: onToggleRegistrationGate,
        },
      ],
      highlights: camp
        ? [
            {
              id: "reg-venue",
              title: camp.location_name,
              subtitle: camp.address_line || camp.city,
              badgeLabel: `${remainingSpots} Left`,
              tone: remainingSpots > 0 ? "cyan" : "amber",
            },
          ]
        : [],
      emptyMessage: "No health camp selected to inspect registration telemetry.",
      actionHref: `${baseHref}/checkin`,
      actionLabel: "Check-In Monitor",
    },
    {
      id: "consultation",
      label: "Consultation Rooms",
      shortLabel: "Doctors",
      subtitle: "Verified physician roster & clinical room coverage",
      statusLabel:
        pendingReviewCount > 0
          ? `${pendingReviewCount} Pending Review`
          : doctorsAssigned > 0 || totals.doctorsCount > 0
            ? "Staffed"
            : "Unassigned",
      tone: pendingReviewCount > 0 ? "amber" : doctorsAssigned > 0 ? "emerald" : "blue",
      summaryLabel: camp ? "Camp Doctors / Verified Pool" : "Verified Doctors",
      summaryValue: camp
        ? `${doctorsAssigned} / ${totals.doctorsCount}`
        : String(totals.doctorsCount),
      metrics: [
        {
          id: "doc-roster",
          label: camp ? "Assigned Camp Physicians" : "Total Verified Doctors",
          valueLabel: camp
            ? `${doctorsAssigned} Assigned`
            : `${totals.doctorsCount} Verified`,
          value: camp ? doctorsAssigned : totals.doctorsCount,
          max: Math.max(1, Math.max(totals.doctorsCount, doctorsAssigned, 4)),
          tone: "blue",
          supportingText: `${totals.doctorsCount} verified physician(s) available platform-wide`,
        },
        ...(pendingReviewCount > 0
          ? [
              {
                id: "doc-pending",
                label: "Pending Credential Verification",
                valueLabel: `${pendingReviewCount} Awaiting`,
                value: pendingReviewCount,
                max: Math.max(1, pendingReviewCount + totals.doctorsCount),
                tone: "amber" as const,
                supportingText: "Requires administrator review in Medical Operations",
              },
            ]
          : []),
      ],
      highlights: (workspace?.doctors.slice(0, 3) ?? []).map((d) => ({
        id: d.user_id,
        title: d.full_name,
        subtitle: d.detail_label,
        badgeLabel: d.assignment_status ?? "Assigned",
        tone: "blue",
      })),
      emptyMessage: camp
        ? "No doctors currently rostered to this camp."
        : "Select a camp to inspect assigned consultation physicians.",
      actionHref:
        roleScope === "ADMIN"
          ? "/dashboard/admin/doctors"
          : "/dashboard/organizer/doctors",
      actionLabel: roleScope === "ADMIN" ? "Doctor Directory" : "Manage Doctors",
    },
    {
      id: "waiting",
      label: "Waiting & Triage Area",
      shortLabel: "Waiting",
      subtitle: "Pre-consultation queue & volunteer station coverage",
      statusLabel: waitingCount > 0 ? `${waitingCount} In Queue` : "Clear",
      tone: waitingCount > 15 ? "amber" : waitingCount > 0 ? "cyan" : "emerald",
      summaryLabel: "Awaiting Check-In / Service",
      summaryValue: String(waitingCount),
      metrics: [
        {
          id: "wait-queue",
          label: "Pending Arrivals vs Checked-In",
          valueLabel: `${waitingCount} Pending`,
          value: waitingCount,
          max: Math.max(1, registeredCount),
          tone: waitingCount > 15 ? "amber" : "cyan",
          supportingText:
            registeredCount > 0
              ? `${attendedCount} already checked in`
              : "No registrations in queue yet",
        },
        {
          id: "wait-vol",
          label: "Volunteer Station Support",
          valueLabel: camp
            ? `${volunteersAssigned} Volunteers`
            : `${totals.volunteersCount} Active`,
          value: camp ? volunteersAssigned : totals.volunteersCount,
          max: Math.max(1, Math.max(totals.volunteersCount, volunteersAssigned, 4)),
          tone: "emerald",
          supportingText: `${totals.volunteersCount} active volunteer(s) overall`,
        },
      ],
      highlights: (workspace?.volunteers.slice(0, 3) ?? []).map((v) => ({
        id: v.user_id,
        title: v.full_name,
        subtitle: v.detail_label,
        badgeLabel: v.assignment_status ?? "Rostered",
        tone: "emerald",
      })),
      emptyMessage: camp
        ? "No volunteers assigned to triage stations on this camp yet."
        : "No waiting-area volunteer roster available.",
      actionHref:
        roleScope === "ADMIN"
          ? "/dashboard/admin/volunteers"
          : "/dashboard/organizer/volunteers",
      actionLabel: "Volunteer Roster",
    },
    {
      id: "pharmacy",
      label: "Pharmacy & Supply Ops",
      shortLabel: "Pharmacy",
      subtitle: "Checklist verification & supply/venue readiness",
      statusLabel:
        openIssues > 0
          ? `${openIssues} Open Issue${openIssues === 1 ? "" : "s"}`
          : overdueChecklist > 0
            ? `${overdueChecklist} Overdue`
            : checklistPct >= 100
              ? "Verified Ready"
              : "In Prep",
      tone:
        openIssues > 0 || overdueChecklist > 0
          ? "amber"
          : checklistPct >= 100
            ? "emerald"
            : "cyan",
      summaryLabel: "Checklist Completion",
      summaryValue: `${checklistPct}%`,
      metrics: [
        {
          id: "pharm-chk",
          label: "Logistics & Supply Readiness",
          valueLabel: workspace
            ? `${workspace.checklist.completed_items} / ${workspace.checklist.total_items}`
            : `${checklistPct}%`,
          value: checklistPct,
          max: 100,
          tone: checklistPct >= 100 ? "emerald" : overdueChecklist > 0 ? "amber" : "cyan",
          supportingText: overdueChecklist
            ? `${overdueChecklist} overdue checkpoint(s) need attention`
            : "Real operational checklist telemetry",
        },
      ],
      toggles: pharmacyToggles,
      highlights: (
        workspace?.issues.filter((i) => i.status !== "CLOSED").slice(0, 3) ?? []
      ).map((issue) => ({
        id: issue.id,
        title: issue.title,
        subtitle: `${issue.category} · ${issue.priority} priority`,
        badgeLabel: issue.status,
        tone:
          issue.priority === "CRITICAL"
            ? "crimson"
            : issue.status === "RESOLVED"
              ? "emerald"
              : "amber",
      })),
      emptyMessage: "Zero open logistics, pharmacy, or venue issues logged.",
      actionHref: opsHref,
      actionLabel: "Full Checklists & Issues",
    },
  ];
}
