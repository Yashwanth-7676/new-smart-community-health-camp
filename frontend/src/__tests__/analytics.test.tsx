import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminAnalyticsPage from "@/app/dashboard/admin/analytics/page";
import PatientPersonalAnalyticsPage from "@/app/dashboard/patient/analytics/page";
import { ToastProvider } from "@/components/feedback/Toast";
import * as analyticsService from "@/services/analytics.service";

vi.mock("recharts", () => {
  const MockBox = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    ResponsiveContainer: MockBox,
    AreaChart: MockBox,
    BarChart: MockBox,
    Area: MockBox,
    Bar: MockBox,
    CartesianGrid: MockBox,
    XAxis: MockBox,
    YAxis: MockBox,
    Tooltip: MockBox,
  };
});

vi.mock("@/services/analytics.service", () => ({
  fetchAnalyticsFilters: vi.fn(),
  fetchAnalyticsOverview: vi.fn(),
  fetchCampAnalytics: vi.fn(),
  fetchPatientAnalytics: vi.fn(),
  fetchAppointmentAnalytics: vi.fn(),
  fetchDoctorAnalytics: vi.fn(),
  fetchVolunteerAnalytics: vi.fn(),
  fetchOrganizerSummaryAnalytics: vi.fn(),
  fetchClinicalOpsAnalytics: vi.fn(),
  fetchAttendanceAnalytics: vi.fn(),
  fetchAnalyticsInsights: vi.fn(),
  fetchComparativeAnalytics: vi.fn(),
  createCustomReport: vi.fn(),
  fetchReportsList: vi.fn(),
  downloadAnalyticsReport: vi.fn(),
  fetchScheduledReports: vi.fn(),
  createScheduledReport: vi.fn(),
  runScheduledReportSweep: vi.fn(),
  fetchPersonalAnalytics: vi.fn(),
}));

const mockedAnalytics = vi.mocked(analyticsService);

const FILTER_ECHO = {
  preset: "LAST_30_DAYS" as const,
  start_utc: "2026-11-01T00:00:00Z",
  end_utc: "2026-11-30T23:59:59Z",
  location_id: null,
  camp_id: null,
  organization_id: null,
  doctor_id: null,
  registration_status: null,
  appointment_status: null,
  scope_role: "ADMIN",
};

describe("Step 19 Advanced Analytics & Reporting UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedAnalytics.fetchAnalyticsFilters.mockResolvedValue({
      locations: [{ id: "loc-1", label: "Eastside Pavilion" }],
      camps: [{ id: "camp-1", label: "Alpha Cardio Camp" }],
      organizations: [{ id: "org-1", label: "Alpha Health Trust" }],
      doctors: [{ id: "doc-1", label: "Dr. Alpha" }],
      financial_analytics_available: false,
      financial_analytics_note:
        "No billing, payment, or fee schema exists on the platform.",
    });

    mockedAnalytics.fetchAnalyticsOverview.mockResolvedValue({
      filters: FILTER_ECHO,
      total_camps: 4,
      active_camps: 2,
      completed_camps: 2,
      total_registrations: 120,
      total_attendance: 95,
      total_appointments: 80,
      completed_appointments: 72,
      verified_doctors: 6,
      active_volunteers: 10,
      capacity_utilization_percent: 60.0,
      appointment_completion_rate_percent: 90.0,
      registration_trends: [{ date: "2026-11-15", count: 14, secondary_count: 0 }],
      appointment_trends: [{ date: "2026-11-15", count: 10, secondary_count: 0 }],
      data_quality_notes: [],
      metric_definitions: [],
      financial_analytics_available: false,
    });

    mockedAnalytics.fetchAnalyticsInsights.mockResolvedValue({
      filters: FILTER_ECHO,
      generated_at: "2026-11-30T10:00:00Z",
      insights: [
        {
          code: "LOW_CAMP_UTILIZATION",
          severity: "MEDIUM",
          title: "Below-capacity registration at Alpha Cardio Camp",
          summary: "Only 25% seats registered.",
          evidence: "camp_id=camp-1",
          calculation: "5 / 20 * 100 = 25.0%",
          source: "RULES_ENGINE_DETERMINISTIC",
        },
      ],
    });

    mockedAnalytics.fetchComparativeAnalytics.mockResolvedValue({
      filters: FILTER_ECHO,
      period_label: "Current vs Previous",
      baseline_start_utc: "2026-10-01T00:00:00Z",
      baseline_end_utc: "2026-10-31T23:59:59Z",
      period_deltas: [
        {
          metric: "Total Camps",
          current_value: 4,
          baseline_value: 2,
          absolute_change: 2,
          percent_change: 100.0,
          baseline_zero: false,
          note: null,
        },
      ],
      location_comparison: [],
      organization_comparison: [],
      camp_a: null,
      camp_b: null,
      notes: [],
    });

    mockedAnalytics.fetchReportsList.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 15,
      total_pages: 1,
    });
    mockedAnalytics.fetchScheduledReports.mockResolvedValue([]);
    mockedAnalytics.createCustomReport.mockResolvedValue({
      id: "rep-1",
      report_reference: "RPT-1901",
      owner_user_id: "adm-1",
      owner_role: "ADMIN",
      organization_id: null,
      title: "Monthly Operational Summary",
      report_type: "HEALTH_CAMPS",
      output_format: "CSV",
      status: "GENERATED",
      row_count: 4,
      file_size_bytes: 512,
      sha256_checksum: "abc123def",
      error_detail: null,
      generated_at: "2026-11-30T10:05:00Z",
      created_at: "2026-11-30T10:05:00Z",
      preview_rows: [],
      metric_definitions: [],
    });
    mockedAnalytics.downloadAnalyticsReport.mockResolvedValue(undefined);
    mockedAnalytics.runScheduledReportSweep.mockResolvedValue({
      processed_schedules: 1,
      generated_count: 1,
      skipped_duplicate_window_count: 0,
      failed_count: 0,
    });
    mockedAnalytics.fetchPersonalAnalytics.mockResolvedValue({
      role: "PATIENT",
      filters: { ...FILTER_ECHO, scope_role: "PATIENT" },
      kpis: [
        { label: "Camp Registrations", count: 3, percentage: null },
        { label: "Attended Camps", count: 2, percentage: null },
      ],
      activity_trends: [{ date: "2026-11-15", count: 2, secondary_count: 0 }],
      recent_items: [],
      privacy_scope_note: "Personal participation summary only.",
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders Admin Analytics Command Center, global filters, insights, custom reports & export download", async () => {
    render(
      <ToastProvider>
        <AdminAnalyticsPage />
      </ToastProvider>
    );

    await waitFor(() =>
      expect(screen.getByText("Analytics Command Center")).toBeInTheDocument()
    );
    expect(screen.getByText("120")).toBeInTheDocument();
    expect(screen.getByText("60% capacity utilization")).toBeInTheDocument();

    // Global time window filter updates backend call
    fireEvent.change(screen.getByLabelText("Time Window"), {
      target: { value: "LAST_7_DAYS" },
    });
    await waitFor(() =>
      expect(mockedAnalytics.fetchAnalyticsOverview).toHaveBeenCalledWith(
        "ADMIN",
        expect.objectContaining({ preset: "LAST_7_DAYS" })
      )
    );

    // Insights & Comparisons tab
    fireEvent.click(screen.getByRole("tab", { name: /Insights & Compare/i }));
    await waitFor(() =>
      expect(
        screen.getByText("Below-capacity registration at Alpha Cardio Camp")
      ).toBeInTheDocument()
    );
    expect(screen.getByText("RULES_ENGINE_DETERMINISTIC")).toBeInTheDocument();

    // Custom Reports & Exports tab -> create + download CSV + sweep
    fireEvent.click(screen.getByRole("tab", { name: /Custom Reports & Exports/i }));
    await waitFor(() =>
      expect(
        screen.getByText(/Custom Report Builder & Safe Export Center/i)
      ).toBeInTheDocument()
    );

    fireEvent.click(screen.getByRole("button", { name: /Generate/i }));
    await waitFor(() => expect(mockedAnalytics.createCustomReport).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText("RPT-1901")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /Download CSV/i }));
    await waitFor(() =>
      expect(mockedAnalytics.downloadAnalyticsReport).toHaveBeenCalledWith(
        "ADMIN",
        "rep-1",
        "rpt-1901.csv"
      )
    );

    fireEvent.click(screen.getByRole("button", { name: /Run Due Schedules/i }));
    await waitFor(() =>
      expect(mockedAnalytics.runScheduledReportSweep).toHaveBeenCalledWith("ADMIN")
    );
  });

  it("renders strictly self-scoped patient personal analytics", async () => {
    render(
      <ToastProvider>
        <PatientPersonalAnalyticsPage />
      </ToastProvider>
    );

    await waitFor(() =>
      expect(screen.getByText("My Health Camp Activity Analytics")).toBeInTheDocument()
    );
    expect(screen.getByText("Personal participation summary only.")).toBeInTheDocument();
    expect(screen.getByText("Camp Registrations")).toBeInTheDocument();
  });
});
