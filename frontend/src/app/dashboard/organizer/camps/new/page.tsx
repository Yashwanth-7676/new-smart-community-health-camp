"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, MapPin, PlusCircle } from "lucide-react";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  createOrganizerCamp,
  fetchOrganizerLocations,
} from "@/services/organizer.service";
import type { OrganizerCampItem, OrganizerLocationItem } from "@/types/organizer";

export default function OrganizerCreateCampPage() {
  const { pushToast } = useToast();
  const [locations, setLocations] = useState<OrganizerLocationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdCamp, setCreatedCamp] = useState<OrganizerCampItem | null>(null);

  const [title, setTitle] = useState("");
  const [locationId, setLocationId] = useState("");
  const [startDatetime, setStartDatetime] = useState("");
  const [endDatetime, setEndDatetime] = useState("");
  const [maxCapacity, setMaxCapacity] = useState("100");
  const [description, setDescription] = useState("");
  const [specialtiesText, setSpecialtiesText] = useState("");

  const loadLocations = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchOrganizerLocations();
      setLocations(list);
      if (list.length > 0) setLocationId(list[0].id);
    } catch (err) {
      pushToast({
        title: "Failed to load camp venues",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadLocations();
  }, [loadLocations]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3) {
      setFormError("Camp Name must be at least 3 characters.");
      return;
    }
    if (!locationId) {
      setFormError("Please select or create a venue before creating a camp.");
      return;
    }
    if (!startDatetime || !endDatetime) {
      setFormError("Please provide both start and end date & time.");
      return;
    }

    const start = new Date(startDatetime);
    const end = new Date(endDatetime);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      setFormError("Please enter valid start and end dates.");
      return;
    }
    if (end <= start) {
      setFormError("End Date & Time must be after Start Date & Time.");
      return;
    }

    const capacityNum = Number(maxCapacity);
    if (!Number.isInteger(capacityNum) || capacityNum < 1 || capacityNum > 5000) {
      setFormError("Maximum Participants must be a whole number between 1 and 5000.");
      return;
    }

    setSaving(true);
    try {
      const created = await createOrganizerCamp({
        title: trimmedTitle,
        description: description.trim(),
        location_id: locationId,
        specialties: specialtiesText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        start_datetime: start.toISOString(),
        end_datetime: end.toISOString(),
        max_capacity: capacityNum,
        status: "UPCOMING",
      });
      setCreatedCamp(created);
      pushToast({ title: "Health camp created successfully", tone: "success" });
    } catch (err) {
      const message = extractApiErrorMessage(err);
      setFormError(message);
      pushToast({
        title: "Could not create health camp",
        description: message,
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size="lg" />
      </div>
    );
  }

  if (createdCamp) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <GlassCard className="space-y-5 p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-page-title">Health Camp Created</h1>
              <p className="mt-1 text-sm text-ink-secondary">
                <strong>{createdCamp.title}</strong> is ready. You can now assign doctors
                and volunteers, manage operational checklists, or configure registration
                windows from the camp management workspace.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 border-t border-border-soft pt-4">
            <Link href={`/dashboard/organizer/camps?campId=${createdCamp.id}`}>
              <Button variant="primary" rightIcon={<ArrowRight className="h-4 w-4" />}>
                Manage Camp
              </Button>
            </Link>
            <Link href="/dashboard/organizer/operations">
              <Button variant="outline">Open Operations &amp; Staff Assignment</Button>
            </Link>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setCreatedCamp(null);
                setTitle("");
                setDescription("");
                setSpecialtiesText("");
                setStartDatetime("");
                setEndDatetime("");
                setMaxCapacity("100");
                setFormError(null);
              }}
            >
              Create Another Camp
            </Button>
          </div>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-page-title">Create Health Camp</h1>
          <p className="text-sm text-ink-secondary">
            Enter the essential schedule, venue, and participant capacity. You can assign
            doctors, volunteers, and operational checklists after creation.
          </p>
        </div>
        <Link href="/dashboard/organizer/locations">
          <Button size="sm" variant="outline" leftIcon={<MapPin className="h-4 w-4" />}>
            Manage Venues
          </Button>
        </Link>
      </div>

      {locations.length === 0 ? (
        <Alert
          variant="warning"
          title="No Venues Available"
          description="Create at least one active venue before scheduling a health camp."
          action={
            <Link href="/dashboard/organizer/locations">
              <Button size="sm" variant="primary">
                Create Venue
              </Button>
            </Link>
          }
        />
      ) : null}

      <GlassCard className="p-6">
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          {formError ? <Alert variant="error" title={formError} /> : null}

          <div className="space-y-4">
            <h2 className="font-display text-base font-semibold text-forest-teal">
              Essential Camp Details
            </h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Input
                label="Camp Name"
                required
                placeholder="e.g. Eastside Preventive Screening Drive"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <Select
                label="Venue / Location"
                required
                placeholder={
                  locations.length > 0 ? "Select a venue..." : "No venues available"
                }
                disabled={locations.length === 0}
                options={locations.map((l) => ({
                  value: l.id,
                  label: `${l.name} — ${l.city}`,
                }))}
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
              />
              <Input
                label="Start Date & Time"
                type="datetime-local"
                required
                value={startDatetime}
                onChange={(e) => setStartDatetime(e.target.value)}
              />
              <Input
                label="End Date & Time"
                type="datetime-local"
                required
                value={endDatetime}
                onChange={(e) => setEndDatetime(e.target.value)}
              />
              <Input
                label="Maximum Participants"
                type="number"
                min={1}
                max={5000}
                required
                placeholder="100"
                value={maxCapacity}
                onChange={(e) => setMaxCapacity(e.target.value)}
                hint="Allowed range: 1 to 5,000 participants."
              />
            </div>
          </div>

          <div className="space-y-4 border-t border-border-soft pt-5">
            <h2 className="font-display text-base font-semibold text-forest-teal">
              Optional Details
            </h2>
            <Input
              label="Medical Specialties (Optional)"
              placeholder="e.g. General Checkup, Pediatrics, Vision Care (comma-separated)"
              value={specialtiesText}
              onChange={(e) => setSpecialtiesText(e.target.value)}
            />
            <Textarea
              label="Description (Optional)"
              rows={3}
              placeholder="Optional: describe screenings, eligibility notes, or arrival instructions..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-border-soft pt-4">
            <Link href="/dashboard/organizer/camps">
              <Button type="button" variant="ghost">
                Cancel
              </Button>
            </Link>
            <Button
              type="submit"
              variant="primary"
              loading={saving}
              disabled={locations.length === 0}
              leftIcon={<PlusCircle className="h-4 w-4" />}
            >
              Create Health Camp
            </Button>
          </div>
        </form>
      </GlassCard>
    </div>
  );
}
