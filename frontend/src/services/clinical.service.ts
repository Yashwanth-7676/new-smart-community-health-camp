import { APP_META } from "@/constants/theme";
import { apiRequest, getAccessToken } from "@/services/api-client";
import type {
  ClinicalDocumentCategory,
  ClinicalDocumentItem,
  ConsultationClinicalDraftInput,
  ConsultationCompleteInput,
  FollowUpItem,
  FollowUpStatus,
  MedicalRecordVersionItem,
  PaginatedMedicalRecordsResponse,
  PatientMedicalTimelineResponse,
  StructuredConsultationDetail,
  VitalSignMeasurementItem,
  VitalSignsCreateInput,
} from "@/types/clinical";
import type { DoctorMedicalRecordItem } from "@/types/doctor";

async function downloadBinaryWithToken(path: string, filename: string): Promise<void> {
  const token = getAccessToken();
  const res = await fetch(`${APP_META.apiBaseUrl}${path}`, {
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function fetchStructuredConsultationWorkspace(
  consultationId: string
): Promise<StructuredConsultationDetail> {
  return apiRequest<StructuredConsultationDetail>(
    `/doctor/consultations/${consultationId}/workspace`,
    { cache: "no-store" }
  );
}

export async function startStructuredConsultation(
  consultationId: string
): Promise<StructuredConsultationDetail> {
  return apiRequest<StructuredConsultationDetail>(
    `/doctor/consultations/${consultationId}/start`,
    { method: "POST" }
  );
}

export async function saveConsultationClinicalDraft(
  consultationId: string,
  payload: ConsultationClinicalDraftInput
): Promise<StructuredConsultationDetail> {
  return apiRequest<StructuredConsultationDetail>(
    `/doctor/consultations/${consultationId}/draft`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function completeStructuredConsultation(
  consultationId: string,
  payload: ConsultationCompleteInput
): Promise<StructuredConsultationDetail> {
  return apiRequest<StructuredConsultationDetail>(
    `/doctor/consultations/${consultationId}/complete`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function recordConsultationVitals(
  consultationId: string,
  payload: VitalSignsCreateInput
): Promise<VitalSignMeasurementItem> {
  return apiRequest<VitalSignMeasurementItem>(
    `/doctor/consultations/${consultationId}/vitals`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchDoctorPatientVitals(
  patientId: string
): Promise<VitalSignMeasurementItem[]> {
  return apiRequest<VitalSignMeasurementItem[]>(`/doctor/patients/${patientId}/vitals`, {
    cache: "no-store",
  });
}

export async function recordDoctorPatientVitals(
  patientId: string,
  payload: VitalSignsCreateInput
): Promise<VitalSignMeasurementItem> {
  return apiRequest<VitalSignMeasurementItem>(`/doctor/patients/${patientId}/vitals`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchDoctorPatientTimeline(
  patientId: string,
  params?: { category?: string; date_from?: string; date_to?: string }
): Promise<PatientMedicalTimelineResponse> {
  const qs = new URLSearchParams();
  if (params?.category) qs.set("category", params.category);
  if (params?.date_from) qs.set("date_from", params.date_from);
  if (params?.date_to) qs.set("date_to", params.date_to);
  const query = qs.toString();
  return apiRequest<PatientMedicalTimelineResponse>(
    `/doctor/patients/${patientId}/timeline${query ? `?${query}` : ""}`,
    { cache: "no-store" }
  );
}

export async function searchDoctorMedicalRecords(params: {
  query?: string;
  record_type?: string;
  patient_user_id?: string;
  camp_id?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  page_size?: number;
}): Promise<PaginatedMedicalRecordsResponse> {
  const qs = new URLSearchParams();
  if (params.query) qs.set("query", params.query);
  if (params.record_type) qs.set("record_type", params.record_type);
  if (params.patient_user_id) qs.set("patient_user_id", params.patient_user_id);
  if (params.camp_id) qs.set("camp_id", params.camp_id);
  if (params.date_from) qs.set("date_from", params.date_from);
  if (params.date_to) qs.set("date_to", params.date_to);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 10));
  return apiRequest<PaginatedMedicalRecordsResponse>(
    `/doctor/medical-records/search?${qs.toString()}`,
    { cache: "no-store" }
  );
}

export async function fetchDoctorRecordVersions(
  recordId: string
): Promise<MedicalRecordVersionItem[]> {
  return apiRequest<MedicalRecordVersionItem[]>(
    `/doctor/medical-records/${recordId}/versions`,
    { cache: "no-store" }
  );
}

export async function amendDoctorMedicalRecordVersioned(
  recordId: string,
  payload: {
    title?: string;
    summary?: string;
    observations?: string;
    diagnosis?: string;
    follow_up_instructions?: string;
    amendment_reason: string;
  }
): Promise<DoctorMedicalRecordItem> {
  return apiRequest<DoctorMedicalRecordItem>(
    `/doctor/medical-records/${recordId}/amend`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchDoctorClinicalDocuments(params?: {
  patient_user_id?: string;
  consultation_id?: string;
}): Promise<ClinicalDocumentItem[]> {
  const qs = new URLSearchParams();
  if (params?.patient_user_id) qs.set("patient_user_id", params.patient_user_id);
  if (params?.consultation_id) qs.set("consultation_id", params.consultation_id);
  const q = qs.toString();
  return apiRequest<ClinicalDocumentItem[]>(`/doctor/documents${q ? `?${q}` : ""}`, {
    cache: "no-store",
  });
}

export async function uploadDoctorClinicalDocument(params: {
  patient_user_id: string;
  title: string;
  category: ClinicalDocumentCategory;
  file: File;
  consultation_id?: string | null;
  medical_record_id?: string | null;
  camp_id?: string | null;
  notes?: string;
}): Promise<ClinicalDocumentItem> {
  const form = new FormData();
  form.append("patient_user_id", params.patient_user_id);
  form.append("title", params.title);
  form.append("category", params.category);
  if (params.consultation_id) form.append("consultation_id", params.consultation_id);
  if (params.medical_record_id)
    form.append("medical_record_id", params.medical_record_id);
  if (params.camp_id) form.append("camp_id", params.camp_id);
  if (params.notes) form.append("notes", params.notes);
  form.append("file", params.file);

  const token = getAccessToken();
  const res = await fetch(`${APP_META.apiBaseUrl}/doctor/documents`, {
    method: "POST",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  if (!res.ok) {
    let detail = `Upload failed (${res.status})`;
    try {
      const json = (await res.json()) as { detail?: string };
      if (json.detail) detail = json.detail;
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(detail);
  }
  return (await res.json()) as ClinicalDocumentItem;
}

export async function downloadDoctorClinicalDocument(
  documentId: string,
  filename: string
): Promise<void> {
  return downloadBinaryWithToken(`/doctor/documents/${documentId}/download`, filename);
}

export async function fetchDoctorFollowUps(params?: {
  patient_user_id?: string;
  status_filter?: FollowUpStatus | "";
}): Promise<FollowUpItem[]> {
  const qs = new URLSearchParams();
  if (params?.patient_user_id) qs.set("patient_user_id", params.patient_user_id);
  if (params?.status_filter) qs.set("status_filter", params.status_filter);
  const q = qs.toString();
  return apiRequest<FollowUpItem[]>(`/doctor/follow-ups${q ? `?${q}` : ""}`, {
    cache: "no-store",
  });
}

export async function createDoctorFollowUp(payload: {
  patient_user_id: string;
  consultation_id?: string | null;
  camp_id?: string | null;
  category: string;
  follow_up_date: string;
  instructions: string;
  send_reminder?: boolean;
}): Promise<FollowUpItem> {
  return apiRequest<FollowUpItem>("/doctor/follow-ups", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateDoctorFollowUp(
  followUpId: string,
  payload: {
    status?: FollowUpStatus;
    linked_appointment_id?: string | null;
    follow_up_date?: string;
    instructions?: string;
    send_reminder?: boolean;
  }
): Promise<FollowUpItem> {
  return apiRequest<FollowUpItem>(`/doctor/follow-ups/${followUpId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchPatientMedicalTimeline(params?: {
  category?: string;
  date_from?: string;
  date_to?: string;
}): Promise<PatientMedicalTimelineResponse> {
  const qs = new URLSearchParams();
  if (params?.category) qs.set("category", params.category);
  if (params?.date_from) qs.set("date_from", params.date_from);
  if (params?.date_to) qs.set("date_to", params.date_to);
  const q = qs.toString();
  return apiRequest<PatientMedicalTimelineResponse>(
    `/patient/medical-history${q ? `?${q}` : ""}`,
    { cache: "no-store" }
  );
}

export async function fetchPatientVitalsHistory(): Promise<VitalSignMeasurementItem[]> {
  return apiRequest<VitalSignMeasurementItem[]>("/patient/vitals", {
    cache: "no-store",
  });
}

export async function fetchPatientRecordVersions(
  recordId: string
): Promise<MedicalRecordVersionItem[]> {
  return apiRequest<MedicalRecordVersionItem[]>(
    `/patient/medical-records/${recordId}/versions`,
    { cache: "no-store" }
  );
}

export async function fetchPatientClinicalDocuments(): Promise<ClinicalDocumentItem[]> {
  return apiRequest<ClinicalDocumentItem[]>("/patient/documents", {
    cache: "no-store",
  });
}

export async function downloadPatientClinicalDocument(
  documentId: string,
  filename: string
): Promise<void> {
  return downloadBinaryWithToken(`/patient/documents/${documentId}/download`, filename);
}

export async function fetchPatientFollowUps(): Promise<FollowUpItem[]> {
  return apiRequest<FollowUpItem[]>("/patient/follow-ups", {
    cache: "no-store",
  });
}

export async function updatePatientFollowUp(
  followUpId: string,
  payload: {
    status?: FollowUpStatus;
    linked_appointment_id?: string;
  }
): Promise<FollowUpItem> {
  return apiRequest<FollowUpItem>(`/patient/follow-ups/${followUpId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
