export type CampStatus = "UPCOMING" | "ONGOING" | "COMPLETED";

export interface HealthCampPreview {
  id: string;
  title: string;
  location: string;
  city: string;
  dateLabel: string;
  timeWindow: string;
  services: string[];
  status: CampStatus;
  registrationStatus: string;
  isDemoPreview: true;
  overview: string;
}

/**
 * Clearly labeled demonstration camp previews used while PostgreSQL camp
 * management modules (Step 06+) are pending implementation.
 */
export const DEMO_CAMP_PREVIEWS: HealthCampPreview[] = [
  {
    id: "demo-camp-metro-north",
    title: "Demo Preview · Metro North Preventive Screening Camp",
    location: "Community Civic Hall (Demo Venue)",
    city: "North District",
    dateLabel: "Upcoming Schedule · Saturday",
    timeWindow: "09:00 – 15:00",
    services: ["General Checkup", "Blood Pressure Screening", "Health Awareness"],
    status: "UPCOMING",
    registrationStatus: "Preview Open",
    isDemoPreview: true,
    overview:
      "Sample preventive health camp layout demonstrating multi-station triage, general physician consultations, and digital pass check-in.",
  },
  {
    id: "demo-camp-riverside",
    title: "Demo Preview · Riverside Cardiac & Wellness Outreach",
    location: "Riverside Community Center (Demo Venue)",
    city: "East Sector",
    dateLabel: "Active Session · Today",
    timeWindow: "08:30 – 16:00",
    services: ["Specialist Consultation", "ECG Triage", "Medication Guidance"],
    status: "ONGOING",
    registrationStatus: "Walk-In Queue Demo",
    isDemoPreview: true,
    overview:
      "Sample ongoing camp workflow showcasing live volunteer triage desk coordination and specialist consultation station routing.",
  },
  {
    id: "demo-camp-central-park",
    title: "Demo Preview · Central Ward Family Health Drive",
    location: "Central Municipal Pavilion (Demo Venue)",
    city: "Central Ward",
    dateLabel: "Completed Archive · Prior Cycle",
    timeWindow: "09:00 – 14:30",
    services: ["Pediatric Checkup", "General Consultation", "Preventive Screening"],
    status: "COMPLETED",
    registrationStatus: "Archived Preview",
    isDemoPreview: true,
    overview:
      "Sample completed camp record illustrating post-camp patient access to digital summaries and anonymized organizer reporting.",
  },
];

export interface HealthcareServiceItem {
  id: string;
  title: string;
  description: string;
  filterKeyword: string;
  statusNote: string;
}

export const HEALTHCARE_SERVICES: HealthcareServiceItem[] = [
  {
    id: "general-checkups",
    title: "General Health Checkups",
    description:
      "Structured baseline vitals intake, physical wellness checks, and physician review coordinated at local camps.",
    filterKeyword: "General",
    statusNote: "Available via scheduled camps",
  },
  {
    id: "specialist-consultations",
    title: "Specialist Consultations",
    description:
      "Verified visiting specialists assigned to camp stations for focused clinical evaluation and follow-up guidance.",
    filterKeyword: "Specialist",
    statusNote: "Roster-dependent per camp",
  },
  {
    id: "preventive-screenings",
    title: "Preventive Screenings",
    description:
      "Early-detection community screenings for blood pressure, glycemic risk, and routine wellness indicators.",
    filterKeyword: "Screening",
    statusNote: "Camp program module",
  },
  {
    id: "health-awareness",
    title: "Health Awareness",
    description:
      "Community education sessions covering nutrition, maternal wellness, hygiene, and preventive care literacy.",
    filterKeyword: "Awareness",
    statusNote: "Volunteer & clinician led",
  },
  {
    id: "medical-consultations",
    title: "Medical Consultations",
    description:
      "Private, audit-logged clinical consultations with digital notes and downloadable e-prescription records.",
    filterKeyword: "Consultation",
    statusNote: "Licensed clinician only",
  },
  {
    id: "community-support",
    title: "Community Health Support",
    description:
      "Coordinated volunteer assistance for walk-in registration, accessibility support, and follow-up navigation.",
    filterKeyword: "Checkup",
    statusNote: "Volunteer desk coordination",
  },
];
