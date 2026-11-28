import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Scene3DShell } from "@/components/3d/Scene3DShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { TiltCard } from "@/components/ui/TiltCard";

describe("Stage UI-1: 3D Design System Primitives", () => {
  it("renders GlassCard, GlowButton, TiltCard, and SectionHeading with semantic landmarks", () => {
    render(
      <div>
        <SectionHeading
          badge="CLINICAL GRID"
          title="Community Care Infrastructure"
          description="Accessible dark glassmorphism with high contrast."
        />
        <GlassCard variant="floating">Glass body</GlassCard>
        <TiltCard>
          <span>Tilted card content</span>
        </TiltCard>
        <GlowButton href="/camps">Explore Health Camps</GlowButton>
        <GlowButton loading>Saving</GlowButton>
      </div>
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Community Care Infrastructure" })
    ).toBeInTheDocument();
    expect(screen.getByText("Glass body")).toBeInTheDocument();
    expect(screen.getByText("Tilted card content")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explore Health Camps" })).toHaveAttribute(
      "href",
      "/camps"
    );
    expect(screen.getByRole("button", { name: "Saving" })).toHaveAttribute(
      "aria-busy",
      "true"
    );
  });

  it("renders static CSS gradient fallback for prefers-reduced-motion in Scene3DShell", () => {
    const origMatchMedia = window.matchMedia;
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

    try {
      render(<Scene3DShell scene="clinic" ariaLabel="Floating glass clinic preview" />);
      expect(
        screen.getByRole("region", { name: "Floating glass clinic preview" })
      ).toBeInTheDocument();
      expect(screen.getByText("Reduced-Motion Static View")).toBeInTheDocument();
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });
});
