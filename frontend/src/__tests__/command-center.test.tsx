import { fireEvent, render, screen } from "@testing-library/react";
import { Activity } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CommandCenterShell,
  FloatingStatCard,
  SegmentedBar,
  StatusToggle,
  ZoneRail,
  type CommandCenterZoneData,
} from "@/components/command-center";

const origMatchMedia = window.matchMedia;

function mockReducedMotionMedia() {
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

const SAMPLE_ZONES: CommandCenterZoneData[] = [
  {
    id: "overview",
    label: "Camp Command Pavilion",
    shortLabel: "Overview",
    subtitle: "Metro Health Camp",
    statusLabel: "In Progress",
    tone: "emerald",
    summaryLabel: "Active / Total Camps",
    summaryValue: "2 / 5",
    metrics: [
      {
        id: "m1",
        label: "Camp Enrollment",
        valueLabel: "45 / 60",
        value: 45,
        max: 60,
        tone: "cyan",
      },
    ],
    highlights: [
      {
        id: "h1",
        title: "Registered Patients",
        badgeLabel: "140",
        tone: "cyan",
      },
    ],
  },
  {
    id: "registration",
    label: "Registration & QR Gate",
    shortLabel: "Gate",
    subtitle: "Entry verification",
    statusLabel: "Gate Open",
    tone: "emerald",
    summaryLabel: "Checked-In",
    summaryValue: "30 / 45",
    metrics: [],
  },
  {
    id: "consultation",
    label: "Consultation Rooms",
    shortLabel: "Doctors",
    subtitle: "Clinical stations",
    statusLabel: "Staffed",
    tone: "blue",
    summaryLabel: "Camp Doctors",
    summaryValue: "4 / 12",
    metrics: [
      {
        id: "doc-m",
        label: "Assigned Camp Physicians",
        valueLabel: "4 Assigned",
        value: 4,
        max: 12,
        tone: "blue",
      },
    ],
    toggles: [
      {
        id: "t-readonly",
        label: "Doctor Station Roster",
        checked: true,
        statusText: "Active",
        canEdit: false,
      },
    ],
  },
  {
    id: "waiting",
    label: "Waiting & Triage Area",
    shortLabel: "Waiting",
    subtitle: "Queue flow",
    statusLabel: "15 In Queue",
    tone: "amber",
    summaryLabel: "Pending",
    summaryValue: "15",
    metrics: [],
  },
  {
    id: "pharmacy",
    label: "Pharmacy & Supply Ops",
    shortLabel: "Pharmacy",
    subtitle: "Logistics readiness",
    statusLabel: "Verified Ready",
    tone: "emerald",
    summaryLabel: "Checklist",
    summaryValue: "100%",
    metrics: [],
  },
];

describe("Stage UI-2: Camp Command Center Components", () => {
  afterEach(() => {
    window.matchMedia = origMatchMedia;
  });

  it("renders SegmentedBar with ARIA progressbar semantics and FloatingStatCard interaction", () => {
    const onStatClick = vi.fn();
    render(
      <div>
        <SegmentedBar
          label="Seat Capacity Utilization"
          valueLabel="75%"
          value={75}
          max={100}
          tone="cyan"
        />
        <FloatingStatCard
          label="Active Patients"
          value="140"
          statusLabel="Verified"
          icon={<Activity className="h-4 w-4" />}
          onClick={onStatClick}
        />
      </div>
    );

    const bar = screen.getByRole("progressbar", { name: "Seat Capacity Utilization" });
    expect(bar).toHaveAttribute("aria-valuenow", "75");
    expect(bar).toHaveAttribute("aria-valuetext", "75%");
    expect(screen.getByText("75%")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Active Patients/i }));
    expect(onStatClick).toHaveBeenCalledTimes(1);
  });

  it("enforces role permissions on StatusToggle (editable vs read-only lock)", () => {
    const onEditable = vi.fn();
    const onLocked = vi.fn();

    render(
      <div>
        <StatusToggle
          label="Public Registration Gate"
          checked={false}
          statusText="Closed"
          canEdit
          onToggle={onEditable}
        />
        <StatusToggle
          label="Clinical Verification Lock"
          checked
          statusText="Locked"
          canEdit={false}
          onToggle={onLocked}
        />
      </div>
    );

    const editableSwitch = screen.getByRole("switch", {
      name: "Public Registration Gate",
    });
    expect(editableSwitch).toHaveAttribute("aria-checked", "false");
    fireEvent.click(editableSwitch);
    expect(onEditable).toHaveBeenCalledWith(true);

    const lockedSwitch = screen.getByRole("switch", {
      name: "Clinical Verification Lock",
    });
    expect(lockedSwitch).toBeDisabled();
    expect(screen.getByText("Read-only")).toBeInTheDocument();
    fireEvent.click(lockedSwitch);
    expect(onLocked).not.toHaveBeenCalled();
  });

  it("supports keyboard navigation in ZoneRail and synchronizes CommandCenterShell 2D fallback & detail panel", () => {
    mockReducedMotionMedia();
    const onSelect = vi.fn();

    render(
      <ZoneRail
        items={SAMPLE_ZONES.map((z) => ({
          id: z.id,
          label: z.label,
          shortLabel: z.shortLabel,
          statusLabel: z.statusLabel,
          tone: z.tone,
          icon: <Activity className="h-4 w-4" />,
        }))}
        activeZone="overview"
        onSelectZone={onSelect}
      />
    );

    const desktopRailBtn = screen.getAllByRole("button", {
      name: /Camp Command Pavilion/i,
    })[0];
    fireEvent.keyDown(desktopRailBtn, { key: "ArrowDown" });
    expect(onSelect).toHaveBeenCalledWith("registration");

    fireEvent.keyDown(desktopRailBtn, { key: "End" });
    expect(onSelect).toHaveBeenCalledWith("pharmacy");

    render(
      <CommandCenterShell
        badgeLabel="ADMIN COMMAND"
        title="Camp Command Center"
        subtitle="Real telemetry"
        loading={false}
        hasData
        onRefresh={vi.fn()}
        zones={SAMPLE_ZONES}
        floatingStats={[
          {
            id: "fs-1",
            label: "Doctors",
            value: "12",
            statusLabel: "Verified",
            tone: "blue",
            zoneId: "consultation",
          },
        ]}
      />
    );

    // Reduced-motion uses flat 2D camp schematic instead of R3F canvas
    expect(screen.getByText("Interactive 2D Camp Map")).toBeInTheDocument();
    expect(screen.getByText("Reduced-Motion Static View")).toBeInTheDocument();

    // Selecting Consultation Rooms via 2D map updates DetailPanelCard & opens mobile sheet
    fireEvent.click(screen.getByRole("button", { name: /Select Consultation Rooms/i }));
    expect(
      screen.getByRole("complementary", { name: "Consultation Rooms details" })
    ).toHaveTextContent("Assigned Camp Physicians");
    expect(
      screen.getByRole("dialog", { name: "Consultation Rooms mobile detail sheet" })
    ).toBeInTheDocument();

    // Pressing Escape closes mobile sheet, and trigger button re-opens it cleanly
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Consultation Rooms mobile detail sheet" })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Selected Zone/i }));
    expect(
      screen.getByRole("dialog", { name: "Consultation Rooms mobile detail sheet" })
    ).toBeInTheDocument();
  });
});
