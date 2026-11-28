"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  BarChart3,
  Calendar,
  Download,
  FileSpreadsheet,
  GitCompare,
  Lightbulb,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/data-display/Badge";
import { ChartContainer } from "@/components/data-display/ChartContainer";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Tabs } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/Cards";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  createCustomReport,
  createScheduledReport,
  downloadAnalyticsReport,
  fetchAnalyticsFilters,
  fetchAnalyticsInsights,
  fetchAnalyticsOverview,
  fetchAppointmentAnalytics,
  fetchAttendanceAnalytics,
  fetchCampAnalytics,
  fetchClinicalOpsAnalytics,
  fetchComparativeAnalytics,
  fetchDoctorAnalytics,
  fetchOrganizerSummaryAnalytics,
  fetchPatientAnalytics,
  fetchReportsList,
  fetchScheduledReports,
  fetchVolunteerAnalytics,
  runScheduledReportSweep,
  type AnalyticsFilterParams,
} from "@/services/analytics.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type {
  AnalyticsDatePreset,
  AnalyticsFilterOptions,
  AnalyticsReportFormat,
  AnalyticsReportType,
  AppointmentAnalytics,
  AttendanceAnalytics,
  ClinicalOpsAnalytics,
  CommandCenterOverview,
  ComparativeAnalytics,
  CustomReportItem,
  DoctorAnalytics,
  HealthCampAnalytics,
  InsightsResponse,
  OrganizerAnalyticsSummary,
  PatientAnalytics,
  ReportScheduleCadence,
  ScheduledReportItem,
  VolunteerAnalytics,
} from "@/types/analytics";

type SectionTab =
  | "OVERVIEW"
  | "CAMPS"
  | "PATIENTS"
  | "APPOINTMENTS"
  | "DOCTORS"
  | "VOLUNTEERS"
  | "ORGANIZERS"
  | "CLINICAL"
  | "ATTENDANCE"
  | "INSIGHTS_COMPARE"
  | "REPORTS_EXPORT";

interface AnalyticsCommandCenterProps {
  scope: "ADMIN" | "ORGANIZER";
}

const TOOLTIP_STYLE = {
  backgroundColor: "rgba(13, 22, 38, 0.96)",
  borderColor: "rgba(0, 217, 255, 0.35)",
  borderRadius: "10px",
  color: "#F4F8FF",
};

const TABS: Array<{ id: SectionTab; label: string }> = [
  { id: "OVERVIEW", label: "Overview" },
  { id: "CAMPS", label: "Camps" },
  { id: "PATIENTS", label: "Patients" },
  { id: "APPOINTMENTS", label: "Appointments" },
  { id: "DOCTORS", label: "Doctors" },
  { id: "VOLUNTEERS", label: "Volunteers" },
  { id: "ORGANIZERS", label: "Organizers" },
  { id: "CLINICAL", label: "Consultations & Rx" },
  { id: "ATTENDANCE", label: "Attendance" },
  { id: "INSIGHTS_COMPARE", label: "Insights & Compare" },
  { id: "REPORTS_EXPORT", label: "Custom Reports & Exports" },
];

export function AnalyticsCommandCenter({ scope }: AnalyticsCommandCenterProps) {
  const { pushToast } = useToast();
  const [activeTab, setActiveTab] = useState<SectionTab>("OVERVIEW");

  // Reusable global filters
  const [preset, setPreset] = useState<AnalyticsDatePreset>("LAST_30_DAYS");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [locationId, setLocationId] = useState("");
  const [campId, setCampId] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [regStatus, setRegStatus] = useState("");
  const [apptStatus, setApptStatus] = useState("");
  const [campAId, setCampAId] = useState("");
  const [campBId, setCampBId] = useState("");

  const [filterOptions, setFilterOptions] = useState<AnalyticsFilterOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Domain payloads
  const [overview, setOverview] = useState<CommandCenterOverview | null>(null);
  const [camps, setCamps] = useState<HealthCampAnalytics | null>(null);
  const [patients, setPatients] = useState<PatientAnalytics | null>(null);
  const [appointments, setAppointments] = useState<AppointmentAnalytics | null>(null);
  const [doctors, setDoctors] = useState<DoctorAnalytics | null>(null);
  const [volunteers, setVolunteers] = useState<VolunteerAnalytics | null>(null);
  const [organizers, setOrganizers] = useState<OrganizerAnalyticsSummary | null>(null);
  const [clinicalOps, setClinicalOps] = useState<ClinicalOpsAnalytics | null>(null);
  const [attendance, setAttendance] = useState<AttendanceAnalytics | null>(null);
  const [insights, setInsights] = useState<InsightsResponse | null>(null);
  const [compare, setCompare] = useState<ComparativeAnalytics | null>(null);

  // Custom report builder & exports state
  const [reports, setReports] = useState<CustomReportItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduledReportItem[]>([]);
  const [repTitle, setRepTitle] = useState("Monthly Operational Summary");
  const [repType, setRepType] = useState<AnalyticsReportType>("HEALTH_CAMPS");
  const [repFormat, setRepFormat] = useState<AnalyticsReportFormat>("CSV");
  const [repGroupBy, setRepGroupBy] = useState("camp");
  const [repSortDir, setRepSortDir] = useState("desc");
  const [latestReport, setLatestReport] = useState<CustomReportItem | null>(null);
  const [schedTitle, setSchedTitle] = useState("Weekly Camp Operations Digest");
  const [schedCadence, setSchedCadence] = useState<ReportScheduleCadence>("WEEKLY");
  const [busyAction, setBusyAction] = useState(false);

  const filterParams = useCallback((): AnalyticsFilterParams => {
    return {
      preset,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      location_id: locationId || undefined,
      camp_id: campId || undefined,
      organization_id: organizationId || undefined,
      doctor_id: doctorId || undefined,
      registration_status: regStatus || undefined,
      appointment_status: apptStatus || undefined,
      camp_a_id: campAId || undefined,
      camp_b_id: campBId || undefined,
    };
  }, [
    preset,
    dateFrom,
    dateTo,
    locationId,
    campId,
    organizationId,
    doctorId,
    regStatus,
    apptStatus,
    campAId,
    campBId,
  ]);

  useEffect(() => {
    fetchAnalyticsFilters(scope)
      .then((res) => setFilterOptions(res))
      .catch(() => setFilterOptions(null));
  }, [scope]);

  const loadReportsData = useCallback(async () => {
    const [repList, schedList] = await Promise.all([
      fetchReportsList(scope, 1, 15),
      fetchScheduledReports(scope),
    ]);
    setReports(repList.items);
    setSchedules(schedList);
  }, [scope]);

  const loadSection = useCallback(async () => {
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setErrorMsg("From Date must be on or before To Date.");
      return;
    }

    const p = filterParams();
    setLoading(true);
    setErrorMsg(null);
    try {
      if (activeTab === "OVERVIEW") {
        setOverview(await fetchAnalyticsOverview(scope, p));
      } else if (activeTab === "CAMPS") {
        setCamps(await fetchCampAnalytics(scope, p));
      } else if (activeTab === "PATIENTS") {
        setPatients(await fetchPatientAnalytics(scope, p));
      } else if (activeTab === "APPOINTMENTS") {
        setAppointments(await fetchAppointmentAnalytics(scope, p));
      } else if (activeTab === "DOCTORS") {
        setDoctors(await fetchDoctorAnalytics(scope, p));
      } else if (activeTab === "VOLUNTEERS") {
        setVolunteers(await fetchVolunteerAnalytics(scope, p));
      } else if (activeTab === "ORGANIZERS") {
        setOrganizers(await fetchOrganizerSummaryAnalytics(scope, p));
      } else if (activeTab === "CLINICAL") {
        setClinicalOps(await fetchClinicalOpsAnalytics(scope, p));
      } else if (activeTab === "ATTENDANCE") {
        setAttendance(await fetchAttendanceAnalytics(scope, p));
      } else if (activeTab === "INSIGHTS_COMPARE") {
        const [ins, cmp] = await Promise.all([
          fetchAnalyticsInsights(scope, p),
          fetchComparativeAnalytics(scope, p),
        ]);
        setInsights(ins);
        setCompare(cmp);
      } else if (activeTab === "REPORTS_EXPORT") {
        await loadReportsData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [activeTab, dateFrom, dateTo, filterParams, loadReportsData, scope]);

  useEffect(() => {
    void loadSection();
  }, [loadSection]);

  const handleGenerateReport = async (e: FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      const created = await createCustomReport(scope, {
        title: repTitle.trim() || "Operational Report",
        report_type: repType,
        output_format: repFormat,
        preset,
        date_from: dateFrom || null,
        date_to: dateTo || null,
        location_id: locationId || null,
        camp_id: campId || null,
        organization_id: organizationId || null,
        group_by: repGroupBy,
        sort_dir: repSortDir,
      });
      setLatestReport(created);
      setReports((prev) => [created, ...prev]);
      pushToast({
        title: `Report ${created.report_reference} generated (${created.output_format})`,
        description: `${created.row_count} row(s), ${created.file_size_bytes} bytes.`,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Report generation failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateSchedule = async (e: FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      const created = await createScheduledReport(scope, {
        title: schedTitle.trim() || "Recurring Summary",
        report_type: repType,
        cadence: schedCadence,
        output_format: repFormat,
      });
      setSchedules((prev) => [created, ...prev]);
      pushToast({
        title: `Scheduled ${created.cadence} report created`,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Schedule failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleRunSchedules = async () => {
    setBusyAction(true);
    try {
      const res = await runScheduledReportSweep(scope);
      await loadReportsData();
      pushToast({
        title: "Scheduled Reports Sweep Complete",
        description: `Generated: ${res.generated_count}, Duplicate Window Skipped: ${res.skipped_duplicate_window_count}`,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Sweep failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-page-title">
              {scope === "ADMIN"
                ? "Analytics Command Center"
                : "Organization Analytics & Reporting"}
            </h1>
            <Badge
              tone="cyan"
              label={scope === "ADMIN" ? "Platform-Wide Scope" : "Organization Isolated"}
            />
          </div>
          <p className="text-sm text-ink-secondary">
            Real SQL-aggregated operational KPIs, comparative analytics, rules-based
            insights, and verifiable CSV / XLSX / PDF exports.
          </p>
        </div>

        <Button
          size="sm"
          variant="secondary"
          leftIcon={<RefreshCw className="h-4 w-4" />}
          onClick={() => void loadSection()}
        >
          Refresh Metrics
        </Button>
      </div>

      {/* Honest Financial Data Notice */}
      <Alert
        variant="info"
        title="Verified Real-Data Guarantee"
        description={
          filterOptions?.financial_analytics_note ??
          "All metrics use live SQL database aggregations. No billing/financial tables exist on the platform; financial analytics is intentionally omitted rather than simulated."
        }
      />

      {/* Global Reusable Filters */}
      <GlassCard className="space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="Time Window"
            value={preset}
            onChange={(e) => {
              const v = e.target.value as AnalyticsDatePreset;
              setPreset(v);
              if (v !== "CUSTOM") {
                setDateFrom("");
                setDateTo("");
              }
            }}
            options={[
              { value: "TODAY", label: "Today" },
              { value: "LAST_7_DAYS", label: "Last 7 Days" },
              { value: "LAST_30_DAYS", label: "Last 30 Days" },
              { value: "LAST_90_DAYS", label: "Last 90 Days" },
              { value: "LAST_12_MONTHS", label: "Last 12 Months" },
              { value: "CUSTOM", label: "Custom Range" },
            ]}
          />
          <Select
            label="Location"
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            options={[
              { value: "", label: "All Locations" },
              ...(filterOptions?.locations ?? []).map((l) => ({
                value: l.id,
                label: l.label,
              })),
            ]}
          />
          <Select
            label="Health Camp"
            value={campId}
            onChange={(e) => setCampId(e.target.value)}
            options={[
              { value: "", label: "All Permitted Camps" },
              ...(filterOptions?.camps ?? []).map((c) => ({
                value: c.id,
                label: c.label,
              })),
            ]}
          />
          {scope === "ADMIN" && (
            <Select
              label="Organization"
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
              options={[
                { value: "", label: "All Organizations" },
                ...(filterOptions?.organizations ?? []).map((o) => ({
                  value: o.id,
                  label: o.label,
                })),
              ]}
            />
          )}
          <Select
            label="Doctor"
            value={doctorId}
            onChange={(e) => setDoctorId(e.target.value)}
            options={[
              { value: "", label: "All Doctors" },
              ...(filterOptions?.doctors ?? []).map((d) => ({
                value: d.id,
                label: d.label,
              })),
            ]}
          />
          <Select
            label="Registration Status"
            value={regStatus}
            onChange={(e) => setRegStatus(e.target.value)}
            options={[
              { value: "", label: "All Registration States" },
              { value: "REGISTERED", label: "Registered" },
              { value: "ATTENDED", label: "Attended" },
              { value: "CANCELLED", label: "Cancelled" },
            ]}
          />
          <Select
            label="Appointment Status"
            value={apptStatus}
            onChange={(e) => setApptStatus(e.target.value)}
            options={[
              { value: "", label: "All Appointment States" },
              { value: "UPCOMING", label: "Upcoming" },
              { value: "COMPLETED", label: "Completed" },
              { value: "CANCELLED", label: "Cancelled" },
            ]}
          />
          <div className="grid grid-cols-2 gap-2">
            <Input
              label="From Date"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPreset("CUSTOM");
              }}
            />
            <Input
              label="To Date"
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPreset("CUSTOM");
              }}
            />
          </div>
        </div>
      </GlassCard>

      {/* Navigation Tabs */}
      <Tabs
        layoutGroupId="analytics-command-tabs"
        ariaLabel="Analytics sections"
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as SectionTab)}
        tabs={TABS}
      />

      {errorMsg && (
        <Alert
          variant="error"
          title="Analytics Validation Error"
          description={errorMsg}
        />
      )}

      {loading ? (
        <div className="flex justify-center py-14">
          <Spinner size="lg" />
        </div>
      ) : (
        <>
          {activeTab === "OVERVIEW" && overview && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Total Camps"
                  value={String(overview.total_camps)}
                  supportingText={`${overview.active_camps} active · ${overview.completed_camps} completed`}
                />
                <StatCard
                  label="Valid Registrations"
                  value={String(overview.total_registrations)}
                  supportingText={
                    overview.capacity_utilization_percent !== null
                      ? `${overview.capacity_utilization_percent}% capacity utilization`
                      : "N/A (zero capacity in window)"
                  }
                />
                <StatCard
                  label="Appointments"
                  value={String(overview.total_appointments)}
                  supportingText={
                    overview.appointment_completion_rate_percent !== null
                      ? `${overview.appointment_completion_rate_percent}% completion rate`
                      : "No appointments in window"
                  }
                />
                <StatCard
                  label="Staff Pool"
                  value={`${overview.verified_doctors} Docs · ${overview.active_volunteers} Vols`}
                  supportingText={`${overview.total_attendance} verified check-ins`}
                />
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <ChartContainer
                  title="Valid Registrations Trend"
                  subtitle="Daily non-cancelled camp registrations"
                >
                  {overview.registration_trends.length === 0 ? (
                    <EmptyState
                      icon={<BarChart3 className="h-5 w-5" />}
                      title="No Registration Activity"
                      description="Registrations in the selected range plot here."
                      className="h-full"
                    />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={overview.registration_trends}>
                        <CartesianGrid
                          stroke="rgba(166,181,201,0.08)"
                          strokeDasharray="3 3"
                        />
                        <XAxis dataKey="date" stroke="#718198" fontSize={11} />
                        <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Area
                          type="monotone"
                          dataKey="count"
                          stroke="#00D9FF"
                          fill="rgba(0, 217, 255, 0.2)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  )}
                </ChartContainer>

                <ChartContainer
                  title="Appointment Volume Trend"
                  subtitle="Scheduled visits by slot date"
                >
                  {overview.appointment_trends.length === 0 ? (
                    <EmptyState
                      icon={<Calendar className="h-5 w-5" />}
                      title="No Appointments in Window"
                      description="Scheduled appointments will plot here."
                      className="h-full"
                    />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overview.appointment_trends}>
                        <CartesianGrid
                          stroke="rgba(166,181,201,0.08)"
                          strokeDasharray="3 3"
                        />
                        <XAxis dataKey="date" stroke="#718198" fontSize={11} />
                        <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Bar dataKey="count" fill="#2563EB" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </ChartContainer>
              </div>
            </div>
          )}

          {activeTab === "CAMPS" && camps && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Total Camps"
                  value={String(camps.total_camps)}
                  supportingText={`${camps.draft_camps} draft · ${camps.cancelled_camps} cancelled`}
                />
                <StatCard
                  label="Approved / Active"
                  value={`${camps.approved_camps} / ${camps.active_camps}`}
                  supportingText={`${camps.completed_camps} completed`}
                />
                <StatCard
                  label="Capacity Utilization"
                  value={
                    camps.registration_capacity_utilization_percent !== null
                      ? `${camps.registration_capacity_utilization_percent}%`
                      : "N/A"
                  }
                  supportingText={`${camps.total_valid_registrations} / ${camps.total_registration_capacity} seats`}
                />
                <StatCard
                  label="Completion / No-Shows"
                  value={
                    camps.camp_completion_rate_percent !== null
                      ? `${camps.camp_completion_rate_percent}%`
                      : "N/A"
                  }
                  supportingText={`${camps.camp_attendance} attended · ${camps.no_show_count} no-shows`}
                />
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <ChartContainer
                  title="Location Distribution"
                  subtitle="Camps across community venues"
                >
                  {camps.location_distribution.length === 0 ? (
                    <EmptyState
                      icon={<BarChart3 className="h-5 w-5" />}
                      title="No Location Data"
                      description="No camps match the active filter."
                      className="h-full"
                    />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={camps.location_distribution}>
                        <CartesianGrid
                          stroke="rgba(166,181,201,0.08)"
                          strokeDasharray="3 3"
                        />
                        <XAxis dataKey="label" stroke="#718198" fontSize={11} />
                        <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Bar dataKey="count" fill="#00D9FF" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </ChartContainer>

                <ChartContainer
                  title="Attendance Over Time"
                  subtitle="Verified camp attendance check-ins"
                >
                  {camps.attendance_trends.length === 0 ? (
                    <EmptyState
                      icon={<Activity className="h-5 w-5" />}
                      title="No Attendance Events"
                      description="Checked-in and attended camp registrations appear here."
                      className="h-full"
                    />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={camps.attendance_trends}>
                        <CartesianGrid
                          stroke="rgba(166,181,201,0.08)"
                          strokeDasharray="3 3"
                        />
                        <XAxis dataKey="date" stroke="#718198" fontSize={11} />
                        <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Area
                          type="monotone"
                          dataKey="count"
                          stroke="#2563EB"
                          fill="rgba(37, 99, 235, 0.25)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  )}
                </ChartContainer>
              </div>

              {camps.camp_performance.length > 0 && (
                <GlassCard className="overflow-x-auto p-5">
                  <h2 className="mb-3 font-display text-sm font-bold text-ink-primary">
                    Camp Capacity & Attendance Breakdown
                  </h2>
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 text-ink-muted">
                      <tr>
                        <th className="py-2 pr-3">Camp</th>
                        <th className="py-2 pr-3">Location</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Regs / Cap</th>
                        <th className="py-2 pr-3">Utilization</th>
                        <th className="py-2">Attended</th>
                      </tr>
                    </thead>
                    <tbody>
                      {camps.camp_performance.map((row) => (
                        <tr key={row.camp_id} className="border-b border-white/5">
                          <td className="py-2 pr-3 font-medium text-ink-primary">
                            {row.title}
                          </td>
                          <td className="py-2 pr-3 text-ink-secondary">
                            {row.location_name}
                          </td>
                          <td className="py-2 pr-3">
                            <Badge tone="blue" label={row.status} />
                          </td>
                          <td className="py-2 pr-3">
                            {row.valid_registrations} / {row.max_capacity}
                          </td>
                          <td className="py-2 pr-3">
                            {row.capacity_utilization_percent !== null
                              ? `${row.capacity_utilization_percent}%`
                              : "N/A (0 cap)"}
                          </td>
                          <td className="py-2">{row.attended_count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </GlassCard>
              )}
            </div>
          )}

          {activeTab === "PATIENTS" && patients && (
            <div className="space-y-5">
              <Alert
                variant="info"
                title="Privacy-Preserving Cohort Protection"
                description={patients.privacy_notes.join(" ")}
              />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Registered Patients"
                  value={String(patients.total_registered_patients)}
                />
                <StatCard
                  label="New Signups in Range"
                  value={String(patients.new_patient_registrations)}
                />
                <StatCard
                  label="Camp Participants"
                  value={String(patients.camp_participation_unique_patients)}
                />
                <StatCard
                  label="Appointment Participants"
                  value={String(patients.appointment_participation_unique_patients)}
                />
              </div>
              <ChartContainer
                title="Patient Camp Registration Engagement"
                subtitle="Non-cancelled registration activity"
              >
                {patients.registration_trends.length === 0 ? (
                  <EmptyState
                    icon={<Users className="h-5 w-5" />}
                    title="No Patient Activity"
                    description="Aggregated patient trends plot here."
                    className="h-full"
                  />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={patients.registration_trends}>
                      <CartesianGrid
                        stroke="rgba(166,181,201,0.08)"
                        strokeDasharray="3 3"
                      />
                      <XAxis dataKey="date" stroke="#718198" fontSize={11} />
                      <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Area
                        type="monotone"
                        dataKey="count"
                        stroke="#00D9FF"
                        fill="rgba(0, 217, 255, 0.2)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </ChartContainer>
            </div>
          )}

          {activeTab === "APPOINTMENTS" && appointments && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Total Appointments"
                  value={String(appointments.total_appointments)}
                  supportingText={`${appointments.confirmed_appointments} confirmed · ${appointments.pending_appointments} pending`}
                />
                <StatCard
                  label="Completion Rate"
                  value={
                    appointments.completion_rate_percent !== null
                      ? `${appointments.completion_rate_percent}%`
                      : "N/A"
                  }
                  supportingText={`${appointments.completed_appointments} completed`}
                />
                <StatCard
                  label="Cancel / No-Show Rate"
                  value={`${appointments.cancellation_rate_percent ?? 0}% / ${appointments.no_show_rate_percent ?? 0}%`}
                  supportingText={`${appointments.rescheduled_appointments} rescheduled`}
                />
                <StatCard
                  label="Avg Booking Lead Time"
                  value={
                    appointments.avg_booking_lead_time_hours !== null
                      ? `${appointments.avg_booking_lead_time_hours} hrs`
                      : "N/A"
                  }
                  supportingText={`${appointments.excluded_invalid_lead_time_count} excluded invalid`}
                />
              </div>
              <div className="grid gap-6 lg:grid-cols-2">
                <ChartContainer title="Lifecycle Status Distribution">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={appointments.status_distribution}>
                      <CartesianGrid
                        stroke="rgba(166,181,201,0.08)"
                        strokeDasharray="3 3"
                      />
                      <XAxis dataKey="label" stroke="#718198" fontSize={11} />
                      <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="count" fill="#2563EB" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartContainer>
                <ChartContainer title="Weekly Booking Pattern">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={appointments.weekday_distribution}>
                      <CartesianGrid
                        stroke="rgba(166,181,201,0.08)"
                        strokeDasharray="3 3"
                      />
                      <XAxis dataKey="label" stroke="#718198" fontSize={11} />
                      <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="count" fill="#00D9FF" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartContainer>
              </div>
            </div>
          )}

          {activeTab === "DOCTORS" && doctors && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Total Doctors"
                  value={String(doctors.total_doctors)}
                  supportingText={`${doctors.verified_doctors} verified · ${doctors.pending_verification} pending`}
                />
                <StatCard
                  label="Assigned to Camps"
                  value={String(doctors.assigned_camp_doctors)}
                />
                <StatCard
                  label="Appointment Workload"
                  value={String(doctors.appointment_workload)}
                  supportingText={`${doctors.completed_consultations} completed consults`}
                />
                <StatCard
                  label="Slot Utilization"
                  value={
                    doctors.availability_utilization_percent !== null
                      ? `${doctors.availability_utilization_percent}%`
                      : "N/A"
                  }
                  supportingText={`${doctors.total_configured_slot_capacity} configured slots`}
                />
              </div>
              {doctors.workloads.length > 0 && (
                <GlassCard className="overflow-x-auto p-5">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 text-ink-muted">
                      <tr>
                        <th className="py-2 pr-3">Clinician</th>
                        <th className="py-2 pr-3">Specialization</th>
                        <th className="py-2 pr-3">Camps</th>
                        <th className="py-2 pr-3">Appointments</th>
                        <th className="py-2">Completed Consults</th>
                      </tr>
                    </thead>
                    <tbody>
                      {doctors.workloads.map((w) => (
                        <tr key={w.doctor_user_id} className="border-b border-white/5">
                          <td className="py-2 pr-3 font-medium text-ink-primary">
                            {w.doctor_name}
                          </td>
                          <td className="py-2 pr-3 text-ink-secondary">
                            {w.specialization}
                          </td>
                          <td className="py-2 pr-3">{w.assigned_camps}</td>
                          <td className="py-2 pr-3">{w.appointments_in_range}</td>
                          <td className="py-2">{w.completed_consultations}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </GlassCard>
              )}
            </div>
          )}

          {activeTab === "VOLUNTEERS" && volunteers && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Volunteers"
                  value={String(volunteers.total_volunteers)}
                  supportingText={`${volunteers.assigned_volunteers} assigned`}
                />
                <StatCard
                  label="Shift Attendance"
                  value={String(volunteers.attendance_records)}
                  supportingText={`${volunteers.checked_in_count} in · ${volunteers.checked_out_count} out`}
                />
                <StatCard
                  label="Tasks"
                  value={`${volunteers.completed_tasks} / ${volunteers.total_tasks}`}
                />
                <StatCard
                  label="Task Completion %"
                  value={
                    volunteers.task_completion_rate_percent !== null
                      ? `${volunteers.task_completion_rate_percent}%`
                      : "N/A"
                  }
                />
              </div>
              <ChartContainer title="Camp Volunteer Coverage">
                {volunteers.camp_coverage.length === 0 ? (
                  <EmptyState
                    icon={<Users className="h-5 w-5" />}
                    title="No Coverage Data"
                    description="Assigned volunteer counts appear here."
                    className="h-full"
                  />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={volunteers.camp_coverage}>
                      <CartesianGrid
                        stroke="rgba(166,181,201,0.08)"
                        strokeDasharray="3 3"
                      />
                      <XAxis dataKey="label" stroke="#718198" fontSize={11} />
                      <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="count" fill="#00D9FF" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </ChartContainer>
            </div>
          )}

          {activeTab === "ORGANIZERS" && organizers && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Camps Created"
                  value={String(organizers.total_camps_created)}
                  supportingText={`${organizers.total_camps_completed} completed`}
                />
                <StatCard
                  label="Registrations"
                  value={String(organizers.total_registrations)}
                />
                <StatCard
                  label="Checklist Completion"
                  value={
                    organizers.checklist_completion_percent !== null
                      ? `${organizers.checklist_completion_percent}%`
                      : "N/A"
                  }
                />
                <StatCard
                  label="Issues Open / Resolved"
                  value={`${organizers.open_issues} / ${organizers.resolved_issues}`}
                />
              </div>
              <GlassCard className="overflow-x-auto p-5">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-ink-muted">
                    <tr>
                      <th className="py-2 pr-3">Organization</th>
                      <th className="py-2 pr-3">Camps</th>
                      <th className="py-2 pr-3">Regs</th>
                      <th className="py-2 pr-3">Attended</th>
                      <th className="py-2 pr-3">Docs / Vols</th>
                      <th className="py-2">Checklist %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {organizers.organizations.map((o) => (
                      <tr key={o.organizer_user_id} className="border-b border-white/5">
                        <td className="py-2 pr-3 font-medium text-ink-primary">
                          {o.organization_name}
                        </td>
                        <td className="py-2 pr-3">
                          {o.camps_created} ({o.camps_completed} done)
                        </td>
                        <td className="py-2 pr-3">{o.registrations}</td>
                        <td className="py-2 pr-3">{o.attendance}</td>
                        <td className="py-2 pr-3">
                          {o.doctor_assignments} / {o.volunteer_assignments}
                        </td>
                        <td className="py-2">
                          {o.checklist_completion_percent !== null
                            ? `${o.checklist_completion_percent}%`
                            : "N/A"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </GlassCard>
            </div>
          )}

          {activeTab === "CLINICAL" && clinicalOps && (
            <div className="space-y-5">
              <Alert
                variant="info"
                title="Non-Clinical Aggregation Only"
                description={clinicalOps.privacy_notice}
              />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Consultations"
                  value={String(clinicalOps.consultation_count)}
                  supportingText={`${clinicalOps.completed_consultations} completed · ${clinicalOps.pending_documentation} pending docs`}
                />
                <StatCard
                  label="Scheduled Follow-Ups"
                  value={String(clinicalOps.follow_up_scheduled_count)}
                />
                <StatCard
                  label="Rx Issued"
                  value={String(clinicalOps.prescription_issued_count)}
                  supportingText={`${clinicalOps.prescription_draft_count} draft`}
                />
                <StatCard
                  label="Rx Amended / Cancelled"
                  value={`${clinicalOps.prescription_amended_count} / ${clinicalOps.prescription_cancelled_count}`}
                />
              </div>
            </div>
          )}

          {activeTab === "ATTENDANCE" && attendance && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="QR Digital Passes"
                  value={`${attendance.used_passes} / ${attendance.total_active_passes + attendance.used_passes}`}
                  supportingText="Used / Active total"
                />
                <StatCard label="QR Check-Ins" value={String(attendance.qr_checkins)} />
                <StatCard
                  label="Manual Check-Ins"
                  value={String(attendance.manual_checkins)}
                />
                <StatCard
                  label="Attended / Missed"
                  value={`${attendance.total_attended_registrations} / ${attendance.no_show_or_missed}`}
                />
              </div>
              <ChartContainer title="Queue Stage Breakdown">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={attendance.queue_distribution}>
                    <CartesianGrid
                      stroke="rgba(166,181,201,0.08)"
                      strokeDasharray="3 3"
                    />
                    <XAxis dataKey="label" stroke="#718198" fontSize={11} />
                    <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="count" fill="#2563EB" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartContainer>
            </div>
          )}

          {activeTab === "INSIGHTS_COMPARE" && insights && compare && (
            <div className="space-y-6">
              <GlassCard className="space-y-3 p-5">
                <div className="flex items-center gap-2">
                  <Lightbulb className="h-5 w-5 text-neon-cyan" />
                  <h2 className="font-display text-base font-bold text-ink-primary">
                    Rules-Based Operational Insights (Deterministic Evidence)
                  </h2>
                </div>
                {insights.insights.length === 0 ? (
                  <p className="text-sm text-ink-secondary">
                    No operational threshold alerts detected in the current date window.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {insights.insights.map((ins) => (
                      <div
                        key={`${ins.code}-${ins.evidence}`}
                        className="rounded-xl border border-white/10 bg-deep-navy/70 p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            tone={
                              ins.severity === "CRITICAL"
                                ? "crimson"
                                : ins.severity === "HIGH"
                                  ? "amber"
                                  : "cyan"
                            }
                            label={ins.severity}
                          />
                          <Badge tone="neutral" label={ins.source} />
                          <span className="font-semibold text-ink-primary">
                            {ins.title}
                          </span>
                        </div>
                        <p className="mt-1 text-ink-secondary">{ins.summary}</p>
                        <p className="mt-1 font-mono text-[11px] text-ink-muted">
                          Evidence: {ins.evidence} · Formula: {ins.calculation}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </GlassCard>

              <GlassCard className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <GitCompare className="h-5 w-5 text-electric-blue" />
                    <h2 className="font-display text-base font-bold text-ink-primary">
                      Period-over-Period &amp; Camp Comparison
                    </h2>
                  </div>
                  <span className="font-mono text-xs text-ink-muted">
                    {compare.period_label}
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Select
                    label="Compare Camp A"
                    value={campAId}
                    onChange={(e) => setCampAId(e.target.value)}
                    options={[
                      { value: "", label: "Select Camp A..." },
                      ...(filterOptions?.camps ?? []).map((c) => ({
                        value: c.id,
                        label: c.label,
                      })),
                    ]}
                  />
                  <Select
                    label="Compare Camp B"
                    value={campBId}
                    onChange={(e) => setCampBId(e.target.value)}
                    options={[
                      { value: "", label: "Select Camp B..." },
                      ...(filterOptions?.camps ?? []).map((c) => ({
                        value: c.id,
                        label: c.label,
                      })),
                    ]}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {compare.period_deltas.map((d) => (
                    <div
                      key={d.metric}
                      className="rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                    >
                      <p className="text-ink-muted">{d.metric}</p>
                      <p className="mt-1 font-display text-lg font-bold text-ink-primary">
                        {d.current_value ?? "N/A"}
                      </p>
                      <p className="mt-1 text-[11px] text-ink-secondary">
                        Baseline: {d.baseline_value ?? "N/A"} ·{" "}
                        {d.percent_change !== null
                          ? `${d.percent_change > 0 ? "+" : ""}${d.percent_change}%`
                          : "Pct N/A (0 base)"}
                      </p>
                    </div>
                  ))}
                </div>
              </GlassCard>
            </div>
          )}

          {activeTab === "REPORTS_EXPORT" && (
            <div className="space-y-6">
              <GlassCard className="space-y-4 p-5">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-5 w-5 text-neon-cyan" />
                  <h2 className="font-display text-base font-bold text-ink-primary">
                    Custom Report Builder &amp; Safe Export Center
                  </h2>
                </div>

                <form
                  onSubmit={(e) => void handleGenerateReport(e)}
                  className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
                >
                  <Input
                    label="Report Title"
                    required
                    value={repTitle}
                    onChange={(e) => setRepTitle(e.target.value)}
                  />
                  <Select
                    label="Dataset / Report Type"
                    value={repType}
                    onChange={(e) => setRepType(e.target.value as AnalyticsReportType)}
                    options={[
                      { value: "OVERVIEW", label: "Platform Overview" },
                      { value: "HEALTH_CAMPS", label: "Health Camps" },
                      { value: "PATIENTS", label: "Patients (Anonymized)" },
                      { value: "APPOINTMENTS", label: "Appointments" },
                      { value: "DOCTORS", label: "Doctors" },
                      { value: "VOLUNTEERS", label: "Volunteers" },
                      { value: "ORGANIZERS", label: "Organizers" },
                      { value: "CONSULTATIONS", label: "Consultations (Non-Clinical)" },
                      { value: "PRESCRIPTIONS", label: "Prescriptions (Non-Clinical)" },
                      { value: "ATTENDANCE", label: "Attendance & QR" },
                    ]}
                  />
                  <Select
                    label="Export Format"
                    value={repFormat}
                    onChange={(e) =>
                      setRepFormat(e.target.value as AnalyticsReportFormat)
                    }
                    options={[
                      { value: "CSV", label: "CSV (Formula-Safe)" },
                      { value: "XLSX", label: "Excel (.xlsx)" },
                      { value: "PDF", label: "PDF Document (.pdf)" },
                      { value: "JSON", label: "Structured JSON" },
                    ]}
                  />
                  <Select
                    label="Group By"
                    value={repGroupBy}
                    onChange={(e) => setRepGroupBy(e.target.value)}
                    options={[
                      { value: "none", label: "None" },
                      { value: "camp", label: "Health Camp" },
                      { value: "location", label: "Location" },
                      { value: "status", label: "Status" },
                      { value: "date", label: "Date" },
                    ]}
                  />
                  <div className="flex items-end gap-2">
                    <Select
                      label="Sort"
                      value={repSortDir}
                      onChange={(e) => setRepSortDir(e.target.value)}
                      options={[
                        { value: "desc", label: "Desc" },
                        { value: "asc", label: "Asc" },
                      ]}
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      loading={busyAction}
                      leftIcon={<Plus className="h-4 w-4" />}
                    >
                      Generate
                    </Button>
                  </div>
                </form>

                {latestReport && latestReport.metric_definitions.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold text-neon-cyan">
                      <ShieldCheck className="h-4 w-4" />
                      Export Provenance ({latestReport.report_reference})
                    </p>
                    <p className="mt-1 text-ink-secondary">
                      SHA-256:{" "}
                      <span className="font-mono">{latestReport.sha256_checksum}</span>
                    </p>
                  </div>
                )}
              </GlassCard>

              {/* Export History Ledger */}
              <GlassCard className="space-y-3 p-5">
                <h3 className="font-display text-sm font-bold text-ink-primary">
                  Generated Reports ({reports.length})
                </h3>
                {reports.length === 0 ? (
                  <EmptyState
                    icon={<Download className="h-5 w-5" />}
                    title="No Generated Exports Yet"
                    description="Create a CSV, XLSX, or PDF operational report above."
                  />
                ) : (
                  <div className="space-y-2">
                    {reports.map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-deep-navy/60 p-3 text-xs"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-cyan-300">
                              {r.report_reference}
                            </span>
                            <Badge tone="blue" label={r.output_format} />
                            <Badge tone="emerald" label={r.status} />
                            <span className="font-semibold text-ink-primary">
                              {r.title}
                            </span>
                          </div>
                          <p className="mt-0.5 text-ink-muted">
                            {r.report_type} · {r.row_count} row(s) · {r.file_size_bytes}{" "}
                            bytes · {new Date(r.created_at).toLocaleString()}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          leftIcon={<Download className="h-3.5 w-3.5" />}
                          onClick={() =>
                            void downloadAnalyticsReport(
                              scope,
                              r.id,
                              `${r.report_reference.toLowerCase()}.${r.output_format.toLowerCase()}`
                            )
                          }
                        >
                          Download {r.output_format}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </GlassCard>

              {/* Recurring Scheduled Reports */}
              <GlassCard className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-ink-primary">
                    DB-Backed Scheduled Reports ({schedules.length})
                  </h3>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyAction}
                    leftIcon={<Play className="h-3.5 w-3.5" />}
                    onClick={() => void handleRunSchedules()}
                  >
                    Run Due Schedules
                  </Button>
                </div>

                <form
                  onSubmit={(e) => void handleCreateSchedule(e)}
                  className="grid gap-3 sm:grid-cols-3"
                >
                  <Input
                    label="Schedule Title"
                    required
                    value={schedTitle}
                    onChange={(e) => setSchedTitle(e.target.value)}
                  />
                  <Select
                    label="Cadence"
                    value={schedCadence}
                    onChange={(e) =>
                      setSchedCadence(e.target.value as ReportScheduleCadence)
                    }
                    options={[
                      { value: "DAILY", label: "Daily Summary" },
                      { value: "WEEKLY", label: "Weekly Summary" },
                      { value: "MONTHLY", label: "Monthly Report" },
                    ]}
                  />
                  <div className="flex items-end">
                    <Button
                      type="submit"
                      size="sm"
                      variant="primary"
                      loading={busyAction}
                    >
                      Add Schedule
                    </Button>
                  </div>
                </form>

                {schedules.length > 0 && (
                  <div className="space-y-2 text-xs">
                    {schedules.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-deep-navy/60 p-3"
                      >
                        <div>
                          <span className="font-semibold text-ink-primary">
                            {s.title}
                          </span>
                          <p className="text-ink-muted">
                            {s.cadence} · {s.report_type} · {s.output_format} · Last:{" "}
                            {s.last_status ?? "Pending"}
                          </p>
                        </div>
                        <Badge
                          tone={s.is_active ? "emerald" : "neutral"}
                          label={s.cadence}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </GlassCard>
            </div>
          )}
        </>
      )}
    </div>
  );
}
