import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OrganizerCreateCampPage from "@/app/dashboard/organizer/camps/new/page";
import { ToastProvider } from "@/components/feedback/Toast";
import * as organizerService from "@/services/organizer.service";

vi.mock("@/services/organizer.service", () => ({
  fetchOrganizerLocations: vi.fn(),
  createOrganizerCamp: vi.fn(),
}));

const mockedOrganizer = vi.mocked(organizerService);

describe("Phase 7B: Simplified Organizer Health Camp Creation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows empty venue state with link to create a venue when no locations exist", async () => {
    mockedOrganizer.fetchOrganizerLocations.mockResolvedValue([]);

    render(
      <ToastProvider>
        <OrganizerCreateCampPage />
      </ToastProvider>
    );

    expect(await screen.findByText("No Venues Available")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create Venue" })).toHaveAttribute(
      "href",
      "/dashboard/organizer/locations"
    );
    expect(screen.getByRole("button", { name: "Create Health Camp" })).toBeDisabled();
  });

  it("validates date range and capacity, and creates camp with optional description & specialties omitted", async () => {
    mockedOrganizer.fetchOrganizerLocations.mockResolvedValue([
      {
        id: "loc-1",
        name: "Civic Center Hall",
        address_line: "100 Main St",
        city: "Austin",
        state: "TX",
        postal_code: "78701",
        country: "USA",
        latitude: null,
        longitude: null,
        venue_capacity: 200,
        accessibility_info: null,
        max_stations: 6,
        can_edit: true,
        created_at: "2026-12-01T00:00:00Z",
      },
    ]);

    mockedOrganizer.createOrganizerCamp.mockResolvedValue({
      id: "camp-123",
      location_id: "loc-1",
      location_name: "Civic Center Hall",
      address_line: "100 Main St",
      city: "Austin",
      title: "Community Wellness Drive",
      description: "",
      specialties: [],
      start_datetime: "2027-01-10T09:00:00Z",
      end_datetime: "2027-01-10T15:00:00Z",
      registration_deadline: null,
      contact_info: null,
      max_capacity: 150,
      registered_count: 0,
      attended_count: 0,
      remaining_spots: 150,
      assigned_doctors_count: 0,
      assigned_volunteers_count: 0,
      status: "UPCOMING",
      created_at: "2026-12-10T00:00:00Z",
    });

    render(
      <ToastProvider>
        <OrganizerCreateCampPage />
      </ToastProvider>
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Create Health Camp" })
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Camp Name/i), {
      target: { value: "Community Wellness Drive" },
    });
    fireEvent.change(screen.getByLabelText(/Start Date & Time/i), {
      target: { value: "2027-01-10T15:00" },
    });
    fireEvent.change(screen.getByLabelText(/End Date & Time/i), {
      target: { value: "2027-01-10T09:00" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Create Health Camp" }));
    expect(
      await screen.findByText("End Date & Time must be after Start Date & Time.")
    ).toBeInTheDocument();
    expect(mockedOrganizer.createOrganizerCamp).not.toHaveBeenCalled();

    // Fix end date, test invalid capacity
    fireEvent.change(screen.getByLabelText(/End Date & Time/i), {
      target: { value: "2027-01-10T17:00" },
    });
    fireEvent.change(screen.getByLabelText(/Maximum Participants/i), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Health Camp" }));
    expect(
      await screen.findByText(
        "Maximum Participants must be a whole number between 1 and 5000."
      )
    ).toBeInTheDocument();

    // Fix capacity and submit without description or specialties
    fireEvent.change(screen.getByLabelText(/Maximum Participants/i), {
      target: { value: "150" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Health Camp" }));

    await waitFor(() => {
      expect(mockedOrganizer.createOrganizerCamp).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Community Wellness Drive",
          description: "",
          location_id: "loc-1",
          specialties: [],
          max_capacity: 150,
          status: "UPCOMING",
        })
      );
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Health Camp Created" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage Camp" })).toHaveAttribute(
      "href",
      "/dashboard/organizer/camps?campId=camp-123"
    );
  });
});
