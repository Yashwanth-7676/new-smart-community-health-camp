import fs from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AmbientBackground } from "@/components/layout/AmbientBackground";

const mockPathname = vi.fn(() => "/");

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname(),
}));

const origMatchMedia = window.matchMedia;
const origHardware = navigator.hardwareConcurrency;

function mockReducedMotion(enabled: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: enabled && query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe("Stage UI-1d: Aurora + Community Grid AmbientBackground", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname.mockReturnValue("/");
    mockReducedMotion(false);
  });

  afterEach(() => {
    cleanup();
    window.matchMedia = origMatchMedia;
    Object.defineProperty(navigator, "hardwareConcurrency", {
      value: origHardware,
      configurable: true,
    });
    delete (navigator as Navigator & { connection?: unknown }).connection;
  });

  it("renders static CSS fallback without mounting a canvas under prefers-reduced-motion", () => {
    mockReducedMotion(true);
    const { container } = render(<AmbientBackground />);

    const fallback = screen.getByTestId("ambient-static-fallback");
    expect(fallback).toBeInTheDocument();
    expect(container.querySelector("canvas")).toBeNull();
    expect(fallback.parentElement).toHaveAttribute("aria-hidden", "true");
    expect(fallback.parentElement).toHaveAttribute("data-aurora-mode", "landing");
  });

  it("falls back to static CSS gradient when saveData or low-end hardware is active", () => {
    Object.defineProperty(navigator, "connection", {
      value: { saveData: true },
      configurable: true,
    });
    const { container } = render(<AmbientBackground />);
    expect(screen.getByTestId("ambient-static-fallback")).toBeInTheDocument();
    expect(container.querySelector("canvas")).toBeNull();
  });

  it("switches cleanly between auth mode and calm dashboard mode without extra Scene3DShell auth canvases", () => {
    mockReducedMotion(true);
    mockPathname.mockReturnValue("/dashboard/doctor");
    render(<AmbientBackground />);

    const fallback = screen.getByTestId("ambient-static-fallback");
    expect(fallback.parentElement).toHaveAttribute("data-aurora-mode", "dashboard");

    for (const rel of ["src/app/auth/login/page.tsx", "src/app/auth/register/page.tsx"]) {
      const code = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(code).not.toMatch(/scene="auth"/);
    }
  });
});
