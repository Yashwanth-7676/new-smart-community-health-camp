import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import VolunteerOverviewPage from "@/app/dashboard/volunteer/page";
import VolunteerTasksPage from "@/app/dashboard/volunteer/tasks/page";
import { ToastProvider } from "@/components/feedback/Toast";
import * as checkinService from "@/services/checkin.service";
import * as volunteerService from "@/services/volunteer.service";

vi.mock("@/services/volunteer.service", () => ({
  fetchVolunteerOverview: vi.fn(),
  fetchVolunteerTasks: vi.fn(),
  updateVolunteerTask: vi.fn(),
}));

vi.mock("@/services/checkin.service", () => ({
  fetchCheckinOverview: vi.fn(),
}));

const mockedVolunteer = vi.mocked(volunteerService);
const mockedCheckin = vi.mocked(checkinService);
const origMatchMedia = window.matchMedia;

function enableReducedMotion() {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe("Stage UI-5: Volunteer Portal Command Center & Flat Field Subpages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    enableReducedMotion();
  });

  afterEach(() => {
    cleanup();
    window.matchMedia = origMatchMedia;
  });

  it("renders Volunteer Command Center with coral accent, assigned zone, check-in desk, queue, and tasks", async () => {
    mockedVolunteer.fetchVolunteerOverview.mockResolvedValue({
      volunteer_name: "Meera Nair",
      availability: "Full Day Camp Shift",
      assigned_camps: 1,
      upcoming_assignments: 1,
      active_assignments: 1,
      completed_assignments: 2,
      pending_tasks: 2,
      completed_tasks: 3,
      unread_notifications: 1,
      next_assignment: {
        assignment_id: "assign-1",
        camp_id: "camp-10",
        camp_title: "Northside Screening Camp",
        camp_description: "Community preventive screening",
        camp_status: "ONGOING",
        camp_start: "2026-11-29T08:00:00Z",
        camp_end: "2026-11-29T16:00:00Z",
        location_name: "Ward 4 Community Hall",
        address_line: "22 Civic Ave",
        city: "Metroville",
        state: null,
        postal_code: null,
        country: null,
        latitude: null,
        longitude: null,
        accessibility_info: "Ramp at north gate",
        organizer_name: "Anand Kumar",
        organizer_contact: null,
        station_role: "QR Check-In Desk Lead",
        reporting_time: "2026-11-29T07:30:00Z",
        reporting_instructions: "Verify digital QR passes and guide priority seniors.",
        assignment_status: "CHECKED_IN",
        checked_in_at: "2026-11-29T07:25:00Z",
        checked_out_at: null,
        registered_count: 42,
        max_capacity: 60,
      },
      upcoming_schedule: [],
      active_tasks: [
        {
          id: "task-1",
          camp_id: "camp-10",
          camp_title: "Northside Screening Camp",
          assignment_id: "assign-1",
          title: "Prepare priority check-in lane",
          description: "Set signage at main QR gate",
          category: "REGISTRATION",
          priority: "HIGH",
          status: "PENDING",
          due_at: null,
          completed_at: null,
          issue_note: null,
          created_at: "2026-11-29T07:00:00Z",
        },
      ],
      recent_activity: [],
      assignment_status_breakdown: [{ status: "CHECKED_IN", count: 1 }],
    });

    mockedCheckin.fetchCheckinOverview.mockResolvedValue({
      camp_id: "camp-10",
      camp_title: "Northside Screening Camp",
      location_name: "Ward 4 Community Hall",
      city: "Metroville",
      total_registered: 42,
      checked_in_count: 19,
      not_arrived_count: 23,
      cancelled_count: 0,
      waiting_count: 7,
      in_service_count: 3,
      completed_queue_count: 9,
      checkin_progress_percent: 45,
      recent_checkins: [],
      staff_activity: [],
    });

    render(
      <ToastProvider>
        <VolunteerOverviewPage />
      </ToastProvider>
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: /Welcome, Meera Nair/i })
    ).toBeInTheDocument();

    // 2D camp map fallback active cleanly on reduced motion / mobile
    expect(await screen.findByText("Interactive 2D Camp Map")).toBeInTheDocument();
    expect(screen.getByText("Reduced-Motion Static View")).toBeInTheDocument();

    // Coral role badge & real check-in + queue data
    expect(
      screen.getByText("FIELD OPERATIONS · QR Check-In Desk Lead")
    ).toBeInTheDocument();
    expect(screen.getByText("Assigned Zone")).toBeInTheDocument();
    expect(screen.getByText("Check-In Desk")).toBeInTheDocument();
    expect(screen.getByText("Live Queue")).toBeInTheDocument();
    expect(screen.getByText("19/42")).toBeInTheDocument();
    expect(screen.getAllByText("45% Arrived").length).toBeGreaterThanOrEqual(1);

    // Default active zone matches volunteer's QR Check-In Desk station_role
    const deskPanel = screen.getByRole("complementary", {
      name: "QR Check-In Desk details",
    });
    expect(deskPanel).toHaveTextContent("19 / 42");

    // Switching to Field Tasks zone shows volunteer's real tasks
    fireEvent.click(screen.getByRole("button", { name: /Select Field Tasks & Supply/i }));
    const taskPanel = screen.getByRole("complementary", {
      name: "Field Tasks & Supply details",
    });
    expect(taskPanel).toHaveTextContent("Prepare priority check-in lane");
  });

  it("keeps volunteer field subpages flat with large accessible touch targets and zero 3D or tilt", async () => {
    mockedVolunteer.fetchVolunteerTasks.mockResolvedValue([
      {
        id: "t-1",
        camp_id: "camp-10",
        camp_title: "Northside Screening Camp",
        assignment_id: "assign-1",
        title: "Verify wrist bands at gate",
        description: "Confirm printed tokens",
        category: "CHECKIN",
        priority: "MEDIUM",
        status: "PENDING",
        due_at: null,
        completed_at: null,
        issue_note: null,
        created_at: "2026-11-29T07:00:00Z",
      },
    ]);

    render(
      <ToastProvider>
        <VolunteerTasksPage />
      </ToastProvider>
    );

    const completeBtn = await screen.findByRole("button", { name: "Complete" });
    expect(completeBtn.className).toContain("min-h-[44px]");

    // Verify flat volunteer subpages never import Scene3DShell or TiltCard
    const subpages = [
      "src/app/dashboard/volunteer/checkin/page.tsx",
      "src/app/dashboard/volunteer/tasks/page.tsx",
      "src/app/dashboard/volunteer/attendance/page.tsx",
      "src/app/dashboard/volunteer/profile/page.tsx",
      "src/app/dashboard/volunteer/registration-assistance/page.tsx",
      "src/components/checkin/CampCheckinWorkspace.tsx",
    ];
    for (const rel of subpages) {
      const code = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(code).not.toMatch(/Scene3DShell|TiltCard|CampSiteScene3D/);
    }
  });
});
