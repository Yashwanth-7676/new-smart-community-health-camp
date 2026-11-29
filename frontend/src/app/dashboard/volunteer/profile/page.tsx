"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { HeartHandshake, Save, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { Badge } from "@/components/data-display/Badge";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchVolunteerProfile,
  updateVolunteerProfile,
} from "@/services/volunteer.service";
import type { VolunteerProfile } from "@/types/volunteer";

interface VolFormState {
  full_name: string;
  phone: string;
  emergency_contact: string;
  experience_summary: string;
  availability: string;
  skillsText: string;
  languagesText: string;
  interestsText: string;
}

function toForm(p: VolunteerProfile): VolFormState {
  return {
    full_name: p.full_name,
    phone: p.phone ?? "",
    emergency_contact: p.emergency_contact ?? "",
    experience_summary: p.experience_summary,
    availability: p.availability,
    skillsText: p.skills.join(", "),
    languagesText: p.languages_spoken.join(", "),
    interestsText: p.interests.join(", "),
  };
}

function splitCsv(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function VolunteerProfilePage() {
  const { refreshUser } = useAuth();
  const { pushToast } = useToast();
  const [profile, setProfile] = useState<VolunteerProfile | null>(null);
  const [form, setForm] = useState<VolFormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchVolunteerProfile();
      setProfile(data);
      setForm(toForm(data));
    } catch (err) {
      pushToast({
        title: "Failed to load volunteer profile",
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
    setSaving(true);
    try {
      const updated = await updateVolunteerProfile({
        full_name: form.full_name.trim(),
        phone: form.phone.trim() || undefined,
        emergency_contact: form.emergency_contact.trim() || undefined,
        experience_summary: form.experience_summary.trim(),
        availability: form.availability.trim(),
        skills: splitCsv(form.skillsText),
        languages_spoken: splitCsv(form.languagesText),
        interests: splitCsv(form.interestsText),
      });
      setProfile(updated);
      setForm(toForm(updated));
      await refreshUser();
      pushToast({ title: "Volunteer profile saved", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Could not save profile",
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
        <h1 className="text-page-title">Volunteer Profile &amp; Skills</h1>
        <p className="text-sm text-ink-secondary">
          Keep your field availability, skills, spoken languages, and encrypted emergency
          contact updated.
        </p>
      </div>

      <GlassCard className="p-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-accent-coral/40 bg-accent-coral/15 text-rose-200">
            <HeartHandshake className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-ink-primary">
                {profile.full_name}
              </h2>
              <Badge tone="mint" label="ACTIVE VOLUNTEER" />
              <Badge tone="coral" label={`${profile.assigned_camps_count} Camp(s)`} />
            </div>
            <p className="mt-1 text-sm text-ink-secondary">{profile.email}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-clinical-emerald" />
              Emergency contact &amp; phone are encrypted with AES-256-GCM at rest.
            </p>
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
              label="Availability"
              required
              placeholder="Weekends, Weekday Mornings..."
              value={form.availability}
              onChange={(e) => setForm({ ...form, availability: e.target.value })}
            />
            <Input
              label="Phone Number"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <Input
              label="Emergency Contact (Name & Phone)"
              value={form.emergency_contact}
              onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })}
            />
            <Input
              label="Skills (Comma-separated)"
              placeholder="First Aid, Queue Management, Registration Desk"
              value={form.skillsText}
              onChange={(e) => setForm({ ...form, skillsText: e.target.value })}
            />
            <Input
              label="Languages Spoken (Comma-separated)"
              placeholder="English, Spanish, Hindi"
              value={form.languagesText}
              onChange={(e) => setForm({ ...form, languagesText: e.target.value })}
            />
          </div>

          <Input
            label="Volunteer Interests (Comma-separated)"
            placeholder="Preventive Screening, Senior Outreach, Pediatric Drives"
            value={form.interestsText}
            onChange={(e) => setForm({ ...form, interestsText: e.target.value })}
          />

          <Textarea
            label="Field Experience Summary"
            required
            rows={3}
            value={form.experience_summary}
            onChange={(e) => setForm({ ...form, experience_summary: e.target.value })}
          />

          <div className="flex justify-end gap-3 border-t border-white/10 pt-4">
            <Button
              type="button"
              variant="ghost"
              size="md"
              className="min-h-[44px]"
              onClick={() => setForm(toForm(profile))}
            >
              Reset
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              className="min-h-[44px]"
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
