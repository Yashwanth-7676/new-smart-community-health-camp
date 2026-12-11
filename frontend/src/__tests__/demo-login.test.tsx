import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "@/app/auth/login/page";
import { ToastProvider } from "@/components/feedback/Toast";

const pushMock = vi.fn();
const loginMock = vi.fn();
const demoLoginMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/components/auth/AuthContext", () => ({
  useAuth: () => ({
    login: loginMock,
    demoLogin: demoLoginMock,
  }),
}));

describe("One-Click Demo Login UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders four non-admin demo buttons and excludes Admin demo access", () => {
    render(
      <ToastProvider>
        <LoginPage />
      </ToastProvider>
    );

    expect(
      screen.getByRole("heading", { name: "Explore PulseCamp Health" })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Experience the platform using demonstration accounts. No registration required."
      )
    ).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: "Continue as Patient" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Continue as Doctor" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Continue as Organizer" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Continue as Volunteer" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Continue as Admin/i })
    ).not.toBeInTheDocument();
  });

  it("shows loading state, prevents duplicate clicks, and redirects on demo login", async () => {
    let resolveDemo!: (val: unknown) => void;
    demoLoginMock.mockReturnValue(
      new Promise((res) => {
        resolveDemo = res;
      })
    );

    render(
      <ToastProvider>
        <LoginPage />
      </ToastProvider>
    );

    const patientBtn = screen.getByRole("button", { name: "Continue as Patient" });
    fireEvent.click(patientBtn);

    expect(demoLoginMock).toHaveBeenCalledTimes(1);
    expect(demoLoginMock).toHaveBeenCalledWith("PATIENT");
    expect(screen.getByRole("button", { name: /Starting Demo/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continue as Doctor" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Sign In" })).toBeDisabled();

    // Repeated click while in flight is ignored
    fireEvent.click(screen.getByRole("button", { name: "Continue as Doctor" }));
    expect(demoLoginMock).toHaveBeenCalledTimes(1);

    resolveDemo({
      id: "demo-pat-1",
      email: "demo.patient@pulsecamp.demo",
      full_name: "Aarav Demo Patient",
      role: "PATIENT",
      account_status: "ACTIVE",
      is_email_verified: true,
      is_demo: true,
      dashboard_path: "/dashboard/patient",
    });

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/dashboard/patient");
    });
  });

  it("displays an error alert if demo login fails", async () => {
    demoLoginMock.mockRejectedValue(new Error("Demo mode is currently disabled."));

    render(
      <ToastProvider>
        <LoginPage />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Continue as Doctor" }));

    expect(
      await screen.findByText("Demo mode is currently disabled.")
    ).toBeInTheDocument();
  });
});
