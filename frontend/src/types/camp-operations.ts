import type { CampLifecycleState, CampStatus } from "@/types/auth";

export type ChecklistPhase = "BEFORE_CAMP" | "DURING_CAMP" | "AFTER_CAMP";
export type CampIssueCategory =
  "EQUIPMENT" | "STAFFING" | "VENUE" | "REGISTRATION" | "SCHEDULING" | "SAFETY" | "OTHER";
export type CampIssuePriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type CampIssueStatus =
  "OPEN" | "ACKNOWLEDGED" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";

export interface CampLocationDetailItem {
  id: string;
  name: string;
  address_line: string;
  city: string;
  district: string | null;
  state: string | null;
  postal_code: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  venue_capacity: number | null;
  accessibility_info: string | null;
  facilities: string[];
  status: "ACTIVE" | "INACTIVE" | "MAINTENANCE";
  max_stations: number;
  can_edit: boolean;
  created_at: string;
}

export interface CampOperationItem {
  id: string;
  organizer_id: string | null;
  organizer_name: string | null;
  title: string;
  description: string;
  category: string | null;
  specialties: string[];
  required_facilities: string[];
  operational_instructions: string | null;
  location_id: string;
  location_name: string;
  address_line: string;
  city: string;
  district: string | null;
  venue_capacity: number | null;
  venue_facilities: string[];
  start_datetime: string;
  end_datetime: string;
  registration_open_at: string | null;
  registration_deadline: string | null;
  contact_info: string | null;
  cancellation_reason: string | null;
  max_capacity: number;
  registered_count: number;
  attended_count: number;
  remaining_spots: number;
  assigned_doctors_count: number;
  assigned_volunteers_count: number;
  checklist_completion_percent: number;
  open_issues_count: number;
  status: CampStatus;
  lifecycle_state: CampLifecycleState;
  created_at: string;
  updated_at: string;
}

export interface CampLifecycleHistoryItem {
  id: string;
  from_state: CampLifecycleState | null;
  to_state: CampLifecycleState;
  changed_by_user_id: string | null;
  changed_by_name: string | null;
  reason: string | null;
  changed_at: string;
}

export interface ChecklistItemResponse {
  id: string;
  camp_id: string;
  phase: ChecklistPhase;
  title: string;
  description: string | null;
  responsible_user_id: string | null;
  responsible_name: string | null;
  is_completed: boolean;
  is_overdue: boolean;
  completed_by_user_id: string | null;
  completed_by_name: string | null;
  completed_at: string | null;
  due_at: string | null;
  notes: string | null;
  created_at: string;
}

export interface ChecklistPhaseCount {
  phase: ChecklistPhase;
  total: number;
  completed: number;
}

export interface ChecklistSummaryResponse {
  total_items: number;
  completed_items: number;
  overdue_items: number;
  completion_percent: number;
  phases: ChecklistPhaseCount[];
  items: ChecklistItemResponse[];
}

export interface CampIssueHistoryItem {
  id: string;
  from_status: CampIssueStatus | null;
  to_status: CampIssueStatus;
  changed_by_user_id: string | null;
  changed_by_name: string | null;
  note: string | null;
  changed_at: string;
}

export interface CampIssueResponse {
  id: string;
  camp_id: string;
  reported_by_user_id: string | null;
  reported_by_name: string | null;
  assigned_to_user_id: string | null;
  assigned_to_name: string | null;
  category: CampIssueCategory;
  title: string;
  description: string;
  priority: CampIssuePriority;
  status: CampIssueStatus;
  resolution_notes: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  history: CampIssueHistoryItem[];
}

export interface StaffRosterMember {
  user_id: string;
  role: "DOCTOR" | "VOLUNTEER";
  full_name: string;
  detail_label: string;
  assignment_status: string | null;
}

export interface EligibleStaffMember {
  user_id: string;
  role: "DOCTOR" | "VOLUNTEER";
  full_name: string;
  detail_label: string;
}

export interface CampOperationsWorkspaceResponse {
  camp: CampOperationItem;
  allowed_actions: string[];
  lifecycle_history: CampLifecycleHistoryItem[];
  checklist: ChecklistSummaryResponse;
  issues: CampIssueResponse[];
  doctors: StaffRosterMember[];
  volunteers: StaffRosterMember[];
  eligible_doctors: EligibleStaffMember[];
  eligible_volunteers: EligibleStaffMember[];
}

export interface CampMetricBucket {
  label: string;
  count: number;
}

export interface CampAnalyticsDetailResponse {
  camp_id: string;
  title: string;
  lifecycle_state: CampLifecycleState;
  max_capacity: number;
  registered_count: number;
  attended_count: number;
  remaining_spots: number;
  utilization_rate: number;
  attendance_rate: number;
  assigned_doctors: number;
  assigned_volunteers: number;
  checklist_total: number;
  checklist_completed: number;
  checklist_overdue: number;
  checklist_completion_percent: number;
  total_issues: number;
  open_issues: number;
  resolved_issues: number;
  issues_by_category: CampMetricBucket[];
}

export interface CampAnalyticsSummaryResponse {
  total_camps: number;
  active_camps: number;
  pending_approval_camps: number;
  total_capacity: number;
  total_registered: number;
  total_attended: number;
  overall_utilization_rate: number;
  overall_attendance_rate: number;
  avg_checklist_completion: number;
  open_issues_count: number;
  critical_issues_count: number;
  by_lifecycle_state: CampMetricBucket[];
  by_category: CampMetricBucket[];
  camps: CampAnalyticsDetailResponse[];
}
