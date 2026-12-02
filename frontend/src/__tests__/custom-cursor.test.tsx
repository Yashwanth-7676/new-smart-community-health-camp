import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomCursor } from "@/components/layout/CustomCursor";

let mockPathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}));

function mockMatchMedia({
  finePointer,
  reducedMotion,
}: {
  finePointer: boolean;
  reducedMotion: boolean;
}) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? reducedMotion : finePointer,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  );
}

describe("CustomCursor", () => {
  beforeEach(() => {
    mockPathname = "/";
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(16);
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("hides on touchscreens / coarse pointers", () => {
    mockMatchMedia({ finePointer: false, reducedMotion: false });
    render(<CustomCursor />);
    expect(screen.queryByTestId("custom-cursor")).toBeNull();
  });

  it("hides when prefers-reduced-motion is enabled", () => {
    mockMatchMedia({ finePointer: true, reducedMotion: true });
    render(<CustomCursor />);
    expect(screen.queryByTestId("custom-cursor")).toBeNull();
  });

  it("tracks desktop pointer movement, interactive hover, click ripple, and text inputs", () => {
    mockMatchMedia({ finePointer: true, reducedMotion: false });
    render(
      <div>
        <CustomCursor />
        <button type="button">Action</button>
        <input aria-label="Email" type="text" />
      </div>
    );

    const cursor = screen.getByTestId("custom-cursor");
    expect(cursor).toHaveAttribute("aria-hidden", "true");
    expect(cursor).toHaveAttribute("data-cursor-visible", "false");
    expect(cursor.className).toContain("pointer-events-none");

    // Normal movement
    fireEvent.mouseMove(document.body, { clientX: 120, clientY: 160 });
    expect(cursor).toHaveAttribute("data-cursor-visible", "true");
    expect(cursor).toHaveAttribute("data-cursor-mode", "default");
    expect(screen.getByTestId("custom-cursor-dot").style.transform).toContain(
      "translate3d(120px, 160px,"
    );

    // Interactive hover
    const btn = screen.getByRole("button", { name: "Action" });
    fireEvent.mouseMove(btn, { clientX: 50, clientY: 50 });
    expect(cursor).toHaveAttribute("data-cursor-mode", "interactive");

    // Click ripple
    fireEvent.mouseDown(btn, { button: 0, clientX: 50, clientY: 50 });
    expect(cursor).toHaveAttribute("data-cursor-pressed", "true");
    expect(screen.getByTestId("custom-cursor-ripple").className).toContain(
      "pulsecamp-cursor-ripple-active"
    );
    fireEvent.mouseUp(btn);
    expect(cursor).toHaveAttribute("data-cursor-pressed", "false");

    // Text input preserves native cursor and hides custom overlay
    const input = screen.getByLabelText("Email");
    fireEvent.mouseMove(input, { clientX: 80, clientY: 80 });
    expect(cursor).toHaveAttribute("data-cursor-mode", "text");

    // Touch input hides cursor immediately
    fireEvent.touchStart(document.body);
    expect(cursor).toHaveAttribute("data-cursor-visible", "false");
  });

  it("resets hover mode across route changes", () => {
    mockMatchMedia({ finePointer: true, reducedMotion: false });
    const { rerender } = render(
      <div>
        <CustomCursor />
        <a href="/auth/login">Login</a>
      </div>
    );

    const cursor = screen.getByTestId("custom-cursor");
    fireEvent.mouseMove(screen.getByRole("link", { name: "Login" }), {
      clientX: 40,
      clientY: 40,
    });
    expect(cursor).toHaveAttribute("data-cursor-mode", "interactive");

    mockPathname = "/auth/login";
    rerender(
      <div>
        <CustomCursor />
        <a href="/auth/login">Login</a>
      </div>
    );
    expect(cursor).toHaveAttribute("data-cursor-mode", "default");
  });
});
