"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Save, ShieldCheck, Stethoscope } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { Badge } from "@/components/data-display/Badge";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchDoctorProfile, updateDoctorProfile } from "@/services/doctor.service";
import type { AvailabilityState, DoctorProfile } from "@/types/doctor";

interface ProfileFormState {
  full_name: string;
  phone: string;
  qualifications: string;
  specialization: string;
  years_experience: string;
  bio: string;
  availability_status: AvailabilityState;
}

const AVAILABILITY_OPTIONS = [
  { value: "AVAILABLE", label: "Available for Consultations" },
  { value: "IN_CONSULTATION", label: "In Consultation" },
  { value: "ON_LEAVE", label: "On Leave / Away" },
];

function toForm(p: DoctorProfile): ProfileFormState {
  return {
    full_name: p.full_name,
    phone: p.phone ?? "",
    qualifications: p.qualifications,
    specialization: p.specialization,
    years_experience: p.years_experience !== null ? String(p.years_experience) : "",
    bio: p.bio ?? "",
    availability_status: (p.availability_status as AvailabilityState) || "AVAILABLE",
  };
}

export default function DoctorProfilePage() {
  const { refreshUser } = useAuth();
  const { pushToast } = useToast();
  const [profile, setProfile] = useState<DoctorProfile | null>(null);
  const [form, setForm] = useState<ProfileFormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchDoctorProfile();
      setProfile(data);
      setForm(toForm(data));
    } catch (err) {
      pushToast({
        title: "Failed to load doctor profile",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (form.full_name.trim().length < 2) {
      pushToast({ title: "Full name is required", tone: "warning" });
      return;
    }
    setSaving(true);
    try {
      const updated = await updateDoctorProfile({
        full_name: form.full_name.trim(),
        phone: form.phone.trim() || undefined,
        qualifications: form.qualifications.trim(),
        specialization: form.specialization.trim(),
        years_experience: form.years_experience
          ? Math.max(0, Number(form.years_experience))
          : null,
        bio: form.bio.trim() || undefined,
        availability_status: form.availability_status,
      });
      setProfile(updated);
      setForm(toForm(updated));
      await refreshUser();
      pushToast({ title: "Doctor profile updated", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Failed to save profile",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !profile || !form) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Doctor Professional Profile</h1>
        <p className="text-sm text-ink-secondary">
          Manage your clinical specialty, qualifications, bio, and current practice
          availability status.
        </p>
      </div>

      <GlassCard className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-neon-cyan/35 bg-neon-cyan/10 text-neon-cyan">
              <Stethoscope className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-ink-primary">
                  {profile.full_name}
                </h2>
                <Badge tone="emerald" label={profile.verification_status} />
                <Badge tone="cyan" label={profile.license_number} />
              </div>
              <p className="mt-1 text-sm text-ink-secondary">{profile.email}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-clinical-emerald" />
                Credential verification and license approval are governed exclusively by
                administrators · {profile.assigned_camps_count} assigned camp(s)
              </p>
            </div>
          </div>
        </div>
      </GlassCard>

      <GlassCard className="p-6">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Input
              label="Full Name"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            />
            <Input
              label="Medical License Number"
              value={profile.license_number}
              disabled
              hint="Verified medical license cannot be modified self-service."
            />
            <Input
              label="Qualifications"
              required
              value={form.qualifications}
              onChange={(e) => setForm({ ...form, qualifications: e.target.value })}
            />
            <Input
              label="Medical Specialty"
              required
              value={form.specialization}
              onChange={(e) => setForm({ ...form, specialization: e.target.value })}
            />
            <Input
              label="Professional Phone"
              placeholder="+1 555 019 4820"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <Input
              label="Years of Experience"
              type="number"
              min={0}
              max={75}
              value={form.years_experience}
              onChange={(e) => setForm({ ...form, years_experience: e.target.value })}
            />
            <Select
              label="Current Availability Status"
              options={AVAILABILITY_OPTIONS}
              value={form.availability_status}
              onChange={(e) =>
                setForm({
                  ...form,
                  availability_status: e.target.value as AvailabilityState,
                })
              }
            />
          </div>

          <Textarea
            label="Clinical Bio / Practice Focus"
            rows={3}
            placeholder="Brief professional summary shown on community health camp rosters..."
            value={form.bio}
            onChange={(e) => setForm({ ...form, bio: e.target.value })}
          />

          <div className="flex justify-end gap-3 border-t border-white/10 pt-4">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setForm(toForm(profile))}
            >
              Reset
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={saving}
              leftIcon={<Save className="h-4 w-4" />}
            >
              Save Profile
            </Button>
          </div>
        </form>
      </GlassCard>
    </div>
  );
}
