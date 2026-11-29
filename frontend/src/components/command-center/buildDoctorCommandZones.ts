import type {
  CommandCenterCampChoice,
  CommandCenterZoneData,
  CommandTone,
} from "@/components/command-center/types";
import type {
  DoctorAppointmentItem,
  DoctorCampSummary,
  DoctorOverview,
} from "@/types/doctor";

export function toDoctorCampChoice(camp: DoctorCampSummary): CommandCenterCampChoice {
  const tone: CommandTone =
    camp.status === "ONGOING"
      ? "emerald"
      : camp.status === "CANCELLED"
        ? "crimson"
        : "cyan";
  return {
    id: camp.id,
    title: camp.title,
    locationLabel: `${camp.station_label} · ${camp.city}`,
    lifecycleLabel: camp.status,
    tone,
  };
}

export function selectActiveDoctorAppointment(
  todaySchedule: DoctorAppointmentItem[],
  activeCampId?: string
): DoctorAppointmentItem | null {
  const scoped = activeCampId
    ? todaySchedule.filter((a) => a.camp_id === activeCampId)
    : todaySchedule;
  const list = scoped.length > 0 ? scoped : todaySchedule;

  return (
    list.find((a) => a.consultation_status === "IN_PROGRESS") ??
    list.find((a) => a.attendance_status === "CHECKED_IN" && a.status === "UPCOMING") ??
    list.find((a) => a.status === "UPCOMING") ??
    null
  );
}

export function countDoctorWaitingToday(todaySchedule: DoctorAppointmentItem[]): number {
  return todaySchedule.filter((a) => a.status === "UPCOMING").length;
}

/**
 * Builds the 5 Doctor Command Center zones strictly from DoctorOverview telemetry.
 * Respects verification_status: restricts clinical authoring links when not APPROVED,
 * and never invents patient vitals, extra queue items, or AI diagnostic text.
 */
export function buildDoctorCommandZones({
  overview,
  activeCamp,
}: {
  overview: DoctorOverview | null;
  activeCamp: DoctorCampSummary | null;
}): CommandCenterZoneData[] {
  const verificationStatus = overview?.verification_status ?? "PENDING";
  const isVerified = verificationStatus === "APPROVED";
  const todaySchedule = overview?.today_schedule ?? [];
  const waitingCount = countDoctorWaitingToday(todaySchedule);
  const completedToday = todaySchedule.filter((a) => a.status === "COMPLETED").length;
  const currentAppt = selectActiveDoctorAppointment(todaySchedule, activeCamp?.id);

  const verificationTone: CommandTone =
    verificationStatus === "APPROVED"
      ? "emerald"
      : verificationStatus === "REJECTED"
        ? "crimson"
        : "amber";

  const roomLabel = activeCamp?.station_label ?? "Assigned Consultation Room";
  const slotTime = currentAppt
    ? new Date(currentAppt.slot_start).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return [
    {
      id: "consultation",
      label: roomLabel,
      shortLabel: "Consult Room",
      subtitle: activeCamp
        ? `${activeCamp.title} · ${activeCamp.location_name}`
        : "Doctor clinical workspace and current patient slot",
      statusLabel: !isVerified
        ? `Locked (${verificationStatus})`
        : currentAppt
          ? currentAppt.consultation_status === "IN_PROGRESS"
            ? "In Consultation"
            : "Patient Ready"
          : "Standby",
      tone: !isVerified
        ? "amber"
        : currentAppt?.consultation_status === "IN_PROGRESS"
          ? "emerald"
          : "cyan",
      summaryLabel: "Current Patient",
      summaryValue: currentAppt ? currentAppt.patient_name : "No Active Patient",
      metrics: [
        {
          id: "doc-room-today",
          label: "Today's Consultation Progress",
          valueLabel: `${completedToday} / ${todaySchedule.length}`,
          value: completedToday,
          max: Math.max(1, todaySchedule.length),
          tone: isVerified ? "emerald" : "amber",
          supportingText:
            todaySchedule.length > 0
              ? `${waitingCount} patient(s) remaining in today's queue`
              : "No appointments assigned today",
        },
        {
          id: "doc-pending-notes",
          label: "Pending Clinical Notes",
          valueLabel: String(overview?.pending_consultations ?? 0),
          value: overview?.pending_consultations ?? 0,
          max: Math.max(
            1,
            (overview?.completed_consultations ?? 0) +
              (overview?.pending_consultations ?? 0)
          ),
          tone: (overview?.pending_consultations ?? 0) > 0 ? "amber" : "cyan",
          supportingText: isVerified
            ? "Clinician-authored documentation queue"
            : "Clinical documentation disabled until verified",
        },
      ],
      toggles: [
        {
          id: "doc-verification-lock",
          label: "Clinical Consultation Access",
          description: isVerified
            ? "Verified medical license enables consultations, records, and prescriptions."
            : `Credentials are ${verificationStatus}. Administrator approval is required for clinical authoring.`,
          checked: isVerified,
          statusText: isVerified ? "Verified" : verificationStatus,
          tone: verificationTone,
          canEdit: false,
        },
      ],
      highlights: currentAppt
        ? [
            {
              id: currentAppt.id,
              title: currentAppt.patient_name,
              subtitle: `${currentAppt.patient_code} · ${slotTime ?? ""}${currentAppt.camp_title ? ` · ${currentAppt.camp_title}` : ""}`,
              badgeLabel: currentAppt.attendance_status,
              tone: currentAppt.attendance_status === "CHECKED_IN" ? "emerald" : "cyan",
            },
            ...(currentAppt.reason
              ? [
                  {
                    id: `${currentAppt.id}-reason`,
                    title: "Visit Reason (Patient Provided)",
                    subtitle: currentAppt.reason,
                    tone: "blue" as const,
                  },
                ]
              : []),
          ]
        : [],
      emptyMessage: isVerified
        ? "No active patient appointment in today's schedule."
        : "Clinical consultation queue is restricted until credential verification completes.",
      actionHref: isVerified ? "/dashboard/doctor/consultations" : undefined,
      actionLabel: isVerified ? "Open Consultations" : undefined,
    },
    {
      id: "waiting",
      label: "Today's Appointment Queue",
      shortLabel: "Queue",
      subtitle: "Doctor's own verified today schedule & patient arrival status",
      statusLabel: waitingCount > 0 ? `${waitingCount} Waiting` : "Queue Clear",
      tone: waitingCount > 5 ? "amber" : waitingCount > 0 ? "cyan" : "emerald",
      summaryLabel: "Waiting Today",
      summaryValue: String(waitingCount),
      metrics: [
        {
          id: "doc-wait-ratio",
          label: "Today's Queue Remaining",
          valueLabel: `${waitingCount} Waiting`,
          value: waitingCount,
          max: Math.max(1, todaySchedule.length),
          tone: waitingCount > 5 ? "amber" : "cyan",
          supportingText: `${todaySchedule.length} total appointment(s) today`,
        },
      ],
      highlights: todaySchedule.slice(0, 4).map((appt) => ({
        id: appt.id,
        title: appt.patient_name,
        subtitle: `${new Date(appt.slot_start).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })} · ${appt.camp_title}`,
        badgeLabel: appt.attendance_status,
        tone:
          appt.status === "COMPLETED"
            ? "emerald"
            : appt.attendance_status === "CHECKED_IN"
              ? "cyan"
              : "blue",
      })),
      emptyMessage: "No patient appointments scheduled for today.",
      actionHref: "/dashboard/doctor/appointments",
      actionLabel: "Manage Appointments",
    },
    {
      id: "registration",
      label: "Assigned Camp Venue",
      shortLabel: "Camp",
      subtitle: activeCamp
        ? `${activeCamp.location_name}, ${activeCamp.city}`
        : "Assigned community health camp assignment overview",
      statusLabel: activeCamp ? activeCamp.status : "Standby",
      tone: activeCamp?.status === "ONGOING" ? "emerald" : "blue",
      summaryLabel: "Assigned Camps",
      summaryValue: String(overview?.assigned_camps ?? 0),
      metrics: [
        {
          id: "doc-camp-cap",
          label: activeCamp ? "Camp Enrollment" : "Upcoming Appointments",
          valueLabel: activeCamp
            ? `${activeCamp.registered_count} / ${activeCamp.max_capacity}`
            : String(overview?.upcoming_appointments ?? 0),
          value: activeCamp
            ? activeCamp.registered_count
            : (overview?.upcoming_appointments ?? 0),
          max: activeCamp
            ? Math.max(1, activeCamp.max_capacity)
            : Math.max(1, overview?.upcoming_appointments ?? 1),
          tone: "cyan",
          supportingText: activeCamp
            ? `${activeCamp.assigned_appointments_count} slot(s) assigned to you`
            : `${overview?.upcoming_appointments ?? 0} future consultation slot(s)`,
        },
      ],
      highlights: (overview?.assigned_camp_summaries.slice(0, 3) ?? []).map((c) => ({
        id: c.id,
        title: c.title,
        subtitle: `${c.location_name} · ${c.station_label}`,
        badgeLabel: c.status,
        tone: c.status === "ONGOING" ? "emerald" : "cyan",
      })),
      emptyMessage: "No health camps assigned yet.",
      actionHref: "/dashboard/doctor/camps",
      actionLabel: "My Health Camps",
    },
    {
      id: "pharmacy",
      label: "Clinical Records & Prescriptions",
      shortLabel: "Rx & Records",
      subtitle: "Clinician-authored documentation & medication orders",
      statusLabel: isVerified ? "Authoring Active" : "Locked",
      tone: isVerified ? "emerald" : "amber",
      summaryLabel: "Patients Treated",
      summaryValue: String(overview?.total_patients_treated ?? 0),
      metrics: [
        {
          id: "doc-rx-done",
          label: "Completed Consultations",
          valueLabel: String(overview?.completed_consultations ?? 0),
          value: overview?.completed_consultations ?? 0,
          max: Math.max(
            1,
            (overview?.completed_consultations ?? 0) +
              (overview?.pending_consultations ?? 0)
          ),
          tone: "emerald",
          supportingText: "Signed clinical evaluations recorded",
        },
      ],
      highlights: (overview?.recent_consultations.slice(0, 3) ?? []).map((c) => ({
        id: c.id,
        title: c.patient_name,
        subtitle: c.diagnosis ?? c.chief_complaint ?? "Consultation entry",
        badgeLabel: c.status,
        tone: c.status === "COMPLETED" ? "emerald" : "amber",
      })),
      emptyMessage: "No recent clinical consultations recorded.",
      actionHref: isVerified ? "/dashboard/doctor/prescriptions" : undefined,
      actionLabel: isVerified ? "Prescription Studio" : undefined,
    },
    {
      id: "overview",
      label: "Clinician Verification & Status",
      shortLabel: "Profile",
      subtitle: overview
        ? `${overview.specialization} · ${overview.qualifications}`
        : "Clinician credential and duty status",
      statusLabel: verificationStatus,
      tone: verificationTone,
      summaryLabel: "License Verification",
      summaryValue: verificationStatus,
      metrics: [
        {
          id: "doc-notif",
          label: "Unread Clinical Alerts",
          valueLabel: String(overview?.unread_notifications ?? 0),
          value: Math.min(10, overview?.unread_notifications ?? 0),
          max: 10,
          tone: (overview?.unread_notifications ?? 0) > 0 ? "amber" : "emerald",
          supportingText: `Duty state: ${(overview?.availability_status ?? "AVAILABLE").replace(/_/g, " ")}`,
        },
      ],
      highlights: overview
        ? [
            {
              id: "doc-lic",
              title: `License: ${overview.license_number}`,
              subtitle:
                overview.years_experience !== null
                  ? `${overview.years_experience} year(s) clinical experience`
                  : overview.specialization,
              badgeLabel: verificationStatus,
              tone: verificationTone,
            },
          ]
        : [],
      actionHref: "/dashboard/doctor/profile",
      actionLabel: "Clinician Profile",
    },
  ];
}
