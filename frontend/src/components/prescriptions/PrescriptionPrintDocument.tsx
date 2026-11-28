"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface PrintableMedicationRow {
  medication_name: string;
  strength?: string | null;
  formulation?: string | null;
  dosage: string;
  frequency: string;
  duration_days: number;
  quantity?: string | null;
  route?: string | null;
  instructions?: string | null;
}

interface PrescriptionPrintDocumentProps {
  prescriptionCode: string;
  status: string;
  versionNumber: number;
  issuedAt: string;
  expiresAt?: string | null;
  patientName: string;
  patientCode?: string | null;
  doctorName: string | null;
  doctorMeta?: string | null;
  campTitle?: string | null;
  generalInstructions?: string | null;
  amendmentReason?: string | null;
  cancellationReason?: string | null;
  items: PrintableMedicationRow[];
  onPrint?: () => void;
}

export function PrescriptionPrintDocument({
  prescriptionCode,
  status,
  versionNumber,
  issuedAt,
  expiresAt,
  patientName,
  patientCode,
  doctorName,
  doctorMeta,
  campTitle,
  generalInstructions,
  amendmentReason,
  cancellationReason,
  items,
  onPrint,
}: PrescriptionPrintDocumentProps) {
  return (
    <div className="space-y-4 rounded-xl border border-slate-300 bg-white p-6 text-slate-900 shadow-sm print:border-0 print:p-0 print:shadow-none">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-slate-900 pb-3">
        <div>
          <p className="text-base font-bold tracking-tight text-slate-900">
            PulseCamp Health — Digital Prescription Record
          </p>
          <p className="text-xs text-slate-600">
            Camp: {campTitle ?? "Community Health Camp"}
          </p>
        </div>
        <div className="text-right text-xs">
          <p className="inline-block rounded border border-slate-900 px-2 py-0.5 font-bold uppercase">
            {status} · v{versionNumber}
          </p>
          <p className="mt-1 font-mono font-semibold">{prescriptionCode}</p>
          <p className="text-slate-600">
            Issued: {new Date(issuedAt).toLocaleDateString()}
          </p>
          {expiresAt && (
            <p className="text-slate-600">
              Valid Until: {new Date(expiresAt).toLocaleDateString()}
            </p>
          )}
        </div>
      </div>

      {cancellationReason && (
        <div className="rounded-lg border border-rose-700 bg-rose-50 p-3 text-xs text-rose-900">
          <strong>CANCELLED ORDER:</strong> {cancellationReason}
        </div>
      )}
      {amendmentReason && !cancellationReason && (
        <div className="rounded-lg border border-amber-700 bg-amber-50 p-3 text-xs text-amber-900">
          <strong>AMENDED ORDER (v{versionNumber}):</strong> {amendmentReason}
        </div>
      )}

      <div className="grid gap-3 text-xs sm:grid-cols-2">
        <div className="rounded-lg border border-slate-300 p-3">
          <p className="font-bold uppercase tracking-wide text-slate-700">Patient</p>
          <p className="mt-1 font-semibold">{patientName}</p>
          {patientCode && <p className="font-mono text-slate-600">{patientCode}</p>}
        </div>
        <div className="rounded-lg border border-slate-300 p-3">
          <p className="font-bold uppercase tracking-wide text-slate-700">
            Prescribing Clinician
          </p>
          <p className="mt-1 font-semibold">{doctorName ?? "Attending Physician"}</p>
          {doctorMeta && <p className="text-slate-600">{doctorMeta}</p>}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="bg-slate-100 text-slate-800">
              <th className="border border-slate-300 p-2">#</th>
              <th className="border border-slate-300 p-2">Medication</th>
              <th className="border border-slate-300 p-2">Dosage</th>
              <th className="border border-slate-300 p-2">Route</th>
              <th className="border border-slate-300 p-2">Frequency</th>
              <th className="border border-slate-300 p-2">Duration</th>
              <th className="border border-slate-300 p-2">Quantity</th>
              <th className="border border-slate-300 p-2">Instructions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => (
              <tr key={idx}>
                <td className="border border-slate-300 p-2">{idx + 1}</td>
                <td className="border border-slate-300 p-2">
                  <span className="font-semibold">{item.medication_name}</span>
                  {item.strength ? ` (${item.strength})` : ""}
                  {item.formulation ? ` · ${item.formulation}` : ""}
                </td>
                <td className="border border-slate-300 p-2">{item.dosage}</td>
                <td className="border border-slate-300 p-2">{item.route || "Oral"}</td>
                <td className="border border-slate-300 p-2">{item.frequency}</td>
                <td className="border border-slate-300 p-2">{item.duration_days} days</td>
                <td className="border border-slate-300 p-2">{item.quantity || "—"}</td>
                <td className="border border-slate-300 p-2">
                  {item.instructions || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {generalInstructions && (
        <div className="rounded-lg border border-slate-300 p-3 text-xs">
          <p className="font-bold text-slate-800">
            Counseling &amp; Follow-Up Instructions
          </p>
          <p className="mt-1 text-slate-700">{generalInstructions}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-300 pt-3 text-[11px] text-slate-600">
        <span>
          Clinician-authored digital order. Direct dosage or substitution questions to an
          authorized healthcare professional.
        </span>
        {onPrint && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            leftIcon={<Printer className="h-3.5 w-3.5" />}
            onClick={onPrint}
            className="print:hidden"
          >
            Print / A4 View
          </Button>
        )}
      </div>
    </div>
  );
}
