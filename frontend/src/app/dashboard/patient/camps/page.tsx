"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Calendar, Compass, MapPin, Stethoscope } from "lucide-react";
import { PaginationControls } from "@/components/admin/PaginationControls";
import { Badge } from "@/components/data-display/Badge";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { Checkbox } from "@/components/ui/SelectionControls";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchPatientCamps, registerForPatientCamp } from "@/services/patient.service";
import type { PatientCampItem } from "@/types/patient";

export default function PatientCampsPage() {
  const { pushToast } = useToast();
  const [camps, setCamps] = useState<PatientCampItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);

  const [search, setSearch] = useState("");
  const [service, setService] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"date" | "availability">("date");
  const [loading, setLoading] = useState(true);
  const [registeringId, setRegisteringId] = useState<string | null>(null);

  const loadCamps = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchPatientCamps({
        search,
        service,
        date_from: dateFrom,
        available_only: availableOnly,
        sort_by: sortBy,
        page,
        page_size: 9,
      });
      setCamps(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      pushToast({
        title: "Failed to load camps",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, service, dateFrom, availableOnly, sortBy, page, pushToast]);

  useEffect(() => {
    void loadCamps();
  }, [loadCamps]);

  const handleRegister = async (campId: string) => {
    setRegisteringId(campId);
    try {
      const reg = await registerForPatientCamp(campId);
      pushToast({
        title: "Camp registration confirmed",
        description: `Code: ${reg.registration_code}`,
        tone: "success",
      });
      await loadCamps();
    } catch (err) {
      pushToast({
        title: "Registration unavailable",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setRegisteringId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Find Community Health Camps</h1>
        <p className="text-sm text-ink-secondary">
          Browse eligible upcoming and ongoing camps, check remaining spots, and register
          in one click.
        </p>
      </div>

      <GlassCard className="space-y-4 p-5">
        <div className="grid gap-4 md:grid-cols-4">
          <Input
            label="Search camp or location"
            placeholder="Camp name, venue, or city..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Input
            label="Filter by service"
            placeholder="e.g., Cardiology, Screening..."
            value={service}
            onChange={(e) => {
              setService(e.target.value);
              setPage(1);
            }}
          />
          <Input
            label="From date"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Sort by"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "date" | "availability")}
            options={[
              { value: "date", label: "Soonest Date" },
              { value: "availability", label: "Most Spots Available" },
            ]}
          />
        </div>
        <Checkbox
          label="Show only camps with open spots where I am not registered yet"
          checked={availableOnly}
          onChange={(e) => {
            setAvailableOnly(e.target.checked);
            setPage(1);
          }}
        />
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : camps.length === 0 ? (
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title="No Matching Health Camps"
          description="Try clearing your search or date filters to view all scheduled camps."
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSearch("");
                setService("");
                setDateFrom("");
                setAvailableOnly(false);
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {camps.map((camp) => (
              <GlassCard
                key={camp.id}
                variant="interactive"
                className="flex flex-col justify-between p-6"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge
                      label={camp.status}
                      tone={camp.status === "ONGOING" ? "emerald" : "cyan"}
                      dot
                    />
                    <Badge
                      label={
                        camp.is_registered
                          ? "Registered"
                          : camp.remaining_spots > 0
                            ? `${camp.remaining_spots} spots left`
                            : "Full"
                      }
                      tone={
                        camp.is_registered
                          ? "emerald"
                          : camp.remaining_spots > 0
                            ? "blue"
                            : "crimson"
                      }
                    />
                  </div>

                  <h2 className="font-display text-lg font-semibold text-ink-primary">
                    {camp.title}
                  </h2>
                  <p className="line-clamp-2 text-xs leading-relaxed text-ink-secondary">
                    {camp.description}
                  </p>

                  <div className="space-y-1.5 text-xs text-ink-secondary">
                    <p className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-neon-cyan" />
                      <span>
                        {camp.location_name} · {camp.city}
                      </span>
                    </p>
                    <p className="flex items-center gap-2">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-electric-blue" />
                      <span>
                        {new Date(camp.start_datetime).toLocaleDateString()} ·{" "}
                        {new Date(camp.start_datetime).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </p>
                    {camp.assigned_doctors.length > 0 ? (
                      <p className="flex items-center gap-2">
                        <Stethoscope className="h-3.5 w-3.5 shrink-0 text-clinical-emerald" />
                        <span>
                          {camp.assigned_doctors.map((d) => d.full_name).join(", ")}
                        </span>
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {camp.specialties.map((s) => (
                      <span
                        key={s}
                        className="rounded-lg border border-white/10 bg-obsidian/70 px-2 py-0.5 text-[11px] text-ink-secondary"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-6 flex gap-2 border-t border-white/10 pt-4">
                  <Link
                    href={`/dashboard/patient/camps/${camp.id}`}
                    className="glass-control inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold text-ink-primary transition hover:border-neon-cyan/50 hover:text-neon-cyan"
                  >
                    <span>Details</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  {!camp.is_registered ? (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={camp.remaining_spots <= 0}
                      loading={registeringId === camp.id}
                      onClick={() => void handleRegister(camp.id)}
                      className="flex-1"
                    >
                      Register
                    </Button>
                  ) : (
                    <Link
                      href={`/dashboard/patient/appointments?book=1&camp=${camp.id}`}
                      className="inline-flex h-9 flex-1 items-center justify-center rounded-lg border border-clinical-emerald/40 bg-clinical-emerald/15 text-xs font-semibold text-emerald-300"
                    >
                      Book Slot
                    </Link>
                  )}
                </div>
              </GlassCard>
            ))}
          </div>

          <PaginationControls
            page={page}
            totalPages={totalPages}
            totalItems={total}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
