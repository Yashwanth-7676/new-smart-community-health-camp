export type UserRole = "ADMIN" | "ORGANIZER" | "DOCTOR" | "VOLUNTEER" | "PATIENT";

export interface ApiErrorPayload {
  detail?: string;
  message?: string;
}
