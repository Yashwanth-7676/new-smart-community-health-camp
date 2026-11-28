import { apiRequest } from "@/services/api-client";
import type {
  CampCheckinOverviewResponse,
  CampCheckinScanResponse,
  CampCheckinValidationResponse,
  CheckinAuditItem,
  CheckinCampChoiceItem,
  CheckinRecordItem,
  ManualLookupResponse,
  PatientDigitalPassResponse,
} from "@/types/checkin";

export async function fetchPatientDigitalPass(
  registrationId: string
): Promise<PatientDigitalPassResponse> {
  return apiRequest<PatientDigitalPassResponse>(
    `/patient/registrations/${registrationId}/pass`,
    { cache: "no-store" }
  );
}

export async function generatePatientDigitalPass(
  registrationId: string,
  regenerate = false
): Promise<PatientDigitalPassResponse> {
  return apiRequest<PatientDigitalPassResponse>(
    `/patient/registrations/${registrationId}/pass`,
    {
      method: "POST",
      body: JSON.stringify({ regenerate }),
    }
  );
}

export async function fetchCheckinCampChoices(): Promise<CheckinCampChoiceItem[]> {
  return apiRequest<CheckinCampChoiceItem[]>("/camp-checkin/camps", {
    cache: "no-store",
  });
}

export async function validateCheckinQr(
  campId: string,
  qrToken: string
): Promise<CampCheckinValidationResponse> {
  return apiRequest<CampCheckinValidationResponse>("/camp-checkin/validate", {
    method: "POST",
    body: JSON.stringify({ camp_id: campId, qr_token: qrToken }),
  });
}

export async function scanCheckinQr(
  campId: string,
  qrToken: string
): Promise<CampCheckinScanResponse> {
  return apiRequest<CampCheckinScanResponse>("/camp-checkin/scan", {
    method: "POST",
    body: JSON.stringify({ camp_id: campId, qr_token: qrToken }),
  });
}

export async function manualLookupCheckin(
  campId: string,
  registrationCode: string
): Promise<ManualLookupResponse> {
  return apiRequest<ManualLookupResponse>("/camp-checkin/manual-lookup", {
    method: "POST",
    body: JSON.stringify({
      camp_id: campId,
      registration_code: registrationCode,
    }),
  });
}

export async function commitManualCheckin(
  campId: string,
  registrationId: string
): Promise<CampCheckinScanResponse> {
  return apiRequest<CampCheckinScanResponse>("/camp-checkin/manual-checkin", {
    method: "POST",
    body: JSON.stringify({
      camp_id: campId,
      registration_id: registrationId,
    }),
  });
}

export async function fetchCheckinOverview(
  campId: string
): Promise<CampCheckinOverviewResponse> {
  return apiRequest<CampCheckinOverviewResponse>(
    `/camp-checkin/camps/${campId}/overview`,
    { cache: "no-store" }
  );
}

export async function fetchCheckinRecords(
  campId: string,
  params?: { statusFilter?: string; search?: string }
): Promise<CheckinRecordItem[]> {
  const qs = new URLSearchParams();
  if (params?.statusFilter) qs.set("status_filter", params.statusFilter);
  if (params?.search) qs.set("search", params.search);
  return apiRequest<CheckinRecordItem[]>(
    `/camp-checkin/camps/${campId}/records?${qs.toString()}`,
    { cache: "no-store" }
  );
}

export async function updateQueueStatus(
  registrationId: string,
  queueStatus: "WAITING" | "IN_SERVICE" | "COMPLETED"
): Promise<CheckinRecordItem> {
  return apiRequest<CheckinRecordItem>(
    `/camp-checkin/registrations/${registrationId}/queue`,
    {
      method: "PATCH",
      body: JSON.stringify({ queue_status: queueStatus }),
    }
  );
}

export async function correctCheckinRecord(
  recordId: string,
  reason: string
): Promise<CheckinRecordItem> {
  return apiRequest<CheckinRecordItem>(`/camp-checkin/records/${recordId}/correct`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function fetchCheckinAudits(campId: string): Promise<CheckinAuditItem[]> {
  return apiRequest<CheckinAuditItem[]>(`/camp-checkin/camps/${campId}/audits`, {
    cache: "no-store",
  });
}
