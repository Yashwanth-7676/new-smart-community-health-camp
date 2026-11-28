"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Save, ShieldCheck, UserRound } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { Badge } from "@/components/data-display/Badge";
import { ProgressBar } from "@/components/data-display/ProgressIndicators";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchPatientProfile, updatePatientProfile } from "@/services/patient.service";
import type { PatientProfile } from "@/types/patient";

interface ProfileFormState {
  full_name: string;
  phone: string;
  date_of_birth: string;
  gender: string;
  blood_group: string;
  city: string;
  address_line: string;
  emergency_contact: string;
}

const GENDER_OPTIONS = [
  { value: "", label: "Select gender" },
  { value: "Female", label: "Female" },
  { value: "Male", label: "Male" },
  { value: "Non-binary", label: "Non-binary" },
  { value: "Prefer not to say", label: "Prefer not to say" },
];

const BLOOD_GROUP_OPTIONS = [
  { value: "", label: "Select blood group" },
  { value: "A+", label: "A+" },
  { value: "A-", label: "A-" },
  { value: "B+", label: "B+" },
  { value: "B-", label: "B-" },
  { value: "AB+", label: "AB+" },
  { value: "AB-", label: "AB-" },
  { value: "O+", label: "O+" },
  { value: "O-", label: "O-" },
];

function toFormState(profile: PatientProfile): ProfileFormState {
  return {
    full_name: profile.full_name ?? "",
    phone: profile.phone ?? "",
    date_of_birth: profile.date_of_birth ?? "",
    gender: profile.gender ?? "",
    blood_group: profile.blood_group ?? "",
    city: profile.city ?? "",
    address_line: profile.address_line ?? "",
    emergency_contact: profile.emergency_contact ?? "",
  };
}

export default function PatientProfilePage() {
  const { refreshUser } = useAuth();
  const { pushToast } = useToast();
  const [profile, setProfile] = useState<PatientProfile | null>(null);
  const [form, setForm] = useState<ProfileFormState | null>(null);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchPatientProfile();
      setProfile(data);
      setForm(toFormState(data));
    } catch (err) {
      pushToast({
        title: "Failed to load profile",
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

  const handleReset = () => {
    if (!profile) return;
    setForm(toFormState(profile));
    setNameError(undefined);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;

    const trimmedName = form.full_name.trim();
    if (trimmedName.length < 2) {
      setNameError("Full name must be at least 2 characters.");
      return;
    }
    setNameError(undefined);

    setSaving(true);
    try {
      const updated = await updatePatientProfile({
        full_name: trimmedName,
        phone: form.phone.trim() || undefined,
        date_of_birth: form.date_of_birth || null,
        gender: form.gender || undefined,
        blood_group: form.blood_group || undefined,
        city: form.city.trim() || undefined,
        address_line: form.address_line.trim() || undefined,
        emergency_contact: form.emergency_contact.trim() || undefined,
      });
      setProfile(updated);
      setForm(toFormState(updated));
      await refreshUser();
      pushToast({ title: "Patient profile saved", tone: "success" });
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
        <h1 className="text-page-title">My Health Profile</h1>
        <p className="text-sm text-ink-secondary">
          Keep your personal details and emergency contact current so camp clinicians can
          coordinate care safely.
        </p>
      </div>

      <GlassCard className="p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-neon-cyan/35 bg-neon-cyan/10 text-neon-cyan">
              <UserRound className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-ink-primary">
                  {profile.full_name}
                </h2>
                <Badge tone="cyan" label={profile.patient_code} />
                <Badge
                  tone={profile.is_email_verified ? "emerald" : "amber"}
                  label={
                    profile.is_email_verified ? "Email Verified" : "Verification Pending"
                  }
                />
              </div>
              <p className="mt-1 text-sm text-ink-secondary">{profile.email}</p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-ink-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-clinical-emerald" />
                Emergency contact values are encrypted at rest with AES-256-GCM.
              </p>
            </div>
          </div>

          <div className="w-full max-w-xs">
            <ProgressBar
              label="Profile Completion"
              value={profile.profile_completion_percent}
              tone={
                profile.profile_completion_percent >= 80
                  ? "emerald"
                  : profile.profile_completion_percent >= 50
                    ? "cyan"
                    : "amber"
              }
            />
          </div>
        </div>
      </GlassCard>

      <GlassCard className="p-6">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Input
              label="Full Name"
              required
              error={nameError}
              value={form.full_name}
              onChange={(e) => {
                setForm({ ...form, full_name: e.target.value });
                if (nameError) setNameError(undefined);
              }}
            />
            <Input
              label="Email Address"
              value={profile.email}
              disabled
              hint="Primary account email is managed via account security."
            />
            <Input
              label="Phone Number"
              placeholder="+1 555 019 4820"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <Input
              label="Date of Birth"
              type="date"
              value={form.date_of_birth}
              onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
            />
            <Select
              label="Gender"
              options={GENDER_OPTIONS}
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}
            />
            <Select
              label="Blood Group"
              options={BLOOD_GROUP_OPTIONS}
              value={form.blood_group}
              onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
            />
            <Input
              label="City"
              placeholder="Austin"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
            <Input
              label="Emergency Contact (Name & Phone)"
              placeholder="e.g. Priya Rao · +1 555 010 7788"
              value={form.emergency_contact}
              onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })}
            />
          </div>

          <Input
            label="Residential Address"
            placeholder="Street address, apartment, or neighborhood"
            value={form.address_line}
            onChange={(e) => setForm({ ...form, address_line: e.target.value })}
          />

          <div className="flex flex-wrap justify-end gap-3 border-t border-white/10 pt-4">
            <Button type="button" variant="ghost" onClick={handleReset}>
              Cancel Changes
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
