import { render, screen } from "@testing-library/react";
import { Vector3 } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LandingEarthExperience } from "@/components/landing/LandingEarthExperience";
import { normalizeEarthCamps } from "@/components/landing/earthCampData";
import { DEMO_CAMP_PREVIEWS } from "@/constants/landing";
import { usePublicOverview } from "@/hooks/usePublicOverview";
import { latLngToVector3 } from "@/lib/three/geo";

vi.mock("@/hooks/use3DRuntime", () => ({
  use3DRuntime: () => ({
    webglSupported: true,
    reducedMotion: true,
    isLowEndDevice: false,
    isTabHidden: false,
    deviceTier: "desktop",
    dpr: [1, 2],
    particleCount: 0,
    sphereDotCount: 0,
    isVisible: true,
  }),
}));

vi.mock("@/hooks/usePublicOverview", () => ({
  usePublicOverview: vi.fn(),
}));

describe("Landing Earth experience", () => {
  beforeEach(() => {
    vi.mocked(usePublicOverview).mockReturnValue({
      backendOnline: false,
      hasLiveDatabaseStats: false,
      camps: DEMO_CAMP_PREVIEWS,
      isDemoData: true,
      loading: false,
    });
  });

  it("shows a labeled static fallback and no fabricated camps for demo service data", () => {
    render(<LandingEarthExperience />);

    const region = screen.getByRole("region", {
      name: "Interactive Earth globe centered on India; scheduled camp locations appear when coordinates are available",
    });
    expect(region.querySelector("img")?.getAttribute("src")).toContain(
      "earth-static.webp"
    );
    expect(
      screen.getByText("Camps appear here as they are scheduled.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText(/Demo Preview/)).not.toBeInTheDocument();
    expect(screen.queryByText(/DEMO DATA|PROCEDURAL ART/)).not.toBeInTheDocument();
  });

  it("excludes demo records and never assigns coordinates to camps without valid coordinates", () => {
    const camps = normalizeEarthCamps(
      [
        {
          id: "demo-camp",
          title: "Demo Camp",
          dateLabel: "Sample date",
          isDemoPreview: true,
          latitude: 12.97,
          longitude: 77.59,
        },
        {
          id: "real-camp",
          title: "Real Camp",
          dateLabel: "Saturday",
          isDemoPreview: false,
          latitude: 12.97,
          longitude: 77.59,
        },
        {
          id: "real-camp-without-coordinates",
          title: "Unlocated Camp",
          dateLabel: "Sunday",
          isDemoPreview: false,
          latitude: null,
          longitude: null,
        },
        {
          id: "invalid-coordinate-camp",
          title: "Invalid Coordinates",
          dateLabel: "Monday",
          isDemoPreview: false,
          latitude: 91,
          longitude: 77.59,
        },
      ],
      false
    );

    expect(camps).toEqual([
      {
        id: "real-camp",
        name: "Real Camp",
        date: "Saturday",
        coordinates: { latitude: 12.97, longitude: 77.59 },
      },
      {
        id: "real-camp-without-coordinates",
        name: "Unlocated Camp",
        date: "Sunday",
        coordinates: null,
      },
      {
        id: "invalid-coordinate-camp",
        name: "Invalid Coordinates",
        date: "Monday",
        coordinates: null,
      },
    ]);
    expect(normalizeEarthCamps(camps, true)).toEqual([]);
  });

  it("orients Bengaluru toward the initial India-facing camera", () => {
    const bengaluru = latLngToVector3(12.97, 77.59, 1).applyAxisAngle(
      new Vector3(0, 1, 0),
      -2.93
    );

    expect(bengaluru.x).toBeCloseTo(0, 1);
    expect(bengaluru.z).toBeGreaterThan(0.95);
  });
});
