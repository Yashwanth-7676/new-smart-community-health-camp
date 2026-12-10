"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Calendar, MapPin, Search, ArrowRight } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { EmptyState, Skeleton } from "@/components/feedback/States";
import { PageContainer } from "@/components/layout/PageContainer";
import { Tabs, type TabOption } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { TiltCard } from "@/components/ui/TiltCard";
import type { CampStatus } from "@/constants/landing";
import { usePublicOverview } from "@/hooks/usePublicOverview";

type StatusFilter = "ALL" | CampStatus;

const STATUS_TABS: TabOption[] = [
  { id: "ALL", label: "All Camps" },
  { id: "UPCOMING", label: "Upcoming" },
  { id: "ONGOING", label: "Ongoing" },
  { id: "COMPLETED", label: "Completed" },
];

const STATUS_TONE: Record<CampStatus, { label: string; tone: BadgeTone }> = {
  UPCOMING: { label: "Upcoming", tone: "cyan" },
  ONGOING: { label: "Ongoing", tone: "mint" },
  COMPLETED: { label: "Completed", tone: "violet" },
};

interface CampDiscoverySectionProps {
  initialQuery?: string;
  headingAs?: "h1" | "h2";
}

export function CampDiscoverySection({
  initialQuery = "",
  headingAs = "h2",
}: CampDiscoverySectionProps) {
  const { camps, isDemoData, loading } = usePublicOverview();
  const [query, setQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
  }, [initialQuery]);

  const filteredCamps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return camps.filter((camp) => {
      const matchesStatus = statusFilter === "ALL" || camp.status === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        camp.title.toLowerCase().includes(q) ||
        camp.location.toLowerCase().includes(q) ||
        camp.city.toLowerCase().includes(q) ||
        camp.services.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [camps, query, statusFilter]);

  return (
    <section id="camps" className="scroll-mt-24 py-16 sm:py-24">
      <PageContainer className="space-y-8">
        <SectionHeading
          badge="HEALTH CAMP DISCOVERY"
          badgeTone="mint"
          badgeDot
          accent="mint"
          headingAs={headingAs}
          title="Discover Upcoming, Ongoing & Completed Health Camps"
          description="Search by location or clinical service, filter by camp lifecycle status, and inspect camp details before registering."
          action={
            <Link
              href="/camps"
              className="glass-control inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold text-neon-cyan transition hover:border-neon-cyan/50 sm:text-sm"
            >
              <span>Open Full Directory</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          }
        />

        {isDemoData ? (
          <Alert
            variant="info"
            title="Clearly Labeled Demonstration Camp Previews"
            description="Camp management database tables will populate in Step 06+. These sample cards demonstrate live filtering, status lifecycle badges, and detail navigation without fabricating patient records."
          />
        ) : null}

        {/* Search & Status Filters */}
        <GlassCard className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="w-full lg:max-w-md">
            <Input
              label="Search camps, districts, or services"
              placeholder="e.g., Screening, Specialist, North District..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <Tabs
            tabs={STATUS_TABS}
            activeId={statusFilter}
            onChange={(id) => setStatusFilter(id as StatusFilter)}
            ariaLabel="Filter camps by status"
            layoutGroupId="camp-status-tabs"
          />
        </GlassCard>

        {/* Camp Cards Grid */}
        {loading ? (
          <div className="grid gap-5 md:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <GlassCard key={n} className="space-y-4 p-6">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-10 w-full" />
              </GlassCard>
            ))}
          </div>
        ) : filteredCamps.length === 0 ? (
          <EmptyState
            icon={<Search className="h-5 w-5" />}
            title="No matching health camps found"
            description="Try clearing your search keyword or switching the camp lifecycle status filter."
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setStatusFilter("ALL");
                }}
              >
                Reset Filters
              </Button>
            }
          />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {filteredCamps.map((camp) => {
              const badgeMeta = STATUS_TONE[camp.status];
              return (
                <TiltCard
                  key={camp.id}
                  variant="interactive"
                  className="flex h-full flex-col justify-between p-6"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge label={badgeMeta.label} tone={badgeMeta.tone} dot />
                      <Badge label={camp.registrationStatus} tone="neutral" />
                    </div>

                    <h3 className="mt-4 font-display text-lg font-semibold text-ink-primary">
                      {camp.title}
                    </h3>

                    <div className="mt-3 space-y-1.5 text-xs text-ink-secondary">
                      <p className="flex items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-neon-cyan" />
                        <span>
                          {camp.location} · {camp.city}
                        </span>
                      </p>
                      <p className="flex items-center gap-2">
                        <Calendar className="h-3.5 w-3.5 shrink-0 text-electric-blue" />
                        <span>
                          {camp.dateLabel} ({camp.timeWindow})
                        </span>
                      </p>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {camp.services.map((srv) => (
                        <span
                          key={srv}
                          className="rounded-lg border border-white/10 bg-obsidian/70 px-2.5 py-1 text-[11px] text-ink-secondary"
                        >
                          {srv}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-6 border-t border-white/10 pt-4">
                    <Link
                      href={`/camps/${camp.id}`}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-neon-cyan/35 bg-electric-blue/15 px-4 py-2.5 text-xs font-semibold text-neon-cyan transition hover:bg-electric-blue/30"
                    >
                      <span>View Camp Details</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </TiltCard>
              );
            })}
          </div>
        )}
      </PageContainer>
    </section>
  );
}
