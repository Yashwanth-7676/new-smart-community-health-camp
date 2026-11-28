"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Activity, HeartPulse, Plus, Thermometer } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { EmptyState } from "@/components/feedback/States";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import type { VitalSignMeasurementItem, VitalSignsCreateInput } from "@/types/clinical";

interface VitalsRecorderPanelProps {
  vitals: VitalSignMeasurementItem[];
  canRecord?: boolean;
  saving?: boolean;
  onRecord?: (input: VitalSignsCreateInput) => Promise<void>;
  title?: string;
}

export function VitalsRecorderPanel({
  vitals,
  canRecord = false,
  saving = false,
  onRecord,
  title = "Vital Signs & Longitudinal Measurements",
}: VitalsRecorderPanelProps) {
  const [systolic, setSystolic] = useState("");
  const [diastolic, setDiastolic] = useState("");
  const [heartRate, setHeartRate] = useState("");
  const [tempC, setTempC] = useState("");
  const [respRate, setRespRate] = useState("");
  const [spo2, setSpo2] = useState("");
  const [heightCm, setHeightCm] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const liveBmi = useMemo(() => {
    const h = Number(heightCm);
    const w = Number(weightKg);
    if (!Number.isFinite(h) || !Number.isFinite(w) || h <= 0 || w <= 0) return null;
    const m = h / 100;
    return (w / (m * m)).toFixed(1);
  }, [heightCm, weightKg]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!onRecord) return;

    const toInt = (val: string): number | null => {
      const t = val.trim();
      return t ? Number.parseInt(t, 10) : null;
    };
    const toFloat = (val: string): number | null => {
      const t = val.trim();
      return t ? Number.parseFloat(t) : null;
    };

    const sys = toInt(systolic);
    const dia = toInt(diastolic);
    const hr = toInt(heartRate);
    const temp = toFloat(tempC);
    const rr = toInt(respRate);
    const ox = toInt(spo2);
    const h = toFloat(heightCm);
    const w = toFloat(weightKg);

    if (sys !== null && dia !== null && sys <= dia) {
      setFormError("Systolic BP must be higher than diastolic BP.");
      return;
    }
    if (
      sys === null &&
      dia === null &&
      hr === null &&
      temp === null &&
      rr === null &&
      ox === null &&
      h === null &&
      w === null
    ) {
      setFormError("Enter at least one measured vital sign before recording.");
      return;
    }

    await onRecord({
      systolic_bp: sys,
      diastolic_bp: dia,
      heart_rate_bpm: hr,
      temperature_c: temp,
      respiratory_rate: rr,
      spo2_percent: ox,
      height_cm: h,
      weight_kg: w,
      notes: notes.trim() || null,
    });

    setSystolic("");
    setDiastolic("");
    setHeartRate("");
    setTempC("");
    setRespRate("");
    setSpo2("");
    setHeightCm("");
    setWeightKg("");
    setNotes("");
  };

  const maxSys = useMemo(() => {
    const nums = vitals
      .map((v) => v.systolic_bp)
      .filter((x): x is number => x !== null && x > 0);
    return nums.length > 0 ? Math.max(...nums, 140) : 160;
  }, [vitals]);

  return (
    <GlassCard className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HeartPulse className="h-5 w-5 text-cyan-300" />
          <h3 className="font-display text-base font-semibold text-ink-primary">
            {title}
          </h3>
        </div>
        <Badge label={`${vitals.length} recorded`} tone="cyan" />
      </div>

      {canRecord && onRecord && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-xl border border-cyan-500/20 bg-navy-900/60 p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Systolic BP (mmHg)"
              type="number"
              min={50}
              max={280}
              placeholder="e.g. 122"
              value={systolic}
              onChange={(e) => setSystolic(e.target.value)}
            />
            <Input
              label="Diastolic BP (mmHg)"
              type="number"
              min={30}
              max={180}
              placeholder="e.g. 78"
              value={diastolic}
              onChange={(e) => setDiastolic(e.target.value)}
            />
            <Input
              label="Heart Rate (bpm)"
              type="number"
              min={25}
              max={240}
              placeholder="e.g. 74"
              value={heartRate}
              onChange={(e) => setHeartRate(e.target.value)}
            />
            <Input
              label="Temperature (°C)"
              type="number"
              step="0.1"
              min={30}
              max={45}
              placeholder="e.g. 36.8"
              value={tempC}
              onChange={(e) => setTempC(e.target.value)}
            />
            <Input
              label="Respiratory Rate"
              type="number"
              min={5}
              max={80}
              placeholder="breaths/min"
              value={respRate}
              onChange={(e) => setRespRate(e.target.value)}
            />
            <Input
              label="SpO2 (%)"
              type="number"
              min={40}
              max={100}
              placeholder="e.g. 98"
              value={spo2}
              onChange={(e) => setSpo2(e.target.value)}
            />
            <Input
              label="Height (cm)"
              type="number"
              step="0.1"
              min={30}
              max={260}
              placeholder="e.g. 172"
              value={heightCm}
              onChange={(e) => setHeightCm(e.target.value)}
            />
            <Input
              label="Weight (kg)"
              type="number"
              step="0.1"
              min={1}
              max={400}
              placeholder="e.g. 68"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-[240px] flex-1">
              <Input
                label="Vitals Context Note (Optional)"
                placeholder="Sitting position, fasting, post-exertion..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-3">
              <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
                <span className="text-ink-muted">Computed BMI: </span>
                <span className="font-mono font-semibold text-emerald-300">
                  {liveBmi ?? "—"}
                </span>
              </div>
              <Button
                type="submit"
                size="sm"
                loading={saving}
                leftIcon={<Plus className="h-4 w-4" />}
              >
                Record Vitals
              </Button>
            </div>
          </div>

          {formError && (
            <p className="text-xs font-medium text-rose-400" role="alert">
              {formError}
            </p>
          )}
        </form>
      )}

      {vitals.length === 0 ? (
        <EmptyState
          icon={<Thermometer className="h-5 w-5" />}
          title="No Vital Signs Recorded Yet"
          description="Measured vital signs will appear here once logged during a clinical encounter."
        />
      ) : (
        <div className="space-y-2.5">
          {vitals.map((v) => {
            const bpPct =
              v.systolic_bp !== null
                ? Math.min(100, Math.round((v.systolic_bp / maxSys) * 100))
                : 0;
            return (
              <div
                key={v.id}
                className="rounded-xl border border-white/10 bg-navy-900/50 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-medium text-ink-primary">
                    <Activity className="h-3.5 w-3.5 text-cyan-300" />
                    <span>{new Date(v.recorded_at).toLocaleString()}</span>
                    {v.camp_title && <Badge label={v.camp_title} tone="blue" />}
                  </div>
                  <span className="text-ink-muted">
                    Recorded by {v.recorded_by_name ?? "Attending Clinician"}
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-6">
                  <div>
                    <p className="text-ink-muted">Blood Pressure</p>
                    <p className="font-mono font-semibold text-ink-primary">
                      {v.systolic_bp !== null && v.diastolic_bp !== null
                        ? `${v.systolic_bp}/${v.diastolic_bp} mmHg`
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-muted">Heart Rate</p>
                    <p className="font-mono font-semibold text-ink-primary">
                      {v.heart_rate_bpm !== null ? `${v.heart_rate_bpm} bpm` : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-muted">Temperature</p>
                    <p className="font-mono font-semibold text-ink-primary">
                      {v.temperature_c !== null ? `${v.temperature_c} °C` : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-muted">Resp. Rate</p>
                    <p className="font-mono font-semibold text-ink-primary">
                      {v.respiratory_rate !== null ? `${v.respiratory_rate} /min` : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-muted">SpO2</p>
                    <p className="font-mono font-semibold text-ink-primary">
                      {v.spo2_percent !== null ? `${v.spo2_percent}%` : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-muted">BMI</p>
                    <p className="font-mono font-semibold text-emerald-300">
                      {v.bmi !== null ? `${v.bmi}` : "—"}
                    </p>
                  </div>
                </div>

                {v.systolic_bp !== null && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400"
                      style={{ width: `${bpPct}%` }}
                    />
                  </div>
                )}
                {v.notes && <p className="mt-2 text-xs text-ink-secondary">{v.notes}</p>}
              </div>
            );
          })}
        </div>
      )}
    </GlassCard>
  );
}
