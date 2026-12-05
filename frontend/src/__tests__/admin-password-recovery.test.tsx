import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ForgotPasswordPage from "@/app/auth/forgot-password/page";
import ChangePasswordPage from "@/app/auth/change-password/page";
import AdminPatientsPage from "@/app/dashboard/admin/patients/page";

const pushMock = vi.fn();
const replaceMock = vi.fn();
const setAuthenticatedUserMock = vi.fn();
const logoutMock = vi.fn(async () => {});
const pushToastMock = vi.fn();

const changePasswordRequestMock = vi.fn();
const fetchAdminPatientsMock = vi.fn();
const resetPatientPasswordByAdminMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    replace: replaceMock,
  }),
  usePathname: () => "/auth/forgot-password",
}));

vi.mock("@/components/auth/AuthContext", () => ({
  useAuth: () => ({
    user: {
      id: "pat-1",
      email: "patient@example.com",
      full_name: "Patient One",
      phone: null,
      role: "PATIENT",
      account_status: "ACTIVE",
      is_email_verified: true,
      must_change_password: true,
      dashboard_path: "/dashboard/patient",
      profile: {
        patient_code: "PAT-001",
        city: "Bengaluru",
        license_number: null,
        specialization: null,
        doctor_verification_status: null,
        organization_name: null,
        organizer_approval_status: null,
        availability: null,
      },
      created_at: "2026-01-01T00:00:00Z",
    },
    loading: false,
    login: vi.fn(),
    logout: logoutMock,
    refreshUser: vi.fn(),
    setAuthenticatedUser: setAuthenticatedUserMock,
  }),
}));

vi.mock("@/components/feedback/Toast", () => ({
  useToast: () => ({
    pushToast: pushToastMock,
  }),
}));

vi.mock("@/services/auth.service", () => ({
  changePasswordRequest: (...args: unknown[]) => changePasswordRequestMock(...args),
}));

vi.mock("@/services/admin.service", () => ({
  fetchAdminPatients: (...args: unknown[]) => fetchAdminPatientsMock(...args),
  resetPatientPasswordByAdmin: (...args: unknown[]) =>
    resetPatientPasswordByAdminMock(...args),
  updateAdminUserStatus: vi.fn(),
}));

describe("Admin-Assisted Password Recovery UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders administrator-assisted instructions on Forgot Password page", () => {
    render(<ForgotPasswordPage />);
    expect(screen.getByText(/contact your system administrator/i)).toBeInTheDocument();
    expect(
      screen.getByText(/automated email password recovery is disabled/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("validates and submits forced password change on ChangePasswordPage", async () => {
    changePasswordRequestMock.mockResolvedValueOnce({
      access_token: "new-token",
      token_type: "bearer",
      expires_in: 900,
      user: {
        id: "pat-1",
        email: "patient@example.com",
        full_name: "Patient One",
        phone: null,
        role: "PATIENT",
        account_status: "ACTIVE",
        is_email_verified: true,
        must_change_password: false,
        dashboard_path: "/dashboard/patient",
        profile: {
          patient_code: "PAT-001",
          city: "Bengaluru",
          license_number: null,
          specialization: null,
          doctor_verification_status: null,
          organization_name: null,
          organizer_approval_status: null,
          availability: null,
        },
        created_at: "2026-01-01T00:00:00Z",
      },
    });

    render(<ChangePasswordPage />);

    fireEvent.change(screen.getByLabelText(/current \/ temporary password/i), {
      target: { value: "TempPass#1234" },
    });
    fireEvent.change(screen.getByLabelText(/^new password/i), {
      target: { value: "weak" },
    });
    fireEvent.change(screen.getByLabelText(/confirm new password/i), {
      target: { value: "weak" },
    });
    fireEvent.click(screen.getByRole("button", { name: /update password/i }));

    expect(screen.getByText(/unable to update password/i)).toBeInTheDocument();
    expect(changePasswordRequestMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^new password/i), {
      target: { value: "StrongNew#2026" },
    });
    fireEvent.change(screen.getByLabelText(/confirm new password/i), {
      target: { value: "StrongNew#2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(changePasswordRequestMock).toHaveBeenCalledWith({
        current_password: "TempPass#1234",
        new_password: "StrongNew#2026",
        confirm_password: "StrongNew#2026",
      });
    });
    expect(setAuthenticatedUserMock).toHaveBeenCalled();
    expect(replaceMock).toHaveBeenCalledWith("/dashboard/patient");
  });

  it("allows Admin to reset a patient password and displays one-time temporary password", async () => {
    fetchAdminPatientsMock.mockResolvedValueOnce({
      items: [
        {
          user_id: "pat-1",
          full_name: "Asha Rao",
          email: "asha@example.com",
          patient_code: "PAT-1001",
          city: "Mysuru",
          account_status: "ACTIVE",
          is_email_verified: true,
          appointment_count: 2,
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    });
    resetPatientPasswordByAdminMock.mockResolvedValueOnce({
      user_id: "pat-1",
      email: "asha@example.com",
      full_name: "Asha Rao",
      temporary_password: "Tmp#9XyZ2KpQr4",
      must_change_password: true,
      message: "Temporary password generated.",
    });

    render(<AdminPatientsPage />);

    const resetBtn = await screen.findByRole("button", { name: /reset password/i });
    fireEvent.click(resetBtn);

    const confirmBtn = await screen.findByRole("button", {
      name: /generate temporary password/i,
    });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(resetPatientPasswordByAdminMock).toHaveBeenCalledWith("pat-1");
    });
    expect(await screen.findByText("Tmp#9XyZ2KpQr4")).toBeInTheDocument();
    expect(screen.getByText(/shown only once/i)).toBeInTheDocument();
  });
});
