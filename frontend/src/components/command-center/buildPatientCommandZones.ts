import type {
  CampZoneId,
  CommandCenterCampChoice,
  CommandCenterZoneData,
  CommandCenterZoneDetailItem,
  CommandTone,
} from "@/components/command-center/types";
import type {
  PatientAppointmentItem,
  PatientOverview,
  PatientRegistrationItem,
} from "@/types/patient";

export interface PatientJourneyStep {
  zoneId: CampZoneId;
  title: string;
  guidance: string;
}

export function toPatientCampChoice(
  reg: PatientRegistrationItem
): CommandCenterCampChoice {
  const tone: CommandTone =
    reg.status === "ATTENDED"
      ? "emerald"
      : reg.queue_status === "WAITING"
        ? "amber"
        : "cyan";
  const statusTag = reg.queue_status
    ? `${reg.status} · ${reg.queue_status.replace(/_/g, " ")}`
    : reg.status;
  return {
    id: reg.id,
    title: reg.camp_title,
    locationLabel: `${reg.location_name}, ${reg.city}`,
    lifecycleLabel: statusTag,
    tone,
  };
}

/**
 * Determines the patient's single next care-journey zone from strictly their own
 * overview, registration, and appointment records.
 */
export function resolvePatientNextStep(
  overview: PatientOverview | null,
  activeReg: PatientRegistrationItem | null,
  nextAppt: PatientAppointmentItem | null
): PatientJourneyStep {
  if (!activeReg) {
    if (nextAppt) {
      return {
        zoneId: "consultation",
        title: "Upcoming Doctor Consultation",
        guidance: `Appointment scheduled at ${nextAppt.camp_title}. Review your slot timing and bring photo ID.`,
      };
    }
    return {
      zoneId: "registration",
      title: "Register for a Health Camp",
      guidance:
        "Browse active community health camps to reserve your entry pass and unlock QR check-in.",
    };
  }

  const q = activeReg.queue_status ?? "REGISTERED";
  if (q === "COMPLETED" || (overview?.available_prescriptions ?? 0) > 0) {
    return {
      zoneId: "pharmacy",
      title: "Review Prescriptions & Summary",
      guidance:
        "Check issued prescriptions and encrypted consultation records after your camp visit.",
    };
  }
  if (q === "IN_SERVICE") {
    return {
      zoneId: "consultation",
      title: "In Consultation",
      guidance: `Proceed with ${nextAppt?.doctor_name ?? "your assigned camp physician"} at ${activeReg.camp_title}.`,
    };
  }
  if (q === "WAITING" || q === "CHECKED_IN") {
    return {
      zoneId: "waiting",
      title: "Waiting & Triage Area",
      guidance: activeReg.queue_number
        ? `Checked in with your personal token ${activeReg.queue_number}. Watch for your consultation call.`
        : "Checked in at gate. Proceed to the waiting and triage bay.",
    };
  }

  return {
    zoneId: "registration",
    title: "Gate Check-In Ready",
    guidance: `Present your Digital QR Pass (${activeReg.registration_code}) at ${activeReg.location_name}.`,
  };
}

function buildPreparationItems(
  activeReg: PatientRegistrationItem | null,
  nextAppt: PatientAppointmentItem | null
): CommandCenterZoneDetailItem[] {
  const items: CommandCenterZoneDetailItem[] = [
    {
      id: "bring-qr",
      title: "Digital QR Entry Pass",
      subtitle: activeReg
        ? `Ref ${activeReg.registration_code} ready for gate check-in`
        : "Generated automatically upon camp registration",
      badgeLabel: activeReg ? "Ready" : "Required",
      tone: activeReg ? "emerald" : "cyan",
    },
    {
      id: "bring-id",
      title: "Government Photo ID",
      subtitle: "Carry valid photo identification for verification",
      badgeLabel: "Required",
      tone: "blue",
    },
    {
      id: "bring-meds",
      title: "Prior Medications & Reports",
      subtitle: nextAppt?.doctor_name
        ? `Helpful for consult with ${nextAppt.doctor_name}`
        : "Keep current medicines list or allergies summary handy",
      badgeLabel: "Recommended",
      tone: "cyan",
    },
  ];
  return items;
}

/**
 * Builds the 5 patient-scoped Command Center zones strictly from patient-owned data.
 * Never fabricates queue positions or reveals other patients' data.
 */
export function buildPatientCommandZones({
  overview,
  activeReg,
  nextAppt,
}: {
  overview: PatientOverview | null;
  activeReg: PatientRegistrationItem | null;
  nextAppt: PatientAppointmentItem | null;
}): CommandCenterZoneData[] {
  const nextStep = resolvePatientNextStep(overview, activeReg, nextAppt);
  const completedProfile = Math.round(overview?.profile_completion_percent ?? 0);
  const unreadAlerts = overview?.unread_notifications ?? 0;

  const apptCampName = nextAppt?.camp_title ?? overview?.next_appointment_camp ?? null;
  const apptSlotIso = nextAppt?.slot_start ?? overview?.next_appointment_slot ?? null;
  const apptLocation = nextAppt?.location_name ?? activeReg?.location_name ?? null;

  const prepItems = buildPreparationItems(activeReg, nextAppt);

  const stageProgress = (() => {
    switch (nextStep.zoneId) {
      case "registration":
        return activeReg ? 40 : 15;
      case "waiting":
        return 60;
      case "consultation":
        return 80;
      case "pharmacy":
        return 100;
      default:
        return 25;
    }
  })();

  const isNext = (id: CampZoneId) => nextStep.zoneId === id;

  return [
    {
      id: "overview",
      label: "Your Camp Journey",
      shortLabel: "Overview",
      subtitle: nextStep.guidance,
      statusLabel: isNext("overview") ? "Next Step" : "Synced",
      tone: "cyan",
      summaryLabel: "Journey Milestone",
      summaryValue: nextStep.title,
      metrics: [
        {
          id: "pat-journey",
          label: "Visit Progression",
          valueLabel: `${stageProgress}%`,
          value: stageProgress,
          max: 100,
          tone: stageProgress >= 100 ? "emerald" : "cyan",
          supportingText: nextStep.title,
        },
        {
          id: "pat-profile",
          label: "Health Profile Readiness",
          valueLabel: `${completedProfile}%`,
          value: completedProfile,
          max: 100,
          tone: completedProfile >= 80 ? "emerald" : "amber",
          supportingText:
            completedProfile >= 80
              ? "Clinicians have your core contact & health details"
              : "Complete your profile before arriving at camp",
        },
      ],
      highlights: [
        ...(apptCampName && apptSlotIso
          ? [
              {
                id: "ov-appt",
                title: `Next: ${apptCampName}`,
                subtitle: `${new Date(apptSlotIso).toLocaleString()}${apptLocation ? ` · ${apptLocation}` : ""}`,
                badgeLabel: nextAppt?.status ?? "Scheduled",
                tone: "cyan" as const,
              },
            ]
          : []),
        ...prepItems.slice(0, 2),
      ],
      actionHref: "/dashboard/patient/camps",
      actionLabel: "Browse Camps",
    },
    {
      id: "registration",
      label: "Camp Registration & QR Gate",
      shortLabel: "Registration",
      subtitle: activeReg
        ? `${activeReg.camp_title} · ${activeReg.location_name}, ${activeReg.city}`
        : "Reserve a community camp pass to unlock express QR check-in",
      statusLabel: isNext("registration")
        ? activeReg
          ? "Next: Check-In"
          : "Next: Register"
        : (activeReg?.status ?? "Not Enrolled"),
      tone:
        activeReg?.status === "ATTENDED"
          ? "emerald"
          : isNext("registration")
            ? "cyan"
            : "blue",
      summaryLabel: "Registration Ref",
      summaryValue: activeReg?.registration_code ?? "No Active Pass",
      metrics: [
        {
          id: "pat-reg-status",
          label: "Registration & Gate Progress",
          valueLabel: activeReg
            ? activeReg.checked_in_at
              ? "Checked In"
              : activeReg.status
            : "0 Active",
          value: activeReg ? (activeReg.checked_in_at ? 100 : 50) : 0,
          max: 100,
          tone: activeReg?.checked_in_at ? "emerald" : "cyan",
          supportingText: activeReg
            ? `Scheduled ${new Date(activeReg.camp_start).toLocaleDateString()} – ${new Date(activeReg.camp_end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
            : "Zero active camp registrations",
        },
      ],
      highlights: activeReg
        ? [
            {
              id: "reg-venue",
              title: activeReg.location_name,
              subtitle: `${activeReg.city} · ${new Date(activeReg.camp_start).toLocaleString()}`,
              badgeLabel: activeReg.camp_status,
              tone: "cyan",
            },
            ...prepItems.slice(0, 2),
          ]
        : prepItems.slice(0, 2),
      actionHref: activeReg
        ? `/dashboard/patient/passes?registrationId=${activeReg.id}`
        : "/dashboard/patient/camps",
      actionLabel: activeReg ? "Open QR Pass" : "Find Health Camp",
    },
    {
      id: "waiting",
      label: "Waiting & Triage Area",
      shortLabel: "Waiting",
      subtitle:
        "Personal check-in and triage bay status (privacy-scoped to your visit only)",
      statusLabel: isNext("waiting")
        ? "Your Current Stage"
        : activeReg?.queue_status
          ? activeReg.queue_status.replace(/_/g, " ")
          : "Standby",
      tone:
        activeReg?.queue_status === "WAITING" || activeReg?.queue_status === "CHECKED_IN"
          ? "amber"
          : activeReg?.checked_in_at
            ? "emerald"
            : "blue",
      summaryLabel: "Your Queue Token",
      summaryValue: activeReg?.queue_number ?? (activeReg ? "Assigned at Gate" : "—"),
      metrics: [
        {
          id: "pat-wait-alerts",
          label: "Unread Portal Updates",
          valueLabel: `${unreadAlerts} Alert${unreadAlerts === 1 ? "" : "s"}`,
          value: Math.min(10, unreadAlerts),
          max: 10,
          tone: unreadAlerts > 0 ? "amber" : "emerald",
          supportingText:
            unreadAlerts > 0
              ? "Check Notifications for camp or doctor turn alerts"
              : "No unread alerts pending",
        },
      ],
      highlights: [
        ...(activeReg?.checked_in_at
          ? [
              {
                id: "wait-checked",
                title: "Entrance Check-In Confirmed",
                subtitle: new Date(activeReg.checked_in_at).toLocaleString(),
                badgeLabel: activeReg.queue_number ?? "Verified",
                tone: "emerald" as const,
              },
            ]
          : []),
        ...prepItems,
      ],
      actionHref: "/dashboard/patient/notifications",
      actionLabel: "View Notifications",
    },
    {
      id: "consultation",
      label: "Consultation Rooms",
      shortLabel: "Consultation",
      subtitle:
        apptCampName && apptSlotIso
          ? `Doctor slot at ${apptCampName}`
          : "Book a verified clinician time slot after registering for a camp",
      statusLabel: isNext("consultation")
        ? "Next Step"
        : nextAppt
          ? nextAppt.status
          : "No Slot Booked",
      tone:
        nextAppt?.status === "COMPLETED" || nextAppt?.attendance_status === "CHECKED_IN"
          ? "emerald"
          : apptSlotIso
            ? "cyan"
            : "blue",
      summaryLabel: "Upcoming Appointments",
      summaryValue: String(overview?.upcoming_appointments ?? 0),
      metrics: [
        {
          id: "pat-cons-hist",
          label: "Completed Consultations",
          valueLabel: `${overview?.completed_consultations ?? 0} Recorded`,
          value: overview?.completed_consultations ?? 0,
          max: Math.max(
            1,
            (overview?.completed_consultations ?? 0) +
              (overview?.upcoming_appointments ?? 0)
          ),
          tone: "blue",
          supportingText:
            (overview?.pending_appointment_requests ?? 0) > 0
              ? `${overview?.pending_appointment_requests} appointment request pending`
              : "All consultation records remain encrypted",
        },
      ],
      highlights:
        apptCampName && apptSlotIso
          ? [
              {
                id: "cons-slot",
                title: nextAppt?.doctor_name ?? "Assigned Camp Clinician",
                subtitle: `${apptCampName}${apptLocation ? ` · ${apptLocation}` : ""} · ${new Date(apptSlotIso).toLocaleString()}`,
                badgeLabel: nextAppt?.status ?? "Scheduled",
                tone: "cyan",
              },
              ...(nextAppt?.reason
                ? [
                    {
                      id: "cons-reason",
                      title: "Visit Focus",
                      subtitle: nextAppt.reason,
                      tone: "blue" as const,
                    },
                  ]
                : []),
              prepItems[2],
            ]
          : prepItems,
      actionHref: "/dashboard/patient/appointments",
      actionLabel: "Manage Appointments",
    },
    {
      id: "pharmacy",
      label: "Pharmacy & Clinical Records",
      shortLabel: "Pharmacy",
      subtitle: "Issued clinician prescriptions and post-visit care summaries",
      statusLabel: isNext("pharmacy")
        ? "Available"
        : (overview?.available_prescriptions ?? 0) > 0
          ? `${overview?.available_prescriptions} Issued`
          : "Standby",
      tone: (overview?.available_prescriptions ?? 0) > 0 ? "emerald" : "blue",
      summaryLabel: "Prescriptions Available",
      summaryValue: String(overview?.available_prescriptions ?? 0),
      metrics: [
        {
          id: "pat-rx-metric",
          label: "Issued Digital Prescriptions",
          valueLabel: String(overview?.available_prescriptions ?? 0),
          value: overview?.available_prescriptions ?? 0,
          max: Math.max(1, overview?.available_prescriptions ?? 0),
          tone: (overview?.available_prescriptions ?? 0) > 0 ? "emerald" : "cyan",
          supportingText: "Clinician-authored prescriptions are strictly read-only",
        },
      ],
      highlights: [
        {
          id: "pharm-rx-link",
          title: "Digital Prescription Archive",
          subtitle: `${overview?.available_prescriptions ?? 0} verified prescription order(s)`,
          badgeLabel: "Read-Only",
          tone: "emerald",
        },
        prepItems[2],
      ],
      actionHref: "/dashboard/patient/prescriptions",
      actionLabel: "View Prescriptions",
    },
  ];
}
