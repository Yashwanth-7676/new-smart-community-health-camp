"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlusCircle } from "lucide-react";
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
import type { OrganizerLocationItem } from "@/types/organizer";

export default function OrganizerCreateCampPage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const [locations, setLocations] = useState<OrganizerLocationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [locationId, setLocationId] = useState("");
  const [specialtiesText, setSpecialtiesText] = useState(
    "General Checkup, Blood Pressure Screening"
  );
  const [startDatetime, setStartDatetime] = useState("");
  const [endDatetime, setEndDatetime] = useState("");
  const [regDeadline, setRegDeadline] = useState("");
  const [contactInfo, setContactInfo] = useState("");
  const [maxCapacity, setMaxCapacity] = useState("100");
  const [statusVal, setStatusVal] = useState<"UPCOMING" | "ONGOING">("UPCOMING");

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
    if (!locationId || !startDatetime || !endDatetime) {
      pushToast({
        title: "Select venue and camp schedule dates",
        tone: "warning",
      });
      return;
    }
    setSaving(true);
    try {
      await createOrganizerCamp({
        title: title.trim(),
        description: description.trim(),
        location_id: locationId,
        specialties: specialtiesText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        start_datetime: new Date(startDatetime).toISOString(),
        end_datetime: new Date(endDatetime).toISOString(),
        registration_deadline: regDeadline ? new Date(regDeadline).toISOString() : null,
        contact_info: contactInfo.trim() || undefined,
        max_capacity: Math.max(1, Number(maxCapacity) || 100),
        status: statusVal,
      });
      pushToast({ title: "Health camp created successfully", tone: "success" });
      router.push("/dashboard/organizer/camps");
    } catch (err) {
      pushToast({
        title: "Could not create health camp",
        description: extractApiErrorMessage(err),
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-page-title">Launch Community Health Camp</h1>
          <p className="text-sm text-ink-secondary">
            Configure venue, capacity, medical service lines, registration window, and
            field contact information.
          </p>
        </div>
        <Link href="/dashboard/organizer/locations">
          <Button size="sm" variant="outline">
            Add New Venue First
          </Button>
        </Link>
      </div>

      <GlassCard className="p-6">
        <form onSubmit={handleSubmit} className="space-y-5">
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
              placeholder="Select authorized venue..."
              options={locations.map((l) => ({
                value: l.id,
                label: `${l.name} — ${l.city}`,
              }))}
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
            />
            <Input
              label="Camp Start Date & Time"
              type="datetime-local"
              required
              value={startDatetime}
              onChange={(e) => setStartDatetime(e.target.value)}
            />
            <Input
              label="Camp End Date & Time"
              type="datetime-local"
              required
              value={endDatetime}
              onChange={(e) => setEndDatetime(e.target.value)}
            />
            <Input
              label="Registration Deadline (Optional)"
              type="datetime-local"
              value={regDeadline}
              onChange={(e) => setRegDeadline(e.target.value)}
            />
            <Input
              label="Max Patient Capacity"
              type="number"
              min={1}
              max={5000}
              required
              value={maxCapacity}
              onChange={(e) => setMaxCapacity(e.target.value)}
            />
            <Input
              label="Available Medical Services (Comma-separated)"
              placeholder="General Checkup, Pediatrics, Vision Care"
              value={specialtiesText}
              onChange={(e) => setSpecialtiesText(e.target.value)}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Initial Status"
                options={[
                  { value: "UPCOMING", label: "Upcoming" },
                  { value: "ONGOING", label: "Ongoing" },
                ]}
                value={statusVal}
                onChange={(e) => setStatusVal(e.target.value as "UPCOMING" | "ONGOING")}
              />
              <Input
                label="Camp Contact Desk"
                placeholder="+1 555 019 2040"
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
              />
            </div>
          </div>

          <Textarea
            label="Camp Description & Community Guidance"
            required
            rows={4}
            placeholder="Describe available screenings, eligibility notes, and arrival instructions..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <div className="flex justify-end gap-3 border-t border-white/10 pt-4">
            <Link href="/dashboard/organizer/camps">
              <Button type="button" variant="ghost">
                Cancel
              </Button>
            </Link>
            <Button
              type="submit"
              variant="primary"
              loading={saving}
              leftIcon={<PlusCircle className="h-4 w-4" />}
            >
              Publish Health Camp
            </Button>
          </div>
        </form>
      </GlassCard>
    </div>
  );
}
