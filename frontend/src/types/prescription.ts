import type { PrescriptionStatus } from "@/types/doctor";

export interface PrescriptionVersionMedicationSnapshot {
  medication_name: string;
  strength: string | null;
  formulation: string | null;
  dose_amount: string | null;
  dose_unit: string | null;
  dosage: string;
  frequency: string;
  duration_days: number;
  quantity: string | null;
  route: string | null;
  instructions: string | null;
}

export interface PrescriptionVersionItem {
  id: string;
  prescription_id: string;
  version_number: number;
  status: PrescriptionStatus;
  general_instructions: string | null;
  items: PrescriptionVersionMedicationSnapshot[];
  edited_by_user_id: string | null;
  edited_by_name: string | null;
  change_reason: string | null;
  recorded_at: string;
}
