"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Calendar, MapPin, Tent, Users } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchDoctorCampDetail, fetchDoctorCamps } from "@/services/doctor.service";
import type { DoctorCampDetail, DoctorCampSummary } from "@/types/doctor";

export default function DoctorCampsPage() {
  const { pushToast } = useToast();
  const [camps, setCamps] = useState<DoctorCampSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [detail, setDetail] = useState<DoctorCampDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadCamps = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchDoctorCamps();
      setCamps(list);
      if (list.length > 0) {
        setSelectedId((prev) => prev || list[0].id);
      }
    } catch (err) {
      pushToast({
        title: "Failed to load assigned camps",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadCamps();
  }, [loadCamps]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    fetchDoctorCampDetail(selectedId)
      .then(setDetail)
      .catch((err) => {
        pushToast({
          title: "Could not load camp roster",
          description: extractApiErrorMessage(err),
          tone: "error",
        });
      })
      .finally(() => setLoadingDetail(false));
  }, [selectedId, pushToast]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">My Assigned Health Camps</h1>
        <p className="text-sm text-ink-secondary">
          Review community camp assignments, registered patients, supporting volunteers,
          and your consultation schedule at each venue.
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : camps.length === 0 ? (
        <EmptyState
          icon={<Tent className="h-5 w-5" />}
          title="No Health Camps Assigned"
          description="Once an administrator or organizer assigns you to a community health camp, it will appear here."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            {camps.map((camp) => {
              const selected = camp.id === selectedId;
              return (
                <GlassCard
                  key={camp.id}
                  className={`cursor-pointer p-5 transition ${
                    selected
                      ? "border-neon-cyan/50 bg-neon-cyan/10"
                      : "hover:border-white/25"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(camp.id)}
                    className="w-full text-left"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-base font-bold text-ink-primary">
                        {camp.title}
                      </h2>
                      <Badge
                        tone={camp.status === "ONGOING" ? "emerald" : "cyan"}
                        label={camp.status}
                      />
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-secondary">
                      <MapPin className="h-3.5 w-3.5 text-neon-cyan" />
                      {camp.location_name}, {camp.city} · Station: {camp.station_label}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                      <Calendar className="h-3.5 w-3.5" />
                      {new Date(camp.start_datetime).toLocaleDateString()} –{" "}
                      {new Date(camp.end_datetime).toLocaleDateString()}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs">
                      <Badge
                        tone="blue"
                        label={`${camp.registered_count}/${camp.max_capacity} Registered`}
                      />
                      <Badge
                        tone="neutral"
                        label={`${camp.assigned_appointments_count} Your Appts`}
                      />
                    </div>
                  </button>
                </GlassCard>
              );
            })}
          </div>

          <div className="space-y-5 lg:col-span-7">
            {loadingDetail ? (
              <GlassCard className="flex justify-center p-12">
                <Spinner size="lg" />
              </GlassCard>
            ) : detail ? (
              <>
                <GlassCard className="space-y-3 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-ink-primary">
                      {detail.camp.title}
                    </h2>
                    <Badge tone="cyan" label={`Station: ${detail.camp.station_label}`} />
                  </div>
                  <p className="text-sm text-ink-secondary">{detail.camp.description}</p>
                  <p className="text-xs text-ink-muted">
                    {detail.camp.address_line}, {detail.camp.city}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {detail.camp.specialties.map((spec) => (
                      <Badge key={spec} tone="blue" label={spec} />
                    ))}
                  </div>
                </GlassCard>

                <GlassCard className="space-y-3 p-5">
                  <h3 className="flex items-center gap-2 font-display text-sm font-bold text-ink-primary">
                    <Users className="h-4 w-4 text-neon-cyan" />
                    Registered Camp Patients ({detail.registrations.length})
                  </h3>
                  {detail.registrations.length === 0 ? (
                    <p className="text-xs text-ink-muted">
                      No patient registrations yet for this camp.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {detail.registrations.map((reg) => (
                        <div
                          key={reg.registration_id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-ink-primary">
                              {reg.patient_name}
                            </p>
                            <p className="text-ink-muted">
                              {reg.patient_code} · Reg {reg.registration_code}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge tone="emerald" label={reg.status} />
                            <Link
                              href={`/dashboard/doctor/patients?patientId=${reg.patient_user_id}`}
                            >
                              <Button size="sm" variant="outline">
                                Open Patient
                              </Button>
                            </Link>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </GlassCard>

                <div className="grid gap-5 md:grid-cols-2">
                  <GlassCard className="space-y-3 p-5">
                    <h3 className="font-display text-sm font-bold text-ink-primary">
                      Assigned Volunteers ({detail.volunteers.length})
                    </h3>
                    {detail.volunteers.length === 0 ? (
                      <p className="text-xs text-ink-muted">No volunteers assigned.</p>
                    ) : (
                      detail.volunteers.map((v) => (
                        <div
                          key={v.volunteer_user_id}
                          className="flex items-center justify-between rounded-xl border border-white/10 bg-deep-navy/70 p-2.5 text-xs"
                        >
                          <span className="font-medium text-ink-primary">
                            {v.full_name}
                          </span>
                          <Badge tone="neutral" label={v.station_role} />
                        </div>
                      ))
                    )}
                  </GlassCard>

                  <GlassCard className="space-y-3 p-5">
                    <h3 className="font-display text-sm font-bold text-ink-primary">
                      Your Camp Appointments ({detail.appointments.length})
                    </h3>
                    {detail.appointments.length === 0 ? (
                      <p className="text-xs text-ink-muted">No appointments booked.</p>
                    ) : (
                      detail.appointments.map((a) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between rounded-xl border border-white/10 bg-deep-navy/70 p-2.5 text-xs"
                        >
                          <div>
                            <p className="font-medium text-ink-primary">
                              {a.patient_name}
                            </p>
                            <p className="text-ink-muted">
                              {new Date(a.slot_start).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </p>
                          </div>
                          <Badge tone="cyan" label={a.status} />
                        </div>
                      ))
                    )}
                  </GlassCard>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
