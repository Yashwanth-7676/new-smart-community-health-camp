"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Building2, Save, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { Badge } from "@/components/data-display/Badge";
import { ProgressBar } from "@/components/data-display/ProgressIndicators";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchOrganizerProfile,
  updateOrganizerProfile,
} from "@/services/organizer.service";
import type { OrganizerProfile } from "@/types/organizer";

interface OrgFormState {
  full_name: string;
  phone: string;
  organization_name: string;
  organization_type: string;
  organization_description: string;
  registration_reference: string;
  address_line: string;
  city: string;
  contact_email: string;
}

function toForm(p: OrganizerProfile): OrgFormState {
  return {
    full_name: p.full_name,
    phone: p.phone ?? "",
    organization_name: p.organization_name,
    organization_type: p.organization_type ?? "",
    organization_description: p.organization_description ?? "",
    registration_reference: p.registration_reference ?? "",
    address_line: p.address_line ?? "",
    city: p.city ?? "",
    contact_email: p.contact_email ?? "",
  };
}

export default function OrganizerProfilePage() {
  const { refreshUser } = useAuth();
  const { pushToast } = useToast();
  const [profile, setProfile] = useState<OrganizerProfile | null>(null);
  const [form, setForm] = useState<OrgFormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchOrganizerProfile();
      setProfile(data);
      setForm(toForm(data));
    } catch (err) {
      pushToast({
        title: "Failed to load organization profile",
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
      const updated = await updateOrganizerProfile({
        full_name: form.full_name.trim(),
        phone: form.phone.trim() || undefined,
        organization_name: form.organization_name.trim(),
        organization_type: form.organization_type.trim() || undefined,
        organization_description: form.organization_description.trim() || undefined,
        registration_reference: form.registration_reference.trim() || undefined,
        address_line: form.address_line.trim() || undefined,
        city: form.city.trim() || undefined,
        contact_email: form.contact_email.trim() || undefined,
      });
      setProfile(updated);
      setForm(toForm(updated));
      await refreshUser();
      pushToast({ title: "Organization profile updated", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Failed to save organization profile",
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
        <h1 className="text-page-title">Organization Profile</h1>
        <p className="text-sm text-ink-secondary">
          Keep your healthcare outreach organization details, address, and field contact
          desk accurate.
        </p>
      </div>

      <GlassCard className="p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-neon-cyan/35 bg-neon-cyan/10 text-neon-cyan">
              <Building2 className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-ink-primary">
                  {profile.organization_name}
                </h2>
                <Badge tone="emerald" label={profile.approval_status} />
              </div>
              <p className="mt-1 text-sm text-ink-secondary">
                {profile.full_name} · {profile.email}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-clinical-emerald" />
                Organization approval status is governed strictly by system
                administrators.
              </p>
            </div>
          </div>

          <div className="w-full max-w-xs">
            <ProgressBar
              label="Profile Completion"
              value={profile.profile_completion_percent}
              tone="cyan"
            />
          </div>
        </div>
      </GlassCard>

      <GlassCard className="p-6">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Input
              label="Organizer Contact Name"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            />
            <Input
              label="Organization Name"
              required
              value={form.organization_name}
              onChange={(e) => setForm({ ...form, organization_name: e.target.value })}
            />
            <Input
              label="Organization Type"
              placeholder="NGO, Community Trust, Civic Clinic..."
              value={form.organization_type}
              onChange={(e) => setForm({ ...form, organization_type: e.target.value })}
            />
            <Input
              label="Registration Reference"
              value={form.registration_reference}
              onChange={(e) =>
                setForm({ ...form, registration_reference: e.target.value })
              }
            />
            <Input
              label="Contact Phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <Input
              label="Public Organization Email"
              type="email"
              placeholder="outreach@organization.org"
              value={form.contact_email}
              onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
            />
            <Input
              label="Office Address"
              value={form.address_line}
              onChange={(e) => setForm({ ...form, address_line: e.target.value })}
            />
            <Input
              label="City"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </div>

          <Textarea
            label="Organization Mission & Description"
            rows={3}
            value={form.organization_description}
            onChange={(e) =>
              setForm({ ...form, organization_description: e.target.value })
            }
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
