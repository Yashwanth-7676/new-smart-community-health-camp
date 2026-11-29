import type {
  CampZoneId,
  CommandCenterCampChoice,
  CommandCenterZoneData,
  CommandTone,
} from "@/components/command-center/types";
import type { CampCheckinOverviewResponse } from "@/types/checkin";
import type { VolunteerAssignmentItem, VolunteerOverview } from "@/types/volunteer";

export function selectVolunteerAssignments(
  overview: VolunteerOverview | null
): VolunteerAssignmentItem[] {
  if (!overview) return [];
  const raw = [
    ...(overview.next_assignment ? [overview.next_assignment] : []),
    ...overview.upcoming_schedule,
  ];
  const seen = new Set<string>();
  const unique: VolunteerAssignmentItem[] = [];
  for (const item of raw) {
    if (!seen.has(item.camp_id)) {
      seen.add(item.camp_id);
      unique.push(item);
    }
  }
  const active = unique.filter((a) => a.assignment_status !== "CANCELLED");
  return active.length > 0 ? active : unique;
}

export function toVolunteerCampChoice(
  assignment: VolunteerAssignmentItem
): CommandCenterCampChoice {
  const tone: CommandTone =
    assignment.assignment_status === "CHECKED_IN" || assignment.camp_status === "ONGOING"
      ? "emerald"
      : assignment.assignment_status === "CANCELLED" ||
          assignment.camp_status === "CANCELLED"
        ? "crimson"
        : "cyan";

  return {
    id: assignment.camp_id,
    title: assignment.camp_title,
    locationLabel: `${assignment.station_role} · ${assignment.city}`,
    lifecycleLabel: assignment.assignment_status,
    tone,
  };
}

export function resolveVolunteerAssignedZone(stationRole?: string | null): CampZoneId {
  const role = (stationRole ?? "").toLowerCase();
  if (/wait|queue|triage|crowd/.test(role)) return "waiting";
  if (/pharm|dispens|supply|med/.test(role)) return "pharmacy";
  if (/consult|doctor|clinic|screen/.test(role)) return "consultation";
  if (role.length > 0) return "registration";
  return "overview";
}

/**
 * Builds the 5 Volunteer Command Center zones strictly from real VolunteerOverview
 * and real aggregate CampCheckinOverviewResponse counts already scoped to volunteers.
 */
export function buildVolunteerCommandZones({
  overview,
  activeAssignment,
  checkinOverview,
}: {
  overview: VolunteerOverview | null;
  activeAssignment: VolunteerAssignmentItem | null;
  checkinOverview: CampCheckinOverviewResponse | null;
}): CommandCenterZoneData[] {
  const tasks = overview?.active_tasks ?? [];
  const campTasks = activeAssignment
    ? tasks.filter((t) => t.camp_id === activeAssignment.camp_id)
    : tasks;
  const scopedTasks = campTasks.length > 0 ? campTasks : tasks;

  const pendingTasks = overview?.pending_tasks ?? 0;
  const completedTasks = overview?.completed_tasks ?? 0;
  const totalTaskCount = Math.max(1, pendingTasks + completedTasks);

  const regTotal =
    checkinOverview?.total_registered ?? activeAssignment?.registered_count ?? 0;
  const checkedInCount = checkinOverview?.checked_in_count ?? 0;
  const waitingCount = checkinOverview?.waiting_count ?? 0;
  const inServiceCount = checkinOverview?.in_service_count ?? 0;
  const completedQueueCount = checkinOverview?.completed_queue_count ?? 0;
  const notArrivedCount = checkinOverview?.not_arrived_count ?? 0;

  const shiftTone: CommandTone =
    activeAssignment?.assignment_status === "CHECKED_IN"
      ? "emerald"
      : activeAssignment?.assignment_status === "CANCELLED"
        ? "crimson"
        : activeAssignment
          ? "amber"
          : "cyan";

  const deskTone: CommandTone =
    checkinOverview && checkinOverview.checked_in_count > 0
      ? "emerald"
      : activeAssignment
        ? "cyan"
        : "blue";

  const queueTone: CommandTone =
    waitingCount > 12 ? "amber" : waitingCount > 0 ? "cyan" : "emerald";

  const taskTone: CommandTone = scopedTasks.some((t) => t.status === "BLOCKED")
    ? "crimson"
    : pendingTasks > 0
      ? "amber"
      : "emerald";

  return [
    {
      id: "overview",
      label: activeAssignment
        ? activeAssignment.camp_title
        : "Volunteer Field Operations",
      shortLabel: "Overview",
      subtitle: activeAssignment
        ? `${activeAssignment.station_role} · ${activeAssignment.location_name}, ${activeAssignment.city}`
        : "Assigned camp station brief and shift status",
      statusLabel: activeAssignment
        ? activeAssignment.assignment_status
        : "No Active Shift",
      tone: shiftTone,
      summaryLabel: "Assigned Station",
      summaryValue: activeAssignment ? activeAssignment.station_role : "Standby",
      metrics: [
        {
          id: "vol-camp-fill",
          label: "Camp Enrollment",
          valueLabel: activeAssignment
            ? `${activeAssignment.registered_count} / ${activeAssignment.max_capacity}`
            : "0 / 0",
          value: activeAssignment?.registered_count ?? 0,
          max: Math.max(1, activeAssignment?.max_capacity ?? 1),
          tone: "cyan",
          supportingText: activeAssignment
            ? `Report by ${new Date(activeAssignment.reporting_time).toLocaleString()}`
            : "No camp assignment loaded yet",
        },
        {
          id: "vol-task-completion",
          label: "Assigned Task Progress",
          valueLabel: `${completedTasks} / ${completedTasks + pendingTasks}`,
          value: completedTasks,
          max: totalTaskCount,
          tone: pendingTasks > 0 ? "amber" : "emerald",
          supportingText: `${pendingTasks} pending field task(s)`,
        },
      ],
      highlights: activeAssignment
        ? [
            {
              id: "vol-venue",
              title: activeAssignment.location_name,
              subtitle: `${activeAssignment.address_line}, ${activeAssignment.city}`,
              badgeLabel: activeAssignment.camp_status,
              tone: activeAssignment.camp_status === "ONGOING" ? "emerald" : "cyan",
            },
            ...(activeAssignment.organizer_name
              ? [
                  {
                    id: "vol-org",
                    title: `Lead: ${activeAssignment.organizer_name}`,
                    subtitle:
                      activeAssignment.organizer_contact ?? "On-site operations lead",
                    badgeLabel: "Contact",
                    tone: "blue" as CommandTone,
                  },
                ]
              : []),
          ]
        : [],
      emptyMessage: "No camp station assigned right now.",
      actionHref: "/dashboard/volunteer/attendance",
      actionLabel: "Shift Check-In & Attendance",
    },
    {
      id: "registration",
      label: "QR Check-In Desk",
      shortLabel: "Check-In",
      subtitle: activeAssignment
        ? `Gate arrivals for ${activeAssignment.camp_title}`
        : "Patient QR pass verification and walk-in enrollment desk",
      statusLabel: checkinOverview
        ? `${checkinOverview.checkin_progress_percent}% Arrived`
        : activeAssignment
          ? "Gate Assigned"
          : "Standby",
      tone: deskTone,
      summaryLabel: "Checked-In Arrivals",
      summaryValue: checkinOverview
        ? `${checkedInCount} / ${regTotal}`
        : String(activeAssignment?.registered_count ?? 0),
      metrics: [
        {
          id: "vol-desk-arrivals",
          label: "Check-In Completion",
          valueLabel: checkinOverview
            ? `${checkedInCount} / ${regTotal}`
            : "Open scanner to sync",
          value: checkedInCount,
          max: Math.max(1, regTotal),
          tone: "emerald",
          supportingText: checkinOverview
            ? `${notArrivedCount} awaiting arrival at gate`
            : "Live counts sync when check-in desk is active",
        },
      ],
      highlights: scopedTasks
        .filter((t) => /reg|check|qr|gate|intake/i.test(`${t.category} ${t.title}`))
        .slice(0, 3)
        .map((t) => ({
          id: `reg-task-${t.id}`,
          title: t.title,
          subtitle: t.description,
          badgeLabel: t.status,
          tone:
            t.status === "BLOCKED"
              ? ("crimson" as CommandTone)
              : t.status === "COMPLETED"
                ? ("emerald" as CommandTone)
                : ("amber" as CommandTone),
        })),
      emptyMessage: "No desk-specific tasks pending for this camp.",
      actionHref: activeAssignment
        ? `/dashboard/volunteer/checkin?campId=${activeAssignment.camp_id}`
        : "/dashboard/volunteer/checkin",
      actionLabel: "Open QR Check-In Desk",
    },
    {
      id: "waiting",
      label: "Live Patient Queue",
      shortLabel: "Queue",
      subtitle: "Aggregate queue flow returned to volunteer desk",
      statusLabel: checkinOverview ? `${waitingCount} Waiting` : "Queue Synced",
      tone: queueTone,
      summaryLabel: "Waiting Patients",
      summaryValue: checkinOverview ? String(waitingCount) : "—",
      metrics: [
        {
          id: "vol-queue-wait",
          label: "Waiting vs In Service",
          valueLabel: checkinOverview
            ? `${waitingCount} waiting · ${inServiceCount} active`
            : "Select active camp",
          value: waitingCount,
          max: Math.max(1, checkedInCount),
          tone: queueTone,
          supportingText: checkinOverview
            ? `${completedQueueCount} patient(s) completed today`
            : "Aggregate queue counts load for assigned camps",
        },
      ],
      highlights: checkinOverview
        ? [
            {
              id: "vol-q-waiting",
              title: "Waiting Area",
              subtitle: "Checked in and awaiting clinician call",
              badgeLabel: `${waitingCount}`,
              tone: waitingCount > 0 ? "amber" : "emerald",
            },
            {
              id: "vol-q-service",
              title: "In Service",
              subtitle: "Currently inside consultation stations",
              badgeLabel: `${inServiceCount}`,
              tone: "cyan",
            },
            {
              id: "vol-q-done",
              title: "Completed Queue",
              subtitle: "Visits completed at this camp",
              badgeLabel: `${completedQueueCount}`,
              tone: "emerald",
            },
          ]
        : [],
      emptyMessage: "Queue totals appear when check-in opens for your assigned camp.",
      actionHref: "/dashboard/volunteer/registration-assistance",
      actionLabel: "Registration Assistance",
    },
    {
      id: "consultation",
      label: "Clinical Floor Support",
      shortLabel: "Support",
      subtitle: "Non-clinical room coordination & patient navigation",
      statusLabel: checkinOverview ? `${inServiceCount} Active` : "Coordinator View",
      tone: inServiceCount > 0 ? "emerald" : "blue",
      summaryLabel: "Active Visits",
      summaryValue: checkinOverview
        ? String(inServiceCount)
        : String(overview?.active_assignments ?? 0),
      metrics: [
        {
          id: "vol-floor-active",
          label: "Camp Consultations in Service",
          valueLabel: checkinOverview ? `${inServiceCount} active` : "Ready",
          value: inServiceCount,
          max: Math.max(1, checkedInCount),
          tone: "cyan",
          supportingText: "Medical notes remain strictly private to doctors & patients",
        },
      ],
      highlights: activeAssignment?.reporting_instructions
        ? [
            {
              id: "vol-brief",
              title: "Field Instructions",
              subtitle: activeAssignment.reporting_instructions,
              badgeLabel: activeAssignment.station_role,
              tone: "cyan",
            },
          ]
        : [],
      emptyMessage: "No field floor notes provided yet.",
      actionHref: "/dashboard/volunteer/schedule",
      actionLabel: "View Shift Schedule",
    },
    {
      id: "pharmacy",
      label: "Field Tasks & Supply",
      shortLabel: "Tasks",
      subtitle: `${pendingTasks} pending · ${completedTasks} completed`,
      statusLabel: scopedTasks.some((t) => t.status === "BLOCKED")
        ? "Blocker Flagged"
        : pendingTasks > 0
          ? `${pendingTasks} Pending`
          : "All Clear",
      tone: taskTone,
      summaryLabel: "Open Tasks",
      summaryValue: String(pendingTasks),
      metrics: [
        {
          id: "vol-tasks-meter",
          label: "Field Task Throughput",
          valueLabel: `${completedTasks} / ${completedTasks + pendingTasks}`,
          value: completedTasks,
          max: totalTaskCount,
          tone: taskTone,
          supportingText:
            pendingTasks > 0
              ? `${pendingTasks} task(s) need attention or completion`
              : "All assigned field tasks completed",
        },
      ],
      highlights: scopedTasks.slice(0, 4).map((t) => ({
        id: t.id,
        title: t.title,
        subtitle: `${t.camp_title} · ${t.category}`,
        badgeLabel: t.status,
        tone:
          t.status === "BLOCKED"
            ? ("crimson" as CommandTone)
            : t.status === "COMPLETED"
              ? ("emerald" as CommandTone)
              : t.priority === "URGENT" || t.priority === "HIGH"
                ? ("amber" as CommandTone)
                : ("cyan" as CommandTone),
      })),
      emptyMessage: "No active field tasks pending.",
      actionHref: "/dashboard/volunteer/tasks",
      actionLabel: "Manage Field Tasks",
    },
  ];
}
