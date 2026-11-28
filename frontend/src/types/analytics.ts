export type AnalyticsDatePreset =
  "TODAY" | "LAST_7_DAYS" | "LAST_30_DAYS" | "LAST_90_DAYS" | "LAST_12_MONTHS" | "CUSTOM";

export type AnalyticsReportType =
  | "OVERVIEW"
  | "HEALTH_CAMPS"
  | "PATIENTS"
  | "APPOINTMENTS"
  | "DOCTORS"
  | "VOLUNTEERS"
  | "ORGANIZERS"
  | "CONSULTATIONS"
  | "PRESCRIPTIONS"
  | "ATTENDANCE";

export type AnalyticsReportFormat = "CSV" | "XLSX" | "PDF" | "JSON";
export type ReportScheduleCadence = "DAILY" | "WEEKLY" | "MONTHLY";

export interface MetricDefinitionItem {
  metric: string;
  formula: string;
  exclusions_and_notes: string;
}

export interface TimeSeriesPoint {
  date: string;
  count: number;
  secondary_count: number;
}

export interface DistributionItem {
  label: string;
  count: number;
  percentage: number | null;
}

export interface AnalyticsFilterEcho {
  preset: AnalyticsDatePreset;
  start_utc: string;
  end_utc: string;
  location_id: string | null;
  camp_id: string | null;
  organization_id: string | null;
  doctor_id: string | null;
  registration_status: string | null;
  appointment_status: string | null;
  scope_role: string;
}

export interface FilterOptionItem {
  id: string;
  label: string;
}

export interface AnalyticsFilterOptions {
  locations: FilterOptionItem[];
  camps: FilterOptionItem[];
  organizations: FilterOptionItem[];
  doctors: FilterOptionItem[];
  financial_analytics_available: boolean;
  financial_analytics_note: string;
}

export interface CommandCenterOverview {
  filters: AnalyticsFilterEcho;
  total_camps: number;
  active_camps: number;
  completed_camps: number;
  total_registrations: number;
  total_attendance: number;
  total_appointments: number;
  completed_appointments: number;
  verified_doctors: number;
  active_volunteers: number;
  capacity_utilization_percent: number | null;
  appointment_completion_rate_percent: number | null;
  registration_trends: TimeSeriesPoint[];
  appointment_trends: TimeSeriesPoint[];
  data_quality_notes: string[];
  metric_definitions: MetricDefinitionItem[];
  financial_analytics_available: boolean;
}

export interface CampPerformanceRow {
  camp_id: string;
  title: string;
  location_name: string;
  status: string;
  lifecycle_state: string;
  max_capacity: number;
  valid_registrations: number;
  attended_count: number;
  no_show_count: number;
  capacity_utilization_percent: number | null;
}

export interface HealthCampAnalytics {
  filters: AnalyticsFilterEcho;
  total_camps: number;
  draft_camps: number;
  approved_camps: number;
  upcoming_camps: number;
  active_camps: number;
  completed_camps: number;
  cancelled_camps: number;
  zero_capacity_camps: number;
  total_valid_registrations: number;
  cancelled_registrations: number;
  total_registration_capacity: number;
  registration_capacity_utilization_percent: number | null;
  camp_attendance: number;
  no_show_count: number;
  camp_completion_rate_percent: number | null;
  avg_registrations_per_camp: number | null;
  camp_creation_trends: TimeSeriesPoint[];
  registrations_over_time: TimeSeriesPoint[];
  attendance_trends: TimeSeriesPoint[];
  status_distribution: DistributionItem[];
  location_distribution: DistributionItem[];
  camp_performance: CampPerformanceRow[];
  metric_definitions: MetricDefinitionItem[];
  data_quality_notes: string[];
}

export interface PatientAnalytics {
  filters: AnalyticsFilterEcho;
  total_registered_patients: number;
  new_patient_registrations: number;
  active_patient_accounts: number;
  camp_participation_unique_patients: number;
  appointment_participation_unique_patients: number;
  registration_trends: TimeSeriesPoint[];
  city_cohort_distribution: DistributionItem[];
  min_cohort_size_enforced: number;
  privacy_notes: string[];
  metric_definitions: MetricDefinitionItem[];
}

export interface DoctorWorkloadRow {
  doctor_user_id: string;
  doctor_name: string;
  specialization: string;
  assigned_camps: number;
  appointments_in_range: number;
  completed_consultations: number;
  scheduled_slot_capacity: number;
}

export interface AppointmentAnalytics {
  filters: AnalyticsFilterEcho;
  total_appointments: number;
  confirmed_appointments: number;
  completed_appointments: number;
  cancelled_appointments: number;
  no_show_appointments: number;
  rescheduled_appointments: number;
  pending_appointments: number;
  completion_rate_percent: number | null;
  cancellation_rate_percent: number | null;
  no_show_rate_percent: number | null;
  avg_booking_lead_time_hours: number | null;
  excluded_invalid_lead_time_count: number;
  volume_trends: TimeSeriesPoint[];
  status_distribution: DistributionItem[];
  weekday_distribution: DistributionItem[];
  camp_volume: DistributionItem[];
  doctor_workload: DoctorWorkloadRow[];
  metric_definitions: MetricDefinitionItem[];
  data_quality_notes: string[];
}

export interface DoctorAnalytics {
  filters: AnalyticsFilterEcho;
  total_doctors: number;
  verified_doctors: number;
  pending_verification: number;
  active_doctors: number;
  assigned_camp_doctors: number;
  appointment_workload: number;
  completed_consultations: number;
  total_configured_slot_capacity: number;
  availability_utilization_percent: number | null;
  workloads: DoctorWorkloadRow[];
  notes: string[];
  metric_definitions: MetricDefinitionItem[];
}

export interface VolunteerAnalytics {
  filters: AnalyticsFilterEcho;
  total_volunteers: number;
  active_volunteers: number;
  assigned_volunteers: number;
  completed_assignments: number;
  attendance_records: number;
  checked_in_count: number;
  checked_out_count: number;
  total_tasks: number;
  completed_tasks: number;
  task_completion_rate_percent: number | null;
  participation_trends: TimeSeriesPoint[];
  assignment_distribution: DistributionItem[];
  task_status_distribution: DistributionItem[];
  camp_coverage: DistributionItem[];
  metric_definitions: MetricDefinitionItem[];
}

export interface OrganizerPerformanceRow {
  organizer_user_id: string;
  organization_name: string;
  camps_created: number;
  camps_completed: number;
  registrations: number;
  attendance: number;
  doctor_assignments: number;
  volunteer_assignments: number;
  checklist_completion_percent: number | null;
  open_issues: number;
  resolved_issues: number;
}

export interface OrganizerAnalyticsSummary {
  filters: AnalyticsFilterEcho;
  organizations: OrganizerPerformanceRow[];
  total_camps_created: number;
  total_camps_completed: number;
  total_registrations: number;
  total_attendance: number;
  checklist_completion_percent: number | null;
  open_issues: number;
  resolved_issues: number;
  metric_definitions: MetricDefinitionItem[];
}

export interface ClinicalOpsAnalytics {
  filters: AnalyticsFilterEcho;
  consultation_count: number;
  completed_consultations: number;
  pending_documentation: number;
  follow_up_scheduled_count: number;
  prescription_issued_count: number;
  prescription_amended_count: number;
  prescription_cancelled_count: number;
  prescription_draft_count: number;
  consultation_trends: TimeSeriesPoint[];
  prescription_trends: TimeSeriesPoint[];
  privacy_notice: string;
  metric_definitions: MetricDefinitionItem[];
}

export interface AttendanceAnalytics {
  filters: AnalyticsFilterEcho;
  total_active_passes: number;
  used_passes: number;
  qr_checkins: number;
  manual_checkins: number;
  total_checked_in_registrations: number;
  total_attended_registrations: number;
  no_show_or_missed: number;
  checkin_trends: TimeSeriesPoint[];
  queue_distribution: DistributionItem[];
  metric_definitions: MetricDefinitionItem[];
}

export interface InsightItem {
  code: string;
  severity: string;
  title: string;
  summary: string;
  evidence: string;
  calculation: string;
  source: string;
}

export interface InsightsResponse {
  filters: AnalyticsFilterEcho;
  generated_at: string;
  insights: InsightItem[];
}

export interface ComparisonMetricDelta {
  metric: string;
  current_value: number | null;
  baseline_value: number | null;
  absolute_change: number | null;
  percent_change: number | null;
  baseline_zero: boolean;
  note: string | null;
}

export interface ComparativeAnalytics {
  filters: AnalyticsFilterEcho;
  period_label: string;
  baseline_start_utc: string;
  baseline_end_utc: string;
  period_deltas: ComparisonMetricDelta[];
  location_comparison: DistributionItem[];
  organization_comparison: OrganizerPerformanceRow[];
  camp_a: CampPerformanceRow | null;
  camp_b: CampPerformanceRow | null;
  notes: string[];
}

export interface CustomReportItem {
  id: string;
  report_reference: string;
  owner_user_id: string;
  owner_role: string;
  organization_id: string | null;
  title: string;
  report_type: AnalyticsReportType;
  output_format: AnalyticsReportFormat;
  status: string;
  row_count: number;
  file_size_bytes: number;
  sha256_checksum: string | null;
  error_detail: string | null;
  generated_at: string | null;
  created_at: string;
  preview_rows: Array<Record<string, unknown>>;
  metric_definitions: MetricDefinitionItem[];
}

export interface PaginatedReportsResponse {
  items: CustomReportItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ScheduledReportItem {
  id: string;
  title: string;
  report_type: AnalyticsReportType;
  cadence: ReportScheduleCadence;
  output_format: AnalyticsReportFormat;
  is_active: boolean;
  next_run_at: string;
  last_run_at: string | null;
  last_status: string | null;
  last_error: string | null;
}

export interface ScheduledReportSweepResponse {
  processed_schedules: number;
  generated_count: number;
  skipped_duplicate_window_count: number;
  failed_count: number;
}

export interface RolePersonalAnalytics {
  role: string;
  filters: AnalyticsFilterEcho;
  kpis: DistributionItem[];
  activity_trends: TimeSeriesPoint[];
  recent_items: Array<Record<string, unknown>>;
  privacy_scope_note: string;
}
