import { APP_META } from "@/constants/theme";
import { apiRequest, getAccessToken } from "@/services/api-client";
import type {
  DoctorPrescriptionItem,
  DoctorPrescriptionMedicationInput,
  PrescriptionStatus,
} from "@/types/doctor";
import type { PatientPrescriptionItem } from "@/types/patient";
import type { PrescriptionVersionItem } from "@/types/prescription";

export async function fetchDoctorPrescriptionsFiltered(params?: {
  patient_user_id?: string;
  status_filter?: PrescriptionStatus | "";
  date_from?: string;
  date_to?: string;
  search?: string;
}): Promise<DoctorPrescriptionItem[]> {
  const qs = new URLSearchParams();
  if (params?.patient_user_id) qs.set("patient_user_id", params.patient_user_id);
  if (params?.status_filter) qs.set("status_filter", params.status_filter);
  if (params?.date_from) qs.set("date_from", params.date_from);
  if (params?.date_to) qs.set("date_to", params.date_to);
  if (params?.search) qs.set("search", params.search);
  const query = qs.toString();
  return apiRequest<DoctorPrescriptionItem[]>(
    `/doctor/prescriptions${query ? `?${query}` : ""}`,
    { cache: "no-store" }
  );
}

export async function fetchDoctorPatientPrescriptionsHistory(
  patientId: string,
  statusFilter?: PrescriptionStatus | ""
): Promise<DoctorPrescriptionItem[]> {
  const qs = statusFilter ? `?status_filter=${statusFilter}` : "";
  return apiRequest<DoctorPrescriptionItem[]>(
    `/doctor/patients/${patientId}/prescriptions${qs}`,
    { cache: "no-store" }
  );
}

export async function createStructuredPrescription(payload: {
  patient_user_id: string;
  consultation_id?: string | null;
  camp_id?: string | null;
  general_instructions?: string;
  clinician_notes?: string;
  expires_days?: number | null;
  save_as_draft?: boolean;
  items: DoctorPrescriptionMedicationInput[];
}): Promise<DoctorPrescriptionItem> {
  return apiRequest<DoctorPrescriptionItem>("/doctor/prescriptions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updatePrescriptionDraft(
  prescriptionId: string,
  payload: {
    consultation_id?: string | null;
    general_instructions?: string;
    clinician_notes?: string;
    expires_days?: number | null;
    items?: DoctorPrescriptionMedicationInput[];
  }
): Promise<DoctorPrescriptionItem> {
  return apiRequest<DoctorPrescriptionItem>(
    `/doctor/prescriptions/${prescriptionId}/draft`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function issuePrescriptionDraft(
  prescriptionId: string
): Promise<DoctorPrescriptionItem> {
  return apiRequest<DoctorPrescriptionItem>(
    `/doctor/prescriptions/${prescriptionId}/issue`,
    {
      method: "POST",
    }
  );
}

export async function amendIssuedPrescription(
  prescriptionId: string,
  payload: {
    amendment_reason: string;
    general_instructions?: string;
    clinician_notes?: string;
    expires_days?: number | null;
    items: DoctorPrescriptionMedicationInput[];
  }
): Promise<DoctorPrescriptionItem> {
  return apiRequest<DoctorPrescriptionItem>(
    `/doctor/prescriptions/${prescriptionId}/amend`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function cancelDoctorPrescription(
  prescriptionId: string,
  cancellationReason: string
): Promise<DoctorPrescriptionItem> {
  return apiRequest<DoctorPrescriptionItem>(
    `/doctor/prescriptions/${prescriptionId}/cancel`,
    {
      method: "POST",
      body: JSON.stringify({ cancellation_reason: cancellationReason }),
    }
  );
}

export async function fetchDoctorPrescriptionVersions(
  prescriptionId: string
): Promise<PrescriptionVersionItem[]> {
  return apiRequest<PrescriptionVersionItem[]>(
    `/doctor/prescriptions/${prescriptionId}/versions`,
    { cache: "no-store" }
  );
}

export async function fetchPatientPrescriptionsFiltered(params?: {
  status_filter?: PrescriptionStatus | "";
  date_from?: string;
  date_to?: string;
}): Promise<PatientPrescriptionItem[]> {
  const qs = new URLSearchParams();
  if (params?.status_filter) qs.set("status_filter", params.status_filter);
  if (params?.date_from) qs.set("date_from", params.date_from);
  if (params?.date_to) qs.set("date_to", params.date_to);
  const query = qs.toString();
  return apiRequest<PatientPrescriptionItem[]>(
    `/patient/prescriptions${query ? `?${query}` : ""}`,
    { cache: "no-store" }
  );
}

export async function fetchPatientPrescriptionVersions(
  prescriptionId: string
): Promise<PrescriptionVersionItem[]> {
  return apiRequest<PrescriptionVersionItem[]>(
    `/patient/prescriptions/${prescriptionId}/versions`,
    { cache: "no-store" }
  );
}

export async function openPrintablePrescriptionHtml(
  rolePath: "doctor" | "patient",
  prescriptionId: string
): Promise<void> {
  const token = getAccessToken();
  const res = await fetch(
    `${APP_META.apiBaseUrl}/${rolePath}/prescriptions/${prescriptionId}/download?format=html`,
    {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    throw new Error(`Unable to render printable prescription (${res.status})`);
  }
  const html = await res.text();
  if (typeof URL.createObjectURL === "function") {
    const blobUrl = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const win = window.open(blobUrl, "_blank", "noopener,noreferrer");
    if (!win) {
      URL.revokeObjectURL(blobUrl);
      throw new Error("Allow pop-ups to view printable prescription window.");
    }
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return;
  }
  const win = window.open("", "_blank", "noopener,noreferrer");
  if (!win) {
    throw new Error("Allow pop-ups to view printable prescription window.");
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
}
