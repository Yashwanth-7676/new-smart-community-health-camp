import { apiRequest, setAccessToken } from "@/services/api-client";
import type {
  AuthTokenResponse,
  AuthUser,
  DemoRole,
  RegisterPayload,
  RegisterResponse,
} from "@/types/auth";

export async function loginRequest(
  email: string,
  password: string,
  rememberMe: boolean
): Promise<AuthTokenResponse> {
  const data = await apiRequest<AuthTokenResponse>("/auth/login", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({ email, password, remember_me: rememberMe }),
  });
  setAccessToken(data.access_token);
  return data;
}

export async function demoLoginRequest(role: DemoRole): Promise<AuthTokenResponse> {
  const data = await apiRequest<AuthTokenResponse>("/auth/demo-login", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({ role }),
  });
  setAccessToken(data.access_token);
  return data;
}

export async function registerRequest(
  payload: RegisterPayload
): Promise<RegisterResponse> {
  return apiRequest<RegisterResponse>("/auth/register", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify(payload),
  });
}

export async function refreshSessionRequest(): Promise<AuthTokenResponse> {
  const data = await apiRequest<AuthTokenResponse>("/auth/refresh", {
    method: "POST",
    skipAuth: true,
    includeCsrf: true,
  });
  setAccessToken(data.access_token);
  return data;
}

export async function logoutRequest(): Promise<void> {
  try {
    await apiRequest<{ message: string }>("/auth/logout", {
      method: "POST",
      includeCsrf: true,
    });
  } finally {
    setAccessToken(null);
  }
}

export async function fetchMeRequest(): Promise<AuthUser> {
  return apiRequest<AuthUser>("/auth/me", { cache: "no-store" });
}

export async function verifyEmailRequest(token: string): Promise<AuthUser> {
  return apiRequest<AuthUser>("/auth/verify-email", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({ token }),
  });
}

export async function resendVerificationRequest(
  email: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/auth/resend-verification", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({ email }),
  });
}

export async function forgotPasswordRequest(email: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/auth/forgot-password", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({ email }),
  });
}

export async function resetPasswordRequest(payload: {
  token: string;
  new_password: string;
  confirm_password: string;
}): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/auth/reset-password", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify(payload),
  });
}

export async function changePasswordRequest(payload: {
  current_password: string;
  new_password: string;
  confirm_password: string;
}): Promise<AuthTokenResponse> {
  const data = await apiRequest<AuthTokenResponse>("/auth/change-password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  setAccessToken(data.access_token);
  return data;
}
