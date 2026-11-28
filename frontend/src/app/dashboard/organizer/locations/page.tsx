"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Compass, MapPin, Plus } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  createOrganizerLocation,
  fetchOrganizerLocations,
} from "@/services/organizer.service";
import type { OrganizerLocationItem } from "@/types/organizer";

export default function OrganizerLocationsPage() {
  const { pushToast } = useToast();
  const [locations, setLocations] = useState<OrganizerLocationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [addressLine, setAddressLine] = useState("");
  const [city, setCity] = useState("");
  const [stateVal, setStateVal] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [country, setCountry] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [venueCapacity, setVenueCapacity] = useState("");
  const [maxStations, setMaxStations] = useState("6");
  const [accessibilityInfo, setAccessibilityInfo] = useState("");

  const loadLocations = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchOrganizerLocations();
      setLocations(list);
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

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await createOrganizerLocation({
        name: name.trim(),
        address_line: addressLine.trim(),
        city: city.trim(),
        state: stateVal.trim() || undefined,
        postal_code: postalCode.trim() || undefined,
        country: country.trim() || undefined,
        latitude: latitude ? Number(latitude) : null,
        longitude: longitude ? Number(longitude) : null,
        venue_capacity: venueCapacity ? Number(venueCapacity) : null,
        accessibility_info: accessibilityInfo.trim() || undefined,
        max_stations: Math.max(1, Number(maxStations) || 4),
      });
      setLocations((prev) => [created, ...prev]);
      setName("");
      setAddressLine("");
      setCity("");
      setStateVal("");
      setPostalCode("");
      setCountry("");
      setLatitude("");
      setLongitude("");
      setVenueCapacity("");
      setAccessibilityInfo("");
      pushToast({ title: "Venue registered cleanly", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Could not register venue",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Camp Locations &amp; Venues</h1>
        <p className="text-sm text-ink-secondary">
          Select authorized community venues or register new accessible locations with
          verified station capacity.
        </p>
      </div>

      <GlassCard className="p-6">
        <form onSubmit={handleCreate} className="space-y-4">
          <h2 className="font-display text-base font-bold text-ink-primary">
            Register New Camp Venue
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            <Input
              label="Venue Name"
              required
              placeholder="e.g. North Civic Community Hall"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              label="Street Address"
              required
              placeholder="100 Care Way"
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
            />
            <Input
              label="City"
              required
              placeholder="Austin"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
            <Input
              label="State / Region"
              value={stateVal}
              onChange={(e) => setStateVal(e.target.value)}
            />
            <Input
              label="Postal Code"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
            />
            <Input
              label="Country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
            />
            <Input
              label="Venue Capacity (Optional)"
              type="number"
              min={1}
              value={venueCapacity}
              onChange={(e) => setVenueCapacity(e.target.value)}
            />
            <Input
              label="Consultation Stations"
              type="number"
              min={1}
              max={50}
              required
              value={maxStations}
              onChange={(e) => setMaxStations(e.target.value)}
            />
            <Input
              label="Accessibility Info"
              placeholder="Wheelchair ramp, elevator"
              value={accessibilityInfo}
              onChange={(e) => setAccessibilityInfo(e.target.value)}
            />
            <Input
              label="Latitude (Optional)"
              type="number"
              step="any"
              placeholder="30.2672"
              value={latitude}
              onChange={(e) => setLatitude(e.target.value)}
            />
            <Input
              label="Longitude (Optional)"
              type="number"
              step="any"
              placeholder="-97.7431"
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
            />
          </div>

          <div className="flex justify-end border-t border-white/10 pt-3">
            <Button
              type="submit"
              variant="primary"
              loading={saving}
              leftIcon={<Plus className="h-4 w-4" />}
            >
              Add Venue
            </Button>
          </div>
        </form>
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : locations.length === 0 ? (
        <EmptyState
          icon={<MapPin className="h-5 w-5" />}
          title="No Venues Available"
          description="Register a community hall or clinic site above to host health camps."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {locations.map((loc) => (
            <GlassCard key={loc.id} className="space-y-2 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-ink-primary">
                  {loc.name}
                </h3>
                <div className="flex items-center gap-1.5">
                  <Badge tone="cyan" label={`${loc.max_stations} Stations`} />
                  {loc.can_edit ? (
                    <Badge tone="emerald" label="Org Owned" />
                  ) : (
                    <Badge tone="neutral" label="Shared" />
                  )}
                </div>
              </div>
              <p className="text-xs text-ink-secondary">
                {loc.address_line}, {loc.city}
                {loc.state ? `, ${loc.state}` : ""}
                {loc.country ? `, ${loc.country}` : ""}
              </p>
              {loc.accessibility_info ? (
                <p className="text-xs text-neon-cyan">
                  Accessibility: {loc.accessibility_info}
                </p>
              ) : null}
              {loc.latitude !== null && loc.longitude !== null ? (
                <p className="flex items-center gap-1.5 font-mono text-[11px] text-ink-muted">
                  <Compass className="h-3.5 w-3.5 text-electric-blue" />
                  Coordinates: {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
                </p>
              ) : null}
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
